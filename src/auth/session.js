/**
 * 会话管理：签发 / 校验 / 销毁（基于 KV）
 * token 通过 Cookie (name=sid) 传递
 */

import { generateToken } from './password.js';
import {
  kvSetSession, kvGetSession, kvDeleteSession,
  kvSetUserSession, kvListUserSessionTokens, kvDeleteUserSession
} from '../storage/kv-store.js';
import { SESSION_TTL } from '../config.js';

const COOKIE_NAME = 'sid';

/**
 * 创建会话并返回 token
 * @param {Object} env
 * @param {Object} user - {id, username, role}
 * @param {Object} extra - 额外写入 session 的字段（如 { quicklogin_module }）
 * @param {Object} [meta] - 设备元信息 { device, device_label, ip, login_at }
 * @returns {Promise<string>} token
 */
async function createSession(env, user, extra = {}, meta = {}) {
  const token = generateToken();
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL;
  await kvSetSession(env.KV, token, {
    user_id: user.id, username: user.username, nickname: user.nickname || user.username, role: user.role, exp,
    device: meta.device || '',
    device_label: meta.device_label || '',
    ip: meta.ip || '',
    login_at: meta.login_at || Math.floor(Date.now() / 1000),
    ...extra
  }, SESSION_TTL);
  // 用户级会话索引：impersonate 复用既有 token 不走本函数，故索引始终挂真实登录用户
  await kvSetUserSession(env.KV, user.id, token, SESSION_TTL);
  return token;
}

/**
 * 读取会话
 * @returns {Promise<Object|null>}
 */
async function getSession(env, token) {
  if (!token) return null;
  const data = await kvGetSession(env.KV, token);
  if (!data) return null;
  if (data.exp && data.exp < Math.floor(Date.now() / 1000)) {
    await kvDeleteSession(env.KV, token);
    return null;
  }
  return data;
}

/**
 * 销毁会话：同时删 session: 权威键与 usession: 用户索引
 * 模拟态（impersonate）会话的索引挂在超管 admin_id 名下，不能按被模拟 user_id 删
 */
async function destroySession(env, token) {
  if (!token) return;
  const data = await getSession(env, token);
  await kvDeleteSession(env.KV, token);
  if (data) {
    const ownerId = data.impersonating && data.admin_id != null ? data.admin_id : data.user_id;
    if (ownerId != null) await kvDeleteUserSession(env.KV, ownerId, token);
  }
}

/**
 * 登录限制执行：新会话创建前按用户模式清理旧会话（先清后建，不会删掉新会话）
 * - multi：不限制，直接返回
 * - single：删除该用户全部旧会话
 * - three：仅删除同设备类型（pc/mobile/android）的旧会话，异端保留
 * 仅清理 usession 索引内的会话；impersonate 复用 token 不写索引，天然豁免
 * @param {Object} env
 * @param {Object} user - 含 id、login_limit 的用户记录
 * @param {'android'|'mobile'|'pc'} device - 新登录的设备类型
 */
async function enforceLoginLimit(env, user, device) {
  const mode = user.login_limit || 'multi';
  if (mode === 'multi') return;
  const tokens = await kvListUserSessionTokens(env.KV, user.id);
  for (const oldToken of tokens) {
    const sess = await getSession(env, oldToken);
    if (!sess) {
      // 残留索引（session 已过期/被删）：顺手清理
      await kvDeleteUserSession(env.KV, user.id, oldToken);
      continue;
    }
    if (mode === 'single' || (mode === 'three' && sess.device === device)) {
      await kvDeleteSession(env.KV, oldToken);
      await kvDeleteUserSession(env.KV, user.id, oldToken);
    }
  }
}

/**
 * 超管切换为指定用户身份（复用当前 token，改写 session 数据）
 * 保留 admin 原始身份用于恢复
 * @param {Object} env
 * @param {string} token - 当前超管会话 token
 * @param {Object} targetUser - 目标用户 {id, username, role}
 * @param {Object} admin - 当前超管 {user_id, username}
 */
async function impersonate(env, token, targetUser, admin) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL;
  await kvSetSession(env.KV, token, {
    user_id: targetUser.id, username: targetUser.username, role: targetUser.role, exp,
    impersonating: true, admin_id: admin.user_id, admin_username: admin.username
  }, SESSION_TTL);
}

/**
 * 退出模拟身份，恢复超管
 * @param {Object} env
 * @param {string} token
 * @param {Object} admin - 超管用户 {id, username, role}
 */
async function stopImpersonate(env, token, admin) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL;
  await kvSetSession(env.KV, token, {
    user_id: admin.id, username: admin.username, role: admin.role, exp
  }, SESSION_TTL);
}

/**
 * 从请求 Cookie 提取会话 token
 * @param {Request} request
 * @returns {string|null}
 */
function getTokenFromRequest(request) {
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  return match ? match[1] : null;
}

/**
 * 判断当前请求是否走 HTTPS
 * - Workers 部署: request.url 一定是 https://
 * - Docker + 反代(nginx / frp / Caddy): 直连是 http, 反代会加 X-Forwarded-Proto=https
 * 用于决定 Set-Cookie 是否加 Secure 属性; 若 http 访问也强加 Secure, 浏览器会丢弃 cookie
 * @param {Request} request
 * @returns {boolean}
 */
function isSecureRequest(request) {
  if (!request) return true; // 兜底保守: 无 request 时按 https, 保持向后兼容
  const xfp = (request.headers.get('X-Forwarded-Proto') || '').toLowerCase();
  if (xfp) return xfp.split(',')[0].trim() === 'https';
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return true;
  }
}

/** 生成 Set-Cookie 头（登录） */
function buildSessionCookie(token, request) {
  const secure = isSecureRequest(request) ? ' Secure;' : '';
  return `${COOKIE_NAME}=${token}; HttpOnly;${secure} SameSite=Lax; Path=/; Max-Age=${SESSION_TTL}`;
}

/** 生成清除 Cookie 头（登出） */
function buildClearCookie(request) {
  const secure = isSecureRequest(request) ? ' Secure;' : '';
  return `${COOKIE_NAME}=; HttpOnly;${secure} SameSite=Lax; Path=/; Max-Age=0`;
}

export {
  createSession, getSession, destroySession, enforceLoginLimit,
  impersonate, stopImpersonate,
  getTokenFromRequest, buildSessionCookie, buildClearCookie, COOKIE_NAME
};
