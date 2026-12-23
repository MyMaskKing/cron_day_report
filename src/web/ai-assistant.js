/**
 * 全局 AI 工作台：目标路由、context、独立请求、通用分析/草稿展示。
 * 不持久化对话、业务快照、草稿或模型输出；所有动态文本只用 textContent。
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
  bottom: calc(24px + env(safe-area-inset-bottom, 0px)); z-index: 1001;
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
.ai-module-select { width: auto; min-width: 104px; margin: 0; padding: 6px 28px 6px 9px; font-size: 13px; }
.ai-context {
  min-width: 0; flex: 1; color: var(--muted); font-size: 12px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.ai-badge {
  display: inline-flex; align-items: center; flex-shrink: 0;
  padding: 2px 7px; border-radius: 99px; font-size: 11px;
  color: var(--brand-text); background: var(--hover-brand); border: 1px solid var(--brand-border);
}
.ai-close {
  width: 36px; height: 36px; flex-shrink: 0; border: 0; border-radius: 9px;
  background: transparent; color: var(--muted); font-size: 24px; line-height: 1;
  cursor: pointer;
}
.ai-close:hover:not(:active) { background: var(--hover-bg); color: var(--text); }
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
.ai-draft-grid { display: grid; grid-template-columns: minmax(92px, .35fr) 1fr; gap: 7px 10px; margin-top: 8px; }
.ai-draft-grid dt { color: var(--muted); font-size: 12px; }
.ai-draft-grid dd { min-width: 0; overflow-wrap: anywhere; }
.ai-draft-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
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
.ai-target-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.ai-target-row select { width: auto; max-width: 100%; margin: 0; padding: 6px 28px 6px 9px; font-size: 12px; }
.ai-footer { display: flex; align-items: center; gap: 8px; margin-top: 9px; }
.ai-progress { flex: 1; min-width: 0; color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ai-footer .btn { min-height: 36px; padding: 7px 13px; }
.ai-footer .btn:disabled, .ai-dialog select:disabled, .ai-dialog textarea:disabled { opacity: .55; cursor: not-allowed; }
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
  .ai-module-select { order: 3; }
  .ai-context { order: 4; flex-basis: 100%; white-space: normal; }
  .ai-close { margin-left: auto; }
  .ai-privacy, .ai-messages, .ai-compose { padding-left: 12px; padding-right: 12px; }
  .ai-messages { min-height: 120px; }
  .ai-footer .btn { flex: 0 0 auto; }
  #aiAnalyzeBtn { padding-left: 16px; padding-right: 16px; }
}
@media (min-width: 641px) {
  /* 待办全屏隐藏应用侧栏后，AI 悬浮按钮仍停留在右下角。 */
  body.todo-fs-on .ai-fab { right: 24px; bottom: 24px; }
  body.todo-detail .ai-fab,
  body.todo-opmenu .ai-fab,
  body:has(.todo-drawer.open) .ai-fab,
  body:has(#modalMask.show) .ai-fab,
  body:has(.chart-fs-mask) .ai-fab,
  body.kb-on .ai-fab { transform: scale(.4); opacity: 0; pointer-events: none; }
}
@media (prefers-reduced-motion: reduce) {
  .ai-fab, .ai-dialog, .ai-dialog::backdrop { transition: none !important; animation: none !important; }
}
`;

const AI_JS = `
(function(){
  'use strict';
  var shell = window.__AI_SHELL__ || {};
  if (!shell.enabled || shell.impersonating) return;

  var MODULES = {
    todo: { name: '待办', words: ['待办', '任务', '清单', '子任务'], actions: { create: '创建待办' }, idKey: 'task_id' },
    fund: { name: '基金', words: ['基金', '持仓', '加仓', '基金代码', '净值'], actions: { create: '新建持仓', buy: '基金加仓' }, idKey: 'fund_id' },
    weight: { name: '体重', words: ['体重', '打卡', '公斤', '斤', '成员体重'], actions: { create_member: '新建成员', record: '记录体重' }, idKey: 'member_id' },
    asset: { name: '资产', words: ['资产', '净资产', '钱包', '负债', '本金', '月度记录', '年度目标'], actions: { create_wallet: '新建钱包', save_record: '记录资产' }, idKey: 'wallet_id' },
    monitor: { name: '监控', words: ['网站监控', '定时监控', '可用性', '响应时间', '监控任务'], actions: { create: '新建监控' }, idKey: 'task_id' }
  };
  var PAGE_MODULES = { todo: 'todo', fund: 'fund', weight: 'weight', asset: 'asset', monitor: 'monitor' };
  // 跨模块歧义词只在没有明确实体时生效；当前业务页可消歧，非业务页必须先询问。
  var AMBIGUOUS_WORDS = { 收益: ['fund', 'asset'] };
  var QUICK = MODULES[shell.quickloginModule] ? shell.quickloginModule : '';
  var ACTIVE = PAGE_MODULES[shell.active] || '';
  var adapters = {};
  var adapterQueue = window.__AI_MODULE_ADAPTERS__ || [];

  function registerModule(module, adapter) {
    if (!MODULES[module] || !adapter) return;
    adapters[module] = adapter;
  }
  while (adapterQueue.length) {
    var item = adapterQueue.shift();
    if (item) registerModule(item.module, item.adapter);
  }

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
  function node(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function dataAs(module) {
    if (module === 'monitor') return '';
    try { return localStorage.getItem('dataAs_' + module) || ''; } catch (e) { return ''; }
  }

  var dialog = document.getElementById('aiDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'aiDialog';
    dialog.className = 'ai-dialog';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-labelledby', 'aiTitle');
    dialog.innerHTML = ''
      + '<div class="ai-head">'
      +   '<h1 class="ai-title" id="aiTitle">AI 助手</h1>'
      +   '<select id="aiModule" class="ai-module-select" aria-label="选择业务模块">'
      +     '<option value="">选择模块</option>'
      +     '<option value="todo">待办</option><option value="fund">基金</option>'
      +     '<option value="weight">体重</option><option value="asset">资产</option>'
      +     '<option value="monitor">监控</option>'
      +   '</select>'
      +   '<span id="aiContext" class="ai-context">尚未选择模块</span>'
      +   '<button type="button" id="aiClose" class="ai-close" aria-label="关闭 AI 助手">×</button>'
      + '</div>'
      + '<details class="ai-privacy"><summary>本次会发送哪些内容？</summary>'
      +   '<p>仅当前模块的必要问题和服务端白名单统计/字段会发送给你配置的服务商，不会发送 Key、密文或原始用户标识。家庭共享默认只发送聚合信息；体重好友数据不进入 AI。每次请求独立，不携带历史对话。</p>'
      + '</details>'
      + '<div id="aiMessages" class="ai-messages"></div>'
      + '<div id="aiContextStatus" class="ai-context-status" hidden></div>'
      + '<div class="ai-compose">'
      +   '<label class="ai-input-label" for="aiInput"><span>你的问题，或要记录的内容</span><span id="aiCounter" class="ai-counter">0/4000</span></label>'
      +   '<textarea id="aiInput" class="ai-input" rows="3" maxlength="4000" autofocus placeholder="例如：分析最近 30 天的持仓和收益；或：新建一个待办，明天下午三点交报告"></textarea>'
      +   '<div class="ai-target-row">'
      +     '<select id="aiAction" aria-label="写入动作" hidden></select>'
      +     '<select id="aiTarget" aria-label="选择对象" hidden></select>'
      +     '<select id="aiChannel" aria-label="通知渠道" hidden></select>'
      +   '</div>'
      +   '<div class="ai-footer">'
      +     '<span id="aiProgress" class="ai-progress"></span>'
      +     '<button type="button" id="aiDraftBtn" class="btn gray">生成写入草稿</button>'
      +     '<button type="button" id="aiAnalyzeBtn" class="btn">分析 / 提问</button>'
      +   '</div>'
      + '</div>';
    document.body.appendChild(dialog);
  }

  var ui = {
    module: document.getElementById('aiModule'),
    context: document.getElementById('aiContext'),
    messages: document.getElementById('aiMessages'),
    status: document.getElementById('aiContextStatus'),
    input: document.getElementById('aiInput'),
    counter: document.getElementById('aiCounter'),
    action: document.getElementById('aiAction'),
    target: document.getElementById('aiTarget'),
    channel: document.getElementById('aiChannel'),
    draft: document.getElementById('aiDraftBtn'),
    analyze: document.getElementById('aiAnalyzeBtn'),
    progress: document.getElementById('aiProgress'),
    close: document.getElementById('aiClose')
  };

  var state = { module: '', contextData: null, contextAs: '', seq: 0, busy: false, controller: null };
  var sessionOpen = false;
  var returnFocus = null;

  function scrollMessages() {
    try { ui.messages.scrollTop = ui.messages.scrollHeight; } catch (e) {}
  }
  function addMessage(kind, text) {
    var cls = kind === 'user' ? 'ai-msg--user' : kind === 'error' ? 'ai-msg--error' : kind === 'muted' ? 'ai-msg--muted' : '';
    var msg = node('div', 'ai-msg ' + (cls || 'ai-msg--assistant'), text);
    ui.messages.appendChild(msg);
    scrollMessages();
    return msg;
  }
  function keepAnalysisOnly() {
    Array.prototype.slice.call(ui.messages.children).forEach(function(msg) {
      if (!msg.classList.contains('ai-history') && !msg.classList.contains('ai-metrics')) msg.remove();
    });
    ui.input.value = '';
    ui.counter.textContent = '0/4000';
  }
  function setStatus(text, isError) {
    ui.status.hidden = !text;
    ui.status.textContent = text || '';
    ui.status.classList.toggle('is-error', !!isError);
  }
  function setProgress(text) { ui.progress.textContent = text || ''; }

  function actionLabel(module, action) {
    return (MODULES[module] && MODULES[module].actions[action]) || action;
  }
  function fillSelect(select, placeholder, items, valueKey, labelKey) {
    clear(select);
    var first = document.createElement('option');
    first.value = '';
    first.textContent = placeholder;
    select.appendChild(first);
    (items || []).forEach(function(item) {
      if (!item) return;
      var opt = document.createElement('option');
      opt.value = String(item[valueKey] === undefined || item[valueKey] === null ? '' : item[valueKey]);
      opt.textContent = String(item[labelKey] || item.name || item.label || opt.value);
      select.appendChild(opt);
    });
    select.hidden = !(items && items.length);
  }

  function updateControls() {
    var ctx = state.contextData;
    var ready = !!(ctx && ctx.ready === true);
    var caps = ctx && ctx.capabilities || {};
    var actions = ready && Array.isArray(caps.actions) ? caps.actions : [];
    var typed = ui.input.value.trim();
    var detected = typed ? detectModules(typed) : [];
    var hasAmbiguous = typed && Object.keys(AMBIGUOUS_WORDS).some(function(word) {
      return typed.indexOf(word) >= 0;
    });
    // 未选模块时允许先提交文字做本地选路；已选未就绪模块不借同一输入绕过禁用。
    var canRouteWithoutReady = !ready && !!typed && (
      !state.module || detected.some(function(module) { return module !== state.module; }) || !!hasAmbiguous
    );
    var canAnalyze = (ready && caps.analysis !== false) || canRouteWithoutReady;
    var canDraft = (ready && actions.length > 0) || canRouteWithoutReady;
    ui.module.disabled = state.busy || !!QUICK;
    ui.input.disabled = state.busy;
    ui.action.disabled = state.busy;
    ui.target.disabled = state.busy;
    ui.channel.disabled = state.busy;
    ui.analyze.disabled = state.busy || !canAnalyze;
    ui.draft.disabled = state.busy || !canDraft;
    ui.action.hidden = !canDraft;
    ui.target.hidden = !(ctx && Array.isArray(ctx.targets) && ctx.targets.length);
    ui.channel.hidden = !(ctx && Array.isArray(ctx.channels) && ctx.channels.length);
  }

  function renderContextHeader(data) {
    var ctx = data && data.context || {};
    var parts = [];
    parts.push(MODULES[state.module] ? MODULES[state.module].name : '');
    parts.push(ctx.shared ? ('家庭共享：' + (ctx.owner_name || '数据主人')) : '我的数据');
    if (ctx.aggregate_only) parts.push('仅汇总');
    ui.context.textContent = parts.filter(Boolean).join(' · ');
    ui.context.title = ui.context.textContent;
  }

  function applyContext(data) {
    state.contextData = data || {};
    renderContextHeader(data);
    var actions = data.capabilities && Array.isArray(data.capabilities.actions) ? data.capabilities.actions : [];
    clear(ui.action);
    actions.forEach(function(action) {
      var opt = document.createElement('option');
      opt.value = action;
      opt.textContent = actionLabel(state.module, action);
      ui.action.appendChild(opt);
    });
    ui.action.hidden = !actions.length;
    fillSelect(ui.target, '不指定对象（使用默认）', data.targets, 'id', 'label');
    fillSelect(ui.channel, '不绑定通知渠道', data.channels, 'id', 'name');
    if (data.ready === false) {
      setStatus(data.message || '该模块助手尚未就绪，当前不会分析或写入。', false);
    } else {
      setStatus('', false);
    }
    updateControls();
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

  function abortCurrent() {
    if (state.controller) {
      try { state.controller.abort(); } catch (e) {}
      state.controller = null;
    }
  }

  async function loadContext(module) {
    if (!MODULES[module]) return false;
    abortCurrent();
    var seq = ++state.seq;
    var controller = new AbortController();
    state.controller = controller;
    state.busy = true;
    var as = dataAs(module);
    state.module = module;
    state.contextData = null;
    state.contextAs = as;
    ui.module.value = module;
    ui.context.textContent = MODULES[module].name + ' · 正在确认数据上下文…';
    setStatus('正在确认数据权限与可用操作…', false);
    clear(ui.messages);
    updateControls();
    try {
      var data = await requestJson('/api/ai/' + encodeURIComponent(module) + '/context', {
        dataAs: as,
        signal: controller.signal
      });
      if (seq !== state.seq || module !== state.module) return false;
      applyContext(data);
      return data.ready !== false;
    } catch (err) {
      if (err.name === 'AbortError' || seq !== state.seq) return false;
      state.contextData = { ready: false };
      ui.context.textContent = MODULES[module].name;
      setStatus(err.message || 'AI 上下文加载失败', true);
      addMessage('error', err.message || 'AI 上下文加载失败');
      announce(err.message || 'AI 上下文加载失败', true);
      updateControls();
      return false;
    } finally {
      if (seq === state.seq) {
        state.busy = false;
        state.controller = null;
        updateControls();
      }
    }
  }

  function chooseModule(message) {
    state.module = '';
    state.contextData = null;
    ui.module.value = '';
    ui.context.textContent = '尚未选择模块';
    clear(ui.messages);
    setStatus('', false);
    clear(ui.action); clear(ui.target); clear(ui.channel);
    updateControls();
    if (message) addMessage('muted', message);
  }

  function detectModules(text) {
    var found = [];
    Object.keys(MODULES).forEach(function(key) {
      var words = MODULES[key].words;
      for (var i = 0; i < words.length; i++) {
        if (text.indexOf(words[i]) >= 0) { found.push(key); break; }
      }
    });
    return found;
  }

  function selectedTargetBody() {
    var body = {};
    var target = ui.target.value;
    if (target) {
      body.target_id = /^[0-9]+$/.test(target) ? Number(target) : target;
      var idKey = MODULES[state.module].idKey;
      if (idKey) body[idKey] = body.target_id;
    }
    if (ui.channel.value) {
      body.channel_id = /^[0-9]+$/.test(ui.channel.value) ? Number(ui.channel.value) : ui.channel.value;
    }
    return body;
  }

  function renderAnalysis(data, question) {
    question.classList.add('ai-history');
    if (data.empty) {
      addMessage('assistant', data.empty_message || '当前时间范围内没有可分析的数据。').classList.add('ai-history');
    } else {
      var analysis = data.analysis || {};
      var msg = node('div', 'ai-msg ai-msg--assistant ai-history');
      if (analysis.summary) msg.appendChild(node('div', 'ai-analysis-summary', analysis.summary));
      function list(label, values) {
        if (!Array.isArray(values) || !values.length) return;
        msg.appendChild(node('div', 'ai-analysis-label', label));
        var ul = node('ul', 'ai-analysis-list');
        values.forEach(function(text) { ul.appendChild(node('li', '', text)); });
        msg.appendChild(ul);
      }
      list('发现', analysis.findings);
      list('建议', analysis.suggestions);
      if (Array.isArray(data.warnings)) {
        data.warnings.forEach(function(w) {
          var text = typeof w === 'string' ? w : w && w.message;
          if (text) msg.appendChild(node('div', 'ai-warning', text));
        });
      }
      if (data.truncated) msg.appendChild(node('div', 'ai-warning', '数据量较大，本次分析使用了截断后的统计样本。'));
      if (data.disclaimer) msg.appendChild(node('div', 'ai-disclaimer', data.disclaimer));
      ui.messages.appendChild(msg);
      scrollMessages();
    }
    if (data.metrics) {
      var details = node('details', 'ai-metrics');
      details.appendChild(node('summary', '', '查看本次服务端统计范围'));
      details.appendChild(node('pre', '', JSON.stringify(data.metrics, null, 2)));
      ui.messages.appendChild(details);
    }
    if (data.range) {
      var rangeText = JSON.stringify(data.range);
      setStatus('统计范围：' + rangeText, false);
    }
  }

  function renderDraft(data, prompt) {
    var module = state.module;
    var msg = node('div', 'ai-msg ai-msg--assistant');
    msg.appendChild(node('div', 'ai-analysis-summary', '请核对并修改草稿；确认前不会写入。'));
    var draft = data.draft || {};
    var fields = Object.keys(draft);
    if (fields.length) {
      var dl = node('dl', 'ai-draft-grid');
      fields.forEach(function(key) {
        var value = draft[key];
        if (value && typeof value === 'object') value = JSON.stringify(value);
        dl.appendChild(node('dt', '', key));
        dl.appendChild(node('dd', '', value === undefined || value === null || value === '' ? '—' : value));
      });
      msg.appendChild(dl);
    } else {
      msg.appendChild(node('div', 'ai-warning', '模型没有返回可识别字段，请补充信息后重试。'));
    }
    if (Array.isArray(data.missing_fields) && data.missing_fields.length) {
      msg.appendChild(node('div', 'ai-warning', '还缺少：' + data.missing_fields.join('、')));
    }
    if (Array.isArray(data.warnings)) {
      data.warnings.forEach(function(w) {
        var text = typeof w === 'string' ? w : w && w.message;
        if (text) msg.appendChild(node('div', 'ai-warning', text));
      });
    }
    var actions = node('div', 'ai-draft-actions');
    var adapter = adapters[module];
    if (adapter && typeof adapter.renderDraft === 'function') {
      try {
        adapter.renderDraft(msg, data, {
          module: module,
          announce: announce,
          discardDraft: function() {
            if (msg.contains(document.activeElement)) ui.input.focus({ preventScroll: true });
            msg.remove();
            prompt.remove();
            announce('已取消草稿。');
          },
          // 确认不受助手会话管理：响应晚到时仍通知原草稿所属模块。
          refresh: function() { document.dispatchEvent(new CustomEvent('ai:data-changed', { detail: { module: module } })); }
        });
      } catch (err) {
        msg.appendChild(node('div', 'ai-warning', '草稿编辑器加载失败，请关闭后重试。'));
      }
    } else {
      var confirm = node('button', 'btn', '确认写入');
      confirm.type = 'button';
      confirm.disabled = true;
      confirm.title = '该模块的写入确认界面尚未接入';
      actions.appendChild(confirm);
      msg.appendChild(node('div', 'ai-disclaimer', '草稿生成成功，但当前页面尚未接入写入确认；不会保存任何内容。'));
    }
    if (actions.childNodes.length) msg.appendChild(actions);
    ui.messages.appendChild(msg);
    scrollMessages();
  }

  async function submit(kind) {
    if (!shell.enabled || !dialog.open || state.busy) return;
    var raw = ui.input.value;
    var text = raw.trim();
    if (kind === 'draft' && !text) {
      setStatus('请先描述要创建或记录的内容。', true);
      ui.input.focus();
      return;
    }
    if (kind === 'analyze' && text.length > 1000) {
      setStatus('问题最长 1000 个字符。', true);
      return;
    }
    if (kind === 'draft' && text.length > 4000) {
      setStatus('内容最长 4000 个字符。', true);
      return;
    }

    var detected = detectModules(text);
    if (detected.length > 1) {
      addMessage('muted', '你同时提到了多个模块。一次只能处理一个模块，请在顶部选择待办、基金、体重、资产或监控中的一个，再重新发送。');
      announce('检测到多个模块，请只选择一个', true);
      return;
    }
    var ambiguousTarget = '';
    if (!detected.length && !QUICK) {
      var candidates = [];
      Object.keys(AMBIGUOUS_WORDS).forEach(function(word) {
        if (text.indexOf(word) < 0) return;
        AMBIGUOUS_WORDS[word].forEach(function(module) {
          if (candidates.indexOf(module) < 0) candidates.push(module);
        });
      });
      if (candidates.length > 1) {
        if (candidates.indexOf(state.module) >= 0) ambiguousTarget = state.module;
        else if (candidates.indexOf(ACTIVE) >= 0) ambiguousTarget = ACTIVE;
        else {
          var names = candidates.map(function(module) { return MODULES[module].name; }).join('还是');
          addMessage('muted', '“' + text + '”中的收益可能指' + names + '。请先在顶部选择一个模块；一次只能分析一个模块，不会同时读取两边数据。');
          announce('收益含义不明确，请选择基金或资产', true);
          return;
        }
      }
    }
    var targetModule = detected[0] || ambiguousTarget || state.module;
    if (QUICK) {
      if (detected.length && detected[0] !== QUICK) {
        setStatus('当前页面仅提供“' + MODULES[QUICK].name + '”模块助手，不会读取其他模块。', true);
        return;
      }
      targetModule = QUICK;
    }
    if (!targetModule) {
      chooseModule('请先选择一个模块。未明确提到模块且当前不在业务页时，不会自动读取任何数据。');
      announce('请先选择一个 AI 模块', true);
      return;
    }
    if (targetModule !== state.module || !state.contextData || dataAs(targetModule) !== state.contextAs) {
      var ready = await loadContext(targetModule);
      if (!ready) return;
    } else if (state.contextData.ready === false) {
      setStatus('该模块助手尚未就绪，不会发送分析或写入请求。', true);
      return;
    }
    if (!state.contextData || state.contextData.ready !== true) return;

    var seq = ++state.seq;
    var controller = new AbortController();
    state.controller = controller;
    state.busy = true;
    updateControls();
    setStatus('', false);
    setProgress(kind === 'analyze' ? '正在基于当前模块数据生成分析…' : '正在生成草稿，不会写入…');
    var prompt = addMessage('user', text || '分析当前数据');
    try {
      var body = selectedTargetBody();
      var path = '/api/ai/' + encodeURIComponent(targetModule) + '/' + (kind === 'analyze' ? 'analyze' : 'draft');
      if (kind === 'analyze') {
        body = {};
        if (text) body.question = text;
        var target = ui.target.value;
        if (target && MODULES[targetModule].idKey) {
          body[MODULES[targetModule].idKey] = /^[0-9]+$/.test(target) ? Number(target) : target;
        }
      } else {
        body.action = ui.action.value;
        body.text = text;
      }
      var data = await requestJson(path, {
        method: 'POST',
        body: body,
        dataAs: dataAs(targetModule),
        signal: controller.signal
      });
      if (seq !== state.seq || !dialog.open || targetModule !== state.module) return;
      if (kind === 'analyze') renderAnalysis(data, prompt);
      else renderDraft(data, prompt);
      ui.input.value = '';
      ui.counter.textContent = '0/4000';
      announce(kind === 'analyze' ? 'AI 分析已返回' : '草稿已生成，请核对后确认');
    } catch (err) {
      if (err.name === 'AbortError' || seq !== state.seq) return;
      addMessage('error', err.message || 'AI 请求失败，请稍后重试');
      announce(err.message || 'AI 请求失败', true);
    } finally {
      if (seq === state.seq) {
        state.busy = false;
        state.controller = null;
        setProgress('');
        updateControls();
        ui.input.focus({ preventScroll: true });
      }
    }
  }

  function openAi(module) {
    if (!shell.enabled) return;
    if (QUICK) module = QUICK;
    if (!dialog.open) {
      // 原生轻关闭的 close 事件异步派发；若已经重开，先同步清理上一轮。
      finishClose();
      returnFocus = document.activeElement;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      sessionOpen = true;
    }
    var preferred = MODULES[module] ? module : (state.module || ACTIVE || '');
    if (preferred && (preferred !== state.module || (!state.contextData && !state.busy) || dataAs(preferred) !== state.contextAs)) {
      loadContext(preferred);
    } else if (!preferred) {
      chooseModule('选择一个模块后再提问。当前在非业务页面，不会默认读取某个模块的数据。');
    } else if (state.contextData && !state.busy) {
      applyContext(state.contextData);
    }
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
      // clientWidth 排除桌面滚动条，避免把按钮夹到滚动条下面；移动端与 innerWidth 相同。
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
        // 拖动后浏览器仍会补发 click：捕获阶段吞掉，避免误开弹窗；无 click 时由下一次 pointerdown 复位。
        fabSuppressClick = true;
      }
    }
    // 移动/结束挂在 window：即使指针快速离开按钮或捕获未生效，拖动也不会中断。
    window.addEventListener('pointermove', function(e) {
      if (e.pointerId === fabPointer) moveFabDrag(e);
    });
    window.addEventListener('pointerup', endFabDrag);
    window.addEventListener('pointercancel', endFabDrag);
    document.addEventListener('click', function(e) {
      if (!fabSuppressClick) return;
      var target = e.target && e.target.closest ? e.target.closest('.ai-fab') : null;
      if (target !== aiFab) return;
      // 键盘/辅助技术触发的 click detail=0，不属于拖动后补发的鼠标/触摸 click。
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
  ui.module.addEventListener('change', function() {
    if (QUICK) { ui.module.value = QUICK; return; }
    if (state.busy) return;
    if (!ui.module.value) {
      abortCurrent();
      state.seq++;
      state.busy = false;
      chooseModule('选择一个模块后再提问。');
      return;
    }
    loadContext(ui.module.value);
  });
  ui.input.addEventListener('input', function() {
    ui.counter.textContent = ui.input.value.length + '/4000';
    updateControls();
  });
  ui.input.addEventListener('focus', function() {
    setTimeout(function() {
      if (!dialog.open) return;
      try { ui.input.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    }, 60);
  });
  ui.input.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submit('analyze');
    }
  });
  ui.analyze.addEventListener('click', function() { submit('analyze'); });
  ui.draft.addEventListener('click', function() { submit('draft'); });
  dialog.addEventListener('close', finishClose);
  function finishClose() {
    if (dialog.open || !sessionOpen) return;
    sessionOpen = false;
    abortCurrent();
    state.seq++;
    state.busy = false;
    keepAnalysisOnly();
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
    closeAi();
    finishClose();
    chooseModule();
    dialog.remove();
  });

  // 旧浏览器没有 closedby：仅在 dialog 外按下并抬起时关闭，避免拖拽文本误关。
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    var pressedOutside = false;
    function outside(e) {
      var r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    }
    dialog.addEventListener('pointerdown', function(e) { pressedOutside = outside(e); });
    dialog.addEventListener('pointerup', function(e) {
      if (pressedOutside && outside(e)) closeAi();
      pressedOutside = false;
    });
  }

  // AI 是当前顶层时，在捕获阶段消费 Esc，避免待办/通用弹窗的旧快捷键同时退出底层全屏。
  window.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape' || !dialog.open) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closeAi();
  }, true);

  document.addEventListener('keydown', function(e) {
    if (!shell.enabled) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      if (dialog.open) closeAi();
      else openAi();
    }
  });

  window.__aiConsumeBack = function() {
    if (!dialog.open) return false;
    closeAi();
    return true;
  };
  window.AiAssistant = {
    registerModule: registerModule,
    open: openAi,
    close: closeAi,
    isOpen: function() { return !!dialog.open; },
    getDataAs: dataAs
  };

  // 同页数据刷新事件只通知已注册适配器，不在此重载整页或重建对话。
  document.addEventListener('ai:data-changed', function() { setStatus('写入已完成，底层页面正在刷新。', false); });
})();
`;

export { AI_JS, AI_CSS };
