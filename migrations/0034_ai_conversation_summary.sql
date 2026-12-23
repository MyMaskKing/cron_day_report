-- 0034: AI 长对话的滚动摘要与已压缩消息游标
-- 仅保存模型生成的旧对话摘要和消息 id，不保存供应商 Key、密文或完整 URL
-- auth_uid 与 ai_conversation.auth_uid 一致，随用户删除时由 deleteCascade 清理
CREATE TABLE IF NOT EXISTS ai_conversation_summary (
  auth_uid               INTEGER PRIMARY KEY,
  summary                TEXT NOT NULL DEFAULT '',
  summarized_through_id  INTEGER NOT NULL DEFAULT 0,
  updated_at             TEXT NOT NULL DEFAULT (datetime('now'))
);
