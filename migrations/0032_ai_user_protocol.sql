-- 0032: 用户自带模型服务商（BYOK）的协议类型
-- 当前仅 openai_chat（OpenAI Chat Completions）可用；其他协议后续通过适配器注册表接入，老数据回落默认值
ALTER TABLE users ADD COLUMN ai_protocol TEXT NOT NULL DEFAULT 'openai_chat';
