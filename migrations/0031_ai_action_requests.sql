-- 0031: 非待办 AI 写入的通用幂等收据
-- request_key 由操作者与 client_request_id 派生；request_hash 绑定数据上下文、动作和最终正文
-- 不保存 prompt、业务名称、URL、金额或体重等请求正文
CREATE TABLE IF NOT EXISTS ai_action_requests (
  request_key  TEXT PRIMARY KEY,
  auth_uid     INTEGER NOT NULL,
  dc_uid       INTEGER NOT NULL,
  module       TEXT NOT NULL,
  action       TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_action_requests_auth ON ai_action_requests(auth_uid, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_action_requests_dc ON ai_action_requests(dc_uid);

-- 监控 AI 时间窗聚合：按用户与执行时间过滤，不改变旧日志每任务最近 50 条的查询
CREATE INDEX IF NOT EXISTS idx_monitor_logs_user_created ON monitor_logs(user_id, created_at);
