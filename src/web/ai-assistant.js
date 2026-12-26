/**
 * 全局 AI 工作台：单输入自动识别模块与动作，最近会话仅保存在当前页面内存。
 * 不持久化对话、业务快照或模型输出；AI 侧正文经 marked + DOMPurify 白名单渲染，其余动态文本仍只用 textContent。
 */

const AI_CSS = `
.ai-side-btn { position: relative; }
.ai-side-btn kbd {
  margin-left: auto; padding: 1px 5px; border: 1px solid var(--border);
  border-radius: 5px; color: var(--faint); background: var(--surface-2);
  font: 10px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.ai-fab {
  display: inline-flex; position: fixed; right: 20px;
  bottom: calc(24px + env(safe-area-inset-bottom, 0px)); z-index: 10400;
  width: 48px; height: 48px; border-radius: 16px;
  align-items: center; justify-content: center; cursor: pointer;
  border: 1px solid var(--brand-border); color: var(--brand-text);
  background: var(--surface); box-shadow: 0 8px 22px rgba(20, 20, 40, .16);
  transition: transform .2s ease, opacity .2s ease;
  touch-action: none;
}
.ai-fab svg { width: 23px; height: 23px; }
.ai-fab:active { transform: scale(.94); }
.ai-fab.is-dragging { transform: none; transition: none; }
.ai-todo-entry { display: none; }
html:has(.ai-dialog[open]), body:has(.ai-dialog[open]) { overscroll-behavior-y: contain; }
@media (max-width: 640px) {
  .ai-fab { bottom: calc(88px + env(safe-area-inset-bottom, 0px)); }
  .ai-fab--app { bottom: calc(26px + env(safe-area-inset-bottom, 0px)); }
  /* 手机待办的 AI 钮默认叠在新建 FAB 上方：新建 bottom=82、高 54，留 12px 间距。 */
  .ai-fab--todo { bottom: calc(148px + env(safe-area-inset-bottom, 0px)); }
  /* App 壳无底部 Tab，新建 FAB bottom=20，同样上叠 12px。 */
  .ai-fab--app.ai-fab--todo { bottom: calc(86px + env(safe-area-inset-bottom, 0px)); }
  .todo-topbar__intro:has(.ai-todo-entry) { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: 1 0 100%; }
  .ai-todo-entry {
    display: inline-flex; align-items: center; justify-content: center; gap: 3px;
    flex-shrink: 0; min-height: 44px; margin: 0; white-space: nowrap;
    border-color: var(--brand-border); color: var(--brand-text);
  }
  .ai-todo-entry svg { width: 16px; height: 16px; flex: none; }
  .ai-todo-entry.fs-iconbtn { width: 48px; }
  /* 键盘聚焦顶栏时，不随滚动让入口移出屏幕。 */
  .todo-fs-top--hidden:has(.ai-todo-entry:focus-visible) { transform: none; opacity: 1; pointer-events: auto; }
  /* 手机端待办顶部/视图切换旁已有 AI 入口，悬浮钮全程隐藏（全屏与列表都盖）。 */
  .ai-fab--todo,
  body.todo-fs-on .ai-fab,
  body.todo-detail .ai-fab,
  body.todo-opmenu .ai-fab,
  body:has(.todo-drawer.open) .ai-fab,
  body:has(#modalMask.show) .ai-fab,
  body:has(.chart-fs-mask) .ai-fab,
  body.kb-on .ai-fab { transform: scale(.4); opacity: 0; pointer-events: none; }
}
.ai-dialog {
  width: min(760px, calc(100vw - 32px)); max-width: 760px;
  max-height: calc(100dvh - 48px); margin: auto; padding: 0;
  border: 1px solid var(--border); border-radius: var(--r-lg);
  background: var(--surface); color: var(--text);
  box-shadow: 0 24px 70px rgba(15, 23, 42, .28);
  overflow: hidden; overscroll-behavior: contain;
}
.ai-dialog[open] { display: flex; flex-direction: column; }
.ai-dialog::backdrop { background: rgba(0, 0, 0, .46); overflow: hidden; overscroll-behavior: contain; }
.ai-head {
  display: flex; align-items: center; gap: 10px; flex-shrink: 0;
  padding: 14px 16px 10px; border-bottom: 1px solid var(--border);
}
.ai-title { margin: 0; font-size: 16px; line-height: 1.3; white-space: nowrap; }
.ai-context {
  min-width: 0; flex: 1; color: var(--muted); font-size: 12px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.ai-restart {
  flex-shrink: 0; min-height: 32px; padding: 4px 9px; border: 1px solid var(--border);
  border-radius: 8px; background: transparent; color: var(--muted);
  font-size: 12px; cursor: pointer;
}
.ai-restart:hover:not(:active) { background: var(--hover-bg); color: var(--text); }
.ai-restart:disabled { opacity: .5; cursor: not-allowed; }
.ai-close {
  width: 36px; height: 36px; flex-shrink: 0; border: 0; border-radius: 9px;
  background: transparent; color: var(--muted); font-size: 24px; line-height: 1;
  cursor: pointer;
}
.ai-close:hover:not(:active) { background: var(--hover-bg); color: var(--text); }
.ai-fs-btn {
  width: 36px; height: 36px; flex-shrink: 0; display: inline-flex;
  align-items: center; justify-content: center; padding: 0;
  border: 0; border-radius: 9px; background: transparent; color: var(--muted);
  cursor: pointer;
}
.ai-fs-btn:hover:not(:active) { background: var(--hover-bg); color: var(--text); }
.ai-fs-btn svg { width: 19px; height: 19px; display: block; }
.ai-fs-btn .ai-fs-icon--exit { display: none; }
.ai-dialog--fullscreen .ai-fs-btn .ai-fs-icon--enter { display: none; }
.ai-dialog--fullscreen .ai-fs-btn .ai-fs-icon--exit { display: block; }
.ai-privacy {
  flex-shrink: 0; padding: 8px 16px; border-bottom: 1px solid var(--border);
  color: var(--muted); font-size: 11.5px; line-height: 1.55;
}
.ai-privacy summary { cursor: pointer; color: var(--brand-text); }
.ai-privacy p { margin-top: 5px; }
.ai-messages {
  min-height: 150px; flex: 1 1 auto; overflow-y: auto; overscroll-behavior: contain;
  padding: 14px 16px; display: flex; flex-direction: column; gap: 10px;
  -webkit-overflow-scrolling: touch;
}
.ai-msg {
  max-width: 92%; padding: 10px 12px; border-radius: 12px;
  font-size: 13.5px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere;
}
.ai-msg--user {
  align-self: flex-end; color: var(--text-strong);
  background: var(--hover-brand); border: 1px solid var(--brand-border);
}
.ai-msg--assistant {
  align-self: flex-start; width: 100%; max-width: 100%;
  background: var(--surface-2); border: 1px solid var(--border);
}
.ai-msg--error {
  align-self: stretch; max-width: 100%; color: var(--danger);
  background: var(--surface); border: 1px solid var(--danger);
}
.ai-msg--muted { align-self: stretch; max-width: 100%; color: var(--muted); background: transparent; border: 1px dashed var(--border); }
.ai-thinking { display: flex; align-items: center; gap: 9px; width: auto; align-self: flex-start; }
.ai-thinking__dots { display: inline-flex; align-items: center; gap: 4px; }
.ai-thinking__dot {
  width: 6px; height: 6px; border-radius: 50%; background: var(--brand);
  opacity: .45; animation: ai-thinking-bounce 1.1s ease-in-out infinite;
}
.ai-thinking__dot:nth-child(2) { animation-delay: .16s; }
.ai-thinking__dot:nth-child(3) { animation-delay: .32s; }
.ai-thinking__text { color: var(--muted); font-size: 12.5px; }
@keyframes ai-thinking-bounce {
  0%, 60%, 100% { transform: translateY(0); opacity: .45; }
  30% { transform: translateY(-4px); opacity: 1; }
}
.ai-analysis-summary { font-weight: 600; margin-bottom: 8px; }
.ai-analysis-list { margin: 6px 0 0 18px; }
.ai-analysis-list li { margin: 4px 0; }
.ai-analysis-label { margin-top: 10px; font-size: 12px; font-weight: 700; color: var(--label); }
.ai-warning { margin-top: 8px; color: var(--danger); font-size: 12px; }
.ai-disclaimer { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--border); color: var(--muted); font-size: 11.5px; }
.ai-metrics { margin-top: 8px; color: var(--muted); font-size: 11.5px; }
.ai-metrics pre {
  max-height: 180px; overflow: auto; margin-top: 6px; padding: 8px;
  border-radius: 8px; background: var(--surface); color: var(--text);
  white-space: pre-wrap; overflow-wrap: anywhere; font-size: 11px;
}
.ai-msg .md p { margin: 6px 0; }
.ai-msg .md p:first-child { margin-top: 0; }
.ai-msg .md p:last-child { margin-bottom: 0; }
.ai-msg .md ul, .ai-msg .md ol { margin: 6px 0 6px 22px; padding: 0; }
.ai-msg .md li { margin: 4px 0; }
.ai-msg .md h3, .ai-msg .md h4 { margin: 10px 0 6px; font-size: 15px; line-height: 1.4; color: var(--text-strong); }
.ai-msg .md strong, .ai-msg .md b { font-weight: 700; color: var(--brand-text); }
.ai-msg .md code { padding: 0 3px; border-radius: 4px; background: var(--surface-2); color: var(--text); }
.ai-msg .md pre { margin: 8px 0; padding: 8px; border-radius: 6px; background: var(--surface-2); color: var(--text); overflow-x: auto; }
.ai-msg .md blockquote { margin: 8px 0; padding-left: 10px; border-left: 3px solid var(--border); color: var(--muted); }
.ai-msg .md pre, .ai-msg .md code { white-space: pre-wrap; word-break: break-word; overflow-wrap: anywhere; }
.ai-choice-list { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 11px; }
.ai-choice-list .btn { min-height: 34px; padding: 6px 11px; font-size: 12.5px; }
.ai-context-status {
  flex-shrink: 0; margin: 0 16px 8px; padding: 8px 10px;
  border-radius: 8px; font-size: 12px; line-height: 1.5;
  color: var(--muted); background: var(--surface-2); border: 1px solid var(--border);
}
.ai-context-status.is-error { color: var(--danger); border-color: var(--danger); }
.ai-compose { flex-shrink: 0; padding: 10px 16px calc(12px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--border); background: var(--surface); }
.ai-input-label { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 5px; font-size: 12px; font-weight: 600; }
.ai-counter { color: var(--faint); font-weight: 400; }
.ai-input {
  width: 100%; min-height: 74px; max-height: 150px; resize: vertical;
  margin: 0; padding: 10px 11px; line-height: 1.55;
}
.ai-footer { display: flex; align-items: center; gap: 8px; margin-top: 9px; }
.ai-progress { flex: 1; min-width: 0; color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ai-footer .btn { min-height: 36px; padding: 7px 16px; }
.ai-footer .btn:disabled, .ai-dialog textarea:disabled, .ai-choice-list .btn:disabled { opacity: .55; cursor: not-allowed; }
.ai-dialog :focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
@media (min-width: 641px) and (max-width: 1099px) {
  .ai-side-btn .ai-kbd { display: none; }
}
@media (max-width: 640px) {
  .ai-dialog {
    width: 100%; max-width: 100%; margin: auto 0 0;
    border-left: 0; border-right: 0; border-bottom: 0;
    border-radius: 18px 18px 0 0;
    max-height: calc(100dvh - 16px - env(safe-area-inset-bottom, 0px));
  }
  body.kb-on:not(.kb-resize) .ai-dialog {
    bottom: var(--kb-inset, 0px);
    max-height: calc(100dvh - 16px - env(safe-area-inset-bottom, 0px) - var(--kb-inset, 0px));
  }
  body.kb-resize .ai-dialog { max-height: calc(100dvh - 12px); }
  .ai-head { flex-wrap: wrap; gap: 7px; padding: 11px 12px 8px; }
  .ai-title { font-size: 15px; }
  .ai-context { order: 4; flex-basis: 100%; white-space: normal; }
  .ai-restart { margin-left: auto; }
  .ai-close { margin-left: 0; }
  .ai-privacy, .ai-messages, .ai-compose { padding-left: 12px; padding-right: 12px; }
  .ai-messages { min-height: 120px; }
  .ai-footer .btn { flex: 0 0 auto; }
}
/* 全屏态只切类不重建 DOM：铺满视口、去掉浮动卡片外观，输入草稿与滚动位置原样保留。 */
.ai-dialog.ai-dialog--fullscreen {
  inset: 0; width: auto; max-width: none; height: auto; max-height: none;
  margin: 0; border: 0; border-radius: 0; box-shadow: none;
}
.ai-dialog--fullscreen .ai-head { padding-top: calc(14px + env(safe-area-inset-top, 0px)); }
.ai-dialog--fullscreen .ai-messages { min-height: 0; }
/* 全屏态对话内容必须可选中复制：放开内容区选择，并覆盖 App 壳的 -webkit-touch-callout: none。 */
.ai-dialog--fullscreen .ai-messages,
.ai-dialog--fullscreen .ai-msg {
  user-select: text; -webkit-user-select: text; -webkit-touch-callout: default;
}
/* 全屏态下软键盘仍按原逻辑让出高度，但不再受卡片态 max-height 限制。 */
body.kb-on:not(.kb-resize) .ai-dialog.ai-dialog--fullscreen,
body.kb-resize .ai-dialog.ai-dialog--fullscreen { max-height: none; }
@media (min-width: 641px) {
  /* 待办全屏隐藏应用侧栏后，AI 悬浮按钮仍停留在右下角。 */
  body.todo-fs-on .ai-fab { right: 24px; bottom: 24px; }
  /* PC 端待办全屏的「分类」走侧边筛选抽屉 .todo-drawer，打开时悬浮 AI 钮要保留可点，故不在此隐藏抽屉态；模态弹窗 #modalMask 仍按原设计让位。 */
  body.todo-detail .ai-fab,
  body.todo-opmenu .ai-fab,
  body:has(#modalMask.show) .ai-fab,
  body:has(.chart-fs-mask) .ai-fab,
  body.kb-on .ai-fab { transform: scale(.4); opacity: 0; pointer-events: none; }
}
@media (prefers-reduced-motion: reduce) {
  .ai-fab, .ai-dialog, .ai-dialog::backdrop { transition: none !important; animation: none !important; }
  .ai-thinking__dot { animation: none !important; opacity: .8; }
}
`;

const AI_JS = `
(function(){
  'use strict';
  var shell = window.__AI_SHELL__ || {};
  if (!shell.enabled || shell.impersonating) return;

  var MODULES = {
    todo: { name: '待办' },
    fund: { name: '基金' },
    weight: { name: '体重' },
    asset: { name: '资产' },
    monitor: { name: '监控' }
  };
  var PAGE_MODULES = { todo: 'todo', fund: 'fund', weight: 'weight', asset: 'asset', monitor: 'monitor' };
  var QUICK = MODULES[shell.quickloginModule] ? shell.quickloginModule : '';
  var ACTIVE = PAGE_MODULES[shell.active] || '';

  function announce(text, assertive) {
    if (typeof window.announce === 'function') {
      window.announce(text, !!assertive);
      return;
    }
    var region = document.getElementById('liveRegion');
    if (!region) return;
    region.setAttribute('aria-live', assertive ? 'assertive' : 'polite');
    region.textContent = String(text || '');
  }
  function isPhoneView() { return !!(window.matchMedia && window.matchMedia('(max-width:640px)').matches); }
  function node(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function renderRichText(el, text) {
    var html = '';
    try {
      if (marked && typeof marked.parse === 'function' && DOMPurify && typeof DOMPurify.sanitize === 'function') {
        html = DOMPurify.sanitize(marked.parse(String(text)), {
          ALLOWED_TAGS: ['p','br','strong','em','b','i','ul','ol','li','h3','h4','code','pre','blockquote'],
          ALLOWED_ATTR: [],
          ALLOW_ARIA_ATTR: false,
          ALLOW_DATA_ATTR: false,
          FORBID_TAGS: ['a','img','script','style','iframe','object','embed','link','svg','form','input','button'],
          SANITIZE_DOM: true
        });
      }
    } catch (e) { html = ''; }
    if (html) el.innerHTML = html;
    else el.textContent = String(text !== undefined && text !== null ? text : '');
  }
  function dataAs(module) {
    if (module === 'monitor') return '';
    try { return localStorage.getItem('dataAs_' + module) || ''; } catch (e) { return ''; }
  }
  function dataAsMap() {
    var out = {};
    Object.keys(MODULES).forEach(function(module) {
      var value = dataAs(module);
      if (value) out[module] = value;
    });
    return out;
  }
  function newRequestId() {
    try {
      var bytes = new Uint8Array(18);
      crypto.getRandomValues(bytes);
      var hex = '';
      for (var i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
      return hex;
    } catch (e) {
      return 'ai' + Date.now().toString(36) + Math.random().toString(36).slice(2, 20);
    }
  }

  var dialog = document.getElementById('aiDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'aiDialog';
    dialog.className = 'ai-dialog';
    dialog.setAttribute('closedby', 'none');
    dialog.setAttribute('aria-labelledby', 'aiTitle');
    dialog.innerHTML = ''
      + '<div class="ai-head">'
      +   '<h1 class="ai-title" id="aiTitle">AI 助手</h1>'
      +   '<span id="aiContext" class="ai-context">自动识别模块</span>'
      +   '<button type="button" id="aiRestartBtn" class="ai-restart">重新开始</button>'
      +   '<button type="button" id="aiFullscreenBtn" class="ai-fs-btn" aria-label="全屏" title="全屏" aria-pressed="false">'
      +     '<svg class="ai-fs-icon ai-fs-icon--enter" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>'
      +     '<svg class="ai-fs-icon ai-fs-icon--exit" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>'
      +   '</button>'
      +   '<button type="button" id="aiClose" class="ai-close" aria-label="关闭 AI 助手">×</button>'
      + '</div>'
      + '<details class="ai-privacy"><summary>本次会发送哪些内容？</summary>'
      +   '<p>你的当前问题、最近最多 10 条会话（总计约 6000 字）以及完成分析所必需的服务端白名单统计/字段会发送给你配置的服务商，不会发送 Key、密文或原始用户标识。会话正文保存在你本人账号下，换设备登录同一账号仍可查看并作为后续上下文；点击“重新开始”会删除服务器上的全部会话，关闭 AI 总开关或删除 API Key 后不再展示。家庭共享按对应模块读取你已获授权的数据源；体重好友数据不进入 AI；监控 URL 不发送给模型。</p>'
      + '</details>'
      + '<div id="aiMessages" class="ai-messages"></div>'
      + '<div id="aiContextStatus" class="ai-context-status" hidden></div>'
      + '<div class="ai-compose">'
      +   '<label class="ai-input-label" for="aiInput"><span>直接说要分析、新建、修改或删除什么</span><span id="aiCounter" class="ai-counter">0/4000</span></label>'
      +   '<textarea id="aiInput" class="ai-input" rows="3" maxlength="4000" autofocus placeholder="例如：把今天的体重记为 65.2 公斤；删除任务“买牛奶”；分析最近 30 天持仓"></textarea>'
      +   '<div class="ai-footer">'
      +     '<span id="aiProgress" class="ai-progress"></span>'
      +     '<button type="button" id="aiAnalyzeBtn" class="btn">发送</button>'
      +   '</div>'
      + '</div>';
    document.body.appendChild(dialog);
  }
  if (QUICK) {
    var privacy = dialog.querySelector('.ai-privacy p');
    if (privacy) privacy.textContent = '受限免密会话的历史仅保存在本页内存，不会写入账号的持久会话；关闭面板再打开仍保留，刷新页面或点击重新开始即清空。';
  }

  var ui = {
    context: document.getElementById('aiContext'),
    messages: document.getElementById('aiMessages'),
    status: document.getElementById('aiContextStatus'),
    input: document.getElementById('aiInput'),
    counter: document.getElementById('aiCounter'),
    send: document.getElementById('aiAnalyzeBtn'),
    restart: document.getElementById('aiRestartBtn'),
    progress: document.getElementById('aiProgress'),
    fullscreen: document.getElementById('aiFullscreenBtn'),
    close: document.getElementById('aiClose')
  };

  var state = {
    busy: false,
    clearing: false,
    controller: null,
    seq: 0,
    contextSeq: 0,
    contextModule: '',
    history: [],
    thinking: null
  };
  var sessionOpen = false;
  var returnFocus = null;
  // 每个页面生命周期只向服务端拉取一次历史；localTurns>0 时放弃首屏回填，避免旧消息插到新消息之后
  var conversationLoadPromise = null;
  var localTurns = 0;

  function scrollMessages() {
    try { ui.messages.scrollTop = ui.messages.scrollHeight; } catch (e) {}
  }
  function addMessage(kind, text) {
    var cls = kind === 'user' ? 'ai-msg--user' : kind === 'error' ? 'ai-msg--error' : kind === 'muted' ? 'ai-msg--muted' : '';
    var msg = node('div', 'ai-msg ' + (cls || 'ai-msg--assistant'), undefined);
    if (kind === 'assistant') {
      var body = document.createElement('div');
      body.className = 'md';
      renderRichText(body, text);
      msg.appendChild(body);
    } else {
      msg.textContent = String(text !== undefined && text !== null ? text : '');
    }
    ui.messages.appendChild(msg);
    scrollMessages();
    return msg;
  }
  function setStatus(text, isError) {
    ui.status.hidden = !text;
    ui.status.textContent = text || '';
    ui.status.classList.toggle('is-error', !!isError);
  }
  function setProgress(text) { ui.progress.textContent = text || ''; }
  function removeThinking(msg) {
    if (!msg) return;
    if (msg.parentNode) msg.parentNode.removeChild(msg);
    if (state.thinking === msg) state.thinking = null;
  }
  function addThinking() {
    // 正常流程不会并发；若上一轮 abort 尚未 settle，先摘掉其残留节点，保证最多一个
    if (state.thinking) removeThinking(state.thinking);
    var msg = node('div', 'ai-msg ai-msg--assistant ai-thinking');
    msg.setAttribute('role', 'status');
    msg.setAttribute('aria-live', 'polite');
    var dots = node('span', 'ai-thinking__dots');
    dots.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 3; i++) dots.appendChild(node('i', 'ai-thinking__dot'));
    msg.appendChild(dots);
    msg.appendChild(node('span', 'ai-thinking__text', 'AI 正在处理'));
    ui.messages.appendChild(msg);
    state.thinking = msg;
    scrollMessages();
    return msg;
  }
  function historyPayload() {
    return state.history.slice(-10).map(function(item) {
      return { role: item.role, content: item.content };
    });
  }
  function rememberTurn(userText, assistantText) {
    if (userText) state.history.push({ role: 'user', content: String(userText) });
    if (assistantText) state.history.push({ role: 'assistant', content: String(assistantText) });
    if (state.history.length > 20) state.history = state.history.slice(-20);
  }
  function updateControls() {
    ui.input.disabled = state.busy || state.clearing;
    ui.send.disabled = state.busy || state.clearing;
    ui.restart.disabled = state.busy || state.clearing;
    ui.counter.textContent = ui.input.value.length + '/4000';
  }

  async function requestJson(path, options) {
    options = options || {};
    var headers = { 'Accept': 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    var as = options.dataAs || '';
    if (as) headers['X-Data-As'] = as;
    var res = await fetch(path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: 'same-origin',
      signal: options.signal
    });
    var data = {};
    try { data = await res.json(); } catch (e) {}
    if (!res.ok || data.success === false) {
      var err = new Error(data.message || ('请求失败（' + res.status + '）'));
      err.code = data.code || '';
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // 首屏回填服务端会话；失败不阻断输入，且本页面生命周期内不重复请求。
  // 受限免密会话与 owner 共用 user_id，只使用本页内存，不能拉取 owner 的持久会话。
  function loadConversation() {
    if (QUICK) return;
    if (conversationLoadPromise) return conversationLoadPromise;
    conversationLoadPromise = (async function() {
      try {
        var data = await requestJson('/api/ai/conversation');
        if (!shell.enabled || localTurns > 0) return;
        var messages = Array.isArray(data.messages) ? data.messages : [];
        clear(ui.messages);
        state.history = [];
        messages.forEach(function(item) {
          if (!item || (item.role !== 'user' && item.role !== 'assistant')) return;
          if (typeof item.content !== 'string' || !item.content) return;
          addMessage(item.role, item.content);
          state.history.push({ role: item.role, content: item.content });
        });
        if (state.history.length > 20) state.history = state.history.slice(-20);
      } catch (err) {
        if (!shell.enabled) return;
        setStatus('历史会话加载失败，当前内存中的对话仍可继续使用。', true);
      }
    })();
    return conversationLoadPromise;
  }

  async function refreshContext(module) {
    module = MODULES[module] ? module : '';
    if (!module) {
      ui.context.textContent = QUICK ? MODULES[QUICK].name + ' · 免密会话' : '自动识别模块';
      state.contextModule = '';
      return;
    }
    var seq = ++state.contextSeq;
    state.contextModule = module;
    ui.context.textContent = MODULES[module].name + ' · 正在确认数据上下文…';
    try {
      var data = await requestJson('/api/ai/' + encodeURIComponent(module) + '/context', {
        method: 'POST',
        body: { history: historyPayload() },
        dataAs: dataAs(module)
      });
      if (seq !== state.contextSeq) return;
      var ctx = data.context || {};
      var parts = [MODULES[module].name];
      if (ctx.shared) parts.push('家庭共享：' + (ctx.owner_name || '数据主人'));
      else parts.push('我的数据');
      if (ctx.aggregate_only) parts.push('仅汇总');
      ui.context.textContent = parts.join(' · ');
      ui.context.title = ui.context.textContent;
    } catch (err) {
      if (seq !== state.contextSeq) return;
      ui.context.textContent = MODULES[module].name + ' · 自动识别';
      ui.context.title = err.message || '';
    }
  }

  function abortCurrent() {
    if (state.controller) {
      try { state.controller.abort(); } catch (e) {}
      state.controller = null;
    }
  }

  function renderAnalysis(data) {
    var msg = node('div', 'ai-msg ai-msg--assistant');
    var analysis = data.analysis || {};
    var plain = [];
    if (data.empty) {
      var emptyText = data.empty_message || data.message || '当前时间范围内没有可分析的数据。';
      msg.appendChild(node('div', '', emptyText));
      ui.messages.appendChild(msg);
      return emptyText;
    }
    if (analysis.summary) {
      var summaryDiv = node('div', 'ai-analysis-summary md', undefined);
      renderRichText(summaryDiv, analysis.summary);
      msg.appendChild(summaryDiv);
      plain.push(plainOf(analysis.summary));
    }
    function list(label, values) {
      if (!Array.isArray(values) || !values.length) return;
      msg.appendChild(node('div', 'ai-analysis-label', label));
      var ul = node('ul', 'ai-analysis-list md');
      var lines = [];
      values.forEach(function(text) {
        var li = node('li', '', undefined);
        renderRichText(li, text);
        ul.appendChild(li);
        lines.push(plainOf(text));
      });
      msg.appendChild(ul);
      plain.push(label + '：' + lines.join('；'));
    }
    function plainOf(text) {
      return String(text !== undefined && text !== null ? text : '')
        .replace(/\\*\\*/g, '').replace(/\x60/g, '').replace(/#{1,6}\\s+/g, '')
        .replace(/\\[([^\\]]*)\\]\\([^)]*\\)/g, '$1').replace(/\\s+/g, ' ').trim();
    }
    list('发现', analysis.findings);
    list('建议', analysis.suggestions);
    if (Array.isArray(data.warnings)) {
      data.warnings.forEach(function(w) {
        var text = typeof w === 'string' ? w : w && w.message;
        if (text) {
          msg.appendChild(node('div', 'ai-warning', text));
          plain.push(text);
        }
      });
    }
    if (data.truncated) {
      var trunc = '数据量较大，本次分析使用了截断后的统计样本。';
      msg.appendChild(node('div', 'ai-warning', trunc));
      plain.push(trunc);
    }
    if (data.disclaimer) {
      msg.appendChild(node('div', 'ai-disclaimer', data.disclaimer));
      plain.push(data.disclaimer);
    }
    ui.messages.appendChild(msg);
    if (data.metrics) {
      var details = node('details', 'ai-metrics');
      details.appendChild(node('summary', '', '查看本次服务端统计范围'));
      details.appendChild(node('pre', '', JSON.stringify(data.metrics, null, 2)));
      ui.messages.appendChild(details);
    }
    if (data.range) setStatus('统计范围：' + JSON.stringify(data.range), false);
    scrollMessages();
    return plain.join('\\n') || data.message || '分析已完成';
  }

  function choiceFields(pending) {
    var fields = pending && pending.fields && typeof pending.fields === 'object' ? pending.fields : {};
    return JSON.parse(JSON.stringify(fields));
  }

  function appendChoiceButtons(msg, data, meta) {
    var items = Array.isArray(data.candidates) ? data.candidates : [];
    if (!items.length) return '';
    var list = node('div', 'ai-choice-list');
    var labels = [];
    items.forEach(function(item) {
      if (!item || !item.target_id) return;
      var label = item.label || ('#' + item.target_id);
      labels.push(label);
      var btn = node('button', 'btn gray ai-choice-btn', label);
      btn.type = 'button';
      btn.addEventListener('click', async function() {
        if (state.busy) return;
        Array.prototype.forEach.call(list.querySelectorAll('button'), function(other) { other.disabled = true; });
        var pending = data.pending || {};
        var choice = {
          module: pending.module || data.module,
          action: pending.action || data.action,
          target_id: item.target_id,
          target_kind: item.target_kind || item.type || '',
          fields: choiceFields(pending)
        };
        var userText = '选择：' + label;
        var ok = await performAgent({
          message: userText,
          choice: choice,
          client_request_id: meta.requestId
        }, userText);
        if (!ok) {
          Array.prototype.forEach.call(list.querySelectorAll('button'), function(other) { other.disabled = false; });
        }
      });
      list.appendChild(btn);
    });
    msg.appendChild(list);
    return labels.join('、');
  }

  function appendUndo(msg, undo) {
    if (!undo || !undo.choice) return;
    var list = node('div', 'ai-choice-list');
    var btn = node('button', 'btn gray ai-undo-btn', undo.label || '撤销本次操作');
    btn.type = 'button';
    btn.addEventListener('click', async function() {
      if (state.busy) return;
      btn.disabled = true;
      var choice = undo.choice;
      var userText = '撤销：' + (undo.label || '上一步');
      var ok = await performAgent({
        message: userText,
        choice: {
          module: choice.module,
          action: choice.action,
          target_id: choice.target_id,
          target_kind: choice.target_kind || '',
          fields: choice.fields || {}
        },
        client_request_id: newRequestId()
      }, userText);
      if (!ok) btn.disabled = false;
    });
    list.appendChild(btn);
    msg.appendChild(list);
  }

  function renderAgentData(data, meta) {
    if (data.kind === 'analysis') return renderAnalysis(data);
    var msg = node('div', 'ai-msg ai-msg--assistant');
    var text = data.message || (data.kind === 'candidates' ? '请选择一个对象。' : '已处理。');
    var body = document.createElement('div');
    body.className = 'md';
    renderRichText(body, text);
    msg.appendChild(body);
    var choiceText = '';
    if (data.kind === 'candidates') choiceText = appendChoiceButtons(msg, data, meta);
    if (data.kind === 'result') appendUndo(msg, data.undo);
    ui.messages.appendChild(msg);
    scrollMessages();
    return text + (choiceText ? '\\n候选：' + choiceText : '');
  }

  function notifyDataChanged(module) {
    if (!MODULES[module]) return;
    document.dispatchEvent(new CustomEvent('ai:data-changed', { detail: { module: module } }));
    setStatus('写入已完成，底层页面正在刷新。', false);
    refreshContext(module);
  }

  async function performAgent(payload, userText) {
    if (!shell.enabled || !dialog.open || state.busy || state.clearing) return false;
    // 标记本页已开始新轮次：在途的首屏历史响应不得再整体重绘消息区
    localTurns++;
    var text = payload.message || '';
    var seq = ++state.seq;
    var controller = new AbortController();
    state.controller = controller;
    state.busy = true;
    updateControls();
    setStatus('', false);
    setProgress('AI 正在识别并处理…');
    var prompt = addMessage('user', userText || text || '选择对象');
    // 节点引用随本轮请求携带；过期响应也只移除自己的思考气泡，不误删新一轮节点
    var thinking = addThinking();
    try {
      var body = {
        message: payload.message || '',
        choice: payload.choice || undefined,
        client_request_id: payload.client_request_id || newRequestId(),
        page_module: QUICK || ACTIVE || '',
        data_as: dataAsMap(),
        history: historyPayload()
      };
      var data = await requestJson('/api/ai/agent', {
        method: 'POST',
        body: body,
        dataAs: ACTIVE ? dataAs(ACTIVE) : '',
        signal: controller.signal
      });
      if (seq !== state.seq || !dialog.open) return false;
      var assistantText = renderAgentData(data, { requestId: body.client_request_id });
      // 结果/候选/分析的具体文本可能含业务名称；历史只保留不含这些名称的轮次摘要。
      var historyAssistant = data.kind === 'result' ? '已完成上一轮操作。'
        : data.kind === 'candidates' ? '已返回候选对象，等待选择。'
          : data.kind === 'analysis' ? '已完成上一轮分析，详细结果见页面。' : assistantText;
      rememberTurn(userText || text, historyAssistant);
      if (data.refresh_module) notifyDataChanged(data.refresh_module);
      else if (data.kind === 'analysis' && data.module) refreshContext(data.module);
      announce(data.message || 'AI 已返回结果', false);
      return true;
    } catch (err) {
      if (err.name === 'AbortError' || seq !== state.seq) return false;
      addMessage('error', err.message || 'AI 请求失败，请稍后重试；写入是否完成请以业务页面为准。');
      announce(err.message || 'AI 请求失败', true);
      return false;
    } finally {
      removeThinking(thinking);
      if (seq === state.seq) {
        state.busy = false;
        state.controller = null;
        setProgress('');
        updateControls();
        if (!isPhoneView()) { try { ui.input.focus({ preventScroll: true }); } catch (e) {} }
      }
    }
  }

  function submit() {
    if (state.busy || state.clearing) return;
    var text = ui.input.value.trim();
    if (!text) {
      setStatus('请先描述要分析、新建、修改或删除的内容。', true);
      ui.input.focus();
      return;
    }
    if (text.length > 4000) {
      setStatus('内容最长 4000 个字符。', true);
      return;
    }
    var requestId = newRequestId();
    performAgent({ message: text, client_request_id: requestId }, text).then(function(ok) {
      if (ok) {
        ui.input.value = '';
        updateControls();
      }
    });
  }

  async function restart() {
    if (state.busy || state.clearing) return;
    state.clearing = true;
    updateControls();
    if (!QUICK) setProgress('正在清空服务器会话…');
    try {
      if (!QUICK) {
        // 先等在途首屏加载结束，避免删除成功后旧历史响应又把消息渲染回来
        if (conversationLoadPromise) await conversationLoadPromise;
        await requestJson('/api/ai/conversation', { method: 'DELETE' });
      }
    } catch (err) {
      // 后端未删除成功时保留界面与内存历史，避免前后端会话不一致
      state.clearing = false;
      setProgress('');
      updateControls();
      setStatus('清空失败：' + (err.message || '请稍后重试') + '；当前会话仍保留，请重试。', true);
      return;
    }
    abortCurrent();
    state.seq++;
    state.history = [];
    localTurns = 0;
    removeThinking(state.thinking);
    clear(ui.messages);
    ui.input.value = '';
    state.clearing = false;
    updateControls();
    setStatus(QUICK
      ? '已开始新会话；受限免密会话的历史仅保存在本页内存，刷新页面也会清空。'
      : '已清空你账号下的全部 AI 会话。', false);
    setProgress('');
    if (state.contextModule) refreshContext(state.contextModule);
    if (dialog.open) {
      try { ui.input.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  // 全屏态只切类，不重建 DOM：输入草稿、消息滚动位置与内容原样保留。
  function setFullscreen(on) {
    var next = !!on;
    dialog.classList.toggle('ai-dialog--fullscreen', next);
    if (ui.fullscreen) {
      var label = next ? '退出全屏' : '全屏';
      ui.fullscreen.setAttribute('aria-label', label);
      ui.fullscreen.setAttribute('title', label);
      ui.fullscreen.setAttribute('aria-pressed', next ? 'true' : 'false');
    }
  }

  // 手机/浏览器返回键关闭：打开面板时压入哨兵历史条目，返回键触发 popstate 关面板；
  // 点关闭按钮等程序化关闭时用 history.back() 收回哨兵，aiHistoryIgnorePop 防 popstate 二次触发。
  var aiHistoryPushed = false;
  var aiHistoryIgnorePop = false;
  function pushAiHistory() {
    if (aiHistoryPushed) return;
    try {
      history.pushState({ aiPanel: true }, '', location.href);
      aiHistoryPushed = true;
    } catch (e) {}
  }
  function retractAiHistory() {
    if (!aiHistoryPushed) return;
    aiHistoryPushed = false;
    aiHistoryIgnorePop = true;
    try { history.back(); } catch (e) { aiHistoryIgnorePop = false; }
  }

  function openAi(module) {
    if (!shell.enabled) return;
    if (QUICK) module = QUICK;
    if (!dialog.open) {
      // 原生轻关闭的 close 事件异步派发；若已经重开，先同步清理上一轮状态。
      finishClose();
      returnFocus = document.activeElement;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      // App 壳: 面板打开期间立即禁用原生下拉刷新(不等 500ms 兜底)
      if (typeof window._appShellReport === 'function') window._appShellReport();
      sessionOpen = true;
      pushAiHistory();
    }
    var preferred = MODULES[module] ? module : (QUICK || ACTIVE || state.contextModule || '');
    loadConversation();
    refreshContext(preferred);
    setTimeout(function() {
      if (!dialog.open) return;
      try { ui.input.focus({ preventScroll: true }); } catch (e) { ui.input.focus(); }
      try { ui.input.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    }, 30);
  }

  function closeAi() {
    if (!dialog.open) return;
    dialog.close();
    finishClose();
  }

  // 悬浮按钮拖动：Pointer Events 统一鼠标/触摸；位移超过 6px 才判定拖动，否则保留原生点击与键盘语义。
  var aiFab = document.querySelector('.ai-fab');
  if (aiFab) {
    var FAB_POS_KEY = 'aiFabPos';
    var FAB_DRAG_THRESHOLD = 6;
    var fabPointer = null, fabStartX = 0, fabStartY = 0, fabOriginLeft = 0, fabOriginTop = 0;
    var fabMoved = false, fabPositioned = false, fabSuppressClick = false, fabPrevUserSelect = '';

    function fabSize() {
      return { w: aiFab.offsetWidth || 48, h: aiFab.offsetHeight || 48 };
    }
    function applyFabPosition(left, top) {
      var size = fabSize();
      var viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      var maxLeft = Math.max(4, viewportWidth - size.w - 4);
      var maxTop = Math.max(4, window.innerHeight - size.h - 4);
      var next = {
        left: Math.max(4, Math.min(maxLeft, left)),
        top: Math.max(4, Math.min(maxTop, top))
      };
      aiFab.style.left = next.left + 'px';
      aiFab.style.top = next.top + 'px';
      aiFab.style.right = 'auto';
      aiFab.style.bottom = 'auto';
      fabPositioned = true;
      return next;
    }
    function restoreFabPos() {
      try {
        var pos = JSON.parse(localStorage.getItem(FAB_POS_KEY) || 'null');
        if (pos && Number.isFinite(pos.left) && Number.isFinite(pos.top)) {
          applyFabPosition(pos.left, pos.top);
        }
      } catch (e) { /* 损坏的存储值回落 CSS 默认位置 */ }
    }
    function clampFabOnResize() {
      if (!fabPositioned) return;
      var left = parseFloat(aiFab.style.left);
      var top = parseFloat(aiFab.style.top);
      if (Number.isFinite(left) && Number.isFinite(top)) applyFabPosition(left, top);
    }
    restoreFabPos();
    window.addEventListener('resize', clampFabOnResize);

    aiFab.addEventListener('pointerdown', function(e) {
      if (e.button !== 0 || fabPointer !== null) return;
      var rect = aiFab.getBoundingClientRect();
      fabPointer = e.pointerId;
      fabStartX = e.clientX;
      fabStartY = e.clientY;
      fabOriginLeft = rect.left;
      fabOriginTop = rect.top;
      fabMoved = false;
      fabSuppressClick = false;
      fabPrevUserSelect = document.body.style.userSelect;
      try { aiFab.setPointerCapture(e.pointerId); } catch (err) {}
    });
    function moveFabDrag(e) {
      if (e.pointerId !== fabPointer) return;
      var dx = e.clientX - fabStartX, dy = e.clientY - fabStartY;
      if (!fabMoved) {
        if (Math.abs(dx) <= FAB_DRAG_THRESHOLD && Math.abs(dy) <= FAB_DRAG_THRESHOLD) return;
        fabMoved = true;
        aiFab.classList.add('is-dragging');
        fabPrevUserSelect = document.body.style.userSelect;
        document.body.style.userSelect = 'none';
      }
      if (e.cancelable) e.preventDefault();
      applyFabPosition(fabOriginLeft + dx, fabOriginTop + dy);
    }
    function endFabDrag(e) {
      if (e.pointerId !== fabPointer) return;
      var wasMoved = fabMoved;
      fabPointer = null;
      fabMoved = false;
      aiFab.classList.remove('is-dragging');
      document.body.style.userSelect = fabPrevUserSelect;
      if (aiFab.hasPointerCapture && aiFab.hasPointerCapture(e.pointerId)) {
        try { aiFab.releasePointerCapture(e.pointerId); } catch (err) {}
      }
      if (wasMoved) {
        var left = parseFloat(aiFab.style.left), top = parseFloat(aiFab.style.top);
        try {
          localStorage.setItem(FAB_POS_KEY, JSON.stringify({
            left: Math.round(left), top: Math.round(top)
          }));
        } catch (err) {}
        fabSuppressClick = true;
      }
    }
    window.addEventListener('pointermove', function(e) {
      if (e.pointerId === fabPointer) moveFabDrag(e);
    });
    window.addEventListener('pointerup', endFabDrag);
    window.addEventListener('pointercancel', endFabDrag);
    document.addEventListener('click', function(e) {
      if (!fabSuppressClick) return;
      var target = e.target && e.target.closest ? e.target.closest('.ai-fab') : null;
      if (target !== aiFab) return;
      if (e.detail === 0) { fabSuppressClick = false; return; }
      e.preventDefault();
      e.stopPropagation();
      fabSuppressClick = false;
    }, true);
  }

  document.querySelectorAll('[data-ai-open]').forEach(function(btn) {
    btn.addEventListener('click', function() { openAi(btn.getAttribute('data-ai-module') || ''); });
  });
  ui.close.addEventListener('click', closeAi);
  if (ui.fullscreen) {
    ui.fullscreen.addEventListener('click', function() {
      setFullscreen(!dialog.classList.contains('ai-dialog--fullscreen'));
    });
  }
  ui.restart.addEventListener('click', restart);
  ui.input.addEventListener('input', updateControls);
  ui.input.addEventListener('focus', function() {
    setTimeout(function() {
      if (!dialog.open) return;
      try { ui.input.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    }, 60);
  });
  ui.input.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submit();
    }
  });
  ui.send.addEventListener('click', submit);
  dialog.addEventListener('close', finishClose);

  // 关闭只中止进行中的请求并归还焦点，不清空消息或 history；重新打开仍保留本页状态，刷新后从服务端恢复。
  function finishClose() {
    if (dialog.open || !sessionOpen) return;
    sessionOpen = false;
    setFullscreen(false);
    // App 壳: 面板关闭后恢复原生下拉刷新并立即重算
    if (typeof window._appShellReport === 'function') window._appShellReport();
    retractAiHistory();
    abortCurrent();
    removeThinking(state.thinking);
    state.seq++;
    state.busy = false;
    setStatus('', false);
    setProgress('');
    updateControls();
    var target = returnFocus;
    returnFocus = null;
    setTimeout(function() {
      if (dialog.open || !target || !target.isConnected || !target.getClientRects().length) return;
      try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    }, 0);
  }

  document.addEventListener('ai:disabled', function() {
    shell.enabled = false;
    abortCurrent();
    state.seq++;
    state.history = [];
    if (dialog.open) closeAi();
    retractAiHistory();
    sessionOpen = false;
    dialog.remove();
  });

  // 面板打开时消费 Esc：全屏态退全屏；非全屏不再关闭面板（关闭只走关闭按钮/返回键），
  // 同时避免待办/通用弹窗的旧 Esc 快捷键同时退出底层全屏。
  window.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape' || !dialog.open) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (dialog.classList.contains('ai-dialog--fullscreen')) setFullscreen(false);
  }, true);
  // 原生 dialog 的 Esc 关闭请求（cancel）一律拦截；closedby="none" 同时关闭遮罩点击等轻关闭。
  dialog.addEventListener('cancel', function(e) { e.preventDefault(); });

  document.addEventListener('keydown', function(e) {
    if (!shell.enabled) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      if (dialog.open) {
        try { ui.input.focus({ preventScroll: true }); } catch (err) { ui.input.focus(); }
      } else {
        openAi();
      }
    }
  });

  // 手机/浏览器返回键关闭面板：只处理自己压入的哨兵条目，别的浮层/路由历史不受影响。
  window.addEventListener('popstate', function(e) {
    if (aiHistoryIgnorePop) { aiHistoryIgnorePop = false; return; }
    if (!aiHistoryPushed) return;
    if (e.state && e.state.aiPanel) return;
    aiHistoryPushed = false;
    if (dialog.open) closeAi();
  });

  window.__aiConsumeBack = function() {
    if (!dialog.open) return false;
    closeAi();
    return true;
  };
  window.AiAssistant = {
    open: openAi,
    close: closeAi,
    restart: restart,
    // 旧页面模块适配器已不需要：意图、目标与动作统一由 Agent 识别。
    registerModule: function() {},
    isOpen: function() { return !!dialog.open; },
    getDataAs: dataAs
  };
})();
`;

export { AI_JS, AI_CSS };
