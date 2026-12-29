-- 0035: AI 能力共享（独立于数据共享）
-- 分享者把自己的 AI 配置借给家人使用；数据仍各归各账号，不经过 X-Data-As
-- 邀请一人一码（owner_user_id 唯一），软撤销可复活；成员对唯一，软撤销可复活
CREATE TABLE IF NOT EXISTS ai_share_invites (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER NOT NULL UNIQUE,
  code          TEXT NOT NULL UNIQUE,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at    TEXT
);
CREATE TABLE IF NOT EXISTS ai_share_members (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id  INTEGER NOT NULL,
  member_user_id INTEGER NOT NULL,
  joined_at      TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at     TEXT,
  UNIQUE(owner_user_id, member_user_id)
);
CREATE INDEX IF NOT EXISTS idx_ai_share_members_member ON ai_share_members(member_user_id);
