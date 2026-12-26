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
import { aiError, readJsonBody, redactAiUrls, requestJsonWithRetry } from '../services/ai-common.service.js';
import { requestChatCompletion } from '../services/ai-provider.service.js';
import {
  parseAgentBody,
  buildAgentMessages,
  buildSummaryMessages,
  normalizeAgentIntent,
  buildAgentRequestPrefix,
  normalizeChoice,
  deriveStepRequestId
} from '../services/ai-agent.service.js';
import { executeAgentWrite } from './ai-agent-writes.api.js';

// 意图识别与模块分析只带最近 10 条服务端历史；面板首屏回显最近 40 条
const AGENT_HISTORY_LIMIT = 10;
const CONVERSATION_PAGE_SIZE = 40;
const AGENT_WEIGHT_RANGES = new Set(['this_month', 'last_month', '30d', '90d']);
const SUMMARY_BATCH_LIMIT = 40;
const SUMMARY_ITEM_MAX = 1200;
const SUMMARY_TRANSCRIPT_MAX = 12000;
const SUMMARY_OUTPUT_MAX = 4000;
const compressionInFlight = new Set();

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

/** 摘要读取失败按空摘要降级，不影响意图识别和模块分析。 */
async function loadConversationSummary(storage, authUid) {
  try {
    const state = await storage.aiConversation.getSummaryState(authUid);
    return state && typeof state.summary === 'string' ? state.summary : '';
  } catch {
    return '';
  }
}

/**
 * 把保留窗口之外、游标之后的旧消息压缩成滚动摘要。
 * 所有失败均静默放弃且不推进游标；CAS 失败说明已有更新，不覆盖赢家。
 */
async function compressConversation(ai) {
  try {
    if (ai.auth.quicklogin_module) return false;
    const { storage, auth, env } = ai;
    const authUid = auth.user_id;
    const recent = await storage.aiConversation.listRecentWithId(authUid, AGENT_HISTORY_LIMIT);
    if (recent.length < AGENT_HISTORY_LIMIT) return false;
    const cutoffId = Number(recent[0].id);
    const state = await storage.aiConversation.getSummaryState(authUid);
    const cursor = Number(state.summarized_through_id) || 0;
    const batch = await storage.aiConversation.listBatchForSummary(authUid, {
      afterId: cursor,
      beforeId: cutoffId,
      limit: SUMMARY_BATCH_LIMIT
    });
    if (!batch.length) return false;

    const transcript = [];
    let transcriptLength = 0;
    let lastIncludedId = 0;
    for (const row of batch) {
      const content = redactAiUrls(String(row.content || '').slice(0, SUMMARY_ITEM_MAX));
      if (transcriptLength + content.length > SUMMARY_TRANSCRIPT_MAX) break;
      transcript.push({ role: row.role === 'assistant' ? 'assistant' : 'user', content });
      transcriptLength += content.length;
      lastIncludedId = Number(row.id);
    }
    if (!transcript.length || !lastIncludedId) return false;

    const provider = await resolveAiProvider(ai);
    if (!ai.rateLimitConsumed) {
      await consumeProviderRateLimit(ai);
      ai.rateLimitConsumed = true;
    }
    const messages = buildSummaryMessages({
      existingSummary: redactAiUrls(state.summary || ''),
      transcript
    });
    const completion = await requestChatCompletion({
      env,
      baseUrl: provider.baseUrl,
      model: provider.model,
      apiKey: provider.apiKey,
      messages,
      maxTokens: 800
    });
    const summary = String(completion.content || '').trim().slice(0, SUMMARY_OUTPUT_MAX);
    if (!summary) return false;
    return await storage.aiConversation.saveSummaryStateCas(authUid, {
      summary,
      throughId: lastIncludedId,
      expectedCursor: cursor
    });
  } catch {
    return false;
  }
}

/** 主响应不等待摘要模型；同 isolate 同用户只保留一个压缩任务。 */
function scheduleConversationCompression(ai) {
  if (ai.auth.quicklogin_module) return;
  const authUid = Number(ai.auth.user_id);
  if (compressionInFlight.has(authUid)) return;
  compressionInFlight.add(authUid);
  const task = compressConversation(ai).finally(() => {
    compressionInFlight.delete(authUid);
  });
  if (ai.ctx && typeof ai.ctx.waitUntil === 'function') {
    try { ai.ctx.waitUntil(task); } catch { /* 无 waitUntil 时仍让 Promise 自行结束 */ }
  }
}

/** 仅成功轮次在原文落库后触发；重放与错误分支不调用。 */
async function finishConversationTurn(ai, userText, assistantText) {
  await rememberConversationTurn(ai, userText, assistantText);
  scheduleConversationCompression(ai);
}

/** 分析正文按前端气泡的实际内容拼为 Markdown，便于历史回显与后续指代理解。 */
function analysisConversationText(analysis, fallback, range) {
  if (!analysis || typeof analysis !== 'object') return fallback;
  const parts = [];
  if (analysis.summary) parts.push(analysis.summary);
  const appendBullets = (label, values) => {
    if (!Array.isArray(values)) return;
    // 条目内换行压成空格，避免把单个条目拆成多个列表项
    const items = values
      .map(value => String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (!items.length) return;
    parts.push(`**${label}**\n` + items.map(item => `- ${item}`).join('\n'));
  };
  appendBullets('发现', analysis.findings);
  appendBullets('建议', analysis.suggestions);
  // 空数据分支没有正文，只有 range，不能把 fallback（空数据提示）挤掉
  if (!parts.length) return fallback;
  if (range) parts.push('统计范围：' + JSON.stringify(range));
  return parts.join('\n\n');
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

/**
 * 并行取五个模块的已有对象清单（只读，仅供意图识别决策参考）。
 * - Promise.allSettled：任一模块取数失败/被拒 → 静默跳过该模块，绝不阻断主请求。
 * - 返回「分模块正文」（不带前缀；前缀由 service 端拼一次），每段「标签：行1、行2」，段间「；」。
 * - weight/todo/fund/asset 各 ≤15 条、monitor ≤10 条；超限截断并在标签后注「（仅前N条）」。
 * - 每行过 redactAiUrls（URL 不出服务端）并截 30 字符加「…」；空模块整段省略；全空返回空串。
 * - weight 分支追加「体重好友」段（≤10 条，只读识别指代用，无任何写通道）：
 *   quicklogin 受限会话整段省略；好友取数失败仅丢好友段、不影响成员段。
 * - quicklogin 受限会话只取自己模块。
 * export 仅供验证脚本注入 mock 直接断言；运行时调用点仍是本模块内部调用。
 */
const INVENTORY_LABELS = {
  weight: '体重成员',
  weightFriend: '体重好友',
  todo: '未完成待办',
  fund: '基金持仓',
  asset: '钱包',
  monitor: '监控任务'
};
const INVENTORY_LIMITS = { weight: 15, weightFriend: 10, todo: 15, fund: 15, asset: 15, monitor: 10 };

/** 单段格式化：每行脱敏 + 30 字符截断，空行过滤；无有效行返回 null，超限注「（仅前N条）」 */
function inventorySection(label, limit, rawItems) {
  const lines = rawItems
    .map(raw => {
      const text = redactAiUrls(String(raw || ''));
      return text.length > 30 ? `${text.slice(0, 30)}…` : text;
    })
    .filter(line => line.trim().length > 0);
  if (!lines.length) return null;
  const truncated = lines.length > limit;
  const shown = lines.slice(0, limit);
  const suffix = truncated ? `（仅前${limit}条）` : '';
  return `${label}${suffix}：${shown.join('、')}`;
}

async function buildAgentInventory(ai) {
  const { auth, storage } = ai;
  const modules = ['weight', 'todo', 'fund', 'asset', 'monitor'];
  // 回调返回 string | string[] | null（weight 可返成员+好友两段），外层统一 flat 后 join
  const settled = await Promise.allSettled(modules.map(async (mod) => {
    // quicklogin 受限：只取自己模块
    if (auth.quicklogin_module && auth.quicklogin_module !== mod) return null;
    let uid = auth.user_id;
    if (mod !== 'monitor') {
      // 局部 GET Request，绝不赋值回 ai.request；denied（Response）则跳过
      const request = requestForModule(ai.request, {
        module: mod,
        pageModule: ai.parsed.pageModule,
        dataAs: ai.parsed.dataAs
      });
      const dc = await requireDataContext(storage, auth, mod, request);
      if (dc instanceof Response) return null;
      uid = dc.uid;
    }
    // 取数：交 inventorySection 统一脱敏/截断/条数注记
    if (mod === 'weight') {
      // listMembers 已滤 archived；disabled 加「（已停用）」
      const members = await storage.weight.listMembers(uid);
      const memberSection = inventorySection(
        INVENTORY_LABELS.weight,
        INVENTORY_LIMITS.weight,
        members.map(m => (m.disabled ? `${m.name || ''}（已停用）` : (m.name || '')))
      );
      // 体重好友段：仅用于识别指代（如「更淡化」→好友「耿丹华」），写入仍只落本人成员；
      // quicklogin 受限会话整段省略（不把 owner 好友关系暴露给免密会话）；
      // 取数失败只丢好友段，成员段照常。
      let friendSection = null;
      if (!auth.quicklogin_module) {
        try {
          const friends = await storage.weight.listFriends(uid);
          friendSection = inventorySection(
            INVENTORY_LABELS.weightFriend,
            INVENTORY_LIMITS.weightFriend,
            (friends || []).map(f => f.nickname || f.username || '')
          );
        } catch {
          friendSection = null;
        }
      }
      return [memberSection, friendSection].filter(Boolean);
    }
    let items = [];
    if (mod === 'todo') {
      // 顶层未完成：滤 _ghost、done、有父级（parent_id 非 null）的行
      const todos = await storage.todo.listVisibleForUser(uid);
      items = todos
        .filter(t => !t._ghost && !t.done && t.parent_id == null)
        .map(t => t.title || '');
    } else if (mod === 'fund') {
      // 名称（代码）；archived 加「（已封存）」
      const funds = await storage.fund.listByUser(uid);
      items = funds.map(f => {
        const label = f.name ? `${f.name}（${f.code || ''}）` : (f.code || '');
        return f.archived ? `${label}（已封存）` : label;
      });
    } else if (mod === 'asset') {
      // 名称（类型），owner_name 非空再附「（owner_name）」，括号统一全角
      const wallets = await storage.asset.listWallets(uid);
      items = wallets.map(w => {
        const base = `${w.name || ''}（${w.type || ''}）`;
        return w.owner_name ? `${base}（${w.owner_name}）` : base;
      });
    } else if (mod === 'monitor') {
      // 只取 name，绝不带 URL
      const tasks = await storage.monitor.listByUser(auth.user_id);
      items = tasks.map(m => m.name || '');
    }
    return inventorySection(INVENTORY_LABELS[mod], INVENTORY_LIMITS[mod], items);
  }));

  // 任一模块失败（rejected）静默跳过；仅保留有正文的段（含 weight 的双段），段间「；」
  const sections = settled
    .filter(p => p.status === 'fulfilled' && p.value)
    .map(p => p.value)
    .flat();
  return sections.join('；');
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

const aiAgent = withAi(async ({ request, env, ctx }) => {
  const session = await prepareAiAgentSession({ request, env });
  if (session instanceof Response) return session;
  const rawBody = await readJsonBody(request);
  const parsed = parseAgentBody(rawBody);
  const ai = {
    ...session,
    request,
    env,
    ctx,
    parsed,
    body: rawBody,
    module: null,
    dc: null,
    conversationSummary: '',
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
    // 受限免密会话沿用前端内存历史且不查摘要；完整登录只采信服务端持久会话
    if (ai.auth.quicklogin_module) {
      conversationHistory = parsed.history;
    } else {
      const [history, summary] = await Promise.all([
        loadAgentHistory(ai.storage, ai.auth.user_id),
        loadConversationSummary(ai.storage, ai.auth.user_id)
      ]);
      conversationHistory = history;
      ai.conversationSummary = summary;
    }
    const inventoryText = await buildAgentInventory(ai);
    const messages = buildAgentMessages({
      message: parsed.message,
      history: conversationHistory,
      pageModule: parsed.pageModule,
      quickModule: ai.auth.quicklogin_module || '',
      today: todayCn(8),
      conversationSummary: ai.conversationSummary,
      inventoryText
    });
    // 只读意图解析：坏 JSON/截断由封装追加纠偏提示重试 1 次，每次尝试都过限流；
    // 成功后置位，本轮后续模块 analyze 不再重复消费限流。
    const intentValue = await requestJsonWithRetry({
      request: async (attemptMessages) => {
        await consumeProviderRateLimit(ai);
        const completion = await requestChatCompletion({
          env,
          baseUrl: provider.baseUrl,
          model: provider.model,
          apiKey: provider.apiKey,
          messages: attemptMessages,
          // 多天计划条数已放开（服务端宽兜底 40 条、最多 14 天）：40 条带中文标题/日期的 items 加 JSON 外壳与 reply
          // 峰值约 3k+ tokens，2000 会截断 JSON；provider 适配器仅接受 <=4000，故顶格给 4000（只是上限，不用不计费）。
          maxTokens: 4000
        });
        return { content: completion.content, finishReason: completion.finishReason };
      },
      messages,
      // 意图解析沿用原 parseAgentIntent 的草稿口径截断文案
      draft: true
    });
    ai.rateLimitConsumed = true;
    intent = normalizeAgentIntent(intentValue);
  }

  if (intent.kind === 'chat') {
    if (ai.auth.quicklogin_module) assertQuickModule(ai.auth, intent.module || ai.auth.quicklogin_module);
    const reply = intent.reply || '请补充要操作的模块和内容。';
    await finishConversationTurn(ai, parsed.message, reply);
    return json({
      success: true,
      kind: 'chat',
      message: reply
    });
  }

  // 多步意图：用户一句话明确包含多件事时，按说话顺序逐步执行；
  // 无 steps 时完全不进入此分支，单意图路径逐字节不变。
  if (intent.steps && intent.steps.length) {
    return await executeAgentSteps(ai, intent, parsed, rawBody, conversationHistory);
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
    await finishConversationTurn(ai, parsed.message, analysisConversationText(analysis, message, result.range));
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
  await finishConversationTurn(ai, parsed.message, (result && result.message) || '已处理。');
  return json({ success: true, ...result });
});

/**
 * 多步意图按序执行：用户一句话明确包含多件事时，按说话顺序逐步落库。
 * 失败即停，已成功步骤不回滚，聚合后一次 finishConversationTurn，返回体新增字段纯追加。
 */
async function executeAgentSteps(ai, intent, parsed, rawBody, conversationHistory) {
  // 与单意图写分支同款必填守卫（必须在本轮任何执行之前）：写入步的幂等键由轮次标识派生，
  // 缺失时派生键退化为 sha256(dc, module, action, message 原文)+index，隔天重复同一句话会命中
  // 旧收据被误判「此前已执行」，把本轮合法的新写入挡掉；纯 analysis 多步不要求标识（与单意图
  // analysis 分支口径一致，该分支同样不校验）。
  if (!parsed.clientRequestId && intent.steps.some(s => s.kind === 'write')) {
    throw aiError('AI_INPUT_INVALID', '缺少请求标识，本次未执行', 400);
  }
  const stepsDone = [];
  const stepsFailed = [];
  let failedStep = null;
  let aggregateMessageParts = [];

  for (let index = 0; index < intent.steps.length; index++) {
    const step = intent.steps[index];
    // quicklogin 边界：受限免密会话只允许其 quicklogin_module 对应模块；拒绝发生在写入/模型调用之前。
    assertQuickModule(ai.auth, step.module);
    // 一步一模块上下文：重新解析该步的数据源与 dc。
    const denied = await resolveModuleContext(ai, step.module);
    if (denied) {
      const err = denied.status ? { message: denied.statusText || '模块上下文拒绝', status: denied.status } : { message: '模块上下文拒绝', status: 403 };
      failedStep = { index: index + 1, module: step.module, action: step.action, message: err.message };
      stepsFailed.push(failedStep);
      break;
    }
    try {
      if (step.kind === 'analysis') {
        ai.body = {
          ...rawBody,
          question: step.question || parsed.message,
          text: parsed.message,
          history: conversationHistory
        };
        if (step.module === 'weight' && AGENT_WEIGHT_RANGES.has(step.fields.range)) {
          ai.body.range = step.fields.range;
        } else {
          delete ai.body.range;
        }
        const result = await runRegisteredAiHandler(step.module, 'analyze', ai);
        if (result instanceof Response) throw aiError('AI_MODULE_REJECTED', '模块分析未执行', result.status || 500);
        const analysis = result.analysis || result;
        const message = (analysis && analysis.summary) || result.message || result.empty_message || '分析已完成';
        stepsDone.push({ index: index + 1, kind: 'analysis', module: step.module, message });
        aggregateMessageParts.push(`第 ${index + 1} 步（分析 ${step.module}）：${message}`);
      } else {
        const prefix = await buildAgentRequestPrefix({
          dcUid: ai.dc.uid,
          module: step.module,
          action: step.action,
          message: parsed.message,
          choice: null
        });
        ai.body.agent_request_prefix = prefix;
        // 确定性派生每步 client_request_id，使同一轮重试逐条命中幂等收据，绝不重复写入。
        ai.body.client_request_id = await deriveStepRequestId({
          requestPrefix: prefix,
          clientRequestId: parsed.clientRequestId || '',
          index
        });
        if (await replayAiAgentRequest(ai, step.action)) {
          stepsDone.push({ index: index + 1, kind: 'write', module: step.module, action: step.action, duplicated: true, message: '此前已执行，未重复写入' });
          aggregateMessageParts.push(`第 ${index + 1} 步（写入 ${step.module}/${step.action}）：此前已执行，未重复写入`);
          continue;
        }
        const result = await executeAgentWrite(ai, step, parsed.message);
        stepsDone.push({ index: index + 1, kind: 'write', module: step.module, action: step.action, message: (result && result.message) || '已处理', id: result && result.id });
        aggregateMessageParts.push(`第 ${index + 1} 步（写入 ${step.module}/${step.action}）：${result && result.message ? result.message : '已处理'}`);
      }
    } catch (err) {
      failedStep = {
        index: index + 1,
        module: step.module,
        action: step.action,
        message: (err && err.message) || '步执行失败'
      };
      stepsFailed.push(failedStep);
      break;
    }
  }

  const doneCount = stepsDone.filter(s => s).length;
  const failed = failedStep || null;
  const headline = failed
    ? `已完成 ${doneCount} 步，第 ${failed.index} 步失败：${failed.message}（已成功步骤不回滚）`
    : `已完成 ${doneCount} 步`;
  const detail = [
    ...stepsDone.map(s => `${s.index}. [${s.kind}/${s.module}] ${s.message}`),
    ...(failed ? [`${failed.index}. [${failed.module}/${failed.action}] 失败：${failed.message}`] : [])
  ].join('\n');
  const assistantText = [headline, detail].filter(Boolean).join('\n');

  await finishConversationTurn(ai, parsed.message, assistantText);
  return json({
    success: true,
    kind: 'result',
    steps_done: stepsDone,
    steps_failed: stepsFailed,
    message: assistantText,
    refresh_module: stepsDone.length ? stepsDone[stepsDone.length - 1].module : null
  });
}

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

export { aiAgent, getAiConversation, clearAiConversation, compressConversation, buildAgentInventory };
