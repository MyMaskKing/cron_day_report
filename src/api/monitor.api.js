/**
 * 监控任务 API（当前登录用户）
 * 手动触发执行在 index.js 的 runMyMonitors（保留兼容）
 */

import { json, error } from '../router.js';
import { getStorage } from '../storage/adapter.js';
import { requireAuth } from '../auth/middleware.js';
import {
  aiErrorResponse,
  prepareAiActionReceipt,
  prepareAiWriteConfirmation,
  executeAiRowMutation,
  resolveAiProvider
} from './ai.api.js';
import {
  aiError,
  buildConfirmedActionHash,
  sameAiRequestHash,
  normalizeClientRequestId
} from '../services/ai-common.service.js';
import { parseConfirmationFields } from '../services/ai-monitor.service.js';

/** 校验任务字段 */
function validateTask(t) {
  if (!t.name || typeof t.name !== 'string') return '请填写任务名称';
  if (!t.url || !/^https?:\/\//.test(t.url)) return '请填写合法的 URL';
  if (t.return_type && t.return_type !== 'text' && t.return_type !== 'html') return '返回格式非法';
  return null;
}

/** GET /api/monitor/tasks  列出当前用户任务 */
async function listTasks({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const tasks = await storage.monitor.listByUser(auth.user_id);
  return json({ success: true, tasks });
}

function hasAiClientRequest(body) {
  return !!body && Object.prototype.hasOwnProperty.call(body, 'client_request_id');
}

async function assertAiChannel(storage, userId, channelId) {
  if (channelId === null) return;
  const channel = await storage.notify.findById(channelId);
  if (!channel || Number(channel.user_id) !== Number(userId)) {
    throw aiError('AI_INPUT_INVALID', '通知渠道不存在或无权使用', 400);
  }
}

async function sameAiReceipt(storage, requestKey, requestHash, authUid, dcUid) {
  const receipt = await storage.aiAction.findByKey(requestKey);
  if (!receipt) return null;
  const same = Number(receipt.auth_uid) === Number(authUid)
    && Number(receipt.dc_uid) === Number(dcUid)
    && receipt.module === 'monitor'
    && receipt.action === 'create'
    && sameAiRequestHash(receipt.request_hash, requestHash);
  if (!same) {
    throw aiError('IDEMPOTENCY_CONFLICT', '同一请求标识对应不同的写入内容，请刷新后重试', 409);
  }
  return receipt;
}

/** AI 确认不调用任何探测函数；只做最终字段、渠道、重复 URL 与收据守卫。 */
async function createMonitorAiConfirmed({ ai, body }) {
  const { storage, auth, dc } = ai;
  await resolveAiProvider(ai);
  const fields = parseConfirmationFields(body);
  const invalid = validateTask(fields);
  if (invalid) throw aiError('AI_INPUT_INVALID', invalid, 400);
  await assertAiChannel(storage, auth.user_id, fields.channel_id);

  const clientRequestId = normalizeClientRequestId(body.client_request_id);
  const requestHash = await buildConfirmedActionHash(body, {
    dcUid: dc.uid,
    module: 'monitor',
    action: 'create',
    target: null,
    expected: null,
    fields
  });
  const { requestKey, receipt } = await prepareAiActionReceipt({
    storage,
    authUid: auth.user_id,
    dcUid: dc.uid,
    module: 'monitor',
    action: 'create',
    clientRequestId,
    requestHash
  });
  if (receipt) {
    return json({ success: true, duplicated: true, message: '该新建请求已处理，未重复创建监控' });
  }

  const duplicateCount = await storage.monitor.countByUrl(auth.user_id, fields.url);
  if (duplicateCount > 0 && !fields.allow_duplicate) {
    throw aiError('MONITOR_URL_EXISTS', '该 URL 已有监控任务；请明确选择仍要创建，或取消本次操作', 409);
  }

  const guard = fields.allow_duplicate ? null : storage.monitor.aiCreateUrlGuard(auth.user_id, fields.url);
  const receiptStatement = storage.aiAction.buildInsertStatement({
    requestKey,
    authUid: auth.user_id,
    dcUid: dc.uid,
    module: 'monitor',
    action: 'create',
    requestHash
  }, guard ? { guardSql: guard.sql, guardParams: guard.params } : {});
  const businessStatement = storage.monitor.buildAiCreateStatement(auth.user_id, fields, guard);

  let results;
  try {
    results = await storage.aiAction.batch([receiptStatement, businessStatement]);
  } catch (err) {
    const winner = await sameAiReceipt(storage, requestKey, requestHash, auth.user_id, dc.uid);
    if (winner) {
      return json({ success: true, duplicated: true, message: '该新建请求已处理，未重复创建监控' });
    }
    throw err;
  }
  const businessResult = results && results[1];
  const changes = businessResult && businessResult.meta && businessResult.meta.changes;
  if (changes === 0) {
    throw aiError('MONITOR_URL_EXISTS', '该 URL 已被其他请求创建，本次未重复写入；请刷新后确认', 409);
  }
  const id = businessResult && businessResult.meta ? businessResult.meta.last_row_id : null;
  return json({ success: true, duplicated: false, message: '监控任务已创建', id });
}

/** POST /api/monitor/tasks  新建任务 */
async function createTask({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));

  if (hasAiClientRequest(body)) {
    try {
      const ai = await prepareAiWriteConfirmation({ request, env, module: 'monitor' });
      if (ai instanceof Response) return ai;
      return await createMonitorAiConfirmed({ ai, body });
    } catch (err) {
      return aiErrorResponse(err);
    }
  }

  const invalid = validateTask(body);
  if (invalid) return error(invalid);

  const storage = getStorage(env);
  // 若指定渠道，校验归属
  if (body.channel_id) {
    const ch = await storage.notify.findById(parseInt(body.channel_id, 10));
    if (!ch || ch.user_id !== auth.user_id) return error('通知渠道不存在', 400);
  }
  const id = await storage.monitor.create(auth.user_id, body);
  return json({ success: true, message: '任务已创建', id });
}

function monitorExpected(task) {
  return {
    name: task.name,
    url: task.url,
    return_type: task.return_type || 'text',
    channel_id: task.channel_id ?? null,
    enabled: Number(task.enabled || 0),
    standalone: Number(task.standalone || 0)
  };
}

async function prepareMonitorRowAi({ request, env, params }) {
  const ai = await prepareAiWriteConfirmation({ request, env, module: 'monitor' });
  if (ai instanceof Response) return ai;
  await resolveAiProvider(ai);
  const id = parseInt(params.id, 10);
  const task = await ai.storage.monitor.findById(id);
  if (!task || Number(task.user_id) !== Number(ai.auth.user_id)) {
    throw aiError('AI_TARGET_NOT_FOUND', '监控任务不存在或无权操作', 404);
  }
  return { ai, id, task, expected: monitorExpected(task) };
}

async function updateMonitorAi({ request, env, params, body }) {
  const { ai, id, task, expected } = await prepareMonitorRowAi({ request, env, params });
  const has = key => Object.prototype.hasOwnProperty.call(body, key);
  let returnType = task.return_type || 'text';
  if (has('return_type')) {
    if (body.return_type !== 'text' && body.return_type !== 'html') {
      throw aiError('AI_INPUT_INVALID', '返回格式只能是 text 或 html，未执行', 400);
    }
    returnType = body.return_type;
  }
  let enabled = Number(task.enabled || 0);
  if (has('enabled')) {
    if (typeof body.enabled !== 'boolean') {
      throw aiError('AI_INPUT_INVALID', '启用状态必须是布尔值，未执行', 400);
    }
    enabled = body.enabled ? 1 : 0;
  }
  let channelId = task.channel_id ?? null;
  if (has('channel_id')) {
    if (body.channel_id === null || body.channel_id === '') channelId = null;
    else {
      channelId = Number(body.channel_id);
      if (!Number.isSafeInteger(channelId) || channelId <= 0) {
        throw aiError('AI_INPUT_INVALID', '通知渠道 ID 不正确，未执行', 400);
      }
    }
  }
  const fields = {
    name: has('name') ? requiredMonitorName(body.name) : task.name,
    url: has('url') ? body.url : task.url,
    return_type: returnType,
    channel_id: channelId,
    enabled,
    standalone: Number(task.standalone || 0)
  };
  const invalid = validateTask(fields);
  if (invalid) throw aiError('AI_INPUT_INVALID', invalid, 400);
  await assertAiChannel(ai.storage, ai.auth.user_id, fields.channel_id);
  const mutated = await executeAiRowMutation(ai, {
    body, action: 'update', target: { task_id: id }, expected, fields,
    kind: 'monitor', id
  });
  return json({ success: true, duplicated: mutated.duplicated, message: `监控“${fields.name}”已更新。` });
}

function requiredMonitorName(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw aiError('AI_INPUT_INVALID', '任务名称不能为空', 400);
  }
  if (value.trim().length > 80) throw aiError('AI_INPUT_INVALID', '任务名称过长', 400);
  return value.trim();
}

async function deleteMonitorAi({ request, env, params, body }) {
  const { ai, id, task, expected } = await prepareMonitorRowAi({ request, env, params });
  const mutated = await executeAiRowMutation(ai, {
    body, action: 'delete', target: { task_id: id }, expected,
    fields: { deleted: true }, kind: 'monitor', id,
    buildBusiness: guard => ai.storage.aiRows.buildDelete('monitor', guard)
  });
  return json({
    success: true, duplicated: mutated.duplicated,
    message: `已删除监控“${task.name}”；该操作不可撤销。`
  });
}

/** PUT /api/monitor/tasks/:id  更新任务 */
async function updateTask({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (hasAiClientRequest(body)) {
    try { return await updateMonitorAi({ request, env, params, body }); }
    catch (err) { return aiErrorResponse(err); }
  }
  const invalid = validateTask(body);
  if (invalid) return error(invalid);

  const storage = getStorage(env);
  const id = parseInt(params.id, 10);
  const existing = await storage.monitor.findById(id);
  if (!existing || existing.user_id !== auth.user_id) return error('任务不存在', 404);
  if (body.channel_id) {
    const ch = await storage.notify.findById(parseInt(body.channel_id, 10));
    if (!ch || ch.user_id !== auth.user_id) return error('通知渠道不存在', 400);
  }
  await storage.monitor.update(id, auth.user_id, body);
  return json({ success: true, message: '任务已更新' });
}

/** DELETE /api/monitor/tasks/:id  删除任务 */
async function removeTask({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (hasAiClientRequest(body)) {
    try { return await deleteMonitorAi({ request, env, params, body }); }
    catch (err) { return aiErrorResponse(err); }
  }
  const storage = getStorage(env);
  const id = parseInt(params.id, 10);
  const existing = await storage.monitor.findById(id);
  if (!existing || existing.user_id !== auth.user_id) return error('任务不存在', 404);
  await storage.monitor.remove(id, auth.user_id);
  return json({ success: true, message: '任务已删除' });
}

/** GET /api/monitor/tasks/:id/logs  查看任务执行日志 */
async function listTaskLogs({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const id = parseInt(params.id, 10);
  const existing = await storage.monitor.findById(id);
  if (!existing || existing.user_id !== auth.user_id) return error('任务不存在', 404);
  const logs = await storage.monitor.listLogs(id, 50);
  return json({ success: true, logs });
}

export { listTasks, createTask, updateTask, removeTask, listTaskLogs };
