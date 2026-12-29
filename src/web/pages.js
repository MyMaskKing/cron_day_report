/**
 * 页面组装：登录、仪表盘、超管用户管理
 * 各功能模块页面（monitor/fund/weight）将在后续阶段补充
 */

import { renderPage, renderTopbar, renderTodoAiEntry, FAVICON_SVG } from './layout.js';
import {
  LOGIN_JS, DASHBOARD_JS, ADMIN_JS, SETUP_JS, MONITOR_JS, FUND_JS, PUBLIC_BUY_JS,
  WEIGHT_JS, PUBLIC_WEIGHT_JS, SETTINGS_JS, ASSET_JS, PUBLIC_ASSET_JS, CHANNELS_JS,
  WEIGHT_REPORT_JS, ASSET_REPORT_JS, FUND_REPORT_JS,
  TODO_JS, PUBLIC_TODO_JS, TODO_REPORT_JS, TODO_COLLAB_JS, STORAGE_ADMIN_JS,
  DOWNLOAD_JS
} from './assets.js';

// ============ 统一 SVG 图标(currentColor 描边, 替代微信 X5 内核 emoji 失渲染) ============
// 仅用于 pages.js 里的服务端 HTML 拼接; 前端 JS 用的另一份在 assets.js COMMON_JS 的 window.ICO
// UI 图标性质的 emoji 全部换 SVG; 情绪表情(🎉🔥😄等)保留, 即使失渲染中文语义仍完整
const ICO_KEY    = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>';
const ICO_CARDS  = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>';
const ICO_TREE   = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M12 2v6"/><path d="M12 8l-4 4v4"/><path d="M12 8l4 4v4"/><circle cx="12" cy="2" r="1"/><circle cx="8" cy="16" r="2"/><circle cx="16" cy="16" r="2"/><circle cx="12" cy="20" r="2"/></svg>';
const ICO_FOLDER = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
const ICO_MENU   = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>';
const ICO_CLOSE  = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
const ICO_PLUS   = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';
const ICO_WRENCH = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:5px;"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>';
const ICO_VIEW_CARD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="14" height="14" rx="2"/><path d="M8 2h12a2 2 0 0 1 2 2v12"/></svg>';
// 滑条调节：显示选项按钮（分组/隐藏已完成），与 Feather 图标族同风格
const ICO_SLIDERS = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>';
// 功能型图标补充（Feather/lucide 风 currentColor 描边）：替代同名 emoji，防微信 X5 内核失渲染
const ICO_REFRESH = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>';
const ICO_NOTE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
const ICO_LIGHTBULB = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>';
const ICO_USERS = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
const ICO_BAR_CHART = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>';
const ICO_SMARTPHONE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>';
const ICO_UPLOAD = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>';
const ICO_TROPHY = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>';
const ICO_SCALE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>';
const ICO_WALLET = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>';
const ICO_TRENDING = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>';
const ICO_CLIPBOARD = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg>';
const ICO_WARN = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
// 网站品牌图标（与 favicon 同源，自带渐变圆角底）：登录页两处替代火箭 emoji，按场景给两个尺寸
const ICO_BRAND_SM = FAVICON_SVG.replace('<svg ', '<svg width="16" height="16" style="flex:none;" ');
const ICO_BRAND_LG = FAVICON_SVG.replace('<svg ', '<svg width="22" height="22" style="vertical-align:-5px;margin-right:6px;" ');

/**
 * 待办全屏视图首屏 loading（四个全屏页复用）：
 *   .fs-load-boot  纸飞机环（B，冷启动）：与 favicon 同源的开口环 + 晨光点，纸飞机沿环飞行，纯 CSS/SMIL 自启动
 *   .fs-load-skel  卡片骨架（A，失败重试等整列表重载）：JS 200ms 延迟挂载，快请求无感
 *   .fs-load-fail  失败态：错误文案 + 重新加载
 * 状态切换/收尾由 assets.js 的 todoFsBootFinish / todoFsBootFail 控制，样式在 layout.js。
 */
const TODO_FS_LOADING_HTML = `<div id="todoFsLoading" class="todo-fs-loading">
  <div class="fs-load-boot" role="status" aria-label="正在加载">
    <div class="fs-orbit">
      <svg width="96" height="96" viewBox="0 0 96 96" fill="none" aria-hidden="true">
        <defs><linearGradient id="fsOrbitG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style="stop-color:var(--fs-ring-from)"/><stop offset="1" style="stop-color:var(--fs-ring-to)"/>
        </linearGradient></defs>
        <path class="fs-orbit-ring" d="M 75.6 34.8 A 34 34 0 1 0 81.9 58.1" stroke="url(#fsOrbitG)" stroke-width="3.5" stroke-linecap="round"/>
        <circle class="fs-orbit-dot" cx="78.5" cy="29" r="4" fill="var(--fs-ring-dot)"/>
        <g>
          <animateMotion dur="2.1s" repeatCount="indefinite" path="M 75.6 34.8 A 34 34 0 1 1 75.45 34.95" rotate="auto"/>
          <path d="M-6.5 -5 L 8 0 L -6.5 5 L -3 0 Z" fill="var(--fs-plane-fill)" stroke="var(--fs-plane-stroke)" stroke-width="1.3" stroke-linejoin="round"/>
          <path d="M-6.5 -5 L -3 0 L -6.5 5 M-3 0 L 8 0" fill="none" stroke="var(--fs-plane-stroke)" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>
        </g>
      </svg>
    </div>
    <div class="fs-boot-text">正在翻开今天的清单…</div>
    <div class="fs-boot-bar" aria-hidden="true"><i></i></div>
  </div>
  <div class="fs-load-skel" aria-hidden="true">
    <div class="fs-skel-card"><div class="fs-skel-line w60"></div><div class="fs-skel-chips"><span></span><span></span><span></span></div></div>
    <div class="fs-skel-card"><div class="fs-skel-line w40"></div><div class="fs-skel-line w90"></div><div class="fs-skel-chips"><span></span></div></div>
    <div class="fs-skel-card"><div class="fs-skel-line w60"></div><div class="fs-skel-chips"><span></span><span></span></div></div>
  </div>
  <div class="fs-load-fail" role="alert">
    <div class="fs-fail-msg" id="todoFsFailMsg">清单没加载出来</div>
    <button type="button" class="btn" id="todoFsRetry">重新加载</button>
  </div>
</div>`;

/**
 * 免密待办页注入链接主人的视图循环偏好（JSON script，不显示），供页面脚本启动时读取；
 * 背景偏好不经此处，由 renderPage 直出 data-bg。'<' 转义防 </script> 截断（与下载页 dlData 同口径）。
 */
function todoOwnerPrefsScript(prefs) {
  const list = prefs && Array.isArray(prefs.viewList) ? prefs.viewList : [];
  const json = JSON.stringify({ todo_view_list: list }).replace(/</g, '\\u003c');
  return `<script type="application/json" id="todoOwnerPrefs">${json}<\/script>`;
}

/** 初始化超管页 */
function setupPage() {
  const body = `<main class="login-wrap" id="mainContent" tabindex="-1">
    <div class="card">
      <h1>${ICO_WRENCH}系统初始化</h1>
      <p class="muted" style="text-align:center;margin-bottom:16px;">创建第一个超级管理员账号</p>
      <div id="msg" class="msg"></div>
      <form id="setupForm">
        <label for="su">超管用户名 (3-32位)</label>
        <input id="su" autocomplete="username" required>
        <label for="sp">密码 (至少6位)</label>
        <input id="sp" type="password" autocomplete="new-password" required>
        <div id="tokenField" style="display:none;">
          <label for="st">初始化令牌 (ADMIN_BOOTSTRAP_TOKEN)</label>
          <input id="st" autocomplete="off">
        </div>
        <button class="btn" style="width:100%;" type="submit">创建超管</button>
      </form>
    </div>
  </main>`;
  return renderPage({ title: '系统初始化', body, scripts: ['page-setup.js'] });
}

/** 登录 / 注册页 */
function loginPage() {
  // 日报样卡内联图标：ICO_* 常量 14px 尺寸写死且带 inline style，不适合 34px 图标盒，故按同一 stroke 风格内联
  const ric = (inner) => '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  const eyeSvg = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';

  // 今日生活日报样卡：登录页营销主角，静态演示数据，不接任何账号真实数据。
  // details 原生折叠：默认 open 保证宽屏与无 JS 环境可见；窄屏由 LOGIN_JS 启动时移除 open 折叠为摘要条
  const report = `<details class="auth-report-wrap" open>
      <summary class="auth-mini">
        <strong>今日生活日报</strong>
        <span class="auth-mini-text">3 件待办 · 体重 64.2kg · 基金 +128.40</span>
        <span class="auth-mini-more"></span>
      </summary>
      <div class="auth-report-stack">
        <div class="auth-card-back" aria-hidden="true"></div>
        <article class="auth-report" aria-label="今日生活日报示例">
          <div class="auth-report-head">
            <div class="auth-report-title">${ric('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 10h8M8 14h5"/>')}今日生活日报</div>
            <span class="auth-report-sample">示例数据</span>
          </div>
          <div class="auth-rline">
            <span class="auth-ric">${ric('<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>')}</span>
            <span class="auth-rmain">
              <span class="auth-rlabel">待办</span>
              <span class="auth-rval">今天 3 件 · 已完成 2 件</span>
              <span class="auth-progress" role="img" aria-label="完成进度 67%"><i style="width:67%"></i></span>
            </span>
          </div>
          <div class="auth-rline">
            <span class="auth-ric">${ric('<path d="M12 3v18M5 7h14M7 21h10"/>')}</span>
            <span class="auth-rmain">
              <span class="auth-rlabel">体重</span>
              <span class="auth-rval">64.2 kg</span>
            </span>
            <span class="auth-rsub auth-down">▼ 0.2 较昨日</span>
          </div>
          <div class="auth-rline">
            <span class="auth-ric">${ric('<path d="M3 17l6-6 4 4 8-8"/><path d="M17 7h4v4"/>')}</span>
            <span class="auth-rmain">
              <span class="auth-rlabel">基金持仓</span>
              <span class="auth-rval">+128.40 元</span>
            </span>
            <span class="auth-rsub auth-up">▲ +1.12%</span>
          </div>
          <div class="auth-rline">
            <span class="auth-ric">${ric('<path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1H3z"/><path d="M3 8v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8"/><path d="M12 12v5"/>')}</span>
            <span class="auth-rmain">
              <span class="auth-rlabel">净资产 · 年度目标</span>
              <span class="auth-rval">¥128,430</span>
              <span class="auth-progress" role="img" aria-label="年度目标完成 64%"><i style="width:64%"></i></span>
            </span>
            <span class="auth-rsub">64%</span>
          </div>
          <div class="auth-report-foot">
            <span class="auth-chip auth-chip--time">每天 09:00 自动送达</span>
            <span class="auth-chip">企业微信</span>
            <span class="auth-chip">邮件</span>
            <span class="auth-chip">Webhook</span>
          </div>
        </article>
      </div>
    </details>`;

  const hero = `<aside class="auth-hero">
      <div class="auth-brandrow">
        <span class="auth-logo">${ICO_BRAND_SM}</span>
        <span class="auth-word">生活清单</span>
        <span class="auth-badge">协作 · 定时推送</span>
      </div>
      <h1 class="auth-headline">你的生活日报，到点自动送达</h1>
      <p class="auth-sub">待办、体重、基金、资产和网站监控汇成一份简报，准时推送到企业微信、邮件或 Webhook；家人凭免密链接一起填写，数据始终留在你自己的实例里。</p>
      ${report}
    </aside>`;

  // 单主按钮：任何时刻面板上只有一个实心提交按钮，登录/注册切换走底部文字链接，避免两个"登录"按钮撞样式
  const panel = `<section class="auth-panel">
      <h2 class="auth-panel-title" id="authModeTitle">欢迎回来</h2>
      <p class="auth-panel-hint" id="authModeHint">登录后继续管理你的生活清单</p>
      <div id="regLimitMsg" style="display:none;margin-bottom:14px;padding:10px 12px;border:1px solid var(--border-strong);background:var(--surface-2);border-radius:var(--r-md);"></div>
      <div id="msg" class="msg"></div>
      <form id="loginForm">
        <label for="lu">用户名或邮箱</label>
        <input id="lu" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="用户名 / 注册邮箱" required>
        <label for="lp">密码</label>
        <div class="auth-pw">
          <input id="lp" type="password" autocomplete="current-password" enterkeyhint="done" required>
          <button type="button" class="auth-eye" id="eyeLogin" aria-pressed="false" aria-label="显示密码">${eyeSvg}</button>
        </div>
        <button class="btn auth-submit" type="submit">登录</button>
        <div class="auth-formlinks">
          <a href="/forgot-password">忘记密码？</a>
          <a href="/change-password">凭原密码修改密码</a>
        </div>
        <p class="auth-switch">还没有账号？<a href="#" id="goReg">立即注册</a></p>
      </form>
      <form id="regForm" style="display:none;">
        <label for="ru">用户名 (3-32位，登录用)</label>
        <input id="ru" required autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next">
        <label for="rn">昵称 (显示用，可选)</label>
        <input id="rn" placeholder="留空则同用户名" enterkeyhint="next">
        <label for="rem">邮箱 (选填，用于找回密码)</label>
        <input id="rem" type="email" autocomplete="email" placeholder="选填；填写后需邮箱验证码验证" enterkeyhint="next">
        <div id="regCodeBox" style="display:none;">
          <label for="rec">邮箱验证码</label>
          <div class="row">
            <input id="rec" inputmode="numeric" maxlength="6" placeholder="6 位数字" autocomplete="one-time-code" enterkeyhint="next">
            <button type="button" class="btn gray" id="regSendCode" style="white-space:nowrap;">发送验证码</button>
          </div>
        </div>
        <label for="rp">密码 (至少6位)</label>
        <div class="auth-pw">
          <input id="rp" type="password" autocomplete="new-password" required enterkeyhint="next">
          <button type="button" class="auth-eye" id="eyeReg" aria-pressed="false" aria-label="显示密码">${eyeSvg}</button>
        </div>
        <label for="rp2">确认密码</label>
        <input id="rp2" type="password" autocomplete="new-password" required enterkeyhint="done">
        <button class="btn auth-submit" type="submit">注册</button>
        <p class="auth-switch">已有账号？<a href="#" id="goLogin">返回登录</a></p>
      </form>
      <div class="auth-divider">其他入口</div>
      <nav class="auth-foot" aria-label="辅助入口">
        <a href="/download">${ICO_SMARTPHONE}下载 Android App</a>
        <a href="#" id="lgPreviewBtn">${ICO_BAR_CHART}先看看界面与日报效果</a>
      </nav>
    </section>`;

  const body = `<main class="auth-stage" id="mainContent" tabindex="-1">${hero}${panel}</main>`;
  return renderPage({ title: '登录', body, scripts: ['page-login.js'] });
}

/** 免登录修改密码页（凭原密码，成功后回登录页） */
function changePasswordPage() {
  const body = `<main class="login-wrap" id="mainContent" tabindex="-1">
    <div class="card">
      <h1>${ICO_KEY}修改密码</h1>
      <p class="muted" style="text-align:center;margin-bottom:16px;">凭原密码设置新密码，修改成功后请重新登录</p>
      <div id="cpMsg" class="msg"></div>
      <form id="cpForm">
        <label for="cu">用户名</label>
        <input id="cu" autocomplete="username" required>
        <label for="cop">原密码</label>
        <input id="cop" type="password" autocomplete="current-password" required>
        <label for="cnp">新密码 (至少6位)</label>
        <input id="cnp" type="password" autocomplete="new-password" required>
        <label for="cnp2">确认新密码</label>
        <input id="cnp2" type="password" autocomplete="new-password" required>
        <button class="btn" style="width:100%;" type="submit">确认修改</button>
        <div style="text-align:center;margin-top:12px;"><a href="/login" class="muted">← 返回登录</a></div>
        <div style="text-align:center;margin-top:8px;"><a href="/forgot-password" class="muted">忘记密码？通过邮箱找回</a></div>
      </form>
    </div>
  </main>`;
  return renderPage({ title: '修改密码', body, scripts: ['page-change-password.js'] });
}

/** 忘记密码页：输入注册邮箱发送账号名 + 重置链接邮件 */
function forgotPasswordPage() {
  const body = `<main class="login-wrap" id="mainContent" tabindex="-1">
    <div class="card">
      <h1>${ICO_KEY}找回密码</h1>
      <p class="muted" style="text-align:center;margin-bottom:16px;">输入注册时填写的邮箱，我们将把登录账号与重置密码链接发送给你</p>
      <div id="fpMsg" class="msg"></div>
      <form id="fpForm">
        <label for="fpe">注册邮箱</label>
        <input id="fpe" type="email" autocomplete="email" required>
        <button class="btn" style="width:100%;" type="submit">发送重置邮件</button>
        <div style="text-align:center;margin-top:12px;"><a href="/change-password" class="muted">← 返回修改密码</a></div>
      </form>
    </div>
  </main>`;
  return renderPage({ title: '找回密码', body, scripts: ['page-forgot-password.js'] });
}

/** 重置密码落地页：从邮件链接进入，token 有效时设置新密码 */
function resetPasswordPage() {
  const body = `<main class="login-wrap" id="mainContent" tabindex="-1">
    <div class="card">
      <h1>${ICO_KEY}设置新密码</h1>
      <div id="rpMsg" class="msg"></div>
      <div id="rpLoading" class="muted" style="text-align:center;padding:12px 0;">正在校验重置链接…</div>
      <div id="rpInvalid" style="display:none;">
        <p style="text-align:center;color:var(--danger);">重置链接无效或已过期（链接 1 小时内有效且仅可使用一次）。</p>
        <div style="text-align:center;margin-top:12px;"><a class="btn" href="/forgot-password">重新申请重置邮件</a></div>
      </div>
      <form id="rpForm" style="display:none;">
        <label for="rnp">新密码 (至少6位)</label>
        <input id="rnp" type="password" autocomplete="new-password" required>
        <label for="rnp2">确认新密码</label>
        <input id="rnp2" type="password" autocomplete="new-password" required>
        <button class="btn" style="width:100%;" type="submit">确认重置</button>
      </form>
    </div>
  </main>`;
  return renderPage({ title: '设置新密码', body, scripts: ['page-reset-password.js'] });
}

/** 仪表盘：今日概览（KPI 数据由 page-dashboard.js 聚合现有只读接口） */
function dashboardPage(user) {
  // 入口图标: 内联 SVG (24x24, currentColor stroke), 避免内置浏览器老旧 emoji 字体缺字
  // 精简功能入口（主模块由侧栏/底栏承载）；channels 与侧栏 SIDE_ICONS.channels 同路径
  const NAV_ICONS = {
    monitor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>',
    channels: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2.5"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>',
    admin:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>'
  };
  const body = renderTopbar(user, 'dashboard') + `<main class="container" id="mainContent" tabindex="-1">
    <div class="card dash-hero dash-story">
      <div class="dash-story__main">
        <div class="dash-story__top">
          <h2 id="welcome">仪表盘</h2>
          <p class="muted" id="dashDate" style="margin:0;"></p>
        </div>
        <div class="dash-story__title" id="dashStoryTitle">正在整理今天的节奏…</div>
        <p class="dash-story__sub" id="dashStorySub">待办、体重与资产数据加载中</p>
      </div>
      <div class="dash-ring-box" aria-hidden="true">
        <svg width="64" height="64" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="26" fill="none" stroke="var(--brand-tint)" stroke-width="7"/>
          <circle id="dashTodoRing" cx="32" cy="32" r="26" fill="none" stroke="var(--brand-strong)" stroke-width="7" stroke-linecap="round"
            stroke-dasharray="163.36" stroke-dashoffset="163.36" transform="rotate(-90 32 32)" style="transition:stroke-dashoffset .35s ease;"/>
          <text id="dashTodoRingTxt" x="32" y="36" text-anchor="middle" font-size="13" font-weight="800" fill="var(--text-strong)">—</text>
        </svg>
        <div class="dash-ring-meta">
          <strong>今日待办推进</strong>
          <span id="dashTodoRingSub">计算中…</span>
        </div>
      </div>
    </div>

    <div class="dash-kpis">
      <div class="dash-kpi">
        <div class="dash-kpi__label">今天要做的</div>
        <div class="dash-kpi__num" id="kpiToday">-</div>
        <div class="dash-kpi__vis"><div class="dash-mini-bar"><div id="kpiTodayBar" style="width:0%;background:var(--brand-strong);"></div></div></div>
        <div class="dash-kpi__sub" id="kpiTodaySub"></div>
      </div>
      <div class="dash-kpi dash-kpi--danger">
        <div class="dash-kpi__label">已经超期的</div>
        <div class="dash-kpi__num" id="kpiOverdue">-</div>
        <div class="dash-kpi__vis"><div class="dash-mini-bar"><div id="kpiOverdueBar" style="width:0%;background:var(--danger);"></div></div></div>
        <div class="dash-kpi__sub" id="kpiOverdueSub"></div>
      </div>
      <div class="dash-kpi">
        <div class="dash-kpi__label">最近体重</div>
        <div class="dash-kpi__num" id="kpiWeight">-</div>
        <div class="dash-kpi__vis" id="dashWeightSpark"></div>
        <div class="dash-kpi__sub" id="kpiWeightSub"></div>
      </div>
      <div class="dash-kpi">
        <div class="dash-kpi__label">我的净资产</div>
        <div class="dash-kpi__num dash-kpi__num--money" id="kpiAsset">-</div>
        <div class="dash-kpi__vis"><div class="dash-mini-bar" id="dashAssetRatioBar"><div style="width:0%;background:var(--brand-strong);"></div><div style="width:0%;background:var(--danger);"></div></div></div>
        <div class="dash-kpi__sub" id="kpiAssetSub"></div>
      </div>
    </div>

    <div class="dash-layout">
      <div class="dash-main">
        <div class="dash-sec-h">待办</div>
        <div class="card">
          <h2>今日要做的事 <a href="/todo" class="dash-more">查看全部 →</a></h2>
          <div class="dash-todo-prog" id="dashTodoProg" style="display:none;"><span id="dashTodoProgTxt"></span><span class="dash-todo-prog__hint">点圆圈即可打卡</span></div>
          <div id="dashTodo" class="dash-todo"><p class="muted" style="margin:0;">加载中…</p></div>
        </div>
        <div class="dash-sec-h">基金</div>
        <div class="card">
          <h2>最近基金赚了多少 <span class="dash-card-hint" id="dashFundHint">近30天</span></h2>
          <div id="dashFundEmpty" class="dash-empty dash-empty--svg" style="display:none;">
            <svg width="68" height="68" viewBox="0 0 72 72" fill="none" aria-hidden="true"><rect x="10" y="14" width="52" height="44" rx="10" fill="var(--brand-tint)" stroke="var(--brand-strong)" stroke-width="2"/><path d="M20 44 L30 34 L40 38 L52 24" stroke="var(--brand-strong)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <strong>还没有每日收益记录</strong>
            <span>添加持仓后，次日 15:00 会自动画出你的收益曲线</span>
            <a class="btn sm dash-empty-cta" href="/fund?add=1">+ 添加持仓</a>
          </div>
          <div class="dash-chart"><canvas id="dashFundChart"></canvas></div>
        </div>
      </div>
      <div class="dash-side">
        <div class="dash-sec-h">资产</div>
        <div class="card">
          <h2>我的钱放在哪</h2>
          <div id="dashDonutEmpty" class="dash-empty dash-empty--svg" style="display:none;">
            <svg width="64" height="64" viewBox="0 0 68 68" fill="none" aria-hidden="true"><circle cx="34" cy="34" r="22" stroke="var(--brand-strong)" stroke-width="6" stroke-dasharray="6 4" opacity=".65"/></svg>
            <strong>还没有资产记录</strong>
            <span>记一笔钱包余额，就能看到资金分布比例</span>
            <a class="btn sm dash-empty-cta" href="/asset?add=1">+ 新建钱包</a>
          </div>
          <div class="dash-donut"><canvas id="dashDonut" data-fs-skip="1" role="img" aria-label="最新月资产构成"></canvas><div id="dashDonutCenter" class="dash-donut__center" style="display:none;"><div>总资产<br><strong id="dashDonutTotal"></strong></div></div></div>
          <div id="dashAssetSegBar" class="dash-seg-bar" style="display:none;"></div>
          <div id="dashDonutLegend" class="dash-legend"></div>
        </div>
        <div class="dash-sec-h">体重</div>
        <div class="card">
          <h2>体重变化 <span class="dash-card-hint">近30天</span></h2>
          <div id="dashWeightEmpty" class="dash-empty dash-empty--svg" style="display:none;">
            <svg width="64" height="64" viewBox="0 0 68 68" fill="none" aria-hidden="true"><path d="M12 46 Q28 24 56 32" stroke="var(--ok)" stroke-width="3" stroke-linecap="round" stroke-dasharray="5 4"/></svg>
            <strong>还没有体重记录</strong>
            <span>称重记一笔，看看自己的变化曲线</span>
            <a class="btn sm dash-empty-cta" href="/weight">+ 记一笔体重</a>
          </div>
          <div class="dash-chart dash-chart--sm"><canvas id="dashWeightChart"></canvas></div>
          <div id="dashWeightDelta" class="dash-side-line"></div>
        </div>
        <div class="dash-sec-h dash-entry-head">工具</div>
        <div class="card dash-entry-card">
          <h2>常用工具</h2>
          <div class="dash-entry">
            <a href="/monitor">${NAV_ICONS.monitor}定时任务</a>
            <a href="/channels">${NAV_ICONS.channels}通知渠道</a>
            <a href="/download">${NAV_ICONS.download}APP下载</a>
            ${user.role === 'admin' ? `<a href="/admin">${NAV_ICONS.admin}用户管理</a>` : ''}
          </div>
        </div>
      </div>
    </div>
  </main>`;
  return renderPage({ title: '仪表盘', body, scripts: ['todo-core.js', 'page-dashboard.js'], theme: user.theme });
}

/** 超管用户管理页 */
function adminPage(user) {
  const body = renderTopbar(user, 'admin') + `<main class="container" data-admin-panes id="mainContent" tabindex="-1">
    <div class="adm-tabs" role="tablist">
      <button class="adm-tab is-on" data-pane="system" type="button" role="tab">系统</button>
      <button class="adm-tab" data-pane="backup" type="button" role="tab">备份</button>
      <button class="adm-tab" data-pane="users" type="button" role="tab">用户</button>
      <button class="adm-tab" data-pane="logs" type="button" role="tab">日志</button>
    </div>
    <div class="card adm-pane is-on" data-pane="system">
      <h2>系统设置</h2>
      <div id="stMsg" class="msg"></div>
      <div class="row">
        <div><label for="tzInput">全局时区（UTC 偏移小时，中国为 8）</label>
          <input id="tzInput" type="number" min="-12" max="14" step="1">
        </div>
        <div style="display:flex;align-items:flex-end;margin-bottom:12px;"><button class="btn" id="tzSave">保存时区</button></div>
      </div>
      <p class="muted">影响所有推送内容与报告中的时间显示。当前部署在 Cloudflare（UTC），设为 8 即中国时间。</p>
      <div class="row">
        <div><label for="attachMaxMbInput">待办附件大小上限（MB，1–50，默认 5）</label>
          <input id="attachMaxMbInput" type="number" min="1" max="50" step="1">
        </div>
        <div style="display:flex;align-items:flex-end;margin-bottom:12px;"><button class="btn" id="attachMaxMbSave">保存上限</button></div>
      </div>
      <p class="muted">待办任务单个附件（图片或任意文件）允许的最大体积；超限前端拦截、服务端 413 拒绝。</p>
      <div class="row">
        <div style="flex:1;"><label for="baseUrlInput">站点公开地址（用于推送内免密链接，如 https://xxx.workers.dev）</label>
          <input id="baseUrlInput" type="text" placeholder="留空则回退配置文件 / 请求来源">
        </div>
        <div style="display:flex;align-items:flex-end;margin-bottom:12px;"><button class="btn" id="baseUrlSave">保存地址</button></div>
      </div>
      <p class="muted">优先级：此处设置 &gt; 配置文件 PUBLIC_BASE_URL &gt; 请求来源。留空即清空本项设置。</p>
      <div class="row">
        <div><label for="regLimitInput">注册人数上限（0 表示不限制）</label>
          <input id="regLimitInput" type="number" min="0" step="1" placeholder="0 = 不限制">
        </div>
        <div style="display:flex;align-items:flex-end;gap:8px;margin-bottom:12px;">
          <button class="btn" id="regLimitSave">保存上限</button>
          <button class="btn gray" id="regLimitMsgBtn">编辑满员提示词…</button>
        </div>
      </div>
      <p class="muted">达到上限后，登录页隐藏注册入口并向访客展示满员提示词（支持 markdown）。提示词留空则使用默认文案。</p>
      <div class="row">
        <div style="flex:1;"><label for="mgUrl">系统邮件网关地址（HTTP→SMTP 转发服务，如 mailrelay 的 /send）</label>
          <input id="mgUrl" type="text" placeholder="http://主机:8080/send，留空=停用邮箱功能">
        </div>
        <div style="flex:1;"><label for="mgToken">调用 Token</label>
          <input id="mgToken" type="password" autocomplete="new-password" placeholder="已配置时留空=不修改">
        </div>
      </div>
      <div class="row">
        <div style="flex:1;"><label for="mgTestTo">测试收件人</label>
          <input id="mgTestTo" type="email" placeholder="保存后先发一封测试邮件">
        </div>
        <div style="display:flex;align-items:flex-end;gap:8px;margin-bottom:12px;">
          <button class="btn gray" id="mgTest">发送测试邮件</button>
          <button class="btn" id="mgSave">保存网关</button>
        </div>
      </div>
      <p class="muted">用于发送注册/换绑邮箱验证码与找回密码邮件；未配置时这两项功能不可用。</p>
      <div class="row">
        <div style="flex:1;">
          <label for="aikSecret">AI 主密钥（AI Key 保险库；base64 编码的 32 字节，仅超管可配置）</label>
          <p class="muted" id="aikStatus" style="font-size:12px;margin-top:4px;">加载中…</p>
          <input id="aikSecret" type="password" autocomplete="new-password" placeholder="留空表示不修改">
        </div>
        <div style="display:flex;align-items:flex-end;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
          <button class="btn gray" id="aikGen">生成随机密钥</button>
          <button class="btn" id="aikSave">保存主密钥</button>
        </div>
      </div>
      <p class="muted">用户各自保存的 AI Key 用这把主密钥加密，持久化在数据库、随超管全量备份导出，不再使用环境变量。生成后请立即自行复制备份。<strong style="color:var(--danger);">更换主密钥会使所有用户已保存的 AI Key 无法解密，需各自重新录入。</strong></p>
      <div class="row">
        <div style="flex:1;">
          <label for="annEditBtn">全站公告</label>
          <p class="muted" id="annMeta" style="font-size:12px;margin-top:4px;">加载中…</p>
        </div>
        <div style="display:flex;align-items:flex-end;margin-bottom:12px;"><button class="btn" id="annEditBtn">发布 / 编辑公告</button></div>
      </div>
      <p class="muted">点按钮在弹窗中用 Markdown 编辑器编写（支持图片/附件上传）并发布；发布后所有登录用户下次打开任意页面会弹窗阅读，点确认后同一条不再弹出，再次修改内容会重新弹出。清空内容保存即下线。登录页与免密公开页不显示。</p>
    </div>
    <div class="card adm-pane" data-pane="backup">
      <h2>数据备份与恢复</h2>
      <div id="bkMsg" class="msg"></div>
      <p class="muted">导出全部业务数据（账号、待办、基金、体重、资产、监控、推送配置、系统设置等）为 JSON 文件，可用于换机、迁移到其他部署实例或留存备份；监控日志与推送历史不包含在内。文件内含账号密码摘要，请妥善保管。</p>
      <div class="row">
        <div style="display:flex;align-items:flex-end;margin-bottom:12px;">
          <button class="btn" id="bkExport">导出全量数据</button>
        </div>
      </div>
      <hr style="margin:14px 0;border:none;border-top:1px solid var(--border);">
      <p style="color:var(--danger);font-size:13px;margin-bottom:10px;">${ICO_WARN}导入将<strong>清空当前全部数据</strong>并替换为备份内容，操作不可撤销；完成后需重新登录。</p>
      <div class="row">
        <div style="flex:1;">
          <label for="bkFile">选择备份文件（.json）</label>
          <input id="bkFile" type="file" accept="application/json,.json">
        </div>
        <div style="display:flex;align-items:flex-end;margin-bottom:12px;">
          <button class="btn danger" id="bkImport">导入并覆盖</button>
        </div>
      </div>
    </div>
    <div class="card adm-pane" data-pane="backup">
      <h2>系统数据自动备份（WebDAV）</h2>
      <div id="wbMsg" class="msg"></div>
      <p class="muted">按设定周期自动把全量数据 JSON 上传到 WebDAV 目录，备份文件可用上方「导入」恢复；默认保留最近 30 份并自动清理旧文件。备份文件内含账号密码摘要等敏感信息，请使用有权限控制的 WebDAV 目录。</p>
      <div class="row">
        <div style="display:flex;align-items:center;margin-bottom:12px;">
          <label class="wb-switch">
            <input type="checkbox" id="wbEnabled">
            <span class="wb-switch-track"></span>
            <span>启用自动备份</span>
          </label>
        </div>
      </div>
      <div class="row">
        <div style="flex:1;"><label for="wbUrl">服务器地址</label><input id="wbUrl" type="text" placeholder="https://dav.example.com/dav/"></div>
        <div><label for="wbDir">保存文件夹</label><input id="wbDir" type="text" placeholder="留空=默认 cron-day-report"></div>
        <div><label for="wbUser">账号</label><input id="wbUser" type="text" autocomplete="off"></div>
        <div><label for="wbPass">密码（留空=不修改）</label><input id="wbPass" type="password" autocomplete="new-password"></div>
      </div>
      <div class="row">
        <div><label for="wbFreq">备份周期</label>
          <select id="wbFreq">
            <option value="daily">每天</option>
            <option value="weekly">每周</option>
            <option value="monthly">每月</option>
          </select>
        </div>
        <div><label for="wbHour">备份时间（整点）</label><select id="wbHour"></select></div>
        <div id="wbWeekdayWrap" style="display:none;"><label for="wbWeekday">星期</label>
          <select id="wbWeekday">
            <option value="1">周一</option>
            <option value="2">周二</option>
            <option value="3">周三</option>
            <option value="4">周四</option>
            <option value="5">周五</option>
            <option value="6">周六</option>
            <option value="7">周日</option>
          </select>
        </div>
        <div id="wbMonthdayWrap" style="display:none;"><label for="wbMonthday">日期</label><select id="wbMonthday"></select></div>
        <div><label for="wbKeep">保留份数</label><input id="wbKeep" type="number" min="1" max="365" step="1"></div>
      </div>
      <div class="row">
        <div style="display:flex;align-items:flex-end;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
          <button class="btn gray" id="wbTest">测试连接</button>
          <button class="btn" id="wbRunNow">立即备份</button>
          <button class="btn gray" id="wbLogBtn" type="button">备份日志</button>
          <button class="btn gray" id="wbParse" type="button">一键解析…</button>
          <button class="btn gray" id="wbCopy" type="button">一键复制</button>
          <button class="btn" id="wbSave">保存设置</button>
        </div>
      </div>
      <p class="muted" id="wbLast" style="font-size:12px;margin:4px 0 10px;"></p>
    </div>
    <div class="card adm-pane" data-pane="users">
      <h2>全部用户
        <button class="btn sm" id="newUserBtn" style="float:right;">+ 新建用户</button>
      </h2>
      <div style="margin-bottom:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <input type="search" id="userSearch" placeholder="搜索用户名 / 昵称 / 邮箱 / ID" style="flex:1;min-width:220px;">
        <span class="muted" id="userCount" style="font-size:13px;white-space:nowrap;"></span>
      </div>
      <table>
        <thead><tr><th>ID</th><th>用户名</th><th>昵称</th><th>邮箱</th><th>角色</th><th>状态</th><th>创建时间</th><th>最后登录</th><th>最后免密</th><th>操作</th></tr></thead>
        <tbody id="userTbody"></tbody>
      </table>
    </div>
    <div class="card adm-pane" data-pane="logs">
      <h2>推送日志
        <button class="btn sm gray" id="plRefresh" style="float:right;">刷新</button>
      </h2>
      <div id="plMsg" class="msg"></div>
      <div class="row">
        <div><label for="plModule">模块</label>
          <select id="plModule">
            <option value="">全部</option>
            <option value="fund">基金</option>
            <option value="weight">体重</option>
            <option value="asset">资产</option>
            <option value="todo">待办</option>
            <option value="monitor">监控</option>
          </select>
        </div>
        <div><label for="plUsername">账号（可选）</label><input id="plUsername" type="text" placeholder="留空=全部，支持片段"></div>
        <div><label for="plSuccess">状态</label>
          <select id="plSuccess">
            <option value="">全部</option>
            <option value="1">成功</option>
            <option value="0">失败</option>
          </select>
        </div>
      </div>
      <div class="row" style="border-top:1px dashed var(--border);padding-top:10px;">
        <div><label for="plFrom">删除区间 · 起始时间</label><input id="plFrom" type="datetime-local"></div>
        <div><label for="plTo">删除区间 · 结束时间</label><input id="plTo" type="datetime-local"></div>
        <div style="display:flex;align-items:flex-end;margin-bottom:12px;">
          <button class="btn danger" id="plDelRange">删除区间内日志</button>
        </div>
      </div>
      <p class="muted">起始与结束至少填一个；留空表示不设该端边界。点击删除后会弹窗显示条数二次确认。</p>
      <div class="table-scroll-mobile">
        <table>
          <thead><tr><th>时间</th><th>用户</th><th>模块</th><th>渠道</th><th>格式</th><th>触发</th><th>状态</th><th>错误信息</th></tr></thead>
          <tbody id="plTbody"></tbody>
        </table>
      </div>
      <div style="margin-top:8px;text-align:center;">
        <button class="btn sm gray" id="plPrev">上一页</button>
        <span class="muted" id="plPage" style="margin:0 12px;"></span>
        <button class="btn sm gray" id="plNext">下一页</button>
      </div>
    </div>
    <div class="card" id="detail" style="display:none;"></div>
  </main>
  <script>
  (function () {
    var NAMES = ['system', 'backup', 'users', 'logs'];
    function show(name, writeHash) {
      document.querySelectorAll('.adm-tab').forEach(function (t) {
        t.classList.toggle('is-on', t.dataset.pane === name);
      });
      document.querySelectorAll('.adm-pane').forEach(function (p) {
        p.classList.toggle('is-on', p.dataset.pane === name);
      });
      if (writeHash) history.replaceState(null, '', '#' + name);
    }
    document.querySelectorAll('.adm-tab').forEach(function (t) {
      t.addEventListener('click', function () { show(t.dataset.pane, true); });
    });
    var initial = (location.hash || '').replace('#', '');
    if (NAMES.indexOf(initial) >= 0) show(initial, false);
  })();
  </script>`;
  return renderPage({ title: '用户管理', body, scripts: ['page-admin.js'], theme: user.theme });
}

/** 超管「附件存储管理」页：占用统计 / 文件管理（预览、下载、批量删除）/ 孤儿扫描清理 */
function storageAdminPage(user) {
  const body = renderTopbar(user, 'storage') + `<main class="container" id="mainContent" tabindex="-1">
    <div class="card">
      <h2>占用统计</h2>
      <div class="grid-stats">
        <div class="stat"><div class="num" id="fmStatCount">-</div><div class="lbl">文件总数</div></div>
        <div class="stat"><div class="num" id="fmStatBytes">-</div><div class="lbl">总占用</div></div>
        <div class="stat"><div class="num" id="fmStatTodoN">-</div><div class="lbl" id="fmStatTodoL">任务附件</div></div>
        <div class="stat"><div class="num" id="fmStatUserN">-</div><div class="lbl" id="fmStatUserL">用户文件</div></div>
      </div>
      <p class="muted">单文件大小上限：<span id="fmMaxMb">-</span> MB（在「用户管理」页的系统设置中修改）。</p>
    </div>
    <div class="card">
      <h2>文件管理
        <button class="btn sm gray" id="fmRefresh" style="float:right;">刷新</button>
        <button class="btn sm" id="fmUpload" style="float:right;margin-right:8px;">${ICO_UPLOAD}手动上传</button>
      </h2>
      <input type="file" id="fmUploadInput" style="display:none;">
      <div id="fmMsg" class="msg"></div>
      <div style="margin-bottom:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <input type="text" id="fmQOwner" placeholder="归属：用户名/UID" style="flex:1;min-width:150px;max-width:200px;">
        <select id="fmQKind" style="max-width:110px;">
          <option value="">全部类型</option>
          <option value="image">图片</option>
          <option value="file">文件</option>
        </select>
        <input type="text" id="fmQName" placeholder="文件名" style="flex:1;min-width:150px;max-width:220px;">
        <button class="btn sm" id="fmSearch">查询</button>
        <button class="btn sm gray" id="fmReset">重置</button>
        <span class="muted" id="fmCount" style="margin-left:auto;font-size:13px;white-space:nowrap;"></span>
      </div>
      <div style="margin-bottom:10px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <label class="fm-mobile-sel"><input type="checkbox" id="fmCheckAllM" style="width:auto;margin:0;flex:none;">全选本页</label>
        <button class="btn sm danger" id="fmBatchDel" disabled>批量删除所选</button>
      </div>
      <div class="table-scroll-mobile">
        <table>
          <thead><tr>
            <th style="width:36px;"><input type="checkbox" id="fmCheckAll" style="width:auto;margin:0;flex:none;" aria-label="全选"></th>
            <th>文件名</th><th>类型</th><th>来源</th><th>归属</th><th>大小</th><th>访问</th><th>上传时间</th><th>最后访问</th><th>操作</th>
          </tr></thead>
          <tbody id="fmTbody"></tbody>
        </table>
      </div>
      <div style="margin-top:8px;text-align:center;">
        <button class="btn sm gray" id="fmPrev">上一页</button>
        <span class="muted" id="fmPage" style="margin:0 12px;"></span>
        <button class="btn sm gray" id="fmNext">下一页</button>
      </div>
    </div>
    <div class="card">
      <h2>孤儿文件
        <button class="btn sm" id="opScan" style="float:right;">扫描孤儿文件</button>
      </h2>
      <div id="opMsg" class="msg"></div>
      <p class="muted">孤儿文件指对象存储（R2 / 本地磁盘）里存在、但数据库已无记录的文件，通常是历史删除失败的残留，可安全清理。</p>
      <div id="opBar" style="display:none;margin-bottom:10px;align-items:center;gap:10px;flex-wrap:wrap;">
        <label class="fm-mobile-sel"><input type="checkbox" id="opCheckAllM" style="width:auto;margin:0;flex:none;">全选</label>
        <span class="muted" id="opSummary"></span>
        <button class="btn sm danger" id="opBatchDel" disabled>删除所选</button>
      </div>
      <div class="table-scroll-mobile">
        <table>
          <thead id="opHead" style="display:none;"><tr>
            <th style="width:36px;"><input type="checkbox" id="opCheckAll" style="width:auto;margin:0;flex:none;" aria-label="全选"></th>
            <th>对象 key</th><th>来源</th><th>大小</th>
          </tr></thead>
          <tbody id="opTbody"><tr><td colspan="4" class="muted cell-empty" style="text-align:center;padding:40px;">尚未扫描</td></tr></tbody>
        </table>
      </div>
    </div>
  </main>`;
  return renderPage({ title: '附件存储', body, scripts: ['page-storage.js'], theme: user.theme });
}

/** 定时任务管理页 */
function monitorPage(user) {
  const body = renderTopbar(user, 'monitor') + `<main class="container" id="mainContent" tabindex="-1">
    <!-- 顶部标题条：执行/新建 原 id 与 class 语义全保留（btn sm=品牌主操作、gray=次要），仅去 float 改 flex -->
    <div class="card mon-topbar">
      <div class="mon-topbar__intro">
        <div class="mon-topbar__title">定时任务</div>
        <div class="mon-topbar__sub" id="monSummary"></div>
      </div>
      <div class="mon-topbar__actions">
        <button class="btn sm gray" id="runNow">立即执行全部</button>
        <button class="btn sm" id="tNew">+ 新建任务</button>
      </div>
    </div>

    <!-- 规模 KPI：总任务/启用中/已停用，由 loadTasks 现算（零后端、零新接口）-->
    <div class="mon-kpis">
      <div class="mon-kpi">
        <span class="mon-kpi__l">总任务</span>
        <span class="mon-kpi__v" id="monKpiTotal">0</span>
      </div>
      <div class="mon-kpi">
        <span class="mon-kpi__l"><i class="mon-kpi__dot mon-kpi__dot--ok"></i>启用中</span>
        <span class="mon-kpi__v mon-kpi__v--ok" id="monKpiEnabled">0</span>
      </div>
      <div class="mon-kpi">
        <span class="mon-kpi__l"><i class="mon-kpi__dot mon-kpi__dot--off"></i>已停用</span>
        <span class="mon-kpi__v mon-kpi__v--muted" id="monKpiDisabled">0</span>
      </div>
    </div>

    <div class="card mon-table-card">
      <div class="mon-card-head"><h2>监控任务</h2></div>
      <table>
        <thead><tr><th>名称</th><th>URL</th><th>格式</th><th>通知渠道</th><th>状态</th><th>操作</th></tr></thead>
        <tbody id="taskTbody"></tbody>
      </table>
    </div>

    <details class="card push-card">
      <summary><span class="push-card__icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg></span>定时执行<svg class="push-card__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg></summary>
      <div class="push-card__body">
      <div class="row">
        <div><label id="lbl-mpHour">每天执行时间</label><div id="mpHour" class="multi-pick" role="group" aria-labelledby="lbl-mpHour"></div></div>
      </div>
      <label><input type="checkbox" id="mpEn" style="width:auto;"> 启用每天自动执行（到点自动跑所有启用任务并按渠道发送）</label>
      <div style="margin-top:12px;"><button class="btn" id="mpSave">保存定时配置</button> <button class="btn gray" id="mpSend">立即执行并推送</button></div>
      </div>
    </details>

    <p class="muted">通知渠道请在 <a href="/channels">通知渠道</a> 页统一管理。</p>

    <div class="card" id="logBox" style="display:none;"></div>
  </main>`;
  return renderPage({ title: '定时任务', body, scripts: ['page-monitor.js'], theme: user.theme });
}

/** 通知渠道管理页 */
function channelsPage(user) {
  const body = renderTopbar(user, 'channels') + `<main class="container" id="mainContent" tabindex="-1">
    <div class="card mon-topbar ch-topbar">
      <div class="mon-topbar__intro">
        <div class="mon-topbar__title">通知渠道</div>
        <div class="mon-topbar__sub">用于监控任务及待办/基金/体重/资产日报的消息推送</div>
      </div>
      <div class="mon-topbar__actions">
        <button class="btn sm gray" id="chEnableAll">全部启用</button>
        <button class="btn sm gray" id="chDisableAll">全部停用</button>
        <button class="btn sm" id="chNew">+ 新建渠道</button>
      </div>
    </div>
    <div class="card">
      <table>
        <thead><tr><th>名称</th><th>类型</th><th>URL / 收件人</th><th>状态</th><th>操作</th></tr></thead>
        <tbody id="chTbody"></tbody>
      </table>
      <p class="muted" style="margin-top:8px;">支持四种类型：企业微信机器人、通用 Webhook、邮件(webhook 转发)、官方邮件（由管理员统一配置邮箱服务，只需填收件邮箱）。</p>
    </div>
  </main>`;
  return renderPage({ title: '通知渠道', body, scripts: ['page-channels.js'], theme: user.theme });
}

/** 基金追踪页 */
function fundPage(user) {
  const body = renderTopbar(user, 'fund') + `<main class="container fund-container" data-mask-scope="fund" data-mask-default="${user.moneyMaskDefault || 'hidden'}" id="mainContent" tabindex="-1">
    <!-- 1. 顶部操作条：动作收口，替代旧 float:right 按钮 -->
    <div class="card fund-topbar">
      <div class="fund-topbar__intro">
        <div class="fund-topbar__title">基金追踪</div>
        <div class="fund-topbar__sub" id="fundTopSub">加载中…</div>
      </div>
      <div class="fund-topbar__actions">
        <button class="btn sm gray" id="fRefresh">${ICO_REFRESH}刷新净值</button>
        <button class="btn sm" id="fNew">＋ 添加持仓</button>
        <button class="btn sm gray" id="stratTopBtn">${ICO_NOTE}投资策略</button>
      </div>
    </div>

    <!-- 2. Hero 收益情绪看板：总收益大数字 + 本金/现值 Pill + 大白话总结 + 持仓分布环图 -->
    <div class="card fund-hero" id="fundHero">
      <div class="fund-hero__main">
        <div class="fund-hero__meta">累计总收益（元）· 涨红跌绿</div>
        <div class="fund-hero__val">
          <span class="fund-hero__num js-money-mask" id="sumProfit">0</span>
          <span class="fund-hero__rate" id="sumRate">0%</span>
        </div>
        <div class="fund-hero__pills">
          <div class="fund-pill"><div class="fund-pill__l">投入本金</div><div class="fund-pill__v js-money-mask" id="sumCost">0</div></div>
          <div class="fund-pill"><div class="fund-pill__l">现在值多少钱（估）</div><div class="fund-pill__v js-money-mask" id="sumValue">0</div></div>
        </div>
        <div class="fund-hero__story" id="fundHeroStory">正在统计持仓盈亏…</div>
      </div>
      <div class="fund-hero__donut">
        <div class="fund-donut-wrap"><canvas id="fundChart"></canvas></div>
        <div class="fund-donut-side">
          <div class="fund-donut-cap">资金分布占比</div>
          <div class="fund-donut-legend" id="fundChartLegend"></div>
        </div>
      </div>
    </div>

    <!-- 3. 双栏：左主（收益曲线/趋势解读/每日明细）右辅（持仓行情/推送/工具） -->
    <div class="fund-layout">
     <div class="fund-main">
    <div class="card">
      <div class="fund-card-head">
        <h2>每日收益走势</h2>
        <div class="f-range-pills" id="fRangePills">
          <button type="button" data-val="7d">近7天</button>
          <button type="button" data-val="30d" class="active">近30天</button>
          <button type="button" data-val="month">本月</button>
          <button type="button" data-val="year">本年</button>
          <button type="button" data-val="2y">近2年</button>
          <button type="button" data-val="3y">近3年</button>
          <button type="button" data-val="all">全部</button>
        </div>
      </div>
      <div class="fund-chart-tools">
        <select id="profitRange" class="f-range-native" aria-label="收益区间">
          <option value="7d">近7天</option>
          <option value="30d">近30天</option>
          <option value="month">本月</option>
          <option value="year">本年</option>
          <option value="2y">近2年</option>
          <option value="3y">近3年</option>
          <option value="all">全部</option>
        </select>
      </div>
      <div id="profitEmpty" class="fund-empty-svg" style="display:none;">
        <svg width="68" height="68" viewBox="0 0 72 72" fill="none" aria-hidden="true"><rect x="10" y="14" width="52" height="44" rx="10" fill="var(--brand-tint)" stroke="var(--brand-strong)" stroke-width="2"/><path d="M20 44 L30 34 L40 38 L52 24" stroke="var(--brand-strong)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <strong>还没有每日收益记录</strong>
        <span>添加持仓后，次日 15:00 会自动生成你的收益曲线</span>
        <button type="button" class="btn sm dash-empty-cta" onclick="var b=document.getElementById('fNew');if(b)b.click();">+ 添加持仓</button>
      </div>
      <div class="jn-chart-legend" id="profitLegend" style="max-width:720px;margin:10px auto 0;display:none;">
        <span class="lg"><i></i>当日总收益(元)</span>
        <span class="lg"><i class="avg"></i>这段时间平均 <b id="profitAvgLg">–</b></span>
      </div>
      <div id="profitChartWrap" style="max-width:720px;margin:10px auto 0;"><canvas id="profitChart"></canvas></div>
      <div id="profitInsight"></div>
      <h3 class="fund-subhead">最近每日明细</h3>
      <div id="profitDayList" class="f-day-list"></div>
      <table hidden><tbody id="profitTbody"></tbody></table>
    </div>
     </div>

     <div class="fund-side">
    <div class="card">
      <div class="fund-card-head"><h2>持仓行情</h2><span class="muted" style="font-size:12px;">按现值占比</span></div>
      <div id="fundTbody" class="fund-hold-list"><p class="muted" style="margin:0;">加载中…</p></div>
      <p class="muted fund-hold-tip">现价为天天基金估算净值，交易时段为实时估值，收盘后为当日净值。</p>
    </div>

    <details class="card push-card">
      <summary><span class="push-card__icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg></span>每日报告推送<span class="push-card__meta" data-push-summary></span><svg class="push-card__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg></summary>
      <div class="push-card__body">
      <div class="row">
        <div><label id="lbl-rcChannel">通知渠道（可多选）</label><div id="rcChannel" class="multi-pick" role="group" aria-labelledby="lbl-rcChannel"></div></div>
        <div><label for="rcFormat">报告格式</label>
          <select id="rcFormat"><option value="text">text</option><option value="html">html</option><option value="markdown">markdown</option></select>
        </div>
        <div><label id="lbl-rcHour">推送时间</label><div id="rcHour" class="multi-pick" role="group" aria-labelledby="lbl-rcHour"></div></div>
      </div>
      <label><input type="checkbox" id="rcEnabled" style="width:auto;"> 启用每日自动推送</label>
      <div style="margin-top:12px;">
        <button class="btn" id="rcSave">保存配置</button>
        <button class="btn gray" id="rcSend">立即发送日报</button>
      </div>
      </div>
    </details>

    <details class="card collapse-card">
      <summary><span class="collapse-card__icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></span>持仓分析 · 情景测算<svg class="collapse-card__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg></summary>
      <div class="collapse-card__body">
      <div class="fund-tool-tabs">
        <button type="button" class="is-on" data-pane="an">持仓分析</button>
        <button type="button" data-pane="sc">情景测算</button>
      </div>
      <div class="fund-tool-pane is-on" id="paneAn">
        <p class="muted" style="font-size:12px;margin:0 0 10px;">规则化提示，非投资建议</p>
        <div class="row">
          <div><label for="anStopLoss">止损线(%)</label><input id="anStopLoss" type="number" value="-10"></div>
          <div><label for="anTakeProfit">止盈线(%)</label><input id="anTakeProfit" type="number" value="20"></div>
          <div><label for="anConcentration">集中度告警(%)</label><input id="anConcentration" type="number" value="50"></div>
        </div>
        <button class="btn sm" id="anRun" style="margin-top:10px;">生成分析</button>
        <div id="anResult" style="margin-top:14px;"></div>
      </div>
      <div class="fund-tool-pane" id="paneSc">
        <p class="muted" style="font-size:12px;margin:0 0 10px;">按你的假设推演，非市场预测</p>
        <div class="row">
          <div><label for="scCode">基金代码（可选，留空则用买入净值）</label><input id="scCode" placeholder="如 000001"></div>
          <div><label for="scAmount">计划投入金额(元)</label><input id="scAmount" type="number" step="0.01" placeholder="如 10000"></div>
          <div><label for="scNav">买入净值（留空则按代码取实时估值）</label><input id="scNav" type="number" step="0.0001"></div>
        </div>
        <div class="row">
          <div><label for="scTakeProfit">止盈假设(%)</label><input id="scTakeProfit" type="number" value="20"></div>
          <div><label for="scStopLoss">止损假设(%)</label><input id="scStopLoss" type="number" value="-10"></div>
        </div>
        <button class="btn sm" id="scRun" style="margin-top:10px;">开始测算</button>
        <div id="scResult" style="margin-top:14px;"></div>
      </div>
      </div>
    </details>
     </div>
    </div>
  </main>

  <!-- 投资策略: 悬浮按钮 + 可拖拽悬浮框, 内容为 Markdown, 存于当前用户 -->
  <button id="stratFab" class="strat-fab" title="投资策略" style="display:none;">${ICO_NOTE}</button>
  <div id="stratPanel" class="strat-panel" style="display:none;">
    <div class="strat-head" id="stratHead">
      <span class="strat-title">${ICO_NOTE}我的投资策略</span>
      <span class="strat-actions">
        <button class="btn sm gray" id="stratEdit">编辑</button>
        <button class="btn sm" id="stratSave" style="display:none;">保存</button>
        <button class="btn sm gray" id="stratCancel" style="display:none;">取消</button>
        <span class="strat-close" id="stratClose">&times;</span>
      </span>
    </div>
    <div class="strat-body">
      <div id="stratView" class="strat-view md-body"></div>
      <textarea id="stratEditor" class="strat-editor" style="display:none;" placeholder="用 Markdown 记录你的投资策略, 例如:&#10;&#10;## 核心原则&#10;- 长期持有指数基金&#10;- 单只不超过 30%&#10;&#10;## 加/减仓规则&#10;- 跌 10% 分批加仓&#10;- 涨 20% 止盈一半"></textarea>
    </div>
  </div>
  <button id="stratSetup" class="btn" style="position:fixed;right:24px;bottom:24px;z-index:998;box-shadow:0 4px 12px rgba(74,108,247,.35);">${ICO_NOTE}记录我的投资策略</button>`;
  return renderPage({ title: '基金追踪', body, scripts: ['page-fund.js'], theme: user.theme });
}

/** 免密快速加仓公开页（无需登录） */
function publicBuyPage(showQuickLogin = true) {
  const body = `<main class="login-wrap" style="max-width:420px;" id="mainContent" tabindex="-1">
    <div class="card">
      <h1 style="text-align:center;color:var(--brand-text);font-size:20px;margin-bottom:16px;">${ICO_PLUS}快速加仓</h1>
      ${showQuickLogin ? `<div style="text-align:center;margin-bottom:12px;"><button class="btn sm gray" id="quickLoginBtn">${ICO_KEY}用本人账号登录</button></div>` : ''}
      <div id="msg" class="msg"></div>
      <div id="content" style="display:none;">
        <h2 id="fundName" style="font-size:16px;"></h2>
        <div class="grid-stats" style="margin:12px 0;">
          <div class="stat"><div class="num" id="curNav" style="font-size:18px;"></div><div class="lbl">当前净值(估)</div></div>
          <div class="stat"><div class="num" id="curShares" style="font-size:18px;"></div><div class="lbl">当前份额</div></div>
          <div class="stat"><div class="num" id="curCost" style="font-size:18px;"></div><div class="lbl">成本净值</div></div>
        </div>
        <form id="buyForm">
          <label for="buyDate">买入日期</label>
          <input id="buyDate" type="date">
          <label for="amount">买入金额(元)</label>
          <input id="amount" type="number" step="0.01" required placeholder="如 1000">
          <label for="buyNav">买入净值（默认按日期自动带出，可改）</label>
          <input id="buyNav" type="number" step="0.0001">
          <button class="btn" style="width:100%;" type="submit">确认加仓</button>
        </form>
        <p class="muted" style="font-size:12px;margin-top:10px;">选择今天=实时估算净值；选择历史日=该日单位净值（周末/节假日无数据请手填）。按金额买入：份额=金额/净值，系统自动累计并重算持仓成本净值。</p>
        <div id="chartBox" style="display:none;margin-top:16px;">
          <h2 style="font-size:14px;color:var(--muted);">近30天持仓收益</h2>
          <canvas id="profitChart" style="max-height:220px;"></canvas>
          <table style="margin-top:12px;">
            <thead><tr><th>日期</th><th>持仓收益</th><th>较前一天</th></tr></thead>
            <tbody id="profitTbody"></tbody>
          </table>
        </div>
      </div>
    </div>
  </main>`;
  return renderPage({ title: '快速加仓', body, scripts: ['page-fund-buy.js'] });
}

/** 体重曲线页 */
function weightPage(user) {
  const body = renderTopbar(user, 'weight') + `<main class="container weight-container" id="mainContent" tabindex="-1">
    <div class="card weight-topbar">
      <div class="weight-topbar__members" id="memberList"></div>
      <div class="weight-topbar__actions">
        <button class="btn sm" id="mAdd">+ 新建成员</button>
        <button class="btn sm gray" id="fFriend">${ICO_USERS}好友</button>
        <div class="w-unit-seg" id="unitSeg">
          <button type="button" data-v="jin">斤</button>
          <button type="button" data-v="kg">公斤</button>
        </div>
        <select id="unitSel" class="w-unit-native" tabindex="-1" aria-hidden="true">
          <option value="jin">斤</option>
          <option value="kg">公斤</option>
        </select>
      </div>
    </div>

    <div class="card weight-hero" id="weightHero">
      <div class="weight-hero__main">
        <div class="weight-hero__meta" id="heroMeta">最新体重</div>
        <div class="weight-hero__val"><span id="heroNum">--</span><small id="heroUnit">斤</small></div>
        <div class="weight-hero__deltas" id="heroDeltas"></div>
      </div>
      <div class="weight-hero__side">
        <div class="weight-hero__spark" id="heroSpark"></div>
        <div class="weight-range-pos" id="wRangePosBox" style="display:none;"></div>
      </div>
    </div>

    <div class="card weight-quick-bar">
      <div class="weight-quick-bar__form">
        <div class="w-quick-meta">
          <strong class="w-quick-title">记一笔</strong>
          <select id="recMember" class="w-inline-pill" aria-label="选择成员"></select>
          <input id="recDate" type="date" class="w-inline-pill" aria-label="选择日期">
          <span id="recWeightLabel" class="w-quick-unit">斤</span>
        </div>
        <div class="w-val-row">
          <div class="w-step-btns">
            <button type="button" class="w-step-btn" data-wstep="-0.5">-0.5</button>
            <button type="button" class="w-step-btn" data-wstep="-0.1">-0.1</button>
          </div>
          <input id="recWeight" class="w-step-input" type="number" step="0.1" placeholder="130.0">
          <div class="w-step-btns">
            <button type="button" class="w-step-btn" data-wstep="0.1">+0.1</button>
            <button type="button" class="w-step-btn" data-wstep="0.5">+0.5</button>
          </div>
          <button class="btn" id="recAdd">保存记录</button>
        </div>
      </div>
      <div class="weight-quick-bar__tip">无需手动填表，点 -0.1 / +0.1 微调即可保存 · 同一天再记会自动覆盖当天</div>
    </div>

    <div class="weight-layout">
      <div class="weight-main">
        <div class="card weight-chart-card">
          <div class="weight-card-head">
            <h2>体重变化曲线</h2>
            <div class="weight-chart-tools" id="weightChartTools">
              <div class="weight-range-row">
                <div class="w-range-pills" id="wRangePills">
                  <button type="button" data-val="d7">近7天</button>
                  <button type="button" data-val="d30" class="active">近30天</button>
                  <button type="button" data-val="d60">近60天</button>
                  <button type="button" data-val="month">本月</button>
                  <button type="button" data-val="year">本年</button>
                </div>
                <button type="button" class="btn sm gray w-custom-btn" id="wCustomDateBtn">自定义日期</button>
              </div>
              <select id="rangePreset" class="w-range-native">
                <option value="d7">近7天</option>
                <option value="d30" selected>近30天</option>
                <option value="d60">近60天</option>
                <option value="month">本月</option>
                <option value="year">本年</option>
              </select>
            </div>
          </div>
          <div class="w-custom-dates" id="wCustomDates" style="display:none;">
            <input id="fStart" type="date" class="weight-date-input">
            <span class="muted">至</span>
            <input id="fEnd" type="date" class="weight-date-input">
          </div>
          <div class="weight-chart-wrap">
            <canvas id="weightChart" style="max-height:340px;"></canvas>
          </div>
          <div id="wInsight"></div>
        </div>

        <details class="card collapse-card" id="compareCard" style="display:none;">
          <summary><span class="collapse-card__icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></span>多用户对比（超管）<svg class="collapse-card__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg></summary>
          <div class="collapse-card__body">
            <div id="cmpUsers" style="margin-bottom:10px;"></div>
            <button class="btn" id="cmpRun">生成对比曲线</button>
            <canvas id="compareChart" data-fs-skip="1" style="max-height:340px;margin-top:14px;"></canvas>
          </div>
        </details>
      </div>

      <div class="weight-side">
        <div class="card weight-hist-card">
          <div class="weight-card-head">
            <h2>最近记录</h2>
            <span id="recCountHint" class="muted" style="margin-left:auto;font-size:12px;"></span>
          </div>
          <div id="recList" class="w-hist-list"></div>
          <table hidden><tbody id="recTbody"></tbody></table>
        </div>

        <div class="card weight-race-card" id="wRaceBox" style="display:none;">
          <div class="weight-race-content">
            <span class="weight-race__ic">${ICO_TROPHY}</span>
            <div class="weight-race__txt">
              <h3>减肥竞赛</h3>
              <p>基于打卡率与降重积分的健康榜</p>
            </div>
            <button class="btn sm" id="wRaceBtnSide">查看排行</button>
          </div>
        </div>

        <details class="card push-card weight-push-card">
          <summary><span class="push-card__icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg></span>每日推送<span class="push-card__meta" data-push-summary></span><svg class="push-card__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg></summary>
          <div class="push-card__body">
            <div class="row">
              <div><label id="lbl-pushCh">通知渠道（可多选）</label><div id="pushCh" class="multi-pick" role="group" aria-labelledby="lbl-pushCh"></div></div>
              <div><label for="pushFmt">格式</label>
                <select id="pushFmt"><option value="text">text</option><option value="html">html</option><option value="markdown">markdown</option></select>
              </div>
              <div><label id="lbl-pushHour">推送时间</label><div id="pushHour" class="multi-pick" role="group" aria-labelledby="lbl-pushHour"></div></div>
            </div>
            <label><input type="checkbox" id="pushEn" style="width:auto;"> 启用每日自动推送</label>
            <div style="margin-top:12px;"><button class="btn" id="pushSave">保存推送配置</button> <button class="btn gray" id="pushSend">立即推送</button></div>
          </div>
        </details>

        <details class="card collapse-card" id="shareCard" style="display:none;">
          <summary><span class="collapse-card__icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>引用成员（超管）<svg class="collapse-card__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg></summary>
          <div class="collapse-card__body">
          <p class="muted" style="font-size:12px;">把其他账号成员引用到自己名下，双方共用同一份数据。</p>
          <div style="margin-top:8px;">
            <input id="shareMemberSearch" type="search" placeholder="搜索昵称 / 账号 / 成员名" style="margin-bottom:6px;">
            <select id="shareMemberSel" style="margin-bottom:8px;"><option value="">加载中…</option></select>
            <button class="btn" id="shareRun" style="width:100%;">引用到我的成员</button>
          </div>
          </div>
        </details>
      </div>
    </div>
  </main>`;
  return renderPage({ title: '体重曲线', body, scripts: ['page-weight.js'], theme: user.theme });
}

/** 体重免密快速填写公开页 */
function publicWeightPage(showQuickLogin = true) {
  const body = `<style>
    @keyframes wkFlame { 0%,100%{transform:scale(1) rotate(-3deg);} 50%{transform:scale(1.2) rotate(3deg);} }
    .wk-flame{display:inline-block;animation:wkFlame 1s ease-in-out infinite;}
    @keyframes wkPop { 0%{transform:scale(.3);opacity:0;} 60%{transform:scale(1.18);opacity:1;} 100%{transform:scale(1);} }
    .wk-cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;}
    .wk-cal-head{font-size:11px;color:var(--muted);text-align:center;padding:2px 0;}
    .wk-cal-cell{aspect-ratio:1/1;display:flex;align-items:center;justify-content:center;font-size:12px;border-radius:6px;color:var(--muted);background:var(--surface-2);}
    .wk-cal-done{background:var(--ok-bg);color:var(--ok-text);font-weight:700;}
    .wk-cal-today{outline:2px solid var(--brand);color:var(--brand-text);}
    .wk-cal-pop{animation:wkPop .5s ease;}
  </style>
  <main class="login-wrap" style="max-width:420px;" id="mainContent" tabindex="-1">
    <div class="card">
      <h1 style="text-align:center;color:var(--brand-text);font-size:20px;margin-bottom:6px;">${ICO_SCALE}<span id="memberName"></span></h1>
      <div id="streakLine" style="text-align:center;font-size:22px;font-weight:700;margin-bottom:4px;display:none;"></div>
      <p id="streakTitle" style="text-align:center;color:var(--ok-text);font-weight:600;margin-bottom:2px;"></p>
      <p id="monthDays" style="text-align:center;color:var(--muted);font-size:13px;margin-bottom:16px;"></p>
      ${showQuickLogin ? `<div style="text-align:center;margin-bottom:12px;"><button class="btn sm gray" id="quickLoginBtn">${ICO_KEY}用本人账号登录</button></div>` : ''}
      <div id="msg" class="msg"></div>
      <div id="content" style="display:none;">
        <form id="wForm">
          <label for="todayDate">日期（今日，不可修改）</label>
          <input id="todayDate" readonly disabled style="background:var(--surface-2);text-align:center;">
          <label for="weight" id="weightLabel">今日体重(斤)</label>
          <input id="weight" type="number" step="0.1" required placeholder="如 130">
          <button class="btn" style="width:100%;" type="submit">提交今日体重</button>
        </form>
        <div id="moodBox" style="text-align:center;font-size:15px;font-weight:600;margin-top:12px;min-height:22px;"></div>
        <div id="calBox" style="margin-top:16px;"></div>
        <canvas id="miniChart" style="margin-top:16px;max-height:220px;"></canvas>
        <div id="histBox" style="margin-top:16px;"></div>
      </div>
    </div>
  </main>`;
  return renderPage({ title: '体重打卡', body, scripts: ['page-weight-public.js'] });
}

/** 个人设置页 */
function settingsPage(user) {
  const body = renderTopbar(user, 'settings') + `<main class="container" id="mainContent" tabindex="-1">
    <div class="card m-only">
      <h2>功能入口</h2>
      <div class="m-entry">
        <a href="/dashboard"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>仪表盘</a>
        <a href="/monitor"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>定时任务</a>
        <a href="/channels"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>通知渠道</a>
        ${user.role === 'admin' ? `<a href="/admin"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>用户管理</a>
        <a href="/storage"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>附件存储</a>` : ''}
        ${user.appShell ? '' : `<a href="#" class="m-entry__logout" data-logout="1"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>退出登录</a>`}
      </div>
    </div>
    <div class="card" style="max-width:480px;margin:0 auto;">
      <h2>个人设置</h2>
      <div id="msg" class="msg"></div>
      <div class="adm-tabs" role="tablist" style="margin-top:12px;">
        <button class="adm-tab is-on" data-pane="account" type="button" role="tab">账号</button>
        <button class="adm-tab" data-pane="pref" type="button" role="tab">偏好</button>
        <button class="adm-tab" data-pane="ai" type="button" role="tab">AI</button>
        <button class="adm-tab" data-pane="motto" type="button" role="tab">勉励</button>
        <button class="adm-tab" data-pane="share" type="button" role="tab">共享</button>
        <button class="adm-tab" data-pane="session" type="button" role="tab">登录</button>
      </div>

      <!-- 账号：昵称 / 邮箱 / 修改密码 -->
      <div class="adm-pane is-on" data-pane="account">
        <form id="nickForm">
          <label for="pfUsername">用户名（登录用，不可修改）</label>
          <input id="pfUsername" readonly disabled style="background:var(--surface-2);">
          <label for="pfNick">昵称</label>
          <input id="pfNick" maxlength="32">
          <button class="btn" type="submit">保存昵称</button>
        </form>
        <hr style="margin:20px 0;border:none;border-top:1px solid var(--border);">
        <h2 style="font-size:15px;">邮箱</h2>
        <p class="muted" style="font-size:12px;">用于接收验证码、找回账号与密码；绑定或换绑均需邮箱验证码验证，一个邮箱只能绑定一个账号。</p>
        <div id="emailCard">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span style="font-size:14px;">当前邮箱：<b id="pfEmailCur">未绑定</b></span>
            <button type="button" class="btn sm gray" id="pfEmailEdit">绑定邮箱</button>
          </div>
          <div id="pfEmailForm" style="display:none;margin-top:12px;">
            <label for="pfEmail">新邮箱</label>
            <input id="pfEmail" type="email" autocomplete="email" placeholder="输入要绑定的邮箱">
            <button type="button" class="btn sm gray" id="pfSendCode" style="margin-top:6px;">发送验证码</button>
            <label for="pfEmailCode" style="margin-top:12px;">验证码</label>
            <input id="pfEmailCode" inputmode="numeric" maxlength="6" placeholder="6 位数字" autocomplete="one-time-code">
            <div style="display:flex;gap:8px;margin-top:10px;">
              <button type="button" class="btn" id="pfBindBtn">确认绑定</button>
              <button type="button" class="btn gray" id="pfEmailCancel">取消</button>
            </div>
          </div>
        </div>
        <hr style="margin:20px 0;border:none;border-top:1px solid var(--border);">
        <details>
          <summary style="cursor:pointer;font-size:15px;font-weight:600;">修改密码</summary>
          <form id="pwdForm" style="margin-top:12px;">
            <label for="pwOld">原密码</label>
            <input id="pwOld" type="password" autocomplete="current-password">
            <label for="pwNew">新密码（至少6位）</label>
            <input id="pwNew" type="password" autocomplete="new-password">
            <label for="pwNew2">确认新密码</label>
            <input id="pwNew2" type="password" autocomplete="new-password">
            <button class="btn" type="submit">修改密码</button>
          </form>
        </details>
      </div>

      <!-- 偏好：默认首页 / 免密登录安全 / 待办偏好 -->
      <div class="adm-pane" data-pane="pref">
        <h2 style="font-size:15px;">默认首页</h2>
        <select id="defaultHome" style="width:auto;margin-top:6px;">
          <option value="todo">待办</option>
          <option value="dashboard">仪表盘</option>
        </select>
        <p class="muted" style="font-size:12px;margin:4px 0 0;">登录后打开的第一个页面（手机浏览器 / App）；选仪表盘时，底部导航最左侧会出现「仪表盘」入口。</p>
        <hr style="margin:20px 0;border:none;border-top:1px solid var(--border);">
        <h2 style="font-size:15px;">金额隐私</h2>
        <select id="moneyMaskDefault" style="width:auto;margin-top:6px;">
          <option value="hidden">默认眼睛隐藏</option>
          <option value="shown">默认直接显示</option>
        </select>
        <p class="muted" style="font-size:12px;margin:4px 0 0;">控制资产、基金页面金额的初始状态；默认隐藏。页面内点眼睛仍可临时切换，刷新后回到此处设置。</p>
        <hr style="margin:20px 0;border:none;border-top:1px solid var(--border);">
        <h2 style="font-size:15px;">免密登录安全</h2>
        <label style="display:flex;align-items:center;gap:8px;font-weight:normal;margin-top:8px;">
          <input type="checkbox" id="qlRestrict" style="width:auto;margin:0;"> 免密链接「用本人账号登录」后仅能访问对应模块页
        </label>
        <p class="muted" style="font-size:12px;">开启后，从免密页登录只能看到对应模块，其他页面不可访问；关闭则为完整登录。</p>
        <label style="display:flex;align-items:center;gap:8px;font-weight:normal;margin-top:12px;">
          <input type="checkbox" id="qlBtnShow" style="width:auto;margin:0;"> 免密页面显示「用本人账号登录」按钮
        </label>
        <p class="muted" style="font-size:12px;">取消后，所有免密填写/查看页不再出现该按钮；默认显示。</p>
        <hr style="margin:20px 0;border:none;border-top:1px solid var(--border);">
        <h2 style="font-size:15px;">待办偏好</h2>
        <label style="display:flex;align-items:center;gap:8px;font-weight:normal;margin-top:8px;">
          <input type="checkbox" id="todoAutoParent" style="width:auto;margin:0;"> 子任务全部完成后，自动完成父任务
        </label>
        <p class="muted" style="font-size:12px;">开启后（默认），当一个任务的所有子任务都勾选完成时，其父任务会自动标记完成并逐级向上；反之取消勾选某个子任务时，已完成的父任务会自动恢复为未完成。关闭则父子勾选完全独立，互不影响。</p>
        <div style="margin-top:16px;">
          <label for="todoDueInputMode" style="font-weight:600;">输入标题时识别到日期</label>
          <select id="todoDueInputMode" style="width:auto;margin-top:6px;">
            <option value="chip">选中高亮日期（默认）</option>
            <option value="remove">提交时移除日期文字</option>
          </select>
          <p class="muted" style="font-size:12px;margin:4px 0 0;">识别到标题中的日期后，用选中样式高亮日期文字并实时更新截止日期；选择“提交时移除日期文字”则保存任务时从标题中去掉日期文字。</p>
        </div>
        <div style="margin-top:16px;">
          <label id="lbl-viewCycleList" style="font-weight:600;">视图循环</label>
          <p class="muted" style="font-size:12px;margin:2px 0 6px;">进入待办时显示列表首项（默认视图），全屏顶栏按此顺序循环切换。未自定义时为 卡片 → 完整树 → 手风琴 → 速览 → 时间轴。</p>
          <div id="viewCycleList" role="group" aria-labelledby="lbl-viewCycleList"></div>
          <div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap;">
            <select id="addViewChoice" style="width:auto;"></select>
            <button class="btn sm gray" type="button" id="addViewBtn">添加</button>
            <button class="btn sm gray" type="button" id="resetViewBtn" style="margin-left:auto;">恢复默认</button>
          </div>
        </div>
      </div>

      <!-- AI：个人 BYOK 服务与总开关；保存 Key 不会自动启用 -->
      <div class="adm-pane" data-pane="ai">
        <h2 style="font-size:15px;">AI 服务（自带 API Key）</h2>
        <p class="muted" style="font-size:12px;">使用兼容 OpenAI Chat Completions 的服务，地址可填官方、自建网关或中转站。Key 经服务端加密保存，页面只显示末四位；保存 Key 不等于启用，需单独打开“启用 AI”。关闭后不会发起模型调用，所有登录页也不显示全局 AI 入口。</p>
        <div id="aiSettingsStatus" class="muted" role="status" style="font-size:12px;margin:8px 0;">正在读取 AI 设置…</div>
        <form id="aiSettingsForm" autocomplete="off">
          <label for="aiProtocol">协议类型</label>
          <select id="aiProtocol">
            <option value="openai_chat">OpenAI Chat Completions</option>
          </select>
          <p class="muted" style="font-size:12px;margin:4px 0 0;">服务商需兼容 OpenAI Chat Completions；其他协议（如 Claude Messages）后续接入。</p>
          <label for="aiBaseUrl">Base URL</label>
          <input id="aiBaseUrl" maxlength="500" spellcheck="false" placeholder="https://api.openai.com/v1">
          <label for="aiModel">模型名称</label>
          <div class="ai-model-row">
            <input id="aiModel" maxlength="150" spellcheck="false" placeholder="由你的服务商提供">
            <button class="btn gray" type="button" id="aiFetchModelsBtn" aria-describedby="aiProbeStatus" disabled>获取模型</button>
          </div>
          <label for="aiApiKey">API Key <span id="aiKeyHint" class="muted" style="font-weight:normal;"></span></label>
          <input id="aiApiKey" type="password" maxlength="1024" autocomplete="new-password" placeholder="留空表示保留已保存的 Key">
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <button class="btn" type="submit" id="aiSaveBtn">保存服务配置</button>
            <button class="btn gray" type="button" id="aiDeleteKeyBtn">删除已保存 Key</button>
          </div>
        </form>
        <hr style="margin:20px 0;border:none;border-top:1px solid var(--border);">
        <label style="display:flex;align-items:center;gap:8px;font-weight:normal;margin-top:8px;">
          <input type="checkbox" id="aiEnabledToggle" style="width:auto;margin:0;"> 启用 AI 助手
        </label>
        <p class="muted" style="font-size:12px;">启用前必须完整填写 Base URL、模型和 API Key，且服务器能够解密 Key。修改 Base URL 或模型导致配置不完整时会自动关闭；删除 Key 也会立即关闭。限流按账号合并计算：每分钟 10 次、每个 UTC+8 自然日 100 次，统计实际发往服务商的分析、草稿、获取模型和测试连接请求。</p>
        <hr style="margin:20px 0;border:none;border-top:1px solid var(--border);">
        <h2 style="font-size:15px;">AI 共享</h2>
        <p class="muted" style="font-size:12px;">把 AI 能力分享给家人，家人无需自己配置 Key 即可使用您配置的 AI（消耗您的额度）；数据仍是各自账号的。</p>
        <div id="aiShareBox" style="margin-top:10px;">
          <p id="aiShareStatus" class="muted" role="status" style="font-size:12px;margin:0 0 8px;">正在读取 AI 共享…</p>
          <div id="aiShareSharedBy" style="display:none;padding:10px;background:var(--surface-2);border-radius:var(--r-md);margin-bottom:12px;">
            <p id="aiShareSharedByText" style="font-size:13px;margin:0 0 8px;overflow-wrap:anywhere;"></p>
            <button class="btn sm gray" type="button" id="aiShareLeaveBtn">退出共享</button>
          </div>
          <div id="aiShareOwner" style="display:none;">
            <div id="aiShareLinkEmpty">
              <button class="btn sm" type="button" id="aiShareCreateBtn">生成分享链接</button>
            </div>
            <div id="aiShareLinkBox" style="display:none;">
              <label for="aiShareLinkInput">分享链接</label>
              <div class="row" style="align-items:center;">
                <input id="aiShareLinkInput" readonly style="flex:1;" aria-label="AI 分享链接">
                <button class="btn sm" type="button" id="aiShareCopyBtn">复制链接</button>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">
                <button class="btn sm gray" type="button" id="aiShareResetBtn">重置链接</button>
                <button class="btn sm danger" type="button" id="aiShareRevokeBtn">撤销分享</button>
              </div>
            </div>
            <div style="margin-top:12px;">
              <label for="aiShareUsername">按账号名添加成员</label>
              <div class="row" style="align-items:center;">
                <input id="aiShareUsername" maxlength="100" autocomplete="off" placeholder="输入对方账号名" style="flex:1;">
                <button class="btn sm" type="button" id="aiShareAddBtn">添加</button>
              </div>
            </div>
            <div style="margin-top:12px;">
              <div style="font-weight:600;font-size:13px;margin-bottom:4px;">共享成员</div>
              <div id="aiShareMembers"><p class="muted" style="font-size:12px;margin:4px 0;">暂无成员</p></div>
            </div>
          </div>
          <p id="aiShareEmptyHint" class="muted" style="display:none;font-size:12px;margin:4px 0;">启用 AI 助手后可生成分享链接或按账号名添加成员；家人分享 AI 给您后，加入即可在此看到退出入口。</p>
        </div>
        <style>
          /* 模型行：输入框自适应，获取模型按钮紧贴右侧；窄屏不挤压输入 */
          .ai-model-row { display: flex; gap: 8px; align-items: stretch; margin-bottom: 12px; }
          .ai-model-row #aiModel { flex: 1 1 auto; min-width: 0; margin-bottom: 0; min-height: 48px; }
          #aiFetchModelsBtn { flex: 0 0 auto; min-height: 48px; white-space: nowrap; }
          #aiFetchModelsBtn:disabled { opacity: .55; cursor: not-allowed; }
          /* 模型选择弹窗：搜索置顶、列表独立滚动，长模型名可换行 */
          .ai-model-picker { display: flex; flex-direction: column; gap: 10px; }
          .ai-model-search { margin-bottom: 0; }
          .ai-model-meta { margin: 0; font-size: 12px; overflow-wrap: anywhere; }
          .ai-model-list { display: flex; flex-direction: column; gap: 8px; max-height: 52vh; overflow-y: auto; overscroll-behavior: contain; padding-right: 2px; }
          .ai-model-item { border: 1px solid var(--border); border-radius: var(--r-md); background: var(--surface-2); padding: 9px 10px; }
          .ai-model-item__pick { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 0; border: 0; background: transparent; color: var(--text); font: inherit; text-align: left; cursor: pointer; }
          .ai-model-item__id { min-width: 0; overflow-wrap: anywhere; word-break: break-all; }
          .ai-model-item__use { flex: 0 0 auto; font-size: 12px; font-weight: 600; color: var(--brand-text); }
          .ai-model-item__probe { display: flex; align-items: flex-start; gap: 8px; margin-top: 8px; }
          .ai-model-item__test { flex: 0 0 auto; min-height: 32px; }
          .ai-model-item__result { min-width: 0; font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
          .ai-model-item__result.is-ok { color: var(--ok-text); }
          .ai-model-item__result.is-err { color: var(--danger); }
          .ai-model-item__result.is-pending { color: var(--muted); }
          .ai-model-empty { padding: 14px 4px; text-align: center; font-size: 13px; }
          @media (max-width: 640px) {
            .ai-model-list { max-height: 56vh; }
          }
        </style>
        <p id="aiProbeStatus" class="muted" role="status" style="font-size:12px;margin:8px 0;overflow-wrap:anywhere;">保存 Base URL 与 API Key 后即可获取模型并逐个测试。</p>
        <p class="muted" style="font-size:12px;">仅当前模块的必要问题和服务端白名单统计/字段会发送给你配置的服务商；不会发送 Key、密文或原始用户标识。家庭共享默认只发送聚合信息，体重好友数据不进入 AI，监控 URL 不会由服务端快照发送，也不会触发网站探测。AI 分析仅供参考，写入均需先预览并由你确认。</p>
      </div>

      <!-- 勉励：每日勉励 -->
      <div class="adm-pane" data-pane="motto">
        <h2 style="font-size:15px;">每日勉励</h2>
        <p class="muted" style="font-size:12px;">写一句给自己的话，每天首次打开面板时全屏展示一次；当天关闭后手机 / PC / Android 都不再出现，留空则完全不展示。支持加粗、删除线、下划线、波浪线、放大与快乐体。</p>
        <div class="motto-tb" id="mottoToolbar">
          <button type="button" data-tag="b" title="加粗"><b>B</b></button>
          <button type="button" data-tag="s" title="删除线"><s>S</s></button>
          <button type="button" data-tag="u" title="下划线"><u>U</u></button>
          <button type="button" data-tag="w" title="波浪线">波浪</button>
          <button type="button" data-tag="big" title="放大">A+</button>
          <button type="button" data-tag="font" title="快乐体">快乐体</button>
        </div>
        <textarea id="mottoInput" class="motto-input" rows="2" maxlength="500" placeholder="例如：日拱一卒，**功不唐捐**。"></textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">
          <label id="lbl-mottoStyles" style="margin:0;">卡片风格</label>
          <span class="muted" id="mottoCount" style="font-size:12px;">0/80（样式标记不计）</span>
        </div>
        <div class="motto-styles" id="mottoStyles" role="group" aria-labelledby="lbl-mottoStyles">
          <button type="button" class="motto-style" data-style="a">
            <span class="ms-prev">日拱一卒</span>
            <span class="ms-name">极光能量<small>深色 · 流动光斑 · 能量感</small></span>
          </button>
          <button type="button" class="motto-style" data-style="c">
            <span class="ms-prev"><i></i></span>
            <span class="ms-name">手账打气<small>暖色便签 · 治愈陪伴</small></span>
          </button>
          <button type="button" class="motto-style" data-style="h1">
            <span class="ms-prev">今日必办</span>
            <span class="ms-name">战书令<small>黑红战书 · 狠话叫醒</small></span>
          </button>
          <button type="button" class="motto-style" data-style="h2">
            <span class="ms-prev">23:59:59</span>
            <span class="ms-name">最后通牒<small>今日倒计时 · 时间在烧</small></span>
          </button>
        </div>
        <label id="lbl-mottoFreqBox" style="margin:14px 0 6px;">展示频率（各设备独立，已读也按设备分别记录）</label>
        <div id="mottoFreqBox" style="display:grid;grid-template-columns:auto 1fr;gap:8px 12px;align-items:center;" role="group" aria-labelledby="lbl-mottoFreqBox">
          <span style="font-size:13px;color:var(--label);">PC 浏览器</span>
          <select id="mottoFreqPc" class="motto-freq">
            <option value="daily">每天首次打开一次</option>
            <option value="every">每次打开都展示</option>
            <option value="off">不展示</option>
          </select>
          <span style="font-size:13px;color:var(--label);">手机浏览器</span>
          <select id="mottoFreqMobile" class="motto-freq">
            <option value="daily">每天首次打开一次</option>
            <option value="every">每次打开都展示</option>
            <option value="off">不展示</option>
          </select>
          <span style="font-size:13px;color:var(--label);">App</span>
          <select id="mottoFreqApp" class="motto-freq">
            <option value="daily">每天首次打开一次</option>
            <option value="every">每次冷启动展示</option>
            <option value="off">不展示</option>
          </select>
        </div>
        <div style="margin-top:12px;display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn" id="mottoSave" type="button">保存勉励</button>
          <button class="btn gray" id="mottoPreview" type="button">预览今日卡片</button>
        </div>
      </div>

      <!-- 共享：免密 Token / 重置链接 / 家庭数据共享 -->
      <div class="adm-pane" data-pane="share">
        <h2 style="font-size:15px;">免密 Token</h2>
        <p class="muted" style="font-size:12px;">每个模块一条免密分享链接，家人打开无需登录即可查看对应报告；点卡片上的「复制链接」直接分享。原始 token 收在各卡片「高级」里，供 Android 桌面小组件等用途。从未生成过的会在打开本页时自动创建。</p>
        <div id="shareTokenBox" style="margin-top:8px;"><p class="muted" style="font-size:12px;">加载中…</p></div>
        <hr style="margin:20px 0;border:none;border-top:1px solid var(--border);">
        <h2 style="font-size:15px;">重置免密链接</h2>
        <p class="muted" style="font-size:12px;">重置后该模块下全部旧免密链接（含报告链接与小组件 token）立即失效，需用上方新 token 重新配置。</p>
        <div id="shareResetBox" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">
          <button class="btn sm gray" onclick="resetShare('fund')">重置基金链接</button>
          <button class="btn sm gray" onclick="resetShare('weight')">重置体重链接</button>
          <button class="btn sm gray" onclick="resetShare('asset')">重置资产链接</button>
          <button class="btn sm gray" onclick="resetShare('todo')">重置待办链接</button>
        </div>
        <hr style="margin:20px 0;border:none;border-top:1px solid var(--border);">
        <h2 style="font-size:15px;">家庭数据共享</h2>
        <p class="muted" style="font-size:12px;">生成共享码并勾选模块，把码发给家人；家人在自己账号的本页输入码加入后，即可在对应模块顶部切换数据源，共同查看/录入同一套数据（数据仍归你所有）。</p>
        <div id="dataShareBox" style="margin-top:10px;"><p class="muted" style="font-size:12px;">加载中…</p></div>
      </div>

      <!-- 登录：设备限制模式 / 在线会话管理 -->
      <div class="adm-pane" data-pane="session">
        <h2 style="font-size:15px;">登录设备限制</h2>
        <select id="loginLimit" style="width:auto;margin-top:6px;">
          <option value="multi">不限制（可多设备同时在线）</option>
          <option value="single">仅允许一台设备在线</option>
          <option value="three">手机 / 电脑 / 安卓各一台</option>
        </select>
        <p class="muted" style="font-size:12px;margin:4px 0 0;">新登录按此策略处理：选「仅一台」时新登录会踢掉全部旧设备；选「各一台」时同类设备新登录顶替旧设备，三类之间互不影响。修改只影响之后的登录，已在线的设备可在下方手动踢出。</p>
        <hr style="margin:20px 0;border:none;border-top:1px solid var(--border);">
        <h2 style="font-size:15px;">在线设备 <span id="loginSessionCount" class="muted" style="font-size:12px;font-weight:normal;"></span></h2>
        <p class="muted" style="font-size:12px;">列出本账号当前在线的登录会话，可踢出其他设备；被踢设备下次操作时会被要求重新登录。</p>
        <div id="loginSessionList" style="margin-top:8px;"><p class="muted" style="font-size:12px;">加载中…</p></div>
      </div>
    </div>
  </main>`;
  return renderPage({ title: '个人设置', body, scripts: ['page-settings.js'], theme: user.theme });
}

/** 资产报表页 */
function assetPage(user) {
  const body = renderTopbar(user, 'asset') + `<main class="container as-container" data-mask-scope="asset" data-mask-default="${user.moneyMaskDefault || 'hidden'}" id="mainContent" tabindex="-1">
    <!-- 1. 顶部标题条：新建钱包按钮保留在下方钱包卡标题处（同一 id 不重复放置）-->
    <div class="card as-topbar">
      <div class="as-topbar__intro">
        <div class="as-topbar__title">资产报表</div>
        <div class="as-topbar__sub">由 <span id="walletCount">0</span> 个钱包自动汇总 · 信用支付按负债处理</div>
      </div>
    </div>

    <!-- 2. Hero 净资产看板：净资产大数字 + 资产/负债 Pill + 年度目标（id 全保留，渲染层零改动）-->
    <div class="card as-hero">
      <div class="as-hero__main">
        <div class="as-hero__meta"><span class="as-hero__month" id="sMonth">—</span><span>净资产（元）· 资产合计 − 负债</span></div>
        <div class="as-hero__val">
          <span class="as-hero__num js-money-mask" id="sNet">¥0</span>
          <span class="as-hero__change"><span id="sChange" data-base-class="as-hero__chg">+¥0</span><span class="as-hero__chg-label" id="sChgLabel">本月</span></span>
        </div>
        <div class="as-hero__pills">
          <div class="as-pill"><div class="as-pill__l">资产合计</div><div class="as-pill__v as-pill__v--assets js-money-mask" id="sAssets">¥0</div></div>
          <div class="as-pill"><div class="as-pill__l">负债（信用支付）</div><div class="as-pill__v as-pill__v--debt js-money-mask" id="sDebt">¥0</div></div>
        </div>
      </div>
      <div class="as-goal">
        <div class="as-goal__ring" id="goalProgress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <svg class="as-goal__svg" viewBox="0 0 108 108" aria-hidden="true">
            <circle class="as-goal__track" cx="54" cy="54" r="46"/>
            <circle class="as-goal__fill" id="goalBar" cx="54" cy="54" r="46"/>
          </svg>
          <div class="as-goal__center"><b id="goalPercent">—</b></div>
        </div>
        <span class="as-goal__head">
          <span id="goalEdit" class="as-goal__edit">年度目标净资产</span>
          <button type="button" class="as-goal__edit-btn" id="goalEditBtn" title="设置年度存钱目标" aria-label="设置年度存钱目标">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
          </button>
        </span>
        <div class="as-goal__grid">
          <div><span>目标</span><b id="goalTarget">—</b></div>
          <div><span>距目标还差</span><b id="goalLeft">—</b></div>
        </div>
      </div>
    </div>

    <!-- 3. 钱都放在哪：点击/点按色条与类型卡均常驻显示金额和占比，不依赖 hover -->
    <section class="card as-type-card">
      <div class="as-card-head"><h2>钱都放在哪</h2><span class="as-type-tip" id="asTypeTip">点下方色块或类型，查看金额与占比</span></div>
      <div class="as-type-bar" id="asTypeBar"></div>
      <div id="typeTotalBox" class="asset-type-pills as-type-pills"></div>
    </section>

    <div class="as-layout">
      <div class="as-main">
      <section class="card as-chart-card">
        <div class="as-card-head"><h2>每月净资产变化</h2>
          <div class="as-head-tools">
            <div class="as-range-pills" id="afRangePills">
              <button type="button" data-val="12m" class="active">近12个月</button>
              <button type="button" data-val="year">本年</button>
              <button type="button" data-val="6m">近6个月</button>
            </div>
            <button type="button" class="btn sm gray as-custom-btn" id="afCustomBtn">自定义月份</button>
          </div>
        </div>
        <p class="asset-desc">本月 − 上月，负值为减少。</p>
        <select id="afPreset" class="as-range-native" aria-label="资产时间区间"><option value="12m">最近 12 个月</option><option value="year">本年</option><option value="6m">最近 6 个月</option></select>
        <div class="as-custom-months" id="afCustomMonths">
          <label>开始 <input id="afStart" type="month"></label>
          <label>结束 <input id="afEnd" type="month"></label>
        </div>
        <div class="asset-legend">
          <span><i class="asset-dot" style="background:var(--ok);"></i>每月增加</span>
          <span><i class="asset-dot" style="background:#f97316;"></i>近6个月平均</span>
          <span><i class="asset-dot" style="background:var(--danger);"></i>比上月减少</span>
        </div>
        <canvas id="consumeChart" class="asset-chart"></canvas>
      </section>
      <section class="card as-net-card">
        <div class="as-card-head"><h2>净资产趋势</h2></div>
        <canvas id="netChart" class="asset-chart"></canvas>
      </section>
      </div>

      <div class="as-side">
      <section class="card as-insight-card">
        <div class="as-insight-pill">
          <div class="as-insight-head"><span class="as-insight-badge" id="aiVerdict">数据不足</span>
            <span class="jn-sm__acts">
              <button class="jn-sm__more" id="aaMore" type="button">详细分析 ›</button>
              <button class="jn-sm__more" id="aaEntry" type="button">${ICO_NOTE}月度复盘</button>
            </span>
          </div>
          <p class="as-insight-msg" id="aiNote">正在整理资产变化…</p>
          <div id="aiTrendDetails" hidden>
            <span id="aiVs6" class="jn-sm__num" data-base-class="jn-sm__num">—</span>
            <div class="jn-sm__bars jn-sm__bars--single" id="aiBars">
              <div class="jn-sm-bar__top"><span class="l" id="aiCurLabel">本月增加</span><span class="v" id="aiCurVal">—</span></div>
              <div class="jn-sm-bar__top"><span class="l">近6个月平均每月</span><span class="v" id="aiAvg6" data-base-class="v">—</span></div>
              <div class="jn-sm-bar__track jn-sm-bar__track--ref">
                <i class="jn-sm-bar__fill jn-sm-bar__fill--cur" id="aiCurFill" style="width:0%"></i>
                <span class="jn-sm-bar__tick" id="aiAvgTick" style="left:0%"></span>
              </div>
            </div>
          </div>
        </div>
        <div id="aiMore" hidden>
        <div class="asset-metric-list">
          <div class="asset-metric"><span>近12个月平均每月</span><b id="aiAvg12" data-base-class="asset-metric__value">—</b></div>
          <div class="asset-metric"><span>近12个月共增加</span><b id="aiTotal12" data-base-class="asset-metric__value">—</b></div>
          <div class="asset-metric"><span>增加最少的月份</span><b id="aiLowest" data-base-class="asset-metric__value">—</b></div>
        </div>
        </div>
      </section>
      <section class="card as-composition-card">
        <div class="as-card-head"><h2><span id="compTitle">最新月资产构成</span><span class="asset-title-year" id="compYear"></span></h2></div>
        <p class="asset-desc">按钱包类型汇总，信用支付单独作为负债展示。</p>
        <div class="asset-composition as-composition">
          <div id="typeDonut" class="asset-donut"></div>
          <div id="typeLegend" class="asset-legend-list"></div>
        </div>
      </section>
      </div>
    </div>

    <div class="card as-wallet-card">
      <div class="as-card-head">
        <h2>钱包 <span class="asset-small" id="walletMonthTag"></span><button type="button" class="rc-help as-formula-help" id="walletFormulaHelp" title="合计方式" aria-label="查看合计方式">?</button></h2>
        <button class="btn sm" id="walletAdd" type="button">＋ 新建钱包</button>
      </div>
      <div class="as-onboarding" id="assetOnboarding" hidden>
        <div class="as-onboarding__body">
          <b id="assetOnboardingTitle">先新建一个钱包</b>
          <p id="assetOnboardingText">先建银行卡、支付宝或信用支付，再录入每月余额，净资产会自动汇总。</p>
        </div>
        <button class="btn sm" id="assetOnboardingBtn" type="button">新建第一个钱包</button>
      </div>
      <div class="asset-notice" id="walletFormula" hidden><strong>合计方式：</strong>普通钱包与投资钱包 − 信用支付负债 = 本月家庭净资产。</div>
      <div id="walletCardList" class="as-wallet-list"></div>
      <table hidden><tbody id="walletTbody"></tbody></table>
      <p class="asset-small" style="margin-top:8px;">投资钱包保留本金/持有收益；信用支付计为负债；每个钱包仍可单独录入、编辑、查看记录和生成免密链接。</p>
    </div>

    <div class="card as-records-card">
      <div class="as-tabs">
        <button type="button" class="is-on" data-pane="mtt">月度各类型合计</button>
        <button type="button" data-pane="rec">月度记录</button>
      </div>
      <div class="as-pane is-on" id="paneMtt">
        <div class="scroll-box">
          <table class="asset-table as-mtt-table">
            <thead id="mttHead"></thead>
            <tbody id="mttBody"></tbody>
          </table>
        </div>
        <div id="mttCards" class="as-mtt-cards"></div>
      </div>
      <div class="as-pane" id="paneRec">
        <div class="scroll-box">
          <table class="asset-table">
            <thead><tr><th>月份</th><th>所属</th><th>钱包</th><th>金额</th><th>更新时间</th><th>操作</th></tr></thead>
            <tbody id="recTbody"></tbody>
          </table>
        </div>
      </div>
    </div>

    <details class="card push-card">
      <summary><span class="push-card__icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg></span>每月推送<span class="push-card__meta" id="pushSummary"></span><svg class="push-card__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg></summary>
      <div class="push-card__body">
      <div class="row">
        <div><label id="lbl-pushCh">通知渠道（可多选）</label><div id="pushCh" class="multi-pick" role="group" aria-labelledby="lbl-pushCh"></div></div>
        <div><label for="pushFmt">格式</label>
          <select id="pushFmt"><option value="text">text</option><option value="html">html</option><option value="markdown">markdown</option></select>
        </div>
      </div>
      <div class="row">
        <div><label id="lbl-pushDay">每月几号</label><div id="pushDay" class="multi-pick" role="group" aria-labelledby="lbl-pushDay"></div></div>
        <div><label id="lbl-pushHour">推送时间</label><div id="pushHour" class="multi-pick" role="group" aria-labelledby="lbl-pushHour"></div></div>
      </div>
      <label><input type="checkbox" id="pushEn" style="width:auto;"> 启用每月自动推送</label>
      <div style="margin-top:12px;"><button class="btn" id="pushSave">保存推送配置</button> <button class="btn gray" id="pushSend">立即推送</button></div>
      </div>
    </details>
  </main>`;
  return renderPage({ title: '资产报表', body, scripts: ['page-asset.js'], theme: user.theme });
}

/** 资产免密录入公开页 */
function publicAssetPage(showQuickLogin = true) {
  const body = `<main class="login-wrap" style="max-width:420px;" id="mainContent" tabindex="-1">
    <div class="card">
      <h1 style="text-align:center;color:var(--brand-text);font-size:20px;margin-bottom:6px;">${ICO_WALLET}<span id="walletName"></span></h1>
      <p class="as-rec-wallet-type public-wallet-meta"><b id="walletOwnerName"></b><span class="as-rec-wallet-type__kind" id="walletTypeName"></span></p>
      <p style="text-align:center;color:var(--muted);font-size:13px;margin-bottom:16px;">录入 <span id="monthLabel"></span>金额</p>
      ${showQuickLogin ? `<div style="text-align:center;margin-bottom:12px;"><button class="btn sm gray" id="quickLoginBtn">${ICO_KEY}用本人账号登录</button></div>` : ''}
      <div id="msg" class="msg"></div>
      <div id="content" style="display:none;">
        <form id="aForm">
          <div id="fields"></div>
          <button class="btn" style="width:100%;" type="submit">提交本月记录</button>
        </form>
        <div id="chartBox" style="display:none;margin-top:18px;">
          <h2 style="font-size:14px;color:var(--muted);">本年余额趋势（<span id="chartYear"></span>）</h2>
          <canvas id="walletChart" style="max-height:240px;"></canvas>
        </div>
      </div>
    </div>
  </main>`;
  return renderPage({ title: '资产录入', body, scripts: ['page-asset-public.js'] });
}

/** 体重免密报告查看页 */
function weightReportPage(showQuickLogin = true) {
  const body = `<main class="container" style="max-width:760px;margin:24px auto;" id="mainContent" tabindex="-1">
    <div class="card">
      <h2>${ICO_SCALE}体重曲线 ${showQuickLogin ? `<button class="btn sm gray" id="quickLoginBtn" style="float:right;">${ICO_KEY}用本人账号登录</button>` : ''}</h2>
      <div id="content" style="display:none;">
        <canvas id="rptChart" style="max-height:420px;"></canvas>
        <div id="rptHist" style="margin-top:20px;"></div>
      </div>
    </div>
  </main>`;
  return renderPage({ title: '体重曲线', body, scripts: ['page-weight-report.js'] });
}

/** 资产免密报告查看页 */
function assetReportPage(showQuickLogin = true) {
  const body = `<main class="container" style="max-width:760px;margin:24px auto;" id="mainContent" tabindex="-1">
    ${showQuickLogin ? `<div style="text-align:right;margin-bottom:12px;"><button class="btn sm gray" id="quickLoginBtn">${ICO_KEY}用本人账号登录</button></div>` : ''}
    <div id="content" style="display:none;">
      <div class="card"><h2>${ICO_WALLET}当月各类型合计</h2><div id="typeTotalBox"></div></div>
      <div class="card"><h2>${ICO_TRENDING}净资产趋势 <span class="muted" style="font-size:13px;font-weight:normal;">（最近12个月）</span></h2><canvas id="netChart" style="max-height:340px;"></canvas></div>
      <div class="card"><h2>每月净存 <span class="muted" style="font-size:13px;font-weight:normal;">（最近12个月）</span></h2><canvas id="consumeChart" style="max-height:340px;"></canvas></div>
      <div class="card"><h2>${ICO_CLIPBOARD}月度记录 <span class="muted" style="font-size:13px;font-weight:normal;">（最近12个月）</span></h2>
        <div class="scroll-box">
          <table>
            <thead><tr><th>月份</th><th>所属</th><th>钱包</th><th>金额</th><th>更新时间</th></tr></thead>
            <tbody id="mttBody"></tbody>
          </table>
        </div>
      </div>
    </div>
  </main>`;
  return renderPage({ title: '资产趋势', body, scripts: ['page-asset-report.js'] });
}

/** 基金持仓分布免密报告页 */
function fundReportPage(showQuickLogin = true) {
  const body = `<main class="container" style="max-width:640px;margin:24px auto;" id="mainContent" tabindex="-1">
    <div class="card">
      <h2 style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <span>${ICO_BAR_CHART}持仓分布</span>
        ${showQuickLogin ? `<button class="btn sm gray" id="quickLoginBtn" style="font-weight:normal;">${ICO_KEY}用本人账号登录</button>` : ''}
      </h2>
      <div id="content" style="display:none;">
        <canvas id="pieChart" style="max-height:420px;"></canvas>
      </div>
    </div>
    <div class="card" id="profitBox" style="display:none;">
      <h2>${ICO_TRENDING}近30天总收益曲线</h2>
      <canvas id="profitChart" style="max-height:300px;"></canvas>
      <h3 style="margin:20px 0 8px;font-size:16px;">每日收益明细</h3>
      <div class="scroll-box">
        <table><thead><tr style="background:var(--surface-2);"><th>日期</th><th>总收益(元)</th><th>较前一天增长(元)</th></tr></thead><tbody id="profitTbody"></tbody></table>
      </div>
    </div>
  </main>`;
  return renderPage({ title: '持仓分布', body, scripts: ['page-fund-report.js'] });
}

/** 待办清单页 */
function todoPage(user) {
  const body = renderTopbar(user, 'todo') + `<main class="container" id="mainContent" tabindex="-1">
    <!-- 顶部标题条：视图切换/新建/共享/显示 全保留原 id，交互零改动（手机端 actions 横向滑动）-->
    <div class="card todo-topbar">
      <div class="todo-topbar__intro">
        <div class="todo-topbar__title">待办清单</div>
        <div class="todo-topbar__sub"><span id="todoRootCount">0</span> 个主任务</div>
        ${renderTodoAiEntry(user)}
      </div>
      <div class="todo-topbar__actions">
        <button class="btn sm gray" id="viewToggle">${ICO_CARDS}卡片视图</button>
        <button class="btn sm" id="tAdd">+ 新建 ▾</button>
        <button class="btn sm gray" id="tListBtn">${ICO_USERS}共享分类</button>
        <input type="checkbox" id="hideDone" checked hidden>
        <button class="btn sm gray" id="displayOpts" title="显示选项">${ICO_SLIDERS}<span class="todo-display-btn__txt">显示 ▾</span></button>
      </div>
    </div>

    <!-- Hero 概览：未完成大数字 + 今天/逾期副标 + 三枚 KPI（四个统计 id 全保留，仅换外壳 class）-->
    <div class="card todo-hero">
      <div class="todo-hero__main">
        <div class="todo-hero__meta">今日待办节奏</div>
        <h1 class="todo-hero__story" id="todoStory">正在整理今天的任务…</h1>
        <div class="todo-hero__numline">
          <div class="todo-hero__num todo-sr-only" id="stPending">0</div>
          <div class="todo-hero__hint" id="todoTodayHint">今天没有到期任务</div>
        </div>
      </div>
      <div class="todo-hero__pills">
        <div class="todo-kpi"><div class="todo-kpi__l">已逾期</div><div class="todo-kpi__v todo-kpi__v--danger" id="stOverdue">0</div></div>
        <div class="todo-kpi"><div class="todo-kpi__l">已完成</div><div class="todo-kpi__v todo-kpi__v--ok" id="stDone">0</div></div>
        <div class="todo-kpi"><div class="todo-kpi__l">备忘录</div><div class="todo-kpi__v" id="stMemo">0</div></div>
      </div>
    </div>

    <div class="card">
      <div class="todo-list-card__head">
        <h2>待办清单</h2>
        <div id="statsHint" class="muted todo-list-card__hint"></div>
      </div>
      <div class="todo-quick-add">
        <div id="todoQuickInput" class="todo-title-editor" contenteditable="true" role="textbox" aria-multiline="false" maxlength="120" data-placeholder="输入待办事项，可写“明天”“11月1号”，按回车快速添加…"></div>
        <span id="todoQuickDue" class="todo-quick-due" role="status" aria-live="polite" hidden></span>
        <button type="button" class="btn sm" id="todoQuickBtn">添加</button>
      </div>
      <div class="todo-range todo-filter" id="todoFilter">
        <button data-filter="all">全部</button>
        <button data-filter="planned" class="active">计划中</button>
        <button data-filter="cur">今日+逾期</button>
        <button data-filter="today">今日</button>
        <button data-filter="overdue">逾期</button>
        <button data-filter="future">未来</button>
        <button data-filter="memo">备忘录</button>
        <button data-filter="done">已完成</button>
      </div>
      <div id="todoTreeHome">
        <div id="todoCrumb" class="todo-crumb" style="display:none;"></div>
        <div id="todoTree" class="todo-tree"></div>
      </div>
      <p class="muted" style="margin-top:8px;">每个任务的完成状态独立保存；每个顶层任务可生成免密协作链接，家人无需登录即可添加或勾选。</p>
    </div>

    <div class="card todo-chart-card">
      <div class="todo-chart-head">
        <div class="todo-chart-title"><h2>每天完成情况</h2><button type="button" class="btn sm gray todo-analyze-btn" id="todoAnalyzeBtn">${ICO_BAR_CHART}分析</button><button type="button" class="btn sm todo-chart-refresh" title="刷新图表"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block;"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg></button></div>
        <div class="todo-range" id="chartRange">
          <button data-range="month" class="active">当月</button>
          <button data-range="7d">近7天</button>
          <button data-range="30d">近30天</button>
          <button data-range="60d">近60天</button>
          <button data-range="6m">近半年</button>
          <button data-range="1y">近1年</button>
          <button data-range="3y">近3年</button>
        </div>
      </div>
      <div class="todo-chart-summary" id="todoChartSummary"></div>
      <canvas id="todoChart" style="max-height:300px;"></canvas>
    </div>

    <details class="card push-card">
      <summary><span class="push-card__icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg></span>每日推送<span class="push-card__meta" data-push-summary></span><svg class="push-card__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg></summary>
      <div class="push-card__body">
      <div class="row">
        <div><label id="lbl-pushCh">通知渠道（可多选）</label><div id="pushCh" class="multi-pick" role="group" aria-labelledby="lbl-pushCh"></div></div>
        <div><label for="pushFmt">格式</label>
          <select id="pushFmt"><option value="text">text</option><option value="html">html</option><option value="markdown">markdown</option></select>
        </div>
        <div><label id="lbl-pushHour">推送时间</label><div id="pushHour" class="multi-pick" role="group" aria-labelledby="lbl-pushHour"></div></div>
      </div>
      <label><input type="checkbox" id="pushEn" style="width:auto;"> 启用每日自动推送（仅推送未完成待办，逾期优先）</label>
      <div style="margin-top:12px;"><button class="btn" id="pushSave">保存推送配置</button> <button class="btn gray" id="pushSend">立即推送</button></div>
      </div>
    </details>
  </main>
  <div id="todoFullscreen" class="todo-fullscreen">
    <div id="todoDrawerMask" class="todo-drawer-mask"></div>
    <div id="todoDrawer" class="todo-drawer closed">
      <div class="todo-drawer__head">${ICO_FOLDER}分类目录 <button class="todo-drawer__close" id="drawerClose" aria-label="关闭">${ICO_CLOSE}</button></div>
      <div id="drawerList" class="todo-drawer__list"></div>
      <div id="drawerFoot" class="todo-drawer__foot">共 0 个分类</div>
    </div>
    <div class="todo-fs-main">
      <div class="todo-fs-top">
        <button class="fs-iconbtn" id="drawerToggle" style="display:none;" aria-label="分类">${ICO_MENU}</button>
        <button class="fs-iconbtn" id="tAddFs" aria-label="添加任务">＋</button>
        ${renderTodoAiEntry(user, true)}
        <button class="fs-segbtn" id="viewSwitchBtn" title="切换视图">${ICO_VIEW_CARD}<span class="fs-segbtn-name">卡片视图</span></button>
        <input type="checkbox" id="hideDoneFs" checked hidden>
        <button class="fs-iconbtn" id="displayOptsFs" title="显示选项">${ICO_SLIDERS}</button>
        <button class="fs-exitbtn" id="exitFullscreen">退出</button>
      </div>
      ${TODO_FS_LOADING_HTML}
    </div>

    <div id="bgSheetMask" class="bg-sheet-mask">
      <div class="bg-sheet" id="bgSheet">
        <div class="bg-sheet__handle"></div>
        <div class="bg-sheet__preview">
          <div class="bg-sp-top"><span>☰</span><span class="bg-sp-seg">卡片视图</span><span>＋</span></div>
          <div class="bg-sp-inner">
            <div class="bg-sp-row root"><span>准备国庆家庭旅行</span><i>2/5</i></div>
            <div class="bg-sp-row child">订往返机票</div>
            <div class="bg-sp-row child">订西湖边酒店</div>
            <div class="bg-sp-row child done">买转换插头</div>
          </div>
        </div>
        <div class="bg-sheet__label">选择待办全屏背景（保存后生效）</div>
        <div class="bg-cattabs" id="bgCatTabs">
          <button type="button" class="bg-cattab" data-cat="none">无</button>
          <button type="button" class="bg-cattab on" data-cat="solid">颜色</button>
          <button type="button" class="bg-cattab" data-cat="grad">渐变</button>
        </div>
        <div class="bg-swgroup" id="bgSwNone" data-cat="none">
          <button type="button" class="bg-sw" data-bg="" title="默认"></button>
        </div>
        <div class="bg-swgroup show" id="bgSwSolid" data-cat="solid">
          <button type="button" class="bg-sw" data-bg="solid-indigo" title="靛蓝"></button>
          <button type="button" class="bg-sw" data-bg="solid-steel" title="青蓝"></button>
          <button type="button" class="bg-sw" data-bg="solid-teal" title="蓝绿"></button>
          <button type="button" class="bg-sw" data-bg="solid-green" title="翠绿"></button>
          <button type="button" class="bg-sw" data-bg="solid-brown" title="赭棕"></button>
          <button type="button" class="bg-sw" data-bg="solid-rose" title="玫红"></button>
          <button type="button" class="bg-sw" data-bg="solid-purple" title="紫"></button>
          <button type="button" class="bg-sw" data-bg="solid-slate" title="石墨"></button>
          <button type="button" class="bg-sw" data-bg="solid-mint" title="浅绿"></button>
          <button type="button" class="bg-sw" data-bg="solid-sky" title="浅蓝"></button>
        </div>
        <div class="bg-swgroup" id="bgSwGrad" data-cat="grad">
          <button type="button" class="bg-sw" data-bg="aurora" title="极光"></button>
          <button type="button" class="bg-sw" data-bg="dawn" title="晨霞"></button>
          <button class="bg-sw" data-bg="matcha" title="抹茶"></button>
          <button type="button" class="bg-sw" data-bg="sea" title="海盐"></button>
          <button type="button" class="bg-sw" data-bg="dusk" title="暮色"></button>
        </div>
        <div class="bg-sheet__actions">
          <button type="button" class="btn gray" id="bgCancel">取消</button>
          <button type="button" class="btn" id="bgSave">保存并应用</button>
        </div>
      </div>
    </div>
  </div>`;
  return renderPage({ title: '待办清单', body, scripts: ['todo-core.js','page-todo.js'], theme: user.theme, bg: user.bgTheme });
}

/** 待办免密协作公开页（prefs 为链接主人的全屏背景/视图循环偏好） */
function publicTodoPage(prefs = {}) {
  // 免密页「用本人账号登录」按钮显隐跟随链接主人（缺省/未设置都显示）
  const showQl = prefs.showQuickLogin !== false;
  const body = `${todoOwnerPrefsScript(prefs)}<main class="container" style="max-width:560px;margin:24px auto;" id="mainContent" tabindex="-1">
    <div class="card">
      <h2>${ICO_NOTE}<span id="rootTitle">待办</span> ${showQl ? `<button class="btn sm gray" id="quickLoginBtn" style="float:right;">${ICO_KEY}用本人账号登录</button>` : ''}</h2>
      <p id="ownerLine" class="muted" style="margin-bottom:12px;"></p>
      <div id="msg" class="msg"></div>
      <div id="content" style="display:none;">
        <div id="statsHint" class="muted" style="font-size:12px;margin:0 0 8px;"></div>
        <div class="todo-stats" style="margin-bottom:14px;">
          <div class="todo-stat"><div class="n" id="stPending">0</div><div class="l">未完成</div></div>
          <div class="todo-stat overdue"><div class="n" id="stOverdue">0</div><div class="l">已逾期</div></div>
          <div class="todo-stat done"><div class="n" id="stDone">0</div><div class="l">已完成</div></div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:14px;">
          <button class="btn sm" id="tAddRoot">+ 添加任务</button>
          <button class="btn sm gray" id="viewToggle">${ICO_CARDS}卡片视图</button>
        </div>
        <div id="todoTreeHome">
          <div id="todoCrumb" class="todo-crumb" style="display:none;"></div>
          <div id="todoTree" class="todo-tree"></div>
        </div>
        <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border);">
          <h2 style="font-size:15px;margin-bottom:12px;">近7天完成情况 <button type="button" class="btn sm todo-chart-refresh" title="刷新图表" style="float:right;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block;"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg></button></h2>
          <canvas id="todoChart" style="max-height:240px;"></canvas>
        </div>
      </div>
    </div>
  </main>
  <div id="todoFullscreen" class="todo-fullscreen">
    <div id="todoDrawerMask" class="todo-drawer-mask"></div>
    <div id="todoDrawer" class="todo-drawer closed">
      <div class="todo-drawer__head">${ICO_FOLDER}分类目录 <button class="todo-drawer__close" id="drawerClose" aria-label="关闭">${ICO_CLOSE}</button></div>
      <div id="drawerList" class="todo-drawer__list"></div>
      <div id="drawerFoot" class="todo-drawer__foot">共 0 个分类</div>
    </div>
    <div class="todo-fs-main">
      <div class="todo-fs-top">
        <button class="fs-iconbtn" id="tAddFs" aria-label="添加任务">＋</button>
        <button class="fs-segbtn" id="viewSwitchBtn" title="切换视图">${ICO_VIEW_CARD}<span class="fs-segbtn-name">卡片视图</span></button>
      </div>
      ${TODO_FS_LOADING_HTML}
    </div>
  </div>`;
  return renderPage({ title: '待办协作', body, scripts: ['todo-core.js','page-todo-public.js'], bg: prefs.bg || '' });
}

/** 待办免密报告查看页（prefs 为链接主人的全屏背景/视图循环偏好） */
function todoReportPage(prefs = {}) {
  // 免密页「用本人账号登录」按钮显隐跟随链接主人（缺省/未设置都显示）
  const showQl = prefs.showQuickLogin !== false;
  const body = `${todoOwnerPrefsScript(prefs)}<main class="container" style="max-width:640px;margin:24px auto;" id="mainContent" tabindex="-1">
    <div id="content" style="display:none;">
      <!-- 顶部标题条：视图/添加/登录 原 id 全保留，交互零改动（复用登录态 todo-topbar 样式）-->
      <div class="card todo-topbar">
        <div class="todo-topbar__intro">
          <div class="todo-topbar__title">今日 + 逾期待办</div>
          <div class="todo-topbar__sub"><span id="todoRootCount">0</span> 个主任务</div>
        </div>
        <div class="todo-topbar__actions">
          <button class="btn sm gray" id="viewToggle">${ICO_CARDS}卡片视图</button>
          <button class="btn sm" id="tAddRoot">+ 添加任务</button>
          ${showQl ? `<button class="btn sm gray" id="quickLoginBtn">${ICO_KEY}用本人账号登录</button>` : ''}
        </div>
      </div>

      <!-- Hero 概览：未完成大数字 + 今天/逾期副标 + 两枚 KPI（报告页 cur 口径无备忘录，复用登录态 todo-hero 样式）-->
      <div class="card todo-hero">
        <div class="todo-hero__main">
          <div class="todo-hero__meta">未完成任务</div>
        <div class="todo-hero__numline">
            <div class="todo-hero__num" id="stPending">0</div>
            <div class="todo-hero__hint" id="todoTodayHint">今天没有到期任务</div>
          </div>
        </div>
        <div class="todo-hero__pills">
          <div class="todo-kpi"><div class="todo-kpi__l">已逾期</div><div class="todo-kpi__v todo-kpi__v--danger" id="stOverdue">0</div></div>
          <div class="todo-kpi"><div class="todo-kpi__l">已完成</div><div class="todo-kpi__v todo-kpi__v--ok" id="stDone">0</div></div>
        </div>
      </div>

      <div class="card">
        <div class="todo-list-card__head">
          <h2>待办清单</h2>
          <div id="statsHint" class="muted todo-list-card__hint"></div>
        </div>
        <div id="todoTreeHome">
          <div id="todoCrumb" class="todo-crumb" style="display:none;margin-top:14px;"></div>
          <div id="todoTree" class="todo-tree" style="margin-top:14px;"></div>
        </div>
      </div>
      <div class="card">
        <div class="todo-chart-head">
          <h2 style="margin:0;display:flex;align-items:center;gap:8px;flex:1 1 auto;min-width:max-content;white-space:nowrap;">每天完成情况 <button type="button" class="btn sm gray todo-analyze-btn" id="todoAnalyzeBtn">${ICO_BAR_CHART}分析</button><button type="button" class="btn sm todo-chart-refresh" title="刷新图表" style="margin-left:auto;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block;"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg></button></h2>
          <div class="todo-range" id="chartRange">
            <button data-range="month" class="active">当月</button>
            <button data-range="7d">近7天</button>
            <button data-range="30d">近30天</button>
          </div>
        </div>
        <canvas id="todoChart" style="max-height:280px;"></canvas>
      </div>
    </div>
  </main>
  <div id="todoFullscreen" class="todo-fullscreen">
    <div id="todoDrawerMask" class="todo-drawer-mask"></div>
    <div id="todoDrawer" class="todo-drawer closed">
      <div class="todo-drawer__head">${ICO_FOLDER}分类目录 <button class="todo-drawer__close" id="drawerClose" aria-label="关闭">${ICO_CLOSE}</button></div>
      <div id="drawerList" class="todo-drawer__list"></div>
      <div id="drawerFoot" class="todo-drawer__foot">共 0 个分类</div>
    </div>
    <div class="todo-fs-main">
      <div class="todo-fs-top">
        <button class="fs-iconbtn" id="tAddFs" aria-label="添加任务">＋</button>
        <button class="fs-segbtn" id="viewSwitchBtn" title="切换视图">${ICO_VIEW_CARD}<span class="fs-segbtn-name">卡片视图</span></button>
        <button class="fs-exitbtn" id="exitFullscreen">退出</button>
      </div>
      ${TODO_FS_LOADING_HTML}
    </div>
  </div>`;
  return renderPage({ title: '今日待办', body, scripts: ['todo-core.js','page-todo-report.js'], bg: prefs.bg || '' });
}

/** 待办免密汇总协作页（跨全部清单，今天+逾期，可勾选/编辑/添加；prefs 为链接主人的全屏背景/视图循环偏好） */
function todoCollabPage(prefs = {}) {
  // 免密页「用本人账号登录」按钮显隐跟随链接主人（缺省/未设置都显示）
  const showQl = prefs.showQuickLogin !== false;
  const body = `${todoOwnerPrefsScript(prefs)}<main class="container" style="max-width:640px;margin:24px auto;" id="mainContent" tabindex="-1">
    <div class="card">
      <h2>${ICO_NOTE}<span id="ownerTitle">待办协作</span> ${showQl ? `<button class="btn sm gray" id="quickLoginBtn" style="float:right;">${ICO_KEY}用本人账号登录</button>` : ''}</h2>
      <p class="muted" style="margin-bottom:12px;">今日到期与逾期任务，可直接勾选、编辑或添加。</p>
      <div id="msg" class="msg"></div>
      <div id="content" style="display:none;">
        <div id="statsHint" class="muted" style="font-size:12px;margin:0 0 8px;"></div>
        <div class="todo-stats" style="margin-bottom:14px;">
          <div class="todo-stat"><div class="n" id="stPending">0</div><div class="l">未完成</div></div>
          <div class="todo-stat overdue"><div class="n" id="stOverdue">0</div><div class="l">已逾期</div></div>
          <div class="todo-stat done"><div class="n" id="stDone">0</div><div class="l">已完成</div></div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:14px;">
          <button class="btn sm" id="tAddRoot">+ 添加任务</button>
          <button class="btn sm gray" id="viewToggle">${ICO_CARDS}卡片视图</button>
        </div>
        <div id="todoTreeHome">
          <div id="todoCrumb" class="todo-crumb" style="display:none;"></div>
          <div id="todoTree" class="todo-tree"></div>
        </div>
        <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border);">
          <h2 style="font-size:15px;margin-bottom:12px;">近7天完成情况 <button type="button" class="btn sm todo-chart-refresh" title="刷新图表" style="float:right;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block;"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg></button></h2>
          <canvas id="todoChart" style="max-height:240px;"></canvas>
        </div>
      </div>
    </div>
  </main>
  <div id="todoFullscreen" class="todo-fullscreen">
    <div id="todoDrawerMask" class="todo-drawer-mask"></div>
    <div id="todoDrawer" class="todo-drawer closed">
      <div class="todo-drawer__head">${ICO_FOLDER}分类目录 <button class="todo-drawer__close" id="drawerClose" aria-label="关闭">${ICO_CLOSE}</button></div>
      <div id="drawerList" class="todo-drawer__list"></div>
      <div id="drawerFoot" class="todo-drawer__foot">共 0 个分类</div>
    </div>
    <div class="todo-fs-main">
      <div class="todo-fs-top">
        <button class="fs-iconbtn" id="tAddFs" aria-label="添加任务">＋</button>
        <button class="fs-segbtn" id="viewSwitchBtn" title="切换视图">${ICO_VIEW_CARD}<span class="fs-segbtn-name">卡片视图</span></button>
      </div>
      ${TODO_FS_LOADING_HTML}
    </div>
  </div>`;
  return renderPage({ title: '待办协作', body, scripts: ['todo-core.js','page-todo-collab.js'], bg: prefs.bg || '' });
}

/**
 * APP 下载页：正文 Markdown 由超管维护，普通用户只读展示
 * @param {Object} user - 登录用户
 * @param {string} mdContent - 当前 Markdown 正文（空 = 未发布）
 * @param {string} updatedAt - 更新时间戳
 */
function downloadPage(user, mdContent, updatedAt) {
  const isAdmin = !!user && user.role === 'admin';
  const has = !!(mdContent && mdContent.trim());
  // 原文随 JSON script 下发（前端渲染 + 编辑回填）；< 转义防 </script> 截断
  const dlData = JSON.stringify({ md: mdContent || '', at: updatedAt || '' }).replace(/</g, '\\u003c');
  // user 为 null = 未登录公开访问：不渲染侧栏外壳，标题右侧改放登录入口
  const headBtn = isAdmin
    ? '<button class="btn sm gray" id="dlEditBtn">' + ICO_NOTE + '编辑内容</button>'
    : (user ? '' : '<a href="/login" class="btn sm gray">' + ICO_KEY + '登录</a>');
  const body = (user ? renderTopbar(user, 'download') : '') + `<main class="container" id="mainContent" tabindex="-1">
    <div class="card">
      <div class="dl-head">
        <h2>${ICO_SMARTPHONE}APP 下载</h2>
        ${headBtn}
      </div>
      <div id="dlMeta" class="muted dl-meta"></div>
      <script type="application/json" id="dlData">${dlData}<\/script>
      ${has ? '<div id="dlContent" class="md-body"></div>' :
        `<div class="dl-empty">${ICO_SMARTPHONE}暂未提供下载内容${isAdmin
          ? '<div><button class="btn sm" id="dlEmptyEditBtn">' + ICO_NOTE + '编辑内容</button></div>' : ''}</div>`}
    </div>
  </main>`;
  return renderPage({ title: 'APP 下载', body, scripts: ['page-download.js'], theme: user ? user.theme : 'light' });
}

export {
  loginPage, changePasswordPage, dashboardPage, adminPage, setupPage, monitorPage, fundPage, publicBuyPage,
  weightPage, publicWeightPage, settingsPage, assetPage, publicAssetPage, channelsPage,
  forgotPasswordPage, resetPasswordPage,
  weightReportPage, assetReportPage, fundReportPage,
  todoPage, publicTodoPage, todoReportPage, todoCollabPage, storageAdminPage, downloadPage
};
