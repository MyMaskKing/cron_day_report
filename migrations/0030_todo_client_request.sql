-- 0030: AI 待办创建的操作者幂等键与规范化请求摘要
-- 任务硬删除后对应行一并消失，因此只承诺任务仍存在期间的重放幂等
ALTER TABLE todos ADD COLUMN client_request_key TEXT;
ALTER TABLE todos ADD COLUMN client_request_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS ux_todos_client_request_key
  ON todos(client_request_key)
  WHERE client_request_key IS NOT NULL;
