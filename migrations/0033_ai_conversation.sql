-- 0033: AI 助手按登录用户持久化的会话正文
-- 只保存本人会话的 user/assistant 文本，随 auth_uid 隔离；不含供应商 Key、密文或请求凭据
-- 每用户最多保留 200 条，由存储层在插入后裁剪最旧记录
CREATE TABLE IF NOT EXISTS ai_conversation (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  auth_uid   INTEGER NOT NULL,
  role       TEXT NOT NULL,
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_conversation_auth ON ai_conversation(auth_uid, id);
