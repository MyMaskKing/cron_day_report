/**
 * 监控 AI context/draft/analyze。
 * monitor 是个人模块：始终使用 auth.user_id，不调用 requireDataContext，也不接受 X-Data-As。
 */

import {
  registerAiModule,
  resolveAiProvider,
  consumeProviderRateLimit
} from './ai.api.js';
import {
  aiError,
  assertAiAction,
  extractModelJsonObject,
  requestJsonWithRetry,
  normalizeAnalysisOutput,
  AI_DISCLAIMERS,
  withAiHistory
} from '../services/ai-common.service.js';
import { requestChatCompletion } from '../services/ai-provider.service.js';
import {
  parseAnalyzeRequest,
  parseDraftRequest,
  resolveDraftUrl,
  normalizeModelDraft,
  newRequestId,
  buildMonitorRange,
  buildTaskMetrics,
  buildAnalysisMessages,
  buildDraftMessages
} from '../services/ai-monitor.service.js';

function dataContext(ai) {
  const ownerName = ai.auth.nickname || ai.auth.username || '我的数据';
  return {
    shared: false,
    owner_name: ownerName,
    aggregate_only: false
  };
}

async function context(ai) {
  const [tasks, channels] = await Promise.all([
    ai.storage.monitor.listByUser(ai.auth.user_id),
    ai.storage.notify.listByUser(ai.auth.user_id)
  ]);
  return {
    ready: true,
    context: dataContext(ai),
    capabilities: { analysis: true, actions: ['create'] },
    targets: tasks.map(task => ({
      id: task.id,
      label: task.name || '未命名监控',
      type: 'monitor'
    })),
    channels: channels.map(channel => ({ id: channel.id, name: channel.name })),
    defaults: { days: 30, return_type: 'text', enabled: false },
    message: ''
  };
}

function emptyMessage(taskId, totals, range) {
  if (taskId !== null) {
    return `该任务在 ${range.startDate} 至 ${range.endDate} 内没有执行日志；暂无检查数据，不能计算成功率。`;
  }
  if (totals.taskCount === 0) {
    return '还没有监控任务，当前没有可分析的执行记录。AI 不会自动探测网站；如需创建，可使用“新建监控”。';
  }
  return `所选监控在 ${range.startDate} 至 ${range.endDate} 内均无执行日志；暂无检查数据，不能计算成功率，也不是 100%。`;
}

async function analyze(ai) {
  const input = parseAnalyzeRequest(ai.body);
  // 配置/密钥损坏不能被“恰好无日志”掩盖；空数据只跳过限流与供应商请求。
  const provider = await resolveAiProvider(ai);
  const userId = ai.auth.user_id;
  const allTasks = await ai.storage.monitor.listByUser(userId);
  let scopedTasks = allTasks;
  if (input.taskId !== null) {
    const selected = allTasks.find(task => Number(task.id) === input.taskId);
    if (!selected) throw aiError('AI_TARGET_NOT_FOUND', '指定监控任务不存在或无权查看', 404);
    scopedTasks = [selected];
  }

  const { sinceUtc, range } = buildMonitorRange(input.days);
  const logRows = await ai.storage.monitor.aiStats(userId, sinceUtc, input.taskId);
  const built = buildTaskMetrics(scopedTasks, logRows);
  const warnings = [{
    code: 'MONITOR_EXECUTION_SUCCESS_RATE',
    message: '成功率是时间窗内已执行检查的成功比例，不是 SLA 或网站可用率。'
  }];
  if (built.totals.noDataTaskCount > 0 && built.totals.runCount > 0) {
    warnings.push({
      code: 'MONITOR_TASKS_WITHOUT_LOGS',
      message: `${built.totals.noDataTaskCount} 个所选任务在窗口内无日志；这些任务的成功率显示为“暂无数据”。`
    });
  }

  const base = {
    range,
    context: dataContext(ai),
    metrics: {
      totals: built.totals,
      tasks: built.tasks,
      truncated: built.truncated
    },
    warnings,
    truncated: built.truncated,
    shared_aggregate_only: false,
    disclaimer: AI_DISCLAIMERS.monitor
  };

  if (built.totals.runCount === 0) {
    return {
      ...base,
      empty: true,
      empty_message: emptyMessage(input.taskId, built.totals, range),
      analysis: null
    };
  }

  const messages = withAiHistory(buildAnalysisMessages({
    question: input.question,
    range,
    totals: built.totals,
    modelTasks: built.modelTasks,
    truncated: built.truncated
  }), ai.body.history, { summary: ai.conversationSummary });
  // 只读分析：坏 JSON/截断由封装追加纠偏提示重试 1 次（每次尝试都过限流）。
  const model = await requestJsonWithRetry({
    request: async (attemptMessages) => {
      await consumeProviderRateLimit(ai);
      const result = await requestChatCompletion({
        env: ai.env,
        baseUrl: provider.baseUrl,
        model: provider.model,
        apiKey: provider.apiKey,
        messages: attemptMessages,
        maxTokens: 3500
      });
      return { content: result.content, finishReason: result.finishReason };
    },
    messages
  });
  const analysis = normalizeAnalysisOutput(model);
  return {
    ...base,
    empty: false,
    analysis
  };
}

async function draft(ai) {
  const input = parseDraftRequest(ai.body);
  assertAiAction('monitor', input.action);
  const userId = ai.auth.user_id;
  const { url, sanitizedText } = resolveDraftUrl(input.text, input.url);
  // 配置/密钥损坏同样不能被本地校验或空数据掩盖。
  const provider = await resolveAiProvider(ai);

  // channel_id 只来自用户选择并重新校验归属，模型输出中的任何渠道字段都会被忽略。
  const channelRows = await ai.storage.notify.listByUser(userId);
  if (input.channelId !== null
    && !channelRows.some(channel => Number(channel.id) === input.channelId)) {
    throw aiError('AI_INPUT_INVALID', '通知渠道不存在或无权使用', 400);
  }
  const channels = channelRows.map(channel => ({ id: channel.id, name: channel.name }));
  const duplicateCount = await ai.storage.monitor.countByUrl(userId, url);

  await consumeProviderRateLimit(ai);
  const messages = buildDraftMessages({ sanitizedText });
  const result = await requestChatCompletion({
    env: ai.env,
    baseUrl: provider.baseUrl,
    model: provider.model,
    apiKey: provider.apiKey,
    messages: withAiHistory(messages, ai.body.history, { summary: ai.conversationSummary }),
    maxTokens: 700
  });
  const model = extractModelJsonObject(result.content, {
    truncated: result.finishReason === 'length',
    draft: true
  });
  const normalized = normalizeModelDraft(model, sanitizedText, url);
  const warnings = [];
  if (normalized.invalid) {
    warnings.push({
      code: 'MONITOR_DRAFT_FIELD_INVALID',
      message: '部分识别结果无效或不是你明确填写的名称，已使用安全默认值；请在预览中核对。'
    });
  }
  const duplicate = duplicateCount > 0 ? { count: duplicateCount } : null;
  if (duplicate) {
    warnings.push({
      code: 'MONITOR_URL_EXISTS',
      message: '该 URL 已有监控任务，默认不会重复创建；如确认仍要新建，请勾选“仍要创建”。'
    });
  }

  return {
    request_id: newRequestId(),
    module: 'monitor',
    action: 'create',
    draft: {
      name: normalized.fields.name,
      url,
      return_type: normalized.fields.return_type,
      channel_id: input.channelId,
      enabled: false
    },
    missing_fields: [],
    valid: true,
    warnings,
    duplicate,
    channels,
    context: dataContext(ai)
  };
}

registerAiModule('monitor', { context, draft, analyze });
