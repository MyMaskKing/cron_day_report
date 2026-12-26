/**
 * 体重 AI：context/draft/analyze，以及现有成员、记录 API 的严格确认分支。
 * 模型输出只作为待校验字段；目标归属、预期旧值、单位和幂等均以服务端为准。
 */

import {
  registerAiModule,
  aiErrorResponse,
  prepareAiWriteConfirmation,
  prepareAiActionReceipt,
  executeAiRowMutation,
  resolveAiProvider,
  consumeProviderRateLimit
} from './ai.api.js';
import { json } from '../router.js';
import {
  aiError,
  isAiError,
  requiredText,
  booleanValue,
  normalizeClientRequestId,
  buildConfirmedActionHash,
  sameAiRequestHash,
  normalizeAnalysisOutput,
  requestJsonWithRetry,
  withAiHistory
} from '../services/ai-common.service.js';
import { requestChatCompletion } from '../services/ai-provider.service.js';
import {
  weightToday,
  normalizeMemberId,
  normalizeAnalyzeRequest,
  normalizeMemberName,
  normalizeNote,
  normalizeRecordDate,
  normalizeWeightKg,
  buildWeightAnalysis,
  buildDraftMessages,
  parseDraftModelOutput,
  buildAnalysisMessages
} from '../services/ai-weight.service.js';

function newRequestId() {
  return crypto.randomUUID().replace(/-/g, '');
}

function contextSummary(ai, aggregateOnly = !!ai.dc.shared) {
  const ownerName = ai.dc.shared
    ? (ai.dc.owner && (ai.dc.owner.nickname || ai.dc.owner.username)) || '共享数据主人'
    : (ai.auth.nickname || ai.auth.username || '我的数据');
  return {
    shared: !!ai.dc.shared,
    owner_name: ownerName,
    aggregate_only: !!aggregateOnly
  };
}

async function ownerWeightUnit(storage, uid) {
  const user = await storage.users.findById(uid);
  return user && user.weight_unit === 'kg' ? 'kg' : 'jin';
}

async function assertWritableMember(ai, memberId) {
  const { storage, dc } = ai;
  const member = await storage.weight.findMember(memberId);
  if (!member || !(await storage.weight.canAccessMember(dc.uid, memberId))) {
    throw aiError('AI_TARGET_NOT_FOUND', '成员不存在或无权访问', 404);
  }
  if (member.archived || member.disabled) {
    throw aiError('AI_TARGET_CHANGED', '该成员已停用或移除，不能记录体重', 409);
  }
  return member;
}

async function context(ai) {
  const { storage, dc } = ai;
  const [members, unit] = await Promise.all([
    storage.weight.listMembers(dc.uid),
    ownerWeightUnit(storage, dc.uid)
  ]);
  const active = members.filter(m => !m.disabled && !m.archived);
  const self = active.find(m => !m.shared && m.is_self)
    || active.find(m => !m.shared)
    || active[0]
    || null;
  return {
    ready: true,
    context: contextSummary(ai),
    capabilities: {
      analysis: true,
      actions: active.length ? ['create_member', 'record'] : ['create_member']
    },
    targets: active.map(m => ({
      id: m.id,
      label: m.name,
      type: 'member',
      shared: !!m.shared,
      aggregate_only: !!ai.dc.shared || !!m.shared,
      writable: true
    })),
    defaults: {
      member_id: self ? self.id : null,
      days: 30,
      scope: 'member',
      weight_unit: unit,
      today: weightToday()
    },
    message: active.length ? '' : '还没有可记录的成员，可先新建成员；AI 不会自动创建。'
  };
}

function buildModelMessages(ai, messages) {
  return withAiHistory([
    { role: 'system', content: messages.system },
    { role: 'user', content: messages.user }
  ], ai.body.history, { summary: ai.conversationSummary });
}

async function callModel(ai, messages, maxTokens = 900) {
  const provider = await resolveAiProvider(ai);
  await consumeProviderRateLimit(ai);
  const result = await requestChatCompletion({
    env: ai.env,
    baseUrl: provider.baseUrl,
    model: provider.model,
    apiKey: provider.apiKey,
    messages: buildModelMessages(ai, messages),
    maxTokens
  });
  return result;
}

function draftResponse(ai, action, draft, extra = {}) {
  const missingFields = extra.missing_fields || [];
  return {
    request_id: newRequestId(),
    module: 'weight',
    action,
    draft,
    valid: missingFields.length === 0,
    missing_fields: missingFields,
    warnings: extra.warnings || [],
    context: contextSummary(ai, extra.aggregate_only === undefined ? !!ai.dc.shared : !!extra.aggregate_only),
    ...extra
  };
}

async function draft(ai) {
  const action = ai.body.action;
  if (action !== 'create_member' && action !== 'record') {
    throw aiError('AI_INPUT_INVALID', '不支持的体重操作', 400);
  }
  const text = requiredText(ai.body.text, 4000, '内容');
  const defaultUnit = await ownerWeightUnit(ai.storage, ai.dc.uid);
  let member = null;
  if (action === 'record') {
    const memberId = normalizeMemberId(ai.body.target_id, '记录成员');
    member = await assertWritableMember(ai, memberId);
  }

  const completion = await callModel(ai, buildDraftMessages({ action, text, defaultUnit }), 700);
  const parsed = parseDraftModelOutput(action, completion.content, defaultUnit, {
    truncated: completion.finishReason === 'length'
  });

  if (action === 'create_member') {
    if (!parsed.name) {
      return draftResponse(ai, action, parsed, {
        missing_fields: ['成员名称'],
        warnings: []
      });
    }
    const [archived, active] = await Promise.all([
      ai.storage.weight.findArchivedByName(ai.dc.uid, parsed.name),
      ai.storage.weight.findActiveByName(ai.dc.uid, parsed.name)
    ]);
    const warnings = [];
    if (archived) {
      warnings.push({
        code: 'WEIGHT_ARCHIVED_MEMBER_FOUND',
        message: `发现同名归档成员“${archived.name}”。只有明确选择恢复，才会恢复该成员及历史记录。`
      });
    }
    if (active) {
      warnings.push({
        code: 'WEIGHT_NAME_DUPLICATE',
        message: '已有同名启用成员。只有明确选择“仍要创建同名成员”后才会新建。'
      });
    }
    return draftResponse(ai, action, parsed, {
      warnings,
      needConfirm: !!archived,
      archivedId: archived ? archived.id : null,
      archivedName: archived ? archived.name : null,
      duplicateName: !!active
    });
  }

  const existing = await ai.storage.weight.findRecordByMemberDate(member.id, parsed.record_date);
  const mode = existing ? 'update' : 'create';
  const oldWeight = existing ? Number(existing.weight) : null;
  const oldNote = existing ? (existing.note || '') : '';
  const warnings = existing ? [{
    code: 'WEIGHT_RECORD_WILL_OVERWRITE',
    message: `该成员在 ${parsed.record_date} 已有记录，确认后会把旧体重和备注替换为预览中的新值。`
  }] : [];
  return draftResponse(ai, action, {
    ...parsed,
    member_id: member.id,
    expected_mode: mode,
    existing_record_id: existing ? existing.id : null,
    old_weight_kg: oldWeight,
    old_note: oldNote
  }, {
    aggregate_only: !!ai.dc.shared || Number(member.user_id) !== Number(ai.dc.uid),
    missing_fields: parsed.weight_kg === null ? ['体重'] : [],
    warnings
  });
}

async function analyze(ai) {
  const request = normalizeAnalyzeRequest(ai.body);
  const { storage, dc } = ai;
  if (request.memberId) await assertWritableMember(ai, request.memberId);
  const [members, records] = await Promise.all([
    storage.weight.listMembers(dc.uid),
    storage.weight.listRecords(dc.uid)
  ]);
  const result = buildWeightAnalysis({
    members,
    records,
    days: request.days,
    startDate: request.startDate,
    endDate: request.endDate,
    scope: request.scope,
    memberId: request.memberId,
    dcShared: !!dc.shared
  });
  const context = contextSummary(ai, result.sharedAggregateOnly);
  if (result.empty) {
    return { ...result, context };
  }

  const provider = await resolveAiProvider(ai);
  const messages = buildModelMessages(ai, buildAnalysisMessages({
    snapshot: result.snapshot,
    question: request.question
  }));
  // 只读分析：坏 JSON/截断由封装追加纠偏提示重试 1 次（每次尝试都过限流）。
  const model = await requestJsonWithRetry({
    request: async (attemptMessages) => {
      await consumeProviderRateLimit(ai);
      const completion = await requestChatCompletion({
        env: ai.env,
        baseUrl: provider.baseUrl,
        model: provider.model,
        apiKey: provider.apiKey,
        messages: attemptMessages,
        maxTokens: 3500
      });
      return { content: completion.content, finishReason: completion.finishReason };
    },
    messages
  });
  const analysis = normalizeAnalysisOutput(model);
  return {
    empty: false,
    range: result.range,
    context,
    metrics: result.metrics,
    analysis,
    truncated: result.truncated,
    shared_aggregate_only: result.sharedAggregateOnly,
    warnings: [],
    disclaimer: result.disclaimer
  };
}

function changesOf(result) {
  return Number(result && result.meta && result.meta.changes || 0);
}

function sameReceipt(receipt, { authUid, dcUid, action, requestHash }) {
  return receipt
    && Number(receipt.auth_uid) === Number(authUid)
    && Number(receipt.dc_uid) === Number(dcUid)
    && receipt.module === 'weight'
    && receipt.action === action
    && sameAiRequestHash(receipt.request_hash, requestHash);
}

function duplicated(action) {
  const label = action === 'create_member' ? '成员已保存' : '记录已保存';
  return json({ success: true, duplicated: true, message: `${label}，本次重试未重复写入` });
}

async function rollbackReplayOrThrow(err, ai, receiptArgs) {
  const receipt = await ai.storage.aiAction.findByKey(receiptArgs.requestKey).catch(() => null);
  if (receipt) {
    if (sameReceipt(receipt, receiptArgs)) return duplicated(receiptArgs.action);
    throw aiError('IDEMPOTENCY_CONFLICT', '同一请求标识对应不同的写入内容，请刷新后重试', 409);
  }
  throw err;
}

async function prepareWrite(aiContextArgs) {
  const ai = await prepareAiWriteConfirmation(aiContextArgs);
  if (ai instanceof Response) return ai;
  // 确认不调用供应商，但仍要求 Key 可解密、主密钥可用；不消耗供应商限流。
  await resolveAiProvider(ai);
  return ai;
}

async function confirmMemberCreate({ request, env, body }) {
  const ai = await prepareWrite({ request, env, module: 'weight' });
  if (ai instanceof Response) return ai;
  const { storage, dc, auth } = ai;
  const name = normalizeMemberName(body.name);
  const clientRequestId = normalizeClientRequestId(body.client_request_id);
  const restore = body.restore === undefined ? false : booleanValue(body.restore, '恢复选择');
  const allowDuplicate = body.allow_duplicate === undefined
    ? false
    : booleanValue(body.allow_duplicate, '同名创建选择');
  const archivedId = restore ? normalizeMemberId(body.archived_id, '归档成员') : null;
  const target = restore ? { archived_id: archivedId } : null;
  const expected = restore ? { archived_name: name } : null;
  const fields = { name, restore, allow_duplicate: allowDuplicate };
  const requestHash = await buildConfirmedActionHash(body, {
    dcUid: dc.uid, module: 'weight', action: 'create_member', target, expected, fields
  });
  const receiptArgs = {
    storage, authUid: auth.user_id, dcUid: dc.uid, module: 'weight',
    action: 'create_member', clientRequestId, requestHash
  };
  if (restore) {
    // 重放时成员已恢复，不能再要求 archived=1；但归属与名称必须在收据查询前重验。
    const owned = await storage.weight.findMember(archivedId);
    if (!owned || Number(owned.user_id) !== Number(dc.uid)) {
      throw aiError('AI_TARGET_NOT_FOUND', '归档成员不存在或无权访问', 404);
    }
    if (owned.name !== name) {
      throw aiError('AI_TARGET_CHANGED', '成员名称已变化，请重新生成草稿', 409);
    }
  }
  const prepared = await prepareAiActionReceipt(receiptArgs);
  if (prepared.receipt) return duplicated('create_member');

  if (restore) {
    const archived = await storage.weight.findArchivedByName(dc.uid, name);
    if (!archived || Number(archived.id) !== archivedId) {
      throw aiError('AI_TARGET_CHANGED', '同名归档成员已变化，请重新生成草稿', 409);
    }
  } else {
    const archived = await storage.weight.findArchivedByName(dc.uid, name);
    if (archived) {
      return json({
        success: true,
        needConfirm: true,
        archivedId: archived.id,
        archivedName: archived.name
      });
    }
    const active = await storage.weight.findActiveByName(dc.uid, name);
    if (active && !allowDuplicate) {
      throw aiError('WEIGHT_NAME_DUPLICATE', '已有同名启用成员，请明确选择仍要创建', 409);
    }
  }

  const guard = restore
    ? storage.weight.aiMemberRestoreGuard(archivedId, dc.uid, name)
    : storage.weight.aiMemberCreateGuard(dc.uid, name, !allowDuplicate);
  const receiptStatement = storage.aiAction.buildInsertStatement(
    { ...receiptArgs, requestKey: prepared.requestKey },
    { guardSql: guard.sql, guardParams: guard.params }
  );
  const business = restore
    ? storage.weight.buildAiMemberRestoreStatement(archivedId, guard)
    : storage.weight.buildAiMemberInsertStatement(dc.uid, name, guard);
  let results;
  try {
    results = await storage.aiAction.batch([receiptStatement, business]);
  } catch (err) {
    return await rollbackReplayOrThrow(err, ai, {
      ...receiptArgs, requestKey: prepared.requestKey, requestHash
    });
  }
  if (!changesOf(results[0]) || !changesOf(results[1])) {
    const archived = await storage.weight.findArchivedByName(dc.uid, name);
    if (!restore && archived) {
      return json({ success: true, needConfirm: true, archivedId: archived.id, archivedName: archived.name });
    }
    throw aiError('AI_TARGET_CHANGED', '成员状态已被其他操作改变，请重新生成草稿', 409);
  }
  return json({
    success: true,
    message: restore ? '已恢复成员及其历史记录' : '成员已添加',
    id: restore ? archivedId : Number(results[1].meta.last_row_id),
    restored: restore,
    duplicated: false
  });
}

function currentRecord(existing) {
  return existing ? {
    existing_record_id: Number(existing.id),
    old_weight_kg: Number(existing.weight),
    old_note: existing.note || ''
  } : null;
}

function recordChanged(code, message, existing) {
  const err = aiError(code, message, 409);
  err.current = currentRecord(existing);
  return err;
}

async function confirmRecord({ request, env, body }) {
  const ai = await prepareWrite({ request, env, module: 'weight' });
  if (ai instanceof Response) return ai;
  const { storage, dc, auth } = ai;
  const memberId = normalizeMemberId(body.member_id, '记录成员');
  const member = await assertWritableMember(ai, memberId);
  const weight = normalizeWeightKg(body.weight);
  const date = normalizeRecordDate(body.record_date);
  const note = normalizeNote(body.note);
  const mode = body.expected_mode;
  if (mode !== 'create' && mode !== 'update') {
    throw aiError('AI_INPUT_INVALID', '请选择新增或覆盖模式', 400);
  }
  const clientRequestId = normalizeClientRequestId(body.client_request_id);
  let recordId = null;
  let expectedWeight = null;
  let expectedNote = '';
  if (mode === 'update') {
    recordId = normalizeMemberId(body.existing_record_id, '原记录');
    expectedWeight = normalizeWeightKg(body.expected_weight_kg);
    expectedNote = normalizeNote(body.expected_note);
  }
  const target = { member_id: memberId };
  const expected = mode === 'create'
    ? { mode, existing_record_id: null, weight_kg: null, note: '' }
    : { mode, existing_record_id: recordId, weight_kg: expectedWeight, note: expectedNote };
  const fields = { weight_kg: weight, record_date: date, note };
  const requestHash = await buildConfirmedActionHash(body, {
    dcUid: dc.uid, module: 'weight', action: 'record', target, expected, fields
  });
  const receiptArgs = {
    storage, authUid: auth.user_id, dcUid: dc.uid, module: 'weight',
    action: 'record', clientRequestId, requestHash
  };
  const prepared = await prepareAiActionReceipt(receiptArgs);
  // 权限已在收据检查前重跑；成功后的重试不再要求旧值仍然等于首次写入前的值。
  if (prepared.receipt) return duplicated('record');

  let existing = await storage.weight.findRecordByMemberDate(memberId, date);
  if (mode === 'create' && existing) {
    throw recordChanged('AI_RECORD_CONFLICT', '该日期已有体重记录，未自动覆盖；请核对旧值后明确选择覆盖', existing);
  }
  if (mode === 'update') {
    const unchanged = existing
      && Number(existing.id) === recordId
      && Number(existing.weight) === expectedWeight
      && (existing.note || '') === expectedNote;
    if (!unchanged) {
      throw recordChanged('AI_TARGET_CHANGED', '原记录已被其他操作修改或删除，未覆盖；请核对当前值后重新选择', existing);
    }
  }

  const guard = storage.weight.aiRecordGuard({
    mode,
    memberId,
    userId: dc.uid,
    recordId,
    date,
    expectedWeight,
    expectedNote
  });
  const receiptStatement = storage.aiAction.buildInsertStatement(
    { ...receiptArgs, requestKey: prepared.requestKey },
    { guardSql: guard.sql, guardParams: guard.params }
  );
  const business = mode === 'create'
    ? storage.weight.buildAiRecordInsertStatement({
      memberId, ownerUid: member.user_id,
      weight, date, note
    }, guard)
    : storage.weight.buildAiRecordUpdateStatement({ recordId, weight, note }, guard);

  let results;
  try {
    results = await storage.aiAction.batch([receiptStatement, business]);
  } catch (err) {
    return await rollbackReplayOrThrow(err, ai, {
      ...receiptArgs, requestKey: prepared.requestKey, requestHash
    });
  }
  if (!changesOf(results[0]) || !changesOf(results[1])) {
    const member = await storage.weight.findMember(memberId);
    if (!member || !(await storage.weight.canAccessMember(dc.uid, memberId))) {
      throw aiError('AI_TARGET_NOT_FOUND', '成员不存在或无权访问', 404);
    }
    if (member.disabled || member.archived) {
      throw aiError('AI_TARGET_CHANGED', '该成员已停用或移除，未写入', 409);
    }
    existing = await storage.weight.findRecordByMemberDate(memberId, date);
    if (mode === 'create') {
      throw recordChanged('AI_RECORD_CONFLICT', '该日期已有体重记录，未自动覆盖', existing);
    }
    throw recordChanged('AI_TARGET_CHANGED', '原记录已变化或删除，未覆盖', existing);
  }
  return json({
    success: true,
    message: mode === 'update' ? '记录已更新' : '记录已添加',
    id: mode === 'update' ? recordId : Number(results[1].meta.last_row_id),
    duplicated: false
  });
}

function weightAiErrorResponse(err) {
  if (isAiError(err)) {
    return json({
      success: false,
      code: err.code,
      message: err.message,
      ...(err.current === undefined ? {} : { current: err.current })
    }, err.status || 400, err.headers || {});
  }
  return aiErrorResponse(err);
}

/** AI 修改成员资料/停用启用：仅数据主人，旧值由本端点重新读取。 */
async function confirmMemberUpdate({ request, env, params, body }) {
  const ai = await prepareWrite({ request, env, module: 'weight' });
  if (ai instanceof Response) return ai;
  await resolveAiProvider(ai);
  const id = normalizeMemberId(params.id, '成员');
  const member = await ai.storage.weight.findMember(id);
  if (!member || Number(member.user_id) !== Number(ai.dc.uid) || member.archived) {
    throw aiError('AI_TARGET_NOT_FOUND', '成员不存在、已移除或无权修改', 404);
  }
  const fields = {};
  if (Object.prototype.hasOwnProperty.call(body, 'name')) {
    fields.name = normalizeMemberName(body.name);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'disabled')) {
    fields.disabled = booleanValue(body.disabled, '停用状态') ? 1 : 0;
  }
  if (!Object.keys(fields).length) throw aiError('AI_INPUT_INVALID', '没有要修改的成员字段', 400);
  const expected = {
    name: member.name,
    disabled: Number(member.disabled || 0),
    archived: 0
  };
  const mutated = await executeAiRowMutation(ai, {
    body, action: 'update_member', target: { member_id: id }, expected, fields,
    kind: 'weight_member', id, expectedColumns: ['name', 'disabled', 'archived'],
    extraSql: 'archived = 0'
  });
  return json({ success: true, duplicated: mutated.duplicated, message: '成员已更新' });
}

/** AI 移除成员固定走属主归档，不提供 purge；历史记录保留，可由恢复成员动作撤销。 */
async function confirmMemberDelete({ request, env, params, body }) {
  const ai = await prepareWrite({ request, env, module: 'weight' });
  if (ai instanceof Response) return ai;
  await resolveAiProvider(ai);
  const id = normalizeMemberId(params.id, '成员');
  const member = await ai.storage.weight.findMember(id);
  if (!member || Number(member.user_id) !== Number(ai.dc.uid) || member.archived) {
    throw aiError('AI_TARGET_NOT_FOUND', '成员不存在、已移除或无权操作', 404);
  }
  const expected = {
    name: member.name,
    disabled: Number(member.disabled || 0),
    archived: 0
  };
  const mutated = await executeAiRowMutation(ai, {
    body, action: 'delete_member', target: { member_id: id }, expected,
    fields: { archived: 1, disabled: 0 },
    kind: 'weight_member', id, expectedColumns: ['name', 'disabled', 'archived'],
    extraSql: 'archived = 0'
  });
  return json({
    success: true,
    duplicated: mutated.duplicated,
    message: `已移除成员“${member.name}”，历史记录保留；可恢复该成员。`,
    undo: mutated.duplicated ? null : {
      label: `恢复成员“${member.name}”`,
      choice: {
        module: 'weight', action: 'restore_member', target_id: id,
        target_kind: 'archived_member', fields: { name: member.name }
      }
    }
  });
}

/** AI 删除一条体重记录：仅数据主人名下成员，硬删不可撤销。 */
async function confirmRecordDelete({ request, env, params, body }) {
  const ai = await prepareWrite({ request, env, module: 'weight' });
  if (ai instanceof Response) return ai;
  await resolveAiProvider(ai);
  const id = normalizeMemberId(params.id, '记录');
  const record = await ai.storage.weight.findRecord(id);
  if (!record) throw aiError('AI_TARGET_NOT_FOUND', '体重记录不存在或已删除', 404);
  const member = await ai.storage.weight.findMember(record.member_id);
  if (!member || Number(member.user_id) !== Number(ai.dc.uid)) {
    throw aiError('AI_TARGET_NOT_FOUND', '体重记录不存在或无权删除', 404);
  }
  const expected = {
    member_id: Number(record.member_id),
    weight: Number(record.weight),
    record_date: record.record_date,
    note: record.note ?? null
  };
  const mutated = await executeAiRowMutation(ai, {
    body, action: 'delete_record', target: { record_id: id, member_id: record.member_id },
    expected, fields: { deleted: true }, kind: 'weight_record', id,
    expectedColumns: ['member_id', 'weight', 'record_date', 'note'],
    extraSql: `EXISTS (SELECT 1 FROM weight_members m
                WHERE m.id = weight_records.member_id AND m.user_id = ?)`,
    extraParams: [ai.dc.uid],
    buildBusiness: guard => ai.storage.aiRows.buildDelete('weight_record', guard)
  });
  return json({ success: true, duplicated: mutated.duplicated, message: '体重记录已删除，且不可撤销。' });
}

registerAiModule('weight', { context, draft, analyze });

export {
  confirmMemberCreate,
  confirmRecord,
  confirmMemberUpdate,
  confirmMemberDelete,
  confirmRecordDelete,
  weightAiErrorResponse
};
