-- 0026: 用户登录设备限制模式
-- multi=不限制（默认，行为同历史）；single=仅允许一台设备在线，新登录踢掉全部旧会话；
-- three=PC/手机浏览器/安卓 App 各最多一个，同端顶替、异端共存。枚举由 api 层校验。
ALTER TABLE users ADD COLUMN login_limit TEXT NOT NULL DEFAULT 'multi';
