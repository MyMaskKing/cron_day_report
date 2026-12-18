/**
 * 资产报表 API
 * 钱包 CRUD、月度记录录入、报表、年度目标、免密录入
 */

import { json, error } from '../router.js';
import { getStorage } from '../storage/adapter.js';
import { requireAuth } from '../auth/middleware.js';
import { generateToken } from '../auth/password.js';
import { buildAssetReportData, calcGoalProgress, resolveInvestment, CREDIT_TYPE } from '../services/asset.service.js';
import { resolveBaseUrl } from '../config.js';
import { requireDataContext } from './share.api.js';
import { getFileStore } from '../storage/file-store.js';
import { pruneRefFiles } from './file.api.js';

const WALLET_TYPES = ['bank', 'alipay', 'wechat', 'investment', 'credit', 'cash'];

/** 北京时区当前月 YYYY-MM */
function currentMonth() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 7);
}
/** 当前年份 */
function currentYear() {
  return currentMonth().slice(0, 4);
}

/** 计算某钱包录入记录字段（投资=输入总资产+收益, 反算本金；其余直接用 balance） */
function resolveRecordFields(type, body) {
  if (type === 'investment') {
    return resolveInvestment(body.total != null ? body.total : body.balance, body.profit);
  }
  return { balance: parseFloat(body.balance) || 0, principal: 0, profit: 0 };
}

// ==================== 钱包 ====================

/** GET /api/asset/wallets  钱包列表 */
async function listWallets({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const wallets = await storage.asset.listWallets(dc.uid);
  return json({ success: true, wallets });
}

/** POST /api/asset/wallets  新建钱包  body: { type, name, owner_name? } */
async function createWallet({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (!WALLET_TYPES.includes(body.type)) return error('钱包类型非法');
  const name = (body.name || '').trim();
  if (!name) return error('请填写钱包名称');
  // 所属人：''=本人；前端下拉选已有人员或当场新加
  const ownerName = (body.owner_name || '').trim().slice(0, 30);
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const id = await storage.asset.createWallet(dc.uid, { type: body.type, name, owner_name: ownerName });
  return json({ success: true, message: '钱包已创建', id });
}

/** PUT /api/asset/wallets/:id  更新钱包  body: { type, name, archived?, owner_name? } */
async function updateWallet({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  if (!WALLET_TYPES.includes(body.type)) return error('钱包类型非法');
  const name = (body.name || '').trim();
  if (!name) return error('请填写钱包名称');
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const w = await storage.asset.findWallet(id);
  if (!w || w.user_id !== dc.uid) return error('钱包不存在', 404);
  // archived / owner_name 未传时保留现值（编辑弹窗之外的调用不会误解封/误改归属）
  const archived = body.archived != null ? !!body.archived : !!w.archived;
  const ownerName = body.owner_name != null ? (body.owner_name || '').trim().slice(0, 30) : (w.owner_name || '');
  await storage.asset.updateWallet(id, dc.uid, { type: body.type, name, owner_name: ownerName, archived });
  return json({ success: true, message: '钱包已更新' });
}

/** PUT /api/asset/owners  人员改名/转移：批量改其名下钱包归属  body: { from, to }（to=''=本人） */
async function transferWalletOwner({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const from = String(body.from == null ? '' : body.from).trim();
  if (!from) return error('原所属人不能为空');
  const to = String(body.to == null ? '' : body.to).trim().slice(0, 30);
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  await storage.asset.updateWalletsOwner(dc.uid, from, to);
  return json({ success: true, message: '所属人已更新' });
}

/** DELETE /api/asset/wallets/:id  删除钱包 */
async function removeWallet({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const w = await storage.asset.findWallet(id);
  if (!w || w.user_id !== dc.uid) return error('钱包不存在', 404);
  await storage.asset.removeWallet(id, dc.uid);
  return json({ success: true, message: '钱包已删除' });
}

/** GET /api/asset/wallets/:id/share-link  获取/生成钱包免密录入链接 */
async function getWalletShareLink({ request, env, params, url }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const id = parseInt(params.id, 10);
  const w = await storage.asset.findWallet(id);
  if (!w || w.user_id !== auth.user_id) return error('钱包不存在', 404);
  let token = w.share_token;
  // reset=1 时强制重置：重新生成 token 覆盖旧值，旧链接立即失效
  if (!token || url.searchParams.get('reset')) {
    token = generateToken();
    await storage.asset.setWalletShareToken(id, token);
  }
  const base = await resolveBaseUrl(storage, env, url);
  return json({ success: true, token, link: `${base}/a/${token}` });
}

// ==================== 记录 ====================

/** POST /api/asset/records  录入某钱包某月记录（新增一条，同钱包同月允许多条）
 * body: { wallet_id, month?, balance? | total?, profit? }
 */
async function saveRecord({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const walletId = parseInt(body.wallet_id, 10);
  const w = await storage.asset.findWallet(walletId);
  if (!w || w.user_id !== dc.uid) return error('钱包不存在', 404);

  const month = body.month || currentMonth();
  if (!/^\d{4}-\d{2}$/.test(month)) return error('月份格式应为 YYYY-MM');
  const fields = resolveRecordFields(w.type, body);
  await storage.asset.addRecord({ wallet_id: walletId, user_id: dc.uid, month, ...fields });
  return json({ success: true, message: '记录已保存' });
}

/** PUT /api/asset/records/:id  按 id 修改某条月度记录（可改月份）
 * body: { balance? | total?, profit?, month? }
 */
async function updateRecord({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const rec = await storage.asset.findRecordById(id);
  if (!rec || rec.user_id !== dc.uid) return error('记录不存在', 404);

  const w = await storage.asset.findWallet(rec.wallet_id);
  if (!w || w.user_id !== dc.uid) return error('钱包不存在', 404);
  const body = await request.json().catch(() => ({}));
  const month = body.month || rec.month;
  if (!/^\d{4}-\d{2}$/.test(month)) return error('月份格式应为 YYYY-MM');
  const fields = resolveRecordFields(w.type, body);
  await storage.asset.updateRecordById(id, dc.uid, { month, ...fields });
  return json({ success: true, message: '记录已更新' });
}

/** DELETE /api/asset/records/:id  删除某条月度记录 */
async function removeRecord({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const id = parseInt(params.id, 10);
  const rec = await storage.asset.findRecordById(id);
  if (!rec || rec.user_id !== dc.uid) return error('记录不存在', 404);
  await storage.asset.removeRecord(id, dc.uid);
  return json({ success: true, message: '记录已删除' });
}

/** GET /api/asset/report  报表数据（月度趋势 + 当前净资产 + 目标进度） */
async function assetReport({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const wallets = await storage.asset.listWallets(dc.uid);
  const records = await storage.asset.listRecords(dc.uid);
  const report = buildAssetReportData(wallets, records);

  const year = currentYear();
  const goalRow = await storage.asset.getGoal(dc.uid, year);
  const goal = goalRow
    ? calcGoalProgress(goalRow.target_amount, report.latest.netWorth)
    : null;

  return json({ success: true, wallets, records, report, year, goal });
}

/** GET /api/asset/goal  读取当年目标 */
async function getGoal({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const year = currentYear();
  const row = await storage.asset.getGoal(dc.uid, year);
  return json({ success: true, year, target_amount: row ? row.target_amount : 0 });
}

/** PUT /api/asset/goal  设置当年目标  body: { target_amount } */
async function setGoal({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => ({}));
  const amount = parseFloat(body.target_amount);
  if (isNaN(amount) || amount < 0) return error('请填写有效目标金额');
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  await storage.asset.setGoal(dc.uid, currentYear(), amount);
  return json({ success: true, message: '目标已保存' });
}

// ==================== 月度异常分析（Markdown 复盘，不参与统计） ====================

const MONTH_RE = /^\d{4}-\d{2}$/;

// 异常分析正文保存/删除后的附件清理（best-effort）：未绑定文件存储或清理失败均不影响保存结果
async function pruneAnalysisFiles(storage, env, uid, content) {
  const files = getFileStore(env);
  if (!files) return;
  try {
    const rows = await storage.file.listByOwnerRef(uid, 'asset_analysis');
    await pruneRefFiles({ storage, files, rows, content });
  } catch { /* 附件清理失败忽略 */ }
}

/** GET /api/asset/analyses  全部月度异常分析（月份倒序） */
async function listAnalyses({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  const analyses = await storage.asset.listAnalyses(dc.uid);
  return json({ success: true, analyses });
}

/** GET /api/asset/analyses/:month  取某月分析（无则 analysis=null） */
async function getAnalysis({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  if (!MONTH_RE.test(params.month)) return error('月份格式应为 YYYY-MM');
  const analysis = await storage.asset.getAnalysis(dc.uid, params.month);
  return json({ success: true, analysis: analysis || null });
}

/** PUT /api/asset/analyses/:month  保存/覆盖某月分析  body: { content } */
async function saveAnalysis({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  if (!MONTH_RE.test(params.month)) return error('月份格式应为 YYYY-MM');
  const body = await request.json().catch(() => ({}));
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) return error('请填写分析内容');
  await storage.asset.upsertAnalysis(dc.uid, params.month, content);
  await pruneAnalysisFiles(storage, env, dc.uid, content);
  return json({ success: true, message: '分析已保存' });
}

/** DELETE /api/asset/analyses/:month  删除某月分析 */
async function removeAnalysis({ request, env, params }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  if (!MONTH_RE.test(params.month)) return error('月份格式应为 YYYY-MM');
  await storage.asset.deleteAnalysis(dc.uid, params.month);
  // 删除后用空正文再对账一次，释放该报告独占的附件
  await pruneAnalysisFiles(storage, env, dc.uid, '');
  return json({ success: true, message: '分析已删除' });
}

// ==================== 免密录入 ====================

/** GET /api/public/asset/:token  免密查看钱包信息（供录入页）+ 当年该钱包月度余额曲线 */
async function publicWalletInfo({ env, params }) {
  const storage = getStorage(env);
  const w = await storage.asset.findWalletByShareToken(params.token);
  if (!w) return error('链接无效或已失效', 404);
  await storage.users.updateLastPublic(w.user_id);
  const month = currentMonth();
  const year = currentYear();
  // 当年该钱包各月余额（同钱包同月多条累加），按月升序，供录入页曲线
  const all = await storage.asset.listRecords(w.user_id);
  const sumByMonth = new Map();
  for (const r of all) {
    if (r.wallet_id !== w.id) continue;
    if (!(r.month || '').startsWith(year)) continue;
    sumByMonth.set(r.month, (sumByMonth.get(r.month) || 0) + (r.balance || 0));
  }
  const series = [...sumByMonth.entries()]
    .sort((a, b) => a[0] < b[0] ? -1 : 1)
    .map(([m, bal]) => ({ month: m, balance: Math.round((bal + Number.EPSILON) * 100) / 100 }));
  return json({
    success: true,
    wallet: { id: w.id, type: w.type, name: w.name, owner_name: w.owner_name || '', archived: w.archived ? 1 : 0 },
    month, year, series
  });
}

/** POST /api/public/asset/:token  免密录入当月记录（新增一条，同月允许多条）
 * body: { balance? | total?, profit? }  月份锁当月
 */
async function publicSaveRecord({ request, env, params }) {
  const storage = getStorage(env);
  const w = await storage.asset.findWalletByShareToken(params.token);
  if (!w) return error('链接无效或已失效', 404);
  const body = await request.json().catch(() => ({}));
  const month = currentMonth();
  const fields = resolveRecordFields(w.type, body);
  await storage.asset.addRecord({ wallet_id: w.id, user_id: w.user_id, month, ...fields });
  return json({ success: true, message: '本月记录已保存' });
}

/** GET /api/public/asset-report/:token  免密查看资产趋势数据
 * token = push_config(module=asset).report_token
 */
async function publicAssetReport({ env, params }) {
  const storage = getStorage(env);
  const row = await storage.push.findByReportToken(params.token);
  if (!row || row.module !== 'asset') return error('链接无效或已失效', 404);
  await storage.users.updateLastPublic(row.user_id);
  const wallets = await storage.asset.listWallets(row.user_id);
  const records = await storage.asset.listRecords(row.user_id);
  const report = buildAssetReportData(wallets, records);
  return json({ success: true, report, wallets, records });
}

// ==================== 安卓小组件 ====================

/**
 * 资产小组件 payload 构造（登录态/公开两口径共用）。
 * 趋势取近 12 个月净资产；信用支付(credit)只进 debt，type_totals 余额为正、端上取负展示负债。
 * @param {string|null} reportToken 非空=公开口径，open_path 走免密报告页 /ar/；空=登录态走 /asset
 */
async function buildAssetWidgetPayload(storage, userId, reportToken = null) {
  const wallets = await storage.asset.listWallets(userId);
  const records = await storage.asset.listRecords(userId);
  const report = buildAssetReportData(wallets, records);

  // 近 12 个月净资产趋势（months 与 netWorthSeries 同序等长）
  const start = Math.max(0, report.months.length - 12);
  const netSeries = report.months
    .slice(start)
    .map((m, i) => ({ month: m, net: report.netWorthSeries[start + i] }));

  const year = currentYear();
  const goalRow = await storage.asset.getGoal(userId, year);
  const goal = goalRow
    ? calcGoalProgress(goalRow.target_amount, report.latest.netWorth)
    : null;

  const typeTotals = report.byTypeTotal.map(t => ({ type: t.type, balance: t.balance }));

  // ＋新建钱包：跳资产页并自动弹新建钱包表单（?add=1 由 ASSET_JS 消费）；新建只能登录态操作，
  // reportToken 公开口径不下发，端上隐藏 ＋（不再提供给默认钱包记账的 /a/ 链接）
  const addPath = reportToken ? null : '/asset?add=1';

  return {
    success: true,
    month: report.latestMonth,
    open_path: reportToken ? `/ar/${reportToken}` : '/asset',
    add_path: addPath,
    latest: {
      assets: report.latest.assets,
      debt: report.latest.debt,
      net_worth: report.latest.netWorth
    },
    net_worth_change: report.netWorthChange,
    prev_month: report.prevMonth,
    net_series: netSeries,
    goal,
    type_totals: typeTotals
  };
}

/** GET /api/asset-widget  登录态小组件数据（遵循 X-Data-As 数据源） */
async function widgetAsset({ request, env }) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const storage = getStorage(env);
  const dc = await requireDataContext(storage, auth, 'asset', request);
  if (dc instanceof Response) return dc;
  return json(await buildAssetWidgetPayload(storage, dc.uid));
}

/** GET /api/public/asset-widget/:token  免密小组件数据（仅认 asset 模块 report_token） */
async function publicWidgetAsset({ env, params }) {
  const storage = getStorage(env);
  const row = await storage.push.findByReportToken(params.token);
  if (!row || row.module !== 'asset') return error('链接无效或已失效', 404);
  await storage.users.updateLastPublic(row.user_id);
  return json(await buildAssetWidgetPayload(storage, row.user_id, params.token));
}

export {
  listWallets, createWallet, updateWallet, transferWalletOwner, removeWallet, getWalletShareLink,
  saveRecord, updateRecord, removeRecord, assetReport, getGoal, setGoal,
  listAnalyses, getAnalysis, saveAnalysis, removeAnalysis,
  publicWalletInfo, publicSaveRecord, publicAssetReport,
  widgetAsset, publicWidgetAsset
};
