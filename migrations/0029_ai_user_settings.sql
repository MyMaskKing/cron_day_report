-- 0029: 用户自带模型服务商（BYOK）设置
-- Key 只保存 AES-GCM 密文与末 4 位提示；ai_enabled 默认关闭，保存 Key 不会自动启用
ALTER TABLE users ADD COLUMN ai_base_url TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN ai_model TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN ai_api_key_cipher TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN ai_api_key_hint TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN ai_enabled INTEGER NOT NULL DEFAULT 0;
