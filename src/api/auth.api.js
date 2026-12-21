/**
 * 认证 API：注册 / 登录 / 登出 / 当前用户 / 初始化超管
 */

import { json, error } from '../router.js';
import { getStorage } from '../storage/adapter.js';
import { hashPassword, verifyPassword, generateToken } from '../auth/password.js';
import { parseOffset } from '../services/time.service.js';
import { nowCN } from '../services/schedule.service.js';
import { resolveBaseUrl } from '../config.js';
import {
  kvSetEmailCode, kvGetEmailCode, kvPutEmailCode, kvDelEmailCode,
  kvSetPwdReset, kvGetPwdReset, kvDelPwdReset,
  kvEmailRateBlocked, kvEmailRateMark,
  kvDeleteSession, kvListUserSessionTokens, kvDeleteUserSession
} from '../storage/kv-store.js';
import {
  getMailGateway, sendSystemMail, isValidEmail, verificationMailText, resetPasswordMailText
} from '../services/mail-gateway.service.js';
import {
  createSession, destroySession, getSession, enforceLoginLimit,
  getTokenFromRequest, buildSessionCookie, buildClearCookie
} from '../auth/session.js';
import { detectDevice, describeDevice, clientIp } from '../auth/device.js';

// 邮箱归一化（校验复用 mail-gateway.service 的 isValidEmail，全站同口径）
function normalizeEmail(s) {
  return String(s == null ? '' : s).trim().toLowerCase();
}
// 6 位数字验证码（对 2^32 取模的极小幅偏可接受）
function genEmailCode() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(buf[0] % 1000000).padStart(6, '0');
}
// 发信限频参数
const CODE_RATE = { cooldownSec: 60, windowSec: 3600, windowMax: 5 };
const RESET_RATE = { cooldownSec: 60, windowSec: 3600, windowMax: 3 };
const CODE_TTL = 600;      // 验证码 10 分钟
const RESET_TOKEN_TTL = 3600; // 重置链接 1 小时
// 登录设备限制模式：multi=不限 / single=仅一台 / three=三端各一台
const LOGIN_LIMITS = ['multi', 'single', 'three'];
// 在线会话分页：默认/上限；cursor 为 base64 编码的有效会话数组偏移量，非法值回第一页
const SESSION_PAGE_DEFAULT = 20;
const SESSION_PAGE_MAX = 50;
function decodeSessionCursor(cursor) {
  if (!cursor) return 0;
  try {
    const n = parseInt(atob(String(cursor)), 10);
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch { return 0; }
}

/**
 * 校验并消费邮箱验证码（通过即删除；错码累计 5 次作废，回写不延长原有效期）
 * @returns {Promise<string|null>} 错误文案；null = 通过
 */
async function consumeEmailCode(env, purpose, email, codeInput) {
  const rec = await kvGetEmailCode(env.KV, purpose, email);
  if (!rec) return '验证码不存在或已过期，请重新获取';
  if ((rec.a || 0) >= 5) {
    await kvDelEmailCode(env.KV, purpose, email);
    return '验证码错误次数过多，请重新获取';
  }
  if (!codeInput || rec.c !== String(codeInput).trim()) {
    rec.a = (rec.a || 0) + 1;
    if (rec.a >= 5) await kvDelEmailCode(env.KV, purpose, email);
    else await kvPutEmailCode(env.KV, purpose, email, rec);
    return '验证码错误';
  }
  await kvDelEmailCode(env.KV, purpose, email);
  return null;
}

/** 校验用户名/密码基本规则 */
function validateCredentials(username, password) {
  if (!username || typeof username !== 'string' || username.length < 3 || username.length > 32) {
    return '用户名需为 3-32 个字符';
  }
  if (!password || typeof password !== 'string' || password.length < 6) {
    return '密码至少 6 位';
  }
  return null;
}

// 界面主题合法值（与前端 data-theme 取值一致）；非法值回退 light
const THEMES = ['light', 'dark', 'eye'];
// 默认首页合法值（手机浏览器 / App 登录落地页）；非法值回退 todo
const DEFAULT_HOMES = ['todo', 'dashboard'];
// 金额脱敏默认态合法值：hidden=进页面默认眼睛隐藏，shown=默认直接显示；非法回退 hidden
const MASK_DEFAULTS = ['hidden', 'shown'];
// 待办标题自然语言日期：chip=原文位置显示可删除胶囊，remove=识别后直接删除日期文字
const TODO_DUE_INPUT_MODES = ['chip', 'remove'];
// 界面背景合法值（与 html data-bg 一致）：空串=默认；命名=渐变；solid-*=纯色；非法值回退空串
const BG_THEMES = ['', 'aurora', 'dawn', 'matcha', 'sea', 'dusk',
  'solid-indigo','solid-steel','solid-teal','solid-green','solid-brown','solid-rose','solid-purple','solid-slate','solid-mint','solid-sky'];
// 每日勉励卡风格：a=极光能量(默认) c=手账打气 h1=战书令 h2=最后通牒；非法值回退 a
const MOTTO_STYLES = ['a', 'c', 'h1', 'h2'];
// 座右铭正文字数口径：去除行内样式标记后按码点计数（与 layout.js 卡片分档、设置页计数同一正则）
function mottoPlainLen(s) {
  return Array.from(String(s).replace(/\*\*|~~|__|\+\+|\[f:y\]|\[\/f\]|~/g, '')).length;
}
// 分设备展示频率白名单（daily=每天一次 every=每次打开 off=不展示）；缺失/非法回退 daily
const MOTTO_FREQS = ['daily', 'every', 'off'];
const MOTTO_DEVICES = ['pc', 'mobile', 'app'];
function normalizeMottoFreq(v) {
  const out = { pc: 'daily', mobile: 'daily', app: 'daily' };
  if (v && typeof v === 'object') {
    for (const d of MOTTO_DEVICES) {
      if (MOTTO_FREQS.includes(v[d])) out[d] = v[d];
    }
  }
  return out;
}
function parseMottoJson(v) {
  if (!v || typeof v !== 'string') return {};
  try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : {}; } catch { return {}; }
}

// 待办视图 id 白名单（顺序即系统默认循环）：card=卡片 accordion=手风琴 flat=速览 tree=完整树 timeline=时间轴
const TODO_VIEW_IDS = ['card', 'accordion', 'flat', 'tree', 'timeline'];
/**
 * 归一化用户视图循环列表：解析 JSON → 白名单过滤、去重保序；非法/空 → []（= 系统默认循环）
 */
function normalizeTodoViewList(raw) {
  let arr = null;
  if (typeof raw === 'string') {
    try { arr = JSON.parse(raw); } catch { arr = null; }
  } else if (Array.isArray(raw)) {
    arr = raw;
  }
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const v of arr) {
    if (TODO_VIEW_IDS.includes(v) && !out.includes(v)) out.push(v);
  }
  return out;
}

// 待办全屏「显示」菜单排序合法值（与前端 todoSortMode 一致）；非法回退 default
const TODO_SORT_MODES = ['default', 'due_asc', 'due_desc'];
// 待办视图与标题输入设置缺省值：沿用历史视图行为，日期词默认显示原位胶囊
const TODO_VIEW_OPTS_DEFAULT = { sort: 'default', hide_done: true, group_by_due: false, timeline_full_axis: false, card_preview: false, timeline_compact: false, due_input_mode: 'chip' };
/**
 * 归一化待办全屏「显示」菜单与标题输入设置：解析 JSON 串/对象 → 七字段白名单校验 + 缺省填充。
 * 非法/空 → 全默认对象（永不返回 null/缺字段）；未知字段剥离。
 */
function normalizeTodoViewOpts(raw) {
  let o = null;
  if (typeof raw === 'string') {
    if (!raw) return { ...TODO_VIEW_OPTS_DEFAULT };
    try { o = JSON.parse(raw); } catch { o = null; }
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    o = raw;
  }
  if (!o || typeof o !== 'object') return { ...TODO_VIEW_OPTS_DEFAULT };
  return {
    sort: TODO_SORT_MODES.includes(o.sort) ? o.sort : 'default',
    hide_done: typeof o.hide_done === 'boolean' ? o.hide_done : true,
    group_by_due: typeof o.group_by_due === 'boolean' ? o.group_by_due : false,
    timeline_full_axis: typeof o.timeline_full_axis === 'boolean' ? o.timeline_full_axis : false,
    // 卡片进度预览/时间轴紧凑模式：opt-in，仅显式 true 才开启，缺省/老数据默认关
    card_preview: o.card_preview === true,
    timeline_compact: o.timeline_compact === true,
    due_input_mode: TODO_DUE_INPUT_MODES.includes(o.due_input_mode) ? o.due_input_mode : 'chip'
  };
}

// 注册人数上限相关 app_settings 键
const SETTING_REG_LIMIT = 'register_limit';
const SETTING_REG_LIMIT_MSG = 'register_limit_msg';
// 达到上限时的默认提示（markdown），超管未自定义时使用
const DEFAULT_REG_LIMIT_MSG = '**注册人数已满**\n\n本站已达到注册人数上限，暂时无法注册新账号。\n如需开通，请联系管理员。';

/**
 * 读取注册人数上限配置
 * @param {Object} storage - 存储适配器
 * @returns {Promise<{limit:number, msg:string}>} limit 为 0 表示不限制；msg 为 markdown 提示词
 */
async function readRegisterLimit(storage) {
  const raw = await storage.settings.get(SETTING_REG_LIMIT);
  const n = parseInt(raw, 10);
  const limit = (!isNaN(n) && n > 0) ? Math.floor(n) : 0;
  const custom = (await storage.settings.get(SETTING_REG_LIMIT_MSG)) || '';
  return { limit, msg: custom.trim() ? custom : DEFAULT_REG_LIMIT_MSG };
}

/**
 * POST /api/auth/register  注册普通用户
 * body: { username, password, nickname?, email?, emailCode? }
 * 邮箱可选；填了邮箱必须带同邮箱的 register 验证码
 */
async function register({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const { username, password } = body;
  const nickname = (body.nickname || '').trim() || username;
  const invalid = validateCredentials(username, password);
  if (invalid) return error(invalid);

  // 邮箱可选：非空必须格式合法且携带验证码
  const email = normalizeEmail(body.email);
  if (email) {
    if (!isValidEmail(email)) return error('邮箱格式不正确');
    if (!body.emailCode) return error('请填写邮箱验证码');
  }

  const storage = getStorage(env);

  // 注册人数上限：limit>0 且现存用户数已达上限则拒绝（msg 为 markdown 提示词）
  const { limit, msg } = await readRegisterLimit(storage);
  if (limit > 0) {
    const count = await storage.users.count();
    if (count >= limit) {
      return json({ success: false, limited: true, message: '注册人数已满', msg }, 403);
    }
  }

  const existing = await storage.users.findByName(username);
  if (existing) return error('用户名已存在');

  // 邮箱：占用预检 + 验证码消费（验码放在各类预检之后，避免无谓作废验证码）
  let emailToStore = null;
  if (email) {
    const emailOwner = await storage.users.findByEmail(email);
    if (emailOwner) return error('该邮箱已被注册');
    const codeErr = await consumeEmailCode(env, 'register', email, body.emailCode);
    if (codeErr) return error(codeErr);
    emailToStore = email;
  }

  const password_hash = await hashPassword(password);
  let id;
  try {
    id = await storage.users.create({ username, password_hash, role: 'user', nickname, email: emailToStore });
  } catch (err) {
    // 并发兜底：用户名/邮箱唯一索引冲突
    if (/UNIQUE constraint failed/i.test(String(err && err.message))) {
      return error('用户名或邮箱已存在');
    }
    throw err;
  }
  // 新用户首次注册注入 1 组引导示例待办，帮助 30 秒内体验打卡与核心功能（可随时勾选/删除）
  try {
    const tz = parseOffset(await storage.settings.get('tz_offset'));
    const todayStr = nowCN(Date.now(), tz).dateStr;
    const rootId = await storage.todo.create(id, {
      parent_id: null,
      title: '欢迎使用生活清单！3 步开启体验',
      child_due: 1,
      created_by: id
    });
    const steps = [
      '① 点我前面的圆圈打卡，体验完成动效',
      '② 去「通知渠道」绑定邮箱或企业微信',
      '③ 在「基金 / 体重 / 资产」里记下第一笔数据'
    ];
    for (const s of steps) {
      await storage.todo.create(id, {
        parent_id: rootId,
        title: s,
        due_date: todayStr,
        created_by: id
      });
    }
  } catch (_) {}
  return json({ success: true, message: '注册成功', user: { id, username, role: 'user' } });
}

/**
 * POST /api/auth/login  登录（用户名或邮箱 + 密码）
 * body: { username, password }
 */
async function login({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const { username, password } = body;
  if (!username || !password) return error('请输入用户名和密码');

  const storage = getStorage(env);
  // 先按用户名查；未命中且输入形如邮箱时再按邮箱查
  const nameOrEmail = String(username).trim();
  let user = await storage.users.findByName(nameOrEmail);
  if (!user) {
    const email = normalizeEmail(nameOrEmail);
    if (isValidEmail(email)) user = await storage.users.findByEmail(email);
  }
  if (!user) return error('用户名或密码错误', 401);
  if (user.status === 'disabled') return error('账号已被禁用', 403);

  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) return error('用户名或密码错误', 401);

  // 登录限制：按用户模式先清旧会话（single=全清 / three=同端顶替），再建新会话
  const device = detectDevice(request);
  await enforceLoginLimit(env, user, device);
  const token = await createSession(env, user, {}, {
    device,
    device_label: describeDevice(request, device),
    ip: clientIp(request)
  });
  // 记录最后登录时间 (UTC now); 用于超管用户管理页展示
  await storage.users.updateLastLogin(user.id);
  const defaultHome = DEFAULT_HOMES.includes(user.default_home) ? user.default_home : 'todo';
  return json(
    { success: true, message: '登录成功', user: {
      id: user.id, username: user.username, role: user.role, default_home: defaultHome
    } },
    200,
    { 'Set-Cookie': buildSessionCookie(token, request) }
  );
}

/**
 * POST /api/auth/logout  登出
 */
async function logout({ request, env }) {
  const token = getTokenFromRequest(request);
  await destroySession(env, token);
  return json({ success: true, message: '已登出' }, 200, { 'Set-Cookie': buildClearCookie(request) });
}

/**
 * GET /api/auth/me  当前登录用户
 */
async function me({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const storage = getStorage(env);
  const u = await storage.users.findById(session.user_id);
  const nickname = (u && u.nickname) || session.nickname || session.username;
  return json({
    success: true,
    user: { id: session.user_id, username: session.username, nickname, role: session.role }
  });
}

/**
 * GET /api/auth/profile  当前用户资料
 */
async function getProfile({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const storage = getStorage(env);
  const u = await storage.users.findById(session.user_id);
  if (!u) return error('用户不存在', 404);
  return json({ success: true, profile: {
    username: u.username,
    nickname: u.nickname || u.username,
    email: u.email || null,
    restrict_quicklogin: u.restrict_quicklogin != null ? u.restrict_quicklogin : 1,
    show_quicklogin_btn: u.show_quicklogin_btn != null ? u.show_quicklogin_btn : 1,
    theme: THEMES.includes(u.theme) ? u.theme : 'light',
    todo_bg_theme: BG_THEMES.includes(u.todo_bg_theme) ? u.todo_bg_theme : '',
    todo_auto_parent: u.todo_auto_parent === 0 ? 0 : 1,
    todo_view_list: normalizeTodoViewList(u.todo_view_list),
    // NULL=从未入库：前端据此把本机旧缓存选择首次上云，不用全默认冲掉老用户习惯
    todo_view_opts: u.todo_view_opts == null ? null : normalizeTodoViewOpts(u.todo_view_opts),
    default_home: DEFAULT_HOMES.includes(u.default_home) ? u.default_home : 'todo',
    money_mask_default: MASK_DEFAULTS.includes(u.money_mask_default) ? u.money_mask_default : 'hidden',
    login_limit: LOGIN_LIMITS.includes(u.login_limit) ? u.login_limit : 'multi',
    motto: u.motto || '',
    motto_style: MOTTO_STYLES.includes(u.motto_style) ? u.motto_style : 'a',
    motto_freq: normalizeMottoFreq(parseMottoJson(u.motto_freq))
  } });
}

/**
 * PUT /api/auth/theme  保存自己的界面主题  body: { theme: 'light'|'dark'|'eye' }
 */
async function updateTheme({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const theme = body.theme;
  if (!THEMES.includes(theme)) return error('主题值非法', 400);
  const storage = getStorage(env);
  await storage.users.updateTheme(session.user_id, theme);
  return json({ success: true, message: '主题已保存' });
}

/**
 * PUT /api/auth/bg  保存自己的界面背景  body: { bg: ''|'aurora'|'dawn'|'matcha'|'sea'|'dusk' }
 */
async function updateBg({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const bg = body.bg || '';
  if (!BG_THEMES.includes(bg)) return error('背景值非法', 400);
  const storage = getStorage(env);
  await storage.users.updateBgTheme(session.user_id, bg);
  return json({ success: true, message: '背景已应用' });
}

/**
 * PUT /api/auth/profile  修改昵称  body: { nickname }
 */
async function updateProfile({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const nickname = (body.nickname || '').trim();
  if (!nickname || nickname.length > 32) return error('昵称需为 1-32 个字符');
  const storage = getStorage(env);
  await storage.users.updateNickname(session.user_id, nickname);
  // 本人成员（is_self）名跟随账号昵称；没有则静默跳过
  await storage.weight.renameSelfMember(session.user_id, nickname);
  return json({ success: true, message: '昵称已更新' });
}

/**
 * PUT /api/auth/password  修改自己的密码  body: { oldPassword, newPassword }
 */
async function changePassword({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const { oldPassword, newPassword } = body;
  if (!newPassword || newPassword.length < 6) return error('新密码至少 6 位');

  const storage = getStorage(env);
  const u = await storage.users.findById(session.user_id);
  if (!u) return error('用户不存在', 404);
  const ok = await verifyPassword(oldPassword || '', u.password_hash);
  if (!ok) return error('原密码错误', 401);

  const password_hash = await hashPassword(newPassword);
  await storage.users.updatePassword(session.user_id, password_hash);
  return json({ success: true, message: '密码已修改' });
}

/**
 * POST /api/auth/reset-password  免登录凭原密码修改密码（登录页入口）
 * body: { username, oldPassword, newPassword }；不签发会话，成功后回登录页
 */
async function selfChangePassword({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const { username, oldPassword, newPassword } = body;
  if (!username || !oldPassword || !newPassword) return error('请填写完整信息');
  if (newPassword.length < 6) return error('新密码至少 6 位');

  const storage = getStorage(env);
  const u = await storage.users.findByName(String(username).trim());
  const ok = u ? await verifyPassword(oldPassword || '', u.password_hash) : false;
  // 用户不存在与原密码错误统一文案，避免枚举用户名
  if (!u || !ok) return error('用户名或原密码错误', 401);

  const password_hash = await hashPassword(newPassword);
  await storage.users.updatePassword(u.id, password_hash);
  return json({ success: true, message: '密码已修改' });
}

/**
 * POST /api/auth/email-code  发送邮箱验证码
 * body: { email, purpose: 'register' | 'bind' }
 * register 为公开接口（要求邮箱未被注册）；bind 需登录（要求邮箱未被他人占用）
 */
async function sendEmailCode({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const purpose = body.purpose === 'bind' ? 'bind' : 'register';
  const email = normalizeEmail(body.email);
  if (!isValidEmail(email)) return error('邮箱格式不正确');

  const storage = getStorage(env);

  if (purpose === 'bind') {
    const session = await getSession(env, getTokenFromRequest(request));
    if (!session) return error('未登录', 401);
    const owner = await storage.users.findByEmail(email);
    if (owner && owner.id !== session.user_id) return error('该邮箱已被其他账号使用');
  } else {
    const existing = await storage.users.findByEmail(email);
    if (existing) return error('该邮箱已被注册');
  }

  if (await kvEmailRateBlocked(env.KV, purpose, email, CODE_RATE)) {
    return error('验证码请求过于频繁，请 60 秒后再试（每小时最多 5 封）');
  }

  const code = genEmailCode();
  await kvSetEmailCode(env.KV, purpose, email, code, CODE_TTL);
  try {
    await sendSystemMail(
      storage, email,
      '生活面板 · 邮箱验证码',
      verificationMailText(code, purpose === 'bind' ? '绑定/换绑邮箱' : '注册账号')
    );
  } catch (err) {
    // 发信失败：销毁验证码且不记限频，用户可立即重试
    await kvDelEmailCode(env.KV, purpose, email);
    if (err.message === '邮件服务未配置') return error('邮件服务未配置，暂无法使用邮箱功能', 503);
    return error(err.message || '验证码发送失败', 502);
  }
  await kvEmailRateMark(env.KV, purpose, email, CODE_RATE);
  return json({ success: true, message: '验证码已发送，10 分钟内有效' });
}

/**
 * PUT /api/auth/email  登录后绑定/换绑邮箱（需 bind 验证码）
 * body: { email, code }
 */
async function bindEmail({ request, env }) {
  const session = await getSession(env, getTokenFromRequest(request));
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  if (!isValidEmail(email)) return error('邮箱格式不正确');
  if (!body.code) return error('请填写邮箱验证码');

  const storage = getStorage(env);
  const owner = await storage.users.findByEmail(email);
  if (owner && owner.id !== session.user_id) return error('该邮箱已被其他账号使用');
  const codeErr = await consumeEmailCode(env, 'bind', email, body.code);
  if (codeErr) return error(codeErr);
  try {
    await storage.users.updateEmail(session.user_id, email);
  } catch (err) {
    if (/UNIQUE constraint failed/i.test(String(err && err.message))) {
      return error('该邮箱已被其他账号使用');
    }
    throw err;
  }
  return json({ success: true, message: '邮箱已绑定', email });
}

/**
 * POST /api/auth/forgot-password  申请重置密码邮件
 * body: { email }
 * 防枚举：无论邮箱是否存在都返回统一文案，仅已注册邮箱才真正发信
 */
async function forgotPassword({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  if (!isValidEmail(email)) return error('邮箱格式不正确');

  const storage = getStorage(env);
  const uniformMsg = '若该邮箱已注册，重置密码邮件将发送至该邮箱';
  const u = await storage.users.findByEmail(email);
  if (u) {
    const gw = await getMailGateway(storage);
    if (!gw.url) return error('邮件服务未配置，暂无法找回密码', 503);
    if (await kvEmailRateBlocked(env.KV, 'reset', email, RESET_RATE)) {
      return error('重置请求过于频繁，请 60 秒后再试（每小时最多 3 次）');
    }
    const resetToken = generateToken();
    await kvSetPwdReset(env.KV, resetToken, { uid: u.id, email }, RESET_TOKEN_TTL);
    const reqUrl = new URL(request.url);
    const base = await resolveBaseUrl(storage, env, reqUrl) || reqUrl.origin;
    const link = `${base}/reset-password?token=${encodeURIComponent(resetToken)}`;
    try {
      await sendSystemMail(storage, email, '生活面板 · 重置密码', resetPasswordMailText(u.username, link));
    } catch (err) {
      await kvDelPwdReset(env.KV, resetToken);
      if (err.message === '邮件服务未配置') return error('邮件服务未配置，暂无法找回密码', 503);
      return error(err.message || '重置邮件发送失败', 502);
    }
    await kvEmailRateMark(env.KV, 'reset', email, RESET_RATE);
  }
  return json({ success: true, message: uniformMsg });
}

/**
 * GET /api/auth/reset-token?token=  校验重置链接是否有效（重置页加载时调用）
 */
async function resetTokenStatus({ request, env }) {
  const token = String(new URL(request.url).searchParams.get('token') || '');
  const rec = token ? await kvGetPwdReset(env.KV, token) : null;
  return json({ success: true, valid: !!rec });
}

/**
 * POST /api/auth/password-reset  凭一次性重置 token 设置新密码（不签发会话）
 * body: { token, newPassword }
 */
async function passwordReset({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const { token, newPassword } = body;
  if (!token) return error('重置链接无效或已过期');
  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) return error('新密码至少 6 位');

  const rec = await kvGetPwdReset(env.KV, String(token));
  if (!rec) return error('重置链接无效或已过期');

  const storage = getStorage(env);
  const u = await storage.users.findById(rec.uid);
  if (!u) return error('账号不存在', 404);

  const password_hash = await hashPassword(newPassword);
  await storage.users.updatePassword(u.id, password_hash);
  await kvDelPwdReset(env.KV, String(token));
  return json({ success: true, message: '密码已重置，请用新密码登录' });
}

/**
 * GET /api/auth/setup-status  查询是否需要初始化超管（供 /setup 页面判断）
 * 判断依据是"是否已存在超管"，而非是否有任何用户
 * 返回 { needSetup: bool, tokenRequired: bool }
 */
async function setupStatus({ env }) {
  const storage = getStorage(env);
  const adminCount = await storage.users.countAdmins();
  return json({
    success: true,
    needSetup: adminCount === 0,
    tokenRequired: !!env.ADMIN_BOOTSTRAP_TOKEN
  });
}

/**
 * GET /api/auth/register-status  公开接口：注册是否已达人数上限
 * 供登录/注册页在未登录状态下查询，limited 时展示满员提示词（markdown）并禁用注册
 */
async function registerStatus({ env }) {
  const storage = getStorage(env);
  const { limit, msg } = await readRegisterLimit(storage);
  let limited = false;
  if (limit > 0) {
    const count = await storage.users.count();
    limited = count >= limit;
  }
  return json({ success: true, limited, limit, msg });
}

/**
 * POST /api/auth/bootstrap  初始化超管（仅当系统尚无超管时可用）
 * body: { username, password, token }
 * 若配置了 env.ADMIN_BOOTSTRAP_TOKEN 则校验 token；未配置则仅凭"系统无超管"即可创建。
 * 若用户名已存在（如已注册的普通用户），则将其提升为超管。
 */
async function bootstrap({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const { username, password, token } = body;

  // 令牌可选：仅在配置了 secret 时才强制校验
  if (env.ADMIN_BOOTSTRAP_TOKEN && token !== env.ADMIN_BOOTSTRAP_TOKEN) {
    return error('初始化令牌错误', 403);
  }

  const storage = getStorage(env);
  const adminCount = await storage.users.countAdmins();
  if (adminCount > 0) return error('系统已存在超管，无法重复初始化', 409);

  const invalid = validateCredentials(username, password);
  if (invalid) return error(invalid);

  // 用户名已存在：提升为超管（沿用原密码）；否则新建超管
  const existing = await storage.users.findByName(username);
  if (existing) {
    await storage.users.updateRole(existing.id, 'admin');
    return json({ success: true, message: '已将现有用户提升为超管（请用原注册密码登录）', user: { id: existing.id, username, role: 'admin' } });
  }
  const password_hash = await hashPassword(password);
  const id = await storage.users.create({ username, password_hash, role: 'admin' });
  return json({ success: true, message: '超管初始化成功', user: { id, username, role: 'admin' } });
}

// 免密快速登录/免密页偏好解析共用的 kind 白名单
const QUICK_LOGIN_KINDS = ['fund', 'weight', 'asset', 'todo', 'weight-report', 'asset-report', 'fund-report', 'todo-report'];

/**
 * 按免密 token 反查链接主人用户 ID（谁的链接就归谁）
 * kind ∈ fund | weight | asset | todo | weight-report | asset-report | fund-report | todo-report
 * @returns {Promise<number|null>} 无效 token 返回 null；非法 kind 也返回 null（调用方自行判 400）
 */
async function resolvePublicOwnerId(storage, kind, token) {
  if (kind === 'fund') {
    const f = await storage.fund.findByShareToken(token);
    return f ? f.user_id : null;
  }
  if (kind === 'weight') {
    const m = await storage.weight.findMemberByShareToken(token);
    return m ? m.user_id : null;
  }
  if (kind === 'asset') {
    const w = await storage.asset.findWalletByShareToken(token);
    return w ? w.user_id : null;
  }
  if (kind === 'todo') {
    const t = await storage.todo.findByShareToken(token);
    return t ? t.user_id : null;
  }
  if (kind === 'weight-report' || kind === 'asset-report' || kind === 'fund-report' || kind === 'todo-report') {
    const row = await storage.push.findByReportToken(token);
    return row ? row.user_id : null;
  }
  return null;
}

/**
 * POST /api/public/quick-login/:kind/:token  免密页快速登录
 * 按免密 token 定位其所属用户并签发正式会话（谁的链接就登入谁的账号）
 * kind ∈ fund | weight | asset | todo | weight-report | asset-report | fund-report | todo-report
 */
async function quickLoginByToken({ request, env, params }) {
  const storage = getStorage(env);
  const { kind, token } = params;
  if (!QUICK_LOGIN_KINDS.includes(kind)) return error('登录类型非法', 400);
  const userId = await resolvePublicOwnerId(storage, kind, token);
  if (userId == null) return error('链接无效或已失效', 404);

  const user = await storage.users.findById(userId);
  if (!user) return error('用户不存在', 404);
  if (user.status === 'disabled') return error('账号已被禁用', 403);

  const REDIRECT = {
    fund: '/fund', weight: '/weight', asset: '/asset', todo: '/todo',
    'weight-report': '/weight', 'asset-report': '/asset', 'fund-report': '/fund', 'todo-report': '/todo'
  };
  // kind 归一到模块，用于受限会话仅放行对应模块页
  const MODULE_OF = {
    fund: 'fund', 'fund-report': 'fund',
    weight: 'weight', 'weight-report': 'weight',
    asset: 'asset', 'asset-report': 'asset',
    todo: 'todo', 'todo-report': 'todo'
  };
  // 该用户开启限制则会话仅能访问对应模块页；关闭则为完整会话
  const extra = user.restrict_quicklogin ? { quicklogin_module: MODULE_OF[kind] } : {};
  // 免密快速登录同样签发正式会话，受同一登录限制策略约束
  const device = detectDevice(request);
  await enforceLoginLimit(env, user, device);
  const sessionToken = await createSession(env, user, extra, {
    device,
    device_label: describeDevice(request, device),
    ip: clientIp(request)
  });
  // 免密链接换正式会话也算一次登录; 用户管理页可据此定位活跃度
  await storage.users.updateLastLogin(user.id);
  return json(
    { success: true, redirect: REDIRECT[kind] || '/dashboard' },
    200,
    { 'Set-Cookie': buildSessionCookie(sessionToken, request) }
  );
}

/**
 * PUT /api/auth/todo-auto-parent  设置待办偏好：子任务全部完成后是否自动完成父任务  body: { enabled }
 */
async function updateTodoAutoParent({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const storage = getStorage(env);
  await storage.users.updateTodoAutoParent(session.user_id, body.enabled ? 1 : 0);
  return json({ success: true, message: '设置已保存' });
}

/**
 * GET /api/auth/sessions  当前账号在线会话列表
 * 仅返回 usession 索引内且未过期的会话；超管 impersonate 复用 token 不写索引，不会出现
 */
async function listSessions({ request, env, url }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const storage = getStorage(env);
  const u = await storage.users.findById(session.user_id);
  const mode = u && LOGIN_LIMITS.includes(u.login_limit) ? u.login_limit : 'multi';
  // 分页参数：limit 越界回退默认并封顶；cursor 解码失败回第一页
  let limit = parseInt(url.searchParams.get('limit'), 10);
  if (!Number.isInteger(limit) || limit < 1) limit = SESSION_PAGE_DEFAULT;
  limit = Math.min(limit, SESSION_PAGE_MAX);
  const offset = decodeSessionCursor(url.searchParams.get('cursor'));
  const tokens = await kvListUserSessionTokens(env.KV, session.user_id);
  // 并发读取会话详情（N 次 KV get 并行，避免串行等待）
  const settled = await Promise.all(tokens.map(async (t) => ({ t, s: await getSession(env, t) })));
  const sessions = [];
  for (const { t, s } of settled) {
    if (!s) {
      // 过期/已踢的残留索引：展示过滤并 best-effort 清理，失败静默（TTL 兜底自愈）
      try { await kvDeleteUserSession(env.KV, session.user_id, t); } catch { /* 忽略 */ }
      continue;
    }
    sessions.push({
      token: t,
      device: s.device || 'pc',
      device_label: s.device_label || '未知设备',
      ip: s.ip || '',
      login_at: s.login_at || 0,
      current: t === token
    });
  }
  // 稳定全序：login_at 倒序，同秒以 token 字典序兜底，保证翻页不重复/不遗漏
  sessions.sort((a, b) =>
    (b.login_at - a.login_at) || (a.token < b.token ? -1 : a.token > b.token ? 1 : 0));
  // 对过滤后的有效会话内存切片（残留清理仍面向全量索引，不受分页影响）
  const total = sessions.length;
  const start = Math.min(offset, total);
  const page = sessions.slice(start, start + limit);
  const nextOffset = start + page.length;
  const has_more = nextOffset < total;
  return json({
    success: true, mode, total, has_more,
    next_cursor: has_more ? btoa(String(nextOffset)) : null,
    sessions: page
  });
}

/**
 * DELETE /api/auth/sessions/:token  踢出指定会话
 * 目标必须在本用户会话索引内（防越权）；当前会话请走 /api/auth/logout
 */
async function kickSession({ request, env, params }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const target = params.token;
  if (!target) return error('参数错误', 400);
  if (target === token) return error('当前设备请使用退出登录', 400);
  const tokens = await kvListUserSessionTokens(env.KV, session.user_id);
  if (!tokens.includes(target)) return error('会话不存在或已失效', 404);
  await kvDeleteSession(env.KV, target);
  await kvDeleteUserSession(env.KV, session.user_id, target);
  return json({ success: true, message: '已踢出该设备' });
}

/**
 * PUT /api/auth/login-limit  登录设备限制模式  body: { mode: 'multi'|'single'|'three' }
 * 只影响此后的新登录，不回溯清理存量会话
 */
async function updateLoginLimit({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  if (!LOGIN_LIMITS.includes(body.mode)) return error('登录限制模式非法', 400);
  const storage = getStorage(env);
  await storage.users.updateLoginLimit(session.user_id, body.mode);
  return json({ success: true, message: '设置已保存' });
}

/**
 * PUT /api/auth/todo-view-list  保存自定义待办视图循环  body: { list: string[] }
 * 空数组/非法 → 存 null（恢复系统三循环）；返回归一化列表
 */
async function updateTodoViewList({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const list = normalizeTodoViewList(body.list);
  const storage = getStorage(env);
  await storage.users.updateTodoViewList(session.user_id, list.length ? JSON.stringify(list) : null);
  return json({ success: true, message: '设置已保存', list });
}

/**
 * PUT /api/auth/todo-view-opts  保存待办全屏「显示」菜单设置（整包）
 * body: { sort?, hide_done?, group_by_due?, timeline_full_axis?, card_preview?, timeline_compact?, due_input_mode? }；返回归一化后的完整对象
 */
async function updateTodoViewOpts({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const opts = normalizeTodoViewOpts(body);
  const storage = getStorage(env);
  // 旧页面整包提交时可能没有 due_input_mode：保留账号已存选择，避免被默认 chip 覆盖
  if (!body || body.due_input_mode === undefined) {
    const u = await storage.users.findById(session.user_id);
    if (u) opts.due_input_mode = normalizeTodoViewOpts(u.todo_view_opts).due_input_mode;
  }
  await storage.users.updateTodoViewOpts(session.user_id, JSON.stringify(opts));
  return json({ success: true, message: '设置已保存', opts });
}

/**
 * PUT /api/auth/todo-due-input-mode  保存待办标题日期词的展示模式  body: { mode: 'chip'|'remove' }
 * 复用 todo_view_opts JSON，读出完整对象后只改这一个字段，避免覆盖其他视图偏好。
 */
async function updateTodoDueInputMode({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  if (!body || !TODO_DUE_INPUT_MODES.includes(body.mode)) return error('日期输入模式非法', 400);
  const storage = getStorage(env);
  const u = await storage.users.findById(session.user_id);
  const opts = normalizeTodoViewOpts(u ? u.todo_view_opts : null);
  opts.due_input_mode = body.mode;
  await storage.users.updateTodoViewOpts(session.user_id, JSON.stringify(opts));
  return json({ success: true, message: '设置已保存', mode: body.mode });
}

/**
 * PUT /api/auth/motto  保存自己的每日勉励卡  body: { motto, style, freq? }
 * motto 去空白后正文 0-80 字（空=清空，不再弹卡）；style 白名单见 MOTTO_STYLES；
 * freq 可选 {pc,mobile,app} ∈ daily|every|off，缺省/非法回退 daily
 */
async function updateMotto({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const motto = typeof body.motto === 'string' ? body.motto.trim() : '';
  // 80 字限的是正文（不含样式标记）；500 是含标记原始串的防滥用硬上限
  if (mottoPlainLen(motto) > 80) return error('座右铭最多 80 个字（加粗、字体等样式标记不计入字数）', 400);
  if (motto.length > 500) return error('座右铭内容过长', 400);
  const style = MOTTO_STYLES.includes(body.style) ? body.style : 'a';
  const freq = normalizeMottoFreq(body.freq);
  const storage = getStorage(env);
  await storage.users.updateMotto(session.user_id, motto, style, JSON.stringify(freq));
  return json({ success: true, message: '座右铭已保存' });
}

/**
 * POST /api/auth/motto-seen  上报今日勉励卡已读（关闭弹卡时调用） body: { device: pc|mobile|app }
 * 已读按设备独立记录；app 设备类型以 X-App-Shell 头为权威（该数据无安全意义，仅纠正自报）。
 * 日期由服务端按全局 tz_offset 计算；失败静默（次日还会再弹）
 */
async function markMottoSeen({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  let device = MOTTO_DEVICES.includes(body.device) ? body.device : null;
  const isApp = request.headers.get('X-App-Shell') === '1';
  if (isApp) device = 'app';
  else if (!device) device = 'pc';
  const storage = getStorage(env);
  const tzOffset = parseOffset(await storage.settings.get('tz_offset'));
  const today = nowCN(Date.now(), tzOffset).dateStr;
  // 读改写 motto_seen JSON（保留其他设备的已读日期）
  const u = await storage.users.findById(session.user_id);
  const seen = parseMottoJson(u && u.motto_seen);
  seen[device] = today;
  await storage.users.updateMottoSeen(session.user_id, JSON.stringify(seen));
  return json({ success: true, device, date: today });
}

/**
 * PUT /api/auth/default-home  保存默认首页（手机浏览器 / App）  body: { home: 'todo'|'dashboard' }
 */
async function updateDefaultHome({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const home = body.home;
  if (!DEFAULT_HOMES.includes(home)) return error('首页值非法', 400);
  const storage = getStorage(env);
  await storage.users.updateDefaultHome(session.user_id, home);
  return json({ success: true, message: '默认首页已保存' });
}

/**
 * PUT /api/auth/money-mask  保存金额脱敏默认态  body: { mode: 'hidden'|'shown' }
 * 只决定进入页面时的初始显隐；页面内点眼睛的临时切换仍由前端按模块独立控制
 */
async function updateMoneyMask({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  if (!MASK_DEFAULTS.includes(body.mode)) return error('金额脱敏设置非法', 400);
  const storage = getStorage(env);
  await storage.users.updateMoneyMaskDefault(session.user_id, body.mode);
  return json({ success: true, message: '金额隐私设置已保存' });
}

/**
 * PUT /api/auth/quicklogin-restrict  设置免密登录访问限制  body: { enabled }
 */
async function updateQuickloginRestrict({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const storage = getStorage(env);
  await storage.users.updateQuickloginRestrict(session.user_id, body.enabled ? 1 : 0);
  return json({ success: true, message: '设置已保存' });
}

/**
 * PUT /api/auth/quicklogin-button  设置免密页「用本人账号登录」按钮显隐  body: { enabled }
 */
async function updateShowQuickloginButton({ request, env }) {
  const token = getTokenFromRequest(request);
  const session = await getSession(env, token);
  if (!session) return error('未登录', 401);
  const body = await request.json().catch(() => ({}));
  const storage = getStorage(env);
  await storage.users.updateShowQuickloginBtn(session.user_id, body.enabled ? 1 : 0);
  return json({ success: true, message: '设置已保存' });
}

export {
  register, login, logout, me, bootstrap, setupStatus, registerStatus,
  getProfile, updateProfile, changePassword, selfChangePassword, quickLoginByToken, resolvePublicOwnerId,
  sendEmailCode, bindEmail, forgotPassword, resetTokenStatus, passwordReset,
  updateQuickloginRestrict, updateShowQuickloginButton,
  updateTheme, updateBg, updateTodoAutoParent, updateTodoViewList, updateTodoViewOpts, updateTodoDueInputMode, updateMotto, markMottoSeen,
  updateDefaultHome, updateMoneyMask,
  listSessions, kickSession, updateLoginLimit
};
// 免密页服务端直出主人偏好复用：背景合法值与视图循环归一化（勿在页面层另造字面量）
export { BG_THEMES, normalizeTodoViewList };
