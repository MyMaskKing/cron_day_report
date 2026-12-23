/**
 * 体重 AI 的纯计算与输入归一化：窗口指标、脱敏快照、模型 JSON 字段校验。
 * 不存在可复用的后端体重 buildAnalysis；这里只使用 members/records 重新计算。
 */

import {
  aiError,
  optionalText,
  requiredText,
  finiteNumber,
  extractModelJsonObject,
  buildRangeMeta,
  AI_DISCLAIMERS
} from './ai-common.service.js';
import { nowCN } from './schedule.service.js';

function weightToday() {
  return nowCN(Date.now(), 8).dateStr;
}

function normalizeMemberId(value, name = '成员') {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw aiError('AI_TARGET_REQUIRED', `请选择${name}`, 400);
  }
  return id;
}

function optionalMemberId(value) {
  if (value === undefined || value === null || value === '') return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw aiError('AI_INPUT_INVALID', '成员选择不正确', 400);
  }
  return id;
}

function normalizeAnalyzeRequest(body) {
  const question = optionalText(body.question, 1000, '问题');
  const days = body.days === undefined ? 30 : body.days;
  if (days !== 30 && days !== 90) {
    throw aiError('AI_INPUT_INVALID', '时间范围只能是 30 或 90 天', 400);
  }
  const scope = body.scope === undefined ? 'member' : body.scope;
  if (scope !== 'member' && scope !== 'all') {
    throw aiError('AI_INPUT_INVALID', '分析范围不正确', 400);
  }
  return { question, days, scope, memberId: optionalMemberId(body.member_id) };
}

function normalizeMemberName(value) {
  return requiredText(value, 30, '成员名称');
}

function normalizeNote(value) {
  if (value === undefined || value === null) return '';
  return optionalText(value, 500, '备注', { trim: false });
}

function normalizeRecordDate(value) {
  const today = weightToday();
  if (value === undefined || value === null || value === '') return today;
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) {
    throw aiError('AI_INPUT_INVALID', '记录日期格式应为 YYYY-MM-DD', 400);
  }
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    throw aiError('AI_INPUT_INVALID', '记录日期不是真实日期', 400);
  }
  if (value < '1900-01-01' || value > today) {
    throw aiError('AI_INPUT_INVALID', '记录日期须在 1900-01-01 到今天之间', 400);
  }
  return value;
}

function normalizeWeightKg(value) {
  if (value === undefined || value === null || value === '') {
    throw aiError('AI_DRAFT_INCOMPLETE', '请填写体重', 422);
  }
  return finiteNumber(value, '体重', { min: 1, max: 1000 });
}

function convertModelWeight(value, unit, defaultUnit) {
  const resolvedUnit = unit === undefined || unit === null || unit === '' ? defaultUnit : unit;
  if (resolvedUnit !== 'kg' && resolvedUnit !== 'jin') {
    throw aiError('AI_INPUT_INVALID', '体重单位只能是 kg 或 jin', 400);
  }
  const raw = finiteNumber(value, '体重');
  const weightKg = resolvedUnit === 'jin' ? raw / 2 : raw;
  if (weightKg < 1 || weightKg > 1000) {
    throw aiError('AI_INPUT_INVALID', '体重换算后须在 1–1000 公斤之间', 400);
  }
  return { value: raw, unit: resolvedUnit, weightKg };
}

function round3(n) {
  return n === null || !Number.isFinite(n) ? null : Math.round(n * 1000) / 1000;
}

function shiftDate(dateStr, deltaDays) {
  const d = new Date(Date.parse(`${dateStr}T00:00:00Z`));
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function samplePoints(records) {
  const points = records.map(r => ({ date: r.record_date, weightKg: round3(Number(r.weight)) }));
  const n = points.length;
  if (n <= 30) return { points, truncated: false };
  let minIdx = 0;
  let maxIdx = 0;
  for (let i = 1; i < n; i++) {
    if (points[i].weightKg < points[minIdx].weightKg) minIdx = i;
    if (points[i].weightKg > points[maxIdx].weightKg) maxIdx = i;
  }
  const indexes = new Set([0, n - 1, minIdx, maxIdx]);
  for (let i = 0; i < 30 && indexes.size < 30; i++) {
    indexes.add(Math.round(i * (n - 1) / 29));
  }
  for (let i = 0; i < n && indexes.size < 30; i++) indexes.add(i);
  return {
    points: [...indexes].sort((a, b) => a - b).map(i => points[i]),
    truncated: true
  };
}

function emptyAnalysisResult({ range, sharedAggregateOnly, scope, hadMembers }) {
  return {
    empty: true,
    empty_message: hadMembers
      ? '所选时间范围内没有体重记录，未调用 AI。可以换 90 天或选择其他成员。'
      : '还没有可分析的启用成员。请先在体重页添加成员和记录，或使用“新建成员”草稿。',
    range,
    metrics: { unit: 'kg', scope, members: [] },
    truncated: false,
    shared_aggregate_only: sharedAggregateOnly,
    warnings: [],
    disclaimer: AI_DISCLAIMERS.weight
  };
}

/**
 * members 必须来自 listMembers（本人 + 显式引用），records 来自 listRecords。
 * 不接收 WithFriends 结果，也不读取 note 进入模型快照。
 */
function buildWeightAnalysis({
  members, records, days, scope, memberId, dcShared = false, today = weightToday()
}) {
  const enabled = members.filter(m => !m.disabled && !m.archived);
  let selected;
  if (scope === 'all') {
    selected = enabled;
  } else if (memberId) {
    selected = enabled.filter(m => Number(m.id) === memberId);
    if (selected.length === 0) {
      throw aiError('AI_TARGET_CHANGED', '所选成员不存在、已停用或无权访问', 409);
    }
  } else {
    const self = enabled.find(m => !m.shared && m.is_self)
      || enabled.find(m => !m.shared)
      || enabled[0]
      || null;
    selected = self ? [self] : [];
  }

  const startDate = shiftDate(today, -(days - 1));
  const range = buildRangeMeta({ days, startDate, endDate: today });
  const sharedAggregateOnly = !!dcShared || selected.some(m => Number(m.shared) === 1);
  if (selected.length === 0) {
    return emptyAnalysisResult({ range, sharedAggregateOnly, scope, hadMembers: false });
  }

  const selectedIds = new Set(selected.map(m => Number(m.id)));
  const byMember = new Map(selected.map(m => [Number(m.id), []]));
  for (const r of records) {
    const mid = Number(r.member_id);
    if (!selectedIds.has(mid)) continue;
    if (r.record_date < startDate || r.record_date > today) continue;
    const weight = Number(r.weight);
    if (!Number.isFinite(weight)) continue;
    byMember.get(mid).push(r);
  }
  for (const arr of byMember.values()) {
    arr.sort((a, b) => a.record_date < b.record_date ? -1 : a.record_date > b.record_date ? 1 : Number(a.id) - Number(b.id));
  }

  const metricsMembers = selected.map((m, index) => {
    const arr = byMember.get(Number(m.id));
    if (!arr.length) {
      return {
        alias: `成员 ${String.fromCharCode(65 + index)}`,
        recordCount: 0,
        firstDate: null,
        lastDate: null,
        latestKg: null,
        averageKg: null,
        minKg: null,
        maxKg: null,
        deltaKg: null
      };
    }
    const weights = arr.map(r => Number(r.weight));
    const first = weights[0];
    const latest = weights[weights.length - 1];
    const average = weights.reduce((sum, n) => sum + n, 0) / weights.length;
    return {
      alias: `成员 ${String.fromCharCode(65 + index)}`,
      recordCount: arr.length,
      firstDate: arr[0].record_date,
      lastDate: arr[arr.length - 1].record_date,
      latestKg: round3(latest),
      averageKg: round3(average),
      minKg: round3(Math.min(...weights)),
      maxKg: round3(Math.max(...weights)),
      deltaKg: arr.length >= 2 ? round3(latest - first) : null
    };
  });

  if (metricsMembers.every(m => m.recordCount === 0)) {
    return emptyAnalysisResult({ range, sharedAggregateOnly, scope, hadMembers: true });
  }

  const metrics = { unit: 'kg', scope, members: metricsMembers };
  const snapshot = { range, members: metricsMembers };
  let truncated = false;
  if (scope === 'member' && selected.length === 1 && !sharedAggregateOnly) {
    const arr = byMember.get(Number(selected[0].id));
    const sampled = samplePoints(arr);
    if (sampled.points.length) snapshot.points = sampled.points;
    truncated = sampled.truncated;
  }
  return {
    empty: false,
    range,
    metrics,
    snapshot,
    truncated,
    sharedAggregateOnly,
    disclaimer: AI_DISCLAIMERS.weight
  };
}

function buildDraftMessages({ action, text, defaultUnit, today = weightToday() }) {
  if (action === 'create_member') {
    return {
      system: '你是体重助手的信息提取器。只从用户明确输入中提取新成员姓名，不决定恢复、停用、共享或用户身份。只输出 JSON 对象：{"name":"姓名"}；没有明确姓名时 name 为空字符串。不得输出 id、uid、action、restore、allow_duplicate、token 或其他字段。',
      user: `用户输入：${text}`
    };
  }
  return {
    system: `你是体重记录的信息提取器。今天是 ${today}，用户未说单位时使用 ${defaultUnit}（kg=公斤，jin=斤）。只提取用户明确表达的体重、单位、记录日期和备注；没有明确要求备注时 note 必须为空字符串。今天/昨天等相对日期换算为真实 YYYY-MM-DD，不得猜测未提供的体重或日期。只输出 JSON 对象：{"value":数字或空字符串,"unit":"kg|jin","record_date":"YYYY-MM-DD 或空字符串","note":""}。不得输出成员 ID、uid、mode、expected、旧值、URL、action 或其他字段。`,
    user: `用户输入：${text}`
  };
}

function parseDraftModelOutput(action, content, defaultUnit, { truncated = false } = {}) {
  const obj = extractModelJsonObject(content, { truncated, draft: true });
  if (action === 'create_member') {
    const name = obj.name === undefined || obj.name === null ? '' : optionalText(obj.name, 30, '成员名称');
    return { name };
  }
  const hasValue = obj.value !== undefined && obj.value !== null && obj.value !== ''
    || obj.weight !== undefined && obj.weight !== null && obj.weight !== '';
  let parsed = { value: null, unit: defaultUnit, weightKg: null };
  if (hasValue) {
    parsed = convertModelWeight(obj.value !== undefined ? obj.value : obj.weight, obj.unit, defaultUnit);
  } else if (obj.unit !== undefined && obj.unit !== null && obj.unit !== '' && obj.unit !== 'kg' && obj.unit !== 'jin') {
    throw aiError('AI_INPUT_INVALID', '体重单位只能是 kg 或 jin', 400);
  }
  return {
    value: parsed.value,
    unit: parsed.unit,
    weight_kg: parsed.weightKg,
    record_date: normalizeRecordDate(obj.record_date),
    note: normalizeNote(obj.note)
  };
}

function buildAnalysisMessages({ snapshot, question }) {
  return {
    system: '你是克制的体重记录分析助手。只能依据用户提供的服务端统计和体重点位回答，不得编造缺失数据，不得把体重增减解释成健康好坏，不提供疾病诊断、用药、极端节食或医疗建议，也不声称执行了写入。只输出 JSON：{"summary":"不超过400字","findings":["1至5条，每条不超过300字"],"suggestions":["0至5条，每条不超过300字"]}。所有数值必须来自输入；没有两个点时首尾变化为 null，不能当作 0。',
    user: `服务端白名单数据：${JSON.stringify(snapshot)}\n用户问题：${question || '请分析所选时间范围的体重记录和变化。'}`
  };
}

export {
  weightToday,
  normalizeMemberId,
  optionalMemberId,
  normalizeAnalyzeRequest,
  normalizeMemberName,
  normalizeNote,
  normalizeRecordDate,
  normalizeWeightKg,
  buildWeightAnalysis,
  buildDraftMessages,
  parseDraftModelOutput,
  buildAnalysisMessages
};
