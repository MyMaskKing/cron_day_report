/**
 * 全局 AI Agent：一次意图识别 → 模块数据上下文 → 分析或免确认直执行。
 * 模型不接触 SQL/storage，也不能提供可信 ID；候选点选只缩小服务端已读取行的范围。
 */

import { json } from '../router.js';
import { requireDataContext } from './share.api.js';
import {
  withAi,
  prepareAiAgentSession,
  resolveAiProvider,
  consumeProviderRateLimit,
  replayAiAgentRequest,
  runRegisteredAiHandler
} from './ai.api.js';
import { aiError, readJsonBody } from '../services/ai-common.service.js';
import { requestChatCompletion } from '../services/ai-provider.service.js';
import {
  parseAgentBody,
  buildAgentMessages,
  parseAgentIntent,
  buildAgentRequestPrefix,
  normalizeChoice
} from '../services/ai-agent.service.js';
import { executeAgentWrite } from './ai-agent-writes.api.js';

// 意图识别与模块分析只带最近 10 条服务端历史；面板首屏回显最近 40 条
const AGENT_HISTORY_LIMIT = 10;
const CONVERSATION_PAGE_SIZE = 40;
const AGENT_WEIGHT_RANGES = new Set(['this_month', 'last_month', '30d', '90d']);

/** 完整登录的上下文以服务端会话为准；读取失败时本轮不带历史，不阻断正常请求。 */
async function loadAgentHistory(storage, authUid) {
  try {
    return await storage.aiConversation.listLatest(authUid, AGENT_HISTORY_LIMIT);
  } catch {
    return [];
  }
}

/** 先 user 后 assistant，均在响应返回前完成；落库失败只影响后续上下文，不影响本轮结果。 */
async function rememberConversationTurn(ai, userText, assistantText) {
  // 受限免密会话与 owner 共用 auth.user_id，但只保留本页内存，绝不混入 owner 持久会话
  if (ai.auth.quicklogin_module) return;
  try {
    const { storage, auth } = ai;
    await storage.aiConversation.append({ authUid: auth.user_id, role: 'user', content: userText });
    await storage.aiConversation.append({ authUid: auth.user_id, role: 'assistant', content: assistantText });
  } catch {
    // 不记录会话正文，也不把存储异常暴露给本轮响应
  }
}

/** 分析正文按前端气泡的实际内容拼为纯文本，便于历史回显与后续指代理解。 */
function analysisConversationText(analysis, fallback) {
  if (!analysis || typeof analysis !== 'object') return fallback;
  const parts = [];
  if (analysis.summary) parts.push(analysis.summary);
  if (Array.isArray(analysis.findings) && analysis.findings.length) {
    parts.push('发现：' + analysis.findings.join('；'));
  }
  if (Array.isArray(analysis.suggestions) && analysis.suggestions.length) {
    parts.push('建议：' + analysis.suggestions.join('；'));
  }
  return parts.join('\n') || fallback;
}

function todayCn(offset = 8) {
  return new Date(Date.now() + offset * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * 为每个模块重建 X-Data-As：跨模块时不能把当前页的数据源头误套到另一模块。
 * 前端可传 data_as 映射；未传时仅当前页沿用原请求头，其余模块回本人。
 */
function requestForModule(request, { module, pageModule, dataAs }) {
  const headers = new Headers(request.headers);
  headers.delete('X-Data-As');
  if (module !== 'monitor') {
    let target = dataAs && dataAs[module] ? String(dataAs[module]) : '';
    if (!target && pageModule === module) target = request.headers.get('X-Data-As') || '';
    if (target) headers.set('X-Data-As', target);
  }
  return new Request(request.url, { method: 'GET', headers });
}

function assertQuickModule(auth, module) {
  const quick = auth.quicklogin_module || '';
  if (quick && module !== quick) {
    throw aiError('AI_FORBIDDEN', '免密登录会话只能使用对应模块的 AI', 403);
  }
}

async function resolveModuleContext(ai, module) {
  const { auth, storage } = ai;
  assertQuickModule(auth, module);
  const request = requestForModule(ai.request, {
    module,
    pageModule: ai.parsed.pageModule,
    dataAs: ai.parsed.dataAs
  });
  let dc = { uid: auth.user_id, shared: false, owner: null };
  if (module !== 'monitor') {
    const result = await requireDataContext(storage, auth, module, request);
    if (result instanceof Response) return result;
    dc = result;
  }
  ai.request = request;
  ai.module = module;
  ai.dc = dc;
  return null;
}

const aiAgent = withAi(async ({ request, env }) => {
  const session = await prepareAiAgentSession({ request, env });
  if (session instanceof Response) return session;
  const rawBody = await readJsonBody(request);
  const parsed = parseAgentBody(rawBody);
  const ai = {
    ...session,
    request,
    env,
    parsed,
    body: rawBody,
    module: null,
    dc: null,
    rateLimitConsumed: false
  };

  let intent;
  let conversationHistory = [];
  const choice = normalizeChoice(rawBody);
  if (choice) {
    assertQuickModule(ai.auth, choice.module);
    intent = {
      kind: 'write',
      module: choice.module,
      action: choice.action,
      targetQuery: null,
      question: '',
      fields: { ...choice.fields },
      reply: '',
      choiceTargetId: choice.targetId,
      choiceTargetKind: choice.targetKind
    };
  } else {
    const provider = await resolveAiProvider(ai);
    await consumeProviderRateLimit(ai);
    ai.rateLimitConsumed = true;
    // 受限免密会话沿用前端内存历史；完整登录只采信服务端持久会话
    conversationHistory = ai.auth.quicklogin_module
      ? parsed.history
      : await loadAgentHistory(ai.storage, ai.auth.user_id);
    const messages = buildAgentMessages({
      message: parsed.message,
      history: conversationHistory,
      pageModule: parsed.pageModule,
      quickModule: ai.auth.quicklogin_module || '',
      today: todayCn(8)
    });
    const completion = await requestChatCompletion({
      env,
      baseUrl: provider.baseUrl,
      model: provider.model,
      apiKey: provider.apiKey,
      messages,
      maxTokens: 1000
    });
    intent = parseAgentIntent(completion.content, {
      truncated: completion.finishReason === 'length'
    });
  }

  if (intent.kind === 'chat') {
    if (ai.auth.quicklogin_module) assertQuickModule(ai.auth, intent.module || ai.auth.quicklogin_module);
    const reply = intent.reply || '请补充要操作的模块和内容。';
    await rememberConversationTurn(ai, parsed.message, reply);
    return json({
      success: true,
      kind: 'chat',
      message: reply
    });
  }

  const denied = await resolveModuleContext(ai, intent.module);
  if (denied) return denied;

  if (intent.kind === 'analysis') {
    ai.body = {
      ...rawBody,
      question: intent.question || parsed.message,
      text: parsed.message,
      history: conversationHistory
    };
    if (intent.module === 'weight' && AGENT_WEIGHT_RANGES.has(intent.fields.range)) {
      ai.body.range = intent.fields.range;
    } else {
      // range 是本轮新增的受控意图字段，不透传客户端或其他模块的原值
      delete ai.body.range;
    }
    const result = await runRegisteredAiHandler(intent.module, 'analyze', ai);
    if (result instanceof Response) return result;
    const analysis = result.analysis || result;
    const message = (analysis && analysis.summary) || result.message || result.empty_message || '分析已完成';
    await rememberConversationTurn(ai, parsed.message, analysisConversationText(analysis, message));
    return json({
      success: true,
      ...result,
      kind: 'analysis',
      analysis,
      message
    });
  }

  if (!parsed.clientRequestId) {
    throw aiError('AI_INPUT_INVALID', '缺少请求标识，本次未执行', 400);
  }
  // 点选候选不调用模型，但仍重新解析并验证 BYOK 配置，保持既有写分支的协议/解密顺序。
  if (choice) await resolveAiProvider(ai);

  const prefix = await buildAgentRequestPrefix({
    dcUid: ai.dc.uid,
    module: intent.module,
    action: intent.action,
    message: parsed.message,
    choice
  });
  ai.body.agent_request_prefix = prefix;

  if (await replayAiAgentRequest(ai, intent.action)) {
    return json({
      success: true,
      kind: 'result',
      duplicated: true,
      message: '这个请求已经执行过，没有重复写入。',
      refresh_module: intent.module
    });
  }

  const result = await executeAgentWrite(ai, intent, parsed.message);
  await rememberConversationTurn(ai, parsed.message, (result && result.message) || '已处理。');
  return json({ success: true, ...result });
});

// 会话回显与清空：与 agent 相同的免密/模拟登录门禁，并沿用 ai_enabled 硬边界。
const getAiConversation = withAi(async ({ request, env }) => {
  const session = await prepareAiAgentSession({ request, env });
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  if (auth.quicklogin_module) {
    return json({ success: true, messages: [], max: storage.aiConversation.max, persistent: false });
  }
  const messages = await storage.aiConversation.listLatest(auth.user_id, CONVERSATION_PAGE_SIZE);
  return json({ success: true, messages, max: storage.aiConversation.max, persistent: true });
});

const clearAiConversation = withAi(async ({ request, env }) => {
  const session = await prepareAiAgentSession({ request, env });
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  // 受限会话的「重新开始」只清本页内存，绝不能按共用的 owner user_id 删除持久记录
  if (auth.quicklogin_module) {
    return json({ success: true, cleared: 0, persistent: false });
  }
  const cleared = await storage.aiConversation.clear(auth.user_id);
  return json({ success: true, cleared, persistent: true });
});

export { aiAgent, getAiConversation, clearAiConversation };
