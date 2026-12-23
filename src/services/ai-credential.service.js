/**
 * AI Key 保险库：AES-GCM + AAD(auth.user_id)。
 * 主密钥保存在 app_settings.ai_credential_secret（base64 编码的 32 字节），由超管在
 * 「系统设置 → AI 主密钥」配置，不再走环境变量；它会随超管全量备份一并导出（owner 已确认）。
 */

import { aiError } from './ai-common.service.js';

const AAD_PREFIX = 'cron-day-report:ai-key:v1:';
// 主密钥在 app_settings 中的键名（唯一来源，无环境变量回退、无自动导入）
const MASTER_KEY_SETTING = 'ai_credential_secret';

function fromBase64(text) {
  const binary = atob(String(text).replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text || '')) throw new Error('invalid base64url');
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - text.length % 4) % 4);
  return fromBase64(padded);
}

async function loadAiMasterKey(secretBase64) {
  if (!secretBase64 || typeof secretBase64 !== 'string') return null;
  let raw;
  try {
    raw = fromBase64(secretBase64);
  } catch {
    return null;
  }
  if (raw.length !== 32) return null;
  try {
    return await crypto.subtle.importKey(
      'raw',
      raw,
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    );
  } catch {
    return null;
  }
}

/** 从 app_settings 读取主密钥并导入为 CryptoKey；未配置或非法返回 null。不做进程内缓存。 */
async function loadAiMasterKeyFromStorage(storage) {
  const secret = await storage.settings.get(MASTER_KEY_SETTING);
  return await loadAiMasterKey(secret);
}

/** 主密钥指纹：对存储字符串 UTF-8 字节做 SHA-256，取前 4 字节（8 位十六进制），供超管核对当前生效密钥；不回显明文。 */
async function aiMasterKeyFingerprint(secretBase64) {
  if (!secretBase64 || typeof secretBase64 !== 'string') return '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secretBase64));
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 4; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}

function aadFor(uid) {
  return new TextEncoder().encode(`${AAD_PREFIX}${uid}`);
}

async function encryptAiKey(plainKey, uid, masterKey) {
  if (!masterKey) throw aiError('AI_VAULT_UNAVAILABLE', 'AI 密钥保险库尚未配置', 503);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aadFor(uid) },
    masterKey,
    new TextEncoder().encode(String(plainKey))
  );
  return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(cipher))}`;
}

async function decryptAiKey(cipherText, uid, masterKey) {
  if (!masterKey) throw aiError('AI_VAULT_UNAVAILABLE', 'AI 密钥保险库尚未配置', 503);
  try {
    const parts = String(cipherText || '').split('.');
    if (parts.length !== 3 || parts[0] !== 'v1') throw new Error('unknown version');
    const iv = fromBase64Url(parts[1]);
    const sealed = fromBase64Url(parts[2]);
    if (iv.length !== 12 || sealed.length < 17) throw new Error('invalid cipher');
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aadFor(uid) },
      masterKey,
      sealed
    );
    return new TextDecoder().decode(plain);
  } catch (err) {
    if (err && err.code === 'AI_VAULT_UNAVAILABLE') throw err;
    throw aiError('AI_KEY_DECRYPT_FAILED', 'AI Key 无法解密，请重新填写', 409);
  }
}

function aiKeyHint(plainKey) {
  const key = String(plainKey || '');
  return key.length >= 8 ? key.slice(-4) : '';
}

export {
  loadAiMasterKey,
  loadAiMasterKeyFromStorage,
  aiMasterKeyFingerprint,
  encryptAiKey,
  decryptAiKey,
  aiKeyHint,
  MASTER_KEY_SETTING
};
