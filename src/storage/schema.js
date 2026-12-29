/**
 * D1 自动建表 / 增量迁移（Cloudflare 部署用）
 *
 * 背景：wrangler deploy 自动预置创建的是空 D1，不会执行 migrations。
 * Worker 首次请求 / 定时唤醒时按 migrations/*.sql 顺序补齐结构，与 Docker 启动迁移
 * （docker/migrate.mjs）执行同一套文件、共用同一张 _migrations 去重表，零命令体验对齐。
 *
 * Workers 运行时无文件系统、不能 readdir，.sql 以文本模块形式进入：
 *  - Cloudflare：wrangler.toml 的 Text 模块规则把 .sql 构建期内联为字符串；
 *  - Node 宿主：docker/server.mjs 入口注册 docker/sql-loader.mjs 提供同语义默认导入。
 *
 * 新增 migrations/000N_xxx.sql 后，必须在下方 MIGRATIONS 列表追加 import 与登记行，
 * 否则该文件不会被打包、Worker 侧不会执行（静态打包固有限制；Docker 侧仍会扫盘执行）。
 */

import sql0001 from '../../migrations/0001_init.sql';
import sql0002 from '../../migrations/0002_todo_auto_parent.sql';
import sql0003 from '../../migrations/0003_todo_attachments.sql';
import sql0004 from '../../migrations/0004_files.sql';
import sql0005 from '../../migrations/0005_motto.sql';
import sql0006 from '../../migrations/0006_motto_freq.sql';
import sql0007 from '../../migrations/0007_todo_alarm_minute.sql';
import sql0008 from '../../migrations/0008_todo_view_list.sql';
import sql0009 from '../../migrations/0009_todo_bg.sql';
import sql0010 from '../../migrations/0010_webdav_backup.sql';
import sql0011 from '../../migrations/0011_default_home.sql';
import sql0012 from '../../migrations/0012_file_ref_kind.sql';
import sql0013 from '../../migrations/0013_file_access_count.sql';
import sql0014 from '../../migrations/0014_quicklogin_button.sql';
import sql0015 from '../../migrations/0015_archive_fund_wallet.sql';
import sql0016 from '../../migrations/0016_asset_analysis.sql';
import sql0017 from '../../migrations/0017_fund_archive_events.sql';
import sql0018 from '../../migrations/0018_fund_archive_event_unique.sql';
import sql0019 from '../../migrations/0019_todo_view_opts.sql';
import sql0020 from '../../migrations/0020_user_email.sql';
import sql0021 from '../../migrations/0021_weight_friends.sql';
import sql0022 from '../../migrations/0022_weight_friend_visible_default_off.sql';
import sql0023 from '../../migrations/0023_weight_member_self.sql';
import sql0024 from '../../migrations/0024_weight_team.sql';
import sql0025 from '../../migrations/0025_weight_team_resign_cleanup.sql';
import sql0026 from '../../migrations/0026_user_login_limit.sql';
import sql0027 from '../../migrations/0027_user_money_mask_default.sql';
import sql0028 from '../../migrations/0028_wallet_owner_name.sql';
import sql0029 from '../../migrations/0029_ai_user_settings.sql';
import sql0030 from '../../migrations/0030_todo_client_request.sql';
import sql0031 from '../../migrations/0031_ai_action_requests.sql';
import sql0032 from '../../migrations/0032_ai_user_protocol.sql';
import sql0033 from '../../migrations/0033_ai_conversation.sql';
import sql0034 from '../../migrations/0034_ai_conversation_summary.sql';
import sql0035 from '../../migrations/0035_ai_share.sql';

// 显式迁移登记表：[文件名, SQL 文本]，数组顺序即执行顺序（新增 000N 时在此追加）
const MIGRATIONS = [
  ['0001_init.sql', sql0001],
  ['0002_todo_auto_parent.sql', sql0002],
  ['0003_todo_attachments.sql', sql0003],
  ['0004_files.sql', sql0004],
  ['0005_motto.sql', sql0005],
  ['0006_motto_freq.sql', sql0006],
  ['0007_todo_alarm_minute.sql', sql0007],
  ['0008_todo_view_list.sql', sql0008],
  ['0009_todo_bg.sql', sql0009],
  ['0010_webdav_backup.sql', sql0010],
  ['0011_default_home.sql', sql0011],
  ['0012_file_ref_kind.sql', sql0012],
  ['0013_file_access_count.sql', sql0013],
  ['0014_quicklogin_button.sql', sql0014],
  ['0015_archive_fund_wallet.sql', sql0015],
  ['0016_asset_analysis.sql', sql0016],
  ['0017_fund_archive_events.sql', sql0017],
  ['0018_fund_archive_event_unique.sql', sql0018],
  ['0019_todo_view_opts.sql', sql0019],
  ['0020_user_email.sql', sql0020],
  ['0021_weight_friends.sql', sql0021],
  ['0022_weight_friend_visible_default_off.sql', sql0022],
  ['0023_weight_member_self.sql', sql0023],
  ['0024_weight_team.sql', sql0024],
  ['0025_weight_team_resign_cleanup.sql', sql0025],
  ['0026_user_login_limit.sql', sql0026],
  ['0027_user_money_mask_default.sql', sql0027],
  ['0028_wallet_owner_name.sql', sql0028],
  ['0029_ai_user_settings.sql', sql0029],
  ['0030_todo_client_request.sql', sql0030],
  ['0031_ai_action_requests.sql', sql0031],
  ['0032_ai_user_protocol.sql', sql0032],
  ['0033_ai_conversation.sql', sql0033],
  ['0034_ai_conversation_summary.sql', sql0034],
  ['0035_ai_share.sql', sql0035]
];

const MIGRATIONS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS _migrations (
  name       TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

/**
 * 拆分 SQL：剥掉以 -- 开头的整行注释，按 ";" 分句。
 * 与 docker/migrate.mjs#splitSql 同一口径（项目约定注释独立成行、语句内不含分号字符串常量）。
 * 不能直接把带注释的整串交给真实 D1 多语句执行：注释开头的多语句串会报
 * "incomplete input"（better-sqlite3 容忍，本地测不出来）。
 */
function splitSql(text) {
  const cleaned = text
    .split(/\r?\n/)
    .filter(line => !/^\s*--/.test(line))
    .join('\n');
  return cleaned
    .split(';')
    .map(s => s.trim())
    .filter(Boolean);
}

let readyPromise = null;

/**
 * 确保数据库结构最新。每个 isolate 仅查一次 _migrations：全部已应用则后续请求零开销；
 * 有未应用文件（空库 / 老库增量 / 逐条执行中途失败的半库）时逐条独立提交：
 * 不用 batch 单事务——半库补齐时任一语句不兼容会整批回滚永远补不齐；
 * 仅忽略 "already exists/duplicate column"（与 docker/migrate.mjs 同口径），
 * 其他错误照常抛出且不写入 _migrations，允许下次请求重试收敛。
 * @param {Object} env Worker 环境（须含 DB binding）
 */
export async function ensureSchema(env) {
  if (!env || !env.DB) return;
  if (!readyPromise) {
    readyPromise = (async () => {
      await env.DB.prepare(MIGRATIONS_TABLE_SQL).run();
      const rows = await env.DB.prepare('SELECT name FROM _migrations').all();
      const applied = new Set((rows.results || []).map(r => r.name));
      for (const [name, sql] of MIGRATIONS) {
        if (applied.has(name)) continue;
        for (const stmt of splitSql(sql)) {
          try {
            await env.DB.prepare(stmt).run();
          } catch (err) {
            const msg = String((err && err.message) || err);
            if (/already exists|duplicate column/i.test(msg)) continue;
            throw err;
          }
        }
        await env.DB.prepare('INSERT OR IGNORE INTO _migrations (name) VALUES (?)').bind(name).run();
      }
    })().catch(err => { readyPromise = null; throw err; });
  }
  await readyPromise;
}
