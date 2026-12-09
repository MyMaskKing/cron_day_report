-- 0027: 金额脱敏默认态（账号级偏好）：hidden=进页面默认眼睛隐藏（默认），shown=默认直接显示金额
-- 应用层白名单校验，非法/缺失回退 hidden；带常量默认值，老用户升级后自动默认隐藏，无需数据回填
ALTER TABLE users ADD COLUMN money_mask_default TEXT NOT NULL DEFAULT 'hidden';
