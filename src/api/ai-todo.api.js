/**
 * 待办 AI 模块：上下文目标、单条草稿与 30/60 天聚合分析。
 * 鉴权、dc、AI 总开关、限流和 provider 配置由 ai.api 公共流程完成。
 */

import {
  registerAiModule,
  resolveAiProvider,
  consumeProviderRateLimit
} from './ai.api.js';
import { generateToken } from '../auth/password.js';
import { buildAnalysis } from '../services/todo.service.js';
import {
  accessibleParent,
  parentAllowsDate,
  sharedCatAccess
} from '../services/todo-write-rules.service.js';
import {
  TODO_AI_DISCLAIMER,
  parseDraftText,
  parseQuestion,
  parseAnalysisDays,
  parsePositiveContextId,
  normalizeAiDraftContent,
  buildDraftMessages,
  buildAnalysisMetrics,
  buildAnalysisRange,
  analysisHasData,
  buildAnalysisSnapshot,
  buildAnalysisMessages,
  normalizeAnalysisContent
} from '../services/ai-todo.service.js';
import { requestChatCompletion } from '../services/ai-provider.service.js';
import { aiError, extractModelJsonObject, requestJsonWithRetry, withAiHistory } from '../services/ai-common.service.js';

function todayCN() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function ownerContext(ai) {
  const ownerName = ai.dc.shared
    ? (ai.dc.owner && (ai.dc.owner.nickname || ai.dc.owner.username)) || '共享数据主人'
    : (ai.auth.nickname || ai.auth.username || '我的数据');
  return {
    shared: !!ai.dc.shared,
    owner_name: ownerName,
    aggregate_only: !!ai.dc.shared
  };
}

function categoryCandidates(rows) {
  const names = [];
  const seen = new Set();
  for (const row of rows || []) {
    const name = typeof row.category === 'string' ? row.category.trim() : '';
    if (!name || [...name].length > 80 || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
    if (names.length >= 50) break;
  }
  return names;
}

async function todoContext(ai) {
  const { storage, dc } = ai;
  const [rows, cats] = await Promise.all([
    storage.todo.listVisibleForUser(dc.uid),
    storage.sharedCat.listMyCats(dc.uid)
  ]);
  const targets = [];
  for (const cat of cats || []) {
    if (!cat || cat.cat_id == null) continue;
    targets.push({
      id: `sc:${cat.cat_id}`,
      label: `共享分类：${cat.cat_name || cat.name || cat.cat_id}`
    });
  }
  for (const row of rows || []) {
    if (!row || row.done || !row.title) continue;
    targets.push({ id: row.id, label: `作为子任务：${row.title}` });
    if (targets.length >= 60) break;
  }
  return {
    ready: true,
    context: ownerContext(ai),
    capabilities: { analysis: true, actions: ['create'] },
    targets,
    defaults: { analysis_days: 30 }
  };
}

function selectedTarget(body) {
  if (body.parent_id !== undefined && body.parent_id !== null && body.parent_id !== '') {
    return { kind: 'parent', raw: body.parent_id };
  }
  const selected = body.task_id !== undefined && body.task_id !== null && body.task_id !== ''
    ? body.task_id
    : body.target_id;
  if (selected === undefined || selected === null || selected === '') return null;
  if (typeof selected === 'string' && /^sc:[1-9][0-9]*$/.test(selected)) {
    return { kind: 'shared_cat', raw: selected.slice(3) };
  }
  return { kind: 'parent', raw: selected };
}

async function requireSharedCategory(storage, dc, catId) {
  const access = await sharedCatAccess(storage, dc, catId);
  if (!access.cat) throw aiError('SHARED_CAT_NOT_FOUND', '共享分类不存在', 404);
  if (!access.member) throw aiError('SHARED_CAT_FORBIDDEN', '你不是该共享分类成员', 403);
  return access;
}

/**
 * 解析页面选择的父任务/共享分类。模型输出不会进入这里。
 * 返回的 sharedCatId 是最终创建语义：共享父任务继承父分类；个人父任务可显式挂载共享分类。
 */
async function resolveDraftTarget(ai) {
  const { storage, dc, body } = ai;
  const selected = selectedTarget(body);
  let parentId = null;
  let sharedCatId = null;
  if (selected && selected.kind === 'shared_cat') {
    sharedCatId = parsePositiveContextId(selected.raw, '共享分类');
  } else if (selected) {
    parentId = parsePositiveContextId(selected.raw, '父任务');
  }
  // 显式 parent_id 与 target 同时存在时，selectedTarget 优先 parent_id；shared_cat_id 仍按现有创建语义处理。
  if (parentId == null && body.shared_cat_id !== undefined && body.shared_cat_id !== null
    && body.shared_cat_id !== '') {
    sharedCatId = parsePositiveContextId(body.shared_cat_id, '共享分类');
  }

  let parentRow = null;
  let parentAccess = null;
  if (parentId != null) {
    const parent = await accessibleParent(storage, dc, parentId);
    if (!parent) throw aiError('PARENT_NOT_FOUND', '父任务不存在', 404);
    parentRow = parent.row;
    parentAccess = parent.access;
    if (parentAccess.catId != null) sharedCatId = parentAccess.catId;
  }
  if (sharedCatId != null) await requireSharedCategory(storage, dc, sharedCatId);

  return {
    parentId,
    sharedCatId,
    parentRow,
    dueAllowed: parentAllowsDate(parentRow)
  };
}

async function todoDraft(ai) {
  const { body, storage, dc } = ai;
  if (body.action !== undefined && body.action !== null && body.action !== '' && body.action !== 'create') {
    throw aiError('AI_INPUT_INVALID', '不支持的待办操作', 400);
  }
  const text = parseDraftText(body.text);
  // 先确认操作者自己的服务商配置可用，再读取目标与业务数据。
  const provider = await resolveAiProvider(ai);
  const target = await resolveDraftTarget(ai);
  // 家庭共享数据源只向模型发送聚合信息：不把数据主人的分类名作为候选发送。
  let categories = [];
  if (target.dueAllowed && !dc.shared) {
    categories = categoryCandidates(await storage.todo.listVisibleForUser(dc.uid));
  }

  await consumeProviderRateLimit(ai);
  const today = todayCN();
  const messages = buildDraftMessages({
    text,
    today,
    categories,
    dueAllowed: target.dueAllowed
  });
  const completion = await requestChatCompletion({
    env: ai.env,
    ...provider,
    messages: withAiHistory(messages, ai.body.history, { summary: ai.conversationSummary }),
    maxTokens: 800
  });
  const raw = extractModelJsonObject(completion.content, {
    truncated: completion.finishReason === 'length',
    draft: true
  });
  const normalized = normalizeAiDraftContent(raw, {
    today,
    categoryNames: categories,
    dueAllowed: target.dueAllowed
  });
  return {
    request_id: generateToken(),
    draft: normalized.draft,
    context: {
      parent_id: target.parentId,
      shared_cat_id: target.sharedCatId,
      due_allowed: target.dueAllowed
    },
    warnings: normalized.warnings
  };
}

function emptyAnalysisResponse({ analysis, days, today, truncated = false, sharedOnly = false }) {
  return {
    empty: true,
    empty_message: '当前 30/60 天窗口内没有到期任务，暂时没有可分析的数据。',
    range: buildAnalysisRange(analysis, days, today),
    metrics: buildAnalysisMetrics(analysis),
    truncated,
    shared_aggregate_only: sharedOnly,
    disclaimer: TODO_AI_DISCLAIMER
  };
}

async function todoAnalyze(ai) {
  const { body, storage, dc } = ai;
  const days = parseAnalysisDays(body.days);
  const question = parseQuestion(body.question);
  const today = todayCN();
  const provider = await resolveAiProvider(ai);
  const raw = await storage.todo.chartRaw(dc.uid);
  const analysis = buildAnalysis(raw, days, today);
  const sharedOnly = !!dc.shared;
  if (!analysisHasData(analysis)) {
    return emptyAnalysisResponse({ analysis, days, today, sharedOnly });
  }

  const { snapshot, truncated } = buildAnalysisSnapshot(analysis, { sharedOnly, today });
  const messages = withAiHistory(
    buildAnalysisMessages({ snapshot, question }),
    ai.body.history,
    { summary: ai.conversationSummary }
  );
  // 只读分析：坏 JSON/截断由封装追加纠偏提示重试 1 次（每次尝试都过限流）。
  const model = await requestJsonWithRetry({
    request: async (attemptMessages) => {
      await consumeProviderRateLimit(ai);
      const completion = await requestChatCompletion({
        env: ai.env,
        ...provider,
        messages: attemptMessages,
        maxTokens: 3500
      });
      return { content: completion.content, finishReason: completion.finishReason };
    },
    messages
  });
  const parsed = normalizeAnalysisContent(model);
  return {
    empty: false,
    analysis: parsed,
    range: buildAnalysisRange(analysis, days, today),
    metrics: buildAnalysisMetrics(analysis),
    truncated,
    shared_aggregate_only: sharedOnly,
    disclaimer: TODO_AI_DISCLAIMER,
    warnings: []
  };
}

registerAiModule('todo', {
  context: todoContext,
  draft: todoDraft,
  analyze: todoAnalyze
});
