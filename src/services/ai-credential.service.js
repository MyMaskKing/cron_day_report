/**
 * AI Key 保险库：AES-GCM + AAD(auth.user_id)。
 * 主密钥只来自 AI_CREDENTIAL_SECRET（base64 编码的 32 字节），不进数据库和备份。
 */

import { aiError } from './ai-common.service.js';

const AAD_PREFIX = 'cron-day-report:ai-key:v1:';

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

export { loadAiMasterKey, encryptAiKey, decryptAiKey, aiKeyHint };
