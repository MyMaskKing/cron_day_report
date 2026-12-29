/**
 * 待办 API
 * 任务 CRUD（无限嵌套子任务）、独立完成状态、免密协作填写、免密报告查看
 */

import { json, error } from '../router.js';
import { getStorage } from '../storage/adapter.js';
import { requireAuth } from '../auth/middleware.js';
import { generateToken } from '../auth/password.js';
import { resolveBaseUrl } from '../config.js';
import { requireDataContext } from './share.api.js';
import { getFileStore } from '../storage/file-store.js';
import { attachmentJson, saveFile, REF_KINDS, pruneRefFiles } from './file.api.js';
import { countStats, reminderActionTargets, buildWidgetGroups, buildChartSeries, buildAnalysis, CHART_RANGES, normalizeNewTodoTitle } from '../services/todo.service.js';
import {
  prepareAiWriteConfirmation,
  prepareAiActionReceipt,
  resolveAiProvider,
  executeAiRowMutation,
  aiErrorResponse
} from './ai.api.js';
import { aiError, buildConfirmedActionHash, sameAiRequestHash, buildActionRequestKey, isAiError, normalizeClientRequestId } from '../services/ai-common.service.js';
import { validateTodoDate, normalizeAiTitle, normalizeAiCategory, parsePositiveContextId } from '../services/ai-todo.service.js';
import { normPriority, todoAccess, parentAllowsDate, accessibleParent, sharedCatAccess } from '../services/todo-write-rules.service.js';

/** 取北京时区当天 YYYY-MM-DD */
function todayCN() {
  const now = new Date(Date.now() + 8 * 3600 * 1000); // UTC+8
  return now.toISOString().slice(0, 10);
}

/** 读取数据 owner 的待办偏好：子任务全部完成后是否自动完成父任务（默认开启，列缺失/NULL 也视为开） */
async function autoParentOn(storage, ownerUid) {
  const u = await storage.users.findById(ownerUid);
  return !u || u.todo_auto_parent !== 0;
}

/** 闹钟分钟：null/空→null；0-1439 整数→值；非法抛错 */
function normAlarmMinute(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 1439) throw new Error('闹钟时间无效');
  return n;
}
/** 规范化重复间隔: null / <1 归一为 null(等价 1); [1..99] clamp; 非法返回 null */
function normRecurInterval(v) {
  if (v == null || v === '') return null;
  const n = parseInt(v, 10);
  if (!isFinite(n) || n < 1) return null;
  return Math.min(n, 99);
}
/** 规范化 monthly_nth_weekday 的第 N 个: [1..5], 5=最后一个; 非法返回 null */
function normRecurNth(v) {
  if (v == null || v === '') return null;
  const n = parseInt(v, 10);
  if (!isFinite(n) || n < 1 || n > 5) return null;
  return n;
}
/** 规范化 monthly_nth_weekday 的星期几: [0..6], 0=周日; 非法返回 null */
function normRecurWeekday(v) {
  if (v == null || v === '') return null;
  const n = parseInt(v, 10);
  if (!isFinite(n) || n < 0 || n > 6) return null;
  return n;
}
/** 重复周期白名单(顶层任务) */
const REC_LIST = ['daily', 'weekly', 'monthly', 'yearly', 'monthly_nth_weekday'];

// ==================== 附件助手（通用上传/下载在 file.api.js：saveFile/attachmentJson，元数据统一 files 表） ====================

/** 解析 multipart 上传请求 { todo_id, file }；失败返回 { err: Response } */
async function readAttachmentForm(request) {
  let form;
  try { form = await request.formData(); }
  catch { return { err: error('上传数据格式不正确', 400) }; }
  const todoId = parseInt(form.get('todo_id'), 10);
  const file = form.get('file');
  const refRaw = form.get('ref');
  const refKind = typeof refRaw === 'string' && REF_KINDS.has(refRaw) ? refRaw : null;
  if (!todoId || isNaN(todoId)) return { err: error('缺少任务 id', 400) };
  if (!(file instanceof File) || file.size <= 0) return { err: error('缺少上传文件', 400) };
  return { todoId, file, refKind };
}

// 任务保存后的备注附件清理（best-effort）：未绑定文件存储或清理失败均不影响保存结果
async function pruneTodoNotes(storage, env, todoId, content) {
  const files = getFileStore(env);
  if (!files) return 0;
  try {
    const rows = await storage.file.listByTodoRef(todoId, 'todo_note');
    return await pruneRefFiles({ storage, files, rows, content: content || '' });
  } catch { /* 附件清理失败忽略 */ }
  return 0;
}

/**
 * 从 body 抽出重复相关字段, 归一到统一形状
 * 返回 { recurrence, recur_interval, recur_nth, recur_weekday }
 * - allowRecur=false(旧模式子任务 / 新模式主任务 / 新模式非叶子子任务)一律清空
 * - 无 recurrence 时三伴生列一律 null
 * - recurrence 为 monthly_nth_weekday 且 nth/weekday 缺失时降级为 null(不写入无效行)
 */
function readRecurFields(body, allowRecur) {
  if (!allowRecur) return { recurrence: null, recur_interval: null, recur_nth: null, recur_weekday: null };
  const raw = body.recurrence;
  const rec = (raw && REC_LIST.includes(raw)) ? raw : null;
  if (!rec) return { recurrence: null, recur_interval: null, recur_nth: null, recur_weekday: null };
  const iv = normRecurInterval(body.recur_interval);
  if (rec === 'monthly_nth_weekday') {
    const nth = normRecurNth(body.recur_nth);
    const wd = normRecurWeekday(body.recur_weekday);
    // nth/weekday 必须完整; 缺一即视为未开重复, 避免写入残缺行
    if (nth == null || wd == null) {
      return { recurrence: null, recur_interval: null, recur_nth: null, recur_weekday: null };
    }
    return { recurrence: rec, recur_interval: iv, recur_nth: nth, recur_weekday: wd };
  }
  return { recurrence: rec, recur_interval: iv, recur_nth: null, recur_weekday: null };
}

// ==================== 登录态 CRUD ====================

/** GET /api/todo/list  当前用户可见全部待办（个人任务 + 我加入的共享分类，扁平行）+ 统计概览 */
async function listTodos({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  const rows = await storage.todo.listVisibleForUser(dc.uid);
  const stats = countStats(rows, todayCN());
  return json({ success: true, todos: rows, stats });
}

/** POST /api/todo  新建任务  body: { parent_id?, title, priority?, due_date?, category?, child_due? } */
async function createTodo({ request, env }) {
  const auth0 = await requireAuth(request, env);
  if (auth0 instanceof Response) return auth0;
  const body = await request.json().catch(() => ({}));
  const aiMode = Object.prototype.hasOwnProperty.call(body, 'client_request_id');
  try {
    let auth = auth0;
    let storage;
    let dc;
    let requestKey = null;
    let createReceiptStatement = null;
    let title;

    if (aiMode) {
      // AI 确认不能沿用草稿时的权限、开关或 Key 状态；这里重新解析会话、dc、总开关和 vault。
      const prepared = await prepareAiWriteConfirmation({ request, env, module: 'todo' });
      if (prepared instanceof Response) return prepared;
      await resolveAiProvider(prepared);
      auth = prepared.auth;
      storage = prepared.storage;
      dc = prepared.dc;
      const clientRequestId = normalizeClientRequestId(body.client_request_id);
      requestKey = await buildActionRequestKey(auth.user_id, clientRequestId);
      title = normalizeAiTitle(body.title);
    } else {
      // 旧客户端不传 client_request_id：标题顺序、字段归一和错误行为保持原样。
      title = normalizeNewTodoTitle(body.title);
      if (!title) return error('请填写任务标题');
      storage = getStorage(env);
      dc = await requireDataContext(storage, auth, 'todo', request);
      if (dc instanceof Response) return dc;
    }

    let parentId = null;
    let parentRow = null;
    let parentAcc = null;
    if (body.parent_id != null && body.parent_id !== '') {
      parentId = aiMode
        ? parsePositiveContextId(body.parent_id, '父任务')
        : parseInt(body.parent_id, 10);
      const parent = await accessibleParent(storage, dc, parentId);
      if (!parent) return error('父任务不存在', 404);
      parentRow = parent.row;
      parentAcc = parent.access;
    }

    let requestedSharedCatId = null;
    if (aiMode && body.shared_cat_id != null && body.shared_cat_id !== '') {
      requestedSharedCatId = parsePositiveContextId(body.shared_cat_id, '共享分类');
    }

    // child_due 只允许旧手动顶层请求；AI 确认不能自行打开开关。
    const childDue = !aiMode && parentId == null ? !!body.child_due : false;
    const allowsOwnDate = parentAllowsDate(parentRow) && !childDue;
    let dueDate = null;
    if (allowsOwnDate) {
      if (aiMode) dueDate = validateTodoDate(body.due_date);
      else dueDate = (body.due_date || '').trim() || null;
    }
    // AI 仍不接受 note/recurrence/child_due；alarm_minute 改为透传，沿用手动路径的 normAlarmMinute 校验。
    const recFields = aiMode
      ? { recurrence: null, recur_interval: null, recur_nth: null, recur_weekday: null }
      : readRecurFields(body, allowsOwnDate);
    let alarmMinute = null;
    if (aiMode) {
      // 闹钟需要有效到期日：自身日期，或计划子任务跟随父任务时继承父日期。
      const effectiveDue = dueDate || (parentRow ? (parentRow.due_date || null) : null);
      if (effectiveDue) {
        try { alarmMinute = normAlarmMinute(body.alarm_minute); }
        catch (e) { return error(e.message); }
      }
    } else if (allowsOwnDate && dueDate) {
      try { alarmMinute = normAlarmMinute(body.alarm_minute); }
      catch (e) { return error(e.message); }
    }
    const priority = allowsOwnDate ? normPriority(body.priority) : null;
    let category = null;
    if (allowsOwnDate) {
      category = aiMode ? normalizeAiCategory(body.category) : ((body.category || '').trim() || null);
    }

    let catId = parentAcc ? parentAcc.catId : null;
    let ownerUid = parentAcc ? parentAcc.ownerUid : dc.uid;
    if (parentId == null && (aiMode ? requestedSharedCatId != null : body.shared_cat_id)) {
      const cid = aiMode ? requestedSharedCatId : parseInt(body.shared_cat_id, 10);
      const access = await sharedCatAccess(storage, dc, cid);
      if (!access.cat) return error('共享分类不存在', 404);
      if (!access.member) return error('你不是该共享分类成员', 403);
      catId = cid;
      ownerUid = access.cat.owner_user_id;
    }
    // 个人父任务下新建子任务时直接选共享分类：行仍归父任务主人，仅打分类标签。
    else if (parentId != null && parentAcc && parentAcc.catId == null
      && (aiMode ? requestedSharedCatId != null : body.shared_cat_id)) {
      const cid = aiMode ? requestedSharedCatId : parseInt(body.shared_cat_id, 10);
      const access = await sharedCatAccess(storage, dc, cid);
      if (!access.cat) return error('共享分类不存在', 404);
      if (!access.member) return error('你不是该共享分类成员', 403);
      catId = cid;
      ownerUid = parentRow.user_id;
    }

    const taskData = {
      parent_id: parentId,
      title,
      priority,
      due_date: dueDate,
      category,
      note: aiMode ? null : ((body.note || '').trim() || null),
      child_due: childDue ? 1 : 0,
      recurrence: recFields.recurrence,
      recur_interval: recFields.recur_interval,
      recur_nth: recFields.recur_nth,
      recur_weekday: recFields.recur_weekday,
      shared_cat_id: catId,
      created_by: catId != null ? auth.user_id : dc.uid,
      alarm_minute: alarmMinute
    };

    let requestHash = null;
    const replayResponse = async existing => {
      if (!sameAiRequestHash(existing.client_request_hash, requestHash)) {
        throw aiError('IDEMPOTENCY_CONFLICT', '同一请求标识对应不同的写入内容，请刷新后重试', 409);
      }
      const access = await todoAccess(storage, dc, existing);
      if (!access) return error('任务不存在或无权访问', 404);
      return json({ success: true, message: '任务已添加', id: existing.id, duplicated: true });
    };

    if (aiMode) {
      requestHash = await buildConfirmedActionHash(body, {
        dcUid: dc.uid,
        module: 'todo',
        action: 'create',
        target: { parent_id: parentId, shared_cat_id: catId },
        fields: { ...taskData, owner_uid: ownerUid }
      });
      const receiptArgs = {
        storage, authUid: auth.user_id, dcUid: dc.uid, module: 'todo',
        action: 'create', clientRequestId: body.client_request_id, requestHash
      };
      const prepared = await prepareAiActionReceipt(receiptArgs);
      // 先查只是快速路径；真正的并发保证是部分唯一索引 + 插入冲突回查。
      const existing = await storage.todo.findByClientRequestKey(requestKey);
      if (existing) return await replayResponse(existing);
      // 任务后来被硬删时，ai_action_requests 仍保留持久幂等凭据，重放不得重建。
      if (prepared.receipt) {
        return json({ success: true, message: '任务已添加', id: null, duplicated: true });
      }
      createReceiptStatement = storage.aiAction.buildInsertStatement({
        requestKey: prepared.requestKey,
        authUid: auth.user_id,
        dcUid: dc.uid,
        module: 'todo',
        action: 'create',
        requestHash
      });
    }

    let id;
    try {
      id = aiMode
        ? await storage.todo.createWithRequest(ownerUid, taskData, requestKey, requestHash, createReceiptStatement)
        : await storage.todo.create(ownerUid, taskData);
    } catch (err) {
      if (!aiMode) throw err;
      const raced = await storage.todo.findByClientRequestKey(requestKey);
      if (raced) return await replayResponse(raced);
      const winner = await storage.aiAction.findByKey(requestKey).catch(() => null);
      if (winner) {
        await prepareAiActionReceipt({
          storage, authUid: auth.user_id, dcUid: dc.uid, module: 'todo',
          action: 'create', clientRequestId: body.client_request_id, requestHash
        });
        return json({ success: true, message: '任务已添加', id: null, duplicated: true });
      }
      throw err;
    }
    return json({ success: true, message: '任务已添加', id, ...(aiMode ? { duplicated: false } : {}) });
  } catch (err) {
    if (aiMode && isAiError(err)) {
      return json(
        { success: false, code: err.code, message: err.message },
        err.status || 400,
        err.headers || {}
      );
    }
    throw err;
  }
}

/** PUT /api/todo/:id  修改任务  body: { title, priority?, due_date?, category?, child_due?, shared_cat_id? }
 *  shared_cat_id 仅顶层任务生效：数字=移入该共享分类（须为分类成员），null=移出回个人（仅分类 owner）；子任务忽略。 */
async function prepareTodoRowAi({ request, env, params }) {
  const ai = await prepareAiWriteConfirmation({ request, env, module: 'todo' });
  if (ai instanceof Response) return ai;
  await resolveAiProvider(ai);
  const id = parsePositiveContextId(params.id, '任务');
  const row = await ai.storage.todo.findById(id);
  if (!row) throw aiError('AI_TARGET_NOT_FOUND', '任务不存在或无权访问', 404);
  const access = await todoAccess(ai.storage, ai.dc, row);
  if (!access) throw aiError('AI_TARGET_NOT_FOUND', '任务不存在或无权访问', 404);
  return { ai, id, row, access, ownerId: access.ownerUid };
}

function todoExpected(row) {
  return {
    parent_id: row.parent_id ?? null,
    title: row.title,
    priority: row.priority ?? null,
    due_date: row.due_date ?? null,
    category: row.category ?? null,
    note: row.note ?? null,
    done: Number(row.done || 0),
    child_due: Number(row.child_due || 0),
    recurrence: row.recurrence ?? null
  };
}

async function updateTodoAi({ request, env, params, body }) {
  const { ai, id, row, ownerId } = await prepareTodoRowAi({ request, env, params });
  const parent = row.parent_id == null ? null : await ai.storage.todo.findById(row.parent_id);
  const allowsDate = parentAllowsDate(parent);
  const fields = {
    title: Object.prototype.hasOwnProperty.call(body, 'title') ? normalizeAiTitle(body.title) : row.title,
    due_date: row.due_date ?? null,
    priority: row.priority ?? null,
    category: row.category ?? null,
    note: row.note ?? null
  };
  if (Object.prototype.hasOwnProperty.call(body, 'due_date')) {
    if (!allowsDate && body.due_date) {
      throw aiError('AI_DATE_FORBIDDEN', '该子任务需跟随父任务日期，不能单独设置截止日期；本次未执行', 400);
    }
    fields.due_date = validateTodoDate(body.due_date);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'priority')) {
    if (!allowsDate && body.priority !== null && body.priority !== '') {
      throw aiError('AI_PRIORITY_FORBIDDEN', '该子任务的优先级跟随父任务，不能单独设置；本次未执行', 400);
    }
    const priority = normPriority(body.priority);
    if (body.priority !== null && body.priority !== '' && priority === null) {
      throw aiError('AI_INPUT_INVALID', '优先级只能是 0、1、2 或 null；本次未执行', 400);
    }
    fields.priority = allowsDate ? priority : null;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'category')) {
    if (!allowsDate && body.category) {
      throw aiError('AI_CATEGORY_FORBIDDEN', '该子任务的分类跟随父任务，不能单独设置；本次未执行', 400);
    }
    fields.category = allowsDate ? normalizeAiCategory(body.category) : null;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'note')) {
    if (typeof body.note !== 'string') throw aiError('AI_INPUT_INVALID', '备注格式不正确', 400);
    if (body.note.length > 20000) throw aiError('AI_INPUT_INVALID', '备注过长', 400);
    fields.note = body.note.trim() || null;
  }
  const mutated = await executeAiRowMutation(ai, {
    body, action: 'update', target: { task_id: id }, expected: todoExpected(row), fields,
    kind: 'todo', id, ownerId,
    expectedColumns: ['parent_id', 'title', 'priority', 'due_date', 'category', 'note', 'child_due', 'recurrence']
  });
  if (!mutated.duplicated && fields.note !== (row.note ?? null)) {
    pruneTodoNotes(ai.storage, env, id, fields.note).catch(() => {});
  }
  return json({ success: true, duplicated: mutated.duplicated, message: `任务“${fields.title}”已更新。` });
}

async function toggleTodoAi({ request, env, params, body }) {
  const { ai, id, row, access, ownerId } = await prepareTodoRowAi({ request, env, params });
  if (row.recurrence) {
    throw aiError('AI_RECURRING_UNSUPPORTED', '重复任务完成会生成下一周期，AI 暂不自动处理；请在待办页操作，本次未执行', 400);
  }
  if (typeof body.done !== 'boolean') throw aiError('AI_INPUT_INVALID', '完成状态必须是布尔值', 400);
  const done = body.done;
  const today = todayCN();
  const doneBy = access.catId != null ? ai.auth.user_id : null;
  const mutated = await executeAiRowMutation(ai, {
    body, action: 'set_done', target: { task_id: id },
    expected: { done: Number(row.done || 0), recurrence: row.recurrence ?? null },
    fields: { done: done ? 1 : 0, done_at: done ? today : null, done_by: done ? doneBy : null },
    kind: 'todo', id, ownerId, expectedColumns: ['done', 'recurrence']
  });
  if (!mutated.duplicated) {
    if (!done) await ai.storage.todo.reopenDescendants(id, ownerId);
    if (await autoParentOn(ai.storage, ownerId)) {
      if (done) await ai.storage.todo.autoCompleteAncestors(id, ownerId, today, doneBy);
      else await ai.storage.todo.reopenAncestors(id, ownerId);
    }
  }
  return json({ success: true, duplicated: mutated.duplicated, message: done ? `已完成“${row.title}”。` : `已取消完成“${row.title}”。` });
}

async function deleteTodoAi({ request, env, params, body }) {
  const { ai, id, row, access, ownerId } = await prepareTodoRowAi({ request, env, params });
  if (access.catId != null) {
    if (row.parent_id != null) {
      if (row.user_id !== ai.dc.uid) throw aiError('AI_FORBIDDEN', '仅任务主人可删除', 403);
    } else if (access.role !== 'owner') {
      throw aiError('AI_FORBIDDEN', '共享分类中仅创建者可删除顶层任务', 403);
    }
  }
  const descendants = await ai.storage.todo.collectDescendantIds(id);
  const ids = [id, ...descendants];
  const mutated = await executeAiRowMutation(ai, {
    body, action: 'delete', target: { task_id: id }, expected: todoExpected(row),
    fields: { deleted: true }, kind: 'todo', id, ownerId,
    buildBusiness: guard => [ai.storage.aiRows.buildDeleteTodosStatement(ids, id, guard)]
  });
  if (!mutated.duplicated) {
    const attachments = await ai.storage.file.listByTodoIds(ids);
    if (attachments.length) {
      const fileStore = getFileStore(env);
      for (const attachment of attachments) {
        if (fileStore) {
          try { await fileStore.delete('todo/' + attachment.file_token); } catch { /* 与现有删除一致：尽力删除 */ }
        }
      }
      await ai.storage.file.removeByIds(attachments.map(a => a.id));
    }
  }
  return json({
    success: true, duplicated: mutated.duplicated,
    message: `已删除任务“${row.title}”${descendants.length ? `及其 ${descendants.length} 个子任务` : ''}；附件一并删除且不可撤销。`
  });
}

async function updateTodo({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (body.client_request_id !== undefined) {
    try { return await updateTodoAi({ request, env, params, body }); }
    catch (err) { return aiErrorResponse(err); }
  }
  const title = (body.title || '').trim();
  if (!title) return error('请填写任务标题');

  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const t = await storage.todo.findById(id);
  if (!t) return error('任务不存在', 404);
  const acc = await todoAccess(storage, dc, t);
  if (!acc) return error('任务不存在', 404);
  // 共享分类下任务就是普通协作任务, 成员均可编辑(删除才收口给 owner, 见 removeTodo)
  let isRoot = t.parent_id == null;
  let parentRow = isRoot ? null : await storage.todo.findById(t.parent_id);
  // 变更归属（仅子任务；编辑弹窗「归属」下拉携带 body.parent_id 且与现值不同时）。
  // move 非空 = { parentId, ownerId, catId, allowsDate }：本节点及整支后代随新父走，
  // 后续日期/重复/优先级/分类/开关门控一律按新父重算；落库在 update 之后做归属迁移与 move。
  let move = null;
  let oldParentRow = null;
  if (!isRoot && Object.prototype.hasOwnProperty.call(body, 'parent_id')) {
    const rawNewParent = body.parent_id === null || body.parent_id === '' ? null : parseInt(body.parent_id, 10);
    if (rawNewParent == null || !Number.isInteger(rawNewParent)) return error('请选择归属任务', 400);
    if (rawNewParent !== t.parent_id) {
      // 自身勾选「各自截止」的容器任务不能换归属（移动会与其日期门控语义冲突）；其内部子任务不受影响
      if (t.child_due === 1) return error('该任务已开启「子任务各自设置截止日期」，不能变更归属；请先关闭该开关', 400);
      const np = await storage.todo.findById(rawNewParent);
      if (!np) return error('归属任务不存在', 404);
      const npAcc = await todoAccess(storage, dc, np);
      if (!npAcc) return error('归属任务不存在', 404);
      if (np.done) return error('不能移动到已完成的任务下', 400);
      if (np.id === id) return error('不能把任务移动到自己之下', 400);
      const selfDescIds = await storage.todo.collectDescendantIds(id);
      // 新父是自身后代 = 合法树旋转（该后代顶替本节点位置，本节点降到它下面）；
      // 唯一硬环约束就是不能选自身。跨树/任意层级不再限制（级联选择器可到达任意未完成节点）。
      const isRotation = selfDescIds.includes(np.id);
      // 归属目标随新父：个人父→树主人/无分类；共享父→分类 owner/该共享分类。
      // 跨个人/共享边界的校验与顶层移入移出口径一致（成员可挂入，仅分类 owner 可摘出）。
      const curCatId = t.shared_cat_id != null ? t.shared_cat_id : null;
      const wantCatId = np.shared_cat_id != null ? np.shared_cat_id : null;
      const moveIds = [id, ...selfDescIds];
      if (np.user_id !== t.user_id || wantCatId !== curCatId) {
        if (curCatId == null && wantCatId != null) {
          const cat = await storage.sharedCat.findCatById(wantCatId);
          if (!cat) return error('共享分类不存在', 404);
          const member = await storage.sharedCat.findMember(wantCatId, dc.uid);
          if (!member) return error('你不是该共享分类成员', 403);
          const prior = await storage.todo.findSharedCatsAmong(moveIds);
          if (prior.length) return error('子任务中已有其他共享分类，请先移出', 400);
        } else if (curCatId != null && wantCatId == null) {
          if (acc.role !== 'owner') return error('仅分类创建者可把任务移出共享分类', 403);
          const stray = (await storage.todo.findSharedCatsAmong(moveIds)).filter(c => c !== curCatId);
          if (stray.length) return error('子任务中已有其他共享分类，请先移出', 400);
        } else if (curCatId != null && wantCatId !== curCatId) {
          return error('暂不支持在共享分类之间直接移动，请先移出再移入', 400);
        }
      }
      oldParentRow = parentRow;
      move = { parentId: rawNewParent, ownerId: np.user_id, catId: wantCatId, rotation: isRotation, newParentRow: np };
      parentRow = np;
    }
  }
  // 共享分类整树内的子任务随整支归属, 禁止单独分类/摘除: 非换父的普通编辑若归属变化即拦截。
  // 必须早于 storage.todo.update, 否则标题等字段先落库再返回 400 形成部分写入; 换父跨边界由上方 move 块统一处理
  if (!isRoot && !move && Object.prototype.hasOwnProperty.call(body, 'shared_cat_id')) {
    const _wantCat = body.shared_cat_id ? parseInt(body.shared_cat_id, 10) : null;
    const _curCat = t.shared_cat_id != null ? t.shared_cat_id : null;
    if (_wantCat !== _curCat && parentRow && parentRow.shared_cat_id != null) {
      return error('共享分类内的子任务随整支归属，不能单独分类');
    }
  }
  // 逐级门控: 顶层恒允许; 子任务须其【直接父】（换父后为新父）勾选 child_due 才能自设日期/切换自身开关
  const allowsDate = parentAllowsDate(parentRow);

  // child_due 开关(直接父允许才可切): 开→自身日期/重复由下方归一清空;
  // 关→清空整支后代的日期/重复/开关, 后代全部回到跟随本任务日期
  let selfChildDue = !!t.child_due;
  if (allowsDate && Object.prototype.hasOwnProperty.call(body, 'child_due')) {
    const want = !!body.child_due;
    if (want && !selfChildDue) selfChildDue = true;
    else if (!want && selfChildDue) {
      selfChildDue = false;
      await storage.todo.clearSubtreeDates(id);
    }
  }
  // 换父后新父不允许子任务自设日期: 自身开关强制收回（原勾选态也不得残留）,
  // 后代日期/开关在落库后统一清；body 未携带 child_due（如直连 API）也一样归一
  if (move && !allowsDate) selfChildDue = false;
  // 截止日期: 勾选态自身不设; 否则直接父允许才接受 body.due_date; 跟随态恒 null
  const dueDate = selfChildDue
    ? null
    : (allowsDate ? ((body.due_date || '').trim() || null) : null);
  // 重复: 勾选态不允许; 传统顶层主任务(未勾选)恒允许; 其余须直接父允许(任意层级, 带子女时完成走整树克隆)
  const allowRecur = isRoot ? !selfChildDue : (!selfChildDue && allowsDate);
  // 优先级/分类门控与截止日期同条件: 能设日期才可设, 否则强制 null
  const canHavePriCat = !selfChildDue && allowsDate;
  const payload = {
    title,
    priority: canHavePriCat ? normPriority(body.priority) : null,
    due_date: dueDate,
    category: canHavePriCat ? ((body.category || '').trim() || null) : null,
    note: (body.note || '').trim() || null
  };
  // 闹钟: 勾选态清空; 允许自设日期且 body 显式携带才写入——无日期一律 null
  // (清空日期转备忘录/换父到跟随态都不得残留旧闹钟); 未携带沿用原值
  if (selfChildDue) {
    payload.alarm_minute = null;
  } else if (allowsDate && Object.prototype.hasOwnProperty.call(body, 'alarm_minute')) {
    if (!dueDate) {
      payload.alarm_minute = null;
    } else {
      try { payload.alarm_minute = normAlarmMinute(body.alarm_minute); }
      catch (e) { return error(e.message); }
    }
  }
  // 开关逐级有效: 仅直接父允许且 body 显式携带时写入(跟随态保存标题等不触及其值)
  if (allowsDate && Object.prototype.hasOwnProperty.call(body, 'child_due')) {
    payload.child_due = selfChildDue ? 1 : 0;
  } else if (move && !allowsDate) {
    payload.child_due = 0;
  }
  // body 显式携带 recurrence, 或本任务切到勾选态/换父到跟随态(需清空其旧重复)时, 归一重复字段
  if (Object.prototype.hasOwnProperty.call(body, 'recurrence') || selfChildDue || (move && !allowsDate)) {
    const recFields = readRecurFields(body, allowRecur);
    payload.recurrence = recFields.recurrence;
    payload.recur_interval = recFields.recur_interval;
    payload.recur_nth = recFields.recur_nth;
    payload.recur_weekday = recFields.recur_weekday;
  }
  await storage.todo.update(id, acc.ownerUid, payload);
  if (move) {
    // 后代快照必须在任何结构移动前取（旋转后新父支会离开 node 子树）
    const moveIds = [id, ...(await storage.todo.collectDescendantIds(id))];
    const curCatId = t.shared_cat_id != null ? t.shared_cat_id : null;
    // 1) 归属随新父：先整树 reassign（move 的双校验按新 owner，须早于 move）
    if (move.ownerId !== acc.ownerUid || move.catId !== curCatId) {
      await storage.todo.reassignSubtree(moveIds, move.ownerId, move.catId);
    }
    // 2) 树旋转：新父此刻仍是 node 后代，先把它顶到 node 的原位置；
    //    它在新父（node 旧父）下若不允许自设日期，自身与原后代时间属性收回跟随
    //    （此刻 node 支尚未挂入，clearSubtreeDates 不会误伤）
    if (move.rotation) {
      await storage.todo.move(move.newParentRow.id, move.newParentRow.user_id, t.parent_id);
      if (!parentAllowsDate(oldParentRow)) {
        await storage.todo.stripRowScheduling(move.newParentRow.id, move.newParentRow.user_id);
        await storage.todo.clearSubtreeDates(move.newParentRow.id);
      }
    }
    // 3) node 挂到新父下
    await storage.todo.move(id, move.ownerId, move.parentId);
    // 4) 新父不允许自设日期：整支后代收回（旋转后 node 后代已不含被顶走的新父支）
    if (!allowsDate) await storage.todo.clearSubtreeDates(id);
  }
  // 共享分类归属变更（仅顶层主任务；子任务继承父任务归属，忽略该字段）。
  // body 显式带 shared_cat_id 键才处理（前端编辑保存始终携带；null=个人/移出，数字=移入该分类）。
  if (isRoot && Object.prototype.hasOwnProperty.call(body, 'shared_cat_id')) {
    const wantCatId = body.shared_cat_id ? parseInt(body.shared_cat_id, 10) : null;
    const curCatId = t.shared_cat_id != null ? t.shared_cat_id : null;
    if (wantCatId !== curCatId) {
      let newOwnerId = acc.ownerUid;
      let newCatId = curCatId;
      if (curCatId == null && wantCatId != null) {
        // 个人 → 共享：目标分类成员即可移入（与 createTodo 同口径），行 owner 转为分类 owner
        const cat = await storage.sharedCat.findCatById(wantCatId);
        if (!cat) return error('共享分类不存在', 404);
        const member = await storage.sharedCat.findMember(wantCatId, dc.uid);
        if (!member) return error('你不是该共享分类成员', 403);
        // 子树内已有深层挂载的共享分类时拒绝整树移入（否则 reassignSubtree 会静默覆盖其标签）
        const _priorCats = await storage.todo.findSharedCatsAmong(
          [id, ...(await storage.todo.collectDescendantIds(id))]
        );
        if (_priorCats.length) return error('子任务中已有其他共享分类，请先移出');
        newOwnerId = cat.owner_user_id;
        newCatId = wantCatId;
      } else if (curCatId != null && wantCatId == null) {
        // 共享 → 个人：仅分类 owner 可移出（editor 不能动别人创建的共享任务）
        if (acc.role !== 'owner') return error('仅分类创建者可把任务移出共享分类', 403);
        newOwnerId = t.user_id; // 行 owner 本就是分类 owner，不变；仅摘 shared_cat_id
        newCatId = null;
      } else if (curCatId != null && wantCatId !== curCatId) {
        return error('暂不支持在共享分类之间直接移动，请先移出再移入', 400);
      }
      // 整树（root + 全部后代）一次性迁移，保证每行 user_id/shared_cat_id 一致
      const ids = [id, ...(await storage.todo.collectDescendantIds(id))];
      await storage.todo.reassignSubtree(ids, newOwnerId, newCatId);
    }
  }
  // 非根（个人树上的子任务）深层挂载：仅行主人(树主人)本人可改归属；
  // 共享分类内的子任务(父已有共享标签)不允许单独分类；成员在别人树上该字段一律忽略/拒绝。
  if (!isRoot && Object.prototype.hasOwnProperty.call(body, 'shared_cat_id')) {
    const wantCatId = body.shared_cat_id ? parseInt(body.shared_cat_id, 10) : null;
    const curCatId = t.shared_cat_id != null ? t.shared_cat_id : null;
    if (wantCatId !== curCatId) {
      const descIds = await storage.todo.collectDescendantIds(id);
      if (curCatId == null) {
        // 个人 → 共享（挂载）
        if (parentRow && parentRow.shared_cat_id != null) {
          return error('共享分类内的子任务随整支归属，不能单独分类');
        }
        if (t.user_id !== dc.uid) return error('仅任务主人可设置共享分类', 403);
        const cat = await storage.sharedCat.findCatById(wantCatId);
        if (!cat) return error('共享分类不存在', 404);
        if (!(await storage.sharedCat.findMember(wantCatId, dc.uid))) {
          return error('你不是该共享分类成员', 403);
        }
        const otherCats = await storage.todo.findSharedCatsAmong(descIds);
        if (otherCats.length) return error('子任务中已有其他共享分类，请先移出');
        await storage.todo.setSharedCatForRows([id, ...descIds], wantCatId);
      } else {
        // 共享 → 个人（摘除）或换挂：仅行主人；子树内若混入别的分类先拦截
        if (t.user_id !== dc.uid) return error('仅任务主人可变更共享分类归属', 403);
        const stray = (await storage.todo.findSharedCatsAmong(descIds))
          .filter(c => c !== curCatId);
        if (stray.length) return error('子任务中已有其他共享分类，请先移出');
        if (wantCatId != null) {
          const cat = await storage.sharedCat.findCatById(wantCatId);
          if (!cat) return error('共享分类不存在', 404);
          if (!(await storage.sharedCat.findMember(wantCatId, dc.uid))) {
            return error('你不是该共享分类成员', 403);
          }
        }
        await storage.todo.setSharedCatForRows([id, ...descIds], wantCatId);
      }
    }
  }
  const deleted = await pruneTodoNotes(storage, env, id, payload.note);
  return json({ success: true, message: '任务已更新', deleted });
}

/** PUT /api/todo/:id/done  勾选/取消完成当前任务  body: { done } */
async function toggleTodo({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (body.client_request_id !== undefined) {
    try { return await toggleTodoAi({ request, env, params, body }); }
    catch (err) { return aiErrorResponse(err); }
  }
  const done = !!body.done;
  const jumpToCurrent = !!body.jumpToCurrent;
  // 周期任务整树克隆的子任务复制方式: 'pending'=仅复制未完成; 其它/缺省=全量复制并重置
  const cloneMode = body.cloneMode === 'pending' ? 'pending' : 'all';

  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const t = await storage.todo.findById(id);
  if (!t) return error('任务不存在', 404);
  const acc = await todoAccess(storage, dc, t);
  if (!acc) return error('任务不存在', 404);
  // done_by: 共享分类记真实操作人(auth.user_id); 个人任务置 null
  const doneBy = acc.catId != null ? auth.user_id : null;
  const r = await storage.todo.markDoneWithRecur(id, acc.ownerUid, done, jumpToCurrent, todayCN(), doneBy, cloneMode);
  if (r.duplicated) {
    return json({ success: true, duplicated: true, message: '该任务已在其他设备完成，已为你刷新', cloned: false, next_id: null, next_due: null });
  }
  if (!done) await storage.todo.reopenDescendants(id, acc.ownerUid);
  // 偏好开启时(偏好跟随数据 owner):
  //   勾选 → 全部兄弟子任务均完成则逐级自动完成父任务;
  //   取消 → 沿父链把已完成的祖先恢复为未完成(父完成⇒子任务应全完成的不变量被破坏)
  if (await autoParentOn(storage, acc.ownerUid)) {
    if (done) await storage.todo.autoCompleteAncestors(id, acc.ownerUid, todayCN(), doneBy);
    else await storage.todo.reopenAncestors(id, acc.ownerUid);
  }
  return json({ success: true, message: done ? '已完成' : '已取消完成', cloned: !!r.cloned, next_id: r.next_id || null, next_due: r.next_due || null });
}

/** 安卓通知「完成」：批量完成今日到期与逾期待办；返回实际处理的叶子任务数。 */
async function completeReminderTodos({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  return json(await runReminderComplete(storage, dc, auth, false));
}

/** 安卓通知「放到明天」：仅改期今日到期任务；逾期任务保留原日期。 */
async function postponeReminderTodos({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  return json(await runReminderPostpone(storage, dc, auth, false));
}

async function runReminderComplete(storage, dc, auth, personalOnly) {
  const today = todayCN();
  const rows = personalOnly
    ? await storage.todo.listPersonalByUser(dc.uid)
    : await storage.todo.listVisibleForUser(dc.uid);
  const targets = reminderActionTargets(rows, today);
  let count = 0;
  for (const t of targets.completeRows) {
    let ownerUid = t.user_id;
    let doneBy = null;
    if (!personalOnly) {
      const acc = await todoAccess(storage, dc, t);
      if (!acc) continue;
      ownerUid = acc.ownerUid;
      doneBy = acc.catId != null ? auth.user_id : null;
    }
    await storage.todo.markDoneWithRecur(t.id, ownerUid, true, false, today, doneBy);
    if (await autoParentOn(storage, ownerUid)) {
      await storage.todo.autoCompleteAncestors(t.id, ownerUid, today, doneBy);
    }
    count++;
  }
  return { success: true, count, message: count ? '已完成' : '没有需要完成的待办' };
}

async function runReminderPostpone(storage, dc, auth, personalOnly) {
  const today = todayCN();
  const rows = personalOnly
    ? await storage.todo.listPersonalByUser(dc.uid)
    : await storage.todo.listVisibleForUser(dc.uid);
  const targets = reminderActionTargets(rows, today);
  let count = 0;
  for (const target of targets.postponeTargets) {
    const t = target.row;
    if (t.child_due) continue;
    let ownerUid = t.user_id;
    if (!personalOnly) {
      const acc = await todoAccess(storage, dc, t);
      if (!acc) continue;
      ownerUid = acc.ownerUid;
    }
    const parentRow = t.parent_id == null ? null : await storage.todo.findById(t.parent_id);
    if (!parentAllowsDate(parentRow)) continue;
    await storage.todo.update(t.id, ownerUid, {
      title: t.title,
      priority: t.priority,
      due_date: targets.tomorrow,
      category: t.category,
      note: t.note
    });
    count += target.count;
  }
  return { success: true, count, message: count ? '已移到明天' : '没有需要改期的今日待办' };
}

/** PUT /api/todo/reorder  子任务同级重排  body: { parent_id, ids:[...] }
 * 逐行校验可访问（todoAccess，含共享分类成员）且 parent_id 与 body 一致，再按各行属主批量写 sort_order
 */
async function reorderTodo({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const parentId = body.parent_id != null && body.parent_id !== '' ? parseInt(body.parent_id, 10) : null;
  const ids = Array.isArray(body.ids) ? body.ids.map(v => parseInt(v, 10)).filter(n => !isNaN(n)) : [];
  if (ids.length === 0) return error('缺少排序列表');

  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  // 逐个校验访问权限与同父，防越权/跨级。
  // 同父允许个人行与共享分类深层挂载行混排（updateTodo 产生的合法状态），各行属主可能不同，
  // 逐行记 ownerUid 交存储层双校验，不再要求整批同属个人或同一共享分类。
  const entries = [];
  for (const id of ids) {
    const t = await storage.todo.findById(id);
    if (!t) return error('任务不存在', 404);
    const acc = await todoAccess(storage, dc, t);
    if (!acc) return error('任务不存在', 404);
    const tp = t.parent_id != null ? t.parent_id : null;
    if (tp !== parentId) return error('存在跨层级的任务，无法排序', 400);
    entries.push({ id, userId: acc.ownerUid });
  }
  await storage.todo.reorder(parentId, entries);
  return json({ success: true, message: '顺序已更新' });
}

/** DELETE /api/todo/:id  删除任务（级联删除全部子任务）；共享分类中仅分类 owner 可删 */
async function removeTodo({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (body.client_request_id !== undefined) {
    try { return await deleteTodoAi({ request, env, params, body }); }
    catch (err) { return aiErrorResponse(err); }
  }
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const t = await storage.todo.findById(id);
  if (!t) return error('任务不存在', 404);
  const acc = await todoAccess(storage, dc, t);
  if (!acc) return error('任务不存在', 404);
  // 共享分类内删除是破坏性操作。两种形态：
  //   深层挂载子任务(parent_id 非空, 行归属仍是树主人) → 仅行主人本人可删
  //     (分类 owner 也不能删别人个人树里挂过来的任务)；
  //   共享分类顶层任务 → 收口给分类 owner(editor 可增改勾排, 不能删)
  if (acc.catId != null) {
    if (t.parent_id != null) {
      if (t.user_id !== dc.uid) return error('仅任务主人可删除', 403);
    } else if (acc.role !== 'owner') {
      return error('共享分类中仅创建者可删除任务', 403);
    }
  }
  const descendants = await storage.todo.collectDescendantIds(id);
  // 附件级联：先删文件本体（尽力，失败不阻断），再批量删元数据（listByTodoIds 内部已限定 source='todo'）
  const atts = await storage.file.listByTodoIds([id, ...descendants]);
  if (atts.length) {
    const fileStore = getFileStore(env);
    for (const a of atts) { if (fileStore) { try { await fileStore.delete('todo/' + a.file_token); } catch { /* 忽略 */ } } }
    await storage.file.removeByIds(atts.map(a => a.id));
  }
  await storage.todo.remove([id, ...descendants]);
  return json({ success: true, message: '任务已删除' });
}

/** DELETE /api/todo/categories?name=xx  删除个人文本分类：分类下任务保留，统一摘为「未分类」 */
async function deleteCategory({ request, env, url }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  const name = (url.searchParams.get('name') || '').trim();
  if (!name) return error('缺少分类名', 400);
  await storage.todo.clearCategory(dc.uid, name);
  return json({ success: true, message: '分类已删除，任务已转为未分类' });
}

/** PUT /api/todo/categories  重命名个人文本分类：body { old, name }，分类下任务批量改挂新名 */
async function renameCategory({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  const body = await request.json().catch(() => ({}));
  const oldName = (body.old || '').trim();
  const newName = (body.name || '').trim();
  if (!oldName || !newName) return error('分类名不能为空', 400);
  if (oldName === newName) return json({ success: true, message: '名称未变化' });
  // 新名已被占用时拒绝: 否则 UPDATE 会把两个分类的任务合并到一起且无法拆分
  if (await storage.todo.categoryExists(dc.uid, newName)) {
    return error('已存在同名分类，请换一个名称', 400);
  }
  await storage.todo.renameCategory(dc.uid, oldName, newName);
  return json({ success: true, message: '分类已重命名' });
}

/** GET /api/todo/:id/share-link  获取/生成顶层任务免密协作链接 */
async function getShareLink({ request, env, params, url }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const id = parseInt(params.id, 10);
  const t = await storage.todo.findById(id);
  if (!t || t.user_id !== auth.user_id) return error('任务不存在', 404);
  if (t.parent_id != null) return error('仅顶层任务可分享', 400);

  let token = t.share_token;
  // reset=1 时强制重置：重新生成 token 覆盖旧值，旧链接立即失效
  if (!token || url.searchParams.get('reset')) {
    token = generateToken();
    await storage.todo.setShareToken(id, token);
  }
  const base = await resolveBaseUrl(storage, env, url);
  return json({ success: true, token, link: `${base}/t/${token}` });
}

/** GET /api/todo/chart?range=  当前用户每日/每月创建量与完成量序列
 * range ∈ 7d|30d|60d|6m|1y|3y，默认 7d
 */
async function todoChart({ request, env, url }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  const range = CHART_RANGES[url.searchParams.get('range')] ? url.searchParams.get('range') : '7d';
  const raw = await storage.todo.chartRaw(dc.uid);
  const series = buildChartSeries(raw, range, todayCN());
  return json({ success: true, series });
}

/** GET /api/todo/analyze?days=  当前用户任务分析：连续达标/完成率/逾期率 + 逐日明细
 * days ∈ 30|60，默认 30；走 requireDataContext，共享数据源生效
 */
async function todoAnalyze({ request, env, url }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  const days = url.searchParams.get('days') === '60' ? 60 : 30;
  const raw = await storage.todo.chartRaw(dc.uid);
  return json({ success: true, analysis: buildAnalysis(raw, days, todayCN()) });
}

/** POST /api/todo/attachments  multipart: todo_id, file（随 X-Data-As 数据源生效） */
async function todoAttachmentUpload({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  const parsed = await readAttachmentForm(request);
  if (parsed.err) return parsed.err;
  const t = await storage.todo.findById(parsed.todoId);
  if (!t) return error('任务不存在', 404);
  const acc = await todoAccess(storage, dc, t);
  if (!acc) return error('任务不存在', 404);
  const files = getFileStore(env);
  if (!files) return error('附件存储未配置，请联系管理员绑定 R2', 503);
  return await saveFile({
    storage, files, source: 'todo', ownerUid: acc.ownerUid, todoId: t.id, file: parsed.file,
    uploaderUid: acc.catId != null ? auth.user_id : acc.ownerUid,
    isAdmin: auth.role === 'admin', refKind: parsed.refKind
  });
}

/** GET /api/todo/:id/attachments  当前任务附件元数据列表 */
async function todoAttachmentList({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const t = await storage.todo.findById(id);
  if (!t) return error('任务不存在', 404);
  if (!(await todoAccess(storage, dc, t))) return error('任务不存在', 404);
  const rows = await storage.file.listByTodo(id);
  return json({ success: true, attachments: rows.map(attachmentJson) });
}

/** DELETE /api/todo/attachments/:attId  可编辑任务者可删附件 */
async function todoAttachmentRemove({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'todo', request);
  if (dc instanceof Response) return dc;
  const att = await storage.file.findById(parseInt(params.attId, 10));
  // 合表纵深校验：任务附件删除接口只允许动 source='todo' 的行，杜绝按 id 误删用户文件
  if (!att || att.source !== 'todo') return error('附件不存在', 404);
  const t = await storage.todo.findById(att.todo_id);
  if (!t) return error('任务不存在', 404);
  if (!(await todoAccess(storage, dc, t))) return error('任务不存在', 404);
  const files = getFileStore(env);
  if (files) { try { await files.delete('todo/' + att.file_token); } catch { /* 元数据照删 */ } }
  await storage.file.removeByIds([att.id]);
  return json({ success: true, message: '附件已删除' });
}

// 免密下载 /todo-file/:token 与上限查询 /api/public/attach-max-mb 已收敛到 file.api.js

// ==================== 免密公开 ====================

/** GET /api/public/todo/:token  免密查看某顶层任务子树 */
async function publicTodoInfo({ env, params }) {
  const storage = getStorage(env);
  const root = await storage.todo.findByShareToken(params.token);
  if (!root) return error('链接无效或已失效', 404);
  await storage.users.updateLastPublic(root.user_id);
  const rows = await storage.todo.listSubtree(root.id);
  const owner = await storage.users.findById(root.user_id);
  return json({
    success: true,
    root: { id: root.id, title: root.title },
    owner_name: owner ? (owner.nickname || owner.username) : '',
    today: todayCN(),
    todos: rows
  });
}

/** POST /api/public/todo/:token  免密添加子任务（挂到该顶层任务或其子任务下）
 * body: { title, parent_id?, priority?, due_date?, category? }
 * parent_id 缺省则挂到顶层任务下；若指定必须属于该子树
 * child_due 新模式下子任务可自带截止日期/重复(新建即为叶子); 旧模式日期继承主任务
 */
async function publicAddTodo({ request, env, params }) {
  const storage = getStorage(env);
  const root = await storage.todo.findByShareToken(params.token);
  if (!root) return error('链接无效或已失效', 404);
  const body = await request.json().catch(() => ({}));
  const title = normalizeNewTodoTitle(body.title);
  if (!title) return error('请填写任务标题');

  // 子树内合法 id 集合（含 root），校验 parent 归属，防越权挂载
  const subtree = await storage.todo.listSubtree(root.id);
  const allowIds = new Set(subtree.map(r => r.id));
  let parentId = root.id;
  let parentRow = root;
  if (body.parent_id != null && body.parent_id !== '') {
    parentId = parseInt(body.parent_id, 10);
    if (!allowIds.has(parentId)) return error('父任务不属于此清单', 400);
    parentRow = await storage.todo.findById(parentId);
  }
  // 逐级门控: 能否自设日期只看【直接父】(缺省挂到 root, parentRow=root)
  const allowsOwnDate = !!parentRow.child_due;
  // 直接父勾选后子任务可自带日期; 否则日期继承父任务不单独存
  const dueDate = allowsOwnDate ? ((body.due_date || '').trim() || null) : null;
  // 允许自设日期即可带重复(任意层级; 带子女的重复任务完成时整树克隆到下一周期)
  const recFields = readRecurFields(body, allowsOwnDate);
  const id = await storage.todo.create(root.user_id, {
    parent_id: parentId, title,
    priority: normPriority(body.priority),
    due_date: dueDate,
    category: (body.category || '').trim() || null,
    note: (body.note || '').trim() || null,
    recurrence: recFields.recurrence,
    recur_interval: recFields.recur_interval,
    recur_nth: recFields.recur_nth,
    recur_weekday: recFields.recur_weekday,
    // 该免密链接对应共享分类下任务时, 匿名添加同样归入分类(shared_cat_id); created_by 为 NULL(匿名)
    shared_cat_id: root.shared_cat_id != null ? root.shared_cat_id : null,
    created_by: null
  });
  return json({ success: true, message: '已添加', id });
}

/** PUT /api/public/todo/:token/:id/done  免密勾选当前任务，校验目标属该子树
 * body: { done }
 */
async function publicToggleTodo({ request, env, params }) {
  const storage = getStorage(env);
  const root = await storage.todo.findByShareToken(params.token);
  if (!root) return error('链接无效或已失效', 404);
  const body = await request.json().catch(() => ({}));
  const done = !!body.done;

  const id = parseInt(params.id, 10);
  const subtree = await storage.todo.listSubtree(root.id);
  const allowIds = new Set(subtree.map(r => r.id));
  if (!allowIds.has(id)) return error('任务不属于此清单', 400);
  // 免密页永远用默认(旧+周期); 不接受 jumpToCurrent 参数; done_by 为 NULL(匿名操作)
  const r = await storage.todo.markDoneWithRecur(id, root.user_id, done, false, todayCN(), null);
  if (r.duplicated) {
    return json({ success: true, duplicated: true, message: '该任务已在其他设备完成，已为你刷新', cloned: false, next_id: null, next_due: null });
  }
  if (!done) await storage.todo.reopenDescendants(id, root.user_id);
  // 偏好开启时(偏好跟随链接 owner): 勾选则逐级自动完成父任务; 取消则恢复已完成的祖先
  if (await autoParentOn(storage, root.user_id)) {
    if (done) await storage.todo.autoCompleteAncestors(id, root.user_id, todayCN(), null);
    else await storage.todo.reopenAncestors(id, root.user_id);
  }
  return json({ success: true, message: done ? '已完成' : '已取消完成', cloned: !!r.cloned, next_id: r.next_id || null, next_due: r.next_due || null });
}

/** PUT /api/public/todo/:token/:id  免密编辑任务，校验目标属该子树
 * body: { title, priority?, due_date?, category?, note? }
 * 逐级门控: 能否改 due_date/重复只看【直接父】是否勾选 child_due; 勾选态节点自身不设日期。
 * 协作链接不允许切换任何 child_due 开关(仅清单所有者可在登录态/汇总页切换), 开关状态沿用现值。
 */
async function publicUpdateTodo({ request, env, params }) {
  const storage = getStorage(env);
  const root = await storage.todo.findByShareToken(params.token);
  if (!root) return error('链接无效或已失效', 404);
  const body = await request.json().catch(() => ({}));
  const title = (body.title || '').trim();
  if (!title) return error('请填写任务标题');

  const id = parseInt(params.id, 10);
  const subtree = await storage.todo.listSubtree(root.id);
  const allowIds = new Set(subtree.map(r => r.id));
  if (!allowIds.has(id)) return error('任务不属于此清单', 400);
  const isRoot = id === root.id;
  const selfRow = isRoot ? root : subtree.find(r => r.id === id);
  const parentRow = isRoot ? null : subtree.find(r => r.id === selfRow.parent_id);
  const allowsDate = parentAllowsDate(parentRow);
  const selfChildDue = !!selfRow.child_due;
  let dueDate, allowRecur;
  if (isRoot) {
    // 勾选态根任务不设日期; 传统根任务可设日期与重复
    dueDate = selfChildDue ? null : ((body.due_date || '').trim() || null);
    allowRecur = !selfChildDue;
  } else {
    // 勾选态子任务不设日期; 否则直接父勾选才可自设日期; 重复任意层级可设(带子女时完成走整树克隆)
    dueDate = (!selfChildDue && allowsDate) ? ((body.due_date || '').trim() || null) : null;
    allowRecur = !selfChildDue && allowsDate;
  }
  // 优先级/分类门控与截止日期同条件(协作链接口径一致): 能设日期才可设
  const canHavePriCat = !selfChildDue && allowsDate;
  const payload = {
    title,
    priority: canHavePriCat ? normPriority(body.priority) : null,
    due_date: dueDate,
    category: canHavePriCat ? ((body.category || '').trim() || null) : null,
    note: (body.note || '').trim() || null
  };
  if (Object.prototype.hasOwnProperty.call(body, 'recurrence')) {
    const recFields = readRecurFields(body, allowRecur);
    payload.recurrence = recFields.recurrence;
    payload.recur_interval = recFields.recur_interval;
    payload.recur_nth = recFields.recur_nth;
    payload.recur_weekday = recFields.recur_weekday;
  }
  await storage.todo.update(id, root.user_id, payload);
  const deleted = await pruneTodoNotes(storage, env, id, payload.note);
  return json({ success: true, message: '任务已更新', deleted });
}

/** GET /api/public/todo-report/:token  免密报告查看：该用户全部待办
 * token 优先匹配 push_config(module=todo).report_token，回退顶层任务 share_token
 */
async function publicTodoReport({ env, params }) {
  const storage = getStorage(env);
  let userId = null;
  const pushRow = await storage.push.findByReportToken(params.token);
  if (pushRow && pushRow.module === 'todo') {
    userId = pushRow.user_id;
  } else {
    const root = await storage.todo.findByShareToken(params.token);
    if (root) userId = root.user_id;
  }
  if (userId == null) return error('链接无效或已失效', 404);

  await storage.users.updateLastPublic(userId);
  // 免密报告口径: 本人拥有的全部任务(含本人作为 owner 的共享分类),
  // 不含他人拥有仅共享给我的任务(匿名链接不泄露家人数据)
  const rows = await storage.todo.listOwnedByUser(userId);
  const owner = await storage.users.findById(userId);
  return json({
    success: true,
    owner_name: owner ? (owner.nickname || owner.username) : '',
    today: todayCN(),
    todos: rows,
    stats: countStats(rows, todayCN())
  });
}

/** GET /api/public/todo-chart/:token?range=  免密图表数据
 * token 匹配 push_config(module=todo).report_token → 统计该用户全部任务；
 * 否则匹配顶层任务 share_token → 仅统计该清单子树。默认 7d
 */
async function publicTodoChart({ env, params, url }) {
  const storage = getStorage(env);
  const range = CHART_RANGES[url.searchParams.get('range')] ? url.searchParams.get('range') : '7d';
  let raw = null;
  const pushRow = await storage.push.findByReportToken(params.token);
  if (pushRow && pushRow.module === 'todo') {
    // 免密图表同报告口径: 仅本人拥有(含本人共享分类), 排除他人共享给我的任务
    raw = await storage.todo.chartRaw(pushRow.user_id, 8, null, 'owned');
  } else {
    const root = await storage.todo.findByShareToken(params.token);
    if (!root) return error('链接无效或已失效', 404);
    const subtree = await storage.todo.listSubtree(root.id);
    raw = await storage.todo.chartRaw(root.user_id, 8, subtree.map(r => r.id));
  }
  const series = buildChartSeries(raw, range, todayCN());
  return json({ success: true, series });
}

/** GET /api/public/todo-analyze/:token?days=  report_token 免密任务分析
 * 仅接受用户级 report_token（module=todo，跨全部清单）；不支持单清单 share_token 子树
 */
async function publicTodoAnalyze({ env, params, url }) {
  const storage = getStorage(env);
  const days = url.searchParams.get('days') === '60' ? 60 : 30;
  const pushRow = await storage.push.findByReportToken(params.token);
  if (!pushRow || pushRow.module !== 'todo') return error('链接无效或已失效', 404);
  // 免密分析同报告口径: 仅本人拥有(含本人共享分类)
  const raw = await storage.todo.chartRaw(pushRow.user_id, 8, null, 'owned');
  return json({ success: true, analysis: buildAnalysis(raw, days, todayCN()) });
}

/** 小组件响应体构造（鉴权方式由调用方决定）。scope/limit 解析与公开/登录两口径一致。
 *  scopePersonal=true(report_token 免密): 仅个人任务; false(登录态 Cookie): 含共享分类 */
async function buildWidgetPayload(storage, userId, url, touchLastPublic, scopePersonal) {
  const scopeRaw = url.searchParams.get('scope');
  const scope = (scopeRaw === 'today' || scopeRaw === 'overdue' || scopeRaw === 'all') ? scopeRaw : 'cur';
  let limit = parseInt(url.searchParams.get('limit') || '20', 10);
  if (!isFinite(limit)) limit = 20;
  limit = Math.max(1, Math.min(50, limit));

  if (touchLastPublic) await storage.users.updateLastPublic(userId);
  const rows = scopePersonal
    ? await storage.todo.listPersonalByUser(userId)
    : await storage.todo.listVisibleForUser(userId);
  const owner = await storage.users.findById(userId);
  const today = todayCN();
  return {
    success: true,
    owner_name: owner ? (owner.nickname || owner.username) : '',
    today,
    stats: countStats(rows, today),
    groups: buildWidgetGroups(rows, today, scope, limit),
    // 明日到期明细独立于小组件 scope：同 rows 二次纯计算，供安卓晚档提醒展开，口径同 stats.tomorrow
    tomorrow_groups: buildWidgetGroups(rows, today, 'tomorrow', limit)
  };
}

/** GET /api/public/todo-widget/:token?scope=&limit=  小组件专用：轻量「顶层分组」数据
 * scope ∈ cur(默认,今日+逾期)|today|overdue|all；limit 默认 20，clamp [1,50]
 * 仅接受 module=todo 的 report_token（与 todo-all 汇总页同口径），不接受单清单 share_token
 */
async function widgetTodo({ env, params, url }) {
  const storage = getStorage(env);
  const userId = await resolveUserByReportToken(storage, params.token);
  if (userId == null) return error('链接无效或已失效', 404);
  return json(await buildWidgetPayload(storage, userId, url, true, true));
}

/** GET /api/todo-widget?scope=&limit=  登录态小组件数据：复用 App 会话 Cookie（sid），无需 report_token */
async function widgetTodoAuth({ request, env, url }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  return json(await buildWidgetPayload(storage, auth.user_id, url, false, false));
}

// ==================== 免密汇总协作（用户级 report_token，跨全部清单可写） ====================

/** 由 report_token 解析用户 id（module=todo），无效返回 null */
async function resolveUserByReportToken(storage, token) {
  const pushRow = await storage.push.findByReportToken(token);
  if (pushRow && pushRow.module === 'todo') return pushRow.user_id;
  return null;
}

/**
 * 公开附件操作鉴权：token 先按 report_token 解析（用户级，user_id 匹配即可），
 * 再按清单 share_token 解析（任务必须在该清单子树内）。
 * 返回 { ok:true, can(todoId) } 或 { ok:false, response }
 */
async function resolvePublicAttachment(storage, token) {
  const userId = await resolveUserByReportToken(storage, token);
  if (userId != null) {
    return {
      ok: true,
      can: async (todoId) => {
        const t = await storage.todo.findById(todoId);
        return !!(t && t.user_id === userId);
      }
    };
  }
  const root = await storage.todo.findByShareToken(token);
  if (root) {
    const ids = new Set([root.id, ...(await storage.todo.listSubtree(root.id)).map(r => r.id)]);
    return { ok: true, can: async (todoId) => ids.has(todoId) };
  }
  return { ok: false, response: error('链接无效或已失效', 404) };
}

/** POST /api/public/todo-att/:token  multipart: todo_id, file（report_token 或清单 share_token） */
async function publicTodoAttachmentUpload({ request, env, params }) {
  const storage = getStorage(env);
  const resolved = await resolvePublicAttachment(storage, params.token);
  if (!resolved.ok) return resolved.response;
  const parsed = await readAttachmentForm(request);
  if (parsed.err) return parsed.err;
  const t = await storage.todo.findById(parsed.todoId);
  if (!t || !(await resolved.can(parsed.todoId))) return error('任务不存在', 404);
  const files = getFileStore(env);
  if (!files) return error('附件存储未配置，请联系管理员', 503);
  // 公开链接无登录身份：归属记任务 owner，uploader_uid 留空
  return await saveFile({
    storage, files, source: 'todo', ownerUid: t.user_id, todoId: parsed.todoId,
    file: parsed.file, refKind: parsed.refKind
  });
}

/** GET /api/public/todo-att/:token?todo_id=  附件列表 */
async function publicTodoAttachmentList({ env, params, url }) {
  const storage = getStorage(env);
  const resolved = await resolvePublicAttachment(storage, params.token);
  if (!resolved.ok) return resolved.response;
  const todoId = parseInt(url.searchParams.get('todo_id'), 10);
  if (!todoId || !(await resolved.can(todoId))) return error('任务不存在', 404);
  const rows = await storage.file.listByTodo(todoId);
  return json({ success: true, attachments: rows.map(attachmentJson) });
}

/** DELETE /api/public/todo-att/:token/:attId */
async function publicTodoAttachmentRemove({ env, params }) {
  const storage = getStorage(env);
  const resolved = await resolvePublicAttachment(storage, params.token);
  if (!resolved.ok) return resolved.response;
  const att = await storage.file.findById(parseInt(params.attId, 10));
  // 合表纵深校验：仅允许操作任务附件行（source='todo'）
  if (!att || att.source !== 'todo' || !(await resolved.can(att.todo_id))) return error('附件不存在', 404);
  const files = getFileStore(env);
  if (files) { try { await files.delete('todo/' + att.file_token); } catch { /* 元数据照删 */ } }
  await storage.file.removeByIds([att.id]);
  return json({ success: true, message: '附件已删除' });
}

/** POST /api/public/todo-all/:token  免密汇总页添加任务
 * body: { title, parent_id?, priority?, due_date?, category?, note?, child_due? }
 * parent_id 缺省则新建顶层清单(旧模式可设 due_date, 或带 child_due 开新模式)；
 * 指定则须属该用户，作为其子任务(child_due 新模式下可自带日期/重复)
 */
async function publicAllAdd({ request, env, params }) {
  const storage = getStorage(env);
  const userId = await resolveUserByReportToken(storage, params.token);
  if (userId == null) return error('链接无效或已失效', 404);
  const body = await request.json().catch(() => ({}));
  const title = normalizeNewTodoTitle(body.title);
  if (!title) return error('请填写任务标题');

  let parentId = null;
  let parentRow = null;
  if (body.parent_id != null && body.parent_id !== '') {
    parentId = parseInt(body.parent_id, 10);
    parentRow = await storage.todo.findById(parentId);
    // user_id 校验即安全边界: 本人拥有的共享分类任务可在免密页挂子任务, 他人拥有的任务在此被挡
    if (!parentRow || parentRow.user_id !== userId) return error('父任务不属于此清单', 400);
  }
  // child_due 开关仅新建顶层主任务时由勾选框传入; 子任务建后通过编辑勾选(逐级门控)
  const childDue = parentId == null ? !!body.child_due : false;
  // 自设日期/重复: 顶层恒可(勾选 child_due 后自身清空); 子任务须直接父勾选
  const allowsOwnDate = parentAllowsDate(parentRow) && !childDue;
  const dueDate = allowsOwnDate ? ((body.due_date || '').trim() || null) : null;
  const recFields = readRecurFields(body, allowsOwnDate);
  const id = await storage.todo.create(userId, {
    parent_id: parentId, title,
    priority: allowsOwnDate ? normPriority(body.priority) : null,
    due_date: dueDate,
    category: allowsOwnDate ? ((body.category || '').trim() || null) : null,
    note: (body.note || '').trim() || null,
    child_due: childDue ? 1 : 0,
    recurrence: recFields.recurrence,
    recur_interval: recFields.recur_interval,
    recur_nth: recFields.recur_nth,
    recur_weekday: recFields.recur_weekday,
    // 挂到本人共享分类父任务下时继承其分类(与单清单 publicAdd 同口径); 顶层新建恒为个人任务;
    // 匿名 created_by 为 NULL
    shared_cat_id: parentRow && parentRow.shared_cat_id != null ? parentRow.shared_cat_id : null,
    created_by: null
  });
  return json({ success: true, message: '已添加', id });
}

/** PUT /api/public/todo-all/:token/:id/done  免密汇总页勾选当前任务，校验任务属该用户
 * body: { done }
 */
async function publicAllToggle({ request, env, params }) {
  const storage = getStorage(env);
  const userId = await resolveUserByReportToken(storage, params.token);
  if (userId == null) return error('链接无效或已失效', 404);
  const body = await request.json().catch(() => ({}));
  const done = !!body.done;

  const id = parseInt(params.id, 10);
  const t = await storage.todo.findById(id);
  // user_id 校验即安全边界: 本人拥有的共享分类任务可匿名勾选, 他人拥有的任务在此被挡
  if (!t || t.user_id !== userId) return error('任务不存在', 404);
  // 免密汇总页永远用默认(旧+周期); done_by 为 NULL(匿名操作)
  const r = await storage.todo.markDoneWithRecur(id, userId, done, false, todayCN(), null);
  if (r.duplicated) {
    return json({ success: true, duplicated: true, message: '该任务已在其他设备完成，已为你刷新', cloned: false, next_id: null, next_due: null });
  }
  if (!done) await storage.todo.reopenDescendants(id, userId);
  // 偏好开启时(偏好跟随数据 owner): 勾选则逐级自动完成父任务; 取消则恢复已完成的祖先
  if (await autoParentOn(storage, userId)) {
    if (done) await storage.todo.autoCompleteAncestors(id, userId, todayCN(), null);
    else await storage.todo.reopenAncestors(id, userId);
  }
  return json({ success: true, message: done ? '已完成' : '已取消完成', cloned: !!r.cloned, next_id: r.next_id || null, next_due: r.next_due || null });
}

/** PUT /api/public/todo-all/:token/:id  免密汇总页编辑，校验任务属该用户
 * body: { title, priority?, due_date?, category?, note?, child_due? }
 * 旧模式仅顶层任务可改 due_date/重复; child_due 新模式顶层不设日期, 子任务(叶子)可各自设置;
 * 汇总页为用户级 token(所有者本人使用), 允许顶层切换 child_due 模式
 */
async function publicAllUpdate({ request, env, params }) {
  const storage = getStorage(env);
  const userId = await resolveUserByReportToken(storage, params.token);
  if (userId == null) return error('链接无效或已失效', 404);
  const body = await request.json().catch(() => ({}));
  const title = (body.title || '').trim();
  if (!title) return error('请填写任务标题');

  const id = parseInt(params.id, 10);
  const t = await storage.todo.findById(id);
  // user_id 校验即安全边界: 本人拥有的共享分类任务可匿名编辑, 他人拥有的任务在此被挡
  if (!t || t.user_id !== userId) return error('任务不存在', 404);
  const isRoot = t.parent_id == null;
  const parentRow = isRoot ? null : await storage.todo.findById(t.parent_id);
  // 逐级门控: 顶层恒允许; 子任务须其【直接父】勾选 child_due 才能自设日期/切换自身开关
  const allowsDate = parentAllowsDate(parentRow);

  // child_due 开关(汇总页为所有者本人, 直接父允许即可切任意层):
  // 开→自身日期/重复清空; 关→清空整支后代日期/重复/开关, 后代回到跟随本任务日期
  let selfChildDue = !!t.child_due;
  if (allowsDate && Object.prototype.hasOwnProperty.call(body, 'child_due')) {
    const want = !!body.child_due;
    if (want && !selfChildDue) selfChildDue = true;
    else if (!want && selfChildDue) {
      selfChildDue = false;
      await storage.todo.clearSubtreeDates(id);
    }
  }
  const dueDate = selfChildDue
    ? null
    : (allowsDate ? ((body.due_date || '').trim() || null) : null);
  // 重复任意层级可设(带子女时完成走整树克隆); 勾选态不允许
  const allowRecur = isRoot ? !selfChildDue : (!selfChildDue && allowsDate);
  // 优先级/分类门控与截止日期同条件: 能设日期才可设, 否则强制 null
  const canHavePriCat = !selfChildDue && allowsDate;
  const payload = {
    title,
    priority: canHavePriCat ? normPriority(body.priority) : null,
    due_date: dueDate,
    category: canHavePriCat ? ((body.category || '').trim() || null) : null,
    note: (body.note || '').trim() || null
  };
  if (allowsDate && Object.prototype.hasOwnProperty.call(body, 'child_due')) {
    payload.child_due = selfChildDue ? 1 : 0;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'recurrence') || selfChildDue) {
    const recFields = readRecurFields(body, allowRecur);
    payload.recurrence = recFields.recurrence;
    payload.recur_interval = recFields.recur_interval;
    payload.recur_nth = recFields.recur_nth;
    payload.recur_weekday = recFields.recur_weekday;
  }
  await storage.todo.update(id, userId, payload);
  const deleted = await pruneTodoNotes(storage, env, id, payload.note);
  return json({ success: true, message: '任务已更新', deleted });
}

/** PUT /api/public/todo-all/:token/reminder/complete 免密通知快捷完成 */
async function publicAllReminderComplete({ env, params }) {
  const storage = getStorage(env);
  const userId = await resolveUserByReportToken(storage, params.token);
  if (userId == null) return error('链接无效或已失效', 404);
  return json(await runReminderComplete(storage, { uid: userId }, { user_id: null }, true));
}

/** PUT /api/public/todo-all/:token/reminder/tomorrow 免密通知快捷改期到明天 */
async function publicAllReminderPostpone({ env, params }) {
  const storage = getStorage(env);
  const userId = await resolveUserByReportToken(storage, params.token);
  if (userId == null) return error('链接无效或已失效', 404);
  return json(await runReminderPostpone(storage, { uid: userId }, { user_id: null }, true));
}

/** PUT /api/public/todo/:token/reorder  免密单清单页子任务同级重排  body: { parent_id, ids:[...] }
 * 校验 ids 与 parent 都属该 share_token 对应的子树，再批量写 sort_order
 */
async function publicReorder({ request, env, params }) {
  const storage = getStorage(env);
  const root = await storage.todo.findByShareToken(params.token);
  if (!root) return error('链接无效或已失效', 404);
  const body = await request.json().catch(() => ({}));
  const parentId = body.parent_id != null && body.parent_id !== '' ? parseInt(body.parent_id, 10) : null;
  const ids = Array.isArray(body.ids) ? body.ids.map(v => parseInt(v, 10)).filter(n => !isNaN(n)) : [];
  if (ids.length === 0) return error('缺少排序列表');

  const subtree = await storage.todo.listSubtree(root.id);
  const allowIds = new Set(subtree.map(r => r.id));
  // parent 必须在子树内(允许等于 root.id, 即对 root 的直接子任务排序)
  if (parentId == null || !allowIds.has(parentId)) return error('父任务不属于此清单', 400);
  for (const id of ids) {
    const t = await storage.todo.findById(id);
    if (!t || !allowIds.has(id)) return error('任务不属于此清单', 404);
    const tp = t.parent_id != null ? t.parent_id : null;
    if (tp !== parentId) return error('存在跨层级的任务，无法排序', 400);
  }
  await storage.todo.reorder(parentId, ids.map(id => ({ id, userId: root.user_id })));
  return json({ success: true, message: '顺序已更新' });
}

/** PUT /api/public/todo-all/:token/reorder  免密汇总页子任务同级重排  body: { parent_id, ids:[...] }
 * 校验 ids 全属该用户且 parent_id 与 body 一致，再批量写 sort_order
 */
async function publicAllReorder({ request, env, params }) {
  const storage = getStorage(env);
  const userId = await resolveUserByReportToken(storage, params.token);
  if (userId == null) return error('链接无效或已失效', 404);
  const body = await request.json().catch(() => ({}));
  const parentId = body.parent_id != null && body.parent_id !== '' ? parseInt(body.parent_id, 10) : null;
  const ids = Array.isArray(body.ids) ? body.ids.map(v => parseInt(v, 10)).filter(n => !isNaN(n)) : [];
  if (ids.length === 0) return error('缺少排序列表');

  for (const id of ids) {
    const t = await storage.todo.findById(id);
    if (!t || t.user_id !== userId) return error('任务不存在', 404);
    if (t.shared_cat_id != null) return error('该任务属共享分类，请登录后在待办页操作', 400);
    const tp = t.parent_id != null ? t.parent_id : null;
    if (tp !== parentId) return error('存在跨层级的任务，无法排序', 400);
  }
  await storage.todo.reorder(parentId, ids.map(id => ({ id, userId })));
  return json({ success: true, message: '顺序已更新' });
}

export {
  listTodos, createTodo, updateTodo, toggleTodo, completeReminderTodos, postponeReminderTodos, removeTodo, deleteCategory, renameCategory, getShareLink, todoChart, todoAnalyze, reorderTodo,
  todoAttachmentUpload, todoAttachmentList, todoAttachmentRemove,
  publicTodoInfo, publicAddTodo, publicToggleTodo, publicUpdateTodo, publicReorder, publicTodoReport, publicTodoChart, publicTodoAnalyze,
  publicTodoAttachmentUpload, publicTodoAttachmentList, publicTodoAttachmentRemove,
  widgetTodo, widgetTodoAuth,
  publicAllAdd, publicAllToggle, publicAllUpdate, publicAllReminderComplete, publicAllReminderPostpone, publicAllReorder
};
