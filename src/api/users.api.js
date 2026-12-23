/**
 * 用户管理 API（超管专用）
 * 列出所有用户、查看指定用户各模块数据、改角色/禁用状态
 */

import { json, error } from '../router.js';
import { getStorage } from '../storage/adapter.js';
import { requireAdmin, requireAuth } from '../auth/middleware.js';
import { hashPassword } from '../auth/password.js';
import { getTokenFromRequest, getSession, impersonate, stopImpersonate } from '../auth/session.js';
import { parseOffset, DEFAULT_TZ_OFFSET } from '../services/time.service.js';
import { kvGetAnnRead, kvSetAnnRead } from '../storage/kv-store.js';
import { getFileStore } from '../storage/file-store.js';
import { pruneRefFiles } from './file.api.js';
import { getMailGateway, sendSystemMail, isValidEmail } from '../services/mail-gateway.service.js';
import { loadAiMasterKey, aiMasterKeyFingerprint, MASTER_KEY_SETTING } from '../services/ai-credential.service.js';

const DEFAULT_PASSWORD = '123456';

// 设置类正文保存后的附件清理（best-effort）：未绑定文件存储或清理失败均不影响保存结果
async function pruneSettingsFiles(storage, env, ownerUid, refKind, content) {
  const files = getFileStore(env);
  if (!files) return 0;
  try {
    const rows = await storage.file.listByOwnerRef(ownerUid, refKind);
    return await pruneRefFiles({ storage, files, rows, content });
  } catch { /* 附件清理失败忽略 */ }
  return 0;
}

/**
 * GET /api/admin/users  列出所有用户
 */
async function listUsers({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const storage = getStorage(env);
  const users = await storage.users.list();
  return json({ success: true, users });
}

/**
 * GET /api/admin/users/:id  查看指定用户的汇总数据
 */
async function getUserDetail({ request, env, params }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const storage = getStorage(env);
  const userId = parseInt(params.id, 10);
  const user = await storage.users.findById(userId);
  if (!user) return error('用户不存在', 404);

  const [monitors, channels, funds, members] = await Promise.all([
    storage.monitor.listByUser(userId),
    storage.notify.listByUser(userId),
    storage.fund.listByUser(userId),
    storage.weight.listMembers(userId)
  ]);

  return json({
    success: true,
    user: { id: user.id, username: user.username, role: user.role, status: user.status, created_at: user.created_at },
    summary: {
      monitorCount: monitors.length,
      channelCount: channels.length,
      fundCount: funds.length,
      memberCount: members.length
    },
    monitors, channels, funds, members
  });
}

/**
 * PUT /api/admin/users/:id/role  修改用户角色
 * body: { role: 'user' | 'admin' }
 */
async function updateUserRole({ request, env, params }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const body = await request.json().catch(() => ({}));
  const role = body.role;
  if (role !== 'user' && role !== 'admin') return error('角色值非法');

  const storage = getStorage(env);
  const userId = parseInt(params.id, 10);
  const user = await storage.users.findById(userId);
  if (!user) return error('用户不存在', 404);

  await storage.users.updateRole(userId, role);
  return json({ success: true, message: '角色已更新' });
}

/**
 * PUT /api/admin/users/:id/status  启用/禁用用户
 * body: { status: 'active' | 'disabled' }
 */
async function updateUserStatus({ request, env, params }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const body = await request.json().catch(() => ({}));
  const status = body.status;
  if (status !== 'active' && status !== 'disabled') return error('状态值非法');

  const storage = getStorage(env);
  const userId = parseInt(params.id, 10);
  const user = await storage.users.findById(userId);
  if (!user) return error('用户不存在', 404);
  if (userId === auth.user_id && status === 'disabled') return error('不能禁用自己', 400);

  await storage.users.updateStatus(userId, status);
  return json({ success: true, message: '状态已更新' });
}

/**
 * DELETE /api/admin/users/:id  硬删除用户及其全部业务数据（不可恢复）
 * 文件本体先删 R2/磁盘，DB 级联在单事务内；双向好友/家庭/分类共享关系同步摘除。
 */
async function deleteUser({ request, env, params }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const userId = parseInt(params.id, 10);
  const storage = getStorage(env);
  const user = await storage.users.findById(userId);
  if (!user) return error('用户不存在', 404);
  if (userId === auth.user_id) return error('不能删除当前登录的自己', 400);
  if (user.role === 'admin' && (await storage.users.countAdmins()) <= 1) {
    return error('系统至少保留一个超管，无法删除', 400);
  }

  // 文件本体（todo 附件 + user 图片）：逐行删，失败不阻断（元数据随级联删除，可由孤儿扫描清理）
  let fileCount = 0;
  try {
    const fileStore = getFileStore(env);
    if (fileStore) {
      for (const r of await storage.file.listByOwner(userId)) {
        try {
          await fileStore.delete((r.source === 'todo' ? 'todo/' : 'user/') + r.file_token);
          fileCount++;
        } catch { /* 单个失败不阻断 */ }
      }
    }
  } catch { /* 存储未绑定等异常不阻断 DB 删除 */ }

  await storage.users.deleteCascade(userId);
  return json({
    success: true,
    message: `用户「${user.nickname || user.username}」及其全部数据已删除`,
    deleted_files: fileCount
  });
}

/**
 * POST /api/admin/users  创建用户（默认密码 123456）
 * body: { username, password?, role? }
 */
async function createUser({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const body = await request.json().catch(() => ({}));
  const username = (body.username || '').trim();
  if (username.length < 3 || username.length > 32) return error('用户名需为 3-32 个字符');
  const nickname = (body.nickname || '').trim() || username;
  const role = body.role === 'admin' ? 'admin' : 'user';
  const password = body.password && body.password.length >= 6 ? body.password : DEFAULT_PASSWORD;

  const storage = getStorage(env);
  const existing = await storage.users.findByName(username);
  if (existing) return error('用户名已存在');

  const password_hash = await hashPassword(password);
  const id = await storage.users.create({ username, password_hash, role, nickname });
  return json({ success: true, message: `用户已创建，初始密码：${password}`, id });
}

/**
 * PUT /api/admin/users/:id/nickname  超管修改用户昵称
 * body: { nickname }
 */
async function updateUserNickname({ request, env, params }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const body = await request.json().catch(() => ({}));
  const nickname = (body.nickname || '').trim();
  if (!nickname || nickname.length > 32) return error('昵称需为 1-32 个字符');

  const storage = getStorage(env);
  const userId = parseInt(params.id, 10);
  const user = await storage.users.findById(userId);
  if (!user) return error('用户不存在', 404);

  await storage.users.updateNickname(userId, nickname);
  // 本人成员（is_self）名跟随账号昵称；没有则静默跳过
  await storage.weight.renameSelfMember(userId, nickname);
  return json({ success: true, message: '昵称已更新' });
}

/**
 * PUT /api/admin/users/:id/password  重置密码（默认 123456，或指定）
 * body: { password? }
 */
async function resetPassword({ request, env, params }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const body = await request.json().catch(() => ({}));
  const password = body.password && body.password.length >= 6 ? body.password : DEFAULT_PASSWORD;

  const storage = getStorage(env);
  const userId = parseInt(params.id, 10);
  const user = await storage.users.findById(userId);
  if (!user) return error('用户不存在', 404);

  const password_hash = await hashPassword(password);
  await storage.users.updatePassword(userId, password_hash);
  return json({ success: true, message: `密码已重置为：${password}` });
}

/**
 * POST /api/admin/users/:id/impersonate  超管切换为指定用户身份
 */
async function impersonateUser({ request, env, params }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  if (auth.impersonating) return error('请先退出当前模拟身份', 400);

  const storage = getStorage(env);
  const userId = parseInt(params.id, 10);
  const target = await storage.users.findById(userId);
  if (!target) return error('用户不存在', 404);
  if (target.id === auth.user_id) return error('不能切换到自己', 400);

  const token = getTokenFromRequest(request);
  await impersonate(env, token, { id: target.id, username: target.username, role: target.role }, auth);
  return json({ success: true, message: `已切换为 ${target.username}` });
}

/**
 * POST /api/admin/stop-impersonate  退出模拟身份，恢复超管
 */
async function stopImpersonateUser({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session || !session.impersonating) return error('当前不在模拟状态', 400);

  const storage = getStorage(env);
  const admin = await storage.users.findById(session.admin_id);
  if (!admin) return error('超管账号不存在', 404);

  await stopImpersonate(env, token, { id: admin.id, username: admin.username, role: admin.role });
  return json({ success: true, message: '已恢复超管身份' });
}

/**
 * GET /api/admin/settings/timezone  读取全局时区偏移
 */
async function getTimezone({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const raw = await storage.settings.get('tz_offset');
  return json({ success: true, tz_offset: parseOffset(raw != null ? raw : DEFAULT_TZ_OFFSET) });
}

/**
 * PUT /api/admin/settings/timezone  设置全局时区偏移
 * body: { tz_offset }  -12 ~ 14
 */
async function setTimezone({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const n = parseInt(body.tz_offset, 10);
  if (isNaN(n) || n < -12 || n > 14) return error('时区偏移需为 -12 ~ 14 的整数');
  const storage = getStorage(env);
  await storage.settings.set('tz_offset', String(n));
  return json({ success: true, message: '时区已保存', tz_offset: n });
}

/**
 * GET /api/admin/settings/todo-attach-max-mb  读取待办附件单文件上限(MB)，默认 5
 */
async function getTodoAttachMaxMb({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const raw = parseInt(await storage.settings.get('todo_attach_max_mb'), 10);
  const mb = (!isNaN(raw) && raw >= 1 && raw <= 50) ? raw : 5;
  return json({ success: true, max_mb: mb });
}

/**
 * PUT /api/admin/settings/todo-attach-max-mb  设置待办附件单文件上限
 * body: { max_mb }  1 ~ 50
 */
async function setTodoAttachMaxMb({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const n = parseInt(body.max_mb, 10);
  if (isNaN(n) || n < 1 || n > 50) return error('附件上限需为 1–50 之间的整数(MB)', 400);
  const storage = getStorage(env);
  await storage.settings.set('todo_attach_max_mb', String(n));
  return json({ success: true, message: '附件上限已保存', max_mb: n });
}

/**
 * GET /api/admin/settings/base-url  读取全局站点公开地址（DB 配置值，可能为空）
 */
async function getBaseUrl({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const base = await storage.settings.get('public_base_url');
  return json({ success: true, base_url: base || '' });
}

/**
 * PUT /api/admin/settings/base-url  设置全局站点公开地址
 * body: { base_url }  空串=清空（回退配置文件/请求源）；非空需 http(s):// 开头
 */
async function setBaseUrl({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  let v = (body.base_url != null ? String(body.base_url) : '').trim();
  if (v && !/^https?:\/\//i.test(v)) return error('站点地址需以 http:// 或 https:// 开头');
  v = v.replace(/\/+$/, '');  // 去掉结尾斜杠，避免拼链接出现双斜杠
  const storage = getStorage(env);
  await storage.settings.set('public_base_url', v);
  return json({ success: true, message: '站点地址已保存', base_url: v });
}

/**
 * GET /api/admin/settings/register-limit  读取注册人数上限与满员提示词
 * 返回 { limit: 0 表示不限制, msg: markdown 提示词（空串=用默认提示） }
 */
async function getRegisterLimit({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const raw = await storage.settings.get('register_limit');
  const n = parseInt(raw, 10);
  const limit = (!isNaN(n) && n > 0) ? Math.floor(n) : 0;
  const msg = (await storage.settings.get('register_limit_msg')) || '';
  return json({ success: true, limit, msg });
}

/**
 * PUT /api/admin/settings/register-limit  设置注册人数上限与满员提示词
 * body: { limit: 非负整数（0=不限制）, msg: markdown 提示词，空串=用默认提示 }
 */
async function setRegisterLimit({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const n = parseInt(body.limit, 10);
  if (isNaN(n) || n < 0) return error('注册上限需为非负整数（0 表示不限制）');
  const limit = Math.floor(n);
  const msg = typeof body.msg === 'string' ? body.msg : '';
  if (msg.length > 5000) return error('满员提示词最长 5000 字符');
  const storage = getStorage(env);
  await storage.settings.set('register_limit', String(limit));
  await storage.settings.set('register_limit_msg', msg);
  return json({ success: true, message: '注册限制已保存', limit, msg });
}

// ============ 系统邮件网关（邮箱验证码 / 找回密码） ============

/**
 * GET /api/admin/settings/mail-gateway  读取网关地址；token 不回明文，仅回 configured
 */
async function getMailGatewaySetting({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const gw = await getMailGateway(storage);
  return json({ success: true, url: gw.url, configured: !!gw.token });
}

/**
 * PUT /api/admin/settings/mail-gateway  保存网关
 * body: { url, token? }；url 空串=清空整组配置；token 留空=不修改
 */
async function setMailGatewaySetting({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const url = (body.url != null ? String(body.url) : '').trim();
  const token = body.token != null ? String(body.token).trim() : '';
  if (url && !/^https?:\/\//i.test(url)) return error('网关地址需以 http:// 或 https:// 开头');
  const storage = getStorage(env);
  if (!url) {
    await storage.settings.set('mail_relay_url', '');
    await storage.settings.set('mail_relay_token', '');
    return json({ success: true, message: '邮件网关已清空', url: '', configured: false });
  }
  await storage.settings.set('mail_relay_url', url);
  if (token) await storage.settings.set('mail_relay_token', token);
  const gw = await getMailGateway(storage);
  return json({ success: true, message: '邮件网关已保存', url: gw.url, configured: !!gw.token });
}

/**
 * POST /api/admin/settings/mail-gateway/test  用当前配置发一封测试邮件
 * body: { to }
 */
async function testMailGateway({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const to = String(body.to || '').trim().toLowerCase();
  if (!isValidEmail(to)) return error('收件人邮箱格式不正确');
  const storage = getStorage(env);
  const gw = await getMailGateway(storage);
  if (!gw.url) return error('邮件网关未配置', 503);
  try {
    await sendSystemMail(storage, to, '生活面板 · 测试邮件',
      '这是一封来自生活面板的测试邮件，收到说明邮件网关配置正确。');
  } catch (err) {
    return error(err.message || '发送失败', 502);
  }
  return json({ success: true, message: '测试邮件已发送' });
}

// ============ AI 主密钥（超管后台配置，存 app_settings，不用环境变量） ============

/**
 * GET /api/admin/settings/ai-master-key  读取主密钥状态；绝不回显明文，仅回 configured + 指纹前 8 位
 */
async function getAiMasterKeySetting({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const secret = (await storage.settings.get(MASTER_KEY_SETTING)) || '';
  const configured = !!(secret && await loadAiMasterKey(secret));
  const fingerprint = configured ? await aiMasterKeyFingerprint(secret) : '';
  return json({ success: true, configured, fingerprint });
}

/**
 * PUT /api/admin/settings/ai-master-key  保存/更换主密钥
 * body: { secret, confirm? }；secret 留空=不修改；非法 400 不落库；
 * 更换已有值必须 confirm:true，否则 409 不落库（不提供清空接口）。
 */
async function setAiMasterKeySetting({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const secret = body.secret != null ? String(body.secret).trim() : '';
  const storage = getStorage(env);
  const current = (await storage.settings.get(MASTER_KEY_SETTING)) || '';
  const hasCurrent = !!(current && await loadAiMasterKey(current));
  const fingerprint = hasCurrent ? await aiMasterKeyFingerprint(current) : '';
  // 留空=不修改（与邮件网关 token 同口径）
  if (!secret) {
    return json({
      success: true,
      message: hasCurrent ? '未填写新密钥，已保留当前主密钥' : '尚未配置主密钥',
      configured: hasCurrent,
      fingerprint
    });
  }
  // 严格校验：base64 且解码正好 32 字节，非法不落库
  if (!await loadAiMasterKey(secret)) {
    return error('主密钥需为 base64 编码的 32 字节，可用 openssl rand -base64 32 生成');
  }
  // 更换已有值需显式确认
  if (hasCurrent && body.confirm !== true) {
    return error('更换主密钥后，所有用户已保存的 AI Key 将无法解密，需要各自重新录入；确认更换请再次提交', 409);
  }
  await storage.settings.set(MASTER_KEY_SETTING, secret);
  const newFingerprint = await aiMasterKeyFingerprint(secret);
  return json({
    success: true,
    message: hasCurrent
      ? '主密钥已更换；此前已保存 AI Key 的用户需各自重新录入'
      : '主密钥已保存；此前如已有用户保存过 AI Key，需各自重新录入',
    configured: true,
    fingerprint: newFingerprint
  });
}

// ============ 全站公告 ============
// 正文存 app_settings.announcement（markdown，空串=未发布/已下线）；
// announcement_updated_at 存毫秒时间戳字符串，每次发布刷新，前端兼作版本号（关闭过同一条不再弹）。
/**
 * GET /api/announcement  登录态读取当前公告
 * 仅 requireAuth（非超管专属）；未登录与免密公开页无会话拿到 401，前端静默不展示
 */
async function getAnnouncementPublic({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const content = (await storage.settings.get('announcement')) || '';
  const updated_at = (await storage.settings.get('announcement_updated_at')) || '';
  // 已读状态按账号存 KV（annread:<uid> = 最近确认的版本号），跨设备/浏览器同步
  const readVersion = await kvGetAnnRead(env.KV, auth.user_id);
  const read = !!updated_at && readVersion === updated_at;
  return json({ success: true, content, updated_at, read });
}

/**
 * POST /api/announcement/read  当前用户确认已读当前公告
 * 版本以服务端当前公告为准（不采信前端传值，用户只能写自己的已读标记）；当前无公告则 no-op
 */
async function markAnnouncementRead({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const version = (await storage.settings.get('announcement_updated_at')) || '';
  if (version) await kvSetAnnRead(env.KV, auth.user_id, version);
  return json({ success: true });
}

/**
 * GET /api/admin/settings/announcement  超管读取公告正文与发布时间（编辑回填）
 */
async function getAnnouncement({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const content = (await storage.settings.get('announcement')) || '';
  const updated_at = (await storage.settings.get('announcement_updated_at')) || '';
  return json({ success: true, content, updated_at });
}

/**
 * PUT /api/admin/settings/announcement  发布/更新/下线公告
 * body: { content: markdown }  trim 后为空 = 下线（清空两个 key）
 */
async function setAnnouncement({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const content = typeof body.content === 'string' ? body.content : '';
  if (content.length > 5000) return error('公告内容最长 5000 字符');
  const storage = getStorage(env);
  if (content.trim()) {
    const updated_at = String(Date.now());
    await storage.settings.set('announcement', content);
    await storage.settings.set('announcement_updated_at', updated_at);
    // 发布者本人直接标记已读，避免发布后跳转页面被自己的公告弹窗打断
    await kvSetAnnRead(env.KV, auth.user_id, updated_at);
    const deleted = await pruneSettingsFiles(storage, env, auth.user_id, 'announcement', content);
    return json({ success: true, message: '公告已发布', content, updated_at, deleted });
  }
  await storage.settings.set('announcement', '');
  await storage.settings.set('announcement_updated_at', '');
  const deletedOff = await pruneSettingsFiles(storage, env, auth.user_id, 'announcement', '');
  return json({ success: true, message: '公告已下线', content: '', updated_at: '', deleted: deletedOff });
}

/**
 * PUT /api/admin/settings/app-download  保存 APP 下载页 Markdown 内容
 * body: { content: markdown }  trim 后为空 = 未发布（下载页显示空状态）
 */
async function setAppDownload({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const content = typeof body.content === 'string' ? body.content : '';
  if (content.length > 20000) return error('内容最长 20000 字符');
  const storage = getStorage(env);
  const has = !!content.trim();
  const updated_at = has ? String(Date.now()) : '';
  await storage.settings.set('app_download', has ? content : '');
  await storage.settings.set('app_download_updated_at', updated_at);
  const deleted = await pruneSettingsFiles(storage, env, auth.user_id, 'app_download', content);
  return json({ success: true, message: '已保存', content: has ? content : '', updated_at, deleted });
}

export {
  listUsers, getUserDetail, updateUserRole, updateUserStatus,
  createUser, resetPassword, impersonateUser, stopImpersonateUser, updateUserNickname, deleteUser,
  getTimezone, setTimezone, getTodoAttachMaxMb, setTodoAttachMaxMb, getBaseUrl, setBaseUrl,
  getRegisterLimit, setRegisterLimit,
  getMailGatewaySetting, setMailGatewaySetting, testMailGateway,
  getAiMasterKeySetting, setAiMasterKeySetting,
  getAnnouncementPublic, markAnnouncementRead, getAnnouncement, setAnnouncement,
  setAppDownload
};
