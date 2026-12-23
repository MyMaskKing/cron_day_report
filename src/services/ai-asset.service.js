/**
 * 资产 AI 数据适配：严格月份、报告窗口与脱敏聚合。
 * 统计仍以 asset.service.js 的 buildAssetReportData / calcGoalProgress 为唯一来源。
 */

import { aiError } from './ai-common.service.js';

const AI_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** UTC+8 当前月，与 asset.api.js 的现有口径一致。 */
function currentAssetMonth(nowMs = Date.now()) {
  return new Date(nowMs + 8 * 3600 * 1000).toISOString().slice(0, 7);
}

function isAssetMonthShape(value) {
  return typeof value === 'string' && AI_MONTH_RE.test(value);
}

/** AI 新录入月份：真实 YYYY-MM，2000-01 至 UTC+8 当前月。 */
function normalizeAiMonth(value, name = '月份') {
  if (!isAssetMonthShape(value)) {
    throw aiError('AI_INPUT_INVALID', `${name}应为有效的 YYYY-MM`, 400);
  }
  if (value < '2000-01' || value > currentAssetMonth()) {
    throw aiError('AI_INPUT_INVALID', `${name}超出可记录范围`, 400);
  }
  return value;
}

/** 预期旧月份只校验形状；2000 年前的历史记录仍允许被 AI 更正。 */
function normalizeExpectedMonth(value) {
  if (!isAssetMonthShape(value)) {
    throw aiError('AI_INPUT_INVALID', '原记录月份格式不正确', 400);
  }
  return value;
}

function parseAnalysisMonths(body) {
  let months = body.months;
  if (months === undefined && typeof body.question === 'string') {
    const re = /最近\s*(6|12)\s*个(?:有记录)?月/g;
    let match = null;
    let last = null;
    while ((match = re.exec(body.question)) !== null) last = match;
    if (last) months = Number(last[1]);
  }
  if (months === undefined || months === null || months === '') months = 6;
  const n = typeof months === 'number' ? months : Number(months);
  if (![6, 12].includes(n)) {
    throw aiError('AI_INPUT_INVALID', '分析范围只能是最近 6 或 12 个有记录月', 400);
  }
  return n;
}

/**
 * 只构造月份、类型枚举与金额聚合；绝不加入钱包 ID/名称、人员、记录 ID 或 token。
 * latest 系列始终是报告最新有记录月，series 只截取最近 months 个有记录月。
 */
function buildAssetAiMetrics(report, goal, months, focusType = null) {
  const total = report.months.length;
  const start = Math.max(0, total - months);
  const rows = report.months.slice(start).map((month, offset) => {
    const i = start + offset;
    const typeRow = report.monthlyTypeTotals.rows[i];
    return {
      month,
      netWorth: report.netWorthSeries[i],
      saving: report.savingSeries[i],
      types: typeRow && typeRow.month === month ? { ...typeRow.totals } : {}
    };
  });
  return {
    currency: 'CNY',
    latestMonth: report.latestMonth,
    latest: {
      assets: report.latest.assets,
      debt: report.latest.debt,
      netWorth: report.latest.netWorth
    },
    prevMonth: report.prevMonth,
    prevNetWorth: report.prevNetWorth,
    netWorthChange: report.netWorthChange,
    window: {
      requestedMonths: months,
      startMonth: rows.length ? rows[0].month : null,
      endMonth: rows.length ? rows[rows.length - 1].month : null,
      rows: total
    },
    monthly: rows,
    netWorthSeries: rows.map(row => row.netWorth),
    savingSeries: rows.map(row => row.saving),
    byTypeTotal: report.byTypeTotal.map(item => ({
      type: item.type,
      balance: item.balance,
      principal: item.principal,
      profit: item.profit
    })),
    goal,
    focusType: focusType || null
  };
}

export {
  currentAssetMonth,
  isAssetMonthShape,
  normalizeAiMonth,
  normalizeExpectedMonth,
  parseAnalysisMonths,
  buildAssetAiMetrics
};
