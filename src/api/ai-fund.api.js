/**
 * 基金 AI context/draft/analyze 注册器。
 * 公共层负责登录、dc、AI 开关、Key、限流和错误包装；这里只做基金授权、快照与草稿。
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
import {
  fetchNavBatch,
  enrichNavWithCache,
  buildPortfolio,
  analyzePortfolio,
  applyBuy,
  round2
} from '../services/fund.service.js';
import { parseOffset } from '../services/time.service.js';
import { requestChatCompletion } from '../services/ai-provider.service.js';
import { resolveBuyNavByDate } from './fund.api.js';
import {
  fundToday,
  shiftDate,
  parseAnalyzeRequest,
  parseDraftRequest,
  normalizeModelDraft,
  missingDraftFields,
  missingFieldLabels,
  buildFundAnalysisData,
  buildAnalysisMessages,
  buildDraftMessages,
  newRequestId
} from '../services/ai-fund.service.js';

function dataContext(ai) {
  const ownerName = ai.dc.shared
    ? (ai.dc.owner && (ai.dc.owner.nickname || ai.dc.owner.username)) || '共享数据主人'
    : (ai.auth.nickname || ai.auth.username || '我的数据');
  return {
    shared: !!ai.dc.shared,
    owner_name: ownerName,
    aggregate_only: !!ai.dc.shared
  };
}

async function context(ai) {
  const funds = await ai.storage.fund.listByUser(ai.dc.uid);
  const offset = parseOffset(await ai.storage.settings.get('tz_offset'));
  const today = fundToday(offset);
  return {
    ready: true,
    context: dataContext(ai),
    capabilities: { analysis: true, actions: ['create', 'buy'] },
    targets: funds.filter(f => !f.archived).map(f => ({
      id: f.id,
      label: `${f.name || f.code}（${f.code}）`,
      type: 'fund',
      archived: false
    })),
    defaults: { days: 30, mode: 'shares', buy_date: today },
    message: ''
  };
}

async function analyze(ai) {
  const input = parseAnalyzeRequest(ai.body);
  const provider = await resolveAiProvider(ai);
  const storage = ai.storage;
  const allFunds = await storage.fund.listByUser(ai.dc.uid);
  let focusFund = null;
  if (input.fundId !== null) {
    focusFund = allFunds.find(f => Number(f.id) === input.fundId);
    if (!focusFund) throw aiError('AI_TARGET_NOT_FOUND', '指定持仓不存在或无权查看', 404);
  }
  const activeFunds = allFunds.filter(f => !f.archived);
  const offset = parseOffset(await storage.settings.get('tz_offset'));
  const today = fundToday(offset);
  const startDate = shiftDate(today, input.days - 1);

  const [profitRows, archiveEventInRange, navMap] = await Promise.all([
    storage.fund.listProfitDaily(ai.dc.uid),
    storage.fund.hasArchiveEventsInRange(ai.dc.uid, startDate, today),
    activeFunds.length ? fetchNavBatch(activeFunds.map(f => f.code)) : Promise.resolve(new Map())
  ]);
  const fallback = activeFunds.length
    ? await enrichNavWithCache(storage, activeFunds, navMap)
    : new Map();
  const portfolio = buildPortfolio(activeFunds, navMap, fallback);
  const analysis = activeFunds.length
    ? analyzePortfolio(portfolio)
    : { rules: {}, items: [], summary: [] };

  const built = buildFundAnalysisData({
    funds: allFunds,
    portfolio,
    analysis,
    profitRows,
    days: input.days,
    offset,
    today,
    archiveEventInRange,
    focusFund,
    shared: !!ai.dc.shared
  });
  const base = {
    empty: built.empty,
    range: built.data.range,
    context: dataContext(ai),
    metrics: built.data,
    warnings: built.warnings,
    truncated: built.data.truncated,
    shared_aggregate_only: !!ai.dc.shared,
    disclaimer: AI_DISCLAIMERS.fund
  };
  if (built.empty) {
    return {
      ...base,
      empty_message: built.emptyMessage,
      analysis: null
    };
  }

  const messages = withAiHistory(buildAnalysisMessages({
    question: input.question,
    data: built.data,
    shared: !!ai.dc.shared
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
  const analysisOutput = normalizeAnalysisOutput(model);
  return {
    ...base,
    empty: false,
    analysis: analysisOutput
  };
}

function assertBuyTextTarget(text, fund) {
  const mentioned = [];
  const re = /(^|\D)(\d{6})(?!\d)/g;
  let match;
  while ((match = re.exec(text))) mentioned.push(match[2]);
  if (mentioned.length && mentioned.some(code => code !== fund.code)) {
    throw aiError(
      'AI_TARGET_CHANGED',
      '文字中的基金代码与所选加仓目标不一致，请重新选择目标或重新生成草稿',
      409
    );
  }
}

async function draft(ai) {
  const input = parseDraftRequest(ai.body);
  assertAiAction('fund', input.action);
  if (input.action === 'buy' && input.targetId === null) {
    throw aiError('AI_TARGET_REQUIRED', '请先在对象下拉框选择要加仓的未封存基金', 400);
  }
  const provider = await resolveAiProvider(ai);

  const offset = parseOffset(await ai.storage.settings.get('tz_offset'));
  const today = fundToday(offset);
  let target = null;
  if (input.action === 'buy') {
    target = await ai.storage.fund.findById(input.targetId);
    if (!target || Number(target.user_id) !== Number(ai.dc.uid)) {
      throw aiError('AI_TARGET_NOT_FOUND', '持仓不存在或无权操作', 404);
    }
    if (target.archived) {
      throw aiError('AI_TARGET_ARCHIVED', '该持仓已封存，AI 不能加仓；请手动处理', 409);
    }
    assertBuyTextTarget(input.text, target);
  }

  await consumeProviderRateLimit(ai);
  const messages = buildDraftMessages({
    action: input.action,
    text: input.text,
    today,
    // 家庭共享遵守仅聚合口径：目标 code/name 只留服务端做一致性校验，不进入模型快照。
    target: ai.dc.shared ? null : target
  });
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
  const normalized = normalizeModelDraft(input.action, model, today);
  const fields = normalized.draft;
  const warnings = [];
  if (normalized.invalid.length) {
    warnings.push({
      code: 'FUND_DRAFT_FIELD_INVALID',
      message: '部分识别结果无效或超出范围，已留空；请在预览中核对并补全。'
    });
  }

  let nav = fields.buyNav == null ? null : {
    buyNav: fields.buyNav,
    navDate: fields.buyDate || null,
    navSource: 'provided'
  };
  const shouldResolveNav = input.action === 'buy'
    || (fields.mode === 'amount' && /^\d{6}$/.test(fields.code || ''));
  if (shouldResolveNav && fields.buyNav == null) {
    const code = input.action === 'buy' ? target.code : fields.code;
    const resolved = await resolveBuyNavByDate(ai.storage, code, fields.buyDate || undefined);
    if (resolved.err) {
      warnings.push({ code: 'FUND_NAV_REQUIRED', message: resolved.err });
    } else {
      fields.buyNav = resolved.nav;
      nav = {
        buyNav: resolved.nav,
        navDate: resolved.navDate || null,
        navSource: resolved.navSource || 'current'
      };
    }
  }

  let duplicate = null;
  if (input.action === 'create' && /^\d{6}$/.test(fields.code || '')) {
    const sameCode = (await ai.storage.fund.listByUser(ai.dc.uid))
      .filter(f => f.code === fields.code);
    if (sameCode.length) {
      duplicate = {
        code: fields.code,
        count: sameCode.length,
        targets: sameCode.filter(f => !f.archived).map(f => ({
          id: f.id,
          label: `${f.name || f.code}（${f.code}）`
        }))
      };
      warnings.push({
        code: 'FUND_CODE_EXISTS',
        message: '该代码已有持仓，默认不会重复新建。可改用已有目标加仓；如确认仍要新建，请勾选“仍要新建”。'
      });
    }
  }

  const missing = missingDraftFields(input.action, fields);
  const preview = {};
  let expected = null;
  if (input.action === 'buy') {
    expected = { shares: target.shares, cost_nav: target.cost_nav };
    preview.current = { shares: target.shares, cost_nav: target.cost_nav };
    if (fields.amount != null && fields.buyNav != null) {
      const calc = applyBuy(target, fields.amount, fields.buyNav);
      preview.addShares = calc.addShares;
      preview.newShares = calc.newShares;
      preview.newCostNav = calc.newCostNav;
    }
  } else if (fields.mode === 'amount' && fields.amount != null && fields.buyNav != null) {
    const shares = round2(fields.amount / fields.buyNav);
    preview.shares = shares;
    preview.cost_nav = Math.round((fields.buyNav + Number.EPSILON) * 10000) / 10000;
  }

  return {
    request_id: newRequestId(),
    module: 'fund',
    action: input.action,
    draft: fields,
    missing_fields: missing,
    missing_field_labels: missingFieldLabels(missing),
    valid: missing.length === 0,
    warnings,
    today,
    nav,
    preview,
    expected,
    target: target ? { id: target.id, code: target.code, name: target.name } : null,
    duplicate,
    context: dataContext(ai)
  };
}

registerAiModule('fund', { context, draft, analyze });
