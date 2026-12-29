/**
 * AI 能力共享 API（独立于数据共享 share.api.js）
 *
 * 分享者把自己的 AI 能力（Base URL / 模型 / Key，消耗分享者额度）借给其他账号；
 * 成员用 AI 仍操作自己账号的数据，不经过 X-Data-As，也不影响数据共享表。
 * 所有端点要求完整登录（拒绝 impersonation 与免密受限会话）。
 */

import { json } from '../router.js';
import { resolveBaseUrl } from '../config.js';
import { aiError, readJsonBody, optionalText } from '../services/ai-common.service.js';
import {
  withAi,
  requireAiSession,
  missingAiConfig,
  incompleteAiConfigError,
  findSharedAiSource
} from './ai.api.js';
import { genInviteCode } from './share.api.js';

/** 生成不与现存有效分享码冲突的短码（同数据共享 8 位字母表） */
async function uniqueAiShareCode(storage) {
  for (let i = 0; i < 5; i++) {
    const code = genInviteCode();
    const exists = await storage.aiShare.findInviteByCode(code);
    if (!exists) return code;
  }
  return genInviteCode(12);
}

function shareLink(base, code) {
  return `${base}/settings?ai-share=${code}`;
}

/** 创建邀请/添加成员前要求本人已启用 AI 且配置完整 */
async function assertOwnAiShareable(storage, uid) {
  const row = await storage.users.getAiSettings(uid);
  if (!row) throw aiError('AI_NOT_CONFIGURED', 'AI 设置尚不可用', 409);
  if (Number(row.ai_enabled) !== 1) {
    throw aiError('AI_DISABLED', 'AI 尚未启用，请先开启后再分享', 403);
  }
  const missing = missingAiConfig(row);
  if (missing.length) throw incompleteAiConfigError(missing);
  return row;
}

/** GET /api/ai/share  当前用户的 AI 共享面板数据 */
const getAiShare = withAi(async ({ request, env, url }) => {
  const session = await requireAiSession(request, env, null);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  const own = await storage.users.getAiSettings(auth.user_id);
  const inviteRow = await storage.aiShare.findInviteByOwner(auth.user_id);
  let invite = null;
  if (inviteRow && !inviteRow.revoked_at) {
    const base = await resolveBaseUrl(storage, env, url);
    invite = { id: inviteRow.id, code: inviteRow.code, link: shareLink(base, inviteRow.code) };
  }
  const members = (await storage.aiShare.listMembersByOwner(auth.user_id)).map(m => ({
    id: m.id,
    username: m.username,
    nickname: m.nickname || m.username,
    joined_at: m.joined_at
  }));
  const shared = await findSharedAiSource(storage, auth.user_id);
  return json({
    success: true,
    own_enabled: !!(own && Number(own.ai_enabled) === 1),
    invite,
    members,
    shared_by: shared ? { name: shared.ownerName, member_id: shared.memberId } : null
  });
});

/** POST /api/ai/share/invite  创建/刷新我的分享链接（一人一码，已有有效码则换新码） */
const createAiShareInvite = withAi(async ({ request, env, url }) => {
  const session = await requireAiSession(request, env, null);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  await assertOwnAiShareable(storage, auth.user_id);
  const code = await uniqueAiShareCode(storage);
  const id = await storage.aiShare.createInvite(auth.user_id, code);
  const base = await resolveBaseUrl(storage, env, url);
  return json({ success: true, id, code, link: shareLink(base, code) });
});

/** POST /api/ai/share/invite/reset  重置分享码（旧码失效，成员保留） */
const resetAiShareInvite = withAi(async ({ request, env, url }) => {
  const session = await requireAiSession(request, env, null);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  const inv = await storage.aiShare.findInviteByOwner(auth.user_id);
  if (!inv || inv.revoked_at) throw aiError('AI_SHARE_INVITE_NOT_FOUND', '尚未生成分享链接', 404);
  const code = await uniqueAiShareCode(storage);
  await storage.aiShare.resetInviteCode(inv.id, code);
  const base = await resolveBaseUrl(storage, env, url);
  return json({
    success: true,
    id: inv.id,
    code,
    link: shareLink(base, code),
    message: '分享码已重置，旧码立即失效'
  });
});

/** POST /api/ai/share/invite/revoke  撤销分享（旧码失效 + 全部成员移出） */
const revokeAiShareInvite = withAi(async ({ request, env }) => {
  const session = await requireAiSession(request, env, null);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  const inv = await storage.aiShare.findInviteByOwner(auth.user_id);
  if (!inv || inv.revoked_at) throw aiError('AI_SHARE_INVITE_NOT_FOUND', '尚未生成分享链接', 404);
  await storage.aiShare.revokeInvite(inv.id);
  return json({ success: true, message: '分享已撤销，全部成员已移出' });
});

/** POST /api/ai/share/members  { username }  按账号名精确添加成员（幂等） */
const addAiShareMember = withAi(async ({ request, env }) => {
  const session = await requireAiSession(request, env, null);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  const body = await readJsonBody(request);
  const username = optionalText(body.username, 100, '账号名');
  if (!username) throw aiError('AI_INPUT_INVALID', '请输入账号名', 400);
  await assertOwnAiShareable(storage, auth.user_id);
  // 按账号精确匹配：storage.users.findByName 的 SQL 是 WHERE username = ?（username 为 UNIQUE 列）
  const target = await storage.users.findByName(username);
  if (!target) throw aiError('AI_SHARE_USER_NOT_FOUND', '账号不存在', 404);
  if (Number(target.id) === Number(auth.user_id)) {
    throw aiError('AI_INPUT_INVALID', '不能添加自己为共享成员', 400);
  }
  await storage.aiShare.addMember(auth.user_id, target.id);
  const members = await storage.aiShare.listMembersByOwner(auth.user_id);
  const row = members.find(m => Number(m.member_user_id) === Number(target.id));
  return json({
    success: true,
    message: `已添加「${target.nickname || target.username}」`,
    member: row ? {
      id: row.id,
      username: row.username,
      nickname: row.nickname || row.username,
      joined_at: row.joined_at
    } : null
  });
});

/** DELETE /api/ai/share/members/:id  分享者移出成员 / 成员自己退出（按关系归属判定） */
const removeAiShareMember = withAi(async ({ request, env, params }) => {
  const session = await requireAiSession(request, env, null);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  const id = parseInt(params.id, 10);
  const m = Number.isFinite(id) ? await storage.aiShare.findMemberById(id) : null;
  if (!m) throw aiError('AI_SHARE_MEMBER_NOT_FOUND', '共享关系不存在', 404);
  const isOwner = Number(m.owner_user_id) === Number(auth.user_id);
  const isSelf = Number(m.member_user_id) === Number(auth.user_id);
  if (!isOwner && !isSelf) throw aiError('AI_SHARE_FORBIDDEN', '无权操作该共享关系', 403);
  if (!m.revoked_at) await storage.aiShare.removeMember(id);
  return json({ success: true, message: isSelf ? '已退出 AI 共享' : '已移出该成员' });
});

/** POST /api/ai/share/join  { code }  凭码加入（完整登录） */
const joinAiShare = withAi(async ({ request, env }) => {
  const session = await requireAiSession(request, env, null);
  if (session instanceof Response) return session;
  const { auth, storage } = session;
  const body = await readJsonBody(request);
  const code = optionalText(body.code, 64, '共享码');
  if (!code) throw aiError('AI_INPUT_INVALID', '请输入共享码', 400);
  const inv = await storage.aiShare.findInviteByCode(code);
  if (!inv) throw aiError('AI_SHARE_CODE_INVALID', '共享码无效或已失效', 400);
  if (Number(inv.owner_user_id) === Number(auth.user_id)) {
    throw aiError('AI_INPUT_INVALID', '这是你自己的分享码，无需加入', 400);
  }
  await storage.aiShare.addMember(inv.owner_user_id, auth.user_id);
  const owner = await storage.users.findById(inv.owner_user_id);
  const ownerName = owner ? (owner.nickname || owner.username) : '分享者';
  return json({
    success: true,
    message: `已加入「${ownerName}」的 AI 共享`,
    owner_name: ownerName
  });
});

export {
  getAiShare,
  createAiShareInvite,
  resetAiShareInvite,
  revokeAiShareInvite,
  addAiShareMember,
  removeAiShareMember,
  joinAiShare
};
