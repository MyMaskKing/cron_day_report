/**
 * Agent 写入编排：只读取候选、归一外部表达并转调各模块既有业务端点。
 * 本文件不构造 SQL、不直接写 storage；归属、旧值守卫、收据和事务均在各端点 AI 分支内。
 */

import { aiError, requiredText } from '../services/ai-common.service.js';
import { candidateView, matchLocalTarget, deriveTodoPlanItemRequestId, deriveTodoPlanDayRequestId, deriveTodoPlanTaskRequestId } from '../services/ai-agent.service.js';
import { normalizeAiAlarmMinute } from '../services/ai-todo.service.js';
import { normalizeAiMonth, currentAssetMonth } from '../services/ai-asset.service.js';
import { weightToday, normalizeNote, normalizeWeightKg, normalizeRecordDate } from '../services/ai-weight.service.js';
import { resolveDraftUrl, normalizeModelDraft } from '../services/ai-monitor.service.js';
import { resolveBuyNavByDate, createFund, buyFund, updateFund, removeFund, setStrategy } from './fund.api.js';
import { createTodo, updateTodo, toggleTodo, removeTodo } from './todo.api.js';
import { createMember, addRecord, updateMember, removeMember, removeRecord } from './weight.api.js';
import {
  WALLET_TYPES,
  createWallet,
  saveRecord as saveAssetRecord,
  updateRecord as updateAssetRecord,
  updateWallet,
  removeWallet,
  removeRecord as removeAssetRecord
} from './asset.api.js';
import { createTask, updateTask, removeTask } from './monitor.api.js';

const MAX_CANDIDATES = 12;

function hasField(fields, key) {
  return Object.prototype.hasOwnProperty.call(fields, key);
}

function result(message, extra = {}) {
  return { kind: 'result', message, ...extra };
}

function pendingOf(intent, action = intent.action) {
  return {
    module: intent.module,
    action,
    target_query: intent.targetQuery || '',
    fields: intent.fields || {}
  };
}

function candidatesResponse(message, candidates, intent, { action = intent.action, type, extraPending = {} } = {}) {
  return {
    kind: 'candidates',
    message,
    candidates: candidates.slice(0, MAX_CANDIDATES).map(item => candidateView(item, type)),
    pending: { ...pendingOf(intent, action), ...extraPending }
  };
}

/** choice.target_id 也必须在本函数重新加载的服务端可见集合中，不能直接信任。 */
function resolveTarget(items, intent, { type, label = '对象', allowNoQuerySingle = true, action = intent.action }) {
  const choiceId = intent.choiceTargetId || null;
  if (choiceId !== null) {
    const item = items.find(row => Number(row.id) === Number(choiceId));
    if (!item) throw aiError('AI_TARGET_NOT_FOUND', `${label}不存在、已变化或无权访问`, 404);
    return { item };
  }
  const query = intent.targetQuery || '';
  if (!query) {
    if (items.length === 1 && allowNoQuerySingle) return { item: items[0] };
    if (!items.length) throw aiError('AI_TARGET_NOT_FOUND', `没有可操作的${label}`, 404);
    return { response: candidatesResponse(`请选择要操作的${label}；本次尚未写入。`, items, intent, { action, type }) };
  }
  const matched = matchLocalTarget(items, query);
  if (matched.match) return { item: matched.match };
  if (matched.ambiguous) {
    return {
      response: candidatesResponse(`“${query}”匹配到多个${label}，请点选一个；本次尚未写入。`,
        matched.alternatives, intent, { action, type })
    };
  }
  return {
    response: candidatesResponse(`没有唯一找到“${query}”对应的${label}，请从候选中点选；本次尚未写入。`,
      items, intent, { action, type })
  };
}

function requestWithBody(ai, body, method = 'POST') {
  const headers = new Headers(ai.request.headers);
  headers.delete('content-length');
  headers.set('content-type', 'application/json');
  return new Request(ai.request.url, { method, headers, body: JSON.stringify(body) });
}

async function callBusiness(ai, handler, body, params = {}, method = 'POST') {
  const response = await handler({
    request: requestWithBody(ai, body, method),
    env: ai.env,
    params
  });
  let payload = {};
  try { payload = await response.json(); } catch { /* 非 JSON 响应按状态处理 */ }
  if (!response.ok || payload.success === false) {
    throw aiError(
      payload.code || 'AI_WRITE_REJECTED',
      payload.message || payload.error || `写入未执行（HTTP ${response.status}）`,
      response.status >= 400 && response.status < 600 ? response.status : 400
    );
  }
  return payload;
}

function confirmedBody(ai, extra) {
  return {
    ...extra,
    client_request_id: ai.body.client_request_id,
    agent_request_prefix: ai.body.agent_request_prefix
  };
}

function refresh(module) {
  return { refresh_module: module };
}

async function ownedWeightMembers(ai, { includeDisabled = true } = {}) {
  const rows = await ai.storage.weight.listMembers(ai.dc.uid);
  return rows.filter(m => Number(m.user_id) === Number(ai.dc.uid)
    && (includeDisabled || !m.disabled));
}

async function allOwnedWeightRecords(ai) {
  const [members, records] = await Promise.all([
    ownedWeightMembers(ai),
    ai.storage.weight.listRecords(ai.dc.uid)
  ]);
  const byId = new Map(members.map(m => [Number(m.id), m]));
  return records
    .filter(r => byId.has(Number(r.member_id)) && Number(r.user_id) === Number(ai.dc.uid))
    .map(r => ({
      ...r,
      label: `${byId.get(Number(r.member_id)).name} ${r.record_date} ${r.weight}kg`,
      member_name: byId.get(Number(r.member_id)).name
    }));
}

async function writeWeight(ai, intent) {
  const { storage, dc } = ai;
  const f = intent.fields;

  if (intent.action === 'create_member' || intent.action === 'restore_member') {
    let name = f.name || f.new_name || intent.targetQuery || '';
    const restore = intent.action === 'restore_member';
    let archivedId = null;
    if (restore) {
      const archived = await storage.weight.listArchivedMembers(dc.uid);
      const picked = resolveTarget(archived, intent, { type: 'archived_member', label: '归档成员' });
      if (picked.response) return picked.response;
      archivedId = picked.item.id;
      name = picked.item.name;
    }
    name = requiredText(name, 30, '成员名称');
    const payload = await callBusiness(ai, createMember, confirmedBody(ai, {
      name,
      restore,
      archived_id: archivedId,
      allow_duplicate: f.allow_duplicate === undefined ? false : !!f.allow_duplicate
    }));
    return result(payload.message || (restore ? '成员已恢复' : '成员已添加'), {
      ...refresh('weight'), duplicated: !!payload.duplicated, id: payload.id || archivedId
    });
  }

  if (intent.action === 'record') {
    const members = await ownedWeightMembers(ai, { includeDisabled: false });
    const picked = resolveTarget(members, intent, { type: 'member', label: '成员' });
    if (picked.response) return picked.response;
    const member = picked.item;
    const rawWeight = f.weight !== undefined ? f.weight : f.value;
    if (rawWeight === undefined) throw aiError('AI_INPUT_INVALID', '请填写体重；本次未写入', 400);
    const user = await storage.users.findById(dc.uid);
    const unit = f.unit || (user && user.weight_unit === 'kg' ? 'kg' : 'jin');
    if (unit !== 'kg' && unit !== 'jin') throw aiError('AI_INPUT_INVALID', '体重单位只能是 kg 或 jin', 400);
    const weight = normalizeWeightKg(unit === 'jin' ? Number(rawWeight) / 2 : Number(rawWeight));
    const date = normalizeRecordDate(f.record_date || weightToday());
    const note = normalizeNote(f.note);
    const existing = await storage.weight.findRecordByMemberDate(member.id, date);
    const body = {
      member_id: member.id, weight, record_date: date, note,
      expected_mode: existing ? 'update' : 'create'
    };
    if (existing) {
      body.existing_record_id = existing.id;
      body.expected_weight_kg = Number(existing.weight);
      body.expected_note = existing.note || '';
    }
    const payload = await callBusiness(ai, addRecord, confirmedBody(ai, body));
    return result(payload.message || '体重已记录', {
      ...refresh('weight'), duplicated: !!payload.duplicated, id: payload.id || existing?.id || null
    });
  }

  if (intent.action === 'delete_record') {
    const records = await allOwnedWeightRecords(ai);
    const picked = resolveTarget(records, intent, { type: 'weight_record', label: '体重记录' });
    if (picked.response) return picked.response;
    const payload = await callBusiness(ai, removeRecord, confirmedBody(ai, {}),
      { id: String(picked.item.id) }, 'DELETE');
    return result(payload.message || '体重记录已删除，且不可撤销。', {
      ...refresh('weight'), duplicated: !!payload.duplicated
    });
  }

  const members = await ownedWeightMembers(ai);
  const picked = resolveTarget(members, intent, { type: 'member', label: '成员' });
  if (picked.response) return picked.response;
  const member = picked.item;

  if (intent.action === 'delete_member') {
    const payload = await callBusiness(ai, removeMember, confirmedBody(ai, {}),
      { id: String(member.id) }, 'DELETE');
    return result(payload.message || `已移除成员“${member.name}”，历史记录保留。`, {
      ...refresh('weight'), duplicated: !!payload.duplicated,
      undo: payload.undo || null
    });
  }

  const body = {};
  if (hasField(f, 'new_name') || hasField(f, 'name')) {
    body.name = f.new_name !== undefined ? f.new_name : f.name;
  }
  if (hasField(f, 'disabled')) body.disabled = f.disabled;
  const payload = await callBusiness(ai, updateMember, confirmedBody(ai, body),
    { id: String(member.id) }, 'PUT');
  return result(payload.message || `成员“${member.name}”已更新。`, {
    ...refresh('weight'), duplicated: !!payload.duplicated
  });
}

async function writeFund(ai, intent) {
  const { storage, dc } = ai;
  const f = intent.fields;

  if (intent.action === 'create') {
    const code = String(f.code || '');
    if (!/^[0-9]{6}$/.test(code)) throw aiError('AI_INPUT_INVALID', '请填写 6 位基金代码', 400);
    const mode = f.mode === 'amount' || f.mode === 'shares'
      ? f.mode : (f.shares !== undefined ? 'shares' : 'amount');
    const body = {
      code, name: f.name || intent.targetQuery || '', mode,
      allow_duplicate: !!f.allow_duplicate
    };
    if (mode === 'amount') {
      body.amount = Number(f.amount);
      body.buyNav = f.buy_nav === undefined ? f.nav : f.buy_nav;
      body.buyDate = f.buy_date || null;
      if (body.buyNav === undefined || body.buyNav === null || body.buyNav === '') {
        const resolved = await resolveBuyNavByDate(storage, code, body.buyDate || undefined);
        if (resolved.err) throw aiError('AI_NAV_REQUIRED', `未执行：${resolved.err}`, 422);
        body.buyNav = resolved.nav;
      }
    } else {
      body.shares = Number(f.shares);
      body.cost_nav = Number(f.cost_nav);
    }
    const payload = await callBusiness(ai, createFund, confirmedBody(ai, body));
    return result(payload.message || '持仓已添加', {
      ...refresh('fund'), duplicated: !!payload.duplicated, id: payload.id || null
    });
  }

  if (intent.action === 'strategy') {
    const payload = await callBusiness(ai, setStrategy, confirmedBody(ai, {
      content: typeof f.content === 'string' ? f.content : ''
    }), {}, 'PUT');
    return result(payload.message || '投资策略已保存。', {
      ...refresh('fund'), duplicated: !!payload.duplicated
    });
  }

  const funds = (await storage.fund.listByUser(dc.uid)).map(x => ({
    ...x, label: `${x.name || x.code}（${x.code}）`
  }));
  const activeOnly = intent.action === 'buy' || intent.action === 'sell';
  const picked = resolveTarget(funds.filter(x => !activeOnly || !x.archived), intent,
    { type: 'fund', label: '基金持仓' });
  if (picked.response) return picked.response;
  const fund = picked.item;

  if (intent.action === 'buy') {
    let buyNav = f.buy_nav === undefined ? f.nav : f.buy_nav;
    const buyDate = f.buy_date || null;
    if (buyNav === undefined || buyNav === null || buyNav === '') {
      const resolved = await resolveBuyNavByDate(storage, fund.code, buyDate || undefined);
      if (resolved.err) throw aiError('AI_NAV_REQUIRED', `未执行：${resolved.err}`, 422);
      buyNav = resolved.nav;
    }
    const payload = await callBusiness(ai, buyFund, confirmedBody(ai, {
      amount: Number(f.amount), buyNav, buyDate,
      expected_shares: Number(fund.shares), expected_cost_nav: Number(fund.cost_nav)
    }), { id: String(fund.id) });
    return result(payload.message || '加仓已记账', {
      ...refresh('fund'), duplicated: !!payload.duplicated, id: fund.id
    });
  }

  if (intent.action === 'sell') {
    const payload = await callBusiness(ai, updateFund, confirmedBody(ai, {
      sell_mode: f.sell_mode,
      amount: f.amount,
      shares: f.shares,
      nav: f.nav,
      buy_nav: f.buy_nav
    }), { id: String(fund.id) }, 'PUT');
    return result(payload.message || '减仓已记账；这不是真实交易，不可自动撤销。', {
      ...refresh('fund'), duplicated: !!payload.duplicated
    });
  }

  const payload = await callBusiness(ai, removeFund, confirmedBody(ai, {}),
    { id: String(fund.id) }, 'DELETE');
  return result(payload.message || '持仓已删除，且不可撤销。', {
    ...refresh('fund'), duplicated: !!payload.duplicated
  });
}

function walletLabel(w) {
  return `${w.name}（${w.type}）`;
}

async function writeAsset(ai, intent) {
  const { storage, dc } = ai;
  const f = intent.fields;

  if (intent.action === 'create_wallet') {
    if (!WALLET_TYPES.includes(f.type)) throw aiError('AI_INPUT_INVALID', '钱包类型非法', 400);
    const payload = await callBusiness(ai, createWallet, confirmedBody(ai, {
      type: f.type,
      name: f.name || f.new_name || intent.targetQuery,
      owner_name: f.owner_name || '',
      allow_duplicate: !!f.allow_duplicate
    }));
    return result(payload.message || '钱包已创建', {
      ...refresh('asset'), duplicated: !!payload.duplicated, id: payload.id || null
    });
  }

  const wallets = (await storage.asset.listWallets(dc.uid)).map(w => ({ ...w, label: walletLabel(w) }));

  if (intent.action === 'update_wallet' || intent.action === 'delete_wallet') {
    const picked = resolveTarget(wallets, intent, { type: 'wallet', label: '钱包' });
    if (picked.response) return picked.response;
    const wallet = picked.item;
    if (intent.action === 'delete_wallet') {
      const payload = await callBusiness(ai, removeWallet, confirmedBody(ai, {}),
        { id: String(wallet.id) }, 'DELETE');
      return result(payload.message || '钱包及其月度记录已删除，且不可撤销。', {
        ...refresh('asset'), duplicated: !!payload.duplicated
      });
    }
    const body = {};
    if (hasField(f, 'new_name') || hasField(f, 'name')) {
      body.name = f.new_name !== undefined ? f.new_name : f.name;
    }
    if (hasField(f, 'type')) body.type = f.type;
    if (hasField(f, 'owner_name')) body.owner_name = f.owner_name;
    if (hasField(f, 'archived')) body.archived = f.archived;
    const payload = await callBusiness(ai, updateWallet, confirmedBody(ai, body),
      { id: String(wallet.id) }, 'PUT');
    return result(payload.message || '钱包已更新。', {
      ...refresh('asset'), duplicated: !!payload.duplicated
    });
  }

  if (intent.action === 'save_record') {
    const activeWallets = wallets.filter(w => !w.archived);
    const picked = resolveTarget(activeWallets, intent, { type: 'wallet', label: '钱包' });
    if (picked.response) return picked.response;
    const wallet = picked.item;
    const month = f.month ? normalizeAiMonth(f.month, '记录月份') : currentAssetMonth();
    const existing = await storage.asset.listRecordsForMonth(wallet.id, dc.uid, month);

    if (existing.length > 1 && f.append !== true) {
      const records = existing.map(r => ({
        ...r, label: `${wallet.name} ${r.month} 余额 ${r.balance}`
      }));
      return candidatesResponse(
        `${wallet.name}在 ${month} 有 ${existing.length} 条记录。请选择要更正的一条；若要追加，请明确说“追加一条”。本次尚未写入。`,
        records, intent, { action: 'update_record', type: 'wallet_record', extraPending: { month } }
      );
    }

    if (existing.length === 1 && f.append !== true) {
      const record = existing[0];
      const body = {
        ai_action: 'update_record', mode: 'update', month, wallet_id: wallet.id,
        expected: {
          month: record.month,
          balance: Number(record.balance || 0),
          principal: Number(record.principal || 0),
          profit: Number(record.profit || 0),
          wallet_type: wallet.type
        }
      };
      if (wallet.type === 'investment') {
        body.total = f.total !== undefined ? f.total : f.balance;
        body.profit = f.profit !== undefined ? f.profit : record.profit;
      } else {
        body.balance = f.balance;
      }
      const payload = await callBusiness(ai, updateAssetRecord, confirmedBody(ai, body),
        { id: String(record.id) }, 'PUT');
      return result(payload.message || '月度记录已更正。', {
        ...refresh('asset'), duplicated: !!payload.duplicated
      });
    }

    const body = {
      wallet_id: wallet.id, month,
      mode: existing.length ? 'append' : 'create',
      expected_existing_count: existing.length,
      expected_wallet_type: wallet.type,
      allow_multiple: existing.length > 0
    };
    if (wallet.type === 'investment') {
      body.total = f.total !== undefined ? f.total : f.balance;
      body.profit = f.profit;
    } else {
      body.balance = f.balance;
    }
    const payload = await callBusiness(ai, saveAssetRecord, confirmedBody(ai, body));
    return result(payload.message || '月度记录已保存', {
      ...refresh('asset'), duplicated: !!payload.duplicated, id: payload.id || null
    });
  }

  const rows = await storage.asset.listRecords(dc.uid);
  const walletById = new Map(wallets.map(w => [Number(w.id), w]));
  const records = rows.map(r => {
    const w = walletById.get(Number(r.wallet_id));
    return { ...r, label: `${w ? w.name : '钱包'} ${r.month} 余额 ${r.balance}` };
  });
  const picked = resolveTarget(records, intent, { type: 'wallet_record', label: '月度记录' });
  if (picked.response) return picked.response;
  const record = picked.item;
  const wallet = walletById.get(Number(record.wallet_id));

  if (intent.action === 'delete_record') {
    const payload = await callBusiness(ai, removeAssetRecord, confirmedBody(ai, {}),
      { id: String(record.id) }, 'DELETE');
    return result(payload.message || '月度记录已删除，且不可撤销。', {
      ...refresh('asset'), duplicated: !!payload.duplicated
    });
  }

  const body = {
    ai_action: 'update_record', mode: 'update',
    month: f.month ? normalizeAiMonth(f.month, '新记录月份') : record.month,
    wallet_id: record.wallet_id,
    expected: {
      month: record.month,
      balance: Number(record.balance || 0),
      principal: Number(record.principal || 0),
      profit: Number(record.profit || 0),
      wallet_type: wallet.type
    }
  };
  if (wallet.type === 'investment') {
    body.total = f.total !== undefined ? f.total : (f.balance !== undefined ? f.balance : record.balance);
    body.profit = f.profit !== undefined ? f.profit : record.profit;
  } else {
    body.balance = f.balance !== undefined ? f.balance : record.balance;
  }
  const payload = await callBusiness(ai, updateAssetRecord, confirmedBody(ai, body),
    { id: String(record.id) }, 'PUT');
  return result(payload.message || '月度记录已更新。', {
    ...refresh('asset'), duplicated: !!payload.duplicated
  });
}

async function resolveMonitorChannel(storage, userId, f) {
  if (!hasField(f, 'channel')) return undefined;
  if (f.channel === null || f.channel === '') return null;
  const name = String(f.channel);
  const channels = await storage.notify.listByUser(userId);
  const matched = channels.filter(c => (c.name || '') === name);
  if (matched.length !== 1) throw aiError('AI_INPUT_INVALID', '通知渠道不存在或名称不唯一，本次未执行', 400);
  return matched[0].id;
}

async function writeMonitor(ai, intent, message) {
  const { storage, auth } = ai;
  const f = intent.fields;

  if (intent.action === 'create') {
    const { url, sanitizedText } = resolveDraftUrl(message || '', '');
    const normalized = normalizeModelDraft({ name: f.name, return_type: f.return_type }, sanitizedText, url);
    const channelId = await resolveMonitorChannel(storage, auth.user_id, f);
    const payload = await callBusiness(ai, createTask, confirmedBody(ai, {
      name: normalized.fields.name, url, return_type: normalized.fields.return_type,
      channel_id: channelId ?? null,
      enabled: f.enabled === undefined ? false : !!f.enabled,
      allow_duplicate: !!f.allow_duplicate
    }));
    return result(payload.message || '监控任务已创建', {
      ...refresh('monitor'), duplicated: !!payload.duplicated, id: payload.id || null
    });
  }

  const tasks = (await storage.monitor.listByUser(auth.user_id)).map(t => ({
    ...t, label: t.name || '未命名监控'
  }));
  const picked = resolveTarget(tasks, intent, { type: 'monitor', label: '监控任务' });
  if (picked.response) return picked.response;
  const task = picked.item;

  if (intent.action === 'delete') {
    const payload = await callBusiness(ai, removeTask, confirmedBody(ai, {}),
      { id: String(task.id) }, 'DELETE');
    return result(payload.message || '监控任务已删除，且不可撤销。', {
      ...refresh('monitor'), duplicated: !!payload.duplicated
    });
  }

  let url = task.url;
  if (message && message.includes('://')) url = resolveDraftUrl(message, '').url;
  const channelId = await resolveMonitorChannel(storage, auth.user_id, f);
  const payload = await callBusiness(ai, updateTask, confirmedBody(ai, {
    name: f.new_name !== undefined ? f.new_name : (f.name !== undefined ? f.name : task.name),
    url,
    return_type: f.return_type === 'html' ? 'html' : (f.return_type === 'text' ? 'text' : task.return_type),
    channel_id: channelId === undefined ? (task.channel_id ?? null) : channelId,
    enabled: f.enabled === undefined ? !!task.enabled : !!f.enabled
  }), { id: String(task.id) }, 'PUT');
  return result(payload.message || `监控“${task.name}”已更新。`, {
    ...refresh('monitor'), duplicated: !!payload.duplicated
  });
}

function todoCandidate(row) {
  return { ...row, label: row.title || `任务 #${row.id}` };
}

/**
 * 多天计划：一轮意图产出的受限 items 顺序转调既有 createTodo AI 分支。
 * 不绕过权限/事务/收据，不自己写 SQL/storage；每条使用确定性派生的独立 client_request_id，
 * 同一轮重复执行时逐条命中既有幂等重放。某条失败即停止后续创建，已成功条目不回滚，结果如实聚合。
 */
/**
 * 多天计划按天纯函数分组：按 due_date 稳定分组，保持条目原始先后与组内顺序；
 * 组按首次出现的日期排序；返回 [{ date, items: [] }]。不写入、不依赖宿主。
 */
export function groupPlanDays(items) {
  const groups = [];
  const groupIndexByDate = new Map();
  for (const item of items) {
    const date = item.due_date;
    if (!groupIndexByDate.has(date)) {
      groupIndexByDate.set(date, groups.length);
      groups.push({ date, items: [] });
    }
    groups[groupIndexByDate.get(date)].items.push(item);
  }
  // YYYY-MM-DD 可直接字典序，保留最早的 7 天；组内条目顺序与条目原始先后保持不变（稳定分组）。
  groups.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  return groups;
}

/**
 * 多天计划主任务优先级：取组内最高优先级，全 null 则为 null。
 */
export function maxPlanPriority(groupItems) {
  let p = null;
  for (const it of groupItems) {
    if (it.priority != null && (p === null || it.priority > p)) p = it.priority;
  }
  return p;
}

async function createTodoPlan(ai, intent, items, createTodoFn = createTodo) {
  // owner 2026-12-24 定「天数、每天条数都让 AI 自定，不给限制」：这两个只是服务端防滥用的兜底，
  // 提示词不出现具体数字；正常计划（两周内、每天若干条）不会被触到，触顶时如实说明而非静默丢弃。
  const MAX_DAYS = 14;
  const MAX_TOTAL_WRITES = 60;

  const planTitle = (intent.fields && intent.fields.title !== undefined && intent.fields.title !== null)
    ? String(intent.fields.title).trim()
    : '';
  const category = (intent.fields && intent.fields.category !== undefined && intent.fields.category !== null)
    ? String(intent.fields.category)
    : null;

  // 超出兜底天数的天先截掉，截了多少要在结果里如实说明，不静默。
  const allGroups = groupPlanDays(items);
  const planGroups = allGroups.slice(0, MAX_DAYS);
  const droppedDays = Math.max(0, allGroups.length - MAX_DAYS);

  const outcomes = [];
  let writes = 0;
  let failedIndex = null; // 1-based 步索引
  let stop = false;
  let stopWrites = false; // 总写入上限触顶，跳出外层天循环

  const record = ({ kind, status, id, title, due_date, reason, day }) => {
    outcomes.push({
      kind, status, id: id == null ? null : id, title: title || '', due_date: due_date || null,
      reason: reason || '', day: day == null ? null : day
    });
    writes++;
    if (status === 'failed' && failedIndex === null) failedIndex = outcomes.length;
  };

  const fmtCNDate = (date) => {
    const m = Number(date.slice(5, 7));
    const d = Number(date.slice(8, 10));
    return `${m}月${d}日`;
  };

  const maxPriority = (groupItems) => {
    let p = null;
    for (const it of groupItems) {
      if (it.priority != null && (p === null || it.priority > p)) p = it.priority;
    }
    return p;
  };

  for (let g = 0; g < planGroups.length && !stop && !stopWrites; g++) {
    const group = planGroups[g];
    const dayNo = g + 1;
    const mainTitle = planTitle ? `${planTitle} · ${fmtCNDate(group.date)}` : `${fmtCNDate(group.date)} 计划`;

    const dayRequestId = await deriveTodoPlanDayRequestId({
      requestPrefix: ai.body.agent_request_prefix || '',
      clientRequestId: ai.body.client_request_id || '',
      date: group.date
    });
    const mainBody = {
      ...confirmedBody(ai, {
        title: mainTitle,
        parent_id: null,
        due_date: group.date,
        priority: maxPriority(group.items),
        category
      }),
      client_request_id: dayRequestId
    };

    let parsedMainId = null;
    try {
      const payload = await callBusiness(ai, createTodoFn, mainBody);
      const rawMainId = payload.id ?? null;
      // createTodo 返回 id 可能是数字（INTEGER PRIMARY KEY AUTOINCREMENT），不强制字符串；
      // 只做空值与安全整数防御，非法则不挂子任务、不降级为顶层任务、停止后续天。
      parsedMainId = Number(rawMainId);
      if (rawMainId == null || !Number.isSafeInteger(parsedMainId) || parsedMainId <= 0) {
        // 主任务 id 非法：不挂子任务、不降级为顶层任务、停止后续天。
        record({
          kind: 'day', status: 'failed', id: null, title: mainTitle, due_date: group.date,
          reason: '主任务未能确认，其子任务本次未创建', day: dayNo
        });
        failedIndex = outcomes.length;
        stop = true;
        break;
      }
      record({
        kind: 'day', status: payload.duplicated ? 'duplicated' : 'created', id: parsedMainId,
        title: mainTitle, due_date: group.date, day: dayNo
      });
    } catch (err) {
      record({
        kind: 'day', status: 'failed', id: null, title: mainTitle, due_date: group.date,
        reason: (err && err.message) || '写入被拒绝', day: dayNo
      });
      stop = true;
      break;
    }

    for (let i = 0; i < group.items.length && !stop && !stopWrites; i++) {
      const item = group.items[i];
      if (writes >= MAX_TOTAL_WRITES) { // 总写入上限，触顶后不再建主任务与子任务
        stopWrites = true;
        break;
      }
      const taskRequestId = await deriveTodoPlanTaskRequestId({
        requestPrefix: ai.body.agent_request_prefix || '',
        clientRequestId: ai.body.client_request_id || '',
        date: group.date,
        index: i
      });
      const childBody = {
        ...confirmedBody(ai, {
          title: item.title,
          parent_id: parsedMainId,
          priority: item.priority === undefined ? null : item.priority,
          category: null,
          alarm_minute: item.alarm_minute
        }),
        due_date: null,
        client_request_id: taskRequestId
      };
      try {
        const payload = await callBusiness(ai, createTodoFn, childBody);
        record({
          kind: 'task', status: payload.duplicated ? 'duplicated' : 'created', id: payload.id ?? null,
          title: item.title, due_date: null, day: dayNo
        });
      } catch (err) {
        record({
          kind: 'task', status: 'failed', id: null, title: item.title, due_date: null,
          reason: (err && err.message) || '写入被拒绝', day: dayNo
        });
        stop = true;
      }
    }
  }

  const createdCount = outcomes.filter(o => o.status === 'created').length;
  const duplicatedCount = outcomes.filter(o => o.status === 'duplicated').length;
  const dayCount = outcomes.filter(o => o.kind === 'day' && (o.status === 'created' || o.status === 'duplicated')).length;
  const childCount = outcomes.filter(o => o.kind === 'task' && (o.status === 'created' || o.status === 'duplicated')).length;
  const failed = outcomes.find(o => o.status === 'failed');

  const detail = outcomes.map((o, idx) => {
    const state = o.status === 'created' ? '已创建'
      : o.status === 'duplicated' ? '此前已创建，未重复写入'
        : `失败：${o.reason}`;
    const prefix = o.kind === 'day' ? `[主任务 ${o.day}] ` : `    [子任务] `;
    return `${prefix}${o.due_date ? `[${o.due_date}] ` : ''}${o.title}（${state}）`;
  }).join('\n');

  const droppedDaysNote = droppedDays > 0
    ? `另有 ${droppedDays} 天超出单次计划天数上限未创建，可让 AI 分两次安排。`
    : '';
  let headline;
  if (failed) {
    const dayMsg = failed.day != null ? `第 ${failed.day} 天` : `第 ${failedIndex} 步`;
    headline = `多天计划未全部完成：成功创建 ${dayCount} 个主任务、${childCount} 条当天动作`
      + (duplicatedCount ? `，另有 ${duplicatedCount} 条此前已创建（未重复写入）` : '')
      + `；${dayMsg} 失败：${failed.reason}，已停止后续创建（已成功条目不回滚）。`;
  } else if (stopWrites) {
    headline = `已按天建 ${dayCount} 个主任务、共 ${childCount} 条当天动作；因单次总写入上限 ${MAX_TOTAL_WRITES} 次，本次安排到第 ${dayCount} 天，可让 AI 接着排后面的天。`;
  } else if (createdCount === 0) {
    headline = `这些计划待办此前均已创建，本次没有重复写入。`;
  } else if (duplicatedCount > 0) {
    headline = `已按天建 ${dayCount} 个主任务，共 ${childCount} 条当天动作，另有 ${duplicatedCount} 条此前已创建（未重复写入）。`;
  } else {
    headline = `已按天建 ${dayCount} 个主任务，共 ${childCount} 条当天动作：`;
  }
  // 模型对安排天数/条数的一句说明（write 意图通常为 null），随聚合消息落会话历史，便于后续轮次如实回答。
  const modelNote = typeof intent.reply === 'string' ? intent.reply.trim() : '';
  const message = [modelNote, headline, droppedDaysNote, detail].filter(Boolean).join('\n');

  return result(message, {
    ...refresh('todo'),
    plan: true,
    created_count: createdCount,
    duplicated_count: duplicatedCount,
    total_count: items.length,
    processed_count: outcomes.length,
    failed_index: failedIndex,
    ids: outcomes.filter(o => o.id != null).map(o => o.id),
    day_count: dayCount,
    child_count: childCount
  });
}

async function writeTodo(ai, intent) {
  const { storage, dc } = ai;
  const f = intent.fields;

  if (intent.action === 'create') {
    if (Array.isArray(intent.planItems) && intent.planItems.length) {
      return await createTodoPlan(ai, intent, intent.planItems);
    }
    let parentId = intent.choiceTargetId || null;
    if (!parentId && f.parent_query) {
      const rows = (await storage.todo.listVisibleForUser(dc.uid))
        .filter(t => !t._ghost).map(todoCandidate);
      const picked = resolveTarget(rows, { ...intent, targetQuery: f.parent_query },
        { type: 'todo_parent', label: '父任务', action: 'create' });
      if (picked.response) return picked.response;
      parentId = picked.item.id;
    }
    const payload = await callBusiness(ai, createTodo, confirmedBody(ai, {
      title: f.title || intent.targetQuery,
      parent_id: parentId,
      due_date: f.due_date || null,
      priority: f.priority === undefined ? null : f.priority,
      category: f.category || null,
      alarm_minute: normalizeAiAlarmMinute(f.alarm_minute)
    }));
    return result(payload.message || '任务已添加', {
      ...refresh('todo'), duplicated: !!payload.duplicated, id: payload.id || null
    });
  }

  const rows = (await storage.todo.listVisibleForUser(dc.uid))
    .filter(t => !t._ghost).map(todoCandidate);
  const picked = resolveTarget(rows, intent, { type: 'todo', label: '待办任务' });
  if (picked.response) return picked.response;
  const todo = picked.item;
  const params = { id: String(todo.id) };

  if (intent.action === 'delete') {
    const payload = await callBusiness(ai, removeTodo, confirmedBody(ai, {}), params, 'DELETE');
    return result(payload.message || '任务已删除且不可撤销。', {
      ...refresh('todo'), duplicated: !!payload.duplicated
    });
  }

  if (intent.action === 'set_done') {
    if (!hasField(f, 'done')) throw aiError('AI_INPUT_INVALID', '请说明完成还是取消完成', 400);
    const payload = await callBusiness(ai, toggleTodo,
      confirmedBody(ai, { done: !!f.done }), params, 'PUT');
    return result(payload.message || '任务状态已更新。', {
      ...refresh('todo'), duplicated: !!payload.duplicated
    });
  }

  const body = {};
  ['title', 'due_date', 'priority', 'category', 'note'].forEach(key => {
    if (hasField(f, key)) body[key] = f[key];
  });
  if (hasField(f, 'alarm_minute')) body.alarm_minute = normalizeAiAlarmMinute(f.alarm_minute);
  const payload = await callBusiness(ai, updateTodo, confirmedBody(ai, body), params, 'PUT');
  return result(payload.message || '任务已更新。', {
    ...refresh('todo'), duplicated: !!payload.duplicated
  });
}

async function executeAgentWrite(ai, intent, message) {
  if (intent.module === 'weight') return await writeWeight(ai, intent);
  if (intent.module === 'fund') return await writeFund(ai, intent);
  if (intent.module === 'asset') return await writeAsset(ai, intent);
  if (intent.module === 'monitor') return await writeMonitor(ai, intent, message);
  if (intent.module === 'todo') return await writeTodo(ai, intent);
  throw aiError('AI_INPUT_INVALID', '不支持的业务模块', 400);
}

export { executeAgentWrite, createTodoPlan };
