/**
 * AI 公共能力：受控错误、输入限制、稳定 hash、模型输出校验与按操作者限流。
 * 纯 Web API，不依赖 Node 专属模块；业务 SQL 仍在 storage 适配器。
 */

import { nowCN } from './schedule.service.js';

const AI_MODULES = ['todo', 'fund', 'weight', 'asset', 'monitor'];
const AI_ACTIONS = {
  todo: ['create'],
  fund: ['create', 'buy'],
  weight: ['create_member', 'record'],
  asset: ['create_wallet', 'save_record'],
  monitor: ['create']
};

class AiError extends Error {
  constructor(code, message, status = 400, headers = null) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.status = status;
    this.headers = headers;
  }
}

function aiError(code, message, status = 400, headers = null) {
  return new AiError(code, message, status, headers);
}

function isAiError(err) {
  return err instanceof AiError;
}

function assertAiModule(module) {
  if (!AI_MODULES.includes(module)) {
    throw aiError('AI_INPUT_INVALID', '不支持的 AI 模块', 400);
  }
}

function assertAiAction(module, action) {
  if (!AI_ACTIONS[module] || !AI_ACTIONS[module].includes(action)) {
    throw aiError('AI_INPUT_INVALID', '不支持的 AI 操作', 400);
  }
}

function optionalText(value, maxLength, name, { trim = true } = {}) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw aiError('AI_INPUT_INVALID', `${name}格式不正确`, 400);
  const text = trim ? value.trim() : value;
  if (text.length > maxLength) throw aiError('AI_INPUT_INVALID', `${name}过长`, 400);
  return text;
}

function requiredText(value, maxLength, name, minLength = 1) {
  const text = optionalText(value, maxLength, name);
  if (text.length < minLength) throw aiError('AI_INPUT_INVALID', `请填写${name}`, 400);
  return text;
}

function finiteNumber(value, name, { min = -Infinity, max = Infinity } = {}) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw aiError('AI_INPUT_INVALID', `${name}数值不正确`, 400);
  }
  return n;
}

function booleanValue(value, name) {
  if (typeof value !== 'boolean') throw aiError('AI_INPUT_INVALID', `${name}格式不正确`, 400);
  return value;
}

function normalizeClientRequestId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(value)) {
    throw aiError('AI_INPUT_INVALID', '请求标识无效，请重试', 400);
  }
  return value;
}

function stableStringify(value) {
  const seen = new WeakSet();
  function encode(v) {
    if (v === null) return 'null';
    if (typeof v === 'number') return Number.isFinite(v) ? JSON.stringify(v) : 'null';
    if (typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(encode).join(',') + ']';
    if (v && typeof v === 'object') {
      if (seen.has(v)) throw aiError('AI_INPUT_INVALID', '请求内容存在循环引用', 400);
      seen.add(v);
      const keys = Object.keys(v).filter(k => v[k] !== undefined).sort();
      const out = '{' + keys.map(k => JSON.stringify(k) + ':' + encode(v[k])).join(',') + '}';
      seen.delete(v);
      return out;
    }
    return 'null';
  }
  return encode(value);
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function buildActionRequestHash({ dcUid, module, action, target = null, expected = null, fields = {} }) {
  assertAiModule(module);
  assertAiAction(module, action);
  return sha256Hex(stableStringify({
    dc_uid: dcUid,
    module,
    action,
    target,
    expected,
    fields
  }));
}

async function buildActionRequestKey(authUid, clientRequestId) {
  return sha256Hex(`cron-day-report:ai-action-request:v1:${authUid}:${clientRequestId}`);
}

async function readLimitedText(body, maxBytes, overflowError) {
  if (!body) return '';
  // Request / Response 的 body 是 Web ReadableStream；直接 text() 无法在读取中断言上限。
  if (body.getReader) {
    const reader = body.getReader();
    const chunks = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength || value.length || 0;
          if (total > maxBytes) {
            try { await reader.cancel(); } catch {}
            throw overflowError;
          }
          chunks.push(value);
        }
      }
    } finally {
      try { reader.releaseLock(); } catch {}
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      const bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
      merged.set(bytes, offset);
      offset += bytes.byteLength;
    }
    return new TextDecoder().decode(merged);
  }
  const text = await body.text();
  if (new TextEncoder().encode(text).length > maxBytes) throw overflowError;
  return text;
}

async function readJsonBody(request, maxBytes = 32768) {
  const length = Number(request.headers.get('content-length') || 0);
  if (length > maxBytes) throw aiError('AI_INPUT_INVALID', '请求内容过大', 400);
  const text = await readLimitedText(
    request.body,
    maxBytes,
    aiError('AI_INPUT_INVALID', '请求内容过大', 400)
  );
  if (!text.trim()) return {};
  let body;
  try { body = JSON.parse(text); } catch {
    throw aiError('AI_INPUT_INVALID', '请求内容不是有效 JSON', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw aiError('AI_INPUT_INVALID', '请求内容格式不正确', 400);
  }
  return body;
}

function extractModelJsonObject(content, { truncated = false, draft = false } = {}) {
  // 只有上游 finish_reason=length 且 JSON 确实无法解析时才提示截断；完整 JSON 仍可正常使用。
  const truncatedMessage = draft
    ? '模型输出过长被截断，请把需求说得更具体，或分步操作'
    : '模型输出过长被截断，请缩小分析范围或重试';
  if (typeof content !== 'string' || content.length > 65536) {
    throw aiError('AI_BAD_RESPONSE', truncated ? truncatedMessage : '模型返回内容不完整，请重试', 502);
  }
  let text = content.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fence) text = fence[1].trim();
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not object');
    return value;
  } catch {
    throw aiError(
      'AI_BAD_RESPONSE',
      truncated ? truncatedMessage : '模型返回格式无法识别，请重试',
      502
    );
  }
}

function normalizeAnalysisOutput(value) {
  if (!value || typeof value !== 'object') {
    throw aiError('AI_BAD_RESPONSE', '模型返回格式不正确', 502);
  }
  const summary = optionalText(value.summary, 400, '分析摘要');
  if (!summary) throw aiError('AI_BAD_RESPONSE', '模型缺少分析摘要', 502);
  function list(input, min, max, label) {
    if (!Array.isArray(input) || input.length < min || input.length > max) {
      throw aiError('AI_BAD_RESPONSE', `${label}条数不正确`, 502);
    }
    return input.map(item => {
      const text = optionalText(item, 300, label);
      if (!text) throw aiError('AI_BAD_RESPONSE', `${label}存在空内容`, 502);
      return text;
    });
  }
  const findings = list(value.findings, 1, 5, '分析发现');
  const suggestions = value.suggestions === undefined ? [] : list(value.suggestions, 0, 5, '建议');
  return { summary, findings, suggestions };
}

const AI_DISCLAIMERS = {
  todo: '仅基于本次提供的待办统计，AI 解释可能有误，未修改任务。',
  fund: '仅基于本次提供的基金数据，AI 解释可能有误，不构成投资建议，也未执行交易或修改。',
  weight: '仅基于本次提供的体重记录，AI 解释可能有误，不构成医疗建议，也未写入或修改记录。',
  asset: '仅基于本次提供的月度记录，AI 解释可能有误，未修改钱包、目标或复盘内容。',
  monitor: '仅基于本次提供的监控执行记录，AI 解释可能有误，未探测网站或修改监控。'
};

function buildRangeMeta({ days, startDate, endDate, basis = 'record_date', timezoneOffset = 8 }) {
  return {
    days,
    startDate,
    endDate,
    basis,
    timezone: `UTC${timezoneOffset >= 0 ? '+' : ''}${timezoneOffset}`
  };
}

function rateLimitError(retryAfter) {
  return aiError(
    'AI_RATE_LIMITED',
    'AI 请求过于频繁，请稍后再试',
    429,
    { 'Retry-After': String(Math.max(1, retryAfter || 60)) }
  );
}

async function readKvCount(env, key) {
  const raw = await env.KV.get(key);
  if (!raw) return 0;
  try {
    const value = JSON.parse(raw);
    const count = typeof value === 'number' ? value : value && value.count;
    return Number.isFinite(count) ? count : 0;
  } catch {
    return 0;
  }
}

function secondsUntilCnMidnight(offset = 8) {
  const now = Date.now();
  const cn = new Date(now + offset * 3600 * 1000);
  const next = Date.UTC(cn.getUTCFullYear(), cn.getUTCMonth(), cn.getUTCDate() + 1) - offset * 3600 * 1000;
  return Math.max(1, Math.ceil((next - now) / 1000));
}

/**
 * 按 auth.user_id 合并计算分钟/自然日限流。KV 非原子计数，属于近似防滥用，不是计费硬配额。
 * 只有真正要调用 provider 的 draft/analyze 才应调用。
 */
async function consumeAiRateLimit(env, authUid, nowMs = Date.now()) {
  if (!env.KV) throw aiError('AI_RATE_LIMIT_UNAVAILABLE', 'AI 限流存储不可用', 503);
  const minute = new Date(nowMs).toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const day = nowCN(nowMs, 8).dateStr;
  const minuteKey = `ai:rate:m:${authUid}:${minute}`;
  const dayKey = `ai:rate:d:${authUid}:${day}`;
  const [minuteCount, dayCount] = await Promise.all([
    readKvCount(env, minuteKey),
    readKvCount(env, dayKey)
  ]);
  if (minuteCount >= 10) throw rateLimitError(60);
  if (dayCount >= 100) throw rateLimitError(secondsUntilCnMidnight(8));
  await Promise.all([
    env.KV.put(minuteKey, JSON.stringify({ count: minuteCount + 1 }), { expirationTtl: 120 }),
    env.KV.put(dayKey, JSON.stringify({ count: dayCount + 1 }), { expirationTtl: 172800 })
  ]);
  return { minute: minuteCount + 1, day: dayCount + 1 };
}

export {
  AI_MODULES,
  AI_ACTIONS,
  AiError,
  aiError,
  isAiError,
  assertAiModule,
  assertAiAction,
  optionalText,
  requiredText,
  finiteNumber,
  booleanValue,
  normalizeClientRequestId,
  stableStringify,
  sha256Hex,
  buildActionRequestHash,
  buildActionRequestKey,
  readLimitedText,
  readJsonBody,
  extractModelJsonObject,
  normalizeAnalysisOutput,
  AI_DISCLAIMERS,
  buildRangeMeta,
  consumeAiRateLimit
};
