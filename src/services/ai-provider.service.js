/**
 * 模型服务商客户端与 Base URL 形式校验。
 * 当前仅实现 OpenAI Chat Completions；其他协议通过下方 providerAdapters 注册表扩展。
 * 不使用 SDK / Node API；不自动重试，不跟随重定向，不记录 prompt 或响应正文。
 */

import { aiError, isAiError, readLimitedText } from './ai-common.service.js';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_MODELS_RESPONSE_BYTES = 256 * 1024;
const MAX_MODELS = 300;
const DEFAULT_AI_PROTOCOL = 'openai_chat';
// 前后端共用的协议清单；新增协议时在此追加，并同步 providerAdapters 与迁移默认值说明
const AI_PROTOCOLS = ['openai_chat'];

/** 仅校验形式：http/https、无 userinfo/query/hash、非空、长度不超过 500；末尾 "/" 归一化。 */
function parseBaseUrl(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value || value.length > 500) throw aiError('AI_BASE_URL_DENIED', 'AI 服务地址不正确', 400);
  if (/[?#]/.test(value)) throw aiError('AI_BASE_URL_DENIED', 'AI 服务地址不能包含查询参数或锚点', 400);
  let url;
  try { url = new URL(value); } catch {
    throw aiError('AI_BASE_URL_DENIED', 'AI 服务地址格式不正确', 400);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw aiError('AI_BASE_URL_DENIED', 'AI 服务地址仅支持 HTTP/HTTPS', 400);
  }
  if (url.username || url.password) {
    throw aiError('AI_BASE_URL_DENIED', 'AI 服务地址不能包含账号或密码', 400);
  }
  const path = url.pathname.replace(/\/+$/, '');
  return {
    normalized: url.origin + path,
    protocol: url.protocol,
    hostname: url.hostname,
    path,
    url
  };
}

/**
 * 服务商地址不做白名单限制：用户填写任意可路由的 http/https 端点即可（含自建网关、中转站、本机/内网服务）。
 * 这里只校验 URL 形式与协议（协议正确性与基本卫生），保存设置和每次调用都会重新校验。
 */
function normalizeProviderBaseUrl(raw) {
  return parseBaseUrl(raw).normalized;
}

function providerError(status, code, message) {
  return aiError(code, message, status);
}

function assertProviderKey(apiKey) {
  if (typeof apiKey !== 'string' || !apiKey || apiKey.length > 1024) {
    throw aiError('AI_NOT_CONFIGURED', 'AI Key 尚未配置', 409);
  }
}

// 地址已由调用方校验，只有固定的供应商路径可到这里；超时覆盖响应体的读取。
async function requestProviderJson(url, options, maxBytes, timeoutMs = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, redirect: 'manual', signal: controller.signal });
    if (!response.ok) {
      // 不读取错误正文，主动释放连接；取消失败也不覆盖受控状态。
      response.body?.cancel().catch(() => {});
      if (response.status >= 300 && response.status < 400) {
        throw providerError(502, 'AI_PROVIDER_UNAVAILABLE', 'AI 服务返回了不允许的重定向');
      }
      if (response.status === 401 || response.status === 403) {
        throw providerError(502, 'AI_PROVIDER_AUTH', 'AI 服务拒绝了 Key，请检查设置');
      }
      if (response.status === 400 || response.status === 404 || response.status === 422) {
        throw providerError(502, 'AI_PROVIDER_REQUEST', 'AI 服务不接受当前请求，请检查 Base URL、模型名和参数兼容性');
      }
      throw providerError(502, 'AI_PROVIDER_UNAVAILABLE', 'AI 服务暂时不可用，请稍后重试');
    }

    const text = await readLimitedText(
      response.body,
      maxBytes,
      providerError(502, 'AI_PROVIDER_UNAVAILABLE', 'AI 服务响应过大，已中止读取')
    );
    try { return JSON.parse(text); } catch {
      throw providerError(502, 'AI_BAD_RESPONSE', 'AI 服务返回了无法识别的内容');
    }
  } catch (err) {
    if (isAiError(err)) throw err;
    if (controller.signal.aborted || err?.name === 'AbortError') {
      throw providerError(504, 'AI_PROVIDER_TIMEOUT', 'AI 服务响应超时，请稍后重试');
    }
    throw providerError(502, 'AI_PROVIDER_UNAVAILABLE', '暂时无法连接 AI 服务');
  } finally {
    clearTimeout(timer);
  }
}

async function fetchChatCompletion({ env, baseUrl, model, apiKey, messages, maxTokens, timeoutMs }) {
  const normalized = normalizeProviderBaseUrl(baseUrl, env);
  if (typeof model !== 'string' || !model.trim() || model.length > 150) {
    throw aiError('AI_INPUT_INVALID', 'AI 模型名称不正确', 400);
  }
  assertProviderKey(apiKey);
  if (!Array.isArray(messages) || !messages.length) {
    throw aiError('AI_INPUT_INVALID', '模型消息不能为空', 400);
  }
  const safeMessages = messages.map(message => {
    if (!message || !['system', 'user'].includes(message.role) || typeof message.content !== 'string') {
      throw aiError('AI_INPUT_INVALID', '模型消息格式不正确', 400);
    }
    return { role: message.role, content: message.content };
  });
  const tokenLimit = Number.isInteger(maxTokens) && maxTokens > 0 && maxTokens <= 2000 ? maxTokens : 800;
  return requestProviderJson(`${normalized}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model: model.trim(), messages: safeMessages, stream: false, max_tokens: tokenLimit })
  }, MAX_RESPONSE_BYTES, timeoutMs);
}

async function chatCompletion(options) {
  const data = await fetchChatCompletion(options);
  const choice = Array.isArray(data?.choices) ? data.choices[0] : null;
  if (!choice || !choice.message || typeof choice.message.content !== 'string') {
    throw providerError(502, 'AI_BAD_RESPONSE', 'AI 服务返回缺少有效内容');
  }
  if (choice.finish_reason === 'length') {
    throw providerError(502, 'AI_BAD_RESPONSE', 'AI 回复被长度限制截断，请缩小问题范围后重试');
  }
  const usage = data.usage && typeof data.usage === 'object' ? {
    prompt_tokens: Number.isFinite(data.usage.prompt_tokens) ? data.usage.prompt_tokens : null,
    completion_tokens: Number.isFinite(data.usage.completion_tokens) ? data.usage.completion_tokens : null,
    total_tokens: Number.isFinite(data.usage.total_tokens) ? data.usage.total_tokens : null
  } : null;
  return { content: choice.message.content, finishReason: choice.finish_reason || null, usage };
}

async function listModels({ env, baseUrl, apiKey, cipher }) {
  const normalized = normalizeProviderBaseUrl(baseUrl, env);
  assertProviderKey(apiKey);
  const data = await requestProviderJson(`${normalized}/models`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' }
  }, MAX_MODELS_RESPONSE_BYTES);
  if (!Array.isArray(data?.data)) {
    throw providerError(502, 'AI_BAD_RESPONSE', 'AI 服务返回了无法识别的模型列表');
  }

  const models = new Set();
  const key = apiKey.trim();
  for (const item of data.data) {
    const value = typeof item === 'string' ? item : item?.id;
    if (typeof value !== 'string') continue;
    const id = value.trim();
    if (!id || id.length > 150 || /[\u0000-\u001f\u007f]/.test(id)) continue;
    // 不把上游将 Bearer 值、密文或供应商地址反射进模型 ID 的内容当成结果。
    if ((key && id.includes(key)) || (cipher && id.includes(cipher)) || id.includes(normalized)) continue;
    models.add(id);
  }
  return { models: [...models].sort().slice(0, MAX_MODELS), truncated: models.size > MAX_MODELS };
}

async function testConnection({ env, baseUrl, model, apiKey }) {
  const start = performance.now();
  const data = await fetchChatCompletion({
    env, baseUrl, model, apiKey,
    messages: [{ role: 'user', content: '请只回复 OK' }],
    maxTokens: 8
  });
  const choice = Array.isArray(data?.choices) ? data.choices[0] : null;
  const message = choice?.message;
  const content = message?.content;
  const hasText = typeof content === 'string' && !!content.trim();
  const hasFinish = typeof choice?.finish_reason === 'string' && !!choice.finish_reason.trim();
  if (message?.role !== 'assistant'
    || (!hasText && !((content == null || typeof content === 'string') && hasFinish))) {
    throw providerError(502, 'AI_BAD_RESPONSE', 'AI 服务返回缺少有效内容');
  }
  return { ok: true, model: model.trim(), latency_ms: Math.round(performance.now() - start) };
}

/**
 * 协议适配器注册表：一种服务商协议一个适配器，键与 users.ai_protocol 一致。
 * 新增协议只需在此注册适配器并补迁移枚举，不需要改 API 或业务模块。
 *
 * Messages 风格协议（如 anthropic_messages）需实现同样的三个方法契约（入参出参与 openai_chat 一致）：
 *   chat({ baseUrl, model, apiKey, messages, maxTokens?, timeoutMs? })
 *     => { content, finishReason, usage: { prompt_tokens, completion_tokens, total_tokens } | null }
 *   models({ baseUrl, apiKey, cipher })
 *     => { models: string[], truncated: boolean }
 *   test({ baseUrl, model, apiKey })
 *     => { ok: true, model, latency_ms }
 */
const providerAdapters = new Map([
  ['openai_chat', { label: 'OpenAI Chat Completions', chat: chatCompletion, models: listModels, test: testConnection }]
]);

/** 协议取值规范化：空值回落默认协议；未知协议抛受控 400，不发起任何网络请求。 */
function normalizeAiProtocol(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_AI_PROTOCOL;
  if (!AI_PROTOCOLS.includes(value)) {
    throw aiError('AI_PROTOCOL_UNSUPPORTED', '暂不支持该服务商协议，请选择 OpenAI Chat Completions 兼容协议', 400);
  }
  return value;
}

/** 取协议适配器：所有模型调用（chat/models/test）都必须经这里取得，不要在业务模块里直连某个协议实现。 */
function resolveAiAdapter(protocol) {
  return providerAdapters.get(normalizeAiProtocol(protocol));
}

export {
  AI_PROTOCOLS,
  DEFAULT_AI_PROTOCOL,
  DEFAULT_BASE_URL,
  parseBaseUrl,
  normalizeAiProtocol,
  normalizeProviderBaseUrl,
  resolveAiAdapter
};

/**
 * 业务模块沿用的调用入口：签名与重构前一致，内部按 provider.protocol 分派到对应适配器。
 * 不传 protocol 时等同 openai_chat（老数据与迁移后的默认行为），所以模块不得再直接引用某个协议的实现函数。
 */
async function requestChatCompletion({ protocol, ...options }) {
  return await resolveAiAdapter(protocol).chat(options);
}

export { requestChatCompletion };
