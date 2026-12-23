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
    const messages = buildAgentMessages({
      message: parsed.message,
      history: parsed.history,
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
    return json({
      success: true,
      kind: 'chat',
      message: intent.reply || '请补充要操作的模块和内容。'
    });
  }

  const denied = await resolveModuleContext(ai, intent.module);
  if (denied) return denied;

  if (intent.kind === 'analysis') {
    ai.body = {
      ...rawBody,
      question: intent.question || parsed.message,
      text: parsed.message,
      history: parsed.history
    };
    const result = await runRegisteredAiHandler(intent.module, 'analyze', ai);
    if (result instanceof Response) return result;
    const analysis = result.analysis || result;
    return json({
      success: true,
      ...result,
      kind: 'analysis',
      analysis,
      message: (analysis && analysis.summary) || result.message || '分析已完成'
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
  return json({ success: true, ...result });
});

export { aiAgent };
