/**
 * HTML 页面框架：统一 CSS、导航、页面外壳
 */

// 与 static.js 构成循环 import：仅在 renderPage 函数体内调用 assetUrl（请求时才执行），
// ESM live binding 下模块已全部就绪。静态资源 URL 带「内容 hash」版本：内容变 hash 自动变、
// 浏览器自动重新下载，内容不变则走 immutable 强缓存零传输，无需手动维护版本号。
import { assetUrl } from './static.js';
import { AI_CSS } from './ai-assistant.js';

/**
 * 站点 favicon（SVG 矢量）· 环中纸飞机：
 * 白色开口圆环 = 生活总控仪表盘（右上留缺口）；环内纸飞机 = 每天晨间主动推送；
 * 缺口处暖橙点 #FF7A59 = 晨光。背景品牌渐变 #4F63E8 → #7C5CFF → #A855F7。
 * 视口 0 0 108 108，与 Android adaptive icon 三层同源（系统 mask 不同，favicon 底自带圆角）。
 * 经 /s/favicon.svg 外链，内容 hash 自动缓存。
 */
const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#4F63E8"/><stop offset=".55" stop-color="#7C5CFF"/><stop offset="1" stop-color="#A855F7"/>
</linearGradient></defs>
<rect width="108" height="108" rx="24" fill="url(#g)"/>
<path d="M77.8,46.3 A25,25 0 1,1 63.4,30.8" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/>
<g transform="translate(54 54) scale(0.48) translate(-54 -54)">
<path d="M79.2,28.8 L28.8,50.8 L53.3,57.2 L59.8,79.2 Z"
  fill="#fff" stroke="#fff" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>
</g>
<circle cx="75.2" cy="34.2" r="5.6" fill="#FF7A59"/>
</svg>`;

/**
 * 渲染完整 HTML 页面
 * @param {Object} opts - { title, body, scripts?, script? }
 *   scripts: 页特定外链脚本文件名数组（如 ['todo-core.js','page-todo.js']），common.js 恒载
 *   script : 需内联的小段 bootstrap 脚本（可空）；大段 JS 一律走 /s/ 外链以便缓存
 * @returns {string}
 */
// 界面背景合法值（与 auth.api.js BG_THEMES 同口径）：空串=默认；命名=渐变；solid-*=纯色
const SOLID_BG = ['indigo','steel','teal','green','brown','rose','purple','slate','mint','sky'];
const BG_ATTRS = ['', 'aurora', 'dawn', 'matcha', 'sea', 'dusk']
    .concat(SOLID_BG.map(n => 'solid-' + n));

function renderPage({ title = '控制台', body = '', script = '', scripts = [], theme = 'light', bg = '' }) {
  const jsLinks = [assetUrl('common.js')]
      .concat(scripts.map(s => assetUrl(s)))
      .map(src => `<script src="${src}"></script>`)
      .join('\n');
  // data-theme 服务端直出: 登录态页按用户偏好(light/dark/eye)首屏即正确配色, 无 JS 闪白;
  // 免密/登录页固定 light（含待办三免密页：背景跟随主人但主题不跟随，背景呈浅色版）
  const themeAttr = ['light', 'dark', 'eye'].includes(theme) ? theme : 'light';
  // data-bg 服务端直出: 登录态页按用户保存的背景首屏即正确, 无 JS 闪烁;
  // 待办三免密页(/t/ /tr/ /tc/)透传链接主人保存的背景; 登录页与其余免密页固定空串(默认)
  const bgAttr = BG_ATTRS.includes(bg) ? bg : '';
  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="${themeAttr}" data-bg="${bgAttr}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title ? title + ' - 生活清单' : '生活清单'}</title>
<link rel="icon" type="image/svg+xml" href="${assetUrl('favicon.svg')}">
<link rel="stylesheet" href="${assetUrl('core.css')}">
</head>
<body class="booting">
<a class="skip-link todo-sr-only" href="#mainContent">跳到主内容</a>
<div id="liveRegion" class="todo-sr-only" aria-live="polite" aria-atomic="true"></div>
<div id="globalLoading" class="boot-visible" style="display:flex;">
  <div style="text-align:center;">
    <div class="spinner"></div>
    <div id="loadingText" style="margin-top:8px;color:var(--brand-text);font-size:14px;">加载中…</div>
    <div id="loadingBar" class="loading-bar" style="display:none;"><div class="lb-fill"></div></div>
  </div>
</div>
<div id="modalMask" class="modal-mask" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
  <div class="modal-box">
    <div class="modal-head"><span id="modalTitle"></span><button type="button" id="modalClose" aria-label="关闭">&times;</button></div>
    <div id="modalBody" class="modal-body"></div>
  </div>
</div>
${body}
<script src="${assetUrl('chart.js')}"></script>
<script src="${assetUrl('marked.js')}"></script>
<script src="${assetUrl('purify.js')}"></script>
${jsLinks}
${script ? `<script>${script}</script>` : ''}
</body>
</html>`;
}

const BASE_CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }

/* ============ 主题变量: :root 为浅色(现状值), [data-theme=dark/eye] 覆盖 ============
   结构性配色(页面底/文字/容器/边框/输入/语义色)全部走变量, 跟随 data-theme;
   装饰性品牌渐变(topbar/按钮)、模块 accent、优先级色等三套主题保留, 不在此列。 */
:root {
  --bg: #F2F2F7;
  /* 主题表面：跟随全站主题的不透明实色（供全屏内"不透明抽屉/浮层"引用，区别于白磨砂） */
  --surface-global: #fff;
  /* 圆角尺度（唯一事实源）：小=控件 / 中=浮层菜单 / 大=卡片 */
  --r-sm: 8px;
  --r-md: 12px;
  --r-lg: 16px;
  /* 内置背景图（整图层，直接给全屏容器/选择色块复用） */
  --bgimg-default:
    radial-gradient(1000px 600px at 12% -5%, rgba(255,122,89,.15), transparent 55%),
    radial-gradient(900px 550px at 88% 8%, rgba(168,85,247,.12), transparent 55%),
    radial-gradient(1100px 700px at 50% 100%, rgba(59,130,246,.10), transparent 55%), #F2F2F7;
  --bgimg-aurora:
    radial-gradient(720px 480px at 12% -8%, rgba(52,211,153,.30), transparent 62%),
    radial-gradient(620px 480px at 102% 12%, rgba(96,165,250,.26), transparent 60%),
    radial-gradient(720px 560px at 45% 108%, rgba(168,85,247,.22), transparent 66%),
    linear-gradient(180deg,#ecf6f0 0%,#f4f2fb 100%);
  --bgimg-dawn:
    radial-gradient(720px 480px at 18% -8%, rgba(251,146,122,.32), transparent 62%),
    radial-gradient(620px 460px at 96% 8%, rgba(251,191,36,.24), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(244,114,182,.22), transparent 66%),
    linear-gradient(180deg,#fdf0ea 0%,#fbf2f7 100%);
  --bgimg-matcha:
    radial-gradient(720px 480px at 14% -8%, rgba(134,196,135,.30), transparent 62%),
    radial-gradient(620px 470px at 100% 10%, rgba(190,215,140,.24), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(94,170,140,.18), transparent 66%),
    linear-gradient(180deg,#eef6ea 0%,#f2f6ec 100%);
  --bgimg-sea:
    radial-gradient(720px 480px at 14% -8%, rgba(96,165,250,.28), transparent 62%),
    radial-gradient(620px 470px at 100% 10%, rgba(45,212,191,.26), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(125,180,240,.18), transparent 66%),
    linear-gradient(180deg,#ecf4fb 0%,#eef6f7 100%);
  --bgimg-dusk:
    radial-gradient(720px 480px at 88% -8%, rgba(168,85,247,.28), transparent 62%),
    radial-gradient(640px 470px at 10% 6%, rgba(251,113,133,.24), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(217,150,255,.20), transparent 66%),
    linear-gradient(180deg,#f3f0fb 0%,#fbf1f6 100%);
  /* 暗色版背景（仅暗色主题全屏使用；预览样图恒浅色） */
  --bgimg-matcha-dark:
    radial-gradient(700px 460px at 14% -10%, rgba(90,160,100,.16), transparent 60%),
    radial-gradient(640px 440px at 100% 8%, rgba(120,170,90,.10), transparent 58%),
    radial-gradient(720px 540px at 50% 108%, rgba(60,120,90,.10), transparent 64%),
    linear-gradient(180deg,#121b15,#0f1611);
  --bgimg-aurora-dark:
    radial-gradient(700px 460px at 12% -10%, rgba(52,211,180,.16), transparent 60%),
    radial-gradient(640px 440px at 102% 10%, rgba(96,165,250,.13), transparent 58%),
    radial-gradient(720px 540px at 45% 108%, rgba(168,85,247,.12), transparent 64%),
    linear-gradient(180deg,#0d1a18,#0c1316);
  --bgimg-dawn-dark:
    radial-gradient(700px 460px at 18% -10%, rgba(251,140,110,.15), transparent 60%),
    radial-gradient(640px 440px at 96% 8%, rgba(251,170,90,.10), transparent 58%),
    radial-gradient(720px 540px at 50% 108%, rgba(220,120,150,.10), transparent 64%),
    linear-gradient(180deg,#1d1410,#160f0d);
  --bgimg-sea-dark:
    radial-gradient(700px 460px at 14% -10%, rgba(96,160,240,.15), transparent 60%),
    radial-gradient(640px 440px at 100% 8%, rgba(80,180,200,.11), transparent 58%),
    radial-gradient(720px 540px at 50% 108%, rgba(100,150,220,.10), transparent 64%),
    linear-gradient(180deg,#0e1822,#0b1218);
  --bgimg-dusk-dark:
    radial-gradient(700px 460px at 88% -10%, rgba(170,130,240,.17), transparent 60%),
    radial-gradient(640px 440px at 10% 6%, rgba(230,130,180,.11), transparent 58%),
    radial-gradient(720px 540px at 50% 108%, rgba(190,150,255,.11), transparent 64%),
    linear-gradient(180deg,#17101f,#110b18);
  /* 色块专用代表色：整背景含大尺寸光斑，直接缩到 58px 色块时光斑浓缩会偏色，
     故色块用各款主色的小渐变（选项预览性质，三主题取值一致），默认档为纯奶白 */
  --sw-default: linear-gradient(135deg, #fbfaf7 0%, #edeae2 100%);
  --sw-aurora:  linear-gradient(135deg, #6ee7b7 0%, #60a5fa 100%);
  --sw-dawn:    linear-gradient(135deg, #fca088 0%, #f9a8d4 100%);
  --sw-matcha:  linear-gradient(135deg, #9bd49c 0%, #c3dc97 100%);
  --sw-sea:     linear-gradient(135deg, #6ab0f3 0%, #67e0d0 100%);
  --sw-dusk:    linear-gradient(135deg, #b277ff 0%, #fb7f9a 100%);
  /* 手风琴全屏：非默认背景时列表区改半透明磨砂，让背景透出且文字可读 */
  --bg-veil: rgba(255,255,255,.56);
  --text: #1f2329;          /* 主文字/标题 */
  --text-strong: #14141E;   /* 数字/强标题 */
  --label: #6C6C7E;         /* 表单标签/表头/小标题(原 #6C6C7E) */
  --link-dim: #5a6b9a;      /* 可点击次要文字: 操作图标/筛选钮(原 #5a6b9a) */
  --muted: #6f7079;         /* 弱化说明 .muted/关闭钮(原 #999, 提深达 AA) */
  --muted-2: #5b6289;       /* 蓝灰说明 todo-count/note(提深达 AA 4.5+) */
  --faint: #8e95a8;         /* 完成删除线/最弱 */
  --surface: #fbfbfd;       /* 中性偏冷柔和白(非纯白不刺眼、不带黄): 弹窗/菜单/卡片 */
  --surface-2: #f4f4f8;     /* 次级容器: root 行/面包屑 */
  --surface-group: #eef4f8; /* 钱包所属人分组：浅蓝灰，PC/手机共用 */
  --surface-group-border: #dfe8ef;
  --wallet-tile-bg: #fcfdfe;
  --surface-3: #f6f6fa;     /* 统计条 */
  --surface-done: #f3f3f7;  /* 已完成卡片底 */
  --card-glass: rgba(255,255,255,.72);   /* 玻璃卡片底 */
  --card-glass-solid: rgba(255,255,255,.92);
  --card-border: rgba(255,255,255,.6);
  --stat-glass: rgba(255,255,255,.55);
  --input-bg: rgba(255,255,255,.75);
  --border: #e9ecf3;        /* 容器/分隔边 */
  --border-strong: #d9dbe3; /* 输入/面板边 */
  --border-input: #E4E1D8;
  --check-ring: #c9cfda;    /* 未勾选圆圈边框(原 #c7ccd6/#d9d9d9) */
  --hover-bg: #f0f2f8;      /* 中性 hover 底 */
  --hover-brand: #f0eafb;   /* 品牌浅 tint hover 底 */
  --scrollbar-thumb: rgba(124,58,237,.30);
  --scrollbar-thumb-hover: rgba(124,58,237,.55);
  --brand-border: #dfe4fb;  /* 品牌浅紫边框(hover/添加框/拖拽) */
  --brand: #A855F7;
  --brand-strong: #7C3AED;  /* 实色/渐变首段: 侧栏 logo(白字对比 5.6:1) */
  --brand-grad: linear-gradient(135deg, #7C3AED 0%, #6D28D9 100%);  /* 仅品牌时刻: logo/登录/勉励卡 */
  --brand-text: #7C3AED;    /* 文字/链接用品牌色(对比 ≥4.5) */
  --brand-tint: #F3EEFE;    /* 品牌浅紫底(blockquote/标签/按压态) */
  --on-brand: #fff;
  --danger: #cf1322;
  --ok: #34b34a;
  --ok-text: #15803d;       /* 成功语义文字(对比 ≥4.5) */
  --danger-bg: #fff1f0;
  --ok-bg: #f6ffed;
  --warn: #b45309;        /* 临近到期(明天/本周内)琥珀色 */
  --warn-bg: #fdf2e2;
  /* 实心语义底(白字按钮/Toast)与金融涨跌文字: 浅色取值与历史 hex 一致, 暗/护眼另定 */
  --danger-strong: #cf1322;
  --ok-strong: #389e0d;
  --up: #cf1322;
  --down: #389e0d;
  /* child_due「各自截止」模式标识: 品牌浅紫族(与"今天"chip 同语言, 低唤醒), 三主题各自取值 */
  --cd-bg: #F3EEFE;
  --cd-fg: #7C3AED;
  --cd-border: #dfe4fb;
  --th-bg: rgba(20,20,40,.025);
  --th-border: rgba(20,20,40,.06);
  /* 减肥竞赛名次色（金/银/铜，三主题各自取值） */
  --gold: #b8860b; --gold-bg: rgba(212,160,23,.12);
  --silver: #6b7280; --silver-bg: rgba(120,130,145,.14);
  --bronze: #9a5b27; --bronze-bg: rgba(184,115,51,.14);
  --loading-mask: rgba(242,242,247,.65);
  --sticky-th: rgba(242,242,247,.96);
  --code-bg: rgba(127,127,127,.15);
}
[data-theme="dark"] {
  --bg: #17181F;
  --surface-global: #22242e;
  --bgimg-default:
    radial-gradient(1000px 600px at 12% -5%, rgba(255,122,89,.08), transparent 55%),
    radial-gradient(900px 550px at 88% 8%, rgba(168,85,247,.12), transparent 55%),
    radial-gradient(1100px 700px at 50% 100%, rgba(59,130,246,.10), transparent 55%), #17181F;
  --bgimg-aurora:
    radial-gradient(720px 480px at 12% -8%, rgba(52,211,153,.32), transparent 62%),
    radial-gradient(620px 480px at 102% 12%, rgba(96,165,250,.30), transparent 60%),
    radial-gradient(720px 560px at 45% 108%, rgba(168,85,247,.34), transparent 66%),
    linear-gradient(180deg,#0a151f 0%,#0e0d1d 100%);
  --bgimg-dawn:
    radial-gradient(720px 480px at 18% -8%, rgba(251,146,122,.30), transparent 62%),
    radial-gradient(620px 460px at 96% 8%, rgba(244,114,182,.28), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(251,191,36,.14), transparent 66%),
    linear-gradient(180deg,#1c1118 0%,#130e1c 100%);
  --bgimg-matcha:
    radial-gradient(720px 480px at 14% -8%, rgba(110,190,130,.30), transparent 62%),
    radial-gradient(620px 470px at 100% 10%, rgba(170,210,120,.18), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(80,160,150,.22), transparent 66%),
    linear-gradient(180deg,#0b1813 0%,#0c1514 100%);
  --bgimg-sea:
    radial-gradient(720px 480px at 14% -8%, rgba(96,165,250,.30), transparent 62%),
    radial-gradient(620px 470px at 100% 10%, rgba(45,212,191,.26), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(80,140,220,.24), transparent 66%),
    linear-gradient(180deg,#081420 0%,#0a131d 100%);
  --bgimg-dusk:
    radial-gradient(720px 480px at 88% -8%, rgba(168,85,247,.34), transparent 62%),
    radial-gradient(640px 470px at 10% 6%, rgba(251,113,133,.26), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(217,150,255,.22), transparent 66%),
    linear-gradient(180deg,#130e20 0%,#1a0f1e 100%);
  --bg-veil: rgba(14,16,28,.50);
  --text: #dde0ea;
  --text-strong: #e6e9f2;
  --label: #a4abc0;
  --link-dim: #b2bacf;
  --muted: #8a90a6;
  --muted-2: #8890b8;
  --faint: #8288a8;
  --surface: #22242e;
  --surface-2: #292c38;
  --surface-group: #292c38;
  --surface-group-border: #363a47;
  --wallet-tile-bg: #2c2f3a;
  --surface-3: #262936;
  --surface-done: #20222d;
  --card-glass: rgba(34,36,46,.72);
  --card-glass-solid: rgba(34,36,46,.94);
  --card-border: rgba(255,255,255,.08);
  --stat-glass: rgba(255,255,255,.04);
  --input-bg: rgba(255,255,255,.06);
  --border: #2e3448;
  --border-strong: #3a4157;
  --border-input: #343b52;
  --check-ring: #5a6280;
  --hover-bg: rgba(255,255,255,.06);
  --hover-brand: rgba(168,85,247,.20);
  --scrollbar-thumb: rgba(192,132,252,.28);
  --scrollbar-thumb-hover: rgba(192,132,252,.5);
  --brand-border: rgba(185,123,255,.45);
  --brand: #b97bff;
  --brand-text: #c084fc;
  --brand-tint: rgba(168,85,247,.18);
  --danger: #ff6b6b;
  --ok: #4ade80;
  --ok-text: #4ade80;
  --danger-bg: rgba(255,107,107,.14);
  --ok-bg: rgba(74,222,128,.12);
  --warn: #fbbf24;
  --warn-bg: rgba(251,191,36,.15);
  --danger-strong: #dc2626;
  --ok-strong: #16a34a;
  --up: #ff6b6b;
  --down: #4ade80;
  --cd-bg: rgba(168,85,247,.18);
  --cd-fg: #b97bff;
  --cd-border: rgba(185,123,255,.45);
  --th-bg: rgba(255,255,255,.04);
  --th-border: rgba(255,255,255,.08);
  --gold: #f5c542; --gold-bg: rgba(245,197,66,.16);
  --silver: #c2c9d4; --silver-bg: rgba(180,190,205,.14);
  --bronze: #e0995e; --bronze-bg: rgba(224,153,94,.16);
  --loading-mask: rgba(10,12,20,.6);
  --sticky-th: rgba(34,36,46,.96);
  --code-bg: rgba(255,255,255,.12);
}
[data-theme="eye"] {
  --bg: #f3eee0;
  --surface-global: #faf6ea;
  --bgimg-default:
    radial-gradient(1000px 600px at 12% -5%, rgba(214,168,90,.14), transparent 55%),
    radial-gradient(900px 550px at 88% 8%, rgba(168,85,247,.10), transparent 55%),
    radial-gradient(1100px 700px at 50% 100%, rgba(90,160,140,.10), transparent 55%), #f3eee0;
  --bgimg-aurora:
    radial-gradient(720px 480px at 12% -8%, rgba(90,170,130,.22), transparent 62%),
    radial-gradient(620px 480px at 102% 12%, rgba(120,150,200,.18), transparent 60%),
    radial-gradient(720px 560px at 45% 108%, rgba(150,110,200,.16), transparent 66%),
    linear-gradient(180deg,#edeada 0%,#ece7d8 100%);
  --bgimg-dawn:
    radial-gradient(720px 480px at 18% -8%, rgba(220,150,110,.22), transparent 62%),
    radial-gradient(620px 460px at 96% 8%, rgba(215,180,110,.18), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(200,130,170,.16), transparent 66%),
    linear-gradient(180deg,#f2ede0 0%,#f0e9dd 100%);
  --bgimg-matcha:
    radial-gradient(720px 480px at 14% -8%, rgba(150,180,110,.22), transparent 62%),
    radial-gradient(620px 470px at 100% 10%, rgba(180,190,130,.16), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(120,165,120,.14), transparent 66%),
    linear-gradient(180deg,#eee9d9 0%,#ece8d6 100%);
  --bgimg-sea:
    radial-gradient(720px 480px at 14% -8%, rgba(120,160,200,.20), transparent 62%),
    radial-gradient(620px 470px at 100% 10%, rgba(110,180,170,.18), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(130,170,200,.13), transparent 66%),
    linear-gradient(180deg,#ede9da 0%,#e9e7d5 100%);
  --bgimg-dusk:
    radial-gradient(720px 480px at 88% -8%, rgba(150,110,200,.20), transparent 62%),
    radial-gradient(640px 470px at 10% 6%, rgba(205,130,150,.18), transparent 60%),
    radial-gradient(700px 560px at 50% 108%, rgba(180,140,200,.14), transparent 66%),
    linear-gradient(180deg,#efeada 0%,#f1e7dd 100%);
  --bg-veil: rgba(250,246,234,.56);
  --text: #4a4030;
  --text-strong: #3a3226;
  --label: #6a5f44;
  --link-dim: #6a5f44;
  --muted: #6b6144;
  --muted-2: #6f654d;
  --faint: #8f8466;
  --surface: #faf6ea;
  --surface-2: #f3eddb;
  --surface-group: #f3eddb;
  --surface-group-border: #e0dbcf;
  --wallet-tile-bg: #faf7ef;
  --surface-3: #f5f0e0;
  --surface-done: #f5efe0;
  --card-glass: rgba(250,246,234,.72);
  --card-glass-solid: rgba(250,246,234,.94);
  --card-border: rgba(255,255,255,.6);
  --stat-glass: rgba(250,246,234,.55);
  --input-bg: rgba(255,253,246,.8);
  --border: #e3dcc4;
  --border-strong: #d4cbb0;
  --border-input: #ddd3b8;
  --check-ring: #c8bfa8;
  --hover-bg: #efe8d4;
  --hover-brand: #f1e7fb;
  --scrollbar-thumb: rgba(126,34,206,.30);
  --scrollbar-thumb-hover: rgba(126,34,206,.52);
  --brand-border: #d9cdf5;
  --brand: #9333ea;
  --brand-text: #7e22ce;
  --brand-tint: #f0e6f8;
  --danger: #c0392b;
  --ok: #2f9e44;
  --ok-text: #1a7c37;
  --danger-bg: #fbeae7;
  --ok-bg: #e9f5ea;
  --warn: #93611a;
  --warn-bg: #f6ead2;
  --danger-strong: #c0392b;
  --ok-strong: #2f9e44;
  --up: #c0392b;
  --down: #2f9e44;
  --cd-bg: #f0e6f8;
  --cd-fg: #7e22ce;
  --cd-border: #d9cdf5;
  --th-bg: rgba(120,100,50,.05);
  --th-border: rgba(120,100,50,.10);
  --gold: #8a6410; --gold-bg: rgba(160,110,20,.14);
  --silver: #5d6470; --silver-bg: rgba(110,110,100,.14);
  --bronze: #7c4a22; --bronze-bg: rgba(150,95,40,.14);
  --loading-mask: rgba(243,238,224,.65);
  --sticky-th: rgba(243,238,224,.96);
  --code-bg: rgba(120,100,50,.14);
}

/* ============ 待办全屏背景：渐变(命名) / 纯色(solid-*) ============
   背景只作用于 .todo-fullscreen 与背景面板实时预览；内容卡片不透明跟随主题、不随背景变色。
   直接落在背景上的分组头文字与 FAB 通过内容区变量(--onbg/--fab-bg)按实色适配（见下方）。 */

/* —— 渐变背景（浅色；全屏 + 预览） —— */
html[data-bg="aurora"] :is(.todo-fullscreen, .bg-sheet__preview) { background: var(--bgimg-aurora); }
html[data-bg="dawn"]   :is(.todo-fullscreen, .bg-sheet__preview) { background: var(--bgimg-dawn); }
html[data-bg="matcha"] :is(.todo-fullscreen, .bg-sheet__preview) { background: var(--bgimg-matcha); }
html[data-bg="sea"]    :is(.todo-fullscreen, .bg-sheet__preview) { background: var(--bgimg-sea); }
html[data-bg="dusk"]   :is(.todo-fullscreen, .bg-sheet__preview) { background: var(--bgimg-dusk); }

/* —— 纯色背景（浅色；全屏 + 预览） —— */
html[data-bg="solid-indigo"] :is(.todo-fullscreen, .bg-sheet__preview) { background: #4f69c3; }
html[data-bg="solid-steel"]  :is(.todo-fullscreen, .bg-sheet__preview) { background: #407094; }
html[data-bg="solid-teal"]   :is(.todo-fullscreen, .bg-sheet__preview) { background: #2e8c88; }
html[data-bg="solid-green"]  :is(.todo-fullscreen, .bg-sheet__preview) { background: #139364; }
html[data-bg="solid-brown"]  :is(.todo-fullscreen, .bg-sheet__preview) { background: #b07a52; }
html[data-bg="solid-rose"]   :is(.todo-fullscreen, .bg-sheet__preview) { background: #c05678; }
html[data-bg="solid-purple"] :is(.todo-fullscreen, .bg-sheet__preview) { background: #8d6ac2; }
html[data-bg="solid-slate"]  :is(.todo-fullscreen, .bg-sheet__preview) { background: #4a5568; }
html[data-bg="solid-mint"]   :is(.todo-fullscreen, .bg-sheet__preview) { background: #dcefe6; }
html[data-bg="solid-sky"]    :is(.todo-fullscreen, .bg-sheet__preview) { background: #ddeaf6; }

/* —— 暗色主题：全屏背景改用暗色版（预览样图不在此列、恒浅色） —— */
html[data-theme="dark"][data-bg="aurora"] .todo-fullscreen { background: var(--bgimg-aurora-dark); }
html[data-theme="dark"][data-bg="dawn"]   .todo-fullscreen { background: var(--bgimg-dawn-dark); }
html[data-theme="dark"][data-bg="matcha"] .todo-fullscreen { background: var(--bgimg-matcha-dark); }
html[data-theme="dark"][data-bg="sea"]    .todo-fullscreen { background: var(--bgimg-sea-dark); }
html[data-theme="dark"][data-bg="dusk"]   .todo-fullscreen { background: var(--bgimg-dusk-dark); }
html[data-theme="dark"][data-bg="solid-indigo"] .todo-fullscreen { background: #33509a; }
html[data-theme="dark"][data-bg="solid-steel"]  .todo-fullscreen { background: #2f6280; }
html[data-theme="dark"][data-bg="solid-teal"]   .todo-fullscreen { background: #267a76; }
html[data-theme="dark"][data-bg="solid-green"]  .todo-fullscreen { background: #167e58; }
html[data-theme="dark"][data-bg="solid-brown"]  .todo-fullscreen { background: #8a5f40; }
html[data-theme="dark"][data-bg="solid-rose"]   .todo-fullscreen { background: #a04462; }
html[data-theme="dark"][data-bg="solid-purple"] .todo-fullscreen { background: #6c52a0; }
html[data-theme="dark"][data-bg="solid-slate"]  .todo-fullscreen { background: #333d4d; }
html[data-theme="dark"][data-bg="solid-mint"]   .todo-fullscreen { background: #2f4a3e; }
html[data-theme="dark"][data-bg="solid-sky"]    .todo-fullscreen { background: #324a66; }

/* —— 纯色：内容区变量（背景上分组文字 --onbg + FAB --fab-bg 跟随实色） ——
   深色实色=白字+提亮 FAB；浅色(mint/sky)=深字+加深 FAB。渐变/默认不定义、回退主题原值。 */
html[data-bg="solid-indigo"] body.todo-fs-on .todo-fs-main { --onbg:#fff; --onbg-soft:rgba(255,255,255,.72); --onbg-hover:rgba(255,255,255,.14); --hover-bg:rgba(255,255,255,.1); --fab-bg:#6e89de; --rail-line:rgba(255,255,255,.42); --over-fg:#ff6b5e; --today-fg:#c4b5fd; --soon-fg:#fbbf24; --card-border-c:rgba(255,255,255,.32); }
html[data-bg="solid-steel"] body.todo-fs-on .todo-fs-main { --onbg:#fff; --onbg-soft:rgba(255,255,255,.72); --onbg-hover:rgba(255,255,255,.14); --hover-bg:rgba(255,255,255,.1); --fab-bg:#5e8cb0; --rail-line:rgba(255,255,255,.42); --over-fg:#ff6b5e; --today-fg:#c4b5fd; --soon-fg:#fbbf24; --card-border-c:rgba(255,255,255,.32); }
html[data-bg="solid-teal"] body.todo-fs-on .todo-fs-main { --onbg:#fff; --onbg-soft:rgba(255,255,255,.72); --onbg-hover:rgba(255,255,255,.14); --hover-bg:rgba(255,255,255,.1); --fab-bg:#4ea8a3; --rail-line:rgba(255,255,255,.42); --over-fg:#ff6b5e; --today-fg:#c4b5fd; --soon-fg:#fbbf24; --card-border-c:rgba(255,255,255,.32); }
html[data-bg="solid-green"] body.todo-fs-on .todo-fs-main { --onbg:#fff; --onbg-soft:rgba(255,255,255,.72); --onbg-hover:rgba(255,255,255,.14); --hover-bg:rgba(255,255,255,.1); --fab-bg:#33af80; --rail-line:rgba(255,255,255,.42); --over-fg:#ff6b5e; --today-fg:#c4b5fd; --soon-fg:#fbbf24; --card-border-c:rgba(255,255,255,.32); }
html[data-bg="solid-brown"] body.todo-fs-on .todo-fs-main { --onbg:#fff; --onbg-soft:rgba(255,255,255,.72); --onbg-hover:rgba(255,255,255,.14); --hover-bg:rgba(255,255,255,.1); --fab-bg:#c8966e; --rail-line:rgba(255,255,255,.42); --over-fg:#ff6b5e; --today-fg:#c4b5fd; --soon-fg:#fbbf24; --card-border-c:rgba(255,255,255,.32); }
html[data-bg="solid-rose"] body.todo-fs-on .todo-fs-main { --onbg:#fff; --onbg-soft:rgba(255,255,255,.72); --onbg-hover:rgba(255,255,255,.14); --hover-bg:rgba(255,255,255,.1); --fab-bg:#d87494; --rail-line:rgba(255,255,255,.42); --over-fg:#ff6b5e; --today-fg:#c4b5fd; --soon-fg:#fbbf24; --card-border-c:rgba(255,255,255,.32); }
html[data-bg="solid-purple"] body.todo-fs-on .todo-fs-main { --onbg:#fff; --onbg-soft:rgba(255,255,255,.72); --onbg-hover:rgba(255,255,255,.14); --hover-bg:rgba(255,255,255,.1); --fab-bg:#a688d8; --rail-line:rgba(255,255,255,.42); --over-fg:#ff6b5e; --today-fg:#c4b5fd; --soon-fg:#fbbf24; --card-border-c:rgba(255,255,255,.32); }
html[data-bg="solid-slate"] body.todo-fs-on .todo-fs-main { --onbg:#fff; --onbg-soft:rgba(255,255,255,.72); --onbg-hover:rgba(255,255,255,.14); --hover-bg:rgba(255,255,255,.1); --fab-bg:#718096; --rail-line:rgba(255,255,255,.42); --over-fg:#ff6b5e; --today-fg:#c4b5fd; --soon-fg:#fbbf24; --card-border-c:rgba(255,255,255,.32); }
html[data-bg="solid-mint"] body.todo-fs-on .todo-fs-main { --onbg:#2f4a3e; --onbg-soft:#5f7e6e; --onbg-hover:rgba(20,40,60,.08); --hover-bg:rgba(20,40,60,.06); --fab-bg:#8fc8ae; }
html[data-bg="solid-sky"] body.todo-fs-on .todo-fs-main { --onbg:#324a66; --onbg-soft:#6282a0; --onbg-hover:rgba(20,40,60,.08); --hover-bg:rgba(20,40,60,.06); --fab-bg:#8fb4dd; }

/* 卡片描边分离（不用投影）：只覆盖【右、下】两边，保留 border-top(卡片顶色带)/border-left(速览·时间轴左色带) 不被冲掉。
   低对比渐变上白卡也能清晰分张；六视图统一。深色实色覆盖见 --card-border-c。 */
body.todo-fs-on :is(.todo-card,.todo-bandcard,.tl-card,.todo-row,.tl-item,.tl-card-list) {
  border-right-color: var(--card-border-c, rgba(30,40,60,.18));
  border-bottom-color: var(--card-border-c, rgba(30,40,60,.18));
}

/* body 纯色底（光斑仅保留在待办全屏背景内） */
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC', 'Microsoft YaHei', sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', 'Twemoji Mozilla', EmojiSymbols;
  color: var(--text-strong);
  line-height: 1.6;
  background: var(--bg);
  min-height: 100vh;
}
a { color: var(--brand-text); text-decoration: none; }
/* ============ 应用外壳：桌面侧边导航 (.app-side) + 手机底部 Tab (.m-tabbar) ============
   仅登录态页面由 renderTopbar 输出；原生 App 壳(appShell)/公开免密页不输出, body:has() 不匹配,
   容器零偏移。断点: ≥1100px 全宽侧栏 232 / 641–1099px 图标栏 64 / ≤640px 隐藏侧栏改底部 Tab。 */
.app-side {
  position: fixed; left: 0; top: 0; bottom: 0; z-index: 200;
  width: 232px; display: flex; flex-direction: column;
  background: var(--surface); border-right: 1px solid var(--border);
}
.app-side__brand { display: flex; align-items: center; gap: 10px; padding: 18px 18px 12px; color: inherit; }
.app-side__brand:hover:not(:active) { text-decoration: none; }
.app-side__logo {
  width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  overflow: hidden;
  box-shadow: 0 4px 12px rgba(124, 58, 237, .30);
}
.app-side__logo svg { width: 100%; height: 100%; display: block; }
.app-side__name { display: flex; flex-direction: column; line-height: 1.3; min-width: 0; }
.app-side__name b { font-size: 14px; font-weight: 800; color: var(--text-strong); letter-spacing: .01em; white-space: nowrap; }
.app-side__name small { font-size: 11px; font-weight: 600; color: var(--brand-text); white-space: nowrap; }
.app-side__clock { padding: 0 20px 10px; font-size: 11.5px; color: var(--muted-2); font-variant-numeric: tabular-nums; }
.app-side__nav { flex: 1; overflow-y: auto; padding: 2px 12px 12px; overscroll-behavior: contain; }
.app-side__grp { font-size: 12px; font-weight: 700; color: var(--faint); padding: 12px 10px 4px; white-space: nowrap; }
.app-side__grp:first-child { padding-top: 2px; }
a.app-side__item, button.app-side__item {
  display: flex; align-items: center; gap: 10px; width: 100%;
  margin: 1px 0; padding: 8px 10px; border-radius: 9px;
  font-size: 13.5px; font-weight: 500; font-family: inherit; text-align: left;
  color: var(--label); background: none; border: none; cursor: pointer; white-space: nowrap;
  transition: background .15s, color .15s;
}
a.app-side__item { text-decoration: none; }
.app-side__item svg { width: 17px; height: 17px; flex-shrink: 0; }
.app-side__item:hover:not(:active) { background: var(--hover-bg); color: var(--text-strong); }
a.app-side__item.active { background: var(--hover-brand); color: var(--brand-text); font-weight: 700; }
a.app-side__item.active:hover:not(:active) { background: var(--hover-brand); color: var(--brand-text); }
.app-side__foot { flex-shrink: 0; border-top: 1px solid var(--border); padding: 8px 12px 12px; }
.app-side__me {
  display: flex; align-items: center; gap: 9px; margin-top: 8px;
  padding: 8px 10px; border: 1px solid var(--border); border-radius: 11px;
}
.app-side__avatar {
  width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0;
  background: var(--brand-strong); color: #fff;
  display: flex; align-items: center; justify-content: center;
  font-size: 13px; font-weight: 700;
}
.app-side__who { min-width: 0; display: flex; flex-direction: column; line-height: 1.3; }
.app-side__who b { font-size: 13px; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.app-side__who .tag { align-self: flex-start; margin-top: 1px; }
/* 内容区给侧栏让位: body 左 padding 留出侧栏宽度(fixed 元素不受影响),
   .container 在右侧工作区内 margin:auto 居中, 宽屏下左右留白对称 */
@media (min-width: 1100px) {
  body:has(.app-side) { padding-left: 232px; }
  body:has(.app-side) .container { max-width: 1180px; margin: 24px auto; }
}
/* 641–1099px: 侧栏收成 64px 图标栏 */
@media (min-width: 641px) and (max-width: 1099px) {
  .app-side { width: 64px; }
  .app-side__brand { justify-content: center; padding: 16px 0 10px; }
  .app-side__name, .app-side__clock { display: none; }
  .app-side__nav { padding: 2px 8px 8px; overflow: hidden; }
  .app-side__grp { height: 10px; padding: 0; text-indent: -999px; overflow: hidden; }
  a.app-side__item, button.app-side__item { justify-content: center; padding: 10px 0; }
  .app-side__item .as-label { display: none; }
  .app-side__foot { padding: 8px 6px 10px; }
  .app-side__foot .app-side__item { justify-content: center; }
  .app-side__me { justify-content: center; padding: 6px 0; border: none; }
  .app-side__who { display: none; }
  body:has(.app-side) { padding-left: 64px; }
  body:has(.app-side) .container { margin: 16px auto; }
}
/* ≤640px: 侧栏隐藏, 改底部 Tab（仅浏览器: App 壳不输出该节点） */
.m-tabbar, .m-fab { display: none; }
@media (max-width: 640px) {
  .app-side { display: none; }
  .m-tabbar {
    display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 200;
    height: calc(60px + env(safe-area-inset-bottom, 0px));
    padding-bottom: env(safe-area-inset-bottom, 0px);
    background: var(--surface); border-top: 1px solid var(--border);
    box-shadow: 0 -2px 14px rgba(20, 20, 40, .06);
    transition: transform .22s ease;
  }
  .m-tabbar a {
    position: relative; flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
    font-size: 10.5px; font-weight: 500; color: var(--faint); text-decoration: none;
  }
  .m-tabbar a.on { color: var(--brand-text); font-weight: 700; }
  .m-tabbar a.on::before {
    content: ''; position: absolute; top: 0; width: 24px; height: 2.5px; border-radius: 99px; background: var(--brand);
  }
  .m-tabbar svg { width: 21px; height: 21px; }
  body:has(.m-tabbar) .container { padding-bottom: 80px; }
  /* 新建任务 FAB: 仅待办页(renderTopbar 按 active 输出); 默认态代理 #tAdd, 全屏态代理 #tAddFs
     (renderTopbar 的内联脚本按 body.todo-fs-on 自动选择)。App 壳无 .m-tabbar 时贴底 20px。 */
  .m-fab {
    position: fixed; right: 16px; bottom: calc(20px + env(safe-area-inset-bottom, 0px)); z-index: 1003;
    width: 54px; height: 54px; border-radius: 18px;
    border: 1px solid rgba(255,255,255,.18); cursor: pointer;
    background: var(--fab-bg, var(--brand-strong)); color: #fff;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 8px 22px rgba(124,58,237,.32);
    transition: transform .22s ease, opacity .2s ease, background .15s ease;
  }
  body:has(.m-tabbar) .m-fab { bottom: calc(82px + env(safe-area-inset-bottom, 0px)); }
  .m-fab:active { transform: scale(.94); }
  .m-fab svg { width: 26px; height: 26px; }
  .m-tabbar { z-index: 1002; }
  /* FAB 隐藏场景: 卡片详情态(添加走子任务入口) / 抽屉打开 / 弹窗打开 / 键盘弹起 */
  body.todo-detail .m-fab,
  body:has(.todo-drawer.open) .m-fab,
  body:has(#modalMask.show) .m-fab { transform: scale(.4); opacity: 0; pointer-events: none; }
  body.kb-on .m-tabbar, body.kb-on .m-fab {
    transform: translateY(130%); opacity: 0; pointer-events: none;
  }
  /* 覆盖式(App/部分浏览器): 系统不压缩 layout, 底部留白=键盘高;
     压缩式浏览器(kb-resize): 系统已把容器缩到键盘上方, 只留小呼吸, 不双倍留白 */
  body.kb-on .todo-fs-main { padding-bottom: calc(12px + var(--kb-inset, 0px)); }
  body.kb-resize .todo-fs-main { padding-bottom: 14px; }
  /* 手机待办树(完整树/卡片进入的子任务详情): 操作收进「⋯」弹层, 行内只留更多钮;
   标题保留完整显示；备注仍单行截断，完整内容点详情查看 */
  body .todo-tree .todo-ops { opacity: 1; gap: 0; }
  body .todo-tree .todo-ops .todo-op:not(.todo-more) { display: none; }
  body .todo-tree .todo-op.todo-more { display: inline-flex; }
  body .todo-tree .todo-ops .todo-op.todo-fold { display: inline-flex; }
  body:not(.todo-detail) .todo-tree .todo-title { white-space: pre-wrap; overflow: visible; text-overflow: clip; }
  /* 基金页策略浮层在底栏之上的避让规则写在 .strat-* 原媒体块旁(该处带 !important) */
}
/* 手机完整树「⋯」操作弹层(桌面 ⋯ 隐藏, 弹层也不会被触发) */
.todo-op.todo-more { display: none; }
.todo-op-menu {
  position: absolute; right: 4px; top: calc(100% - 4px); z-index: 300; min-width: 162px;
  display: flex; flex-direction: column; gap: 1px;
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-md); padding: 5px;
  box-shadow: 0 12px 32px rgba(20,20,40,.18), 0 2px 8px rgba(20,20,40,.08);
  animation: fabMenuIn .15s cubic-bezier(.2,.9,.3,1);
}
.todo-op-menu__item {
  display: flex; align-items: center; gap: 10px; width: 100%;
  border: 0; background: none; color: var(--text); font-family: inherit; font-size: 13.5px;
  text-align: left; padding: 9px 11px; border-radius: 8px; cursor: pointer; white-space: nowrap;
}
.todo-op-menu__item svg { width: 16px; height: 16px; color: var(--link-dim); flex: none; }
.todo-op-menu__item.danger { color: var(--danger); }
.todo-op-menu__item.danger svg { color: var(--danger); }
.todo-op-menu__item:active { background: var(--surface-2); }
.todo-op-menu--fixed {
  position: fixed; right: auto; z-index: 2000;
  max-width: calc(100vw - 16px);
}
/* 打开菜单的行与整个任务节点一起抬层, 避免后续兄弟行/子行的白底盖住弹层 */
.todo-node:has(> .todo-row.op-menu-open) { position: relative; z-index: 200; }
.todo-row.op-menu-open { z-index: 210; }
/* 菜单展开期间收起右下 FAB, 避免遮住最后几行的弹层 */
body.todo-opmenu .m-fab { transform: scale(.4); opacity: 0; pointer-events: none; }
/* FAB 加号弹出菜单: 两个竖排卡片按钮(任务/备忘录), 定位由 JS 按锚点按钮写 top/bottom+right */
.fab-menu {
  position: fixed; z-index: 1004;
  display: flex; flex-direction: column; gap: 6px;
  width: max-content;
  animation: fabMenuIn .16s cubic-bezier(.2,.9,.3,1);
}
@keyframes fabMenuIn { from { opacity: 0; transform: translateY(8px) scale(.96); } to { opacity: 1; transform: none; } }
.fab-menu__item {
  display: flex; align-items: center; gap: 8px; min-height: 40px; text-align: left;
  padding: 6px 12px; border-radius: 10px; font-family: inherit; cursor: pointer;
  background: var(--surface); color: var(--text); border: 1px solid var(--border);
  box-shadow: 0 10px 30px rgba(20,20,40,.16), 0 2px 8px rgba(20,20,40,.08);
  transition: transform .12s ease, border-color .12s ease;
}
.fab-menu__item:active { transform: scale(.97); border-color: var(--brand-border); }
.fab-menu__ic { flex: none; width: 28px; height: 28px; border-radius: 8px; display: flex; align-items: center; justify-content: center;
  background: var(--brand-tint); color: var(--brand-text); }
.fab-menu__ic svg { width: 15px; height: 15px; }
.fab-menu__t { font-size: 14px; font-weight: 600; line-height: 1.3; }
.fab-menu__mark { margin-left: auto; color: var(--brand-text); font-size: 15px; font-weight: 700; min-width: 14px; text-align: right; }
@media (prefers-reduced-motion: reduce) { .fab-menu { animation: none; } }

/* ============ 待办主列表：按到期日分组（S2 日历方块组头） ============ */
.todo-due-groups { display: flex; flex-direction: column; }
.todo-due-group__head {
  display: flex; align-items: center; gap: 10px;
  margin: 15px 2px 1px; cursor: pointer; user-select: none;
}
.todo-due-group__head:first-child { margin-top: 2px; }
/* 日历方块：日号+星期；状态色 逾期红 / 今天紫 / 临近琥珀 / 未来·未安排灰 */
.todo-due-group__cal {
  flex: none; width: 40px; height: 40px; border-radius: 11px;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  line-height: 1; position: relative;
}
/* 逾期角标: 日历右上角实色红底白字「逾」, 与浅红日历底拉开 */
.todo-due-group__overflag {
  position: absolute; top: -5px; right: -6px;
  font-style: normal; font-size: 9px; font-weight: 800; line-height: 1;
  color: #fff; background: var(--danger);
  border-radius: 7px; padding: 2px 3.5px;
  box-shadow: 0 1px 3px rgba(0,0,0,.18);
}
.todo-due-group__cal b { font-size: 17px; font-weight: 800; }
.todo-due-group__cal small { font-size: 9px; margin-top: 2px; opacity: .8; }
/* 配色与卡片 .todo-chip.due 完全同源（日历即从主任务卡提到组头） */
.todo-due-group__cal--overdue { background: var(--danger-bg); color: var(--danger); }
.todo-due-group__cal--today { background: var(--brand-strong); color: #fff; }
.todo-due-group__cal--soon { background: var(--warn-bg); color: var(--warn); }
.todo-due-group__cal--future,
.todo-due-group__cal--none { background: var(--surface-2); color: var(--link-dim); }
.todo-due-group__name { font-size: 14.5px; font-weight: 700; color: var(--onbg, var(--text)); white-space: nowrap; }
.todo-due-group__name small {
  display: block; font-size: 11.5px; font-weight: 400; color: var(--onbg-soft, var(--faint)); margin-top: 1px;
}
.todo-due-group__count {
  flex: none; margin-left: auto; font-size: 12px; color: var(--onbg-soft, var(--muted-2)); white-space: nowrap;
}
.todo-due-group__caret {
  flex: none; color: var(--onbg-soft, var(--faint)); font-size: 10px; transition: transform .18s;
}
.todo-due-group__head.is-collapsed .todo-due-group__caret { transform: rotate(-90deg); }
/* 折叠态摘要：仅组头折叠时显示，单行截断 */
.todo-due-group__summary {
  display: none; margin: 4px 4px 0; font-size: 12px; line-height: 1.6; color: var(--faint);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.todo-due-group__head.is-collapsed + .todo-due-group__summary { display: block; }
/* 分组模式：组内各行不重复显示到期 chip，组头自身豁免 */
.todo-due-groups .todo-chip.due { display: none; }
/* 豁免只需给非 none 值：用 inline（chip 默认 display），
   不要 inline-flex——flex 下日历 svg 的 vertical-align 失效会与文字错行 */
.todo-due-groups .todo-due-group__head .todo-chip.due { display: inline; }
/* 各自截止（child_due）任务：子任务日期各异，完整树/手风琴/速览下
   根行与全部子任务行都显示各自到期日。卡片视图是两层级，不适用（整卡继续隐藏）。 */
.todo-due-groups .todo-tree .cd-on .todo-chip.due,
.todo-due-groups .todo-acc .cd-on .todo-chip.due,
.todo-due-groups .flat-view .cd-on .todo-chip.due { display: inline; }
/* 卡片视图逾期标签: 文案含「逾期 N 天」天数(组头只有「逾」字+日期), 分组内保留;
   今天/未来 chip 仍隐藏, 与组头日期重复 */
.todo-due-groups .todo-cards .todo-chip.due.overdue { display: inline; }
.impersonate-banner { background: #fff3cd; color: #856404; padding: 10px 24px; font-size: 14px; text-align: center; border-bottom: 1px solid #ffe58f; }
.impersonate-banner a { color: var(--danger); font-weight: 600; margin-left: 8px; }
/* 全站公告强制阅读弹窗：独立遮罩，层级高于 #globalLoading(10500)，无关闭叉、点空白不关闭 */
.announce-modal { z-index: 10600; }
.announce-modal .modal-box { width: 100%; max-width: 560px; }
.announce-modal .announce-md { max-height: 56vh; overflow-y: auto; font-size: 14px; line-height: 1.7; }
.announce-modal .announce-md > :first-child { margin-top: 0; }
.announce-modal .announce-md > :last-child { margin-bottom: 0; }
.announce-modal .announce-md img { max-width: 100%; }
.container { max-width: 1000px; margin: 24px auto; padding: 0 16px; }
/* 实色卡片（demo 分组语言）: 表面色 + 大圆角，无描边无阴影，靠页面底色与表面色明度差分层；
   护眼主题底色与卡面明度差弱，在下方单独保留 1px 描边防糊连 */
.card {
  background: var(--surface);
  border: none;
  border-radius: var(--r-lg);
  padding: 20px; margin-bottom: 18px;
  /* card 统一 position:relative + z-index 参与堆叠排序, 否则内部绝对定位弹窗(.mp-menu)
     溢出到下方 card 会被后者遮住; :has 打开弹窗时再提升整卡 */
  position: relative;
  z-index: 1;
}
/* 护眼主题：暖纸底(#f3eee0)与卡面(#faf6ea)明度差弱，无描边会糊连，保留轻边界 */
[data-theme="eye"] .card { border: 1px solid var(--border); }
/* 当前打开多选弹窗 / 操作下拉菜单的 card 提升到最上层, 弹窗才能压过后续 card */
.card:has(.mp-menu.show),
.card:has(.dropdown-menu.show) { z-index: 100; }
.card h2 { font-size: 16px; margin-bottom: 14px; color: var(--text-strong); }
/* Admin 页分段 Tab: pill 导航, 非当前段卡片隐藏 */
.adm-tabs { display: flex; gap: 6px; margin-bottom: 16px; flex-wrap: wrap; }
.adm-tab {
  padding: 7px 18px; border-radius: 999px; border: 1px solid var(--border);
  background: var(--surface); color: var(--label);
  font-size: 13px; font-weight: 600; font-family: inherit; cursor: pointer;
  transition: background .15s, color .15s, border-color .15s;
}
.adm-tab:hover:not(:active) { border-color: var(--brand-border); color: var(--text); }
.adm-tab.is-on { background: var(--brand-strong); border-color: var(--brand-strong); color: #fff; }
.adm-tab.is-on:hover:not(:active) { background: var(--brand-strong); border-color: var(--brand-strong); color: #fff; filter: brightness(1.08); }
.adm-pane:not(.is-on) { display: none; }
/* 个人设置-登录设备列表：inset 分组 + hairline 分隔，颜色/圆角全走主题变量（三主题自适应） */
.devl-group { background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-md); overflow: hidden; }
.devl-row { display: flex; align-items: center; gap: 12px; padding: 11px 14px; }
.devl-row + .devl-row { border-top: 1px solid var(--border); }
.devl-ic { flex: none; width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; background: var(--brand-tint); color: var(--brand-text); }
.devl-ic svg { width: 18px; height: 18px; display: block; }
.devl-main { flex: 1; min-width: 0; }
.devl-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 14px; font-weight: 600; color: var(--text); }
.devl-now { font-size: 11px; font-weight: 500; color: var(--ok-text); background: var(--ok-bg); border-radius: 999px; padding: 1px 8px; }
.devl-sub { margin-top: 2px; font-size: 12px; color: var(--muted); }
.devl-kick { flex: none; padding: 5px 14px; font-size: 13px; font-family: inherit; cursor: pointer; border-radius: var(--r-sm); border: 1px solid var(--border-strong); background: transparent; color: var(--danger); }
.devl-kick:hover:not(:active) { background: var(--danger-bg); border-color: var(--danger); }
.devl-empty { padding: 26px 16px; text-align: center; color: var(--muted); font-size: 13px; }
.devl-more { width: 100%; margin-top: 10px; }
/* 通用 details 折叠卡: 低频区块默认收起, 不占页面主流程; 内部 id/class 全部保留, JS 零感知。
   push-card=推送配置（含多选下拉溢出豁免）, collapse-card=其他低频工具/管理卡, 共用同一套摘要行样式 */
.card.push-card, .card.collapse-card { padding: 0; overflow: hidden; }
/* 多选下拉打开时放开裁切: 否则 .mp-menu 向下溢出卡片的部分（24 个小时选项的下半段）被
   overflow:hidden 切掉; 层叠顺序由上方 .card:has(.mp-menu.show){z-index:100} 保证 */
.card.push-card:has(.mp-menu.show) { overflow: visible; }
.push-card > summary, .collapse-card > summary {
  list-style: none; cursor: pointer; user-select: none;
  display: flex; align-items: center; gap: 10px;
  padding: 14px 20px; font-size: 15px; font-weight: 700; color: var(--text-strong);
}
.push-card > summary { flex-wrap: nowrap; white-space: nowrap; }
.push-card > summary::-webkit-details-marker, .collapse-card > summary::-webkit-details-marker { display: none; }
.push-card__icon, .collapse-card__icon {
  width: 30px; height: 30px; border-radius: 9px; flex-shrink: 0;
  background: var(--brand-tint); color: var(--brand-text);
  display: flex; align-items: center; justify-content: center;
}
.push-card__icon svg, .collapse-card__icon svg { width: 16px; height: 16px; }
.push-card__chev, .collapse-card__chev { margin-left: auto; width: 17px; height: 17px; color: var(--faint); transition: transform .2s; flex-shrink: 0; }
.push-card[open] .push-card__chev, .collapse-card[open] .collapse-card__chev { transform: rotate(180deg); }
.push-card__body, .collapse-card__body { padding: 2px 20px 18px; border-top: 1px solid var(--border); }
.push-card__meta {
  margin-left: auto; flex: 0 0 auto; color: var(--muted);
  font-size: 12px; font-weight: 600; white-space: nowrap;
}
.push-card__meta.is-on { color: var(--ok-text); }
.push-card__meta + .push-card__chev { margin-left: 4px; }
@media (max-width: 640px) {
  .push-card > summary, .collapse-card > summary { padding: 13px 15px; }
  .push-card__body, .collapse-card__body { padding: 2px 15px 15px; }
}
/* 仅手机显示(桌面侧栏已含全部入口): 设置页"功能入口"卡 */
.m-only { display: none; }
@media (max-width: 640px) { .m-only { display: block; } }
.m-entry { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.m-entry a {
  display: flex; align-items: center; gap: 8px; padding: 12px 14px;
  border: 1px solid var(--border); border-radius: 10px;
  color: var(--text); font-size: 14px; font-weight: 500;
}
.m-entry a svg { color: var(--brand-text); flex-shrink: 0; }
.m-entry a:hover:not(:active) { border-color: var(--brand-border); background: var(--hover-brand); text-decoration: none; }
/* 退出登录（仅手机浏览器功能入口卡；App 壳不输出该项，登出走原生「我的」） */
.m-entry a.m-entry__logout { color: var(--danger); }
.m-entry a.m-entry__logout svg { color: var(--danger); }
.m-entry a.m-entry__logout:hover:not(:active) { border-color: rgba(207,19,34,.35); background: rgba(207,19,34,.06); }
/* 仪表盘 KPI 语义数字 */
#kpiToday { color: var(--brand-text); }
#kpiOverdue.num:not(:empty) { color: var(--danger); }
/* 仪表盘今日待办行 */
.dash-todo .dash-row {
  position: relative;
  display: flex; align-items: center; gap: 10px;
  padding: 9px 2px; border-bottom: 1px solid var(--th-border); font-size: 14px;
}
.dash-todo .dash-row:last-child { border-bottom: none; }
.dash-row .d-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; background: var(--brand); }
.dash-row .d-dot.od { background: var(--danger); }
.dash-row a { flex: 1; min-width: 0; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dash-row a:hover:not(:active) { color: var(--brand-text); }
/* 整行都是链接热区：伪元素铺满行（含圆点/日期标签），点哪都直达该任务详情 /todo?root=id */
.dash-row a::after { content: ''; position: absolute; inset: 0; }
.dash-row .d-tag { font-size: 11.5px; color: var(--muted-2); flex-shrink: 0; font-variant-numeric: tabular-nums; }
.dash-row .d-tag.od { color: var(--danger); font-weight: 600; }
/* 仪表盘今日待办：手风琴行（圆点主任务行 + 就地展开子任务勾选行，行间细分隔线，无卡片框） */
.dash-todo .dash-groups { display: flex; flex-direction: column; max-height: 360px; overflow-y: auto; padding: 2px 0; }
.dash-todo .dash-acc { border-bottom: 1px solid var(--th-border); }
.dash-todo .dash-acc:last-child { border-bottom: none; }
.dash-todo .dash-arow { position: relative; display: flex; align-items: center; gap: 10px; padding: 9px 2px; }
.dash-todo .dash-adot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--brand); }
.dash-todo .dash-adot.od { background: var(--danger); }
.dash-todo .dash-aname {
  flex: 1; min-width: 0; font-size: 14px; color: var(--text);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.dash-todo .dash-aname:hover:not(:active) { color: var(--brand-text); }
/* 主标题链接热区铺满整行；折叠箭头/日期靠 z-index 独立点击 */
.dash-todo .dash-aname::after { content: ''; position: absolute; inset: 0; }
.dash-todo .dash-aarrow {
  flex: none; width: 22px; height: 22px; padding: 0; border: 0; background: transparent;
  color: var(--muted); font-size: 10px; cursor: pointer; border-radius: 5px; z-index: 1;
  position: relative; transition: transform .18s;
}
/* 视觉 22px 不变，::before 隐形热区扩到 32px（WCAG 2.5.8）；z-index:1 保证高于行标题链接热区 */
.dash-todo .dash-aarrow::before { content: ''; position: absolute; top: 50%; left: 50%; width: 32px; height: 32px; transform: translate(-50%, -50%); }
.dash-todo .dash-aarrow:hover:not(:active) { color: var(--brand-text); }
.dash-todo .dash-acc.collapsed .dash-aarrow { transform: rotate(-90deg); }
.dash-todo .dash-atag { flex: none; font-size: 11.5px; color: var(--muted-2); font-variant-numeric: tabular-nums; z-index: 1; }
.dash-todo .dash-atag.od { color: var(--danger); font-weight: 600; }
.dash-todo .dash-akids { padding: 0 2px 7px 19px; }
.dash-todo .dash-acc.collapsed .dash-akids { display: none; }
.dash-todo .dash-achild { display: flex; align-items: flex-start; gap: 9px; padding: 5px 2px; }
/* 勾选圆复用待办页 .todo-card__check，尺寸收紧 */
.dash-todo .dash-achild .todo-card__check { width: 20px; height: 20px; flex: none; z-index: 1; }
.dash-todo .dash-achild .todo-card__check::after { font-size: 12px; }
.dash-todo .dash-actitle {
  flex: 1; min-width: 0; font-size: 13.5px; color: var(--text);
  word-break: break-word;
}
/* 多行标题时勾选圆/日期与首行文字对齐 */
.dash-todo .dash-achild .todo-card__check { margin-top: 1px; }
.dash-todo .dash-acdate { margin-top: 3px; }
.dash-todo .dash-actitle:hover:not(:active) { color: var(--brand-text); }
.dash-todo .dash-acdate { flex: none; font-size: 11.5px; color: var(--muted-2); font-variant-numeric: tabular-nums; }
.dash-todo .dash-acdate.od { color: var(--danger); font-weight: 600; }
/* 手机端适配：限高收缩、触控热区放大、缩进收紧 */
@media (max-width: 640px) {
  .dash-todo .dash-groups { max-height: 300px; -webkit-overflow-scrolling: touch; }
  .dash-todo .dash-arow { gap: 8px; padding: 11px 2px; }
  .dash-todo .dash-aarrow { width: 30px; height: 30px; }
  .dash-todo .dash-akids { padding: 0 2px 8px 16px; }
  .dash-todo .dash-achild { gap: 10px; padding: 6px 2px; }
  .dash-todo .dash-actitle { font-size: 14px; }
}

/* ============ 仪表盘双栏（2026-12 C端图形化）：焦点叙事 + 微图形KPI + 左主右辅 ============ */
.dash-hero.dash-story {
  display: grid; grid-template-columns: 1fr auto; gap: 18px; align-items: center;
  background: linear-gradient(135deg, var(--brand-tint) 0%, var(--surface) 62%);
  border: 1px solid var(--brand-border);
}
.dash-story__top { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 6px; }
.dash-story__top h2 { margin: 0; font-size: 13px; font-weight: 700; color: var(--brand-text); background: var(--brand-tint); padding: 2px 10px; border-radius: 999px; }
.dash-story__title { font-size: 20px; font-weight: 800; color: var(--text-strong); letter-spacing: -.02em; line-height: 1.35; margin-bottom: 4px; }
.dash-story__title em { font-style: normal; color: var(--brand-text); }
.dash-story__sub { margin: 0; font-size: 13px; color: var(--muted); }
.dash-ring-box {
  display: flex; align-items: center; gap: 12px; padding: 10px 14px;
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-md);
}
.dash-ring-meta { font-size: 12px; color: var(--muted); line-height: 1.45; white-space: nowrap; }
.dash-ring-meta strong { display: block; font-size: 13.5px; color: var(--text-strong); }
.dash-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-bottom: 18px; }
.dash-kpi {
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-md);
  padding: 14px 16px; min-width: 0; display: flex; flex-direction: column; gap: 4px;
}
.dash-kpi__label { font-size: 12px; color: var(--muted); font-weight: 600; }
.dash-kpi__num {
  font-size: 26px; font-weight: 800; color: var(--text-strong);
  font-variant-numeric: tabular-nums; letter-spacing: -.02em; margin-top: 2px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.dash-kpi--danger .dash-kpi__num { color: var(--danger); }
.dash-kpi__num--money { font-size: 21px; padding-top: 3px; }
.dash-kpi__vis { height: 24px; display: flex; align-items: center; margin-top: 2px; }
.dash-mini-bar {
  width: 100%; height: 6px; border-radius: 999px;
  background: var(--bg); overflow: hidden; display: flex; gap: 2px;
}
.dash-mini-bar > div { height: 100%; border-radius: 999px; transition: width .35s ease; }
.dash-kpi__sub { font-size: 11.5px; color: var(--faint); margin-top: 2px; min-height: 15px; font-variant-numeric: tabular-nums; }
.dash-todo-prog {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 9px 12px; border-radius: var(--r-sm); background: var(--bg);
  font-size: 12.5px; color: var(--text); margin-bottom: 10px;
}
.dash-todo-prog__hint { font-size: 11.5px; color: var(--muted); }
.dash-seg-bar {
  height: 9px; border-radius: 999px; overflow: hidden; display: flex; gap: 2px;
  margin-top: 10px; background: var(--bg);
}
.dash-seg-bar > div { height: 100%; border-radius: 999px; transition: width .3s ease; }
.dash-empty--svg { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 28px 12px; }
.dash-empty--svg strong { font-size: 13.5px; color: var(--text-strong); }
.dash-empty--svg span { font-size: 12px; color: var(--muted); }
.dash-empty-cta { margin-top: 6px; text-decoration: none; }
.dash-empty-inline { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 4px 0; color: var(--muted); font-size: 13.5px; }
.dash-empty-inline .btn { margin-bottom: 0; text-decoration: none; flex-shrink: 0; }
.dash-layout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 18px; align-items: start; }
.dash-main, .dash-side { min-width: 0; display: flex; flex-direction: column; gap: 18px; }
/* 功能分区标题（待办/体重/资产/工具）：弱于卡片 h2 的小号灰字，贴近其下卡片成组 */
.dash-sec-h {
  font-size: 13px; font-weight: 600; color: var(--muted);
  letter-spacing: .01em; margin: 0 0 -6px;
}
.dash-sec-h:first-child { margin-top: 0; }
/* grid/flex 的 gap 统一接管纵向间距，清掉 .card 自带 margin-bottom 避免叠加 */
.dash-layout .card { margin-bottom: 0; }
.dash-more { float: right; font-size: 13px; font-weight: 500; }
.dash-card-hint { float: right; font-size: 12px; color: var(--muted); font-weight: 400; }
.dash-empty { text-align: center; color: var(--muted); font-size: 13px; padding: 36px 12px; }
/* Chart.js responsive 画布：外层固定高度 + maintainAspectRatio:false */
.dash-chart { position: relative; height: 220px; margin-top: 10px; }
.dash-chart--sm { height: 180px; }
.dash-donut {
  position: relative; width: 100%; max-width: 200px; height: 200px; margin: 8px auto 4px;
  display: flex; align-items: center; justify-content: center;
}
.dash-donut .chart-fs-wrap { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
.dash-donut canvas { display: block; margin: 0 auto; }
.dash-donut__center { position: absolute; inset: 36px; z-index: 1; border-radius: 50%; background: var(--surface); display: grid; place-items: center; text-align: center; color: var(--muted); font-size: 12px; box-shadow: 0 0 0 1px var(--th-border); pointer-events: none; }
.dash-donut__center strong { display: block; color: var(--text-strong); font-size: 14px; margin-top: 2px; font-variant-numeric: tabular-nums; }
.dash-legend { display: flex; flex-direction: column; gap: 7px; margin-top: 10px; }
.dash-legend-row { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--label); }
.dash-legend-row i { width: 9px; height: 9px; border-radius: 3px; flex: none; }
.dash-legend-row b { margin-left: auto; font-weight: 700; color: var(--text); font-variant-numeric: tabular-nums; }
.dash-side-line {
  display: flex; justify-content: space-between; align-items: center;
  font-size: 12.5px; color: var(--muted); margin-top: 10px; padding-top: 10px;
  border-top: 1px solid var(--th-border);
}
.dash-side-line b { font-variant-numeric: tabular-nums; color: var(--text); font-weight: 700; }
/* 精简功能入口：2 列小卡，主模块不重复（侧栏/底栏已承载） */
.dash-entry { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.dash-entry a {
  display: flex; align-items: center; gap: 8px; padding: 11px 12px;
  border: 1px solid var(--border); border-radius: var(--r-sm);
  color: var(--text); font-size: 13px; font-weight: 600;
}
.dash-entry a svg { width: 17px; height: 17px; color: var(--brand-text); flex: none; }
.dash-entry a:hover:not(:active) { border-color: var(--brand-border); background: var(--hover-brand); text-decoration: none; }
/* 中宽屏：右栏收窄 */
@media (max-width: 1099px) {
  .dash-layout { grid-template-columns: minmax(0, 1fr) 280px; gap: 14px; }
  .dash-main, .dash-side { gap: 14px; }
}
/* 窄屏塌缩单列，顺序：待办 → 基金 → 资产 → 体重 → 入口 */
@media (max-width: 860px) {
  .dash-layout { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .dash-hero.dash-story { grid-template-columns: 1fr; }
  .dash-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .dash-kpi { padding: 12px 13px; }
  .dash-kpi__num { font-size: 22px; }
  .dash-kpi__num--money { font-size: 18px; }
  /* 底栏 5 Tab + 「我的」已覆盖全部入口，手机端不展示入口卡及其分区标题（避免光杆标题） */
  .dash-entry-card, .dash-entry-head { display: none; }
  .dash-chart { height: 200px; }
}

/* ============ 体重看板改版（2026-11）：Hero 大数字 + 紧凑录入 + 双栏布局 ============ */
.weight-container { max-width: 1200px; margin: 20px auto; }
.weight-topbar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  padding: 12px 16px; margin-bottom: 14px;
}
.weight-topbar__members { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; flex: 1; min-width: 0; }
/* 成员胶囊：彩底首字头像 + 名字，圆角 999 */
.weight-topbar__members .tag.user { display: inline-flex; align-items: center; gap: 7px; border-radius: 999px; }
.w-member-avatar {
  width: 26px; height: 26px; border-radius: 50%; color: #fff; flex: none;
  display: grid; place-items: center; font-size: 12px; font-weight: 700; line-height: 1;
}
.w-member-avatar.is-off { opacity: .55; }
.weight-topbar__actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; white-space: nowrap; }
.weight-topbar__actions .btn {
  display: inline-flex; align-items: center; justify-content: center;
  white-space: nowrap; flex-shrink: 0; height: 32px; padding: 0 12px; margin: 0;
  line-height: 1;
}

/* Hero 看板 */
.weight-hero {
  display: flex; align-items: center; justify-content: space-between; gap: 20px;
  padding: 18px 22px; margin-bottom: 14px;
  background: var(--surface); border: 1px solid var(--border); border-left: 5px solid var(--brand-strong);
  border-radius: var(--r-lg);
}
.weight-hero__main { flex: 1; min-width: 0; }
.weight-hero__meta { font-size: 13px; color: var(--muted); font-weight: 600; }
.weight-hero__val {
  font-size: 42px; font-weight: 850; letter-spacing: -.03em; color: var(--text-strong);
  line-height: 1.12; font-variant-numeric: tabular-nums; margin: 4px 0 8px;
}
.weight-hero__val small { font-size: 16px; font-weight: 600; color: var(--muted); margin-left: 6px; }
.weight-hero__deltas { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.weight-delta-pill {
  display: inline-flex; align-items: center; gap: 5px; padding: 4px 11px;
  border-radius: 999px; background: var(--surface-2);
  font-size: 12px; font-weight: 600; color: var(--label);
}
.weight-delta-pill b { font-variant-numeric: tabular-nums; color: var(--text); }
.weight-delta-pill.down b { color: var(--ok-text); }
.weight-delta-pill.up b { color: var(--danger); }
.weight-hero__spark { width: 100%; height: 64px; }
.weight-hero__spark svg { width: 100%; height: 100%; overflow: visible; }
.weight-hero__side { flex: 0 0 280px; display: flex; flex-direction: column; gap: 10px; }
.weight-range-pos {
  background: var(--surface-2); border: 1px solid var(--border);
  border-radius: var(--r-md); padding: 10px 12px;
}
.weight-range-pos__head {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
  font-size: 11.5px; color: var(--muted); margin-bottom: 7px;
}
.weight-range-pos__labels {
  display: flex; justify-content: space-between; font-size: 11px; color: var(--muted); margin-top: 6px;
}
.weight-range-pos__track {
  position: relative; height: 7px; border-radius: 999px;
  background: linear-gradient(90deg, rgba(16,185,129,.22), var(--brand-tint));
}
.weight-range-pos__dot {
  position: absolute; top: 50%; transform: translate(-50%, -50%);
  width: 14px; height: 14px; border-radius: 50%; background: var(--surface);
  border: 3.5px solid #10B981; box-shadow: 0 1px 4px rgba(0,0,0,.18); transition: left .3s ease;
}
.w-val-row { display: flex; align-items: center; gap: 6px; }
.w-val-row input { flex: 1 1 0; min-width: 72px; text-align: center; font-weight: 700; }
.w-step-btns { display: inline-flex; gap: 4px; flex-shrink: 0; }
.w-step-btn {
  border: 1px solid var(--border); background: var(--surface); color: var(--text);
  font-size: 11.5px; font-weight: 700; padding: 6px 8px; border-radius: 999px; cursor: pointer;
  transition: border-color .15s, color .15s; font-family: inherit;
}
.w-step-btn:hover { border-color: var(--brand-strong); color: var(--brand-text); }
.w-custom-btn { margin-left: 0; }
.weight-range-row { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; }
.w-range-pills {
  display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 3px;
  background: var(--surface-2); border: 1px solid var(--border); border-radius: 999px;
}
.w-range-pills button {
  border: 0; background: transparent; color: var(--muted); font-size: 12px; font-weight: 600;
  padding: 5px 11px; border-radius: 999px; cursor: pointer; font-family: inherit; transition: all .15s;
}
.w-range-pills button.active { background: var(--surface); color: var(--brand-text); box-shadow: 0 1px 3px rgba(0,0,0,.08); }
.w-range-native { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.w-custom-dates { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; justify-content: flex-end; margin: 0 0 8px; }
.w-custom-dates > .muted {
  display: inline-flex; align-items: center; justify-content: center;
  height: 26px; line-height: 1; font-size: 11px; color: var(--faint);
}
.w-custom-dates .weight-date-input {
  width: 112px; height: 26px; flex: 0 0 112px; margin: 0; padding: 0 8px;
  font-size: 11.5px; font-weight: 600; line-height: 1; font-variant-numeric: tabular-nums;
  color: var(--muted-2); text-align: center; letter-spacing: .1px;
  border: 0; border-radius: 999px; background: var(--surface-2);
  transition: background .15s, color .15s, box-shadow .15s;
}
.w-custom-dates .weight-date-input:hover { color: var(--brand-text); background: var(--hover-brand); }
.w-custom-dates .weight-date-input:focus {
  color: var(--brand-text); background: var(--surface);
  box-shadow: 0 0 0 2px var(--brand-tint), 0 0 0 1px var(--brand-border);
}
.w-custom-dates .weight-date-input::-webkit-datetime-edit { padding: 0; line-height: 24px; }
.w-custom-dates .weight-date-input::-webkit-datetime-edit-fields-wrapper { padding: 0; }
.w-custom-dates .weight-date-input::-webkit-calendar-picker-indicator {
  width: 13px; height: 13px; margin: 0 0 0 2px; padding: 0; opacity: .38; cursor: pointer;
}
.w-custom-dates .weight-date-input:hover::-webkit-calendar-picker-indicator { opacity: .68; }

/* 紧凑快速打卡条：Demo 同款轻快胶囊布局 */
.weight-quick-bar { padding: 14px 18px; margin-bottom: 16px; background: var(--surface); }
.weight-quick-bar__form { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.w-quick-meta { display: flex; align-items: center; gap: 8px; flex-wrap: nowrap; }
.w-quick-title { font-size: 14.5px; font-weight: 800; color: var(--text-strong); margin-right: 2px; white-space: nowrap; }
.w-inline-pill {
  width: auto; min-width: 0; max-width: 180px; flex-shrink: 0;
  border: 1px solid var(--border); background: var(--surface-2); color: var(--text);
  font-size: 12.5px; font-weight: 600; padding: 6px 11px; border-radius: 999px; font-family: inherit; margin: 0;
}
.w-quick-unit { font-size: 12px; color: var(--muted); font-weight: 600; }
.w-val-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.w-step-input {
  width: 82px; text-align: center; font-size: 17px; font-weight: 800; color: var(--brand-text);
  border: 1px solid var(--border); background: var(--surface-2); border-radius: 10px; padding: 5px 6px; margin: 0; font-family: inherit;
}
.w-step-btns { display: inline-flex; gap: 4px; flex-shrink: 0; }
.w-step-btn {
  border: 1px solid var(--border); background: var(--surface-2); color: var(--text);
  font-size: 12px; font-weight: 700; padding: 6px 10px; border-radius: 999px; cursor: pointer;
  transition: border-color .15s, color .15s; font-family: inherit;
}
.w-step-btn:hover { border-color: var(--brand-strong); color: var(--brand-text); }
.w-val-row #recAdd { height: 35px; padding: 0 16px; border-radius: 999px; font-weight: 700; margin: 0; }
.weight-quick-bar__tip { font-size: 11.5px; color: var(--faint); margin-top: 8px; }
/* 趋势解读轻快胶囊卡 */
.w-insight-pill {
  margin-top: 14px; padding: 12px 14px; border-radius: var(--r-md);
  background: var(--surface-2); display: flex; flex-direction: column; gap: 10px;
}
.w-insight-pill__top { display: flex; align-items: center; gap: 10px; flex-wrap: nowrap; }
.w-insight-badge {
  font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px;
  background: rgba(16,185,129,.12); color: var(--ok-text); flex-shrink: 0; white-space: nowrap;
}
.w-insight-badge.up { background: rgba(239,68,68,.12); color: var(--danger); }
.w-insight-badge.flat { background: var(--brand-tint); color: var(--brand-text); }
.w-insight-msg { flex: 1; min-width: 0; }
/* 最近记录卡片列表（替代僵硬表格） */
.w-hist-list { display: flex; flex-direction: column; gap: 8px; max-height: 360px; overflow-y: auto; }
.w-hist-row {
  display: grid; grid-template-columns: minmax(0, 1.3fr) 1fr auto 38px; align-items: center; gap: 8px;
  padding: 9px 10px; border-radius: var(--r-md); background: var(--surface-2); font-size: 12.5px;
}
.w-hist-left { display: flex; align-items: center; gap: 6px; min-width: 0; }
.w-hist-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--muted); }
.w-hist-dot.down { background: #10B981; }
.w-hist-dot.up { background: var(--danger); }
.w-hist-date { font-weight: 700; color: var(--text-strong); font-variant-numeric: tabular-nums; white-space: nowrap; flex-shrink: 0; }
.w-hist-name { font-size: 11.5px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.w-hist-right { display: contents; }
.w-hist-val { font-weight: 800; color: var(--text-strong); font-variant-numeric: tabular-nums; white-space: nowrap; text-align: center; }
.w-hist-chip { font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 999px; background: var(--surface); color: var(--muted); min-width: 42px; text-align: center; white-space: nowrap; justify-self: center; }
.w-hist-chip.down { background: rgba(16,185,129,.12); color: var(--ok-text); }
.w-hist-chip.up { background: rgba(239,68,68,.12); color: var(--danger); }
.w-hist-ops { display: inline-flex; align-items: center; justify-content: flex-end; gap: 3px; width: 38px; flex-shrink: 0; }
.w-hist-op { border: 0; background: transparent; color: var(--muted); font-size: 11.5px; cursor: pointer; padding: 2px 4px; }
.w-hist-op:hover { color: var(--brand-text); }
.w-hist-op.del:hover { color: var(--danger); }

/* 单位切换：分段控件（斤/公斤），select 视觉隐藏仅作值载体；挂在顶部成员条 actions 内 */
.weight-topbar__actions .w-unit-seg { margin-left: 4px; }
.w-unit-seg { display: inline-flex; background: var(--surface-2); border-radius: 9px; padding: 3px; gap: 2px; }
.w-unit-seg button {
  border: none; background: none; cursor: pointer; font-family: inherit;
  padding: 6px 12px; font-size: 12.5px; font-weight: 700; border-radius: 7px;
  color: var(--muted); line-height: 1; white-space: nowrap;
}
.w-unit-seg button.on { background: var(--surface); color: var(--brand-text); box-shadow: 0 1px 2px rgba(15,23,42,.12); }
.w-unit-native {
  position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none;
  border: 0; padding: 0; margin: 0;
}

/* 双栏布局 */
.weight-layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; }
.weight-main, .weight-side { min-width: 0; display: flex; flex-direction: column; gap: 16px; }
.weight-layout .card { margin-bottom: 0; }
.weight-card-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; flex-wrap: wrap; }
.weight-card-head h2 { font-size: 15px; font-weight: 800; color: var(--text-strong); margin: 0; }
.weight-chart-card .weight-card-head h2 { flex: 1 1 auto; min-width: 0; white-space: nowrap; }
.weight-chart-tools { margin-left: auto; }
.weight-card-head .btn { margin: 0; flex-shrink: 0; }
/* 筛选工具条：跟在标题行下方；PC 端下拉只占内容宽度不拉伸 */
.weight-chart-tools { display: flex; align-items: center; gap: 8px; flex-wrap: nowrap; margin-bottom: 10px; }
.weight-chart-tools select, .weight-chart-tools input {
  padding: 5px 8px; font-size: 12.5px; border: 1px solid var(--border); border-radius: var(--r-sm);
  background: var(--surface); color: var(--text); font-family: inherit; margin: 0; flex-shrink: 0;
  width: auto; min-width: 0;
}
.weight-date-input { width: 132px; }
.weight-chart-wrap { position: relative; min-height: 240px; }
.weight-scroll-box { max-height: 380px; }

/* 侧栏历史表紧凑化（仅桌面端）：自然列宽不截断、不定宽，长成员名自行换行；手机端走全站 table→卡片规则 */
@media (min-width: 641px) {
  .weight-table { font-size: 12.5px; }
  .weight-table th, .weight-table td { padding: 7px 6px; }
  .weight-table th:nth-child(3), .weight-table td:nth-child(3) { text-align: right; }
  .weight-table th:nth-child(4), .weight-table td:nth-child(4) { text-align: center; }
  .weight-table th:nth-child(5), .weight-table td:nth-child(5) { text-align: center; }
  .weight-table td:nth-child(5) .btn.sm { padding: 2px 7px; font-size: 11px; margin: 0 1px; }
}

/* 智能分析标题行内的排行榜入口：PC 用侧栏竞赛卡，此按钮仅手机显示 */
.jn-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.jn-title-row h3 { margin: 0; }
.jn-race-btn {
  display: none; border: 1px solid var(--brand-border); background: var(--brand-tint);
  color: var(--brand-text); border-radius: 999px; padding: 4px 12px; font-size: 12px;
  font-weight: 700; font-family: inherit; cursor: pointer; white-space: nowrap; margin-left: auto;
}

/* 减肥竞赛小卡：暖色渐变 + 白色图标块（三主题均取语义变量） */
.weight-race-card { background: linear-gradient(135deg, var(--warn-bg), var(--surface-2)); }
.weight-race-content { display: flex; align-items: center; gap: 12px; }
.weight-race__ic {
  flex: none; width: 40px; height: 40px; border-radius: 11px; background: var(--surface);
  display: grid; place-items: center; color: var(--warn); box-shadow: 0 2px 8px rgba(0,0,0,.06);
}
.weight-race__ic svg { margin: 0 !important; width: 18px; height: 18px; }
.weight-race__txt { flex: 1; min-width: 0; }
.weight-race__txt h3 { font-size: 14px; font-weight: 700; margin: 0; }
.weight-race__txt p { font-size: 12px; color: var(--muted); margin: 1px 0 0; }

/* 中屏与窄屏响应式 */
@media (max-width: 1023px) {
  .weight-layout { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .weight-container { margin: 14px auto; }
  .weight-topbar { flex-direction: column; flex-wrap: nowrap; align-items: stretch; gap: 10px; }
  .weight-topbar__members { display: flex; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; gap: 6px; padding-bottom: 2px; }
  .weight-topbar__members::-webkit-scrollbar { display: none; }
  .weight-topbar__members > * { flex-shrink: 0; }
  .weight-topbar__actions { justify-content: flex-end; flex-wrap: wrap; row-gap: 8px; }
  .weight-topbar__actions .w-unit-seg { margin-left: 0; }
  .weight-hero { flex-direction: column; align-items: stretch; gap: 10px; padding: 14px; margin-bottom: 10px; }
  .weight-hero__val { font-size: 34px; }
  .weight-hero__spark { flex: none; width: 100%; height: 56px; }
  .weight-hero__side { flex: none; width: 100%; }
  .weight-quick-bar { padding: 12px; margin-bottom: 10px; }
  .weight-quick-bar__form { flex-direction: column; align-items: stretch; gap: 10px; }
  .w-quick-meta { flex-wrap: wrap; }
  .w-insight-pill__top { flex-wrap: wrap; gap: 8px; }
  .w-insight-badge { order: 1; }
  .w-insight-pill__top .jn-race-btn { order: 2; margin-left: auto; }
  .w-insight-pill__top #wInsightMore { order: 3; }
  .w-insight-pill__top .jn-race-btn + #wInsightMore { margin-left: 0 !important; }
  .w-insight-msg { order: 4; flex: 1 0 100%; width: 100%; }
  .w-val-row { justify-content: space-between; }
  .w-step-btns { display: inline-flex; }
  .w-step-input { flex: 1; min-width: 68px; }
  .w-val-row #recAdd { width: 100%; margin-top: 4px; }
  /* 筛选条手机端：位于左右 Tab 下方，胶囊与自定义日期同一工具行可横滑，日期展开后并排两列 */
  #weightChartTools { flex: 1 0 100%; width: 100%; flex-direction: column; align-items: stretch; gap: 8px; }
  .weight-range-row { width: 100%; justify-content: space-between; gap: 8px; }
  .w-range-pills { flex: 1 1 auto; min-width: 0; overflow-x: auto; flex-wrap: nowrap; scrollbar-width: none; }
  .w-range-pills::-webkit-scrollbar { display: none; }
  .w-range-pills button { flex-shrink: 0; }
  .w-custom-btn { flex: 0 0 auto; white-space: nowrap; }
  .weight-date-input { width: 112px; flex: 0 0 112px; min-width: 0; }
  #wCustomDates { width: 100%; margin: 0 0 4px; justify-content: flex-end; gap: 5px; }
  .weight-chart-wrap { min-height: 180px; }
  /* 收紧双栏间距与智能分析留白 */
  .weight-layout { gap: 10px; }
  .weight-main, .weight-side { gap: 10px; }
  /* 多用户对比卡移入左列后，手机端抹平双栏包裹让所有卡参与同一 order 序列，
     把对比卡沉到最后（PC 双栏不在此媒体块，仍按左列 flex 紧贴曲线卡） */
  .weight-main, .weight-side { display: contents; }
  .weight-chart-card { order: 1; }
  .pd-pane-weight-list { order: 2; }
  .weight-race-card { order: 3; }
  .weight-push-card { order: 4; }
  #shareCard { order: 5; }
  #compareCard { order: 6; }
  .weight-container .jn { margin-top: 8px; padding-top: 8px; }
  .weight-container .jn-hero { margin: 6px 0 4px; }
  .weight-container .jn-deltas { margin-top: 8px; }
  .weight-container .jn-metrics { margin-top: 8px; }
  /* 侧栏竞赛卡手机隐藏，入口收进智能分析标题行 */
  #wRaceBox { display: none !important; }
  .jn-race-btn { display: inline-flex; align-items: center; }
}

/* ========== 基金资产看板（方案A：Hero 大数字 + 双栏，对齐体重看板设计语言）========== */
.fund-topbar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  padding: 12px 16px; margin-bottom: 14px;
}
.fund-topbar__intro { flex: 1; min-width: 0; }
.fund-topbar__title { font-size: 16px; font-weight: 850; color: var(--text-strong); }
.fund-topbar__sub { font-size: 12px; color: var(--muted); margin-top: 1px; }
.fund-topbar__actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; white-space: nowrap; }
.fund-topbar__actions .btn {
  display: inline-flex; align-items: center; justify-content: center;
  white-space: nowrap; flex-shrink: 0; height: 32px; padding: 0 12px; margin: 0; line-height: 1;
}

/* Hero 资产看板 */
.fund-hero {
  display: flex; align-items: center; gap: 24px;
  padding: 18px 22px; margin-bottom: 14px;
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-lg);
}
.fund-hero.is-up { background: linear-gradient(135deg, rgba(239,68,68,.06) 0%, var(--surface) 60%); }
.fund-hero.is-down { background: linear-gradient(135deg, rgba(16,185,129,.07) 0%, var(--surface) 60%); }
.fund-hero__story { font-size: 12.5px; color: var(--muted); margin-top: 10px; }
.fund-hero__main { flex: 1; min-width: 0; }
.fund-hero__meta { font-size: 12.5px; color: var(--muted); font-weight: 600; }
.fund-hero__val { display: flex; align-items: baseline; gap: 10px; margin-top: 2px; flex-wrap: wrap; }
.fund-hero__num { font-size: 42px; font-weight: 850; line-height: 1.15; letter-spacing: -.5px; font-variant-numeric: tabular-nums; }
.fund-hero__rate {
  font-size: 14px; font-weight: 800; padding: 3px 10px; border-radius: 999px;
  background: var(--surface-2); border: 0; font-variant-numeric: tabular-nums;
}
.fund-hero__pills { display: flex; gap: 10px; margin-top: 12px; flex-wrap: wrap; }
.fund-pill { background: var(--surface-2); border: 0; border-radius: var(--r-md); padding: 8px 14px; min-width: 120px; }
.fund-pill__l { font-size: 11.5px; color: var(--muted); }
.fund-pill__v { font-size: 16px; font-weight: 800; color: var(--text-strong); margin-top: 1px; font-variant-numeric: tabular-nums; }
/* 环图左 + 自定义 legend 右（对齐 demo，避免 Chart bottom legend 在窄容器内竖排挤压、手机被裁）*/
.fund-hero__donut { flex: none; display: flex; align-items: center; gap: 14px; min-width: 0; }
.fund-donut-wrap { width: 128px; height: 128px; flex: none; position: relative; }
.fund-donut-side { min-width: 0; max-width: 190px; }
.fund-donut-cap { font-size: 12px; color: var(--muted); font-weight: 600; margin-bottom: 6px; }
.fund-donut-legend { display: flex; flex-direction: column; gap: 5px; font-size: 12px; max-height: 128px; overflow: auto; }
.fund-donut-legend .lg-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.fund-donut-legend .lg-dot { width: 8px; height: 8px; border-radius: 2px; flex: none; }
.fund-donut-legend .lg-name { color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.fund-donut-legend .lg-pct { color: var(--muted); margin-left: auto; padding-left: 6px; flex: none; font-variant-numeric: tabular-nums; }
.fund-donut-wrap[data-empty="1"] { display: flex; align-items: center; justify-content: center; }
.fund-donut-wrap[data-empty="1"] canvas { display: none; }
.fund-donut-wrap[data-empty="1"]::after { content: '暂无持仓分布'; color: var(--muted); font-size: 12.5px; white-space: nowrap; }

/* 双栏 */
.fund-layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; }
.fund-main, .fund-side { min-width: 0; display: flex; flex-direction: column; }
.fund-main .card, .fund-side .card { margin-bottom: 16px; }
.fund-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
.fund-card-head h2 { font-size: 15.5px; font-weight: 800; color: var(--text-strong); margin: 0; }
.fund-chart-tools { display: none; }
.f-range-pills {
  display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 3px;
  background: var(--surface-2); border: 1px solid var(--border); border-radius: 999px;
}
.f-range-pills button {
  border: 0; background: transparent; color: var(--muted); font-size: 12px; font-weight: 600;
  padding: 4px 10px; border-radius: 999px; cursor: pointer; font-family: inherit; transition: all .15s;
}
.f-range-pills button.active { background: var(--surface); color: var(--brand-text); box-shadow: 0 1px 3px rgba(0,0,0,.08); }
.f-range-native { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.fund-empty-svg { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; padding: 28px 12px; }
.fund-empty-svg strong { font-size: 13.5px; color: var(--text-strong); }
.fund-empty-svg span { font-size: 12px; color: var(--muted); }
.f-insight-pill {
  margin-top: 12px; padding: 11px 14px; border-radius: var(--r-md);
  background: var(--surface-2); display: flex; align-items: center; gap: 10px; flex-wrap: nowrap;
}
.f-insight-badge {
  font-size: 11.5px; font-weight: 700; padding: 3px 9px; border-radius: 999px;
  flex-shrink: 0; white-space: nowrap; background: var(--brand-tint); color: var(--brand-text);
}
.f-insight-badge.up { background: rgba(239,68,68,.12); color: var(--up); }
.f-insight-badge.down { background: rgba(16,185,129,.12); color: var(--down); }
.f-insight-msg { flex: 1; min-width: 0; }
.f-day-list { display: flex; flex-direction: column; gap: 7px; max-height: 260px; overflow-y: auto; }
.f-day-row {
  display: grid; grid-template-columns: 1fr 1fr 1fr; align-items: center; gap: 8px;
  padding: 9px 12px; border-radius: var(--r-md); background: var(--surface-2); font-size: 13px;
}
.f-day-left { display: flex; align-items: center; gap: 8px; font-weight: 700; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.f-day-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--muted); }
.f-day-dot.up { background: var(--up); }
.f-day-dot.down { background: var(--down); }
.f-day-right { display: contents; font-variant-numeric: tabular-nums; }
.f-day-right strong { text-align: center; white-space: nowrap; font-variant-numeric: tabular-nums; }
.f-day-chip { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--surface); color: var(--muted); min-width: 78px; text-align: center; white-space: nowrap; justify-self: end; font-variant-numeric: tabular-nums; }
.f-day-chip.up { background: rgba(239,68,68,.12); color: var(--up); }
.f-day-chip.down { background: rgba(16,185,129,.12); color: var(--down); }
.fund-subhead { margin: 16px 0 8px; font-size: 14px; font-weight: 700; color: var(--text-strong); }

/* 持仓行情卡片列表 */
.fund-hold-list { display: flex; flex-direction: column; gap: 10px; }
.fund-hold {
  border: 1px solid var(--border); border-radius: var(--r-md); padding: 12px 13px;
  background: var(--surface-2);
}
.fund-hold__bar-wrap { margin-top: 8px; display: flex; align-items: center; gap: 8px; }
.fund-hold__bar-lbl { font-size: 11px; color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.fund-hold__bar-lbl b { color: var(--text); font-weight: 700; }
.fund-hold__bar {
  flex: 1; height: 5px; border-radius: 999px; background: var(--surface); overflow: hidden;
}
.fund-hold__bar > div { height: 100%; border-radius: 999px; background: var(--brand-strong); transition: width .3s ease; }
/* 封存行弱化沿用旧 tr.row-archived 手法：只改文字色，不用 opacity（会创建堆叠上下文压住操作下拉）*/
.fund-hold.is-archived .fund-hold__name,
.fund-hold.is-archived .fund-hold__pv,
.fund-hold.is-archived .fund-hold__val { color: var(--muted); }
.fund-hold__row1 { display: flex; align-items: flex-start; gap: 8px; }
.fund-hold__name { font-weight: 750; color: var(--text-strong); font-size: 13.5px; flex: 1; min-width: 0; }
.fund-hold__code { font-size: 11.5px; color: var(--muted); font-weight: 400; margin-top: 1px; }
.fund-hold__more { padding: 2px 9px; }
.fund-hold__row2 { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; margin-top: 6px; }
.fund-hold__val { font-size: 17px; font-weight: 850; font-variant-numeric: tabular-nums; }
.fund-hold__sub { font-size: 11.5px; color: var(--muted); margin-top: 1px; }
.fund-hold__right { text-align: right; }
.fund-hold__pv { font-size: 15px; font-weight: 800; color: var(--text-strong); text-align: right; font-variant-numeric: tabular-nums; }
.fund-hold__row3 {
  font-size: 11.5px; color: var(--muted); margin-top: 8px;
  font-variant-numeric: tabular-nums;
}
.fund-hold-tip { font-size: 11.5px; margin: 8px 0 0; }

/* 工具 Tab（持仓分析 / 情景测算合并卡）*/
.fund-tool-tabs {
  display: inline-flex; background: var(--surface-2); border: 0;
  border-radius: 9px; padding: 3px; gap: 2px; margin-bottom: 12px;
}
.fund-tool-tabs button {
  border: none; background: none; cursor: pointer; font-family: inherit;
  padding: 6px 14px; font-size: 12.5px; font-weight: 700; border-radius: 7px;
  color: var(--muted); line-height: 1; white-space: nowrap;
}
.fund-tool-tabs button.is-on { background: var(--surface); color: var(--brand-text); box-shadow: 0 1px 2px rgba(15,23,42,.12); }
.fund-tool-pane { display: none; }
.fund-tool-pane.is-on { display: block; }
/* 340px 窄侧栏内多列表单必然拥挤，工具卡内 .row 统一纵向：label 在上、输入框整宽，PC/手机同构 */
.fund-tool-pane .row { flex-direction: column; gap: 10px; }
.fund-tool-pane .row > * { min-width: 0; }

/* 投资策略入口统一顶栏：旧悬浮 FAB 与首次引导 CTA 隐藏（DOM 与拖拽逻辑保留，不报错）*/
#stratFab, #stratSetup { display: none !important; }

@media (max-width: 1023px) {
  .fund-layout { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .fund-topbar { flex-direction: column; align-items: stretch; gap: 10px; padding: 12px 14px; margin-bottom: 10px; }
  .fund-topbar__actions { justify-content: flex-end; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; gap: 6px; }
  .fund-topbar__actions::-webkit-scrollbar { display: none; }
  .fund-hero { flex-direction: column; align-items: stretch; gap: 14px; padding: 14px; margin-bottom: 10px; }
  .fund-hero__num { font-size: 34px; }
  .fund-hero__donut { width: 100%; justify-content: center; }
  .fund-donut-side { max-width: 200px; }
  .fund-layout { gap: 10px; }
  .f-range-pills { width: 100%; overflow-x: auto; flex-wrap: nowrap; scrollbar-width: none; }
  .f-range-pills::-webkit-scrollbar { display: none; }
  .f-range-pills button { flex-shrink: 0; }
  .f-insight-pill { flex-wrap: wrap; gap: 8px; }
  .f-insight-badge { order: 1; }
  .f-insight-pill .jn-sm__more { order: 2; margin-left: auto; }
  .f-insight-msg { order: 3; flex: 1 0 100%; width: 100%; }
  /* 手机端顺序：持仓明细(1) → 每日总收益曲线(2) → 每日推送(3) → 分析测算(4) */
  .fund-main, .fund-side { display: contents; }
  .fund-side > .card:first-child { order: 1; }
  .fund-main > .card:first-child { order: 2; }
  .fund-side > .push-card { order: 3; }
  .fund-side > .card:last-child { order: 4; }
  .fund-layout > * > .card, .fund-layout > * > details { margin-bottom: 0; }
  /* 持仓 ⋯ 菜单保持右对齐：全局手机规则 .dropdown-menu{left:0} 会让右侧按钮的菜单向右冲出视口 */
  .fund-hold .dropdown-menu { left: auto; right: 0; }
}

/* ========== 资产报表看板（净资产 Hero 化 + 双栏，对齐基金/体重看板设计语言）========== */
/* 顶部标题条：手机也保持单行（仅标题信息，新建按钮在钱包卡标题处）*/
.as-topbar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 16px; margin-bottom: 14px; }
.as-topbar__intro { flex: 1; min-width: 0; }
.as-topbar__title { font-size: 16px; font-weight: 850; color: var(--text-strong); }
.as-topbar__sub { font-size: 12px; color: var(--muted); margin-top: 1px; }

/* Hero 净资产看板：最初版本的白卡、紫色大数字与原年度目标布局 */
.as-hero {
  display: flex; align-items: center; gap: 24px;
  padding: 18px 22px; margin-bottom: 14px;
  border-radius: var(--r-lg);
}
.as-hero__main { flex: 1; min-width: 0; }
.as-hero__meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12.5px; color: var(--muted); font-weight: 600; }
.as-hero__month { background: var(--brand-tint); color: var(--brand-text); border: 1px solid var(--brand-border); border-radius: 999px; padding: 1px 8px; font-size: 11.5px; font-weight: 700; line-height: 1.5; }
.as-hero__val { display: flex; align-items: baseline; gap: 10px; margin-top: 2px; flex-wrap: wrap; }
.as-hero__num { font-size: 42px; font-weight: 850; line-height: 1.15; letter-spacing: -.5px; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.as-hero__change { display: inline-flex; align-items: baseline; gap: 5px; background: var(--surface-2); border-radius: 999px; padding: 4px 11px; }
.as-hero__chg { font-size: 14px; font-weight: 800; font-variant-numeric: tabular-nums; }
.as-hero__chg-label { font-size: 11.5px; color: var(--muted); }
.as-hero__chg.is-up { color: var(--ok-text); }
.as-hero__chg.is-down { color: var(--danger); }
.as-hero__chg.is-flat { color: var(--muted); }
.as-hero__pills { display: flex; gap: 10px; margin-top: 12px; flex-wrap: wrap; }
/* 公共金额脱敏（MoneyMask）：.js-money-mask 脱敏态显示闭眼图标，em 尺寸随字号缩放、currentColor 跟随主题；初始显隐跟随容器 data-mask-default 账号偏好，点击按 data-mask-scope 模块独立切换 */
.js-money-mask { cursor: pointer; }
.js-money-mask .money-mask-ic { width: .82em; height: .82em; vertical-align: -.12em; color: var(--muted); }
.as-pill { background: var(--surface-2); border-radius: var(--r-md); padding: 10px 14px; min-width: 120px; }
.as-pill__l { font-size: 11.5px; color: var(--muted); }
.as-pill__v { font-size: 16px; font-weight: 800; color: var(--text-strong); margin-top: 1px; font-variant-numeric: tabular-nums; }
.as-pill__v--assets { color: #f97316; }
.as-pill__v--debt { color: var(--danger); }

/* 年度目标：环形进度（环在上、标题居中、三格在下）；只有小标题旁的编辑图标可打开设置 */
.as-goal { flex: none; width: 268px; border-left: 1px solid var(--th-border); padding-left: 24px; display: flex; flex-direction: column; align-items: center; gap: 9px; }
.as-goal__ring { position: relative; width: 108px; height: 108px; flex: none; }
.as-goal__svg { width: 108px; height: 108px; transform: rotate(-90deg); display: block; }
.as-goal__track { fill: none; stroke: var(--brand-border); stroke-width: 9; }
.as-goal__fill { fill: none; stroke: var(--brand-strong); stroke-width: 9; stroke-linecap: round; stroke-dasharray: 289; stroke-dashoffset: 289; transition: stroke-dashoffset .5s ease; }
.as-goal__ring.is-achieved .as-goal__fill { stroke: var(--ok); }
.as-goal__center { position: absolute; inset: 0; display: grid; place-items: center; }
.as-goal__center b { font-size: 20px; font-weight: 850; color: var(--brand-text); font-variant-numeric: tabular-nums; }
.as-goal__head { display: inline-flex; align-items: center; justify-content: center; gap: 3px; min-width: 0; }
.as-goal__edit { font-size: 12.5px; color: var(--muted); font-weight: 600; }
.as-goal__edit-btn {
  position: relative; display: inline-grid; place-items: center; flex: none;
  width: 22px; height: 22px; padding: 0; border: 0; border-radius: 6px;
  background: transparent; color: var(--muted); cursor: pointer;
}
.as-goal__edit-btn svg { display: block; width: 13px; height: 13px; }
.as-goal__edit-btn:hover:not(:active) { background: var(--brand-tint); color: var(--brand-text); }
/* 视觉 22px，::before 隐形热区扩到 32px（WCAG 2.5.8） */
.as-goal__edit-btn::before { content: ''; position: absolute; top: 50%; left: 50%; width: 32px; height: 32px; transform: translate(-50%, -50%); }
.as-goal__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 6px; font-size: 11px; width: 100%; text-align: center; }
.as-goal__grid span { color: var(--muted); display: block; line-height: 1.3; }
.as-goal__grid b { display: block; color: var(--text-strong); font-size: 12.5px; margin-top: 2px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1.25; word-break: break-word; }

/* 类型合计：独立卡 + 可点按比例条；桌面 3 列，手机 2 列 */
.as-type-card { margin-bottom: 14px; }
.as-type-tip { font-size: 12px; color: var(--muted); }
.as-type-bar { height: 13px; border-radius: 999px; overflow: hidden; display: flex; gap: 2px; background: var(--surface-2); margin: 4px 0 14px; }
.as-type-bar__seg { height: 100%; border: 0; border-radius: 999px; padding: 0; cursor: pointer; transition: opacity .15s, flex-grow .2s; }
.as-type-bar__seg:hover, .as-type-bar__seg.is-on { opacity: .82; }
.as-type-empty { font-size: 12px; color: var(--muted); padding: 4px 0 10px; }
.as-type-pills.asset-type-pills { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 0; }
.as-type-pills .asset-type-cell { cursor: pointer; transition: border-color .15s, background .15s; }
.as-type-pills .asset-type-cell.is-on { border-color: var(--brand-border); background: var(--brand-tint); }

/* 双栏 */
.as-layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; margin-bottom: 18px; }
.as-main, .as-side { min-width: 0; display: flex; flex-direction: column; gap: 16px; }
.as-layout .card, .as-layout section.card { margin-bottom: 0; }
.as-card-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; flex-wrap: wrap; }
.as-card-head h2 { flex: 1; min-width: 0; font-size: 15px; font-weight: 800; color: var(--text-strong); margin: 0; white-space: nowrap; }
.as-formula-help { margin-left: 6px; width: 20px; height: 20px; font-size: 12px; vertical-align: middle; position: relative; }
/* 视觉 20px 不变，::before 隐形热区扩到 32px（WCAG 2.5.8）；相邻月份标签为静态文本，热区重叠不影响其它控件 */
.as-formula-help::before { content: ''; position: absolute; top: 50%; left: 50%; width: 32px; height: 32px; transform: translate(-50%, -50%); }
.as-wallet-card .as-card-head h2 { display: flex; align-items: center; gap: 6px; }
.as-wallet-card #walletMonthTag { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.as-card-head .btn { flex-shrink: 0; }
.as-head-tools { display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: nowrap; }
.as-chart-tools { display: block; margin-bottom: 10px; }
.as-range-pills { display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 3px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 999px; }
.as-range-pills button { border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 12px; font-weight: 600; padding: 5px 11px; border-radius: 999px; cursor: pointer; }
.as-range-pills button.active { background: var(--surface); color: var(--brand-text); box-shadow: 0 1px 3px rgba(0,0,0,.08); }
.as-range-native { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.as-custom-months { display: none; align-items: center; gap: 8px; flex-wrap: nowrap; font-size: 11px; color: var(--faint); margin: 0 0 8px; }
.as-custom-months.is-open { display: flex; }
.as-custom-months label {
  display: inline-flex; align-items: center; justify-content: center;
  height: 26px; gap: 5px; flex: 0 1 auto; min-width: 0; margin: 0;
  line-height: 26px; white-space: nowrap;
}
.as-custom-months input {
  width: 112px; height: 26px; flex: 0 0 112px; min-width: 0; margin: 0; padding: 0 8px;
  font-size: 11.5px; font-weight: 600; line-height: 1; font-variant-numeric: tabular-nums;
  color: var(--muted-2); text-align: center; letter-spacing: .1px;
  border: 0; border-radius: 999px; background: var(--surface-2);
  transition: background .15s, color .15s, box-shadow .15s;
}
.as-custom-months input:hover { color: var(--brand-text); background: var(--hover-brand); }
.as-custom-months input:focus {
  color: var(--brand-text); background: var(--surface);
  box-shadow: 0 0 0 2px var(--brand-tint), 0 0 0 1px var(--brand-border);
}
.as-custom-months input::-webkit-datetime-edit {
  display: inline-flex; align-items: center; justify-content: center;
  height: 24px; padding: 0; margin: 0; line-height: 1;
}
.as-custom-months input::-webkit-datetime-edit-fields-wrapper {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 0; margin: 0; line-height: 1;
}
.as-custom-months input::-webkit-datetime-edit-year-field,
.as-custom-months input::-webkit-datetime-edit-month-field,
.as-custom-months input::-webkit-datetime-edit-text {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 0; margin: 0; line-height: 1; vertical-align: middle;
}
.as-custom-months input::-webkit-calendar-picker-indicator {
  width: 13px; height: 13px; margin: 0 0 0 2px; padding: 0; opacity: .38; cursor: pointer;
}
.as-custom-months input:hover::-webkit-calendar-picker-indicator { opacity: .68; }
.as-insight-pill { padding: 12px 14px; border-radius: var(--r-md); background: var(--surface-2); display: flex; flex-direction: column; gap: 8px; }
.as-insight-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.as-insight-msg { margin: 0; }
.as-insight-badge { font-size: 11.5px; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: var(--brand-tint); color: var(--brand-text); }
.as-insight-badge.is-up { background: rgba(16,185,129,.12); color: var(--ok-text); }
.as-insight-badge.is-down { background: rgba(239,68,68,.12); color: var(--danger); }
#aiTrendDetails[hidden] { display: none; }

/* 窄侧栏内构成图纵堆（覆盖旧 220px+1fr 横排；双 class 提特异性，否则同特异性被后段 .asset-composition 反压）*/
.as-composition.asset-composition { grid-template-columns: 1fr; gap: 14px; justify-items: center; }
.as-composition .asset-donut { width: 160px; height: 160px; }
.as-composition .asset-legend-list { width: 100%; }

/* 钱包卡片行：类型名称 / 金额 / 环比 / 操作均分对齐；PC 列头与行共用同一网格 */
.as-wallet-list { --as-wallet-grid: minmax(0, 1.2fr) minmax(96px, 1fr) minmax(96px, .8fr) 150px; display: flex; flex-direction: column; gap: 8px; }
.as-wallet-cols {
  display: grid; grid-template-columns: var(--as-wallet-grid); gap: 10px;
  padding: 0 15px 2px; color: var(--muted); font-size: 11.5px; font-weight: 600;
}
.as-wallet-cols span:last-child { text-align: right; }
.as-wallet-row {
  display: grid; grid-template-columns: var(--as-wallet-grid);
  align-items: center; gap: 10px; padding: 11px 14px;
  border-radius: var(--r-md); background: var(--surface-soft, var(--surface-2));
}
.as-wallet-main { display: flex; align-items: center; gap: 9px; min-width: 0; }
.as-wallet-id { display: flex; align-items: baseline; gap: 7px; min-width: 0; flex: 1; }
.as-wallet-dot { width: 9px; height: 9px; border-radius: 50%; flex: none; }
.as-wallet-name { font-size: 13.5px; font-weight: 700; color: var(--text-strong); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.as-wallet-type { flex: none; color: var(--muted); font-size: 11.5px; font-weight: 600; white-space: nowrap; }
.as-wallet-money { font-size: 13.5px; font-weight: 800; text-align: left; font-variant-numeric: tabular-nums; white-space: nowrap; cursor: pointer; }
.as-wallet-delta { font-size: 12px; font-weight: 700; text-align: left; font-variant-numeric: tabular-nums; white-space: nowrap; cursor: pointer; }
.as-wallet-delta.is-up { color: var(--ok-text); }
.as-wallet-delta.is-down { color: var(--danger); }
.as-wallet-delta.is-flat { color: var(--muted); }
.as-wallet-chip { display: inline-block; padding: 2px 8px; border-radius: 999px; background: var(--surface); font-size: 11px; line-height: 1.5; white-space: nowrap; }
.as-wallet-delta.is-up .as-wallet-chip { background: rgba(16,185,129,.12); color: var(--ok-text); }
.as-wallet-delta.is-down .as-wallet-chip { background: rgba(239,68,68,.11); color: var(--danger); }
.as-wallet-delta.is-flat .as-wallet-chip { background: var(--surface); color: var(--muted); }
.as-wallet-ops { display: flex; align-items: center; justify-content: flex-end; gap: 5px; flex-wrap: wrap; }
.as-wallet-ops .btn { margin: 0; padding: 4px 10px; font-size: 12px; }
.as-wallet-row.is-archived .as-wallet-name, .as-wallet-row.is-archived .as-wallet-money { color: var(--muted); }
.as-wallet-total { background: var(--surface-group); border: 1px solid var(--surface-group-border); font-weight: 800; }
/* 录入/记录弹窗的钱包归属：所属人深色加粗，类型灰色加粗；不在记录弹窗里修改钱包定义 */
.as-rec-wallet-type { margin: 0 0 10px; color: var(--muted); font-size: 12.5px; }
.as-rec-wallet-type b { color: var(--text-strong); font-weight: 700; }
.as-rec-wallet-type__kind { color: var(--muted); font-weight: 700; }
.public-wallet-meta { text-align: center; margin: -2px 0 8px; font-size: 13px; }
/* 月度记录：所属人灰色加粗，类型胶囊复用钱包 TYPE_COLOR，二者合并在「所属」列 */
.as-rec-type-owner { display: inline-flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px 7px; min-width: 0; }
.as-rec-type-pill {
  display: inline-flex; align-items: center; padding: 2px 8px; flex: none;
  border: 1px solid transparent; border-radius: 999px;
  color: #fff;
  font-size: 11.5px; font-weight: 700; line-height: 1.5; white-space: nowrap;
}
.as-rec-owner { color: var(--muted); font-size: 12px; font-weight: 700; overflow-wrap: anywhere; }
/* 所属人分组头：PC 只显示人名；手机由 MQ 显示「统计月 · 人名」。手机两列磁贴间跨两列 */
.as-wallet-group {
  display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 6px;
  margin-top: 10px; padding: 0 2px;
  font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums;
}
.as-wallet-cols + .as-wallet-group { margin-top: 2px; }
.as-wallet-group__month, .as-wallet-group__sep { display: none; }
.as-wallet-group__person { display: none; }
.as-wallet-group__month { color: var(--muted); font-size: 12px; font-weight: 600; white-space: nowrap; }
.as-wallet-group b { color: var(--text-strong); font-size: 14px; font-weight: 800; min-width: 0; overflow-wrap: anywhere; }
.as-wallet-group__manage { margin-left: auto; border: 0; background: none; color: var(--muted); font: inherit; font-size: 11.5px; font-weight: 600; padding: 4px 6px; cursor: pointer; }
.as-wallet-group__manage:hover:not(:active) { color: var(--brand-text); text-decoration: underline; }
/* 所属人分组容器：手机保留浅蓝灰卡片；PC 在下方媒体查询中去掉整块底板 */
.as-wallet-group__body {
  overflow: hidden; border: 1px solid var(--surface-group-border); border-radius: var(--r-md);
  background: var(--surface-group);
}
.as-wallet-group__body .as-wallet-row { background: transparent; border-radius: 0; }
.as-wallet-group__body .as-wallet-row + .as-wallet-row { border-top: 1px solid var(--border); }
@media (min-width: 641px) {
  .as-wallet-chip { padding: 0; border-radius: 0; background: transparent; }
  .as-wallet-delta.is-up .as-wallet-chip,
  .as-wallet-delta.is-down .as-wallet-chip,
  .as-wallet-delta.is-flat .as-wallet-chip { background: transparent; }
  /* PC 月度记录的类型胶囊收紧尺寸，避免抢过所属人与钱包名 */
  .as-rec-type-pill { padding: 0 6px; font-size: 11px; line-height: 1.45; }
  /* PC 宽屏不铺整块浅色：组标题、留白与分隔线负责分组，避免后台表格感 */
  .as-wallet-list { gap: 0; }
  .as-wallet-cols { padding: 0 8px 8px; border-bottom: 1px solid var(--border); }
  .as-wallet-group { margin-top: 16px; padding: 0 8px 7px; column-gap: 8px; }
  .as-wallet-group b { font-size: 13.5px; }
  .as-wallet-group__person {
    display: grid; place-items: center; flex: none; width: 22px; height: 22px;
    border: 1px solid var(--border); border-radius: 50%;
    background: var(--surface-2); color: var(--muted);
  }
  .as-wallet-group__person svg { display: block; width: 13px; height: 13px; }
  .as-wallet-cols + .as-wallet-group { margin-top: 10px; }
  .as-wallet-group__body { overflow: visible; border: 0; border-radius: 0; background: transparent; }
  .as-wallet-group__body .as-wallet-row { padding-left: 8px; padding-right: 8px; }
  .as-wallet-group__body .as-wallet-row:last-child { border-bottom: 1px solid var(--border); }
  .as-wallet-total {
    margin-top: 6px; padding: 14px 8px; border: 0; border-top: 1px solid var(--border-strong);
    border-radius: 0; background: transparent;
  }
}
.as-wallet-empty { text-align: center; color: var(--muted); font-size: 13px; padding: 22px 0; }
/* 手机磁贴增强元素：PC 端一律隐藏，保持上面的原始行渲染不变（切换只在 ≤640 媒体查询内进行） */
.as-wallet-ic, .as-w-btn-ic { display: none; }
/* 提高特异性压过后段全局 .dropdown 的 display，避免 PC 出现无图标空的更多按钮；手机 MQ 再单独显示 */
.as-wallet-list .as-wallet-row .as-w-more { display: none; }
.as-w-btn-tx { display: inline; }
/* 手机端专用：问号弹窗内月份行，PC 默认隐藏（PC 标题仍显示月份） */
.as-formula-month { display: none; }

/* 低频表 Tab 合并卡 */
.as-tabs { display: inline-flex; background: var(--surface-2); border-radius: 9px; padding: 3px; gap: 2px; margin-bottom: 12px; }
.as-tabs button { border: none; background: none; cursor: pointer; font-family: inherit; padding: 6px 14px; font-size: 12.5px; font-weight: 700; border-radius: 7px; color: var(--muted); line-height: 1; white-space: nowrap; }
.as-tabs button.is-on { background: var(--surface); color: var(--brand-text); box-shadow: 0 1px 2px rgba(15,23,42,.12); }
.as-pane { display: none; }
.as-pane.is-on { display: block; }

/* 月度各类型合计手机卡片：PC 隐藏（PC 走上方表格），≤640 由 MQ 切显并隐藏表格 */
.as-mtt-cards { display: none; }
.as-mtt-card { background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-md); padding: 12px; margin-bottom: 10px; }
.as-mtt-card:last-child { margin-bottom: 0; }
.as-mtt-card__head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.as-mtt-card__month { font-size: 14px; font-weight: 800; color: var(--text-strong); white-space: nowrap; }
.as-mtt-card__net { font-size: 11.5px; color: var(--muted); font-weight: 600; white-space: nowrap; }
.as-mtt-card__net b { font-size: 14px; font-weight: 800; color: var(--text-strong); margin-left: 3px; font-variant-numeric: tabular-nums; }
.as-mtt-card__net.is-down b { color: var(--danger); }
.as-mtt-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.as-mtt-cell { display: grid; grid-template-columns: 26px minmax(0, 1fr); grid-template-areas: "ic name" "val val"; align-items: center; column-gap: 8px; row-gap: 6px; padding: 10px; background: var(--surface); border-radius: var(--r-sm); min-width: 0; }
.as-mtt-ic { grid-area: ic; width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; color: #fff; flex: none; }
.as-mtt-ic svg { width: 13px; height: 13px; display: block; }
.as-mtt-name { grid-area: name; font-size: 12px; color: var(--muted); font-weight: 600; white-space: nowrap; min-width: 0; overflow-x: auto; overflow-y: hidden; text-overflow: clip; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
.as-mtt-name::-webkit-scrollbar { display: none; }
.as-mtt-val { grid-area: val; font-size: 15px; font-weight: 800; color: var(--text-strong); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-mtt-val.is-down { color: var(--danger); }
.as-mtt-empty { text-align: center; font-size: 13px; padding: 22px 0; }

/* 手机端低频分析卡整行折叠条：PC/平板隐藏，仅 ≤640 由 JS 注入后显形 */
.as-collapse-bar { display: none; }
.as-onboarding[hidden] { display: none; }
.as-onboarding {
  display: none; align-items: center; justify-content: space-between; gap: 14px;
  margin: 4px 0 12px; padding: 14px; border-radius: var(--r-md);
  background: var(--brand-tint); border: 1px solid var(--brand-border);
}
.as-onboarding__body { min-width: 0; }
.as-onboarding__body b { display: block; color: var(--brand-text); font-size: 14px; margin-bottom: 4px; }
.as-onboarding__body p { margin: 0; color: var(--muted); font-size: 12.5px; line-height: 1.6; }
.as-onboarding .btn { flex: none; white-space: nowrap; }

@media (max-width: 1023px) {
  .as-layout { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .as-topbar { padding: 10px 14px; margin-bottom: 10px; }
  .as-hero { flex-direction: column; align-items: stretch; gap: 14px; padding: 14px; margin-bottom: 10px; }
  .as-hero__num { font-size: 34px; }
  /* 手机端目标区：圆环在左，标题与「目标/还差」两列在右（左对齐） */
  .as-goal {
    width: 100%; border-left: 0; border-top: 1px solid var(--th-border);
    padding-left: 0; padding-top: 12px;
    display: grid; grid-template-columns: 72px minmax(0, 1fr);
    grid-template-rows: auto auto auto; column-gap: 14px; row-gap: 6px;
    align-items: center;
  }
  /* 折叠态只剩标题+切换按钮两行，第三轨道塌陷，避免底部留 row-gap 空隙 */
  .as-goal.pd-m-collapsed { grid-template-rows: auto auto; }
  .as-goal__ring { grid-column: 1; grid-row: 1 / -1; justify-self: center; }
  .as-goal__ring, .as-goal__svg { width: 68px; height: 68px; }
  .as-goal__center b { font-size: 14px; }
  .as-goal__head { grid-column: 2; grid-row: 1; justify-self: start; text-align: left; }
  .as-goal .pd-toggle-btn { grid-column: 2; grid-row: 2; justify-self: start; }
  .as-goal__grid {
    grid-column: 2; grid-row: 3; width: 100%; text-align: left;
    grid-template-columns: 1fr; gap: 4px;
  }
  /* 年度目标手机默认折叠：圆环与标题常显，右侧明细（目标/还差/最新月份）按需展开；PC 无此规则不受影响 */
  .as-goal.pd-m-collapsed .as-goal__grid { display: none; }
  .as-goal__grid > div {
    display: flex; justify-content: space-between; align-items: baseline; gap: 8px;
  }
  .as-goal__grid b { margin-top: 0; white-space: nowrap; }
  .as-type-pills.asset-type-pills { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  /* 月度各类型合计：手机端隐藏表格（含 scroll-box 空边框），改月份卡片 */
  #paneMtt > .scroll-box { display: none; }
  .as-mtt-cards { display: block; }
  .as-type-card .as-card-head { flex-wrap: wrap; }
  .as-type-card .as-card-head h2 { flex: 0 0 auto; }
  .as-type-tip { flex: 1 0 100%; width: 100%; font-size: 11.5px; white-space: normal; }
  .as-type-bar { margin-bottom: 10px; }
  /* 两列竖排：图标与名称第一行，完整金额独占第二行，避免 ¥101,460.53 被省略 */
  .as-type-pills .asset-type-cell {
    display: grid; grid-template-columns: 26px minmax(0, 1fr); grid-template-areas: "icon name" "value value";
    align-items: center; column-gap: 8px; row-gap: 7px; padding: 10px;
  }
  .as-type-pills .asset-type-ic { grid-area: icon; width: 26px; height: 26px; border-radius: 8px; }
  .as-type-pills .asset-type-ic svg { width: 13px; height: 13px; }
  .as-type-pills .asset-type-cell__body { display: contents; }
  .as-type-pills .asset-type-cell__n {
    grid-area: name; font-size: 12px; line-height: 1.3;
    white-space: normal; overflow: visible; text-overflow: clip;
  }
  .as-type-pills .asset-type-cell__v {
    grid-area: value; font-size: 16px; line-height: 1.25;
    overflow: visible; text-overflow: clip;
  }
  .as-type-pills .asset-type-cell__p { display: none; }
  @media (max-width: 360px) {
    .as-type-pills .asset-type-cell { grid-template-columns: 24px minmax(0, 1fr); column-gap: 6px; padding: 9px; }
    .as-type-pills .asset-type-ic { width: 24px; height: 24px; }
    .as-type-pills .asset-type-cell__n { font-size: 11.5px; line-height: 1.3; }
    .as-type-pills .asset-type-cell__v { font-size: 15px; }
  }
  .as-layout { gap: 10px; margin-bottom: 10px; }
  .as-main, .as-side { gap: 10px; }
  .as-chart-card .as-card-head { flex-wrap: wrap; row-gap: 8px; }
  .as-head-tools { flex: 1 0 100%; width: 100%; justify-content: space-between; gap: 8px; }
  .as-range-pills { flex: 1 1 auto; min-width: 0; overflow-x: auto; flex-wrap: nowrap; scrollbar-width: none; }
  .as-range-pills::-webkit-scrollbar { display: none; }
  .as-range-pills button { flex-shrink: 0; }
  .as-custom-btn { flex: 0 0 auto; white-space: nowrap; }
  .as-custom-months.is-open { display: flex; flex-wrap: nowrap; gap: 5px; margin-bottom: 4px; }
  .as-custom-months label { flex: 1 1 0; gap: 4px; min-width: 0; }
  .as-custom-months input { width: 100%; min-width: 0; flex: 1 1 auto; padding: 0 6px; font-size: 11px; }
  /* 钱包：手机一行两个磁贴（仅本段生效，PC 规则不参与）；图标与名称同在 main 内 flex 紧挨 */
  /* 手机端恢复每组「统计月 · 人名」，卡头月份隐藏避免同一屏重复；问号弹窗仍保留统计月份 */
  .as-wallet-card #walletMonthTag { display: none; }
  .as-formula-month { display: block; margin-bottom: 8px; }
  /* 手机端：人员标题与钱包磁贴组成完整分组卡。标题区与 body 上下拼接，共用浅蓝灰底；
     body 内部仍为两列，钱包磁贴用更浅底色，保留层级。overflow 必须 visible，避免三点菜单被裁。 */
  .as-wallet-list { display: flex; flex-direction: column; gap: 0; }
  .as-wallet-list .as-wallet-cols { display: none; }
  .as-wallet-list .as-wallet-group {
    margin: 14px 0 0; padding: 11px 12px 9px;
    background: var(--surface-group); border: 1px solid var(--surface-group-border); border-bottom: 0;
    border-radius: var(--r-lg) var(--r-lg) 0 0;
  }
  .as-wallet-list .as-wallet-group__body {
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;
    padding: 0 10px 10px; overflow: visible;
    background: var(--surface-group); border: 1px solid var(--surface-group-border); border-top: 0;
    border-radius: 0 0 var(--r-lg) var(--r-lg);
  }
  .as-wallet-list .as-wallet-group__month,
  .as-wallet-list .as-wallet-group__sep { display: inline; }
  .as-wallet-list .as-wallet-cols + .as-wallet-group { margin-top: 2px; }
  .as-wallet-list .as-wallet-row {
    position: relative; display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas:
      "main main main"
      "money money money"
      "delta delta ops";
    gap: 8px 7px; padding: 11px;
    background: var(--wallet-tile-bg); border: 1px solid var(--surface-group-border); border-radius: var(--r-md);
  }
  .as-wallet-main { grid-area: main; gap: 7px; }
  .as-wallet-id { flex-direction: column; align-items: stretch; gap: 2px; }
  .as-wallet-type { font-size: 11px; line-height: 1.2; }
  .as-wallet-dot { display: none; }
  /* 与「钱都放在哪」类型卡 .asset-type-ic 同一套图标语言：TYPE_COLOR 彩底 + color:#fff 令 currentColor 描边变白；
     尺寸对齐其手机规格 26px / svg 13px（≤360 同缩 24px），保证两处同名类型图标观感一致 */
  .as-wallet-ic { display: grid; flex: none; width: 26px; height: 26px; border-radius: 8px; place-items: center; color: #fff; }
  .as-wallet-ic svg { width: 13px; height: 13px; display: block; }
  /* 图标即录入入口：可点态给指针与按压反馈；封存态灰化且禁点（inline 彩底靠 !important 覆盖） */
  .as-wallet-ic--tap { cursor: pointer; }
  .as-wallet-ic--tap:active { filter: brightness(1.08); }
  .as-wallet-ic--off { background: var(--muted) !important; cursor: default; }
  @media (max-width: 360px) {
    .as-wallet-ic { width: 24px; height: 24px; }
  }
  .as-wallet-name { font-size: 12.5px; overflow-x: auto; overflow-y: hidden; text-overflow: clip; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
  .as-wallet-name::-webkit-scrollbar { display: none; }
  .as-wallet-name .tag { font-size: 10px; padding: 1px 5px; }
  .as-wallet-money { grid-area: money; text-align: left; font-size: 17px; cursor: pointer; }
  .as-wallet-delta { grid-area: delta; min-width: 0; text-align: left; cursor: pointer; }
  /* 第三行：不省略、超长在文字区内手势横滑（滚动条隐藏），与右侧三点钮分属不同 grid 列不会盖按钮 */
  .as-wallet-chip { display: block; min-width: 0; padding: 0; border-radius: 0; font-size: 11.5px; line-height: 1.4; white-space: nowrap; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
  .as-wallet-chip::-webkit-scrollbar { display: none; }
  /* 去色块只留语义文字：选择器提 (0,2,0) 压过基础 .is-up/.is-down/.is-flat .chip 的淡彩底，文字色仍继承父级 */
  .as-wallet-delta.is-up .as-wallet-chip,
  .as-wallet-delta.is-down .as-wallet-chip,
  .as-wallet-delta.is-flat .as-wallet-chip { background: transparent; }
  .as-wallet-ops { grid-area: ops; flex-wrap: nowrap; gap: 6px; }
  /* 手机端录入/编辑/记录文字钮全隐藏：录入进图标与三点菜单，编辑/记录进三点菜单。
     选择器提到 (0,3,0)：否则同特异性会被文件后段 .btn{display:inline-block} 按源顺序反杀 */
  .as-wallet-list .as-wallet-row .as-w-rec,
  .as-wallet-list .as-wallet-row .as-w-edit,
  .as-wallet-list .as-wallet-row .as-w-logs { display: none; }
  .as-wallet-list .as-wallet-row .as-w-more { display: inline-block; }
  .as-w-btn-ic { display: grid; place-items: center; }
  .as-w-btn-tx { display: none; }
  /* 第三行只剩三点菜单一个方块钮，环比文字拿到整行宽度 */
  .as-wallet-list .as-wallet-row .as-w-more-btn {
    width: 28px; height: 28px; padding: 0; border-radius: 8px;
    background: var(--surface); border: 1px solid var(--border); color: var(--label);
    display: grid; place-items: center;
  }
  .as-wallet-list .as-wallet-row .as-w-btn-ic svg { width: 15px; height: 15px; display: block; }
  .as-wallet-row.is-archived .as-w-more-btn { color: var(--muted); }
  /* 三点菜单：右对齐向左展开，绝对定位不占布局，打开只提层级、不引起磁贴位移 */
  .as-w-more .dropdown-menu { left: auto; right: 0; min-width: 104px; }
  .as-w-more .dropdown-menu button { display: flex; align-items: center; gap: 8px; }
  .as-w-more .dropdown-menu button svg { width: 15px; height: 15px; color: var(--label); }
  .as-wallet-row:has(.dropdown-menu.show) { z-index: 40; }
  /* 合计行横跨两列，可收缩 grid 三列：名称(1fr) / 净资产金额 / 环比，一行排开不重叠。
     grid-template-areas:none 清掉普通卡继承的三行命名区域，否则空轨道+row-gap 撑出底部空白行；
     子项 grid-area:auto 按 DOM 顺序归位，空 ops 整块隐藏 */
  .as-wallet-row.as-wallet-total {
    grid-column: auto; display: grid; margin-top: 12px;
    grid-template-columns: minmax(0, 1fr) auto auto;
    grid-template-areas: none;
    align-items: center; gap: 10px; padding: 11px 14px;
    background: var(--surface-group);
    border: 1px solid var(--surface-group-border); border-radius: var(--r-md);
  }
  .as-wallet-total .as-wallet-main,
  .as-wallet-total .as-wallet-money,
  .as-wallet-total .as-wallet-delta { grid-area: auto; min-width: 0; }
  .as-wallet-total .as-wallet-name { white-space: nowrap; }
  .as-wallet-total .as-wallet-money { font-size: 16.5px; white-space: nowrap; cursor: pointer; }
  .as-wallet-total .as-wallet-delta { white-space: nowrap; cursor: pointer; }
  .as-wallet-total .as-wallet-ops { display: none; }
  .as-composition .asset-donut { width: 150px; height: 150px; }
  /* 钱包卡标题行手机保持一行，按钮不被挤下 */
  .as-card-head { flex-wrap: nowrap; }
  .as-card-head .btn { white-space: nowrap; }
  /* 手机端钱包优先：先看余额和录入，再看趋势与低频分析 */
  .as-container { display: flex; flex-direction: column; gap: 10px; }
  .as-container > .card,
  .as-container > .as-topbar,
  .as-container > .as-hero,
  .as-container > .as-type-card,
  .as-container > .as-layout { margin-bottom: 0; }
  .as-topbar { order: 0; }
  .as-hero { order: 1; }
  .as-wallet-card { order: 2; }
  .pd-view-bar--asset { order: 3; }
  .as-chart-card, .as-net-card { order: 4; }
  .as-insight-card { order: 5; }
  .as-type-card { order: 6; }
  .as-records-card { order: 7; }
  .as-container > .push-card { order: 8; }
  .as-layout, .as-main, .as-side { display: contents; }

  /* 新用户没有任何月度记录时，不展示空图表、空分析和空折叠区 */
  .as-container.as-is-empty .as-type-card,
  .as-container.as-is-empty .pd-view-bar--asset,
  .as-container.as-is-empty .as-layout,
  .as-container.as-is-empty .as-records-card,
  .as-container.as-is-empty > .push-card { display: none; }
  .as-container.as-is-empty .as-goal { display: none; }
  .as-wallet-card[data-onboarding]:not([data-onboarding=""]) #walletFormula,
  .as-wallet-card[data-onboarding]:not([data-onboarding=""]) #walletFormula,
.as-wallet-card[data-onboarding]:not([data-onboarding=""]) > .asset-small { display: none; }
  .as-onboarding { display: flex; flex-direction: column; align-items: stretch; gap: 10px; }
  .as-onboarding .btn { width: 100%; }

  /* 环图在手机端并入类型卡，不再产生第二张折叠卡 */
  .as-type-card .as-composition-card {
    margin: 12px 0 0; padding: 12px 0 0; border: 0; border-radius: 0;
    background: transparent; box-shadow: none; border-top: 1px solid var(--th-border);
  }
  .as-type-card .as-composition-card .asset-desc { margin-bottom: 10px; }

  /* 折叠栏右侧摘要：未展开也能判断是否有数据、推送是否开启 */
  .as-collapse-bar__meta {
    margin-left: auto; color: var(--muted); font-size: 12px; font-weight: 600;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .as-collapse-bar__meta:not(:empty) + .as-collapse-bar__chev { margin-left: 4px; }
  /* 低频分析卡手机端折叠：品牌图标摘要行，视觉语言对齐推送卡 details */
  .as-collapse-bar {
    display: flex; align-items: center; gap: 10px;
    width: 100%; border: 0; background: transparent; padding: 0;
    font-family: inherit; text-align: left; cursor: pointer; color: var(--text-strong);
  }
  .as-collapse-bar__ic {
    width: 30px; height: 30px; border-radius: 9px; flex-shrink: 0;
    background: var(--brand-tint); color: var(--brand-text);
    display: flex; align-items: center; justify-content: center;
    transition: transform .15s ease;
  }
  .as-collapse-bar__ic svg { width: 16px; height: 16px; }
  .as-collapse-bar:active .as-collapse-bar__ic { transform: scale(.94); }
  .as-collapse-bar__title { font-size: 14.5px; font-weight: 700; }
  .as-collapse-bar__chev {
    margin-left: auto; width: 17px; height: 17px; color: var(--faint);
    transition: transform .2s; flex-shrink: 0;
  }
  .as-collapse-card:not(.pd-m-collapsed) .as-collapse-bar__chev { transform: rotate(180deg); }
  /* 折叠态：卡片只留摘要行，padding 归零由行内撑，与推送卡折叠态同构 */
  .as-collapse-card.pd-m-collapsed { padding: 0; }
  .as-collapse-card.pd-m-collapsed > *:not(.as-collapse-bar) { display: none !important; }
  .as-collapse-card.pd-m-collapsed .as-collapse-bar { padding: 12px 15px; }
  /* 展开态：摘要行作为卡内小标题，与下方内容留分隔间距 */
  .as-collapse-card:not(.pd-m-collapsed) .as-collapse-bar { padding: 0 0 10px; }
  /* 摘要行已承载卡标题，隐藏内部重名 h2 去重；类型卡提示 span 保留（选中类型时常驻金额占比） */
  .as-type-card .as-card-head h2 { display: none; }
  .as-composition-card .as-card-head { display: none; }
}

/* ========== 待办看板外壳（2026-11）：topbar + Hero + 全宽清单。
   仅作用于登录态 /todo 普通页外层；任务行/全屏模式/免密页 class 不重叠，零竞争 ========== */
.todo-topbar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  padding: 12px 16px; margin-bottom: 14px;
}
.todo-topbar__intro { flex: 1; min-width: 0; }
.todo-topbar__title { font-size: 16px; font-weight: 850; color: var(--text-strong); }
.todo-topbar__sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
.todo-topbar__actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.todo-topbar__actions .btn { margin-bottom: 0; white-space: nowrap; }

.todo-hero {
  display: grid; grid-template-columns: minmax(0,1.25fr) minmax(300px,1fr); align-items: center; gap: 22px;
  padding: 22px 24px; margin-bottom: 16px;
  background: linear-gradient(135deg, color-mix(in srgb, var(--brand-strong) 8%, var(--surface)) 0%, var(--surface) 62%);
  border: 1px solid var(--border); border-radius: 22px;
}
.todo-hero__main { flex: 1; min-width: 0; }
.todo-hero__meta { display: inline-flex; font-size: 12px; color: var(--brand-text); font-weight: 700; background: var(--brand-tint); padding: 3px 10px; border-radius: 999px; }
.todo-hero__story { margin: 9px 0 7px; font-size: 23px; line-height: 1.35; letter-spacing: -.02em; color: var(--text-strong); }
.todo-hero__story em { font-style: normal; color: var(--brand-text); }
.todo-hero__story .od { color: var(--danger); }
.todo-hero__numline { display: block; }
.todo-sr-only { position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
/* 跳转主内容链接：常态随 sr-only 隐藏，键盘聚焦时固定视口左上可见，层级高于全部遮罩（含灯箱 20000） */
.skip-link:focus { position: fixed !important; left: 10px; top: 10px; z-index: 20001; width: auto; height: auto; margin: 0; padding: 9px 16px; clip: auto; overflow: visible; white-space: normal; background: var(--brand-strong); color: #fff; border-radius: var(--r-sm); font-size: 14px; font-weight: 600; text-decoration: none; box-shadow: 0 6px 20px rgba(0,0,0,.25); }
.todo-hero__num { font-variant-numeric: tabular-nums; }
.todo-hero__hint { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; max-width: 100%; margin-top: 8px; font-size: 12px; color: var(--faint); font-weight: 400; line-height: 1.6; }
.todo-hero__hint em { font-style: normal; color: var(--faint); font-weight: 400; }
.todo-hero__dot { font-style: normal; color: var(--border-strong); margin: 0 6px; }
/* 副标仅作辅助提示，三段统一灰色小字，不与主结论抢视觉 */
.todo-hero__seg { color: var(--faint); font-weight: 400; }
.todo-hero__seg--today { color: var(--faint); font-weight: 400; }
.todo-hero__pills { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 9px; margin-left: 0; }
.todo-kpi {
  background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-md);
  padding: 11px 12px; min-width: 0; text-align: left;
}
.todo-kpi__l { font-size: 11.5px; color: var(--muted); }
.todo-kpi__v { font-size: 23px; font-weight: 850; margin-top: 3px; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.todo-kpi__v--danger { color: var(--danger); }
.todo-kpi__v--ok { color: var(--ok-text); }

/* 清单卡头：标题 + 筛选口径灰字（#statsHint 从旧概览卡迁入）*/
.todo-list-card__head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.todo-list-card__head h2 { flex: none; font-size: 16px; font-weight: 800; color: var(--text-strong); margin: 0; }
.todo-list-card__hint { font-size: 12px; margin: 0; text-align: right; }
.todo-stats-hint__item { white-space: nowrap; }
.todo-stats-hint__dot { margin: 0 7px; color: var(--faint); }
@media (max-width: 640px) {
  .todo-list-card__head { flex-direction: column; align-items: flex-start; gap: 6px; }
  .todo-list-card__hint {
    display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px;
    width: 100%; text-align: left; line-height: 1.6;
  }
  .todo-stats-hint__dot { display: none; }
}
#todoFilter { display: flex; gap: 6px; margin: 0 0 12px; overflow-x: auto; padding: 3px 0 10px; scrollbar-width: none; }
#todoFilter::-webkit-scrollbar { display: none; }
#todoFilter button { flex-shrink: 0; background: transparent; color: var(--muted); padding: 7px 13px; font-size: 12.5px; }
#todoFilter button.active { background: var(--brand-tint); color: var(--brand-text); }
.todo-chart-summary { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 10px; }
.todo-chart-summary:empty { display: none; }
.todo-summary-pill { font-size: 12px; color: var(--muted); background: var(--surface-2); border-radius: 999px; padding: 5px 11px; }
.todo-summary-pill b { color: var(--text-strong); font-weight: 800; font-variant-numeric: tabular-nums; }
.todo-summary-label-short, .todo-summary-sub { display: none; }
.todo-summary-max-date { display: inline; }
@media (max-width: 640px) {
  .todo-chart-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; padding: 10px 0; border-radius: 12px; background: var(--surface-2); }
  .todo-chart-summary.is-two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .todo-summary-pill {
    display: flex; flex-direction: column; align-items: center; justify-content: flex-start;
    min-width: 0; padding: 0 5px; border-radius: 0; background: none; text-align: center;
    border-right: 1px solid var(--border);
  }
  .todo-summary-pill:last-child { border-right: 0; }
  .todo-summary-label { display: block; max-width: 100%; font-size: 11px; line-height: 1.35; white-space: nowrap; }
  .todo-summary-label-full { display: none; }
  .todo-summary-label-short { display: inline; }
  .todo-summary-max-date { display: none; }
  .todo-summary-pill b { display: block; margin-top: 4px; font-size: 20px; line-height: 1.25; white-space: nowrap; }
  .todo-summary-sub { display: block; min-height: 14px; margin-top: 3px; font-size: 10.5px; line-height: 1.35; color: var(--muted); white-space: nowrap; }
}

@media (max-width: 640px) {
  .todo-topbar { flex-direction: column; align-items: stretch; gap: 10px; padding: 10px 14px; margin-bottom: 10px; }
  /* 操作区手机横向滑动（沿用旧 todo-card-head__bar-scroll 成熟模式），滚动条透明 */
  .todo-topbar__actions {
    flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch;
    scrollbar-width: none; padding: 2px;
  }
  .todo-topbar__actions::-webkit-scrollbar { display: none; }
  .todo-topbar__actions > * { flex-shrink: 0; }
  .todo-hero { grid-template-columns: 1fr; gap: 14px; padding: 18px; margin-bottom: 10px; }
  .todo-hero__story { font-size: 20px; }
  .todo-hero__numline { display: block; }
  .todo-hero__hint { margin-top: 4px; padding: 0; font-size: 11.5px; line-height: 1.6; }
  .todo-hero__pills { margin-left: 0; }
  .todo-kpi { padding: 9px 10px; }
  .todo-kpi__v { font-size: 20px; }
}

/* ========== 定时任务（监控）轻量管理外壳（2026-11）：topbar + KPI 条 + 任务表。
   监控是低频配置页不套大 Hero；mon- 为独立前缀，与旧表格/tag/push-card 零重叠 ========== */
.mon-topbar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  padding: 12px 16px; margin-bottom: 14px;
}
.mon-topbar__intro { flex: 1; min-width: 0; }
.mon-topbar__title { font-size: 16px; font-weight: 850; color: var(--text-strong); }
.mon-topbar__sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
.mon-topbar__actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.mon-topbar__actions .btn { margin-bottom: 0; white-space: nowrap; }

.mon-kpis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
.mon-kpi {
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-md);
  padding: 13px 16px; display: flex; align-items: center; justify-content: space-between; gap: 10px;
}
.mon-kpi__l { font-size: 12.5px; color: var(--muted-2); font-weight: 600; display: inline-flex; align-items: center; }
.mon-kpi__v { font-size: 24px; font-weight: 850; font-variant-numeric: tabular-nums; color: var(--text-strong); }
.mon-kpi__v--ok { color: var(--ok-text); }
.mon-kpi__v--muted { color: var(--muted); }
.mon-kpi__dot { width: 8px; height: 8px; border-radius: 50%; margin-right: 7px; display: inline-block; }
.mon-kpi__dot--ok { background: var(--ok-text); }
.mon-kpi__dot--off { background: var(--faint); }

.mon-table-card { padding: 16px 18px; }
.mon-card-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.mon-card-head h2 { flex: 1; font-size: 15px; font-weight: 800; color: var(--text-strong); margin: 0; }

/* 执行日志分页条（logBox 内，前端切片最近 50 条）*/
.mon-pager { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 12px; margin-top: 14px; }
.mon-pager__info { font-size: 12.5px; color: var(--muted-2); font-variant-numeric: tabular-nums; }
.mon-pager .btn[disabled] { opacity: .5; cursor: not-allowed; }

@media (max-width: 640px) {
  .mon-topbar { flex-direction: column; align-items: stretch; gap: 10px; padding: 10px 14px; margin-bottom: 10px; }
  .mon-topbar__actions { flex-wrap: wrap; }
  .mon-topbar__actions .btn { flex: 1; justify-content: center; }
  .mon-kpis { gap: 8px; margin-bottom: 10px; }
  .mon-kpi { flex-direction: column; align-items: flex-start; gap: 3px; padding: 10px 12px; }
  .mon-kpi__v { font-size: 19px; }
  .mon-table-card { padding: 13px 12px; }
  .mon-pager { gap: 8px; margin-top: 12px; }
  .mon-pager__info { width: 100%; text-align: center; order: 3; }
}

/* 手机视图：所有滚动条强制透明隐藏（触屏滑动不受影响）。
   !important 必须保留——自定义滚动条全局规则在本文件后段, 同特异性会反覆盖此规则 */
@media (max-width: 640px) {
  * { scrollbar-width: none !important; -ms-overflow-style: none !important; }
  *::-webkit-scrollbar { width: 0 !important; height: 0 !important; display: none !important; }
}
/* 主按钮: 品牌实色, hover 加深底色, 无渐变/涟漪/彩色投影 */
.btn {
  display: inline-block; padding: 8px 16px; border: none; border-radius: var(--r-sm);
  background: var(--brand-strong);
  color: #fff; font-size: 14px; font-weight: 600; cursor: pointer;
  transition: filter .15s ease;
}
.btn:hover:not(:active) { filter: brightness(1.08); }
.btn:active { filter: brightness(.95); }
/* 危险实心底走主题变量: 暗色/护眼下不再钉死浅色主题的红; hover 继承基类 brightness */
.btn.danger { background: var(--danger-strong); font-weight: 600; }
.btn.gray { background: var(--surface-2); color: var(--text); border: 1px solid var(--border); font-weight: 600; }
/* hover 底色仅真实鼠标设备，避免触摸点击后灰背景粘住 */
@media (hover: hover) {
  .btn.gray:hover:not(:active) { background: var(--hover-bg); border-color: var(--border-strong); }
}
.btn.sm { padding: 4px 10px; font-size: 12px; }
/* select 复用 .btn 样式时(如 profitRange/unitSel), select 本身是灰底白字,
   但原生 <option> 展开层由浏览器接管、白底继承 color:#fff 会出现"白底白字看不清";
   显式给 option 打回深色文字 + 白底 */
select.btn option { color: var(--text-strong); background: var(--surface); }
input, select, textarea { width: 100%; padding: 9px 12px; border: 1px solid var(--border-input); border-radius: 8px; font-size: 14px; margin-bottom: 12px; font-family: inherit; background: var(--input-bg); color: var(--text); }
input:focus, select:focus, textarea:focus { outline: none; border-color: var(--brand-text); box-shadow: 0 0 0 3px rgba(168, 85, 247, .14); background: var(--surface); }
/* 键盘焦点环: 鼠标点击不出现, Tab/读屏导航时所有可交互元素可见 */
:where(a, button, select, input, textarea, [tabindex]):focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 6px; }
label { display: block; font-size: 13px; color: var(--label); margin-bottom: 5px; }
.todo-priority {
  display: flex; gap: 4px; padding: 3px; margin: 0 0 12px;
  background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px;
}
.todo-priority label {
  flex: 1; min-width: 0; min-height: 34px; margin: 0;
  display: flex; align-items: center; justify-content: center; gap: 6px;
  border-radius: 8px; color: var(--muted); font-size: 13px; font-weight: 600;
  cursor: pointer; transition: background .15s ease, color .15s ease, box-shadow .15s ease;
}
.todo-priority label:hover:not(:active) { color: var(--text); background: var(--hover-bg); }
.todo-priority input {
  position: absolute; width: 1px; height: 1px; margin: 0;
  opacity: 0; pointer-events: none;
}
.todo-priority-dot { width: 8px; height: 8px; border-radius: 50%; background: #b4bccb; }
.todo-priority-dot.pri-2 { background: #e5484d; }
.todo-priority-dot.pri-1 { background: #e8a317; }
.todo-priority-dot.pri-0 { background: #b4bccb; }
/* 「无优先级」图标：空心圆环，跟随 chip 文字色（未选中中性、选中品牌紫），不固定染色 */
.todo-pri-none-ic {
  display: inline-block; width: 9px; height: 9px; border-radius: 50%;
  border: 1.8px solid currentColor; background: transparent;
  margin-right: 6px; flex: none; box-sizing: border-box;
}
.todo-priority label.is-checked,
.todo-priority label:has(input:checked) {
  background: var(--surface);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .12), 0 1px 3px rgba(15, 23, 42, .08);
}
.todo-priority label.is-checked[data-priority="2"],
.todo-priority label:has(input[value="2"]:checked) { color: #e5484d; }
.todo-priority label.is-checked[data-priority="1"],
.todo-priority label:has(input[value="1"]:checked) { color: #d97706; }
.todo-priority label.is-checked[data-priority="0"],
.todo-priority label:has(input[value="0"]:checked) { color: #6b7280; }
.todo-priority label:has(input:focus-visible) { outline: 2px solid var(--brand); outline-offset: 2px; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--th-border); }
th { color: var(--label); font-weight: 600; background: var(--th-bg); }
/* tag: 语义底色全部走主题 token, 亮/暗/护眼自动适配, 不再硬编码浅色系 */
.tag { display: inline-block; padding: 2px 8px; border-radius: 5px; font-size: 12px; border: 1px solid transparent; font-weight: 500; }
.tag.admin, .tag.fail { background: var(--danger-bg); color: var(--danger); }
.tag.user { background: var(--hover-brand); color: var(--brand-text); }
.tag.active, .tag.ok { background: var(--ok-bg); color: var(--ok-text); }
.tag.disabled { background: var(--surface-2); color: var(--muted); }
/* debt: 负债/欠款专用, 与 fail 同红系但加描边+粗体如账单, 与 disabled(停用灰) 语义拉开 */
.tag.debt { background: var(--danger-bg); color: var(--danger); border-color: var(--danger); font-weight: 700; letter-spacing: .3px; }
/* scroll-box: 历史/记录表格外壳, 固定高度, 表头 sticky, 避免记录多了撑爆页面 */
.scroll-box { max-height: 360px; overflow-y: auto; border: 1px solid var(--th-border); border-radius: 10px; }
.scroll-box > table { border-collapse: separate; border-spacing: 0; }
.scroll-box > table thead th {
  position: sticky; top: 0; z-index: 2;
  background: var(--sticky-th);
  -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
}
/* 移动端表格转卡片模式下, sticky thead 已被 display:none, 高度也放宽避免拥挤 */
@media (max-width: 640px) { .scroll-box { max-height: 60vh; } }
.login-wrap { max-width: 360px; margin: 80px auto; }
.login-wrap .card { padding: 30px; }
.login-wrap h1 { text-align: center; margin-bottom: 20px; font-size: 22px; color: var(--brand-text); }
/* ===== 登录页：浅底左右分栏（颜色全走主题变量，三主题自适应；窄屏单列、日报卡折叠） ===== */
.auth-stage {
  min-height: 100vh; min-height: 100dvh;
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(360px, 420px);
  gap: clamp(32px, 4vw, 64px);
  background:
    radial-gradient(720px 460px at 6% -8%, rgba(124, 92, 255, .08), transparent 60%),
    radial-gradient(640px 440px at 104% 4%, rgba(56, 189, 248, .07), transparent 58%),
    var(--bg);
}
/* 左栏内容整体水平居中：超宽屏下左右留白对称，白栏由 grid 第二列天然贴右通高 */
.auth-hero {
  padding: 44px clamp(28px, 4vw, 72px) 40px;
  display: flex; flex-direction: column; justify-content: center; align-items: center; min-width: 0;
}
.auth-hero > * { width: 100%; max-width: 920px; }
.auth-panel {
  background: var(--surface); border-left: 1px solid var(--border);
  padding: 40px 36px; display: flex; flex-direction: column; justify-content: center; min-width: 0;
}
/* 品牌行 */
.auth-brandrow { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 15px; color: var(--text-strong); }
.auth-badge { font-size: 11.5px; font-weight: 600; color: var(--brand-text); background: var(--brand-tint); border: 1px solid var(--brand-border); padding: 2px 9px; border-radius: 999px; }
/* 标题：纯墨色无渐变文字，无单词变色 */
.auth-headline { margin: 26px 0 0; font-size: 32px; line-height: 1.25; letter-spacing: -.5px; font-weight: 800; color: var(--text-strong); }
.auth-sub { margin: 14px 0 0; font-size: 14.5px; line-height: 1.75; color: var(--label); max-width: 46ch; }
/* 今日生活日报样卡：details 纯 CSS 折叠，零 JS */
.auth-report-wrap { margin-top: 30px; }
.auth-report-wrap > summary { list-style: none; cursor: pointer; }
.auth-report-wrap > summary::-webkit-details-marker { display: none; }
.auth-mini { display: none; align-items: center; gap: 8px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-md); padding: 12px 14px; font-size: 13px; color: var(--label); box-shadow: 0 4px 16px rgba(23, 18, 70, .07); }
.auth-mini strong { color: var(--text-strong); }
.auth-mini-more { margin-left: auto; color: var(--brand-text); font-weight: 600; font-size: 12.5px; flex: none; }
.auth-mini-more::after { content: '展开 ▾'; }
.auth-report-wrap[open] .auth-mini-more::after { content: '收起 ▴'; }
.auth-report-stack { position: relative; }
.auth-card-back { position: absolute; inset: 14px -10px -14px 18px; border-radius: var(--r-lg); background: var(--surface-2); border: 1px solid var(--border); z-index: 0; }
.auth-report { position: relative; z-index: 1; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-lg); box-shadow: 0 18px 50px rgba(23, 18, 70, .10); padding: 20px 22px; }
.auth-report-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.auth-report-title { font-size: 15.5px; font-weight: 700; color: var(--text-strong); display: flex; align-items: center; gap: 8px; }
.auth-report-sample { font-size: 12px; color: var(--muted); white-space: nowrap; }
.auth-rline { display: flex; align-items: center; gap: 12px; padding: 13px 0; border-bottom: 1px solid var(--border); }
.auth-rline:last-of-type { border-bottom: 0; }
.auth-ric { width: 34px; height: 34px; flex: none; border-radius: var(--r-md); display: grid; place-items: center; background: var(--brand-tint); color: var(--brand-text); }
.auth-rmain { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.auth-rlabel { font-size: 12.5px; color: var(--muted); }
.auth-rval { font-size: 14.5px; font-weight: 700; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.auth-rsub { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.auth-up { color: var(--up); }
.auth-down { color: var(--down); }
.auth-progress { display: block; height: 6px; border-radius: 999px; background: var(--surface-2); overflow: hidden; margin-top: 6px; }
.auth-progress i { display: block; height: 100%; border-radius: 999px; background: var(--brand); }
.auth-report-foot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border); }
.auth-chip { font-size: 11.5px; font-weight: 600; color: var(--label); background: var(--surface-2); border: 1px solid var(--border); border-radius: 999px; padding: 3px 10px; }
.auth-chip--time { color: var(--brand-text); background: var(--brand-tint); border-color: var(--brand-border); }
/* 表单面板：任何时刻只有一个实心提交按钮，登录/注册切换走底部文字链接 */
.auth-panel-title { font-size: 22px; font-weight: 800; color: var(--text-strong); margin: 0; }
.auth-panel-hint { font-size: 13px; color: var(--muted); margin: 6px 0 20px; }
.auth-panel input { min-height: 44px; border-radius: var(--r-md); }
.auth-pw { position: relative; }
.auth-pw input { padding-right: 46px; }
.auth-eye {
  position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
  width: 36px; height: 36px; border: 0; border-radius: var(--r-sm); cursor: pointer;
  display: grid; place-items: center; background: transparent; color: var(--muted);
}
@media (hover: hover) { .auth-eye:hover:not(:active) { background: var(--surface-2); color: var(--label); } }
.auth-submit { width: 100%; min-height: 46px; font-size: 15px; }
.auth-formlinks { display: flex; justify-content: space-between; gap: 10px; margin-top: 12px; font-size: 13px; }
.auth-formlinks a { color: var(--brand-text); text-decoration: none; font-weight: 600; }
.auth-formlinks a:hover:not(:active) { text-decoration: underline; }
.auth-switch { text-align: center; font-size: 13px; color: var(--muted); margin: 16px 0 0; }
.auth-switch a { color: var(--brand-text); font-weight: 700; text-decoration: none; }
.auth-switch a:hover:not(:active) { text-decoration: underline; }
.auth-divider { display: flex; align-items: center; gap: 12px; margin: 20px 0 14px; color: var(--muted); font-size: 12px; }
.auth-divider::before, .auth-divider::after { content: ''; flex: 1; height: 1px; background: var(--border); }
.auth-foot { display: flex; flex-direction: column; gap: 10px; }
.auth-foot a { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: var(--label); text-decoration: none; }
.auth-foot a:hover:not(:active) { color: var(--brand-text); }
/* 宽屏：隐藏摘要条，日报卡随 details 的 open 常驻展开 */
@media (min-width: 861px) {
  .auth-report-wrap > summary { display: none; }
}
/* 窄屏：单列，品牌区精简、日报默认折叠、面板卡片化自然滚动 */
@media (max-width: 860px) {
  .auth-stage { display: block; padding: 0 0 24px; }
  .auth-hero { padding: 26px 22px 14px; display: block; }
  .auth-sub { display: none; }
  .auth-headline { font-size: 21px; margin-top: 18px; letter-spacing: -.2px; }
  .auth-report-wrap { margin-top: 18px; max-width: none; }
  .auth-mini { display: flex; }
  .auth-card-back { display: none; }
  .auth-report { padding: 16px; margin-top: 10px; box-shadow: none; }
  .auth-rline { padding: 10px 0; }
  .auth-panel { border-left: 0; border: 1px solid var(--border); border-radius: var(--r-lg); margin: 0 14px 18px; padding: 24px 20px; box-shadow: 0 4px 16px rgba(23, 18, 70, .07); }
}
.msg { padding: 10px 12px; border-radius: 6px; margin-bottom: 12px; font-size: 14px; display: none; }
.msg.err { background: var(--danger-bg); color: var(--danger); display: block; }
.msg.ok { background: var(--ok-bg); color: var(--ok-text); display: block; }
/* 顶部 Toast（showToast 动态挂载）: 布局样式常驻, 语义底色按 is-ok/is-err 走主题变量 */
#appToast {
  position: fixed; top: 14px; left: 50%; transform: translateX(-50%); z-index: 10002; max-width: 92vw;
  padding: 10px 20px; border-radius: 10px; color: #fff; font-size: 14px; line-height: 1.5; text-align: center;
  word-break: break-all; box-shadow: 0 6px 20px rgba(0,0,0,.2); opacity: 0; transition: opacity .25s; pointer-events: none;
}
#appToast.is-ok { background: var(--ok-strong); }
#appToast.is-err { background: var(--danger-strong); }
/* WebDAV 启用开关（switch）：原生 checkbox 隐藏，轨道+圆点纯 CSS 控制 */
.wb-switch { display: inline-flex; align-items: center; gap: 10px; cursor: pointer; user-select: none; }
.wb-switch input { position: absolute; opacity: 0; width: 0; height: 0; }
.wb-switch .wb-switch-track {
  position: relative; width: 42px; height: 24px; flex: 0 0 auto;
  border-radius: 999px; background: var(--check-ring);
  transition: background .18s ease;
}
.wb-switch .wb-switch-track::after {
  content: ''; position: absolute; top: 3px; left: 3px;
  width: 18px; height: 18px; border-radius: 50%; background: #fff;
  box-shadow: 0 1px 3px rgba(0,0,0,.25);
  transition: transform .18s ease;
}
.wb-switch input:checked + .wb-switch-track { background: var(--brand); }
.wb-switch input:checked + .wb-switch-track::after { transform: translateX(18px); }
.wb-switch input:focus-visible + .wb-switch-track { box-shadow: 0 0 0 3px var(--brand-tint); }
.md-body { font-size: 14px; line-height: 1.6; word-break: break-word; }
/* 两张图片左右并排（旧格式，保留兼容已插入内容）：<div class="img-row"> 包两个 <img> */
.img-row { display: flex; gap: 10px; align-items: flex-start; margin: 10px 0; }
.img-row img { flex: 1 1 0; min-width: 0; max-width: 100%; height: auto; border-radius: 8px; }
/* 分栏选择小气泡：工具栏图标下方出现，不走弹窗系统 */
.mde-pop { position: fixed; z-index: 10003; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; box-shadow: 0 10px 30px rgba(20,20,40,.16); padding: 8px; }
.mde-pop__grp { display: flex; align-items: center; gap: 4px; padding: 3px; }
.mde-pop__grp + .mde-pop__grp { border-top: 1px solid var(--border); margin-top: 2px; padding-top: 5px; }
.mde-pop__lb { font-size: 12px; color: var(--muted); width: 56px; flex: none; }
.mde-pop__grp button { border: 1px solid var(--border); background: var(--surface); color: var(--label); font-size: 12px; padding: 4px 10px; border-radius: 6px; cursor: pointer; font-family: inherit; }
.mde-pop__grp button:hover:not(:active) { background: var(--brand-tint); border-color: var(--brand-border); color: var(--brand-strong); }
/* 通用分栏布局：格子内图片/文字/链接任意，格子超出列数自动换到下一排 */
.ly-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin: 10px 0; }
.ly-grid--3 { grid-template-columns: repeat(3, 1fr); }
.ly-grid--4 { grid-template-columns: repeat(4, 1fr); }
.ly-cell { min-width: 0; }
.ly-cell img { max-width: 100%; height: auto; border-radius: 8px; display: block; }
/* 窄屏：3/4 列先降为 2 列（默认 2 列保持，手机也要能并排看图）；
   含文字格子（任一格内无 img）的分栏进一步变单列，纯图片分栏保持并排 */
@media (max-width: 699px) {
  .ly-grid--4 { grid-template-columns: repeat(2, 1fr); }
  .ly-grid--4:has(.ly-cell:not(:has(img))) { grid-template-columns: 1fr; }
}
@media (max-width: 599px) {
  .ly-grid--3 { grid-template-columns: repeat(2, 1fr); }
  .ly-grid:has(.ly-cell:not(:has(img))) { grid-template-columns: 1fr; }
}
.md-body > p { margin: 8px 0; }
.md-body > h3 { margin: 12px 0 6px; font-size: 16px; }
.md-body > h4 { margin: 10px 0 4px; font-size: 14px; }
.md-body > ul, .md-body > ol { margin: 6px 0; padding-left: 22px; }
.md-body li { margin: 3px 0; }
.md-body code { background: var(--code-bg); padding: 1px 5px; border-radius: 4px; font-size: .9em; }
.md-body a { color: var(--brand-text); text-decoration: underline; }
.row { display: flex; gap: 12px; flex-wrap: wrap; }
.row > * { flex: 1; min-width: 140px; }
.muted { color: var(--muted); font-size: 13px; }
/* APP 下载页：标题与编辑钮两端对齐；空状态虚线卡 */
.dl-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.dl-head h2 { margin-bottom: 0; }
.dl-meta { margin-top: 6px; }
.dl-empty { margin-top: 14px; padding: 34px 16px; border: 1.5px dashed var(--border-strong); border-radius: 12px; text-align: center; color: var(--muted); }
.dl-empty .btn { margin-top: 14px; }
.grid-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 14px; }
/* stat: 实色面 + hairline, 数字深墨黑 + tabular-nums; 不可点卡不浮起 */
.stat {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px; padding: 16px; text-align: center;
}
/* 数字统一: 深墨黑, tabular-nums 让千分位数字等宽对齐 */
.stat .num {
  font-size: 28px; font-weight: 700; color: var(--text-strong);
  font-variant-numeric: tabular-nums;
  letter-spacing: -.01em;
}
/* 图标态: SVG 图标居中在浅面圆角方块里, 尺寸/颜色由 accent 规则控制 */
.stat .num.num--icon {
  color: var(--label); font-size: 32px; line-height: 1;
  display: inline-flex; align-items: center; justify-content: center;
  width: 56px; height: 56px; margin: 0 auto 4px; border-radius: 16px;
  background-color: var(--surface-2);
  border: 1px solid var(--border);
  font-variant-numeric: normal;
  transition: background-color .2s ease, box-shadow .2s ease, color .2s ease;
}
.stat .num.num--icon svg { width: 28px; height: 28px; display: block; }
/* 功能入口各自 accent 色: hover 只染图标底/卡片边, 不位移(Operate 型工具克制) */
.stat-nav .stat { transition: box-shadow .2s ease, border-color .2s ease; }
.stat-nav .stat[data-nav="monitor"] .num--icon { color: #3b82f6; }
.stat-nav .stat[data-nav="monitor"]:hover:not(:active) { box-shadow: 0 6px 18px rgba(59,130,246,.14); border-color: rgba(59,130,246,.35); }
.stat-nav .stat[data-nav="monitor"]:hover:not(:active) .num--icon { background-color: rgba(59,130,246,.12); color: #3b82f6; }
.stat-nav .stat[data-nav="fund"] .num--icon { color: var(--brand-text); }
.stat-nav .stat[data-nav="fund"]:hover:not(:active) { box-shadow: 0 6px 18px rgba(168,85,247,.14); border-color: var(--brand-border); }
.stat-nav .stat[data-nav="fund"]:hover:not(:active) .num--icon { background-color: var(--hover-brand); color: var(--brand-text); }
.stat-nav .stat[data-nav="asset"] .num--icon { color: #f97316; }
.stat-nav .stat[data-nav="asset"]:hover:not(:active) { box-shadow: 0 6px 18px rgba(249,115,22,.15); border-color: rgba(249,115,22,.35); }
.stat-nav .stat[data-nav="asset"]:hover:not(:active) .num--icon { background-color: rgba(249,115,22,.12); color: #f97316; }
.stat-nav .stat[data-nav="weight"] .num--icon { color: #10b981; }
.stat-nav .stat[data-nav="weight"]:hover:not(:active) { box-shadow: 0 6px 18px rgba(16,185,129,.14); border-color: rgba(16,185,129,.35); }
.stat-nav .stat[data-nav="weight"]:hover:not(:active) .num--icon { background-color: rgba(16,185,129,.12); color: #10b981; }
.stat-nav .stat[data-nav="todo"] .num--icon { color: #f59e0b; }
.stat-nav .stat[data-nav="todo"]:hover:not(:active) { box-shadow: 0 6px 18px rgba(245,158,11,.15); border-color: rgba(245,158,11,.35); }
.stat-nav .stat[data-nav="todo"]:hover:not(:active) .num--icon { background-color: rgba(245,158,11,.12); color: #d97706; }
.stat-nav .stat[data-nav="admin"] .num--icon { color: #ec4899; }
.stat-nav .stat[data-nav="admin"]:hover:not(:active) { box-shadow: 0 6px 18px rgba(236,72,153,.14); border-color: rgba(236,72,153,.35); }
.stat-nav .stat[data-nav="admin"]:hover:not(:active) .num--icon { background-color: rgba(236,72,153,.12); color: #ec4899; }
.stat-nav .stat[data-nav="download"] .num--icon { color: var(--brand-text); }
.stat-nav .stat[data-nav="download"]:hover:not(:active) { box-shadow: 0 6px 18px rgba(124,58,237,.14); border-color: var(--brand-border); }
.stat-nav .stat[data-nav="download"]:hover:not(:active) .num--icon { background-color: var(--hover-brand); color: var(--brand-text); }
.stat .lbl { font-size: 13px; color: var(--label); margin-top: 4px; }
.asset-title { font-size: 19px; margin-bottom: 6px; }
.asset-small { font-size: 12px; color: var(--muted); font-weight: 400; }
/* 标题年份补充：跟在标题后的淡灰小字「· 2026」，纯文字最轻量、不抢月份主体；空内容不占位 */
.asset-title-year {
  margin-left: 8px;
  font-size: 12px;
  font-weight: 400;
  color: var(--faint);
  white-space: nowrap;
}
.asset-title-year::before { content: '·'; margin-right: 5px; }
.asset-title-year:empty { display: none; }
.asset-title__btn { float: right; margin-top: 2px; }
.asset-desc { margin: 0 0 14px; color: var(--muted); font-size: 13px; }
.asset-summary-stats { grid-template-columns: repeat(4, minmax(0,1fr)); gap: 12px; }
.asset-summary-stats .stat { padding: 13px; border-radius: 14px; background: var(--surface-3); min-width: 0; }
.asset-summary-stats .num { font-size: clamp(20px, 2.6vw, 27px); font-weight: 800; letter-spacing: -.4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.asset-summary-stats .lbl { color: var(--muted); font-size: 12px; margin-top: 3px; }
.asset-stat-sub { font-size: 12px; color: var(--muted); margin-top: 4px; }
.asset-summary-stats #sAssets { color: #f97316; }
.asset-summary-stats #sDebt { color: var(--danger); }
.asset-summary-stats #sNet { color: var(--brand-strong); }
.asset-summary-stats .num.is-up, .asset-status-number.is-up, .asset-metric__value.is-up, .asset-delta.is-up { color: var(--ok-text); }
.asset-summary-stats .num.is-down, .asset-status-number.is-down, .asset-metric__value.is-down, .asset-delta.is-down, .asset-money.is-down, .asset-type-pill__num.is-down { color: var(--danger); }
.asset-summary-stats .num.is-flat, .asset-status-number.is-flat, .asset-metric__value.is-flat, .asset-delta.is-flat { color: var(--muted); }
/* 封存行弱化：只改文字色，不用 opacity（opacity<1 会创建堆叠上下文压住行内下拉菜单，且子菜单被迫半透明）；
   单元格内联颜色（涨跌红绿）与 .btn 自身配色不受影响 */
tr.row-archived td { color: var(--muted); }
/* 表格行内下拉打开时提升整行（同 .card:has(.dropdown-menu.show) 先例） */
tr:has(.dropdown-menu.show) { position: relative; z-index: 60; }
.asset-progress { height: 10px; border-radius: 999px; background: var(--surface-2); overflow: hidden; margin: 10px 0 8px; }
.asset-progress.is-achieved { background: var(--ok-bg); }
.asset-progress__fill { width: 0; height: 100%; border-radius: 999px; background: var(--brand-strong); }
.asset-progress.is-achieved .asset-progress__fill { background: var(--ok); box-shadow: 0 0 16px rgba(52,179,74,.28); }
.asset-goal-metrics { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 12px; }
.asset-metric { display: flex; justify-content: space-between; gap: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--th-border); font-size: 14px; }
.asset-metric:last-child { padding-bottom: 0; border-bottom: 0; }
.asset-metric span { color: var(--muted); min-width: 0; }
.asset-metric b { text-align: right; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.asset-type-pills { display: grid; grid-template-columns: repeat(6, minmax(0,1fr)); gap: 10px; margin-top: 14px; }
.asset-type-pill { border: 1px solid var(--border); background: var(--surface-2); border-radius: 14px; padding: 11px; min-width: 0; }
.asset-type-pill__num { display: block; color: var(--text-strong); font-size: 17px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.asset-type-pill span { display: block; color: var(--muted); font-size: 12px; margin-top: 2px; }
/* 类型合计新版：彩底图标 + 名称/数值 + 右侧占比（demo type-cell） */
.asset-type-cell { display: flex; align-items: center; gap: 11px; background: var(--surface-2); border-radius: var(--r-md); padding: 12px 14px; min-width: 0; }
.asset-type-ic { flex: none; width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center; color: #fff; }
.asset-type-ic svg { display: block; }
.asset-type-ic--sm { display: inline-grid; width: 30px; height: 30px; border-radius: 9px; vertical-align: middle; }
.asset-type-ic--sm svg { width: 14px; height: 14px; }
/* 类型名作为整体容器包住图标+文字：手机 table→flex 卡片时二者不会被 space-between 拆开 */
.asset-w-type__label { display: inline-flex; align-items: center; gap: 7px; vertical-align: middle; }
.asset-type-cell__body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.asset-type-cell__n { font-size: 12.5px; color: var(--muted); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.asset-type-cell__v { font-size: 17px; font-weight: 800; color: var(--text-strong); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.asset-type-cell__v.is-down { color: var(--danger); }
.asset-type-cell__p { flex: none; font-size: 11.5px; color: var(--faint); font-weight: 700; font-variant-numeric: tabular-nums; }
.asset-grid { display: grid; gap: 14px; margin-bottom: 18px; }
.asset-grid--84 { grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr); }
.asset-grid--75 { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); }
.asset-grid > .card { margin-bottom: 0; min-width: 0; }
.asset-notice { border-radius: var(--r-md); padding: 11px 13px; font-size: 13px; color: var(--brand-strong); background: var(--brand-tint); }
.asset-notice.warn { color: var(--warn); background: var(--warn-bg); }
.asset-legend { display: flex; flex-wrap: wrap; gap: 14px; margin-bottom: 8px; color: var(--muted); font-size: 12px; }
.asset-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 5px; }
.asset-chart { display: block; width: 100%; height: 270px; max-height: 270px; }
.asset-status-number { font-size: 32px; font-weight: 850; line-height: 1.2; margin: 10px 0 4px; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.asset-status-text { color: var(--muted); font-size: 13px; }
.asset-metric-list { display: grid; gap: 10px; margin-top: 12px; }
.asset-metric-list .asset-metric:last-child { border-bottom: 0; padding-bottom: 0; }
.asset-composition { display: grid; grid-template-columns: 220px minmax(0,1fr); gap: 20px; align-items: center; }
.asset-donut { width: 210px; height: 210px; border-radius: 50%; margin: auto; position: relative; background: var(--surface-2); }
.asset-donut canvas { position: absolute; inset: 0; width: 100% !important; height: 100% !important; }
.asset-donut__center { position: absolute; inset: 38px; z-index: 1; border-radius: 50%; background: var(--surface); display: grid; place-items: center; text-align: center; color: var(--muted); font-size: 13px; box-shadow: 0 0 0 1px var(--th-border); pointer-events: none; }
.asset-donut__center strong { display: block; color: var(--text-strong); font-size: 15px; margin-top: 2px; }
.asset-legend-list { display: grid; gap: 9px; }
.asset-legend-row { display: grid; grid-template-columns: 12px minmax(0,1fr) auto; gap: 9px; align-items: center; font-size: 13px; }
.asset-legend-row i { width: 10px; height: 10px; border-radius: 50%; }
.asset-legend-row span { min-width: 0; }
.asset-legend-row b { text-align: right; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.asset-table-wrap { overflow-x: auto; border: 1px solid var(--th-border); border-radius: 14px; }
.asset-table { font-size: 13px; }
.asset-table th, .asset-table td { padding: 10px 9px; text-align: right; white-space: nowrap; }
.asset-table th:first-child, .asset-table td:first-child { text-align: left; }
.asset-table th { color: var(--muted); background: var(--th-bg); font-weight: 600; }
.asset-table tr:last-child td { border-bottom: 0; }
.asset-table .asset-table__total td { background: var(--brand-tint); font-weight: 700; color: var(--text-strong); }
.asset-table .btn.sm { margin-right: 4px; }
.asset-table .btn.sm:last-child { margin-right: 0; }
.asset-table td.cell-empty { padding: 30px 12px; text-align: center; }
.btn.asset-btn--secondary { background: var(--brand-tint); color: var(--brand-strong); box-shadow: none; }
.btn.asset-btn--secondary:hover:not(:active) { filter: none; box-shadow: 0 4px 12px rgba(124,58,237,.16); }

/* 钱包表保持标准表格列布局：桌面端各列独立、整列居中，类型列（首列）左对齐（手机端 ≤640 走全站 table→data-label 卡片，本块不生效）*/
@media (min-width: 641px) {
  .asset-table-wrap .asset-table th,
  .asset-table-wrap .asset-table td { text-align: center; }
  .asset-table-wrap .asset-table th:first-child,
  .asset-table-wrap .asset-table td:first-child { text-align: left; }
}
.asset-record-admin { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
@media (max-width: 900px) {
  .asset-grid--84, .asset-grid--75 { grid-template-columns: 1fr; }
}

/* 全局 loading: 双环反向旋转 (珊瑚 + 蓝) + 玻璃遮罩; z-index 高于 modal, 保证 modal 内提交时用户能看到进度 */
#globalLoading { display: none; position: fixed; inset: 0; background: var(--loading-mask); -webkit-backdrop-filter: blur(3px); backdrop-filter: blur(3px); z-index: 10500; align-items: center; justify-content: center; }
/* 启动阶段: display:flex 但 opacity:0, 300ms 后 fade in. 保持非阻塞(不模糊遮罩/不拦截点击), 避免首屏转圈锁死感 */
#globalLoading.boot-visible { opacity: 0; background: transparent; -webkit-backdrop-filter: none; backdrop-filter: none; pointer-events: none; animation: bootLoadingFadeIn .2s ease-out 300ms forwards; }
@keyframes bootLoadingFadeIn { to { opacity: 1; } }
#globalLoading .spinner {
  position: relative; width: 52px; height: 52px; margin: 0 auto;
}
#globalLoading .spinner::before,
#globalLoading .spinner::after {
  content: ''; position: absolute; inset: 0; border-radius: 50%;
  border: 3px solid transparent;
}
#globalLoading .spinner::before {
  border-top-color: #FF7A59; border-right-color: #FF7A59;
  animation: spin 1.1s cubic-bezier(.5,.1,.5,.9) infinite;
}
#globalLoading .spinner::after {
  inset: 8px;
  border-bottom-color: #3B82F6; border-left-color: #3B82F6;
  animation: spinRev .9s cubic-bezier(.5,.1,.5,.9) infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
/* loading 慢请求兜底进度条 (仅 ≥3s 请求显示): 3px 品牌渐变, 从 0% 匀速爬到 90%, 完成时同步消失.
   出现方式: opacity 0→1 fade-in 150ms, 避免"突兀弹出" */
#globalLoading .loading-bar { width: 200px; height: 3px; margin: 14px auto 0; background: rgba(168, 85, 247, .15); border-radius: 2px; overflow: hidden; opacity: 0; transition: opacity .15s ease; }
#globalLoading .loading-bar.show { opacity: 1; }
#globalLoading .loading-bar .lb-fill { width: 0; height: 100%; background: linear-gradient(90deg, #FF7A59, #A855F7, #3B82F6); border-radius: 2px; transition: width .12s linear; }
@keyframes spinRev { to { transform: rotate(-360deg); } }

/* 弹窗 modal */
/* 短内容居中、长内容顶部对齐可滚：靠 .modal-box 的 margin:auto 自适应 */
/* touch-action: pan-y —— body.no-scroll 锁背景滚动时祖先 touch-action:none 会连带禁掉后代滚动容器
   的触摸平移(手机上长弹窗表单会卡死), 在遮罩自身显式放行纵向手势; overscroll-behavior:contain 防止滚到边连锁背景 */
/* 键盘避让: 短弹窗保持垂直居中不动布局, JS(assets.js liftFocused)按当前聚焦框算最小位移
   translateY 上移(带过渡), 键盘贴在当前输入框下面; 弹窗放不进键盘上方可视区时 JS 加 .kb-tall
   切"靠顶+遮罩整体滚动", 卡片保持【自然完整高度不裁切】(不设 max-height), 键盘下方字段滚动可达。 */
.modal-mask { display: none; position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 10000; padding: 40px 16px; overflow-y: auto; touch-action: pan-y; overscroll-behavior: contain; }
.modal-mask.show { display: flex; }
/* 键盘弹出·短弹窗(.kb-on 非 .kb-tall): 布局仍居中, 弹窗整体 translateY 最小位移
   (JS 写 transform: 聚焦框底边送到键盘上沿-GAP, 顶边不低于 40px), 这里只负责平滑过渡 */
.modal-mask.kb-on .modal-box { transition: transform .18s ease; }
/* 键盘弹出·长弹窗(JS 加 .kb-tall): 弹窗【靠顶部】排列(不是居中、不缩放位移); 卡片不设限高、
   保持自然完整高度, 内容超出键盘上方区域时由遮罩(.modal-mask 自身 overflow-y:auto)整体滚动——不裁切字段。
   padding-bottom=键盘高让滚到底时最后一个字段也能停在键盘上沿。
   resize 模式(手机浏览器) inset=0, 100vh 已被系统压缩, 形态两端一致 */
.modal-mask.kb-tall { padding: 0 16px var(--kb-inset, 0px); align-items: flex-start; }
.modal-mask.kb-tall .modal-box { margin: 40px auto 0; }
/* 全局滚动锁: body.no-scroll 由 JS 在打开弹窗(modal / mp-menu)时加, 关闭时移除.
   position:fixed + width:100% 兼容 iOS Safari, 单纯 overflow:hidden 在 iOS 上仍能滑动.
   同时锁 <html> 的 overflow, 阻止 Android Chrome / 微信 X5 在 body:fixed 时仍能滚动根滚动容器的行为.
   :has() + JS 加 .no-scroll 双重覆盖, 兼容不支持 :has() 的老内核 (如部分微信 X5).
   注意: 此处【不能】加 touch-action:none —— 祖先的 touch-action 会连带禁掉后代滚动容器(弹窗/全屏区)
   的触摸平移, 手机上长表单弹窗反而卡死无法滚动; 需要放行的滚动容器自行声明 pan-y(.modal-mask/.todo-fs-main) */
html:has(body.no-scroll), html.no-scroll { overflow: hidden; height: 100%; }
body.no-scroll { overflow: hidden; position: fixed; width: 100%; overscroll-behavior: none; }
/* 启动阶段不再锁死页面滚动，避免首屏加载产生阻塞感 */
html:has(body.booting) { overflow: auto; }
body.booting { overflow: auto; }
/* 遮罩自身也要阻止触摸手势: 兜底覆盖 body.no-scroll 未生效的手机浏览器 (如某些微信内核) */
#globalLoading { touch-action: none; overscroll-behavior: contain; }
.modal-box { background: var(--surface); border-radius: 10px; width: 100%; max-width: 440px; margin: auto; box-shadow: 0 10px 40px rgba(0,0,0,.2); animation: modalIn .2s ease; }
/* 大弹窗：分析面板（热力图 + 曲线） */
.modal-mask--lg .modal-box { max-width: 720px; }
.modal-head { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--border); font-size: 16px; font-weight: 600; }
#modalClose { padding: 0; border: 0; background: transparent; font-family: inherit; cursor: pointer; font-size: 24px; line-height: 1; color: var(--muted); }
#modalClose:hover:not(:active) { color: var(--text); }
.modal-body { padding: 20px; }
@keyframes modalIn { from { transform: translateY(-12px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }

/* ============ 现代化日期选择器(自动接管 input[type=date]) ============ */
.dp-mask {
  position: fixed; inset: 0; z-index: 10025; pointer-events: none;
}
.dp-pop {
  display: none; position: fixed; z-index: 10026; width: 312px; max-width: calc(100vw - 16px);
  pointer-events: auto;
  background: var(--surface); border: 1px solid var(--border); border-radius: 16px;
  box-shadow: 0 14px 44px rgba(20,20,40,.22); padding: 12px;
  animation: modalIn .16s ease;
}
.dp-handle {
  display: none; width: 36px; height: 4px; border-radius: 999px;
  background: var(--border-strong); margin: 2px auto 10px;
}
.dp-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 2px 2px 9px; margin-bottom: 8px; border-bottom: 1px solid var(--th-border);
}
.dp-head__val {
  font-size: 13.5px; font-weight: 600; color: var(--text);
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.dp-head__val.is-empty { color: var(--muted); font-weight: 500; }
.dp-head__acts { display: flex; align-items: center; gap: 6px; flex: none; }
.dp-clear {
  border: none; background: var(--surface-2); color: var(--muted); border-radius: 999px;
  padding: 4px 10px; font-size: 12px; font-weight: 500; font-family: inherit; cursor: pointer;
}
.dp-clear:hover:not(:active) { background: var(--hover-bg); color: var(--text); }
.dp-clear:active { transform: scale(.95); }
.dp-x {
  display: none; border: none; background: var(--surface-2); color: var(--muted);
  width: 28px; height: 28px; border-radius: 50%; padding: 0; cursor: pointer;
  align-items: center; justify-content: center; font-size: 18px; line-height: 1; font-family: inherit;
}
.dp-x:active { transform: scale(.92); }
.dp-quick { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 10px; }
.dp-chip {
  border: 1px solid var(--border-strong); background: var(--surface-2); border-radius: 10px;
  padding: 6px 2px 5px; cursor: pointer; display: flex; flex-direction: column; align-items: center;
  gap: 2px; line-height: 1.25; transition: background .12s, border-color .12s, transform .1s;
}
.dp-chip span { font-size: 12.5px; font-weight: 600; color: var(--text); }
.dp-chip small { font-size: 10.5px; color: var(--muted-2); }
.dp-chip:hover:not(:active):not(.dis) { border-color: var(--brand-border); background: var(--hover-brand); }
.dp-chip:active:not(.dis) { transform: scale(.96); }
.dp-chip.active { background: var(--brand-strong); border-color: var(--brand-strong); }
.dp-chip.active span, .dp-chip.active small { color: #fff; }
.dp-chip.active:hover:not(:active) { background: var(--brand-strong); border-color: var(--brand-strong); filter: brightness(1.08); }
.dp-chip.dis, .dp-cell.dis { opacity: .35; cursor: default; }
.dp-nav { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin: 2px 0 6px; }
.dp-nav__mid { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.dp-ym { font-size: 14px; font-weight: 700; color: var(--text); }
.dp-today-now {
  border: 1px solid var(--brand-border); background: var(--brand-tint); color: var(--brand-strong);
  border-radius: 999px; padding: 2px 8px; font-size: 11.5px; font-weight: 600;
  font-family: inherit; cursor: pointer; white-space: nowrap;
}
.dp-today-now:active { transform: scale(.95); }
.dp-navb {
  border: none; background: var(--surface-2); border-radius: 8px; width: 30px; height: 28px;
  font-size: 17px; line-height: 1; cursor: pointer; color: var(--link-dim);
  display: inline-flex; align-items: center; justify-content: center;
}
.dp-navb:hover:not(:active) { background: var(--hover-bg); }
.dp-navb:active { transform: scale(.93); }
.dp-wd, .dp-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; touch-action: pan-y; }
.dp-wd span { text-align: center; font-size: 11px; color: var(--muted-2); padding: 3px 0; }
.dp-cell {
  border: none; background: none; border-radius: 10px; height: 34px; font-size: 13px;
  cursor: pointer; color: var(--text); display: flex; align-items: center; justify-content: center;
  transition: background .12s, transform .1s;
}
.dp-cell:hover:not(:active):not(.mute):not(.dis) { background: var(--hover-brand); }
.dp-cell:active:not(.mute):not(.dis) { transform: scale(.92); }
.dp-cell.is-wknd:not(.sel):not(.today):not(.mute) { color: var(--muted); }
.dp-cell.mute { color: var(--faint); cursor: default; }
.dp-cell.today { box-shadow: inset 0 0 0 1.5px var(--brand); color: var(--brand-text); font-weight: 700; }
.dp-cell.sel { background: var(--brand-strong); color: #fff; font-weight: 700; }
.dp-cell.sel.today { box-shadow: none; }
.dp-cell.sel:hover:not(:active) { background: var(--brand-strong); filter: brightness(1.08); }
/* 月/年快选视图: 4 列网格; 标题可点(进下一级) */
.dp-grid--mon { grid-template-columns: repeat(4, 1fr); gap: 6px; }
.dp-cell--mon { height: 40px; font-weight: 600; }
.dp-ym { cursor: pointer; padding: 2px 10px; border-radius: 6px; }
.dp-ym[data-goto]:hover:not(:active) { background: var(--hover-brand); color: var(--brand-text); }
input[type="date"], input[type="month"] { cursor: pointer; }
@media (max-width: 767px) {
  .dp-mask {
    pointer-events: auto; background: rgba(0,0,0,.38); backdrop-filter: blur(2px);
    display: flex; align-items: flex-end; justify-content: center; padding: 0;
    animation: tdpFade .28s ease;
  }
  .dp-mask.dp-closing { animation: tdpFadeOut .26s ease; }
  .dp-mask.dp-closing .dp-pop { animation: tdpSheetOut .26s cubic-bezier(.4,0,1,1); }
  .dp-pop {
    position: static !important; left: auto !important; top: auto !important;
    width: 100%; max-width: 100%; border: none; border-radius: 20px 20px 0 0;
    box-shadow: 0 -10px 36px rgba(0,0,0,.22);
    padding: 8px 16px calc(16px + env(safe-area-inset-bottom));
    animation: tdpSheetUp .34s cubic-bezier(.16,1,.3,1);
  }
  .dp-handle { display: block; }
  .dp-x { display: inline-flex; }
  .dp-navb { width: 34px; height: 34px; border-radius: 10px; }
  .dp-cell { height: 42px; font-size: 15px; border-radius: 12px; }
  .dp-cell--mon { height: 46px; }
}

/* 操作下拉菜单 */
.dropdown { position: relative; display: inline-block; }
.dropdown-menu { display: none; position: absolute; right: 0; top: 100%; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,.12); min-width: 120px; z-index: 50; overflow: hidden; }
.dropdown-menu.show { display: block; }
/* 底部空间不足时 JS 加此修饰向上展开（避开视口底沿与手机 fixed 底栏） */
.dropdown-menu.dropdown-menu--up { top: auto; bottom: 100%; margin-bottom: 4px; }
.dropdown-menu button { display: block; width: 100%; text-align: left; padding: 9px 14px; border: none; background: none; font-size: 14px; cursor: pointer; color: var(--text); }
.dropdown-menu button:hover:not(:active) { background: var(--hover-brand); }
.dropdown-menu button.danger { color: var(--danger); }
/* 投资策略: 悬浮按钮 + 可拖拽/可缩放悬浮框 */
.strat-fab {
  position: fixed; right: 24px; bottom: 24px; z-index: 998;
  width: 52px; height: 52px; border-radius: 50%; border: none;
  background: var(--brand-strong); color: #fff;
  font-size: 24px; cursor: pointer; box-shadow: 0 6px 18px rgba(20,20,40,.22);
  transition: transform .15s ease, box-shadow .15s ease;
  touch-action: none;
}
.strat-fab:hover:not(:active) { transform: translateY(-2px); box-shadow: 0 10px 22px rgba(20,20,40,.28); }
/* 圆钮内 SVG 图标: 覆盖 ICO 常量的 14px/右外边距, 居中且尺寸对齐原 emoji */
.strat-fab svg { width: 24px; height: 24px; margin: 0; vertical-align: middle; }
/* 桌面: 面板本身 resize: both, 右下角可拖拉调尺寸; 位置由 JS 拖动标题栏改 left/top */
.strat-panel {
  position: fixed; right: 24px; bottom: 88px; z-index: 999;
  width: 380px; height: 460px;
  min-width: 280px; min-height: 240px;
  max-width: calc(100vw - 16px); max-height: calc(100vh - 16px);
  background: var(--surface); border-radius: 12px; box-shadow: 0 12px 40px rgba(0,0,0,.18);
  display: flex; flex-direction: column; overflow: hidden;
  border: 1px solid var(--border);
  resize: both;
}
.strat-head {
  padding: 10px 14px; background: var(--brand-strong);
  color: #fff; cursor: move; user-select: none; flex-shrink: 0;
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  touch-action: none;
}
.strat-title { font-size: 14px; font-weight: 600; white-space: nowrap; }
.strat-actions { display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; }
.strat-actions .btn.sm { padding: 4px 10px; font-size: 12px; }
.strat-close { cursor: pointer; font-size: 20px; line-height: 1; padding: 0 4px; }
.strat-close:hover:not(:active) { opacity: .75; }
/* body 撑满剩余空间, 内部滚动 */
.strat-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 14px 16px; display: flex; flex-direction: column; }
.strat-view { font-size: 14px; line-height: 1.7; color: var(--text); word-break: break-word; }
.strat-view h1, .strat-view h2, .strat-view h3 { margin: 10px 0 6px; font-weight: 600; }
.strat-view h1 { font-size: 18px; }
.strat-view h2 { font-size: 16px; }
.strat-view h3 { font-size: 15px; }
.strat-view p { margin: 6px 0; }
.strat-view ul, .strat-view ol { margin: 6px 0; padding-left: 22px; }
.strat-view li { margin: 3px 0; }
.strat-view code { background: var(--surface-2); padding: 1px 5px; border-radius: 4px; font-size: 13px; }
.strat-view pre { background: var(--surface-2); padding: 10px; border-radius: 6px; overflow-x: auto; margin: 8px 0; }
.strat-view pre code { background: none; padding: 0; }
.strat-view blockquote { border-left: 3px solid var(--border-strong); padding-left: 10px; color: var(--label); margin: 6px 0; }
.strat-view a { color: var(--brand-text); text-decoration: none; }
.strat-view a:hover:not(:active) { text-decoration: underline; }
.strat-view hr { border: none; border-top: 1px solid var(--border); margin: 10px 0; }
.strat-view strong { font-weight: 600; }
/* editor: 面板尺寸变时撑满剩余; 关掉 textarea 自身 resize, 由面板整体 resize 控制 */
.strat-editor {
  width: 100%; flex: 1 1 auto; min-height: 160px; padding: 10px 12px;
  border: 1px solid var(--border-strong); border-radius: 8px; resize: none;
  font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 13px; line-height: 1.6;
}
/* 手机: 贴底大浮层, 禁 resize/位置拖动, 高度稳定 */
@media (max-width: 640px) {
  .strat-panel {
    left: 8px !important; right: 8px !important;
    top: auto !important; bottom: calc(8px + var(--kb-inset, 0px)) !important;
    width: auto !important; height: 75vh !important;
    /* 键盘弹起(--kb-inset): 面板随底边上抬, max-height 同步压缩, 标题栏不飞出屏顶 */
    max-height: calc(100vh - 16px - var(--kb-inset, 0px)); min-width: 0; min-height: 0;
    resize: none; border-radius: 14px;
  }
  .strat-head { cursor: default; padding: 12px 14px; }
  .strat-title { font-size: 15px; }
  .strat-actions .btn.sm { padding: 6px 12px; font-size: 13px; }
  .strat-close { font-size: 24px; padding: 0 6px; }
  .strat-body { padding: 12px 14px; }
  .strat-fab { right: 16px; bottom: 16px; width: 48px; height: 48px; font-size: 22px; }
  /* 浏览器(有底部 Tab)抬到 Tab 之上; App 壳无 .m-tabbar 保持 16px 原位 */
  body:has(.m-tabbar) .strat-fab { bottom: calc(78px + env(safe-area-inset-bottom, 0px)); }
  body:has(.m-tabbar) .strat-panel {
    bottom: calc(78px + var(--kb-inset, 0px)) !important;
    max-height: calc(100vh - 92px - var(--kb-inset, 0px));
  }
  #stratSetup { right: 12px !important; left: 12px !important; bottom: 16px !important; width: auto; }
  /* 浏览器(有底部 Tab)与 .strat-fab/.strat-panel 同口径抬到 Tab 之上, 避免 CTA 被遮挡; App 壳保持 16px */
  body:has(.m-tabbar) #stratSetup { bottom: calc(78px + env(safe-area-inset-bottom, 0px)) !important; }
}

/* ============ 基金建仓：按份额 / 按金额 分段切换（仅新建弹窗） ============ */
.fund-mode-seg {
  display: flex; gap: 4px; padding: 3px; margin: 0 0 12px;
  background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px;
}
.fund-mode-btn {
  flex: 1; min-width: 0; padding: 7px 8px; border: none; border-radius: 8px;
  background: transparent; color: var(--muted);
  font-size: 13px; font-weight: 600; font-family: inherit; cursor: pointer;
  transition: background .15s ease, color .15s ease, box-shadow .15s ease;
}
.fund-mode-btn:hover:not(:active) { color: var(--text); }
.fund-mode-btn.is-on {
  background: var(--surface); color: var(--brand-text);
  box-shadow: 0 1px 2px rgba(15,23,42,.12), 0 1px 3px rgba(15,23,42,.08);
}
/* 面板切换：display 切换会重播一次淡入+短横移动画 */
.fund-mode-pane { display: none; }
.fund-mode-pane.is-on { display: block; animation: fundPaneIn .18s ease; }
@keyframes fundPaneIn { from { opacity: 0; transform: translateX(10px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .fund-mode-pane.is-on { animation: none; } }

/* 设置→共享：免密链接卡（完整链接为主，裸 report_token 折进「高级」） */
.share-link-card { margin-bottom: 10px; padding: 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); }
.share-link-card__name { font-weight: 600; font-size: 14px; }
.share-link-card__desc { font-size: 12px; margin: 2px 0 8px; }
.share-link-card__row { display: flex; gap: 8px; align-items: center; }
.share-link-card__row input { flex: 1; min-width: 0; margin: 0; font-size: 12px; }
.share-link-card__row .btn { flex: none; }
.share-link-card__adv { margin-top: 8px; }
.share-link-card__adv summary { font-size: 12px; color: var(--muted); cursor: pointer; user-select: none; }

.multi-pick { position: relative; display: inline-block; width: 100%; }
/* 已选值显示按钮: 允许多行, 长文本自动换行 */
.mp-btn {
  width: 100%; text-align: left; padding: 8px 12px;
  border: 1px solid var(--border-strong); border-radius: 8px; background: var(--surface);
  font-size: 14px; cursor: pointer; color: var(--text); min-height: 38px;
  white-space: normal; word-break: break-all; line-height: 1.5;
}
.mp-menu { display: none; position: absolute; left: 0; top: 100%; margin-top: 4px; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,.12); z-index: 60; padding: 6px; max-height: 240px; overflow-y: auto; display: none; }
.mp-menu.show { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; min-width: 220px; }
.mp-item { display: flex; align-items: center; gap: 4px; padding: 5px 8px; font-size: 13px; cursor: pointer; border-radius: 6px; white-space: nowrap; }
.mp-item:hover:not(:active) { background: var(--hover-brand); }
.mp-item input { width: auto; margin: 0; }
/* "完成"按钮: 仅窄屏可见, 桌面下拉隐藏 */
.mp-done { display: none; }

/* ============ 待办树（signature） ============ */
/* 层级缩进靠 --depth 变量驱动；每个节点一行，左侧优先级色带 + 圆形勾选框 */
.todo-tree { margin-top: 4px; }
.todo-empty { text-align: center; color: var(--muted); padding: 40px 12px; font-size: 14px; }
.todo-node { position: relative; }
.todo-row {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 12px; margin: 4px 0;
  background: var(--surface); border: 1px solid var(--border); border-radius: 10px;
  margin-left: calc(var(--depth, 0) * 26px);
  transition: box-shadow .18s, border-color .18s, transform .18s;
  /* 长按整行拖拽: 禁止长按弹出系统菜单/文字选择放大镜(行内无输入控件, 不影响使用) */
  -webkit-touch-callout: none; user-select: none; -webkit-user-select: none;
}
.todo-row:hover:not(:active) { box-shadow: 0 3px 14px rgba(168,85,247,.10); border-color: var(--brand-border); transform: translateX(1px); }
/* 优先级：标题前一枚小圆点（克制点缀，不占左色带）。红=高 琥珀=中 灰=低 */
.todo-dot { flex-shrink: 0; width: 9px; height: 9px; border-radius: 50%; background: #b4bccb; }
.todo-dot.pri-2 { background: #e5484d; }
.todo-dot.pri-1 { background: #e8a317; }
.todo-dot.pri-0 { background: #b4bccb; }
/* 层级连接线：非顶层节点左侧竖向引导线。
   伪元素挂 .todo-node 而非 .todo-row：行 hover(translateX)/拖拽(scale)的 transform 会让
   绝对定位伪元素改以行为包含块，整根线向右错位钻进任务行；挂节点后定位恒定相对节点，
   定位值沿用原口径（行 static 时包含块即节点），手风琴/速览/根卡按既有口径排除 */
.todo-node[data-depth]:not([data-depth="0"]):not(.todo-acc):not(.flat-group):not(.todo-bandcard)::before {
  content: ''; position: absolute; left: calc(var(--depth, 0) * 26px - 13px); top: -4px; bottom: 50%;
  border-left: 1.5px solid var(--border); border-bottom: 1.5px solid var(--border);
  width: 12px; border-bottom-left-radius: 8px;
}
/* 圆形勾选框: 视觉 22px, ::before 透明热区扩到约 44px(手机最高频操作防误触);
   伪元素事件 target 仍是 button, assets.js 行点击/长按的 closest('.todo-check') 守卫自洽,
   故不可加 pointer-events:none */
.todo-check {
  flex-shrink: 0; width: 22px; height: 22px; border-radius: 50%;
  border: 2px solid var(--check-ring); background: var(--surface); cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; position: relative;
  transition: background .18s, border-color .18s; padding: 0;
}
.todo-check::before {
  content: ''; position: absolute; top: 50%; left: 50%;
  width: 44px; height: 44px; transform: translate(-50%, -50%);
}
.todo-check:hover:not(:active) { border-color: var(--brand-text); }
.todo-check::after { content: '✓'; color: #fff; font-size: 13px; font-weight: 700; opacity: 0; transform: scale(.4); transition: .18s; }
.todo-check.done { background: linear-gradient(135deg, #52c41a, #34b34a); border-color: #34b34a; }
.todo-check.done::after { opacity: 1; transform: scale(1); }
/* 折叠三角 */
.todo-caret {
  flex-shrink: 0; width: 16px; height: 16px; cursor: pointer; color: var(--faint);
  display: inline-flex; align-items: center; justify-content: center; font-size: 11px;
  transition: transform .18s, color .18s; user-select: none;
}
.todo-caret:hover:not(:active) { color: var(--brand-text); }
.todo-caret.collapsed { transform: rotate(-90deg); }
.todo-caret.leaf { visibility: hidden; }
/* 完整树根主任务: 折叠钮在右侧操作区, chevron 随状态旋转(与左侧三角同视觉语言) */
.todo-fold svg { transition: transform .2s cubic-bezier(.4,0,.2,1); }
.todo-fold.is-collapsed svg { transform: rotate(-90deg); }
/* 标题与元信息 */
.todo-main { flex: 1; min-width: 0; }
.todo-title { font-size: 14px; color: var(--text); word-break: break-word; transition: color .2s; }
.todo-row.is-done .todo-title { color: var(--faint); text-decoration: line-through; }
.todo-meta { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 3px; }
/* 按截止日分组（容器 .todo-due-groups）：完整树/速览的标签内联到标题后，不另占一行。
   标题与 meta 横向排列、不换行；chip 过多横向裁掉，行高紧凑。仅分组模式生效。 */
/* 标题不省略、可自动换行；chip 作为内联项跟在标题后（允许随标题一起换行），不另占独立 meta 行 */
.todo-due-groups .todo-main { display:flex; align-items:flex-start; gap:8px; min-width:0; flex-wrap:wrap; }
.todo-due-groups .todo-title { flex:1 1 auto; min-width:0; }
.todo-due-groups .todo-meta { flex:0 0 auto; flex-wrap:nowrap; margin-top:2px; }
.todo-due-groups .tl-item__main { display:flex; align-items:flex-start; gap:8px; min-width:0; flex-wrap:wrap; }
.todo-due-groups .tl-item__title { flex:1 1 auto; min-width:0; }
.todo-due-groups .tl-item__meta { flex:0 0 auto; flex-wrap:nowrap; margin-top:2px; }
.todo-chip { font-size: 12px; padding: 1px 8px; border-radius: 999px; line-height: 1.6; }
.todo-chip.cat { background: var(--hover-brand); color: var(--brand-text); }
.todo-chip.due { background: var(--surface-2); color: var(--link-dim); }
.todo-chip.due svg { width: 12px; height: 12px; }
.todo-chip.due.overdue { background: var(--danger-bg); color: var(--danger); font-weight: 600; }
.todo-chip.due.today { background: var(--brand-strong); color: #fff; font-weight: 700; }
/* "今天"统一浅紫语言(柔和但保留今日特殊感): 面包屑主任务日期 / 眼睛详情弹窗 /
   完整树与详情子树(根行+子任务行) */
.todo-crumb .todo-chip.due.today,
.td-sub .todo-chip.due.today,
.todo-tree .todo-chip.due.today,
.td-chip.td-chip--today { background: var(--brand-tint); color: var(--brand-strong); font-weight: 600; }
/* 完整树(非详情视图)根行"今天"保持深紫实色白字, 与卡片视图根卡一致; 子任务行仍为浅紫 */
body:not(.todo-detail) .todo-tree .todo-row.is-root .todo-chip.due.today {
  background: var(--brand-strong); color: #fff; font-weight: 700;
}
/* 弹窗顶部日期 chip 本体是描边中性样式, 浅紫态换品牌浅紫边 */
.td-chip.td-chip--today { border-color: var(--brand-border); }
/* 暗色下根级深紫在浅紫底上对比不足, 换用主题亮紫(dark 未定义 --brand-strong, 会回退根值) */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .todo-crumb .todo-chip.due.today,
  :root:not([data-theme="light"]) .td-sub .todo-chip.due.today,
  :root:not([data-theme="light"]) .todo-tree .todo-chip.due.today,
  :root:not([data-theme="light"]) .td-chip.td-chip--today { color: var(--brand-text); }
}
[data-theme="dark"] .todo-crumb .todo-chip.due.today,
[data-theme="dark"] .td-sub .todo-chip.due.today,
[data-theme="dark"] .todo-tree .todo-chip.due.today,
[data-theme="dark"] .td-chip.td-chip--today { color: var(--brand-text); }
.todo-crumb .todo-chip { flex: none; }
.todo-crumb .todo-cat-chip { flex: none; }
.todo-chip.due.soon { background: var(--warn-bg); color: var(--warn); font-weight: 600; }
.todo-chip.due.future { background: var(--surface-2); color: var(--link-dim); }
.todo-chip.due .due-days { opacity: .72; font-weight: 500; }
/* 闹钟标签: 中性灰胶囊, 配色同源 due.future(语义不同于日期, 不挂 due 类) */
.todo-chip.alarm { background: var(--surface-2); color: var(--link-dim); }
.todo-chip.alarm svg { width: 12px; height: 12px; }
/* child_due「子任务各自设置截止日期」模式标识 —— 鼠尾草绿低唤醒语言(浅底深字细边, 无渐变白字块):
   主任务(根)=浅绿底贴(卡片右上角贴/树行尾贴/面包屑/详情信息行); 中间层子分组=透明底描边胶囊 */
.todo-cd-ribbon {
  position: absolute; top: 0; right: 0; display: inline-flex; align-items: center; gap: 3px;
  background: var(--cd-bg); color: var(--cd-fg);
  border-left: 1px solid var(--cd-border); border-bottom: 1px solid var(--cd-border);
  font-size: 10.5px; font-weight: 600;
  padding: 3px 9px 4px 10px; border-bottom-left-radius: 10px;
}
.todo-cd-ribbon svg { width: 11px; height: 11px; display: block; }
/* 标识紧贴 3px 顶带(色带现为 border-top, ribbon 在 padding box 内不遮盖它) */
.todo-card .todo-cd-ribbon { top: 0; }
/* 角贴避让标题, 防长标题钻到角贴下 */
.todo-card.cd-on .todo-card__head { padding-right: 88px; }
/* 根行尾/面包屑/详情行内贴 */
.todo-cd-tag {
  flex: none; align-self: center; display: inline-flex; align-items: center; gap: 3px;
  background: var(--cd-bg); color: var(--cd-fg); border: 1px solid var(--cd-border);
  font-size: 10.5px; font-weight: 600;
  padding: 1px 7px; border-radius: 6px; line-height: 1.6;
}
.todo-cd-tag svg { width: 10px; height: 10px; display: block; }
/* 中间层子分组: 透明底描边胶囊(比根贴再弱一级), 置于该行 meta 最前 */
.todo-chip.cd-sub {
  display: inline-flex; align-items: center; gap: 3px;
  background: transparent; color: var(--cd-fg); border: 1px solid var(--cd-border); font-weight: 600;
}
.todo-chip.cd-sub svg { width: 11px; height: 11px; display: block; }
/* 行内操作按钮：默认略淡，hover 行时显现；SVG 图标走 currentColor, 移动端常显 */
.todo-ops { display: flex; gap: 2px; opacity: .7; transition: opacity .18s; flex-shrink: 0; }
.todo-row:hover:not(:active) .todo-ops { opacity: 1; }
.todo-op { border: none; background: none; cursor: pointer; font-size: 15px; padding: 5px 6px; border-radius: 6px; line-height: 1; color: var(--link-dim); display: inline-flex; align-items: center; justify-content: center; }
.todo-op:hover:not(:active) { background: var(--hover-bg); color: var(--brand-text); }
.todo-op.danger { color: var(--danger); }
.todo-op.danger:hover:not(:active) { background: var(--danger-bg); color: var(--danger); }
.todo-op svg { width: 16px; height: 16px; display: block; pointer-events: none; }
/* 拖拽手柄：按住即可拖动排序；touch-action:none 抑制移动端触摸滚动争抢 */
.todo-drag { cursor: grab; color: var(--faint); touch-action: none; }
.todo-drag:active { cursor: grabbing; }
.todo-children.collapsed { display: none; }
/* 顶层任务栏：作为分组头。浅灰底 + 左侧品牌蓝分组条表"这是一组"，与优先级圆点分属不同通道 */
.todo-row.is-root { background: var(--surface-2); border-color: var(--border); border-left: 4px solid var(--brand); padding-left: 12px; }
.todo-row.is-root .todo-title { font-weight: 700; font-size: 15px; }
.todo-count { font-size: 12px; color: var(--muted-2); margin-left: 6px; }
/* ============ 手风琴视图（accordion：Things 风留白行，无行间分隔线，悬停浮现操作组） ============ */
.todo-acc__row {
  position: relative; display: flex; align-items: center; gap: 9px;
  padding: 7px 10px; border-radius: 9px; border-bottom: 1px solid var(--th-border);
  transition: background .13s;
}
.todo-acc__row:hover:not(:active) { background: var(--hover-bg); }
.todo-acc__caret {
  flex: none; width: 18px; height: 20px; padding: 0; border: 0; background: transparent;
  color: var(--faint); cursor: pointer; border-radius: 5px;
  display: inline-flex; align-items: center; justify-content: center;
  position: relative; transition: color .15s, background .13s;
}
/* 视觉 18×20 不变，::before 隐形热区扩到 32px（WCAG 2.5.8）；leaf 占位态无点击事件，热区无害 */
.todo-acc__caret::before { content: ''; position: absolute; top: 50%; left: 50%; width: 32px; height: 32px; transform: translate(-50%, -50%); }
.todo-acc__caret svg { width: 12px; height: 12px; display: block; transition: transform .2s cubic-bezier(.4,0,.2,1); }
.todo-acc__caret:hover:not(:active) { color: var(--brand-text); background: var(--brand-tint); }
.todo-acc__caret.leaf { cursor: default; font-size: 10px; }
.todo-acc__caret.leaf:hover:not(:active) { color: var(--faint); background: transparent; }
/* 状态圆点编码优先级（同 .todo-dot 配色） */
.todo-acc__dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--brand); }
.todo-acc__dot.pri-2 { background: #e5484d; }
.todo-acc__dot.pri-1 { background: #e8a317; }
.todo-acc__dot.pri-0 { background: #b4bccb; }
.todo-acc__name {
  flex: 1; min-width: 0; font-size: 14px; font-weight: 600; color: var(--text-strong);
  word-break: break-word; cursor: pointer;
}
.todo-acc__name:hover:not(:active) { color: var(--brand-text); }
/* 顶层主任务：更大更粗 + 圆点略大，与中间层分组行区分（中间层=14px/600） */
.todo-acc__row--root { padding-top: 9px; padding-bottom: 8px; }
.todo-acc__row--root .todo-acc__name { font-size: 15px; font-weight: 700; }
.todo-acc__row--root .todo-acc__dot { width: 9px; height: 9px; }
/* 「各自截止」标识小图标（child_due） */
.todo-acc__cdmark {
  flex: none; width: 16px; height: 16px; color: var(--muted-2);
  display: inline-flex; align-items: center; justify-content: center;
}
.todo-acc__cdmark svg { width: 15px; height: 15px; display: block; }
.todo-acc__cdmark:hover:not(:active) { color: var(--brand-text); }
.todo-acc__date { flex: none; font-size: 11.5px; color: var(--muted-2); font-variant-numeric: tabular-nums; }
.todo-acc__date.od { color: var(--danger); font-weight: 600; }
.todo-bandcard > .todo-acc__kids { padding-left: 12px; }
/* 叶子行：标题自然换行 */
.todo-acc__leafrow {
  display: flex; align-items: flex-start; gap: 9px; padding: 6px 10px;
  border-radius: 9px; border-bottom: 1px solid var(--th-border); transition: background .13s;
}
.todo-acc__leafrow:hover:not(:active) { background: var(--hover-bg); }
.todo-acc__leafrow .todo-check { margin-top: 1px; }
.todo-acc__leafname {
  flex: 1; min-width: 0; font-size: 13.5px; color: var(--text);
  word-break: break-word; cursor: pointer; align-self: center;
}
.todo-acc__leafname:hover:not(:active) { color: var(--brand-text); }
.todo-acc__leafrow.done .todo-acc__leafname { color: var(--muted); text-decoration: line-through; }
.todo-acc__leafrow .todo-chip.due { align-self: center; }
.todo-acc__leafrow .todo-chip.alarm { align-self: center; }
.todo-acc__leafrow .todo-acc__dot { align-self: center; }
/* 桌面：操作组绝对定位贴右（不占流，标题空间最大化），平时透明，悬停行才浮现 */
@media (min-width: 641px) {
  .todo-acc .todo-ops {
    position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
    background: var(--surface); padding: 2px; border-radius: 9px;
    box-shadow: 0 2px 12px rgba(16,24,40,.10);
  }
}
.todo-acc .todo-ops { opacity: 0; }
.todo-acc__leafrow .todo-ops { align-self: center; }
.todo-acc__row:hover:not(:active) .todo-ops,
.todo-acc__leafrow:hover:not(:active) .todo-ops { opacity: 1; }
/* 桌面悬停：右侧日期让位淡出，避免与浮起的操作组重叠（手机日期保留）。
   必须同时 pointer-events:none——opacity:0 会让 chip 形成层叠上下文、按 DOM 序压在
   绝对定位的 .todo-ops 之上，透明却劫持点击，导致点眼睛/分享/删除落到整行误进详情。 */
@media (min-width: 641px) {
  .todo-acc__row:hover:not(:active) .todo-chip.due,
  .todo-acc__leafrow:hover:not(:active) .todo-chip.due,
  .todo-acc__row:hover:not(:active) .todo-chip.alarm,
  .todo-acc__leafrow:hover:not(:active) .todo-chip.alarm { opacity: 0; pointer-events: none; }
}
/* 拖拽浮起（对齐老树 .todo-node.dragging > .todo-row） */
.todo-node.dragging > .todo-acc__row,
.todo-node.dragging > .todo-acc__leafrow {
  border-radius: 10px; border-bottom-color: transparent;
  box-shadow: 0 22px 44px rgba(31,35,41,.26), 0 8px 18px rgba(168,85,247,.26), 0 0 0 2px rgba(168,85,247,.28);
}
/* 折叠态：箭头旋转 + 子树隐藏 */
.todo-acc__caret.is-collapsed svg { transform: rotate(-90deg); }
.todo-acc__kids.collapsed { display: none; }
/* 手机「⋯」弹层打开时抬层（行 class 由 todoOpMenuToggle 添加） */
.todo-node:has(> .todo-acc__row.op-menu-open),
.todo-node:has(> .todo-acc__leafrow.op-menu-open) { position: relative; z-index: 200; }
.todo-acc__row.op-menu-open, .todo-acc__leafrow.op-menu-open { z-index: 210; }
@media (max-width: 640px) {
  .todo-acc__kids { padding-left: 14px; }
  /* 手机：操作组只留「⋯」，与老树 .todo-tree 同口径 */
  body .todo-acc .todo-ops { opacity: 1; gap: 0; }
  body .todo-acc .todo-ops .todo-op:not(.todo-more) { display: none; }
  body .todo-acc .todo-op.todo-more { display: inline-flex; }
  /* 主列表分组（非详情）：添加子任务走⋯菜单，隐藏组内常驻占位行 */
  body .todo-acc:has(.todo-op.todo-more) .todo-detail-adder .todo-detail-adder__placeholder,
  body:not(.todo-detail) .todo-tree:has(.todo-op.todo-more) .todo-detail-adder .todo-detail-adder__placeholder,
  /* 全屏详情：树内各层级节点的添加框也收进各自⋯、占位隐藏（否则每层都冒出一个）。
     只留详情根级一个——它是 .todo-tree 的直接子节点、不在 .todo-node 内，默认 flex 常显 */
  body.todo-detail .todo-node .todo-detail-adder .todo-detail-adder__placeholder { display: none; }
}
/* ============ 速览/手风琴：顶层主任务卡片化（A 方案，与卡片视图同源：3px 等级色带封边） ============ */
.todo-bandcard {
  background: var(--surface-2);
  border: 1px solid var(--border); border-radius: var(--r-lg);
  overflow: hidden; margin: 0 0 10px;
  transition: border-color .18s;
  --pri-band: #C9CCD6;
}
.todo-bandcard:hover:not(:active) {
  border-color: var(--brand-border);
}
/* 顶色带直接用 3px border-top（贴外缘、随 hover transform 一体，同卡片视图） */
.todo-bandcard.pri-2, .todo-bandcard.pri-1, .todo-bandcard.pri-0 { border-top: 3px solid var(--pri-band); }
.todo-bandcard.pri-2 { --pri-band: #E0453E; }
.todo-bandcard.pri-1 { --pri-band: #E5A113; }
.todo-bandcard.pri-0 { --pri-band: #C9CCD6; }
/* band 子元素隐藏: 顶带已由 border-top 承担(边框与卡片同层, 滚动无缝) */
/* 后代选择器：右滑包裹后 band 不再是直接子元素，仍需隐藏（灰 band 复活会盖住彩色 ::before） */
.todo-bandcard .todo-card__band { display: none; }
/* 卡内主任务行：去边框/灰底/左紫条，透明融入白卡 */
.todo-bandcard > .todo-row.is-root {
  background: transparent; border: 0; border-radius: 0; margin: 0;
  padding: 10px 14px 6px;
}
.todo-bandcard > .todo-row.is-root:hover:not(:active) { box-shadow: none; transform: none; }
/* 卡内子任务行：去行卡片框，保留 depth 缩进与层级引导线 */
.todo-bandcard .todo-row { background: transparent; border: 0; }
.todo-bandcard .todo-row:hover:not(:active) { box-shadow: none; transform: none; }
.todo-bandcard > .todo-children { padding: 0 10px 5px; }
/* 手风琴卡内：主行与叶子区收紧 */
.todo-bandcard > .todo-acc__row--root { padding: 12px 14px 7px; }
.todo-bandcard > .todo-acc__row--root:hover:not(:active) { background: transparent; }
.todo-bandcard > .todo-acc__kids { padding: 0 12px 10px; }
.todo-bandcard .todo-acc__leafrow {
  background: var(--surface); border: 1px solid var(--border); border-bottom: 1px solid var(--border);
  border-radius: 11px; padding: 9px 11px; margin-bottom: 7px; align-items: center;
}
.todo-bandcard .todo-acc__leafrow:last-child { margin-bottom: 0; }
.todo-bandcard .todo-acc__leafrow:hover:not(:active) { border-color: var(--brand-border); }
.todo-bandcard .todo-acc__kids { padding-left: 12px; }
/* 速览（flat）卡内：组 padding 归零、组头去底部分隔线，叶子与底部添加行横向对齐 */
.todo-bandcard.flat-group { padding: 0; }
.todo-bandcard .flat-group__head { border-bottom: 0; padding: 9px 12px 5px; }
.todo-bandcard .flat-group__head:hover:not(:active) { background: transparent; }
.todo-bandcard .flat-item { padding-left: 12px; padding-right: 12px; }
.todo-bandcard > .todo-detail-adder { margin-left: 12px; margin-right: 12px; }
/* ============ 速览视图（flat-view：叶子拍平 + 祖先面包屑，与桌面小组件同源） ============ */
.flat-group { position: relative; padding: 8px 0 2px; }
/* solo 组（无子任务的顶层主任务）：收紧组头与叶子、组与组之间的空隙 */
.flat-group--solo { padding-bottom: 0; }
.flat-group--solo .flat-group__head { padding-bottom: 2px; }
.flat-group--solo .flat-item { padding-top: 3px; }
.flat-group__head {
  position: relative; display: flex; align-items: center; gap: 8px;
  padding: 4px 10px; border-radius: 9px;
  border-bottom: 1px solid var(--th-border);
  transition: background .13s;
}
.flat-group__head:hover:not(:active) { background: var(--hover-bg); }
.flat-group__title { font-size: 15px; font-weight: 700; color: var(--text-strong); cursor: pointer; }
.flat-group__title:hover:not(:active) { color: var(--brand-text); }
.flat-group__count { font-size: 12px; color: var(--muted-2); font-variant-numeric: tabular-nums; }
.flat-group__repeat { font-size: 11px; line-height: 1; }
/* 「各自截止」标识（child_due），样式与手风琴 .todo-acc__cdmark 一致 */
.flat-group__cdmark {
  flex: none; width: 16px; height: 16px; color: var(--muted-2);
  display: inline-flex; align-items: center; justify-content: center;
}
.flat-group__cdmark svg { width: 15px; height: 15px; display: block; }
.flat-group__cdmark:hover:not(:active) { color: var(--brand-text); }
/* 叶子行：勾选圆 + 文本列（面包屑/标题）+ 日期 */
.flat-item {
  position: relative; display: flex; align-items: flex-start; gap: 9px;
  padding: 6px 10px; border-radius: 9px;
  transition: background .13s;
}
.flat-item:hover:not(:active) { background: var(--hover-bg); }
.flat-item .todo-check { margin-top: 1px; }
.flat-text { flex: 1; min-width: 0; }
.flat-crumb {
  font-size: 11.5px; color: var(--faint); line-height: 1.35; margin-bottom: 1px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.flat-title { font-size: 13.5px; color: var(--text); word-break: break-word; cursor: pointer; }
.flat-title:hover:not(:active) { color: var(--brand-text); }
.flat-item.done .flat-title { color: var(--muted-2); text-decoration: line-through; }
.flat-item .todo-chip.due { align-self: center; }
/* 操作组：平时透明，悬停行才浮现 */
.flat-group .todo-ops, .flat-item .todo-ops { opacity: 0; transition: opacity .13s; }
.flat-item .todo-ops { align-self: center; }
.flat-group__head:hover:not(:active) .todo-ops, .flat-item:hover:not(:active) .todo-ops { opacity: 1; }
/* 桌面：操作组绝对定位贴右浮起（不占流）；悬停时日期让位淡出（手机日期保留） */
@media (min-width: 641px) {
  .flat-group .todo-ops, .flat-item .todo-ops {
    position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
    background: var(--surface); padding: 2px; border-radius: 9px;
    box-shadow: 0 2px 12px rgba(16,24,40,.10);
  }
  .flat-group__head:hover:not(:active) .todo-chip.due,
  .flat-item:hover:not(:active) .todo-chip.due { opacity: 0; }
}
/* 手机「⋯」弹层打开时抬层（class 由 todoOpMenuToggle 添加） */
.todo-node:has(> .flat-group__head.op-menu-open),
.flat-item.op-menu-open { position: relative; z-index: 200; }
/* 已完成拍平沉底区（全视图统一） */
.todo-donezone { margin-top: 14px; border-top: 2px dashed var(--border); padding-top: 4px; }
.todo-cards .todo-donezone { margin-top: 2px; } /* 卡片容器自带 gap:12，收紧叠加间距 */
.todo-donezone__head { display: flex; align-items: center; gap: 8px; padding: 8px 6px; font-weight: 700; color: var(--muted); font-size: 13px; }
.todo-donezone__tag { font-size: 10.5px; font-weight: 700; color: var(--brand-text); background: var(--brand-tint); border: 1px solid var(--brand-border); border-radius: 6px; padding: 1px 7px; }
.flat-donewhen { flex: none; align-self: center; font-size: 12px; color: var(--muted); }
/* 已完成区直接落在全屏背景上（白卡之外）：标题/面包屑/日期/区头跟随背景 --onbg，
   深实色变白、浅实色变深；无背景回退原色。速览白卡内的行不在 .todo-donezone、不受影响。 */
/* 标题：选择器提到 .flat-item.done 同级特异性，压过基础 .flat-item.done .flat-title 的 muted-2 */
.todo-donezone .flat-item.done .flat-title { color: var(--onbg, var(--muted-2)); }
.todo-donezone .flat-crumb { color: var(--onbg-soft, var(--faint)); opacity: .9; }
.todo-donezone .flat-donewhen { color: var(--onbg-soft, var(--muted)); }
.todo-donezone__head { color: var(--onbg, var(--muted)); }
/* 深实色/暗色背景：已完成项退一档（标题60%白、面包屑50%白）——清晰可读但不与未完成亮白争焦点 */
html[data-theme="dark"] .todo-donezone .flat-crumb,
:is(html[data-bg="solid-indigo"],html[data-bg="solid-steel"],html[data-bg="solid-teal"],html[data-bg="solid-green"],html[data-bg="solid-brown"],html[data-bg="solid-rose"],html[data-bg="solid-purple"],html[data-bg="solid-slate"]) .todo-donezone .flat-crumb {
  color: rgba(255,255,255,.5);
}
:is(html[data-bg="solid-indigo"],html[data-bg="solid-steel"],html[data-bg="solid-teal"],html[data-bg="solid-green"],html[data-bg="solid-brown"],html[data-bg="solid-rose"],html[data-bg="solid-purple"],html[data-bg="solid-slate"]) .todo-donezone .flat-item.done .flat-title {
  color: rgba(255,255,255,.6);
}
/* 随上级完成、叶子自身未勾选：勾选圆绿，但标题不划线；颜色随所在环境（donezone 走 --onbg，白卡内走 --text） */
.flat-item.done.via-parent .flat-title { text-decoration: none; }
/* 任务详情弹窗：层级面包屑 + 创建/完成时间 */
.td-crumb { font-size: 12px; color: var(--muted); margin-bottom: 6px; }
.td-times { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 16px 0 2px; padding-top: 10px; border-top: 1px solid var(--border); font-size: 12px; color: var(--muted); }
.flat-group__head.op-menu-open { z-index: 210; }
@media (max-width: 640px) {
  /* 操作组只留「⋯」 */
  body .flat-group .todo-ops, body .flat-item .todo-ops { opacity: 1; gap: 0; }
  body .flat-group .todo-op:not(.todo-more),
  body .flat-item .todo-op:not(.todo-more) { display: none; }
  body .flat-group .todo-op.todo-more,
  body .flat-item .todo-op.todo-more { display: inline-flex; }
  body .flat-item, body .flat-group__head { padding-left: 8px; padding-right: 8px; }
  /* 无面包屑的单行叶子：行高随内容收紧，避免与两行（面包屑+标题）同高显得空 */
  /* 无面包屑单行叶子：最小行高贴近两行(面包屑)行、内容居中，避免过矮显局促 */
  body .flat-item--nocrumb {
    min-height: 40px; align-items: center; padding-top: 2px; padding-bottom: 2px;
  }
  body .flat-item--nocrumb .todo-check { margin-top: 0; }
  /* 组间距收紧；添加子任务走 ⋯ 菜单：手机端收起组底占位行，⋯ 菜单点开后 adder 进入 editing 放行 */
  body .flat-group { padding: 5px 0 1px; }
  body .flat-group--solo { padding-top: 3px; padding-bottom: 0; }
  body .flat-group .todo-detail-adder { display: none; }
  body .flat-group .todo-detail-adder.editing { display: block; }
}
/* ============ 时间轴视图（timeline：竖轴挂日期，右侧子任务卡） ============ */
.timeline-view { margin-top: 6px; }
/* 速览卡片流（无轴，同款卡片纯拍平） */
.tl-card-list { display: flex; flex-direction: column; gap: 11px; margin-top: 4px; }
/* 日期行：日期标签 74px / 轴 24px / 卡片 1fr；第三列 minmax(0,1fr) 允许收缩，
   否则长内容会把 grid 列撑出屏幕、卡片横向溢出 */
.tl-day { display: grid; grid-template-columns: 74px 24px minmax(0,1fr); break-inside: avoid; }
.tl-day__label { padding-top: 2px; padding-right: 10px; text-align: right; font-size: 12px; color: var(--onbg-soft, var(--muted-2)); line-height: 1.35; white-space: nowrap; }
.tl-day__label b { display: block; font-size: 13.5px; color: var(--onbg, var(--text-strong)); }
.tl-day.is-over .tl-day__label b { color: var(--over-fg, var(--danger)); }
.tl-day.is-today .tl-day__label b { color: var(--today-fg, var(--brand-text)); }
.tl-day.is-soon .tl-day__label b { color: var(--soon-fg, var(--warn)); }
.tl-day.is-empty .tl-day__label { opacity: 1; }
.tl-day.is-empty .tl-day__label b { font-size: 12.5px; font-weight: 500; color: var(--onbg-soft, var(--muted-2)); }
/* 轴竖线 + 节点圆点（中线对齐） */
.tl-day__rail { position: relative; }
.tl-day__rail::before { content: ''; position: absolute; top: 0; bottom: 0; left: 50%; width: 2px; transform: translateX(-50%); background: var(--rail-line, var(--border)); }
.timeline-view .tl-day:first-child .tl-day__rail::before { top: 50%; }
.timeline-view .tl-day:last-child .tl-day__rail::before { bottom: 50%; }
.tl-dot { position: absolute; top: 5px; left: 50%; transform: translateX(-50%); width: 12px; height: 12px; border-radius: 50%; background: var(--surface); border: 2.5px solid var(--brand); z-index: 2; }
.tl-day.is-over .tl-dot { border-color: var(--danger); }
.tl-day.is-today .tl-dot { width: 15px; height: 15px; top: 3px; background: var(--brand); border-color: transparent; box-shadow: 0 0 0 4px var(--brand-tint); }
.tl-day.is-soon .tl-dot { width: 14px; height: 14px; top: 3.5px; background: var(--warn); border-color: transparent; box-shadow: 0 0 0 4px var(--warn-bg); }
.tl-day.is-empty .tl-dot { width: 8px; height: 8px; top: 7px; border-width: 2px; border-color: var(--faint); }
.tl-day__cards { display: flex; flex-direction: column; gap: 11px; padding: 0 0 11px 14px; }
.tl-day.is-empty .tl-day__cards { padding-bottom: 11px; }
.timeline-view .tl-day:last-child .tl-day__cards { padding-bottom: 4px; }
/* 子任务卡：优先级左条 + 面包屑 + 内容 */
.tl-item {
  position: relative; background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px; overflow: hidden;
  box-shadow: 0 1px 2px rgba(20,20,40,.04);
  --pri-band: #C9CCD6; /* 左带色: 仅 .pri-0/1/2 用 border-left 画 3px; 无(-1)不画, 不被面包屑栏遮挡 */
}
/* 左条位于边框内侧(overflow 裁在 padding box), 完整宽度不被裁细 */
/* 左色带直接用 3px border-left：贴卡片最外缘、随 hover transform 一体（不用绝对定位色条——
   绝对定位从 border 内侧起、与外缘差 1px，会显得"没紧贴左侧"）。.tl-item__priband 元素隐藏。 */
.tl-item.pri-2, .tl-item.pri-1, .tl-item.pri-0 { border-left: 3px solid var(--pri-band); }
.tl-item__priband { display: none; }
.tl-item.pri-2 { --pri-band: #E0453E; }
.tl-item.pri-1 { --pri-band: #E5A113; }
.tl-item.pri-0 { --pri-band: #C9CCD6; }
.tl-item.is-done { background: var(--surface-done); }
.tl-item.is-done .tl-item__title { color: var(--faint); text-decoration: line-through; }
/* 层级面包屑按钮（点击进主任务详情） */
.tl-crumb { display: flex; align-items: center; gap: 5px; width: 100%; padding: 6px 12px; border: 0; border-bottom: 1px solid var(--th-border); background: var(--surface-2); color: var(--brand-text); font-size: 11.5px; font-family: inherit; text-align: left; cursor: pointer; transition: background .13s; }
.tl-crumb:hover:not(:active) { background: var(--brand-tint); }
.tl-crumb__ic { display: inline-flex; flex: none; }
.tl-crumb__ic svg { width: 13px; height: 13px; display: block; }
.tl-crumb__path { flex: 1; min-width: 0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tl-crumb__path .sep { color: var(--faint); margin: 0 3px; font-weight: 400; }
.tl-crumb__go { flex: none; color: var(--faint); font-size: 14px; }
.tl-crumb:hover:not(:active) .tl-crumb__go { color: var(--brand-text); }
.tl-item__body { display: flex; align-items: flex-start; gap: 10px; padding: 10px 13px 9px 15px; }
.tl-item__body.is-clickable { cursor: pointer; }
.tl-item__body.is-clickable .tl-item__title:hover:not(:active) { color: var(--brand-text); }
.tl-item__body .todo-check { margin-top: 1px; }
.tl-item__main { flex: 1; min-width: 0; }
.tl-item__title { font-size: 14px; font-weight: 600; line-height: 1.42; color: var(--text); word-break: break-word; overflow-wrap: anywhere; }
.tl-item__meta { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 5px; }
/* 未安排：虚线轴 + 虚框圆点 */
.tl-day--none .tl-day__rail::before { background: repeating-linear-gradient(to bottom, var(--faint) 0 4px, transparent 4px 9px); }
.tl-day--none .tl-dot { border-style: dashed; border-color: var(--faint); }
@media (max-width: 640px) {
  .tl-card-list { gap: 8px; }
  .tl-day { grid-template-columns: 62px 20px minmax(0,1fr); }
  .tl-day__label { font-size: 11px; padding-right: 7px; }
  .tl-day__label b { font-size: 12.5px; }
  .tl-day__cards { gap: 8px; padding-left: 10px; padding-bottom: 8px; }
  .tl-crumb { padding: 5px 10px; font-size: 11px; }
  .tl-item__body { padding: 9px 10px 8px 13px; gap: 8px; }
  .tl-item__title { font-size: 13.5px; }
}

/* ============ 五视图手机端优化（对齐 todo-5views-demo：仅 ≤640px 生效，PC 像素不变） ============ */
/* 新增 DOM 在 PC 默认隐藏；.flat-sec 在 PC 抹平为无盒容器，速览仍是连续卡片流 */
.todo-card__prog, .todo-card__subs, .todo-acc-bar, .flat-sec__head, .tl-tools { display: none; }
@media (min-width: 641px) {
  .flat-sec { display: contents; }
}
@media (max-width: 640px) {
  /* —— 1. 卡片视图：进度条 + 最多 2 行子任务预览 —— */
  .todo-card, .todo-bandcard { border-radius: 16px; }
  .todo-card__prog {
    display: block; height: 4px; border-radius: 99px;
    background: var(--surface-2); margin: 8px 0 2px; overflow: hidden;
  }
  .todo-card__prog-fill { height: 100%; border-radius: 99px; background: var(--brand); }
  .todo-card__subs { display: flex; flex-direction: column; gap: 4px; margin-top: 7px; }
  .todo-card__sub { display: flex; align-items: center; gap: 7px; min-width: 0; font-size: 12px; color: var(--muted); }
  .todo-card__sub-mark {
    flex: none; width: 14px; height: 14px; border-radius: 50%;
    border: 1.6px solid var(--check-ring);
    display: inline-flex; align-items: center; justify-content: center;
  }
  .todo-card__sub-mark.is-done { background: var(--brand); border-color: var(--brand); }
  .todo-card__sub-mark.is-done::after { content: '✓'; color: #fff; font-size: 9.5px; font-weight: 700; }
  .todo-card__sub-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  /* —— 2. 手风琴：快捷工具条 —— */
  .todo-acc-bar { display: flex; gap: 8px; margin: 2px 0 10px; }
  /* 按日分组时工具条挂在 .todo-due-groups 顶部：压缩其与首个日期组头的间距；
     原 .todo-due-group__head:first-child 因工具条前置而失效，用相邻兄弟选择器补回紧凑度 */
  .todo-due-groups > .todo-acc-bar { margin-bottom: 4px; }
  .todo-due-groups > .todo-acc-bar + .todo-due-group__head { margin-top: 6px; }
  .todo-acc-bar__btn {
    padding: 6px 12px; border-radius: 9px; border: 1px solid var(--border);
    background: var(--surface); color: var(--text);
    font-family: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
  }
  .todo-acc-bar__btn:active { background: var(--surface-2); }

  /* —— 3. 速览：四段语义分组（段头落背景走 --onbg）+ 段内合并单张白卡 —— */
  .flat-sec + .flat-sec { margin-top: 14px; }
  .flat-sec__head {
    display: flex; align-items: center; justify-content: space-between;
    padding: 2px 4px; margin-bottom: 6px;
    font-size: 12px; font-weight: 700;
  }
  .flat-sec__name, .flat-sec__head { color: var(--onbg, var(--muted)); }
  .flat-sec--overdue .flat-sec__name { color: var(--over-fg, var(--danger)); }
  .flat-sec--today .flat-sec__name { color: var(--today-fg, var(--brand-text)); }
  .flat-sec__count { font-weight: 600; color: var(--onbg-soft, var(--muted-2)); }
  .flat-view .tl-card-list {
    gap: 0; margin-top: 0;
    background: var(--surface); border: 1px solid var(--border);
    border-radius: 16px; overflow: hidden;
  }
  /* 行间发丝线；保留左/顶优先级色带，只收掉单卡描边、投影与圆角 */
  .flat-view .tl-card-list .tl-item {
    border-top: 0; border-right: 0; border-radius: 0; box-shadow: none;
    border-bottom: 1px solid var(--th-border);
  }
  .flat-view .tl-card-list .tl-item:last-child { border-bottom: 0; }
  /* 面包屑整条灰栏压成小胶囊（点击进主任务详情保留） */
  .flat-view .tl-crumb {
    width: auto; margin: 7px 10px 0; padding: 4px 9px;
    border-radius: 8px; border-bottom: 0;
  }
  .flat-view .tl-crumb__go { display: none; }

  /* —— 4. 完整树：第 3 层起缩进减半、d4 封顶 40px（引导线与添加框三条规则同步） —— */
  .todo-tree .todo-node[data-depth="2"] > .todo-row { margin-left: 24px; }
  .todo-tree .todo-node[data-depth="3"] > .todo-row { margin-left: 32px; }
  .todo-tree .todo-node[data-depth="4"] > .todo-row,
  .todo-tree .todo-node[data-depth="5"] > .todo-row,
  .todo-tree .todo-node[data-depth="6"] > .todo-row,
  .todo-tree .todo-node[data-depth="7"] > .todo-row,
  .todo-tree .todo-node[data-depth="8"] > .todo-row { margin-left: 40px; }
  .todo-tree .todo-node[data-depth="2"]::before { left: 15px; }
  .todo-tree .todo-node[data-depth="3"]::before { left: 23px; }
  .todo-tree .todo-node[data-depth="4"]::before,
  .todo-tree .todo-node[data-depth="5"]::before,
  .todo-tree .todo-node[data-depth="6"]::before,
  .todo-tree .todo-node[data-depth="7"]::before,
  .todo-tree .todo-node[data-depth="8"]::before { left: 31px; }
  .todo-tree .todo-node[data-depth="1"] > .todo-children > .todo-detail-adder { margin-left: 24px; }
  .todo-tree .todo-node[data-depth="2"] > .todo-children > .todo-detail-adder { margin-left: 32px; }
  .todo-tree .todo-node[data-depth="3"] > .todo-children > .todo-detail-adder,
  .todo-tree .todo-node[data-depth="4"] > .todo-children > .todo-detail-adder,
  .todo-tree .todo-node[data-depth="5"] > .todo-children > .todo-detail-adder,
  .todo-tree .todo-node[data-depth="6"] > .todo-children > .todo-detail-adder,
  .todo-tree .todo-node[data-depth="7"] > .todo-children > .todo-detail-adder { margin-left: 40px; }
  .todo-tree .todo-node[data-depth="2"] > .todo-detail-adder { margin-left: 24px; }
  .todo-tree .todo-node[data-depth="3"] > .todo-detail-adder { margin-left: 32px; }
  .todo-tree .todo-node[data-depth="4"] > .todo-detail-adder,
  .todo-tree .todo-node[data-depth="5"] > .todo-detail-adder,
  .todo-tree .todo-node[data-depth="6"] > .todo-detail-adder,
  .todo-tree .todo-node[data-depth="7"] > .todo-detail-adder,
  .todo-tree .todo-node[data-depth="8"] > .todo-detail-adder { margin-left: 40px; }

  /* —— 5. 时间轴：轴贴边两列布局 + 日期白 pill 吸顶 + 定位今天工具条 —— */
  .tl-tools { display: flex; align-items: center; margin: 2px 0 8px; }
  .tl-locate-btn {
    display: inline-flex; align-items: center; gap: 5px;
    border: 1px solid var(--brand-border); background: var(--surface);
    color: var(--brand-text); font-family: inherit; font-size: 12px; font-weight: 600;
    padding: 6px 12px; border-radius: 99px; cursor: pointer;
  }
  .tl-locate-btn svg { width: 14px; height: 14px; }
  .tl-locate-btn:active { background: var(--brand-tint); }
  .tl-locate-btn:disabled { opacity: .45; cursor: default; }
  .timeline-view:not(.tl-legacy) .tl-day {
    grid-template-columns: 18px minmax(0, 1fr);
    grid-template-rows: auto auto;
    column-gap: 8px;
  }
  .timeline-view:not(.tl-legacy) .tl-day__rail { grid-area: 1 / 1 / 3 / 2; }
  .timeline-view:not(.tl-legacy) .tl-day__label {
    grid-area: 1 / 2;
    justify-self: start;
    display: inline-flex; align-items: center; gap: 6px;
    width: auto; margin: 0 0 2px; padding: 3px 11px;
    text-align: left; white-space: nowrap;
    background: var(--surface); border: 1px solid var(--border); border-radius: 99px;
    color: var(--text-strong);
  }
  .timeline-view:not(.tl-legacy) .tl-day__label b { display: inline; font-size: 12.5px; color: var(--text-strong); }
  /* pill 是白底：强制回退实色，不能用深背景专用的 --over-fg/--today-fg/--soon-fg */
  .timeline-view:not(.tl-legacy) .tl-day.is-over .tl-day__label b { color: var(--danger); }
  .timeline-view:not(.tl-legacy) .tl-day.is-today .tl-day__label b { color: var(--brand-text); }
  .timeline-view:not(.tl-legacy) .tl-day.is-soon .tl-day__label b { color: var(--warn); }
  .timeline-view:not(.tl-legacy) .tl-day.is-empty .tl-day__label b { color: var(--muted-2); font-weight: 500; }
  /* 标签内第三行倒计时（无 class 的 span）在胶囊内隐藏，避免撑坏单行 pill */
  .timeline-view:not(.tl-legacy) .tl-day__label > span { display: none; }
  .timeline-view:not(.tl-legacy) .tl-day__cards {
    grid-area: 2 / 2;
    gap: 8px; padding: 0 0 10px;
  }
}
/* 速览深层叶子行后动态挂载的添加框：平时整体隐藏，点该行「添加子任务」进入 editing 才出现（PC/手机一致） */
.flat-leaf-adder-holder .todo-detail-adder:not(.editing) { display: none; }
.flat-leaf-adder-holder .todo-detail-adder.editing { display: block; }
/* 概览统计条 */
.todo-stats { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 4px; }
.todo-stat { flex: 1; min-width: 90px; background: var(--surface-3); border-radius: 10px; padding: 12px 14px; text-align: center; }
.todo-stat .n { font-size: 24px; font-weight: 700; color: var(--brand-text); }
.todo-stat.overdue .n { color: var(--danger); }
.todo-stat.done .n { color: var(--ok-text); }
.todo-stat .l { font-size: 12px; color: var(--muted-2); margin-top: 2px; }
/* 标题支持换行长文本；备注次级灰字 */
.todo-title { white-space: pre-wrap; }
.todo-note { font-size: 13px; color: var(--muted-2); margin-top: 4px; white-space: pre-wrap; line-height: 1.5; }
/* 备注单行截断（完整树/详情子任务同卡片口径），全文进任务详情查看 */
.todo-note--clip { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* Markdown 备注渲染（任务详情/编辑器预览） */
.md-body { font-size: 14px; line-height: 1.7; color: var(--text); word-break: break-word; }
.md-body > *:first-child { margin-top: 0; }
.md-body > *:last-child { margin-bottom: 0; }
.md-body p { margin: 6px 0; }
.md-body h1, .md-body h2, .md-body h3 { margin: 12px 0 6px; line-height: 1.35; color: var(--text-strong); }
.md-body h1 { font-size: 19px; } .md-body h2 { font-size: 17px; } .md-body h3 { font-size: 15.5px; }
.md-body ul, .md-body ol { margin: 6px 0; padding-left: 22px; }
.md-body li { margin: 3px 0; }
.md-body ul.md-tasks { list-style: none; padding-left: 2px; }
.md-body li.md-task { display: flex; align-items: flex-start; gap: 8px; }
.md-body .tk { width: 16px; height: 16px; border-radius: 4px; border: 1.5px solid var(--border-strong); flex: none; margin-top: 4px; display: grid; place-items: center; font-size: 10px; color: #fff; }
.md-body .tk.on { background: var(--ok); border-color: var(--ok-text); }
.md-body li.done > *:last-child { color: var(--faint); text-decoration: line-through; }
.md-body blockquote { border-left: 3px solid var(--brand); background: var(--brand-tint); border-radius: 0 8px 8px 0; padding: 6px 12px; margin: 8px 0; color: var(--text); }
.md-body code { font-family: ui-monospace, Consolas, monospace; font-size: .88em; background: var(--code-bg); border-radius: 4px; padding: 1px 5px; }
.md-body pre { background: var(--surface-2); border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; overflow-x: auto; margin: 8px 0; }
.md-body pre code { background: transparent; padding: 0; }
.md-body a { color: var(--brand-text); }
.md-body img { max-width: 100%; border-radius: 8px; border: 1px solid var(--border); margin: 8px 0; display: block; }
.md-body hr { border: 0; border-top: 1px solid var(--border); margin: 12px 0; }
.md-body table { border-collapse: collapse; margin: 8px 0; display: block; overflow-x: auto; }
.md-body th, .md-body td { border: 1px solid var(--border); padding: 5px 10px; font-size: 13px; }
/* md 图片与附件缩略图可点击（手机端走灯箱而非新标签） */
.md-body img, .td-att-img { cursor: zoom-in; }
/* 图片灯箱：层级高于 modal(10000)，黑底居中，点击任意处关闭 */
.img-lightbox { display: none; position: fixed; inset: 0; z-index: 20000; background: rgba(0,0,0,.88); padding: 24px; align-items: center; justify-content: center; }
/* touch-action:none：灯箱打开期间双指手势全部交给图片缩放，不允许缩放/滚动整个页面 */
.img-lightbox.show { display: flex; touch-action: none; }
.img-lightbox .img-lb-pic { max-width: 100%; max-height: 100%; border-radius: 8px; box-shadow: 0 10px 50px rgba(0,0,0,.5); transform-origin: center center; will-change: transform; user-select: none; -webkit-user-drag: none; }
.img-lightbox .img-lb-x { position: absolute; top: 14px; right: 22px; color: #fff; font-size: 32px; line-height: 1; opacity: .8; cursor: pointer; }
/* 附件存储页手机端全选：桌面端用表头 checkbox，此标签仅窄屏显示 */
.fm-mobile-sel { display: none; align-items: center; gap: 6px; font-size: 13px; color: var(--label); }
/* 任务详情弹窗 */
#tdEditBtn { float: right; margin: 2px 0 8px 10px; position: relative; z-index: 1; }
#tdEditBtn svg { width: 13px; height: 13px; vertical-align: -2px; margin-right: 3px; }
.td-title { font-size: 17px; font-weight: 700; color: var(--text-strong); margin-bottom: 10px; padding-right: 8px; }
.td-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
.td-chip { font-size: 12px; border: 1px solid var(--border); background: var(--surface-2); color: var(--label); border-radius: 999px; padding: 3px 10px; display: inline-flex; align-items: center; gap: 4px; }
.td-chip svg { width: 12px; height: 12px; }
/* 过期闹钟: 淡化弱化与待响区分(仅任务详情弹窗含过期展示; 卡片/树等视图仍只显示待响) */
.td-chip.td-chip--overdue { opacity: .55; }
/* 任务详情弹窗: 第一子层级预览(普通主任务)/最近到期(child_due 主任务) */
.td-subs { margin: 4px 0 2px; }
.td-subs__head { font-size: 12.5px; font-weight: 700; color: var(--muted); margin: 0 2px 7px; }
.td-subs__head span { font-weight: 500; }
.td-sub { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 11px; }
.td-sub:hover:not(:active) { background: var(--surface-2); }
.td-sub__t { flex: 1; min-width: 0; font-size: 13.5px; color: var(--text); white-space: normal; overflow: visible; text-overflow: clip; word-break: break-word; }
.td-sub .todo-check { width: 19px; height: 19px; border-width: 1.7px; }
.td-sub .todo-check.readonly { cursor: default; }
.td-sub .todo-check.readonly:hover:not(:active) { border-color: var(--check-ring); }
.td-sub--next, .td-sub--next:hover:not(:active) { background: var(--surface-2); }
.td-sub--next.is-over, .td-sub--next.is-over:hover:not(:active) { background: var(--danger-bg); }
.td-sub--next.is-today, .td-sub--next.is-today:hover:not(:active) { background: var(--brand-tint); }
.td-sub-empty { font-size: 13px; color: var(--muted); padding: 4px 2px; }
.td-att-title { font-size: 13px; font-weight: 600; color: var(--label); margin: 18px 0 8px; }
.td-att-list { display: flex; flex-direction: column; gap: 8px; }
a.td-att { display: flex; align-items: center; gap: 10px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px; padding: 8px 11px; text-decoration: none; color: var(--text); }
.td-att-img { width: 44px; height: 44px; object-fit: cover; border-radius: 8px; flex: none; border: 1px solid var(--border); }
.td-att-ph { width: 44px; height: 44px; border-radius: 8px; background: var(--brand-tint); color: var(--brand-text); display: grid; place-items: center; flex: none; }
.td-att-ph svg { width: 18px; height: 18px; }
.td-att-nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.td-att-sz { font-size: 11.5px; }
/* Markdown 编辑器（形态 A：写/预览） */
.mde { border: 1px solid var(--border-strong); border-radius: 10px; overflow: hidden; background: var(--surface); }
.mde-seg { display: flex; gap: 3px; padding: 5px; background: var(--surface-2); border-bottom: 1px solid var(--border); }
.mde-seg button { flex: 1; border: 0; background: transparent; color: var(--label); font-size: 13px; padding: 6px 0; border-radius: 7px; cursor: pointer; font-family: inherit; }
.mde-seg button.on { background: var(--surface); color: var(--text-strong); font-weight: 600; box-shadow: 0 1px 3px rgba(20,20,40,.1); }
.mde-bar { display: flex; gap: 4px; align-items: center; padding: 7px 9px; border-bottom: 1px solid var(--border); overflow-x: auto; }
.mde-btn { width: 32px; height: 30px; flex: none; border: 1px solid var(--border); border-radius: 7px; background: var(--surface); color: var(--label); display: grid; place-items: center; cursor: pointer; font-size: 13px; }
.mde-btn:active { background: var(--brand-tint); border-color: var(--brand-border); }
.mde-sep { width: 1px; height: 18px; background: var(--border); margin: 0 3px; flex: none; }
.mde-write, .mde-preview { display: none; }
.mde[data-mode="write"] .mde-write { display: block; }
.mde[data-mode="preview"] .mde-preview { display: block; }
.mde-text { width: 100%; border: 0; outline: none; resize: vertical; padding: 10px 12px; font-family: ui-monospace, Consolas, monospace; font-size: 13px; line-height: 1.7; background: var(--surface); color: var(--text); min-height: 150px; max-height: 46vh; overflow-y: auto; touch-action: pan-y; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
.mde-preview { padding: 10px 12px; min-height: 150px; max-height: 46vh; overflow-y: auto; background: var(--surface); touch-action: pan-y; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
.mde-chips { display: flex; gap: 7px; flex-wrap: wrap; padding: 8px 10px; border-top: 1px solid var(--border); }
.mde-chips:empty { display: none; padding: 0; }
.mde-chip { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 999px; padding: 3px 10px 3px 6px; color: var(--label); max-width: 100%; }
.mde-chip img { width: 18px; height: 18px; border-radius: 50%; object-fit: cover; }
.mde-chip-nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mde-chip-ok { color: var(--ok-text); }
.mde-chip-st { color: var(--muted); }
/* 编辑器全屏按钮（写/预览分段右侧；特异性压过 .mde-seg button 的 flex:1） */
.mde-seg .mde-seg-fs { flex: none; width: 42px; border: 0; background: transparent; color: var(--label); border-radius: 7px; cursor: pointer; display: grid; place-items: center; font-family: inherit; }
.mde-seg .mde-seg-fs:hover:not(:active) { background: var(--surface); color: var(--brand-text); }
/* 编辑器全屏：铺满视口，写/预览面板撑满；z-index 高于所在弹窗(10000)，低于全局 loading(10500)与图片灯箱(20000) */
.mde.mde--fullscreen { position: fixed; inset: 0; z-index: 10001; border-radius: 0; display: flex; flex-direction: column; }
.mde.mde--fullscreen .mde-panes { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.mde.mde--fullscreen .mde-write,
.mde.mde--fullscreen .mde-preview { flex: 1 1 auto; min-height: 0; max-height: none; }
.mde.mde--fullscreen .mde-text { height: 100%; max-height: none; min-height: 0; resize: none; }
/* 全屏态压过 PC 大弹窗的左右分栏规则（正常大弹窗下分段行被隐藏，此为兜底） */
.mde.mde--fullscreen .mde-panes { grid-template-columns: none; height: auto; }
.mde.mde--fullscreen .mde-write { border-right: 0; overflow: hidden; }
/* Markdown 只读查看器：默认居中窗口（手机也留边距），.md-fs--full 才铺满；
   层级高于弹窗(10000)/图表全屏(10010)，低于全局 loading(10500)与图片灯箱(20000) */
.md-fs-mask { position: fixed; inset: 0; z-index: 10020; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; padding: 24px 16px; overflow-y: auto; touch-action: pan-y; overscroll-behavior: contain; }
.md-fs-box { background: var(--surface); width: 100%; max-width: 720px; max-height: 86vh; display: flex; flex-direction: column; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 40px rgba(0,0,0,.25); }
.md-fs-head { flex: none; display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--border); font-weight: 600; }
.md-fs-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.md-fs-actions { flex: none; display: flex; gap: 8px; }
.md-fs-max, .md-fs-close { flex: none; width: 32px; height: 32px; border: 0; background: transparent; color: var(--muted); font-size: 22px; line-height: 1; cursor: pointer; border-radius: 7px; display: grid; place-items: center; }
.md-fs-max svg { display: block; }
.md-fs-max:hover:not(:active), .md-fs-close:hover:not(:active) { background: var(--surface-2); color: var(--text); }
.md-fs-body { flex: 1; min-height: 0; overflow-y: auto; padding: 18px 20px; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y; }
.md-fs-mask.md-fs--full { padding: 0; background: var(--surface); }
.md-fs-mask.md-fs--full .md-fs-box { max-width: none; max-height: none; height: 100%; border-radius: 0; }
/* 资产月度复盘：历史卡片墙（固定宽高、底部渐隐，点卡片进全屏详情） */
.aa-wall { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
.aa-card { border: 1px solid var(--border); border-radius: 10px; background: var(--surface); overflow: hidden; cursor: pointer; }
.aa-card:hover:not(:active), .aa-card:focus-visible { border-color: var(--brand-border); box-shadow: 0 6px 18px rgba(80,90,130,.12); outline: none; }
.aa-card-h { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; padding: 8px 11px; border-bottom: 1px solid var(--border); background: var(--surface-2); font-size: 13px; }
.aa-card-b { height: 132px; padding: 9px 11px; position: relative; overflow: hidden; font-size: 12px; line-height: 1.7; color: var(--text); pointer-events: none; }
.aa-card-b::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 34px; background: linear-gradient(transparent, var(--surface)); pointer-events: none; }
.aa-card-b p { margin: 3px 0; }
.aa-card-b h1, .aa-card-b h2, .aa-card-b h3, .aa-card-b h4 { margin: 4px 0; font-size: 13px; }
.aa-card-b ul, .aa-card-b ol { margin: 3px 0; padding-left: 18px; }
.aa-card-b img { max-height: 60px; }
/* PC 大弹窗：左右分栏，写/预览分段隐藏；选择器需压过 [data-mode] 的单栏显隐规则 */
@media (min-width: 640px) {
  .modal-mask--lg .mde-panes { display: grid; grid-template-columns: 1fr 1fr; height: 62vh; }
  .modal-mask--lg .mde[data-mode] .mde-write,
  .modal-mask--lg .mde[data-mode] .mde-preview { display: block; min-width: 0; min-height: 0; }
  .modal-mask--lg .mde-seg { display: none; }
  .modal-mask--lg .mde-write { border-right: 1px solid var(--border); overflow: hidden; }
  /* 两栏同高：panes 固定 62vh，textarea 与预览各自填满、内部滚动（压过基础类的 46vh/150px） */
  .modal-mask--lg .mde-text { height: 100%; min-height: 0; max-height: none; resize: none; }
  .modal-mask--lg .mde-preview { height: 100%; min-height: 0; max-height: none; }
}
/* 图表卡片头部 + 区间选择 */
.todo-chart-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.todo-chart-title { display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; }
.todo-chart-title h2 { margin: 0; white-space: nowrap; }
.todo-range { display: inline-flex; gap: 4px; flex-wrap: wrap; }
.todo-range button { border: 0; background: var(--surface-2); color: var(--link-dim); font-size: 13px; padding: 6px 13px; border-radius: 999px; cursor: pointer; transition: .15s; }
.todo-range button:hover:not(:active) { color: var(--brand-text); }
.todo-range button.active { background: var(--brand-tint); color: var(--brand-strong); }
.todo-range button.active:hover:not(:active) { background: var(--brand-tint); color: var(--brand-strong); }
/* 筛选 tab：复用 range pill 样式，与列表间留白 */
.todo-filter { margin: 4px 0 12px; }
/* 标题行「分析」小按钮：与 h2 文字垂直对齐 */
.todo-analyze-btn { vertical-align: middle; margin: 0 2px; }
/* 趋势图标题行的刷新按钮: 纯蓝色图标无背景, hover 淡蓝底(压掉 .btn 的渐变/光晕/涟漪) */
.btn.todo-chart-refresh { background: none; color: var(--link-dim); padding: 5px 9px; line-height: 0; box-shadow: none; }
.btn.todo-chart-refresh::after { display: none; }
.btn.todo-chart-refresh:hover:not(:active),
.btn.todo-chart-refresh:active { background: var(--hover-brand); box-shadow: none; filter: none; transform: none; }
.btn.todo-chart-refresh:disabled { opacity: .6; }
.todo-chart-refresh.loading svg { animation: todo-spin .8s linear infinite; transform-box: fill-box; transform-origin: center; }
@keyframes todo-spin { to { transform: rotate(360deg); } }
@media (max-width: 640px) {
  .todo-chart-head { align-items: flex-start; }
  /* 手机端不展示待办趋势图放大入口，避免标题操作区误触；PC 保留 */
  .chart-fs-btn--todo { display: none !important; }
  #chartRange { width: 100%; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  #chartRange::-webkit-scrollbar { display: none; }
  #chartRange button { flex-shrink: 0; }
}
/* 任务分析弹窗：区块标题 */
.ta-h { font-size: 14px; font-weight: 600; color: var(--label); margin: 18px 0 10px; }
.ta-h-first { margin-top: 0; }
.ta-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.ta-head .ta-h { margin: 0; }
/* 任务分析弹窗：指标卡 */
.ta-stats { display: flex; gap: 10px; flex-wrap: wrap; }
.ta-stat { flex: 1; min-width: 120px; background: var(--surface-3); border-radius: 10px; padding: 10px 12px; text-align: center; }
.ta-stat .n { font-size: 20px; font-weight: 700; color: var(--text-strong); white-space: nowrap; line-height: 1.3; }
.ta-stat .n small { font-size: 12px; font-weight: 400; color: var(--muted); margin-left: 3px; }
.ta-stat .l { font-size: 13px; color: var(--text); margin-top: 1px; }
.ta-stat .s { font-size: 11px; color: var(--muted); margin-top: 1px; min-height: 14px; }
.ta-stat.good .n { color: var(--ok-text); }
.ta-stat.bad .n { color: var(--danger); }
/* 精简版任务分析弹窗 */
.ta-top-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.ta-insight-card { background: var(--surface-2); border: 1px solid var(--border); border-radius: 14px; padding: 14px; margin-bottom: 12px; }
.ta-insight-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.ta-insight-title { display: inline-flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 800; color: var(--text-strong); }
.ta-insight-title svg { color: var(--brand-text); }
.ta-insight-msg { margin: 9px 0 12px; }
.ta-insight-highlights { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.ta-highlight { background: var(--surface); border-radius: 10px; padding: 9px 11px; }
.ta-highlight > span { display: block; font-size: 11.5px; color: var(--muted); }
.ta-highlight b { display: block; font-size: 18px; line-height: 1.35; color: var(--brand-text); font-weight: 850; margin-top: 2px; font-variant-numeric: tabular-nums; }
.ta-highlight small { display: block; font-size: 11px; color: var(--muted); margin-top: 1px; }
.ta-highlight.is-good b { color: var(--ok-text); }
.ta-highlight.is-bad b { color: var(--danger); }
.ta-compare-title { font-size: 13px; font-weight: 800; color: var(--text-strong); margin: 4px 0 8px; }
.ta-compare-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 14px; }
.ta-compare-cell { background: var(--surface-2); border-radius: 10px; padding: 10px 12px; }
.ta-compare-cell > span { display: block; font-size: 11.5px; color: var(--muted); }
.ta-compare-cell b { display: block; font-size: 14px; line-height: 1.45; margin: 3px 0 1px; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.ta-compare-cell b.is-up { color: var(--ok-text); }
.ta-compare-cell b.is-down { color: var(--danger); }
.ta-compare-cell small { display: block; font-size: 11px; color: var(--muted); line-height: 1.45; }
.ta-compare-cell.is-off b { color: var(--muted); font-size: 13px; }
.ta-hero-label { font-size: 12px; color: var(--muted); }
.ta-hero-side { text-align: right; }
.ta-hero-side span { display: block; font-size: 11px; color: var(--muted); }
.ta-hero-side b { font-size: 20px; color: var(--ok-text); font-variant-numeric: tabular-nums; }
.ta-hero-card { background: var(--surface-2); border-radius: 14px; padding: 14px; margin-bottom: 12px; }
.ta-hero-top { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
.ta-hero-big { font-size: 32px; font-weight: 850; line-height: 1.1; color: var(--ok-text); font-variant-numeric: tabular-nums; }
.ta-hero-badge { font-size: 12px; font-weight: 700; padding: 3px 9px; border-radius: 999px; background: var(--surface); color: var(--text); }
.ta-hero-sub { font-size: 12.5px; color: var(--muted); margin-top: 6px; line-height: 1.5; }
.ta-kpis { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
.ta-kpi { background: var(--surface); border-radius: 10px; padding: 8px 10px; }
.ta-kpi b { display: block; font-size: 15px; font-weight: 800; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.ta-kpi span { display: block; font-size: 11px; color: var(--muted); margin-top: 2px; }
.ta-kpi.is-good b { color: var(--ok-text); }
.ta-kpi.is-bad b { color: var(--danger); }
@media (max-width: 640px) {
  .ta-insight-highlights, .ta-compare-grid { grid-template-columns: 1fr; gap: 7px; }
  .ta-highlight, .ta-compare-cell { display: grid; grid-template-columns: 1fr auto; align-items: baseline; column-gap: 10px; }
  .ta-highlight b, .ta-compare-cell b { grid-column: 2; grid-row: 1 / 3; text-align: right; margin: 0; }
  .ta-highlight small, .ta-compare-cell small { grid-column: 1; }
  .ta-kpis { grid-template-columns: 1fr 1fr; }
}
/* 指标卡上的圆形「?」说明按钮：弱描边，不抢数字视觉 */
.ta-help {
  display: inline-flex; align-items: center; justify-content: center;
  width: 15px; height: 15px; padding: 0; margin-left: 4px;
  border: 1px solid var(--muted); border-radius: 50%;
  background: transparent; color: var(--muted);
  font-size: 10px; font-weight: 600; line-height: 1; cursor: pointer;
  vertical-align: middle;
}
.ta-help:active { background: var(--surface-3); }
/* 7 列日历热力图（周一起始）：整块居中，格子等宽方形，格内显示日期 */
.ta-heat-wrap { max-width: 380px; margin: 0 auto; }
.ta-dow, .ta-heat { display: grid; grid-template-columns: repeat(7, 1fr); gap: 5px; }
.ta-dow { margin-bottom: 5px; }
.ta-dow span { font-size: 11px; color: var(--muted); text-align: center; line-height: 16px; }
.ta-cell { aspect-ratio: 1; border-radius: 5px; border: 1px solid var(--border); background: var(--surface-2); box-sizing: border-box; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600; cursor: pointer; transition: transform .12s; }
.ta-cell:hover:not(:active) { transform: scale(1.12); position: relative; z-index: 1; }
.ta-cell.win { background: var(--ok); border-color: transparent; color: #fff; }
.ta-cell.fail { background: var(--danger); border-color: transparent; color: #fff; }
.ta-cell.pending { background: var(--surface); border: 1px dashed var(--brand); color: var(--brand-text); }
.ta-cell.idle { background: var(--surface-2); }
/* 暗色主题下绿/红底变亮，日期字改用深色保对比 */
[data-theme="dark"] .ta-cell.win { color: #10230f; }
[data-theme="dark"] .ta-cell.fail { color: #2c0d0d; }
/* 日历方块当日明细浮层：摘要下默认折叠的任务列表 */
.ta-day-details { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--border); }
.ta-day-details summary { cursor: pointer; font-size: 13px; font-weight: 600; color: var(--brand-text); list-style: none; }
.ta-day-details summary::-webkit-details-marker { display: none; }
.ta-day-details summary::after { content: '▸'; float: right; color: var(--muted); font-size: 11px; transition: transform .15s; }
.ta-day-details[open] summary::after { transform: rotate(90deg); }
.ta-day-details ul { list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.ta-day-details li { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; line-height: 1.5; }
.ta-day-dot { width: 7px; height: 7px; border-radius: 50%; margin-top: 6px; flex: none; background: var(--muted); }
.ta-day-title { flex: 1; min-width: 0; word-break: break-word; }
.ta-day-path { color: var(--muted); font-size: 12px; }
.ta-day-state { flex: none; font-size: 12px; color: var(--muted); }
.ta-day-details li.is-ok .ta-day-dot { background: var(--ok); }
.ta-day-details li.is-ok .ta-day-state { color: var(--ok); }
.ta-day-details li.is-late .ta-day-dot { background: var(--danger); }
.ta-day-details li.is-late .ta-day-state { color: var(--danger); }
.ta-day-details li.is-open .ta-day-dot { background: var(--danger); }
.ta-day-details li.is-open .ta-day-state { color: var(--danger); }
.ta-legend { display: flex; align-items: center; justify-content: center; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--muted); margin-top: 8px; }
.ta-legend i { display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; border: 1px solid var(--border); box-sizing: border-box; }
.ta-legend .lg-win { background: var(--ok); border-color: transparent; }
.ta-legend .lg-fail { background: var(--danger); border-color: transparent; }
.ta-legend .lg-idle { background: var(--surface-2); }
.ta-legend .lg-pending { background: var(--surface); border: 1px dashed var(--brand); }
@media (max-width: 480px) {
  .ta-heat-wrap { max-width: none; }
}

/* ============ 智能分析（报告视图：待办分析/基金/体重共用） ============ */
/* 图多解读少：各模块曲线图下方统一的「当前值 vs 所选区间平均值」分析卡，基准=当前所选区间的平均值 */
.jn { margin-top: 20px; padding-top: 18px; border-top: 1px dashed var(--border); }
.jn-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.jn-head h3 { font-size: 15px; font-weight: 700; color: var(--text-strong); }
.jn-head .jn-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
/* 成员切换 chip（体重多成员） */
.jn-members { display: inline-flex; flex-wrap: wrap; gap: 6px; }
.jn-members button { border: 0; background: var(--surface); color: var(--muted);
  font-size: 13px; font-weight: 600; padding: 6px 14px; min-height: 34px; border-radius: 999px; cursor: pointer; font-family: inherit;
  -webkit-tap-highlight-color: transparent; transition: background .15s, color .15s; }
.jn-members button.on { background: var(--brand-tint); color: var(--brand-strong); }
/* hero：当前值 − 区间均值 */
.jn-hero { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; margin: 12px 0 4px; }
.jn-hero__num { font-size: 32px; font-weight: 850; line-height: 1.2; color: var(--text-strong);
  font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
.jn-hero__num small { font-size: 13px; font-weight: 500; color: var(--muted); margin-left: 4px; }
.jn-hero__calc { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
/* 一句话判断：状态底 + 状态点（不使用 color-mix，兼容微信 X5） */
.jn-note { position: relative; border-radius: 10px; padding: 10px 13px 10px 30px; margin-top: 10px;
  background: var(--surface-2); border: 1px solid var(--border);
  word-break: normal; overflow-wrap: break-word; }
.jn-note::before { content: ''; position: absolute; left: 13px; top: 18px; width: 8px; height: 8px; border-radius: 50%; background: var(--brand); }
.jn-note.good { background: var(--ok-bg); }
.jn-note.good::before { background: var(--ok); }
.jn-note.bad { background: var(--danger-bg); }
.jn-note.bad::before { background: var(--danger); }
.jn-note.flat::before { background: var(--faint); }
/* 页面摘要与完整弹窗共用正文排版，数字再按层级区分 */
.jn-note, .jn-sm__p, .f-insight-msg, .w-insight-msg, .as-insight-msg, .ta-insight-msg {
  font-size: 13.5px; line-height: 1.75; color: var(--text);
}
.insight-num { font-variant-numeric: tabular-nums; white-space: nowrap; }
.insight-num--core { font-size: 1.06em; font-weight: 850; }
.insight-num--secondary { color: var(--text-strong); font-weight: 750; }
.insight-num--latest { color: var(--text-strong); font-weight: 800; }
.insight-num--average { color: var(--muted); font-weight: 700; }
.insight-num--muted { color: var(--muted); font-weight: 700; }
.jn-delta .insight-num, .ta-compare-cell .insight-num { font-size: inherit; }
/* 核心结果与摘要徽章同语义：基金/体重红升绿降；资产/待办绿好红差 */
.f-insight-msg .insight-dir-up, .jn--fund .insight-dir-up { color: var(--up, var(--danger)); }
.f-insight-msg .insight-dir-down, .jn--fund .insight-dir-down { color: var(--down, var(--ok-text)); }
.w-insight-msg .insight-dir-up, .jn--weight .insight-dir-up { color: var(--danger); }
.w-insight-msg .insight-dir-down, .jn--weight .insight-dir-down { color: var(--ok-text); }
.as-insight-msg .insight-dir-up, .ta-insight-msg .insight-dir-up { color: var(--ok-text); }
.as-insight-msg .insight-dir-down, .ta-insight-msg .insight-dir-down { color: var(--danger); }
/* 基金 good/bad 表示“跑赢/低于均值”，不是普通好坏：背景与状态点同样红涨绿跌 */
.jn--fund .jn-note.good { background: var(--danger-bg); }
.jn--fund .jn-note.good::before { background: var(--up, var(--danger)); }
.jn--fund .jn-note.bad { background: var(--ok-bg); }
.jn--fund .jn-note.bad::before { background: var(--down, var(--ok-text)); }
/* 周期对比三格 */
.jn-deltas { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
.jn-delta { background: var(--surface-3); border-radius: 10px; padding: 10px 12px; min-width: 0; }
.jn-delta__l { font-size: 12px; color: var(--muted); }
.jn-delta__v { font-size: 17px; font-weight: 700; color: var(--text-strong); margin-top: 2px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.jn-delta__v .ar { font-size: 12px; font-weight: 700; margin-right: 2px; }
.jn-delta__v.is-up { color: var(--ok-text); }
.jn-delta__v.is-down { color: var(--danger); }
.jn-delta__v.is-money-pos { color: var(--danger); }   /* 基金红涨 */
.jn-delta__v.is-money-neg { color: var(--ok-text); }       /* 基金绿跌 */
.jn-delta__s { font-size: 11px; color: var(--muted); margin-top: 2px; line-height: 1.5; }
.jn-delta.is-off { opacity: .6; }
.jn-delta.is-off .jn-delta__v { color: var(--faint); font-size: 13.5px; font-weight: 600; padding: 2px 0; }
/* 基准指标行（与 .asset-metric 同语言） */
.jn-metrics { display: grid; gap: 9px; margin-top: 14px; }
.jn-metric { display: flex; justify-content: space-between; gap: 12px; padding-bottom: 9px;
  border-bottom: 1px solid var(--th-border); font-size: 13.5px; }
.jn-metric:last-child { padding-bottom: 0; border-bottom: 0; }
.jn-metric span { color: var(--muted); }
.jn-metric b { text-align: right; color: var(--text-strong); font-weight: 600; font-variant-numeric: tabular-nums; }
/* 基准行：橙色虚线段落标识（与曲线图均值线同色，沿用资产页 #f97316） */
.jn-metric--base span { color: var(--text); font-weight: 600; }
.jn-metric--base span::before { content: ''; display: inline-block; width: 14px; border-top: 2px dashed #f97316;
  margin-right: 7px; vertical-align: 3px; }
/* 曲线图图例：数据线 + 均值基准线 */
/* clear:both 防御 h2 内 float:right 控件（select/button）高度伸出标题区，把 BFC 容器挤窄 */
.jn-chart-legend { display: flex; gap: 16px; flex-wrap: wrap; clear: both; font-size: 12px; color: var(--muted); margin: 2px 0 8px; }
.jn-chart-legend .lg { display: inline-flex; align-items: center; gap: 6px; }
.jn-chart-legend i { display: inline-block; width: 18px; height: 0; border-top: 2.5px solid #667eea; border-radius: 2px; }
.jn-chart-legend i.avg { border-top: 2px dashed #f97316; }
.jn-chart-legend b { color: var(--text); font-weight: 600; font-variant-numeric: tabular-nums; }

/* 智能分析统一摘要骨架：基金/体重用灰壳（嵌白卡内），资产白卡内用 .jn-sm--bare 裸壳。
   骨架=标题行 + hero(核心差值大数字+语义结论芯片) + 模块可视化(双条/周期格) + 一句辅助；
   完整 hero/周期对比/基准指标仍收进「查看更多」弹窗。颜色语义跟随各模块约定（基金红涨绿跌、体重中性、资产绿好红差）。*/
.jn-sm { margin-top: 16px; background: var(--surface-2); border-radius: var(--r-md); padding: 14px 16px; }
.jn-sm--bare { background: none; border-radius: 0; padding: 0; margin-top: 12px; }
.jn-sm__head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.jn-sm__title { display: inline-flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 700; color: var(--text-strong); }
.jn-sm__title svg { color: var(--brand-text); flex: none; margin-right: 0 !important; }
.jn-sm__more { border: 0; background: none; padding: 2px; font-family: inherit; font-size: 12.5px; font-weight: 700;
  color: var(--brand-text); cursor: pointer; white-space: nowrap; -webkit-tap-highlight-color: transparent; }
.jn-sm__more:hover:not(:active) { text-decoration: underline; }
.jn-sm__acts { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
/* hero：核心差值大数字 + 语义结论芯片 */
.jn-sm__hero { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; margin-top: 11px; }
.jn-sm__num { font-size: 30px; font-weight: 850; letter-spacing: -.01em; line-height: 1.1;
  color: var(--text-strong); font-variant-numeric: tabular-nums; }
.jn-sm__num small { font-size: 13px; font-weight: 700; color: var(--muted); margin-left: 2px; }
.jn-sm__num.is-up { color: var(--ok-text); }
.jn-sm__num.is-down { color: var(--danger); }
.jn-sm__num.is-flat { color: var(--muted); }
.jn-sm__num.is-money-pos { color: var(--danger); }   /* 基金红涨 */
.jn-sm__num.is-money-neg { color: var(--ok-text); }   /* 基金绿跌 */
.jn-sm__chip { display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px;
  border-radius: 999px; font-size: 12px; font-weight: 700; white-space: nowrap; }
.jn-sm__chip--pos { background: var(--danger-bg); color: var(--danger); }
.jn-sm__chip--neg { background: var(--ok-bg); color: var(--ok-text); }
.jn-sm__chip--flat { background: var(--surface); color: var(--muted); }
.jn-sm--bare .jn-sm__chip--flat { background: var(--surface-2); }
/* 双条对比（基金/资产）：当前值 vs 基准均值，均值轨带 2px 基准刻度 */
.jn-sm__bars { display: grid; gap: 11px; margin-top: 14px; }
/* 单轨对比：两行数值标签 + 一条轨道（紫条=当前值，橙刻度=均值，越界即差距） */
.jn-sm__bars--single { gap: 4px 0; }
.jn-sm__bars--single .jn-sm-bar__track { margin-top: 4px; }
.jn-sm-bar__top { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; font-size: 12px; }
.jn-sm-bar__top .l { color: var(--muted); }
.jn-sm-bar__top .v { font-weight: 700; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.jn-sm-bar__track { position: relative; height: 6px; border-radius: 99px; background: var(--surface); overflow: hidden; }
.jn-sm--bare .jn-sm-bar__track { background: var(--surface-2); }
.jn-sm-bar__track--ref { overflow: visible; }
.jn-sm-bar__fill { position: absolute; top: 0; bottom: 0; left: 0; border-radius: 99px; }
.jn-sm-bar__fill--cur { background: linear-gradient(90deg, var(--brand), var(--brand-strong)); }
/* 均值刻度：以定位点居中，描一圈卡面色保证压在紫条/灰轨上都可辨 */
.jn-sm-bar__tick { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--warn); border-radius: 2px;
  transform: translateX(-1px); box-shadow: 0 0 0 1px var(--surface); }
/* 周期三格（体重：基数大日变小，等比双条失效，用方向格） */
.jn-sm__deltas { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 13px; }
.jn-sm-delta { background: var(--surface); border-radius: 10px; padding: 9px 11px; min-width: 0; }
.jn-sm--bare .jn-sm-delta { background: var(--surface-2); }
.jn-sm-delta__l { display: flex; justify-content: space-between; align-items: baseline; gap: 4px;
  font-size: 11px; color: var(--muted); }
.jn-sm-delta__d { color: var(--faint); font-variant-numeric: tabular-nums; white-space: nowrap; }
.jn-sm-delta__v { font-size: 16px; font-weight: 800; margin-top: 2px; color: var(--text-strong);
  font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.jn-sm-delta__v .ar { color: var(--muted); font-size: 12px; margin-right: 2px; }
.jn-sm-delta.is-off { opacity: .65; }
.jn-sm-delta.is-off .jn-sm-delta__v { color: var(--faint); font-size: 12.5px; font-weight: 600; }
.jn-sm__p { margin: 11px 0 0; }
.jn-sm .jn-members { margin-top: 12px; }
@media (max-width: 640px) {
  .jn-sm { padding: 12px 13px; }
  .jn-sm__num { font-size: 26px; }
  .jn-sm__deltas { gap: 6px; }
  .jn-sm-delta { padding: 8px 9px; }
  .jn-sm-delta__v { font-size: 14px; }
}
/* 完整分析在弹窗内呈现：去掉卡片态的虚线顶边与顶部留白 */
.modal-body .jn { margin-top: 0; padding-top: 0; border-top: 0; }

/* ===== 减肥竞赛弹窗（体重页 🏆 竞赛结果 · 名次卡/单项冠军/领奖台/胖行榜）===== */
.rc-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rc-controls .rc-spacer { flex: 1 1 auto; }
.rc-help { width: 26px; height: 26px; flex: none; display: inline-flex; align-items: center; justify-content: center;
  border: 0; background: var(--surface-2); color: var(--muted);
  border-radius: 50%; font-size: 13px; font-weight: 700; cursor: pointer; padding: 0; position: relative; }
.rc-help:hover:not(:active) { color: var(--brand-text); }
/* 视觉 26px 不变，::before 隐形热区扩到 32px（WCAG 2.5.8）；与 .as-formula-help 同尺寸同写法，双 class 共存无冲突 */
.rc-help::before { content: ''; position: absolute; top: 50%; left: 50%; width: 32px; height: 32px; transform: translate(-50%, -50%); }
.rc-dates { display: none; align-items: center; gap: 4px; font-size: 12px; color: var(--muted); }
.rc-dates.show { display: inline-flex; }
.rc-dates input { width: auto; padding: 4px 6px; font-size: 12px; }
.rc-sub { font-size: 12px; color: var(--muted); margin: 8px 0 12px; }
.rc-sub b { color: var(--text); font-weight: 600; }
.rc-avatar { border-radius: 50%; background: var(--hover-brand); color: var(--brand-text);
  display: inline-flex; align-items: center; justify-content: center; font-weight: 800; flex: none; }
.rc-tag { display: inline-block; font-size: 10px; line-height: 1; padding: 2px 5px; border-radius: 6px;
  vertical-align: 1px; margin-left: 3px; background: var(--surface-3); color: var(--muted); border: 0; }
.rc-tag--friend { background: var(--hover-brand); color: var(--brand-text); border-color: transparent; }
.rc-down { color: var(--ok-text); }
.rc-up { color: var(--danger); }
.rc-flat { color: var(--muted); font-weight: 700; }
/* 我的名次：紧凑横条（未入榜灰态），不抢领奖台焦点 */
.rc-me { display: flex; align-items: center; gap: 11px; background: var(--surface-2);
  border-radius: var(--r-md); padding: 11px 13px; margin-bottom: 18px; }
.rc-me__rank { font-size: 22px; font-weight: 850; color: var(--brand-text); line-height: 1;
  font-variant-numeric: tabular-nums; flex: none; }
.rc-me__rank small { font-size: 11px; font-weight: 700; color: var(--muted); }
.rc-me__mid { flex: 1; min-width: 0; }
.rc-me__name { font-size: 13px; font-weight: 700; color: var(--text-strong);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rc-me__bar { height: 3px; background: var(--border); border-radius: 99px; overflow: hidden; margin-top: 6px; }
.rc-me__bar i { display: block; height: 100%; background: var(--brand-strong); border-radius: 99px; }
.rc-me__stats { display: flex; gap: 12px; flex: none; text-align: right; }
.rc-me__stats .v { font-size: 14px; font-weight: 800; color: var(--text-strong); line-height: 1.1;
  font-variant-numeric: tabular-nums; }
.rc-me__stats .l { font-size: 10px; color: var(--muted); margin-top: 1px; }
.rc-me.is-off { opacity: .7; }
.rc-me.is-off .rc-me__rank { color: var(--faint); }
/* 分区小标题 */
.rc-sec { font-size: 11px; font-weight: 700; letter-spacing: .06em; color: var(--muted); margin: 0 2px 8px; }
/* 总榜前三领奖台：CSS 渐变金属环 + 头像名次角标（替代 emoji 奖牌），冠军恒在中间且突出 */
.rc-podium { display: flex; align-items: flex-end; gap: 10px; }
.rc-pcol { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; text-align: center; }
.rc-pcol__ring { position: relative; display: grid; place-items: center; border-radius: 50%; padding: 3px; }
.rc-pcol--1 .rc-pcol__ring { width: 74px; height: 74px;
  background: conic-gradient(from 210deg, #f6d47a, #d9a520, #b8860b, #f2c94c, #d9a520); }
.rc-pcol--2 .rc-pcol__ring { width: 58px; height: 58px;
  background: conic-gradient(from 210deg, #eef1f5, #c6ccd6, #9aa3b2, #e6eaf0, #c6ccd6); }
.rc-pcol--3 .rc-pcol__ring { width: 58px; height: 58px;
  background: conic-gradient(from 210deg, #e9b98d, #c08454, #9a5b27, #dd9a5f, #c08454); }
.rc-pcol__av { width: 100%; height: 100%; border-radius: 50%; display: grid; place-items: center;
  background: var(--hover-brand); color: var(--brand-text); font-weight: 800; font-size: 18px;
  box-shadow: inset 0 0 0 2px var(--surface); }
.rc-pcol--1 .rc-pcol__av { font-size: 24px; }
.rc-pcol__badge { position: absolute; right: -2px; bottom: -2px; min-width: 20px; height: 20px; padding: 0 5px;
  border-radius: 999px; display: grid; place-items: center; font-size: 11px; font-weight: 800; color: #fff;
  border: 2px solid var(--surface); box-shadow: 0 1px 2px rgba(0,0,0,.18); }
.rc-pcol--1 .rc-pcol__badge { background: linear-gradient(135deg, #e7b93b, #b8860b); }
.rc-pcol--2 .rc-pcol__badge { background: linear-gradient(135deg, #aeb6c2, #7a828f); }
.rc-pcol--3 .rc-pcol__badge { background: linear-gradient(135deg, #cf9468, #9a5b27); }
.rc-pcol__crown { position: absolute; top: -13px; left: 50%; transform: translateX(-50%); width: 0; height: 0;
  border-left: 8px solid transparent; border-right: 8px solid transparent; border-bottom: 11px solid #e7b93b; }
.rc-pcol__name { font-size: 13px; font-weight: 800; margin-top: 9px; color: var(--text-strong);
  max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 2px; }
.rc-pcol--1 .rc-pcol__name { color: var(--gold); }
.rc-pcol--2 .rc-pcol__name { color: var(--silver); }
.rc-pcol--3 .rc-pcol__name { color: var(--bronze); }
.rc-pcol__delta { font-size: 12.5px; font-weight: 800; margin-top: 2px; font-variant-numeric: tabular-nums; }
.rc-pcol__days { font-size: 10px; color: var(--muted); margin-top: 1px; }
.rc-pcol__base { margin-top: 9px; width: 100%; border-radius: 10px 10px 0 0; display: grid; place-items: center;
  padding: 6px 0 5px; background: var(--silver-bg); border: 1px solid rgba(120,130,145,.30); border-bottom: 0;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.5); }
.rc-pcol__base b { font-size: 15px; font-weight: 850; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.rc-pcol__base span { font-size: 9.5px; color: var(--muted); letter-spacing: .04em; }
.rc-pcol--1 .rc-pcol__base { height: 52px; background: var(--gold-bg);
  border-color: rgba(184,134,11,.42); box-shadow: inset 0 2px 0 rgba(184,134,11,.22); }
.rc-pcol--2 .rc-pcol__base { height: 38px; }
.rc-pcol--3 .rc-pcol__base { height: 26px; background: var(--bronze-bg); border-color: rgba(154,91,39,.30); }
html[data-theme="dark"] .rc-pcol__base { box-shadow: none; border-color: rgba(255,255,255,.14); }
html[data-theme="dark"] .rc-pcol--1 .rc-pcol__base { box-shadow: inset 0 2px 0 rgba(245,197,66,.25); border-color: rgba(245,197,66,.38); }
html[data-theme="eye"] .rc-pcol--1 .rc-pcol__base { box-shadow: inset 0 2px 0 rgba(138,100,16,.20); border-color: rgba(138,100,16,.38); }
.rc-podium-note { font-size: 11px; color: var(--muted); text-align: center; margin: 10px 0 0; }
/* 单项冠军：发丝线三格（与完整榜同一语言，弱化第三层信息） */
.rc-wins { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; margin: 2px 0 4px; }
.rc-win { padding: 9px 12px; min-width: 0; }
.rc-win + .rc-win { border-left: 1px solid var(--th-border); }
.rc-win__l { font-size: 11px; color: var(--muted); display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.rc-win__l svg { color: var(--muted); flex: none; }
.rc-win__v { font-size: 16px; font-weight: 800; color: var(--text-strong); margin: 3px 0 1px;
  font-variant-numeric: tabular-nums; white-space: nowrap; }
.rc-win__v small { font-size: 10.5px; font-weight: 700; color: var(--muted); margin-left: 1px; }
.rc-win__n { font-size: 11.5px; font-weight: 700; color: var(--brand-text);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rc-win--off .rc-win__v { color: var(--faint); font-size: 13px; }
.rc-win--off .rc-win__n { color: var(--faint); font-weight: 600; }
/* 完整榜单：iOS 发丝线列表（与基金持仓行同语言），去胖行卡与绝对定位进度条 */
.rc-list { margin-top: 6px; }
.rc-row { position: relative; display: flex; align-items: center; gap: 11px; padding: 11px 0; }
.rc-row + .rc-row::before { content: ''; position: absolute; top: 0; left: 44px; right: 0;
  border-top: 1px solid var(--th-border); }
.rc-rank { width: 22px; flex: none; text-align: center; font-size: 13px; font-weight: 850; color: var(--muted);
  font-variant-numeric: tabular-nums; }
.rc-rank--1 { color: var(--gold); }
.rc-rank--2 { color: var(--silver); }
.rc-rank--3 { color: var(--bronze); }
.rc-row .rc-avatar { width: 32px; height: 32px; font-size: 13px; }
.rc-row__who { flex: 1; min-width: 0; }
.rc-row__name { font-size: 13.5px; font-weight: 700; color: var(--text);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rc-row__meta { font-size: 10.5px; color: var(--muted); margin-top: 1px; }
.rc-row__delta { font-size: 13px; font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; }
.rc-row__score { font-size: 14px; font-weight: 850; color: var(--brand-text);
  width: 24px; flex: none; text-align: right; font-variant-numeric: tabular-nums; }
.rc-row.is-me .rc-row__name { color: var(--brand-text); }
.rc-row.is-top1 { background: rgba(245, 158, 11, 0.07); border-radius: 12px; padding: 11px 10px; }
.rc-award {
  display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 999px;
  font-size: 10px; font-weight: 700; background: var(--brand-soft); color: var(--brand-text);
  margin-left: 5px; vertical-align: middle;
}
.rc-award.is-warn { background: #FEF3C7; color: #B45309; }
[data-theme="dark"] .rc-award.is-warn { background: rgba(251, 191, 36, 0.16); color: #FBBF24; }
@media (max-width: 640px) {
  .rc-me { flex-wrap: wrap; gap: 8px; }
  .rc-me__stats { width: 100%; justify-content: space-between; text-align: left; padding-left: 33px; }
  .rc-pcol--1 .rc-pcol__ring { width: 64px; height: 64px; }
  .rc-pcol--2 .rc-pcol__ring, .rc-pcol--3 .rc-pcol__ring { width: 50px; height: 50px; }
  .rc-pcol__av { font-size: 15px; }
  .rc-pcol--1 .rc-pcol__av { font-size: 20px; }
}
/* 数据不足 / 空态 / 规则页 */
.rc-note { font-size: 11.5px; color: var(--muted); line-height: 1.7; padding: 9px 12px;
  background: var(--surface-2); border-radius: var(--r-md); }
.rc-note b { color: var(--text); font-weight: 700; }
.rc-empty { text-align: center; color: var(--muted); font-size: 13px; padding: 34px 12px; line-height: 1.9; }
.rc-rules h3 { font-size: 14px; font-weight: 800; color: var(--text-strong); margin: 14px 0 4px; }
.rc-rules h3:first-of-type { margin-top: 12px; }
.rc-rules p, .rc-rules li { font-size: 13px; color: var(--text); line-height: 1.75; margin: 0; }
.rc-rules ul { margin: 4px 0 0; padding-left: 18px; }
.rc-rules .formula { background: var(--surface-2); border-radius: 6px; padding: 1px 7px;
  font-size: 12px; font-variant-numeric: tabular-nums; }
@media (max-width: 640px) {
  .jn-head { flex-direction: column; align-items: stretch; gap: 10px; }
  .jn-members { width: 100%; }
  .jn-members button { flex: 1 1 auto; padding: 8px 10px; }
  .jn-hero__num { font-size: 28px; }
  .jn-hero__calc { flex: 1 1 100%; }
  /* 周期对比：三张卡片 → 三行（与基准指标同一语言，窄屏数字永不截断） */
  .jn-deltas { grid-template-columns: 1fr; gap: 0; margin-top: 12px; }
  .jn-delta { display: grid; grid-template-columns: minmax(0,1fr) auto;
    grid-template-areas: "l v" "s v"; align-items: center; gap: 1px 12px;
    background: none; border-radius: 0; padding: 10px 0; border-bottom: 1px solid var(--th-border); }
  .jn-delta:last-child { border-bottom: 0; }
  .jn-delta__l { grid-area: l; margin-top: 0; }
  .jn-delta__v { grid-area: v; margin-top: 0; font-size: 15px; white-space: normal; text-align: right; }
  .jn-delta__s { grid-area: s; margin-top: 1px; }
  .jn-delta.is-off .jn-delta__v { font-size: 13px; }
  .jn-metric { font-size: 13px; }
}
@media (prefers-reduced-motion: reduce) { .todo-row, .todo-check, .todo-check::after, .todo-caret { transition: none; } }
/* 子任务长按拖拽：拖动中的节点浮起，拖动期间全局禁选中并显示抓取光标 */
/* 长按拖起: 整行"浮离"列表 —— 多层阴影(环境投影 + 品牌色晕 + 2px 光环描边, 光环用 shadow 不占布局避免位移),
   轻微放大+倾斜模拟抓在手里; .todo-row 自带 transform .18s 过渡, 加 class 瞬间有"抬起"动画 */
.todo-node.dragging { opacity: .96; }
.todo-node.dragging > .todo-row {
  background: var(--surface); cursor: grabbing; position: relative; z-index: 8;
  border-color: var(--brand-border);
  transform: scale(1.02) rotate(-.5deg);
  box-shadow: 0 14px 30px rgba(31,35,41,.18), 0 4px 12px rgba(168,85,247,.20), 0 0 0 2px rgba(168,85,247,.22);
}
body.todo-dragging { user-select: none; -webkit-user-select: none; touch-action: none; cursor: grabbing; }
@media (prefers-reduced-motion: reduce) { .todo-node.dragging > .todo-row { transform: none; } }

/* ============ 待办卡片视图 ============ */
/* 卡片网格容器：一列排列，宽屏保持单列（避免顶层任务被切碎） */
.todo-cards { display: flex; flex-direction: column; gap: 11px; margin-top: 4px; }
/* 单张顶层卡片：顶部色带 + 内容区 + 底部操作 */
.todo-card {
  position: relative; background: var(--surface);
  border: 1px solid var(--border); border-radius: 14px;
  overflow: hidden; transition: box-shadow .18s, border-color .18s, transform .18s ease;
  cursor: default;
  --pri-band: #C9CCD6; /* 顶带色: 仅 .pri-0/1/2 用 border-top 画 3px; 无(-1)无 .pri 类, 不显色带只留 1px 边框 */
}
.todo-card.clickable { cursor: pointer; }
.todo-card.clickable:hover:not(:active) {
  box-shadow: 0 10px 24px rgba(124,58,237,.16);
  border-right-color: var(--brand-border);
  border-bottom-color: var(--brand-border);
  border-left-color: var(--brand-border);
  transform: translateY(-2px);
}
/* band 元素在卡片/手风琴均已隐藏, 色带改由 .pri-N 的 border-top 承担; 此基础规则仅占位, 正常不可见 */
.todo-card__band { height: 3px; background: #C9CCD6; margin: 0; }
/* 有优先级(低/中/高)才画 3px 顶带; 无(-1)无 .pri 类, 不画 */
/* 顶色带直接用 3px border-top：贴卡片最外缘、随 hover transform 一体（不用 ::before 错位） */
.todo-card.pri-2, .todo-card.pri-1, .todo-card.pri-0 { border-top: 3px solid var(--pri-band); }
.todo-card.pri-2 { --pri-band: #E0453E; }
.todo-card.pri-1 { --pri-band: #E5A113; }
.todo-card.pri-0 { --pri-band: #C9CCD6; }
/* 卡片内独立 band 隐藏: 色带已由上方 inset 内阴影承担。
   手风琴 .todo-bandcard 的 band 父元素不同, 不被此规则命中, 仍照常显示 */
.todo-card .todo-card__band { display: none; }
.todo-card.is-done { opacity: .78; background: var(--surface-done); }
.todo-card__body { padding: 12px 14px 9px; }
.todo-card__head { display: flex; align-items: flex-start; gap: 11px; }
.todo-card__title {
  flex: 1; min-width: 0; font-size: 16px; font-weight: 700; color: var(--text);
  line-height: 1.42; word-break: break-word;
}
.todo-card.is-done .todo-card__title { color: var(--faint); text-decoration: line-through; }
.todo-card__check {
  flex-shrink: 0; width: 24px; height: 24px; border-radius: 50%;
  border: 2px solid var(--check-ring); background: var(--surface); cursor: pointer; padding: 0;
  display: flex; align-items: center; justify-content: center; position: relative;
  transition: border-color .18s, background .18s;
}
.todo-card__check::before {
  content: ''; position: absolute; top: 50%; left: 50%;
  width: 44px; height: 44px; transform: translate(-50%, -50%);
}
.todo-card__check:hover:not(:active) { border-color: var(--brand-text); }
.todo-card__check.done { background: linear-gradient(135deg, #52c41a, #34b34a); border-color: #34b34a; }
.todo-card__check::after { content: '✓'; color: #fff; font-size: 14px; font-weight: 700; opacity: 0; transform: scale(.4); transition: .18s; }
.todo-card__check.done::after { opacity: 1; transform: scale(1); }
.todo-card__meta { display: flex; flex-wrap: wrap; gap: 5px 10px; margin-top: 6px; align-items: center; }
.todo-metatxt { font-size: 11.5px; font-weight: 500; color: var(--muted); white-space: nowrap; }
/* 分类胶囊（方案A）：透明底 + 细描边 + 柔和灰字，弱于日期 chip、不抢任务焦点；深浅背景适配 */
.todo-cat-chip {
  padding: 1px 10px; border-radius: 99px; border: 1px solid var(--cat-chip-line, rgba(30,40,60,.18));
  color: var(--cat-chip-fg, #7a808c);
}
[data-theme="dark"] .todo-cat-chip {
  --cat-chip-line: rgba(255,255,255,.22);
  --cat-chip-fg: rgba(255,255,255,.62);
}
.todo-card__note { margin-top: 6px; font-size: 13px; color: var(--muted-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 底部操作条：入口位置保持不变, 视觉收紧到 42px 高, 图标钮 36px 触控 */
.todo-card__foot {
  display: flex; align-items: center; justify-content: space-between;
  padding: 5px 8px 5px 6px; background: var(--surface-done); border-top: 1px solid var(--border);
}
.todo-card__ops { display: flex; gap: 1px; }
.todo-card__ops .todo-op { font-size: 16px; padding: 0; width: 38px; height: 36px; }
.todo-card__ops .todo-op svg { width: 18px; height: 18px; }
.todo-card__enter { color: var(--brand-text); font-size: 13px; font-weight: 700; user-select: none; padding: 7px 8px; border-radius: 9px; }
.todo-card__count { background: var(--hover-brand); color: var(--brand-text); font-weight: 600; }
.todo-card__count.done { background: var(--ok-bg); color: var(--ok-text); }

/* ===== 手机：卡片第二行右侧低调小图标 + 行右滑操作 ===== */
.todo-card__quick-spacer, .todo-card__quick { display: none; }
/* acts 默认不可见：滑动中/打开时才显示（不依赖 main 是否有底色） */
.todo-swipe__acts { display: none; }
@media (max-width: 640px) {
  /* 间距对齐速览视图（8px） */
  .todo-cards { gap: 8px; }
  .todo-bandcard { margin-bottom: 8px; }
  /* 第三行操作条移除（PC 不变） */
  .todo-card__foot { display: none; }
  /* ＋ / 👁 固定卡片右缘：无底色灰图标，按下才显色 */
  /* 无 chip 时 +/眼睛挂在标题行(.head)，给 head 定位上下文让按钮垂直居中 */
  .todo-card__head { position: relative; }
  /* 第二行：chips 内层横滑；meta 本身不滚，+ /眼睛作为常规流固定在右缘、所有卡片对齐 */
  .todo-card__meta { flex-wrap: nowrap; align-items: center; }
  .todo-card__meta-scroll {
    flex: 1 1 auto; min-width: 0; display: flex; flex-wrap: nowrap; gap: 5px 10px;
    overflow-x: auto; scrollbar-width: none; padding-bottom: 2px;
  }
  .todo-card__meta-scroll::-webkit-scrollbar { display: none; }
  .todo-card__meta-scroll > * { flex: 0 0 auto; white-space: nowrap; }
  .todo-card__quick-spacer { display: none; }
  .todo-card__quick {
    flex: none; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 50%;
    background: var(--surface); color: var(--faint); cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center; margin-left: 2px;
  }
  .todo-card__quick svg { width: 17px; height: 17px; pointer-events: none; }
  .todo-card__quick:active { background: var(--hover-bg); color: var(--brand-text); }
  /* 行右滑容器：acts 固定在右侧底层灰底，圆形彩钮；main 原内容平移 */
  .todo-swipe { position: relative; }
  .todo-swipe__acts {
    position: absolute; right: 0; top: 0; bottom: 0; z-index: 0;
    visibility: hidden;
    display: flex; align-items: center; gap: 10px; padding: 0 12px;
    background: var(--surface-2);
  }
  .todo-swipe.swiping .todo-swipe__acts,
  .todo-swipe.is-open .todo-swipe__acts { visibility: visible; }
  .todo-swipe__btn {
    flex: none; width: 54px; padding: 0; border: 0; background: none; color: var(--brand-text);
    cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 4px;
  }
  .todo-swipe__btn__c {
    flex: none; width: 52px; height: 52px; border-radius: 50%;
    background: var(--brand-strong); color: #fff;
    display: inline-flex; align-items: center; justify-content: center;
  }
  .todo-swipe__btn__c svg { width: 20px; height: 20px; pointer-events: none; }
  .todo-swipe__btn__t { font-size: 11px; font-weight: 600; line-height: 1; white-space: nowrap; }
  .todo-swipe__btn.danger { color: #e5484d; }
  .todo-swipe__btn.danger .todo-swipe__btn__c { background: #e5484d; }
  .todo-swipe__main {
    position: relative; z-index: 1; min-width: 0;
    /* pan-y：水平手势交给 JS，浏览器不接管（防误触发下拉刷新）；垂直滚动正常 */
    touch-action: pan-y;
    transition: transform .24s cubic-bezier(.25,.8,.3,1);
  }
  .todo-swipe__main.no-anim { transition: none; }
  .todo-swipe.is-open { z-index: 60; }
}

/* 内联子任务添加行: 卡片视图挂在卡片下方; 完整树视图挂在该行下方 */
.todo-inline-add {
  background: var(--surface); border: 1px solid var(--brand-border); border-left: 4px solid var(--brand);
  border-radius: 10px; padding: 10px 12px; margin: 6px 0 10px;
  display: flex; flex-direction: column; gap: 8px;
  box-shadow: 0 4px 16px rgba(168,85,247,.08);
  animation: todoInlineAddIn .18s ease-out;
}
@keyframes todoInlineAddIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
/* textarea 自身 min-height 由 JS autoGrowTextarea 控制(默认 44px), 这里不设 min-height 避免重复叠加 */
.todo-inline-add__title, .todo-inline-add__note {
  width: 100%; border: 1px solid var(--border); border-radius: 6px;
  padding: 8px 10px; font-size: 14px; font-family: inherit; resize: vertical;
  line-height: 1.5;
}
.todo-inline-add__title { font-weight: 600; }
.todo-inline-add__title:focus, .todo-inline-add__note:focus { outline: none; border-color: var(--brand-text); box-shadow: 0 0 0 2px rgba(168,85,247,.12); }
.todo-inline-add__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.todo-inline-add__actions .btn.sm { padding: 6px 16px; min-height: 34px; }
.todo-inline-add__hint { font-size: 12px; margin-left: auto; }

/* 详情页底部常驻"+ 添加子任务"行(MS To Do 风格): 折叠时是占位按钮, 展开时是内联输入 */
/* 详情页底部常驻"+ 添加子任务"占位行: 点击就地展开为紫边小卡片(在内容流中, 非悬浮) */
.todo-detail-adder { margin-top: 8px; }
.todo-detail-adder__placeholder {
  display: flex; align-items: center; gap: 8px;
  width: 100%; padding: 12px 14px; background: transparent;
  color: var(--brand-text);
  border: 1px dashed var(--brand-border); border-radius: 8px; cursor: pointer;
  font-size: 14px; text-align: left; transition: background .18s, border-color .18s;
  min-height: 44px;
}
/* 该占位始终在不透明白卡内部，用品牌紫色，不跟随直接落背景的 --onbg（否则深色实色下变白隐形） */
.todo-detail-adder__placeholder:hover:not(:active) {
  background: rgba(168,85,247,.08);
  border-color: var(--brand-text);
}
/* 全屏内 #todoTree 是透明容器：其中所有「添加子任务」占位（详情根级 + 各节点级，PC 节点级也显示）
   都直接落在全屏背景上，统一跟随 --onbg（深实色变白/浅实色变深/无背景回退品牌紫）。
   modal 任务详情的占位在 .modal-mask 白卡内、不在 #todoTree，保持品牌紫不受影响。 */
body.todo-fs-on #todoTree .todo-detail-adder__placeholder {
  color: var(--onbg, var(--brand-text));
  border-color: var(--onbg-soft, var(--brand-border));
}
body.todo-fs-on #todoTree .todo-detail-adder__placeholder:hover:not(:active) {
  background: var(--onbg-hover, rgba(168,85,247,.08));
  border-color: var(--onbg, var(--brand-text));
}
/* 例外: 完整树/手风琴/速览的顶层节点是不透明白卡(.todo-bandcard), 挂在卡内的节点级 adder
   不跟随 --onbg(深实色背景下白字落白底会隐形), 一律用品牌紫; 根级(直接落全屏背景)仍走上一条规则 */
body.todo-fs-on #todoTree .todo-bandcard .todo-detail-adder__placeholder {
  color: var(--brand-text);
  border-color: var(--brand-border);
}
body.todo-fs-on #todoTree .todo-bandcard .todo-detail-adder__placeholder:hover:not(:active) {
  background: rgba(168,85,247,.08);
  border-color: var(--brand-text);
}
.todo-detail-adder__plus { font-weight: 700; font-size: 18px; line-height: 1; }
.todo-detail-adder.editing .todo-detail-adder__placeholder { display: none; }
.todo-detail-adder__editor { display: none; }
.todo-detail-adder.editing .todo-detail-adder__editor {
  display: flex; flex-direction: column; gap: 8px;
  background: var(--surface); border: 1px solid var(--brand); border-radius: 8px;
  padding: 10px 12px; box-shadow: 0 4px 16px rgba(168,85,247,.08);
  animation: todoInlineAddIn .18s ease-out;
}
/* "添加到：xxx"面包屑: 行内卡片(.todo-inline-add)与主任务底部卡片(.todo-detail-adder)共用 */
.todo-add-crumb {
  display: flex; align-items: center; gap: 6px; flex-wrap: nowrap;
  font-size: 12.5px; color: var(--muted-2);
}
.todo-add-crumb > span { flex-shrink: 0; white-space: nowrap; }
.todo-add-crumb b { color: var(--brand-text); font-weight: 600; flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-add-crumb__reset {
  margin-left: auto; flex: 0 0 auto; cursor: pointer;
  border: 1px solid var(--border-strong); background: var(--surface); color: var(--muted-2);
  border-radius: 999px; font-size: 12px; padding: 1px 10px; line-height: 1.7;
  display: inline-flex; align-items: center; gap: 4px;
}
.todo-add-crumb__reset-x { flex-shrink: 0; }
.todo-add-crumb__reset-text { flex: 0 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; }
/* 标题过长: JS 检测溢出后加 is-compact, 按钮文字整体隐藏只留 ✕(避免出现半截文字) */
.todo-add-crumb.is-compact .todo-add-crumb__reset-text { display: none; }
.todo-add-crumb__reset:hover:not(:active) { border-color: var(--brand-text); color: var(--brand-text); }
.todo-detail-adder__title, .todo-detail-adder__note {
  width: 100%; border: 1px solid var(--border); border-radius: 6px;
  padding: 8px 10px; font-size: 14px; font-family: inherit; resize: vertical;
  line-height: 1.5;
}
.todo-detail-adder__title { font-weight: 600; }
.todo-detail-adder__title:focus, .todo-detail-adder__note:focus {
  outline: none; border-color: var(--brand-text); box-shadow: 0 0 0 2px rgba(168,85,247,.12);
}
.todo-detail-adder__row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.todo-detail-adder__row .btn.sm { padding: 6px 16px; min-height: 34px; }
.todo-detail-adder__hint { font-size: 12px; margin-left: auto; }
/* 完整树视图: 缩进在 .todo-row 的 margin-left 上、.todo-children 容器本身不缩进,
   挂在其内的添加框需补同级子行的缩进, 否则卡片向左突出(手风琴 .todo-acc__kids 自带 padding 无此问题);
   叶子首次添加动态挂到 wrap, 与叶子行对齐。排除手风琴/速览/根 bandcard(各自已有缩进规则) */
.todo-children > .todo-detail-adder { margin-left: calc((var(--depth, 0) + 1) * 26px); }
.todo-node:not(.todo-acc):not(.flat-group):not(.todo-bandcard) > .todo-detail-adder { margin-left: calc(var(--depth, 0) * 26px); }

/* 手机窄屏(≤640px): 按钮撑满一行更易点; 提示文单独一行不挤按钮 */
@media (max-width: 640px) {
  .todo-inline-add__actions,
  .todo-detail-adder__row {
    gap: 6px;
  }
  .todo-inline-add__actions .btn.sm,
  .todo-detail-adder__row .btn.sm {
    flex: 1 1 40%; padding: 10px 12px; min-height: 40px; font-size: 14px;
  }
  .todo-inline-add__hint,
  .todo-detail-adder__hint {
    flex: 1 0 100%; margin-left: 0; text-align: center; order: 99;
  }
}

/* ============ 面包屑（子任务详情页顶栏） ============ */
.todo-crumb {
  display: flex; align-items: center; gap: 10px; margin: 4px 0 12px;
  padding: 8px 12px; background: var(--surface-2); border-radius: 8px;
}
/* 面包屑左色带: 随主任务代表优先级(todoRootPri), 无优先级不显示; 配色同卡片顶带 */
.todo-crumb.pri-2, .todo-crumb.pri-1, .todo-crumb.pri-0 { border-left: 4px solid var(--pri-band); }
.todo-crumb.pri-2 { --pri-band: #E0453E; }
.todo-crumb.pri-1 { --pri-band: #E5A113; }
.todo-crumb.pri-0 { --pri-band: #C9CCD6; }
/* 详情·各自截止: 有自身截止日期的子任务才在本行挂左色带(自身优先级), 配色同卡片顶带 */
.todo-row--priband.pri-2, .todo-row--priband.pri-1, .todo-row--priband.pri-0 { border-left: 3px solid var(--pri-band); }
.todo-row--priband.pri-2 { --pri-band: #E0453E; }
.todo-row--priband.pri-1 { --pri-band: #E5A113; }
.todo-row--priband.pri-0 { --pri-band: #C9CCD6; }
.todo-crumb__back {
  border: 1px solid var(--border); background: var(--surface); color: var(--brand-text); cursor: pointer;
  padding: 5px 12px; border-radius: 999px; font-size: 13px;
}
.todo-crumb__back:hover:not(:active) { background: var(--hover-brand); }
.todo-crumb__title { flex: 1; min-width: 0; font-size: 14px; font-weight: 700; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ============ 按钮 busy 状态（点击后立即禁用防重） ============ */
/* opacity + wait 光标; 文字由 JS 换成"处理中…" 已足够明显, 不再叠加 ::after */
button[data-busy] { opacity: .55; cursor: wait; pointer-events: none; }

/* ============ 待办全屏模式（三态循环：default → 卡片全屏 → 完整树全屏） ============ */
/* 全屏容器：默认 display:none, 由 JS 根据 _todoView 决定显隐 */
.todo-fullscreen {
  display: none;
  position: fixed; inset: 0; z-index: 1000;
  background: var(--bg);
  flex-direction: row;
}
/* body 加 todo-fs-on 时：隐藏 topbar 与页面所有 .card, 显示全屏容器 */
body.todo-fs-on { overflow: hidden; }
body.todo-fs-on .app-side,
body.todo-fs-on .impersonate-banner { display: none !important; }
body.todo-fs-on .container > .card { display: none !important; }
body.todo-fs-on .todo-fullscreen { display: flex; }

/* ============ 全屏首屏 loading（结构见 pages.js TODO_FS_LOADING_HTML） ============
   boot 纸飞机环: HTML 直出即自启动(200ms CSS 延迟淡入, 快请求在淡入前被 is-done 摘除→无感);
   冷启动期间 body.todo-fs-boot 隐藏全局遮罩, 由全屏内动画承接。
   状态切换: is-skel=卡片骨架 / is-fail=失败态 / is-done=终态隐藏（assets.js todoFsBoot*）。 */
body.todo-fs-boot #globalLoading { display: none !important; }
.todo-fs-main { position: relative; }
.todo-fs-main {
  --fs-ring-from: #7C5CFF; --fs-ring-to: #FF7A59;
  --fs-ring-dot: #FF7A59; --fs-dot-glow: rgba(255,122,89,.55);
  --fs-plane-fill: #fff; --fs-plane-stroke: #7C5CFF;
  --fs-bar-track: rgba(124,92,255,.16);
}
[data-theme="dark"] .todo-fs-main {
  --fs-ring-from: #b18cff; --fs-ring-to: #ff9f85;
  --fs-ring-dot: #ff8a6b; --fs-dot-glow: rgba(255,138,107,.45);
  --fs-plane-fill: #22242e; --fs-plane-stroke: #e9e4ff;
  --fs-bar-track: rgba(255,255,255,.14);
}
/* 深实色背景: 环转白、晨光点转暖白; 白机配深色半透描边(压在白环上时仍可分)。
   mint/sky 是浅实色, 沿用默认品牌紫环。 */
html[data-bg="solid-indigo"] body.todo-fs-on .todo-fs-main,
html[data-bg="solid-steel"] body.todo-fs-on .todo-fs-main,
html[data-bg="solid-teal"] body.todo-fs-on .todo-fs-main,
html[data-bg="solid-green"] body.todo-fs-on .todo-fs-main,
html[data-bg="solid-brown"] body.todo-fs-on .todo-fs-main,
html[data-bg="solid-rose"] body.todo-fs-on .todo-fs-main,
html[data-bg="solid-purple"] body.todo-fs-on .todo-fs-main,
html[data-bg="solid-slate"] body.todo-fs-on .todo-fs-main {
  --fs-ring-from: #fff; --fs-ring-to: rgba(255,255,255,.45);
  --fs-ring-dot: #ffd2c2; --fs-dot-glow: rgba(255,190,160,.7);
  --fs-plane-fill: #fff; --fs-plane-stroke: rgba(30,20,60,.28);
  --fs-bar-track: rgba(255,255,255,.28);
}
/* loading 层: 盖在 fs-top 以下的主区; #todoTree 由 applyTodoView append 在后, z-index 保证 loading 在上 */
.todo-fs-loading { position: absolute; z-index: 6; left: 0; right: 0; top: 62px; bottom: 0; padding: 0 16px; }
.todo-fs-loading.is-done { display: none; }
.fs-load-boot, .fs-load-skel, .fs-load-fail { display: none; }
/* boot 纸飞机环: 居中, 200ms 后才淡入（快请求无感）, SMIL 飞行由 SVG 自驱动 */
.todo-fs-loading .fs-load-boot {
  display: flex; position: absolute; inset: 0; flex-direction: column;
  align-items: center; justify-content: center; padding-bottom: 12vh;
  opacity: 0; animation: fsBootIn .18s ease-out .2s forwards;
}
@keyframes fsBootIn { to { opacity: 1; } }
.fs-orbit-dot { filter: drop-shadow(0 0 6px var(--fs-dot-glow)); }
.fs-boot-text { margin-top: 14px; font-size: 13px; font-weight: 600; color: var(--onbg, var(--muted)); }
/* 慢网(≥3s)兜底进度条: 纯 CSS 延时, is-done 时随层一起消失 */
.fs-boot-bar {
  width: 132px; height: 3px; margin-top: 16px; border-radius: 2px; overflow: hidden;
  background: var(--fs-bar-track); opacity: 0; animation: fsBarShow .2s ease 3s forwards;
}
.fs-boot-bar i {
  display: block; height: 100%; width: 0;
  background: linear-gradient(90deg, #FF7A59, #A855F7, #3B82F6); border-radius: 2px;
  animation: fsBarCrawl 2.6s cubic-bezier(.25,.7,.35,1) 3s forwards;
}
@keyframes fsBarShow { to { opacity: 1; } }
@keyframes fsBarCrawl { 0% { width: 0; } 70% { width: 72%; } 100% { width: 90%; } }
/* skel 卡片骨架: 同卡宽同圆角的低承诺预告, 品牌紫微光斜扫 */
.todo-fs-loading.is-skel .fs-load-skel { display: block; opacity: 1; }
.fs-load-skel { opacity: 0; transition: opacity .18s ease-out; }
.todo-fs-loading.is-skel .fs-load-boot,
.todo-fs-loading.is-fail .fs-load-boot,
.todo-fs-loading.is-fail .fs-load-skel { display: none; }
.fs-skel-card {
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-lg);
  padding: 14px; margin-bottom: 10px; position: relative; overflow: hidden;
  box-shadow: 0 1px 3px rgba(20,16,50,.06);
}
.fs-skel-card::after {
  content: ''; position: absolute; inset: 0;
  background: linear-gradient(100deg, transparent 38%, rgba(124,92,255,.09) 50%, transparent 62%);
  transform: translateX(-100%); animation: fsSkelSweep 1.7s cubic-bezier(.4,0,.2,1) infinite;
}
@keyframes fsSkelSweep { 0% { transform: translateX(-100%); } 55%,100% { transform: translateX(100%); } }
.fs-skel-line { height: 11px; border-radius: 6px; background: var(--surface-2); }
.fs-skel-line + .fs-skel-line { margin-top: 11px; }
.fs-skel-line.w40 { width: 40%; } .fs-skel-line.w60 { width: 60%; } .fs-skel-line.w90 { width: 90%; }
.fs-skel-chips { display: flex; gap: 6px; margin-top: 13px; }
.fs-skel-chips span { height: 22px; width: 72px; border-radius: 8px; background: var(--surface-2); }
.fs-skel-chips span:last-child { width: 88px; }
/* fail 失败态 */
.todo-fs-loading.is-fail .fs-load-fail {
  display: flex; position: absolute; inset: 0; flex-direction: column;
  align-items: center; justify-content: center; gap: 14px;
}
.fs-fail-msg { color: var(--muted); font-size: 14px; text-align: center; padding: 0 24px; }
/* 列表首帧错峰落位: 仅前 6 个直接子节点, 由 todoFsBootFinish 挂类一次 */
#todoTree.fs-boot-in > *:nth-child(-n+6) { animation: fsCardIn .34s cubic-bezier(.16,1,.3,1) both; }
#todoTree.fs-boot-in > *:nth-child(2) { animation-delay: 55ms; }
#todoTree.fs-boot-in > *:nth-child(3) { animation-delay: 110ms; }
#todoTree.fs-boot-in > *:nth-child(4) { animation-delay: 165ms; }
#todoTree.fs-boot-in > *:nth-child(5) { animation-delay: 220ms; }
#todoTree.fs-boot-in > *:nth-child(6) { animation-delay: 275ms; }
@keyframes fsCardIn { from { opacity: 0; transform: translateY(10px); filter: blur(6px); } to { opacity: 1; transform: none; filter: none; } }

/* 普通文档流页面(登录/系统设置/体重/资产公开填写等非弹窗表单): 键盘弹起时底部预留键盘高度,
   短表单也能把输入框滚到键盘上方。弹窗(.modal-mask 由 JS 几何对齐)与待办全屏(.todo-fs-main
   自身 padding)另有避让; 弹窗打开时 body.no-scroll 为 position:fixed, 此项不影响弹窗布局。
   PC/无键盘时 --kb-inset 为 0, 无副作用。 */
body { padding-bottom: var(--kb-inset, 0px); }
/* 主区域：右侧填满 */
/* touch-action: pan-y 显式放行纵向触摸滚动: 弹窗打开期间 body.no-scroll 生效,
   祖先 touch-action 会连带禁用后代滚动容器的手势, 这里显式声明保证卡片/树列表始终可上下滑动 */
.todo-fs-main {
  flex: 1; min-width: 0;
  display: flex; flex-direction: column;
  /* 底部 padding 随软键盘高度(--kb-inset, JS 据 visualViewport 写入)增大, 内联添加框不被键盘盖住 */
  padding: 12px 16px calc(16px + var(--kb-inset, 0px));
  overflow-y: auto;
  touch-action: pan-y;
  overscroll-behavior: contain;
}
/* 主区域顶部一行：抽屉按钮 + 标题 + 视图切换按钮 */
/* transition + 背景色: 为手机端 sticky 时的过渡隐藏做铺垫; PC 无影响 */
/* 手风琴/速览主区不铺底、不磨砂（透明）：与卡片/完整树/时间轴一致，卡片间隙露出统一全屏背景。
   内容都在不透明卡片内（手风琴 .todo-bandcard、速览 .tl-card-list 独立卡），无需主区白面/磨砂。 */
.todo-fs-top {
  display: flex; align-items: center; gap: 10px; margin-bottom: 10px;
  padding: 8px 10px; border: 1px solid var(--border); border-radius: 12px;
  background: var(--surface);
  transition: transform .22s ease, opacity .22s ease;
}
/* 选背景时顶栏仍为不透明柔和白（不做半透磨砂），无背景同样 */
.todo-fs-title { flex: 1; min-width: 0; font-size: 16px; font-weight: 800; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }
/* 全屏顶栏一行: 目录 / 视图切换 / 隐藏已完成 / 退出（公开页在目录后多一个 ＋ 图标钮） */
.todo-fs-hide { display: inline-flex; align-items: center; gap: 4px; font-size: 12.5px; color: var(--label); font-weight: normal; cursor: pointer; white-space: nowrap; flex-shrink: 0; }
.todo-fs-hide input[type="checkbox"] { width: auto; margin: 0; accent-color: var(--brand-text); }
.fs-iconbtn {
  width: 38px; height: 38px; flex-shrink: 0; padding: 0;
  border: 1px solid var(--border); border-radius: 11px;
  background: var(--surface); color: var(--label);
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.fs-iconbtn svg { width: 18px; height: 18px; }
/* 视图切换：带文字的图标按钮，底色/边框/圆角与分类/添加钮同款；
   当前视图图标 + 当前视图名，点击在循环内前进一步 */
.fs-segbtn {
  height: 38px; padding: 0 12px; flex: 1; min-width: 0;
  border: 1px solid var(--border); border-radius: 11px;
  background: var(--surface); color: var(--label);
  font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; white-space: nowrap; gap: 5px;
}
/* hover 反馈仅真实鼠标设备：触摸点击后 :hover 会粘住、灰背景残留 */
@media (hover: hover) {
  .fs-segbtn:hover:not(:active) { background: var(--hover-bg); border-color: var(--border-strong); }
}
.fs-segbtn svg { width: 18px; height: 18px; flex: none; }
.fs-segbtn-name { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.fs-exitbtn {
  height: 36px; padding: 0 12px; flex-shrink: 0;
  border: 1px solid var(--danger); border-radius: 10px;
  background: var(--surface); color: var(--danger);
  font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
}
.fs-exitbtn:hover:not(:active) { background: var(--danger-bg); }

/* 手机端详情→清单：详情卡片右滑退出、清单自左滑入（PC 无动画，瞬时切换） */
@keyframes todoExitRight {
  from { transform: translateX(0); opacity: 1; }
  to { transform: translateX(28%); opacity: .15; }
}
@keyframes todoEnterFromLeft {
  from { transform: translateX(-12%); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}
@media (max-width: 640px) {
  .todo-view-exit { animation: todoExitRight .24s ease forwards; }
  .todo-view-enter { animation: todoEnterFromLeft .26s ease; }
}

/* 清单→详情转场：先播一帧旧列表退出再同步重建、重建完详情进入，消除点击整卡后"无反馈卡顿"。
   PC 轻淡入淡出；手机带方向滑动，与详情→清单的返回动画(todoExitRight/todoEnterFromLeft)对称。 */
@keyframes todoPushOut {
  from { transform: translateX(0); opacity: 1; }
  to { transform: translateX(-12%); opacity: .2; }
}
@keyframes todoPushIn {
  from { transform: translateX(16%); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}
@keyframes todoDetailFadeOut {
  from { opacity: 1; }
  to { opacity: .35; }
}
@keyframes todoDetailFadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
.todo-detail-push-out { animation: todoDetailFadeOut .14s ease forwards; }
.todo-detail-push-in { animation: todoDetailFadeIn .18s ease; }
@media (max-width: 640px) {
  .todo-detail-push-out { animation: todoPushOut .2s ease forwards; }
  .todo-detail-push-in { animation: todoPushIn .24s ease; }
}

/* ============ 滴答风格待办新建 sheet ============ */
.tform { font-size: 14px; color: var(--text); }
.tform-title {
  width: 100%; resize: none;
  font-size: 15px; font-weight: 400; line-height: 1.5;
  margin-bottom: 5px; /* 覆盖全局 textarea margin-bottom:12px；padding/border/background 走全局普通输入框 */
}
.tform-title::placeholder { color: var(--faint, var(--muted)); font-weight: 400; }
/* contenteditable 新建标题：value 由 JS 适配，外观沿用对应原生输入框 */
.todo-title-editor {
  display: block; width: 100%; box-sizing: border-box; margin: 0;
  color: var(--text); background: var(--input-bg);
  white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word;
  outline: none; cursor: text;
}
.todo-title-editor.is-empty::before {
  content: attr(data-placeholder); color: var(--muted);
  pointer-events: none; font-weight: 400;
}
.tform-title.todo-title-editor {
  border: 1px solid var(--border-input); border-radius: 8px;
  padding: 9px 12px; margin-bottom: 5px;
}
.tform-title.todo-title-editor:focus {
  border-color: var(--brand-text); background: var(--surface);
  box-shadow: 0 0 0 3px var(--brand-tint);
}
.todo-date-token {
  display: inline-flex; align-items: center; gap: 2px; vertical-align: baseline;
  margin: 0 2px; padding: 1px 3px 1px 7px; border: 1px solid var(--brand-border);
  border-radius: 7px; background: var(--brand-tint); color: var(--brand-text);
  font-size: .86em; font-weight: 600; line-height: 1.45; white-space: nowrap;
  user-select: none; -webkit-user-select: none;
}
.todo-date-token__label { pointer-events: none; }
::highlight(todo-date-preview) {
  background-color: var(--brand-tint);
  color: var(--brand-text);
}
.todo-date-token .todo-date-token__x {
  display: inline-flex; align-items: center; justify-content: center;
  width: 20px; height: 20px; min-width: 20px; min-height: 0; margin: 0; padding: 0;
  border: 0; border-radius: 50%; background: transparent; color: inherit;
  font-size: 14px; font-weight: 400; line-height: 1; cursor: pointer;
}
.todo-date-token .todo-date-token__x:hover:not(:active) { background: var(--brand-border); }
.tform-desc {
  display: block; width: 100%; text-align: left; border: 0; background: transparent;
  color: var(--label); font-size: 15px; font-family: inherit; padding: 1px 0; cursor: pointer;
}
/* 展开/已填备注：同为深灰，加粗提示有内容，与任务正文（--text）明确区分 */
.tform-desc.is-on, .tform-desc.has { color: var(--label); font-weight: 600; }
.tform-descwrap { margin-bottom: 4px; }
.tform-descwrap textarea {
  width: 100%; border: 1px solid var(--border); border-radius: 12px;
  padding: 10px 12px; resize: vertical; min-height: 72px; font-family: inherit; font-size: 14px; line-height: 1.6;
  margin-bottom: 0; /* 覆盖全局 textarea margin-bottom:12px */
  color: var(--label); /* 备注文字灰色，焦点态也保持，与任务正文区分 */
}
.tform-descwrap textarea::placeholder { color: var(--muted); }
/* 值载体原生控件：视觉隐藏但仍可被 JS 赋值/触发 */
.tform-native {
  position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none;
  overflow: hidden; clip: rect(0 0 0 0);
}
/* 底部栏外壳：通宽 hairline 分隔；保存钮固定在壳右侧，不随图标滑动 */
.tform-barwrap {
  display: flex; align-items: center; gap: 9px;
  margin: 5px -16px 0; padding: 5px 16px 2px;
  border-top: 1px solid var(--border);
}
/* 图标滚动区：占满左侧、横向滑动、无滚动条；PC 鼠标按住拖拽（grab 光标，按钮自身仍 pointer） */
.tform-bar {
  flex: 1; min-width: 0;
  display: flex; align-items: center; gap: 4px;
  overflow-x: auto; scrollbar-width: none; cursor: grab;
}
.tform-bar.dragging { cursor: grabbing; user-select: none; }
.tform-bar::-webkit-scrollbar { display: none; }
.tf-ic {
  flex: 0 0 auto; display: inline-flex; align-items: center; gap: 5px;
  height: 34px; padding: 0 8px; border: 0; border-radius: 9px;
  background: transparent; color: var(--muted-2, var(--muted));
  font-family: inherit; cursor: pointer;
}
.tf-ic svg { width: 20px; height: 20px; }
.tf-ic__t { font-size: 13px; white-space: nowrap; }
.tf-ic.is-on { color: var(--brand-text); background: var(--hover-brand); }
.tf-ic.is-disabled { opacity: .3; pointer-events: none; }
/* 闹钟清除小叉：仅设置闹钟后出现 */
.tf-alarm-x {
  flex: 0 0 auto; display: none; width: 20px; height: 20px; padding: 0;
  border: 0; border-radius: 50%; background: var(--surface-2);
  color: var(--muted); font-size: 10px; line-height: 1;
  align-items: center; justify-content: center; cursor: pointer; position: relative;
}
/* 视觉 20px 不变，::before 隐形热区扩到 32px（WCAG 2.5.8） */
.tf-alarm-x::before { content: ''; position: absolute; top: 50%; left: 50%; width: 32px; height: 32px; transform: translate(-50%, -50%); }
.tf-alarm-x.show { display: inline-flex; }
.tf-alarm-x:active { color: var(--danger); background: var(--hover-brand); }
/* 各自截止：勾选框形式（真 checkbox 隐藏在 label 内，box 为视觉载体） */
.tf-cd {
  flex: 0 0 auto; display: inline-flex; align-items: center; gap: 7px;
  height: 34px; padding: 0 10px 0 8px; border-radius: 9px;
  color: var(--muted-2, var(--muted)); cursor: pointer;
}
.tf-cd__box {
  width: 21px; height: 21px; border: 1.8px solid currentColor; border-radius: 6px;
  display: inline-flex; align-items: center; justify-content: center; flex: none;
}
.tf-cd__box svg { width: 13px; height: 13px; color: #fff; opacity: 0; }
.tf-cd.is-on { color: var(--brand-text); background: var(--hover-brand); }
.tf-cd.is-on .tf-cd__box { background: var(--brand); border-color: var(--brand-text); }
.tf-cd.is-on .tf-cd__box svg { opacity: 1; }
.tf-cd__t { font-size: 13px; white-space: nowrap; }
/* 图标设置条：横向滑动 chips，负 margin 通宽 */
.tf-strip {
  display: none; align-items: center; gap: 8px; overflow-x: auto;
  margin: 10px -16px 0; padding: 0 16px 2px; scrollbar-width: none; cursor: grab;
}
.tf-strip.dragging { cursor: grabbing; user-select: none; }
.tf-strip.show { display: flex; }
.tf-strip::-webkit-scrollbar { display: none; }
.tf-strip-label { flex: 0 0 auto; font-size: 13px; color: var(--muted); }
.tf-strip-sep { flex: 0 0 auto; width: 1px; height: 18px; background: var(--border); margin: 0 3px; }
.tf-chip2 {
  flex: 0 0 auto; border: 1px solid var(--border); background: var(--surface); color: var(--text);
  border-radius: 999px; padding: 5px 12px; font-size: 13px; font-family: inherit; cursor: pointer; white-space: nowrap;
  display: inline-flex; align-items: center;
}
.tf-chip2.is-on { border-color: var(--brand-text); color: var(--brand-text); background: var(--hover-brand); }
/* 重复自定义：搬到 strip 末尾内联显示，不再独占整行 */
#tfRecurCustomRow { flex: 0 0 auto; display: none; }
#tfRecurCustomRow.show { display: inline-flex; }
/* 分类 chips：宽度随内容，由父 strip 统一横滑（不嵌套滚动） */
#tfCatChips { display: inline-flex; gap: 8px; flex: 0 0 auto; }
/* 新建分类：原地输入 chip */
.tf-catnew { display: none; align-items: center; gap: 6px; flex: 0 0 auto; }
.tf-catnew.show { display: inline-flex; }
.tf-catnew input {
  width: 12ch; min-width: 12ch; border: 1px solid var(--brand); border-radius: 999px;
  padding: 5px 12px; font-size: 13px; outline: none; font-family: inherit;
  height: auto; box-sizing: border-box; margin: 0;
}
/* 新建分类输入框旁的圆形 ＋ 确认钮（与回车等效） */
.tf-catnew-ok {
  flex: 0 0 auto; width: 30px; height: 30px; border-radius: 999px;
  border: 0; padding: 0; margin: 0;
  background: var(--brand-strong); color: #fff; font-size: 17px; line-height: 1;
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.tf-catnew-ok:active { transform: scale(.92); }
/* 优先级 chip 内颜色点（i 默认 inline 不生效尺寸，须 inline-block） */
.tf-chip2 .todo-priority-dot {
  display: inline-block; width: 8px; height: 8px; border-radius: 50%;
  margin-right: 6px; vertical-align: -1px; flex: none;
}
/* 新建按钮/输入框同位切换容器（须垂直居中，否则输入框与按钮错位上移） */
.tf-catswitch { flex: 0 0 auto; display: inline-flex; align-items: center; }
/* 勾选各自截止：日期与闹钟图标隐藏，后续图标自动补位 */
.tform.cd-on .tf-dueitem { display: none; }
/* 保存钮：文字按钮，品牌填充，固定在底部栏外壳最右（不随图标滚动） */
.tf-save {
  flex: 0 0 auto;
  height: 34px; padding: 0 18px;
  border: 0; border-radius: 9px;
  background: var(--brand-strong); color: #fff;
  font-family: inherit; font-size: 14px; font-weight: 600;
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.tf-save:active { transform: scale(.96); }
/* ============ 日期选择器（独立浮层，叠在弹窗之上：手机底部 sheet / PC 居中） ============ */
.tdp-mask {
  position: fixed; inset: 0; z-index: 10030;
  background: rgba(0,0,0,.35);
  display: flex; align-items: center; justify-content: center; padding: 40px 16px;
  animation: tdpFade .18s ease;
}
.tdp-box {
  background: var(--surface); border-radius: 18px; width: 100%; max-width: 340px;
  box-shadow: 0 12px 44px rgba(0,0,0,.24); overflow: hidden;
  animation: tdpIn .2s ease; transition: transform .18s ease;
}
.tdp-handle {
  display: none; width: 36px; height: 4px; border-radius: 999px;
  background: var(--border-strong); margin: 8px auto 0;
}
.tdp-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 12px 16px; border-bottom: 1px solid var(--th-border);
  font-size: 15px; font-weight: 600; color: var(--text);
}
.tdp-head__info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.tdp-head__title { font-size: 15px; font-weight: 700; color: var(--text); line-height: 1.25; }
.tdp-head__sub { font-size: 12px; font-weight: 500; color: var(--brand-text); line-height: 1.25; }
.tdp-head__sub.is-empty { color: var(--muted); }
.tdp-head__acts { display: flex; align-items: center; gap: 8px; flex: none; }
.tdp-clear {
  border: none; background: var(--surface-2); color: var(--muted); border-radius: 999px;
  padding: 5px 11px; font-size: 12.5px; font-weight: 500; font-family: inherit; cursor: pointer;
}
.tdp-clear:hover:not(:active) { background: var(--hover-bg); color: var(--text); }
.tdp-clear:active { transform: scale(.95); }
.tdp-x {
  border: none; background: var(--surface-2); color: var(--muted);
  width: 28px; height: 28px; border-radius: 50%; padding: 0; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 18px; line-height: 1; font-family: inherit;
}
.tdp-x:active { transform: scale(.92); }
.tdp-body { padding: 12px 14px 14px; }
@keyframes tdpFade { from { opacity: 0; } }
@keyframes tdpIn { from { opacity: 0; transform: translateY(8px) scale(.98); } }
.tdp-nav { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 2px 0 10px; }
.tdp-nav__btn {
  flex: none; width: 32px; height: 32px; padding: 0;
  border: 1px solid var(--border); border-radius: 8px;
  background: var(--surface); color: var(--text);
  font-size: 17px; line-height: 1; font-family: inherit; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
}
.tdp-nav__btn:hover:not(:active) { background: var(--hover-brand); }
.tdp-nav__title { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; color: var(--text); min-width: 0; }
.tdp-today-now {
  flex: none; border: 1px solid var(--brand); border-radius: 999px; padding: 2px 9px;
  background: var(--surface); color: var(--brand-text);
  font-size: 12px; line-height: 1.4; font-family: inherit; cursor: pointer; white-space: nowrap;
}
.tdp-today-now:hover:not(:active) { background: var(--hover-brand); }
.tdp-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; touch-action: pan-y; }
.tdp-dow { text-align: center; font-size: 12px; color: var(--muted); padding: 2px 0 6px; }
/* 标题年/月：可点切换到对应选择视图 */
.tdp-nav__pick {
  border: none; background: none; padding: 2px 7px; margin: 0; border-radius: 8px;
  color: inherit; font-family: inherit; font-size: 15px; font-weight: 600; line-height: 1.4; cursor: pointer;
}
.tdp-nav__pick:hover:not(:active) { background: var(--hover-brand); color: var(--brand-text); }
/* 月/年选择：4 列宽格，不沿用圆形日格 */
.tdp-mgrid, .tdp-ygrid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.tdp-mgrid .tdp-cell, .tdp-ygrid .tdp-cell {
  aspect-ratio: 1.9; border-radius: 10px; font-size: 13.5px;
}
.tdp-cell {
  aspect-ratio: 1; min-height: 38px; width: 100%; padding: 0;
  border: none; border-radius: 50%; background: transparent;
  color: var(--text); font-size: 14px; font-family: inherit; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  transition: background .12s, transform .1s;
}
.tdp-cell:hover:not(:active) { background: var(--hover-brand); }
.tdp-cell:active { transform: scale(.91); }
.tdp-cell.is-wknd:not(.is-sel):not(.is-today):not(.is-out) { color: var(--muted); }
.tdp-cell.is-out { color: var(--muted); opacity: .4; }
.tdp-cell.is-today { color: var(--brand-text); box-shadow: inset 0 0 0 1.5px var(--brand); font-weight: 700; }
.tdp-cell.is-today:hover:not(:active) { background: var(--hover-brand); }
.tdp-cell.is-sel { background: var(--brand-strong); color: #fff; font-weight: 700; }
.tdp-cell.is-sel.is-today { color: #fff; box-shadow: none; }
.tdp-cell.is-sel:hover:not(:active) { background: var(--brand-strong); filter: brightness(1.08); }
.tdp-foot { display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; padding: 12px 0 2px; }
.tdp-quick {
  min-width: 0; padding: 7px 3px;
  border: 1px solid var(--border); border-radius: 12px;
  background: var(--surface-2); color: var(--text);
  display: flex; flex-direction: column; align-items: center; gap: 2px; line-height: 1.25;
  font-family: inherit; cursor: pointer; white-space: nowrap;
  transition: background .12s, border-color .12s, transform .1s;
}
.tdp-quick span { font-size: 13px; font-weight: 600; color: var(--text); }
.tdp-quick small { font-size: 10.5px; color: var(--muted-2); }
.tdp-quick:hover:not(:active) { border-color: var(--brand-border); background: var(--hover-brand); }
.tdp-quick:active { transform: scale(.96); }
.tdp-quick.is-active { background: var(--brand-tint); border-color: var(--brand-border); }
.tdp-quick.is-active span, .tdp-quick.is-active small { color: var(--brand-strong); }
@media (max-width: 767px) {
  .tdp-mask { align-items: flex-end; padding: 0; animation: tdpFade .28s ease; }
  .tdp-box { max-width: 100%; border-radius: 20px 20px 0 0; animation: tdpSheetUp .34s cubic-bezier(.16,1,.3,1); }
  .tdp-handle { display: block; }
  .tdp-head { padding: 10px 16px 12px; }
  .tdp-cell { min-height: 42px; font-size: 15px; }
  .tdp-mask.tdp-closing { animation: tdpFadeOut .26s ease; }
  .tdp-mask.tdp-closing .tdp-box { animation: tdpSheetOut .26s cubic-bezier(.4,0,1,1); }
  .tdp-body { padding: 12px 14px calc(16px + env(safe-area-inset-bottom)); }
}
@keyframes tdpSheetUp { from { transform: translateY(100%); } }
@keyframes tdpSheetOut { to { transform: translateY(100%); } }
@keyframes tdpFadeOut { to { opacity: 0; } }
@media (min-width: 641px) {
  /* PC 居中弹窗 body padding 20px：负 margin 归零，分隔线不溢出卡片 */
  .tform-barwrap { margin: 8px 0 0; }
  .tf-strip { margin: 10px 0 0; padding: 0 0 2px; }
}
/* ============ 编辑弹窗折叠区（三角两态常驻，展开不消失） ============ */
.tfedit-more { border-top: 1px solid var(--border); margin-top: 12px; }
.tfedit-more > summary {
  cursor: pointer; list-style: none; user-select: none;
  display: flex; align-items: center; gap: 8px;
  padding: 9px 2px; color: var(--muted); font-size: 13.5px;
}
.tfedit-more > summary::-webkit-details-marker { display: none; }
.tfedit-more__caret { display: inline-flex; color: var(--muted); transition: transform .2s ease; }
.tfedit-more__caret svg { width: 15px; height: 15px; }
.tfedit-more[open] .tfedit-more__caret { transform: rotate(90deg); }
.tfedit-more__body { padding-bottom: 8px; }
.tfedit-more__body > label, .tfedit-more__body .todo-priority { margin-bottom: 10px; }
/* 折叠区优先级/分类/归属块包裹后（备忘录隐藏用），间距改挂在包裹层上 */
.tfedit-more__body .tfedit-pri, .tfedit-more__body .tfedit-cat,
.tfedit-more__body .tfedit-parent { margin-bottom: 10px; }
.tfedit-more__body .tfedit-pri .todo-priority { margin-bottom: 0; }
.tfedit-pri > label, .tfedit-cat > label, .tfedit-parent > label { display: block; margin-bottom: 6px; }
/* 归属级联折叠框：每层一张可折叠卡片，summary 即面包屑，点开逐层选择 */
#tfParentCascade { display: flex; flex-direction: column; gap: 6px; }
.tf-cas-lvl { border: 1px solid var(--border); border-radius: 8px; background: var(--surface); overflow: hidden; }
.tf-cas-lvl__sum {
  list-style: none; cursor: pointer; user-select: none;
  display: flex; align-items: center; gap: 8px;
  padding: 9px 12px; font-size: 13.5px;
}
.tf-cas-lvl__sum::-webkit-details-marker { display: none; }
.tf-cas-lvl__t { flex: none; color: var(--muted); }
.tf-cas-lvl__v {
  flex: 1; min-width: 0; text-align: right; color: var(--text); font-weight: 500;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.tf-cas-lvl__v.is-ph { color: var(--muted); font-weight: 400; }
.tf-cas-lvl__c { flex: none; display: inline-flex; color: var(--muted); transition: transform .2s ease; }
.tf-cas-lvl__c svg { width: 15px; height: 15px; }
.tf-cas-lvl[open] .tf-cas-lvl__c { transform: rotate(90deg); }
.tf-cas-opts { display: flex; flex-direction: column; padding: 0 6px 7px; }
.tf-cas-opt {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 8px 10px; border: none; border-radius: 7px; background: transparent;
  font-size: 13.5px; line-height: 1.3; color: var(--text); text-align: left; cursor: pointer;
}
.tf-cas-opt__t { flex: 1; min-width: 0; }
.tf-cas-opt__go { flex: none; color: var(--muted); font-size: 16px; line-height: 1; }
.tf-cas-opt:hover:not(:active) { background: var(--muted-bg); }
.tf-cas-opt.is-on { background: var(--hover-brand); color: var(--brand-text); font-weight: 600; }
.tf-cas-opt.is-self { color: var(--muted); }
/* 日期框内清空钮：absolute 定位在原生日历 glyph 左侧。
   关键：input 全局有 margin-bottom:12px，在 flex 包裹层内会把包裹层撑高 12px，
   导致绝对居中的 ✕ 比日历 glyph 低约 6px——必须在包裹层内把该 margin 清零，
   与下方区块的 12px 节奏改由 .tf-due-rel 的 margin-bottom 承担 */
.tf-due-rel { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
.tf-due-inputwrap { position: relative; flex: 1; min-width: 0; display: flex; }
.tf-due-inputwrap > input { flex: 1; min-width: 0; margin-bottom: 0; }
.tf-due-inputwrap.is-clearable > input { padding-right: 3.4em; }
.tf-due-clear {
  position: absolute; right: 1.9em; top: 0; bottom: 0;
  width: 1.4em; padding: 0; border: none; border-radius: 6px;
  background: transparent; color: var(--muted);
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.tf-due-clear svg { width: .78em; height: .78em; display: block; }
.tf-due-clear:hover:not(:active) { background: var(--muted-bg); color: var(--text); }
.tf-due-clear:disabled { cursor: default; background: transparent; color: var(--muted); }
/* 隐藏日期框原生清除钮：清空必须走自定义 ✕ 的二次确认（会转备忘录） */
.tf-due-rel input::-webkit-clear-button { display: none; }
/* 清空日期的内联二次确认条（不用弹窗：确认后需留在编辑表单） */
.tf-due-confirm {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  margin-top: 8px; padding: 8px 10px;
  border: 1px solid var(--border); border-radius: 8px; background: var(--muted-bg);
}
.tf-due-confirm__msg { flex: 1; min-width: 150px; font-size: 12.5px; color: var(--muted); line-height: 1.4; }
/* 备忘录态（打开即备忘录 / 编辑中点清空）：日期/闹钟/重复/各自截止/优先级隐藏；分类保留 */
.tfedit.is-memo #tfDueRow,
.tfedit.is-memo #tfRecurWrap,
.tfedit.is-memo #tfChildDueRow,
.tfedit.is-memo .tfedit-pri { display: none; }

/* 默认视图"待办清单"卡片头: 始终一行。宽屏标题 flex:1 占满左侧、控件靠右;
   窄屏(≤640px, App/手机浏览器)标题固定在左、"隐藏已完成"固定在右, 中间"卡片视图/新建任务/
   共享分类"为一条横向滑动区(共享分类在最后, 默认被裁), 两端有内容裁切时出现箭头滑出 */
.todo-card-head { display: flex; align-items: center; flex-wrap: nowrap; gap: 8px; }
.todo-card-head__title { flex: 1 1 auto; min-width: 0; }
.todo-card-head__hide { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: normal; color: var(--label); white-space: nowrap; cursor: pointer; flex-shrink: 0; }
.todo-card-head__hide input[type="checkbox"] { width: auto; margin: 0; }
.todo-card-head__bar { position: relative; display: inline-flex; align-items: center; min-width: 0; flex-shrink: 0; }
.todo-card-head__bar-scroll { display: inline-flex; align-items: center; gap: 8px; }
.todo-card-head__bar-scroll .btn.sm { white-space: nowrap; margin-bottom: 0; flex-shrink: 0; }
@media (max-width: 640px) {
  .todo-card-head { gap: 6px; }
  /* 标题固定不缩(内容宽), 把剩余空间让给中间滑动区 */
  .todo-card-head__title { flex: 0 0 auto; }
  .todo-card-head__bar { flex: 1 1 auto; }
  .todo-card-head__bar-scroll {
    width: 100%; flex-wrap: nowrap; overflow-x: auto;
    -webkit-overflow-scrolling: touch; scrollbar-width: none;
    padding: 3px 2px;
  }
  .todo-card-head__bar-scroll::-webkit-scrollbar { display: none; }
  .todo-card-head__bar-scroll > * { flex-shrink: 0; }
  /* 「显示」按钮窄屏只留图标, 避免文字挤占横向滑动区; SVG 的 margin-right 是内联样式, 需 !important 覆盖 */
  #displayOpts .todo-display-btn__txt { display: none; }
  #displayOpts svg { margin-right: 0 !important; }
}

/* ============ 侧边抽屉（分类目录） ============ */
.todo-drawer {
  width: 240px; flex-shrink: 0;
  background: var(--surface); border-right: 1px solid var(--border);
  display: flex; flex-direction: column;
  transition: transform .22s ease;
}
.todo-drawer__head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 14px 14px 10px; font-size: 14px; font-weight: 700; color: var(--text);
  border-bottom: 1px solid var(--border);
}
.todo-drawer__close {
  border: none; background: none; cursor: pointer; font-size: 18px; color: var(--muted-2);
  padding: 2px 6px; border-radius: 6px;
}
.todo-drawer__close:hover:not(:active) { background: var(--hover-bg); color: var(--text); }
.todo-drawer__list { flex: 1; overflow-y: auto; padding: 6px 0; }
.todo-drawer__item {
  display: flex; align-items: center; gap: 8px; padding: 8px 14px;
  cursor: pointer; font-size: 14px; color: var(--text);
  border-left: 3px solid transparent;
  transition: background .12s, border-color .12s;
}
.todo-drawer__item:hover:not(:active) { background: var(--surface-2); }
.todo-drawer__item.active { background: var(--hover-brand); border-left-color: var(--brand-text); color: var(--brand-text); font-weight: 600; }
.todo-drawer__item.active:hover:not(:active) { background: var(--hover-brand); color: var(--brand-text); }
.todo-drawer__label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-drawer__count { color: var(--muted-2); font-size: 12px; }
.todo-drawer__item.active .todo-drawer__count { color: var(--brand-text); }
.todo-drawer__section { padding: 6px 0; border-bottom: 1px solid var(--border); }
.todo-drawer__section:last-child { border-bottom: none; }
.todo-drawer__section-title { padding: 8px 14px 4px; font-size: 12px; color: var(--muted-2); font-weight: 600; letter-spacing: .5px; }
.todo-drawer__item--hide { cursor: pointer; }
.todo-drawer__foot { padding: 8px 14px; font-size: 12px; color: var(--muted-2); border-top: 1px solid var(--border); text-align: center; }
/* 个人分类项的改名 ✎ / 删除 ✕: 默认低调, hover 分别转主题紫 / 红; 点击 stopPropagation 不触发分类过滤 */
.todo-drawer__del, .todo-drawer__edit {
  border: none; background: none; cursor: pointer; flex-shrink: 0;
  color: var(--faint); font-size: 12px; line-height: 1;
  padding: 3px 6px; border-radius: 5px;
}
.todo-drawer__edit:hover:not(:active) { background: var(--hover-brand); color: var(--brand-text); }
.todo-drawer__del:hover:not(:active) { background: #fdecec; color: #e5484d; }
/* 抽屉收起：主区域独占 */
.todo-drawer.closed { display: none; }
/* 抽屉遮罩（仅手机使用）; touch-action:none 阻止遮罩上的触摸手势穿透/连锁滚动 */
.todo-drawer-mask { display: none; touch-action: none; }

/* ============ 分类下拉：新建输入框 ============ */
/* 弹窗内 #tfCatNew 的 margin-top，与 select 拉开距离；样式复用现有 input */
#tfCatNew { margin-top: 6px; }

/* ============ 图表横屏全屏查看 ============ */
/* 紧贴图表的相对定位容器：按钮以此为锚，落在图表区右上角而非整张卡片 */
.chart-fs-wrap { position: relative; }
/* 图表右上角的全屏按钮：淡显，hover 卡片时显现 */
.chart-fs-btn {
  position: absolute; top: 4px; right: 4px; z-index: 5;
  width: 28px; height: 28px; padding: 0; line-height: 1;
  border: 1px solid var(--border); border-radius: 8px; background: var(--card-glass-solid);
  color: var(--label); font-size: 14px; cursor: pointer; opacity: .3; transition: opacity .18s, background .18s;
}
.card:hover:not(:active) .chart-fs-btn { opacity: 1; }
.chart-fs-btn:hover:not(:active) { background: var(--hover-brand); color: var(--brand-text); }
/* 弹窗内的图表无卡片悬停可借, 放大按钮常态清晰可见 */
.modal-mask.show .chart-fs-btn { opacity: .85; }
/* 手机端普通卡片: 放大按钮同样常显, 不靠 hover 发现 */
@media (max-width: 640px) {
  .card .chart-fs-btn { opacity: .85; }
}
/* 全屏遮罩层：半透明底 + 居中舞台。横屏(PC/平板)直接放大；竖屏(手机)旋转 90° 铺满 */
/* z-index 须高于 .modal-mask(10000)/指标说明浮层(10001)/toast(10002): 弹窗内(如任务分析)打开全屏图时要盖在最上; 低于 #globalLoading(10500) */
.chart-fs-mask { position: fixed; inset: 0; z-index: 10010; background: rgba(0,0,0,.55); overflow: hidden; touch-action: none; }
.chart-fs-stage {
  position: absolute; top: 50%; left: 50%;
  transform: translate(-50%, -50%);
  background: var(--surface); border-radius: 12px; box-shadow: 0 12px 48px rgba(0,0,0,.35);
  padding: 24px; box-sizing: border-box;
}
/* 横屏(PC/宽屏)：大弹窗，取视口九成，不旋转 */
@media (orientation: landscape) {
  .chart-fs-stage { width: 90vw; height: 88vh; }
}
/* 竖屏(手机)：舞台取视口对调后旋转 90°，铺满成横向大图 */
@media (orientation: portrait) {
  .chart-fs-mask { background: var(--surface); }
  .chart-fs-stage {
    width: 100vh; height: 100vw; border-radius: 0; box-shadow: none; padding: 16px 44px 16px 16px;
    transform: translate(-50%, -50%) rotate(90deg);
  }
}
/* 全屏时图表填满舞台：关掉宽高比后由 Chart.js 按容器 100% 铺满 */
.chart-fs-stage canvas { width: 100% !important; height: 100% !important; max-width: none !important; max-height: none !important; display: block; }
/* 关闭按钮：圆形图标钮 */
.chart-fs-close {
  position: fixed; top: 12px; right: 12px; z-index: 9999;
  width: 40px; height: 40px; padding: 0; line-height: 1;
  border: 1px solid var(--border); border-radius: 50%; background: var(--surface); color: var(--label);
  font-size: 17px; cursor: pointer; box-shadow: 0 2px 10px rgba(0,0,0,.18);
}
.chart-fs-close:hover:not(:active) { background: var(--hover-brand); color: var(--brand-text); }
/* 竖屏(手机)：旋转后图的 Y 轴刻度落在物理右上，故关闭钮挪到物理右下角避开 */
@media (orientation: portrait) {
  .chart-fs-close { top: auto; bottom: 14px; right: 14px; }
}
@media (prefers-reduced-motion: reduce) { .chart-fs-btn { transition: none; } }


/* ============ 自定义滚动条 (静态半透明品牌色, 跟随主题) ============ */
/* scrollbar-gutter: stable 让页面始终预留槽位, 消除滚动条出现/消失的横向抖动 */
/* text-size-adjust:100% 仅防移动端横屏自动放大文字，不阻止用户手动缩放（viewport 未禁缩放） */
html { scrollbar-gutter: stable; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
* { scrollbar-width: thin; scrollbar-color: var(--scrollbar-thumb) transparent; }
::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: var(--scrollbar-thumb);
}
::-webkit-scrollbar-thumb:hover:not(:active) { background: var(--scrollbar-thumb-hover); }
::-webkit-scrollbar-corner { background: transparent; }
/* 细窄容器 (下拉/抽屉/多选面板/modal): 收窄到 4px, 更贴合小尺寸 */
.mp-menu::-webkit-scrollbar,
.dropdown-menu::-webkit-scrollbar,
.todo-drawer__list::-webkit-scrollbar,
.modal-body::-webkit-scrollbar { width: 4px; height: 4px; }
/* 深色底容器 (图表全屏遮罩): 覆盖为半透明白 */
.chart-fs-mask::-webkit-scrollbar-thumb { background: rgba(255,255,255,.32); }
.chart-fs-mask::-webkit-scrollbar-thumb:hover:not(:active) { background: rgba(255,255,255,.5); }
.chart-fs-mask { scrollbar-color: rgba(255,255,255,.32) transparent; }
@media (prefers-reduced-motion: reduce) {
  .app-side__logo { animation: none; }
}

/* ============ reduced-motion 覆盖 ============ */
@media (prefers-reduced-motion: reduce) {
  .card, .stat, .btn, .m-tabbar, .m-fab { transition: none; }
  .btn::after { display: none; }
  #globalLoading .spinner::before,
  #globalLoading .spinner::after { animation: none; }
  /* 全屏 loading: 扫光/飞行(SMIL 由 JS pause)/进度条停止, 只保留淡入与淡入式落位 */
  .fs-skel-card::after { animation: none; }
  .fs-load-boot { animation: fsBootIn .01ms linear .1s forwards; }
  .fs-boot-bar { animation: none; opacity: 0; }
  .fs-boot-bar i { animation: none; }
  #todoTree.fs-boot-in > *:nth-child(-n+6) { animation: fsCardInRM .2s ease both; animation-delay: 0ms !important; }
  /* 弹窗/日期选择器: 全部瞬时显隐(JS 侧 matchMedia 同步瞬时收尾, 不靠兜底定时器, 无迟滞) */
  .modal-mask, .modal-mask *, .tdp-mask, .tdp-mask *, .dp-mask, .dp-mask * { animation: none !important; }
}
@keyframes fsCardInRM { from { opacity: 0; } to { opacity: 1; } }


/* ============ 移动端适配 (<=640px) ============ */
/* 窄屏范围胶囊条：PC 隐藏，<=640px 替换原生 select */
.m-range-chips { display: none; }
@media (max-width: 640px) {
  .m-range-select--enhanced { display: none !important; }
  .m-range-chips {
    display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none;
    -webkit-overflow-scrolling: touch; padding: 2px 0;
  }
  .m-range-chips::-webkit-scrollbar { display: none; }
  .m-range-chip {
    flex-shrink: 0; padding: 6px 12px; border-radius: 999px;
    border: 1px solid var(--border); background: var(--surface);
    color: var(--muted); font-size: 12.5px; font-weight: 600;
    cursor: pointer; transition: all .15s; font-family: inherit;
  }
  .m-range-chip.is-on {
    background: var(--brand-strong); border-color: var(--brand-strong); color: #fff;
  }
  /* 旧顶栏已由 .app-side(隐藏)/.m-tabbar 取代, 无 topbar 移动样式 */
  .container { margin: 14px auto; padding: 0 12px; }
  body:has(.m-tabbar) .container { padding-bottom: 80px; }
  .card { padding: 15px; border-radius: 16px; }
  /* 小按钮保持自然高度(与 PC 一致), 避免标题行内被撑成大方块; 需要大触控热区的场景(如待办内联添加钮)各自补 min-height */
  .btn.sm { display: inline-flex; align-items: center; }
  /* 待办筛选/图表区间 8 个胶囊: 单行横滑不换行, 项目不缩减; JS 筛选语义不变 */
  .todo-range { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; display: flex; }
  .todo-range::-webkit-scrollbar { display: none; }
  .todo-range button { flex-shrink: 0; }
  .row { flex-direction: column; gap: 0; }
  .row > * { min-width: 0; }

  /* 表格转卡片式：表头隐藏，每行成卡片，单元格纵向排列并用 data-label 标注列名 */
  table thead { display: none; }
  table, table tbody, table tr, table td { display: block; width: 100%; }
  table tr { background: var(--surface-done); border: 1px solid var(--border); border-radius: 8px; margin-bottom: 10px; padding: 6px 10px; }
  table td { border: none; padding: 6px 0; text-align: right; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  table td::before { content: attr(data-label); color: var(--label); font-size: 13px; font-weight: 600; text-align: left; flex-shrink: 0; }
  table td[data-label="操作"] { flex-wrap: wrap; justify-content: flex-start; }
  table td[data-label="操作"]::before { width: 100%; margin-bottom: 4px; }
  .btn.sm { margin-bottom: 4px; }
  /* 汇总统计卡在窄屏两列 */
  .grid-stats { grid-template-columns: repeat(2, 1fr); }
  .asset-summary-stats, .asset-goal-metrics, .asset-type-pills { grid-template-columns: repeat(2, minmax(0,1fr)); }
  .asset-summary-stats .num { font-size: 20px; }
  .asset-status-number { font-size: 28px; }
  .asset-stat-sub { min-height: 0; }
  .asset-title__btn { float: right; margin-top: 0; }
  .asset-grid--84, .asset-grid--75 { grid-template-columns: 1fr; }
  .asset-composition { grid-template-columns: 1fr; }
  .asset-donut { width: 190px; height: 190px; }
  .asset-chart { height: 240px; max-height: 240px; }
  .asset-table th, .asset-table td { white-space: normal; }
  .asset-metric { font-size: 13px; }
  /* 表头窄屏隐藏后，全选改在工具栏显示 */
  .fm-mobile-sel { display: inline-flex; }
  /* 空态单元格窄屏 flex 布局下保持居中（默认 space-between 会把无 data-label 的文本顶到左侧） */
  table td.cell-empty { justify-content: center; text-align: center; }
  /* 登录/加仓等居中容器留边距 */
  .login-wrap { margin: 40px auto; padding: 0 12px; }
  /* 窄屏下拉菜单左对齐, modal 内边距收小 */
  .dropdown-menu { right: auto; left: 0; }
  .modal-mask { padding: 16px 10px; }
  /* 灵感动效仅窄屏: 遮罩淡入淡出（PC 居中弹窗保持硬切, 由 JS matchMedia 同步控制是否挂 closing） */
  .modal-mask.show { animation: modalMaskIn .28s ease; }
  .modal-mask.closing { animation: modalMaskOut .26s ease; }
  @keyframes modalMaskIn { from { opacity: 0; } }
  @keyframes modalMaskOut { to { opacity: 0; } }
  /* 窄屏通用弹窗默认 BottomSheet 化（长弹窗键盘态 .kb-tall 保留顶部对齐滚动，避免裁切） */
  .modal-mask:not(.kb-tall):not(.modal-mask--sheet) { padding: 0; align-items: flex-end; }
  .modal-mask:not(.kb-tall):not(.modal-mask--sheet) .modal-box {
    width: 100%; max-width: 100%; margin: 0;
    border-radius: 20px 20px 0 0; max-height: 88vh;
    display: flex; flex-direction: column;
    animation: modalSheetIn .34s cubic-bezier(.16,1,.3,1);
  }
  .modal-mask:not(.kb-tall):not(.modal-mask--sheet).closing .modal-box { animation: modalSheetOut .26s cubic-bezier(.4,0,1,1); }
  .modal-mask:not(.kb-tall):not(.modal-mask--sheet) .modal-head {
    position: relative; padding: 16px 16px 12px; flex: none;
  }
  .modal-mask:not(.kb-tall):not(.modal-mask--sheet) .modal-head::before {
    content: ""; position: absolute; top: 7px; left: 50%; transform: translateX(-50%);
    width: 36px; height: 4px; border-radius: 99px; background: var(--border);
  }
  .modal-mask:not(.kb-tall):not(.modal-mask--sheet) .modal-body { overflow-y: auto; padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px)); }
  /* 键盘弹起·长弹窗: 弹窗靠顶部, 遮罩整体滚动、卡片不裁切(见 .modal-mask.kb-tall 主规则) */
  .modal-mask.kb-tall { padding: 0 10px var(--kb-inset, 0px); }
  /* 滴答清单式待办表单：贴底 sheet。box 绝对定位 bottom 直接跟随 --kb-inset，
     键盘上沿无缝贴合（PC 仍居中，由基础规则负责） */
  .modal-mask--sheet { padding: 0; background: rgba(0,0,0,.35); }
  /* 盖掉通用 kb-tall 的 padding，避免与 box bottom:inset 双倍抬升 */
  .modal-mask--sheet.kb-tall { padding: 0; }
  .modal-mask--sheet .modal-box {
    position: absolute; left: 0; right: 0; bottom: var(--kb-inset, 0);
    display: flex; flex-direction: column;
    max-width: 100%; width: 100%; margin: 0;
    max-height: calc(100% - var(--kb-inset, 0));
    border-radius: 18px 18px 0 0; animation: modalSheetIn .34s cubic-bezier(.16,1,.3,1);
  }
  .modal-mask--sheet.closing .modal-box { animation: modalSheetOut .26s cubic-bezier(.4,0,1,1); }
  .modal-mask--sheet .modal-head { padding: 12px 16px; flex: none; }
  .modal-mask--sheet .modal-body { padding: 10px 16px 5px; overflow-y: auto; }
  @keyframes modalSheetIn { from { transform: translateY(100%); } }
  @keyframes modalSheetOut { to { transform: translateY(100%); } }
  /* 内容级联进场: 只作用 modal-body 直接子级, 延迟经变量分档、第 5 个起封顶; both 仅压住 delay 期起始帧。
     待办表单 sheet 豁免(打开即聚焦+键盘避让, 不能让输入框参与位移动画); closing 时整体随 sheet 退出, 级联立即停在终态。
     仅窄屏生效, PC 弹窗内容不做级联 */
  .modal-mask.show .modal-body > * {
    animation: modalRise .34s cubic-bezier(.16,1,.3,1) both;
    animation-delay: var(--rise-d, .24s);
  }
  .modal-mask.show .modal-body > *:nth-child(1) { --rise-d: .06s; }
  .modal-mask.show .modal-body > *:nth-child(2) { --rise-d: .11s; }
  .modal-mask.show .modal-body > *:nth-child(3) { --rise-d: .16s; }
  .modal-mask.show .modal-body > *:nth-child(4) { --rise-d: .21s; }
  .modal-mask--sheet.show .modal-body > *,
  .modal-mask.closing .modal-body > * { animation: none; }
  @keyframes modalRise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
  /* 多选面板窄屏: 改为居中 modal 弹窗 (JS 侧已把 .mp-menu 移到 body 末尾, 彻底脱离 card 堆叠上下文,
     否则 .card 的 z-index/backdrop-filter 会封印内部 fixed 元素, 导致遮罩必然盖住面板)
     居中显示、大触点、显式"完成"按钮, 比底部弹出更好操作 */
  .mp-menu {
    position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
    margin: 0; width: 92vw; max-width: 400px; max-height: 78vh;
    border-radius: 14px;
    padding: 16px 14px 12px;
    box-shadow: 0 20px 60px rgba(0,0,0,.28);
    z-index: 1200;
  }
  .mp-menu.show { grid-template-columns: repeat(4, 1fr); gap: 6px; min-width: 0; animation: mpModalIn .34s cubic-bezier(.16,1,.3,1); }
  /* 渠道等自定义文本长度不定, 窄屏收成 1 列 + 允许换行, 避免撑爆 400px 容器出现横向滚动条 */
  .mp-menu-list.show { grid-template-columns: 1fr; }
  .mp-menu-list .mp-item { justify-content: flex-start; white-space: normal; word-break: break-all; text-align: left; }
  /* 加大触点与字号, 方便手指操作 */
  .mp-item { padding: 12px 6px; font-size: 15px; justify-content: center; background: var(--surface-3); }
  .mp-item input { width: 18px; height: 18px; }
  /* "完成"按钮: 铺满底部, 品牌色 */
  .mp-done {
    display: block; grid-column: 1 / -1;
    margin-top: 8px; padding: 12px; font-size: 15px; font-weight: 600;
    color: #fff; background: var(--brand-strong);
    border: none; border-radius: 10px; cursor: pointer;
  }
  /* 半透明遮罩: :has() 老浏览器降级为无遮罩不影响功能 */
  body:has(.mp-menu.show)::before {
    content: ''; position: fixed; inset: 0;
    background: rgba(0,0,0,.5); z-index: 1100;
    animation: mpMaskIn .28s ease;
  }
}
@keyframes mpModalIn { from { transform: translate(-50%, -50%) scale(.92); opacity: 0; } to { transform: translate(-50%, -50%) scale(1); opacity: 1; } }
@keyframes mpMaskIn { from { opacity: 0; } to { opacity: 1; } }
@media (max-width: 640px) {
  /* 长列表窄屏限高滚动: 让分页按钮始终在屏内, 避免用户长滑找不到"下一页"
     max-height 用 vh 而非固定 px, 适应不同屏幕. 底部渐隐提示还有内容可滚 */
  .table-scroll-mobile { max-height: 60vh; overflow-y: auto; -webkit-overflow-scrolling: touch; border-radius: 8px; position: relative; }
  /* 待办树：缩进收窄, 操作按钮常显 */
  .todo-row { margin-left: calc(var(--depth, 0) * 16px); gap: 8px; padding: 8px 10px; }
  .todo-node[data-depth]:not([data-depth="0"]):not(.todo-acc):not(.flat-group):not(.todo-bandcard)::before { left: calc(var(--depth, 0) * 16px - 9px); width: 8px; }
  /* 完整树添加框缩进同步窄屏系数(同外层 26px 口径两条规则) */
  .todo-children > .todo-detail-adder { margin-left: calc((var(--depth, 0) + 1) * 16px); }
  .todo-node:not(.todo-acc):not(.flat-group):not(.todo-bandcard) > .todo-detail-adder { margin-left: calc(var(--depth, 0) * 16px); }
  .todo-ops { opacity: 1; }
  /* 详情子任务行第二行(chips): 不换行, 超宽左右滑动(同卡片视图第二行);
     ⋯ 操作钮是 .todo-row 直接子级不随滚; 完成沉底行是 .flat-item 不含 .todo-meta 不受影响 */
  body.todo-detail .todo-meta {
    flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none;
    -webkit-overflow-scrolling: touch; padding-bottom: 2px;
  }
  body.todo-detail .todo-meta::-webkit-scrollbar { display: none; }
  body.todo-detail .todo-meta > * { flex: 0 0 auto; white-space: nowrap; }
  /* 行内操作钮热区从约 28px 补到约 38px */
  .todo-op { padding: 9px 10px; }
  /* 手机端拖拽手柄隐藏: 改为长按整行拖拽(见 todoBindDrag), 操作区少一个小按钮防误触 */
  .todo-drag { display: none !important; }
  /* 长按拖起时手机上"浮起"更强: 放大更多 + 倾斜 + 大投影, 明确区别于普通按压 */
  .todo-node.dragging > .todo-row {
    transform: scale(1.045) rotate(-.8deg);
    box-shadow: 0 22px 44px rgba(31,35,41,.26), 0 8px 18px rgba(168,85,247,.26), 0 0 0 2px rgba(168,85,247,.28);
  }
  /* 概览统计卡强制单行: 4 卡(含备忘录)不再掉到第二行; 去掉最小宽度并收紧字号/内边距 */
  .todo-stats { flex-wrap: nowrap; gap: 6px; }
  .todo-stat { min-width: 0; flex: 1 1 0; padding: 10px 4px; }
  .todo-stat .n { font-size: 20px; }
  .todo-stat .l { font-size: 11px; }
  /* 卡片视图窄屏收小内边距 */
  .todo-card__body { padding: 12px 14px 8px; }
  .todo-card__title { font-size: 16px; }
  .todo-card__foot { padding: 5px 8px; }
  /* 详情面包屑: 窄屏允许换行, 标题独占一行避免按钮把它挤没; 按钮成对紧凑排列 */
  .todo-crumb { flex-wrap: wrap; gap: 8px; padding: 8px 10px; }
  .todo-crumb__title { flex: 1 0 100%; order: -1; font-size: 15px; white-space: normal; overflow: visible; text-overflow: clip; line-height: 1.35; }
  .todo-crumb .btn.sm { padding: 5px 10px; font-size: 12px; }
  /* 全屏模式下, 抽屉浮层覆盖: 从左侧滑入, 半透明遮罩 */
  .todo-fullscreen { flex-direction: row; }
  .todo-drawer {
    /* App 壳(无 .m-tabbar, 原生底栏已裁掉 WebView 高度)贴底; 浏览器才给网页底栏让位 */
    position: fixed; top: 0; left: 0; bottom: 0; z-index: 1001;
    transform: translateX(-100%);
    box-shadow: 2px 0 20px rgba(0,0,0,.15);
  }
  body:has(.m-tabbar) .todo-drawer { bottom: 60px; }
  .todo-drawer.closed { display: flex; transform: translateX(-100%); }
  .todo-drawer.open { transform: translateX(0); }
  .todo-drawer-mask {
    display: none; position: fixed; inset: 0; z-index: 1000;
    background: rgba(0,0,0,.35);
  }
  body.todo-fs-on .todo-drawer-mask.show { display: block; }
  /* 手机端全屏顶栏 sticky + 滚动方向隐藏/显示; PC 端不生效 */
  /* 把 fs-main 的 padding-top 移到 fs-top 自身, 让 sticky 到 top:0 时无空隙;
     底部给常驻 Tab(60px)留位, 键盘弹起时随 --kb-inset 上抬 */
  /* 底部统一留 74px: 浏览器给网页底栏(60px)、App 壳给悬浮 FAB(bottom20+54)让位;
     键盘弹起由 kb-on 规则收紧为 12px + 键盘高度(底栏/FAB 此时已隐藏) */
  .todo-fs-main { padding: 0 12px calc(74px + var(--kb-inset, 0px)); }
  .todo-fs-top {
    position: sticky; top: 0; z-index: 5;
    padding-top: 12px; margin-left: -12px; margin-right: -12px;
    padding-left: 12px; padding-right: 12px;
    /* 手机贴边全宽：去掉 PC 的圆角外框 */
    border: none; border-radius: 0; padding-bottom: 10px;
    border-bottom: 1px solid var(--border);
    /* 收紧间距，三个同款按钮(第三个带当前视图名)放得下（不与"隐藏已完成"重叠） */
    gap: 6px;
  }
  .fs-segbtn { padding-left: 8px; padding-right: 8px; gap: 4px; font-size: 12.5px; }
  .fs-exitbtn { padding-left: 10px; padding-right: 10px; }
  .todo-fs-top--hidden { transform: translateY(-110%); opacity: 0; pointer-events: none; }
  /* 手机 fs-top 贴边全高约 60px、fs-main 左右 12px, loading 层对齐 */
  .todo-fs-loading { top: 60px; padding: 0 12px; }
}

/* ============ 每日勉励卡（用户私有；全屏弹层，自有配色不跟随面板主题） ============
   两种风格：a=极光能量（默认，深色潮流）/ c=手账打气（暖色便签治愈）。
   DOM 仅在用户已填写 motto 时直出；.is-on 控制当天自动展示，设置页可用 __mottoPreview() 手动唤出。
   层级 10300：高于 modal(10000)，低于 #globalLoading(10500)，开场加载遮罩退后自然显现。 */
.motto-overlay {
  display: none; position: fixed; inset: 0; z-index: 10300; overflow: hidden;
  flex-direction: column;
  opacity: 0; transition: opacity .3s ease;
}
.motto-overlay.is-on { display: flex; opacity: 1; }
.motto-overlay.is-closing { opacity: 0; }
.motto-quote { white-space: pre-wrap; word-break: break-word; font-weight: 800; line-height: 1.62; }
.motto-x {
  position: absolute; top: 16px; right: 16px; z-index: 10;
  width: 34px; height: 34px; border-radius: 50%; border: 0; cursor: pointer;
  font-size: 13px; display: flex; align-items: center; justify-content: center;
  transition: transform .15s ease, background .15s ease;
}
.motto-x:hover:not(:active) { transform: rotate(90deg); }

/* —— A 极光能量 —— */
.motto-overlay.is-a { background: #0A0A13; color: #F4F5FF; padding: 30px 28px; }
.motto-a__aurora { position: absolute; inset: -20%; z-index: 0; filter: blur(70px); }
.motto-a__aurora span { position: absolute; border-radius: 50%; mix-blend-mode: screen; }
.motto-a__aurora span:nth-child(1) { width: 52%; aspect-ratio: 1; left: -8%; top: -14%;
  background: radial-gradient(circle, #8B5CF6, transparent 65%); animation: mottoDrift 14s ease-in-out infinite alternate; }
.motto-a__aurora span:nth-child(2) { width: 46%; aspect-ratio: 1; right: -10%; top: 8%;
  background: radial-gradient(circle, #22D3EE, transparent 65%); opacity: .7;
  animation: mottoDrift 18s ease-in-out -6s infinite alternate; }
.motto-a__aurora span:nth-child(3) { width: 56%; aspect-ratio: 1; left: 18%; bottom: -26%;
  background: radial-gradient(circle, #EC4899, transparent 62%); opacity: .55;
  animation: mottoDrift 16s ease-in-out -3s infinite alternate; }
@keyframes mottoDrift { from { transform: translate3d(-3%,-2%,0) scale(1); }
  to { transform: translate3d(4%,5%,0) scale(1.12); } }
.motto-a__veil { position: absolute; inset: 0; z-index: 1; pointer-events: none;
  background: radial-gradient(120% 90% at 50% 0%, transparent 40%, rgba(8,8,16,.55) 100%); }
.motto-overlay.is-a .motto-x { background: rgba(255,255,255,.08); color: rgba(255,255,255,.75); }
.motto-overlay.is-a .motto-x:hover:not(:active) { background: rgba(255,255,255,.18); }
.motto-a__top { position: relative; z-index: 2; display: flex; align-items: center; gap: 11px; }
.motto-a__badge { font-size: 10.5px; font-weight: 800; letter-spacing: .22em; text-indent: .22em;
  border: 1px solid rgba(255,255,255,.25); border-radius: 99px; padding: 4px 11px; color: #CFCBFF; }
.motto-a__date { font-size: 11.5px; color: rgba(255,255,255,.5); font-variant-numeric: tabular-nums; }
.motto-a__mid { position: relative; z-index: 2; flex: 1; display: flex; flex-direction: column; justify-content: center; }
.motto-overlay.is-a .motto-quote { text-shadow: 0 2px 30px rgba(139,92,246,.35); }
.motto-a__cta { position: relative; z-index: 2; align-self: flex-start;
  display: inline-flex; align-items: center; gap: 9px;
  background: #fff; color: #12121C; border: 0; border-radius: 99px;
  font: inherit; font-size: 14px; font-weight: 700; padding: 13px 26px; cursor: pointer;
  box-shadow: 0 10px 30px rgba(139,92,246,.35); transition: transform .15s ease; }
.motto-a__cta:hover:not(:active) { transform: translateY(-2px); }
.motto-a__cta svg { width: 15px; height: 15px; }
.motto-a__again { position: relative; z-index: 2; margin-top: 13px; font-size: 11px; color: rgba(255,255,255,.4); }
.motto-overlay.is-a .motto-quote[data-len="s"] { font-size: 34px; }
.motto-overlay.is-a .motto-quote[data-len="m"] { font-size: 27px; }
.motto-overlay.is-a .motto-quote[data-len="l"] { font-size: 21px; }

/* —— C 手账打气 —— */
.motto-overlay.is-c { background: #F0E7D2; color: #4A4030; padding: 34px 26px;
  align-items: center; justify-content: center; }
.motto-overlay.is-c .motto-x { background: rgba(74,64,48,.08); color: #7C705A; }
.motto-overlay.is-c .motto-x:hover:not(:active) { background: rgba(74,64,48,.18); }
.motto-c__tape { position: absolute; z-index: 6; width: 92px; height: 27px; opacity: .72;
  box-shadow: 0 1px 3px rgba(90,70,30,.18); }
.motto-c__tape.t1 { top: 26px; left: 50%; margin-left: -70px; transform: rotate(-5deg);
  background: repeating-linear-gradient(-45deg, rgba(159,201,232,.9) 0 7px, rgba(140,186,220,.9) 7px 14px); }
.motto-c__tape.t2 { top: 44px; right: 34px; width: 66px; transform: rotate(9deg);
  background: repeating-linear-gradient(-45deg, rgba(242,181,200,.9) 0 7px, rgba(232,158,186,.9) 7px 14px); }
.motto-c__sticker { position: absolute; z-index: 1; }
.motto-c__sticker.s1 { left: 30px; bottom: 120px; width: 26px; color: #E8A24B; transform: rotate(-14deg); }
.motto-c__sticker.s2 { right: 34px; top: 110px; width: 21px; color: #E06B8A; transform: rotate(16deg); }
.motto-c__sticker.s3 { left: 44px; top: 120px; width: 19px; color: #6FA8DC; transform: rotate(10deg); }
.motto-c__note { position: relative; z-index: 5; width: 100%; max-width: 330px;
  background: #FFFDF3; border: 1px solid #EADFC0; border-radius: 8px;
  padding: 30px 24px 24px; transform: rotate(-1.4deg);
  box-shadow: 0 22px 44px rgba(110,84,40,.22), 0 3px 8px rgba(110,84,40,.12);
  background-image: repeating-linear-gradient(transparent 0 33px, rgba(120,100,60,.08) 33px 34px); }
.motto-c__head { display: flex; align-items: center; justify-content: center; gap: 7px;
  font-family: "Yuanti SC", "YouYuan", "幼圆", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 15px; color: #8A7350; margin-bottom: 12px; }
.motto-c__head svg { width: 20px; height: 20px; color: #E8A24B; }
.motto-overlay.is-c .motto-quote {
  font-family: "Yuanti SC", "YouYuan", "幼圆", "PingFang SC", "Microsoft YaHei", sans-serif;
  line-height: 1.75; color: #453B28; text-align: center; }
.motto-overlay.is-c .motto-quote[data-len="s"] { font-size: 27px; }
.motto-overlay.is-c .motto-quote[data-len="m"] { font-size: 23px; }
.motto-overlay.is-c .motto-quote[data-len="l"] { font-size: 19px; }
.motto-c__wave { display: block; margin: 10px auto 0; width: 110px; color: #E06B8A; }
.motto-c__cta { position: relative; z-index: 5; margin-top: 26px;
  background: #3F3626; color: #FFFDF3; border: 0; border-radius: 99px;
  font-family: "Yuanti SC", "YouYuan", "幼圆", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 16px; letter-spacing: .06em; padding: 11px 32px; cursor: pointer;
  box-shadow: 0 8px 20px rgba(70,55,30,.28); transition: transform .15s ease; }
.motto-c__cta:hover:not(:active) { transform: translateY(-2px) rotate(-.5deg); }

/* —— 入场动画：.is-on 时各元素错峰浮入 —— */
.motto-overlay.is-on [data-rise] { animation: mottoRise .7s cubic-bezier(.22,.8,.26,1) both; }
@keyframes mottoRise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
.motto-overlay.is-c.is-on .motto-c__note { animation: mottoPop .75s cubic-bezier(.2,1.4,.36,1) .12s both; }
@keyframes mottoPop { from { opacity: 0; transform: rotate(-4deg) scale(.85) translateY(24px); }
  to { opacity: 1; transform: rotate(-1.4deg) scale(1) translateY(0); } }

/* —— 手机端收紧 —— */
@media (max-width: 640px) {
  .motto-overlay.is-a { padding: 24px 22px; }
  .motto-overlay.is-a .motto-quote[data-len="s"] { font-size: 29px; }
  .motto-overlay.is-a .motto-quote[data-len="m"] { font-size: 23px; }
  .motto-overlay.is-a .motto-quote[data-len="l"] { font-size: 18px; }
  .motto-overlay.is-c .motto-quote[data-len="s"] { font-size: 24px; }
  .motto-overlay.is-c .motto-quote[data-len="m"] { font-size: 20px; }
  .motto-overlay.is-c .motto-quote[data-len="l"] { font-size: 17px; }
  .motto-c__note { padding: 26px 20px 20px; }
}
@media (prefers-reduced-motion: reduce) {
  .motto-overlay, .motto-overlay * { animation: none !important; transition: none !important; }
}

/* —— H1 战书令（黑红粗野，针对意志力薄弱的"狠话叫醒"） —— */
.motto-overlay.is-h1 { background: #0A0A0C; color: #F4F2EE; padding: 30px 28px; }
.motto-h1__hazard { position: absolute; left: 0; right: 0; height: 10px; z-index: 5;
  background: repeating-linear-gradient(-45deg, #E11D2E 0 12px, #0A0A0C 12px 24px); }
.motto-h1__hazard.top { top: 0; }
.motto-h1__hazard.bot { bottom: 0; }
.motto-overlay.is-h1 .motto-x { background: rgba(255,255,255,.07); color: rgba(255,255,255,.75); }
.motto-overlay.is-h1 .motto-x:hover:not(:active) { background: rgba(255,255,255,.16); }
.motto-h1__frame { position: relative; z-index: 6; flex: 1; display: flex; flex-direction: column;
  width: 100%; max-width: 620px; margin-block: 10px; margin-inline: auto;
  border: 2px solid rgba(255,255,255,.85); padding: 24px 22px; }
.motto-h1__frame::before { content: ''; position: absolute; inset: 5px;
  border: 1px solid rgba(225,29,46,.55); pointer-events: none; }
.motto-h1__top { display: flex; justify-content: space-between; align-items: flex-start; }
.motto-h1__writ { font-size: 11px; font-weight: 900; letter-spacing: .3em; color: #E11D2E;
  border: 2px solid #E11D2E; padding: 4px 9px; transform: rotate(-3deg); }
.motto-h1__no { font-size: 11px; color: rgba(255,255,255,.45); font-variant-numeric: tabular-nums; letter-spacing: .1em; }
.motto-h1__mid { flex: 1; display: flex; flex-direction: column; justify-content: center; }
.motto-h1__kick { font-size: 12.5px; font-weight: 800; color: rgba(255,255,255,.55);
  letter-spacing: .14em; margin-bottom: 14px; }
.motto-overlay.is-h1 .motto-quote { text-shadow: 0 0 40px rgba(225,29,46,.35); }
.motto-h1__sign { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 18px; }
.motto-h1__stamp { font-size: 12px; font-weight: 900; color: #E11D2E; border: 2.5px solid #E11D2E;
  padding: 6px 10px; letter-spacing: .22em; transform: rotate(6deg); opacity: .92;
  font-family: "Songti SC", "STSong", "SimSun", serif; }
.motto-h1__date { font-size: 11px; color: rgba(255,255,255,.4); font-variant-numeric: tabular-nums; }
.motto-h1__actions { position: relative; z-index: 10; display: flex; flex-direction: column;
  align-items: center; width: 100%; max-width: 620px; margin-inline: auto; }
.motto-h1__btn { display: inline-flex; align-items: center; gap: 9px;
  background: #E11D2E; color: #fff; border: 0; border-radius: 0;
  font: inherit; font-size: 15px; font-weight: 900; letter-spacing: .08em; padding: 14px 30px; cursor: pointer;
  box-shadow: 7px 7px 0 rgba(225,29,46,.25); transition: transform .12s ease, box-shadow .12s ease; }
.motto-h1__btn:hover:not(:active) { transform: translate(-2px,-2px); box-shadow: 10px 10px 0 rgba(225,29,46,.3); }
.motto-h1__tip { margin-top: 12px; font-size: 11px; letter-spacing: .12em; color: rgba(255,255,255,.38); text-align: center; }
.motto-overlay.is-h1 .motto-quote[data-len="s"] { font-size: 37px; }
.motto-overlay.is-h1 .motto-quote[data-len="m"] { font-size: 28px; }
.motto-overlay.is-h1 .motto-quote[data-len="l"] { font-size: 21px; }
.motto-overlay.is-h1.is-on .motto-quote { animation: mottoSlam .55s cubic-bezier(.16,1,.3,1) .25s both; }
@keyframes mottoSlam { 0% { opacity: 0; transform: translateY(26px) scale(.985); }
  60% { transform: translateY(-3px) scale(1.005); } 100% { opacity: 1; transform: none; } }
.motto-overlay.is-h1.is-on .motto-h1__stamp { animation: mottoH1Stamp .4s cubic-bezier(.2,1.8,.4,1) .9s both; }
@keyframes mottoH1Stamp { 0% { opacity: 0; transform: rotate(24deg) scale(2.4); }
  100% { opacity: .92; transform: rotate(6deg) scale(1); } }

/* —— H2 最后通牒（实时倒计时，针对"再等会儿"型拖延） —— */
.motto-overlay.is-h2 { background: #0E0F14; color: #F2F3F8; padding: 30px 28px;
  background-image: radial-gradient(rgba(255,255,255,.045) 1px, transparent 1px); background-size: 20px 20px; }
.motto-h2__glow { position: absolute; inset: 0; pointer-events: none;
  background: radial-gradient(80% 50% at 50% 0%, rgba(225,29,46,.2), transparent 70%); }
.motto-overlay.is-h2 .motto-x { background: rgba(255,255,255,.07); color: rgba(255,255,255,.72); }
.motto-overlay.is-h2 .motto-x:hover:not(:active) { background: rgba(255,255,255,.16); }
.motto-h2__inner { position: relative; z-index: 5; width: 100%; max-width: 620px; margin-inline: auto;
  flex: 1; display: flex; flex-direction: column; }
.motto-h2__warn { display: inline-flex; align-items: center; gap: 8px; font-size: 11px; font-weight: 900;
  letter-spacing: .26em; color: #FF6B6B; }
.motto-h2__dot { width: 8px; height: 8px; border-radius: 50%; background: #FF3B3B;
  animation: mottoPulse 1.4s infinite; }
@keyframes mottoPulse { 0% { box-shadow: 0 0 0 0 rgba(255,59,59,.6); }
  70% { box-shadow: 0 0 0 11px rgba(255,59,59,0); } 100% { box-shadow: 0 0 0 0 rgba(255,59,59,0); } }
.motto-h2__clock { margin: 14px 0 4px; }
.motto-h2__clock .lab { font-size: 12px; color: rgba(255,255,255,.45); letter-spacing: .16em; margin-bottom: 2px; }
.motto-h2__time { font-size: 58px; font-weight: 900; line-height: 1.05; font-variant-numeric: tabular-nums;
  letter-spacing: .01em;
  background: linear-gradient(180deg, #FFF 20%, #FF8A6B 100%); -webkit-background-clip: text;
  background-clip: text; color: transparent; }
.motto-h2__dayleft { font-size: 12.5px; color: rgba(255,255,255,.5); font-variant-numeric: tabular-nums; }
.motto-h2__dayleft b { color: #FF9080; font-weight: 900; }
.motto-h2__rule { height: 1px; background: linear-gradient(90deg, rgba(225,29,46,.7), transparent); margin: 16px 0; }
.motto-h2__mid { flex: 1; display: flex; flex-direction: column; justify-content: center; }
.motto-h2__before { font-size: 12px; font-weight: 800; color: rgba(255,255,255,.45);
  letter-spacing: .2em; margin-bottom: 10px; }
.motto-overlay.is-h2 .motto-quote { line-height: 1.55; }
.motto-h2__btn { display: inline-flex; align-items: center; gap: 9px;
  background: linear-gradient(100deg, #E11D2E, #FF5A2D);
  color: #fff; border: 0; border-radius: 12px; font: inherit; font-size: 15px; font-weight: 900;
  letter-spacing: .08em; padding: 15px 30px; cursor: pointer;
  box-shadow: 0 12px 34px rgba(225,29,46,.35);
  transition: transform .15s ease, filter .15s ease; }
.motto-h2__btn:hover:not(:active) { transform: translateY(-2px); filter: brightness(1.1); }
.motto-h2__tip { margin-top: 11px; font-size: 11px; color: rgba(255,255,255,.36); letter-spacing: .08em; }
.motto-overlay.is-h2 .motto-quote[data-len="s"] { font-size: 33px; }
.motto-overlay.is-h2 .motto-quote[data-len="m"] { font-size: 25px; }
.motto-overlay.is-h2 .motto-quote[data-len="l"] { font-size: 20px; }
.motto-overlay.is-h2.is-on .motto-h2__time { animation: mottoClockIn .8s .15s both; }
@keyframes mottoClockIn { from { opacity: 0; filter: blur(6px); } to { opacity: 1; filter: blur(0); } }

@media (max-width: 640px) {
  .motto-overlay.is-h1 { padding: 24px 20px; }
  .motto-overlay.is-h1 .motto-quote[data-len="s"] { font-size: 29px; }
  .motto-overlay.is-h1 .motto-quote[data-len="m"] { font-size: 23px; }
  .motto-overlay.is-h1 .motto-quote[data-len="l"] { font-size: 18px; }
  .motto-overlay.is-h2 { padding: 24px 20px; }
  .motto-overlay.is-h2 .motto-h2__time { font-size: 44px; }
  .motto-overlay.is-h2 .motto-quote[data-len="s"] { font-size: 27px; }
  .motto-overlay.is-h2 .motto-quote[data-len="m"] { font-size: 21px; }
  .motto-overlay.is-h2 .motto-quote[data-len="l"] { font-size: 17px; }
}

/* —— 座右铭行内标记（用户在设置页工具栏插入；解析见 mottoInlineMd） ——
   **粗** ~~删~~ __下划线__ ~波浪~ ++放大++ [f:y]快乐体[/f]；装饰一律 currentColor 适配四种卡片底 */
@font-face {
  font-family: 'MottoKuaiLe';
  src: url('/s/motto-kuaile.woff2') format('woff2');
  font-display: swap;
  /* 站酷快乐体 OFL，已子集到 GB2312 一级 3755 字 + ASCII/常用标点；缺字自动走 fallback 链 */
}
.motto-quote .mi-b { font-weight: 900; }
.motto-quote .mi-s { text-decoration: line-through currentColor; opacity: .6; }
.motto-quote .mi-u { text-decoration: underline currentColor; text-underline-offset: 4px; text-decoration-thickness: 2px; }
.motto-quote .mi-w { text-decoration: underline wavy currentColor; text-underline-offset: 5px; }
.motto-quote .mi-big { font-size: 1.28em; }
.motto-quote .mi-y { font-family: 'MottoKuaiLe', "Yuanti SC", "YouYuan", "幼圆", "PingFang SC", "Microsoft YaHei", sans-serif; font-weight: 400; }

/* —— 设置页：座右铭工具栏 —— */
.motto-tb { display: flex; gap: 6px; flex-wrap: wrap; margin: 2px 0 8px; }
.motto-tb button { border: 1px solid var(--border-strong); background: var(--surface); color: var(--label);
  border-radius: 7px; font: inherit; font-size: 12px; padding: 3px 11px; cursor: pointer;
  transition: border-color .15s, color .15s; }
.motto-tb button:hover:not(:active) { border-color: var(--brand-text); color: var(--brand-strong); }
.motto-tb button[data-tag="font"] { color: var(--brand-strong); border-color: var(--brand-border); background: var(--brand-tint); }

/* —— 设置页：每日勉励风格选择缩略卡 —— */
.motto-input {
  width: 100%; border: 1px solid var(--border-strong); border-radius: 8px;
  background: var(--surface); color: var(--text); font: inherit; font-size: 14px;
  padding: 9px 11px; resize: vertical;
}
.motto-input:focus { outline: none; border-color: var(--brand-text); }
@media (max-width: 640px) {
  /* 手机端输入框随内容自动增高（JS 按 scrollHeight 设 height），去掉拉伸手柄避免打架 */
  .motto-input { resize: none; }
}
.motto-styles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 6px; }
.motto-style {
  flex: 1; border: 1.5px solid var(--border-strong); border-radius: 10px; overflow: hidden;
  background: var(--surface); color: var(--text); font: inherit; padding: 0; cursor: pointer;
  text-align: left; transition: border-color .15s ease;
}
.motto-style .ms-prev {
  height: 46px; display: flex; align-items: center; justify-content: center;
  font-size: 12.5px; font-weight: 800; letter-spacing: .04em;
}
.motto-style[data-style="a"] .ms-prev { color: #F4F5FF;
  background:
    radial-gradient(circle at 18% 20%, rgba(139,92,246,.85), transparent 60%),
    radial-gradient(circle at 85% 30%, rgba(34,211,238,.55), transparent 60%),
    radial-gradient(circle at 60% 110%, rgba(236,72,153,.6), transparent 62%), #0A0A13;
}
.motto-style[data-style="c"] .ms-prev { color: #4A4030; background: #F0E7D2;
  font-family: "Yuanti SC", "YouYuan", "幼圆", "PingFang SC", "Microsoft YaHei", sans-serif; }
.motto-style[data-style="h1"] .ms-prev { color: #F4F2EE; background: #0A0A0C; position: relative;
  overflow: hidden; font-weight: 900; letter-spacing: .12em; }
.motto-style[data-style="h1"] .ms-prev::before { content: ''; position: absolute; top: 0; left: 0; right: 0;
  height: 5px; background: repeating-linear-gradient(-45deg, #E11D2E 0 6px, #0A0A0C 6px 12px); }
.motto-style[data-style="h2"] .ms-prev { color: #FF8A6B; background: #0E0F14;
  font-weight: 900; font-variant-numeric: tabular-nums; letter-spacing: .04em; gap: 6px; }
.motto-style[data-style="h2"] .ms-prev::before { content: ''; width: 7px; height: 7px; border-radius: 50%;
  background: #FF3B3B; box-shadow: 0 0 6px #FF3B3B; flex-shrink: 0; }
.motto-style .ms-prev i { display: block; width: 58%; height: 26px; border-radius: 5px; background: #FFFDF3;
  box-shadow: 0 3px 8px rgba(110,84,40,.25); transform: rotate(-1.5deg); }
.motto-style .ms-name { display: block; padding: 7px 10px; font-size: 13px; }
.motto-style .ms-name small { display: block; font-size: 11px; color: var(--muted); font-weight: 400; }
.motto-style.on { border-color: var(--brand-text); box-shadow: 0 0 0 1px var(--brand); }

/* ============ 界面背景选择面板（底部弹层：实时预览 + 横向滚动色块） ============ */
.bg-sheet-mask {
  display: none; position: fixed; inset: 0; z-index: 1200;
  background: rgba(0,0,0,.35); align-items: flex-end; justify-content: center;
}
.bg-sheet-mask.on { display: flex; }
.bg-sheet {
  width: 100%; max-width: 460px;
  background: var(--surface); border-radius: 22px 22px 0 0;
  padding: 8px 18px calc(18px + env(safe-area-inset-bottom, 0px));
  box-shadow: 0 -12px 48px rgba(0,0,0,.22);
  animation: bgSheetIn .24s ease;
}
@keyframes bgSheetIn { from { transform: translateY(40px); opacity: .4; } to { transform: none; opacity: 1; } }
.bg-sheet__handle { width: 40px; height: 4px; border-radius: 999px; background: var(--border-strong); margin: 4px auto 12px; }

/* 实时预览卡片：背景随所选色块（与 .todo-fullscreen 同选择器），内部 mock 手风琴磨砂随 --bg-veil */
.bg-sheet__preview {
  height: 218px; border-radius: 18px; overflow: hidden;
  background: var(--bgimg-default); border: 1px solid var(--border);
  display: flex; flex-direction: column; padding: 10px;
}
.bg-sp-top {
  display: flex; align-items: center; gap: 8px; flex-shrink: 0;
  padding: 6px 10px; border-radius: 11px; background: var(--surface); border: 1px solid var(--border);
  font-size: 12.5px; color: var(--label); font-weight: 600; margin-bottom: 8px;
}
.bg-sp-top .bg-sp-seg { flex: 1; text-align: center; }
.bg-sp-inner {
  flex: 1; border-radius: 13px; padding: 4px 8px; overflow: hidden;
  background: var(--bg-veil); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
}
/* 默认背景（data-bg 空）时 --bg-veil 未定义，退回主题容器色 */
.bg-sp-inner { background: var(--surface); }
html[data-bg]:not([data-bg=""]) .bg-sp-inner { background: var(--bg-veil); }
.bg-sp-row { display: flex; align-items: center; font-size: 12.5px; color: var(--text); padding: 5px 4px; }
.bg-sp-row.root { font-weight: 700; border-left: 3px solid var(--brand); padding-left: 8px; }
.bg-sp-row.root i { margin-left: auto; font-style: normal; font-size: 11px; color: var(--muted); }
.bg-sp-row.child { padding-left: 20px; opacity: .9; font-size: 12px; }
.bg-sp-row.child.done { opacity: .45; text-decoration: line-through; }
/* 选了非空（浅色）背景时，预览样图恒显浅色——暗色主题下也模拟浅色全屏，不跟随主题 */
html[data-bg]:not([data-bg=""]) .bg-sp-top { background: #fff; color: #5f6470; border-color: #e9ecf3; }
html[data-bg]:not([data-bg=""]) .bg-sp-inner { background: #fbfbfd; }
html[data-bg]:not([data-bg=""]) .bg-sp-row { color: #333a44; }
html[data-bg]:not([data-bg=""]) .bg-sp-row.root { border-left-color: #8b5cf6; }

.bg-sheet__label { font-size: 13px; color: var(--label); margin: 14px 2px 9px; }
/* 分类 tabs（无 / 颜色 / 渐变） */
.bg-cattabs { display:flex; gap:6px; background:var(--surface-2); border-radius:13px; padding:4px; margin-bottom:14px; }
.bg-cattab { flex:1; border:0; border-radius:10px; padding:8px; font-size:13.5px; font-weight:700;
  font-family:inherit; cursor:pointer; background:transparent; color:var(--label); transition:background .15s,color .15s; }
.bg-cattab.on { background:var(--surface); color:var(--text-strong); box-shadow:0 1px 4px rgba(20,20,40,.1); }
/* 色块组：仅当前分类显示；单行横向排列，PC 鼠标按住拖拽、手机触摸滑动（JS 见 assets） */
.bg-swgroup { display:none; flex-wrap:nowrap; gap:12px; overflow-x:auto;
  padding:2px 2px 10px; scrollbar-width:none; cursor:grab; }
.bg-swgroup.show { display:flex; }
.bg-swgroup::-webkit-scrollbar { display:none; }
.bg-swgroup.dragging { cursor:grabbing; }
/* 色块 */
.bg-sw { position:relative; flex-shrink:0; width:56px; height:56px; border-radius:16px;
  border:2px solid transparent; padding:0; cursor:pointer; }
.bg-sw.on { border-color:var(--brand-text); }
.bg-sw::after {
  content:'\\2713'; position:absolute; right:-5px; bottom:-5px; width:22px; height:22px;
  border-radius:50%; background:var(--brand); color:#fff; font-size:13px; display:none; place-items:center;
  border:2px solid var(--surface);
}
.bg-sw.on::after { display:grid; }
/* 色块底色：无=缩略，渐变=背景，纯色=实色（始终展示代表色） */
.bg-sw[data-bg=""] { background:var(--sw-default); }
.bg-sw[data-bg="aurora"] { background:var(--bgimg-aurora); }
.bg-sw[data-bg="dawn"]   { background:var(--bgimg-dawn); }
.bg-sw[data-bg="matcha"] { background:var(--bgimg-matcha); }
.bg-sw[data-bg="sea"]    { background:var(--bgimg-sea); }
.bg-sw[data-bg="dusk"]   { background:var(--bgimg-dusk); }
.bg-sw[data-bg="solid-indigo"] { background:#4f69c3; }
.bg-sw[data-bg="solid-steel"]  { background:#407094; }
.bg-sw[data-bg="solid-teal"]   { background:#2e8c88; }
.bg-sw[data-bg="solid-green"]  { background:#139364; }
.bg-sw[data-bg="solid-brown"]  { background:#b07a52; }
.bg-sw[data-bg="solid-rose"]   { background:#c05678; }
.bg-sw[data-bg="solid-purple"] { background:#8d6ac2; }
.bg-sw[data-bg="solid-slate"]  { background:#4a5568; }
.bg-sw[data-bg="solid-mint"]   { background:#dcefe6; }
.bg-sw[data-bg="solid-sky"]    { background:#ddeaf6; }
.bg-sheet__actions { display: flex; gap: 10px; margin-top: 16px; }
.bg-sheet__actions .btn { flex: 1; }
/* 手机浏览器: .m-tabbar(z-index 1002) 层叠高于全屏层(1000), 贴底弹出的背景 sheet 底部按钮会被
   Tab 栏盖住; 有 tabbar 时遮罩底边抬到 Tab 栏之上, sheet 限高内部可滚保证保存按钮可达。
   App 壳不输出 .m-tabbar, 本规则不生效(对齐 .todo-drawer 的处理) */
@media (max-width: 640px) {
  body:has(.m-tabbar) .bg-sheet-mask { bottom: calc(60px + env(safe-area-inset-bottom, 0px)); }
  body:has(.m-tabbar) .bg-sheet {
    max-height: 100%;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }
}

/* 设置页「界面背景」入口行 */
.bg-pick-row { display: flex; align-items: center; gap: 12px; margin-top: 10px; }
.bg-pick-thumb {
  width: 46px; height: 46px; border-radius: 13px; flex-shrink: 0;
  background: var(--bgimg-default); border: 1px solid var(--border);
}
.bg-pick-thumb[data-bg="aurora"] { background: var(--bgimg-aurora); }
.bg-pick-thumb[data-bg="dawn"]   { background: var(--bgimg-dawn); }
.bg-pick-thumb[data-bg="matcha"] { background: var(--bgimg-matcha); }
.bg-pick-thumb[data-bg="sea"]    { background: var(--bgimg-sea); }
.bg-pick-thumb[data-bg="dusk"]   { background: var(--bgimg-dusk); }
.bg-pick-thumb[data-bg="solid-indigo"] { background:#4f69c3; }
.bg-pick-thumb[data-bg="solid-steel"]  { background:#407094; }
.bg-pick-thumb[data-bg="solid-teal"]   { background:#2e8c88; }
.bg-pick-thumb[data-bg="solid-green"]  { background:#139364; }
.bg-pick-thumb[data-bg="solid-brown"]  { background:#b07a52; }
.bg-pick-thumb[data-bg="solid-rose"]   { background:#c05678; }
.bg-pick-thumb[data-bg="solid-purple"] { background:#8d6ac2; }
.bg-pick-thumb[data-bg="solid-slate"]  { background:#4a5568; }
.bg-pick-thumb[data-bg="solid-mint"]   { background:#dcefe6; }
.bg-pick-thumb[data-bg="solid-sky"]    { background:#ddeaf6; }

/* ============ 待办顶部一行回车快录（PC/手机通用） ============ */
.todo-quick-add {
  display: flex; align-items: center; gap: 8px;
  margin-bottom: 12px; padding: 6px 8px 6px 12px;
  background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r-md);
  transition: border-color .15s, box-shadow .15s;
}
.todo-quick-add:focus-within {
  border-color: var(--brand-strong); box-shadow: 0 0 0 3px var(--brand-tint);
}
.todo-quick-add input, .todo-quick-add .todo-title-editor {
  flex: 1; min-width: 0; border: 0; background: transparent; color: var(--text);
  font-size: 14px; font-family: inherit; padding: 6px 2px; margin: 0; outline: none;
}
.todo-quick-add input::placeholder,
.todo-quick-add .todo-title-editor.is-empty::before { color: var(--muted); }
.todo-quick-add .todo-title-editor {
  white-space: nowrap; overflow-x: auto; overflow-y: hidden;
  scrollbar-width: none; -webkit-overflow-scrolling: touch;
}
.todo-quick-add .todo-title-editor::-webkit-scrollbar { display: none; }
.todo-quick-due {
  flex: none; padding: 3px 8px; border-radius: 999px;
  background: var(--brand-tint); color: var(--brand-text);
  font-size: 12px; line-height: 1.4; white-space: nowrap;
}
.todo-quick-due[hidden] { display: none; }
.todo-quick-add .btn { margin-bottom: 0; flex-shrink: 0; }

/* ============ 全模块手机端渐进式披露（PC >640px 完全隐藏这些辅助元素） ============ */
.pd-more-wrap { position: relative; display: none; flex-shrink: 0; }
.pd-pop {
  position: absolute; right: 0; top: calc(100% + 6px); z-index: 320; min-width: 156px;
  display: none; flex-direction: column; gap: 2px; padding: 6px;
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-md);
  box-shadow: 0 12px 32px rgba(20,20,40,.18), 0 2px 8px rgba(20,20,40,.08);
}
.pd-pop.show { display: flex; }
.pd-pop__item {
  display: flex; align-items: center; gap: 8px; width: 100%; border: 0; background: none;
  color: var(--text); font-family: inherit; font-size: 13.5px; text-align: left;
  padding: 9px 11px; border-radius: 8px; cursor: pointer; white-space: nowrap;
}
.pd-pop__item:active, .pd-pop__item:hover { background: var(--surface-2); }
.pd-toggle-btn {
  display: none; align-items: center; justify-content: center; gap: 4px;
  border: 1px solid var(--border); background: var(--surface-2); color: var(--label);
  border-radius: 999px; padding: 5px 12px; font-size: 12px; font-weight: 600;
  font-family: inherit; cursor: pointer; white-space: nowrap; flex-shrink: 0;
}
.pd-expand-row {
  display: none; width: 100%; margin-top: 8px; padding: 8px 12px;
  border: 1px dashed var(--border-strong); background: var(--surface-2); color: var(--label);
  border-radius: var(--r-sm); font-size: 12.5px; font-weight: 600; font-family: inherit; cursor: pointer;
}
.pd-seg {
  display: none; gap: 4px; padding: 4px; margin-bottom: 12px;
  background: var(--surface-2); border-radius: 10px;
}
.pd-seg button {
  flex: 1; border: 0; background: transparent; color: var(--muted);
  font-size: 13px; font-weight: 700; padding: 7px 10px; border-radius: 8px;
  font-family: inherit; cursor: pointer;
}
.pd-seg button.on {
  background: var(--surface); color: var(--brand-text); box-shadow: 0 1px 3px rgba(0,0,0,.08);
}
.pd-view-bar { display: none; }
.pd-view-tools:empty { display: none; }
.pd-view-hidden { display: none !important; }
.pd-view-head-hidden { display: none !important; }

@media (max-width: 640px) {
  .pd-more-wrap { display: inline-flex; }
  .pd-toggle-btn { display: inline-flex; }
  .pd-expand-row { display: block; }
  .pd-seg { display: flex; }
  .pd-m-hide { display: none !important; }
  .pd-m-row-extra { display: none !important; }
  .card:has(.pd-pop.show) { z-index: 120; overflow: visible; }

  /* 图表/明细统一 Tab：Tab 与时间筛选独立成一行，位于两张面板之前 */
  .pd-view-bar { display: block; margin-bottom: 10px; }
  .pd-view-tabs { margin-bottom: 8px; }
  .pd-view-tools { min-width: 0; }
  .pd-view-tools .f-range-pills,
  .pd-view-tools .w-range-pills,
  .pd-view-tools .as-range-pills { width: 100%; }
  .pd-view-tools .weight-chart-tools,
  .pd-view-tools .as-head-tools { display: flex; width: 100%; margin: 0; flex: none; }
  .pd-view-tools .as-head-tools { justify-content: space-between; }
  .pd-view-tools .as-custom-months { width: 100%; margin-top: 8px; }

  /* 待办：头部合并减重，不再隐藏滚动条横滑截断按钮；操作区可收缩以测量是否放得下 */
  .todo-topbar { flex-direction: row; align-items: center; justify-content: space-between; padding: 10px 14px; }
  /* 无 AI 入口时标题不参与收缩（有 AI 入口时由 :has(.ai-todo-entry) 规则独占首行） */
  .todo-topbar__intro:not(:has(.ai-todo-entry)) { flex: 0 0 auto; }
  .todo-topbar__sub { display: none; }
  .todo-topbar__actions { flex: 0 1 auto; min-width: 0; overflow: visible; padding: 0; }
  .todo-hero { padding: 14px 16px; gap: 10px; }
  .todo-hero__story { font-size: 18px; margin: 6px 0 4px; }
  #todoFilter .pd-m-filter-extra { display: none; }
  #todoFilter.pd-filter-open .pd-m-filter-extra { display: inline-flex; }
  .todo-chart-card.pd-m-collapsed .todo-range#chartRange,
  .todo-chart-card.pd-m-collapsed .todo-chart-summary,
  .todo-chart-card.pd-m-collapsed #todoChart {
    display: none !important;
  }
  .todo-chart-card.pd-m-collapsed .todo-chart-head { margin-bottom: 0; }

  /* 仪表盘：空状态紧凑化 */
  .dash-empty--svg { padding: 16px 12px; gap: 4px; }
  .dash-empty--svg svg { width: 44px; height: 44px; }

  /* 基金：分布环图默认折叠、顶栏收口；切换按钮独占一行，禁止与环图/图例横排撑破画面 */
  .fund-topbar { flex-direction: row; align-items: center; justify-content: space-between; }
  .fund-topbar__actions { overflow: visible; }
  .fund-hero__donut { flex-wrap: wrap; gap: 10px; max-width: 100%; overflow: hidden; }
  .fund-hero__donut > .pd-toggle-btn { flex: 0 0 100%; width: 100%; margin: 0; }
  .fund-hero__donut.pd-m-collapsed { overflow: visible; }
  .fund-hero__donut.pd-m-collapsed .fund-donut-wrap,
  .fund-hero__donut.pd-m-collapsed .fund-donut-side { display: none !important; }
  .fund-donut-wrap { width: 128px; height: 128px; max-width: 128px; flex: 0 0 128px; }
  .fund-donut-wrap canvas { display: block; width: 100% !important; height: 100% !important; max-width: 128px; }
  .fund-donut-side { flex: 1 1 0; min-width: 0; max-width: 200px; }
  .pd-view-bar--fund { order: 2; }
  .fund-main { display: contents; }
  .fund-main > .card { order: 3; }
  .pd-view-bar--fund ~ .fund-main > .card { order: 3; }
  .fund-side > .card:first-child { order: 1; }
  .fund-side > .push-card { order: 4; }
  .fund-side > .card:last-child { order: 5; }

  /* 体重：Tab 位于曲线卡与历史卡之前，筛选行固定在 Tab 下方 */
  .pd-view-bar--weight { order: 0; }

  /* 资产：Tab 下方筛选对两张图共用 */

  /* 定时任务 / 通知渠道：KPI 三列紧凑一行，顶栏收口 */
  .mon-topbar { flex-direction: row; align-items: center; justify-content: space-between; }
  .mon-kpis { gap: 8px; }
  .mon-kpi { flex-direction: column; align-items: flex-start; gap: 2px; padding: 9px 10px; }
  .mon-kpi__v { font-size: 18px; }
}

/* ============ 粗指针设备（触摸/触控笔）触控热区提升 ============
   独立 pointer:coarse 媒体块，不嵌入 max-width 块（平板触控笔同样命中）；
   PC（pointer:fine）样式零变化。只提 min-height/固定尺寸，不改版式与配色。 */
@media (pointer: coarse) {
  /* 待办全屏顶栏：图标钮 38→44，文字段钮/退出钮保底 40（固定 height 时 min-height 同样胜出） */
  .fs-iconbtn { width: 44px; height: 44px; }
  .fs-segbtn { min-height: 40px; }
  .fs-exitbtn { min-height: 40px; }
  /* 独立按钮 min-height 42；inline-flex 保证加高后文字仍垂直居中（仅 coarse 改 display，fine 不变） */
  .btn:not(.sm) { min-height: 42px; display: inline-flex; align-items: center; justify-content: center; }
  /* 小按钮全局保 32 紧凑底线（表格操作列），独立场景的内联添加钮提至 40 */
  .btn.sm { min-height: 32px; }
  .todo-inline-add__actions .btn.sm,
  .todo-detail-adder__row .btn.sm { min-height: 40px; }
  /* 体重步进钮（高频） */
  .w-step-btn { min-height: 38px; display: inline-flex; align-items: center; justify-content: center; }
  /* 四类区间胶囊统一 38px；手机端本就横滑，加高不产生横向滚动 */
  .w-range-pills button,
  .f-range-pills button,
  .as-range-pills button,
  .todo-range button { min-height: 38px; display: inline-flex; align-items: center; }
  /* 下拉菜单与待办操作菜单整行可点区域提至 44 */
  .dropdown-menu button { min-height: 44px; }
  .todo-op-menu__item { min-height: 44px; }
}
`;

/**
 * 每日勉励卡（用户私有座右铭）：全屏弹层，四种风格 a/c/h1/h2。
 * user.motto 非空才输出 DOM；是否自动展示由内联脚本按设备(pc/mobile/app)×频率(daily/every/off)
 * 结合 user.mottoFreq/user.mottoSeen/user.mottoToday 与 sessionStorage 决定。
 * 关闭经 POST /api/auth/motto-seen {device} 按服务端时区记该设备已读；设置页可调 window.__mottoPreview() 手动唤出。
 * @param {Object} user - { motto, mottoStyle, mottoFreq, mottoSeen, mottoToday, appShell, tzOffset }
 * @returns {string}
 */
// 座右铭行内标记解析：先整体 HTML 转义再替换为固定 span（插入内容不含任何用户原文拼进标签，防 XSS）。
// **粗** ~~删~~ __下划线__ ~波浪~ ++放大++ [f:y]快乐体[/f]；~~ 删除线必须先于 ~ 波浪处理。
// 每轮只替换一处、多轮收敛，支持标记互相嵌套（如 **++又粗又大++**）。
function mottoInlineMd(text) {
  const escHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  let h = escHtml(text);
  const rules = [
    [/\*\*([^*\n]+)\*\*/, '<span class="mi-b">$1</span>'],
    [/~~([^~\n]+)~~/, '<span class="mi-s">$1</span>'],
    [/__([^_\n]+)__/, '<span class="mi-u">$1</span>'],
    [/~([^~\n]+)~/, '<span class="mi-w">$1</span>'],
    [/\+\+([^+\n]+)\+\+/, '<span class="mi-big">$1</span>'],
    [/\[f:y\]([\s\S]+?)\[\/f\]/, '<span class="mi-y">$1</span>']
  ];
  let changed = true;
  let guard = 0;
  while (changed && guard < 30) {
    changed = false;
    for (const [re, rep] of rules) {
      const next = h.replace(re, rep);
      if (next !== h) { h = next; changed = true; }
    }
    guard++;
  }
  return h;
}

function renderMottoCard(user) {
  const motto = user && user.motto;
  if (!motto) return '';
  const style = ['a', 'c', 'h1', 'h2'].includes(user.mottoStyle) ? user.mottoStyle : 'a';
  // 字号分档按去除标记符号后的纯文本长度，避免 ** 等控制符把句子顶到大一档
  const plainLen = Array.from(motto
      .replace(/\*\*|~~|__|\+\+|\[f:y\]|\[\/f\]|~/g, '')
      .trim()).length;

  // 按用户时区(tz_offset)直出今日日期，避免前端时区偏差
  const d = new Date(Date.now() + (Number.isFinite(user.tzOffset) ? user.tzOffset : 8) * 3600 * 1000);
  const wk = '日一二三四五六'[d.getUTCDay()];
  const md = String(d.getUTCMonth() + 1).padStart(2, '0') + ' / ' + String(d.getUTCDate()).padStart(2, '0');
  const dot = `${d.getUTCMonth() + 1}.${d.getUTCDate()} 周${wk}`;
  const iso = `${d.getUTCFullYear()}-${md.replace(' / ', '-')}`;

  const len = plainLen <= 14 ? 's' : (plainLen <= 30 ? 'm' : 'l');
  const quote = `<div class="motto-quote" data-len="${len}">${mottoInlineMd(motto)}</div>`;

  const ICON_ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/></svg>';
  const ICON_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.4M12 19.6V22M2 12h2.4M19.6 12H22M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M19.1 4.9l-1.7 1.7M6.6 17.4l-1.7 1.7"/></svg>';
  const ICON_WAVE = '<svg class="motto-c__wave" viewBox="0 0 120 10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M2 6c8-4 14 4 22 0s14 4 22 0 14 4 22 0 14 4 22 0 14 4 26 0"/></svg>';
  const ICON_STAR = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c.6 5.2 2.8 7.4 8 8-5.2.6-7.4 2.8-8 8-.6-5.2-2.8-7.4-8-8 5.2-.6 7.4-2.8 8-8z"/></svg>';
  const ICON_HEART = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.9-10-9.3C.4 8.6 2.3 5 5.7 5c2 0 3.4 1.1 4.3 2.6h4C14.9 6.1 16.3 5 18.3 5c3.4 0 5.3 3.6 3.7 6.7C19.5 16.1 12 21 12 21z"/></svg>';
  const ICON_DOT = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="5"/></svg>';

  let inner;
  if (style === 'a') {
    inner = `<div class="motto-a__aurora" aria-hidden="true"><span></span><span></span><span></span></div>
       <div class="motto-a__veil" aria-hidden="true"></div>
       <button type="button" class="motto-x" data-motto-close aria-label="关闭（今日不再显示）">✕</button>
       <div class="motto-a__top" data-rise style="animation-delay:.05s"><span class="motto-a__badge">DAILY</span><span class="motto-a__date">${md} 周${wk}</span></div>
       <div class="motto-a__mid">
         <div data-rise style="animation-delay:.22s">${quote}</div>
       </div>
       <button type="button" class="motto-a__cta" data-rise style="animation-delay:.5s" data-motto-close>开始今天 ${ICON_ARROW}</button>
       <div class="motto-a__again" data-rise style="animation-delay:.64s">今日仅此一次 · 明天再见</div>`;
  } else if (style === 'c') {
    inner = `<button type="button" class="motto-x" data-motto-close aria-label="关闭（今日不再显示）">✕</button>
       <span class="motto-c__tape t1" aria-hidden="true"></span><span class="motto-c__tape t2" aria-hidden="true"></span>
       <span class="motto-c__sticker s1" aria-hidden="true">${ICON_STAR}</span>
       <span class="motto-c__sticker s2" aria-hidden="true">${ICON_HEART}</span>
       <span class="motto-c__sticker s3" aria-hidden="true">${ICON_DOT}</span>
       <div class="motto-c__note">
         <div class="motto-c__head">${ICON_SUN}<span>${dot} · 今日打气</span></div>
         ${quote}
         ${ICON_WAVE}
       </div>
       <button type="button" class="motto-c__cta" data-motto-close data-rise style="animation-delay:.7s">贴进今天！</button>`;
  } else if (style === 'h1') {
    inner = `<div class="motto-h1__hazard top" aria-hidden="true"></div><div class="motto-h1__hazard bot" aria-hidden="true"></div>
       <button type="button" class="motto-x" data-motto-close aria-label="关闭（今日不再显示）">✕</button>
       <div class="motto-h1__frame">
         <div class="motto-h1__top" data-rise style="animation-delay:.05s">
           <span class="motto-h1__writ">战 书</span>
           <span class="motto-h1__no">NO. ${iso}</span>
         </div>
         <div class="motto-h1__mid">
           <div class="motto-h1__kick" data-rise style="animation-delay:.15s">致 又 想 找 借 口 的 你</div>
           ${quote}
         </div>
         <div class="motto-h1__sign" data-rise style="animation-delay:.75s">
           <span class="motto-h1__stamp">今日必办</span>
           <span class="motto-h1__date">${dot}</span>
         </div>
       </div>
       <div class="motto-h1__actions" data-rise style="animation-delay:.6s">
         <button type="button" class="motto-h1__btn" data-motto-close>干，就现在 ${ICON_ARROW}</button>
         <div class="motto-h1__tip">今日只下一道 · 明天此时再战</div>
       </div>`;
  } else {
    inner = `<div class="motto-h2__glow" aria-hidden="true"></div>
       <button type="button" class="motto-x" data-motto-close aria-label="关闭（今日不再显示）">✕</button>
       <div class="motto-h2__inner">
         <div class="motto-h2__warn" data-rise style="animation-delay:.05s"><span class="motto-h2__dot"></span>最 后 通 牒 · 时 间 在 烧</div>
         <div class="motto-h2__clock" data-rise style="animation-delay:.1s">
           <div class="lab">你的今天还剩</div>
           <div class="motto-h2__time" data-clock>--:--:--</div>
           <div class="motto-h2__dayleft">今年还剩 <b data-days>--</b> 天 · 没一天能重来</div>
         </div>
         <div class="motto-h2__rule"></div>
         <div class="motto-h2__mid">
           <div class="motto-h2__before" data-rise style="animation-delay:.4s">在今天结束之前，记住：</div>
           <div data-rise style="animation-delay:.5s">${quote}</div>
         </div>
         <div data-rise style="animation-delay:.7s">
           <button type="button" class="motto-h2__btn" data-motto-close>现在就去做 ${ICON_ARROW}</button>
           <div class="motto-h2__tip">关掉它不难 · 难的是关掉之后真的去做</div>
         </div>
       </div>`;
  }

  // 弹不弹由前端按「设备 × 频率」决定（视口宽度只有客户端知道）：
  //   app 由服务端头权威判定；浏览器按 <=640px 归 mobile（与底部 Tab 同一断点）
  //   daily: 该设备服务端已读日 != 今日，且本会话未关闭过 → 弹；every: 本会话未弹过 → 弹；off: 不弹
  //   会话态用 sessionStorage 挡住同标签/同 App 进程内的后续页面，daily 持久态由后端按设备独立记录
  const jsJson = o => JSON.stringify(o).replace(/</g, '\\u003c');
  const js = `(function(){
  var ov = document.getElementById('mottoOverlay');
  if (!ov) return;
  var cfg = ${jsJson(user.mottoFreq || {})};
  var seen = ${jsJson(user.mottoSeen || {})};
  var today = ${jsJson(user.mottoToday || '')};
  var device = ${user.appShell ? 'true' : 'false'} ? 'app' : (window.innerWidth <= 640 ? 'mobile' : 'pc');
  var freq = cfg[device] || 'daily';
  var appShown = !!(window.AppShell && window.AppShell.hasMottoShown && window.AppShell.hasMottoShown());
  var due = false;
  if (freq === 'every') due = !appShown && sessionStorage.getItem('mottoOpen') !== '1';
  else if (freq === 'daily') due = !appShown && seen[device] !== today && sessionStorage.getItem('mottoDaily') !== today;
  if (due) {
    ov.classList.add('is-on');
    if (window.AppShell && window.AppShell.markMottoShown) window.AppShell.markMottoShown();
    if (freq === 'every') sessionStorage.setItem('mottoOpen', '1');
    else sessionStorage.setItem('mottoDaily', today);
  }
  var closing = false;
  function closeMotto(){
    if (closing) return; closing = true;
    ov.classList.add('is-closing');
    if (window.AppShell && window.AppShell.markMottoShown) window.AppShell.markMottoShown();
    sessionStorage.setItem('mottoDaily', today);
    try {
      fetch('/api/auth/motto-seen', { method:'POST', keepalive:true, credentials:'same-origin',
        headers:{'Content-Type':'application/json'}, body: JSON.stringify({ device: device }) });
    } catch(e) {}
    setTimeout(function(){ ov.classList.remove('is-on','is-closing'); closing = false; }, 300);
  }
  ov.addEventListener('click', function(e){
    if (e.target === ov || e.target.closest('[data-motto-close]')) closeMotto();
  });
  document.addEventListener('keydown', function(e){
    if (e.key === 'Escape' && ov.classList.contains('is-on')) closeMotto();
  });
  window.__mottoPreview = function(){ ov.classList.add('is-on'); };
${style === 'h2' ? `  // H2 最后通牒：按用户时区(tz_offset)实时倒计时到今天 24:00 与今年剩余天数
  var tz = ${Number.isFinite(user.tzOffset) ? user.tzOffset : 8};
  var clockEl = ov.querySelector('[data-clock]');
  var daysEl = ov.querySelector('[data-days]');
  var pad2 = function(n){ return (n < 10 ? '0' : '') + n; };
  function mottoTick(){
    var nowMs = Date.now();
    var sd = new Date(nowMs + tz * 3600000);
    var midnight = Date.UTC(sd.getUTCFullYear(), sd.getUTCMonth(), sd.getUTCDate() + 1) - tz * 3600000;
    var yearEnd = Date.UTC(sd.getUTCFullYear() + 1, 0, 1) - tz * 3600000;
    var left = Math.max(0, midnight - nowMs);
    if (clockEl) clockEl.textContent = pad2(Math.floor(left / 3600000)) + ':'
      + pad2(Math.floor(left % 3600000 / 60000)) + ':' + pad2(Math.floor(left % 60000 / 1000));
    if (daysEl) daysEl.textContent = Math.ceil((yearEnd - nowMs) / 86400000);
  }
  mottoTick();
  setInterval(mottoTick, 1000);` : ''}
})();`;

  // is-on 由内联脚本按设备/频率决定，服务端不预判
  return `<div class="motto-overlay is-${style}" id="mottoOverlay"
    role="dialog" aria-modal="true" aria-label="每日勉励">${inner}</div>
<script>${js.replace(/<\/script>/g, '<\\/script')}</script>`;
}

/**
 * 渲染顶部导航（登录后页面）
 * @param {Object} user - { username, role }
 * @param {string} active - 当前激活页 key
 * @returns {string}
 */
// ============ 外壳导航图标（24x24, stroke: currentColor，风格统一） ============
const SIDE_ICONS = {
  dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>',
  todo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  fund: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>',
  weight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
  asset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/></svg>',
  monitor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  channels: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  admin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  storage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>'
};

/**
 * 渲染应用外壳（登录后页面）：桌面/平板侧边导航 + 手机底部 Tab
 * @param {Object} user - { username, nickname, role, appShell, quickloginModule, tzOffset }
 * @param {string} active - 当前激活页 key（dashboard/todo/fund/weight/asset/monitor/channels/admin/storage/settings）
 * @returns {string}
 */
const AI_SPARK_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/></svg>`;

function canRenderAi(user) { return !!user.aiEnabled && !user.impersonating; }

function renderTodoAiEntry(user, fullscreen = false) {
  if (!canRenderAi(user)) return '';
  const cls = fullscreen ? 'fs-iconbtn' : 'btn sm gray';
  return `<button type="button" class="${cls} ai-todo-entry" data-ai-open aria-label="打开 AI 助手" title="AI 助手">${AI_SPARK_ICON}${fullscreen ? 'AI' : 'AI 助手'}</button>`;
}

// AI 入口只由服务端 ai_enabled 与 impersonation 决定；设置页的 AI tab 不受此隐藏逻辑影响。
function renderAiShellParts(user, active, appShell) {
  const enabled = canRenderAi(user);
  const shell = {
    enabled,
    active: active || '',
    quickloginModule: user.quickloginModule || '',
    impersonating: !!user.impersonating
  };
  // 页面脚本先于 defer 的 ai.js 执行：保留适配器队列，模块无需关心加载顺序。
  const bootstrap = `<script>window.__AI_SHELL__=${JSON.stringify(shell)};
window.__AI_MODULE_ADAPTERS__=window.__AI_MODULE_ADAPTERS__||[];
window.AiAssistant=window.AiAssistant||{registerModule:function(m,a){window.__AI_MODULE_ADAPTERS__.push({module:m,adapter:a});}};<\/script>`;
  if (!enabled) return { bootstrap, side: '', fab: '', assets: '' };

  const side = `<button type="button" class="app-side__item ai-side-btn" data-ai-open title="AI 助手（Ctrl/⌘ K）" aria-label="AI 助手">
    ${AI_SPARK_ICON}<span class="as-label">AI 助手</span><kbd class="ai-kbd">Ctrl K</kbd>
  </button>`;
  const fabClass = 'ai-fab' + (appShell ? ' ai-fab--app' : '') + (active === 'todo' ? ' ai-fab--todo' : '');
  const fab = `<button type="button" class="${fabClass}" data-ai-open aria-label="打开 AI 助手" title="AI 助手">${AI_SPARK_ICON}</button>`;
  const assets = `<style>${AI_CSS}</style><script defer src="${assetUrl('ai.js')}"><\/script>`;
  return { bootstrap, side, fab, assets };
}

function renderTopbar(user, active = '') {
  const aiParts = renderAiShellParts(user, active, !!user.appShell);
  // 原生 App 壳内（X-App-Shell 头 / app_shell cookie）：导航交给底部原生 Tab, 网页外壳不渲染。
  // 保留超管 impersonate 黄条（重要提示），并收紧内容区顶部留白。
  if (user.appShell) {
    // App 壳: 不渲染侧栏/网页底栏(原生 Tab 提供导航), 但待办页仍渲染悬浮新建钮(全屏态由它代理 #tAddFs)
    const appFab = active === 'todo'
        ? `<button type="button" class="m-fab" aria-label="新建任务">${SIDE_ICONS.plus}</button>`
        : '';
    return aiParts.bootstrap + aiParts.assets +
        `<style>.container{margin-top:0 !important;}body,a,button,label,[role="button"]{-webkit-tap-highlight-color:transparent;}body *:not(input):not(textarea):not([contenteditable="true"]){-webkit-touch-callout:none;}</style>` + appFab + aiParts.fab +
        `<script>window.__ROLE__=${JSON.stringify(user.role)};
window.__USER_ID__=${JSON.stringify(user.id)};
document.addEventListener('click',function(e){
  var fab=e.target.closest&&e.target.closest('.m-fab');
  if(fab){var id=document.body.classList.contains('todo-fs-on')?'tAddFs':'tAdd';
    var t=document.getElementById(id);if(t)t.click();}
});<\/script>` +
        (user.impersonating ? `<div class="impersonate-banner">
      ⚠️ 你（超管 ${user.admin_username || ''}）正在以 <b>${user.username}</b> 的身份浏览
      <a href="#" id="stopImpersonateBtn">点此退出</a>
    </div>` : '') +
        renderMottoCard(user);
  }

  // 受限免密会话：导航只保留对应模块，隐藏设置入口（与旧顶栏行为一致）
  const restricted = !!user.quickloginModule;
  const sideGroups = [
    { grp: '概览', items: [
        { key: 'dashboard', href: '/dashboard', text: '仪表盘' }
      ]},
    { grp: '生活', items: [
        { key: 'todo', href: '/todo', text: '待办清单' },
        { key: 'fund', href: '/fund', text: '基金追踪' },
        { key: 'weight', href: '/weight', text: '体重曲线' },
        { key: 'asset', href: '/asset', text: '资产报表' }
      ]},
    { grp: '自动化', items: [
        { key: 'monitor', href: '/monitor', text: '定时任务' },
        { key: 'channels', href: '/channels', text: '通知渠道' }
      ]}
  ];
  if (user.role === 'admin') {
    sideGroups.push({ grp: '管理', items: [
        { key: 'admin', href: '/admin', text: '用户管理' },
        { key: 'storage', href: '/storage', text: '附件存储' }
      ]});
  }
  const groups = restricted
      ? [{ grp: '', items: sideGroups.flatMap(g => g.items).filter(l => l.key === user.quickloginModule) }]
      : sideGroups;

  const sideNavHtml = groups.map(g =>
      (g.grp ? `<div class="app-side__grp">${g.grp}</div>` : '') +
      g.items.map(l =>
          `<a href="${l.href}" class="app-side__item ${active === l.key ? 'active' : ''}">${SIDE_ICONS[l.key] || ''}<span class="as-label">${l.text}</span></a>`
      ).join('')
  ).join('');

  // 手机底部 Tab: 4 个生活模块 + 我的（仪表盘入口在「我的」内）; 受限会话只保留对应模块 + 登出入口
  const tabDefs = [
    { key: 'todo', href: '/todo', text: '待办' },
    { key: 'fund', href: '/fund', text: '基金' },
    { key: 'weight', href: '/weight', text: '体重' },
    { key: 'asset', href: '/asset', text: '资产' },
    { key: 'settings', href: '/settings', text: '我的' }
  ];
  // 「我的」Tab 归属：设置页本身 + 仪表盘 + 仅能从「我的」功能入口到达的页面（定时任务/渠道/用户管理/存储）
  const MY_TAB_PAGES = { settings: 1, dashboard: 1, monitor: 1, channels: 1, admin: 1, storage: 1 };
  const myPages = Object.assign({}, MY_TAB_PAGES);
  const tabOn = k => (k === 'settings' ? !!myPages[active] : active === k);
  const tabHtml = restricted
      ? tabDefs.filter(t => t.key === user.quickloginModule)
          .map(t => `<a href="${t.href}" class="${tabOn(t.key) ? 'on' : ''}">${SIDE_ICONS[t.key]}${t.text}</a>`).join('')
      + `<a href="#" data-logout="1" aria-label="登出">${SIDE_ICONS.logout}登出</a>`
      : tabDefs.map(t =>
          `<a href="${t.href}" class="${tabOn(t.key) ? 'on' : ''}">${SIDE_ICONS[t.key]}${t.text}</a>`
      ).join('');

  const displayName = user.nickname || user.username;
  const fabHtml = active === 'todo'
      ? `<button type="button" class="m-fab" aria-label="新建任务">${SIDE_ICONS.plus}</button>`
      : '';

  return `<aside class="app-side">
    <a class="app-side__brand" href="/dashboard">
      <span class="app-side__logo" aria-hidden="true">${FAVICON_SVG}</span>
      <span class="app-side__name"><b>生活清单</b><small>协作 · 定时推送</small></span>
    </a>
    <div class="app-side__clock" id="brandClock" aria-live="off"></div>
    <nav class="app-side__nav">${sideNavHtml}</nav>
    <div class="app-side__foot">
      <button type="button" id="themeToggle" class="app-side__item" title="切换主题（浅色 / 暗色 / 护眼）"><span id="themeToggleIcon" style="display:inline-flex;align-items:center;"></span><span class="as-label" id="themeToggleLabel"></span></button>
      ${aiParts.side}
      ${restricted ? '' : `<a href="/settings" class="app-side__item ${active === 'settings' ? 'active' : ''}">${SIDE_ICONS.settings}<span class="as-label">设置</span></a>`}
      <a href="#" id="logoutBtn" class="app-side__item">${SIDE_ICONS.logout}<span class="as-label">登出</span></a>
      <div class="app-side__me">
        <span class="app-side__avatar">${displayName.slice(0, 1)}</span>
        <span class="app-side__who"><b>${displayName}</b><span class="tag ${user.role}">${user.role === 'admin' ? '超管' : '用户'}</span></span>
      </div>
    </div>
  </aside>
  <nav class="m-tabbar" aria-label="主导航">${tabHtml}</nav>
  ${fabHtml}
  ${aiParts.fab}` + (user.impersonating ? `<div class="impersonate-banner">
    ⚠️ 你（超管 ${user.admin_username || ''}）正在以 <b>${user.username}</b> 的身份浏览
    <a href="#" id="stopImpersonateBtn">点此退出</a>
  </div>` : '') +
      // 时钟按配置时区(app_settings.tz_offset)显示; FAB/移动登出为视觉代理, 委托到页内真实按钮
      aiParts.bootstrap + aiParts.assets +
      `<script>window.__TZ_OFFSET__=${Number.isFinite(user.tzOffset) ? user.tzOffset : 8};
window.__ROLE__=${JSON.stringify(user.role)};
window.__USER_ID__=${JSON.stringify(user.id)};
document.addEventListener('click', function(e){
  var fab = e.target.closest && e.target.closest('.m-fab');
  // 全屏态代理全屏顶栏 #tAddFs, 默认态代理卡片头 #tAdd（App 壳同此逻辑）
  if (fab) {
    var id = document.body.classList.contains('todo-fs-on') ? 'tAddFs' : 'tAdd';
    var t = document.getElementById(id); if (t) t.click();
  }
  var lo = e.target.closest && e.target.closest('[data-logout]');
  if (lo) { var b = document.getElementById('logoutBtn'); if (b) b.click(); }
});</script>` + renderMottoCard(user);
}

export { renderPage, renderTopbar, renderTodoAiEntry, BASE_CSS, FAVICON_SVG };
