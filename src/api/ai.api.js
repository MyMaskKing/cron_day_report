/**
 * AI 设置与模块请求公共入口。
 * 设置读写与模型/连接探测不要求 ai_enabled；模块 AI 请求必须先通过总开关。
 */

import { requireAuth } from '../auth/middleware.js';
import { json } from '../router.js';
import { getStorage } from '../storage/adapter.js';
import { requireDataContext } from './share.api.js';
import {
  AI_MODULES,
  aiError,
  isAiError,
  assertAiModule,
  optionalText,
  booleanValue,
  normalizeClientRequestId,
  buildActionRequestKey,
  buildConfirmedActionHash,
  sameAiRequestHash,
  readJsonBody,
  consumeAiRateLimit
} from '../services/ai-common.service.js';
import {
  loadAiMasterKeyFromStorage,
  encryptAiKey,
  decryptAiKey,
  aiKeyHint
} from '../services/ai-credential.service.js';
import {
  AI_PROTOCOLS,
  DEFAULT_AI_PROTOCOL,
  normalizeAiProtocol,
  normalizeProviderBaseUrl,
  resolveAiAdapter
} from '../services/ai-provider.service.js';

const moduleHandlers = new Map();

/** 后续模块只注册自己的 context/draft/analyze，不在 index.js 重复写鉴权与路由。 */
function registerAiModule(module, handlers) {
  assertAiModule(module);
  if (!handlers || typeof handlers !== 'object') throw new Error('invalid AI module handlers');
  moduleHandlers.set(module, handlers);
}

function aiErrorResponse(err) {
  if (isAiError(err)) {
    return json(
      { success: false, code: err.code, message: err.message },
      err.status || 400,
      err.headers || {}
    );
  }
  // 不返回 err.message / stack：底层 SQL、fetch 或第三方异常可能含敏感信息。
  return json(
    { success: false, code: 'AI_INTERNAL_ERROR', message: 'AI 服务暂时不可用，请稍后重试' },
    500
  );
}

function withAi(handler) {
  return async context => {
    try {
      return await handler(context);
    } catch (err) {
      return aiErrorResponse(err);
    }
  };
}

/**
 * AI 统一会话门禁：模拟登录一律拒绝；免密受限会话按 module 区分放行范围。
 * module 为 null 表示设置面（settings/models/test/enabled/delete-key）——受限会话即使
 * 只读也会改写主人的 Base URL 并借 test 外带已存 Key，因此整面拒绝；传模块名时只允许
 * 与会话自带的 quicklogin_module 一致的那一个。'agent' 是意图入口特例，只允许通过会话，
 * 识别出具体模块后仍必须与 quicklogin_module 再次比对。判定先于业务数据读取与供应商调用。
 * 依据一律取服务端会话里的 quicklogin_module，不信任前端变量或自报请求头。
 */
async function requireAiSession(request, env, module = null) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  if (auth.impersonating) {
    throw aiError('AI_IMPERSONATION_DISABLED', '模拟登录状态下不能使用 AI', 403);
  }
  const quick = auth.quicklogin_module || '';
  if (quick) {
    if (!module) {
      throw aiError('AI_FORBIDDEN', '免密登录会话不能修改或探测 AI 设置，请用完整登录操作', 403);
    }
    if (module !== 'agent' && module !== quick) {
      throw aiError('AI_FORBIDDEN', '免密登录会话只能使用对应模块的 AI', 403);
    }
  }
  return { auth, storage: getStorage(env) };
}

async function getAiSettingsRow(storage, uid) {
  const row = await storage.users.getAiSettings(uid);
  if (!row) throw aiError('AI_NOT_CONFIGURED', 'AI 设置尚不可用', 409);
  return row;
}

/**
 * 有效 AI 共享来源：成员关系与分享者邀请均未撤销，且分享者本人已启用 AI。
 * 返回 { ownerId, ownerRow, ownerName, memberId } 或 null；memberId 供成员退出共享。
 */
async function findSharedAiSource(storage, uid) {
  const membership = await storage.aiShare.findActiveMembership(uid);
  if (!membership) return null;
  const ownerId = Number(membership.owner_user_id);
  if (!ownerId || ownerId === Number(uid)) return null;
  const ownerRow = await storage.users.getAiSettings(ownerId);
  if (!ownerRow || Number(ownerRow.ai_enabled) !== 1) return null;
  const owner = await storage.users.findById(ownerId);
  const ownerName = (owner && (owner.nickname || owner.username))
    || membership.owner_nickname || membership.owner_username || '分享者';
  return { ownerId, ownerRow, ownerName, memberId: membership.member_id };
}

/**
 * 解析本次 AI 请求实际使用的配置：本人启用优先；否则用有效共享的分享者配置。
 * keyOwnerId 是 Key 密文所属者，解密 AAD 必须用它（成员不能拿自己 uid 解密分享者的 Key）。
 */
async function resolveAiAccess(storage, uid) {
  const own = await getAiSettingsRow(storage, uid);
  if (Number(own.ai_enabled) === 1) {
    return { settings: own, keyOwnerId: uid, shared: false, ownerName: null };
  }
  const shared = await findSharedAiSource(storage, uid);
  if (shared) {
    return {
      settings: shared.ownerRow,
      keyOwnerId: shared.ownerId,
      shared: true,
      ownerName: shared.ownerName
    };
  }
  throw aiError('AI_DISABLED', 'AI 尚未启用，请先在个人设置中开启', 403);
}

async function assertAiEnabled(storage, uid) {
  return await resolveAiAccess(storage, uid);
}

/** 页面 AI 入口与后端同一口径：本人启用或有效共享来源可用。 */
async function hasAiAccess(storage, uid) {
  const own = await storage.users.getAiSettings(uid);
  if (own && Number(own.ai_enabled) === 1) return true;
  return !!(await findSharedAiSource(storage, uid));
}

/** 逐项列出缺失配置，让启用/探测失败提示直接指出缺的是地址、模型还是 Key。 */
function missingAiConfig(row, { includeModel = true } = {}) {
  const missing = [];
  if (!row.ai_base_url) missing.push('填写 AI 服务地址');
  if (includeModel && !row.ai_model) missing.push('填写模型名称');
  if (!row.ai_api_key_cipher) missing.push('保存 API Key');
  return missing;
}

function incompleteAiConfigError(missing) {
  return aiError('AI_NOT_CONFIGURED', `AI 配置不完整，还需${missing.join('、')}`, 409);
}

function settingsView(row, vaultAvailable) {
  const baseUrl = row.ai_base_url || '';
  const model = row.ai_model || '';
  const cipher = row.ai_api_key_cipher || '';
  const configured = !!cipher;
  return {
    protocol: row.ai_protocol || DEFAULT_AI_PROTOCOL,
    base_url: baseUrl,
    model,
    api_key_configured: configured,
    configured,
    api_key_hint: row.ai_api_key_hint || '',
    vault_available: !!vaultAvailable,
    enabled: Number(row.ai_enabled) === 1,
    ready: !!(baseUrl && model && configured)
  };
}

async function vaultAvailable(storage) {
  return !!(await loadAiMasterKeyFromStorage(storage));
}

const getAiSettings = withAi(async ({ request, env }) => {
  const session = await requireAiSession(request, env);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  const row = await getAiSettingsRow(storage, auth.user_id);
  const shared = await findSharedAiSource(storage, auth.user_id);
  return json({
    success: true,
    settings: settingsView(row, await vaultAvailable(storage)),
    shared_by: shared ? { name: shared.ownerName, member_id: shared.memberId } : null
  });
});

const putAiSettings = withAi(async ({ request, env }) => {
  const session = await requireAiSession(request, env);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  const body = await readJsonBody(request);
  if (Object.prototype.hasOwnProperty.call(body, 'enabled')) {
    throw aiError('AI_INPUT_INVALID', '请使用独立的启用开关接口', 400);
  }
  const baseUrl = optionalText(body.base_url, 500, 'AI 服务地址');
  const model = optionalText(body.model, 150, '模型名称');
  if (baseUrl) normalizeProviderBaseUrl(baseUrl);
  // 协议：缺省或 null 保留旧值；空串回落默认；其余必须在已支持清单内，非法值 400 且不落库
  const protocol = body.protocol === undefined || body.protocol === null
    ? undefined
    : normalizeAiProtocol(optionalText(body.protocol, 50, '协议类型'));
  const newKey = body.api_key === undefined || body.api_key === null
    ? ''
    : optionalText(body.api_key, 1024, 'AI Key', { trim: false });
  // 空串沿用旧契约：保留原 Key；不把 Key 写进日志或响应。
  const replaceKey = newKey !== '';
  const master = await loadAiMasterKeyFromStorage(storage);
  let cipher = null;
  let hint = null;
  if (replaceKey) {
    if (!master) throw aiError('AI_VAULT_UNAVAILABLE', '服务器尚未配置 AI Key 保险库，暂时不能保存 Key', 503);
    cipher = await encryptAiKey(newKey, auth.user_id, master);
    hint = aiKeyHint(newKey);
  }
  await storage.users.saveAiSettings(auth.user_id, {
    baseUrl,
    model,
    protocol,
    cipher,
    hint,
    replaceKey
  });
  const row = await getAiSettingsRow(storage, auth.user_id);
  return json({ success: true, settings: settingsView(row, !!master) });
});

const setAiEnabled = withAi(async ({ request, env }) => {
  const session = await requireAiSession(request, env);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  const body = await readJsonBody(request);
  const enabled = booleanValue(body.enabled, '启用状态');
  if (enabled) {
    const row = await getAiSettingsRow(storage, auth.user_id);
    const missing = missingAiConfig(row);
    if (missing.length) throw incompleteAiConfigError(missing);
    normalizeProviderBaseUrl(row.ai_base_url);
    const master = await loadAiMasterKeyFromStorage(storage);
    if (!master) throw aiError('AI_VAULT_UNAVAILABLE', '服务器尚未配置 AI Key 保险库', 503);
    await decryptAiKey(row.ai_api_key_cipher, auth.user_id, master);
  }
  await storage.users.setAiEnabled(auth.user_id, enabled);
  const row = await getAiSettingsRow(storage, auth.user_id);
  return json({ success: true, settings: settingsView(row, await vaultAvailable(storage)) });
});

const deleteAiKey = withAi(async ({ request, env }) => {
  const session = await requireAiSession(request, env);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  await storage.users.clearAiKey(auth.user_id);
  const row = await getAiSettingsRow(storage, auth.user_id);
  return json({ success: true, settings: settingsView(row, await vaultAvailable(storage)) });
});

/**
 * 模块公共准备：auth/impersonation → body（调用方已读）→ dc → ai_enabled。
 * requireDataContext 只解析共享授权；enabled 检查先于模块目标和业务明细读取。
 * monitor 始终使用 auth.user_id，不接受 X-Data-As。
 */
async function prepareAiModule({ request, env, module, body = null }) {
  assertAiModule(module);
  const session = await requireAiSession(request, env, module);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  let dc = { uid: auth.user_id, shared: false, owner: null };
  if (module !== 'monitor') {
    const result = await requireDataContext(storage, auth, module, request);
    if (result instanceof Response) return result;
    dc = result;
  }
  const access = await assertAiEnabled(storage, auth.user_id);
  return {
    request, env, auth, storage, module, body, dc,
    settings: access.settings,
    keyOwnerId: access.keyOwnerId,
    aiShared: access.shared,
    aiOwnerName: access.ownerName
  };
}

/** 现有写入 API 的 AI 确认分支复用同一套登录、开关与 dc 检查。 */
async function prepareAiWriteConfirmation({ request, env, module }) {
  return await prepareAiModule({ request, env, module });
}

async function resolveAiProvider(ai) {
  const { auth, settings, storage } = ai;
  const missing = missingAiConfig(settings);
  if (missing.length) throw incompleteAiConfigError(missing);
  // 协议先于解密解析：未支持的协议不会解密 Key，也不会发起任何请求
  const protocol = normalizeAiProtocol(settings.ai_protocol);
  const adapter = resolveAiAdapter(protocol);
  normalizeProviderBaseUrl(settings.ai_base_url);
  const master = await loadAiMasterKeyFromStorage(storage);
  if (!master) throw aiError('AI_VAULT_UNAVAILABLE', 'AI Key 保险库不可用，请联系管理员', 503);
  // Key 密文 AAD 绑定保存者 uid：共享场景必须用分享者 uid（keyOwnerId）解密
  const apiKey = await decryptAiKey(settings.ai_api_key_cipher, ai.keyOwnerId ?? auth.user_id, master);
  return {
    protocol,
    adapter,
    baseUrl: settings.ai_base_url,
    model: settings.ai_model,
    apiKey
  };
}

async function consumeProviderRateLimit(ai) {
  if (ai.rateLimitConsumed) return { skipped: true };
  return await consumeAiRateLimit(ai.env, ai.auth.user_id);
}

/**
 * 设置探测（models/test）只要求已保存 Base URL 与 Key 且可解密，不要求 ai_enabled，
 * 也不要求已保存模型名：新用户可先拉取模型、逐个试连，再回填并保存模型。
 * 不读取共享数据源；test 显式传入的 model 只用于本次请求，绝不写库。
 */
function withSettingsProbe(probe, { needModel = false } = {}) {
  return withAi(async ({ request, env }) => {
    const session = await requireAiSession(request, env);
    if (session instanceof Response) return session;
    const { auth, storage } = session;
    const settings = await getAiSettingsRow(storage, auth.user_id);
    const missing = missingAiConfig(settings, { includeModel: false });
    if (missing.length) throw incompleteAiConfigError(missing);
    let model = typeof settings.ai_model === 'string' ? settings.ai_model.trim() : '';
    if (needModel) {
      const body = await readJsonBody(request);
      // 只有显式传了 model（含 null/空串）才按本次输入校验；未传才回落已保存模型。
      if (body.model !== undefined) model = optionalText(body.model, 150, '模型名称');
      if (!model) throw aiError('AI_INPUT_INVALID', '请填写或选择模型名称', 400);
      if (model.length > 150) throw aiError('AI_INPUT_INVALID', '模型名称过长', 400);
    }
    // 协议先于解密解析：未支持的协议不会解密 Key，也不会发起任何请求
    const protocol = normalizeAiProtocol(settings.ai_protocol);
    const adapter = resolveAiAdapter(protocol);
    normalizeProviderBaseUrl(settings.ai_base_url);
    const master = await loadAiMasterKeyFromStorage(storage);
    if (!master) throw aiError('AI_VAULT_UNAVAILABLE', 'AI Key 保险库不可用，请联系管理员', 503);
    const apiKey = await decryptAiKey(settings.ai_api_key_cipher, auth.user_id, master);
    const ai = { env, auth, settings };
    await consumeProviderRateLimit(ai);
    const provider = { protocol, adapter, baseUrl: settings.ai_base_url, model, apiKey };
    // 两条探测路径都按协议走适配器表；未支持协议在上方已受控拒绝，不会扣减限流
    const result = await probe(adapter, provider, settings);
    return json({ success: true, ...result });
  });
}

const getAiModels = withSettingsProbe((adapter, provider, settings) =>
  adapter.models({ ...provider, cipher: settings.ai_api_key_cipher })
);
const testAiConnection = withSettingsProbe((adapter, provider) =>
  adapter.test(provider), { needModel: true }
);

/**
 * AI 严格写入分支的收据预检。只返回收据本身，不返回任何业务资源；
 * 调用方仍须重新检查 dc/目标权限，重放也不能跳过授权。
 * requestHash 必须覆盖 dcUid/module/action/target/expected/最终 fields。
 */
async function prepareAiActionReceipt({
  storage, authUid, dcUid, module, action, clientRequestId, requestHash
}) {
  const normalizedId = normalizeClientRequestId(clientRequestId);
  const requestKey = await buildActionRequestKey(authUid, normalizedId);
  const receipt = await storage.aiAction.findByKey(requestKey);
  if (receipt) {
    const same = Number(receipt.auth_uid) === Number(authUid)
      && Number(receipt.dc_uid) === Number(dcUid)
      && receipt.module === module
      && receipt.action === action
      && sameAiRequestHash(receipt.request_hash, requestHash);
    if (!same) {
      throw aiError('IDEMPOTENCY_CONFLICT', '同一请求标识对应不同的写入内容，请刷新后重试', 409);
    }
  }
  return { requestKey, receipt };
}

/**
 * 通用单行/级联 AI 严格写入：目标表、可比较列与可写列由 d1-adapter 内部白名单固定。
 * 收据 INSERT 与全部业务语句同 batch；守卫不满足时收据 changes=0，业务谓词同样不成立。
 * expected 来自服务端刚刚读取的当前行，不接受模型或前端直接指定旧值。
 */
async function executeAiRowMutation(ai, {
  body, action, target, expected, fields, kind, id, ownerId = ai.dc.uid,
  expectedColumns = null, extraSql = '', extraParams = [], buildBusiness
}) {
  const { storage, auth, dc } = ai;
  const clientRequestId = normalizeClientRequestId(body.client_request_id);
  const requestHash = await buildConfirmedActionHash(body, {
    dcUid: dc.uid, module: ai.module, action, target, expected, fields
  });
  const receiptArgs = {
    storage, authUid: auth.user_id, dcUid: dc.uid,
    module: ai.module, action, clientRequestId, requestHash
  };
  const prepared = await prepareAiActionReceipt(receiptArgs);
  if (prepared.receipt) return { duplicated: true, requestHash };

  const guard = storage.aiRows.buildGuard(kind, {
    id, ownerId, expected, expectedColumns, extraSql, extraParams
  });
  const receiptStatement = storage.aiAction.buildInsertStatement({
    requestKey: prepared.requestKey,
    authUid: auth.user_id,
    dcUid: dc.uid,
    module: ai.module,
    action,
    requestHash
  }, { guardSql: guard.receiptSql, guardParams: guard.params });
  const builtBusiness = buildBusiness
    ? buildBusiness(guard)
    : storage.aiRows.buildUpdate(kind, fields, guard);
  const businessStatements = Array.isArray(builtBusiness) ? builtBusiness : [builtBusiness];
  let results;
  try {
    results = await storage.aiAction.batch([receiptStatement, ...businessStatements]);
  } catch (err) {
    const winner = await storage.aiAction.findByKey(prepared.requestKey).catch(() => null);
    if (winner) {
      if (winner.module !== ai.module || winner.action !== action
        || !sameAiRequestHash(winner.request_hash, requestHash)) {
        throw aiError('IDEMPOTENCY_CONFLICT', '同一请求标识对应不同的写入内容，请刷新后重试', 409);
      }
      return { duplicated: true, requestHash };
    }
    throw err;
  }
  if (!results[0] || !results[0].meta || !results[0].meta.changes) {
    throw aiError('AI_TARGET_CHANGED', '目标已被其他操作改变，本次未执行；请刷新后重新描述', 409);
  }
  return { duplicated: false, results, requestHash };
}

/**
 * agent 总入口允许免密受限会话先做意图识别；识别出模块后，agent API 必须再比对
 * auth.quicklogin_module。这里传虚拟模块名仅用于跳过“设置面整拒”，不会放行跨模块数据。
 */
async function prepareAiAgentSession({ request, env }) {
  const session = await requireAiSession(request, env, 'agent');
  if (session instanceof Response) return session;
  const access = await assertAiEnabled(session.storage, session.auth.user_id);
  return {
    ...session,
    settings: access.settings,
    keyOwnerId: access.keyOwnerId,
    aiShared: access.shared,
    aiOwnerName: access.ownerName
  };
}

/**
 * agent 重放的快速预检：必须在按目标 ID 重新读取之前调用，否则删除/归档后的重放
 * 会先得到 404，破坏“同一 request id 不重复执行”的语义。
 * 同 agent 原始请求前缀即视为同一请求；不同正文会得到不同前缀并触发 409。
 */
async function replayAiAgentRequest(ai, action) {
  const { storage, auth, dc, body } = ai;
  if (!body || !body.agent_request_prefix) return false;
  // 资产新增/更正共用 save_record 收据；恢复成员沿用 create_member 收据。
  const receiptAction = ai.module === 'asset' && action === 'update_record'
    ? 'save_record'
    : (ai.module === 'weight' && action === 'restore_member' ? 'create_member' : action);
  const requestHash = await buildConfirmedActionHash(body, {
    dcUid: dc.uid,
    module: ai.module,
    action: receiptAction,
    target: { replay: true },
    expected: {},
    fields: {}
  });
  const prepared = await prepareAiActionReceipt({
    storage,
    authUid: auth.user_id,
    dcUid: dc.uid,
    module: ai.module,
    action,
    clientRequestId: body.client_request_id,
    requestHash
  });
  return !!prepared.receipt;
}

function baseContext(ai) {
  const ownerName = ai.dc.shared
    ? (ai.dc.owner && (ai.dc.owner.nickname || ai.dc.owner.username)) || '共享数据主人'
    : (ai.auth.nickname || ai.auth.username || '我的数据');
  return {
    module: ai.module,
    ready: false,
    context: {
      shared: !!ai.dc.shared,
      owner_name: ownerName,
      aggregate_only: !!ai.dc.shared
    },
    capabilities: { analysis: false, actions: [] },
    targets: [],
    defaults: {},
    message: '该模块助手尚未就绪'
  };
}

async function runRegisteredAiHandler(module, kind, ai) {
  const handler = moduleHandlers.get(module);
  if (!handler || typeof handler[kind] !== 'function') {
    throw aiError('AI_MODULE_NOT_READY', '该模块助手尚未就绪', 501);
  }
  return await handler[kind](ai);
}

async function dispatchModule(kind, { request, env, params }) {
  const module = params.module;
  assertAiModule(module);
  let body = null;
  if (kind !== 'context' || request.method === 'POST') body = await readJsonBody(request);
  const ai = await prepareAiModule({ request, env, module, body });
  if (ai instanceof Response) return ai;
  const handler = moduleHandlers.get(module);
  if (handler && typeof handler[kind] === 'function') {
    const result = await handler[kind](ai);
    if (result instanceof Response) return result;
    return json({ success: true, ...result });
  }
  if (kind === 'context') return json({ success: true, ...baseContext(ai) });
  throw aiError('AI_MODULE_NOT_READY', '该模块助手尚未就绪', 501);
}

const aiContext = withAi(async context => await dispatchModule('context', context));
const aiDraft = withAi(async context => await dispatchModule('draft', context));
const aiAnalyze = withAi(async context => await dispatchModule('analyze', context));

export {
  AI_MODULES,
  registerAiModule,
  aiErrorResponse,
  withAi,
  requireAiSession,
  assertAiEnabled,
  resolveAiAccess,
  findSharedAiSource,
  hasAiAccess,
  missingAiConfig,
  incompleteAiConfigError,
  prepareAiModule,
  prepareAiWriteConfirmation,
  prepareAiAgentSession,
  resolveAiProvider,
  consumeProviderRateLimit,
  prepareAiActionReceipt,
  executeAiRowMutation,
  replayAiAgentRequest,
  runRegisteredAiHandler,
  getAiSettings,
  putAiSettings,
  setAiEnabled,
  deleteAiKey,
  getAiModels,
  testAiConnection,
  aiContext,
  aiDraft,
  aiAnalyze
};
