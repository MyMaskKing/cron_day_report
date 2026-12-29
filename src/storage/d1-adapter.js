/**
 * D1 (SQLite) 存储适配器
 * 实现 adapter.js 中定义的接口契约
 */

import { shiftDate } from '../services/todo.service.js';

// 备份范围 = 库中全部用户业务表，仅排除：
//  1) SQLite 内部表（sqlite_ 前缀，如 AUTOINCREMENT 产生的 sqlite_sequence）；
//  2) Cloudflare D1 内部表（_cf_ 前缀虚拟表如 _cf_KV，SELECT 被 D1 授权层禁止；d1_ 前缀内部表）；
//  3) 运行日志表（表名以 log/logs 结尾，如 monitor_logs / push_log，数据可自动重建）。
// KV 登录会话不在 D1，不导出。导入时按外键依赖拓扑排序：正序插入、反序清空，保外键关系；
// 并在每个导入事务开头 PRAGMA defer_foreign_keys=on（D1 官方导入建议），把外键检查推迟到
// 事务提交——D1 逐语句强制外键，"全删再逐行插"的中间态会违约，提交时数据已一致即通过。
// D1 单次 batch 语句数稳妥上限：分块提交（块内事务），DELETE 全排在最前不破坏先后
const BACKUP_CHUNK = 200;
// 合法 SQL 标识符：字母/下划线开头，仅含字母数字下划线（备份文件表名校验，防注入）
const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

// AI 持久会话：每用户最多保留 200 条，单条正文最多 8000 字符（超出截断保留头部）
const AI_CONVERSATION_KEEP = 200;
const AI_CONVERSATION_CONTENT_MAX = 8000;
const AI_CONVERSATION_SUMMARY_MAX = 4000;
const AI_CONVERSATION_ROLES = new Set(['user', 'assistant']);

// AI 通用行级守卫的唯一表/列白名单。调用方只能选 kind 和 expectedColumns 子集，
// 表名、属主列、可比较列与可写列均不能由模型或请求体指定。
const AI_ROW_CONFIGS = {
  fund: {
    table: 'funds', owner: 'user_id',
    columns: ['code', 'name', 'shares', 'cost_nav', 'archived'],
    writable: ['name', 'shares', 'cost_nav', 'archived']
  },
  monitor: {
    table: 'monitor_tasks', owner: 'user_id',
    columns: ['name', 'url', 'return_type', 'channel_id', 'enabled', 'standalone'],
    writable: ['name', 'url', 'return_type', 'channel_id', 'enabled', 'standalone']
  },
  weight_member: {
    table: 'weight_members', owner: 'user_id',
    columns: ['name', 'disabled', 'archived'],
    writable: ['name', 'disabled', 'archived']
  },
  weight_record: {
    table: 'weight_records', owner: 'user_id',
    columns: ['member_id', 'weight', 'record_date', 'note'],
    writable: ['weight', 'record_date', 'note']
  },
  wallet: {
    table: 'wallets', owner: 'user_id',
    columns: ['type', 'name', 'owner_name', 'archived'],
    writable: ['type', 'name', 'owner_name', 'archived']
  },
  wallet_record: {
    table: 'wallet_records', owner: 'user_id',
    columns: ['wallet_id', 'month', 'balance', 'principal', 'profit'],
    writable: ['month', 'balance', 'principal', 'profit']
  },
  todo: {
    table: 'todos', owner: 'user_id',
    columns: ['parent_id', 'title', 'priority', 'due_date', 'category', 'note', 'done', 'child_due', 'recurrence'],
    writable: ['title', 'priority', 'due_date', 'category', 'note', 'done', 'done_at', 'done_by']
  },
  user_strategy: {
    table: 'users', owner: 'id',
    columns: ['investment_strategy'],
    writable: ['investment_strategy']
  }
};

// 表名以 log 或 logs 结尾即视为运行日志表（push_log / monitor_logs）
function isLogTable(name) {
  return /logs?$/i.test(name);
}

/**
 * 列出库中所有用户表（sqlite_master 建表顺序），排除 SQLite/D1 内部表，可选排除日志表
 * @param {Object} db - D1 / docker shim 数据库绑定
 * @param {boolean} [excludeLogs=true] - 是否同时排除日志表
 * @returns {Promise<string[]>}
 */
async function listUserTables(db, excludeLogs = true) {
  const { results } = await db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table'"
  ).all();
  // 前缀过滤放 JS 层用 startsWith 精确匹配：SQL LIKE 的下划线是通配符，易误伤。
  // sqlite_/d1_/_cf_ 三类内部表前缀与 D1 官方列举用户表的过滤口径保持一致。
  return (results || [])
    .map(r => r.name)
    .filter(n => IDENT_RE.test(n)
      && !n.startsWith('sqlite_')   // SQLite 内部表（sqlite_sequence 等）
      && !n.startsWith('d1_')       // Cloudflare D1 内部表
      && !n.startsWith('_cf_')      // Cloudflare D1 内部虚拟表（_cf_KV，访问被禁止）
      && (!excludeLogs || !isLogTable(n)));
}

/**
 * @param {Object} env - Worker 环境，需含 env.DB (D1 binding)
 * @returns {Object} 适配器实例
 */
function createD1Adapter(env) {
  const db = env.DB;
  if (!db) throw new Error('D1 数据库未绑定 (env.DB)');

  // 组队孤立成员清理：非本人创建的队里，与队内所有成员都没有好友边即自动退队。
  // 内层同表必须起别名 x，裸 weight_team_members.team_id 才能正确解析到外层 DELETE 行。
  const PRUNE_TEAM_SQL = `
    DELETE FROM weight_team_members
     WHERE user_id = ?
       AND team_id NOT IN (SELECT id FROM weight_teams WHERE owner_user_id = ?)
       AND NOT EXISTS (
         SELECT 1 FROM weight_friends f
          WHERE (f.user_a = ? AND f.user_b IN
                   (SELECT x.user_id FROM weight_team_members x WHERE x.team_id = weight_team_members.team_id))
             OR (f.user_b = ? AND f.user_a IN
                   (SELECT x.user_id FROM weight_team_members x WHERE x.team_id = weight_team_members.team_id))
       )`;

  return {
    // ==================== 用户 ====================
    users: {
      async findByName(username) {
        return await db.prepare('SELECT * FROM users WHERE username = ?').bind(username).first();
      },
      async findByEmail(email) {
        return await db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
      },
      async findById(id) {
        return await db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
      },
      // email 为 null = 不绑定邮箱；非空邮箱在 api 层已完成验证码校验且归一化为小写
      async create({ username, password_hash, role = 'user', nickname = null, email = null }) {
        const res = await db.prepare(
          'INSERT INTO users (username, password_hash, role, nickname, email) VALUES (?, ?, ?, ?, ?)'
        ).bind(username, password_hash, role, nickname || username, email).run();
        return res.meta.last_row_id;
      },
      async list() {
        const { results } = await db.prepare(
          'SELECT id, username, nickname, email, role, status, created_at, last_login_at, last_public_at FROM users ORDER BY id'
        ).all();
        return results || [];
      },
      // 换绑邮箱（api 层已完成新邮箱验证码校验与占用检查）
      async updateEmail(id, email) {
        await db.prepare('UPDATE users SET email = ? WHERE id = ?').bind(email, id).run();
      },
      async updateLastLogin(id) {
        await db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(id).run();
      },
      async updateLastPublic(id) {
        await db.prepare("UPDATE users SET last_public_at = datetime('now') WHERE id = ?").bind(id).run();
      },
      async updateNickname(id, nickname) {
        await db.prepare('UPDATE users SET nickname = ? WHERE id = ?').bind(nickname, id).run();
      },
      async updateRole(id, role) {
        await db.prepare('UPDATE users SET role = ? WHERE id = ?').bind(role, id).run();
      },
      async updateStatus(id, status) {
        await db.prepare('UPDATE users SET status = ? WHERE id = ?').bind(status, id).run();
      },
      async updatePassword(id, passwordHash) {
        await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(passwordHash, id).run();
      },
      async updateWeightUnit(id, unit) {
        await db.prepare('UPDATE users SET weight_unit = ? WHERE id = ?').bind(unit, id).run();
      },
      async updateTheme(id, theme) {
        await db.prepare('UPDATE users SET theme = ? WHERE id = ?').bind(theme, id).run();
      },
      async updateBgTheme(id, bgTheme) {
        await db.prepare('UPDATE users SET todo_bg_theme = ? WHERE id = ?').bind(bgTheme, id).run();
      },
      async updateQuickloginRestrict(id, v) {
        await db.prepare('UPDATE users SET restrict_quicklogin = ? WHERE id = ?').bind(v ? 1 : 0, id).run();
      },
      async updateShowQuickloginBtn(id, v) {
        await db.prepare('UPDATE users SET show_quicklogin_btn = ? WHERE id = ?').bind(v ? 1 : 0, id).run();
      },
      async updateTodoAutoParent(id, v) {
        await db.prepare('UPDATE users SET todo_auto_parent = ? WHERE id = ?').bind(v ? 1 : 0, id).run();
      },
      // 登录设备限制模式：mode ∈ multi|single|three，枚举由 api 层校验
      async updateLoginLimit(id, mode) {
        await db.prepare('UPDATE users SET login_limit = ? WHERE id = ?').bind(mode, id).run();
      },
      // 待办自定义视图循环: listJson 为 JSON 数组串，null = 系统三循环
      async updateTodoViewList(id, listJson) {
        await db.prepare('UPDATE users SET todo_view_list = ? WHERE id = ?').bind(listJson, id).run();
      },
      // 待办全屏「显示」菜单设置: optsJson 为归一化 JSON 对象串，null = 全默认
      async updateTodoViewOpts(id, optsJson) {
        await db.prepare('UPDATE users SET todo_view_opts = ? WHERE id = ?').bind(optsJson, id).run();
      },
      // 默认首页: home ∈ todo|dashboard，由 api 层校验后传入
      async updateDefaultHome(id, home) {
        await db.prepare('UPDATE users SET default_home = ? WHERE id = ?').bind(home, id).run();
      },
      // 金额脱敏默认态: mode ∈ hidden|shown，枚举由 api 层校验
      async updateMoneyMaskDefault(id, mode) {
        await db.prepare('UPDATE users SET money_mask_default = ? WHERE id = ?').bind(mode, id).run();
      },
      // AI BYOK：读取六列（含协议类型）；API 层不得把 cipher 回传前端
      async getAiSettings(id) {
        return await db.prepare(
          'SELECT ai_base_url, ai_model, ai_api_key_cipher, ai_api_key_hint, ai_enabled, ai_protocol FROM users WHERE id = ?'
        ).bind(id).first();
      },
      // 一次 UPDATE 保存 base/model，可选同次替换 Key；配置不完整时同步关闭总开关
      // protocol 为 undefined 时不改协议列（老客户端未传），否则写入已校验的协议值
      async saveAiSettings(id, { baseUrl, model, protocol = undefined, cipher = null, hint = null, replaceKey = false }) {
        const protocolSql = protocol === undefined ? '' : ', ai_protocol = ?';
        const protocolParams = protocol === undefined ? [] : [protocol];
        if (replaceKey) {
          await db.prepare(`UPDATE users
             SET ai_base_url = ?, ai_model = ?, ai_api_key_cipher = ?, ai_api_key_hint = ?${protocolSql},
                 ai_enabled = CASE WHEN ? <> '' AND ? <> '' THEN ai_enabled ELSE 0 END
           WHERE id = ?`)
            .bind(baseUrl, model, cipher, hint, ...protocolParams, baseUrl, model, id).run();
        } else {
          await db.prepare(`UPDATE users
             SET ai_base_url = ?, ai_model = ?${protocolSql},
                 ai_enabled = CASE WHEN ? <> '' AND ? <> '' AND ai_api_key_cipher <> '' THEN ai_enabled ELSE 0 END
           WHERE id = ?`)
            .bind(baseUrl, model, ...protocolParams, baseUrl, model, id).run();
        }
      },
      async updateAiBase(id, baseUrl, model) {
        await this.saveAiSettings(id, { baseUrl, model });
      },
      async updateAiKey(id, cipher, hint) {
        await db.prepare('UPDATE users SET ai_api_key_cipher = ?, ai_api_key_hint = ? WHERE id = ?')
          .bind(cipher, hint, id).run();
      },
      async clearAiKey(id) {
        await db.prepare("UPDATE users SET ai_api_key_cipher = '', ai_api_key_hint = '', ai_enabled = 0 WHERE id = ?")
          .bind(id).run();
      },
      async setAiEnabled(id, enabled) {
        await db.prepare('UPDATE users SET ai_enabled = ? WHERE id = ?').bind(enabled ? 1 : 0, id).run();
      },
      // 每日勉励卡：motto 为空串即清空（不弹）；style/freqJson 由 api 层校验后传入
      async updateMotto(id, motto, style, freqJson) {
        await db.prepare('UPDATE users SET motto = ?, motto_style = ?, motto_freq = ? WHERE id = ?')
          .bind(motto, style, freqJson, id).run();
      },
      // 记录分设备已读日期 JSON（{"pc":"YYYY-MM-DD",...}，由 api 层读改写）
      async updateMottoSeen(id, seenJson) {
        await db.prepare('UPDATE users SET motto_seen = ? WHERE id = ?').bind(seenJson, id).run();
      },
      // 注册名额口径：只计启用用户，禁用用户不占名额（当前无删除功能）
      async count() {
        const row = await db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'active'").first();
        return row ? row.c : 0;
      },
      async countAdmins() {
        const row = await db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'").first();
        return row ? row.c : 0;
      },
      // 删除用户全部业务数据（单 batch 事务，FK 开启严格子表先于父表）。
      // 文件本体由 api 层先删 R2/磁盘；本方法只处理 DB 行。调用前已做防自杀/最后超管校验。
      async deleteCascade(uid) {
        // 全部语句 bind(uid)；IN 子查询避免预查 id；一次 batch 单事务
        const stmts = [
          // AI 写请求收据：操作者或数据主人任一被删都清理，先于 users 父行
          db.prepare('DELETE FROM ai_action_requests WHERE auth_uid = ? OR dc_uid = ?').bind(uid, uid),
          // AI 持久会话：只按登录用户归属，删除账号时一并清除正文与滚动摘要
          db.prepare('DELETE FROM ai_conversation WHERE auth_uid = ?').bind(uid),
          db.prepare('DELETE FROM ai_conversation_summary WHERE auth_uid = ?').bind(uid),
          // 监控
          db.prepare('DELETE FROM monitor_logs WHERE user_id = ?').bind(uid),
          db.prepare('DELETE FROM monitor_tasks WHERE user_id = ?').bind(uid),
          // 通知渠道
          db.prepare('DELETE FROM notify_channels WHERE user_id = ?').bind(uid),
          // 基金
          db.prepare('DELETE FROM fund_archive_events WHERE user_id = ?').bind(uid),
          db.prepare('DELETE FROM fund_profit_daily WHERE user_id = ?').bind(uid),
          db.prepare('DELETE FROM fund_report_config WHERE user_id = ?').bind(uid),
          db.prepare('DELETE FROM funds WHERE user_id = ?').bind(uid),
          // 体重：记录先于成员；引用/好友关系双向摘除
          db.prepare('DELETE FROM weight_records WHERE member_id IN (SELECT id FROM weight_members WHERE user_id = ?)').bind(uid),
          db.prepare('DELETE FROM weight_member_shares WHERE user_id = ? OR member_id IN (SELECT id FROM weight_members WHERE user_id = ?)').bind(uid, uid),
          db.prepare('DELETE FROM weight_friends WHERE user_a = ? OR user_b = ?').bind(uid, uid),
          db.prepare('DELETE FROM weight_friend_invites WHERE owner_user_id = ?').bind(uid),
          // 组队：先摘我在各队的成员行，再解散我创建的队（含其他队员的成员行），最后删队（子表先于父表）
          db.prepare('DELETE FROM weight_team_members WHERE user_id = ?').bind(uid),
          db.prepare('DELETE FROM weight_team_members WHERE team_id IN (SELECT id FROM weight_teams WHERE owner_user_id = ?)').bind(uid),
          db.prepare('DELETE FROM weight_teams WHERE owner_user_id = ?').bind(uid),
          db.prepare('DELETE FROM weight_members WHERE user_id = ?').bind(uid),
          // 资产
          db.prepare('DELETE FROM wallet_records WHERE wallet_id IN (SELECT id FROM wallets WHERE user_id = ?)').bind(uid),
          db.prepare('DELETE FROM wallets WHERE user_id = ?').bind(uid),
          db.prepare('DELETE FROM asset_goals WHERE user_id = ?').bind(uid),
          db.prepare('DELETE FROM asset_analyses WHERE user_id = ?').bind(uid),
          // 推送配置与历史
          db.prepare('DELETE FROM push_config WHERE user_id = ?').bind(uid),
          db.prepare('DELETE FROM push_log WHERE user_id = ?').bind(uid),
          // 待办共享分类：成员关系（他加入的 + 他分类下的成员）先于分类
          db.prepare('DELETE FROM todo_shared_cat_members WHERE user_id = ? OR cat_id IN (SELECT id FROM todo_shared_cats WHERE owner_user_id = ?)').bind(uid, uid),
          db.prepare('DELETE FROM todo_shared_cats WHERE owner_user_id = ?').bind(uid),
          // 待办任务（含其共享分类下全部任务）
          db.prepare('DELETE FROM todos WHERE user_id = ?').bind(uid),
          // 文件：自己拥有的删行；作为别人文件的上传者仅置空（uploader_uid 无 FK）
          db.prepare('UPDATE files SET uploader_uid = NULL WHERE uploader_uid = ?').bind(uid),
          db.prepare('DELETE FROM files WHERE owner_uid = ?').bind(uid),
          // 家庭模块共享：他作为 guest 的关系 + 他邀请下的全部成员关系，再删邀请
          db.prepare('DELETE FROM share_members WHERE guest_user_id = ? OR owner_user_id = ?').bind(uid, uid),
          db.prepare('DELETE FROM share_invites WHERE owner_user_id = ?').bind(uid),
          // AI 能力共享：他作为成员的关系 + 他作为分享者的成员关系与邀请，再删邀请
          db.prepare('DELETE FROM ai_share_members WHERE member_user_id = ? OR owner_user_id = ?').bind(uid, uid),
          db.prepare('DELETE FROM ai_share_invites WHERE owner_user_id = ?').bind(uid),
          // 用户最后删
          db.prepare('DELETE FROM users WHERE id = ?').bind(uid)
        ];
        await db.batch(stmts);
      },
      async getInvestmentStrategy(userId) {
        const row = await db.prepare('SELECT investment_strategy FROM users WHERE id = ?').bind(userId).first();
        return row ? row.investment_strategy : null;
      },
      async setInvestmentStrategy(userId, content) {
        await db.prepare('UPDATE users SET investment_strategy = ? WHERE id = ?').bind(content, userId).run();
      },
      // 全部非空投资策略正文（附件自动清理的全局引用保护用）
      async allStrategyContents() {
        const q = await db.prepare(
          "SELECT investment_strategy AS content FROM users WHERE investment_strategy IS NOT NULL AND investment_strategy <> ''"
        ).all();
        return q.results || [];
      }
    },

    // ==================== 通知渠道 ====================
    notify: {
      async listByUser(userId) {
        const { results } = await db.prepare(
          'SELECT * FROM notify_channels WHERE user_id = ? ORDER BY id'
        ).bind(userId).all();
        return results || [];
      },
      async findById(id) {
        return await db.prepare('SELECT * FROM notify_channels WHERE id = ?').bind(id).first();
      },
      async create(userId, c) {
        const res = await db.prepare(
          `INSERT INTO notify_channels (user_id, name, type, url, method, headers_json, body_template, enabled)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          userId, c.name, c.type || 'wechat', c.url, c.method || 'POST',
          c.headers_json || null, c.body_template || null, c.enabled === false ? 0 : 1
        ).run();
        return res.meta.last_row_id;
      },
      async update(id, userId, c) {
        await db.prepare(
          `UPDATE notify_channels SET name=?, type=?, url=?, method=?, headers_json=?, body_template=?, enabled=?
           WHERE id=? AND user_id=?`
        ).bind(
          c.name, c.type, c.url, c.method || 'POST',
          c.headers_json || null, c.body_template || null, c.enabled ? 1 : 0, id, userId
        ).run();
      },
      async remove(id, userId) {
        await db.prepare('DELETE FROM notify_channels WHERE id=? AND user_id=?').bind(id, userId).run();
      }
    },

    // ==================== 监控任务 ====================
    monitor: {
      async listByUser(userId) {
        const { results } = await db.prepare(
          'SELECT * FROM monitor_tasks WHERE user_id = ? ORDER BY id'
        ).bind(userId).all();
        return results || [];
      },
      async listEnabledAll() {
        const { results } = await db.prepare(
          'SELECT * FROM monitor_tasks WHERE enabled = 1 ORDER BY user_id, id'
        ).all();
        return results || [];
      },
      async findById(id) {
        return await db.prepare('SELECT * FROM monitor_tasks WHERE id = ?').bind(id).first();
      },
      async countByUrl(userId, url) {
        const row = await db.prepare(
          'SELECT COUNT(*) AS c FROM monitor_tasks WHERE user_id = ? AND url = ?'
        ).bind(userId, url).first();
        return row ? Number(row.c) : 0;
      },
      // AI 新建重复 URL 守卫：收据与业务 INSERT 共用同一谓词和参数。
      aiCreateUrlGuard(userId, url) {
        return {
          sql: 'NOT EXISTS (SELECT 1 FROM monitor_tasks WHERE user_id = ? AND url = ?)',
          params: [userId, url]
        };
      },
      buildAiCreateStatement(userId, t, guard = null) {
        const where = guard && guard.sql ? ` WHERE ${guard.sql}` : '';
        return db.prepare(
          `INSERT INTO monitor_tasks (user_id, name, url, return_type, channel_id, enabled, standalone)
           SELECT ?, ?, ?, ?, ?, ?, 0${where}`
        ).bind(
          userId, t.name, t.url, t.return_type || 'text', t.channel_id || null,
          t.enabled ? 1 : 0,
          ...(guard && guard.params ? guard.params : [])
        );
      },
      async create(userId, t) {
        const res = await db.prepare(
          `INSERT INTO monitor_tasks (user_id, name, url, return_type, channel_id, enabled, standalone)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          userId, t.name, t.url, t.return_type || 'text',
          t.channel_id || null, t.enabled === false ? 0 : 1, t.standalone ? 1 : 0
        ).run();
        return res.meta.last_row_id;
      },
      async update(id, userId, t) {
        await db.prepare(
          `UPDATE monitor_tasks SET name=?, url=?, return_type=?, channel_id=?, enabled=?, standalone=?
           WHERE id=? AND user_id=?`
        ).bind(
          t.name, t.url, t.return_type || 'text', t.channel_id || null,
          t.enabled ? 1 : 0, t.standalone ? 1 : 0, id, userId
        ).run();
      },
      async remove(id, userId) {
        await db.prepare('DELETE FROM monitor_tasks WHERE id=? AND user_id=?').bind(id, userId).run();
      },
      async addLog(log) {
        await db.prepare(
          `INSERT INTO monitor_logs (task_id, user_id, success, status, status_text, response_time, response_size)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          log.task_id, log.user_id, log.success ? 1 : 0, String(log.status || ''),
          log.status_text || '', log.response_time || 0, log.response_size || 0
        ).run();
      },
      async listLogs(taskId, limit = 50) {
        const { results } = await db.prepare(
          'SELECT * FROM monitor_logs WHERE task_id = ? ORDER BY id DESC LIMIT ?'
        ).bind(taskId, limit).all();
        return results || [];
      },
      // AI 时间窗聚合：只读取执行统计所需列，JOIN 当前任务以排除已删除任务的孤立日志。
      // 0031 的 idx_monitor_logs_user_created 支撑 user_id + created_at 范围过滤。
      async aiStats(userId, sinceUtc, taskId = null) {
        const taskFilter = taskId === null || taskId === undefined ? '' : ' AND l.task_id = ?';
        const params = [userId, sinceUtc];
        if (taskFilter) params.push(taskId);
        const { results } = await db.prepare(
          `WITH scoped AS (
             SELECT l.id, l.task_id, l.success, l.status, l.response_time, l.created_at
             FROM monitor_logs l
             JOIN monitor_tasks t ON t.id = l.task_id AND t.user_id = l.user_id
             WHERE l.user_id = ? AND l.created_at >= ?${taskFilter}
           ), ranked AS (
             SELECT *, ROW_NUMBER() OVER (
               PARTITION BY task_id ORDER BY created_at DESC, id DESC
             ) AS rn
             FROM scoped
           )
           SELECT task_id,
             COUNT(*) AS run_count,
             SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) AS success_count,
             SUM(CASE WHEN success = 1 THEN 0 ELSE 1 END) AS failure_count,
             AVG(CASE WHEN success = 1 AND response_time IS NOT NULL THEN response_time END) AS avg_response_ms,
             MAX(CASE WHEN success = 1 AND response_time IS NOT NULL THEN response_time END) AS max_response_ms,
             SUM(CASE WHEN success = 1 AND response_time IS NOT NULL THEN 1 ELSE 0 END) AS timed_success_count,
             COALESCE(SUM(CASE WHEN success = 1 AND response_time IS NOT NULL
               THEN response_time ELSE 0 END), 0) AS response_time_sum,
             MAX(created_at) AS last_run_at,
             MAX(CASE WHEN rn = 1 THEN status END) AS last_status
           FROM ranked
           GROUP BY task_id`
        ).bind(...params).all();
        return results || [];
      }
    },

    // ==================== 基金 ====================
    fund: {
      async listByUser(userId) {
        const { results } = await db.prepare(
          'SELECT * FROM funds WHERE user_id = ? ORDER BY id'
        ).bind(userId).all();
        return results || [];
      },
      async listAllCodes() {
        const { results } = await db.prepare('SELECT DISTINCT code FROM funds').all();
        return (results || []).map(r => r.code);
      },
      async listUserIdsWithFunds() {
        const { results } = await db.prepare('SELECT DISTINCT user_id FROM funds').all();
        return (results || []).map(r => r.user_id);
      },
      async findById(id) {
        return await db.prepare('SELECT * FROM funds WHERE id = ?').bind(id).first();
      },
      async countByCode(userId, code) {
        const row = await db.prepare(
          'SELECT COUNT(*) AS c FROM funds WHERE user_id = ? AND code = ?'
        ).bind(userId, code).first();
        return row ? Number(row.c) : 0;
      },
      // AI 新建重复 code 守卫：收据与业务 INSERT 共用同一谓词和参数。
      aiCreateCodeGuard(userId, code) {
        return {
          sql: 'NOT EXISTS (SELECT 1 FROM funds WHERE user_id = ? AND code = ?)',
          params: [userId, code]
        };
      },
      buildAiCreateStatement(userId, f, guard = null) {
        const where = guard && guard.sql ? ` WHERE ${guard.sql}` : '';
        return db.prepare(
          `INSERT INTO funds (user_id, code, name, shares, cost_nav)
           SELECT ?, ?, ?, ?, ?${where}`
        ).bind(
          userId, f.code, f.name || '', f.shares, f.cost_nav,
          ...(guard && guard.params ? guard.params : [])
        );
      },
      // expected 旧值、归属和未封存同时约束收据与加仓 UPDATE。
      aiBuyGuard(id, userId, expected) {
        const where = 'id = ? AND user_id = ? AND archived = 0 AND shares = ? AND cost_nav = ?';
        const params = [id, userId, expected.shares, expected.cost_nav];
        return {
          sql: where,
          receiptSql: `EXISTS (SELECT 1 FROM funds WHERE ${where})`,
          params
        };
      },
      buildAiBuyStatement(id, shares, costNav, guard) {
        return db.prepare(
          `UPDATE funds SET shares = ?, cost_nav = ? WHERE ${guard.sql}`
        ).bind(shares, costNav, ...guard.params);
      },
      async create(userId, f) {
        const res = await db.prepare(
          'INSERT INTO funds (user_id, code, name, shares, cost_nav) VALUES (?, ?, ?, ?, ?)'
        ).bind(userId, f.code, f.name || '', f.shares || 0, f.cost_nav || 0).run();
        return res.meta.last_row_id;
      },
      async update(id, userId, f) {
        await db.prepare(
          'UPDATE funds SET code=?, name=?, shares=?, cost_nav=?, archived=? WHERE id=? AND user_id=?'
        ).bind(f.code, f.name || '', f.shares || 0, f.cost_nav || 0, f.archived ? 1 : 0, id, userId).run();
      },
      async remove(id, userId) {
        await db.prepare('DELETE FROM funds WHERE id=? AND user_id=?').bind(id, userId).run();
      },
      async findByShareToken(token) {
        return await db.prepare('SELECT * FROM funds WHERE share_token = ?').bind(token).first();
      },
      async setShareToken(id, token) {
        await db.prepare('UPDATE funds SET share_token=? WHERE id=?').bind(token, id).run();
      },
      async clearShareTokens(userId) {
        await db.prepare('UPDATE funds SET share_token=NULL WHERE user_id=?').bind(userId).run();
      },
      async updateHolding(id, shares, costNav) {
        await db.prepare('UPDATE funds SET shares=?, cost_nav=? WHERE id=?').bind(shares, costNav, id).run();
      },
      async upsertNav(code, nav) {
        await db.prepare(
          `INSERT INTO fund_nav_cache (code, nav, gsz, nav_date, updated_at)
           VALUES (?, ?, ?, ?, datetime('now'))
           ON CONFLICT(code) DO UPDATE SET nav=excluded.nav, gsz=excluded.gsz,
             nav_date=excluded.nav_date, updated_at=datetime('now')`
        ).bind(code, nav.nav || 0, nav.gsz || 0, nav.navDate || '').run();
      },
      async getNav(code) {
        return await db.prepare('SELECT * FROM fund_nav_cache WHERE code = ?').bind(code).first();
      },
      async upsertProfitDaily(userId, date, t) {
        await db.prepare(
          `INSERT INTO fund_profit_daily (user_id, record_date, cost, value, profit, created_at)
           VALUES (?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(user_id, record_date) DO UPDATE SET cost=excluded.cost,
             value=excluded.value, profit=excluded.profit, created_at=datetime('now')`
        ).bind(userId, date, t.cost || 0, t.value || 0, t.profit || 0).run();
      },
      async listProfitDaily(userId) {
        const { results } = await db.prepare(
          'SELECT record_date, cost, value, profit FROM fund_profit_daily WHERE user_id=? ORDER BY record_date'
        ).bind(userId).all();
        return results || [];
      },
      async getLatestTwoProfit(userId) {
        const { results } = await db.prepare(
          'SELECT record_date, profit FROM fund_profit_daily WHERE user_id=? ORDER BY record_date DESC LIMIT 2'
        ).bind(userId).all();
        return results || [];
      },
      // 同基金同一天只保留最后一次翻转（0018 唯一索引）：当天误封存又解封时后者覆盖前者
      async addArchiveEvent(userId, e) {
        await db.prepare(
          `INSERT INTO fund_archive_events (user_id, fund_id, fund_name, action, event_date)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id, fund_id, event_date) DO UPDATE
             SET action=excluded.action, fund_name=excluded.fund_name`
        ).bind(userId, e.fundId, e.fundName || '', e.action, e.date).run();
      },
      async listArchiveEvents(userId) {
        const { results } = await db.prepare(
          'SELECT event_date, fund_name, action FROM fund_archive_events WHERE user_id=? ORDER BY event_date, id'
        ).bind(userId).all();
        return results || [];
      },
      // AI 只需要窗口内是否发生封存口径切换，不读取/外发事件中的基金名。
      async hasArchiveEventsInRange(userId, startDate, endDate) {
        const row = await db.prepare(
          `SELECT 1 AS hit FROM fund_archive_events
           WHERE user_id = ? AND event_date >= ? AND event_date <= ? LIMIT 1`
        ).bind(userId, startDate, endDate).first();
        return !!row;
      },
      async getReportConfig(userId) {
        return await db.prepare('SELECT * FROM fund_report_config WHERE user_id = ?').bind(userId).first();
      },
      async setReportConfig(userId, cfg) {
        await db.prepare(
          `INSERT INTO fund_report_config (user_id, channel_id, format, enabled)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET channel_id=excluded.channel_id,
             format=excluded.format, enabled=excluded.enabled`
        ).bind(userId, cfg.channel_id || null, cfg.format || 'text', cfg.enabled ? 1 : 0).run();
      },
      async listReportEnabled() {
        const { results } = await db.prepare(
          'SELECT * FROM fund_report_config WHERE enabled = 1'
        ).all();
        return results || [];
      }
    },

    // ==================== 体重 ====================
    weight: {
      // 可访问成员 = 自己拥有的(user_id=me) ∪ 共享给自己的(weight_member_shares)
      // 共享来的行附 shared=1，自己拥有的 shared=0
      async listMembers(userId) {
        // archived=1(软删)的成员不返回; 按 sort_order 排序(新建自动递增), 同级按 id
        const { results } = await db.prepare(
          `SELECT m.*, 0 AS shared FROM weight_members m WHERE m.user_id = ? AND m.archived = 0
           UNION
           SELECT m.*, 1 AS shared FROM weight_members m
             JOIN weight_member_shares s ON s.member_id = m.id
             WHERE s.user_id = ? AND m.archived = 0
           ORDER BY sort_order, id`
        ).bind(userId, userId).all();
        return results || [];
      },
      // 该成员是否属于或共享给该用户
      async canAccessMember(userId, memberId) {
        const row = await db.prepare(
          `SELECT 1 AS ok FROM weight_members WHERE id = ? AND user_id = ?
           UNION
           SELECT 1 AS ok FROM weight_member_shares WHERE member_id = ? AND user_id = ?
           LIMIT 1`
        ).bind(memberId, userId, memberId, userId).first();
        return !!row;
      },
      // 登记引用（幂等）
      async shareMember(memberId, userId) {
        await db.prepare(
          'INSERT OR IGNORE INTO weight_member_shares (member_id, user_id) VALUES (?, ?)'
        ).bind(memberId, userId).run();
      },
      // 解除某用户对某成员的引用（不影响属主与数据）
      async unshareMember(memberId, userId) {
        await db.prepare(
          'DELETE FROM weight_member_shares WHERE member_id = ? AND user_id = ?'
        ).bind(memberId, userId).run();
      },
      async findMember(id) {
        return await db.prepare('SELECT * FROM weight_members WHERE id = ?').bind(id).first();
      },
      async createMember(userId, name, isSelf = false) {
        // sort_order 取该用户名下成员最大值 +1, 新成员排最后
        // friend_visible 一律默认 0；is_self 仅自动补建的本人成员为 1（手动新建都是家人）
        const res = await db.prepare(
          'INSERT INTO weight_members (user_id, name, sort_order, is_self) ' +
          'VALUES (?, ?, COALESCE((SELECT MAX(sort_order) FROM weight_members WHERE user_id = ?), -1) + 1, ?)'
        ).bind(userId, name, userId, isSelf ? 1 : 0).run();
        return res.meta.last_row_id;
      },
      // 账号昵称变更时同步本人成员名（没有本人成员则静默跳过，不顺带建成员）
      async renameSelfMember(userId, name) {
        await db.prepare(
          'UPDATE weight_members SET name=? WHERE user_id=? AND is_self=1 AND archived=0'
        ).bind(name, userId).run();
      },
      // 成员对好友可见开关（仅属主）
      async setMemberFriendVisible(id, userId, visible) {
        await db.prepare('UPDATE weight_members SET friend_visible=? WHERE id=? AND user_id=?')
          .bind(visible ? 1 : 0, id, userId).run();
      },
      // 成为好友时确保该用户有一个对好友可见的成员：优先本人成员(is_self)，
      // 本人缺失时兜底最早的启用成员；已手动开放过任意成员则尊重原选择不动
      async ensureSelfMemberVisible(userId) {
        await db.prepare(
          `UPDATE weight_members SET friend_visible = 1
            WHERE user_id = ? AND archived = 0 AND disabled = 0 AND friend_visible = 0
              AND id = COALESCE(
                (SELECT id FROM weight_members
                  WHERE user_id = ? AND is_self = 1 AND archived = 0 AND disabled = 0 LIMIT 1),
                (SELECT MIN(id) FROM weight_members
                  WHERE user_id = ? AND archived = 0 AND disabled = 0))
              AND NOT EXISTS (SELECT 1 FROM weight_members
                               WHERE user_id = ? AND archived = 0 AND friend_visible = 1)`
        ).bind(userId, userId, userId, userId).run();
      },
      async updateMember(id, userId, name) {
        await db.prepare('UPDATE weight_members SET name=? WHERE id=? AND user_id=?').bind(name, id, userId).run();
      },
      // 禁用/启用（仅属主）：停用后曲线/录入/日报隐藏，数据保留
      async setMemberDisabled(id, userId, disabled) {
        await db.prepare('UPDATE weight_members SET disabled=? WHERE id=? AND user_id=?')
          .bind(disabled ? 1 : 0, id, userId).run();
      },
      // 软删（归档）：成员从界面消失但体重记录保留；共享引用保留，恢复后仍在
      async archiveMember(id) {
        await db.prepare('UPDATE weight_members SET archived=1, disabled=0 WHERE id=?').bind(id).run();
      },
      // 恢复归档成员（同名新建时调用）：历史记录因 member_id 未变自动重新关联
      async restoreMember(id) {
        await db.prepare('UPDATE weight_members SET archived=0 WHERE id=?').bind(id).run();
      },
      // 按名字查该用户名下已归档（软删）的成员，供新建同名时提示恢复
      async findArchivedByName(userId, name) {
        return await db.prepare(
          'SELECT * FROM weight_members WHERE user_id=? AND name=? AND archived=1 LIMIT 1'
        ).bind(userId, name).first();
      },
      // AI 恢复/撤销时列出本人归档成员，供同名歧义候选选择。
      async listArchivedMembers(userId) {
        const { results } = await db.prepare(
          'SELECT * FROM weight_members WHERE user_id=? AND archived=1 ORDER BY id DESC'
        ).bind(userId).all();
        return results || [];
      },
      // 重排：按 orderedIds 顺序写 sort_order（仅属主自己的成员，共享成员不参与）
      async reorderMembers(userId, orderedIds) {
        for (let i = 0; i < orderedIds.length; i++) {
          await db.prepare('UPDATE weight_members SET sort_order=? WHERE id=? AND user_id=?')
            .bind(i, orderedIds[i], userId).run();
        }
      },
      async removeMember(id, userId) {
        // 先删该成员的体重记录, 再删成员, 避免外键约束失败
        await db.prepare('DELETE FROM weight_records WHERE member_id=? AND user_id=?').bind(id, userId).run();
        await db.prepare('DELETE FROM weight_members WHERE id=? AND user_id=?').bind(id, userId).run();
      },
      // 属主级联真删：记录 + 全部引用 + 成员本身（不限 records.user_id，清干净共享写入的记录）
      async removeMemberCascade(id) {
        await db.prepare('DELETE FROM weight_records WHERE member_id=?').bind(id).run();
        await db.prepare('DELETE FROM weight_member_shares WHERE member_id=?').bind(id).run();
        await db.prepare('DELETE FROM weight_members WHERE id=?').bind(id).run();
      },
      async listRecords(userId, memberId = null) {
        let stmt;
        if (memberId) {
          stmt = db.prepare(
            'SELECT * FROM weight_records WHERE member_id=? ORDER BY record_date'
          ).bind(memberId);
        } else {
          // 按可访问成员集合查（含共享），而非 records.user_id
          stmt = db.prepare(
            `SELECT * FROM weight_records WHERE member_id IN (
               SELECT id FROM weight_members WHERE user_id=?
               UNION
               SELECT member_id FROM weight_member_shares WHERE user_id=?
             ) ORDER BY record_date`
          ).bind(userId, userId);
        }
        const { results } = await stmt.all();
        return results || [];
      },
      async addRecord(r) {
        const res = await db.prepare(
          'INSERT INTO weight_records (member_id, user_id, weight, record_date, note) VALUES (?, ?, ?, ?, ?)'
        ).bind(r.member_id, r.user_id, r.weight, r.record_date, r.note || '').run();
        return res.meta.last_row_id;
      },
      async updateRecord(id, weight, note) {
        await db.prepare('UPDATE weight_records SET weight=?, note=? WHERE id=?').bind(weight, note || '', id).run();
      },
      async updateRecordWithDate(id, weight, note, date) {
        await db.prepare('UPDATE weight_records SET weight=?, note=?, record_date=? WHERE id=?').bind(weight, note || '', date, id).run();
      },
      async findRecord(id) {
        return await db.prepare('SELECT * FROM weight_records WHERE id = ?').bind(id).first();
      },
      async findRecordByMemberDate(memberId, date) {
        return await db.prepare(
          'SELECT * FROM weight_records WHERE member_id=? AND record_date=?'
        ).bind(memberId, date).first();
      },
      async findActiveByName(userId, name) {
        return await db.prepare(
          'SELECT * FROM weight_members WHERE user_id=? AND name=? AND archived=0 LIMIT 1'
        ).bind(userId, name).first();
      },
      // AI 新建/恢复成员：固定守卫同时用于收据 INSERT ... SELECT 与业务写入。
      aiMemberCreateGuard(userId, name, forbidActive) {
        let sql = 'NOT EXISTS (SELECT 1 FROM weight_members WHERE user_id=? AND name=? AND archived=1)';
        const params = [userId, name];
        if (forbidActive) {
          sql += ' AND NOT EXISTS (SELECT 1 FROM weight_members WHERE user_id=? AND name=? AND archived=0)';
          params.push(userId, name);
        }
        return { sql, params };
      },
      aiMemberRestoreGuard(id, userId, name) {
        return {
          sql: 'EXISTS (SELECT 1 FROM weight_members WHERE id=? AND user_id=? AND name=? AND archived=1)',
          params: [id, userId, name]
        };
      },
      buildAiMemberInsertStatement(userId, name, guard) {
        return db.prepare(
          `INSERT INTO weight_members (user_id, name, sort_order, is_self)
           SELECT ?, ?, COALESCE((SELECT MAX(sort_order) FROM weight_members WHERE user_id=?), -1) + 1, 0
           WHERE ${guard.sql}`
        ).bind(userId, name, userId, ...guard.params);
      },
      buildAiMemberRestoreStatement(id, guard) {
        return db.prepare(
          `UPDATE weight_members SET archived=0 WHERE id=? AND ${guard.sql}`
        ).bind(id, ...guard.params);
      },
      // 好友边不在可访问集合内；停用/归档成员也禁止 AI 写入。
      aiRecordGuard({ mode, memberId, userId, recordId = null, date, expectedWeight = null, expectedNote = '' }) {
        const accessSql = `EXISTS (
          SELECT 1 FROM weight_members m
           WHERE m.id=? AND m.archived=0 AND m.disabled=0
             AND (m.user_id=? OR EXISTS (
               SELECT 1 FROM weight_member_shares s WHERE s.member_id=m.id AND s.user_id=?
             ))
        )`;
        const accessParams = [memberId, userId, userId];
        if (mode === 'create') {
          return {
            sql: `${accessSql} AND NOT EXISTS (
              SELECT 1 FROM weight_records WHERE member_id=? AND record_date=?
            )`,
            params: [...accessParams, memberId, date]
          };
        }
        return {
          sql: `${accessSql} AND EXISTS (
            SELECT 1 FROM weight_records r
             WHERE r.id=? AND r.member_id=? AND r.record_date=?
               AND r.weight=? AND COALESCE(r.note, '')=?
          )`,
          params: [...accessParams, recordId, memberId, date, expectedWeight, expectedNote]
        };
      },
      buildAiRecordInsertStatement({ memberId, ownerUid, weight, date, note }, guard) {
        return db.prepare(
          `INSERT INTO weight_records (member_id, user_id, weight, record_date, note)
           SELECT ?, ?, ?, ?, ? WHERE ${guard.sql}`
        ).bind(memberId, ownerUid, weight, date, note || '', ...guard.params);
      },
      buildAiRecordUpdateStatement({ recordId, weight, note }, guard) {
        return db.prepare(
          `UPDATE weight_records SET weight=?, note=? WHERE id=? AND ${guard.sql}`
        ).bind(weight, note || '', recordId, ...guard.params);
      },
      async removeRecord(id, userId) {
        await db.prepare('DELETE FROM weight_records WHERE id=? AND user_id=?').bind(id, userId).run();
      },
      async findMemberByShareToken(token) {
        return await db.prepare('SELECT * FROM weight_members WHERE share_token = ?').bind(token).first();
      },
      async setMemberShareToken(id, token) {
        await db.prepare('UPDATE weight_members SET share_token=? WHERE id=?').bind(token, id).run();
      },
      async clearShareTokens(userId) {
        await db.prepare('UPDATE weight_members SET share_token=NULL WHERE user_id=?').bind(userId).run();
      },
      async getMemberFirstDate(memberId) {
        const row = await db.prepare(
          'SELECT MIN(record_date) AS first_date FROM weight_records WHERE member_id=?'
        ).bind(memberId).first();
        return row ? row.first_date : null;
      },
      async listRecordsByUsers(userIds) {
        if (!userIds || userIds.length === 0) return [];
        const placeholders = userIds.map(() => '?').join(',');
        const { results } = await db.prepare(
          `SELECT r.*, m.name AS member_name, m.user_id AS owner_id
           FROM weight_records r JOIN weight_members m ON r.member_id = m.id
           WHERE m.user_id IN (${placeholders}) ORDER BY r.record_date`
        ).bind(...userIds).all();
        return results || [];
      },
      // 超管用：全部成员（仅真属主行，不含引用），附属主用户名，供新建用户时勾选引用
      async listAllMembersWithOwner() {
        const { results } = await db.prepare(
          `SELECT m.id, m.name, m.user_id, u.username AS owner_name, u.nickname AS owner_nick
           FROM weight_members m JOIN users u ON m.user_id = u.id
           ORDER BY u.username, m.id`
        ).all();
        return results || [];
      },

      // ==================== 体重好友（用户级双向只读）====================

      // 好友 uid 集合（双向查）
      async friendIdSet(userId) {
        const { results } = await db.prepare(
          `SELECT user_a AS uid FROM weight_friends WHERE user_b = ?
           UNION
           SELECT user_b AS uid FROM weight_friends WHERE user_a = ?`
        ).bind(userId, userId).all();
        return (results || []).map(r => r.uid);
      },
      // 好友列表（JOIN users 取昵称）
      async listFriends(userId) {
        const { results } = await db.prepare(
          `SELECT u.id AS uid, u.username, u.nickname, f.created_at
             FROM weight_friends f
             JOIN users u ON u.id = CASE WHEN f.user_a = ? THEN f.user_b ELSE f.user_a END
            WHERE f.user_a = ? OR f.user_b = ?
           ORDER BY f.created_at`
        ).bind(userId, userId, userId).all();
        return results || [];
      },
      async addFriendPair(a, b) {
        const ua = Math.min(a, b), ub = Math.max(a, b);
        await db.prepare('INSERT OR IGNORE INTO weight_friends (user_a, user_b) VALUES (?, ?)')
          .bind(ua, ub).run();
      },
      async removeFriendPair(a, b) {
        const ua = Math.min(a, b), ub = Math.max(a, b);
        await db.prepare('DELETE FROM weight_friends WHERE user_a=? AND user_b=?')
          .bind(ua, ub).run();
        // 解除好友不立即退队：双方在某队里还剩任意一个好友就留队，与全队都无边才自动退出
        // （队长豁免自己创建的队，终结队伍走解散）
        await this.pruneIsolatedTeamMembers([a, b]);
      },
      async findFriendInviteByOwner(userId) {
        return await db.prepare('SELECT * FROM weight_friend_invites WHERE owner_user_id = ?')
          .bind(userId).first();
      },
      async findFriendInviteByToken(token) {
        return await db.prepare('SELECT * FROM weight_friend_invites WHERE token = ?')
          .bind(token).first();
      },
      // 一人一邀请：无则新建，有则换新 token
      async upsertFriendInvite(userId, token) {
        const existing = await db.prepare(
          'SELECT id FROM weight_friend_invites WHERE owner_user_id = ?'
        ).bind(userId).first();
        if (existing) {
          await db.prepare('UPDATE weight_friend_invites SET token=? WHERE id=?')
            .bind(token, existing.id).run();
          return;
        }
        await db.prepare(
          'INSERT INTO weight_friend_invites (owner_user_id, token) VALUES (?, ?)'
        ).bind(userId, token).run();
      },
      // 成员列表（含好友可见成员，只读）：自己拥有 ∪ shares 引用 ∪ 好友 friend_visible=1 成员
      // 分组排序：grp 0=自己的成员(按手动 sort_order，默认即添加顺序，登录者本人在最前)
      //          grp 1=shares 共享引用成员  grp 2=好友成员(按成为好友的时间，同好友内按成员 id)
      // 好友行附 friend=1/owner_id/owner_nick；停用的好友成员不展示；shares 已引用的不重复
      async listMembersWithFriends(userId) {
        const friendIds = await this.friendIdSet(userId);
        if (friendIds.length === 0) return await this.listMembers(userId);
        const marks = friendIds.map(() => '?').join(',');
        const { results } = await db.prepare(
          `SELECT m.*, 0 AS shared, 0 AS friend, NULL AS owner_id, NULL AS owner_nick,
                  0 AS grp, m.sort_order AS sort_key, NULL AS friend_since
             FROM weight_members m WHERE m.user_id = ? AND m.archived = 0
           UNION
           SELECT m.*, 1 AS shared, 0 AS friend, NULL AS owner_id, NULL AS owner_nick,
                  1 AS grp, m.sort_order AS sort_key, NULL AS friend_since
             FROM weight_members m
             JOIN weight_member_shares s ON s.member_id = m.id
            WHERE s.user_id = ? AND m.archived = 0
           UNION
           SELECT m.*, 0 AS shared, 1 AS friend, u.id AS owner_id,
                  COALESCE(NULLIF(u.nickname, ''), u.username) AS owner_nick,
                  2 AS grp, m.id AS sort_key, f.created_at AS friend_since
             FROM weight_members m JOIN users u ON u.id = m.user_id
             JOIN weight_friends f
               ON (f.user_a = ? AND f.user_b = m.user_id) OR (f.user_b = ? AND f.user_a = m.user_id)
            WHERE m.archived = 0 AND m.disabled = 0 AND m.friend_visible = 1
              AND m.user_id IN (${marks})
              AND m.id NOT IN (SELECT member_id FROM weight_member_shares WHERE user_id = ?)
            ORDER BY grp, friend_since, sort_key, id`
        ).bind(userId, userId, userId, userId, ...friendIds, userId).all();
        return results || [];
      },
      // 记录集合（含好友可见成员），供体重页图表；推送仍走旧 listRecords 不含好友
      async listRecordsWithFriends(userId) {
        const friendIds = await this.friendIdSet(userId);
        if (friendIds.length === 0) return await this.listRecords(userId);
        const marks = friendIds.map(() => '?').join(',');
        const { results } = await db.prepare(
          `SELECT * FROM weight_records WHERE member_id IN (
             SELECT id FROM weight_members WHERE user_id = ?
             UNION
             SELECT member_id FROM weight_member_shares WHERE user_id = ?
             UNION
             SELECT m.id FROM weight_members m
              WHERE m.user_id IN (${marks}) AND m.friend_visible = 1 AND m.archived = 0 AND m.disabled = 0
                AND m.id NOT IN (SELECT member_id FROM weight_member_shares WHERE user_id = ?)
           ) ORDER BY record_date`
        ).bind(userId, userId, ...friendIds, userId).all();
        return results || [];
      },

      // ==================== 体重组队（凭链接互加好友）====================

      async findTeamByOwner(userId) {
        return await db.prepare('SELECT * FROM weight_teams WHERE owner_user_id = ?')
          .bind(userId).first();
      },
      async findTeamByToken(token) {
        return await db.prepare('SELECT * FROM weight_teams WHERE token = ?')
          .bind(token).first();
      },
      // 一人一队：无则建队并把队长写入成员；有则只换新 token，返回 team_id
      async upsertTeam(userId, token) {
        const existing = await db.prepare(
          'SELECT id FROM weight_teams WHERE owner_user_id = ?'
        ).bind(userId).first();
        if (existing) {
          await db.prepare('UPDATE weight_teams SET token=? WHERE id=?')
            .bind(token, existing.id).run();
          return existing.id;
        }
        const res = await db.prepare(
          'INSERT INTO weight_teams (owner_user_id, token) VALUES (?, ?)'
        ).bind(userId, token).run();
        const teamId = res.meta.last_row_id;
        await db.prepare(
          'INSERT OR IGNORE INTO weight_team_members (team_id, user_id) VALUES (?, ?)'
        ).bind(teamId, userId).run();
        return teamId;
      },
      // 队员名单（JOIN users 取昵称，is_owner 标记队长），按加入时间、uid
      async listTeamMembers(teamId) {
        const { results } = await db.prepare(
          `SELECT u.id AS uid, u.username, u.nickname, m.joined_at,
                  CASE WHEN t.owner_user_id = u.id THEN 1 ELSE 0 END AS is_owner
             FROM weight_team_members m
             JOIN users u ON u.id = m.user_id
             JOIN weight_teams t ON t.id = m.team_id
            WHERE m.team_id = ?
            ORDER BY m.joined_at, u.id`
        ).bind(teamId).all();
        return results || [];
      },
      async addTeamMember(teamId, userId) {
        await db.prepare(
          'INSERT OR IGNORE INTO weight_team_members (team_id, user_id) VALUES (?, ?)'
        ).bind(teamId, userId).run();
      },
      async isTeamMember(teamId, userId) {
        const row = await db.prepare(
          'SELECT 1 FROM weight_team_members WHERE team_id = ? AND user_id = ?'
        ).bind(teamId, userId).first();
        return !!row;
      },
      // 摘除给定用户在各队中的孤立挂名（非队长且队内已无任何好友）。
      // removeFriendPair / kickTeamMember / dissolveTeam 共用，退队口径唯一
      async pruneIsolatedTeamMembers(userIds) {
        if (!Array.isArray(userIds) || userIds.length === 0) return;
        for (const uid of userIds) {
          await db.prepare(PRUNE_TEAM_SQL).bind(uid, uid, uid, uid).run();
        }
      },
      // 队长踢人：解除目标与队内所有人的好友边、移出队伍；
      // 连锁删边可能让相关人在其他队变孤立，同批 prune。单 batch 事务
      async kickTeamMember(teamId, targetUid) {
        const { results: memberRows } = await db.prepare(
          'SELECT user_id AS uid FROM weight_team_members WHERE team_id = ?'
        ).bind(teamId).all();
        const stmts = [];
        for (const r of memberRows) {
          if (r.uid === targetUid) continue;
          const ua = Math.min(targetUid, r.uid), ub = Math.max(targetUid, r.uid);
          stmts.push(db.prepare('DELETE FROM weight_friends WHERE user_a=? AND user_b=?').bind(ua, ub));
        }
        stmts.push(
          db.prepare('DELETE FROM weight_team_members WHERE team_id=? AND user_id=?').bind(teamId, targetUid)
        );
        const pruneIds = [targetUid, ...memberRows.map(r => r.uid).filter(id => id !== targetUid)];
        for (const uid of pruneIds) stmts.push(db.prepare(PRUNE_TEAM_SQL).bind(uid, uid, uid, uid));
        await db.batch(stmts);
      },
      // 队长解散：解除队内全部两两好友边，再删成员行与队伍（子表先于父表）；
      // 前成员在其他队可能因边被删而孤立，同批 prune。单 batch 事务
      async dissolveTeam(teamId) {
        const { results: memberRows } = await db.prepare(
          'SELECT user_id AS uid FROM weight_team_members WHERE team_id = ?'
        ).bind(teamId).all();
        const uids = memberRows.map(r => r.uid);
        const stmts = [];
        for (let i = 0; i < uids.length; i++) {
          for (let j = i + 1; j < uids.length; j++) {
            const ua = Math.min(uids[i], uids[j]), ub = Math.max(uids[i], uids[j]);
            stmts.push(db.prepare('DELETE FROM weight_friends WHERE user_a=? AND user_b=?').bind(ua, ub));
          }
        }
        stmts.push(db.prepare('DELETE FROM weight_team_members WHERE team_id=?').bind(teamId));
        stmts.push(db.prepare('DELETE FROM weight_teams WHERE id=?').bind(teamId));
        for (const uid of uids) stmts.push(db.prepare(PRUNE_TEAM_SQL).bind(uid, uid, uid, uid));
        await db.batch(stmts);
      },
    },

    // ==================== 资产 ====================
    asset: {
      async listWallets(userId) {
        const { results } = await db.prepare(
          'SELECT * FROM wallets WHERE user_id = ? ORDER BY id'
        ).bind(userId).all();
        return results || [];
      },
      async findWallet(id) {
        return await db.prepare('SELECT * FROM wallets WHERE id = ?').bind(id).first();
      },
      async findWalletByShareToken(token) {
        return await db.prepare('SELECT * FROM wallets WHERE share_token = ?').bind(token).first();
      },
      async createWallet(userId, w) {
        const res = await db.prepare(
          'INSERT INTO wallets (user_id, type, name, owner_name) VALUES (?, ?, ?, ?)'
        ).bind(userId, w.type, w.name, w.owner_name || '').run();
        return res.meta.last_row_id;
      },
      async updateWallet(id, userId, w) {
        await db.prepare('UPDATE wallets SET type=?, name=?, owner_name=?, archived=? WHERE id=? AND user_id=?')
          .bind(w.type, w.name, w.owner_name || '', w.archived ? 1 : 0, id, userId).run();
      },
      // 人员改名/转移：批量更新该用户下所有原所属人相同的钱包（toName='' 即转为本人）
      async updateWalletsOwner(userId, fromName, toName) {
        await db.prepare('UPDATE wallets SET owner_name=? WHERE user_id=? AND owner_name=?')
          .bind(toName || '', userId, fromName).run();
      },
      async removeWallet(id, userId) {
        // 先删该钱包的月度记录, 再删钱包, 避免外键约束失败
        await db.prepare('DELETE FROM wallet_records WHERE wallet_id=? AND user_id=?').bind(id, userId).run();
        await db.prepare('DELETE FROM wallets WHERE id=? AND user_id=?').bind(id, userId).run();
      },
      async setWalletShareToken(id, token) {
        await db.prepare('UPDATE wallets SET share_token=? WHERE id=?').bind(token, id).run();
      },
      async clearShareTokens(userId) {
        await db.prepare('UPDATE wallets SET share_token=NULL WHERE user_id=?').bind(userId).run();
      },
      // 用户所有钱包的全部月度记录
      async listRecords(userId) {
        const { results } = await db.prepare(
          'SELECT * FROM wallet_records WHERE user_id = ? ORDER BY month'
        ).bind(userId).all();
        return results || [];
      },
      async findRecord(walletId, month) {
        return await db.prepare(
          'SELECT * FROM wallet_records WHERE wallet_id=? AND month=?'
        ).bind(walletId, month).first();
      },
      async findRecordById(id) {
        return await db.prepare('SELECT * FROM wallet_records WHERE id = ?').bind(id).first();
      },
      // AI 草稿只读取指定钱包/月份的记录，避免把整户明细带入目标选择
      async listRecordsForMonth(walletId, userId, month) {
        const { results } = await db.prepare(
          `SELECT id, wallet_id, month, balance, principal, profit, created_at
           FROM wallet_records WHERE wallet_id=? AND user_id=? AND month=? ORDER BY id`
        ).bind(walletId, userId, month).all();
        return results || [];
      },
      async countRecordsForMonth(walletId, userId, month) {
        const row = await db.prepare(
          'SELECT COUNT(*) AS count FROM wallet_records WHERE wallet_id=? AND user_id=? AND month=?'
        ).bind(walletId, userId, month).first();
        return Number(row && row.count) || 0;
      },
      // 同名同类型竞态守卫；allow_duplicate=true 时不使用此守卫
      buildWalletDuplicateGuard(userId, type, name) {
        return {
          guardSql: 'NOT EXISTS (SELECT 1 FROM wallets WHERE user_id=? AND type=? AND name=?)',
          guardParams: [userId, type, name]
        };
      },
      buildCreateWalletStatement(w, guard = null) {
        const columns = '(user_id, type, name, owner_name)';
        const values = [w.user_id, w.type, w.name, w.owner_name || ''];
        if (guard) {
          return db.prepare(
            `INSERT INTO wallets ${columns} SELECT ?, ?, ?, ? WHERE ${guard.guardSql}`
          ).bind(...values, ...guard.guardParams);
        }
        return db.prepare(
          `INSERT INTO wallets ${columns} VALUES (?, ?, ?, ?)`
        ).bind(...values);
      },
      // 新增/追加共用：钱包仍属于 dc、未封存且类型未变，同月记录数必须仍等于草稿值
      buildRecordCountGuard({ walletId, userId, month, expectedCount, walletType }) {
        return {
          guardSql: `EXISTS (
            SELECT 1 FROM wallets w
            WHERE w.id=? AND w.user_id=? AND w.archived=0 AND w.type=?
          ) AND (
            SELECT COUNT(*) FROM wallet_records r
            WHERE r.wallet_id=? AND r.user_id=? AND r.month=?
          ) = ?`,
          guardParams: [walletId, userId, walletType, walletId, userId, month, expectedCount]
        };
      },
      buildAddRecordStatement(r, guard) {
        return db.prepare(
          `INSERT INTO wallet_records (wallet_id, user_id, month, balance, principal, profit)
           SELECT ?, ?, ?, ?, ?, ? WHERE ${guard.guardSql}`
        ).bind(
          r.wallet_id, r.user_id, r.month, r.balance || 0, r.principal || 0, r.profit || 0,
          ...guard.guardParams
        );
      },
      // 更正共用：记录、钱包归属与预期旧月份/金额/钱包类型全部匹配
      buildRecordUpdateGuard({ id, userId, walletId, expected, walletType }) {
        return {
          guardSql: `EXISTS (
            SELECT 1 FROM wallet_records r
            JOIN wallets w ON w.id=r.wallet_id
            WHERE r.id=? AND r.user_id=? AND r.wallet_id=?
              AND r.month=? AND r.balance=? AND r.principal=? AND r.profit=?
              AND w.user_id=? AND w.archived=0 AND w.type=?
          )`,
          guardParams: [
            id, userId, walletId,
            expected.month, expected.balance, expected.principal, expected.profit,
            userId, walletType
          ]
        };
      },
      buildUpdateRecordAiStatement(id, userId, r, guard) {
        return db.prepare(
          `UPDATE wallet_records
           SET month=?, balance=?, principal=?, profit=?, created_at=datetime('now')
           WHERE id=? AND user_id=? AND ${guard.guardSql}`
        ).bind(
          r.month, r.balance || 0, r.principal || 0, r.profit || 0,
          id, userId, ...guard.guardParams
        );
      },
      // 新增一条月度记录（同钱包同月允许多条）
      async addRecord(r) {
        const res = await db.prepare(
          'INSERT INTO wallet_records (wallet_id, user_id, month, balance, principal, profit) VALUES (?, ?, ?, ?, ?, ?)'
        ).bind(r.wallet_id, r.user_id, r.month, r.balance || 0, r.principal || 0, r.profit || 0).run();
        return res.meta.last_row_id;
      },
      // 按 id 修改某条月度记录（可改月份）
      async updateRecordById(id, userId, r) {
        await db.prepare(
          "UPDATE wallet_records SET month=?, balance=?, principal=?, profit=?, created_at=datetime('now') WHERE id=? AND user_id=?"
        ).bind(r.month, r.balance || 0, r.principal || 0, r.profit || 0, id, userId).run();
      },
      async removeRecord(id, userId) {
        await db.prepare('DELETE FROM wallet_records WHERE id=? AND user_id=?').bind(id, userId).run();
      },
      async getGoal(userId, year) {
        return await db.prepare('SELECT * FROM asset_goals WHERE user_id=? AND year=?').bind(userId, year).first();
      },
      async setGoal(userId, year, amount) {
        await db.prepare(
          `INSERT INTO asset_goals (user_id, year, target_amount) VALUES (?, ?, ?)
           ON CONFLICT(user_id, year) DO UPDATE SET target_amount=excluded.target_amount`
        ).bind(userId, year, amount).run();
      },
      async getAnalysis(userId, month) {
        return await db.prepare(
          'SELECT * FROM asset_analyses WHERE user_id=? AND month=?'
        ).bind(userId, month).first();
      },
      async listAnalyses(userId) {
        const { results } = await db.prepare(
          'SELECT id, month, content, updated_at FROM asset_analyses WHERE user_id=? ORDER BY month DESC'
        ).bind(userId).all();
        return results || [];
      },
      // 同一用户每月一条：覆盖正文并刷新 updated_at
      async upsertAnalysis(userId, month, content) {
        await db.prepare(
          `INSERT INTO asset_analyses (user_id, month, content) VALUES (?, ?, ?)
           ON CONFLICT(user_id, month) DO UPDATE SET content=excluded.content,
             updated_at=datetime('now')`
        ).bind(userId, month, content).run();
      },
      async deleteAnalysis(userId, month) {
        await db.prepare(
          'DELETE FROM asset_analyses WHERE user_id=? AND month=?'
        ).bind(userId, month).run();
      },
      // 附件孤儿对账用：全部用户的异常分析正文
      async allAnalysisContents() {
        const { results } = await db.prepare('SELECT content FROM asset_analyses').all();
        return results || [];
      }
    },

    // ==================== 推送配置 ====================
    push: {
      async getConfig(userId, module) {
        return await db.prepare('SELECT * FROM push_config WHERE user_id=? AND module=?').bind(userId, module).first();
      },
      async setConfig(userId, module, cfg) {
        // hours/days 为逗号分隔字符串；hour/day 保留首值兼容
        const hours = cfg.hours || String(cfg.hour != null ? cfg.hour : 9);
        const days = cfg.days || String(cfg.day != null ? cfg.day : 15);
        const firstHour = parseInt(hours.split(',')[0], 10) || 9;
        const firstDay = parseInt(days.split(',')[0], 10) || 15;
        // channel_ids 为逗号分隔多值；channel_id 存首值兼容
        const channelIds = cfg.channel_ids || (cfg.channel_id != null ? String(cfg.channel_id) : '');
        const firstChannel = channelIds ? (parseInt(channelIds.split(',')[0], 10) || null) : null;
        await db.prepare(
          `INSERT INTO push_config (user_id, module, channel_id, channel_ids, format, enabled, hour, day, hours, days)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, module) DO UPDATE SET channel_id=excluded.channel_id,
             channel_ids=excluded.channel_ids,
             format=excluded.format, enabled=excluded.enabled, hour=excluded.hour, day=excluded.day,
             hours=excluded.hours, days=excluded.days`
        ).bind(
          userId, module, firstChannel, channelIds || null, cfg.format || 'text',
          cfg.enabled ? 1 : 0, firstHour, firstDay, hours, days
        ).run();
      },
      async listEnabledByModule(module) {
        const { results } = await db.prepare(
          'SELECT * FROM push_config WHERE module=? AND enabled=1'
        ).bind(module).all();
        return results || [];
      },
      async findByReportToken(token) {
        return await db.prepare('SELECT * FROM push_config WHERE report_token=?').bind(token).first();
      },
      async clearReportToken(userId, module) {
        await db.prepare('UPDATE push_config SET report_token=NULL WHERE user_id=? AND module=?').bind(userId, module).run();
      },
      async ensureReportToken(userId, module, token) {
        // 若无 token 则写入；配置行不存在时先建一条最小行
        const row = await db.prepare('SELECT report_token FROM push_config WHERE user_id=? AND module=?').bind(userId, module).first();
        if (row && row.report_token) return row.report_token;
        if (row) {
          await db.prepare('UPDATE push_config SET report_token=? WHERE user_id=? AND module=?').bind(token, userId, module).run();
        } else {
          await db.prepare('INSERT INTO push_config (user_id, module, report_token) VALUES (?, ?, ?)').bind(userId, module, token).run();
        }
        return token;
      }
    },

    // ==================== 待办任务 ====================
    todo: {
      async listByUser(userId) {
        const { results } = await db.prepare(
          'SELECT * FROM todos WHERE user_id=? ORDER BY sort_order, id'
        ).bind(userId).all();
        return results || [];
      },
      // 登录态可见全集: 本人个人任务(shared_cat_id IS NULL) ∪ 我作为成员的共享分类全部任务
      // 可见行 = 本人个人任务 ∪ 我加入的共享分类全部行；
      // 再用递归 CTE 补出可见行的全部祖先作为投影壳(_ghost=1)：
      // 深层挂载的共享子任务挂在别人个人父任务下，成员需要看到祖先壳但壳只读。
      async listVisibleForUser(userId) {
        const { results } = await db.prepare(
          `WITH RECURSIVE
           visible(id) AS (
             SELECT t.id FROM todos t
             WHERE (t.user_id = ? AND t.shared_cat_id IS NULL)
                OR t.shared_cat_id IN (SELECT m.cat_id FROM todo_shared_cat_members m WHERE m.user_id = ?)
           ),
           ghost(id) AS (
             SELECT t.parent_id FROM todos t
             JOIN visible v ON t.id = v.id
             WHERE t.parent_id IS NOT NULL
             UNION
             SELECT t.parent_id FROM todos t
             JOIN ghost g ON t.id = g.id
             WHERE t.parent_id IS NOT NULL
           )
           SELECT t.*,
                  CASE WHEN v.id IS NOT NULL THEN 0 ELSE 1 END AS _ghost,
                  COALESCE(NULLIF(cu.nickname, ''), cu.username) AS created_by_name,
                  COALESCE(NULLIF(du.nickname, ''), du.username) AS done_by_name
           FROM todos t
           LEFT JOIN visible v ON v.id = t.id
           LEFT JOIN users cu ON cu.id = t.created_by
           LEFT JOIN users du ON du.id = t.done_by
           WHERE t.id IN (SELECT id FROM visible)
              OR t.id IN (SELECT id FROM ghost)
           ORDER BY t.sort_order, t.id`
        ).bind(userId, userId).all();
        return results || [];
      },
      // 个人口径: 仅本人且非共享分类任务(report_token 免密上下文用, 匿名链接不泄露共享数据)
      async listPersonalByUser(userId) {
        const { results } = await db.prepare(
          'SELECT * FROM todos WHERE user_id=? AND shared_cat_id IS NULL ORDER BY sort_order, id'
        ).bind(userId).all();
        return results || [];
      },
      // 本人拥有的全部任务（含本人作为 owner 的共享分类任务；不含他人拥有仅共享给我的）。
      // 免密报告/汇总页口径：匿名 report_token 等同本人，可见可写本人共享任务但不泄露家人数据。
      async listOwnedByUser(userId) {
        const { results } = await db.prepare(
          `SELECT t.*,
                  COALESCE(NULLIF(cu.nickname, ''), cu.username) AS created_by_name,
                  COALESCE(NULLIF(du.nickname, ''), du.username) AS done_by_name
             FROM todos t
             LEFT JOIN users cu ON cu.id = t.created_by
             LEFT JOIN users du ON du.id = t.done_by
            WHERE t.user_id=? ORDER BY t.sort_order, t.id`
        ).bind(userId).all();
        return results || [];
      },
      // 深层挂载/摘除共享分类：批量只改 shared_cat_id（不动 user_id，区别于 reassignSubtree）。
      // catId 为 null 即摘除；调用方负责全部权限与子树范围校验。
      async setSharedCatForRows(ids, catId) {
        if (!ids || ids.length === 0) return;
        const placeholders = ids.map(() => '?').join(',');
        if (catId == null) {
          await db.prepare(
            `UPDATE todos SET shared_cat_id=NULL WHERE id IN (${placeholders})`
          ).bind(...ids).run();
          return;
        }
        await db.prepare(
          `UPDATE todos SET shared_cat_id=? WHERE id IN (${placeholders})`
        ).bind(catId, ...ids).run();
      },
      // ids 各行中出现的共享分类 id 去重列表（深层挂载的子树交叉检查用）
      async findSharedCatsAmong(ids) {
        if (!ids || ids.length === 0) return [];
        const placeholders = ids.map(() => '?').join(',');
        const { results } = await db.prepare(
          `SELECT DISTINCT shared_cat_id AS cid FROM todos
           WHERE id IN (${placeholders}) AND shared_cat_id IS NOT NULL`
        ).bind(...ids).all();
        return (results || []).map(r => r.cid);
      },
      async findById(id) {
        return await db.prepare('SELECT * FROM todos WHERE id=?').bind(id).first();
      },
      async findByClientRequestKey(requestKey) {
        return await db.prepare(
          'SELECT * FROM todos WHERE client_request_key=?'
        ).bind(requestKey).first();
      },
      async createWithRequest(userId, t, requestKey, requestHash, receiptStatement = null) {
        return await this.create(userId, {
          ...t,
          client_request_key: requestKey,
          client_request_hash: requestHash
        }, receiptStatement);
      },
      async create(userId, t, receiptStatement = null) {
        // recurrence 是否允许由 API 层按模式(顶层旧模式 / child_due 模式下直接父允许的任意层级)校验, 此处只做归一
        const rec = t.recurrence || null;
        // recur_interval: [1..99], 无 recurrence 时强制置 null
        const rawIv = t.recur_interval != null ? parseInt(t.recur_interval, 10) : null;
        const iv = (rec && rawIv >= 1) ? Math.min(rawIv, 99) : null;
        // monthly_nth_weekday 伴生列: 仅该周期启用时保留, 其它一律 null
        const nth = (rec === 'monthly_nth_weekday' && t.recur_nth != null) ? parseInt(t.recur_nth, 10) : null;
        const wd = (rec === 'monthly_nth_weekday' && t.recur_weekday != null) ? parseInt(t.recur_weekday, 10) : null;
        // child_due 逐级门控(合法性由 API 层把关): 1=本任务不设日期, 其直接子任务可各自设日期
        const childDue = t.child_due ? 1 : 0;
        // sort_order 未显式传入时取同父(同 user_id + 同 parent_id)最大值 +1, 保证新建任务永远
        // 追加到同层末尾(= 创建时间顺序); 否则默认 0 会在拖拽排序(reorder 写 0..n)后把新任务插到序列中间.
        // parent_id IS ? 绑 NULL 即 IS NULL, 绑 id 即等价 = id(SQLite IS 语义).
        const parentId = t.parent_id != null ? t.parent_id : null;
        // 共享分类: shared_cat_id 为分类 id(个人任务 NULL); created_by 记实际创建者,
        // 未显式传入时兜底为归属人 userId(免密匿名添加显式传 NULL)
        const catId = t.shared_cat_id != null ? t.shared_cat_id : null;
        const createdBy = t.created_by !== undefined ? (t.created_by || null) : userId;
        const requestKey = t.client_request_key || null;
        const requestHash = t.client_request_hash || null;
        const statement = db.prepare(
          'INSERT INTO todos (user_id, parent_id, title, priority, due_date, category, note, sort_order, child_due, recurrence, recur_interval, recur_nth, recur_weekday, shared_cat_id, created_by, alarm_minute, client_request_key, client_request_hash) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM todos WHERE user_id = ? AND parent_id IS ?)), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(
          userId, parentId, t.title,
          t.priority != null ? t.priority : null,
          t.due_date || null, t.category || null, t.note || null,
          t.sort_order != null ? t.sort_order : null,
          userId, parentId,
          childDue, rec, iv, nth, wd, catId, createdBy,
          t.alarm_minute != null ? t.alarm_minute : null,
          requestKey, requestHash
        );
        if (receiptStatement) {
          const results = await db.batch([receiptStatement, statement]);
          return results[1].meta.last_row_id;
        }
        const res = await statement.run();
        return res.meta.last_row_id;
      },
      async update(id, userId, t) {
        // 先读当前行: recurrence / child_due 未显式传入时保留原值, 避免编辑标题等字段时误清空
        const cur = await db.prepare(
          'SELECT parent_id, child_due, recurrence, recur_interval, recur_nth, recur_weekday, alarm_minute FROM todos WHERE id=? AND user_id=?'
        ).bind(id, userId).first();
        if (!cur) return;
        const hasRec = Object.prototype.hasOwnProperty.call(t, 'recurrence');
        const hasChildDue = Object.prototype.hasOwnProperty.call(t, 'child_due');
        // recurrence 是否允许由 API 层按模式/叶子身份校验; 此处仅归一
        const rec = hasRec ? (t.recurrence || null) : (cur.recurrence || null);
        const rawIv = t.recur_interval != null ? parseInt(t.recur_interval, 10)
          : (cur.recur_interval != null ? cur.recur_interval : null);
        const iv = (rec && rawIv >= 1) ? Math.min(rawIv, 99) : null;
        // monthly_nth_weekday 伴生列: 仅该周期启用时保留; 未显式传重复字段时沿用原值
        const nthSrc = t.recur_nth != null ? t.recur_nth : (!hasRec ? cur.recur_nth : null);
        const wdSrc = t.recur_weekday != null ? t.recur_weekday : (!hasRec ? cur.recur_weekday : null);
        const nth = (rec === 'monthly_nth_weekday' && nthSrc != null) ? parseInt(nthSrc, 10) : null;
        const wd = (rec === 'monthly_nth_weekday' && wdSrc != null) ? parseInt(wdSrc, 10) : null;
        // alarm_minute 未显式传入时保留原值，避免编辑标题等误清空；非整数归一为 null
        const alarmMinute = t.alarm_minute !== undefined
          ? (Number.isInteger(t.alarm_minute) ? t.alarm_minute : null)
          : (cur.alarm_minute ?? null);
        // child_due 逐级有效(任意层均可勾选); 是否允许切换由 API 层按直接父门控
        const childDue = hasChildDue ? (t.child_due ? 1 : 0) : (cur.child_due || 0);
        await db.prepare(
          'UPDATE todos SET title=?, priority=?, due_date=?, category=?, note=?, child_due=?, recurrence=?, recur_interval=?, recur_nth=?, recur_weekday=?, alarm_minute=? WHERE id=? AND user_id=?'
        ).bind(
          t.title, t.priority != null ? t.priority : null, t.due_date || null, t.category || null, t.note || null,
          childDue, rec, iv, nth, wd, alarmMinute, id, userId
        ).run();
      },
      // 全部非空备注正文（附件自动清理的全局引用保护用）
      async allTodoNotes() {
        const q = await db.prepare(
          "SELECT note FROM todos WHERE note IS NOT NULL AND note <> ''"
        ).all();
        return q.results || [];
      },
      // 删除个人文本分类: 该用户下同分类名的任务(含父子任务)一律摘为未分类;
      // shared_cat_id IS NULL 保险, 不触碰共享分类任务(共享分类解散走 sharedCat.deleteCatCascade)
      async clearCategory(userId, name) {
        await db.prepare(
          'UPDATE todos SET category=NULL WHERE user_id=? AND category=? AND shared_cat_id IS NULL'
        ).bind(userId, name).run();
      },
      // 重命名个人文本分类: 同分类名的任务(含父子)批量改挂新名; 同样不碰共享分类任务
      async renameCategory(userId, oldName, newName) {
        await db.prepare(
          'UPDATE todos SET category=? WHERE user_id=? AND category=? AND shared_cat_id IS NULL'
        ).bind(newName, userId, oldName).run();
      },
      // 个人文本分类名是否已存在(重命名重名校验, 防止意外合并两个分类)
      async categoryExists(userId, name) {
        const row = await db.prepare(
          'SELECT 1 AS x FROM todos WHERE user_id=? AND category=? AND shared_cat_id IS NULL LIMIT 1'
        ).bind(userId, name).first();
        return !!row;
      },
      // 清空某任务全部后代(不含自身)的截止日期/重复/独立截止开关
      // （任意层 child_due 1→0 回退时调用: 整支后代重新跟随本任务日期）
      async clearSubtreeDates(rootId) {
        const ids = await this.collectDescendantIds(rootId);
        if (!ids || ids.length === 0) return;
        const placeholders = ids.map(() => '?').join(',');
        await db.prepare(
          `UPDATE todos SET due_date=NULL, child_due=0, recurrence=NULL, recur_interval=NULL, recur_nth=NULL, recur_weekday=NULL WHERE id IN (${placeholders})`
        ).bind(...ids).run();
      },
      // 同级重排：按 entries 顺序批量写 sort_order=0..n，entries: [{id, userId}]
      // 逐行带各行自己的 userId 双校验 + parent_id 校验，越权或跨级的 id 不会被更新；parentId 为 null 表顶层。
      // 同父下允许个人行与共享分类深层挂载行混排（updateTodo 的合法状态），各行 userId 可能不同，故不再用单一属主。
      async reorder(parentId, entries) {
        if (!entries || entries.length === 0) return;
        const parentCond = parentId == null ? 'parent_id IS NULL' : 'parent_id=?';
        const stmts = entries.map((entry, i) => {
          const stmt = db.prepare(
            `UPDATE todos SET sort_order=? WHERE id=? AND user_id=? AND ${parentCond}`
          );
          return parentId == null
            ? stmt.bind(i, entry.id, entry.userId)
            : stmt.bind(i, entry.id, entry.userId, parentId);
        });
        await db.batch(stmts);
      },
      // 移动单个节点到新父下（只改本节点 parent_id；其全部后代靠父子关系自动跟随，不动后代行）。
      // sort_order 落到新父同 user_id+parent_id 的同级末尾（IS 语义同 create）；
      // 环/层级/完成态/权限由 API 层把关，WHERE 带 id+userId 双校验（须在归属 reassign 之后调用）。
      async move(id, userId, newParentId) {
        const pid = newParentId != null ? newParentId : null;
        await db.prepare(
          'UPDATE todos SET parent_id=?, sort_order=COALESCE((SELECT MAX(sort_order) FROM todos WHERE user_id=? AND parent_id IS ?), -1) + 1 WHERE id=? AND user_id=?'
        ).bind(pid, userId, pid, id, userId).run();
      },
      // 单行收回全部时间属性（树旋转中被顶到跟随态父下的节点用）：
      // 日期/优先级/文本分类/重复四伴生/闹钟/各自截止开关一律清空
      async stripRowScheduling(id, userId) {
        await db.prepare(
          `UPDATE todos SET due_date=NULL, priority=NULL, category=NULL, child_due=0,
             recurrence=NULL, recur_interval=NULL, recur_nth=NULL, recur_weekday=NULL, alarm_minute=NULL
           WHERE id=? AND user_id=?`
        ).bind(id, userId).run();
      },
      // 仅修改当前任务状态；done=1 写完成日期与完成人(doneBy)，done=0 一并清空
      async setDone(id, done, doneAt, doneBy) {
        await db.prepare(
          'UPDATE todos SET done=?, done_at=?, done_by=? WHERE id=?'
        ).bind(done ? 1 : 0, done ? (doneAt || null) : null, done ? (doneBy || null) : null, id).run();
      },
      // 查找由 todo 克隆出的"纯净直接下一期"叶子实例；不纯净或不存在返回 null。
      // 纯净 = 未完成且未结算、无子女、未二次派生(下一期从未被完成过)、无附件，
      //        且到期日正好是"按原规则推进一期"、重复规则/父级/标题/优先级/文本分类/备注/闹钟/
      //        共享分类归属全部与原实例一致(克隆行未被编辑)。
      // 到期日按 jumpToCurrent=false 口径重算: 当初以 jumpToCurrent=true 克隆的行对不上, 一律保守保留。
      // 整树克隆的新根因有子女被自然排除；哨兵 -1/0/'' 仅用于 IFNULL 归一比较，不落库。
      async findPristineRecurClone(todo) {
        const expectedDue = shiftDate(todo.due_date, todo.recurrence, false, null, todo.recur_interval, todo.recur_nth, todo.recur_weekday);
        return await db.prepare(
          `SELECT c.id, c.due_date FROM todos c
           WHERE c.recur_from_id=? AND c.user_id=? AND c.done=0 AND c.done_at IS NULL
             AND c.due_date=? AND c.title=? AND c.recurrence=?
             AND IFNULL(c.recur_interval,-1)=IFNULL(?,-1)
             AND IFNULL(c.recur_nth,-1)=IFNULL(?,-1)
             AND IFNULL(c.recur_weekday,-1)=IFNULL(?,-1)
             AND IFNULL(c.parent_id,-1)=IFNULL(?,-1)
             AND IFNULL(c.priority,-1)=IFNULL(?,-1)
             AND IFNULL(c.category,'')=IFNULL(?,'')
             AND IFNULL(c.note,'')=IFNULL(?,'')
             AND IFNULL(c.alarm_minute,-1)=IFNULL(?,-1)
             AND IFNULL(c.shared_cat_id,0)=IFNULL(?,0)
             AND NOT EXISTS (SELECT 1 FROM todos x WHERE x.parent_id=c.id)
             AND NOT EXISTS (SELECT 1 FROM todos x WHERE x.recur_from_id=c.id)
             AND NOT EXISTS (SELECT 1 FROM files f WHERE f.source='todo' AND f.todo_id=c.id)
           ORDER BY c.due_date ASC, c.id ASC LIMIT 1`
        ).bind(
          todo.id, todo.user_id, expectedDue, todo.title, todo.recurrence,
          todo.recur_interval, todo.recur_nth, todo.recur_weekday, todo.parent_id,
          todo.priority, todo.category, todo.note, todo.alarm_minute, todo.shared_cat_id
        ).first() || null;
      },
      // 取消完成时回滚纯净克隆（"时间倒回一格"）：删除该直接下一期单行；判据已保证无子女无附件，不联动 files。
      // 返回是否删除；不纯净时不写任何数据，宁可新旧两期并存也不误删。
      async rollbackPristineClone(todo) {
        const clone = await this.findPristineRecurClone(todo);
        if (!clone) return false;
        await db.prepare('DELETE FROM todos WHERE id=? AND user_id=?').bind(clone.id, todo.user_id).run();
        return true;
      },
      // 完成/取消完成当前任务；若命中“重复任务且 done=1”，自动 clone 下一条实例
      // 返回 { cloned: boolean, next_id?, next_due? }
      // 新周期实例重置为未完成，原任务及其子树状态保持不变
      // 两种克隆形态:
      //   1. 带子女的重复任务(旧模式顶层 / 中层重复任务): 整棵子树克隆, 新根 parent_id 保持原层级(子任务日期原样, 本模式下恒为空)
      //   2. 叶子重复任务(无子女): 单行克隆, parent_id 保持同级
      // userId 双校验用：目标不属该用户视为无效，cloned=false 且不写任何数据
      // doneBy: 本次完成操作人 uid(共享分类记真实成员; 个人/免密匿名传 null, 克隆行沿用原实例 created_by)
      // cloneMode: 整树克隆时的子任务复制方式, 'all'(默认)=全部复制并重置为未完成;
      //   'pending'=只复制未完成节点, 已完成节点整枝(含其下后代)不复制; 叶子单行克隆不受影响
      async markDoneWithRecur(id, userId, done, jumpToCurrent, todayStr, doneBy, cloneMode) {
        const self = await db.prepare('SELECT * FROM todos WHERE id=? AND user_id=?').bind(id, userId).first();
        if (!self) return { cloned: false };
        // 旧画面/多端重复勾选: 任务已是完成态则不再写任何数据(普通/重复任务均覆盖),
        // 返回 duplicated 由上层提示"已在其他设备完成"并刷新
        if (done && self.done === 1) return { duplicated: true };
        await this.setDone(id, !!done, todayStr, doneBy);
        // 判断是否需要 clone: 必须 done=1, 有 recurrence, 有 due_date（层级不限）
        if (!done) {
          // 取消完成 = 时间倒回一格: 回滚由本实例克隆出的纯净下一期, 避免新旧两期未完成并存;
          // 下一期已被勾选/加子女/附件/编辑(非纯净)时保留, 不再猜
          if (self.recurrence) await this.rollbackPristineClone(self);
          return { cloned: false };
        }
        if (!self.recurrence) return { cloned: false };
        if (!self.due_date) return { cloned: false };
        const nextDue = shiftDate(self.due_date, self.recurrence, !!jumpToCurrent, todayStr, self.recur_interval, self.recur_nth, self.recur_weekday);
        // 防重复克隆: 旧画面/多端并发二次勾选同一已完成实例时, 同源(recur_from_id)同到期日的
        // 实例已存在则跳过, 避免多出一条重复任务(新克隆行 recur_from_id 均指向本实例 id)
        const dup = await db.prepare(
          'SELECT 1 AS x FROM todos WHERE recur_from_id=? AND due_date=? AND user_id=? LIMIT 1'
        ).bind(self.id, nextDue, userId).first();
        if (dup) return { duplicated: true };
        // 任何层级的重复任务只要有子女都走整树克隆(新根保持原 parent_id); 无子女的叶子单行克隆
        const hasKids = !!(await db.prepare('SELECT 1 AS x FROM todos WHERE parent_id=? LIMIT 1').bind(id).first());
        if (hasKids) {
          const mode = cloneMode === 'pending' ? 'pending' : 'all';
          const newRootId = await this._cloneSubtreeForRecur(self, nextDue, userId, todayStr, doneBy, mode);
          return { cloned: true, next_id: newRootId, next_due: nextDue };
        }
        // 单行克隆(叶子重复任务): 继承 shared_cat_id; created_by 取本次操作人, 匿名/个人场景沿用原实例
        const ins = await db.prepare(
          'INSERT INTO todos (user_id, parent_id, title, done, priority, due_date, category, sort_order, share_token, note, done_at, recurrence, recur_interval, recur_nth, recur_weekday, recur_from_id, shared_cat_id, created_by, alarm_minute) VALUES (?, ?, ?, 0, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(
          userId, self.parent_id != null ? self.parent_id : null, self.title,
          self.priority != null ? self.priority : null,
          nextDue,
          self.category || null,
          self.sort_order != null ? self.sort_order : 0,
          self.note || null,
          self.recurrence,
          self.recur_interval != null ? self.recur_interval : null,
          self.recur_nth != null ? self.recur_nth : null,
          self.recur_weekday != null ? self.recur_weekday : null,
          self.id,
          self.shared_cat_id != null ? self.shared_cat_id : null,
          doneBy != null ? doneBy : (self.created_by != null ? self.created_by : null),
          self.alarm_minute ?? null
        ).run();
        return { cloned: true, next_id: ins.meta.last_row_id, next_due: nextDue };
      },
      // 子任务全部完成后自动完成父任务（逐级向上）：
      // 从 startId 的父任务开始, 某级父任务的全部直接子任务均已完成时把父任务也置完成并继续向上;
      // 父任务不存在(越权)/已完成/存在未完成子任务(含重复任务刚克隆出的下一周期实例)即停止。
      // 父任务带重复设置时走 markDoneWithRecur, 与手动勾选父任务一样克隆下一周期;
      // userId 双校验防越权; doneBy 为本次操作人(个人/匿名场景传 null)
      async autoCompleteAncestors(startId, userId, todayStr, doneBy) {
        const self = await db.prepare('SELECT parent_id FROM todos WHERE id=? AND user_id=?').bind(startId, userId).first();
        if (!self) return;
        let parentId = self.parent_id;
        let guard = 0;
        while (parentId != null && guard++ < 50) {
          const parent = await db.prepare('SELECT id, parent_id, done FROM todos WHERE id=? AND user_id=?').bind(parentId, userId).first();
          if (!parent || parent.done) return;
          const pending = await db.prepare(
            'SELECT 1 AS x FROM todos WHERE parent_id=? AND done=0 LIMIT 1'
          ).bind(parent.id).first();
          if (pending) return;
          await this.markDoneWithRecur(parent.id, userId, true, false, todayStr, doneBy);
          parentId = parent.parent_id;
        }
      },
      // 取消勾选后的反向联动：沿父链向上，把已完成的祖先恢复为未完成（清空完成日期/完成人）。
      // 不变量「父完成 ⇒ 其直接子任务全部完成」被本次取消破坏，故父若完成就恢复；
      // 未完成的祖先本身不破坏不变量，但其已完成祖先同样破坏（其子任务现未完成），故一路到顶不停止。
      // 被恢复的祖先是重复任务时，与手动取消同口径回滚其纯净下一期克隆；userId 双校验防越权。
      // SELECT *：回滚判据需要完整行字段做一致性比较
      async reopenAncestors(startId, userId) {
        const self = await db.prepare('SELECT parent_id FROM todos WHERE id=? AND user_id=?').bind(startId, userId).first();
        if (!self) return;
        let parentId = self.parent_id;
        let guard = 0;
        while (parentId != null && guard++ < 50) {
          const parent = await db.prepare('SELECT * FROM todos WHERE id=? AND user_id=?').bind(parentId, userId).first();
          if (!parent) return;
          if (parent.done) {
            await this.setDone(parent.id, false, null, null);
            if (parent.recurrence) await this.rollbackPristineClone(parent);
          }
          parentId = parent.parent_id;
        }
      },
      // 父任务取消完成：其全部后代（不含自身）一并恢复为未完成；自身已由 markDoneWithRecur 重置。
      // userId 双校验：只重置同属数据 owner 的后代，避免层级异常时越权写其它用户任务。
      async reopenDescendants(startId, userId) {
        const ids = await this.collectDescendantIds(startId);
        if (ids.length === 0) return;
        const placeholders = ids.map(() => '?').join(',');
        // 先快照本次将恢复的已完成重复任务（回滚判据需要完整行），再统一恢复未完成
        const recurRows = (await db.prepare(
          `SELECT * FROM todos WHERE id IN (${placeholders}) AND user_id=? AND done=1 AND recurrence IS NOT NULL`
        ).bind(...ids, userId).all()).results || [];
        await db.prepare(
          'UPDATE todos SET done=0, done_at=NULL, done_by=NULL WHERE id IN (' + placeholders + ') AND user_id=?'
        ).bind(...ids, userId).run();
        // 与手动取消同口径：被恢复的重复任务若留有纯净下一期克隆则回滚，避免两期未完成并存
        for (const t of recurRows) await this.rollbackPristineClone(t);
      },
      // 内部: 递归克隆 rootOld 及其全部后代, 返回新 root id
      // 新任务全部 done=0, done_at=null, share_token=null, recur_from_id 指向原 id
      // 新根 parent_id 沿用 rootOld.parent_id(顶层为 NULL, 中层仍挂原父任务下)
      // rootOld 是完整行对象(含 recurrence 等), 需 SELECT * 后再传入
      // doneBy: 触发克隆的操作人(共享分类记真实成员); null 时新根沿用原实例 created_by
      // cloneMode: 'all'(默认)复制全部子孙并重置未完成; 'pending' 跳过已完成节点整枝(含其下后代)
      async _cloneSubtreeForRecur(rootOld, nextDue, userId, todayStr, doneBy, cloneMode) {
        // 1. 插入新 root; 保留 recurrence/recur_interval/recur_nth/recur_weekday, 保证下次循环仍按同规则
        //    parent_id 沿用原层级; 继承 shared_cat_id(共享分类内克隆不脱离分类); created_by 取操作人, 匿名/个人沿用原实例
        const rootCreatedBy = doneBy != null ? doneBy : (rootOld.created_by != null ? rootOld.created_by : null);
        const rootRes = await db.prepare(
          'INSERT INTO todos (user_id, parent_id, title, done, priority, due_date, category, sort_order, share_token, note, done_at, recurrence, recur_interval, recur_nth, recur_weekday, recur_from_id, shared_cat_id, created_by, alarm_minute) VALUES (?, ?, ?, 0, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(
          userId, rootOld.parent_id != null ? rootOld.parent_id : null, rootOld.title,
          rootOld.priority != null ? rootOld.priority : null,
          nextDue,
          rootOld.category || null,
          rootOld.sort_order != null ? rootOld.sort_order : 0,
          rootOld.note || null,
          rootOld.recurrence,
          rootOld.recur_interval != null ? rootOld.recur_interval : null,
          rootOld.recur_nth != null ? rootOld.recur_nth : null,
          rootOld.recur_weekday != null ? rootOld.recur_weekday : null,
          rootOld.id,
          rootOld.shared_cat_id != null ? rootOld.shared_cat_id : null,
          rootCreatedBy,
          rootOld.alarm_minute ?? null
        ).run();
        const newRootId = rootRes.meta.last_row_id;
        // 2. 递归子孙: 读原子树(不含 root 本身), 按 sort_order+id 顺序 clone
        const subtree = await this.listSubtree(rootOld.id);
        const others = subtree.filter(r => r.id !== rootOld.id);
        // idMap: 旧 id -> 新 id
        const idMap = new Map();
        idMap.set(rootOld.id, newRootId);
        // pending 模式: 已完成节点整枝跳过(skipIds 含其全部后代, 在拓扑循环中向下传播)
        const onlyPending = cloneMode === 'pending';
        const skipIds = new Set();
        // 保证父在前(listSubtree 返回按 sort_order+id, 但可能同级子在祖先前, 需要拓扑保证)
        // 简单做法: 用 while 循环, 只有父已映射的行才处理; 循环直到全部完成
        let remaining = others.slice();
        while (remaining.length) {
          const next = [];
          for (const r of remaining) {
            if (onlyPending) {
              if (r.done || skipIds.has(r.parent_id)) { skipIds.add(r.id); continue; }
            }
            const newParent = idMap.get(r.parent_id);
            if (newParent == null) { next.push(r); continue; }
            const res = await db.prepare(
              'INSERT INTO todos (user_id, parent_id, title, done, priority, due_date, category, sort_order, share_token, note, done_at, recurrence, recur_interval, recur_nth, recur_weekday, recur_from_id, shared_cat_id, created_by, alarm_minute) VALUES (?, ?, ?, 0, ?, NULL, ?, ?, NULL, ?, NULL, NULL, NULL, NULL, NULL, ?, ?, ?, NULL)'
            ).bind(
              userId, newParent, r.title,
              r.priority != null ? r.priority : null,
              r.category || null,
              r.sort_order != null ? r.sort_order : 0,
              r.note || null,
              r.id,
              rootOld.shared_cat_id != null ? rootOld.shared_cat_id : null,
              r.created_by != null ? r.created_by : null
            ).run();
            idMap.set(r.id, res.meta.last_row_id);
          }
          if (next.length === remaining.length) break; // 防死循环: 存在孤儿则终止(理论上不会发生)
          remaining = next;
        }
        return newRootId;
      },
      // 递归收集某任务的全部后代 id（不含自身），供级联完成/删除
      async collectDescendantIds(id) {
        const all = [];
        let frontier = [id];
        while (frontier.length) {
          const placeholders = frontier.map(() => '?').join(',');
          const { results } = await db.prepare(
            `SELECT id FROM todos WHERE parent_id IN (${placeholders})`
          ).bind(...frontier).all();
          const children = (results || []).map(r => r.id);
          all.push(...children);
          frontier = children;
        }
        return all;
      },
      async remove(idList) {
        if (!idList || idList.length === 0) return;
        const placeholders = idList.map(() => '?').join(',');
        await db.prepare(`DELETE FROM todos WHERE id IN (${placeholders})`).bind(...idList).run();
      },
      // 整棵任务树归属迁移：root + 全部后代统一改 user_id(行归属人) 与 shared_cat_id。
      // 调用方须先完成权限校验并保证 ids 覆盖整树（[rootId, ...collectDescendantIds(rootId)]）；
      // 漏改任一行会导致该行 user_id 与新归属不一致，后续双校验静默失败（勾选/编辑无效但返回成功）。
      // newCatId 为 null 表示移出共享分类回个人清单。
      async reassignSubtree(ids, newOwnerId, newCatId) {
        if (!ids || ids.length === 0) return;
        const placeholders = ids.map(() => '?').join(',');
        await db.prepare(
          `UPDATE todos SET user_id=?, shared_cat_id=? WHERE id IN (${placeholders})`
        ).bind(newOwnerId, newCatId == null ? null : newCatId, ...ids).run();
      },
      async findByShareToken(token) {
        return await db.prepare('SELECT * FROM todos WHERE share_token=?').bind(token).first();
      },
      async setShareToken(id, token) {
        await db.prepare('UPDATE todos SET share_token=? WHERE id=?').bind(token, id).run();
      },
      async clearShareTokens(userId) {
        await db.prepare('UPDATE todos SET share_token=NULL WHERE user_id=?').bind(userId).run();
      },
      // 某顶层任务及其全部后代（递归子树），供免密页展示
      async listSubtree(rootId) {
        const { results } = await db.prepare(
          `WITH RECURSIVE sub(id) AS (
             SELECT id FROM todos WHERE id=?
             UNION ALL
             SELECT t.id FROM todos t JOIN sub ON t.parent_id = sub.id
           )
           SELECT t.*,
                  COALESCE(NULLIF(cu.nickname, ''), cu.username) AS created_by_name,
                  COALESCE(NULLIF(du.nickname, ''), du.username) AS done_by_name
             FROM todos t
             JOIN sub ON t.id = sub.id
             LEFT JOIN users cu ON cu.id = t.created_by
             LEFT JOIN users du ON du.id = t.done_by
            ORDER BY t.sort_order, t.id`
        ).bind(rootId).all();
        return results || [];
      },
      // 图表原始数据（按截止日逐天直接计数，不做历史反推，结果不可能为负）：
      //   tree       —— 同范围全部任务行 { id, parent_id, due(自身截止日,可空), child_due, done, done10(完成日), title }，
      //                 service 层只取末端叶子, 有效截止日=自身 due 优先否则沿 parent 链继承最近祖先 due
      //                 （与清单 countStats / 日报同口径, 逐级门控下父+子不重复计数）；
      //                 并做"已完成祖先收编"：父任务完成后其下未逐个勾选的叶子也视为在祖先完成日完成
      //                 （与列表/日报的完成祖先剪枝同口径）；title 同时用于钻取明细的祖先面包屑
      // 完成量不再由 SQL 聚合：service 层逐行按"自身完成日 / 收编祖先完成日"归桶，
      // 数字与钻取明细同源（取消勾选的一条路径会在 done=0 时残留 done_at，逐行判定带 done=1 不受影响）
      // 可见口径与列表 listVisibleForUser 一致：本人个人任务(user_id=? 且无 shared_cat_id)
      // 并上「我加入的共享分类」全部任务（我是 owner 或 editor）；共享任务 user_id 恒为分类 owner，
      // 不能只按 user_id 过滤，否则成员看不到、owner 把任务移入共享后也会从曲线消失。
      // idList 传入则仅统计这些 id（单清单 /t/:token 子树图）。
      // scope='owned' 时只取本人拥有的任务（含本人共享分类，排除他人共享给我的），免密报告/分析用；
      // 默认 'visible' 为登录态口径（个人 + 我加入的共享分类）。
      // offsetHours 保留兼容调用签名，此口径下不再使用
      // 返回 { tree: [{id,parent_id,due,child_due,done,done10,title}] }
      async chartRaw(userId, offsetHours = 8, idList = null, scope = 'visible') {
        let scopeSql, args;
        if (idList && idList.length) {
          scopeSql = `id IN (${idList.map(() => '?').join(',')})`;
          args = idList;
        } else if (scope === 'owned') {
          scopeSql = `user_id=?`;
          args = [userId];
        } else {
          scopeSql = `((user_id=? AND shared_cat_id IS NULL)
                    OR shared_cat_id IN (SELECT cat_id FROM todo_shared_cat_members WHERE user_id=?))`;
          args = [userId, userId];
        }
        const treeQ = await db.prepare(
          `SELECT id, parent_id, due_date AS due, child_due, done AS done, substr(done_at, 1, 10) AS done10, title
           FROM todos WHERE ${scopeSql}`
        ).bind(...args).all();
        // 仅返回全量 tree: 末端叶子 + 有效截止日(自身优先否则继承祖先)由 service 层派生,
        // 逐级门控下父与子不再各算一条
        return { tree: treeQ.results || [] };
      }
    },

    // ==================== 统一文件（元数据；本体在 env.FILES: R2/磁盘，key 前缀按 source 分 todo/user） ====================
    file: {
      // r: { owner_uid, source('todo'|'user'), todo_id?, uploader_uid?, file_token, origin_name, mime, size, is_image, ref_kind? }
      async create(r) {
        const res = await db.prepare(
          `INSERT INTO files (owner_uid, source, todo_id, uploader_uid, file_token, origin_name, mime, size, is_image, ref_kind)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          r.owner_uid, r.source || 'user', r.todo_id == null ? null : r.todo_id,
          r.uploader_uid == null ? null : r.uploader_uid,
          r.file_token, r.origin_name, r.mime == null ? null : r.mime,
          r.size, r.is_image ? 1 : 0, r.ref_kind == null ? null : r.ref_kind
        ).run();
        return res.meta && res.meta.last_row_id;
      },
      // 免密下载只认全局唯一 file_token，不限来源
      async findByToken(token) {
        return (await db.prepare(
          `SELECT id, owner_uid, source, todo_id, uploader_uid, file_token, origin_name, mime, size, is_image, created_at
           FROM files WHERE file_token=?`
        ).bind(token).first()) || null;
      },
      // 访问计数：免密下载接口每次 GET 递增并记录最后访问时间
      async touchAccess(token) {
        await db.prepare(
          `UPDATE files SET access_count = access_count + 1, last_access_at = datetime('now')
           WHERE file_token=?`
        ).bind(token).run();
      },
      async findById(id) {
        return (await db.prepare(
          `SELECT id, owner_uid, source, todo_id, uploader_uid, file_token, origin_name, mime, size, is_image, created_at
           FROM files WHERE id=?`
        ).bind(id).first()) || null;
      },
      // 覆盖上传: file_token/链接不变, 仅同步本体替换后的元数据(文件名/类型/大小/图片标志)
      async updateContent(id, u) {
        await db.prepare(
          `UPDATE files SET origin_name=?, mime=?, size=?, is_image=? WHERE id=?`
        ).bind(
          u.origin_name, u.mime == null ? null : u.mime, u.size, u.is_image ? 1 : 0, id
        ).run();
      },
      // 任务附件查询统一带 source='todo' 过滤，杜绝跨来源串数据
      async listByTodo(id) {
        const q = await db.prepare(
          `SELECT id, owner_uid, source, todo_id, uploader_uid, file_token, origin_name, mime, size, is_image, created_at
           FROM files WHERE source='todo' AND todo_id=? ORDER BY id`
        ).bind(id).all();
        return q.results || [];
      },
      async listByTodoIds(ids) {
        if (!ids || !ids.length) return [];
        const ph = ids.map(() => '?').join(',');
        const q = await db.prepare(
          `SELECT id, owner_uid, source, todo_id, uploader_uid, file_token, origin_name, mime, size, is_image, created_at
           FROM files WHERE source='todo' AND todo_id IN (${ph}) ORDER BY id`
        ).bind(...ids).all();
        return q.results || [];
      },
      // 超管占用统计：按 source 分组计数/计大小，总数由 api 层汇总
      async stats() {
        const q = await db.prepare(
          `SELECT source, COUNT(*) AS cnt, COALESCE(SUM(size),0) AS bytes
           FROM files GROUP BY source`
        ).all();
        return q.results || [];
      },
      // 超管文件列表（倒序分页），LEFT JOIN users 带归属用户名
      // filters：owner=归属用户名片段（纯数字额外按 uid 精确，覆盖用户已删的遗留行）、
      // kind=image|file（is_image）、name=文件名片段；多条件 AND，空值不过滤
      async listForAdmin({ limit = 50, offset = 0, owner = '', kind = '', name = '' } = {}) {
        const cols = 'f.id, f.owner_uid, f.source, f.todo_id, f.uploader_uid, f.file_token, f.origin_name, f.mime, f.size, f.is_image, f.access_count, f.last_access_at, f.created_at';
        // LIKE 片段转义 % _ / 并走 ESCAPE '/'，与 pushLog 域模糊查询同惯例；值全部参数化
        const escLike = s => String(s).replace(/[/%_]/g, ch => '/' + ch);
        const where = [];
        const args = [];
        if (name) {
          where.push("f.origin_name LIKE ? ESCAPE '/'");
          args.push('%' + escLike(name) + '%');
        }
        if (owner) {
          if (/^\d+$/.test(owner)) {
            where.push("(u.username LIKE ? ESCAPE '/' OR f.owner_uid = ?)");
            args.push('%' + escLike(owner) + '%', parseInt(owner, 10));
          } else {
            where.push("u.username LIKE ? ESCAPE '/'");
            args.push('%' + escLike(owner) + '%');
          }
        }
        if (kind === 'image' || kind === 'file') {
          where.push('f.is_image = ?');
          args.push(kind === 'image' ? 1 : 0);
        }
        const whereSql = where.length ? ' WHERE ' + where.join(' AND ') : '';
        const rowsQ = await db.prepare(
          `SELECT ${cols}, u.username AS owner_name
           FROM files f LEFT JOIN users u ON u.id = f.owner_uid${whereSql}
           ORDER BY f.id DESC LIMIT ? OFFSET ?`
        ).bind(...args, limit, offset).all();
        const totalQ = await db.prepare(
          `SELECT COUNT(*) AS c FROM files f LEFT JOIN users u ON u.id = f.owner_uid${whereSql}`
        ).bind(...args).first();
        return { rows: rowsQ.results || [], total: totalQ ? totalQ.c : 0 };
      },
      // 按归属用户+编辑框标记取文件（source='user' 附件自动清理候选行）
      // 某用户拥有的全部文件（todo 附件 + user 图片），删除用户时删本体用
      async listByOwner(ownerUid) {
        const q = await db.prepare(
          `SELECT id, owner_uid, source, todo_id, file_token, origin_name, mime, size, is_image, created_at
             FROM files WHERE owner_uid=? ORDER BY id`
        ).bind(ownerUid).all();
        return q.results || [];
      },
      async listByOwnerRef(ownerUid, refKind) {
        const q = await db.prepare(
          `SELECT id, owner_uid, source, todo_id, uploader_uid, file_token, origin_name, mime, size, is_image, created_at
           FROM files WHERE source='user' AND owner_uid=? AND ref_kind=? ORDER BY id`
        ).bind(ownerUid, refKind).all();
        return q.results || [];
      },
      // 按任务+标记取备注文件（source='todo' 备注自动清理候选行）
      async listByTodoRef(todoId, refKind) {
        const q = await db.prepare(
          `SELECT id, owner_uid, source, todo_id, uploader_uid, file_token, origin_name, mime, size, is_image, created_at
           FROM files WHERE source='todo' AND todo_id=? AND ref_kind=? ORDER BY id`
        ).bind(todoId, refKind).all();
        return q.results || [];
      },
      // 全量 file_token（孤儿扫描差集用）
      async allTokens() {
        const q = await db.prepare(`SELECT file_token FROM files`).all();
        return (q.results || []).map(r => r.file_token);
      },
      async findByIds(ids) {
        if (!ids || !ids.length) return [];
        const ph = ids.map(() => '?').join(',');
        const q = await db.prepare(
          `SELECT id, owner_uid, source, todo_id, uploader_uid, file_token, origin_name, mime, size, is_image, created_at
           FROM files WHERE id IN (${ph})`
        ).bind(...ids).all();
        return q.results || [];
      },
      async removeByIds(ids) {
        if (!ids || !ids.length) return;
        const ph = ids.map(() => '?').join(',');
        await db.prepare(`DELETE FROM files WHERE id IN (${ph})`).bind(...ids).run();
      }
    },

    // ==================== Todo 共享分类 ====================
    // 共享维度是 category 分类: 一个分类一行(邀请码 code 并入), 成员表物理删除模型(退出=DELETE 行)
    // 分类下任务 todos.user_id 恒为分类 owner, todos.shared_cat_id 指向分类
    sharedCat: {
      // 建分类: 分类行(含邀请码) + owner 成员行
      async createCat(ownerUserId, name, code) {
        const res = await db.prepare(
          'INSERT INTO todo_shared_cats (owner_user_id, name, code) VALUES (?, ?, ?)'
        ).bind(ownerUserId, name, code).run();
        const catId = res.meta.last_row_id;
        await db.prepare(
          `INSERT INTO todo_shared_cat_members (cat_id, user_id, role) VALUES (?, ?, 'owner')`
        ).bind(catId, ownerUserId).run();
        return catId;
      },
      async findCatById(catId) {
        return await db.prepare('SELECT * FROM todo_shared_cats WHERE id=?').bind(catId).first();
      },
      async findCatByCode(code) {
        return await db.prepare('SELECT * FROM todo_shared_cats WHERE code=?').bind(code).first();
      },
      async updateCatCode(catId, code) {
        await db.prepare('UPDATE todo_shared_cats SET code=? WHERE id=?').bind(code, catId).run();
      },
      // 成员校验: 返回成员行(含 role), 非成员 null
      async findMember(catId, userId) {
        return await db.prepare(
          'SELECT * FROM todo_shared_cat_members WHERE cat_id=? AND user_id=?'
        ).bind(catId, userId).first();
      },
      // 加入: 幂等, 退出后再加入直接插入(UNIQUE(cat_id,user_id) 防并发重复)
      async addMember(catId, guestUserId) {
        await db.prepare(
          `INSERT OR IGNORE INTO todo_shared_cat_members (cat_id, user_id, role) VALUES (?, ?, 'editor')`
        ).bind(catId, guestUserId).run();
      },
      // 分类成员(附用户名/昵称), owner 排最前
      async listMembers(catId) {
        const { results } = await db.prepare(
          `SELECT m.id, m.cat_id, m.user_id, m.role, m.joined_at,
                  u.username, u.nickname
           FROM todo_shared_cat_members m JOIN users u ON u.id = m.user_id
           WHERE m.cat_id = ? ORDER BY m.role = 'owner' DESC, m.id`
        ).bind(catId).all();
        return results || [];
      },
      // 踢人 / 退出: 物理删除成员行(任务数据保留, 归属 owner)
      async removeMember(catId, userId) {
        await db.prepare(
          'DELETE FROM todo_shared_cat_members WHERE cat_id=? AND user_id=?'
        ).bind(catId, userId).run();
      },
      // 我参与的分类: 分类名、owner 昵称、我的角色、成员数; owner 视角附带邀请码
      async listMyCats(userId) {
        const { results } = await db.prepare(
          `SELECT m.cat_id, m.role, m.joined_at,
                  c.name AS cat_name,
                  u.username AS owner_username, u.nickname AS owner_nickname,
                  (SELECT COUNT(*) FROM todo_shared_cat_members WHERE cat_id = m.cat_id) AS member_count,
                  c.code AS invite_code
           FROM todo_shared_cat_members m
           JOIN todo_shared_cats c ON c.id = m.cat_id
           JOIN users u ON u.id = c.owner_user_id
           WHERE m.user_id = ?
           ORDER BY m.joined_at DESC`
        ).bind(userId).all();
        return results || [];
      },
      // 解散分类: 任务摘掉分类标签(保留在 owner 名下变个人任务), 再清理成员与分类行
      async deleteCatCascade(catId) {
        await db.prepare('UPDATE todos SET shared_cat_id=NULL WHERE shared_cat_id=?').bind(catId).run();
        await db.prepare('DELETE FROM todo_shared_cat_members WHERE cat_id=?').bind(catId).run();
        await db.prepare('DELETE FROM todo_shared_cats WHERE id=?').bind(catId).run();
      }
    },

    // ==================== 全局设置 ====================
    settings: {
      async get(key) {
        const row = await db.prepare('SELECT value FROM app_settings WHERE key = ?').bind(key).first();
        return row ? row.value : null;
      },
      async set(key, value) {
        await db.prepare(
          `INSERT INTO app_settings (key, value) VALUES (?, ?)
           ON CONFLICT(key) DO UPDATE SET value=excluded.value`
        ).bind(key, value).run();
      }
    },

    // ==================== WebDAV 备份日志 ====================
    backupLog: {
      // 成功 upsert: 同 filename 覆盖为最新成功状态, 清掉 error
      async upsertSuccess(filename, size) {
        await db.prepare(`
          INSERT INTO webdav_backup_logs (filename, size, status, error)
          VALUES (?, ?, 'success', NULL)
          ON CONFLICT(filename) DO UPDATE SET
            size=excluded.size, status='success', error=NULL, created_at=datetime('now')
        `).bind(filename, size).run();
      },
      // 失败 upsert: size 未知置 NULL, 记录截断后的错误信息
      async upsertFail(filename, error) {
        await db.prepare(`
          INSERT INTO webdav_backup_logs (filename, size, status, error)
          VALUES (?, NULL, 'fail', ?)
          ON CONFLICT(filename) DO UPDATE SET
            status='fail', error=excluded.error, created_at=datetime('now')
        `).bind(filename, String(error).slice(0, 500)).run();
      },
      // 全部记录(保留清理事实源, 含失败), 按 id 倒序(与 created_at 同序)
      async listAll() {
        const { results } = await db.prepare(`
          SELECT id, filename, created_at FROM webdav_backup_logs ORDER BY id DESC
        `).all();
        return results || [];
      },
      // 最近历史(页面用)
      async listRecent(limit = 30) {
        const { results } = await db.prepare(`
          SELECT id, filename, size, status, error, created_at FROM webdav_backup_logs
          ORDER BY id DESC LIMIT ?
        `).bind(limit).all();
        return results || [];
      },
      async delete(id) {
        await db.prepare('DELETE FROM webdav_backup_logs WHERE id = ?').bind(id).run();
      },
      // 一键清空全部日志（不影响 WebDAV 上已上传的备份文件）
      async clear() {
        await db.prepare('DELETE FROM webdav_backup_logs').run();
      }
    },

    // ==================== 推送日志 ====================
    // 每次真正调用 sendNotification 都记一条; 无自动清理, 靠超管画面按区间手动删除
    pushLog: {
      /**
       * 写一条推送日志
       * @param {Object} r - { user_id, module, channel_id?, channel_name?, channel_type?, format?, trigger_by?, success, error? }
       */
      async add(r) {
        await db.prepare(
          `INSERT INTO push_log
           (user_id, module, channel_id, channel_name, channel_type, format, trigger_by, success, error)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          r.user_id, r.module,
          r.channel_id == null ? null : r.channel_id,
          r.channel_name == null ? null : r.channel_name,
          r.channel_type == null ? null : r.channel_type,
          r.format == null ? null : r.format,
          r.trigger_by || 'cron',
          r.success ? 1 : 0,
          r.error ? String(r.error).slice(0, 500) : null
        ).run();
      },
      /**
       * 分页读取; 支持按 module / username(账号模糊) / success 过滤; 列表带 username 便于展示
       * @param {Object} opts - { module?, username?, success?, limit=100, offset=0 }
       * @returns {Promise<{ rows, total }>}
       */
      async list(opts = {}) {
        const where = [];
        const args = [];
        if (opts.module) { where.push('l.module = ?'); args.push(opts.module); }
        if (opts.username) {
          // 转义 LIKE 通配符 / 下划线，按账号片段模糊匹配
          const kw = String(opts.username).replace(/[/%_]/g, ch => '/' + ch);
          where.push("l.user_id IN (SELECT id FROM users WHERE username LIKE ? ESCAPE '/')");
          args.push('%' + kw + '%');
        }
        if (opts.success != null && opts.success !== '') {
          where.push('l.success = ?');
          args.push(opts.success == 1 || opts.success === true ? 1 : 0);
        }
        const wh = where.length ? ('WHERE ' + where.join(' AND ')) : '';
        const limit = Math.min(500, Math.max(1, parseInt(opts.limit, 10) || 100));
        const offset = Math.max(0, parseInt(opts.offset, 10) || 0);
        const rowsQ = await db.prepare(
          `SELECT l.*, u.username FROM push_log l LEFT JOIN users u ON u.id = l.user_id
           ${wh} ORDER BY l.id DESC LIMIT ? OFFSET ?`
        ).bind(...args, limit, offset).all();
        const totalQ = await db.prepare(
          `SELECT COUNT(*) AS c FROM push_log l ${wh}`
        ).bind(...args).first();
        return { rows: rowsQ.results || [], total: totalQ ? totalQ.c : 0 };
      },
      /**
       * 按 created_at 区间统计条数 (用于删除前二次确认)
       * @param {Object} range - { from?: 'YYYY-MM-DD HH:mm:ss', to?: 'YYYY-MM-DD HH:mm:ss' } UTC
       */
      async countRange({ from, to } = {}) {
        const where = [], args = [];
        if (from) { where.push('created_at >= ?'); args.push(from); }
        if (to)   { where.push('created_at <= ?'); args.push(to); }
        const wh = where.length ? 'WHERE ' + where.join(' AND ') : '';
        const row = await db.prepare(`SELECT COUNT(*) AS c FROM push_log ${wh}`).bind(...args).first();
        return row ? row.c : 0;
      },
      /**
       * 按 created_at 区间删除
       * 安全兜底: from/to 都没传时返回 0, 防止全表清空
       * @returns {Promise<number>} 实际删除条数
       */
      async deleteRange({ from, to } = {}) {
        const where = [], args = [];
        if (from) { where.push('created_at >= ?'); args.push(from); }
        if (to)   { where.push('created_at <= ?'); args.push(to); }
        if (!where.length) return 0;
        const res = await db.prepare(
          `DELETE FROM push_log WHERE ${where.join(' AND ')}`
        ).bind(...args).run();
        return res.meta ? (res.meta.changes || 0) : 0;
      }
    },

    // ==================== AI 通用行级固定守卫 ====================
    aiRows: {
      config(kind) {
        const cfg = AI_ROW_CONFIGS[kind];
        if (!cfg) throw new Error('unknown AI row kind');
        return cfg;
      },
      buildGuard(kind, { id, ownerId, expected, expectedColumns = null, extraSql = '', extraParams = [] }) {
        const cfg = this.config(kind);
        const columns = expectedColumns || cfg.columns;
        const where = [`id = ?`, `${cfg.owner} = ?`];
        const params = [id, ownerId];
        for (const column of columns) {
          if (!cfg.columns.includes(column)) throw new Error('invalid AI expected column');
          if (!expected || !Object.prototype.hasOwnProperty.call(expected, column)) {
            throw new Error('missing AI expected value');
          }
          const value = expected[column];
          if (value === null || value === undefined) where.push(`${column} IS NULL`);
          else {
            where.push(`${column} = ?`);
            params.push(value);
          }
        }
        if (extraSql) {
          where.push(`(${extraSql})`);
          params.push(...extraParams);
        }
        const whereSql = where.join(' AND ');
        return {
          whereSql,
          params,
          receiptSql: `EXISTS (SELECT 1 FROM ${cfg.table} WHERE ${whereSql})`
        };
      },
      buildUpdate(kind, fields, guard) {
        const cfg = this.config(kind);
        const entries = Object.entries(fields || {}).filter(([column, value]) =>
          value !== undefined && cfg.writable.includes(column));
        if (!entries.length) throw new Error('no AI writable fields');
        const sets = entries.map(([column]) => `${column} = ?`).join(', ');
        const values = entries.map(([, value]) => value);
        return db.prepare(
          `UPDATE ${cfg.table} SET ${sets} WHERE ${guard.whereSql}`
        ).bind(...values, ...guard.params);
      },
      buildDelete(kind, guard) {
        const cfg = this.config(kind);
        return db.prepare(`DELETE FROM ${cfg.table} WHERE ${guard.whereSql}`)
          .bind(...guard.params);
      },
      // 资产钱包删除需要在同一事务内先清月度记录；两条业务语句共用钱包行守卫。
      buildDeleteWalletRecordsStatement(walletId, ownerId, guard) {
        const cfg = this.config('wallet');
        return db.prepare(
          `DELETE FROM wallet_records WHERE wallet_id = ? AND user_id = ?
             AND EXISTS (SELECT 1 FROM ${cfg.table} WHERE ${guard.whereSql})`
        ).bind(walletId, ownerId, ...guard.params);
      },
      // 待办整棵子树删除：ids 由服务端递归收集；EXISTS 重新校验根任务旧值与权限。
      buildDeleteTodosStatement(ids, rootId, guard) {
        const placeholders = ids.map(() => '?').join(',');
        return db.prepare(
          `DELETE FROM todos WHERE id IN (${placeholders})
             AND EXISTS (SELECT 1 FROM todos root WHERE root.id = ? AND ${guard.whereSql})`
        ).bind(...ids, rootId, ...guard.params);
      }
    },

    // ==================== AI 通用写请求收据 ====================
    aiAction: {
      async findByKey(requestKey) {
        return await db.prepare(
          'SELECT request_key, auth_uid, dc_uid, module, action, request_hash, created_at FROM ai_action_requests WHERE request_key = ?'
        ).bind(requestKey).first();
      },
      /**
       * 构造可与业务写入同 batch 的收据语句。
       * guardSql 只能传模块内固定 SQL 谓词，用户值一律放 guardParams；收据与业务语句必须使用同一守卫。
       * 默认普通 INSERT：并发同 request_key 的唯一键冲突会让整个 batch 回滚，调用方随后回查并比较 hash。
       * ignoreConflict=true 仅用于预置/测试等不需要借冲突回滚业务事务的场景，严格 AI 写入不要使用。
       */
      buildInsertStatement(
        { requestKey, authUid, dcUid, module, action, requestHash },
        { guardSql = '', guardParams = [], ignoreConflict = false } = {}
      ) {
        const columns = '(request_key, auth_uid, dc_uid, module, action, request_hash)';
        const values = [requestKey, authUid, dcUid, module, action, requestHash];
        const conflict = ignoreConflict ? ' ON CONFLICT(request_key) DO NOTHING' : '';
        if (guardSql) {
          return db.prepare(`INSERT INTO ai_action_requests ${columns}
            SELECT ?, ?, ?, ?, ?, ? WHERE ${guardSql}${conflict}`)
            .bind(...values, ...guardParams);
        }
        return db.prepare(`INSERT INTO ai_action_requests ${columns}
          VALUES (?, ?, ?, ?, ?, ?)${conflict}`)
          .bind(...values);
      },
      async insertIgnore(args) {
        return await this.buildInsertStatement(args, { ignoreConflict: true }).run();
      },
      async batch(statements) {
        return await db.batch(statements);
      }
    },

    // ==================== AI 持久会话（按登录用户隔离）====================
    aiConversation: {
      // 供 API 层回传保留上限，避免上限常量散落多处
      max: AI_CONVERSATION_KEEP,
      /** 最近 limit 条按 id 升序返回（内部倒序取再反转），只取展示与上下文所需列 */
      async listLatest(authUid, limit) {
        const requested = Number(limit);
        const take = Number.isFinite(requested) && requested > 0
          ? Math.min(Math.floor(requested), AI_CONVERSATION_KEEP)
          : AI_CONVERSATION_KEEP;
        const { results } = await db.prepare(
          `SELECT role, content, created_at FROM (
             SELECT id, role, content, created_at FROM ai_conversation
              WHERE auth_uid = ? ORDER BY id DESC LIMIT ${take}
           ) ORDER BY id ASC`
        ).bind(authUid).all();
        return results || [];
      },
      /** 最近 limit 条原文并带 id，供滚动摘要计算保留窗口 cutoff */
      async listRecentWithId(authUid, limit) {
        const requested = Number(limit);
        const take = Number.isFinite(requested) && requested > 0
          ? Math.min(Math.floor(requested), AI_CONVERSATION_KEEP)
          : 10;
        const { results } = await db.prepare(
          `SELECT id, role, content FROM (
             SELECT id, role, content FROM ai_conversation
              WHERE auth_uid = ? ORDER BY id DESC LIMIT ${take}
           ) ORDER BY id ASC`
        ).bind(authUid).all();
        return results || [];
      },
      /** 读取游标之后、保留窗口 cutoff 之前的旧消息；limit 仅接受内部整数 1..40 */
      async listBatchForSummary(authUid, { afterId, beforeId, limit } = {}) {
        const after = Math.max(0, Math.floor(Number(afterId) || 0));
        const before = Math.max(0, Math.floor(Number(beforeId) || 0));
        if (before <= after) return [];
        const requested = Math.floor(Number(limit) || 40);
        const take = Math.min(40, Math.max(1, requested));
        const { results } = await db.prepare(
          `SELECT id, role, content FROM ai_conversation
            WHERE auth_uid = ? AND id > ? AND id < ?
            ORDER BY id ASC LIMIT ${take}`
        ).bind(authUid, after, before).all();
        return results || [];
      },
      /** 无摘要行时返回确定的空状态，调用方无需处理 null */
      async getSummaryState(authUid) {
        const row = await db.prepare(
          'SELECT summary, summarized_through_id FROM ai_conversation_summary WHERE auth_uid = ?'
        ).bind(authUid).first();
        if (!row) return { summary: '', summarized_through_id: 0 };
        return {
          summary: typeof row.summary === 'string' ? row.summary : '',
          summarized_through_id: Number(row.summarized_through_id) || 0
        };
      },
      /** CAS 保存：仅 expectedCursor=0 可新建，或当前游标仍等于 expectedCursor 时更新 */
      async saveSummaryStateCas(authUid, { summary, throughId, expectedCursor }) {
        const normalizedThrough = Number(throughId);
        if (!Number.isSafeInteger(normalizedThrough) || normalizedThrough <= 0) {
          throw new Error('summary throughId must be a positive integer');
        }
        const expected = Math.max(0, Math.floor(Number(expectedCursor) || 0));
        const text = typeof summary === 'string' ? summary.trim() : '';
        const normalized = text.length > AI_CONVERSATION_SUMMARY_MAX
          ? text.slice(0, AI_CONVERSATION_SUMMARY_MAX)
          : text;
        const res = await db.prepare(
          `INSERT INTO ai_conversation_summary
             (auth_uid, summary, summarized_through_id, updated_at)
           SELECT ?, ?, ?, datetime('now')
           WHERE ? = 0
              OR EXISTS (
                SELECT 1 FROM ai_conversation_summary WHERE auth_uid = ?
              )
           ON CONFLICT(auth_uid) DO UPDATE SET
             summary = excluded.summary,
             summarized_through_id = excluded.summarized_through_id,
             updated_at = datetime('now')
           WHERE ai_conversation_summary.summarized_through_id = ?`
        ).bind(authUid, normalized, normalizedThrough, expected, authUid, expected).run();
        return !!(res.meta && res.meta.changes);
      },
      /** 插入一条并在同一 batch 内裁剪该用户最旧记录；非法角色与空白正文直接跳过 */
      async append({ authUid, role, content }) {
        if (!AI_CONVERSATION_ROLES.has(role)) return null;
        const text = typeof content === 'string' ? content.trim() : '';
        if (!text) return null;
        const normalized = text.length > AI_CONVERSATION_CONTENT_MAX
          ? text.slice(0, AI_CONVERSATION_CONTENT_MAX)
          : text;
        const insert = db.prepare(
          'INSERT INTO ai_conversation (auth_uid, role, content) VALUES (?, ?, ?)'
        ).bind(authUid, role, normalized);
        // 子查询在删除前求值：保留含本次插入在内的最新 KEEP 条，其余旧记录删除
        const trim = db.prepare(
          `DELETE FROM ai_conversation
            WHERE auth_uid = ?
              AND id NOT IN (
                SELECT id FROM ai_conversation WHERE auth_uid = ?
                ORDER BY id DESC LIMIT ${AI_CONVERSATION_KEEP}
              )`
        ).bind(authUid, authUid);
        return await db.batch([insert, trim]);
      },
      /** 删除全部原文并清空摘要；游标推进到删除前 max(id)，防止在途旧摘要复活 */
      async clear(authUid) {
        const maxRow = await db.prepare(
          'SELECT COALESCE(MAX(id), 0) AS max_id FROM ai_conversation WHERE auth_uid = ?'
        ).bind(authUid).first();
        const maxId = Number(maxRow && maxRow.max_id) || 0;
        let targetCursor = maxId;
        if (!targetCursor) {
          const stateRow = await db.prepare(
            'SELECT summarized_through_id FROM ai_conversation_summary WHERE auth_uid = ?'
          ).bind(authUid).first();
          targetCursor = Number(stateRow && stateRow.summarized_through_id) || 0;
        }
        const removed = db.prepare(
          'DELETE FROM ai_conversation WHERE auth_uid = ?'
        ).bind(authUid);
        const resetSummary = db.prepare(
          `INSERT INTO ai_conversation_summary
             (auth_uid, summary, summarized_through_id, updated_at)
           VALUES (?, '', ?, datetime('now'))
           ON CONFLICT(auth_uid) DO UPDATE SET
             summary = '',
             summarized_through_id = excluded.summarized_through_id,
             updated_at = datetime('now')`
        ).bind(authUid, targetCursor);
        const results = await db.batch([removed, resetSummary]);
        const res = results && results[0];
        return res && res.meta ? (res.meta.changes || 0) : 0;
      }
    },

    // ==================== 数据备份与恢复（全量导入导出，仅超管）====================
    // 表名动态取自 sqlite_master 并经标识符白名单校验，值全部参数绑定，无 SQL 注入；
    // D1 与 docker shim 通用。
    backup: {
      /**
       * 全量导出：逐表 SELECT *，返回 { 表名: [行...] }
       * 范围为全部用户表，仅排除 SQLite 内部表与 log/logs 结尾的运行日志表。
       * @returns {Promise<Object>}
       */
      async dumpTables() {
        const tables = await listUserTables(db);
        const out = {};
        for (const t of tables) {
          const { results } = await db.prepare(`SELECT * FROM ${t}`).all();
          out[t] = results || [];
        }
        return out;
      },
      /**
       * 全量覆盖导入：反序清空备份涉及的表 → 正序插入（显式带原始 id，保外键关系）。
       * 待恢复表 = 备份中有 ∩ 目标库实际存在 ∩ 非日志表 ∩ 合法标识符；
       * 备份中没有的表（运行日志、目标库独有表）保留不动。表顺序按外键依赖拓扑排序
       * （父表先于子表），不再依赖硬编码表清单，新增表自动支持。
       * 按目标库 PRAGMA table_info 实际列与备份行取交集，新旧版本列差异自动兼容
       * （备份多出的列丢弃；目标有而备份缺的列走默认值/NULL）。
       * DELETE 全部排在语句序列最前，随后按拓扑正序插入；todos 按 id 升序
       * 保证自引用父行先于子行。分块 batch 提交（块内事务），操作幂等、失败可重新导入。
       * @param {Object} tables - { 表名: [行...] }
       * @returns {Promise<Object>} 各表导入行数
       */
      async restoreTables(tables) {
        if (!tables || typeof tables !== 'object') throw new Error('备份数据格式不正确');
        // 目标库实际存在的用户表（含日志表，仅用于存在性交集）
        const dbSet = new Set(await listUserTables(db, false));
        // 待恢复表：备份中有数组数据、目标库存在、非日志表、标识符合法（防表名注入）
        const want = Object.keys(tables).filter(
          t => IDENT_RE.test(t) && !isLogTable(t) && dbSet.has(t) && Array.isArray(tables[t])
        );
        // 外键拓扑排序：查 PRAGMA foreign_key_list 得父表，DFS 保证父表排在子表前
        const parents = {};
        for (const t of want) {
          const { results } = await db.prepare(`PRAGMA foreign_key_list(${t})`).all();
          parents[t] = (results || [])
            .map(r => r.table)
            .filter(p => want.includes(p));
        }
        const ordered = [];
        const visited = new Set();
        const visit = (t) => {
          if (visited.has(t)) return; // 已访问（含环防御，正常库无环）
          visited.add(t);
          for (const p of parents[t]) visit(p);
          ordered.push(t);
        };
        for (const t of want) visit(t);
        // 目标库各表实际列
        const colsOf = {};
        for (const t of ordered) {
          const { results } = await db.prepare(`PRAGMA table_info(${t})`).all();
          colsOf[t] = (results || []).map(c => c.name);
        }
        const stmts = [];
        const counts = {};
        // 1) 反序清表（子表先、父表后，避免外键违约）；备份未涉及的表不动
        for (let i = ordered.length - 1; i >= 0; i--) {
          stmts.push(db.prepare(`DELETE FROM ${ordered[i]}`));
        }
        // 2) 正序插入
        for (const t of ordered) {
          const cols = colsOf[t];
          const rows = tables[t];
          counts[t] = rows.length;
          if (!cols.length || !rows.length) continue; // 目标库无此列或无数据
          const ph = cols.map(() => '?').join(', ');
          const sql = `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${ph})`;
          // todos 自引用 parent_id：按 id 升序，父行先插
          const sorted = (t === 'todos')
            ? [...rows].sort((a, b) => ((a.id || 0) - (b.id || 0)))
            : rows;
          for (const row of sorted) {
            const vals = cols.map(c => (row[c] === undefined ? null : row[c]));
            stmts.push(db.prepare(sql).bind(...vals));
          }
        }
        // 3) 分块提交（顺序切分，DELETE 在前）。
        // 每块作为独立事务，开头先 defer 外键检查到事务提交：D1 在隐式事务内逐语句强制外键，
        // "全删→逐行插"的中间态（父行缺位/子行仍在）会立即报 FOREIGN KEY constraint failed；
        // defer 后仅在提交时校验，此时整块数据已一致。docker(better-sqlite3) 同为标准 SQLite
        // 事务级 pragma，行为一致。
        for (let i = 0; i < stmts.length; i += BACKUP_CHUNK) {
          const chunk = [
            db.prepare('PRAGMA defer_foreign_keys = on'),
            ...stmts.slice(i, i + BACKUP_CHUNK)
          ];
          await db.batch(chunk);
        }
        return counts;
      }
    },

    // ==================== 数据共享（家庭/团队）====================
    // 主人生成邀请(share_invites, 含短码+模块集), 家人凭码加入(share_members);
    // 数据不搬家仍归主人, 家人在被授权模块内读写主人那套数据。
    share: {
      // ---- 邀请（主人视角）----
      // 一人一码：每个主人至多一条有效邀请；重新生成 = 换新码 + 更新模块（成员关系保留）
      async createInvite(ownerUserId, { code, modules, note }) {
        const res = await db.prepare(
          'INSERT INTO share_invites (code, owner_user_id, modules, note) VALUES (?, ?, ?, ?)'
        ).bind(code, ownerUserId, modules, note || null).run();
        return res.meta.last_row_id;
      },
      // 主人当前唯一有效邀请（无则 null）
      async findActiveInviteByOwner(ownerUserId) {
        return await db.prepare(
          'SELECT * FROM share_invites WHERE owner_user_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1'
        ).bind(ownerUserId).first();
      },
      // 更新邀请：换新码 + 调整模块/备注（成员按 invite_id 关联，不受影响）
      async updateInvite(id, { code, modules, note }) {
        await db.prepare(
          'UPDATE share_invites SET code = ?, modules = ?, note = ? WHERE id = ?'
        ).bind(code, modules, note || null, id).run();
      },
      // 仅重置码（不改模块）
      async updateInviteCode(id, code) {
        await db.prepare('UPDATE share_invites SET code = ? WHERE id = ?').bind(code, id).run();
      },
      async listInvitesByOwner(ownerUserId) {
        const { results } = await db.prepare(
          'SELECT * FROM share_invites WHERE owner_user_id = ? ORDER BY id DESC'
        ).bind(ownerUserId).all();
        return results || [];
      },
      // 凭码找有效邀请（已撤销/已删除的查不到）
      async findInviteByCode(code) {
        return await db.prepare(
          'SELECT * FROM share_invites WHERE code = ? AND revoked_at IS NULL'
        ).bind(code).first();
      },
      async findInviteById(id) {
        return await db.prepare('SELECT * FROM share_invites WHERE id = ?').bind(id).first();
      },
      // 物理删除邀请及其全部成员关系（撤销邀请用）
      async deleteInviteCascade(inviteId) {
        await db.prepare('DELETE FROM share_members WHERE invite_id = ?').bind(inviteId).run();
        await db.prepare('DELETE FROM share_invites WHERE id = ?').bind(inviteId).run();
      },
      // 物理清理某主人所有已作废（revoked）的历史邀请及其成员关系，保证列表不留废码
      async purgeRevokedInvitesByOwner(ownerUserId) {
        await db.prepare(
          `DELETE FROM share_members WHERE invite_id IN
             (SELECT id FROM share_invites WHERE owner_user_id = ? AND revoked_at IS NOT NULL)`
        ).bind(ownerUserId).run();
        await db.prepare(
          'DELETE FROM share_invites WHERE owner_user_id = ? AND revoked_at IS NOT NULL'
        ).bind(ownerUserId).run();
      },

      // ---- 成员关系 ----
      // 加入：幂等。物理删除模型下退出即删行，重加直接插入；INSERT OR IGNORE 防并发重复
      async addMember({ invite_id, owner_user_id, guest_user_id }) {
        await db.prepare(
          `INSERT OR IGNORE INTO share_members (invite_id, owner_user_id, guest_user_id, role)
           VALUES (?, ?, ?, 'editor')`
        ).bind(invite_id, owner_user_id, guest_user_id).run();
      },
      // 某邀请下的成员（附加入者用户名/昵称）
      async listMembersByInvite(inviteId) {
        const { results } = await db.prepare(
          `SELECT m.id, m.invite_id, m.owner_user_id, m.guest_user_id, m.role,
                  m.joined_at, u.username, u.nickname
           FROM share_members m JOIN users u ON u.id = m.guest_user_id
           WHERE m.invite_id = ? ORDER BY m.id`
        ).bind(inviteId).all();
        return results || [];
      },
      async findMemberById(id) {
        return await db.prepare('SELECT * FROM share_members WHERE id = ?').bind(id).first();
      },
      // 踢人 / 自己退出：物理删除成员行（业务数据保留在主人处）
      async deleteMember(id) {
        await db.prepare('DELETE FROM share_members WHERE id = ?').bind(id).run();
      },

      // ---- 加入方（guest 视角）----
      // 我加入的有效共享（未退出、邀请未撤销），附主人信息与模块集
      async listMyShares(guestUserId) {
        const { results } = await db.prepare(
          `SELECT m.id AS member_id, m.invite_id, m.owner_user_id, m.joined_at,
                  i.code, i.modules, i.note,
                  u.username AS owner_username, u.nickname AS owner_nickname
           FROM share_members m
           JOIN share_invites i ON i.id = m.invite_id
           JOIN users u ON u.id = m.owner_user_id
           WHERE m.guest_user_id = ? AND m.revoked_at IS NULL AND i.revoked_at IS NULL
           ORDER BY m.id DESC`
        ).bind(guestUserId).all();
        return results || [];
      },
      // 鉴权：guest 对 owner 是否存在有效共享关系，返回含 modules 的行；无则 null
      async findActiveShare(guestUserId, ownerUserId) {
        return await db.prepare(
          `SELECT m.id AS member_id, m.invite_id, i.modules
           FROM share_members m
           JOIN share_invites i ON i.id = m.invite_id
           WHERE m.guest_user_id = ? AND m.owner_user_id = ?
             AND m.revoked_at IS NULL AND i.revoked_at IS NULL
           LIMIT 1`
        ).bind(guestUserId, ownerUserId).first();
      }
    },

    // ==================== AI 能力共享（独立于数据共享）====================
    // 分享者把自己的 AI 配置借给成员使用；成员数据仍归属各自账号。
    // 邀请一人一码（owner_user_id 唯一），成员对唯一（owner, member），均软撤销可复活。
    aiShare: {
      // 创建或刷新邀请：已有行（含已撤销）换新码并复活；返回邀请 id
      async createInvite(ownerUserId, code) {
        const existing = await db.prepare(
          'SELECT id FROM ai_share_invites WHERE owner_user_id = ?'
        ).bind(ownerUserId).first();
        if (existing) {
          await db.prepare(
            'UPDATE ai_share_invites SET code = ?, revoked_at = NULL WHERE id = ?'
          ).bind(code, existing.id).run();
          return existing.id;
        }
        const res = await db.prepare(
          'INSERT INTO ai_share_invites (owner_user_id, code) VALUES (?, ?)'
        ).bind(ownerUserId, code).run();
        return res.meta.last_row_id;
      },
      async findInviteByOwner(ownerUserId) {
        return await db.prepare(
          'SELECT * FROM ai_share_invites WHERE owner_user_id = ?'
        ).bind(ownerUserId).first();
      },
      // 凭码找有效邀请（已撤销的查不到）
      async findInviteByCode(code) {
        return await db.prepare(
          'SELECT * FROM ai_share_invites WHERE code = ? AND revoked_at IS NULL'
        ).bind(code).first();
      },
      // 重置码：旧码立即失效，成员关系保留
      async resetInviteCode(id, code) {
        await db.prepare(
          'UPDATE ai_share_invites SET code = ? WHERE id = ?'
        ).bind(code, id).run();
      },
      // 撤销邀请：旧码失效 + 该分享者全部有效成员移出（软撤销，重新创建邀请不复活旧成员）
      async revokeInvite(id) {
        const inv = await db.prepare(
          'SELECT owner_user_id FROM ai_share_invites WHERE id = ?'
        ).bind(id).first();
        if (!inv) return;
        await db.batch([
          db.prepare(
            "UPDATE ai_share_invites SET revoked_at = datetime('now') WHERE id = ?"
          ).bind(id),
          db.prepare(
            "UPDATE ai_share_members SET revoked_at = datetime('now') WHERE owner_user_id = ? AND revoked_at IS NULL"
          ).bind(inv.owner_user_id)
        ]);
      },
      // 添加成员：幂等；已撤销行复活并刷新加入时间
      async addMember(ownerUserId, memberUserId) {
        await db.prepare(
          'INSERT OR IGNORE INTO ai_share_members (owner_user_id, member_user_id) VALUES (?, ?)'
        ).bind(ownerUserId, memberUserId).run();
        await db.prepare(
          `UPDATE ai_share_members SET revoked_at = NULL, joined_at = datetime('now')
           WHERE owner_user_id = ? AND member_user_id = ? AND revoked_at IS NOT NULL`
        ).bind(ownerUserId, memberUserId).run();
      },
      // 某分享者的有效成员（附用户名/昵称）
      async listMembersByOwner(ownerUserId) {
        const { results } = await db.prepare(
          `SELECT m.id, m.owner_user_id, m.member_user_id, m.joined_at, u.username, u.nickname
           FROM ai_share_members m JOIN users u ON u.id = m.member_user_id
           WHERE m.owner_user_id = ? AND m.revoked_at IS NULL
           ORDER BY m.id`
        ).bind(ownerUserId).all();
        return results || [];
      },
      async findMemberById(id) {
        return await db.prepare('SELECT * FROM ai_share_members WHERE id = ?').bind(id).first();
      },
      // 移出成员（软撤销，保留行供 addMember 复活）
      async removeMember(id) {
        await db.prepare(
          "UPDATE ai_share_members SET revoked_at = datetime('now') WHERE id = ? AND revoked_at IS NULL"
        ).bind(id).run();
      },
      // 成员的有效共享来源：成员关系与邀请均未撤销；多条时取最新加入的一条
      async findActiveMembership(memberUserId) {
        return await db.prepare(
          `SELECT m.id AS member_id, m.owner_user_id, m.joined_at,
                  u.username AS owner_username, u.nickname AS owner_nickname
           FROM ai_share_members m
           JOIN ai_share_invites i ON i.owner_user_id = m.owner_user_id
           JOIN users u ON u.id = m.owner_user_id
           WHERE m.member_user_id = ? AND m.revoked_at IS NULL AND i.revoked_at IS NULL
           ORDER BY m.id DESC LIMIT 1`
        ).bind(memberUserId).first();
      }
    }
  };
}

export { createD1Adapter };
