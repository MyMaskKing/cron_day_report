/**
 * 资产报表 API
 * 钱包 CRUD、月度记录录入、报表、年度目标、免密录入
 */

import { json, error } from '../router.js';
import { getStorage } from '../storage/adapter.js';
import { requireAuth } from '../auth/middleware.js';
import { generateToken } from '../auth/password.js';
import { buildAssetReportData, calcGoalProgress, resolveInvestment, CREDIT_TYPE } from '../services/asset.service.js';
import { resolveBaseUrl } from '../config.js';
import { requireDataContext } from './share.api.js';
import { getFileStore } from '../storage/file-store.js';
import { pruneRefFiles } from './file.api.js';
import {
  prepareAiWriteConfirmation,
  prepareAiActionReceipt,
  executeAiRowMutation,
  withAi
} from './ai.api.js';
import {
  aiError,
  assertAiAction,
  booleanValue,
  buildConfirmedActionHash,
  finiteNumber,
  normalizeClientRequestId,
  optionalText,
  requiredText
} from '../services/ai-common.service.js';
import { normalizeAiMonth, normalizeExpectedMonth } from '../services/ai-asset.service.js';

const WALLET_TYPES = ['bank', 'alipay', 'wechat', 'investment', 'credit', 'cash'];

/** 北京时区当前月 YYYY-MM */
function currentMonth() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 7);
}
/** 当前年份 */
function currentYear() {
  return currentMonth().slice(0, 4);
}

/** 计算某钱包录入记录字段（投资=输入总资产+收益, 反算本金；其余直接用 balance） */
function resolveRecordFields(type, body) {
  if (type === 'investment') {
    return resolveInvestment(body.total != null ? body.total : body.balance, body.profit);
  }
  return { balance: parseFloat(body.balance) || 0, principal: 0, profit: 0 };
}

// ==================== AI 严格写入确认（旧客户端不传 client_request_id） ====================

const AI_ASSET_ACTION = {
  wallet: 'create_wallet',
  record: 'save_record'
};

function hasAiClientRequest(body) {
  return Object.prototype.hasOwnProperty.call(body, 'client_request_id');
}

function aiPositiveId(value, name) {
  const n = finiteNumber(value, name, { min: 1 });
  if (!Number.isInteger(n)) throw aiError('AI_INPUT_INVALID', `${name}不正确`, 400);
  return n;
}

function aiAmount(value, name, { min = -Infinity } = {}) {
  if (value === undefined || value === null || value === '') {
    throw aiError('AI_DRAFT_INCOMPLETE', `请填写${name}`, 422);
  }
  return finiteNumber(value, name, { min, max: 1e12 });
}

function aiInteger(value, name, { min = 0 } = {}) {
  const n = finiteNumber(value, name, { min, max: 1e9 });
  if (!Number.isInteger(n)) throw aiError('AI_INPUT_INVALID', `${name}必须为整数`, 400);
  return n;
}

function aiWalletType(value) {
  const type = optionalText(value, 20, '钱包类型');
  if (!WALLET_TYPES.includes(type)) throw aiError('AI_INPUT_INVALID', '钱包类型非法', 400);
  return type;
}

function aiRecordFields(type, body) {
  if (type === 'investment') {
    const total = aiAmount(body.total !== undefined ? body.total : body.balance, '总金额', { min: 0 });
    const profit = aiAmount(body.profit, '持有收益');
    if (body.total !== undefined && body.balance !== undefined
      && Number(body.total) !== Number(body.balance)) {
      throw aiError('AI_INPUT_INVALID', '总金额与余额不一致，请重新核对', 400);
    }
    return resolveRecordFields(type, { total, profit });
  }
  const balance = aiAmount(body.balance, '余额', { min: 0 });
  return { balance, principal: 0, profit: 0 };
}

function aiExpectedRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw aiError('AI_INPUT_INVALID', '缺少预期旧记录值', 400);
  }
  return {
    month: normalizeExpectedMonth(value.month),
    balance: finiteNumber(value.balance, '原余额'),
    principal: finiteNumber(value.principal, '原本金'),
    profit: finiteNumber(value.profit, '原收益'),
    wallet_type: aiWalletType(value.wallet_type)
  };
}

function aiWriteSuccess(message, duplicated = false, extra = {}) {
  return json({ success: true, message, duplicated, ...extra });
}

async function aiReplayAfterRace(storage, receiptArgs, originalError, message) {
  const prepared = await prepareAiActionReceipt(receiptArgs);
  if (prepared.receipt) return aiWriteSuccess(message, true);
  throw originalError;
}

async function confirmAiCreateWallet({ request, env, body }) {
  const ai = await prepareAiWriteConfirmation({ request, env, module: 'asset' });
  if (ai instanceof Response) return ai;
  const { auth, storage, dc } = ai;
  assertAiAction('asset', AI_ASSET_ACTION.wallet);
  const clientRequestId = normalizeClientRequestId(body.client_request_id);
  const type = aiWalletType(body.type);
  const name = requiredText(body.name, 40, '钱包名称');
  const ownerName = optionalText(body.owner_name, 30, '所属人');
  const allowDuplicate = body.allow_duplicate === undefined
    ? false
    : booleanValue(body.allow_duplicate, '允许同名钱包');
  const fields = { type, name, owner_name: ownerName, allow_duplicate: allowDuplicate };
  const requestHash = await buildConfirmedActionHash(body, {
    dcUid: dc.uid,
    module: 'asset',
    action: AI_ASSET_ACTION.wallet,
    fields
  });
  const receiptArgs = {
    storage,
    authUid: auth.user_id,
    dcUid: dc.uid,
    module: 'asset',
    action: AI_ASSET_ACTION.wallet,
    clientRequestId,
    requestHash
  };
  const prepared = await prepareAiActionReceipt(receiptArgs);
  if (prepared.receipt) return aiWriteSuccess('钱包已创建', true);

  const duplicateRows = await storage.asset.listWallets(dc.uid);
  const duplicate = duplicateRows.some(w => w.type === type && w.name === name);
  if (duplicate && !allowDuplicate) {
    throw aiError('ASSET_WALLET_DUPLICATE', '已有同名同类型钱包，请明确选择仍要创建', 409);
  }
  const guard = allowDuplicate ? null : storage.asset.buildWalletDuplicateGuard(dc.uid, type, name);
  const receiptStatement = storage.aiAction.buildInsertStatement(
    {
      requestKey: prepared.requestKey,
      authUid: auth.user_id,
      dcUid: dc.uid,
      module: 'asset',
      action: AI_ASSET_ACTION.wallet,
      requestHash
    },
    guard ? { guardSql: guard.guardSql, guardParams: guard.guardParams } : {}
  );
  const businessStatement = storage.asset.buildCreateWalletStatement({
    user_id: dc.uid, type, name, owner_name: ownerName
  }, guard);
  let results;
  try {
    results = await storage.aiAction.batch([receiptStatement, businessStatement]);
  } catch (err) {
    return await aiReplayAfterRace(storage, receiptArgs, err, '钱包已创建');
  }
  if (!results[0] || !results[0].meta || !results[0].meta.changes) {
    throw aiError('ASSET_WALLET_DUPLICATE', '同名同类型钱包刚被创建，请刷新后重新选择', 409);
  }
  const id = results[1] && results[1].meta ? results[1].meta.last_row_id : null;
  return aiWriteSuccess('钱包已创建', false, { id });
}

async function confirmAiSaveRecord({ request, env, body }) {
  const ai = await prepareAiWriteConfirmation({ request, env, module: 'asset' });
  if (ai instanceof Response) return ai;
  const { auth, storage, dc } = ai;
  assertAiAction('asset', AI_ASSET_ACTION.record);
  const clientRequestId = normalizeClientRequestId(body.client_request_id);
  const walletId = aiPositiveId(body.wallet_id, '钱包');
  if (body.target_id !== undefined && Number(body.target_id) !== walletId) {
    throw aiError('AI_INPUT_INVALID', '目标钱包不一致', 400);
  }
  const mode = body.mode;
  if (mode !== 'create' && mode !== 'append') {
    throw aiError('AI_INPUT_INVALID', '请明确选择新增或追加一条记录', 400);
  }
  const month = normalizeAiMonth(body.month, '记录月份');
  const expectedCount = aiInteger(body.expected_existing_count, '预期同月记录数');
  const expectedWalletType = aiWalletType(body.expected_wallet_type);
  const allowMultiple = body.allow_multiple === undefined
    ? false
    : booleanValue(body.allow_multiple, '允许本月追加');
  const fields = aiRecordFields(expectedWalletType, body);
  if (mode === 'create' && expectedCount !== 0) {
    throw aiError('AI_TARGET_CHANGED', '本月已有记录，请重新选择更正或追加', 409);
  }
  if (mode === 'create' && allowMultiple) {
    throw aiError('AI_INPUT_INVALID', '新增首条记录不需要追加确认', 400);
  }
  if (mode === 'append' && (expectedCount < 1 || !allowMultiple)) {
    throw aiError('AI_DRAFT_INCOMPLETE', '追加前必须明确确认本月再追加一条', 422);
  }

  const w = await storage.asset.findWallet(walletId);
  if (!w || w.user_id !== dc.uid) return error('钱包不存在', 404);
  if (w.archived) throw aiError('AI_TARGET_ARCHIVED', '已封存钱包不能通过 AI 录入，请在现有页面处理', 409);

  const requestHash = await buildConfirmedActionHash(body, {
    dcUid: dc.uid,
    module: 'asset',
    action: AI_ASSET_ACTION.record,
    target: { wallet_id: walletId },
    expected: { month, existing_count: expectedCount, wallet_type: expectedWalletType },
    fields: { mode, month, ...fields, allow_multiple: allowMultiple }
  });
  const receiptArgs = {
    storage,
    authUid: auth.user_id,
    dcUid: dc.uid,
    module: 'asset',
    action: AI_ASSET_ACTION.record,
    clientRequestId,
    requestHash
  };
  const prepared = await prepareAiActionReceipt(receiptArgs);
  if (prepared.receipt) return aiWriteSuccess(mode === 'append' ? '记录已追加' : '记录已保存', true);
  if (w.type !== expectedWalletType) {
    throw aiError('AI_TARGET_CHANGED', '钱包类型已变化，请重新生成草稿', 409);
  }
  const currentCount = await storage.asset.countRecordsForMonth(walletId, dc.uid, month);
  if (currentCount !== expectedCount) {
    throw aiError('AI_TARGET_CHANGED', '本月记录数量已变化，请刷新后重新选择更正或追加', 409);
  }

  const guard = storage.asset.buildRecordCountGuard({
    walletId, userId: dc.uid, month, expectedCount, walletType: expectedWalletType
  });
  const receiptStatement = storage.aiAction.buildInsertStatement(
    {
      requestKey: prepared.requestKey,
      authUid: auth.user_id,
      dcUid: dc.uid,
      module: 'asset',
      action: AI_ASSET_ACTION.record,
      requestHash
    },
    { guardSql: guard.guardSql, guardParams: guard.guardParams }
  );
  const businessStatement = storage.asset.buildAddRecordStatement({
    wallet_id: walletId, user_id: dc.uid, month, ...fields
  }, guard);
  let results;
  try {
    results = await storage.aiAction.batch([receiptStatement, businessStatement]);
  } catch (err) {
    return await aiReplayAfterRace(
      storage, receiptArgs, err, mode === 'append' ? '记录已追加' : '记录已保存'
    );
  }
  if (!results[0] || !results[0].meta || !results[0].meta.changes) {
    throw aiError('AI_TARGET_CHANGED', '本月记录或钱包已变化，请刷新后重新选择', 409);
  }
  const id = results[1] && results[1].meta ? results[1].meta.last_row_id : null;
  return aiWriteSuccess(mode === 'append' ? '记录已追加' : '记录已保存', false, { id });
}

function aiRecordMatches(rec, expected) {
  return rec.month === expected.month
    && Number(rec.balance || 0) === expected.balance
    && Number(rec.principal || 0) === expected.principal
    && Number(rec.profit || 0) === expected.profit;
}

async function confirmAiUpdateRecord({ request, env, params, body }) {
  const ai = await prepareAiWriteConfirmation({ request, env, module: 'asset' });
  if (ai instanceof Response) return ai;
  const { auth, storage, dc } = ai;
  assertAiAction('asset', AI_ASSET_ACTION.record);
  const clientRequestId = normalizeClientRequestId(body.client_request_id);
  const id = aiPositiveId(params.id, '记录');
  if (body.record_id !== undefined && Number(body.record_id) !== id) {
    throw aiError('AI_INPUT_INVALID', '目标记录不一致', 400);
  }
  if (body.mode !== 'update') {
    throw aiError('AI_INPUT_INVALID', '更正记录必须明确选择 update 模式', 400);
  }
  const expected = aiExpectedRecord(body.expected);
  const month = normalizeAiMonth(body.month, '新记录月份');
  const fields = aiRecordFields(expected.wallet_type, body);

  const rec = await storage.asset.findRecordById(id);
  if (!rec || rec.user_id !== dc.uid) return error('记录不存在', 404);
  const w = await storage.asset.findWallet(rec.wallet_id);
  if (!w || w.user_id !== dc.uid) return error('钱包不存在', 404);
  if (body.wallet_id !== undefined && aiPositiveId(body.wallet_id, '钱包') !== rec.wallet_id) {
    throw aiError('AI_INPUT_INVALID', '目标钱包不一致', 400);
  }
  if (w.archived) throw aiError('AI_TARGET_ARCHIVED', '已封存钱包的记录不能通过 AI 更正', 409);

  const requestHash = await buildConfirmedActionHash(body, {
    dcUid: dc.uid,
    module: 'asset',
    action: AI_ASSET_ACTION.record,
    target: { record_id: id, wallet_id: rec.wallet_id },
    expected,
    fields: { mode: 'update', month, ...fields }
  });
  const receiptArgs = {
    storage,
    authUid: auth.user_id,
    dcUid: dc.uid,
    module: 'asset',
    action: AI_ASSET_ACTION.record,
    clientRequestId,
    requestHash
  };
  const prepared = await prepareAiActionReceipt(receiptArgs);
  if (prepared.receipt) return aiWriteSuccess('记录已更新', true);
  if (w.type !== expected.wallet_type || !aiRecordMatches(rec, expected)) {
    throw aiError('AI_TARGET_CHANGED', '原记录或钱包类型已变化，请刷新旧值预览后重新确认', 409);
  }

  const guard = storage.asset.buildRecordUpdateGuard({
    id,
    userId: dc.uid,
    walletId: rec.wallet_id,
    expected,
    walletType: expected.wallet_type
  });
  const receiptStatement = storage.aiAction.buildInsertStatement(
    {
      requestKey: prepared.requestKey,
      authUid: auth.user_id,
      dcUid: dc.uid,
      module: 'asset',
      action: AI_ASSET_ACTION.record,
      requestHash
    },
    { guardSql: guard.guardSql, guardParams: guard.guardParams }
  );
  const businessStatement = storage.asset.buildUpdateRecordAiStatement(id, dc.uid, {
    month, ...fields
  }, guard);
  let results;
  try {
    results = await storage.aiAction.batch([receiptStatement, businessStatement]);
  } catch (err) {
    return await aiReplayAfterRace(storage, receiptArgs, err, '记录已更新');
  }
  if (!results[0] || !results[0].meta || !results[0].meta.changes) {
    throw aiError('AI_TARGET_CHANGED', '原记录已变化，请刷新旧值预览后重新确认', 409);
  }
  return aiWriteSuccess('记录已更新');
}

function aiWalletExpected(wallet) {
  return {
    type: wallet.type,
    name: wallet.name,
    owner_name: wallet.owner_name || '',
    archived: Number(wallet.archived || 0)
  };
}

async function prepareWalletAi({ request, env, params }) {
  const ai = await prepareAiWriteConfirmation({ request, env, module: 'asset' });
  if (ai instanceof Response) return ai;
  const id = parseInt(params.id, 10);
  if (!Number.isSafeInteger(id) || id <= 0) throw aiError('AI_INPUT_INVALID', '钱包 ID 不正确', 400);
  const wallet = await ai.storage.asset.findWallet(id);
  if (!wallet || Number(wallet.user_id) !== Number(ai.dc.uid)) {
    throw aiError('AI_TARGET_NOT_FOUND', '钱包不存在或无权操作', 404);
  }
  return { ai, id, wallet, expected: aiWalletExpected(wallet) };
}

async function updateWalletAi({ request, env, params, body }) {
  const { ai, id, wallet, expected } = await prepareWalletAi({ request, env, params });
  const fields = {};
  if (Object.prototype.hasOwnProperty.call(body, 'name')) {
    fields.name = requiredText(body.name, 40, '钱包名称');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'type')) {
    const type = aiWalletType(body.type);
    fields.type = type;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'owner_name')) {
    fields.owner_name = optionalText(body.owner_name, 30, '所属人');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'archived')) {
    fields.archived = booleanValue(body.archived, '封存状态') ? 1 : 0;
  }
  if (!Object.keys(fields).length) throw aiError('AI_INPUT_INVALID', '没有要修改的钱包字段', 400);
  const mutated = await executeAiRowMutation(ai, {
    body, action: 'update_wallet', target: { wallet_id: id }, expected, fields,
    kind: 'wallet', id
  });
  return json({ success: true, duplicated: mutated.duplicated, message: `钱包“${wallet.name}”已更新。` });
}

async function deleteWalletAi({ request, env, params, body }) {
  const { ai, id, wallet, expected } = await prepareWalletAi({ request, env, params });
  const mutated = await executeAiRowMutation(ai, {
    body, action: 'delete_wallet', target: { wallet_id: id }, expected,
    fields: { deleted: true }, kind: 'wallet', id,
    buildBusiness: guard => [
      ai.storage.aiRows.buildDeleteWalletRecordsStatement(id, ai.dc.uid, guard),
      ai.storage.aiRows.buildDelete('wallet', guard)
    ]
  });
  return json({
    success: true, duplicated: mutated.duplicated,
    message: `已删除钱包“${wallet.name}”及其全部月度记录；该操作不可撤销。`
  });
}

async function deleteRecordAi({ request, env, params, body }) {
  const ai = await prepareAiWriteConfirmation({ request, env, module: 'asset' });
  if (ai instanceof Response) return ai;
  const id = parseInt(params.id, 10);
  const record = await ai.storage.asset.findRecordById(id);
  if (!record || Number(record.user_id) !== Number(ai.dc.uid)) {
    throw aiError('AI_TARGET_NOT_FOUND', '月度记录不存在或无权删除', 404);
  }
  const wallet = await ai.storage.asset.findWallet(record.wallet_id);
  if (!wallet || Number(wallet.user_id) !== Number(ai.dc.uid)) {
    throw aiError('AI_TARGET_NOT_FOUND', '所属钱包不存在或无权访问', 404);
  }
  const expected = {
    wallet_id: Number(record.wallet_id),
    month: record.month,
    balance: Number(record.balance || 0),
    principal: Number(record.principal || 0),
    profit: Number(record.profit || 0)
  };
  const mutated = await executeAiRowMutation(ai, {
    body, action: 'delete_record', target: { record_id: id, wallet_id: record.wallet_id },
    expected, fields: { deleted: true }, kind: 'wallet_record', id,
    buildBusiness: guard => ai.storage.aiRows.buildDelete('wallet_record', guard)
  });
  return json({
    success: true, duplicated: mutated.duplicated,
    message: `已删除${wallet.name} ${record.month} 的月度记录；该操作不可撤销。`
  });
}

// ==================== 钱包 ====================

/** GET /api/asset/wallets  钱包列表 */
async function listWallets({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const wallets = await storage.asset.listWallets(dc.uid);
  return json({ success: true, wallets });
}

/** POST /api/asset/wallets  新建钱包  body: { type, name, owner_name? } */
async function createWallet({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (hasAiClientRequest(body)) return await withAi(confirmAiCreateWallet)({ request, env, body });
  if (!WALLET_TYPES.includes(body.type)) return error('钱包类型非法');
  const name = (body.name || '').trim();
  if (!name) return error('请填写钱包名称');
  // 所属人：''=本人；前端下拉选已有人员或当场新加
  const ownerName = (body.owner_name || '').trim().slice(0, 30);
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const id = await storage.asset.createWallet(dc.uid, { type: body.type, name, owner_name: ownerName });
  return json({ success: true, message: '钱包已创建', id });
}

/** PUT /api/asset/wallets/:id  更新钱包  body: { type, name, archived?, owner_name? } */
async function updateWallet({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (hasAiClientRequest(body)) {
    return await withAi(updateWalletAi)({ request, env, params, body });
  }
  if (!WALLET_TYPES.includes(body.type)) return error('钱包类型非法');
  const name = (body.name || '').trim();
  if (!name) return error('请填写钱包名称');
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const w = await storage.asset.findWallet(id);
  if (!w || w.user_id !== dc.uid) return error('钱包不存在', 404);
  // archived / owner_name 未传时保留现值（编辑弹窗之外的调用不会误解封/误改归属）
  const archived = body.archived != null ? !!body.archived : !!w.archived;
  const ownerName = body.owner_name != null ? (body.owner_name || '').trim().slice(0, 30) : (w.owner_name || '');
  await storage.asset.updateWallet(id, dc.uid, { type: body.type, name, owner_name: ownerName, archived });
  return json({ success: true, message: '钱包已更新' });
}

/** PUT /api/asset/owners  人员改名/转移：批量改其名下钱包归属  body: { from, to }（to=''=本人） */
async function transferWalletOwner({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const from = String(body.from == null ? '' : body.from).trim();
  if (!from) return error('原所属人不能为空');
  const to = String(body.to == null ? '' : body.to).trim().slice(0, 30);
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  await storage.asset.updateWalletsOwner(dc.uid, from, to);
  return json({ success: true, message: '所属人已更新' });
}

/** DELETE /api/asset/wallets/:id  删除钱包 */
async function removeWallet({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (hasAiClientRequest(body)) {
    return await withAi(deleteWalletAi)({ request, env, params, body });
  }
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const w = await storage.asset.findWallet(id);
  if (!w || w.user_id !== dc.uid) return error('钱包不存在', 404);
  await storage.asset.removeWallet(id, dc.uid);
  return json({ success: true, message: '钱包已删除' });
}

/** GET /api/asset/wallets/:id/share-link  获取/生成钱包免密录入链接 */
async function getWalletShareLink({ request, env, params, url }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const id = parseInt(params.id, 10);
  const w = await storage.asset.findWallet(id);
  if (!w || w.user_id !== auth.user_id) return error('钱包不存在', 404);
  let token = w.share_token;
  // reset=1 时强制重置：重新生成 token 覆盖旧值，旧链接立即失效
  if (!token || url.searchParams.get('reset')) {
    token = generateToken();
    await storage.asset.setWalletShareToken(id, token);
  }
  const base = await resolveBaseUrl(storage, env, url);
  return json({ success: true, token, link: `${base}/a/${token}` });
}

// ==================== 记录 ====================

/** POST /api/asset/records  录入某钱包某月记录（新增一条，同钱包同月允许多条）
 * body: { wallet_id, month?, balance? | total?, profit? }
 */
async function saveRecord({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (hasAiClientRequest(body)) return await withAi(confirmAiSaveRecord)({ request, env, body });
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const walletId = parseInt(body.wallet_id, 10);
  const w = await storage.asset.findWallet(walletId);
  if (!w || w.user_id !== dc.uid) return error('钱包不存在', 404);

  const month = body.month || currentMonth();
  if (!/^\d{4}-\d{2}$/.test(month)) return error('月份格式应为 YYYY-MM');
  const fields = resolveRecordFields(w.type, body);
  await storage.asset.addRecord({ wallet_id: walletId, user_id: dc.uid, month, ...fields });
  return json({ success: true, message: '记录已保存' });
}

/** PUT /api/asset/records/:id  按 id 修改某条月度记录（可改月份）
 * body: { balance? | total?, profit?, month? }
 */
async function updateRecord({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (hasAiClientRequest(body)) return await withAi(confirmAiUpdateRecord)({ request, env, params, body });
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const rec = await storage.asset.findRecordById(id);
  if (!rec || rec.user_id !== dc.uid) return error('记录不存在', 404);

  const w = await storage.asset.findWallet(rec.wallet_id);
  if (!w || w.user_id !== dc.uid) return error('钱包不存在', 404);
  const month = body.month || rec.month;
  if (!/^\d{4}-\d{2}$/.test(month)) return error('月份格式应为 YYYY-MM');
  const fields = resolveRecordFields(w.type, body);
  await storage.asset.updateRecordById(id, dc.uid, { month, ...fields });
  return json({ success: true, message: '记录已更新' });
}

/** DELETE /api/asset/records/:id  删除某条月度记录 */
async function removeRecord({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (hasAiClientRequest(body)) {
    return await withAi(deleteRecordAi)({ request, env, params, body });
  }
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const rec = await storage.asset.findRecordById(id);
  if (!rec || rec.user_id !== dc.uid) return error('记录不存在', 404);
  await storage.asset.removeRecord(id, dc.uid);
  return json({ success: true, message: '记录已删除' });
}

/** GET /api/asset/report  报表数据（月度趋势 + 当前净资产 + 目标进度） */
async function assetReport({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const wallets = await storage.asset.listWallets(dc.uid);
  const records = await storage.asset.listRecords(dc.uid);
  const report = buildAssetReportData(wallets, records);

  const year = currentYear();
  const goalRow = await storage.asset.getGoal(dc.uid, year);
  const goal = goalRow
    ? calcGoalProgress(goalRow.target_amount, report.latest.netWorth)
    : null;

  return json({ success: true, wallets, records, report, year, goal });
}

/** GET /api/asset/goal  读取当年目标 */
async function getGoal({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const year = currentYear();
  const row = await storage.asset.getGoal(dc.uid, year);
  return json({ success: true, year, target_amount: row ? row.target_amount : 0 });
}

/** PUT /api/asset/goal  设置当年目标  body: { target_amount } */
async function setGoal({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const amount = parseFloat(body.target_amount);
  if (isNaN(amount) || amount < 0) return error('请填写有效目标金额');
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  await storage.asset.setGoal(dc.uid, currentYear(), amount);
  return json({ success: true, message: '目标已保存' });
}

// ==================== 月度异常分析（Markdown 复盘，不参与统计） ====================

const MONTH_RE = /^\d{4}-\d{2}$/;

// 异常分析正文保存/删除后的附件清理（best-effort）：未绑定文件存储或清理失败均不影响保存结果
async function pruneAnalysisFiles(storage, env, uid, content) {
  const files = getFileStore(env);
  if (!files) return;
  try {
    const rows = await storage.file.listByOwnerRef(uid, 'asset_analysis');
    await pruneRefFiles({ storage, files, rows, content });
  } catch { /* 附件清理失败忽略 */ }
}

/** GET /api/asset/analyses  全部月度异常分析（月份倒序） */
async function listAnalyses({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const analyses = await storage.asset.listAnalyses(dc.uid);
  return json({ success: true, analyses });
}

/** GET /api/asset/analyses/:month  取某月分析（无则 analysis=null） */
async function getAnalysis({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  if (!MONTH_RE.test(params.month)) return error('月份格式应为 YYYY-MM');
  const analysis = await storage.asset.getAnalysis(dc.uid, params.month);
  return json({ success: true, analysis: analysis || null });
}

/** PUT /api/asset/analyses/:month  保存/覆盖某月分析  body: { content } */
async function saveAnalysis({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  if (!MONTH_RE.test(params.month)) return error('月份格式应为 YYYY-MM');
  const body = await request.json().catch(() => ({}));
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) return error('请填写分析内容');
  await storage.asset.upsertAnalysis(dc.uid, params.month, content);
  await pruneAnalysisFiles(storage, env, dc.uid, content);
  return json({ success: true, message: '分析已保存' });
}

/** DELETE /api/asset/analyses/:month  删除某月分析 */
async function removeAnalysis({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  if (!MONTH_RE.test(params.month)) return error('月份格式应为 YYYY-MM');
  await storage.asset.deleteAnalysis(dc.uid, params.month);
  // 删除后用空正文再对账一次，释放该报告独占的附件
  await pruneAnalysisFiles(storage, env, dc.uid, '');
  return json({ success: true, message: '分析已删除' });
}

// ==================== 免密录入 ====================

/** GET /api/public/asset/:token  免密查看钱包信息（供录入页）+ 当年该钱包月度余额曲线 */
async function publicWalletInfo({ env, params }) {
  const storage = getStorage(env);
  const w = await storage.asset.findWalletByShareToken(params.token);
  if (!w) return error('链接无效或已失效', 404);
  await storage.users.updateLastPublic(w.user_id);
  const month = currentMonth();
  const year = currentYear();
  // 当年该钱包各月余额（同钱包同月多条累加），按月升序，供录入页曲线
  const all = await storage.asset.listRecords(w.user_id);
  const sumByMonth = new Map();
  for (const r of all) {
    if (r.wallet_id !== w.id) continue;
    if (!(r.month || '').startsWith(year)) continue;
    sumByMonth.set(r.month, (sumByMonth.get(r.month) || 0) + (r.balance || 0));
  }
  const series = [...sumByMonth.entries()]
    .sort((a, b) => a[0] < b[0] ? -1 : 1)
    .map(([m, bal]) => ({ month: m, balance: Math.round((bal + Number.EPSILON) * 100) / 100 }));
  return json({
    success: true,
    wallet: { id: w.id, type: w.type, name: w.name, owner_name: w.owner_name || '', archived: w.archived ? 1 : 0 },
    month, year, series
  });
}

/** POST /api/public/asset/:token  免密录入当月记录（新增一条，同月允许多条）
 * body: { balance? | total?, profit? }  月份锁当月
 */
async function publicSaveRecord({ request, env, params }) {
  const storage = getStorage(env);
  const w = await storage.asset.findWalletByShareToken(params.token);
  if (!w) return error('链接无效或已失效', 404);
  const body = await request.json().catch(() => ({}));
  const month = currentMonth();
  const fields = resolveRecordFields(w.type, body);
  await storage.asset.addRecord({ wallet_id: w.id, user_id: w.user_id, month, ...fields });
  return json({ success: true, message: '本月记录已保存' });
}

/** GET /api/public/asset-report/:token  免密查看资产趋势数据
 * token = push_config(module=asset).report_token
 */
async function publicAssetReport({ env, params }) {
  const storage = getStorage(env);
  const row = await storage.push.findByReportToken(params.token);
  if (!row || row.module !== 'asset') return error('链接无效或已失效', 404);
  await storage.users.updateLastPublic(row.user_id);
  const wallets = await storage.asset.listWallets(row.user_id);
  const records = await storage.asset.listRecords(row.user_id);
  const report = buildAssetReportData(wallets, records);
  return json({ success: true, report, wallets, records });
}

// ==================== 安卓小组件 ====================

/**
 * 资产小组件 payload 构造（登录态/公开两口径共用）。
 * 趋势取近 12 个月净资产；信用支付(credit)只进 debt，type_totals 余额为正、端上取负展示负债。
 * @param {string|null} reportToken 非空=公开口径，open_path 走免密报告页 /ar/；空=登录态走 /asset
 */
async function buildAssetWidgetPayload(storage, userId, reportToken = null) {
  const wallets = await storage.asset.listWallets(userId);
  const records = await storage.asset.listRecords(userId);
  const report = buildAssetReportData(wallets, records);

  // 近 12 个月净资产趋势（months 与 netWorthSeries 同序等长）
  const start = Math.max(0, report.months.length - 12);
  const netSeries = report.months
    .slice(start)
    .map((m, i) => ({ month: m, net: report.netWorthSeries[start + i] }));

  const year = currentYear();
  const goalRow = await storage.asset.getGoal(userId, year);
  const goal = goalRow
    ? calcGoalProgress(goalRow.target_amount, report.latest.netWorth)
    : null;

  const typeTotals = report.byTypeTotal.map(t => ({ type: t.type, balance: t.balance }));

  // ＋新建钱包：跳资产页并自动弹新建钱包表单（?add=1 由 ASSET_JS 消费）；新建只能登录态操作，
  // reportToken 公开口径不下发，端上隐藏 ＋（不再提供给默认钱包记账的 /a/ 链接）
  const addPath = reportToken ? null : '/asset?add=1';

  return {
    success: true,
    month: report.latestMonth,
    open_path: reportToken ? `/ar/${reportToken}` : '/asset',
    add_path: addPath,
    latest: {
      assets: report.latest.assets,
      debt: report.latest.debt,
      net_worth: report.latest.netWorth
    },
    net_worth_change: report.netWorthChange,
    prev_month: report.prevMonth,
    net_series: netSeries,
    goal,
    type_totals: typeTotals
  };
}

/** GET /api/asset-widget  登录态小组件数据（遵循 X-Data-As 数据源） */
async function widgetAsset({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  return json(await buildAssetWidgetPayload(storage, dc.uid));
}

/** GET /api/public/asset-widget/:token  免密小组件数据（仅认 asset 模块 report_token） */
async function publicWidgetAsset({ env, params }) {
  const storage = getStorage(env);
  const row = await storage.push.findByReportToken(params.token);
  if (!row || row.module !== 'asset') return error('链接无效或已失效', 404);
  await storage.users.updateLastPublic(row.user_id);
  return json(await buildAssetWidgetPayload(storage, row.user_id, params.token));
}

export {
  WALLET_TYPES, resolveRecordFields,
  listWallets, createWallet, updateWallet, transferWalletOwner, removeWallet, getWalletShareLink,
  saveRecord, updateRecord, removeRecord, assetReport, getGoal, setGoal,
  listAnalyses, getAnalysis, saveAnalysis, removeAnalysis,
  publicWalletInfo, publicSaveRecord, publicAssetReport,
  widgetAsset, publicWidgetAsset
};
