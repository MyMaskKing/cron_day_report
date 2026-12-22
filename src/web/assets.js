/**
 * 前端通用 JS 片段（作为字符串注入页面）
 */

// 通用 API 请求与工具函数（所有页面共用）
const COMMON_JS = `
// ============ 全局软键盘避让 ============
// App WebView / 手机浏览器里, 任意输入框聚焦时弹窗与输入框都不被软键盘遮挡。
// 键盘高度(CSS px)双来源取大: App 原生 WindowInsets.ime 实测注入的 --kb-native(该 App WebView 的
// visualViewport 不反映键盘, 为可靠来源) 与 visualViewport 计算值(手机浏览器/桌面回退)。
//  - 写入 CSS 变量 --kb-inset: 供 .modal-mask / body / .todo-fs-main 底部留白(见 layout.js)。
//  - 弹窗遮罩键盘弹出时加 .kb-on: 短弹窗保持垂直居中, JS 整体 translateY 最小位移把"当前聚焦框"
//    送到键盘上方——键盘只贴在当前输入框下面, 不挪动其它输入框; 弹窗放不进键盘上方可视区时
//    加 .kb-tall: modal-box 改靠顶部对齐, 键盘盖住弹窗下半部, 由遮罩滚动把聚焦框滚到键盘上方。
// 原生注入 --kb-native 后会调 window.__onKb 驱动(visualViewport 不反映键盘时靠它)。
(function(){
  // 两种键盘模式（动作必须一致的根源）：
  //  A. 覆盖式(App edge-to-edge / 部分浏览器): layout 视口(innerHeight)不变, 键盘悬浮其上,
  //     可见底边 = vv.offsetTop + vv.height; 需要用键盘全高做底部留白(--kb-inset)。
  //  B. 压缩式(多数手机浏览器 adjustResize): layout 视口被系统缩到键盘上方, innerHeight 变小,
  //     vv 几乎铺满新 innerHeight(算出来的 vvKb≈0); 此时不能再补键盘全高(否则双倍留白/错位),
  //     对齐仍以【visualViewport 实际可见底边】为准——两种模式由此统一。
  var baseInnerH = window.innerHeight; // 无键盘时的 layout 视口高(仅在未聚焦时更新)
  function measure(){
    var vv = window.visualViewport;
    var nativeKb = 0;
    try { nativeKb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb-native')) || 0; } catch(e){}
    // 可见底边（布局视口坐标）与可见高度
    var visBottom = window.innerHeight, visHeight = window.innerHeight;
    if (vv) { visBottom = vv.offsetTop + vv.height; visHeight = vv.height; }
    if (nativeKb > 80) {
      // App: 原生实测键盘高, 覆盖式（WebView 不 resize）
      return { inset: nativeKb, visBottom: window.innerHeight - nativeKb, mode: 'overlay' };
    }
    if (vv) {
      var vvKb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      if (vvKb > 80) {
        // 覆盖式浏览器: layout 没变, 键盘高=innerHeight-可见底边
        return { inset: vvKb, visBottom: visBottom, mode: 'overlay' };
      }
      if (window.innerHeight < baseInnerH - 80) {
        // 压缩式: 系统已把 layout 缩到键盘上方, 留白交给系统(inset=0), 可见底边即键盘上沿
        return { inset: 0, visBottom: visBottom, mode: 'resize' };
      }
    }
    return { inset: 0, visBottom: visBottom, mode: 'none' };
  }
  var GAP = 8; // 输入框底边与键盘上沿的间距（用户要求紧贴, 2026-09-14 由 28 调小）
  function isEditable(el){
    if (!el) return false;
    var tag = (el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || el.isContentEditable;
  }
  // 沿祖先找真正可滚动容器（键盘态下是 .modal-body / .todo-fs-main）
  function scrollBoxOf(el){
    for (var p = el.parentElement; p; p = p.parentElement) {
      var s = getComputedStyle(p);
      if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && p.scrollHeight > p.clientHeight + 2) return p;
    }
    return null;
  }
  // 清掉弹窗的键盘最小位移(键盘收起/切长弹窗形态时用), 弹窗回垂直居中
  function clearKbBox(box){ box.__kbLift = 0; box.style.transform = ''; }
  // 把当前聚焦框对齐到键盘正上方: 底边统一落在 visualViewport 可见底边 - GAP。
  // 居中短弹窗(.kb-on 非 .kb-tall)不滚动: 弹窗整体 translateY 上移最小位移, 键盘贴当前输入框下面;
  // 长弹窗/普通页面走内部滚动容器做双向对齐; 容器/系统已把输入框置于可见区时不动。
  function liftFocused(m){
    var el = document.activeElement;
    if (!isEditable(el)) return;
    var target = m.visBottom - GAP;
    var r = el.getBoundingClientRect();
    var mask = el.closest ? el.closest('.modal-mask') : null;
    if (mask && mask.classList.contains('kb-on')) {
      var mbox = mask.querySelector('.modal-box');
      // 弹窗(含 autogrow 撑高后)放不进键盘上方可视区 → 切 kb-tall: 靠顶+遮罩整体滚动
      mask.classList.toggle('kb-tall', !mbox || mbox.offsetHeight + 80 > m.visBottom);
      if (mask.classList.contains('kb-tall')) {
        if (mbox) clearKbBox(mbox);
      } else {
        // 最小位移: 聚焦框底边送到键盘上沿-GAP; 位移后弹窗顶边不低于 40px
        var cur = mbox.__kbLift || 0;
        var maxLift = Math.max(0, mbox.getBoundingClientRect().top + cur - 40);
        var want = Math.max(0, Math.min(maxLift, r.bottom + cur - target));
        mbox.__kbLift = want;
        mbox.style.transform = want > 0 ? 'translateY(' + (-want) + 'px)' : '';
        return;
      }
    }
    var box = scrollBoxOf(el);
    if (box) {
      var br = box.getBoundingClientRect();
      var delta = r.bottom - target;
      if (delta > 0) {
        // 需要上滚: 不超过把输入框贴到容器顶部的量; 4px 死区吃掉键盘高度 1px 抖动
        var maxUp = r.top - br.top - GAP;
        if (delta > maxUp) delta = maxUp;
        if (delta > 4) box.scrollTop += delta;
      } else if (delta < -GAP && box.scrollTop > 0 && kbOn && !kbClosing) {
        // 输入框离键盘过远(上方有留白)且容器可下滚: 适度回滚贴近, 不强行拉到底。
        // 仅键盘【稳定弹出】时; 键盘关闭动画中(kbClosing)不追, 由 syncKb 恢复避让前位置。
        box.scrollTop += Math.max(delta, -box.scrollTop);
      }
      return;
    }
    // 顶层文档: 仅当被键盘盖住时滚动(4px 死区)
    var d = r.bottom - target;
    if (d > 4) window.scrollBy(0, d);
  }
  // 键盘会话状态: 开键盘时记录避让前滚动位置, 收起时恢复;
  // kbClosing=关闭动画方向, 期间禁止 liftFocused 追逐键盘(否则框追随键盘落屏幕底部)。
  var kbOn = false, kbClosing = false;
  var savedBox = null, savedTop = 0;
  var prevInset = -999, prevVisBottom = -999;
  function syncKb(){
    if (!isEditable(document.activeElement)) baseInnerH = Math.max(baseInnerH, window.innerHeight);
    var m = measure();
    document.documentElement.style.setProperty('--kb-inset', m.inset + 'px');
    // kb-on 只在键盘【真实可见】时加: overlay 看键盘高 inset>80(App 原生注入后),
    // resize 看模式(系统已压缩视口)。纯聚焦(键盘未起/已关)不加——否则弹窗会在 click 派发前
    // 就从居中跳到靠顶, 点击点落到遮罩上触发"点遮罩关闭"; FAB 也可能卡在隐藏态。
    var on = m.inset > 80 || m.mode === 'resize';
    // 键盘会话状态机:
    //  开键盘(on false→true): 记录当前聚焦框滚动容器的避让前 scrollTop;
    //  关闭方向: inset 递减(覆盖式)或可见底边增大(压缩式)/直接关闭 → kbClosing,
    //           liftFocused 停止追逐, 框不再追随键盘下移;
    //  键盘关尽(on true→false): 两帧(等 --kb-inset 留白收回)后恢复避让前 scrollTop, 框回原位。
    if (on && !kbOn) {
      kbClosing = false;
      var kbEl = document.activeElement;
      savedBox = isEditable(kbEl) ? scrollBoxOf(kbEl) : null;
      savedTop = savedBox ? savedBox.scrollTop : 0;
    }
    kbClosing = kbOn && (!on || m.inset + 4 < prevInset || m.visBottom > prevVisBottom + 4);
    if (!on && kbOn && savedBox) {
      var restBox = savedBox, restTop = savedTop;
      requestAnimationFrame(function(){ requestAnimationFrame(function(){
        if (restBox.isConnected) restBox.scrollTop = restTop;
      }); });
    }
    kbOn = on; prevInset = m.inset; prevVisBottom = m.visBottom;
    document.body.classList.toggle('kb-on', on);
    document.body.classList.toggle('kb-resize', on && m.mode === 'resize');
    var masks = document.querySelectorAll('.modal-mask');
    Array.prototype.forEach.call(masks, function(mask){
      var onMask = on && mask.classList.contains('show');
      mask.classList.toggle('kb-on', onMask);
      var mbox = mask.querySelector('.modal-box');
      if (!mbox) return;
      // 短弹窗(放得进键盘上方可视区)保持居中+JS 最小位移; 放不下切 kb-tall(靠顶+遮罩滚动)。
      // 底部 sheet 键盘可见时恒为 kb-tall：贴着键盘上沿，不走居中位移。
      // 键盘收起/PC: 摘位移, 弹窗回垂直居中完整显示。
      var _isSheetMask = mask.classList.contains('modal-mask--sheet');
      var tall = onMask && (_isSheetMask || mbox.offsetHeight + 80 > m.visBottom);
      mask.classList.toggle('kb-tall', tall);
      if (!onMask || tall) clearKbBox(mbox);
    });
    return m;
  }
  // 键盘动画期间连续校正(覆盖式 vv 连续变化); 两帧等留白生效后对齐。
  // 几何死区: App 原生 ime 在键盘稳定后仍会 1px 级抖动(351/352)反复注入, 变化<4px 时
  // 不再重跑对齐, 避免画面持续微抖(浏览器 resize 模式键盘稳定后本就静止, 行为由此统一)。
  var lastGeo = { inset: -999, visBottom: -999, mode: '' };
  function onKbChange(){
    var m = syncKb();
    var same = m.mode === lastGeo.mode && Math.abs(m.inset - lastGeo.inset) < 4 && Math.abs(m.visBottom - lastGeo.visBottom) < 4;
    if (same) return;
    lastGeo = { inset: m.inset, visBottom: m.visBottom, mode: m.mode };
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ liftFocused(m); }); });
  }
  window.__onKb = onKbChange; // 原生 App 注入 --kb-native 后调用(见 MainActivity)
  // 自动跟随: textarea 换行自增高(autoGrowTextarea)/任何聚焦元素尺寸变化后, 自动重新对齐键盘, 无需手动滑。
  // App(覆盖式, vv 不反映键盘)与浏览器同走 liftFocused 这一条, 两端跟随行为一致; 无 RO 的旧 WebView 降级为仅键盘开合时对齐。
  var kbRO = (typeof ResizeObserver !== 'undefined') ? new ResizeObserver(function(){
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ liftFocused(syncKb()); }); });
  }) : null;
  document.addEventListener('focusin', function(e){
    if (!isEditable(e.target)) return;
    if (kbRO) { kbRO.disconnect(); kbRO.observe(e.target); } // observe 会立即触发一次, 兼作首帧对齐
    var m = syncKb();
    setTimeout(function(){ var mm = syncKb(); liftFocused(mm); }, 320); // 键盘动画完成兜底
  });
  document.addEventListener('focusout', function(){
    setTimeout(function(){
      if (!isEditable(document.activeElement)) {
        if (kbRO) kbRO.disconnect();
        baseInnerH = window.innerHeight; // 键盘收起, 刷新基准 layout 高
        syncKb();
      }
    }, 60);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', onKbChange);
    window.visualViewport.addEventListener('scroll', onKbChange);
  }
  window.addEventListener('resize', function(){ if (!isEditable(document.activeElement)) baseInnerH = window.innerHeight; });
  syncKb();
})();
// ============ 现代化日期选择器(渐进增强, 自动接管全站 input[type=date]) ============
// 日视图: 今天/明天/下周今天快捷胶囊 + 日历网格; 点标题"2026年9月"进月视图(12 月快选),
// 再点"2026年"进年视图(12 年快选), 逐级快速跳年月; ‹ › 日视图翻月、月视图翻年、年视图翻 12 年。
// 尊重 input 的 min/max; 选中写回 input.value(YYYY-MM-DD) 并触发 input/change, 现有表单零改动。
// 事件委托挂 document, modal 动态注入的日期框也接管; 日期框置只读, 点选不弹软键盘。
(function(){
  var WD = ['日','一','二','三','四','五','六'];
  var MO = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];
  function bjToday(){ var d = new Date(Date.now() + 8*3600*1000); return d.toISOString().slice(0,10); }
  function parse(s){
    if(!s) return null;
    var mm = /^(\\d{4})-(\\d{2})$/.exec(s);
    if (mm) return {y:+mm[1], mo:+mm[2], d:1};
    var m = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(s);
    return m ? {y:+m[1], mo:+m[2], d:+m[3]} : null;
  }
  function fmtMonth(y,mo){ return y + '-' + ('0'+mo).slice(-2); }
  function fmt(y,mo,d){ return y + '-' + (mo<10?'0':'') + mo + '-' + (d<10?'0':'') + d; }
  function pStr(p){ return fmt(p.y,p.mo,p.d); }
  function addDays(s,n){ var p=parse(s); return new Date(Date.UTC(p.y,p.mo-1,p.d)+n*86400000).toISOString().slice(0,10); }
  function wdOf(s){ var p=parse(s); return WD[new Date(Date.UTC(p.y,p.mo-1,p.d)).getUTCDay()]; }
  var mask=null, pop=null, cur=null, vY=0, vMo=0, view='day', closeTimer=0, guardOpenClick=false, guardTimer=0;
  function isSheet(){ return window.matchMedia && window.matchMedia('(max-width:767px)').matches; }
  // 吞掉「打开弹层的同一次手势」的穿透 click（移动端兼容 click 可能被重定向到 mask 或 pop 内任意元素）。
  // 仅在打开后、下一次 pointerdown 前生效；500ms 兜底自愈，防止个别内核不派发兼容 click 时标志残留。
  function consumeOpenClick(){
    if (!guardOpenClick) return false;
    guardOpenClick = false;
    if (guardTimer){ clearTimeout(guardTimer); guardTimer = 0; }
    return true;
  }
  function cancelClose(){
    if (closeTimer){ clearTimeout(closeTimer); closeTimer = 0; }
    if (mask) mask.classList.remove('dp-closing');
  }
  function finishClose(){
    cancelClose();
    if (mask){ mask.style.display = 'none'; }
    if (pop){ pop.style.display = 'none'; }
    cur = null; openSeq++;
  }
  function close(){
    if (!mask || mask.style.display === 'none') return;
    if (!isSheet() || (typeof prefersReducedMotion === 'function' && prefersReducedMotion())) {
      finishClose();
      return;
    }
    if (mask.classList.contains('dp-closing')) return;
    mask.classList.add('dp-closing');
    var done = false;
    function onDone(){ if (done) return; done = true; if (pop) pop.removeEventListener('animationend', onAnim); finishClose(); }
    function onAnim(e){ if (e.target === pop && mask.classList.contains('dp-closing')) onDone(); }
    if (pop) pop.addEventListener('animationend', onAnim);
    closeTimer = setTimeout(onDone, 450);
  }
  function disabled(ds, input){
    if (input.type === 'month') return (input.min && ds < input.min) || (input.max && ds > input.max);
    var mn=parse(input.min), mx=parse(input.max);
    return (mn && ds < pStr(mn)) || (mx && ds > pStr(mx));
  }
  // 当前可视布局视口: 优先 visualViewport(键盘弹起/收起时给出真正可见区域与偏移), 桌面回退 window
  function vvBox(){
    var vv = window.visualViewport;
    if (vv) return { left: vv.offsetLeft || 0, top: vv.offsetTop || 0, width: vv.width, height: vv.height };
    return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  }
  // 纯函数: 输入框矩形 r + 可视区 box + 弹层尺寸 → 弹层 left/top
  // 优先放输入框下方; 下方放不下翻上方; 都放不下则夹进可视区(留 8px 边距)
  function clampPos(r, box, pw, ph){
    var left = Math.min(Math.max(box.left + 8, r.left), box.left + box.width - pw - 8);
    var top;
    if (r.bottom + 6 + ph <= box.top + box.height) top = r.bottom + 6;
    else if (r.top - 6 - ph >= box.top + 8) top = r.top - 6 - ph;
    else top = Math.max(box.top + 8, Math.min(r.bottom + 6, box.top + box.height - ph - 8));
    return { left: left, top: top };
  }
  function position(){
    if(!pop||!cur) return;
    if (isSheet()) { pop.style.left = ''; pop.style.top = ''; return; }
    var p = clampPos(cur.getBoundingClientRect(), vvBox(), pop.offsetWidth || 312, pop.offsetHeight || 360);
    pop.style.left = p.left + 'px'; pop.style.top = p.top + 'px';
  }
  // rAF 节流重定位(键盘动画/视口变化期间会连续触发)
  var rafId = 0;
  function rafPos(){
    if (!pop || pop.style.display !== 'block') return;
    if (rafId) return;
    rafId = (window.requestAnimationFrame || function(fn){ return setTimeout(function(){ fn(); }, 50); })(function(){ rafId = 0; position(); });
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', rafPos);
    window.visualViewport.addEventListener('scroll', rafPos);
  }
  window.addEventListener('resize', rafPos);
  function navBar(title, goto, showNow){
    return '<div class="dp-nav"><button type="button" class="dp-navb" data-dir="-1" aria-label="上一页">‹</button>' +
      '<span class="dp-nav__mid"><span class="dp-ym"' + (goto ? ' data-goto="'+goto+'"' : '') + '>'+title+'</span>' +
      (showNow ? '<button type="button" class="dp-today-now" data-now="1">回到本月</button>' : '') +
      '</span><button type="button" class="dp-navb" data-dir="1" aria-label="下一页">›</button></div>';
  }
  function headBar(today, sel){
    var valText = '未选择日期', empty = true;
    if (cur && cur.type === 'month' && sel) {
      valText = sel.y + '年' + sel.mo + '月'; empty = false;
    } else if (sel) {
      var ds = pStr(sel), tag = '';
      if (ds === today) tag = ' · 今天';
      else if (ds === addDays(today, 1)) tag = ' · 明天';
      else if (ds === addDays(today, -1)) tag = ' · 昨天';
      valText = sel.y + '年' + sel.mo + '月' + sel.d + '日 周' + wdOf(ds) + tag;
      empty = false;
    }
    var canClear = cur && !cur.required && !empty;
    return '<div class="dp-handle"></div>' +
      '<div class="dp-head">' +
        '<span class="dp-head__val' + (empty ? ' is-empty' : '') + '">' + valText + '</span>' +
        '<div class="dp-head__acts">' +
          (canClear ? '<button type="button" class="dp-clear" data-clear="1">清除</button>' : '') +
          '<button type="button" class="dp-x" data-close="1" aria-label="关闭">&times;</button>' +
        '</div>' +
      '</div>';
  }
  function renderDay(today, sel){
    var quick = [['昨天', addDays(today,-1)], ['今天', today], ['明天', addDays(today,1)], ['下周今天', addDays(today,7)]];
    var chips = quick.map(function(q){
      var p = parse(q[1]), dis = disabled(q[1], cur);
      return '<button type="button" class="dp-chip' + (sel&&pStr(sel)===q[1]?' active':'') + (dis?' dis':'') + '" data-d="'+q[1]+'"'+(dis?' disabled':'')+'>' +
        '<span>'+q[0]+'</span><small>'+p.mo+'/'+p.d+' 周'+wdOf(q[1])+'</small></button>';
    }).join('');
    var tp = parse(today);
    var showNow = !(tp && tp.y === vY && tp.mo === vMo);
    var firstWd = new Date(Date.UTC(vY, vMo-1, 1)).getUTCDay();
    var daysIn = new Date(Date.UTC(vY, vMo, 0)).getUTCDate();
    var prevDays = new Date(Date.UTC(vY, vMo-1, 0)).getUTCDate();
    var cells = '';
    for(var i=firstWd-1;i>=0;i--) cells += '<span class="dp-cell mute">'+(prevDays-i)+'</span>';
    for(var d=1;d<=daysIn;d++){
      var ds = fmt(vY,vMo,d), dis = disabled(ds,cur);
      var wd = (firstWd + d - 1) % 7;
      var cls = 'dp-cell';
      if (wd===0 || wd===6) cls += ' is-wknd';
      if (ds===today) cls += ' today';
      if (sel && pStr(sel)===ds) cls += ' sel';
      if (dis) cls += ' dis';
      cells += '<button type="button" class="'+cls+'" data-d="'+ds+'"'+(dis?' disabled':'')+'>'+d+'</button>';
    }
    return '<div class="dp-quick">'+chips+'</div>' +
      navBar(vY+'年'+vMo+'月', 'month', showNow) +
      '<div class="dp-wd">'+WD.map(function(w){return '<span>'+w+'</span>';}).join('')+'</div>' +
      '<div class="dp-grid">'+cells+'</div>';
  }
  function renderMonth(today, sel){
    var tp = parse(today);
    var monthMode = cur && cur.type === 'month';
    var cells = MO.map(function(m,i){
      var mo=i+1, cls='dp-cell dp-cell--mon';
      var ms = fmtMonth(vY, mo), dis = monthMode && disabled(ms, cur);
      if (tp && tp.y===vY && tp.mo===mo) cls += ' today';
      if (sel && sel.y===vY && sel.mo===mo) cls += ' sel';
      if (dis) cls += ' dis';
      return '<button type="button" class="'+cls+'" data-mo="'+mo+'"'+(dis?' disabled':'')+'>'+m+'</button>';
    }).join('');
    return navBar(vY+'年', 'year', false) + '<div class="dp-grid dp-grid--mon">'+cells+'</div>';
  }
  function renderYear(today){
    var tp = parse(today);
    var start = Math.floor(vY/12)*12, cells = '';
    for(var i=0;i<12;i++){
      var y=start+i, cls='dp-cell dp-cell--mon';
      if (tp && tp.y===y) cls += ' today';
      if (vY===y) cls += ' sel';
      cells += '<button type="button" class="'+cls+'" data-yr="'+y+'">'+y+'</button>';
    }
    return navBar(start+'-'+(start+11), null, false) + '<div class="dp-grid dp-grid--mon">'+cells+'</div>';
  }
  function render(){
    if(!pop||!cur) return;
    var today = bjToday(), sel = parse(cur.value);
    pop.innerHTML = headBar(today, sel) + (view==='month' ? renderMonth(today, sel) : view==='year' ? renderYear(today) : renderDay(today, sel));
    position();
  }
  function stepNav(dir){
    if (view==='day'){ vMo += dir; if(vMo<1){vMo=12;vY--;} if(vMo>12){vMo=1;vY++;} }
    else if (view==='month'){ vY += dir; }
    else { vY += dir*12; }
    render();
  }
  // 键盘是否开启: visualViewport 推算高度 与 原生注入 --kb-native(App WebView 的 vv 不反映键盘)取大;
  // 口径与 COMMON_JS 的 curKb 一致
  function kbOpen(){
    var vv = window.visualViewport;
    var vvKb = vv ? Math.max(0, window.innerHeight - vv.height - (vv.offsetTop || 0)) : 0;
    var nativeKb = 0;
    try { nativeKb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb-native')) || 0; } catch (e) {}
    return Math.max(vvKb, nativeKb) > 80;
  }
  var openSeq = 0;
  // 让当前聚焦框失焦以收起键盘, 并等键盘真正收起(命中可视高度恢复即继续; App 无 vv 事件时 320ms 保底);
  // 桌面/无键盘立即返回。选完日期不主动还焦, 继续输入需用户再点输入框(与主流待办 App 一致)
  function dismissKeyboard(curInput){
    var ae = document.activeElement;
    if (ae && ae !== curInput && typeof ae.blur === 'function') ae.blur();
    if (!kbOpen()) return Promise.resolve();
    return new Promise(function(resolve){
      var vv = window.visualViewport, finished = false, t;
      function finish(){ if (finished) return; finished = true; if (vv) vv.removeEventListener('resize', onR); clearTimeout(t); resolve(); }
      t = setTimeout(finish, 320);
      function onR(){ if (!kbOpen()) finish(); }
      if (vv) vv.addEventListener('resize', onR);
    });
  }
  async function open(input){
    var seq = ++openSeq;
    cur = input;
    input.readOnly = true;
    await dismissKeyboard(input);
    // 等待键盘期间弹层被关闭/又打开了别的日期框: 本次作废
    if (seq !== openSeq || cur !== input) return;
    var base = parse(input.value) || parse(bjToday());
    vY = base.y; vMo = base.mo; view = input.type === 'month' ? 'month' : 'day';
    if (!mask){
      mask = document.createElement('div');
      mask.className = 'dp-mask';
      pop = document.createElement('div');
      pop.className = 'dp-pop';
      mask.appendChild(pop);
      document.body.appendChild(mask);
      mask.addEventListener('click', function(e){
        if (e.target !== mask || !isSheet()) return;
        // 打开弹层的同一次 tap：pointerdown 已触发 open，移动端兼容性 click 会被重定向到刚插入的遮罩，
        // 吞掉该穿透 click 避免弹层闪现即关；新手势的 pointerdown 会先清掉防护
        if (consumeOpenClick()) return;
        close();
      });
      var swX = 0, swY = 0, swActive = false;
      pop.addEventListener('touchstart', function(e){
        if (!e.touches || e.touches.length !== 1) return;
        swX = e.touches[0].clientX; swY = e.touches[0].clientY; swActive = true;
      }, { passive: true });
      pop.addEventListener('touchend', function(e){
        if (!swActive || !e.changedTouches || !e.changedTouches.length) return;
        swActive = false;
        var dx = e.changedTouches[0].clientX - swX;
        var dy = e.changedTouches[0].clientY - swY;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          stepNav(dx < 0 ? 1 : -1);
        }
      }, { passive: true });
      pop.addEventListener('click', function(e){
        // 真机 WebView 可能把打开同次 tap 的兼容 click 直接命中 pop 内的日期格/清除钮，
        // 与 mask 同一道防护吞掉它，避免刚打开就误选日期或被清空；真实点击的 pointerdown 已先清除防护
        if (consumeOpenClick()) return;
        var el = e.target;
        function q(s){ return el.closest ? el.closest(s) : null; }
        if (q('[data-close]')){ close(); return; }
        if (q('[data-clear]')){ choose(''); return; }
        if (q('[data-now]')){ var tp=parse(bjToday()); vY=tp.y; vMo=tp.mo; view='day'; render(); return; }
        var day=q('[data-d]'), mo=q('[data-mo]'), yr=q('[data-yr]'), goto=q('[data-goto]'), nav=q('.dp-navb');
        if (day){ choose(day.getAttribute('data-d')); return; }
        if (mo){
          vMo = parseInt(mo.getAttribute('data-mo'),10);
          if (cur.type === 'month'){ choose(fmtMonth(vY, vMo)); return; }
          view='day'; render(); return;
        }
        if (yr){ vY = parseInt(yr.getAttribute('data-yr'),10); view='month'; render(); return; }
        if (goto){ view = goto.getAttribute('data-goto'); render(); return; }
        if (nav){
          stepNav(parseInt(nav.getAttribute('data-dir'),10));
        }
      });
    }
    cancelClose();
    mask.style.display = isSheet() ? 'flex' : 'block';
    pop.style.display = 'block';
    guardOpenClick = true;
    if (guardTimer) clearTimeout(guardTimer);
    guardTimer = setTimeout(function(){ guardOpenClick = false; guardTimer = 0; }, 500);
    render();
  }
  function choose(ds){
    if(!cur) return;
    cur.value = ds;
    cur.dispatchEvent(new Event('input',{bubbles:true}));
    cur.dispatchEvent(new Event('change',{bubbles:true}));
    close();
  }
  function isDate(t){ return t && t.tagName==='INPUT' && (t.type==='date' || t.type==='month'); }
  document.addEventListener('pointerdown', function(e){
    guardOpenClick = false; // 任何新按下都代表新手势，解除打开穿透防护（先于该手势的 click 执行）
    if (guardTimer){ clearTimeout(guardTimer); guardTimer = 0; }
    var t = e.target;
    if (isDate(t)){ e.preventDefault(); open(t); return; }
    if (pop && !(t.closest && t.closest('.dp-pop'))) close();
  }, true);
  document.addEventListener('keydown', function(e){
    var t = e.target;
    if (isDate(t) && (e.key==='Enter' || e.key===' ')){ e.preventDefault(); open(t); }
    if (e.key==='Escape') close();
  }, true);
  // 滚动/视口变化一律重定位(弹层随输入框走), 不关闭: 键盘收起在部分 Android 上会伴随页面滚动,
  // 若在此关闭会把刚弹出的日历误关; 关闭只保留 点框外 / Esc / 选完日期 三个途径
  window.addEventListener('scroll', rafPos, true);
  // window/visualViewport resize 同样走 rafPos 重定位——键盘收起动画触发的 resize 不能关掉等待中的日历
})();
// ============ 统一 SVG 图标(24x24, stroke: currentColor, 与 topbar 风格一致) ============
// 移动端 emoji 在浅底色行上易被吞噬(尤其 ✏️/🔗/🗑️), 全部换成矢量描边图标; 颜色由 .todo-op 决定
var ICONS = {
  plus:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  edit:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
  view:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
  paperclip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.4 11.05-9.2 9.2a5.5 5.5 0 0 1-7.78-7.78l9.2-9.2a3.67 3.67 0 0 1 5.19 5.19l-9.2 9.2a1.83 1.83 0 0 1-2.6-2.6l8.5-8.48"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>',
  drag:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="18" r="1"/></svg>',
  cards: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  tree:  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M12 2v6"/><path d="M12 8l-4 4v4"/><path d="M12 8l4 4v4"/><circle cx="12" cy="2" r="1"/><circle cx="8" cy="16" r="2"/><circle cx="16" cy="16" r="2"/><circle cx="12" cy="20" r="2"/></svg>',
  close_x: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  fs_expand: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>',
  // 日期日历: 用于 due chip / drawer section title / form 子任务提示
  calendar: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  // 各自截止日期: 普通线框 + 开放分叉, 仅用于 child_due 根任务的日期 chip
  child_due_frame: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px;"><rect x="1.2" y="1.2" width="21.6" height="21.6" rx="6"/><g stroke-width="2.2" transform="translate(12 12) scale(.7) translate(-12 -12)"><path d="M16 3h5v5"/><path d="M8 3H3v5"/><path d="M12 22v-8.9a4 4 0 0 0-1.176-2.828L3 3"/><path d="m22 3-7.824 7.252A4 4 0 0 0 13 13.1"/></g></svg>',
  // 重复: 环形箭头, 用于 repeat chip / form 提示
  repeat: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px;"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
  // 闹钟铃铛: 待办各视图闹钟 chip(铃 + HH:MM), path 与表单 #tfAlarmBtn 的 SVG_BELL 同源
  bell: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px;"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  // 分支线: 用于 child_due「子任务各自设置截止日期」模式标识(尺寸由 .todo-cd-* 类控制)
  branch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>',
  // 折叠箭头(细线 chevron): 手风琴分组行, 折叠态由 CSS 旋转 svg
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
  // 手风琴视图图标：三条等距折叠面板条（与 child_due 的 branch 分支线、速览的散点行区分）
  accordion: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3.5" width="18" height="4.5" rx="1.2"/><rect x="3" y="9.75" width="18" height="4.5" rx="1.2"/><rect x="3" y="16" width="18" height="4.5" rx="1.2"/></svg>',
  // 速览视图图标：拍平的行（左小圆点 + 横线），表达"所有任务提到同一层"
  flat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="5" cy="6" r="1.5" stroke="none" fill="currentColor"/><line x1="9.5" y1="6" x2="19" y2="6"/><circle cx="5" cy="12" r="1.5" stroke="none" fill="currentColor"/><line x1="9.5" y1="12" x2="19" y2="12"/><circle cx="5" cy="18" r="1.5" stroke="none" fill="currentColor"/><line x1="9.5" y1="18" x2="19" y2="18"/></svg>',
  // 更多(三个点): 手机完整树的操作收纳
  more:   '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>',
  // 逾期警告 (三角+感叹号): 用于 overdue chip
  warn: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  // 完成对勾 (圆圈+勾): 用于 done-at chip
  check_circle: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px;"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  // 完成 (纯对勾): 用于按钮 label
  check: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px;"><polyline points="20 6 9 17 4 12"/></svg>',
  // 撤销/回退箭头
  undo: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px;"><path d="M9 14L4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>',
  // 注：edit/plus/trash/paperclip/share 等无尺寸老键仅用于有 CSS 尺寸兜底的容器
  // （.todo-op/.fab-menu__ic/.td-att-ph 等）；普通文字按钮/标题用 ic() 补 14px 前缀规格
  // ===== 动态 HTML 功能型 emoji 矢量化补集（统一 14px 规格，容器 CSS 可覆盖尺寸） =====
  refresh: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>',
  eye: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
  eye_off: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>',
  users: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  user: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  bar_chart: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><line x1="12" x2="12" y1="20" y2="10"/><line x1="18" x2="18" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="16"/></svg>',
  link: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  arrow_up: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><line x1="12" x2="12" y1="19" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>',
  arrow_down: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><line x1="12" x2="12" y1="5" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>',
  folder: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  map_pin: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
  megaphone: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>',
  mail: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
  target: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
  stop_circle: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><circle cx="12" cy="12" r="10"/><rect width="6" height="6" x="9" y="9" rx="1"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/></svg>',
  palette: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>',
  lightbulb: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>',
  hourglass: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/></svg>',
  heart_off: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><line x1="2" y1="2" x2="22" y2="22"/><path d="M16.5 16.5 12 21l-7-7a5 5 0 0 1-.6-6.3"/><path d="M8.5 4.5A5 5 0 0 1 12 6a5 5 0 0 1 7 6.5"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><polygon points="6 3 20 12 6 21 6 3"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
  history: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:4px;"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>',
  // 登录设备类型：PC 显示器 / 手机浏览器 / 安卓 App（四宫格应用抽屉），无内联尺寸，由 .devl-ic 容器控制
  dev_pc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
  dev_mobile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>',
  dev_android: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>'
};
// 无尺寸老键（edit/trash/plus 等）进普通文字按钮/标题（无容器 CSS 兜底）时补 14px 前缀规格；
// 有 CSS 尺寸规则的容器（.todo-op/.fab-menu__ic 等）继续直接用 ICONS.xxx，勿走此函数
function ic(name){ return ICONS[name].replace('<svg ', '<svg width="14" height="14" style="vertical-align:-3px;margin-right:4px;" '); }
// ============ 全局 loading: 双环 + 磨砂 + 慢请求兜底进度条 ============
// 生命周期覆盖: "点击 → 浏览器导航 → 新页面 HTML 到达 → 页面 JS 执行 → 首屏 api 完成"
// 关键设计: layout.js 里 #globalLoading 默认 display:flex → 新页面 HTML 一到就 paint 遮罩,
// 早于任何 JS 执行. COMMON_JS 初始化时把 _loadingCount 顶到 1, _loadingShown = true,
// 让 JS 状态与 HTML 视觉一致, 后续任何 showLoading()/hideLoading() 自然接管. DOM ready 后
// 800ms 若首屏 api 未起来 → 兜底 hide, 静态页面不会永远转圈.
// 分层展示 (四层防闪, 目标: 快请求无感 / 中速请求平滑 / 慢请求有反馈):
//   0-300ms       什么都不显示 → 快请求无感 (LOADING_SHOW_DELAY, 仅对"页面内 api"生效)
//   显示后 <400ms  即使 api 已完成也不隐藏, 保底停留 → 杜绝"闪一下"      (LOADING_MIN_VISIBLE)
//   count 归 0 后  再等 120ms 才真正 hide, 期间新请求可复用 → 串行 api 合并 (LOADING_HIDE_DELAY)
//   ≥3s          底部进度条出现 (从 showLoading 起算)                (LOADING_BAR_DELAY)
// 不显示数字: 前端不知道后端真实进度; 进度条只在 3s 后作为"再等等"的强反馈出现.
var _loadingCount = 1;         // ★ 从 1 起步, 承接 layout.js 默认可见的遮罩
var _bootCountAlive = true;    // ★ 启动 count 是否还没被消化 (首个 api 起来时消化, 消除"数据到了遮罩不关"的 gap)
var _loadingShowTimer = null;  // 显示延迟定时器
var _loadingHideTimer = null;  // 熄灯延迟定时器 (可被新 showLoading 打断)
var _loadingBarTimer = null;   // 3s 兜底进度条出现定时器
var _loadingShown = true;      // ★ 与 HTML 默认 display:flex 对齐
var _loadingShownAt = Date.now(); // ★ 视为 JS 加载时刻已 paint
var _loadingBarShown = false;  // 兜底进度条当前是否显示
var _loadingBarRAF = null;     // 进度条 rAF 句柄
var _loadingLastText = '加载中…'; // 最新 loadingText, 遮罩出现时应用
var LOADING_SHOW_DELAY = 300;  // 遮罩延迟出现阈值 (< 此值的请求完全无感)
var LOADING_MIN_VISIBLE = 400; // 遮罩最小停留时长 (paint 之后至少停这么久才允许 hide)
var LOADING_HIDE_DELAY = 120;  // count 归 0 后的熄灯延迟 (串行 api 合并窗口)
var LOADING_BAR_DELAY = 3000;  // 进度条延迟出现阈值 (从 showLoading 起算, ≥ 此值才显示)
var LOADING_BOOT_FALLBACK = 300; // ★ DOM ready 后多久若无 api 起来则自动 hide 启动 count

function showLoading(text) {
  // ★ 首个 api 起来: 立即消化启动 count, 让"数据到 → 遮罩关"的路径只由这次 api 决定, 不用等 300ms 兜底
  if (_bootCountAlive) { _bootCountAlive = false; _loadingCount = Math.max(0, _loadingCount - 1); }
  _loadingCount++;
  _loadingLastText = text || '加载中…';
  // 有正在排队的熄灯定时器 → 取消, 复用当前显示状态 (合并串行 api)
  if (_loadingHideTimer) { clearTimeout(_loadingHideTimer); _loadingHideTimer = null; }
  // 已经在显示: 只更新文案
  if (_loadingShown) { setLoadingText(_loadingLastText); return; }
  // 已经排了显示定时器: 只更新文案, 等阈值后一并显示
  if (_loadingShowTimer) return;
  // 首次进入, 起延迟定时器. 阈值内被 hideLoading 会 clearTimeout —— 完全无感
  _loadingShowTimer = setTimeout(function(){
    _loadingShowTimer = null;
    if (_loadingCount === 0) return;   // 已经完成, 不显示
    _showLoadingNow();
  }, LOADING_SHOW_DELAY);
  // 兜底进度条: 从 showLoading 起 3s 后仍未完成 → 进度条出现开始爬升
  _loadingBarTimer = setTimeout(function(){
    _loadingBarTimer = null;
    if (_loadingCount === 0) return;
    _showLoadingBarNow();
  }, LOADING_BAR_DELAY);
}
function _showLoadingNow() {
  var el = document.getElementById('globalLoading');
  if (!el) return;
  el.classList.remove('boot-visible');   // 主动显示 → 移除 CSS 延迟规则, 立即可见
  el.style.opacity = '';                 // 清可能被 animation 留下的 opacity
  el.style.display = 'flex';
  _loadingShown = true;
  _loadingShownAt = Date.now();   // 记录 paint 时刻, hideLoading 用它算最小停留
  setLoadingText(_loadingLastText);
  lockBodyScroll();               // 只在真正显示时才锁滚动
}
function _showLoadingBarNow() {
  var bar = document.getElementById('loadingBar');
  if (!bar) return;
  bar.style.display = 'block';
  _setLoadingBar(0);
  // 让浏览器先应用 display:block, 再切 .show 触发 opacity 过渡 (避免同帧内 fade-in 失效)
  requestAnimationFrame(function(){ bar.classList.add('show'); });
  _loadingBarShown = true;
  _startLoadingBar();
}
function hideLoading() {
  _loadingCount = Math.max(0, _loadingCount - 1);
  if (_loadingCount > 0) return;
  // count 归 0 → 无论遮罩最终会不会显示, 启动阶段的 CSS 锁都可以释放了
  document.body.classList.remove('booting');
  // 300ms 窗口内完成 → 遮罩定时器取消, 遮罩从未显示 ✅ 用户无感
  if (_loadingShowTimer) { clearTimeout(_loadingShowTimer); _loadingShowTimer = null; }
  // 3s 窗口内完成 → 进度条定时器取消, 进度条从未显示
  if (_loadingBarTimer) { clearTimeout(_loadingBarTimer); _loadingBarTimer = null; }
  // 已经显示 → 走"最小停留 + 熄灯延迟"两段式关闭, 避免闪 & 合并串行 api
  if (_loadingShown) {
    var el0 = document.getElementById('globalLoading');
    var isBoot = el0 && el0.classList.contains('boot-visible');
    // 启动阶段(遮罩靠 CSS 300ms 才 fade in): 若数据在 300ms 内到, opacity 还是 0, 用户根本没看见 → 立即隐藏, 无 gap.
    // 判断依据: 从 _loadingShownAt (JS 启动时刻) 起算, HTML 到 JS 通常 <100ms, 加 CSS delay 300ms → JS 起算未到 300ms 就是 opacity=0
    var elapsedFromBoot = Date.now() - _loadingShownAt;
    if (isBoot && elapsedFromBoot < 300) {
      // 快路径: 遮罩其实还没可见, 立即拆除, 用户体验就是"点进来就有数据, 无 loading"
      if (el0) { el0.classList.remove('boot-visible'); el0.style.opacity = ''; el0.style.display = 'none'; }
      _loadingShown = false;
      _loadingShownAt = 0;
      return;
    }
    var elapsed = Date.now() - _loadingShownAt;
    // 启动阶段(boot-visible 还挂着): 遮罩已 fade in 可见, 但不做 400ms 最小停留(CSS 已保证不闪), 只留 120ms 熄灯延迟
    var remainMin = isBoot ? 0 : Math.max(0, LOADING_MIN_VISIBLE - elapsed);
    var wait = remainMin + LOADING_HIDE_DELAY;                    // 再多等一小段, 让下一个 api 有机会合并
    if (_loadingHideTimer) clearTimeout(_loadingHideTimer);
    _loadingHideTimer = setTimeout(function(){
      _loadingHideTimer = null;
      if (_loadingCount > 0) return;                              // 期间又有新请求 → 保持显示
      var el = document.getElementById('globalLoading');
      if (el) { el.classList.remove('boot-visible'); el.style.opacity = ''; el.style.display = 'none'; }
      _loadingShown = false;
      _loadingShownAt = 0;
      document.body.classList.remove('booting');   // ★ 启动阶段的 CSS 锁一并解除 (未走过 lockBodyScroll 也能正确解锁)
      unlockBodyScroll();
      // 进度条同步隐藏并复位
      if (_loadingBarShown) {
        _stopLoadingBar();
        var bar = document.getElementById('loadingBar');
        if (bar) { bar.classList.remove('show'); bar.style.display = 'none'; }
        _setLoadingBar(0);
        _loadingBarShown = false;
      }
    }, wait);
    return;
  }
  // 遮罩从未显示: 进度条兜底状态也一并清理 (通常已在 _loadingBarTimer 分支清理, 保险起见)
  if (_loadingBarShown) {
    _stopLoadingBar();
    var bar2 = document.getElementById('loadingBar');
    if (bar2) { bar2.classList.remove('show'); bar2.style.display = 'none'; }
    _setLoadingBar(0);
    _loadingBarShown = false;
  }
}
// 兼容层: 保留 setLoadingProgress / resetLoadingProgress 让旧调用点不报错, 内部无操作.
function setLoadingProgress(_target) { /* no-op */ }
function resetLoadingProgress() { /* no-op */ }
function setLoadingText(text) {
  var t = document.getElementById('loadingText');
  if (t) t.textContent = text || '加载中…';
}
// 进度条控制: rAF (而非 setInterval) 减少主线程压力, 手机也不卡.
// 从 0% 匀速爬到 90%, easeOutQuad 让越接近 90% 越慢, 符合"就快好了"直觉; 停在 90% 等待 fetch 完成.
function _setLoadingBar(pct) {
  var el = document.querySelector('#globalLoading .lb-fill');
  if (el) el.style.width = Math.max(0, Math.min(100, pct)) + '%';
}
function _startLoadingBar() {
  _stopLoadingBar();
  var start = performance.now(), from = 0, to = 90, dur = 8000;
  function tick(now) {
    if (!_loadingBarShown) { _loadingBarRAF = null; return; }
    var t = Math.min(1, (now - start) / dur);
    var eased = 1 - (1 - t) * (1 - t);              // easeOutQuad
    _setLoadingBar(from + (to - from) * eased);
    if (t < 1) _loadingBarRAF = requestAnimationFrame(tick);
    else _loadingBarRAF = null;                     // 到 90% 停住, 等 hideLoading 直接消失
  }
  _loadingBarRAF = requestAnimationFrame(tick);
}
function _stopLoadingBar() {
  if (_loadingBarRAF) { cancelAnimationFrame(_loadingBarRAF); _loadingBarRAF = null; }
}
function loadingTextOf(path, opts) {
  if (opts.loadingText) return opts.loadingText;
  var method = (opts.method || 'GET').toUpperCase();
  if (method === 'GET') return '正在加载数据…';
  if (method === 'POST') return '正在提交数据…';
  if (method === 'PUT') return '正在保存数据…';
  if (method === 'DELETE') return '正在删除数据…';
  return '正在处理请求…';
}
// 页面跳转 loading: 延迟 LOADING_NAV_DELAY(150ms) 后显示遮罩, 供菜单点击 / location.href 场景使用.
// 快导航(缓存命中 / 边缘节点极快)会在 150ms 内被新页面覆盖 → 旧 timer 随旧 JS 环境一起销毁, 遮罩从未 paint → 无闪.
// 慢导航 → 150ms 后遮罩正常出现, 让用户看到"确实在动"; 3s 仍未完成时兜底进度条也出现.
var LOADING_NAV_DELAY = 150;
function _showLoadingImmediate(text) {
  // ★ 首个动作是导航: 消化启动 count, 语义交接给这次导航
  if (_bootCountAlive) { _bootCountAlive = false; _loadingCount = Math.max(0, _loadingCount - 1); }
  _loadingCount++;
  _loadingLastText = text || '正在打开页面…';
  // 熄灯排队中 → 取消, 沿用当前显示
  if (_loadingHideTimer) { clearTimeout(_loadingHideTimer); _loadingHideTimer = null; }
  if (_loadingShown) { setLoadingText(_loadingLastText); return; }
  // 已排了延迟定时器: 只更新文案, 沿用它
  if (_loadingShowTimer) return;
  _loadingShowTimer = setTimeout(function(){
    _loadingShowTimer = null;
    if (_loadingCount === 0) return;
    _showLoadingNow();
  }, LOADING_NAV_DELAY);
  // 兜底进度条仍按 3s 计时 (导航 3s 内完成不显示条, 慢导航才出现)
  if (!_loadingBarTimer && !_loadingBarShown) {
    _loadingBarTimer = setTimeout(function(){
      _loadingBarTimer = null;
      if (_loadingCount === 0) return;
      _showLoadingBarNow();
    }, LOADING_BAR_DELAY);
  }
}
// 统一封装的页面跳转: 立即显示 loading → 触发 location.href.
// 相比裸 location.href, 用户在点击后立刻看到反馈, 不用干等到新页面渲染.
// 登录落地页：宽屏固定仪表盘（PC 侧栏「概览」首项）；窄屏（手机浏览器 / App 壳，与底部
// Tab 的 640px 断点一致）按登录响应携带的默认首页偏好 pref（todo|dashboard），缺省去待办。
// 旋转/缩放即时取值，登录页本身无底部 Tab 不影响。
function homePath(pref) {
  if (window.innerWidth > 640) return '/dashboard';
  return pref === 'dashboard' ? '/dashboard' : '/todo';
}
function navTo(url, text) {
  _showLoadingImmediate(text || '正在打开页面…');
  location.href = url;
}
// 全局 <a> 点击拦截: 同源内部路径导航立即触发 loading.
// 排除: 外链 / 锚点 / target=_blank / 修饰键(新窗口/新标签) / download 属性 / javascript: 协议
document.addEventListener('click', function(e){
  // 允许其他 listener 已经 preventDefault (如自定义 SPA 逻辑)
  if (e.defaultPrevented) return;
  // 修饰键: 用户主动新窗口打开时不该显示当前页的 loading
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button === 1) return;
  var a = e.target && e.target.closest && e.target.closest('a[href]');
  if (!a) return;
  var href = a.getAttribute('href');
  if (!href || href.charAt(0) === '#') return;
  if (a.hasAttribute('download')) return;
  if (a.target && a.target !== '' && a.target !== '_self') return;
  // 只处理相对路径 或 同源绝对路径
  var isRelative = href.charAt(0) === '/' && href.charAt(1) !== '/';
  var isSameOrigin = false;
  if (!isRelative) {
    try {
      var u = new URL(href, location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;   // 排除 mailto: / tel: / javascript:
      isSameOrigin = u.origin === location.origin;
    } catch (err) { return; }
  }
  if (!isRelative && !isSameOrigin) return;
  // 二进制下载类链接（按扩展名）不弹 loading：浏览器直接下载、页面不跳转，遮罩会卡死
  var pathOnly = href.split('#')[0].split('?')[0];
  var dot = pathOnly.lastIndexOf('.');
  if (dot >= 0) {
    var ext = pathOnly.slice(dot + 1).toLowerCase();
    if ('apk,aab,ipa,zip,rar,7z,tar,gz,tgz,exe,dmg,pkg,csv,mp3,mp4,wav,mov'.split(',').indexOf(ext) !== -1) return;
  }
  _showLoadingImmediate('正在打开页面…');
  // 兜底：链接没有真正卸载页面（如无扩展名、Content-Disposition:attachment 的下载）时，
  // 1s 后自动收起遮罩；真正导航触发的 pagehide 会取消它
  var navHideTimer = setTimeout(onNavStuck, 1000);
  function onNavHide(){
    clearTimeout(navHideTimer);
    window.removeEventListener('pagehide', onNavHide);
  }
  function onNavStuck(){
    window.removeEventListener('pagehide', onNavHide);
    hideLoading();
  }
  window.addEventListener('pagehide', onNavHide);
});
// ===== 启动阶段的 loading 生命周期 =====
// 静态页面兜底: 若 DOM ready 后 LOADING_BOOT_FALLBACK 内既没首屏 api 也没导航追加 count,
// 判定为"页面 JS 已就绪且无首屏 api", 自动 hide 启动那次 count 消除遮罩.
// 有首屏 api 时: 首个 showLoading 里已消化启动 count (_bootCountAlive→false), 兜底直接 skip.
(function bootLoadingFallback(){
  function scheduleHide(){
    setTimeout(function(){
      if (!_bootCountAlive) return;   // 首个 api / 导航已接管, 不重复消化
      _bootCountAlive = false;
      hideLoading();
    }, LOADING_BOOT_FALLBACK);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleHide, { once: true });
  } else {
    scheduleHide();
  }
})();
// bfcache 恢复兜底: 点链接/navTo 跳走时遮罩正处于显示态(display:flex + 计数>0 + 滚动锁),
// 旧页面连同该状态一起进 bfcache; 浏览器/手机返回时脚本不重跑、DOMContentLoaded 不再触发,
// 又无 pageshow 处理 → 遮罩永久停在"正在打开页面…"。persisted=true 仅 bfcache 恢复成立, 做一次硬复位。
function _resetLoadingFromBfcache(){
  if (_loadingShowTimer) { clearTimeout(_loadingShowTimer); _loadingShowTimer = null; }
  if (_loadingHideTimer) { clearTimeout(_loadingHideTimer); _loadingHideTimer = null; }
  if (_loadingBarTimer) { clearTimeout(_loadingBarTimer); _loadingBarTimer = null; }
  _stopLoadingBar();
  _loadingCount = 0;
  _bootCountAlive = false;
  _loadingShown = false;
  _loadingShownAt = 0;
  _loadingBarShown = false;
  var el = document.getElementById('globalLoading');
  if (el) { el.classList.remove('boot-visible'); el.style.opacity = ''; el.style.display = 'none'; }
  var bar = document.getElementById('loadingBar');
  if (bar) { bar.classList.remove('show'); bar.style.display = 'none'; }
  _setLoadingBar(0);
  document.body.classList.remove('booting');
  document.body.classList.remove('no-scroll');
  document.documentElement.classList.remove('no-scroll');
  document.body.style.top = '';
  _bodyScrollLockCount = 0;
}
window.addEventListener('pageshow', function(e){ if (e.persisted) _resetLoadingFromBfcache(); });
// ===== 数据共享(家庭/团队): 按模块记住当前查看的数据源(空=我的数据, 否则=主人 uid) =====
// 登录态业务请求自动带 X-Data-As 头; 公开免密路径(/api/public/...)与共享管理(/api/share)不带
function dataShareModOf(path){
  if (path.indexOf('/api/fund')===0) return 'fund';
  if (path.indexOf('/api/weight')===0) return 'weight';
  if (path.indexOf('/api/asset')===0) return 'asset';
  if (path.indexOf('/api/todo')===0) return 'todo';
  return null;
}
function dataShareGet(mod){
  try { return localStorage.getItem('dataAs_'+mod) || ''; } catch(e){ return ''; }
}
function dataShareSet(mod, uid){
  try { uid ? localStorage.setItem('dataAs_'+mod, String(uid)) : localStorage.removeItem('dataAs_'+mod); } catch(e){}
}
// 在模块页 .container 顶部挂"数据源切换条"(仅有共享来源时出现); 切换后整页刷新
async function mountDataSwitcher(mod){
  var box = document.querySelector('.container');
  if (!box) return;
  var shares;
  try { shares = (await api('/api/share/mine')).shares || []; } catch(e){ return; }
  var sources = shares.filter(function(s){ return (s.modules||[]).indexOf(mod) >= 0; });
  var cur = dataShareGet(mod);
  // 没有共享来源时不展示切换条(全是自己的数据); 若本地残留 dataAs(共享已撤销/退出后),
  // 清掉并刷新回自己的数据, 否则会一直带着失效的 X-Data-As 请求
  if (!sources.length) {
    if (cur) { dataShareSet(mod, ''); location.reload(); }
    return;
  }
  var btn = function(uid, label){
    var active = String(uid||'') === String(cur||'');
    return '<button type="button" class="btn sm ' + (active?'':'gray') + '" data-uid="'+(uid||'')+'">'+label+'</button>';
  };
  var html = '<div style="font-size:13px;">' + ICONS.bar_chart + '数据源：' + btn('', '我的数据') +
    sources.map(function(s){ return btn(s.owner_user_id, '来自 '+esc(s.owner_name)+' 的共享'); }).join('') +
    (cur ? '<div class="muted" style="width:100%;margin-top:4px;">你正在查看/编辑共享数据，推送设置、免密链接等个人功能不可用。</div>' : '') +
    '</div>';
  var bar = document.createElement('div');
  bar.style.cssText = 'margin:0 0 12px;padding:9px 12px;background:var(--hover-brand);border:1px solid var(--brand-border);border-radius:8px;';
  bar.innerHTML = html;
  bar.querySelectorAll('button').forEach(function(b){
    b.addEventListener('click', function(){
      dataShareSet(mod, b.getAttribute('data-uid'));
      location.reload();
    });
  });
  box.insertBefore(bar, box.firstChild);
}
// 网络层失败（断网/DNS/拦截，Fetch 规范统一抛 TypeError，各浏览器文案不一且多为英文，
// 如 Chrome 的 "Failed to fetch"）统一转中文；HTTP 状态码/业务 data.message 错误不走这里
function netError(e){
  if (e instanceof TypeError) return new Error('网络连接失败，请检查网络后重试');
  return e;
}
// select 区间偏好：读 localStorage 键，仅当值在当前 option 列表内才采用（防脏值/选项调整），
// 否则保留服务端 HTML 默认；写回同键。localStorage 不可用时静默降级为单次会话行为
function restoreSelectPref(el, key){
  if (!el) return;
  try {
    var v = localStorage.getItem(key);
    if (v && Array.prototype.some.call(el.options, function(o){ return o.value === v; })) el.value = v;
  } catch(e){}
}
function saveSelectPref(el, key){
  if (!el) return;
  try { localStorage.setItem(key, el.value); } catch(e){}
}
// 窄屏（<=640px）将 <select> 同步渲染为横向胶囊条：PC 端仍保留原生下拉，双向联动
function initMobileRangeChips(el){
  if (!el || el.dataset.chipsInit) return;
  el.dataset.chipsInit = '1';
  el.classList.add('m-range-select--enhanced');
  var wrap = document.createElement('div');
  wrap.className = 'm-range-chips';
  function syncActive(){
    Array.prototype.forEach.call(wrap.children, function(b){
      b.classList.toggle('is-on', b.dataset.val === el.value);
    });
  }
  Array.prototype.forEach.call(el.options, function(opt){
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'm-range-chip';
    btn.dataset.val = opt.value;
    btn.textContent = opt.textContent;
    btn.addEventListener('click', function(){
      if (el.value === opt.value) return;
      el.value = opt.value;
      syncActive();
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    wrap.appendChild(btn);
  });
  el.parentNode.insertBefore(wrap, el.nextSibling);
  el.addEventListener('change', syncActive);
  syncActive();
}
async function api(path, opts) {
  opts = opts || {};
  // ===== 请求指纹防重: 只拦截"在途请求"的重复提交(网速慢/手抖双击) =====
  //   相同 (method+path+body) 的请求尚未返回时, 并发调用复用同一个 Promise:
  //   服务端只收到一次, 各方拿到同一份结果, 不报错; 响应一落地(成功或失败)
  //   即释放指纹, 立即允许再次提交(仅留 100ms 静默窗吞掉紧贴响应的双击)。
  var method = (opts.method || 'GET').toUpperCase();
  var bodyKey = opts.body ? JSON.stringify(opts.body) : '';
  var key = method + ' ' + path + ' ' + bodyKey;
  if (!window._apiInflight) window._apiInflight = {};
  if (window._apiInflight[key]) return window._apiInflight[key];
  var p = (async function(){
    // 静默规则: 显式 silent, 或启动遮罩消化后的 GET(界面不阻断, 依赖行内反馈);
    // 调用方显式 loading:true 可强制显示遮罩
    var silent = opts.silent === true
      || (method === 'GET' && !_bootCountAlive && opts.loading !== true);
    if (!silent) showLoading(loadingTextOf(path, opts));
    try {
      setLoadingProgress(35);
      var reqHeaders = opts.body ? { 'Content-Type': 'application/json' } : {};
      // 数据共享: 业务模块请求按当前数据源带上主人 uid(公开/共享管理路径不带)
      var _mod = dataShareModOf(path);
      var _as = _mod ? dataShareGet(_mod) : '';
      if (_as) reqHeaders['X-Data-As'] = _as;
      var res;
      try {
        res = await fetch(path, {
          method: method,
          headers: reqHeaders,
          body: opts.body ? JSON.stringify(opts.body) : undefined,
          credentials: 'same-origin'
        });
      } catch (e) { throw netError(e); }
      var data = {};
      try { data = await res.json(); } catch (e) {}
      if (!res.ok) throw new Error(data.message || ('请求失败: ' + res.status));
      setLoadingProgress(100);
      return data;
    } finally {
      if (!silent) hideLoading();
      // 响应落地后留 100ms 静默窗吞掉紧贴的双击, 随后释放指纹允许再次提交
      setTimeout(function(){ if (window._apiInflight) delete window._apiInflight[key]; }, 100);
    }
  })();
  window._apiInflight[key] = p;
  return p;
}
// 无障碍播报：写入 renderPage 常驻的 sr-only live region；assertive 用于错误等需立即打断读屏的提示
function announce(text, assertive) {
  var region = document.getElementById('liveRegion');
  if (!region || text == null || text === '') return;
  if (assertive) region.setAttribute('aria-live', 'assertive');
  region.textContent = String(text);
  // assertive 仅本跳生效，随后恢复 polite，避免后续普通提示也被打断
  if (assertive) setTimeout(function(){
    if (region.getAttribute('aria-live') === 'assertive') region.setAttribute('aria-live', 'polite');
  }, 500);
}
function showMsg(el, text, ok) {
  el.className = 'msg ' + (ok ? 'ok' : 'err');
  el.textContent = text;
  // err=alert 立即播报，ok=status 排队播报；role 随 class 同步切换
  el.setAttribute('role', ok ? 'status' : 'alert');
  announce(text, ok === false);
}
// 顶部 toast 提示: 固定在视口顶部居中, 成功绿/失败红, 2.8s 自动淡出; 单例复用, 连续调用重置计时
var _toastTimer = null;
function showToast(text, ok) {
  var bar = document.getElementById('appToast');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'appToast';
    bar.setAttribute('role', 'status');
    document.body.appendChild(bar);
  }
  // 布局与语义底色全在 core.css #appToast / is-ok / is-err, 这里只切 class 与淡入淡出
  bar.classList.toggle('is-err', ok === false);
  bar.classList.toggle('is-ok', ok !== false);
  bar.textContent = text;
  bar.style.opacity = '1';
  announce(text, ok === false);
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(function(){ bar.style.opacity = '0'; }, 2800);
}
// 邮箱验证码发送按钮通用绑定（注册页/设置页共用）：发送成功后 60 秒倒计时
// opts: { purpose:'register'|'bind', email:()=>string, msg:(text,ok)=>void }
window.bindEmailCodeBtn = function(btn, opts){
  if (!btn) return;
  // 注意：本函数处于模板字符串内，正则反斜杠必须双写
  var RE = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;
  var timer = null;
  btn.addEventListener('click', async function(){
    var email = (opts.email() || '').trim();
    if (!RE.test(email)) { opts.msg('请输入正确的邮箱', false); return; }
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await api('/api/auth/email-code', { method: 'POST', body: { email: email, purpose: opts.purpose } });
      opts.msg('验证码已发送，10 分钟内有效', true);
      var n = 60, oldText = btn.textContent;
      btn.textContent = n + ' 秒后重发';
      timer = setInterval(function(){
        n--;
        if (n <= 0) { clearInterval(timer); btn.disabled = false; btn.textContent = oldText; }
        else btn.textContent = n + ' 秒后重发';
      }, 1000);
    } catch(e){
      btn.disabled = false;
      opts.msg(e.message, false);
    }
  });
};
function bindLogout() {
  bindClickBusy(document.getElementById('logoutBtn'), async function(e){
    if (e && e.preventDefault) e.preventDefault();
    try { await api('/api/auth/logout', { method: 'POST' }); } catch (err) {}
    navTo('/login');
  });
  bindClickBusy(document.getElementById('stopImpersonateBtn'), async function(e){
    if (e && e.preventDefault) e.preventDefault();
    await api('/api/admin/stop-impersonate', { method: 'POST' });
    navTo('/admin');
  });
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, function(c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  });
}
// ============ 通用 Markdown 组件（全站共用：待办备注、基金投资策略，及以后任何 md 内容） ============
// 三件套：renderMarkdown() 渲染、mdTaskToBoxes() GFM 任务框视觉化、mountMarkdownEditor() 编辑器（见 COMMON_JS 末尾）。
// 样式统一用 .md-body / .mde-*（core.css），新模块直接调用，禁止另写 marked.parse 或自造渲染器。
// Markdown 唯一渲染入口：marked(GFM+换行) → DOMPurify 消毒。
// 安全策略：img 仅允许自家文件相对路径 /todo-file/<token>（待办附件与用户级文件共用的免密通道；
// 外域/data:/javascript: 一律移除，防追踪与注入）；同源链接当前窗打开（App 下载靠它），外站新开 noopener。
function renderMarkdown(text) {
  if (!text) return '';
  if (typeof marked === 'undefined' || typeof DOMPurify === 'undefined') return esc(text);
  if (!marked._mdSanitizerReady) {
    marked.setOptions({ gfm: true, breaks: true });
    DOMPurify.addHook('uponSanitizeAttribute', function(node, data) {
      if (data.attrName === 'src' && node.tagName === 'IMG') {
        // 注意：本函数位于模板字符串内，正则不能含未双写的 /；故用前缀 + 字符校验代替 /^\\/todo-file\\/.../
        var v = data.attrValue || '';
        var token = v.indexOf('/todo-file/') === 0 ? v.slice(11) : '';
        if (!/^[A-Za-z0-9_-]{16,}$/.test(token)) data.keepAttr = false;
      }
      if (data.attrName === 'href' && node.tagName === 'A') {
        // 同源相对链接（自家文件 /todo-file/..）不新开：当前窗导航触发下载/由 App DownloadListener 接管；
        // 外站链接才新开页，防 WebView 被 target=_blank 吞掉点击
        if (data.attrValue.charAt(0) === '/') {
          node.removeAttribute('target');
        } else {
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer');
        }
      }
    });
    marked._mdSanitizerReady = true;
  }
  return DOMPurify.sanitize(marked.parse(text), { USE_PROFILES: { html: true } });
}
// 把渲染后容器里的 GFM 任务复选框转成只读视觉结构（.md-task / .md-tasks 由本函数打类，不依赖 :has()）
function mdTaskToBoxes(scope) {
  if (!scope) return;
  Array.prototype.forEach.call(scope.querySelectorAll('li'), function(li) {
    var cb = li.querySelector('input[type=checkbox]');
    if (!cb) return;
    var box = document.createElement('span');
    box.className = 'tk ' + (cb.checked ? 'on' : 'off');
    if (cb.checked) box.textContent = '✓';
    li.insertBefore(box, li.firstChild);
    cb.remove();
    li.classList.add('md-task');
    if (li.parentNode) li.parentNode.classList.add('md-tasks');
    if (cb.checked) li.classList.add('done');
  });
}
// 图片灯箱：md 正文图片与附件缩略图点击全屏查看（App WebView 无多窗口，不能依赖新标签看图）。
// 事件委托挂一次 document；灯箱 DOM 懒建。阻止图片外层 <a> 的导航（图片服务端是 inline，导航会离开页面）。
// 自带双指缩放/单指拖拽/双击放大：手势在灯箱内消费（CSS touch-action:none + touchmove preventDefault），
// 绝不落到浏览器 viewport 上缩放整个页面（否则关图后整页卡在放大态，WebView 无缩放按钮缩不回去）。
(function(){
  var lb = null, pic = null, closeBtn = null;
  var scale = 1, tx = 0, ty = 0;
  var mode = null;                  // 'drag' | 'pinch'
  var startDist = 0, startScale = 1, startMidX = 0, startMidY = 0, startTx = 0, startTy = 0;
  var drag = null;                 // {x,y,tx,ty,moved,t0}
  var lastTap = 0, tapTimer = null;
  var SCALE_MIN = 1, SCALE_MAX = 5, SCALE_DBL = 2.5, TAP_GAP = 8, DBL_WAIT = 300;

  function clamp(v, a, b){ return v < a ? a : (v > b ? b : v); }
  function touchDist(t){ var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY; return Math.sqrt(dx*dx + dy*dy); }
  function touchMid(t){ return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 }; }
  function apply(animated){
    pic.style.transition = animated ? 'transform .18s ease-out' : 'none';
    pic.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
  }
  function reset(animated){ scale = 1; tx = 0; ty = 0; apply(animated); }
  // 平移不超出图片边界（按缩放后的视觉尺寸反推适配态尺寸）
  function clampPan(){
    var rect = pic.getBoundingClientRect();
    var baseW = rect.width / scale, baseH = rect.height / scale;
    var maxX = Math.max(0, (baseW * scale - baseW) / 2);
    var maxY = Math.max(0, (baseH * scale - baseH) / 2);
    tx = clamp(tx, -maxX, maxX);
    ty = clamp(ty, -maxY, maxY);
  }
  function open(src, alt){
    ensureLb();
    pic.src = src;
    pic.alt = alt || '';
    reset(false);
    if (!lb.classList.contains('show')) {
      lb.classList.add('show');
      lockBodyScroll();
    }
  }
  function close(){
    if (!lb || !lb.classList.contains('show')) return;
    lb.classList.remove('show');
    reset(false);
    mode = null; drag = null;
    unlockBodyScroll();
  }
  function toggleZoom(){
    if (scale > 1) { reset(true); } else { scale = SCALE_DBL; tx = 0; ty = 0; apply(true); }
  }

  function onStart(e){
    if (e.target === closeBtn) return;  // × 交给 click 关闭
    if (e.touches.length === 2) {
      mode = 'pinch';
      var m = touchMid(e.touches), d = touchDist(e.touches);
      startDist = d; startScale = scale;
      startMidX = m.x; startMidY = m.y; startTx = tx; startTy = ty;
    } else if (e.touches.length === 1) {
      var t = e.touches[0];
      mode = 'drag';
      drag = { x: t.clientX, y: t.clientY, tx: tx, ty: ty, moved: false, t0: Date.now() };
    }
  }
  function onMove(e){
    if (e.touches.length === 2 && mode === 'pinch') {
      e.preventDefault();
      var m = touchMid(e.touches), d = touchDist(e.touches);
      scale = clamp(startScale * d / startDist, SCALE_MIN, SCALE_MAX);
      tx = startTx + (m.x - startMidX);
      ty = startTy + (m.y - startMidY);
      clampPan(); apply(false);
    } else if (e.touches.length === 1 && drag) {
      var t = e.touches[0];
      if (scale > 1) {
        e.preventDefault();
        if (Math.abs(t.clientX - drag.x) > TAP_GAP || Math.abs(t.clientY - drag.y) > TAP_GAP) drag.moved = true;
        tx = drag.tx + (t.clientX - drag.x);
        ty = drag.ty + (t.clientY - drag.y);
        clampPan(); apply(false);
      }
    }
  }
  function onEnd(e){
    // pinch 抬起一指：用剩余指续接拖拽，避免松手瞬间跳位；moved 置 true 防误触关闭
    if (e.touches.length === 1 && mode === 'pinch') {
      var t = e.touches[0];
      drag = { x: t.clientX, y: t.clientY, tx: tx, ty: ty, moved: true, t0: Date.now() };
      mode = 'drag';
      return;
    }
    if (e.touches.length !== 0) return;
    if (scale < 1.02) reset(true);
    var wasDrag = drag;
    mode = null; drag = null;
    // 点击（未拖动的短触）：等待可能的第二下双击；单击空白/原图态延迟 300ms 关闭
    if (wasDrag && !wasDrag.moved && Date.now() - wasDrag.t0 < 350) {
      var now = Date.now();
      if (now - lastTap < DBL_WAIT) {
        clearTimeout(tapTimer); lastTap = 0;
        toggleZoom();
      } else {
        lastTap = now;
        tapTimer = setTimeout(function(){ lastTap = 0; if (scale === 1) close(); }, DBL_WAIT);
      }
    }
  }

  function ensureLb(){
    if (lb) return;
    lb = document.getElementById('imgLightbox');
    if (!lb) {
      lb = document.createElement('div');
      lb.id = 'imgLightbox';
      lb.className = 'img-lightbox';
      lb.innerHTML = '<img class="img-lb-pic" alt=""><span class="img-lb-x" role="button" aria-label="关闭">&times;</span>';
      document.body.appendChild(lb);
    }
    pic = lb.querySelector('.img-lb-pic');
    closeBtn = lb.querySelector('.img-lb-x');
    closeBtn.addEventListener('click', function(e){ e.stopPropagation(); close(); });
    // 点遮罩空白关闭（点图不关闭；触摸空白处关闭，与 onEnd 的 tap 关闭幂等）
    lb.addEventListener('click', function(e){ if (e.target === lb) close(); });
    pic.addEventListener('dblclick', function(e){ e.stopPropagation(); toggleZoom(); });
    lb.addEventListener('touchstart', onStart, { passive: true });
    lb.addEventListener('touchmove', onMove, { passive: false });
    lb.addEventListener('touchend', onEnd);
    lb.addEventListener('touchcancel', function(){ mode = null; drag = null; if (scale < 1.02) reset(true); });
    document.addEventListener('keydown', function(e){ if (e.key === 'Escape') close(); });
  }

  // 点击 md 正文图 / 待办附件缩略图 → 灯箱（捕获阶段阻止 <a target=_blank> 导航）
  document.addEventListener('click', function(e){
    var t = e.target;
    if (t && t.tagName === 'IMG' && t.closest('.md-body, .td-att')) {
      e.preventDefault();
      e.stopPropagation();
      open(t.currentSrc || t.src, t.alt);
    }
  }, true);

  window.openImageLightbox = open;
})();
// 数据库时间按配置时区显示: DB 存 UTC(datetime('now') 形如 'YYYY-MM-DD HH:mm:ss'),
// 按顶栏时钟同一配置 window.__TZ_OFFSET__(默认 8)平移到墙钟, 输出 'YYYY-MM-DD HH:mm'。
// 与时钟口径一致, 保证"录入/更新时间"和网页实时时间对得上; 空/非法串安全兜底。
function fmtDbTime(s) {
  if (!s) return '';
  var t = Date.parse(String(s).replace(' ', 'T') + 'Z');
  if (isNaN(t)) return esc(String(s));
  var off = (typeof window.__TZ_OFFSET__ === 'number' && isFinite(window.__TZ_OFFSET__)) ? window.__TZ_OFFSET__ : 8;
  var d = new Date(t + off * 3600 * 1000);
  var p = function(n){ return (n < 10 ? '0' : '') + n; };
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) +
    ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
}
// 极简安全 markdown 渲染：先转义再替换标记，输出可直接 innerHTML
// 支持：# 标题、粗体、斜体、行内代码(反引号)、[文字](链接)、-/* 与 1. 列表、段落与换行
function renderMd(md) {
  var lines = String(md == null ? '' : md).replace(/\\r\\n?/g, '\\n').split('\\n');
  function inline(text) {
    // 行内代码先提取并转义，用 \\u0001 占位（模板求值后为浏览器侧 SOH 控制字符，正文不会出现），避免内容被后续标记处理
    var codes = [];
    text = text.replace(/\`([^\`]+)\`/g, function(_, c) {
      codes.push(esc(c));
      return '\\u0001' + (codes.length - 1) + '\\u0001';
    });
    text = esc(text);
    text = text.replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>');
    text = text.replace(/\\*([^*]+)\\*/g, '<em>$1</em>');
    text = text.replace(/\\[([^\\]]+)\\]\\(([^)\\s]+)\\)/g, function(_, t, u) {
      // 仅允许 http(s)/mailto/相对路径，拦截 javascript: 等协议
      if (/^(https?:\\/\\/|mailto:|\\/|#)/i.test(u)) {
        return '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + t + '</a>';
      }
      return t;
    });
    text = text.replace(/\\u0001(\\d+)\\u0001/g, function(_, n) { return '<code>' + (codes[+n] || '') + '</code>'; });
    return text;
  }
  var out = [];
  var para = [];
  function flushPara() {
    if (!para.length) return;
    out.push('<p>' + para.map(inline).join('<br>') + '</p>');
    para = [];
  }
  for (var i = 0; i < lines.length; i++) {
    var t = lines[i].trim();
    var m;
    if (!t) { flushPara(); continue; }
    if ((m = t.match(/^(#{1,4})\\s+(.*)$/))) {
      flushPara();
      var lv = m[1].length <= 2 ? 3 : 4;
      out.push('<h' + lv + '>' + inline(m[2]) + '</h' + lv + '>');
    } else if ((m = t.match(/^[-*]\\s+(.*)$/))) {
      flushPara();
      var items = [];
      while (i < lines.length && (m = lines[i].trim().match(/^[-*]\\s+(.*)$/))) {
        items.push('<li>' + inline(m[1]) + '</li>');
        i++;
      }
      i--;
      out.push('<ul>' + items.join('') + '</ul>');
    } else if ((m = t.match(/^\\d+\\.\\s+(.*)$/))) {
      flushPara();
      var ol = [];
      while (i < lines.length && (m = lines[i].trim().match(/^\\d+\\.\\s+(.*)$/))) {
        ol.push('<li>' + inline(m[1]) + '</li>');
        i++;
      }
      i--;
      out.push('<ol>' + ol.join('') + '</ol>');
    } else {
      para.push(t);
    }
  }
  flushPara();
  return '<div class="md-body">' + out.join('') + '</div>';
}
// 通用弹窗；maskClass 可选，给遮罩加临时修饰类（如 'modal-mask--lg' 大弹窗），每次打开先摘除
// pinned=true：防误触模式，点遮罩空白不关闭，只能由弹窗内按钮/右上角 ×/ESC 关闭
// （待办新建/编辑表单使用，避免长表单输入中误触丢失内容）
function openModal(title, bodyHtml, maskClass, pinned, titleIcon) {
  var mask = document.getElementById('modalMask');
  if (!mask) return;
  // 退场动画中被重新打开: 先取消收尾(清定时器/监听、摘 closing), 保证新内容立即重播进场动画
  modalCancelClose(mask);
  mask.classList.remove('modal-mask--lg');
  mask.classList.remove('modal-mask--pinned');
  mask.classList.remove('modal-mask--sheet');
  if (maskClass) mask.classList.add(maskClass);
  if (pinned) mask.classList.add('modal-mask--pinned');
  var wasOpen = mask.classList.contains('show');
  // title 一律按纯文本转义（含用户名/钱包名等动态数据）；titleIcon 只接受 ICONS.* 受信任常量
  document.getElementById('modalTitle').innerHTML = (titleIcon || '') + esc(title || '');
  document.getElementById('modalBody').innerHTML = bodyHtml || '';
  mask.classList.add('show');
  // 已打开时(如 confirmModal 内部再次 openModal)不重复上锁, 避免引用计数与 close 不匹配
  if (!wasOpen) {
    lockBodyScroll();
    // 记录打开前焦点，closeModal 收尾时归还；叠开(wasOpen)保留最初的触发元素
    mask._returnFocus = document.activeElement;
  }
  // 主动通知原生壳禁用下拉刷新(不等 500ms 轮询): 长弹窗(如任务分析)滚到边界继续下拉时,
  // 不能让原生抢走手势, 否则弹窗无法滚回顶部
  try { if (window._appShellPullDisable) window._appShellPullDisable(); } catch(e) {}
  // 弹窗内 textarea 支持 data-autogrow：随内容高度自动撑开
  var box = document.getElementById('modalBody');
  var editableTitle = box && box.querySelector ? box.querySelector('#tfTitle.todo-title-editor') : null;
  if (editableTitle && typeof todoPrepareTitleEditor === 'function') todoPrepareTitleEditor(editableTitle);
  var tas = box ? box.querySelectorAll('textarea[data-autogrow], .todo-title-editor[data-autogrow]') : [];
  Array.prototype.forEach.call(tas, function(ta){ autoGrowTextarea(ta); });
  // 待办表单: 重复下拉/child_due 勾选框联动(勾选态下无重复块, 但勾选框仍需绑定以便取消勾选)
  if (box && box.querySelector && (box.querySelector('#tfRecur') || box.querySelector('#tfChildDue'))) todoBindRecurUI();
  if (box && box.querySelector && box.querySelector('.todo-priority') && typeof todoInitPrioritySegmented === 'function') todoInitPrioritySegmented(box);
  // 待办表单草稿恢复/暂存(切后台进程被回收后重开表单可恢复标题/备注); 非待办弹窗无此标记, no-op
  if (box && box.querySelector && box.querySelector('#tfDraftScope') && typeof todoBindFormDraft === 'function') todoBindFormDraft();
  if (box && box.querySelector && box.querySelector('#tfDueWrap') && typeof todoInitAlarmForm === 'function') todoInitAlarmForm(box);
  // 滴答风格待办表单：自动贴底 sheet、初始化横滑交互；打开即聚焦标题并唤起键盘
  var _tform = box && box.querySelector ? box.querySelector('.tform') : null;
  if (_tform) {
    mask.classList.add('modal-mask--sheet');
    if (typeof todoInitTform === 'function') todoInitTform(box);
    var _tfTitle = document.getElementById('tfTitle');
    if (_tfTitle) setTimeout(function(){
      try {
        _tfTitle.focus();
        var len = _tfTitle.value.length;
        _tfTitle.setSelectionRange(len, len);
      } catch (e) {}
    }, 60);
  } else {
    // 非待办表单：焦点迁入弹窗，首个可聚焦控件优先（confirmModal 首个按钮即「取消」，符合破坏性操作安全惯例）；
    // 排除隐藏/禁用与视觉隐藏的原生代理控件（区间胶囊的 .*-range-native），无控件则聚焦关闭钮
    var _focusSel = 'input:not([type=hidden]):not([hidden]):not(:disabled):not(.w-range-native):not(.f-range-native):not(.todo-sr-only),' +
      'select:not([hidden]):not(:disabled):not(.w-range-native):not(.f-range-native),' +
      'textarea:not([hidden]):not(:disabled),button:not([hidden]):not(:disabled)';
    var _target = box.querySelector(_focusSel) || document.getElementById('modalClose');
    if (_target) { try { _target.focus({ preventScroll: true }); } catch (e) { try { _target.focus(); } catch (_) {} } }
  }
}
// 系统是否开启"减弱动态效果"（安卓 WebView/微信 X5 均支持 matchMedia）
function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
// 弹窗灵感动效只在手机窄屏（与 CSS sheet 化断点 640 一致）启用；PC 居中弹窗瞬时收尾
function isSheetViewport() {
  return !!(window.matchMedia && window.matchMedia('(max-width:640px)').matches);
}
// 弹窗退场动画：挂 closing 类播 CSS 退场，动画结束再执行 onDone（隐藏遮罩/解锁滚动/移除节点）。
// 句柄挂 mask 元素，同一遮罩被重新打开时由 modalCancelClose 取消，避免新旧动画打架。
function modalPlayClose(mask, onDone) {
  if (!mask || !mask.classList.contains('show') || mask.classList.contains('closing')) return;
  // PC 宽屏或减弱动效：不播动画瞬时收尾，避免兜底定时器造成可感知迟滞
  if (prefersReducedMotion() || !isSheetViewport()) { if (onDone) onDone(); return; }
  var box = mask.querySelector('.modal-box');
  mask.classList.add('closing');
  function finish() {
    if (mask._modalCloseTimer) { clearTimeout(mask._modalCloseTimer); mask._modalCloseTimer = null; }
    if (box && mask._modalCloseOnEnd) { box.removeEventListener('animationend', mask._modalCloseOnEnd); mask._modalCloseOnEnd = null; }
    mask._modalCloseFinish = null;
    mask.classList.remove('closing');
    if (onDone) onDone();
  }
  function onEnd(e) {
    // 只认 box 自身退场动画结束；遮罩动画同时长或更短，必然先结束
    if (e.target === box && mask.classList.contains('closing')) finish();
  }
  mask._modalCloseFinish = finish;
  if (box) { mask._modalCloseOnEnd = onEnd; box.addEventListener('animationend', onEnd); }
  mask._modalCloseTimer = setTimeout(finish, 450); // 兜底：个别内核 animationend 丢失也不会卡死遮罩
}
// 取消未完成的退场（同一遮罩被重新打开时）：恢复即时显示，已排定的隐藏/解锁不再执行
function modalCancelClose(mask) {
  if (!mask || !mask.classList.contains('closing')) return;
  if (mask._modalCloseTimer) { clearTimeout(mask._modalCloseTimer); mask._modalCloseTimer = null; }
  var box = mask.querySelector('.modal-box');
  if (box && mask._modalCloseOnEnd) { box.removeEventListener('animationend', mask._modalCloseOnEnd); mask._modalCloseOnEnd = null; }
  mask._modalCloseFinish = null;
  mask.classList.remove('closing');
}
function closeModal() {
  var mask = document.getElementById('modalMask');
  if (!mask) return;
  // 已在退场中：忽略重复调用（连点 ×/系统返回/ESC 同路径），收尾由第一次调用负责
  if (!mask.classList.contains('show') || mask.classList.contains('closing')) return;
  // 任务表单关闭(保存或取消)即清草稿; 进程被杀不经过这里, 草稿得以保留
  try { if (typeof window.__todoDraftClose === 'function') window.__todoDraftClose(); } catch (e) {}
  // 查看弹层随任意路径关闭(X/遮罩/Esc/跳编辑/勾选完成)同步清除当前 id
  _todoViewingId = null;
  modalPlayClose(mask, function() {
    mask.classList.remove('show');
    unlockBodyScroll();
    // 焦点归还打开前的触发元素（元素仍在 DOM 才归还，try/catch 兜底老内核不支持 focus 参数）
    var ret = mask._returnFocus;
    if (ret && ret.isConnected) { try { ret.focus({ preventScroll: true }); } catch (e) { try { ret.focus(); } catch (_) {} } }
    mask._returnFocus = null;
    // 弹窗关闭后按当前滚动位置恢复原生下拉刷新开关
    try { if (window._appShellReport) window._appShellReport(); } catch(e) {}
  });
}
// 智能分析数字分层：当前值黑色、平均值/天数灰色加粗、核心差值按各模块语义着色；不使用背景胶囊
function enhanceInsightNumbers(root) {
  if (!root || typeof document.createTreeWalker !== 'function') return;
  var selector = '.jn-note, .jn-sm__p, .f-insight-msg, .w-insight-msg, .as-insight-msg, .ta-insight-msg';
  var scopes = [];
  if (root.matches && root.matches(selector)) scopes.push(root);
  if (root.querySelectorAll) scopes.push.apply(scopes, root.querySelectorAll(selector));
  var re = /[-+−]?(?:¥[0-9][0-9,]*(?:[.][0-9]+)?|[0-9][0-9,]*(?:[.][0-9]+)? *(?:个百分点|百分点|个月|天|件|次|元|%|斤|公斤|kg))/g;

  scopes.forEach(function(scope){
    // 取目标节点前的完整结论，不能只看 previousSibling（已有 <b> 时会丢失前文）
    function beforeText(target) {
      var out = '';
      function walk(node) {
        if (node === target) return true;
        if (node.nodeType === 3) { out += node.nodeValue; return false; }
        for (var child = node.firstChild; child; child = child.nextSibling) {
          if (walk(child)) return true;
        }
        return false;
      }
      walk(scope);
      return out;
    }
    function classify(match, before) {
      var tail = before.slice(-48);
      if (/(?:天|件|次|个月)$/.test(match)) return { kind: 'muted' };
      var action = tail.match(/(多赚|少赚|重了|轻了|多存了|少存了|高了|低了|多存|少存|多了|少了|重|轻|高|低)[ ]*$/);
      if (action) {
        return { kind: 'core', dir: /多赚|重|多存|高|多了/.test(action[1]) ? 'up' : 'down' };
      }
      if (/(?:平均|均值|前一周|上周|上月)[^0-9。；;]{0,18}[（(]?[ ]*$/.test(tail)) return { kind: 'average' };
      if (/(?:最新|今天收益|(?:本月|[0-9]+月)净资产增加了|按时完成率(?:达到|是))[ ]*$/.test(tail)) return { kind: 'latest' };
      return { kind: 'secondary' };
    }
    function apply(b, result) {
      b.classList.add('insight-num', 'insight-num--' + result.kind);
      if (result.dir) b.classList.add('insight-dir-' + result.dir);
    }
    Array.prototype.forEach.call(scope.querySelectorAll('b,strong'), function(b){
      if (b.classList.contains('insight-num')) return;
      apply(b, classify(b.textContent || '', beforeText(b)));
    });

    var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode: function(node) {
        var p = node.parentNode;
        if (!p || p.nodeName === 'B' || p.nodeName === 'STRONG' || p.nodeName === 'BUTTON' || p.nodeName === 'SVG' || p.nodeName === 'A') return NodeFilter.FILTER_REJECT;
        if (!node.nodeValue || !/[0-9]/.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function(node){
      var text = node.nodeValue;
      re.lastIndex = 0;
      if (!re.test(text)) { re.lastIndex = 0; return; }
      re.lastIndex = 0;
      var prefix = beforeText(node);
      var frag = document.createDocumentFragment();
      var last = 0;
      text.replace(re, function(match, offset){
        if (offset > last) frag.appendChild(document.createTextNode(text.slice(last, offset)));
        var b = document.createElement('b');
        b.textContent = match;
        apply(b, classify(match, prefix + text.slice(0, offset)));
        frag.appendChild(b);
        last = offset + match.length;
        return match;
      });
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
  });
}
// 智能分析「查看更多」：页面内只留摘要卡，完整 .jn 分析走大弹窗（720px，三格周期对比不挤）
function openInsightModal(title, html, titleIcon) {
  openModal(title, html, 'modal-mask--lg', false, titleIcon);
  enhanceInsightNumbers(document.getElementById('modalBody'));
}
// 全局滚动锁: 弹窗(modal + mp-menu)打开时锁, 关闭时恢复.
// 用引用计数, 因为可能同时打开多个层(如 modal 里再开 confirmModal)
// iOS Safari 单纯 overflow:hidden 仍能滑动, 需 body.no-scroll (position:fixed) 兼容
var _bodyScrollLockCount = 0;
var _bodyScrollY = 0;
function lockBodyScroll() {
  if (_bodyScrollLockCount === 0) {
    _bodyScrollY = window.scrollY || window.pageYOffset || 0;
    document.body.style.top = -_bodyScrollY + 'px';
    document.body.classList.add('no-scroll');
    document.documentElement.classList.add('no-scroll');   // ★ 兼容不支持 :has() 的内核
    document.body.classList.remove('booting');   // JS 接管后, 移除纯 CSS 的启动锁类, 避免冗余样式
  }
  _bodyScrollLockCount++;
}
function unlockBodyScroll() {
  if (_bodyScrollLockCount === 0) return;   // 从未 lock 过就不做恢复 (启动阶段 hideLoading 会调用此函数)
  _bodyScrollLockCount--;
  if (_bodyScrollLockCount === 0) {
    document.body.classList.remove('no-scroll');
    document.documentElement.classList.remove('no-scroll');
    document.body.style.top = '';
    window.scrollTo(0, _bodyScrollY);
  }
}
function bindModal() {
  var mask = document.getElementById('modalMask');
  if (!mask) return;
  var close = document.getElementById('modalClose');
  if (close) close.addEventListener('click', closeModal);
  mask.addEventListener('click', function(e){ if (e.target === mask && !mask.classList.contains('modal-mask--pinned')) closeModal(); });
  // 全站统一 ESC 关闭（原先仅待办页绑定）；bindModal 有多个调用点，__escBound 保证只绑一次
  if (!mask.__escBound) {
    mask.__escBound = 1;
    document.addEventListener('keydown', function(e){
      if (e.key !== 'Escape' && e.keyCode !== 27) return;
      // 层级口径与 consumeAppBackLayer 一致：更高/独立浮层打开时不抢，交给它们各自的 ESC 处理
      if (document.querySelector('.tdp-mask')) return;                    // 待办日历浮层
      var dp = document.querySelector('.dp-mask');
      if (dp && dp.style.display !== 'none') return;                       // 通用日期选择器
      if (document.querySelector('.modal-mask.show:not(#modalMask)')) return; // alert/announce/aaConfirm/taInfo 独立遮罩
      if (document.querySelector('.md-fs-mask, .chart-fs-mask, .img-lightbox.show')) return; // 全屏查看器/灯箱
      if (mask.classList.contains('show')) closeModal();                   // pinned 弹窗同样可关
    });
  }
}
function confirmModal(title, message, onConfirm) {
  openModal(title || '确认操作',
    '<p style="line-height:1.6;word-break:break-all;white-space:pre-line;">' + esc(message) + '</p>' +
    '<div style="text-align:right;margin-top:18px;"><button type="button" class="btn gray" onclick="closeModal()">取消</button> <button type="button" class="btn danger" id="cmConfirm">确认</button></div>');
  // 用 bindClickBusy 统一防重: 三层防护 (btn.disabled + _busy + data-busy CSS)
  // handler 内先关弹窗再执行 onConfirm, 与原语义一致; 期间用户看到全局 loading 遮罩
  bindClickBusy(document.getElementById('cmConfirm'), async function(){
    closeModal();
    await onConfirm();
  });
}
// 结果弹窗：独立遮罩，仅「确定」按钮或 ESC 可关闭，点击空白不关闭。ok 控制标题图标/色
function alertModal(message, opts) {
  opts = opts || {};
  var title = opts.title || (opts.ok === false ? '操作失败' : '操作成功');
  var icon = opts.ok === false ? ICONS.warn : ICONS.check_circle;
  var mask = document.createElement('div');
  mask.className = 'modal-mask show';
  mask.style.zIndex = '10001';
  mask.setAttribute('role', 'dialog');
  mask.setAttribute('aria-modal', 'true');
  mask.setAttribute('aria-label', title);
  mask.innerHTML = '<div class="modal-box">' +
    '<div class="modal-head"><span>' + icon + ' ' + esc(title) + '</span></div>' +
    '<div class="modal-body">' +
      '<p style="line-height:1.6;word-break:break-all;">' + esc(message) + '</p>' +
      '<div style="text-align:right;margin-top:18px;"><button class="btn amOk">确定</button></div>' +
    '</div></div>';
  var locked = false;
  function shut(){
    document.removeEventListener('keydown', onKey, true);
    // 与通用弹窗同一退场状态机；closing 守卫保证 amOk 与 ESC 同按时 onDone 只执行一次
    modalPlayClose(mask, function() {
      mask.remove();
      if (locked) { locked = false; unlockBodyScroll(); }
    });
  }
  function onKey(e){ if (e.key === 'Escape') shut(); }
  mask.querySelector('.amOk').addEventListener('click', shut);
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(mask);
  // 焦点落入弹窗唯一动作钮
  try { mask.querySelector('.amOk').focus({ preventScroll: true }); } catch (e) { mask.querySelector('.amOk').focus(); }
  lockBodyScroll(); locked = true;
}
// 下拉菜单：点击切换，点击外部关闭
function toggleDropdown(el) {
  var menu = el.nextElementSibling;
  var isOpen = menu.classList.contains('show');
  document.querySelectorAll('.dropdown-menu.show').forEach(function(m){ m.classList.remove('show', 'dropdown-menu--up'); });
  if (!isOpen) {
    menu.classList.add('show');
    // 底部空间不足且上方更宽时向上展开: 否则菜单后几项溢出视口; 手机端还会被 fixed 底栏盖住
    // (菜单封在 .card 的 z-index:1 堆叠上下文内, 高过底栏 200 无望, 只能躲开)
    var br = el.getBoundingClientRect();
    var tabbar = document.querySelector('.m-tabbar');
    var reserved = (tabbar && tabbar.offsetHeight) ? tabbar.offsetHeight + 6 : 8;
    var below = window.innerHeight - br.bottom - reserved;
    var above = br.top - 8;
    if (menu.offsetHeight > below && above > below) menu.classList.add('dropdown-menu--up');
  }
}
document.addEventListener('click', function(e){
  if (!e.target.closest('.dropdown')) {
    document.querySelectorAll('.dropdown-menu.show').forEach(function(m){ m.classList.remove('show', 'dropdown-menu--up'); });
  }
});
window.toggleDropdown = toggleDropdown;
// 时间区间：根据预设(d7/d30/d60/month/year)生成 [start,end] YYYY-MM-DD
// 近 N 天含今日共 N 天（与 todoRangeWindow、体重竞赛弹窗口径一致）
function rangeByPreset(preset) {
  var d = new Date(Date.now() + 8*3600*1000);
  var y = d.getUTCFullYear(), m = d.getUTCMonth();
  function fmt(dt){ return dt.toISOString().slice(0,10); }
  if (preset === 'year') return [y + '-01-01', y + '-12-31'];
  var nDays = preset === 'd7' ? 7 : preset === 'd30' ? 30 : preset === 'd60' ? 60 : 0;
  if (nDays) {
    var hi = new Date(Date.UTC(y, m, d.getUTCDate()));
    var lo = new Date(hi.getTime() - (nDays - 1) * 86400000);
    return [fmt(lo), fmt(hi)];
  }
  // month
  var first = new Date(Date.UTC(y, m, 1));
  var last = new Date(Date.UTC(y, m + 1, 0));
  return [fmt(first), fmt(last)];
}
// 月份区间(YYYY-MM)：供资产按月筛选
function monthRangeByPreset(preset) {
  var d = new Date(Date.now() + 8*3600*1000);
  var y = d.getUTCFullYear(), m = ('0'+(d.getUTCMonth()+1)).slice(-2);
  if (preset === 'year') return [y + '-01', y + '-12'];
  return [y + '-' + m, y + '-' + m];
}
// 多选勾选面板：点击展开，内含复选框，收起时按钮文字显示已选项
// container 为 .multi-pick 元素；min/max 决定生成选项区间；vals 初始已选数组
function initMultiPick(container, min, max, vals, labelFn) {
  var selected = {};
  (vals || []).forEach(function(v){ selected[v] = true; });
  var btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'mp-btn';
  var menu = document.createElement('div');
  menu.className = 'mp-menu';
  for (var i = min; i <= max; i++) {
    (function(n){
      var lbl = document.createElement('label');
      lbl.className = 'mp-item';
      var cb = document.createElement('input');
      cb.type = 'checkbox'; cb.value = n; cb.checked = !!selected[n];
      cb.addEventListener('change', function(){
        if (cb.checked) selected[n] = true; else delete selected[n];
        refresh();
      });
      lbl.appendChild(cb);
      var span = document.createElement('span');
      span.textContent = labelFn ? labelFn(n) : String(n);
      lbl.appendChild(span);
      menu.appendChild(lbl);
    })(i);
  }
  function values() {
    return Object.keys(selected).map(function(k){ return parseInt(k,10); }).filter(function(n){ return !isNaN(n); }).sort(function(a,b){ return a-b; });
  }
  function refresh() {
    var vs = values();
    btn.textContent = vs.length ? (labelFn ? vs.map(labelFn).join('、') : vs.join(',')) : '未选择';
  }
  // 底部"完成"按钮: 只在窄屏 CSS 显示, 让用户明确关闭. 桌面下 .mp-done { display:none } 隐藏
  var doneBtn = document.createElement('button');
  doneBtn.type = 'button'; doneBtn.className = 'mp-done'; doneBtn.textContent = '完成';
  doneBtn.addEventListener('click', function(e){ e.stopPropagation(); closeMenu(); });
  menu.appendChild(doneBtn);
  // 关闭时: 若菜单被移到 body(窄屏模式), 归位回 container, 避免下次初始化引用错乱
  function closeMenu(){
    var wasShown = menu.classList.contains('show');
    menu.classList.remove('show');
    if (menu.parentNode !== container) container.appendChild(menu);
    if (wasShown && menu._locked) { menu._locked = false; unlockBodyScroll(); }
  }
  btn.addEventListener('click', function(e){
    e.stopPropagation();
    var open = menu.classList.contains('show');
    // 关闭所有其他菜单, 并各自归位 (含滚动锁释放)
    document.querySelectorAll('.mp-menu.show').forEach(function(m){
      m.classList.remove('show');
      if (m._returnTo && m.parentNode !== m._returnTo) m._returnTo.appendChild(m);
      if (m._locked) { m._locked = false; unlockBodyScroll(); }
    });
    if (!open) {
      // 窄屏关键: .card 上的 z-index/backdrop-filter 都会创建独立堆叠上下文,
      // 内部 .mp-menu 无论 z-index 多高都被封印在 card 层. 唯一出路是把节点移到 body 末尾.
      var isMobile = window.matchMedia && window.matchMedia('(max-width:640px)').matches;
      if (isMobile) {
        menu._returnTo = container;
        if (menu.parentNode !== document.body) document.body.appendChild(menu);
        menu._locked = true; lockBodyScroll();
      } else {
        if (menu.parentNode !== container) container.appendChild(menu);
      }
      menu.classList.add('show');
    }
  });
  container.innerHTML = '';
  container.appendChild(btn);
  container.appendChild(menu);
  refresh();
  return { getValues: values, getString: function(){ return values().join(','); } };
}
document.addEventListener('click', function(e){
  // 点击面板外任意区域关闭菜单. 注意窄屏时菜单被移到 body, 所以对 target 判断是"不在 .multi-pick 内且不在 .mp-menu 内".
  if (!e.target.closest('.multi-pick') && !e.target.closest('.mp-menu')) {
    document.querySelectorAll('.mp-menu.show').forEach(function(m){
      m.classList.remove('show');
      if (m._returnTo && m.parentNode !== m._returnTo) m._returnTo.appendChild(m);
      if (m._locked) { m._locked = false; unlockBodyScroll(); }
    });
  }
});

// 动态列表多选面板：同 initMultiPick, 但选项来自 items 数组([{value,label}])而非数字区间
// container 为 .multi-pick 元素；vals 初始已选 value 数组
function initListPick(container, items, vals) {
  var selected = {};
  (vals || []).forEach(function(v){ selected[v] = true; });
  var btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'mp-btn';
  var menu = document.createElement('div');
  // mp-menu-list: 窄屏改为单列 + 允许换行, 避免长渠道名撑爆容器出现横向滚动
  menu.className = 'mp-menu mp-menu-list';
  var labelOf = {};
  (items || []).forEach(function(it){
    labelOf[it.value] = it.label;
    var lbl = document.createElement('label');
    lbl.className = 'mp-item';
    var cb = document.createElement('input');
    cb.type = 'checkbox'; cb.value = it.value; cb.checked = !!selected[it.value];
    cb.addEventListener('change', function(){
      if (cb.checked) selected[it.value] = true; else delete selected[it.value];
      refresh();
    });
    lbl.appendChild(cb);
    var span = document.createElement('span');
    span.textContent = it.label;
    lbl.appendChild(span);
    menu.appendChild(lbl);
  });
  function values() {
    return Object.keys(selected).map(function(k){ return parseInt(k,10); }).filter(function(n){ return !isNaN(n); });
  }
  function refresh() {
    var vs = values();
    btn.textContent = vs.length ? vs.map(function(v){ return labelOf[v] || v; }).join('、') : '未选择';
  }
  // 见 initMultiPick 同名注释
  var doneBtn = document.createElement('button');
  doneBtn.type = 'button'; doneBtn.className = 'mp-done'; doneBtn.textContent = '完成';
  doneBtn.addEventListener('click', function(e){ e.stopPropagation(); closeMenu(); });
  menu.appendChild(doneBtn);
  function closeMenu(){
    var wasShown = menu.classList.contains('show');
    menu.classList.remove('show');
    if (menu.parentNode !== container) container.appendChild(menu);
    if (wasShown && menu._locked) { menu._locked = false; unlockBodyScroll(); }
  }
  btn.addEventListener('click', function(e){
    e.stopPropagation();
    var open = menu.classList.contains('show');
    document.querySelectorAll('.mp-menu.show').forEach(function(m){
      m.classList.remove('show');
      if (m._returnTo && m.parentNode !== m._returnTo) m._returnTo.appendChild(m);
      if (m._locked) { m._locked = false; unlockBodyScroll(); }
    });
    if (!open) {
      var isMobile = window.matchMedia && window.matchMedia('(max-width:640px)').matches;
      if (isMobile) {
        menu._returnTo = container;
        if (menu.parentNode !== document.body) document.body.appendChild(menu);
        menu._locked = true; lockBodyScroll();
      } else {
        if (menu.parentNode !== container) container.appendChild(menu);
      }
      menu.classList.add('show');
    }
  });
  container.innerHTML = '';
  container.appendChild(btn);
  container.appendChild(menu);
  refresh();
  return { getValues: values, getString: function(){ return values().join(','); } };
}

// 推送摘要状态：配置加载和保存后同步到折叠标题；通用 data 属性避免各模块重复操作。
function setPushSummary(enabled, root) {
  var scope = root || document;
  Array.prototype.forEach.call(scope.querySelectorAll('[data-push-summary], #pushSummary'), function(el){
    el.textContent = enabled ? '已开启' : '未开启';
    el.classList.toggle('is-on', !!enabled);
  });
}

// 推送前校验：通知渠道多选必须至少选中一项，否则弹窗拦截并返回 false（保存推送配置/立即推送共用）
function requirePushChannels(pick) {
  var ids = pick && pick.getValues ? pick.getValues() : [];
  if (!ids.length) {
    alertModal('请先选择至少一个通知渠道；还没有渠道可到「通知渠道」页添加。', { ok: false });
    return false;
  }
  return true;
}

// 通知渠道类型中文标签（渠道列表与各页推送渠道下拉共用）
var CH_TYPE_LABEL = { wechat:'企业微信', webhook:'通用Webhook', email:'邮件(webhook)', sys_email:'官方邮件' };
function chTypeLabel(t){ return CH_TYPE_LABEL[t] || t; }
// 推送格式选项按渠道类型联动：email/sys_email 只支持 text/html；wechat/webhook 额外支持 markdown
function fmtOptionsFor(type) {
  var base = [['text','text'],['html','html']];
  if (type === 'wechat' || type === 'webhook') base.push(['markdown','markdown']);
  return base.map(function(o){ return '<option value="'+o[0]+'">'+o[1]+'</option>'; }).join('');
}
// 从渠道下拉当前选中项文本尾部 [类型] 解析渠道类型（兼容中文标签）
function channelTypeOf(chSel) {
  var opt = chSel.selectedOptions && chSel.selectedOptions[0];
  var m = opt && opt.textContent.match(/\\[([^\\]]+)\\]\\s*$/);
  if (!m) return '';
  if (/^\\w+$/.test(m[1])) return m[1];
  for (var k in CH_TYPE_LABEL) { if (CH_TYPE_LABEL[k] === m[1]) return k; }
  return '';
}
// 绑定：渠道变化时重建格式下拉，尽量保留原选中值（新列表不含则回退 text）
function bindFormatByChannel(chSel, fmtSel) {
  function refresh() {
    var prev = fmtSel.value;
    fmtSel.innerHTML = fmtOptionsFor(channelTypeOf(chSel));
    fmtSel.value = Array.prototype.some.call(fmtSel.options, function(o){ return o.value === prev; }) ? prev : 'text';
  }
  chSel.addEventListener('change', refresh);
  return refresh;
}
// 免密页快速登录：点击按钮，按当前页 token 签发正式会话并跳转对应模块
// kind ∈ fund | weight | asset | weight-report | asset-report；token 取路径末段
function bindQuickLogin(kind) {
  var tk = location.pathname.split('/').filter(Boolean).pop();
  bindClickBusy(document.getElementById('quickLoginBtn'), async function(e){
    if (e && e.preventDefault) e.preventDefault();
    var r = await api('/api/public/quick-login/' + kind + '/' + tk, { method: 'POST' });
    navTo(r.redirect || homePath());
  });
}
// 图表横屏全屏查看：给页面每个图表 canvas 加「⛶」按钮，点击把 canvas 移入旋转 90° 的全屏层
// 依赖 Chart.js v4 的 ResizeObserver：canvas 移入新尺寸容器后自动重绘，无需操作图表实例
// 竖屏旋转后 Chart 自带坐标换算不感知 CSS transform，触摸会错位；openChartFullscreen 内另有
// 事件捕获+逆变换转发层修正（见该函数末尾），横屏不旋转无需修正
// (注意: initChartFullscreen 定义在本片段中段, 见下方同名函数)
// ============ 日期人性化 label(与后端 services/todo.service.js 逻辑一致) ============
// 昨天/今天/明天/后天 → 中文; 本周内(ISO 周, 周一为首) → 本周一~本周日; 否则 MM/DD
var _CN_WEEKDAY = ['周日','周一','周二','周三','周四','周五','周六'];
function todoDateLabel(dueDate, today) {
  if (!dueDate || dueDate.length < 10) return '';
  var md = dueDate.slice(5,7) + '/' + dueDate.slice(8,10);
  if (!today || today.length < 10) return md;
  var dMs = Date.UTC(+dueDate.slice(0,4), +dueDate.slice(5,7)-1, +dueDate.slice(8,10));
  var tMs = Date.UTC(+today.slice(0,4), +today.slice(5,7)-1, +today.slice(8,10));
  var diff = Math.round((dMs - tMs) / 86400000);
  if (diff === 0) return '今天';
  if (diff === -1) return '昨天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  var tDow = new Date(tMs).getUTCDay();
  var monOff = (tDow + 6) % 7;
  var monMs = tMs - monOff * 86400000;
  var sunMs = monMs + 6 * 86400000;
  if (dMs >= monMs && dMs <= sunMs) return '本' + _CN_WEEKDAY[new Date(dMs).getUTCDay()];
  // 范围外: 本年 MM/DD; 跨年 yy/MM/DD(2 位年, 如 26/08/01)
  if (dueDate.slice(0,4) !== today.slice(0,4)) return dueDate.slice(2,4) + '/' + md;
  return md;
}
// 截止日期距今天的整天数(UTC 午夜对齐); 空/非法返回 null
function todoDateDiff(dueDate, today) {
  if (!dueDate || dueDate.length < 10 || !today || today.length < 10) return null;
  var dMs = Date.UTC(+dueDate.slice(0,4), +dueDate.slice(5,7)-1, +dueDate.slice(8,10));
  var tMs = Date.UTC(+today.slice(0,4), +today.slice(5,7)-1, +today.slice(8,10));
  return Math.round((dMs - tMs) / 86400000);
}
// 日期 chip(四级语义): 逾期(未完成且过期)=红底"逾期 N 天"; 今天=品牌紫实心;
//   临近=琥珀, 仅"明天/后天/本周X"这类汉字相对日期(数字 MM/DD 即使只差几天也保持中性灰);
//   更远=中性灰; 后两者附"· N天后"(今天/明天/后天 label 已达意, 不附)。
//   已完成恒中性且不附天数。无日期返回 null。
function todoDueChip(dueDate, today, done, icon) {
  if (!dueDate) return null;
  var diff = todoDateDiff(dueDate, today);
  if (!done && diff != null && diff < 0) {
    return { cls: 'todo-chip due overdue', html: ICONS.warn + '逾期 ' + (-diff) + ' 天' };
  }
  var label = todoDateLabel(dueDate, today);
  var cls = 'todo-chip due';
  if (!done && diff === 0) cls += ' today';
  else if (!done && (diff === 1 || label === '后天' || label.charAt(0) === '本')) cls += ' soon';
  else if (!done && diff != null) cls += ' future';
  var html = (icon || ICONS.calendar) + esc(label);
  if (!done && diff != null && diff >= 2 && label !== '后天') html += ' <span class="due-days">· ' + diff + '天后</span>';
  return { cls: cls, html: html };
}

// ============ 全局左滑返回手势 ============
// 触发条件: 任意位置起手, 水平右滑 > 60 且垂直位移 < 0.5×水平位移
// 优先级依次关闭: 抽屉 → 图表全屏 → modal → 待办详情 → 待办全屏 → history.back / 回 dashboard
// 排除: input/select/textarea/button/a/.mp-menu/.todo-drag/横向可滚动区域 内部起手, 避免误伤原生手势
// 兼容性: touchstart/touchmove/touchend 覆盖手机(含微信 X5 / WKWebView, 那里 pointer events 不稳);
//         pointerdown/move/up 覆盖桌面; 双路径同一状态机, 有 fired 标志防重触发
function initGlobalSwipeBack() {
  if (window._swipeBackReady) return;
  window._swipeBackReady = 1;
  var startX = 0, startY = 0, tracking = false, fired = false;
  var THRESHOLD_X = 60, MAX_Y_RATIO = 0.5;
  function insideHorizScroll(el) {
    for (var p = el; p && p !== document.body; p = p.parentElement) {
      if (!p.getBoundingClientRect) break;
      // 命中横向滚动容器时放行, 避免劫持内容内滑动
      try {
        var style = getComputedStyle(p);
        if ((style.overflowX === 'auto' || style.overflowX === 'scroll') && p.scrollWidth > p.clientWidth) return true;
      } catch (e) { /* ignore */ }
    }
    return false;
  }
  // 起手判定: 起点合法则开始跟踪
  function onStart(x, y, target) {
    tracking = false; fired = false;
    if (!target) return;
    var tag = (target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    // canvas 排除: 图表区是横向滑动误触高发区(长按曲线拖动曾被当成右滑返回, 直接跳了首页);
    // 图表自身只响应轻点钻取, 需要返回手势时从图表外的页面区域起手即可
    if (tag === 'canvas') return;
    if (target.closest && (target.closest('button') || target.closest('a'))) return;
    if (target.closest && (target.closest('.todo-drag') || target.closest('.mp-menu') || target.closest('input[type=range]'))) return;
    if (insideHorizScroll(target)) return;
    tracking = true;
    startX = x; startY = y;
  }
  // 移动判定: 达到阈值即触发, 只触发一次(fired); 反向/大幅垂直则中止
  function onMove(x, y) {
    if (!tracking || fired) return;
    var dx = x - startX;
    var dy = Math.abs(y - startY);
    if (dx > THRESHOLD_X && dy < dx * MAX_Y_RATIO) {
      fired = true; tracking = false;
      handleSwipeBack();
    } else if (dx < -8 || dy > 30) {
      tracking = false;
    }
  }
  // pointer events (桌面兜底)
  document.addEventListener('pointerdown', function(e){
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // touch/pen 由 touch 分支处理, 避免同一次触摸重复触发
    if (e.pointerType === 'touch' || e.pointerType === 'pen') return;
    onStart(e.clientX, e.clientY, e.target);
  }, { passive: true });
  document.addEventListener('pointermove', function(e){
    if (e.pointerType === 'touch' || e.pointerType === 'pen') return;
    onMove(e.clientX, e.clientY);
  }, { passive: true });
  document.addEventListener('pointerup', function(e){
    if (e.pointerType === 'touch' || e.pointerType === 'pen') return;
    tracking = false;
  }, { passive: true });
  // touch events (手机主路径, 包括微信内置浏览器)
  document.addEventListener('touchstart', function(e){
    if (!e.touches || e.touches.length !== 1) { tracking = false; return; }
    var t = e.touches[0];
    onStart(t.clientX, t.clientY, e.target);
  }, { passive: true });
  document.addEventListener('touchmove', function(e){
    if (!e.touches || e.touches.length !== 1) { tracking = false; return; }
    var t = e.touches[0];
    onMove(t.clientX, t.clientY);
  }, { passive: true });
  document.addEventListener('touchend', function(){ tracking = false; }, { passive: true });
  document.addEventListener('touchcancel', function(){ tracking = false; }, { passive: true });
  function handleSwipeBack() {
    // 浮层/详情公共层级: 命中即已关闭一层
    if (consumeAppBackLayer()) return;
    // 待办全屏: 非详情态右滑手势不退出全屏——
    // 五个视图行为统一, 退出全屏只走顶栏「退出」按钮, 避免浏览列表时横向滑动误退
    if (document.body.classList.contains('todo-fs-on')) return;
    // 兜底: history.back / 回 dashboard
    var canBack = false;
    try {
      if (document.referrer) {
        var u = new URL(document.referrer);
        if (u.origin === location.origin) canBack = true;
      }
    } catch(e){}
    if (canBack && history.length > 1) { history.back(); return; }
    // 登录页不做兜底跳转
    if (location.pathname === '/login' || location.pathname === '/setup') return;
    navTo(homePath());
  }
}
// 系统返回/手势返回的公共浮层层级: 命中并关闭一层返回 true, 无层可关返回 false。
// 网页触摸右滑(handleSwipeBack)与 App 原生壳系统返回(window._appShellBack: 安卓边缘
// 左滑手势/返回键经 evaluateJavascript 调入)共用, 层级只此一份, 改动两边同时生效。
// 顺序按浮层堆叠自高到低; 只关浮层/详情, 不做 history 跳转、不退待办全屏——
// 全屏顶层的去留由调用方决定(触摸手势防误触吞掉, App 原生壳同样吞掉: 不退出 App)。
function consumeAppBackLayer() {
  // 1. 自定义日期选择器浮层(z-index 10030, 叠在任务弹窗之上): 只关浮层, 底层弹窗保留
  var tdp = document.querySelector('.tdp-mask');
  if (tdp) {
    var tdpClose = tdp.querySelector('#tdpClose');
    if (tdpClose) { tdpClose.click(); return true; }
  }
  var dpMask = document.querySelector('.dp-mask');
  if (dpMask && dpMask.style.display !== 'none') {
    var dpClose = dpMask.querySelector('[data-close]');
    if (dpClose) { dpClose.click(); return true; }
  }
  // 2. alertModal 独立结果弹窗(动态创建的无 id .modal-mask; 静态遮罩是 #modalMask)
  var amOk = document.querySelector('.modal-mask.show .amOk');
  if (amOk) { amOk.click(); return true; }
  // 3. 待办抽屉打开 → 关抽屉
  var drawer = document.getElementById('todoDrawer');
  if (drawer && drawer.classList.contains('open')) {
    try { window._todoDrawerOpen = false; } catch(e){}
    try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
    drawer.classList.remove('open'); drawer.classList.add('closed');
    var dm = document.getElementById('todoDrawerMask');
    if (dm) dm.classList.remove('show');
    return true;
  }
  // 4. 图表全屏遮罩
  var chartMask = document.querySelector('.chart-fs-mask');
  if (chartMask) {
    var closeBtn = chartMask.querySelector('.chart-fs-close');
    if (closeBtn) { closeBtn.click(); return true; }
  }
  // 5. modal 遮罩(pinned 弹窗同样可关, 与 ESC 口径一致)
  var modal = document.getElementById('modalMask');
  if (modal && modal.classList.contains('show')) { closeModal(); return true; }
  // 6. 待办详情面包屑(先于全屏关闭: 详情本身仍处于全屏容器中, 若先退出全屏会跳过返回卡片列表这一步)
  //    判据用面包屑 DOM 可见性, 比 offsetParent 更稳(卡片视图与全屏视图都可能出现详情)
  var crumb = document.getElementById('todoCrumb');
  if (crumb && crumb.style.display !== 'none' && crumb.style.display !== '') {
    var back = crumb.querySelector('.todo-crumb__back');
    if (back) { back.click(); return true; }
  }
  return false;
}
// App 原生壳系统返回入口: 仅消费浮层/详情; 返回 false 时原生吞掉返回(不退出 App)
window._appShellBack = function () { return consumeAppBackLayer(); };

// 页面加载后自动为所有图表加横屏按钮（canvas 为静态元素，DOM 就绪即存在）
function initChartFullscreen() {
  var canvases = document.querySelectorAll('canvas');
  Array.prototype.forEach.call(canvases, function(cv){
    if (cv.getAttribute('data-fs-ready') || cv.hasAttribute('data-fs-skip')) return;
    cv.setAttribute('data-fs-ready', '1');
    // 用一层紧贴图表的相对定位容器包住 canvas，按钮定位其内右上角（避免落到整张卡片右上撞标题）
    var wrap = document.createElement('div');
    wrap.className = 'chart-fs-wrap';
    cv.parentNode.insertBefore(wrap, cv);
    wrap.appendChild(cv);
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'chart-fs-btn'; btn.title = '放大查看'; btn.innerHTML = ICONS.fs_expand;
    btn.addEventListener('click', function(e){ e.stopPropagation(); openChartFullscreen(cv); });
    if (cv.id === 'todoChart') btn.classList.add('chart-fs-btn--todo');
    wrap.appendChild(btn);
  });
}
// 竖屏旋转全屏的触摸坐标逆变换：视口触点 (clientX, clientY) → 未旋转布局下 canvas 本地坐标。
// 前提：stage 经 top/left:50% + translate(-50%,-50%) 定位、rotate(90deg) 绕视口中心旋转，
// 且 canvas 是 stage 直接子节点（offsetLeft/Top 相对 stage）；offset* 均为旋转前布局值，不受 transform 影响。
// CSS 顺时针 90° 逆映射：布局点视口表达 lx=cx+(py-cy)、ly=cy-(px-cx)，再减 canvas 布局原点即本地坐标。
function _chartFsLocalPoint(stage, canvas, clientX, clientY) {
  var cx = window.innerWidth / 2, cy = window.innerHeight / 2;
  var lx = cx + (clientY - cy);
  var ly = cy - (clientX - cx);
  var originX = cx - stage.offsetWidth / 2 + canvas.offsetLeft;
  var originY = cy - stage.offsetHeight / 2 + canvas.offsetTop;
  return { x: lx - originX, y: ly - originY };
}
function openChartFullscreen(cv) {
  // 关键：不碰原图表实例，避免污染其尺寸/比例。全屏时用原图配置新建一个临时实例，关闭时销毁
  var src = (typeof Chart !== 'undefined' && Chart.getChart) ? Chart.getChart(cv) : null;
  if (!src) return;
  var mask = document.createElement('div');
  mask.className = 'chart-fs-mask';
  mask.setAttribute('role', 'dialog');
  mask.setAttribute('aria-modal', 'true');
  mask.setAttribute('aria-label', '图表全屏查看');
  var stage = document.createElement('div');
  stage.className = 'chart-fs-stage';
  var fsCanvas = document.createElement('canvas');
  stage.appendChild(fsCanvas);
  var close = document.createElement('button');
  close.type = 'button'; close.className = 'chart-fs-close'; close.title = '关闭'; close.innerHTML = ICONS.close_x;;
  var fsChart = null;
  var locked = false;
  function shut(){
    if (fsChart) fsChart.destroy();
    mask.remove();
    document.removeEventListener('keydown', onKey, true);
    if (locked) { locked = false; unlockBodyScroll(); }
    // 恢复原生下拉刷新状态(下层可能仍是弹窗, report 会继续判为禁用)
    try { if (window._appShellReport) window._appShellReport(); } catch(e) {}
  }
  function onKey(e){ if (e.key === 'Escape') shut(); }
  close.addEventListener('click', shut);
  mask.addEventListener('click', function(e){ if (e.target === mask) shut(); });
  document.addEventListener('keydown', onKey, true);
  mask.appendChild(stage);
  mask.appendChild(close);
  document.body.appendChild(mask);
  // 焦点迁入全屏关闭钮，ESC/点遮罩关闭的既有交互不变
  try { close.focus({ preventScroll: true }); } catch (e) { close.focus(); }
  lockBodyScroll(); locked = true;
  // 主动禁用原生下拉刷新, 不等 500ms 轮询
  try { if (window._appShellPullDisable) window._appShellPullDisable(); } catch(e) {}
  // 用原图的 type/data + options 副本新建；data 深拷贝，避免两实例共享引用导致图例 toggle 互相污染
  var opts = Object.assign({}, src.config.options, { responsive: true, maintainAspectRatio: false });
  var dataCopy;
  try { dataCopy = JSON.parse(JSON.stringify(src.config.data)); } catch(e) { dataCopy = src.config.data; }
  fsChart = new Chart(fsCanvas, { type: src.config.type, data: dataCopy, options: opts });
  // 竖屏旋转态触摸修正：rotate(90deg) 后 Chart 坐标换算按未旋转包围盒取值会轴向互换且越界，
  // 在遮罩捕获阶段拦截真实事件，逆变换出 canvas 本地坐标后合成 MouseEvent 转发
  // （覆写 offsetX/Y：vendor 坐标函数见 offset 非 0 即绕过 getBoundingClientRect 分支）。
  // 只拦 portrait 且 target 为 fsCanvas 的可信事件；横屏、关闭钮/遮罩、合成事件回环一律放行。
  // 只 stopPropagation 不 preventDefault：保留气生 click，图表 onClick（如待办钻取）仍按真实 client 坐标判轻点。
  if (typeof window.MouseEvent === 'function') {
    var fsEventMap = { touchstart: 'mousemove', touchmove: 'mousemove', mousemove: 'mousemove', click: 'click' };
    Object.keys(fsEventMap).forEach(function(type){
      mask.addEventListener(type, function(e){
        if (!e.isTrusted) return;                                                    // 自己 dispatch 的合成事件回环
        if (!(window.matchMedia && window.matchMedia('(orientation: portrait)').matches)) return;  // 横屏原生坐标正确
        if (e.target !== fsCanvas) return;                                           // 关闭钮/遮罩/其他浮层不受影响
        e.stopPropagation();
        var srcPoint = (e.touches && e.touches.length) ? e.touches[0] : e;           // 与 vendor 取 touches[0] 同口径
        var pt = _chartFsLocalPoint(stage, fsCanvas, srcPoint.clientX, srcPoint.clientY);
        var synthType = fsEventMap[type];
        var synth = new MouseEvent(synthType, {
          bubbles: true, cancelable: true, view: window,
          clientX: srcPoint.clientX, clientY: srcPoint.clientY,
          screenX: srcPoint.screenX || 0, screenY: srcPoint.screenY || 0,
          button: e.button || 0,
          buttons: typeof e.buttons === 'number' ? e.buttons : (synthType === 'mousemove' ? 1 : 0),
          ctrlKey: !!e.ctrlKey, altKey: !!e.altKey, shiftKey: !!e.shiftKey, metaKey: !!e.metaKey
        });
        Object.defineProperty(synth, 'offsetX', { configurable: true, get: function(){ return pt.x; } });
        Object.defineProperty(synth, 'offsetY', { configurable: true, get: function(){ return pt.y; } });
        fsCanvas.dispatchEvent(synth);
      }, true);
    });
  }
}
// textarea 自动增高：输入内容超过最小高度时按 scrollHeight 撑开
// 用于长标题/备注编辑，避免固定 2 行导致内容被隐藏
function autoGrowTextarea(el) {
  if (!el || el.__agBound) return;
  el.__agBound = 1;
  var min = 44;
  function fit() {
    if (el.__agDisabled) return;   // 被自定义编辑器接管（固定高度内部滚动）
    el.style.height = min + 'px';
    el.style.height = Math.max(min, el.scrollHeight) + 'px';
  }
  el.style.overflowY = 'hidden';
  el.style.minHeight = min + 'px';
  el.addEventListener('input', fit);
  // 初次调用：编辑已有内容时也能一开始就撑开
  setTimeout(fit, 0);
}
// 按钮点击立即禁用防重：handler 是 async 函数, 完成/失败均恢复; 失败时用 alertModal 提示
// btn 允许传 null（可选按钮不存在时静默跳过）
// 三层防护: (1) btn.disabled 拦截 dom click (2) _busy 标志二次拦截 (3) 视觉上文字变"处理中…"给用户明确反馈
function bindClickBusy(btn, handler) {
  if (!btn) return;
  btn.addEventListener('click', async function(e) {
    if (btn.disabled || btn._busy) return;
    btn._busy = true;
    btn.disabled = true;
    btn.setAttribute('data-busy', '1');
    // 保存原文本, busy 期间改成"处理中…" (仅当按钮内是纯文本, 含 svg/img 的复合按钮跳过替换)
    var originalText = null;
    if (btn.childElementCount === 0 && btn.textContent && btn.textContent.trim()) {
      originalText = btn.textContent;
      btn.textContent = '处理中…';
    }
    try { await handler.call(btn, e); }
    catch (err) { alertModal((err && err.message) || String(err), { ok: false }); }
    finally {
      btn._busy = false;
      btn.disabled = false;
      btn.removeAttribute('data-busy');
      if (originalText != null) btn.textContent = originalText;
    }
  });
}
// 页面加载后自动为所有图表加横屏按钮（canvas 为静态元素，DOM 就绪即存在）
// 左滑返回手势仅在待办相关页面(/todo, /t/:token, /tr/:token, /tc/:token)启用, 其他页面不劫持横向手势
function _isTodoPage() {
  var p = location.pathname;
  return p === '/todo' || p.indexOf('/t/') === 0 || p.indexOf('/tr/') === 0 || p.indexOf('/tc/') === 0;
}
// 顶栏 Logo 右侧时钟: 页面存在 #brandClock 时启动秒级刷新, 无 topbar 的公开页无 element 自动跳过.
// 桌面与手机窄屏均显示"MM-DD HH:mm:ss"实时秒级刷新.
// 时间按后端注入的配置时区 window.__TZ_OFFSET__(app_settings.tz_offset, 默认 8)显示;
// 缺失时(旧页面/未注入)回退浏览器本地时间. tabular-nums 已在 CSS 里保证数字等宽, 秒变化不横向抖动.
function initBrandClock() {
  var el = document.getElementById('brandClock');
  if (!el || el.__ticked) return;
  el.__ticked = 1;
  function pad2(n){ return (n < 10 ? '0' : '') + n; }
  var off = window.__TZ_OFFSET__;
  var useTz = typeof off === 'number' && isFinite(off);
  function tick() {
    var d = new Date();
    if (useTz) {
      // 平移到目标时区后用 UTC getters 读墙钟, 避免再受浏览器/设备本地时区影响
      var t = new Date(d.getTime() + off*3600*1000);
      el.textContent = pad2(t.getUTCMonth()+1) + '-' + pad2(t.getUTCDate()) + ' ' +
                       pad2(t.getUTCHours()) + ':' + pad2(t.getUTCMinutes()) + ':' + pad2(t.getUTCSeconds());
    } else {
      el.textContent = pad2(d.getMonth()+1) + '-' + pad2(d.getDate()) + ' ' +
                       pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    }
  }
  tick();
  // 秒级刷新: 页面 visible 时 1s tick; 隐藏时 setInterval 由浏览器限流, 无需自处理
  setInterval(tick, 1000);
  // 页面从后台切回前台时立即刷新一次, 避免上次留下的秒数看起来"卡了"
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) tick(); });
}
function _initGlobalUX() { initChartFullscreen(); initBrandClock(); if (_isTodoPage()) initGlobalSwipeBack(); }
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', _initGlobalUX);
} else {
  _initGlobalUX();
}

// ============ App 原生壳联动: 下拉刷新(SwipeRefreshLayout)开关 ============
// 待办全屏/弹窗等页面在"内部容器"里滚动(网页 body 不滚), 原生侧只读 WebView.scrollY,
// 会永远以为在顶部而拦截向下拖拽 → 卡片列表/弹窗卡死无法下滑.
// 网页实时上报"是否在顶部": 内部容器滚动、弹窗/菜单打开、键盘弹起时一律关闭原生下拉刷新.
// 仅在原生壳注入了 window.AppShell 时生效, 普通浏览器/微信内为 no-op.
(function initAppShellBridge(){
  var api = null;
  try {
    if (window.AppShell && typeof window.AppShell.setPullRefresh === 'function') api = window.AppShell;
  } catch (e) { return; }
  if (!api) return;
  var _last = '';
  function report() {
    var atTop = (window.scrollY || window.pageYOffset || 0) <= 4;
    if (atTop) {
      // 弹窗/图表全屏/多选面板/投资策略浮层面板打开期间禁用(浮层盖住页面, 下拉只应作用于浮层内部)
      if (document.querySelector('.modal-mask.show, .chart-fs-mask, .mp-menu.show, body.strat-panel-on')) atTop = false;
    }
    if (atTop) {
      // 内部滚动容器不在顶部时禁用(待办全屏主区/弹窗遮罩/长表格/抽屉目录)
      var boxes = document.querySelectorAll('.todo-fs-main, .modal-mask.show, .table-scroll-mobile, .todo-drawer__list');
      for (var i = 0; i < boxes.length; i++) { if (boxes[i].scrollTop > 4) { atTop = false; break; } }
    }
    if (atTop && window.visualViewport && window.innerHeight) {
      // 软键盘弹起(可视高度明显小于布局高度)时禁用, 避免键盘上方区域误触下拉刷新
      if (window.visualViewport.height < window.innerHeight * 0.75) atTop = false;
    }
    var key = atTop ? '1' : '0';
    if (key === _last) return;
    _last = key;
    try { api.setPullRefresh(atTop); } catch (e) {}
  }
  document.addEventListener('scroll', report, true);
  window.addEventListener('resize', report);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', report);
    window.visualViewport.addEventListener('scroll', report);
  }
  setInterval(report, 500); // 兜底: DOM 变动(弹窗开合/重绘)无 scroll 事件时 500ms 内纠正
  // 供长按拖拽等场景:
  //   _appShellReport()      —— 手势结束后立即按当前滚动/弹窗状态重算(不等 500ms 兜底)
  //   _appShellPullDisable() —— 手势期间强制禁用; 必须同步去重状态 _last='0',
  //                             否则手势结束 report 判定"仍在顶部"(key='1' 与旧 _last 相同)会跳过恢复,
  //                             下拉刷新会一直卡在禁用
  window._appShellReport = report;
  window._appShellPullDisable = function() {
    _last = '0';
    try { api.setPullRefresh(false); } catch (e) {}
  };
  // 待办数据变更通知: 待办页 loadTodos 成功收尾时调用, 原生壳防抖后直连刷新桌面小组件
  // (App 内网页增删改不经过小组件动作, 否则只能等 15 分钟周期 Worker); 普通浏览器无此接口 no-op.
  window._appShellTodoChanged = function() {
    try { if (typeof api.todoChanged === 'function') api.todoChanged(); } catch (e) {}
  };
  // 原生壳回前台时调用：仍停在待办页、无弹窗/全屏层且距上次加载超过 30 分钟时静默软刷新，
  // 避免 App 从后台恢复后显示昨天的列表；首次加载未完成(_todoLoadedAt 未定义)时不触发。
  window._appShellResumeTodo = function() {
    if (location.pathname !== '/todo') return;
    if (document.body.classList.contains('todo-fs-on')) return;
    if (document.querySelector('.modal-mask.show, .chart-fs-mask, .mp-menu.show')) return;
    if (!window._todoLoadedAt || Date.now() - window._todoLoadedAt < 30 * 60 * 1000) return;
    loadTodos();
  };
  report();
})();

// ============ 主题切换（浅色/暗色/护眼，账号级同步） ============
// 服务端已按用户偏好把 data-theme 直出在 <html>（首屏无闪白）；这里负责顶栏按钮渲染、
// 点击循环切换与持久化。window.__applyTheme(theme, persist) 同时供 Android 原生壳
//（"我的"页主题项）经 evaluateJavascript 调用。
(function initThemeSwitcher(){
  var THEME_ORDER = ['light', 'dark', 'eye'];
  var SVG_SUN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  var SVG_MOON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  var SVG_EYE = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  var THEME_META = {
    light: { label: '浅色', icon: SVG_SUN },
    dark:  { label: '暗色', icon: SVG_MOON },
    eye:   { label: '护眼', icon: SVG_EYE }
  };
  function currentTheme() {
    var t = document.documentElement.getAttribute('data-theme');
    return THEME_META[t] ? t : 'light';
  }
  function renderToggle() {
    var m = THEME_META[currentTheme()];
    var icon = document.getElementById('themeToggleIcon');
    var label = document.getElementById('themeToggleLabel');
    if (icon) icon.innerHTML = m.icon;
    if (label) label.textContent = m.label;
  }
  // 应用主题: 切 <html data-theme> + 刷新按钮; persist=true 时 PUT 到账号(失败静默, 本地已生效)
  window.__applyTheme = function(theme, persist) {
    if (!THEME_META[theme]) theme = 'light';
    document.documentElement.setAttribute('data-theme', theme);
    renderToggle();
    if (persist) {
      try { api('/api/auth/theme', { method: 'PUT', body: { theme: theme } }).catch(function(){}); } catch(e) {}
    }
  };
  function cycle() {
    var t = currentTheme();
    var next = THEME_ORDER[(THEME_ORDER.indexOf(t) + 1) % THEME_ORDER.length];
    window.__applyTheme(next, true);
  }
  function bind() {
    var btn = document.getElementById('themeToggle');
    if (btn && !btn.__themeBound) {
      btn.__themeBound = 1;
      btn.addEventListener('click', function(e){ e.preventDefault(); cycle(); });
    }
    renderToggle();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();

// ========= 数字/金额格式化 =========
// fmtMoney(v)         => 千分位, 保留原有小数位, 如 100000.12 => "100,000.12"; 100000 => "100,000"
// fmtMoney(v, {frac:2})=> 强制 2 位小数, 100000 => "100,000.00"
// 非数字 / null / '' / NaN => 原样返回或空串
// 全局挂在 window, 供各页 script (COMMON_JS 内的独立函数) 直接用
function fmtMoney(v, opts) {
  opts = opts || {};
  if (v === null || v === undefined || v === '') return '';
  var n = typeof v === 'number' ? v : parseFloat(v);
  if (!isFinite(n)) return v;
  var frac;
  if (opts.frac !== undefined) frac = opts.frac;
  else {
    // 根据源值判断小数位: 整数 0 位, 有小数最多 4 位
    var s = String(v);
    var dot = s.indexOf('.');
    frac = dot >= 0 ? Math.min(4, s.length - dot - 1) : 0;
  }
  var fixed = n.toFixed(frac);
  var parts = fixed.split('.');
  parts[0] = parts[0].replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',');
  return parts.join('.');
}
// 兼容 sign(): 保留 + 号但用千分位;
// 用法: sign(t.profit) => 千分位; sign(t.profit, true) => 带千分位但不强制显示 +（用于百分比场景）
function fmtSign(n, hidePlus) {
  var num = typeof n === 'number' ? n : parseFloat(n);
  if (!isFinite(num)) return String(n);
  var s = fmtMoney(num);
  return (num >= 0 && !hidePlus) ? '+' + s : s;
}
window.fmtMoney = fmtMoney;
window.fmtSign = fmtSign;
// 通用 Markdown 编辑器（通用组件三件套之一，定义放 COMMON_JS 末尾仅因篇幅，性质同 renderMarkdown）：
// 在已存在的 textarea 原地挂载（写/预览分段 + 粗体/斜体/删除线/引用/列表/待办工具条，可选图片/附件上传）。
// 保留原 textarea 的 id 与值，调用方取值链路零改动；opts={upload:async(file)=>attachmentJson, maxMb}，
// 不传 upload 时自动隐藏图片/附件按钮（纯文本 md 场景）；预览统一走 renderMarkdown 消毒。
function mountMarkdownEditor(textarea, opts) {
  opts = opts || {};
  // maxMb:0 = 超管不限制（不能用 || 5，会把 0 吞掉）
  var maxMb = opts.maxMb != null ? opts.maxMb : 5;
  var root = document.createElement('div');
  root.className = 'mde';
  // fs_expand / 收缩两态共用 16px 描边风格
  var ICO_FS_OFF = ICONS.fs_expand;
  var ICO_FS_ON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;"><path d="M4 14v6h6"/><path d="M20 10V4h-6"/><path d="M14 10l7-7"/><path d="M3 21l7-7"/></svg>';
  root.innerHTML =
    '<div class="mde-seg"><button type="button" data-m="write" class="on">' + ic('edit') + '写</button><button type="button" data-m="preview">' + ICONS.eye + '预览</button><button type="button" class="mde-seg-fs" data-a="fullscreen" title="全屏编辑（Esc 退出）">' + ICO_FS_OFF + '</button></div>' +
    '<div class="mde-bar">' +
      '<button type="button" class="mde-btn" data-a="bold" title="加粗 Ctrl+B"><b>B</b></button>' +
      '<button type="button" class="mde-btn" data-a="italic" title="斜体 Ctrl+I"><i>i</i></button>' +
      '<button type="button" class="mde-btn" data-a="strike" title="删除线"><s>S</s></button>' +
      '<span class="mde-sep"></span>' +
      '<button type="button" class="mde-btn" data-a="quote" title="引用">“</button>' +
      '<button type="button" class="mde-btn" data-a="ul" title="无序列表">≡</button>' +
      '<button type="button" class="mde-btn" title="待办项" data-a="task"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg></button>' +
      '<span class="mde-sep mde-sep--upload"></span>' +
      '<button type="button" class="mde-btn" data-a="img" title="上传图片">' +
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.5-3.5L9 20"/></svg></button>' +
      '<button type="button" class="mde-btn" data-a="layout" title="分栏布局（多列/多排，内容任意）">' +
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg></button>' +
      '<button type="button" class="mde-btn" data-a="file" title="添加附件"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.4 11.05-9.2 9.2a5.5 5.5 0 0 1-7.78-7.78l9.2-9.2a3.67 3.67 0 0 1 5.19 5.19l-9.2 9.2a1.83 1.83 0 0 1-2.6-2.6l8.5-8.48"/></svg></button>' +
      '<input type="file" class="mde-file" hidden>' +
    '</div>' +
    '<div class="mde-panes"><div class="mde-write"></div><div class="mde-preview md-body"></div></div>' +
    '<div class="mde-chips"></div>';
  textarea.parentNode.insertBefore(root, textarea.nextSibling);
  var writeWrap = root.querySelector('.mde-write');
  writeWrap.appendChild(textarea);
  textarea.classList.add('mde-text');
  textarea.removeAttribute('data-autogrow');
  textarea.setAttribute('rows', '7');
  // openModal 的 autoGrowTextarea 可能已绑定并写了内联 overflow/height（会压过 CSS 导致框内不能滚）：
  // 禁用其后续撑开，并清掉内联样式，改由 .mde-text 的固定高度 + overflow:auto 接管滚动
  textarea.__agDisabled = 1;
  textarea.style.overflowY = '';
  textarea.style.height = '';
  textarea.style.minHeight = '';
  var pv = root.querySelector('.mde-preview');
  var fileInput = root.querySelector('.mde-file');
  var chips = root.querySelector('.mde-chips');

  function renderPv() {
    pv.innerHTML = renderMarkdown(textarea.value);
    mdTaskToBoxes(pv);
  }
  function setMode(m) {
    root.dataset.mode = m;
    Array.prototype.forEach.call(root.querySelectorAll('.mde-seg button'), function(b){ b.classList.toggle('on', b.dataset.m === m); });
    if (m === 'preview') { textarea.blur(); renderPv(); }
  }
  function wrapLine(pre) {
    var s = textarea.selectionStart, e = textarea.selectionEnd, v = textarea.value, ls = v.lastIndexOf('\\n', s - 1) + 1;
    var next = v.slice(ls, e).split('\\n').map(function(l){ return pre + l; }).join('\\n');
    textarea.value = v.slice(0, ls) + next + v.slice(e);
    textarea.focus(); textarea.selectionStart = ls + pre.length; textarea.selectionEnd = ls + next.length;
    renderPv();
  }
  function wrapSel(pre, post) {
    var s = textarea.selectionStart, e = textarea.selectionEnd, v = textarea.value, sel = v.slice(s, e) || '文字';
    textarea.value = v.slice(0, s) + pre + sel + post + v.slice(e);
    textarea.focus(); textarea.selectionStart = s + pre.length; textarea.selectionEnd = s + pre.length + sel.length;
    renderPv();
  }
  function insert(txt) {
    var s = textarea.selectionStart;
    textarea.value = textarea.value.slice(0, s) + txt + textarea.value.slice(textarea.selectionEnd);
    textarea.focus(); textarea.selectionStart = textarea.selectionEnd = s + txt.length;
    renderPv();
  }
  function addChip(att, uploading) {
    var c = document.createElement('span');
    c.className = 'mde-chip' + (uploading ? ' up' : '');
    c.innerHTML = (att.is_image ? '<img alt="">' : '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex:none;"><path d="m21.4 11.05-9.2 9.2a5.5 5.5 0 0 1-7.78-7.78l9.2-9.2a3.67 3.67 0 0 1 5.19 5.19l-9.2 9.2a1.83 1.83 0 0 1-2.6-2.6l8.5-8.48"/></svg>') +
      '<span class="mde-chip-nm"></span>' +
      (uploading ? '<span class="mde-chip-st">上传中…</span>' : '<span class="mde-chip-ok">✓</span>');
    c.querySelector('.mde-chip-nm').textContent = att.origin_name;
    if (att.is_image && att.url) c.querySelector('img').src = att.url;
    chips.appendChild(c);
    return c;
  }
  function pickAndUpload(accept) {
    fileInput.value = '';
    fileInput.accept = accept;
    fileInput.multiple = false;
    delete fileInput.dataset.pick;
    fileInput.click();
  }
  // 分栏容器 class：2 列为默认 .ly-grid，3/4 列加修饰类
  function layoutGridClass(cols) {
    return 'ly-grid' + (cols > 2 ? ' ly-grid--' + cols : '');
  }
  // 插入空白分栏：cols 个空 cell（1 排，复制 cell 即可加列/排）
  function insertLayoutBlank(cols) {
    var cells = [];
    for (var i = 0; i < cols; i++) {
      cells.push('<div class="ly-cell">\\n\\n内容\\n\\n</div>');
    }
    insert('\\n<div class="' + layoutGridClass(cols) + '">\\n' + cells.join('\\n') + '\\n</div>\\n\\n');
  }
  // 分栏选择弹窗：选列数后，可插空白骨架或选多张图片自动排入
  // 分栏选择小气泡：挂在图标下方的普通 DOM（不走 openModal，否则会关掉编辑器弹窗）
  function openLayoutPop(btn) {
    var exist = document.getElementById('mdeLayoutPop');
    if (exist) { exist.remove(); return; }   // 再点一次图标 = 收起
    var pop = document.createElement('div');
    pop.id = 'mdeLayoutPop';
    pop.className = 'mde-pop';
    pop.innerHTML =
      '<div class="mde-pop__grp" data-kind="blank"><span class="mde-pop__lb">空白分栏</span>' +
        '<button type="button" data-cols="2">2列</button><button type="button" data-cols="3">3列</button><button type="button" data-cols="4">4列</button></div>' +
      '<div class="mde-pop__grp" data-kind="img"><span class="mde-pop__lb">图片排入</span>' +
        '<button type="button" data-cols="2">2列</button><button type="button" data-cols="3">3列</button><button type="button" data-cols="4">4列</button></div>';
    document.body.appendChild(pop);
    var b = btn.getBoundingClientRect();
    var left = Math.max(8, Math.min(b.left, window.innerWidth - pop.offsetWidth - 8));
    pop.style.top = (b.bottom + 6) + 'px';
    pop.style.left = left + 'px';
    function close(){
      pop.remove();
      document.removeEventListener('mousedown', onDocDown, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    }
    // 点气泡/图标外部、滚动、缩放时收起（fixed 定位不跟随滚动）
    function onDocDown(e){
      if (e.target === btn || pop.contains(e.target)) return;
      close();
    }
    document.addEventListener('mousedown', onDocDown, true);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    Array.prototype.forEach.call(pop.querySelectorAll('button'), function(sb){
      sb.addEventListener('click', function(){
        var cols = parseInt(sb.dataset.cols, 10);
        var kind = sb.parentNode.dataset.kind;
        close();
        if (kind === 'img') {
          fileInput.value = '';
          fileInput.accept = 'image/*';
          fileInput.multiple = true;
          fileInput.dataset.pick = 'layout';
          fileInput.dataset.cols = String(cols);
          fileInput.click();
        } else {
          insertLayoutBlank(cols);
        }
      });
    });
  }
  // 统一上传：大小预检 → 上传 chip → 插入 Markdown（工具栏选文件与粘贴图片共用）
  async function uploadOne(file, nameOverride) {
    if (maxMb && file.size > maxMb * 1048576) { alertModal('文件超过 ' + maxMb + 'MB 上限', { ok: false }); return; }
    var originName = nameOverride || file.name || '未命名文件';
    var chip = addChip({ origin_name: originName, is_image: file.type.indexOf('image/') === 0, url: '' }, true);
    try {
      var att = await opts.upload(file);
      chip.classList.remove('up');
      var st = chip.querySelector('.mde-chip-st'); if (st) st.remove();
      var nm = att.origin_name || originName;
      if (att.is_image) {
        var im = chip.querySelector('img'); if (im) im.src = att.url;
        insert('\\n![' + nm + '](' + att.url + ')\\n');
      } else {
        insert('\\n[' + nm + '](' + att.url + ')\\n');
      }
    } catch (e) {
      e = netError(e);
      chip.remove();
      alertModal(e.message || '上传失败', { ok: false });
    }
  }
  // 分栏多图：逐张预检/上传（各带 chip），每张进一个 ly-cell；超出列数自动多排
  async function uploadLayoutImages(files, cols) {
    for (var k = 0; k < files.length; k++) {
      if (maxMb && files[k].size > maxMb * 1048576) { alertModal('文件超过 ' + maxMb + 'MB 上限', { ok: false }); return; }
    }
    var cells = [];
    for (var i = 0; i < files.length; i++) {
      var gchip = addChip({ origin_name: files[i].name || 'image', is_image: true, url: '' }, true);
      try {
        var gatt = await opts.upload(files[i]);
        gchip.classList.remove('up');
        var gst = gchip.querySelector('.mde-chip-st'); if (gst) gst.remove();
        var gim = gchip.querySelector('img'); if (gim) gim.src = gatt.url;
        var nm = esc(gatt.origin_name || ('image' + (i + 1)));
        cells.push('<div class="ly-cell">\\n\\n![' + nm + '](' + gatt.url + ')\\n\\n</div>');
      } catch (e) {
        e = netError(e);
        gchip.remove();
        alertModal(e.message || '上传中断', { ok: false });
        return;
      }
    }
    insert('\\n<div class="' + layoutGridClass(cols) + '">\\n' + cells.join('\\n') + '\\n</div>\\n\\n');
  }
  fileInput.addEventListener('change', async function() {
    if (!opts.upload) return;
    var files = Array.prototype.slice.call(fileInput.files || []);
    var mode = fileInput.dataset.pick;
    var cols = parseInt(fileInput.dataset.cols, 10) || 2;
    fileInput.multiple = false;
    delete fileInput.dataset.pick;
    delete fileInput.dataset.cols;
    if (!files.length) return;
    if (mode === 'layout') {
      var imgs = files.filter(function(f){ return f.type.indexOf('image/') === 0; });
      if (imgs.length) await uploadLayoutImages(imgs, cols);
      return;
    }
    uploadOne(files[0]);
  });
  // 粘贴图片：剪贴板内含图片（截图/右键复制图片）时自动上传并插入
  textarea.addEventListener('paste', function(e){
    if (!opts.upload) return;
    var items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === 'file' && items[i].type.indexOf('image/') === 0) {
        var f = items[i].getAsFile();
        if (!f) continue;
        e.preventDefault();
        var piext = ({'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp'})[f.type] || 'png';
        uploadOne(f, 'pasted-' + Date.now() + '.' + piext);
        break;
      }
    }
  });
  Array.prototype.forEach.call(root.querySelectorAll('.mde-btn'), function(b) {
    b.addEventListener('mousedown', function(e){ e.preventDefault(); });
    b.addEventListener('click', function() {
      var a = b.dataset.a;
      if (a === 'bold') wrapSel('**', '**');
      else if (a === 'italic') wrapSel('_', '_');
      else if (a === 'strike') wrapSel('~~', '~~');
      else if (a === 'quote') wrapLine('> ');
      else if (a === 'ul') wrapLine('- ');
      else if (a === 'task') wrapLine('- [ ] ');
      else if (a === 'img') pickAndUpload('image/*');
      else if (a === 'layout') openLayoutPop(b);
      else if (a === 'file') pickAndUpload('');
    });
  });
  Array.prototype.forEach.call(root.querySelectorAll('.mde-seg button[data-m]'), function(b) {
    b.addEventListener('click', function(){ setMode(b.dataset.m); });
  });
  // 全屏编辑：.mde--fullscreen 固定铺满视口（z-index 高于其所在弹窗，低于全局 loading/图片灯箱）
  var fsBtn = root.querySelector('.mde-seg-fs');
  function setFullscreen(on) {
    root.classList.toggle('mde--fullscreen', on);
    fsBtn.innerHTML = on ? ICO_FS_ON : ICO_FS_OFF;
    fsBtn.title = on ? '退出全屏（Esc）' : '全屏编辑（Esc 退出）';
  }
  if (fsBtn) fsBtn.addEventListener('click', function(){ setFullscreen(!root.classList.contains('mde--fullscreen')); });
  // 全屏态 Esc 只退出编辑器：捕获阶段拦截，避免连带关闭底层弹窗
  window.addEventListener('keydown', function(e){
    if (e.key !== 'Escape' || !root.classList.contains('mde--fullscreen')) return;
    // 图片灯箱打开时让灯箱先处理 Esc
    if (document.querySelector('.img-lightbox.show')) return;
    e.preventDefault(); e.stopPropagation();
    setFullscreen(false);
  }, true);
  textarea.addEventListener('input', renderPv);
  textarea.addEventListener('keydown', function(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); wrapSel('**', '**'); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') { e.preventDefault(); wrapSel('_', '_'); }
  });
  // 未传 upload（纯文本 md 场景）：隐藏图片/文件按钮与其前置分隔线，避免点了无反应
  if (!opts.upload) {
    Array.prototype.forEach.call(
      root.querySelectorAll('.mde-btn[data-a="img"], .mde-btn[data-a="file"], .mde-sep--upload'),
      function(el){ el.style.display = 'none'; }
    );
  }
  root.dataset.mode = 'write';
  renderPv();
  return { getValue: function(){ return textarea.value; } };
}
// ============ 通用 Markdown 只读全屏查看器（任意 md 正文复用；图片点击仍走灯箱） ============
// opts.actionsHtml: 顶栏自定义操作按钮（如 编辑/删除），调用方拿到返回的 mask 后自行 querySelector 绑事件；
// opts.onClose: 关闭回调。返回 mask（mask.closeViewer() 可由自定义按钮代码主动关闭）。
function openMarkdownViewer(title, md, opts) {
  opts = opts || {};
  var ICO_FS_OFF = ICONS.fs_expand;
  var ICO_FS_ON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14v6h6"/><path d="M20 10V4h-6"/><path d="M14 10l7-7"/><path d="M3 21l7-7"/></svg>';
  var mask = document.createElement('div');
  mask.className = 'md-fs-mask';
  mask.setAttribute('role', 'dialog');
  mask.setAttribute('aria-modal', 'true');
  mask.setAttribute('aria-labelledby', 'mdFsTitle');
  mask.innerHTML =
    '<div class="md-fs-box">' +
      '<div class="md-fs-head"><span class="md-fs-title" id="mdFsTitle"></span>' +
        '<span class="md-fs-actions"></span>' +
        '<button type="button" class="md-fs-max" title="全屏（Esc 退出）">' + ICO_FS_OFF + '</button>' +
        '<button type="button" class="md-fs-close" title="关闭">&times;</button>' +
      '</div>' +
      '<div class="md-fs-body md-body"></div>' +
    '</div>';
  mask.querySelector('.md-fs-title').textContent = title || '';
  if (opts.actionsHtml) mask.querySelector('.md-fs-actions').innerHTML = opts.actionsHtml;
  var bodyEl = mask.querySelector('.md-fs-body');
  bodyEl.innerHTML = renderMarkdown(md || '');
  mdTaskToBoxes(bodyEl);
  var locked = false;
  function shut() {
    if (!mask.parentNode) return;
    mask.remove();
    document.removeEventListener('keydown', onKey, true);
    if (locked) { locked = false; unlockBodyScroll(); }
    if (typeof opts.onClose === 'function') opts.onClose();
  }
  var maxBtn = mask.querySelector('.md-fs-max');
  function setMaximized(on) {
    mask.classList.toggle('md-fs--full', on);
    maxBtn.innerHTML = on ? ICO_FS_ON : ICO_FS_OFF;
    maxBtn.title = on ? '退出全屏（Esc）' : '全屏（Esc 退出）';
  }
  maxBtn.addEventListener('click', function(){ setMaximized(!mask.classList.contains('md-fs--full')); });
  function onKey(e) {
    if (e.key !== 'Escape') return;
    // 图片灯箱打开时 Esc 先关灯箱（灯箱 z-index 更高），不连带关闭查看器
    if (document.querySelector('.img-lightbox.show')) return;
    e.preventDefault();
    // 全屏态 Esc 先退全屏，窗口态 Esc 才关闭
    if (mask.classList.contains('md-fs--full')) { setMaximized(false); return; }
    shut();
  }
  mask.closeViewer = shut;
  mask.querySelector('.md-fs-close').addEventListener('click', shut);
  // 点遮罩空白（非内容/按钮）关闭；正文内滚动与图片点击不受影响
  mask.addEventListener('click', function(e){ if (e.target === mask) shut(); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(mask);
  // 焦点迁入查看器关闭钮，Esc/点击遮罩的既有交互不变
  try { mask.querySelector('.md-fs-close').focus({ preventScroll: true }); } catch (e) { mask.querySelector('.md-fs-close').focus(); }
  lockBodyScroll(); locked = true;
  return mask;
}
// ============ 全站公告（超管在系统设置发布；登录后页面弹窗强制阅读） ============
// 每次整页加载静默拉取一次: 直接 fetch(不走 api(), 避免触发全局 loading 遮罩);
// 401(未登录/免密公开页)或任何异常都静默不提示。已读状态按账号存服务端 KV
// (annread:<uid> = 最新确认的 updated_at 版本号), 接口返回 read=true 即不弹, 天然跨设备/浏览器同步;
// 超管更新公告(版本号变化)后 read 变 false 自动重新弹。
// 弹窗为独立遮罩(仿 alertModal): 无关闭叉、点空白/ESC 不关闭, 只有确认一条出路;
// 点「我知道了」POST 已读, 服务端成功后才关弹窗, 失败保留弹窗可重试(否则该账号会永远卡在未确认状态)。
(function(){
  function show(content){
    var mask = document.createElement('div');
    mask.className = 'modal-mask show announce-modal';
    mask.setAttribute('role', 'dialog');
    mask.setAttribute('aria-modal', 'true');
    mask.setAttribute('aria-label', '站点公告');
    mask.innerHTML = '<div class="modal-box">' +
      '<div class="modal-head"><span>' + ICONS.megaphone + '站点公告</span></div>' +
      '<div class="modal-body">' +
        '<div class="announce-md md-body">' + renderMarkdown(content) + '</div>' +
        '<p class="announce-err" style="display:none;margin:10px 0 0;color:var(--danger);font-size:13px;">确认失败，请检查网络后重试。</p>' +
        '<div style="text-align:right;margin-top:18px;"><button type="button" class="btn annOk">我知道了</button></div>' +
      '</div></div>';
    document.body.appendChild(mask);
    lockBodyScroll();
    try { if (window._appShellPullDisable) window._appShellPullDisable(); } catch (e) {}
    var btn = mask.querySelector('.annOk');
    var err = mask.querySelector('.announce-err');
    // 强制阅读弹窗：焦点落唯一动作钮，ESC/点遮罩均不关闭（维持原口径）
    try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); }
    btn.addEventListener('click', function(){
      if (btn.disabled) return;
      btn.disabled = true;
      err.style.display = 'none';
      var oldText = btn.textContent;
      btn.textContent = '提交中…';
      // 版本以服务端当前公告为准, 无需前端传 version
      fetch('/api/announcement/read', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }
      }).then(function(r){
        if (!r.ok) throw new Error('HTTP ' + r.status);
        mask.remove();
        unlockBodyScroll();
        try { if (window._appShellReport) window._appShellReport(); } catch (e) {}
      }).catch(function(){
        btn.disabled = false;
        btn.textContent = oldText;
        err.style.display = 'block';
      });
    });
  }
  function boot(){
    fetch('/api/announcement', { credentials: 'same-origin' })
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(d){
        if (!d || !d.success || !d.content || !d.updated_at || d.read) return;
        show(d.content);
      })
      .catch(function(){ /* 静默: 公告拉取失败不打扰用户 */ });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

// ============ 全模块手机端渐进式披露（仅 <=640px 生效，PC 端完全保持原样） ============
(function initMobileProgressiveDisclosure(){
  function isMob(){ return window.innerWidth <= 640; }

  // 1. 顶栏次级按钮收口为 ⋯ 菜单（代理点击原按钮，保留原 id 与状态文案）
  function setupTopbarMore(actionsSel, hideIds){
    var box = document.querySelector(actionsSel);
    if (!box || box.querySelector('.pd-more-wrap')) return;
    var targets = [];
    hideIds.forEach(function(id){
      var el = document.getElementById(id);
      if (el && box.contains(el)) { el.classList.add('pd-m-hide'); targets.push(el); }
    });
    if (!targets.length) return;
    var wrap = document.createElement('div');
    wrap.className = 'pd-more-wrap';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn sm gray pd-more-btn';
    btn.setAttribute('aria-label', '更多操作');
    btn.textContent = '⋯';
    var pop = document.createElement('div');
    pop.className = 'pd-pop';
    wrap.appendChild(btn);
    wrap.appendChild(pop);
    box.appendChild(wrap);
    btn.addEventListener('click', function(e){
      e.stopPropagation();
      var open = !pop.classList.contains('show');
      document.querySelectorAll('.pd-pop.show').forEach(function(p){ p.classList.remove('show'); });
      if (!open) return;
      pop.innerHTML = '';
      targets.forEach(function(t){
        if (t.style.display === 'none') return;
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'pd-pop__item';
        item.textContent = (t.textContent || '').trim() || t.getAttribute('title') || '操作';
        item.addEventListener('click', function(){
          pop.classList.remove('show');
          t.click();
        });
        pop.appendChild(item);
      });
      pop.classList.add('show');
    });
  }

  // 2. 长列表手机端默认显示前 5 条，支持展开全部
  function setupListCollapse(listId, limit){
    var list = document.getElementById(listId);
    if (!list) return null;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pd-expand-row';
    btn.style.display = 'none';
    var expanded = false;
    function sync(){
      var items = Array.prototype.slice.call(list.children);
      var showBtn = isMob() && items.length > limit;
      items.forEach(function(el, idx){
        el.classList.toggle('pd-m-row-extra', showBtn && !expanded && idx >= limit);
      });
      if (!showBtn) { btn.style.display = 'none'; return; }
      btn.style.display = '';
      btn.textContent = expanded ? '收起记录 ▲' : ('展开全部 (' + items.length + ' 条) ▾');
    }
    btn.addEventListener('click', function(){ expanded = !expanded; sync(); });
    list.parentNode.insertBefore(btn, list.nextSibling);
    new MutationObserver(sync).observe(list, { childList: true });
    window.addEventListener('resize', sync);
    sync();
    return btn;
  }

  // 3. 手机端「图表 / 明细」左右 Tab：筛选行固定放在 Tab 下方，切页不消失；
  //    tools 中的既有节点仅在手机端临时移入公共工具区，PC 恢复原父节点与位置，事件/值不重建。
  function setupViewTabs(cfg){
    var anchor = cfg.anchor;
    if (!anchor || !cfg.panes || cfg.panes.some(function(p){ return !p; })) return;
    var bar = document.createElement('div');
    bar.className = 'pd-view-bar' + (cfg.name ? ' pd-view-bar--' + cfg.name : '');
    var seg = document.createElement('div');
    seg.className = 'pd-seg pd-view-tabs';
    seg.innerHTML = '<button type="button" class="on" data-p="0">' + esc(cfg.labels[0]) + '</button>' +
      '<button type="button" data-p="1">' + esc(cfg.labels[1]) + '</button>';
    var toolsBox = document.createElement('div');
    toolsBox.className = 'pd-view-tools';
    bar.appendChild(seg);
    bar.appendChild(toolsBox);
    anchor.parentNode.insertBefore(bar, anchor);

    var tools = (cfg.tools || []).filter(Boolean);
    var originals = tools.map(function(el){
      return { el: el, parent: el.parentNode, next: el.nextSibling };
    });
    var cur = 0;
    var titleEl = cfg.titleEl || null;
    var title = titleEl ? titleEl.textContent : '';
    var heads = cfg.heads || (titleEl ? [titleEl.parentNode] : []);
    var mobileHide = cfg.mobileHide || [];

    function moveTools(mobile){
      if (mobile) {
        tools.forEach(function(el){ if (el.parentNode !== toolsBox) toolsBox.appendChild(el); });
      } else {
        originals.forEach(function(o){
          if (o.el.parentNode === o.parent) return;
          var ref = (o.next && o.next.parentNode === o.parent) ? o.next : null;
          o.parent.insertBefore(o.el, ref);
        });
      }
    }
    function apply(){
      var mob = isMob();
      moveTools(mob);
      cfg.panes.forEach(function(p, i){
        p.classList.toggle('pd-view-hidden', mob && i !== cur);
      });
      if (titleEl) titleEl.textContent = mob ? cfg.labels[cur] : title;
      heads.forEach(function(h){ h.classList.toggle('pd-view-head-hidden', mob); });
      mobileHide.forEach(function(el){ if (el) el.classList.toggle('pd-view-head-hidden', mob); });
    }
    seg.addEventListener('click', function(e){
      var b = e.target.closest && e.target.closest('button[data-p]');
      if (!b) return;
      cur = Number(b.getAttribute('data-p')) || 0;
      seg.querySelectorAll('button').forEach(function(x, i){ x.classList.toggle('on', i === cur); });
      apply();
      var mob = isMob();
      setTimeout(function(){
        window.dispatchEvent(new Event('resize'));
        if (window.Chart && typeof Chart.getChart === 'function') {
          cfg.panes.forEach(function(p, i){
            if (mob && i !== cur) return;
            p.querySelectorAll('canvas').forEach(function(c){
              try {
                var inst = Chart.getChart(c);
                if (inst && typeof inst.resize === 'function') inst.resize();
              } catch(_) {}
            });
          });
        }
        if (typeof cfg.onChange === 'function') cfg.onChange(cur);
      }, 60);
    });
    window.addEventListener('resize', apply);
    apply();
  }

  // 4. 手机端低频分析卡整行折叠：品牌图标摘要行（与推送卡同语言），PC 端摘要行隐藏、内容常显。
  //    隐藏容器内初始化的 canvas 尺寸为 0，展开后对卡内 Chart 实例统一 resize 兜底。
  function setupMobileCollapse(sel, title, iconSvg, summaryId){
    var card = document.querySelector(sel);
    if (!card) return;
    card.classList.add('as-collapse-card', 'pd-m-collapsed');
    var bar = document.createElement('button');
    bar.type = 'button';
    bar.className = 'as-collapse-bar';
    bar.innerHTML =
      '<span class="as-collapse-bar__ic">' + iconSvg + '</span>' +
      '<span class="as-collapse-bar__title">' + esc(title) + '</span>' +
      (summaryId ? '<span class="as-collapse-bar__meta" id="' + summaryId + '"></span>' : '') +
      ICONS.chevron.replace('<svg ', '<svg class="as-collapse-bar__chev" ');
    bar.addEventListener('click', function(e){
      e.stopPropagation();
      var collapsed = card.classList.toggle('pd-m-collapsed');
      if (!collapsed && window.Chart) {
        setTimeout(function(){
          card.querySelectorAll('canvas').forEach(function(c){
            try {
              var inst = Chart.getChart(c);
              if (inst && typeof inst.resize === 'function') inst.resize();
            } catch(_) {}
          });
          window.dispatchEvent(new Event('resize'));
        }, 60);
      }
    });
    card.insertBefore(bar, card.firstChild);
  }

  function boot(){
    document.addEventListener('click', function(){
      document.querySelectorAll('.pd-pop.show').forEach(function(p){ p.classList.remove('show'); });
    });

    // 待办：顶栏收口 + 筛选条收口 + 图表折叠
    setupTopbarMore('.todo-topbar__actions', ['viewToggle', 'tListBtn', 'displayOpts']);
    var tFilter = document.getElementById('todoFilter');
    if (tFilter && !tFilter.querySelector('.pd-filter-more')) {
      var keep = { all: 1, planned: 1, cur: 1, done: 1 };
      var hasExtraActive = false;
      Array.prototype.slice.call(tFilter.querySelectorAll('button[data-filter]')).forEach(function(b){
        if (!keep[b.getAttribute('data-filter')]) {
          b.classList.add('pd-m-filter-extra');
          if (b.classList.contains('active')) hasExtraActive = true;
        }
      });
      if (hasExtraActive) tFilter.classList.add('pd-filter-open');
      var fMore = document.createElement('button');
      fMore.type = 'button';
      fMore.className = 'pd-toggle-btn pd-filter-more';
      fMore.textContent = hasExtraActive ? '收起 ▴' : '更多筛选 ▾';
      fMore.addEventListener('click', function(){
        var on = tFilter.classList.toggle('pd-filter-open');
        fMore.textContent = on ? '收起 ▴' : '更多筛选 ▾';
      });
      tFilter.appendChild(fMore);
    }
    var tChartCard = document.querySelector('.todo-chart-card');
    if (tChartCard) {
      tChartCard.classList.add('pd-m-collapsed');
      var tHead = tChartCard.querySelector('.todo-chart-title');
      if (tHead) {
        var cBtn = document.createElement('button');
        cBtn.type = 'button';
        cBtn.className = 'pd-toggle-btn';
        cBtn.style.marginLeft = 'auto';
        cBtn.textContent = '展开图表 ▾';
        cBtn.addEventListener('click', function(){
          var col = tChartCard.classList.toggle('pd-m-collapsed');
          cBtn.textContent = col ? '展开图表 ▾' : '收起图表 ▴';
          if (!col) setTimeout(function(){ window.dispatchEvent(new Event('resize')); }, 30);
        });
        tHead.appendChild(cBtn);
      }
    }

    // 基金：顶栏收口 + 分布环图折叠 + 每日明细前 5 条收起
    setupTopbarMore('.fund-topbar__actions', ['stratTopBtn']);
    var fDonut = document.querySelector('.fund-hero__donut');
    if (fDonut) {
      fDonut.classList.add('pd-m-collapsed');
      var fToggle = document.createElement('button');
      fToggle.type = 'button';
      fToggle.className = 'pd-toggle-btn';
      fToggle.style.width = '100%';
      fToggle.textContent = '查看资金分布占比 ▾';
      fToggle.addEventListener('click', function(e){
        e.stopPropagation();
        var col = fDonut.classList.toggle('pd-m-collapsed');
        fToggle.textContent = col ? '查看资金分布占比 ▾' : '收起资金分布占比 ▴';
        if (!col) {
          setTimeout(function(){
            window.dispatchEvent(new Event('resize'));
            if (window.chart && typeof window.chart.resize === 'function') {
              try { window.chart.resize(); } catch(_) {}
            }
            var dc = document.getElementById('fundChart');
            if (dc && window.Chart && typeof Chart.getChart === 'function') {
              var inst = Chart.getChart(dc);
              if (inst && typeof inst.resize === 'function') inst.resize();
            }
          }, 80);
        }
      });
      fDonut.insertBefore(fToggle, fDonut.firstChild);
    }
    var fCollapseBtn = setupListCollapse('profitDayList', 5);

    // 基金：手机端「收益曲线 / 每日明细」Tab，时间区间固定在 Tab 下方
    var fMainCard = document.querySelector('.fund-main > .card');
    var fChartPane = document.getElementById('profitChartWrap');
    var fEmpty = document.getElementById('profitEmpty');
    var fInsight = document.getElementById('profitInsight');
    var fLegend = document.getElementById('profitLegend');
    var fDayList = document.getElementById('profitDayList');
    var fSubhead = fMainCard && fMainCard.querySelector('.fund-subhead');
    if (fMainCard && fChartPane && fDayList && fSubhead) {
      var fCurvePane = document.createElement('div');
      fCurvePane.className = 'pd-pane-fund-chart';
      [fEmpty, fLegend, fChartPane, fInsight].forEach(function(el){
        if (el) fCurvePane.appendChild(el);
      });
      var fListPane = document.createElement('div');
      fListPane.className = 'pd-pane-fund-list';
      fListPane.appendChild(fSubhead);
      fListPane.appendChild(fDayList);
      if (fCollapseBtn) fListPane.appendChild(fCollapseBtn);
      fMainCard.appendChild(fCurvePane);
      fMainCard.appendChild(fListPane);
      var fHead = fMainCard.querySelector('.fund-card-head');
      var fRange = document.getElementById('fRangePills');
      setupViewTabs({
        anchor: fMainCard,
        name: 'fund',
        labels: ['收益曲线', '每日明细'],
        titleEl: fHead && fHead.querySelector('h2'),
        panes: [fCurvePane, fListPane],
        tools: [fRange],
        heads: [fHead],
        mobileHide: [fSubhead]
      });
    }

    // 体重：手机端「变化曲线 / 最近记录」Tab，时间区间与自定义日期固定在 Tab 下方
    var wChartCard = document.querySelector('.weight-chart-card');
    var wChartWrap = wChartCard && wChartCard.querySelector('.weight-chart-wrap');
    var wInsight = document.getElementById('wInsight');
    var wHistCard = document.querySelector('.weight-hist-card');
    var wRecList = document.getElementById('recList');
    var wRecCount = document.getElementById('recCountHint');
    if (wChartCard && wChartWrap && wHistCard && wRecList) {
      var wCurvePane = document.createElement('div');
      wCurvePane.className = 'pd-pane-weight-chart';
      wCurvePane.appendChild(wChartWrap);
      if (wInsight) wCurvePane.appendChild(wInsight);
      wChartCard.appendChild(wCurvePane);
      var wListPane = document.createElement('div');
      wListPane.className = 'pd-pane-weight-list';
      wHistCard.parentNode.insertBefore(wListPane, wHistCard);
      wListPane.appendChild(wHistCard);
      setupListCollapse('recList', 5);
      var wHead = wChartCard.querySelector('.weight-card-head');
      var wTools = document.getElementById('weightChartTools');
      var wCustomDates = document.getElementById('wCustomDates');
      setupViewTabs({
        anchor: wChartCard,
        name: 'weight',
        labels: ['变化曲线', '最近记录'],
        titleEl: wHead && wHead.querySelector('h2'),
        panes: [wChartCard, wListPane],
        tools: [wTools, wCustomDates]
      });
    }

    // 资产：双图表手机端切换；年度目标保持完整展示，不再增加一层折叠
    var consumeCard = document.querySelector('.as-chart-card');
    var netCanvas = document.getElementById('netChart');
    var netCard = netCanvas && netCanvas.closest('.card');
    if (consumeCard && netCard && consumeCard.parentNode === netCard.parentNode) {
      var aHead = consumeCard.querySelector('.as-card-head');
      var aTools = document.getElementById('afRangePills');
      var aCustom = document.getElementById('afCustomBtn');
      var aCustomBox = document.getElementById('afCustomMonths');
      setupViewTabs({
        anchor: consumeCard,
        name: 'asset',
        labels: ['每月变化', '净资产趋势'],
        titleEl: aHead && aHead.querySelector('h2'),
        heads: [aHead, netCard.querySelector('.as-card-head')],
        panes: [consumeCard, netCard],
        tools: [aHead && aHead.querySelector('.as-head-tools'), aCustomBox]
      });
    }

    // 资产：三张低频分析/明细表手机端默认折叠为精致摘要行（PC 端摘要行隐藏、内容常显）
    // 手机端把环图并入类型卡，避免两个入口重复表达同一份类型金额
    var asTypeCard = document.querySelector('.as-type-card');
    var asCompCard = document.querySelector('.as-composition-card');
    var asCompParent = asCompCard && asCompCard.parentNode;
    function placeAssetComposition(){
      if (!asTypeCard || !asCompCard || !asCompParent) return;
      if (isMob()) {
        if (asCompCard.parentNode !== asTypeCard) asTypeCard.appendChild(asCompCard);
      } else if (asCompCard.parentNode !== asCompParent) {
        asCompParent.appendChild(asCompCard);
      }
    }
    placeAssetComposition();
    window.addEventListener('resize', placeAssetComposition);
    setupMobileCollapse('.as-type-card', '钱都放在哪',
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/></svg>');
    setupMobileCollapse('.as-records-card', '月度明细',
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>', 'asRecordsSummary');
    // 资产：年度目标手机端默认折叠（圆环常显，右侧目标/还差按需展开）；折叠 CSS 仅在手机 MQ，PC 不受影响
    var asGoal = document.querySelector('.as-goal');
    if (asGoal) {
      asGoal.classList.add('pd-m-collapsed');
      var gEdit = document.getElementById('goalEdit');
      var gBtn = document.createElement('button');
      gBtn.type = 'button';
      gBtn.className = 'pd-toggle-btn';
      gBtn.textContent = '目标详情 ▾';
      gBtn.addEventListener('click', function(e){
        e.stopPropagation();
        var col = asGoal.classList.toggle('pd-m-collapsed');
        gBtn.textContent = col ? '目标详情 ▾' : '收起详情 ▴';
      });
      if (gEdit && gEdit.parentNode && gEdit.parentNode.parentNode) {
        var gHead = gEdit.parentNode;
        gHead.parentNode.insertBefore(gBtn, gHead.nextSibling);
      }
    }
    if (fullReport && fullReport.byTypeTotal) renderTypeTotal(fullReport.byTypeTotal);
    var recordsSummaryNow = document.getElementById('asRecordsSummary');
    if (recordsSummaryNow && fullRecords && fullRecords.length) recordsSummaryNow.textContent = fullRecords.length + ' 笔';

    // 定时任务 & 通知渠道：顶栏批量按钮收口
    setupTopbarMore('.mon-topbar__actions', ['runNow', 'chEnableAll', 'chDisableAll']);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

// ============ 公共金额脱敏 MoneyMask（按画面模块独立开关） ============
// 接入：静态金额加 class .js-money-mask 即自动接管；动态赋值用 MoneyMask.setText(el, 文本)。
// 模块边界由最近的 [data-mask-scope] 祖先决定：点模块内任一挂载点只切该模块，模块间互不影响。
// 初始显隐跟随容器 data-mask-default（账号偏好，服务端直出）；页面内手动切换只存内存，刷新后回账号默认。
(function () {
  var CLS = 'js-money-mask';
  var SCOPE_ATTR = 'data-mask-scope';
  var DEFAULT_SCOPE = '_default';
  // 只记录用户在本页「手动覆盖」过的模块；未覆盖的模块跟随容器 data-mask-default 账号偏好
  var state = Object.create(null);
  // 脱敏占位：闭合眼（眼睑弧 + 睫毛，无禁止斜杠，比 eye-off 柔和），em 尺寸随字号、灰色由 CSS 控制
  var ICO_OFF = '<svg class="money-mask-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-.722-3.25"/><path d="M2 8a10.645 10.645 0 0 0 20 0"/><path d="m20 15-1.726-2.05"/><path d="m4 15 1.726-2.05"/><path d="m9 18 .722-3.25"/></svg>';
  function scopeOf(el) {
    var holder = el && el.closest ? el.closest('[' + SCOPE_ATTR + ']') : null;
    return holder ? holder.getAttribute(SCOPE_ATTR) : DEFAULT_SCOPE;
  }
  function scopeHolder(scope) {
    return document.querySelector('[' + SCOPE_ATTR + '="' + scope + '"]');
  }
  // 账号偏好决定的初始态：容器 data-mask-default="shown" 才默认显示；无容器的孤立节点兜底隐藏
  function scopeDefault(scope) {
    var holder = scopeHolder(scope);
    return !!(holder && holder.getAttribute('data-mask-default') === 'shown');
  }
  // 本页手动切换过 → 跟随内存覆盖；否则跟随账号默认偏好
  function scopeVisible(scope) {
    return (scope in state) ? state[scope] : scopeDefault(scope);
  }
  function render(el) {
    if (!el) return;
    var real = el.getAttribute('data-money');
    if (real == null) real = el.textContent;
    if (scopeVisible(scopeOf(el))) {
      el.textContent = real;
      el.classList.remove('is-masked');
      el.setAttribute('title', '隐藏金额');
      el.setAttribute('aria-label', '隐藏金额');
    } else {
      el.innerHTML = ICO_OFF;
      el.classList.add('is-masked');
      el.setAttribute('title', '显示金额');
      el.setAttribute('aria-label', '显示金额');
    }
  }
  function refreshScope(scope) {
    var nodes = document.querySelectorAll('.' + CLS);
    for (var i = 0; i < nodes.length; i++) if (scopeOf(nodes[i]) === scope) render(nodes[i]);
  }
  // 自动挂载：初始文本存入 data-money，再按所属模块当前状态渲染
  function autoMount() {
    var nodes = document.querySelectorAll('.' + CLS);
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.getAttribute('data-money') == null) el.setAttribute('data-money', el.textContent.trim());
      render(el);
    }
  }
  // 模块级点击委托：点挂载点只切换其所属模块，动态重建的元素同样生效
  document.addEventListener('click', function (e) {
    var t = e.target;
    var el = t && t.closest ? t.closest('.' + CLS) : null;
    if (!el) return;
    var scope = scopeOf(el);
    state[scope] = !scopeVisible(scope);
    refreshScope(scope);
  });
  window.MoneyMask = {
    // 查询某挂载点所属模块当前是否显示
    isVisible: function (el) { return el ? scopeVisible(scopeOf(el)) : false; },
    // 动态金额赋值：写 data-money 并按所属模块状态渲染，重渲染不丢该模块显/隐状态
    setText: function (el, text) {
      if (!el) return;
      el.setAttribute('data-money', text == null ? '' : String(text));
      render(el);
    },
    mount: autoMount,
    refresh: function (scope) { if (scope) refreshScope(scope); else autoMount(); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoMount);
  else autoMount();
})();
`;

// 登录页 JS
const LOGIN_JS = `
var loginForm = document.getElementById('loginForm');
var regForm = document.getElementById('regForm');
var msg = document.getElementById('msg');
var authModeTitle = document.getElementById('authModeTitle');
var authModeHint = document.getElementById('authModeHint');
// 登录回跳：?next=/weight?wlink=... 等受保护页被拦下时带来；仅放行同站相对路径，防开放重定向
function loginNext() {
  var n = '';
  try { n = new URLSearchParams(location.search).get('next') || ''; } catch(e) {}
  if (/^\\/[a-zA-Z0-9/?=&_.:%-]*$/.test(n) && n.slice(0, 2) !== '//') return n;
  return '';
}
// 登录提交：表单底部唯一实心主按钮
async function doLogin() {
  clearMsg();
  try {
    var r = await api('/api/auth/login', { method: 'POST', body: {
      username: document.getElementById('lu').value,
      password: document.getElementById('lp').value
    }});
    var nxt = loginNext();
    navTo(nxt || homePath(r.user && r.user.default_home));
  } catch (err) { showMsg(msg, err.message, false); }
}
loginForm.addEventListener('submit', function(e) { e.preventDefault(); doLogin(); });
// 清空共用提示条（登录/注册两个表单共用 #msg，切 tab 或重新提交时清掉旧错误）
function clearMsg(){ msg.textContent = ''; msg.className = 'msg'; }
// 登录/注册切换：单主按钮模式，由底部文字链接触发，面板标题与提示同步切换
function switchToLogin(clear) {
  loginForm.style.display = 'block'; regForm.style.display = 'none';
  authModeTitle.textContent = '欢迎回来';
  authModeHint.textContent = '登录后继续管理你的生活清单';
  if (clear) clearMsg();
}
function switchToReg() {
  regForm.style.display = 'block'; loginForm.style.display = 'none';
  authModeTitle.textContent = '创建你的账号';
  authModeHint.textContent = '注册人数可能受管理员上限限制';
  clearMsg();
}
document.getElementById('goReg').addEventListener('click', function(e) { e.preventDefault(); switchToReg(); });
document.getElementById('goLogin').addEventListener('click', function(e) { e.preventDefault(); switchToLogin(true); });
// 密码显隐：眼睛按钮切换 input type，aria-pressed/aria-label 同步给读屏
function bindEye(btnId) {
  var btn = document.getElementById(btnId);
  if (!btn) return;
  btn.addEventListener('click', function() {
    var input = btn.parentNode.querySelector('input');
    var show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    btn.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
  });
}
bindEye('eyeLogin');
bindEye('eyeReg');
// 窄屏：日报样卡默认折叠为摘要条；宽屏保持 details 自带 open 展开。JS 失效时降级为全显
if (window.matchMedia && window.matchMedia('(max-width: 860px)').matches) {
  var authReport = document.querySelector('.auth-report-wrap');
  if (authReport) authReport.removeAttribute('open');
}
// 注册邮箱（选填）：非空才显示验证码行
var regEmail = document.getElementById('rem');
var regCodeBox = document.getElementById('regCodeBox');
regEmail.addEventListener('input', function(){
  regCodeBox.style.display = regEmail.value.trim() ? 'block' : 'none';
});
window.bindEmailCodeBtn(document.getElementById('regSendCode'), {
  purpose: 'register',
  email: function(){ return regEmail.value; },
  msg: function(t, ok){ showMsg(msg, t, ok); }
});
regForm.addEventListener('submit', async function(e) {
  e.preventDefault();
  clearMsg();
  var pwd = document.getElementById('rp').value;
  if (pwd !== document.getElementById('rp2').value) { showMsg(msg, '两次输入的新密码不一致', false); return; }
  var body = {
    username: document.getElementById('ru').value,
    nickname: document.getElementById('rn').value || undefined,
    password: pwd
  };
  var emailVal = regEmail.value.trim();
  if (emailVal) {
    body.email = emailVal;
    body.emailCode = document.getElementById('rec').value.trim();
  }
  try {
    await api('/api/auth/register', { method: 'POST', body: body });
    showMsg(msg, '注册成功，请登录', true);
    switchToLogin(false);
  } catch (err) {
    showMsg(msg, err.message, false);
    // 竞态兜底：加载页时未满员、提交时已满员 → 重新拉取状态并关闭注册入口
    if (err.message && err.message.indexOf('注册人数已满') !== -1) applyRegLimit();
  }
});
// 注册人数上限：查询公开状态，满员则隐藏注册 tab 并展示超管配置的 markdown 提示词
async function applyRegLimit() {
  try {
    var st = await api('/api/auth/register-status');
    if (st && st.limited) {
      var goRegEl = document.getElementById('goReg');
      if (goRegEl) goRegEl.style.display = 'none';
      if (regForm.style.display !== 'none') switchToLogin(false);
      var box = document.getElementById('regLimitMsg');
      if (box) { box.innerHTML = renderMd(st.msg || '注册人数已满'); box.style.display = 'block'; }
    }
  } catch (e) {}
}
applyRegLimit();
// 从改密页跳回：提示用新密码登录
try {
  if (new URLSearchParams(location.search).get('changed') === '1') {
    showMsg(msg, '密码已修改，请用新密码登录', true);
  }
} catch (e) {}
// 免注册界面与日报效果预览
var lgPreviewBtn = document.getElementById('lgPreviewBtn');
if (lgPreviewBtn) {
  bindModal();
  lgPreviewBtn.addEventListener('click', function(e) {
    e.preventDefault();
    openModal('生活清单 · 界面与日报预览',
      '<div style="display:flex;flex-direction:column;gap:12px;font-size:13.5px;line-height:1.6;">' +
        '<div style="padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">' +
          '<strong style="color:var(--brand-text);">✅ 多级待办 + 家人免密协作</strong>' +
          '<div class="muted" style="font-size:12.5px;margin-top:4px;">支持主任务/子任务拆解、循环提醒、一句话回车快录，还能生成免密链接发给家人一起打勾。</div>' +
        '</div>' +
        '<div style="padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">' +
          '<strong style="color:var(--brand-text);">📈 基金 · ⚖️ 体重 · 💰 资产 · 🖥️ 监控</strong>' +
          '<div class="muted" style="font-size:12.5px;margin-top:4px;">基金每日净值收益走势、多成员体重趋势曲线、多钱包净资产月报与年度目标进度。</div>' +
        '</div>' +
        '<div style="padding:10px 12px;border-radius:10px;background:var(--brand-tint);border:1px solid var(--brand-border);">' +
          '<strong style="color:var(--brand-text);">⏰ 每日定时推送示例（微信 / 邮件 / Webhook）</strong>' +
          '<pre style="margin:6px 0 0;font-family:inherit;white-space:pre-wrap;font-size:12px;color:var(--text);">【今日生活日报】\\n• 待办：还差 2 件小事（交水电费、取快递）\\n• 体重：64.2 kg（较昨日 -0.2）\\n• 基金：今日预估 +128.40 元（+1.12%）</pre>' +
        '</div>' +
        '<div style="text-align:right;margin-top:4px;"><button type="button" class="btn sm" onclick="closeModal();var r=document.getElementById(\\'goReg\\');if(r&&r.style.display!==\\'none\\')r.click();">去注册体验</button></div>' +
      '</div>', null, true);
  });
}
`;

// 免登录修改密码页 JS
const CHANGE_PASSWORD_JS = `
var cpForm = document.getElementById('cpForm');
var cpMsg = document.getElementById('cpMsg');
cpForm.addEventListener('submit', async function(e) {
  e.preventDefault();
  var np = document.getElementById('cnp').value;
  if (np !== document.getElementById('cnp2').value) { showMsg(cpMsg, '两次输入的新密码不一致', false); return; }
  try {
    await api('/api/auth/reset-password', { method: 'POST', body: {
      username: document.getElementById('cu').value,
      oldPassword: document.getElementById('cop').value,
      newPassword: np
    }});
    navTo('/login?changed=1');
  } catch (err) { showMsg(cpMsg, err.message, false); }
});
`;

// 忘记密码页 JS：输入注册邮箱，发送账号名 + 重置链接邮件（后端防枚举统一文案）
const FORGOT_PASSWORD_JS = `
var fpForm = document.getElementById('fpForm');
var fpMsg = document.getElementById('fpMsg');
fpForm.addEventListener('submit', async function(e) {
  e.preventDefault();
  try {
    var r = await api('/api/auth/forgot-password', { method: 'POST', body: {
      email: document.getElementById('fpe').value
    }});
    showMsg(fpMsg, r.message, true);
  } catch (err) { showMsg(fpMsg, err.message, false); }
});
`;

// 重置密码落地页 JS：先校验邮件链接里的 token，有效才展示设新密码表单
const RESET_PASSWORD_JS = `
var rpMsg = document.getElementById('rpMsg');
var rpForm = document.getElementById('rpForm');
var rpToken = '';
try { rpToken = new URLSearchParams(location.search).get('token') || ''; } catch (e) {}
(async function(){
  var valid = false;
  if (rpToken) {
    try {
      var st = await api('/api/auth/reset-token?token=' + encodeURIComponent(rpToken));
      valid = !!st.valid;
    } catch (err) { valid = false; }
  }
  document.getElementById('rpLoading').style.display = 'none';
  if (valid) rpForm.style.display = 'block';
  else document.getElementById('rpInvalid').style.display = 'block';
})();
rpForm.addEventListener('submit', async function(e) {
  e.preventDefault();
  var np = document.getElementById('rnp').value;
  if (np !== document.getElementById('rnp2').value) { showMsg(rpMsg, '两次输入的新密码不一致', false); return; }
  try {
    await api('/api/auth/password-reset', { method: 'POST', body: { token: rpToken, newPassword: np }});
    navTo('/login?changed=1');
  } catch (err) { showMsg(rpMsg, err.message, false); }
});
`;

// 仪表盘 JS
const DASHBOARD_JS = `
bindLogout();
bindModal();
(function() {
  function pad2(n){ return (n < 10 ? '0' : '') + n; }
  var now = new Date();
  var today = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
  var week = ['周日','周一','周二','周三','周四','周五','周六'][now.getDay()];
  var dateEl = document.getElementById('dashDate');
  if (dateEl) dateEl.textContent = (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + week;

  api('/api/auth/me').then(function(me){
    var el = document.getElementById('welcome');
    if (el && me.user) el.textContent = '欢迎，' + (me.user.nickname || me.user.username);
  }).catch(function(){});

  // 待办: KPI 直接用后端 stats 口径; 列表按分组卡片展示(对齐安卓小组件):
  // 一个主任务一张卡, 卡内列今日/逾期的叶子子任务勾选行, 主任务标题可折叠; 组限前 5, 超出卡内滚动
  var dashTodoRows = [];
  var lastGroups = [];
  var dashFolded = {};
  // 叶子日期标签: 逾期显示月日, 其余为今天(调用前已过滤 <= today)
  function dueLabel(d){
    return d < today ? (Number(d.slice(5, 7)) + '月' + Number(d.slice(8, 10)) + '日') : '今天';
  }
  // 收集主任务子树内今日/逾期的未完成叶子; path 为中间层祖先标题链(不含主任务和自身), 对齐后端 buildWidgetGroups
  function collectLeaves(root){
    var leaves = [];
    (function walk(n, ancestors, inheritedDue){
      if (n.done) return;
      var ownDue = n.due_date || inheritedDue;
      if (n.children.length > 0) {
        n.children.forEach(function(c){
          walk(c, n === root ? [] : ancestors.concat(n.title), ownDue);
        });
        return;
      }
      // child_due 空壳是分组容器, 不用继承日期冒充叶子(与 todoRootDue 口径一致)
      if (!n.child_due && ownDue && ownDue <= today) {
        leaves.push({ node: n, due: ownDue, path: ancestors.slice() });
      }
    })(root, [], null);
    return leaves;
  }
  function renderDash(groups){
    var box = document.getElementById('dashTodo');
    if (!box) return;
    if (!groups.length) { box.innerHTML = '<div class="dash-empty-inline"><span>今天没有到期任务</span><a class="btn sm gray" href="/todo">去待办看看</a></div>'; return; }
    box.innerHTML = '<div class="dash-groups">' + groups.map(function(gp){
      var od = gp.gdue < today;
      var folded = !gp.solo && !!dashFolded[gp.root.id];
      return '<div class="dash-acc' + (folded ? ' collapsed' : '') + '">'
        + '<div class="dash-arow">'
        + '<span class="dash-adot' + (od ? ' od' : '') + '"></span>'
        + '<a class="dash-aname" href="/todo?root=' + gp.root.id + '">' + esc(gp.root.title) + '</a>'
        + '<button type="button" class="dash-aarrow" data-fold="' + gp.root.id + '" aria-label="折叠">▼</button>'
        + '<span class="dash-atag' + (od ? ' od' : '') + '">' + dueLabel(gp.gdue) + '</span></div>'
        + '<div class="dash-akids">' + gp.leaves.map(function(lf){
            var lod = lf.due < today;
            return '<div class="dash-achild">'
              + '<button type="button" class="todo-card__check" data-check="' + lf.node.id + '" aria-label="完成"></button>'
              + '<a class="dash-actitle" href="/todo?root=' + gp.root.id + '&edit=' + lf.node.id + '">' + esc(lf.node.title) + '</a>'
              + '<span class="dash-acdate' + (lod ? ' od' : '') + '">' + dueLabel(lf.due) + '</span></div>';
          }).join('') + '</div></div>';
    }).join('') + '</div>';
  }
  // 顶部今日焦点叙事：各模块接口返回后汇总更新大白话总结
  var dashSummary = { todoLeft: null, overdue: 0, weightTxt: '', assetTxt: '' };
  function updateDashStory(){
    var titleEl = document.getElementById('dashStoryTitle');
    var subEl = document.getElementById('dashStorySub');
    if (titleEl && dashSummary.todoLeft !== null) {
      if (dashSummary.todoLeft === 0) {
        titleEl.innerHTML = '今天的事情<em>全部搞定</em>啦，可以安心休息';
      } else {
        titleEl.innerHTML = '今天还差 <em>' + dashSummary.todoLeft + '</em> 件小事收尾，节奏很稳';
      }
    }
    if (subEl) {
      var parts = [];
      if (dashSummary.overdue > 0) parts.push('有 ' + dashSummary.overdue + ' 件已超期建议优先处理');
      if (dashSummary.weightTxt) parts.push(dashSummary.weightTxt);
      if (dashSummary.assetTxt) parts.push(dashSummary.assetTxt);
      subEl.textContent = parts.length ? parts.join(' · ') : '点下方任务圆圈即可直接打卡';
    }
  }
  function renderTodoProgress(s){
    var left = s.today || 0;
    var od = s.overdue || 0;
    var done = s.done || 0;
    var total = left + done;
    var pct = total > 0 ? Math.round(done / total * 100) : (left === 0 ? 100 : 0);
    var ring = document.getElementById('dashTodoRing');
    var ringTxt = document.getElementById('dashTodoRingTxt');
    var ringSub = document.getElementById('dashTodoRingSub');
    var todayBar = document.getElementById('kpiTodayBar');
    var odBar = document.getElementById('kpiOverdueBar');
    var todaySub = document.getElementById('kpiTodaySub');
    var odSub = document.getElementById('kpiOverdueSub');
    var progBox = document.getElementById('dashTodoProg');
    var progTxt = document.getElementById('dashTodoProgTxt');
    if (ring) ring.style.strokeDashoffset = (163.36 * (1 - pct / 100)).toFixed(1);
    if (ringTxt) ringTxt.textContent = pct + '%';
    if (ringSub) ringSub.textContent = total > 0 ? ('已完成 ' + done + ' / ' + total + ' 件') : '今天暂无待办';
    if (todayBar) todayBar.style.width = pct + '%';
    if (odBar) odBar.style.width = (od > 0 ? Math.min(100, Math.max(15, od * 20)) : 0) + '%';
    if (todaySub) todaySub.textContent = left === 0 ? '今日任务已清零' : ('已完成 ' + done + ' 件，点下方可打卡');
    if (odSub) odSub.textContent = od > 0 ? ('有 ' + od + ' 件要优先处理') : '0 件超期，保持得很好';
    if (progBox && progTxt) {
      progBox.style.display = 'flex';
      progTxt.innerHTML = left === 0 ? '太棒了，今天的事情已全部清零' : ('今天还有 <strong>' + left + '</strong> 件事没做完');
    }
    dashSummary.todoLeft = left;
    dashSummary.overdue = od;
    updateDashStory();
  }

  function loadDashTodos(){
    return api('/api/todo/list').then(function(d){
      var s = d.stats || {};
      document.getElementById('kpiToday').textContent = s.today || 0;
      document.getElementById('kpiOverdue').textContent = s.overdue || 0;
      renderTodoProgress(s);
      dashTodoRows = d.todos || [];
      var groups = [];
      todoBuildTree(dashTodoRows).forEach(function(root){
        if (root.done) return;
        var leaves = collectLeaves(root);
        // 旧模式: 主任务自身是叶子且今日/逾期, 回退为唯一一行(solo, 不可折叠)
        if (!leaves.length && root.due_date && root.due_date <= today) {
          leaves = [{ node: root, due: root.due_date, path: [] }];
        }
        if (!leaves.length) return;
        leaves.sort(function(a, b){ return a.due < b.due ? -1 : 1; });
        groups.push({ root: root, leaves: leaves, gdue: todoRootDue(root) || leaves[0].due, solo: root.children.length === 0 });
      });
      groups.sort(function(a, b){ return a.gdue < b.gdue ? -1 : 1; });
      lastGroups = groups.slice(0, 5);
      renderDash(lastGroups);
    }).catch(function(){});
  }
  loadDashTodos();

  // 点击委托: 折叠箭头/勾选圆就地处理; 主任务与子任务标题原地弹详情(等同待办页眼睛图标);
  // href 保留作无 JS/中键新标签的降级跳转
  function openDashDetail(node){
    openTodoDetail(node, {
      today: today,
      editable: true,
      // 复杂编辑去待办页(openTodoEdit 仅待办页脚本有)
      onEdit: function(n){ location.href = '/todo?edit=' + n.id; },
      // 子任务勾选: 完成后关闭详情(openTodoDetail 内部处理)并重拉仪表盘 KPI/列表;
      // 完成时复用待办页同款撒花+激励 toast(todoCelebrate 定义在 todo-core)
      onToggle: async function(n, done){
        try {
          var r0 = await api('/api/todo/' + n.id + '/done', { method: 'PUT', body: { done: done }, silent: true });
          await loadDashTodos();
          if (done) {
            if (r0.duplicated) todoAlreadyDoneToast();
            else {
              var cc0 = todoCelebrationCount(todoBuildTree(dashTodoRows), true);
              todoCelebrate(cc0.remaining, cc0.total);
            }
          }
          return true;
        } catch (err) { alertModal(err.message, { ok: false }); return false; }
      },
      listAttachments: async function(id){
        var r = await api('/api/todo/' + id + '/attachments');
        return r.attachments || [];
      }
    });
  }
  var dashBox = document.getElementById('dashTodo');
  if (dashBox) dashBox.addEventListener('click', function(e){
    if (!e.target.closest) return;
    var fold = e.target.closest('[data-fold]');
    if (fold) {
      e.preventDefault();
      var fid = Number(fold.dataset.fold);
      dashFolded[fid] = !dashFolded[fid];
      renderDash(lastGroups);
      return;
    }
    var chk = e.target.closest('[data-check]');
    if (chk) {
      e.preventDefault();
      e.stopPropagation();
      api('/api/todo/' + chk.dataset.check + '/done', { method: 'PUT', body: { done: true } })
        .then(function(r0){ return loadDashTodos().then(function(){ return r0; }); })
        .then(function(r0){
          if (r0.duplicated) { todoAlreadyDoneToast(); return; }
          // 与待办页一致: 撒花+分级激励 toast
          var cc0 = todoCelebrationCount(todoBuildTree(dashTodoRows), true);
          todoCelebrate(cc0.remaining, cc0.total);
        })
        .catch(function(err){ alertModal(err.message, { ok: false }); });
      return;
    }
    var ga = e.target.closest('a.dash-aname');
    if (ga) {
      e.preventDefault();
      var gid = Number(String(ga.getAttribute('href')).split('root=')[1]);
      var gn = null;
      lastGroups.forEach(function(gp){ if (gp.root.id === gid) gn = gp.root; });
      if (gn) openDashDetail(gn);
      return;
    }
    var ca = e.target.closest('a.dash-actitle');
    if (ca) {
      e.preventDefault();
      var cid = Number(String(ca.getAttribute('href')).split('edit=')[1]);
      var cn = null;
      lastGroups.forEach(function(gp){
        gp.leaves.forEach(function(lf){ if (lf.node.id === cid) cn = lf.node; });
      });
      if (cn) openDashDetail(cn);
    }
  });

  // ===== 仪表盘三图表（2026-11 双栏改版）：独立实例、空态、静默失败，配色对齐基金/资产页 =====
  var dashFundChart = null, dashDonutChart = null, dashWeightChart = null;
  // 资产类型映射与色板：与 ASSET_JS 的 TYPE_LABEL/TYPE_ORDER/TYPE_COLOR 同口径（脚本常量作用域隔离，此处自带）
  var DASH_ASSET_LABEL = { bank:'银行卡', alipay:'支付宝', wechat:'微信', investment:'投资', credit:'信用支付', cash:'现金' };
  var DASH_ASSET_ORDER = ['bank','alipay','wechat','cash','investment'];
  var DASH_ASSET_COLOR = { bank:'#7C3AED', alipay:'#34b34a', wechat:'#0ea5e9', cash:'#f97316', investment:'#A855F7' };
  // 库内统一 kg；weight_unit 为 jin 时 ×2 转斤，保留 1 位小数（与体重页 toDisplay 同口径）
  function dashWeightVal(w, unit){ return unit === 'kg' ? w : Math.round(w * 2 * 10) / 10; }
  function dashSurfaceColor(){
    var v = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim();
    return v || '#fbfbfd';
  }
  // 基金近 30 天每日总收益：蓝紫实测线 + 橙色均值虚线（口径同基金页 profitChart）
  function renderDashFundChart(series){
    var el = document.getElementById('dashFundChart');
    var empty = document.getElementById('dashFundEmpty');
    if (!el) return;
    var rows = (series || []).slice(-30);
    if (dashFundChart) { dashFundChart.destroy(); dashFundChart = null; }
    var hintEl = document.getElementById('dashFundHint');
    if (!rows.length) { el.style.display = 'none'; if (empty) empty.style.display = 'flex'; if (hintEl) hintEl.textContent = '近30天'; return; }
    el.style.display = ''; if (empty) empty.style.display = 'none';
    var labels = rows.map(function(r){ return r.date.slice(5).replace('-', '/'); });
    var vals = rows.map(function(r){ return r.profit; });
    var avg = Math.round(vals.reduce(function(s, v){ return s + v; }, 0) / vals.length * 100) / 100;
    if (hintEl) hintEl.textContent = '近30天 · 平均 ' + fmtSign(avg) + '元/天';
    var crossZero = Math.min.apply(null, vals) < 0 && Math.max.apply(null, vals) > 0;
    var ctx = el.getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 0, 220);
    grad.addColorStop(0, 'rgba(124,58,237,0.22)');
    grad.addColorStop(1, 'rgba(124,58,237,0.01)');
    dashFundChart = new Chart(el, {
      type: 'line',
      data: { labels: labels, datasets: [
        { label: '当日总收益', data: vals, borderColor: '#7C3AED', backgroundColor: grad,
          tension: .32, borderWidth: 2.4, pointRadius: 0, pointHoverRadius: 4, pointHitRadius: 14, fill: true },
        { label: '平均', data: vals.map(function(){ return avg; }), borderColor: '#f97316',
          borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, fill: false }
      ]},
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false },
          tooltip: { callbacks: { label: function(it){
            if (it.datasetIndex === 1) return '区间平均 ' + fmtSign(avg) + ' 元';
            return '当日收益 ' + fmtSign(vals[it.dataIndex]) + ' 元';
          } } } },
        scales: {
          x: { ticks: { maxTicksLimit: 8, font: { size: 10 } } },
          y: { ticks: { font: { size: 10 } },
            grid: crossZero
              ? { color: function(g){ return g.tick.value === 0 ? '#c3c8d4' : 'rgba(127,127,127,.12)'; },
                  lineWidth: function(g){ return g.tick.value === 0 ? 1.4 : 1; } }
              : { color: 'rgba(127,127,127,.12)' } }
        }
      }
    });
  }
  // 最新月资产构成环图：只画正资产类型（信用支付为负债不入环），图例自绘
  function renderDashDonut(report){
    var el = document.getElementById('dashDonut');
    var empty = document.getElementById('dashDonutEmpty');
    var legend = document.getElementById('dashDonutLegend');
    var center = document.getElementById('dashDonutCenter');
    if (!el) return;
    var totals = (report && report.byTypeTotal) || [];
    var balanceMap = {};
    totals.forEach(function(t){ balanceMap[t.type] = t.balance; });
    var assets = report && report.latest ? (report.latest.assets || 0) : 0;
    var labels = [], data = [], colors = [];
    DASH_ASSET_ORDER.forEach(function(type){
      var v = balanceMap[type] || 0;
      if (v > 0) { labels.push(DASH_ASSET_LABEL[type]); data.push(v); colors.push(DASH_ASSET_COLOR[type]); }
    });
    if (dashDonutChart) { dashDonutChart.destroy(); dashDonutChart = null; }
    var segBar = document.getElementById('dashAssetSegBar');
    if (!data.length) {
      el.style.display = 'none'; if (empty) empty.style.display = 'flex';
      if (legend) legend.innerHTML = '';
      if (center) center.style.display = 'none';
      if (segBar) segBar.style.display = 'none';
      return;
    }
    el.style.display = ''; if (empty) empty.style.display = 'none';
    if (center) {
      center.style.display = 'grid';
      center.style.visibility = '';
      var totalEl = document.getElementById('dashDonutTotal');
      if (totalEl) totalEl.textContent = '¥' + fmtMoney(assets, { frac: 2 });
    }
    dashDonutChart = new Chart(el, {
      type: 'doughnut',
      data: { labels: labels, datasets: [{
        data: data, backgroundColor: colors, hoverOffset: 4,
        borderColor: dashSurfaceColor(), borderWidth: 1
      }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: { legend: { display: false },
          tooltip: { callbacks: {
            title: function(){ return ''; },
            label: function(c){
              var t = c.parsed || 0;
              var pct = assets ? (t / assets * 100).toFixed(1) : '0.0';
              return c.label + '：¥' + fmtMoney(t, { frac: 2 }) + ' · ' + pct + '%';
            }
          } } },
        // tooltip 画在 canvas 内部会落进环心被中心圆盖住：悬停/触摸出 tooltip 时联动隐藏中心圆
        onHover: function(_evt, els){ if (center) center.style.visibility = els.length ? 'hidden' : ''; }
      },
      plugins: [{
        id: 'dashDonutTip',
        afterDraw: function(c){
          if (center) center.style.visibility = c.tooltip && c.tooltip._active && c.tooltip._active.length ? 'hidden' : '';
        }
      }]
    });
    if (legend) {
      legend.innerHTML = labels.map(function(lb, i){
        var pct = assets ? (data[i] / assets * 100).toFixed(1) : '0.0';
        return '<div class="dash-legend-row"><i style="background:' + colors[i] + '"></i><span>' + lb + '</span><b>' + pct + '%</b></div>';
      }).join('');
    }
    if (segBar) {
      segBar.style.display = 'flex';
      segBar.innerHTML = labels.map(function(lb, i){
        var pct = assets ? (data[i] / assets * 100).toFixed(1) : '0';
        return '<div style="width:' + pct + '%;background:' + colors[i] + '" title="' + lb + ' ' + pct + '%"></div>';
      }).join('');
    }
  }
  // 本人成员近 30 天体重趋势：品牌紫线 + 橙色均值虚线；底部填近 30 天首末差值
  function renderDashWeightChart(records, member, unit){
    var el = document.getElementById('dashWeightChart');
    var empty = document.getElementById('dashWeightEmpty');
    var deltaEl = document.getElementById('dashWeightDelta');
    if (!el) return;
    var rows = [];
    if (member) {
      rows = (records || []).filter(function(r){ return r.member_id === member.id; })
        .slice().sort(function(a, b){ return a.record_date < b.record_date ? -1 : 1; })
        .slice(-30);
    }
    if (dashWeightChart) { dashWeightChart.destroy(); dashWeightChart = null; }
    if (!rows.length) {
      el.style.display = 'none'; if (empty) empty.style.display = 'flex';
      if (deltaEl) deltaEl.innerHTML = '';
      return;
    }
    el.style.display = ''; if (empty) empty.style.display = 'none';
    var U = unit === 'kg' ? 'kg' : '斤';
    var labels = rows.map(function(r){ return r.record_date.slice(5).replace('-', '/'); });
    var vals = rows.map(function(r){ return dashWeightVal(r.weight, unit); });
    var avg = Math.round(vals.reduce(function(s, v){ return s + v; }, 0) / vals.length * 10) / 10;
    var wctx = el.getContext('2d');
    var wgrad = wctx.createLinearGradient(0, 0, 0, 180);
    wgrad.addColorStop(0, 'rgba(16,185,129,0.22)');
    wgrad.addColorStop(1, 'rgba(16,185,129,0.01)');
    dashWeightChart = new Chart(el, {
      type: 'line',
      data: { labels: labels, datasets: [
        { label: '体重', data: vals, borderColor: '#10B981', backgroundColor: wgrad,
          tension: .32, borderWidth: 2.4, pointRadius: 0, pointHoverRadius: 4, pointHitRadius: 14,
          fill: true, spanGaps: true },
        { label: '平均', data: vals.map(function(){ return avg; }), borderColor: '#f97316',
          borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, fill: false }
      ]},
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false },
          tooltip: { callbacks: { label: function(it){
            if (it.datasetIndex === 1) return '区间平均 ' + avg + ' ' + U;
            return '体重 ' + vals[it.dataIndex] + ' ' + U;
          } } } },
        scales: {
          x: { ticks: { maxTicksLimit: 6, font: { size: 10 } } },
          y: { ticks: { font: { size: 10 } } }
        }
      }
    });
    if (deltaEl) {
      var diff = Math.round((vals[vals.length - 1] - vals[0]) * 10) / 10;
      var txt = diff < 0 ? ('轻了 ' + Math.abs(diff) + ' ' + U) : (diff > 0 ? ('重了 ' + diff + ' ' + U) : '基本持平');
      deltaEl.innerHTML = '<span>近30天变化</span><b>' + txt + '</b>';
    }
  }

  function renderDashWeightSpark(vals){
    var box = document.getElementById('dashWeightSpark');
    if (!box || !vals.length) return;
    var pts = vals.slice(-7);
    if (pts.length === 1) pts = [pts[0], pts[0]];
    var min = Math.min.apply(null, pts), max = Math.max.apply(null, pts);
    var span = (max - min) || 1;
    var d = pts.map(function(v, i){
      var x = (i / (pts.length - 1)) * 160;
      var y = 20 - ((v - min) / span) * 16;
      return (i === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    var lastY = (20 - ((pts[pts.length - 1] - min) / span) * 16).toFixed(1);
    box.innerHTML = '<svg width="100%" height="24" viewBox="0 0 160 24" preserveAspectRatio="none" aria-hidden="true">'
      + '<path d="' + d + '" fill="none" stroke="#10B981" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<circle cx="158" cy="' + lastY + '" r="2.8" fill="#10B981"/></svg>';
  }

  // 体重: 取第一位成员(通常是本人)的最新一条记录, 库内 kg 按用户单位换算;
  // 同一次请求的数据同时驱动 KPI 次级文案(大白话较上次)、Sparkline 与近30天趋势图, 不发第二次请求
  api('/api/weight/chart').then(function(d){
    var el = document.getElementById('kpiWeight');
    var subEl = document.getElementById('kpiWeightSub');
    var members = d.members || [], records = d.records || [];
    var unit = d.weight_unit;
    if (!members.length || !records.length) {
      el.textContent = '—'; el.title = '暂无体重记录';
      renderDashWeightChart(records, null, unit);
      return;
    }
    var m = members[0];
    var mine = records.filter(function(r){ return r.member_id === m.id; })
      .slice().sort(function(a, b){ return a.record_date < b.record_date ? -1 : 1; });
    var last = mine.length ? mine[mine.length - 1] : null;
    if (!last) {
      el.textContent = '—';
      renderDashWeightChart(records, m, unit);
      return;
    }
    var U = unit === 'kg' ? 'kg' : '斤';
    var w = dashWeightVal(last.weight, unit);
    el.textContent = w + ' ' + U;
    renderDashWeightSpark(mine.map(function(r){ return dashWeightVal(r.weight, unit); }));
    // 次级文案: 大白话较上次差值
    if (subEl && mine.length >= 2) {
      var prev = mine[mine.length - 2];
      var dw = Math.round((w - dashWeightVal(prev.weight, unit)) * 10) / 10;
      var wDesc = dw < 0 ? ('比上次轻了 ' + Math.abs(dw) + ' ' + U) : (dw > 0 ? ('比上次重了 ' + dw + ' ' + U) : '和上次持平');
      subEl.textContent = wDesc;
      dashSummary.weightTxt = wDesc;
      updateDashStory();
    }
    renderDashWeightChart(records, m, unit);
  }).catch(function(){});

  // 资产: 最新月度快照净资产; 同一份 report 驱动次级文案(大白话变化)、资产/负债比例条与资产构成环图
  api('/api/asset/report').then(function(d){
    var el = document.getElementById('kpiAsset');
    var subEl = document.getElementById('kpiAssetSub');
    var ratioBar = document.getElementById('dashAssetRatioBar');
    var r0 = d.report || {};
    var nw = r0.latest ? r0.latest.netWorth : 0;
    if (!(d.records && d.records.length) && !nw) {
      el.textContent = '—'; el.title = '暂无资产记录';
      renderDashDonut(r0);
      return;
    }
    el.textContent = '¥' + fmtMoney(nw);
    var assets = r0.latest ? (r0.latest.assets || 0) : 0;
    var debt = r0.latest ? (r0.latest.debt || 0) : 0;
    var totalAD = assets + debt;
    if (ratioBar && totalAD > 0) {
      var aPct = (assets / totalAD * 100).toFixed(1);
      var dPct = (debt / totalAD * 100).toFixed(1);
      ratioBar.innerHTML = '<div style="width:' + aPct + '%;background:var(--brand-strong);"></div>'
        + (debt > 0 ? '<div style="width:' + dPct + '%;background:var(--danger);"></div>' : '');
    }
    if (subEl && r0.netWorthChange != null) {
      var ch = r0.netWorthChange;
      var lm = r0.latestMonth || '';
      var monthWord = !lm || lm === new Date(Date.now() + 8*3600*1000).toISOString().slice(0, 7)
        ? '本月' : Number(lm.slice(5, 7)) + '月';
      var chDesc = ch > 0 ? (monthWord + '多了 ¥' + fmtMoney(ch)) : (ch < 0 ? (monthWord + '少了 ¥' + fmtMoney(Math.abs(ch))) : monthWord + '基本持平');
      var debtTxt = totalAD > 0 && debt > 0 ? (' · 负债占 ' + (debt / totalAD * 100).toFixed(1) + '%') : '';
      subEl.textContent = chDesc + debtTxt;
      dashSummary.assetTxt = chDesc;
      updateDashStory();
    }
    renderDashDonut(r0);
  }).catch(function(){});

  // 基金: 近30天每日总收益曲线(独立请求, 失败静默为空态, 不影响其他卡片)
  api('/api/fund/profit-history').then(function(d){
    renderDashFundChart(d.series || []);
  }).catch(function(){});
})();
`;

// 个人设置页 JS
const SETTINGS_JS = `
bindLogout();
bindModal();
var msg = document.getElementById('msg');
// 个人设置页: 成功/失败提示统一走顶部 toast(替代页内 #msg 行内提示)
var showMsg = function(_el, text, ok){ showToast(text, ok); };
(async function(){
  try {
    var d = await api('/api/auth/profile');
    document.getElementById('pfUsername').value = d.profile.username;
    document.getElementById('pfNick').value = d.profile.nickname;
    var pfEmailCur0 = document.getElementById('pfEmailCur');
    if (pfEmailCur0) pfEmailCur0.textContent = d.profile.email || '未绑定';
    var pfEmailEdit0 = document.getElementById('pfEmailEdit');
    if (pfEmailEdit0) pfEmailEdit0.textContent = d.profile.email ? '更换邮箱' : '绑定邮箱';
    var ql = document.getElementById('qlRestrict');
    if (ql) ql.checked = d.profile.restrict_quicklogin != 0;
    var qb = document.getElementById('qlBtnShow');
    if (qb) qb.checked = d.profile.show_quicklogin_btn != 0;
    var tap = document.getElementById('todoAutoParent');
    if (tap) tap.checked = d.profile.todo_auto_parent !== 0;
    var dueModeEl0 = document.getElementById('todoDueInputMode');
    if (dueModeEl0) dueModeEl0.value = d.profile.todo_view_opts && d.profile.todo_view_opts.due_input_mode === 'remove' ? 'remove' : 'chip';
    var dh = document.getElementById('defaultHome');
    if (dh) dh.value = d.profile.default_home;
    var mmd = document.getElementById('moneyMaskDefault');
    if (mmd) mmd.value = d.profile.money_mask_default === 'shown' ? 'shown' : 'hidden';
    var ll0 = document.getElementById('loginLimit');
    if (ll0) {
      ll0.value = ['multi', 'single', 'three'].indexOf(d.profile.login_limit) >= 0 ? d.profile.login_limit : 'multi';
      ll0.dataset.prev = ll0.value;
    }
    viewCycle = Array.isArray(d.profile.todo_view_list) ? d.profile.todo_view_list.slice() : [];
    renderViewCycle();
    var mi0 = document.getElementById('mottoInput');
    if (mi0) {
      mi0.value = d.profile.motto || '';
      mottoStyle = ['a','c','h1','h2'].indexOf(d.profile.motto_style) >= 0 ? d.profile.motto_style : 'a';
      document.querySelectorAll('.motto-style').forEach(function(b){
        b.classList.toggle('on', b.dataset.style === mottoStyle);
      });
      document.getElementById('mottoCount').textContent = mottoPlainLen(mi0.value) + '/80（样式标记不计）';
      if (window.__mottoAutoGrow) window.__mottoAutoGrow();
      var freq = d.profile.motto_freq || {};
      ['Pc','Mobile','App'].forEach(function(k){
        var sel = document.getElementById('mottoFreq' + k);
        var dev = k.toLowerCase();
        if (sel) sel.value = ['daily','every','off'].indexOf(freq[dev]) >= 0 ? freq[dev] : 'daily';
      });
    }
  } catch(e){ navTo('/login'); }
})();
// 免密登录限制开关：切换即保存
var qlEl = document.getElementById('qlRestrict');
if (qlEl) qlEl.addEventListener('change', async function(){
  try {
    await api('/api/auth/quicklogin-restrict', { method:'PUT', body:{ enabled: qlEl.checked } });
    showMsg(msg, '免密登录设置已保存', true);
  } catch(err){ showMsg(msg, err.message, false); qlEl.checked = !qlEl.checked; }
});
// 免密页「用本人账号登录」按钮显隐：切换即保存
var qbEl = document.getElementById('qlBtnShow');
if (qbEl) qbEl.addEventListener('change', async function(){
  try {
    await api('/api/auth/quicklogin-button', { method:'PUT', body:{ enabled: qbEl.checked } });
    showMsg(msg, '免密登录设置已保存', true);
  } catch(err){ showMsg(msg, err.message, false); qbEl.checked = !qbEl.checked; }
});
// 默认首页：切换即保存；App 壳经桥即时更新底部 Tab，普通浏览器 reload 展示新 Tab 构成
var dhEl = document.getElementById('defaultHome');
if (dhEl) dhEl.addEventListener('change', async function(){
  // 仅两个选项，旧值即另一个（失败时回滚）
  var prev = dhEl.value === 'dashboard' ? 'todo' : 'dashboard';
  try {
    await api('/api/auth/default-home', { method:'PUT', body:{ home: dhEl.value } });
    if (window.AppShell && typeof window.AppShell.setDefaultHome === 'function') {
      window.AppShell.setDefaultHome(dhEl.value);
      showMsg(msg, '默认首页已保存', true);
    } else {
      location.reload();
    }
  } catch(err){
    showMsg(msg, err.message, false);
    dhEl.value = prev;
  }
});
// 金额隐私：切换默认显隐即保存（只决定下次进页面的初始态，当前页面临时切换不受影响）
var mmdEl = document.getElementById('moneyMaskDefault');
if (mmdEl) mmdEl.addEventListener('change', async function(){
  var prevMode = mmdEl.value === 'shown' ? 'hidden' : 'shown';
  try {
    await api('/api/auth/money-mask', { method:'PUT', body:{ mode: mmdEl.value } });
    showMsg(msg, '金额隐私设置已保存', true);
  } catch(err){ showMsg(msg, err.message, false); mmdEl.value = prevMode; }
});
// 待办偏好：子任务全部完成后自动完成父任务，切换即保存
var tapEl = document.getElementById('todoAutoParent');
if (tapEl) tapEl.addEventListener('change', async function(){
  try {
    await api('/api/auth/todo-auto-parent', { method:'PUT', body:{ enabled: tapEl.checked } });
    showMsg(msg, '待办偏好已保存', true);
  } catch(err){ showMsg(msg, err.message, false); tapEl.checked = !tapEl.checked; }
});
// 日期词展示模式：chip=原位胶囊，remove=直接删除文字；失败回滚下拉值
var dueModeEl = document.getElementById('todoDueInputMode');
if (dueModeEl) dueModeEl.addEventListener('change', async function(){
  var prev = dueModeEl.value === 'chip' ? 'remove' : 'chip';
  try {
    await api('/api/auth/todo-due-input-mode', { method:'PUT', body:{ mode: dueModeEl.value } });
    try { localStorage.setItem('todoDueInputMode', dueModeEl.value); } catch (e) {}
    showMsg(msg, '待办偏好已保存', true);
  } catch(err){ showMsg(msg, err.message, false); dueModeEl.value = prev; }
});
// ===== 待办视图循环自定义（首项=默认视图；空=系统三循环） =====
var VIEW_META = { card: '卡片视图', accordion: '手风琴', flat: '速览视图', tree: '完整树', timeline: '时间轴' };
// 系统默认循环（与待办 core TODO_DEFAULT_VIEW_CYCLE 一致，含时间轴）
var DEFAULT_VIEW_CYCLE = ['card', 'tree', 'accordion', 'flat', 'timeline'];
var viewCycle = [];
function renderViewCycle() {
  // 空态展示系统默认；任一排序/删除操作都会先把默认副本写入 viewCycle 转成自定义
  var eff = viewCycle.length ? viewCycle : DEFAULT_VIEW_CYCLE;
  document.getElementById('viewCycleList').innerHTML = eff.map(function(v, i){
    return '<div style="display:flex;align-items:center;gap:6px;padding:4px 0;">'
      + '<span style="flex:1;min-width:0;">' + VIEW_META[v]
      + (i === 0 ? ' <span class="muted" style="font-size:11px;">· 默认</span>' : '') + '</span>'
      + '<button type="button" class="btn sm gray" data-vup="' + i + '"' + (i === 0 ? ' disabled' : '') + '>↑</button>'
      + '<button type="button" class="btn sm gray" data-vdown="' + i + '"' + (i === eff.length - 1 ? ' disabled' : '') + '>↓</button>'
      + '<button type="button" class="btn sm gray" data-vdel="' + i + '">✕</button>'
      + '</div>';
  }).join('');
  // 「添加」下拉只列当前生效列表中没有的视图（默认已含全部 5 项时为空、禁用）
  var remain = Object.keys(VIEW_META).filter(function(v){ return eff.indexOf(v) < 0; });
  var sel = document.getElementById('addViewChoice');
  sel.innerHTML = remain.map(function(v){ return '<option value="' + v + '">' + VIEW_META[v] + '</option>'; }).join('');
  sel.disabled = document.getElementById('addViewBtn').disabled = remain.length === 0;
}
async function saveViewCycle() {
  await api('/api/auth/todo-view-list', { method: 'PUT', body: { list: viewCycle } });
}
// 排序/删除（事件委托）
document.getElementById('viewCycleList').addEventListener('click', async function(e){
  var b = e.target.closest('[data-vup],[data-vdown],[data-vdel]');
  if (!b || b.disabled) return;
  var i = Number(b.dataset.vup != null ? b.dataset.vup : b.dataset.vdown != null ? b.dataset.vdown : b.dataset.vdel);
  // 首次在系统默认上操作：以默认副本为起点转自定义（索引与展示一致）
  if (!viewCycle.length) viewCycle = DEFAULT_VIEW_CYCLE.slice();
  if (b.hasAttribute('data-vup')) {
    if (i > 0) { var t0 = viewCycle[i - 1]; viewCycle[i - 1] = viewCycle[i]; viewCycle[i] = t0; }
  } else if (b.hasAttribute('data-vdown')) {
    if (i < viewCycle.length - 1) { var t1 = viewCycle[i + 1]; viewCycle[i + 1] = viewCycle[i]; viewCycle[i] = t1; }
  } else {
    viewCycle.splice(i, 1);
  }
  renderViewCycle();
  try { await saveViewCycle(); showMsg(msg, '视图循环已保存', true); }
  catch(err){ showMsg(msg, err.message, false); }
});
var addBtn = document.getElementById('addViewBtn');
if (addBtn) addBtn.addEventListener('click', async function(){
  var v = document.getElementById('addViewChoice').value;
  // 首次添加先以系统默认副本为起点，再查重：默认列表里已有的视图不会被重复加入
  if (!viewCycle.length) viewCycle = DEFAULT_VIEW_CYCLE.slice();
  if (!v || viewCycle.indexOf(v) >= 0) return;
  viewCycle.push(v);
  renderViewCycle();
  try { await saveViewCycle(); showMsg(msg, '视图循环已保存', true); }
  catch(err){ showMsg(msg, err.message, false); }
});
document.getElementById('resetViewBtn').addEventListener('click', async function(){
  viewCycle = [];
  renderViewCycle();
  try {
    await api('/api/auth/todo-view-list', { method: 'PUT', body: { list: [] } });
    showMsg(msg, '已恢复系统默认循环', true);
  } catch(err){ showMsg(msg, err.message, false); }
});
// 免密 Token：加载并渲染各模块 report_token + 一键复制
var SHARE_META = {
  fund:   { name:'基金持仓', path:'/fr/', desc:'家人打开即可免登录查看持仓分布与收益曲线' },
  weight: { name:'体重',     path:'/wr/', desc:'家人打开即可免登录查看体重曲线与历史' },
  asset:  { name:'资产',     path:'/ar/', desc:'家人打开即可免登录查看资产趋势月报' },
  todo:   { name:'待办',     path:'/tr/', desc:'家人打开即可免登录查看今日与逾期待办' }
};
window.copyInput = function(id){
  var el = document.getElementById(id);
  if (!el) return;
  el.select(); el.setSelectionRange(0, el.value.length);
  try { document.execCommand('copy'); showMsg(msg, '已复制', true); }
  catch(e){ showMsg(msg, '请手动复制', false); }
};
async function loadShareTokens(){
  var box = document.getElementById('shareTokenBox');
  if (!box) return;
  try {
    var d = await api('/api/share/tokens');
    var origin = location.origin;
    box.innerHTML = Object.keys(SHARE_META).map(function(m){
      var t = (d.tokens[m] && d.tokens[m].token) || '';
      var meta = SHARE_META[m];
      var linkId = 'sl_' + m;
      var inputId = 'st_' + m;
      var link = origin + meta.path + t;
      // 完整链接为主卡面; 裸 token 折进「高级」折叠区（Android 小组件等用途）
      return '<div class="share-link-card">'
        + '<div class="share-link-card__name">' + meta.name + '</div>'
        + '<div class="muted share-link-card__desc">' + meta.desc + '</div>'
        + '<div class="share-link-card__row">'
        + '<input id="' + linkId + '" readonly value="' + link + '" aria-label="' + meta.name + '分享链接">'
        + '<button class="btn sm" type="button" onclick="copyInput(\\'' + linkId + '\\')">复制链接</button>'
        + '</div>'
        + '<details class="share-link-card__adv"><summary>高级：report_token</summary>'
        + '<p class="muted" style="font-size:12px;margin:6px 0 4px;">原始 token，供 Android 小组件等高级用途；分享给家人请直接用上方完整链接。</p>'
        + '<div class="share-link-card__row">'
        + '<input id="' + inputId + '" readonly value="' + t + '" style="font-family:monospace;" aria-label="' + meta.name + ' report_token">'
        + '<button class="btn sm gray" type="button" onclick="copyInput(\\'' + inputId + '\\')">复制 token</button>'
        + '</div>'
        + '</details></div>';
    }).join('');
  } catch(e){ box.innerHTML = '<p class="muted" style="font-size:12px;color:var(--danger);">加载失败：' + (e.message||'') + '</p>'; }
}
loadShareTokens();
// 模块级重置免密链接
window.resetShare = async function(module){
  var names = { fund:'基金', weight:'体重', asset:'资产', todo:'待办' };
  confirmModal('重置免密链接', '确认重置「' + (names[module]||module) + '」的全部免密链接？旧链接将立即失效。', async function(){
    try {
      var r = await api('/api/share/reset/' + module, { method:'POST' });
      showMsg(msg, r.message, true);
      loadShareTokens();
    } catch(err){ showMsg(msg, err.message, false); }
  });
};
document.getElementById('nickForm').addEventListener('submit', async function(e){
  e.preventDefault();
  try {
    await api('/api/auth/profile', { method:'PUT', body:{ nickname: document.getElementById('pfNick').value } });
    showMsg(msg, '昵称已更新，刷新后生效', true);
  } catch(err){ showMsg(msg, err.message, false); }
});

// 设置页分段 tab：账号 / 偏好 / 勉励 / 共享（复用 adm-tabs/adm-pane 样式，本页仅此一组）
(function(){
  var PANES = ['account', 'pref', 'motto', 'share', 'session'];
  function show(name, writeHash){
    document.querySelectorAll('.adm-tab').forEach(function(t){
      t.classList.toggle('is-on', t.dataset.pane === name);
    });
    document.querySelectorAll('.adm-pane').forEach(function(p){
      p.classList.toggle('is-on', p.dataset.pane === name);
    });
    if (writeHash) history.replaceState(null, '', '#' + name);
    // 勉励 textarea 在隐藏面板里初始化高度为 0，切过来时重算
    if (name === 'motto' && window.__mottoAutoGrow) window.__mottoAutoGrow();
  }
  document.querySelectorAll('.adm-tab').forEach(function(t){
    t.addEventListener('click', function(){ show(t.dataset.pane, true); });
  });
  var initial = (location.hash || '').replace('#', '');
  if (PANES.indexOf(initial) >= 0) show(initial, false);
})();

// ===== 登录设备管理：限制模式切换 + 在线会话列表/踢出 =====
(function(){
  var limitEl = document.getElementById('loginLimit');
  var listBox = document.getElementById('loginSessionList');
  if (!limitEl || !listBox) return;
  // 设备类型 → 内联 SVG（ICONS 在 COMMON_JS，同页全局可用）；未知类型兜底 PC 图标
  var DEV_ICON = { pc: ICONS.dev_pc, mobile: ICONS.dev_mobile, android: ICONS.dev_android };
  var PAGE_SIZE = 20;
  // 累积分页状态：loadedRows 为已加载全部行，nextCursor/hasMore 驱动「加载更多」
  var loadedRows = [];
  var nextCursor = null;
  var hasMore = false;
  var totalCount = 0;
  var loading = false;
  // 登录时间为 UTC Unix 秒，按站点时区偏移展示（与 fmtDbTime 同口径）
  function fmtLoginTime(sec) {
    if (!sec) return '时间未知';
    var off = (typeof window.__TZ_OFFSET__ === 'number' && isFinite(window.__TZ_OFFSET__)) ? window.__TZ_OFFSET__ : 8;
    var d = new Date(sec * 1000 + off * 3600 * 1000);
    var p = function(n){ return (n < 10 ? '0' : '') + n; };
    return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) +
      ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }
  function rowHtml(s) {
    var kick = s.current ? '' : '<button type="button" class="devl-kick" data-kick="' + esc(s.token) + '" aria-label="踢出 ' + esc(s.device_label) + '">踢出</button>';
    return '<div class="devl-row">'
      + '<span class="devl-ic" aria-hidden="true">' + (DEV_ICON[s.device] || ICONS.dev_pc) + '</span>'
      + '<div class="devl-main">'
      + '<div class="devl-title">' + esc(s.device_label)
      + (s.current ? '<span class="devl-now">当前设备</span>' : '') + '</div>'
      + '<div class="devl-sub">' + (s.ip ? esc(s.ip) : 'IP 未知') + ' · ' + fmtLoginTime(s.login_at) + '</div>'
      + '</div>' + kick + '</div>';
  }
  function renderSessions() {
    var cntEl = document.getElementById('loginSessionCount');
    if (cntEl) cntEl.textContent = totalCount ? '（' + totalCount + ' 台在线）' : '';
    if (!loadedRows.length) { listBox.innerHTML = '<div class="devl-empty">暂无在线会话</div>'; return; }
    var html = '<div class="devl-group">' + loadedRows.map(rowHtml).join('') + '</div>';
    if (hasMore) html += '<button type="button" class="btn sm gray devl-more" id="loginLoadMore">加载更多</button>';
    listBox.innerHTML = html;
  }
  // reset=true 回到第一页（首次加载、踢出后）；false 为追加下一页
  async function loadSessions(reset) {
    if (loading) return;
    loading = true;
    try {
      if (reset) { loadedRows = []; nextCursor = null; hasMore = false; }
      var path = '/api/auth/sessions?limit=' + PAGE_SIZE
        + (nextCursor ? '&cursor=' + encodeURIComponent(nextCursor) : '');
      var d = await api(path);
      if (reset && limitEl && !limitEl.matches(':focus')) {
        limitEl.value = ['multi', 'single', 'three'].indexOf(d.mode) >= 0 ? d.mode : 'multi';
        limitEl.dataset.prev = limitEl.value;
      }
      totalCount = typeof d.total === 'number' ? d.total : (d.sessions || []).length;
      // 按 token 去重合并，防翻页期间列表漂移产生重复行
      var seen = {};
      loadedRows.forEach(function(r){ seen[r.token] = 1; });
      (d.sessions || []).forEach(function(r){
        if (!seen[r.token]) { loadedRows.push(r); seen[r.token] = 1; }
      });
      nextCursor = d.next_cursor || null;
      hasMore = !!d.has_more;
      renderSessions();
    } catch(e) {
      if (reset) listBox.innerHTML = '<div class="devl-empty">会话列表加载失败</div>';
      else showToast(e.message, false);
    } finally { loading = false; }
  }
  limitEl.addEventListener('change', async function(){
    var prev = limitEl.dataset.prev || 'multi';
    try {
      await api('/api/auth/login-limit', { method: 'PUT', body: { mode: limitEl.value } });
      limitEl.dataset.prev = limitEl.value;
      showToast('登录限制已保存', true);
    } catch(err) {
      limitEl.value = prev;
      showToast(err.message, false);
    }
  });
  // 事件委托：加载更多 / 踢出（踢出成功后重置回第一页）
  listBox.addEventListener('click', async function(e){
    if (e.target.closest('#loginLoadMore')) { loadSessions(false); return; }
    var btn = e.target.closest('[data-kick]');
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    try {
      await api('/api/auth/sessions/' + encodeURIComponent(btn.dataset.kick), { method: 'DELETE' });
      showToast('已踢出该设备', true);
      await loadSessions(true);
    } catch(err) {
      btn.disabled = false;
      showToast(err.message, false);
    }
  });
  loadSessions(true);
})();

// ===== 邮箱绑定/换绑（收起态一行；点开竖向两步：发码 → 填码确认） =====
(function(){
  var box = document.getElementById('emailCard');
  if (!box) return;
  var pfEmail = document.getElementById('pfEmail');
  var pfEmailCode = document.getElementById('pfEmailCode');
  var pfEmailCur = document.getElementById('pfEmailCur');
  var pfEmailForm = document.getElementById('pfEmailForm');
  var pfEmailEdit = document.getElementById('pfEmailEdit');
  function openForm(){
    pfEmailForm.style.display = 'block';
    setTimeout(function(){ pfEmail.focus(); }, 0);
  }
  function closeForm(){
    pfEmailForm.style.display = 'none';
    pfEmail.value = '';
    pfEmailCode.value = '';
  }
  pfEmailEdit.addEventListener('click', openForm);
  document.getElementById('pfEmailCancel').addEventListener('click', closeForm);
  window.bindEmailCodeBtn(document.getElementById('pfSendCode'), {
    purpose: 'bind',
    email: function(){ return pfEmail.value; },
    msg: function(t, ok){ showMsg(msg, t, ok); }
  });
  document.getElementById('pfBindBtn').addEventListener('click', async function(){
    var emailVal = pfEmail.value.trim();
    var codeVal = pfEmailCode.value.trim();
    if (!emailVal) { showMsg(msg, '请输入要绑定的邮箱', false); return; }
    if (!codeVal) { showMsg(msg, '请填写邮箱验证码', false); return; }
    try {
      var r = await api('/api/auth/email', { method: 'PUT', body: { email: emailVal, code: codeVal }});
      pfEmailCur.textContent = r.email;
      pfEmailEdit.textContent = '更换邮箱';
      closeForm();
      showMsg(msg, '邮箱已绑定', true);
    } catch(err){ showMsg(msg, err.message, false); }
  });
})();

// ===== 每日勉励卡（用户私有座右铭，a=极光能量默认 / c=手账打气） =====
// 正文字数：去除行内样式标记后按码点计数（与后端 mottoPlainLen、卡片字号分档同一口径）
function mottoPlainLen(s) {
  // 注意：本函数处于模板字符串内，正则反斜杠必须双写（\\* 才是页面脚本里的 \*）
  return Array.from(String(s).replace(/\\*\\*|~~|__|\\+\\+|\\[f:y\\]|\\[\\/f\\]|~/g, '')).length;
}
var mottoInput = document.getElementById('mottoInput');
var mottoStyle = 'a';
if (mottoInput) {
  var mottoCount = document.getElementById('mottoCount');
  function mottoUpdateCount(){
    var n = mottoPlainLen(mottoInput.value);
    mottoCount.textContent = n + '/80（样式标记不计）';
    mottoCount.style.color = n > 80 ? 'var(--danger)' : '';
  }
  mottoInput.addEventListener('input', mottoUpdateCount);
  // 手机端随内容自动增高（封顶 200px 后才内部滚动；80 字正文约 4-5 行不会到顶），PC 保留 resize:vertical
  function mottoAutoGrow(){
    if (window.innerWidth > 640) return;
    mottoInput.style.height = 'auto';
    mottoInput.style.height = Math.min(mottoInput.scrollHeight, 200) + 'px';
  }
  mottoInput.addEventListener('input', mottoAutoGrow);
  window.__mottoAutoGrow = mottoAutoGrow;   // profile 回填后经 window 桥初始化高度
  // 行内标记工具栏：选中文字包标记；无选中时插入占位「文字」并选中，方便直接改写
  var MOTTO_TAGS = { b:['**','**'], s:['~~','~~'], u:['__','__'], w:['~','~'], big:['++','++'], font:['[f:y]','[/f]'] };
  var mottoTb = document.getElementById('mottoToolbar');
  if (mottoTb) mottoTb.addEventListener('click', function(e){
    var btn = e.target.closest && e.target.closest('button[data-tag]');
    if (!btn) return;
    var pair = MOTTO_TAGS[btn.dataset.tag];
    if (!pair) return;
    var start = mottoInput.selectionStart || 0, end = mottoInput.selectionEnd || 0;
    var val = mottoInput.value;
    var selected = val.slice(start, end) || '文字';
    mottoInput.value = val.slice(0, start) + pair[0] + selected + pair[1] + val.slice(end);
    mottoInput.focus();
    mottoInput.setSelectionRange(start + pair[0].length, start + pair[0].length + selected.length);
    mottoUpdateCount();
  });
  document.getElementById('mottoStyles').addEventListener('click', function(e){
    var b = e.target.closest('.motto-style');
    if (!b) return;
    mottoStyle = b.dataset.style;
    this.querySelectorAll('.motto-style').forEach(function(x){ x.classList.toggle('on', x === b); });
  });
  // 收集三设备频率（缺省/非法由后端再兜一次 daily）
  function mottoFreqBody(){
    return {
      pc: (document.getElementById('mottoFreqPc')||{}).value || 'daily',
      mobile: (document.getElementById('mottoFreqMobile')||{}).value || 'daily',
      app: (document.getElementById('mottoFreqApp')||{}).value || 'daily'
    };
  }
  // 频率下拉切换即保存（带当前文案/风格，避免覆盖）
  var freqBox = document.getElementById('mottoFreqBox');
  if (freqBox) freqBox.addEventListener('change', async function(){
    var text = mottoInput.value.trim();
    if (mottoPlainLen(text) > 80) { showMsg(msg, '座右铭正文超过 80 字，请先修改正文', false); return; }
    try {
      await api('/api/auth/motto', { method: 'PUT', body: { motto: text, style: mottoStyle, freq: mottoFreqBody() } });
      showMsg(msg, '展示频率已保存', true);
    } catch(err) { showMsg(msg, err.message, false); }
  });
  // 保存：同风格时即时更新本页已直出卡片的文案；跨风格/首次填写由刷新统一呈现
  document.getElementById('mottoSave').addEventListener('click', async function(){
    var text = mottoInput.value.trim();
    if (mottoPlainLen(text) > 80) { showMsg(msg, '座右铭正文最多 80 个字（样式标记不计入）', false); mottoUpdateCount(); return; }
    try {
      await api('/api/auth/motto', { method: 'PUT', body: { motto: text, style: mottoStyle, freq: mottoFreqBody() } });
      var ov = document.getElementById('mottoOverlay');
      if (ov && text && ov.classList.contains('is-' + mottoStyle)) {
        var q = ov.querySelector('.motto-quote');
        q.textContent = text;
        q.setAttribute('data-len', Array.from(text).length <= 14 ? 's' : (Array.from(text).length <= 30 ? 'm' : 'l'));
      }
      showMsg(msg, text ? '勉励卡已保存' : '已清空，明天起不再展示卡片', true);
    } catch(err) { showMsg(msg, err.message, false); }
  });
  // 预览：先保存再刷新，用 sessionStorage 通知新页面打开卡片（覆盖今天已读、DOM 未直出等情况）
  document.getElementById('mottoPreview').addEventListener('click', async function(){
    var text = mottoInput.value.trim();
    if (!text) { showMsg(msg, '请先填写一句座右铭', false); return; }
    if (mottoPlainLen(text) > 80) { showMsg(msg, '座右铭正文最多 80 个字（样式标记不计入）', false); mottoUpdateCount(); return; }
    try {
      await api('/api/auth/motto', { method: 'PUT', body: { motto: text, style: mottoStyle, freq: mottoFreqBody() } });
      sessionStorage.setItem('mottoPreview', '1');
      sessionStorage.setItem('mottoPreviewScroll', String(window.scrollY || window.pageYOffset || 0));
      location.reload();
    } catch(err) { showMsg(msg, err.message, false); }
  });
  // 刷新后若带预览标记，自动打开服务端按最新数据直出的卡片
  if (sessionStorage.getItem('mottoPreview') === '1') {
    sessionStorage.removeItem('mottoPreview');
    var mottoPreviewY = parseInt(sessionStorage.getItem('mottoPreviewScroll') || '0', 10) || 0;
    sessionStorage.removeItem('mottoPreviewScroll');
    setTimeout(function(){
      window.scrollTo(0, mottoPreviewY);   // 手机 reload 常丢失滚动位置，弹卡前先还原（卡为全屏，用户无感）
      if (window.__mottoPreview) window.__mottoPreview();
    }, 350);
  }
}
document.getElementById('pwdForm').addEventListener('submit', async function(e){
  e.preventDefault();
  var np = document.getElementById('pwNew').value;
  if (np !== document.getElementById('pwNew2').value) { showMsg(msg, '两次输入的新密码不一致', false); return; }
  try {
    await api('/api/auth/password', { method:'PUT', body:{
      oldPassword: document.getElementById('pwOld').value,
      newPassword: np
    }});
    showMsg(msg, '密码已修改', true);
    document.getElementById('pwOld').value = ''; document.getElementById('pwNew').value = ''; document.getElementById('pwNew2').value = '';
  } catch(err){ showMsg(msg, err.message, false); }
});
// ===== 家庭数据共享 =====
var DS_MODS = [ {k:'fund',name:'基金持仓'}, {k:'weight',name:'体重'}, {k:'asset',name:'资产'}, {k:'todo',name:'待办'} ];
function dsModNames(arr){ return DS_MODS.filter(function(m){ return arr.indexOf(m.k)>=0; }).map(function(m){ return m.name; }).join('、'); }
async function loadDataShare(){
  var box = document.getElementById('dataShareBox');
  if (!box) return;
  var mine = [], invites = [];
  try {
    mine = (await api('/api/share/mine')).shares || [];
    invites = (await api('/api/share/invites')).invites || [];
  } catch(e){ box.innerHTML = '<p class="muted" style="font-size:12px;color:var(--danger);">加载失败：' + esc(e.message) + '</p>'; return; }
  var h = '';
  // 我发起的共享
  h += '<div style="padding:10px;background:var(--surface-2);border-radius:6px;margin-bottom:12px;">';
  h += '<div style="font-weight:600;margin-bottom:6px;">我发起的共享</div>';
  h += '<div style="margin-bottom:8px;">';
  DS_MODS.forEach(function(m){
    // label 用 inline-flex 横排; checkbox 显式重置全局 input 的 width:100%/padding/margin-bottom, 否则方框与文字错位换行
    h += '<label style="display:inline-flex;align-items:center;gap:6px;font-weight:normal;font-size:13px;margin:0 16px 8px 0;white-space:nowrap;">'
      + '<input type="checkbox" class="ds-mod" value="'+m.k+'" style="width:auto;min-width:0;height:auto;margin:0;padding:0;flex:none;">'
      + m.name + '</label>';
  });
  h += '</div>';
  h += '<div class="row" style="align-items:center;"><input id="dsNote" placeholder="备注（可选，如：咱家账本）" style="flex:1;"> <button class="btn sm" id="dsCreate">生成共享码</button></div>';
  invites.forEach(function(inv){
    h += '<div style="margin-top:10px;padding:8px;border:1px solid var(--border);border-radius:6px;' + (inv.revoked ? 'opacity:.55;' : '') + '">';
    h += '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">';
    h += '<code style="font-size:15px;font-weight:700;letter-spacing:1px;">' + esc(inv.code) + '</code>';
    h += '<span class="muted" style="font-size:12px;">' + esc(dsModNames(inv.modules)) + (inv.note ? ' · ' + esc(inv.note) : '') + (inv.revoked ? ' · 已撤销' : '') + '</span>';
    h += '</div>';
    if (!inv.revoked) {
      h += '<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px;">';
      h += '<button class="btn sm" onclick="dsCopyLink(\\'' + inv.code + '\\')">复制加入链接</button>';
      h += '<button class="btn sm gray" onclick="dsResetInvite(' + inv.id + ')">重置码</button>';
      h += '<button class="btn sm danger" onclick="dsRevokeInvite(' + inv.id + ')">撤销邀请</button>';
      h += '</div>';
    }
    var active = inv.members.filter(function(m){ return m.active; });
    if (active.length) {
      h += '<div style="margin-top:6px;font-size:13px;">成员：' + active.map(function(m){
        return esc(m.nickname) + ' <button class="btn sm danger" style="padding:0 6px;font-size:11px;" onclick="dsKick(' + m.id + ')">移出</button>';
      }).join(' &nbsp;') + '</div>';
    }
    h += '</div>';
  });
  h += '</div>';
  // 加入共享
  h += '<div style="padding:10px;background:var(--surface-2);border-radius:6px;">';
  h += '<div style="font-weight:600;margin-bottom:6px;">加入共享</div>';
  h += '<div class="row" style="align-items:center;"><input id="dsJoinCode" placeholder="输入家人给的共享码" style="flex:1;letter-spacing:1px;"> <button class="btn sm" id="dsJoin">加入</button></div>';
  if (mine.length) {
    h += '<div style="margin-top:8px;font-size:13px;">我已加入：' + mine.map(function(s){
      return esc(s.owner_name) + '（' + esc(dsModNames(s.modules)) + '） <button class="btn sm gray" style="padding:0 6px;font-size:11px;" onclick="dsLeave(' + s.member_id + ')">退出</button>';
    }).join(' &nbsp;') + '</div>';
  }
  h += '</div>';
  box.innerHTML = h;

  // 一人一码: 已有有效邀请时回显勾选模块/备注, 按钮变为"保存并换新码"
  var activeInv = invites.filter(function(i){ return !i.revoked; })[0];
  var dsBtn = document.getElementById('dsCreate');
  if (dsBtn) dsBtn.textContent = activeInv ? '保存并换新码' : '生成共享码';
  if (activeInv) {
    box.querySelectorAll('.ds-mod').forEach(function(c){ c.checked = activeInv.modules.indexOf(c.value) >= 0; });
    var noteEl = document.getElementById('dsNote');
    if (noteEl) noteEl.value = activeInv.note || '';
  }

  document.getElementById('dsCreate').addEventListener('click', async function(){
    var mods = Array.prototype.map.call(box.querySelectorAll('.ds-mod:checked'), function(c){ return c.value; });
    if (!mods.length) { showMsg(msg, '请至少勾选一个模块', false); return; }
    try {
      var r = await api('/api/share/invites', { method:'POST', body:{ modules: mods, note: document.getElementById('dsNote').value } });
      showMsg(msg, (r.updated ? '共享码已更新，旧码已失效：' : '共享码已生成：') + r.code, true);
      loadDataShare();
    } catch(e){ showMsg(msg, e.message, false); }
  });
  document.getElementById('dsJoin').addEventListener('click', function(){ dsDoJoin(); });
  document.getElementById('dsJoinCode').addEventListener('keydown', function(e){ if (e.key === 'Enter') { e.preventDefault(); dsDoJoin(); } });
  // 链接 ?join=code 落地自动加入
  var jc = new URLSearchParams(location.search).get('join');
  if (jc) dsDoJoin(jc.trim());
}
async function dsDoJoin(presetCode){
  var code = (typeof presetCode === 'string' ? presetCode : ((document.getElementById('dsJoinCode')||{}).value || '')).trim();
  if (!code) { showMsg(msg, '请输入共享码', false); return; }
  try {
    var r = await api('/api/share/join', { method:'POST', body:{ code: code } });
    showMsg(msg, r.message, true);
    if (typeof presetCode === 'string') {
      try { history.replaceState(null, '', location.pathname); } catch(e){}
      var el = document.getElementById('dsJoinCode'); if (el) el.value = '';
    }
    loadDataShare();
  } catch(e){ showMsg(msg, e.message, false); }
}
window.dsCopyLink = function(code){
  var link = location.origin + '/settings?join=' + code;
  var done = function(){ showMsg(msg, '已复制加入链接', true); };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(done, function(){ dsFallbackCopy(link, done); });
      return;
    }
  } catch(e){}
  dsFallbackCopy(link, done);
};
function dsFallbackCopy(text, done){
  var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
  try { document.execCommand('copy'); done(); } catch(e){ showMsg(msg, '请手动复制：' + text, false); }
  document.body.removeChild(t);
}
window.dsResetInvite = function(id){
  confirmModal('重置共享码', '重置后旧码立即失效（已加入的成员不受影响）。确认？', async function(){
    try { var r = await api('/api/share/invites/' + id + '/reset', { method:'POST' }); showMsg(msg, '新共享码：' + r.code, true); loadDataShare(); }
    catch(e){ alertModal(e.message, { ok:false }); }
  });
};
window.dsRevokeInvite = function(id){
  confirmModal('撤销共享邀请', '撤销后旧码失效，且已加入的全部成员将被移出（不影响任何人已录入的数据）。确认？', async function(){
    try { await api('/api/share/invites/' + id + '/revoke', { method:'POST' }); showMsg(msg, '邀请已撤销', true); loadDataShare(); }
    catch(e){ alertModal(e.message, { ok:false }); }
  });
};
window.dsKick = function(memberId){
  confirmModal('移出成员', '确定把该成员移出共享？（不影响已录入的数据）', async function(){
    try { await api('/api/share/members/' + memberId, { method:'DELETE' }); showMsg(msg, '已移出', true); loadDataShare(); }
    catch(e){ alertModal(e.message, { ok:false }); }
  });
};
window.dsLeave = function(memberId){
  confirmModal('退出共享', '退出后你将不再看到该共享数据（可凭原码重新加入）。确认？', async function(){
    try { await api('/api/share/members/' + memberId, { method:'DELETE' }); showMsg(msg, '已退出共享', true); loadDataShare(); }
    catch(e){ alertModal(e.message, { ok:false }); }
  });
};
loadDataShare();
`;

// 初始化超管页 JS
const SETUP_JS = `
var form = document.getElementById('setupForm');
var msg = document.getElementById('msg');
var tokenField = document.getElementById('tokenField');
(async function() {
  try {
    var st = await api('/api/auth/setup-status');
    if (!st.needSetup) {
      showMsg(msg, '系统已初始化，正在跳转登录...', true);
      setTimeout(function(){ navTo('/login'); }, 1500);
      form.style.display = 'none';
      return;
    }
    if (st.tokenRequired) tokenField.style.display = 'block';
  } catch (err) { showMsg(msg, err.message, false); }
})();
form.addEventListener('submit', async function(e) {
  e.preventDefault();
  try {
    await api('/api/auth/bootstrap', { method: 'POST', body: {
      username: document.getElementById('su').value,
      password: document.getElementById('sp').value,
      token: document.getElementById('st') ? document.getElementById('st').value : undefined
    }});
    showMsg(msg, '超管创建成功，正在跳转登录...', true);
    setTimeout(function(){ navTo('/login'); }, 1500);
  } catch (err) { showMsg(msg, err.message, false); }
});
`;

// 超管用户管理 JS
const ADMIN_JS = `
bindLogout();
bindModal();
var tbody = document.getElementById('userTbody');
var detail = document.getElementById('detail');
var _adminMeId = null;
var allUsers = [];
var userKeyword = '';
api('/api/auth/me').then(function(m){ _adminMeId = m.user ? m.user.id : m.id; }).catch(function(){});

// DB 时间(datetime('now') 存 UTC)统一按配置时区显示: 复用 COMMON_JS 的 fmtDbTime(与顶栏时钟同口径); 空值显示破折号
function fmtUTC2CN(s) {
  var t = fmtDbTime(s);
  return t ? t : '<span class="muted">—</span>';
}

async function loadUsers() {
  try {
    // 先拿当前超管 id，用于隐藏自己的删除按钮（后端也硬拦）
    if (_adminMeId == null) {
      try { var me = await api('/api/auth/me'); _adminMeId = me.user ? me.user.id : me.id; } catch(e) {}
    }
    var data = await api('/api/admin/users');
    allUsers = data.users || [];
    renderUsers();
  } catch (err) { alertModal(err.message, {ok:false}); if (err.message.indexOf('权限') >= 0 || err.message.indexOf('登录') >= 0) navTo('/login'); }
}
// 用户检索：纯前端按 ID/用户名/昵称/邮箱小写子串过滤，件数显示「n / 共 m」；用户量小且列表本就全量返回
function renderUsers() {
  var kw = userKeyword.trim().toLowerCase();
  var list = allUsers;
  if (kw) {
    list = allUsers.filter(function(u) {
      return String(u.id).indexOf(kw) >= 0 ||
        (u.username || '').toLowerCase().indexOf(kw) >= 0 ||
        (u.nickname || '').toLowerCase().indexOf(kw) >= 0 ||
        (u.email || '').toLowerCase().indexOf(kw) >= 0;
    });
  }
  document.getElementById('userCount').textContent = kw
    ? (list.length + ' / 共 ' + allUsers.length)
    : ('共 ' + allUsers.length + ' 人');
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="10" class="muted cell-empty" style="text-align:center;padding:30px;">没有匹配的用户</td></tr>';
    return;
  }
  tbody.innerHTML = list.map(function(u) {
      return '<tr>' +
        '<td data-label="ID">' + u.id + '</td>' +
        '<td data-label="用户名">' + esc(u.username) + '</td>' +
        '<td data-label="昵称">' + esc(u.nickname || u.username) + '</td>' +
        '<td data-label="邮箱">' + (u.email ? esc(u.email) : '<span class="muted">—</span>') + '</td>' +
        '<td data-label="角色"><span class="tag ' + u.role + '">' + (u.role === 'admin' ? '超管' : '用户') + '</span></td>' +
        '<td data-label="状态"><span class="tag ' + u.status + '">' + (u.status === 'active' ? '正常' : '禁用') + '</span></td>' +
        '<td data-label="创建时间">' + fmtUTC2CN(u.created_at) + '</td>' +
        '<td data-label="最后登录">' + fmtUTC2CN(u.last_login_at) + '</td>' +
        '<td data-label="最后免密">' + fmtUTC2CN(u.last_public_at) + '</td>' +
        '<td data-label="操作"><div class="dropdown">' +
          '<button class="btn sm" onclick="toggleDropdown(this)">⋯ 操作</button>' +
          '<div class="dropdown-menu">' +
            '<button onclick="viewUser(' + u.id + ')">查看</button>' +
            '<button onclick="impersonate(' + u.id + ",'" + esc(u.username).replace(/'/g,'') + "'" + ')">切换身份</button>' +
            '<button onclick="editNick(' + u.id + ",'" + esc(u.nickname||u.username).replace(/'/g,'') + "'" + ')">改昵称</button>' +
            '<button onclick="resetPwd(' + u.id + ",'" + esc(u.username).replace(/'/g,'') + "'" + ')">重置密码</button>' +
            '<button onclick="toggleRole(' + u.id + ",'" + u.role + "'" + ')">' + (u.role === 'admin' ? '降为用户' : '升为超管') + '</button>' +
            '<button class="danger" onclick="toggleStatus(' + u.id + ",'" + u.status + "'" + ')">' + (u.status === 'active' ? '禁用' : '启用') + '</button>' +
            (u.id === _adminMeId ? '' : '<button class="danger" onclick="deleteUserRow(' + u.id + ",'" + esc(u.nickname||u.username).replace(/'/g,'') + "'" + ')">删除用户</button>') +
          '</div>' +
        '</div></td></tr>';
  }).join('');
}
async function viewUser(id) {
  try {
    var d = await api('/api/admin/users/' + id);
    detail.style.display = 'block';
    detail.innerHTML = '<h2>用户 #' + d.user.id + ' · ' + esc(d.user.username) + ' 数据汇总</h2>' +
      '<div class="grid-stats">' +
      '<div class="stat"><div class="num">' + d.summary.monitorCount + '</div><div class="lbl">监控任务</div></div>' +
      '<div class="stat"><div class="num">' + d.summary.channelCount + '</div><div class="lbl">通知渠道</div></div>' +
      '<div class="stat"><div class="num">' + d.summary.fundCount + '</div><div class="lbl">基金持仓</div></div>' +
      '<div class="stat"><div class="num">' + d.summary.memberCount + '</div><div class="lbl">体重成员</div></div>' +
      '</div>' +
      '<h2 style="font-size:15px;margin-top:16px;">重置免密链接</h2>' +
      '<p class="muted" style="font-size:12px;">重置后该用户对应模块的全部旧免密链接立即失效。</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">' +
        '<button class="btn sm gray" onclick="adminResetShare(' + d.user.id + ",'fund'" + ')">基金</button>' +
        '<button class="btn sm gray" onclick="adminResetShare(' + d.user.id + ",'weight'" + ')">体重</button>' +
        '<button class="btn sm gray" onclick="adminResetShare(' + d.user.id + ",'asset'" + ')">资产</button>' +
        '<button class="btn sm gray" onclick="adminResetShare(' + d.user.id + ",'todo'" + ')">待办</button>' +
      '</div>';
    detail.scrollIntoView({ behavior: 'smooth' });
  } catch (err) { alertModal(err.message, {ok:false}); }
}
window.adminResetShare = async function(userId, module){
  var names = { fund:'基金', weight:'体重', asset:'资产', todo:'待办' };
  confirmModal('重置免密链接', '确认重置该用户「' + (names[module]||module) + '」的全部免密链接？旧链接将立即失效。', async function(){
    try {
      var r = await api('/api/admin/share/reset/' + module + '/' + userId, { method:'POST' });
      alertModal(r.message);
    } catch(err){ alertModal(err.message, {ok:false}); }
  });
};
async function toggleRole(id, cur) {
  var role = cur === 'admin' ? 'user' : 'admin';
  confirmModal('修改角色', '确认修改角色为 ' + role + ' ?', async function(){
    try { await api('/api/admin/users/' + id + '/role', { method: 'PUT', body: { role: role } }); loadUsers(); }
    catch (err) { alertModal(err.message, {ok:false}); }
  });
}
async function toggleStatus(id, cur) {
  var status = cur === 'active' ? 'disabled' : 'active';
  confirmModal('修改状态', '确认修改状态为 ' + status + ' ?', async function(){
    try { await api('/api/admin/users/' + id + '/status', { method: 'PUT', body: { status: status } }); loadUsers(); }
    catch (err) { alertModal(err.message, {ok:false}); }
  });
}
window.deleteUserRow = function(id, name){
  confirmModal('删除用户：' + name,
    '将永久删除该账号及其全部数据（基金/体重/资产/待办、通知渠道、共享关系、上传的文件与附件），不可恢复。其好友与家庭成员页面会自动摘掉该用户。建议删除前先到「备份恢复」导出全量数据。确认删除？',
    async function(){
      try {
        var r = await api('/api/admin/users/' + id, { method: 'DELETE' });
        alertModal(r.message || '已删除');
        loadUsers();
      } catch (err) { alertModal(err.message, { ok: false }); }
    });
};
async function impersonate(id, name) {
  confirmModal('切换身份', '确认切换到 ' + name + ' 的身份浏览?', async function(){
    try { await api('/api/admin/users/' + id + '/impersonate', { method: 'POST' }); navTo('/dashboard'); }
    catch (err) { alertModal(err.message, {ok:false}); }
  });
}
function resetPwd(id, name) {
  openModal('重置密码 · ' + name,
    '<p class="muted">留空则重置为默认密码 123456。</p>' +
    '<label for="rpPwd">新密码（可选，至少6位）</label><input id="rpPwd" type="text" placeholder="留空=123456">' +
    '<div style="margin-top:12px;"><button class="btn" id="rpConfirm">确认重置</button> ' +
    '<button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  document.getElementById('rpConfirm').addEventListener('click', async function(){
    var pwd = document.getElementById('rpPwd').value;
    try {
      var r = await api('/api/admin/users/' + id + '/password', { method: 'PUT', body: pwd ? { password: pwd } : {} });
      closeModal(); alertModal(r.message);
    } catch (err) { alertModal(err.message, {ok:false}); }
  });
}
function editNick(id, cur) {
  openModal('修改昵称',
    '<label for="enNick">昵称</label><input id="enNick" maxlength="32" value="' + cur + '">' +
    '<div style="margin-top:12px;"><button class="btn" id="enConfirm">保存</button> ' +
    '<button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  document.getElementById('enConfirm').addEventListener('click', async function(){
    try {
      var r = await api('/api/admin/users/' + id + '/nickname', { method: 'PUT', body: { nickname: document.getElementById('enNick').value } });
      closeModal(); alertModal(r.message); loadUsers();
    } catch (err) { alertModal(err.message, {ok:false}); }
  });
}
function newUser() {
  openModal('创建用户',
    '<label for="nuName">用户名（3-32位，登录用）</label><input id="nuName">' +
    '<label for="nuNick">昵称（显示用，可选）</label><input id="nuNick" placeholder="留空则同用户名">' +
    '<label for="nuPwd">密码（留空=123456）</label><input id="nuPwd" type="text" placeholder="留空=123456">' +
    '<label for="nuRole">角色</label><select id="nuRole"><option value="user">用户</option><option value="admin">超管</option></select>' +
    '<div style="margin-top:12px;"><button class="btn" id="nuConfirm">创建</button> ' +
    '<button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  document.getElementById('nuConfirm').addEventListener('click', async function(){
    var payload = {
      username: document.getElementById('nuName').value.trim(),
      nickname: document.getElementById('nuNick').value.trim() || undefined,
      password: document.getElementById('nuPwd').value || undefined,
      role: document.getElementById('nuRole').value
    };
    try { var r = await api('/api/admin/users', { method: 'POST', body: payload }); closeModal(); alertModal(r.message); loadUsers(); }
    catch (err) { alertModal(err.message, {ok:false}); }
  });
}
window.viewUser = viewUser; window.toggleRole = toggleRole; window.toggleStatus = toggleStatus;
window.impersonate = impersonate; window.resetPwd = resetPwd; window.editNick = editNick;
var newUserBtn = document.getElementById('newUserBtn');
if (newUserBtn) newUserBtn.addEventListener('click', newUser);

// 全局时区设置
async function loadTimezone() {
  try {
    var d = await api('/api/admin/settings/timezone');
    document.getElementById('tzInput').value = d.tz_offset;
  } catch (err) { /* 忽略 */ }
}
var tzSave = document.getElementById('tzSave');
if (tzSave) tzSave.addEventListener('click', async function(){
  var stMsg = document.getElementById('stMsg');
  try {
    var r = await api('/api/admin/settings/timezone', { method: 'PUT', body: { tz_offset: document.getElementById('tzInput').value } });
    showMsg(stMsg, r.message || '已保存', true);
  } catch (err) { showMsg(stMsg, err.message, false); }
});
loadTimezone();

// 待办附件大小上限
(async function(){
  var inp = document.getElementById('attachMaxMbInput');
  if (!inp) return;
  var stMsg = document.getElementById('stMsg');
  try {
    var d = await api('/api/admin/settings/todo-attach-max-mb');
    inp.value = d.max_mb;
  } catch (err) { inp.value = 5; }
  var btn = document.getElementById('attachMaxMbSave');
  if (btn) btn.addEventListener('click', async function(){
    try {
      var r = await api('/api/admin/settings/todo-attach-max-mb', { method: 'PUT', body: { max_mb: parseInt(inp.value, 10) } });
      showMsg(stMsg, r.message || '已保存', true);
    } catch (err) { showMsg(stMsg, err.message, false); }
  });
})();

// 全局站点地址设置
async function loadBaseUrl() {
  try {
    var d = await api('/api/admin/settings/base-url');
    document.getElementById('baseUrlInput').value = d.base_url || '';
  } catch (err) { /* 忽略 */ }
}
var baseUrlSave = document.getElementById('baseUrlSave');
if (baseUrlSave) baseUrlSave.addEventListener('click', async function(){
  var stMsg = document.getElementById('stMsg');
  try {
    var r = await api('/api/admin/settings/base-url', { method: 'PUT', body: { base_url: document.getElementById('baseUrlInput').value } });
    document.getElementById('baseUrlInput').value = r.base_url || '';
    showMsg(stMsg, r.message || '已保存', true);
  } catch (err) { showMsg(stMsg, err.message, false); }
});
loadBaseUrl();

// 注册人数上限与满员提示词（提示词在弹窗内编辑，不铺在系统设置页）
var regLimitMsg = '';
async function loadRegisterLimit() {
  try {
    var d = await api('/api/admin/settings/register-limit');
    document.getElementById('regLimitInput').value = d.limit || 0;
    regLimitMsg = d.msg || '';
  } catch (err) { /* 忽略 */ }
}
var regLimitSave = document.getElementById('regLimitSave');
if (regLimitSave) regLimitSave.addEventListener('click', async function(){
  var stMsg = document.getElementById('stMsg');
  try {
    var r = await api('/api/admin/settings/register-limit', { method: 'PUT', body: {
      limit: document.getElementById('regLimitInput').value,
      msg: regLimitMsg
    }});
    document.getElementById('regLimitInput').value = r.limit;
    regLimitMsg = r.msg || '';
    showMsg(stMsg, r.message || '已保存', true);
  } catch (err) { showMsg(stMsg, err.message, false); }
});
var regLimitMsgBtn = document.getElementById('regLimitMsgBtn');
if (regLimitMsgBtn) regLimitMsgBtn.addEventListener('click', function(){
  openModal('满员提示词（支持 markdown）',
    '<div style="margin-bottom:10px;"><label for="rlmText">提示词内容（留空则使用默认文案）</label>' +
    '<textarea id="rlmText" data-autogrow style="width:100%;min-height:160px;padding:8px;" placeholder="支持 **粗体**、*斜体*、[文字](链接)、- 列表、# 标题"></textarea></div>' +
    '<div style="margin-bottom:10px;"><label id="lbl-rlmPreview">预览</label>' +
    '<div id="rlmPreview" style="border:1px solid var(--border);border-radius:8px;padding:10px 12px;min-height:60px;background:var(--surface-2);" role="group" aria-labelledby="lbl-rlmPreview"></div></div>' +
    '<div style="text-align:right;"><button class="btn gray" id="rlmCancel">取消</button> ' +
    '<button class="btn" id="rlmSave">保存提示词</button></div>', null, true);
  var ta = document.getElementById('rlmText');
  var pv = document.getElementById('rlmPreview');
  ta.value = regLimitMsg;
  function refreshPreview() {
    pv.innerHTML = ta.value.trim() ? renderMd(ta.value) : '<span class="muted">（留空时访客将看到默认提示文案）</span>';
  }
  refreshPreview();
  ta.addEventListener('input', refreshPreview);
  document.getElementById('rlmCancel').addEventListener('click', closeModal);
  document.getElementById('rlmSave').addEventListener('click', async function(){
    var stMsg = document.getElementById('stMsg');
    try {
      var r = await api('/api/admin/settings/register-limit', { method: 'PUT', body: {
        limit: document.getElementById('regLimitInput').value,
        msg: ta.value
      }});
      document.getElementById('regLimitInput').value = r.limit;
      regLimitMsg = r.msg || '';
      closeModal();
      showMsg(stMsg, r.message || '已保存', true);
    } catch (err) { showMsg(stMsg, err.message, false); }
  });
});
loadRegisterLimit();

// 系统邮件网关（邮箱验证码 / 找回密码）：token 不回显，留空保存=不修改
(async function(){
  var mgUrl = document.getElementById('mgUrl');
  if (!mgUrl) return;
  var stMsg = document.getElementById('stMsg');
  var mgToken = document.getElementById('mgToken');
  var mgTestTo = document.getElementById('mgTestTo');
  try {
    var d = await api('/api/admin/settings/mail-gateway');
    mgUrl.value = d.url || '';
    mgToken.placeholder = d.configured ? '已配置，留空=不修改' : '网关调用 Token';
  } catch (err) { /* 忽略 */ }
  document.getElementById('mgSave').addEventListener('click', async function(){
    try {
      var body = { url: mgUrl.value };
      if (mgToken.value) body.token = mgToken.value;
      var r = await api('/api/admin/settings/mail-gateway', { method: 'PUT', body: body });
      mgUrl.value = r.url || '';
      mgToken.value = '';
      mgToken.placeholder = r.configured ? '已配置，留空=不修改' : '网关调用 Token';
      showMsg(stMsg, r.message || '已保存', true);
    } catch (err) { showMsg(stMsg, err.message, false); }
  });
  document.getElementById('mgTest').addEventListener('click', async function(){
    if (!mgTestTo.value.trim()) { showMsg(stMsg, '请填写测试收件人', false); return; }
    try {
      var r = await api('/api/admin/settings/mail-gateway/test', { method: 'POST', body: { to: mgTestTo.value }});
      showMsg(stMsg, r.message || '已发送', true);
    } catch (err) { showMsg(stMsg, err.message, false); }
  });
})();

// 全站公告（弹窗内复用通用 Markdown 编辑器，含图片/附件上传）
var annContent = '', annUpdatedAt = '';
function annFmtTime(v){
  var n = parseInt(v, 10);
  if (!n) return '';
  var off = (typeof window.__TZ_OFFSET__ === 'number' && isFinite(window.__TZ_OFFSET__)) ? window.__TZ_OFFSET__ : 8;
  var d = new Date(n + off * 3600 * 1000);
  var p = function(x){ return (x < 10 ? '0' : '') + x; };
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
}
function annRefreshMeta(){
  var meta = document.getElementById('annMeta');
  var btn = document.getElementById('annEditBtn');
  if (!meta) return;
  if (annUpdatedAt) {
    meta.textContent = '已发布 · 更新于 ' + annFmtTime(annUpdatedAt) + '，所有登录用户可见。';
    if (btn) btn.textContent = '编辑公告';
  } else {
    meta.textContent = '当前未发布公告。';
    if (btn) btn.textContent = '发布公告';
  }
}
async function loadAnnouncement(){
  try {
    var d = await api('/api/admin/settings/announcement');
    annContent = d.content || '';
    annUpdatedAt = d.updated_at || '';
  } catch (err) { /* 忽略：保留未发布状态 */ }
  annRefreshMeta();
}
function annOpenEditor(){
  var has = !!(annContent && annContent.trim());
  openModal('全站公告',
    '<div style="margin-bottom:12px;"><textarea id="annEdText" rows="7" style="width:100%;" placeholder="支持 **粗体**、*斜体*、[文字](链接)、- 列表、# 标题，可上传图片/附件"></textarea></div>' +
    '<div id="annEdMsg" class="msg"></div>' +
    '<div style="text-align:right;margin-top:12px;">' +
      '<button type="button" class="btn gray" id="annEdCancel">取消</button> ' +
      (has ? '<button type="button" class="btn danger" id="annEdOff">下线</button> ' : '') +
      '<button type="button" class="btn" id="annEdPublish">保存并发布</button>' +
    '</div>', 'modal-mask--lg', true);
  var ta = document.getElementById('annEdText');
  // 公告仅超管可编辑：大小上限对超管豁免（maxMb:0=不限，服务端同样豁免）
  mountMarkdownEditor(ta, {
    maxMb: 0,
    upload: async function(file){
      var fd = new FormData();
      fd.append('file', file);
      fd.append('ref', 'announcement');
      // 裸 fetch 传 FormData（不经 api()：它固定 JSON 编码）；与基金策略编辑器同一上传通道
      var res = await fetch('/api/files/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
      var d = await res.json().catch(function(){ return {}; });
      if (!res.ok || !d.success) throw new Error(d.message || '上传失败');
      return d.attachment;
    }
  });
  ta.value = annContent || '';
  ta.dispatchEvent(new Event('input'));   // 同步预览分段
  document.getElementById('annEdCancel').addEventListener('click', closeModal);
  var offBtn = document.getElementById('annEdOff');
  if (offBtn) offBtn.addEventListener('click', function(){
    confirmModal('下线公告', '确定下线当前公告？下线后所有用户将不再看到该公告，之后可以重新发布。', async function(){
      try {
        var r = await api('/api/admin/settings/announcement', { method: 'PUT', body: { content: '' } });
        annContent = r.content || '';
        annUpdatedAt = r.updated_at || '';
        annRefreshMeta();
        showToast(r.message || '公告已下线', true);
      } catch (e) { showToast(e.message, false); }
    });
  });
  document.getElementById('annEdPublish').addEventListener('click', async function(){
    var btn = this;
    if (btn.disabled) return;
    if (!ta.value.trim()) { showToast('内容为空：请填写公告内容，或点「下线」撤销当前公告', false); return; }
    btn.disabled = true;
    try {
      var r = await api('/api/admin/settings/announcement', { method: 'PUT', body: { content: ta.value } });
      annContent = r.content || '';
      annUpdatedAt = r.updated_at || '';
      closeModal();
      annRefreshMeta();
      showToast(r.message || '公告已发布', true);
    } catch (e) {
      var em = document.getElementById('annEdMsg');
      if (em) showMsg(em, e.message, false); else showToast(e.message, false);
    } finally { btn.disabled = false; }
  });
}
var annEditBtn = document.getElementById('annEditBtn');
if (annEditBtn) {
  annEditBtn.addEventListener('click', annOpenEditor);
  loadAnnouncement();
}

// ============ 数据备份与恢复（仅超管页）============
var bkExport = document.getElementById('bkExport');
if (bkExport) bkExport.addEventListener('click', async function(){
  if (bkExport.disabled) return;
  bkExport.disabled = true;
  showLoading('正在导出全量数据…');
  try {
    // 用 fetch 拿 Blob：等待期间显示全局遮罩（大数据量时有兜底进度条），完成后再触发下载
    var resp = await fetch('/api/admin/backup/export', { credentials: 'same-origin' });
    if (!resp.ok) {
      var em = '导出失败';
      try { var ej = await resp.json(); if (ej && ej.message) em = ej.message; } catch (_) {}
      throw new Error(em);
    }
    var blob = await resp.blob();
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    var cd = resp.headers.get('Content-Disposition') || '';
    var fm = /filename="?([^"]+)"?/.exec(cd);
    a.download = fm ? fm[1] : ('backup-' + new Date().toISOString().slice(0, 10) + '.json');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
    showMsg(document.getElementById('bkMsg'), '导出完成，已开始下载', true);
  } catch (err) {
    err = netError(err);
    showMsg(document.getElementById('bkMsg'), err.message || '导出失败', false);
  } finally {
    hideLoading();
    bkExport.disabled = false;
  }
});
var bkImport = document.getElementById('bkImport');
if (bkImport) bkImport.addEventListener('click', async function(){
  var bkMsg = document.getElementById('bkMsg');
  var fileEl = document.getElementById('bkFile');
  var file = fileEl && fileEl.files && fileEl.files[0];
  if (!file) { showMsg(bkMsg, '请先选择备份文件（.json）', false); return; }
  var data;
  try {
    data = JSON.parse(await file.text());
  } catch (e) { showMsg(bkMsg, '文件解析失败：不是合法 JSON', false); return; }
  if (!data || data.format !== 'cron-day-report-backup' || !data.tables) {
    showMsg(bkMsg, '文件格式不正确：不是本系统的备份文件', false); return;
  }
  // 危险操作二次确认：confirmModal 焦点默认落「取消」，文案保留换行（pre-line 生效）
  var _bkConfirm = await new Promise(function(resolve){
    confirmModal('导入备份（不可撤销）',
      '导入将【清空当前全部数据】并替换为备份内容，操作不可撤销！\\n完成后需重新登录。\\n\\n确定继续吗？',
      function(){ resolve(true); });
  });
  if (!_bkConfirm) return;
  bkImport.disabled = true;
  showLoading('正在导入并覆盖数据，数据量较大时请耐心等待，请勿关闭页面…');
  try {
    var r = await api('/api/admin/backup/import', { method: 'POST', body: data });
    hideLoading();
    showMsg(bkMsg, (r.message || '导入完成') + '，即将跳转登录页…', true);
    // users 表已被备份覆盖，当前会话可能失效，2 秒后跳登录页重新登录
    setTimeout(function(){ window.location.href = '/login'; }, 2000);
  } catch (err) {
    hideLoading();
    showMsg(bkMsg, err.message || '导入失败', false);
    bkImport.disabled = false;  // 失败恢复按钮，允许重试
  }
});

// ============ 系统数据自动备份（WebDAV，仅超管页）============
var wbSave = document.getElementById('wbSave');
if (wbSave) {
  // 整点/日期下拉由 JS 填充（星期 7 个选项服务端直出）
  function wbFillSelect(el, from, to, fmt) {
    for (var i = from; i <= to; i++) {
      var opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = fmt ? fmt(i) : String(i);
      el.appendChild(opt);
    }
  }
  wbFillSelect(document.getElementById('wbHour'), 0, 23, function(i){
    return String(i).padStart(2, '0') + ':00';
  });
  wbFillSelect(document.getElementById('wbMonthday'), 1, 31);

  // 周期切换: weekly 显示星期、monthly 显示日期
  function wbToggleFreq() {
    var freq = document.getElementById('wbFreq').value;
    document.getElementById('wbWeekdayWrap').style.display = freq === 'weekly' ? '' : 'none';
    document.getElementById('wbMonthdayWrap').style.display = freq === 'monthly' ? '' : 'none';
  }
  document.getElementById('wbFreq').addEventListener('change', wbToggleFreq);

  function wbFmtSize(n) {
    n = Number(n) || 0;
    if (n >= 1048576) return (n / 1048576).toFixed(2) + ' MB';
    if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
    return n + ' B';
  }

  // 拉配置与历史并渲染
  async function wbLoad() {
    var cfg = await api('/api/admin/backup/webdav');
    document.getElementById('wbEnabled').checked = cfg.enabled === '1';
    document.getElementById('wbUrl').value = cfg.url || '';
    document.getElementById('wbDir').value = cfg.dir || '';
    document.getElementById('wbUser').value = cfg.user || '';
    document.getElementById('wbPass').placeholder = cfg.hasPass ? '已设置，留空=不修改' : '密码';
    document.getElementById('wbFreq').value = cfg.freq || 'daily';
    document.getElementById('wbHour').value = String(cfg.hour);
    document.getElementById('wbWeekday').value = String(cfg.weekday);
    document.getElementById('wbMonthday').value = String(cfg.monthday);
    document.getElementById('wbKeep').value = String(cfg.keep);
    wbToggleFreq();

    var logs = await api('/api/admin/backup/webdav/logs');
    var lastOk = null, lastFail = null;
    (logs.rows || []).forEach(function(r){
      if (r.status === 'success' && !lastOk) lastOk = r;
      if (r.status === 'fail' && !lastFail) lastFail = r;
    });
    document.getElementById('wbLast').textContent =
      '上次成功：' + (lastOk ? (fmtDbTime(lastOk.created_at) + ' ' + lastOk.filename) : '无') +
      '　｜　上次失败：' + (lastFail ? (fmtDbTime(lastFail.created_at) + ' ' + (lastFail.error || '')) : '无');
  }

  wbSave.addEventListener('click', async function(){
    var body = {
      enabled: document.getElementById('wbEnabled').checked,
      url: document.getElementById('wbUrl').value,
      dir: document.getElementById('wbDir').value,
      user: document.getElementById('wbUser').value,
      freq: document.getElementById('wbFreq').value,
      hour: document.getElementById('wbHour').value,
      weekday: document.getElementById('wbWeekday').value,
      monthday: document.getElementById('wbMonthday').value,
      keep: document.getElementById('wbKeep').value
    };
    // 密码留空不传 = 不修改
    var pass = document.getElementById('wbPass').value;
    if (pass) body.pass = pass;
    try {
      await api('/api/admin/backup/webdav', { method: 'POST', body: body });
      showMsg(document.getElementById('wbMsg'), '设置已保存', true);
      await wbLoad();
    } catch (err) {
      showMsg(document.getElementById('wbMsg'), err.message || '保存失败', false);
    }
  });

  document.getElementById('wbTest').addEventListener('click', async function(){
    var btn = this;
    btn.disabled = true;
    var body = {
      url: document.getElementById('wbUrl').value,
      dir: document.getElementById('wbDir').value,
      user: document.getElementById('wbUser').value
    };
    var pass = document.getElementById('wbPass').value;
    if (pass) body.pass = pass;
    try {
      var r = await api('/api/admin/backup/webdav/test', { method: 'POST', body: body });
      showMsg(document.getElementById('wbMsg'),
        r.message || (r.success ? '连接成功' : '连接失败'), !!r.success);
    } catch (err) {
      showMsg(document.getElementById('wbMsg'), err.message || '测试失败', false);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('wbRunNow').addEventListener('click', async function(){
    var _wbConfirm = await new Promise(function(resolve){
      confirmModal('立即备份到 WebDAV',
        '立即向 WebDAV 上传一份全量备份，并按保留份数清理旧文件。\\n确定继续吗？',
        function(){ resolve(true); });
    });
    if (!_wbConfirm) return;
    var btn = this;
    btn.disabled = true;
    try {
      var r = await api('/api/admin/backup/webdav/run-now', { method: 'POST', body: {} });
      showMsg(document.getElementById('wbMsg'),
        r.success ? ('备份完成：' + (r.filename || '')) : ('备份失败：' + (r.error || '')),
        !!r.success);
      await wbLoad();
    } catch (err) {
      showMsg(document.getElementById('wbMsg'), err.message || '备份失败', false);
    } finally {
      btn.disabled = false;
    }
  });

  // 备份日志弹窗: 表格展示历史, 支持一键清空全部日志
  function wbLogsTableHtml(rows){
    var bodyHtml = (rows || []).map(function(r){
      var ok = r.status === 'success';
      return '<tr><td data-label="时间">' + fmtDbTime(r.created_at || '') + '</td><td data-label="文件">' + esc(r.filename || '') +
        '</td><td data-label="大小">' + (ok ? esc(wbFmtSize(r.size)) : '-') + '</td>' +
        '<td data-label="状态" style="color:' + (ok ? 'var(--ok)' : 'var(--danger)') + '">' +
        (ok ? '成功' : esc('失败：' + (r.error || ''))) + '</td></tr>';
    }).join('');
    return '<table><thead><tr><th>时间</th><th>文件</th><th>大小</th><th>状态</th></tr></thead>' +
      '<tbody>' + bodyHtml + '</tbody></table>';
  }
  async function wbOpenLogs(){
    var logs = await api('/api/admin/backup/webdav/logs');
    openModal('备份日志',
      wbLogsTableHtml(logs.rows) +
      '<div style="text-align:right;margin-top:14px;">' +
      '<button class="btn danger" id="wbLogClear" type="button">清空全部日志</button> ' +
      '<button class="btn gray" type="button" onclick="closeModal()">关闭</button></div>');
    document.getElementById('wbLogClear').addEventListener('click', function(){
      confirmModal('清空全部备份日志',
        '将删除全部备份执行历史记录（不影响 WebDAV 上已上传的备份文件）。\\n确认清空吗？',
        async function(){
          await api('/api/admin/backup/webdav/logs', { method: 'DELETE' });
          // confirm 已由 confirmModal 关闭，这里再关闭其下层的日志弹窗
          closeModal();
          showMsg(document.getElementById('wbMsg'), '备份日志已清空', true);
          await wbLoad();
        });
    });
  }
  document.getElementById('wbLogBtn').addEventListener('click', wbOpenLogs);

  // 一键解析: 弹窗内粘贴四行配置（地址/用户/密码/文件夹），粘贴后自动解析回填
  function wbApplyParse(text) {
    var lines = text.split(/\\r?\\n/);
    document.getElementById('wbUrl').value = (lines[0] || '').trim();
    document.getElementById('wbUser').value = (lines[1] || '').trim();
    document.getElementById('wbPass').value = (lines[2] || '').trim();
    document.getElementById('wbDir').value = (lines[3] || '').trim();
  }
  function wbOpenParse() {
    openModal('一键解析 WebDAV 配置',
      '<p class="muted" style="margin:0 0 8px;">粘贴四行配置（地址 / 用户 / 密码 / 保存文件夹，任一行可缺省），粘贴后自动解析填入。</p>' +
      '<textarea id="wbParseInput" rows="5" style="width:100%;font-family:monospace;" ' +
      'placeholder="https://dav.example.com/dav/&#10;myuser&#10;mypassword&#10;cron-day-report"></textarea>' +
      '<div style="text-align:right;margin-top:14px;">' +
      '<button class="btn gray" type="button" onclick="closeModal()">取消</button> ' +
      '<button class="btn" id="wbParseOk" type="button">解析填入</button></div>');
    var ta = document.getElementById('wbParseInput');
    function apply() {
      wbApplyParse(ta.value);
      closeModal();
      showMsg(document.getElementById('wbMsg'), '已解析填入，请核对后点「保存设置」（密码需保存才生效）', true);
    }
    // 粘贴后首行是 http(s) 地址即自动解析
    ta.addEventListener('paste', function(){
      setTimeout(function(){ if (/^\\s*https?:\\/\\//.test(ta.value)) apply(); }, 0);
    });
    document.getElementById('wbParseOk').addEventListener('click', function(){
      if (!/^\\s*https?:\\/\\//.test(ta.value)) {
        showMsg(document.getElementById('wbMsg'), '第一行需为 http:// 或 https:// 开头的服务器地址', false);
        return;
      }
      apply();
    });
    setTimeout(function(){ try { ta.focus(); } catch (e) {} }, 60);
  }
  document.getElementById('wbParse').addEventListener('click', wbOpenParse);

  // 复制兜底: textarea + execCommand（navigator.clipboard 不可用时）
  function wbFallbackCopy(text, done) {
    var t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); done(); }
    catch (e) { showMsg(document.getElementById('wbMsg'), '请手动复制：' + text, false); }
    document.body.removeChild(t);
  }
  function wbDoCopy(text) {
    var done = function(){ showMsg(document.getElementById('wbMsg'), '已复制配置（含明文密码，请注意保密）', true); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function(){ wbFallbackCopy(text, done); });
        return;
      }
    } catch (e) {}
    wbFallbackCopy(text, done);
  }
  // 一键复制: 生成四行; 密码框空时调 raw 接口取已存明文
  document.getElementById('wbCopy').addEventListener('click', async function(){
    var url = document.getElementById('wbUrl').value.trim();
    var user = document.getElementById('wbUser').value.trim();
    var dir = document.getElementById('wbDir').value.trim();
    var pass = document.getElementById('wbPass').value;
    if (!pass) {
      try {
        var raw = await api('/api/admin/backup/webdav/raw');
        pass = raw.pass || '';
      } catch (err) {
        showMsg(document.getElementById('wbMsg'), '读取已存密码失败：' + (err.message || ''), false);
        return;
      }
    }
    wbDoCopy([url, user, pass, dir].join('\\n'));
  });

  wbLoad();
}

document.getElementById('userSearch').addEventListener('input', function() {
  userKeyword = this.value;
  renderUsers();
});

loadUsers();

// ============ 推送日志管理 ============
var plState = { limit: 50, offset: 0, total: 0 };
var MODULE_LABEL = { fund:'基金', weight:'体重', asset:'资产', todo:'待办', monitor:'监控' };
var TRIGGER_LABEL = { cron:'定时', manual:'手动' };

// datetime-local 输入值 'YYYY-MM-DDTHH:mm' 视为北京时间(与页面其他时间显示统一), 转 UTC 'YYYY-MM-DD HH:mm:ss'
function plLocalToUtc(v) {
  if (!v) return '';
  var m = String(v).match(/^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2})$/);
  if (!m) return '';
  var t = Date.UTC(+m[1], +m[2]-1, +m[3], +m[4], +m[5]) - 8*3600*1000;
  var d = new Date(t);
  var pad = function(n){ return n<10?'0'+n:''+n; };
  return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+
    ' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+':'+pad(d.getUTCSeconds());
}

async function loadPushLogs() {
  var q = new URLSearchParams();
  var m = document.getElementById('plModule').value;
  var uname = document.getElementById('plUsername').value.trim();
  var suc = document.getElementById('plSuccess').value;
  if (m) q.set('module', m);
  if (uname) q.set('username', uname);
  if (suc !== '') q.set('success', suc);
  q.set('limit', plState.limit);
  q.set('offset', plState.offset);
  try {
    var d = await api('/api/admin/push-log?' + q.toString());
    plState.total = d.total || 0;
    var body = document.getElementById('plTbody');
    body.innerHTML = (d.rows || []).map(function(r){
      var errCell = r.success ? '<span class="muted">—</span>' : ('<span style="color:var(--danger);">' + esc(r.error || '') + '</span>');
      return '<tr>' +
        '<td data-label="时间">' + fmtUTC2CN(r.created_at) + '</td>' +
        '<td data-label="用户">' + esc(r.username || ('#' + r.user_id)) + '</td>' +
        '<td data-label="模块">' + (MODULE_LABEL[r.module] || r.module) + '</td>' +
        '<td data-label="渠道">' + esc(r.channel_name || ('#' + (r.channel_id || '-'))) + (r.channel_type ? ' <span class="muted">('+esc(r.channel_type)+')</span>' : '') + '</td>' +
        '<td data-label="格式">' + esc(r.format || '') + '</td>' +
        '<td data-label="触发">' + (TRIGGER_LABEL[r.trigger_by] || r.trigger_by) + '</td>' +
        '<td data-label="状态">' + (r.success ? '<span class="tag ok">成功</span>' : '<span class="tag fail">失败</span>') + '</td>' +
        '<td data-label="错误信息">' + errCell + '</td>' +
      '</tr>';
    }).join('');
    var from = plState.total === 0 ? 0 : (plState.offset + 1);
    var to = Math.min(plState.total, plState.offset + plState.limit);
    document.getElementById('plPage').textContent = from + '~' + to + ' / 共 ' + plState.total;
  } catch (err) { alertModal(err.message, {ok:false}); }
}

var plModuleEl = document.getElementById('plModule');
var plUsernameEl = document.getElementById('plUsername');
var plSuccessEl = document.getElementById('plSuccess');
if (plModuleEl) plModuleEl.addEventListener('change', function(){ plState.offset = 0; loadPushLogs(); });
if (plUsernameEl) {
  plUsernameEl.addEventListener('change', function(){ plState.offset = 0; loadPushLogs(); });
  plUsernameEl.addEventListener('keydown', function(e){
    if (e.key === 'Enter') { plState.offset = 0; loadPushLogs(); }
  });
}
if (plSuccessEl) plSuccessEl.addEventListener('change', function(){ plState.offset = 0; loadPushLogs(); });
var plRefreshBtn = document.getElementById('plRefresh');
if (plRefreshBtn) plRefreshBtn.addEventListener('click', function(){ loadPushLogs(); });
var plPrevBtn = document.getElementById('plPrev');
if (plPrevBtn) plPrevBtn.addEventListener('click', function(){
  if (plState.offset === 0) return;
  plState.offset = Math.max(0, plState.offset - plState.limit);
  loadPushLogs();
});
var plNextBtn = document.getElementById('plNext');
if (plNextBtn) plNextBtn.addEventListener('click', function(){
  if (plState.offset + plState.limit >= plState.total) return;
  plState.offset += plState.limit;
  loadPushLogs();
});

// 区间删除: 前端先查条数 → 弹窗二次确认 → 真删
var plDelBtn = document.getElementById('plDelRange');
if (plDelBtn) bindClickBusy(plDelBtn, async function(){
  var fromStr = plLocalToUtc(document.getElementById('plFrom').value);
  var toStr = plLocalToUtc(document.getElementById('plTo').value);
  if (!fromStr && !toStr) { alertModal('起始与结束时间至少填一个', {ok:false}); return; }
  if (fromStr && toStr && fromStr > toStr) { alertModal('起始时间不能晚于结束时间', {ok:false}); return; }
  var q = new URLSearchParams();
  if (fromStr) q.set('from', fromStr);
  if (toStr)   q.set('to', toStr);
  var cnt;
  try {
    var d = await api('/api/admin/push-log/count?' + q.toString());
    cnt = d.count || 0;
  } catch (err) { alertModal(err.message, {ok:false}); return; }
  if (cnt === 0) { alertModal('该区间内没有可删除的日志', {ok:false}); return; }
  var rangeText = '';
  if (fromStr) rangeText += '从 ' + (document.getElementById('plFrom').value || '').replace('T',' ');
  if (fromStr && toStr) rangeText += ' 到 ';
  if (toStr)   rangeText += (document.getElementById('plTo').value || '').replace('T',' ');
  confirmModal('确认删除推送日志',
    rangeText + ' 区间内共 ' + cnt + ' 条日志将被永久删除, 无法恢复。是否继续?',
    async function(){
      try {
        var r = await api('/api/admin/push-log/delete-range', { method: 'POST', body: { from: fromStr || null, to: toStr || null } });
        alertModal(r.message);
        plState.offset = 0;
        loadPushLogs();
      } catch (err) { alertModal(err.message, {ok:false}); }
    }
  );
});

loadPushLogs();
`;

// ============ 超管附件存储管理 ============
const STORAGE_ADMIN_JS = `
bindLogout(); bindModal();

function fmFmtSize(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1073741824) return (n / 1048576).toFixed(2) + ' MB';
  return (n / 1073741824).toFixed(2) + ' GB';
}

var fmState = { limit: 50, offset: 0, total: 0, rows: [], filters: { owner: '', kind: '', name: '' } };
var opState = { orphans: [] };

async function loadFmStats() {
  try {
    var d = await api('/api/admin/files/stats');
    document.getElementById('fmStatCount').textContent = d.totalCount;
    document.getElementById('fmStatBytes').textContent = fmFmtSize(d.totalBytes);
    document.getElementById('fmStatTodoN').textContent = d.bySource.todo.count;
    document.getElementById('fmStatTodoL').textContent = '任务附件 · ' + fmFmtSize(d.bySource.todo.bytes);
    document.getElementById('fmStatUserN').textContent = d.bySource.user.count;
    document.getElementById('fmStatUserL').textContent = '用户文件 · ' + fmFmtSize(d.bySource.user.bytes);
    document.getElementById('fmMaxMb').textContent = d.maxMb;
  } catch (err) { alertModal(err.message, { ok: false }); }
}

async function loadFmFiles() {
  var q = new URLSearchParams();
  q.set('limit', fmState.limit);
  q.set('offset', fmState.offset);
  if (fmState.filters.owner) q.set('owner', fmState.filters.owner);
  if (fmState.filters.kind) q.set('kind', fmState.filters.kind);
  if (fmState.filters.name) q.set('name', fmState.filters.name);
  try {
    var d = await api('/api/admin/files?' + q.toString());
    fmState.total = d.total || 0;
    fmState.rows = d.rows || [];
    renderFmRows();
    var from = fmState.total === 0 ? 0 : fmState.offset + 1;
    var to = Math.min(fmState.total, fmState.offset + fmState.limit);
    document.getElementById('fmPage').textContent = from + '~' + to + ' / 共 ' + fmState.total;
    document.getElementById('fmPrev').disabled = fmState.offset === 0;
    document.getElementById('fmNext').disabled = fmState.offset + fmState.limit >= fmState.total;
    var filtered = !!(fmState.filters.owner || fmState.filters.kind || fmState.filters.name);
    document.getElementById('fmCount').textContent = (filtered ? '匹配 ' : '共 ') + fmState.total + ' 件';
  } catch (err) { alertModal(err.message, { ok: false }); }
}

function renderFmRows() {
  var body = document.getElementById('fmTbody');
  var rows = fmState.rows;
  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="10" class="muted cell-empty" style="text-align:center;padding:30px;">暂无文件</td></tr>';
  } else {
    body.innerHTML = rows.map(function(r) {
      var typeCell = r.isImage ? '<span class="tag ok">图片</span>' : '<span class="tag">文件</span>';
      if (r.mime) typeCell += '<div class="muted" style="font-size:12px;">' + esc(r.mime) + '</div>';
      var srcCell = r.source === 'todo' ? '<span class="tag">任务附件</span>' : '<span class="tag">用户文件</span>';
      var act = '<span style="display:inline-flex;gap:6px;align-items:center;white-space:nowrap;">';
      if (r.isImage) act += '<button type="button" class="btn sm" data-act="preview" data-token="' + esc(r.fileToken) + '" data-name="' + esc(r.originName) + '">预览</button>';
      act += '<a class="btn sm gray" href="' + esc(r.url) + '" download="' + esc(r.originName) + '">下载</a>';
      act += '<button type="button" class="btn sm gray" data-act="copy" data-token="' + esc(r.fileToken) + '">复制链接</button>';
      act += '<button type="button" class="btn sm gray" data-act="overwrite" data-id="' + r.id + '" data-name="' + esc(r.originName) + '">覆盖</button>';
      act += '</span>';
      return '<tr>'
        + '<td data-label="选择"><input type="checkbox" class="fm-cb" style="width:auto;margin:0;flex:none;" value="' + r.id + '"></td>'
        + '<td data-label="文件名" style="word-break:break-all;">' + esc(r.originName) + '</td>'
        + '<td data-label="类型">' + typeCell + '</td>'
        + '<td data-label="来源">' + srcCell + '</td>'
        + '<td data-label="归属">' + esc(r.ownerName || ('#' + r.ownerUid)) + '</td>'
        + '<td data-label="大小">' + fmFmtSize(r.size) + '</td>'
        + '<td data-label="访问">' + r.accessCount + ' 次</td>'
        + '<td data-label="上传时间">' + fmtDbTime(r.createdAt) + '</td>'
        + '<td data-label="最后访问">' + (r.lastAccessAt ? fmtDbTime(r.lastAccessAt) : '—') + '</td>'
        + '<td data-label="操作" style="white-space:nowrap;">' + act + '</td>'
        + '</tr>';
    }).join('');
  }
  syncFmMasters(false, false);
  syncFmBatchBtn();
}

function selectedFmIds() {
  return Array.prototype.map.call(document.querySelectorAll('.fm-cb:checked'), function(cb) { return parseInt(cb.value, 10); });
}
// 桌面表头 / 手机工具栏两个全选框状态同步（含半选态）
function syncFmMasters(checked, indeterminate) {
  ['fmCheckAll', 'fmCheckAllM'].forEach(function(id) {
    var m = document.getElementById(id);
    if (m) { m.checked = checked; m.indeterminate = indeterminate; }
  });
}
function syncFmBatchBtn() {
  var all = document.querySelectorAll('.fm-cb');
  var n = document.querySelectorAll('.fm-cb:checked').length;
  syncFmMasters(n > 0 && n === all.length, n > 0 && n < all.length);
  var btn = document.getElementById('fmBatchDel');
  btn.disabled = n === 0;
  btn.textContent = n ? ('批量删除所选（' + n + '）') : '批量删除所选';
}

function previewImage(token, name) {
  // 复用全站图片灯箱（支持双指缩放/拖拽，不缩放页面）；行内已有下载按钮，灯箱内不再重复
  if (window.openImageLightbox) {
    window.openImageLightbox('/todo-file/' + encodeURIComponent(token), name);
  } else {
    window.open('/todo-file/' + encodeURIComponent(token), '_blank');
  }
}

// 复制文本：优先剪贴板 API；非 HTTPS/旧浏览器降级为 prompt 手工复制
function fmCopyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise(function(resolve) { window.prompt('请手工复制：', text); resolve(); });
}

// 手动上传：隐藏 input 选文件后直传（个人文件，不绑任务）
async function fmDoUpload(file) {
  var fd = new FormData();
  fd.append('file', file);
  var res;
  try {
    res = await fetch('/api/files/upload', { method: 'POST', body: fd });
  } catch (e) { throw netError(e); }
  var d = await res.json().catch(function(){ return { success: false, message: '上传失败' }; });
  if (!d.success) throw new Error(d.message || '上传失败');
  return d;
}
document.getElementById('fmUpload').addEventListener('click', function() {
  document.getElementById('fmUploadInput').click();
});
document.getElementById('fmUploadInput').addEventListener('change', function() {
  var file = this.files && this.files[0];
  this.value = ''; // 清空允许再次选择同一文件
  if (!file) return;
  fmDoUpload(file).then(function(d) {
    alertModal('已上传：' + (d.attachment && d.attachment.origin_name), { ok: true });
    loadFmStats(); loadFmFiles();
  }).catch(function(err) { alertModal(err.message, { ok: false }); });
});

// 覆盖：确认后动态选文件，同 token/同链接替换本体并同步元数据
async function fmDoOverwrite(id, file) {
  var fd = new FormData();
  fd.append('file', file);
  var res;
  try {
    res = await fetch('/api/admin/files/' + id + '/overwrite', { method: 'POST', body: fd });
  } catch (e) { throw netError(e); }
  var d = await res.json().catch(function(){ return { success: false, message: '覆盖失败' }; });
  if (!d.success) throw new Error(d.message || '覆盖失败');
  return d;
}
function fmStartOverwrite(id, name) {
  confirmModal('覆盖文件',
    '将用新文件覆盖「' + name + '」，免密链接保持不变、原内容无法恢复。确认后请选择新文件。',
    function() {
      var input = document.createElement('input');
      input.type = 'file';
      input.addEventListener('change', function() {
        var file = input.files && input.files[0];
        if (!file) return;
        fmDoOverwrite(id, file).then(function(d) {
          alertModal('已覆盖：' + (d.row && d.row.originName), { ok: true });
          loadFmStats(); loadFmFiles();
        }).catch(function(err) { alertModal(err.message, { ok: false }); });
      });
      input.click();
    }
  );
}

document.getElementById('fmTbody').addEventListener('click', function(e) {
  var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
  if (!btn) return;
  var act = btn.getAttribute('data-act');
  if (act === 'preview') {
    previewImage(btn.getAttribute('data-token'), btn.getAttribute('data-name'));
  } else if (act === 'copy') {
    var fullUrl = location.origin + '/todo-file/' + encodeURIComponent(btn.getAttribute('data-token'));
    fmCopyText(fullUrl).then(function() {
      var old = btn.textContent; btn.textContent = '已复制';
      setTimeout(function(){ btn.textContent = old; }, 1200);
    });
  } else if (act === 'overwrite') {
    fmStartOverwrite(parseInt(btn.getAttribute('data-id'), 10), btn.getAttribute('data-name'));
  }
});
document.getElementById('fmTbody').addEventListener('change', function(e) {
  if (e.target.classList && e.target.classList.contains('fm-cb')) syncFmBatchBtn();
});
['fmCheckAll', 'fmCheckAllM'].forEach(function(id) {
  var el = document.getElementById(id);
  if (el) el.addEventListener('change', function() {
    var on = this.checked;
    Array.prototype.forEach.call(document.querySelectorAll('.fm-cb'), function(cb) { cb.checked = on; });
    syncFmBatchBtn();
  });
});
document.getElementById('fmRefresh').addEventListener('click', function() { loadFmStats(); loadFmFiles(); });
// 归属/类型/文件名检索：查询或回车生效并回到第 1 页；重置清空条件。翻页/刷新/删改重载都带当前条件
function fmApplyFilters(reset) {
  if (reset) {
    document.getElementById('fmQOwner').value = '';
    document.getElementById('fmQKind').value = '';
    document.getElementById('fmQName').value = '';
  }
  fmState.filters.owner = document.getElementById('fmQOwner').value.trim();
  fmState.filters.kind = document.getElementById('fmQKind').value;
  fmState.filters.name = document.getElementById('fmQName').value.trim();
  fmState.offset = 0;
  loadFmFiles();
}
document.getElementById('fmSearch').addEventListener('click', function() { fmApplyFilters(false); });
document.getElementById('fmReset').addEventListener('click', function() { fmApplyFilters(true); });
['fmQOwner', 'fmQName'].forEach(function(id) {
  document.getElementById(id).addEventListener('keydown', function(e) {
    if (e.key === 'Enter') fmApplyFilters(false);
  });
});
document.getElementById('fmPrev').addEventListener('click', function() {
  if (fmState.offset === 0) return;
  fmState.offset = Math.max(0, fmState.offset - fmState.limit);
  loadFmFiles();
});
document.getElementById('fmNext').addEventListener('click', function() {
  if (fmState.offset + fmState.limit >= fmState.total) return;
  fmState.offset += fmState.limit;
  loadFmFiles();
});
document.getElementById('fmBatchDel').addEventListener('click', function() {
  var ids = selectedFmIds();
  if (!ids.length) return;
  var bytes = 0;
  fmState.rows.forEach(function(r) { if (ids.indexOf(r.id) >= 0) bytes += Number(r.size) || 0; });
  confirmModal('批量删除文件',
    '将永久删除所选 ' + ids.length + ' 个文件（共 ' + fmFmtSize(bytes) + '），对象与数据库记录一并删除且无法恢复。是否继续？',
    async function() {
      try {
        var r = await api('/api/admin/files/delete', { method: 'POST', body: { ids: ids } });
        var msg = '已删除 ' + r.deletedCount + ' 个文件。';
        if (r.failed && r.failed.length) msg += '\\n失败 ' + r.failed.length + ' 个：' + r.failed.map(function(f) { return '#' + f.id + ' ' + f.message; }).join('；');
        alertModal(msg, { ok: !(r.failed && r.failed.length) });
        // 当前页删空时退回上一页，避免停在空页
        if (fmState.offset > 0 && fmState.offset >= fmState.total - ids.length) {
          fmState.offset = Math.max(0, fmState.offset - fmState.limit);
        }
        loadFmStats(); loadFmFiles();
      } catch (err) { alertModal(err.message, { ok: false }); }
    }
  );
});

// ============ 孤儿文件扫描与清理 ============
function syncOpMasters(checked, indeterminate) {
  ['opCheckAll', 'opCheckAllM'].forEach(function(id) {
    var m = document.getElementById(id);
    if (m) { m.checked = checked; m.indeterminate = indeterminate; }
  });
}
function renderOrphans(d) {
  opState.orphans = d.orphans || [];
  var body = document.getElementById('opTbody');
  var bar = document.getElementById('opBar');
  var head = document.getElementById('opHead');
  syncOpMasters(false, false);
  if (!opState.orphans.length) {
    bar.style.display = 'none';
    head.style.display = 'none';
    body.innerHTML = '<tr><td colspan="4" class="muted cell-empty" style="text-align:center;padding:40px;">未发现孤儿文件 🎉</td></tr>';
    return;
  }
  bar.style.display = 'flex';
  head.style.display = '';
  document.getElementById('opSummary').textContent = '发现 ' + opState.orphans.length + ' 个孤儿文件，共 ' + fmFmtSize(d.totalBytes);
  body.innerHTML = opState.orphans.map(function(o) {
    return '<tr>'
      + '<td data-label="选择"><input type="checkbox" class="op-cb" style="width:auto;margin:0;flex:none;" value="' + esc(o.key) + '"></td>'
      + '<td data-label="对象 key" style="word-break:break-all;font-family:monospace;font-size:12px;">' + esc(o.key) + '</td>'
      + '<td data-label="来源">' + (o.source === 'todo' ? '<span class="tag">任务附件</span>' : '<span class="tag">用户文件</span>') + '</td>'
      + '<td data-label="大小">' + fmFmtSize(o.size) + '</td>'
      + '</tr>';
  }).join('');
  syncOpBatchBtn();
}
function selectedOpKeys() {
  return Array.prototype.map.call(document.querySelectorAll('.op-cb:checked'), function(cb) { return cb.value; });
}
function syncOpBatchBtn() {
  var all = document.querySelectorAll('.op-cb');
  var n = document.querySelectorAll('.op-cb:checked').length;
  syncOpMasters(n > 0 && n === all.length, n > 0 && n < all.length);
  var btn = document.getElementById('opBatchDel');
  btn.disabled = n === 0;
  btn.textContent = n ? ('删除所选（' + n + '）') : '删除所选';
}
bindClickBusy(document.getElementById('opScan'), async function() {
  var d = await api('/api/admin/files/orphans');
  renderOrphans(d);
});
document.getElementById('opTbody').addEventListener('change', function(e) {
  if (e.target.classList && e.target.classList.contains('op-cb')) syncOpBatchBtn();
});
['opCheckAll', 'opCheckAllM'].forEach(function(id) {
  var el = document.getElementById(id);
  if (el) el.addEventListener('change', function() {
    var on = this.checked;
    Array.prototype.forEach.call(document.querySelectorAll('.op-cb'), function(cb) { cb.checked = on; });
    syncOpBatchBtn();
  });
});
document.getElementById('opBatchDel').addEventListener('click', function() {
  var keys = selectedOpKeys();
  if (!keys.length) return;
  var bytes = 0;
  opState.orphans.forEach(function(o) { if (keys.indexOf(o.key) >= 0) bytes += Number(o.size) || 0; });
  confirmModal('清理孤儿文件',
    '将永久删除所选 ' + keys.length + ' 个无主对象（共 ' + fmFmtSize(bytes) + '），仅删除对象、不影响数据库，无法恢复。是否继续？',
    async function() {
      try {
        var r = await api('/api/admin/files/orphans/delete', { method: 'POST', body: { keys: keys } });
        var msg = '已删除 ' + r.deleted.length + ' 个孤儿文件。';
        if (r.skipped && r.skipped.length) msg += '\\n跳过（删除前复核到已重新登记）' + r.skipped.length + ' 个。';
        if (r.failed && r.failed.length) msg += '\\n失败 ' + r.failed.length + ' 个：' + r.failed.map(function(f) { return f.key + ' ' + f.message; }).join('；');
        alertModal(msg, { ok: !(r.failed && r.failed.length) });
        var d = await api('/api/admin/files/orphans');
        renderOrphans(d);
        loadFmStats();
      } catch (err) { alertModal(err.message, { ok: false }); }
    }
  );
});

loadFmStats();
loadFmFiles();
`;

// 定时任务管理 JS
const MONITOR_JS = `
bindLogout();
bindModal();
var channels = [];

function channelName(id) {
  if (!id) return '<span class="muted">未设置</span>';
  var c = channels.filter(function(x){ return x.id === id; })[0];
  return c ? esc(c.name) : ('#' + id);
}
function channelOptions(sel) {
  var opts = '<option value="">（不发送通知）</option>';
  channels.forEach(function(c) {
    opts += '<option value="' + c.id + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.name) + ' [' + chTypeLabel(c.type) + ']</option>';
  });
  return opts;
}

// ---------- 通知渠道（只读，供任务下拉；管理在 /channels 页）----------
async function loadChannels() {
  var data = await api('/api/notify/channels');
  channels = data.channels;
}

// ---------- 监控任务 ----------
async function loadTasks() {
  var data = await api('/api/monitor/tasks');
  var tb = document.getElementById('taskTbody');
  tb.innerHTML = data.tasks.map(function(t) {
    return '<tr><td data-label="名称">' + esc(t.name) + '</td>' +
      '<td data-label="URL" class="muted" style="word-break:break-all;">' + esc(t.url) + '</td>' +
      '<td data-label="格式">' + t.return_type + '</td>' +
      '<td data-label="渠道">' + channelName(t.channel_id) + '</td>' +
      '<td data-label="状态">' + (t.enabled ? '<span class="tag ok">启用</span>' : '<span class="tag disabled">停用</span>') + '</td>' +
      '<td data-label="操作"><div class="dropdown">' +
        '<button class="btn sm" onclick="toggleDropdown(this)">⋯ 操作</button>' +
        '<div class="dropdown-menu">' +
          '<button onclick="editTask(' + t.id + ')">编辑</button>' +
          '<button onclick="viewLogs(' + t.id + ",'" + esc(t.name).replace(/'/g,'') + "'" + ')">日志</button>' +
          '<button class="danger" onclick="delTask(' + t.id + ')">删除</button>' +
        '</div>' +
      '</div></td></tr>';
  }).join('') || '<tr><td colspan="6" class="muted">暂无任务</td></tr>';
  window._tasks = data.tasks;
  // 规模 KPI + 顶部副标：与状态列同一 t.enabled 口径现算，零后端；元素缺失静默跳过
  var tasks = data.tasks || [];
  var enabledCount = tasks.filter(function(t){ return t.enabled; }).length;
  var setText = function(id, v){ var el = document.getElementById(id); if (el) el.textContent = v; };
  setText('monKpiTotal', tasks.length);
  setText('monKpiEnabled', enabledCount);
  setText('monKpiDisabled', tasks.length - enabledCount);
  setText('monSummary', tasks.length
    ? tasks.length + ' 个监控任务 · ' + enabledCount + ' 个启用中'
    : '暂无监控任务');
}
// 新建/编辑任务弹窗(t 有 id=编辑); 表单元素在弹窗内动态创建, 保存/取消绑定也在此处
function taskForm(t) {
  t = t || {};
  var isEdit = !!t.id;
  var enabled = t.enabled !== 0 && t.enabled !== false;
  var standalone = t.standalone === 1 || t.standalone === true;
  var html =
    '<input type="hidden" id="tId" value="' + (t.id || '') + '">' +
    '<label for="tName">任务名称</label><input id="tName" value="' + esc(t.name || '') + '">' +
    '<label for="tUrl">URL</label><input id="tUrl" placeholder="https://..." value="' + esc(t.url || '') + '">' +
    '<div class="row"><div><label for="tType">返回格式</label>' +
      '<select id="tType"><option value="text">text</option><option value="html">html</option></select></div>' +
    '<div><label for="tChannel">通知渠道</label><select id="tChannel">' + channelOptions(t.channel_id || '') + '</select></div></div>' +
    '<label><input type="checkbox" id="tEnabled" style="width:auto;"' + (enabled ? ' checked' : '') + '> 启用</label>' +
    '<label><input type="checkbox" id="tStandalone" style="width:auto;"' + (standalone ? ' checked' : '') + '> 独立发送（该任务结果单独一条消息；不勾则与同渠道其他任务合并）</label>' +
    '<div style="margin-top:12px;"><button class="btn" id="tSave">保存</button> <button class="btn gray" id="tCancel">取消</button></div>';
  openModal(isEdit ? '编辑任务' : '新建任务', html, null, true);
  document.getElementById('tType').value = t.return_type || 'text';
  document.getElementById('tSave').addEventListener('click', async function(){
    var id = document.getElementById('tId').value;
    var payload = {
      name: document.getElementById('tName').value,
      url: document.getElementById('tUrl').value,
      return_type: document.getElementById('tType').value,
      channel_id: document.getElementById('tChannel').value || null,
      enabled: document.getElementById('tEnabled').checked,
      standalone: document.getElementById('tStandalone').checked
    };
    try {
      if (id) await api('/api/monitor/tasks/' + id, { method:'PUT', body: payload });
      else await api('/api/monitor/tasks', { method:'POST', body: payload });
      closeModal(); await loadTasks();
    } catch(e){ alertModal(e.message, {ok:false}); }
  });
  document.getElementById('tCancel').addEventListener('click', function(){ closeModal(); });
}
window.editTask = function(id){ taskForm((window._tasks||[]).filter(function(x){return x.id===id;})[0]); };
window.delTask = async function(id){
  var t = (window._tasks||[]).filter(function(x){return x.id===id;})[0];
  var info = t ? ('任务：' + t.name + '\\nURL：' + t.url) : '';
  confirmModal('删除任务', '确定删除该监控任务吗？删除后不再定时检查与推送。\\n' + info, async function(){
    try { await api('/api/monitor/tasks/' + id, { method:'DELETE' }); await loadTasks(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
};
// 执行日志前端分页：接口 listLogs 固定返回最近 50 条（ORDER BY id DESC LIMIT 50），无 offset/总数，
// 故在前端对返回结果切片分页，零后端改动
var MONITOR_LOG_PAGE_SIZE = 10;
var _monitorLogs = [];
var _monitorLogName = '';
var _monitorLogPage = 1;
function monitorLogRowHtml(l) {
  return '<tr><td data-label="时间" class="muted">' + fmtDbTime(l.created_at) + '</td>' +
    '<td data-label="结果">' + (l.success ? '<span class="tag ok">成功</span>' : '<span class="tag fail">失败</span>') + '</td>' +
    '<td data-label="状态">' + esc(l.status) + ' ' + esc(l.status_text||'') + '</td>' +
    '<td data-label="耗时">' + (l.response_time||0) + 'ms</td><td data-label="大小">' + (l.response_size||0) + '</td></tr>';
}
function renderMonitorLogs() {
  var box = document.getElementById('logBox');
  var total = _monitorLogs.length;
  var pages = Math.max(1, Math.ceil(total / MONITOR_LOG_PAGE_SIZE));
  if (_monitorLogPage > pages) _monitorLogPage = pages;
  var start = (_monitorLogPage - 1) * MONITOR_LOG_PAGE_SIZE;
  var rowHtml = _monitorLogs.slice(start, start + MONITOR_LOG_PAGE_SIZE).map(monitorLogRowHtml).join('')
    || '<tr><td colspan="5" class="muted">暂无日志</td></tr>';
  var pager = pages > 1 ? '<div class="mon-pager">' +
      '<button type="button" class="btn sm gray" id="monLogPrev"' + (_monitorLogPage <= 1 ? ' disabled' : '') + '>上一页</button>' +
      '<span class="mon-pager__info">第 ' + _monitorLogPage + ' / ' + pages + ' 页 · 共 ' + total + ' 条</span>' +
      '<button type="button" class="btn sm gray" id="monLogNext"' + (_monitorLogPage >= pages ? ' disabled' : '') + '>下一页</button>' +
    '</div>' : '';
  box.innerHTML = '<h2>执行日志 · ' + esc(_monitorLogName) + '</h2>' +
    '<table><thead><tr><th>时间</th><th>结果</th><th>状态</th><th>耗时</th><th>大小</th></tr></thead><tbody>' +
    rowHtml + '</tbody></table>' + pager;
  var prevBtn = document.getElementById('monLogPrev');
  if (prevBtn) prevBtn.addEventListener('click', function(){ _monitorLogPage--; renderMonitorLogs(); });
  var nextBtn = document.getElementById('monLogNext');
  if (nextBtn) nextBtn.addEventListener('click', function(){ _monitorLogPage++; renderMonitorLogs(); });
}
window.viewLogs = async function(id, name){
  try {
    // 菜单项位于 .dropdown 内，document 点击监听只关「点击在 .dropdown 外」的菜单；
    // 编辑/删除有 modal 遮罩盖住菜单，日志不开 modal，须手动关闭，否则下拉一直挂着
    document.querySelectorAll('.dropdown-menu.show').forEach(function(m){ m.classList.remove('show', 'dropdown-menu--up'); });
    var data = await api('/api/monitor/tasks/' + id + '/logs');
    _monitorLogs = data.logs || [];
    _monitorLogName = name;
    _monitorLogPage = 1; // 每次切换任务重置到第一页
    var box = document.getElementById('logBox');
    box.style.display = 'block';
    renderMonitorLogs();
    box.scrollIntoView({ behavior:'smooth' });
  } catch(e){ alertModal(e.message, {ok:false}); }
};
// 新建/编辑走 taskForm() 弹窗; tNew 按钮在 h2, 点击打开空白表单
document.getElementById('tNew').addEventListener('click', function(){ taskForm({}); });
document.getElementById('runNow').addEventListener('click', async function(){
  var btn = this; btn.disabled = true; btn.textContent = '执行中...';
  try {
    setLoadingProgress(90);
    var r = await api('/api/monitor/run', { method:'POST', loadingText: '正在执行全部监控任务…' });
    alertModal(r.message + '（任务数: ' + (r.results ? r.results.length : 0) + '）');
    await loadTasks();
  } catch(e){ alertModal(e.message, { ok:false }); }
  finally { btn.disabled = false; btn.textContent = '立即执行全部'; }
});

// 监控推送时间配置
var mpHourPick = null;
async function loadMonitorPush() {
  var chs = await api('/api/notify/channels');
  var d = await api('/api/push/monitor');
  mpHourPick = initMultiPick(document.getElementById('mpHour'), 0, 23, d.config.hours || [6], function(n){ return n + '点'; });
  document.getElementById('mpEn').checked = !!d.config.enabled;
}
var mpSave = document.getElementById('mpSave');
if (mpSave) mpSave.addEventListener('click', async function(){
  try {
    await api('/api/push/monitor', { method:'PUT', body:{
      hours: mpHourPick ? mpHourPick.getString() : '6',
      enabled: document.getElementById('mpEn').checked
    }});
    alertModal('定时配置已保存');
  } catch(e){ alertModal(e.message, {ok:false}); }
});
var mpSend = document.getElementById('mpSend');
if (mpSend) mpSend.addEventListener('click', async function(){
  var btn = this; btn.disabled = true; btn.textContent = '执行中...';
  try { setLoadingProgress(90); var r = await api('/api/monitor/run', { method:'POST', loadingText: '正在执行并推送监控任务…' }); alertModal(r.message || '执行完成'); }
  catch(e){ alertModal(e.message, { ok:false }); }
  finally { btn.disabled = false; btn.textContent = '立即执行并推送'; }
});

(async function(){
  try { await loadChannels(); await loadTasks(); await loadMonitorPush(); }
  catch(e){ if (String(e.message).indexOf('登录')>=0) navTo('/login'); else alertModal(e.message, {ok:false}); }
})();
`;

// 通知渠道管理 JS（独立页）
const CHANNELS_JS = `
bindLogout();
bindModal();
var CH_HELP = {
  wechat: '<b>' + ICONS.megaphone + '企业微信群机器人</b><br>• <b>URL</b>：群机器人 Webhook 地址<br>&nbsp;&nbsp;<code>https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=你的key</code><br>• <b>请求头 JSON</b>、<b>Body 模板</b>：留空',
  webhook: '<b>' + ICONS.link + '通用 Webhook</b><br>• <b>URL</b>：接收消息的接口地址<br>• <b>请求头 JSON</b>（可选）：<code>{"Authorization":"Bearer xxx"}</code><br>• <b>Body 模板</b>（可选）：用 <code>{{content}}</code> 代表正文，例 <code>{"text":"{{content}}"}</code>',
  email: '<b>' + ICONS.mail + '邮件（中转服务转发）</b><br>• <b>URL</b>：邮件中转服务地址<br>• <b>请求头 JSON</b>：<span style="color:var(--danger);">填收件人和主题</span> <code>{"mailto":"x@qq.com","subject":"标题"}</code><br>• <b>Body 模板</b>：留空'
};
// 官方邮件渠道不存 URL，列表第三列展示收件人（headers_json.mailto）
function chTargetText(c) {
  if (c.type === 'sys_email') {
    try { var m = c.headers_json ? JSON.parse(c.headers_json) : {}; return m.mailto || m.to || ''; }
    catch(e) { return ''; }
  }
  return c.url;
}
async function loadChannels() {
  var data = await api('/api/notify/channels');
  var tb = document.getElementById('chTbody');
  tb.innerHTML = data.channels.map(function(c) {
    return '<tr><td data-label="名称">' + esc(c.name) + '</td><td data-label="类型">' + chTypeLabel(c.type) + '</td>' +
      '<td data-label="URL" class="muted" style="word-break:break-all;">' + esc(chTargetText(c)) + '</td>' +
      '<td data-label="状态">' + (c.enabled ? '<span class="tag ok">启用</span>' : '<span class="tag disabled">停用</span>') + '</td>' +
      '<td data-label="操作">' +
        (c.enabled
          ? '<button class="btn sm gray" onclick="toggleCh(' + c.id + ')">停用</button> '
          : '<button class="btn sm" onclick="toggleCh(' + c.id + ')">启用</button> ') +
      '<button class="btn sm gray" onclick="editCh(' + c.id + ')">编辑</button> ' +
      '<button class="btn sm danger" onclick="delCh(' + c.id + ')">删除</button></td></tr>';
  }).join('') || '<tr><td colspan="5" class="muted">暂无渠道</td></tr>';
  window._channels = data.channels;
}
function chModal(c) {
  c = c || {};
  // 编辑官方邮件渠道：从 headers_json.mailto 回填收件人
  var sysEmails = '';
  if (c.type === 'sys_email' && c.headers_json) {
    try { var pm = JSON.parse(c.headers_json); sysEmails = pm.mailto || pm.to || ''; } catch(e){}
  }
  var help = '<div id="chHelp" style="background:var(--surface-3);border:1px solid var(--border);border-radius:6px;padding:12px;margin-bottom:12px;font-size:13px;line-height:1.7;"></div>';
  openModal(c.id ? '编辑渠道' : '新建渠道',
    '<input type="hidden" id="chId" value="' + (c.id||'') + '">' +
    '<label for="chName">渠道名称</label><input id="chName" value="' + esc(c.name||'') + '">' +
    '<div class="row"><div style="flex:1;"><label for="chType">类型</label><select id="chType">' +
      '<option value="wechat">企业微信机器人</option><option value="webhook">通用 Webhook</option><option value="email">邮件(webhook转发)</option><option value="sys_email">官方邮件</option>' +
    '</select></div><div id="chMethodBox" style="flex:1;"><label for="chMethod">请求方法</label><select id="chMethod"><option value="POST">POST</option><option value="PUT">PUT</option><option value="GET">GET</option></select></div></div>' +
    help +
    '<div id="chSysBox" style="display:none;">' +
      '<label for="chEmails">收件邮箱（多个用分号分隔）</label>' +
      '<textarea id="chEmails" rows="2" placeholder="a@example.com;b@example.com">' + esc(sysEmails) + '</textarea>' +
      '<p class="muted" style="font-size:12px;line-height:1.7;margin:6px 0;">官方邮箱由管理员统一配置，<b>不保证一直完美运行</b>；如需更稳定或自定义的邮箱服务，可使用「邮件(webhook转发)」类型。</p>' +
      '<div id="chSysStatus"></div>' +
    '</div>' +
    '<div id="chCommonBox">' +
      '<label for="chUrl">URL</label><input id="chUrl" value="' + esc(c.url||'') + '" placeholder="https://...">' +
      '<label for="chHeaders">自定义请求头 JSON（可选）</label><textarea id="chHeaders" rows="2">' + esc(c.headers_json||'') + '</textarea>' +
      '<label for="chBody">Body 模板（可选，含 {{content}}）</label><textarea id="chBody" rows="2">' + esc(c.body_template||'') + '</textarea>' +
    '</div>' +
    '<label><input type="checkbox" id="chEnabled" style="width:auto;"' + (c.enabled!==0&&c.enabled!==false?' checked':'') + '> 启用</label>' +
    '<div style="margin-top:12px;"><button class="btn" id="chSave">保存</button> <button class="btn gray" id="chTest" type="button">发送测试</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  document.getElementById('chType').value = c.type || 'wechat';
  document.getElementById('chMethod').value = c.method || 'POST';
  var renderHelp = function(){ document.getElementById('chHelp').innerHTML = CH_HELP[document.getElementById('chType').value] || ''; };
  // 类型联动：官方邮件只露收件邮箱，并实时检查超管是否已配置系统邮件网关（未配置禁保存）
  function applyType() {
    var sys = document.getElementById('chType').value === 'sys_email';
    document.getElementById('chMethodBox').style.display = sys ? 'none' : '';
    document.getElementById('chSysBox').style.display = sys ? 'block' : 'none';
    document.getElementById('chCommonBox').style.display = sys ? 'none' : 'block';
    document.getElementById('chHelp').style.display = sys ? 'none' : 'block';
    if (!sys) {
      // 切回普通类型时恢复可用（官方邮件未配置时两个按钮被置灰，切走需复位）
      document.getElementById('chSave').disabled = false;
      document.getElementById('chTest').disabled = false;
      renderHelp(); return;
    }
    var st = document.getElementById('chSysStatus');
    st.innerHTML = '<span class="muted" style="font-size:12px;">正在检查官方邮件配置…</span>';
    api('/api/notify/gateway-status').then(function(d){
      var ok = !!d.configured;
      st.innerHTML = ok
        ? '<span class="tag ok">官方邮件已配置</span>'
        : '<span style="color:var(--danger);font-size:12px;">官方邮件未配置，请联系管理员配置</span>';
      document.getElementById('chSave').disabled = !ok;
      document.getElementById('chTest').disabled = !ok;
    }).catch(function(e){
      st.innerHTML = '<span style="color:var(--danger);font-size:12px;">' + esc(e.message) + '</span>';
      document.getElementById('chSave').disabled = true;
      document.getElementById('chTest').disabled = true;
    });
  }
  // 组装当前表单为渠道 payload（保存与发送测试共用，保证测的就是表单现值）
  function collectChPayload() {
    var type = document.getElementById('chType').value;
    if (type === 'sys_email') {
      return {
        name: document.getElementById('chName').value, type: type,
        emails: document.getElementById('chEmails').value,
        url: '', method: 'POST', headers_json: null, body_template: null,
        enabled: document.getElementById('chEnabled').checked
      };
    }
    return {
      name: document.getElementById('chName').value, type: type,
      url: document.getElementById('chUrl').value, method: document.getElementById('chMethod').value,
      headers_json: document.getElementById('chHeaders').value || null,
      body_template: document.getElementById('chBody').value || null,
      enabled: document.getElementById('chEnabled').checked
    };
  }
  document.getElementById('chType').addEventListener('change', applyType); applyType();
  document.getElementById('chSave').addEventListener('click', async function(){
    var id = document.getElementById('chId').value;
    var payload = collectChPayload();
    try {
      if (id) await api('/api/notify/channels/' + id, { method:'PUT', body: payload });
      else await api('/api/notify/channels', { method:'POST', body: payload });
      closeModal(); await loadChannels();
    } catch(e){ alertModal(e.message, {ok:false}); }
  });
  // 发送测试：不落库，直接把表单现值提交到 /test；成功/失败都弹窗明示（失败需看到完整原因）
  document.getElementById('chTest').addEventListener('click', async function(){
    var btn = this, oldText = btn.textContent;
    btn.disabled = true; btn.textContent = '发送中...';
    try {
      var r = await api('/api/notify/channels/test', {
        method: 'POST', body: collectChPayload(), loadingText: '正在发送测试消息…'
      });
      alertModal('测试消息已发送：' + (r.message || '成功'));
    } catch(e){ alertModal('测试发送失败：' + e.message, {ok:false}); }
    finally { btn.disabled = false; btn.textContent = oldText; }
  });
}
window.editCh = function(id){ chModal((window._channels||[]).filter(function(x){return x.id===id;})[0]); };
window.toggleCh = async function(id){
  var cur = (window._channels||[]).filter(function(x){return x.id===id;})[0];
  if (!cur) return;
  try {
    await api('/api/notify/channels/' + id + '/status', { method:'PUT', body: { enabled: !cur.enabled } });
    await loadChannels();
  } catch(e){ alertModal(e.message, {ok:false}); }
};
// 一键全部启用/停用：仅对状态不符的渠道发请求，复用单个 /status 接口；停用影响推送，二次确认
window.toggleAllCh = function(enable){
  var targets = (window._channels||[]).filter(function(c){ return enable ? !c.enabled : c.enabled; });
  if (!targets.length) { alertModal(enable ? '没有需要启用的渠道' : '没有需要停用的渠道', {ok:false}); return; }
  var run = async function(){
    try {
      for (var i = 0; i < targets.length; i++) {
        await api('/api/notify/channels/' + targets[i].id + '/status', { method:'PUT', body: { enabled: !!enable } });
      }
      await loadChannels();
    } catch(e){ alertModal(e.message, {ok:false}); await loadChannels(); }
  };
  if (enable) run();
  else confirmModal('全部停用', '确认停用全部 ' + targets.length + ' 个渠道？停用后相关推送将暂停。', run);
};
window.delCh = async function(id){
  confirmModal('删除渠道', '确认删除该渠道?', async function(){
    try { await api('/api/notify/channels/' + id, { method:'DELETE' }); await loadChannels(); } catch(e){ alertModal(e.message, {ok:false}); }
  });
};
document.getElementById('chNew').addEventListener('click', function(){ chModal({}); });
document.getElementById('chEnableAll').addEventListener('click', function(){ window.toggleAllCh(true); });
document.getElementById('chDisableAll').addEventListener('click', function(){ window.toggleAllCh(false); });
(async function(){
  try { await loadChannels(); }
  catch(e){ if (String(e.message).indexOf('登录')>=0) navTo('/login'); else alertModal(e.message, {ok:false}); }
})();
`;

// 基金追踪 JS
const FUND_JS = `
bindLogout();
bindModal();
mountDataSwitcher('fund');
var chart = null;   // 饼图
var profitChart = null;
var navChart = null;   // 单只基金近30日净值折线图
window._profitSeries = [];    // 每日总收益全量，供过滤用
window._archiveEvents = [];   // 封存/解封事件流水（曲线口径切换标记），加载见 loadProfitHistory
// 初始化加载进度：_initTotal>0 时按步数把进度目标推到累计百分比(平滑爬升)，复用调用(如加仓后)时 _initTotal=0 不动进度
var _initTotal = 0, _initStep = 0;
function stepText(t){
  if (_initTotal) setLoadingProgress(Math.round((++_initStep) / _initTotal * 100));
  return t;
}

function sign(n){ return fmtSign(n); }
function colorOf(n){ return n>=0 ? 'var(--up)' : 'var(--down)'; }

// ---------- 报表 ----------
async function loadReport() {
  var data = await api('/api/fund/report', { loadingText: stepText('正在拉取基金实时净值与收益汇总…') });
  // 防御性兜底: 微信 X5 内偶发 fetch 到非 JSON 响应时 data 会是 {}, totals/items 缺失导致 "cannot read properties of undefined (reading 'cost')"
  var t = data.totals || { cost: 0, value: 0, profit: 0, rate: 0 };
  var items = data.items || [];
  // Hero 三金额接入公共脱敏：setText 保留显/隐态；显示时元素自身 color 控涨红跌绿，隐藏时眼睛走灰色
  var sumCostEl = document.getElementById('sumCost');
  var sumValueEl = document.getElementById('sumValue');
  if (window.MoneyMask) {
    window.MoneyMask.setText(sumCostEl, fmtMoney(t.cost, {frac:2}));
    window.MoneyMask.setText(sumValueEl, fmtMoney(t.value, {frac:2}));
  } else {
    if (sumCostEl) sumCostEl.textContent = fmtMoney(t.cost, {frac:2});
    if (sumValueEl) sumValueEl.textContent = fmtMoney(t.value, {frac:2});
  }
  var pe = document.getElementById('sumProfit');
  if (window.MoneyMask) window.MoneyMask.setText(pe, sign(t.profit));
  else if (pe) pe.textContent = sign(t.profit);
  if (pe) pe.style.color = colorOf(t.profit);
  var re = document.getElementById('sumRate');
  re.textContent = sign(t.rate) + '%'; re.style.color = colorOf(t.rate);
  var heroEl = document.getElementById('fundHero');
  if (heroEl) {
    heroEl.classList.toggle('is-up', t.profit > 0);
    heroEl.classList.toggle('is-down', t.profit < 0);
  }
  var storyEl = document.getElementById('fundHeroStory');
  if (storyEl) {
    if (!items.length) storyEl.textContent = '添加第一只持仓基金，开始自动追踪收益变化';
    else if (t.profit > 0) storyEl.textContent = '整体处于盈利状态，累计已赚 ' + fmtMoney(t.profit, {frac:2}) + ' 元';
    else if (t.profit < 0) storyEl.textContent = '目前暂有浮亏 ' + fmtMoney(Math.abs(t.profit), {frac:2}) + ' 元，耐心持有观察节奏';
    else storyEl.textContent = '当前整体持平，暂无盈亏波动';
  }

  // 持仓行情卡片列表（按创建时间倒序）：补充占比进度条，完整保留下拉菜单与三行信息
  var tb = document.getElementById('fundTbody');
  items = items.slice().sort(function(a,b){
    return (b.created_at||'').localeCompare(a.created_at||'');
  });
  var topSub = document.getElementById('fundTopSub');
  if (topSub) {
    var arcN = items.filter(function(x){ return x.archived; }).length;
    var nowCN = new Date(Date.now() + 8 * 3600 * 1000);
    var stamp = nowCN.toISOString().slice(0, 10) + ' ' + nowCN.toISOString().slice(11, 13) + ':00';
    topSub.textContent = items.length + ' 只持仓' + (arcN ? ' · ' + arcN + ' 只已封存' : '') + ' · 数据 ' + stamp;
  }
  var activeValSum = items.reduce(function(s, x){ return s + (x.archived ? 0 : Math.max(0, x.value || 0)); }, 0);
  tb.innerHTML = items.map(function(it){
    var arcTag = it.archived ? ' <span class="tag">已封存</span>' : '';
    var sharePct = (!it.archived && activeValSum > 0 && it.value > 0) ? Math.round(it.value / activeValSum * 1000) / 10 : 0;
    return '<div class="fund-hold' + (it.archived ? ' is-archived' : '') + '">' +
      '<div class="fund-hold__row1">' +
        '<div class="fund-hold__name">' + esc(it.name) + arcTag + '<div class="fund-hold__code">' + it.code + '</div></div>' +
        '<div class="dropdown">' +
          '<button class="btn sm gray fund-hold__more" onclick="toggleDropdown(this)">⋯</button>' +
          '<div class="dropdown-menu">' +
            '<button data-id="' + it.id + '" data-name="' + esc(it.name) + '" data-code="' + esc(it.code) + '" onclick="viewNavHistory(this)">近30净值</button>' +
            '<button onclick="editFund(' + it.id + ')">编辑</button>' +
            '<button onclick="buyFundUI(' + it.id + ')">加仓</button>' +
            '<button onclick="shareLink(' + it.id + ')">加仓链接</button>' +
            '<button onclick="toggleArchiveFund(' + it.id + ',' + (it.archived ? 1 : 0) + ')">' + (it.archived ? '解封' : '封存') + '</button>' +
            '<button class="danger" onclick="delFund(' + it.id + ')">删除</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="fund-hold__row2">' +
        '<div><div class="fund-hold__val js-money-mask" style="color:' + colorOf(it.profit) + '">' + sign(it.profit) + '</div>' +
        '<div class="fund-hold__sub">收益 ' + sign(it.rate) + '%</div></div>' +
        '<div class="fund-hold__right"><div class="fund-hold__pv js-money-mask">' + fmtMoney(it.value, {frac:2}) + '</div>' +
        '<div class="fund-hold__sub">现值 · 现价 ' + it.current_nav + ' <span style="color:' + colorOf(it.gszzl) + '">(' + sign(it.gszzl) + '%)</span></div></div>' +
      '</div>' +
      '<div class="fund-hold__row3">' + fmtMoney(it.shares) + ' 份 · 成本净值 ' + it.cost_nav + ' · 本金 <span class="js-money-mask">' + fmtMoney(it.cost, {frac:2}) + '</span></div>' +
      (sharePct > 0 ? '<div class="fund-hold__bar-wrap"><span class="fund-hold__bar-lbl">占总持仓 <b>' + sharePct + '%</b></span><div class="fund-hold__bar"><div style="width:' + sharePct + '%"></div></div></div>' : '') +
    '</div>';
  }).join('') || '<p class="muted" style="margin:0;">暂无持仓</p>';
  // 持仓列表动态重建，重新挂载脱敏节点（每行收益/现值/本金）；mount 幂等，Hero 已有 data-money 不被覆盖
  if (window.MoneyMask) window.MoneyMask.mount();
  window._items = items;

  drawChart(data.items);
  await loadProfitHistory();
}

function applyProfitFilter() {
  var rng = document.getElementById('profitRange').value;
  var labels = [], vals = [];
  var winRows = [];   // 当前区间内快照（升序，供均值线/报告卡使用）
  var now = new Date(Date.now()+8*3600*1000);
  var cutoff = '';
  var isDateWin = false;  // 日期窗口类: cutoff 为 YYYY-MM-DD, 早于 cutoff 的数据跳过
  // 近 N 天 = 含今日往前 N-1 天, 共 N 天 (与 todo 的 todoRangeWindow 保持一致)
  //   直接 (now - N天) 会把 today-N 也放行, 实际渲染 N+1 天; 应用 (N-1)*86400000
  var dayBack = { '7d': 6, '30d': 29 }[rng];
  if (dayBack != null) {
    isDateWin = true;
    cutoff = new Date(now.getTime()-dayBack*86400000).toISOString().slice(0,10);
  }
  else if (rng==='2y' || rng==='3y') {
    isDateWin = true;
    var yrs = rng==='2y' ? 2 : 3;  // 同日同月回退 N 年(闰年 2/29 由 Date 自动归一到 3/1)
    cutoff = new Date(Date.UTC(now.getUTCFullYear()-yrs, now.getUTCMonth(), now.getUTCDate())).toISOString().slice(0,10);
  }
  else if (rng==='month') { cutoff = now.toISOString().slice(0,7); } // YYYY-MM
  else if (rng==='year') { cutoff = now.toISOString().slice(0,4); }  // YYYY

  var fullDates = [];   // 与 labels 对齐的完整日期 YYYY-MM-DD（跨年防 MM-DD 撞车）
  for (var i=0;i<window._profitSeries.length;i++) {
    var s = window._profitSeries[i];
    if (isDateWin && s.date < cutoff) continue;
    if (rng!=='all' && !isDateWin && s.date.slice(0,cutoff.length)!==cutoff) continue;
    labels.push(s.date.slice(5)); // MM-DD
    fullDates.push(s.date);
    vals.push(s.profit);
    winRows.push(s);
  }
  // 封存/解封事件按同一区间过滤，并映射到当前刻度（同日多只基金聚合到一个竖线）
  var evByIndex = labels.map(function(){ return null; });
  (window._archiveEvents || []).forEach(function(ev){
    var d = ev.event_date;
    if (isDateWin && d < cutoff) return;
    if (rng!=='all' && !isDateWin && d.slice(0, cutoff.length)!==cutoff) return;
    var idx = fullDates.indexOf(d);
    if (idx >= 0) (evByIndex[idx] = evByIndex[idx] || []).push(ev);
  });
  var evAnchor = vals.length ? Math.max.apply(null, vals) : 0;   // 隐形事件点的占位 y（透明，不扩轴）
  // 空数据：隐藏曲线/图例/报告卡，显示提示
  var wrap = document.getElementById('profitChartWrap');
  var empty = document.getElementById('profitEmpty');
  var legend = document.getElementById('profitLegend');
  if (!labels.length) {
    if (wrap) wrap.style.display = 'none';
    if (empty) empty.style.display = 'flex';
    if (legend) legend.style.display = 'none';
    renderProfitInsight([]);
  } else {
    if (wrap) wrap.style.display = 'block';
    if (empty) empty.style.display = 'none';
    if (legend) legend.style.display = 'flex';
  }
  // 画曲线（第二条橙色虚线=区间均值基准，随所选区间重算；跨 0 时加深 0 轴线）
  var el = document.getElementById('profitChart');
  if (profitChart) profitChart.destroy();
  var avg = profitMean(vals);
  if (el && labels.length) {
    document.getElementById('profitAvgLg').textContent = sign(avg) + ' 元';
    var mutedColor = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim() || '#8a90a6';
    var avgPlugin = { id: 'profitAvgLabel', afterDatasetsDraw: function(chart) {
      var meta = chart.getDatasetMeta(1);
      if (!meta || meta.hidden || !meta.data.length) return;
      var pt = meta.data[meta.data.length - 1];
      var ctx = chart.ctx, label = '均值 ' + sign(avg);
      ctx.save();
      ctx.font = '600 11px -apple-system,"PingFang SC",sans-serif';
      var w = ctx.measureText(label).width;
      var x = chart.chartArea.right - w;
      var y = Math.max(chart.chartArea.top + 8, Math.min(chart.chartArea.bottom - 4, pt.y - 6));
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.arc(x - 7, y + 4, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = mutedColor;
      ctx.fillText(label, x, y);
      ctx.restore();
    }};
    // 封存/解封竖虚线 + 顶部小三角：按分类刻度取 x，贯穿绘图区（颜色用中性灰，三主题均可读）
    var arcMarkerPlugin = {
      id: 'arcMarker',
      afterDatasetsDraw: function(chart) {
        if (!evByIndex.some(function(x){ return x; })) return;
        var area = chart.chartArea, xScale = chart.scales.x, ctx = chart.ctx;
        evByIndex.forEach(function(evs, i){
          if (!evs) return;
          var x = xScale.getPixelForValue(labels[i], i);
          ctx.save();
          ctx.strokeStyle = 'rgba(138,144,166,.65)'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(x, area.top); ctx.lineTo(x, area.bottom); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#8a90a6';
          ctx.beginPath();
          ctx.moveTo(x - 4.5, area.top + 1); ctx.lineTo(x + 4.5, area.top + 1); ctx.lineTo(x, area.top + 7);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        });
      }
    };
    var crossZero = Math.min.apply(null, vals) < 0 && Math.max.apply(null, vals) > 0;
    var fctx = el.getContext('2d');
    var fgrad = fctx.createLinearGradient(0, 0, 0, 220);
    fgrad.addColorStop(0, 'rgba(124,58,237,0.22)');
    fgrad.addColorStop(1, 'rgba(124,58,237,0.01)');
    profitChart = new Chart(el, {
      type:'line',
      data:{labels:labels, datasets:[
        { label:'总收益', data:vals, borderColor:'#7C3AED', backgroundColor:fgrad,
          tension:.32, borderWidth:2.4, pointRadius:0, pointHoverRadius:4, pointHitRadius:14, fill:true },
        { label:'平均', data:vals.map(function(){ return avg; }), borderColor:'#f97316',
          borderDash:[5,4], borderWidth:1.8, pointRadius:0, fill:false },
        // 封存/解封事件：隐形散点（视觉由 arcMarkerPlugin 画竖线），仅用于 mode:index 时在 tooltip 给出口径说明
        { label:'口径变化', data:evByIndex.map(function(evs){ return evs ? evAnchor : null; }),
          showLine:false, pointRadius:0, pointHoverRadius:9,
          pointBackgroundColor:'rgba(0,0,0,0)', pointBorderColor:'rgba(0,0,0,0)', pointHoverBackgroundColor:'rgba(0,0,0,0)' }
      ]},
      options:{ responsive:true, maintainAspectRatio:true, aspectRatio:2.5,
        interaction:{ mode:'index', intersect:false },
        plugins:{ legend:{display:false},
          tooltip:{ filter:function(it){ return it.datasetIndex === 0 || it.datasetIndex === 2; },
            callbacks:{
              label:function(it){
                if (it.datasetIndex === 2) {
                  var evs = evByIndex[it.dataIndex] || [];
                  return evs.map(function(e){ return (e.action === 'archive' ? '📦 封存：' : '🔓 解封：') + e.fund_name; });
                }
                return '当日收益 ' + sign(winRows[it.dataIndex].profit) + ' 元';
              },
              afterLabel:function(it){
                if (it.datasetIndex !== 0) return;
                var d = Math.round((winRows[it.dataIndex].profit - avg) * 100) / 100;
                return d === 0 ? '和平时平均差不多' : '比平均' + (d > 0 ? '多赚 ' + d : '少赚 ' + Math.abs(d)) + ' 元';
              }
            } } },
        scales:{ x:{ ticks:{ maxTicksLimit:10, font:{ size:10 } } },
          y:{ grid: crossZero ? { color:function(g){ return g.tick.value === 0 ? '#c3c8d4' : 'rgba(127,127,127,.12)'; },
                                    lineWidth:function(g){ return g.tick.value === 0 ? 1.4 : 1; } }
                                 : { color:'rgba(127,127,127,.12)' } } } },
      plugins:[avgPlugin, arcMarkerPlugin]
    });
  }
  // 填卡片行（日期倒序）
  var dayRows = [];
  for (var i=window._profitSeries.length-1;i>=0;i--) {
    var s = window._profitSeries[i];
    if (isDateWin && s.date < cutoff) continue;
    if (rng!=='all' && !isDateWin && s.date.slice(0,cutoff.length)!==cutoff) continue;
    var pCls = s.profit > 0 ? 'up' : (s.profit < 0 ? 'down' : '');
    var dCls = s.delta == null ? '' : (s.delta > 0 ? 'up' : (s.delta < 0 ? 'down' : ''));
    var dTxt = s.delta != null ? (sign(s.delta) + ' 元') : '—';
    dayRows.push('<div class="f-day-row"><div class="f-day-left"><span class="f-day-dot ' + pCls + '"></span><span>' + s.date.slice(5) + '</span></div>'
      + '<div class="f-day-right"><strong style="color:' + colorOf(s.profit) + '">' + sign(s.profit) + ' 元</strong>'
      + '<span class="f-day-chip ' + dCls + '">' + dTxt + '</span></div></div>');
  }
  var dayList = document.getElementById('profitDayList');
  if (dayList) dayList.innerHTML = dayRows.join('') || '<div class="muted" style="text-align:center;padding:18px 0;font-size:13px;">暂无每日明细</div>';
  var tb = document.getElementById('profitTbody');
  if (tb) tb.innerHTML = '';
  renderProfitInsight(winRows);
}

// 数值均值（两位小数，收益快照口径）
function profitMean(a){ return a.length ? Math.round(a.reduce(function(s,v){return s+v;},0) / a.length * 100) / 100 : 0; }

/**
 * 智能分析（报告视图）：今日收益 vs 区间日均 + 周/月环比 + 区间基准。
 * 周/月环比固定取全量快照末尾 7/30 天，不受所选区间长短影响（7 天窗口也能对比）。
 * @param {Array<{date:string,profit:number}>} winRows - 当前区间快照（升序）
 */
function renderProfitInsight(winRows) {
  var box = document.getElementById('profitInsight');
  if (!box) return;
  if (!winRows.length) { box.innerHTML = ''; return; }
  var all = window._profitSeries || [];
  var r2 = function(n){ return Math.round(n * 100) / 100; };
  var md = function(d){ return d.slice(5).replace('-', '/'); };
  var sum = function(a){ return a.reduce(function(s,v){ return s + v; }, 0); };
  var tailVals = function(n, prev){
    var seg = prev ? all.slice(-2 * n, -n) : all.slice(-n);
    return seg.length === n ? seg.map(function(s){ return s.profit; }) : null;
  };

  var vals = winRows.map(function(s){ return s.profit; });
  var avg = profitMean(vals);
  var today = all.length ? all[all.length - 1] : winRows[winRows.length - 1];
  var yest = all.length > 1 ? all[all.length - 2] : null;
  var hero = r2(today.profit - avg);

  var last7 = tailVals(7, false), prev7 = tailVals(7, true);
  var last30 = tailVals(30, false), prev30 = tailVals(30, true);
  var m7 = last7 ? profitMean(last7) : null, mp7 = prev7 ? profitMean(prev7) : null;
  var posDays = vals.filter(function(v){ return v > 0; }).length;
  var flat = Math.abs(hero) < 3;
  var tone = flat ? 'flat' : (hero > 0 ? 'good' : 'bad');

  var msg = '今天收益 ' + sign(today.profit) + ' 元，' +
    (flat
      ? '和平时平均（' + sign(avg) + ' 元）差不多。'
      : '比平时平均（' + sign(avg) + ' 元）' + (hero > 0 ? '多赚 ' + hero : '少赚 ' + (-hero)) + ' 元。');
  if (m7 != null && mp7 != null) {
    var mo = r2(m7 - mp7);
    msg += '近 7 天平均每天 ' + sign(m7) + ' 元，比前一周（平均 ' + sign(mp7) + ' 元）' +
      (Math.abs(mo) < 5 ? '差不多' : mo > 0 ? '赚得多了一些' : '赚得少了一些') + '。';
  }
  msg += '这段时间 ' + vals.length + ' 天里有 ' + posDays + ' 天在赚钱。';

  function metric(label, value, isBase) {
    return '<div class="jn-metric' + (isBase ? ' jn-metric--base' : '') + '"><span>' + label + '</span><b>' + value + '</b></div>';
  }
  function moneyCell(label, v, sub) {
    var cls = v > 0 ? 'is-money-pos' : v < 0 ? 'is-money-neg' : '';
    var ar = v > 0 ? '↑' : v < 0 ? '↓' : '';
    return '<div class="jn-delta"><div class="jn-delta__l">' + label + '</div>' +
      '<div class="jn-delta__v ' + cls + '"><span class="ar">' + ar + '</span>' + sign(r2(v)) + ' 元</div>' +
      '<div class="jn-delta__s">' + sub + '</div></div>';
  }
  function offCell(label, sub) {
    return '<div class="jn-delta is-off"><div class="jn-delta__l">' + label + '</div>' +
      '<div class="jn-delta__v">数据不足</div><div class="jn-delta__s">' + sub + '</div></div>';
  }
  var d1 = moneyCell('较昨日（今日）', today.profit, yest ? '昨日 ' + sign(yest.profit) + ' 元' : '更早无数据');
  var d2 = (last7 && prev7) ? moneyCell('较上周（7日累计）', sum(last7) - sum(prev7),
    '本周 ' + sign(r2(sum(last7))) + ' · 上周 ' + sign(r2(sum(prev7)))) : offCell('较上周（7日累计）', '累计满 14 天后可见');
  var d3 = (last30 && prev30) ? moneyCell('较上月（30日累计）', sum(last30) - sum(prev30),
    '近30天 ' + sign(r2(sum(last30))) + ' · 前30天 ' + sign(r2(sum(prev30)))) : offCell('较上月（30日累计）', '累计满 60 天后可见');

  var bi = vals.indexOf(Math.max.apply(null, vals)), si = vals.indexOf(Math.min.apply(null, vals));
  // 完整分析（弹窗用）：结构/class 与旧 inline 卡完全一致，仅承载位置改为 modal
  var fullHtml =
    '<div class="jn jn--fund"><div class="jn-head"><div><h3>智能分析</h3>' +
      '<div class="jn-sub">看看今天赚的比平时多还是少，再和上周、上月比一比</div></div></div>' +
      '<div class="jn-hero"><div class="jn-hero__num" style="color:' + colorOf(hero) + '">' + sign(hero) + ' 元</div>' +
      '<div class="jn-hero__calc">今天 ' + sign(today.profit) + ' 元 · 平时平均 ' + sign(avg) + ' 元</div></div>' +
      '<div class="jn-note ' + tone + '">' + esc(msg) + '</div>' +
      '<div class="jn-deltas">' + d1 + d2 + d3 + '</div>' +
      '<div class="jn-metrics">' +
        metric('平时平均每天', sign(avg) + ' 元', true) +
        metric('赚最多的一天', sign(vals[bi]) + ' 元 · ' + md(winRows[bi].date)) +
        metric('亏最多的一天', sign(vals[si]) + ' 元 · ' + md(winRows[si].date)) +
        metric('赚钱天数', posDays + ' / ' + vals.length + ' 天') +
      '</div></div>';
  var badgeCls = flat ? '' : (hero > 0 ? 'up' : 'down');
  var badgeTxt = flat ? '趋势平稳' : (hero > 0 ? '跑赢均值' : '低于均值');
  var inlineP = (flat
      ? '今天收益和平时平均差不多（差值 < 3 元）；'
      : '今天比平时平均' + (hero > 0 ? '多赚 ' + hero : '少赚 ' + (-hero)) + ' 元，') +
    '这段时间 ' + vals.length + ' 天里有 ' + posDays + ' 天在赚钱。';
  box.innerHTML =
    '<div class="f-insight-pill tone-' + badgeCls + '">' +
      '<span class="f-insight-badge ' + badgeCls + '">' + badgeTxt + '</span>' +
      '<span class="f-insight-msg">' + esc(inlineP) + '</span>' +
      '<button type="button" class="jn-sm__more" id="profitInsightMore" style="margin-left:auto;">详细分析 ›</button>' +
    '</div>';
  var moreBtn = document.getElementById('profitInsightMore');
  enhanceInsightNumbers(box);
  if (moreBtn) moreBtn.addEventListener('click', function(){
    openInsightModal('基金收益智能分析', fullHtml, ICONS.lightbulb);
  });
}

async function loadProfitHistory() {
  var data = await api('/api/fund/profit-history', { loadingText: stepText('正在加载每日收益曲线…') });
  window._profitSeries = data.series || [];
  // 封存事件后到时再重绘一次（独立请求，失败静默为无标记）
  api('/api/fund/archive-events').then(function(d){
    window._archiveEvents = d.events || [];
    applyProfitFilter();
  }).catch(function(){ window._archiveEvents = []; });
  applyProfitFilter();
}

// Hero 环图品牌紫阶梯配色（chart 扇区与自定义 legend 色点共用，替代旧 10 色渐变调色板）
var FUND_DONUT_COLORS = ['#7C3AED','#A855F7','#c084fc','#6d28d9','#ddd6fe','#9333ea','#e9d5ff','#5b21b6','#d8b4fe','#8b5cf6'];
function drawChart(items) {
  var el = document.getElementById('fundChart');
  if (!el) return;
  // 封存持仓不进持仓分布饼图（行内仍展示单只现值）
  items = items.filter(function(i){ return !i.archived; });
  var labels = items.map(function(i){ return i.name; });
  var values = items.map(function(i){ return i.value; });
  if (chart) chart.destroy();
  var wrap = el.closest('.fund-donut-wrap');
  var legendEl = document.getElementById('fundChartLegend');
  // Hero 迷你环图：空数据时父容器挂 data-empty 走 CSS 占位，不画空饼，legend 同步清空
  if (!items.length) {
    if (wrap) wrap.setAttribute('data-empty', '1');
    if (legendEl) legendEl.innerHTML = '';
    return;
  }
  if (wrap) wrap.removeAttribute('data-empty');
  var total = values.reduce(function(s, v){ return s + (+v || 0); }, 0);
  // 自定义 legend：色点 + 名称（超长省略）+ 占比，竖列放环图右侧（PC/手机同构，基金再多也只在自身框内滚动）
  if (legendEl) {
    legendEl.innerHTML = items.map(function(it, i){
      var pct = total ? Math.round((+it.value || 0) / total * 100) : 0;
      return '<div class="lg-row" title="' + esc(it.name) + '">' +
        '<span class="lg-dot" style="background:' + FUND_DONUT_COLORS[i % FUND_DONUT_COLORS.length] + '"></span>' +
        '<span class="lg-name">' + esc(it.name) + '</span>' +
        '<span class="lg-pct">' + pct + '%</span></div>';
    }).join('');
  }
  chart = new Chart(el, {
    type: 'doughnut',
    data: { labels: labels, datasets: [{ data: values, backgroundColor: FUND_DONUT_COLORS }] },
    options: { cutout: '62%', plugins: { legend: { display: false }, title: { display: false } } }
  });
}

// ---------- 单只基金近30日净值 ----------
// 后端 /api/fund/:id/nav-history 兜底返回 45 条 (加仓按日期回填的覆盖力),
// 曲线场景只取后 30 条 → 手机看 30 个交易日不挤, 语义贴 "近 30 天"
window.viewNavHistory = async function(btn){
  var id = btn.dataset.id;
  var name = btn.dataset.name || '';
  var code = btn.dataset.code || '';
  var html =
    '<p class="muted">近 30 个交易日单位净值走势（数据源：天天基金 F10 历史接口）。</p>' +
    '<div id="navChartWrap" style="max-width:640px;margin:0 auto;"><canvas id="navChart"></canvas></div>' +
    '<h3 style="margin:16px 0 8px;font-size:15px;">每日净值明细</h3>' +
    '<div class="scroll-box"><table><thead><tr style="background:var(--surface-2);"><th>日期</th><th>单位净值</th><th>较前一日</th></tr></thead><tbody id="navTbody"></tbody></table></div>';
  openModal('近30净值 · ' + name + ' (' + code + ')', html);
  try {
    var d = await api('/api/fund/' + id + '/nav-history', { loadingText: '正在加载近30日净值…' });
    var series = (d.navHistory || []).slice(-30);
    if (!series.length) {
      document.getElementById('navChartWrap').innerHTML = '<p class="muted" style="text-align:center;padding:24px;">暂无历史净值数据</p>';
      document.getElementById('navTbody').innerHTML = '<tr><td colspan="3" data-label="提示" class="muted">暂无数据</td></tr>';
      return;
    }
    var labels = series.map(function(s){ return s.date.slice(5); });  // MM-DD
    var vals = series.map(function(s){ return s.nav; });
    if (navChart) navChart.destroy();   // 防内存泄漏: 重开前先销毁上次的实例
    navChart = new Chart(document.getElementById('navChart'), {
      type: 'line',
      data: { labels: labels, datasets: [{
        label: '单位净值', data: vals,
        borderColor: '#4a6cf7', backgroundColor: 'rgba(74,108,247,.12)',
        fill: true, tension: 0.3,
        pointRadius: series.length > 15 ? 0 : 2   // 30 条数据点太密则隐藏
      }] },
      options: {
        responsive: true, maintainAspectRatio: true, aspectRatio: 2.5,
        plugins: { legend: { display: false } },
        scales: { y: { ticks: { callback: function(v){ return Number(v).toFixed(4); } } } }
      }
    });
    // 表格倒序 + 较前一日 %
    var rows = [];
    for (var i = series.length - 1; i >= 0; i--) {
      var s = series[i];
      var prev = i > 0 ? series[i - 1].nav : null;
      var change = prev ? (s.nav - prev) / prev * 100 : null;
      var color = change == null ? 'var(--faint)' : (change >= 0 ? 'var(--up)' : 'var(--down)');
      var text = change == null ? '—' : (sign(change) + '%');
      rows.push('<tr><td data-label="日期">' + s.date + '</td><td data-label="单位净值">' + s.nav.toFixed(4) + '</td><td data-label="较前一日" style="color:' + color + '">' + text + '</td></tr>');
    }
    document.getElementById('navTbody').innerHTML = rows.join('');
  } catch(e) {
    alertModal(e.message, {ok:false});
  }
};

// ---------- 持仓增删改 ----------
function fundForm(f) {
  f = f || {};
  var id = f.id || '';
  // 仅新建弹窗提供「按份额 / 按金额」分段；编辑态维持份额直填
  var seg = id ? '' :
    '<div class="fund-mode-seg">' +
      '<button type="button" class="fund-mode-btn is-on" data-mode="shares">按份额建仓</button>' +
      '<button type="button" class="fund-mode-btn" data-mode="amount">按金额买入</button>' +
    '</div>';
  var sharesPane =
    '<div class="fund-mode-pane is-on" data-pane="shares"><div class="row">' +
      '<div><label for="fShares">持有份额</label><input id="fShares" type="number" step="0.01" placeholder="如 1000" value="' + (f.shares != null ? f.shares : '') + '"></div>' +
      '<div><label for="fCostNav">成本净值（买入时单位净值）</label><input id="fCostNav" type="number" step="0.0001" placeholder="如 1.2345" value="' + (f.cost_nav != null ? f.cost_nav : '') + '"></div>' +
    '</div></div>';
  var amountPane = id ? '' :
    '<div class="fund-mode-pane" data-pane="amount">' +
      '<label for="fAmount">投入金额（元）</label><input id="fAmount" type="number" step="0.01" placeholder="如 10000">' +
      '<label for="fBuyNav">买入净值（选填）</label><input id="fBuyNav" type="number" step="0.0001" placeholder="留空=按今日实时估值净值">' +
      '<p class="muted" style="font-size:12px;margin-top:2px;">首笔按金额建仓：份额 = 金额 ÷ 买入净值，成本净值取买入净值。</p>' +
    '</div>';
  var html =
    '<label for="fCode">基金代码（6位数字）</label><input id="fCode" placeholder="如 000001" value="' + esc(f.code||'') + '">' +
    seg + sharesPane + amountPane +
    (id ? '<label style="display:flex;align-items:center;gap:8px;margin-top:8px;"><input type="checkbox" id="fArchived" style="width:auto;"' + (f.archived ? ' checked' : '') + '> 已封存（不进入统计与日报，仍可加仓）</label>' : '') +
    '<div style="margin-top:12px;"><button class="btn" id="fSave">保存</button> ' +
    '<button class="btn gray" onclick="closeModal()">取消</button></div>';
  openModal(id ? '修改持仓' : '添加持仓', html, null, true);
  // 分段切换：两个面板显隐互换（.is-on 挂上即重播淡入横移动画）
  var curMode = 'shares';
  Array.prototype.forEach.call(document.querySelectorAll('.fund-mode-btn'), function(btn){
    btn.addEventListener('click', function(){
      curMode = btn.dataset.mode;
      Array.prototype.forEach.call(document.querySelectorAll('.fund-mode-btn'), function(b){
        b.classList.toggle('is-on', b === btn);
      });
      Array.prototype.forEach.call(document.querySelectorAll('.fund-mode-pane'), function(p){
        p.classList.toggle('is-on', p.dataset.pane === curMode);
      });
    });
  });
  document.getElementById('fSave').addEventListener('click', async function(){
    var code = document.getElementById('fCode').value.trim();
    var payload;
    if (!id && curMode === 'amount') {
      payload = {
        code: code, mode: 'amount',
        amount: document.getElementById('fAmount').value,
        buyNav: document.getElementById('fBuyNav').value || undefined
      };
    } else {
      payload = {
        code: code,
        shares: document.getElementById('fShares').value,
        cost_nav: document.getElementById('fCostNav').value
      };
    }
    var arcEl = document.getElementById('fArchived');
    if (arcEl) payload.archived = arcEl.checked;
    try {
      if (id) await api('/api/fund/' + id, { method:'PUT', body: payload });
      else await api('/api/fund', { method:'POST', body: payload });
      closeModal();
      await loadReport();
    } catch(e){ alertModal(e.message, {ok:false}); }
  });
}
window.editFund = function(id){ fundForm((window._items||[]).filter(function(x){return x.id===id;})[0]); };
// 封存/解封：翻转 archived，现值字段原样回传（PUT 要求完整持仓字段）
window.toggleArchiveFund = function(id, archived){
  var it = (window._items||[]).filter(function(x){return x.id===id;})[0];
  if (!it) return;
  var next = archived ? 0 : 1;
  confirmModal(next ? '封存持仓' : '解封持仓',
    next ? '封存后该基金不进入收益统计与日报，仍可加仓、查看净值与记录。确认封存？'
         : '解封后该基金恢复进入收益统计与日报。确认解封？',
    async function(){
      try {
        await api('/api/fund/' + id, { method:'PUT', body:{ code: it.code, shares: it.shares, cost_nav: it.cost_nav, archived: !!next } });
        await loadReport();
      } catch(e){ alertModal(e.message, {ok:false}); }
    });
};
window.delFund = async function(id){
  confirmModal('删除持仓', '确认删除该持仓?', async function(){
    try { await api('/api/fund/' + id, { method:'DELETE' }); await loadReport(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
};
window.shareLink = async function(id, reset){
  async function openShare(doReset) {
    var d = await api('/api/fund/' + id + '/share-link' + (doReset ? '?reset=1' : ''));
    openModal('免密加仓链接',
      '<p class="muted">此链接长期有效，任何人打开无需登录即可为该基金补录买入（自动累计份额并重算成本）。请妥善保管。</p>' +
      '<input id="shareUrl" value="' + esc(d.link) + '" readonly style="margin-bottom:8px;">' +
      '<button class="btn" onclick="copyShare()">复制链接</button> ' +
      '<button class="btn gray" onclick="shareLink(' + id + ', true)">重置链接</button>' +
      (doReset ? '<p class="msg ok" style="margin-top:8px;">链接已重置，旧链接已失效</p>' : ''));
  }
  if (reset) return confirmModal('重置链接', '重置后，旧链接将立即失效，已分享出去的旧链接将无法再使用。确认重置？', function(){ return openShare(true); });
  try { await openShare(false); } catch(e){ alertModal(e.message, {ok:false}); }
};
window.copyShare = function(){
  var el = document.getElementById('shareUrl');
  el.select();
  try { document.execCommand('copy'); alertModal('已复制'); } catch(e) { alertModal('请手动复制', {ok:false}); }
};
// 页面内加仓（弹窗）
window.buyFundUI = async function(id){
  var f = (window._items||[]).filter(function(x){return x.id===id;})[0];
  if (!f) return;
  // 先拉历史净值 + 服务端"今天"(用全局 tz_offset), 供选日期回填净值
  var navMap = {}, today = '';
  try {
    var nh = await api('/api/fund/' + id + '/nav-history', { loadingText: '正在加载历史净值…' });
    today = nh.today || '';
    (nh.navHistory||[]).forEach(function(h){ navMap[h.date] = h.nav; });
  } catch(e) { /* 拉失败不阻塞: 用户仍可手填净值或选今天靠后端实时拉 */ }
  if (!today) today = new Date(Date.now() + 8*3600*1000).toISOString().slice(0,10);
  var html =
    '<p class="muted">当前持有 <b>' + fmtMoney(f.shares) + '</b> 份 · 成本净值 <b>' + f.cost_nav + '</b>。按金额买入，系统自动累计份额并重算成本。</p>' +
    '<input type="hidden" id="buyId" value="' + id + '">' +
    '<label for="buyDate">买入日期</label><input id="buyDate" type="date" value="' + today + '" max="' + today + '">' +
    '<label for="buyAmount">买入金额(元)</label><input id="buyAmount" type="number" step="0.01" placeholder="如 1000">' +
    '<label for="buyNavInput">买入净值（默认按日期自动带出，可改）</label><input id="buyNavInput" type="number" step="0.0001" value="' + (f.current_nav||'') + '">' +
    '<p class="muted" style="font-size:12px;margin-top:4px;">选择今天=实时估算净值；选择历史日=该日单位净值（周末/节假日无数据请手填）。</p>' +
    '<div style="margin-top:12px;"><button class="btn" id="buyConfirm">确认加仓</button> ' +
    '<button class="btn gray" onclick="closeModal()">取消</button></div>';
  openModal('加仓 · ' + f.name + ' (' + f.code + ')', html, null, true);
  // 日期变更时自动回填净值: 今天用当前估值, 历史日查 navMap, 无数据清空让用户手填
  var dEl = document.getElementById('buyDate');
  var nEl = document.getElementById('buyNavInput');
  function syncNav(){
    var d = dEl.value;
    if (!d) return;
    if (d === today) { nEl.value = f.current_nav || ''; nEl.placeholder = '当前估值净值'; return; }
    if (navMap[d] != null) { nEl.value = navMap[d]; nEl.placeholder = ''; return; }
    nEl.value = '';
    nEl.placeholder = '该日无净值数据，请手填';
  }
  dEl.addEventListener('change', syncNav);
  document.getElementById('buyConfirm').addEventListener('click', async function(){
    var payload = {
      amount: document.getElementById('buyAmount').value,
      buyNav: document.getElementById('buyNavInput').value || undefined,
      buyDate: document.getElementById('buyDate').value || undefined
    };
    try {
      var r = await api('/api/fund/' + id + '/buy', { method:'POST', body: payload });
      closeModal();
      alertModal('加仓成功！新增 ' + r.addShares + ' 份，当前共 ' + r.newShares + ' 份，成本净值 ' + r.newCostNav);
      await loadReport();
    } catch(e){ alertModal(e.message, {ok:false}); }
  });
};
document.getElementById('fNew').addEventListener('click', function(){ fundForm({}); });

// ---------- 日报配置（走通用 push API, module=fund）----------
var rcChannelPick = null;
async function loadReportConfig() {
  var chData = await api('/api/notify/channels', { loadingText: stepText('正在加载通知渠道…') });
  var items = chData.channels.map(function(c){ return { value: c.id, label: c.name + ' [' + chTypeLabel(c.type) + ']' }; });

  var data = await api('/api/push/fund', { loadingText: stepText('正在加载日报推送配置…') });
  var cfg = data.config;
  rcChannelPick = initListPick(document.getElementById('rcChannel'), items, cfg.channel_ids || []);
  document.getElementById('rcFormat').value = cfg.format || 'text';
  document.getElementById('rcEnabled').checked = !!cfg.enabled;
  setPushSummary(!!cfg.enabled);
  rcHourPick = initMultiPick(document.getElementById('rcHour'), 0, 23, cfg.hours || [15], function(n){ return n + '点'; });
}
var rcHourPick = null;
document.getElementById('rcSave').addEventListener('click', async function(){
  if (!requirePushChannels(rcChannelPick)) return;
  var payload = {
    channel_ids: rcChannelPick ? rcChannelPick.getValues() : [],
    format: document.getElementById('rcFormat').value,
    hours: rcHourPick ? rcHourPick.getString() : '15',
    enabled: document.getElementById('rcEnabled').checked
  };
  try { await api('/api/push/fund', { method:'PUT', body: payload }); setPushSummary(payload.enabled); alertModal('日报配置已保存'); }
  catch(e){ alertModal(e.message, {ok:false}); }
});
document.getElementById('rcSend').addEventListener('click', async function(){
  if (!requirePushChannels(rcChannelPick)) return;
  var btn = this; btn.disabled = true; btn.textContent = '发送中...';
  try { setLoadingProgress(90); var r = await api('/api/fund/report/send', { method:'POST', loadingText: '正在发送基金日报…' }); alertModal(r.message || '已推送'); }
  catch(e){ alertModal(e.message, { ok:false }); }
  finally { btn.disabled = false; btn.textContent = '立即发送日报'; }
});

// ---------- 持仓分析 ----------
var SIGNAL_COLOR = { danger:'var(--danger)', warn:'var(--warn)', success:'var(--ok)', info:'var(--label)' };
document.getElementById('anRun').addEventListener('click', async function(){
  var q = '?stopLoss=' + encodeURIComponent(document.getElementById('anStopLoss').value) +
    '&takeProfit=' + encodeURIComponent(document.getElementById('anTakeProfit').value) +
    '&concentration=' + encodeURIComponent(document.getElementById('anConcentration').value);
  try {
    var d = await api('/api/fund/analysis' + q);
    var box = document.getElementById('anResult');
    if (!d.items || !d.items.length) { box.innerHTML = '<p class="muted">' + esc(d.disclaimer||'暂无持仓') + '</p>'; return; }
    var html = '';
    if (d.summary && d.summary.length) {
      html += '<div style="background:var(--surface-2);border:1px solid var(--border-strong);border-radius:6px;padding:10px;margin-bottom:12px;">' +
        '<b>组合提示</b><ul style="margin:6px 0 0 18px;">' +
        d.summary.map(function(s){ return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></div>';
    }
    html += d.items.map(function(it){
      var sig = it.signals.map(function(s){
        return '<div style="color:' + (SIGNAL_COLOR[s.level]||'var(--label)') + ';font-size:14px;">• ' + esc(s.text) + '</div>';
      }).join('');
      return '<div style="background:var(--surface-2);border-radius:6px;padding:12px;margin-bottom:10px;">' +
        '<div><b>' + esc(it.name) + ' (' + it.code + ')</b> · 占比 ' + it.weight + '%</div>' +
        '<div class="muted" style="font-size:13px;margin-top:2px;">持仓 ' + esc(it.shares) +
          ' 份 · 当前净值 ' + esc(it.current_nav) + ' · 购买净值 ' + esc(it.cost_nav) + '</div>' +
        sig +
        '<div class="muted" style="font-size:13px;margin-top:6px;">' +
          '止损参考净值: ' + it.targets.stopLossNav + ' · 止盈参考净值: ' + it.targets.takeProfitNav + '</div>' +
        '</div>';
    }).join('');
    html += '<p class="muted" style="font-size:12px;margin-top:8px;">' + esc(d.disclaimer) + '</p>';
    box.innerHTML = html;
  } catch(e){ alertModal(e.message, {ok:false}); }
});

// ---------- 情景测算 ----------
document.getElementById('scRun').addEventListener('click', async function(){
  var payload = {
    code: document.getElementById('scCode').value.trim() || undefined,
    amount: document.getElementById('scAmount').value,
    nav: document.getElementById('scNav').value || undefined,
    takeProfit: document.getElementById('scTakeProfit').value,
    stopLoss: document.getElementById('scStopLoss').value
  };
  try {
    var d = await api('/api/fund/scenario', { method:'POST', body: payload });
    var box = document.getElementById('scResult');
    var rows = d.scenarios.map(function(s){
      return '<tr><td data-label="假设涨幅">' + sign(s.changePct) + '%</td>' +
        '<td data-label="对应净值">' + s.targetNav + '</td>' +
        '<td data-label="持仓现值">' + fmtMoney(s.value, {frac:2}) + '</td>' +
        '<td data-label="盈亏" style="color:' + colorOf(s.profit) + '">' + sign(s.profit) + '</td></tr>';
    }).join('');
    box.innerHTML =
      '<p>投入 <b>' + d.amount + '</b> 元 · 买入净值 <b>' + d.buyNav + '</b> · 可得约 <b>' + d.shares + '</b> 份</p>' +
      '<table><thead><tr><th>假设涨幅</th><th>对应净值</th><th>持仓现值</th><th>盈亏</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div style="margin-top:10px;background:var(--surface-3);border-radius:6px;padding:10px;font-size:14px;">' +
        ICONS.target + '止盈 ' + sign(d.targets.takeProfitPct) + '% → 净值 ' + d.targets.takeProfitNav + '，盈利约 ' + d.targets.takeProfitProfit + ' 元<br>' +
        ICONS.stop_circle + '止损 ' + sign(d.targets.stopLossPct) + '% → 净值 ' + d.targets.stopLossNav + '，亏损约 ' + d.targets.stopLossProfit + ' 元' +
      '</div>' +
      '<p class="muted" style="font-size:12px;margin-top:8px;">' + esc(d.disclaimer) + '</p>';
  } catch(e){ alertModal(e.message, {ok:false}); }
});

// 工具卡 Tab：持仓分析 / 情景测算 两个 pane 显隐互换（纯前端，接口不变）
Array.prototype.forEach.call(document.querySelectorAll('.fund-tool-tabs button'), function(btn){
  btn.addEventListener('click', function(){
    Array.prototype.forEach.call(document.querySelectorAll('.fund-tool-tabs button'), function(b){
      b.classList.toggle('is-on', b === btn);
    });
    var pane = btn.dataset.pane;
    document.getElementById('paneAn').classList.toggle('is-on', pane === 'an');
    document.getElementById('paneSc').classList.toggle('is-on', pane === 'sc');
  });
});

(async function(){
  // 区间偏好先于首屏 loadReport 恢复，使首次 applyProfitFilter 即按记忆值渲染，无二次重绘闪烁
  restoreSelectPref(document.getElementById('profitRange'), 'fundProfitRange');
  _initTotal = 4; _initStep = 0;   // loadReport(净值汇总+收益曲线) + loadReportConfig(渠道+推送配置)
  showLoading('加载中…');   // 外层占位：保持计数>0，使 4 个串行请求间进度不被归零重置
  try { await loadReport(); await loadReportConfig(); }
  catch(e){ if (String(e.message).indexOf('登录')>=0) navTo('/login'); else alertModal(e.message, {ok:false}); }
  finally { _initTotal = 0; hideLoading(); }
  // 小组件「添加持仓」深链：?add=1 自动弹新建表单（参数消费后清除，刷新页面不重复弹）
  try {
    if (new URLSearchParams(location.search).get('add') === '1') {
      history.replaceState(null, '', location.pathname);
      fundForm({});
    }
  } catch(_e) {}
  // 绑定筛选胶囊（select 在 loadReport 时 DOM 已就绪）；切换时持久化区间偏好
  var _prEl = document.getElementById('profitRange');
  var _fPills = document.getElementById('fRangePills');
  function syncFRangePills(){
    if (!_fPills || !_prEl) return;
    _fPills.querySelectorAll('button[data-val]').forEach(function(b){
      b.classList.toggle('active', b.dataset.val === _prEl.value);
    });
  }
  if (_fPills && _prEl) {
    syncFRangePills();
    _fPills.addEventListener('click', function(e){
      var b = e.target.closest('button[data-val]');
      if (!b) return;
      _prEl.value = b.dataset.val;
      syncFRangePills();
      saveSelectPref(_prEl, 'fundProfitRange');
      applyProfitFilter();
    });
  }
  _prEl.addEventListener('change', function(){ syncFRangePills(); saveSelectPref(_prEl, 'fundProfitRange'); applyProfitFilter(); });
  // 手动刷新净值: 拉最新估算 + 覆盖今日 fund_profit_daily 快照(修 -本金 类污染)
  // 只刷数据不推送; 如需重发日报, 另点"立即发送日报"按钮
  bindClickBusy(document.getElementById('fRefresh'), async function(){
    var r = await api('/api/fund/refresh', { method:'POST', loadingText:'正在刷新净值并更新今天的收益…' });
    await loadReport();
    var tip = '刷新完成: 成功 ' + r.refreshed + ' 只' +
      (r.fallback ? '; 缓存兜底 ' + r.fallback + ' 只' : '') +
      (r.missing ? '; 无净值 ' + r.missing + ' 只(按成本价计, 今日收益记 0)' : '');
    alertModal(tip);
  });
  // 初始化投资策略悬浮面板 (独立入口, 不阻塞主流程)
  initStrategyPanel();
})();

// ============ 投资策略: 悬浮按钮 + 可拖拽面板 ============
// 已设置(内容非空) -> 显示 📝 圆形悬浮按钮, 点击展开面板; 未设置 -> 显示底部"记录我的投资策略"CTA 按钮.
// 面板可通过标题栏拖动(桌面 mousedown / 移动 touchstart), 位置存 localStorage, 下次打开复原.
// Markdown 查看/编辑统一复用全站通用组件 renderMarkdown + mountMarkdownEditor(与待办备注同一套, 含附件上传).
var _stratLoaded = null;   // 服务端已保存的内容, 用于取消编辑时回退
var _stratMaxMb = 5;       // 附件单文件上限(全站同一配置, 挂载前拉取, 服务端另有强校验)
function _stratRefreshEntry(content){
  var hasContent = !!(content && content.trim());
  var fab = document.getElementById('stratFab');
  var cta = document.getElementById('stratSetup');
  if (hasContent) { if (fab) fab.style.display = 'inline-block'; if (cta) cta.style.display = 'none'; }
  else { if (fab) fab.style.display = 'none'; if (cta) cta.style.display = 'inline-block'; }
}
function _stratIsMobile(){ return window.matchMedia && window.matchMedia('(max-width: 640px)').matches; }
function _stratOpen(){
  var panel = document.getElementById('stratPanel');
  if (!panel) return;
  panel.style.display = 'flex';
  // App 壳: 浮层打开期间禁用原生下拉刷新(内部 .strat-body 滚动时 body 不滚, 原生会误判在顶部),
  // 立即上报一次, 不等 500ms 兜底
  document.body.classList.add('strat-panel-on');
  if (typeof window._appShellReport === 'function') window._appShellReport();
  // 恢复上次位置 + 尺寸(仅桌面; 手机走 CSS 贴底浮层)
  if (!_stratIsMobile()) {
    try {
      var pos = JSON.parse(localStorage.getItem('stratPanelPos') || 'null');
      if (pos && typeof pos.left === 'number' && typeof pos.top === 'number') {
        // 复原位置前夹一次视口, 防止上次拖到边缘后窗口缩小导致飞出屏外
        var w = (pos.width && pos.width > 0) ? pos.width : panel.offsetWidth;
        var h = (pos.height && pos.height > 0) ? pos.height : panel.offsetHeight;
        var left = Math.max(4, Math.min(window.innerWidth - w - 4, pos.left));
        var top = Math.max(4, Math.min(window.innerHeight - h - 4, pos.top));
        panel.style.left = left + 'px'; panel.style.top = top + 'px';
        panel.style.right = 'auto'; panel.style.bottom = 'auto';
        if (pos.width) panel.style.width = pos.width + 'px';
        if (pos.height) panel.style.height = pos.height + 'px';
      }
    } catch(e){}
  }
  _stratShowView(_stratLoaded);
}
function _stratClose(){
  var panel = document.getElementById('stratPanel');
  if (panel) panel.style.display = 'none';
  // 恢复 App 壳原生下拉刷新并立即重算（避免关面板后刷新被卡住禁用）
  document.body.classList.remove('strat-panel-on');
  if (typeof window._appShellReport === 'function') window._appShellReport();
}
function _stratShowView(content){
  var view = document.getElementById('stratView');
  // 与待办备注同一渲染入口(marked + DOMPurify); 空内容保留引导提示
  view.innerHTML = (content && content.trim())
    ? renderMarkdown(content)
    : '<p class="muted">还没有内容, 点右上"编辑"开始记录你的投资策略</p>';
  mdTaskToBoxes(view);
  view.style.display = 'block';
  var ta = document.getElementById('stratEditor');
  // 已挂载 md 编辑器则整体隐藏 .mde(ta 已被移入其中); 未挂载时隐藏裸 textarea
  if (ta._mdeRoot) ta._mdeRoot.style.display = 'none';
  else ta.style.display = 'none';
  document.getElementById('stratEdit').style.display = 'inline-block';
  document.getElementById('stratSave').style.display = 'none';
  document.getElementById('stratCancel').style.display = 'none';
}
function _stratShowEdit(content){
  var ta = document.getElementById('stratEditor');
  // 首次进入懒挂载 md 编辑器(与待办备注同款, 含图片/附件上传; 走用户级文件通道)。
  // mountMarkdownEditor 会把 ta 移入新建的 .mde 容器, 并叠加 .mde-text 样式。
  if (!ta._mdeRoot) {
    mountMarkdownEditor(ta, {
      maxMb: _stratMaxMb,
      upload: async function(file){
        var fd = new FormData();
        fd.append('file', file);
        fd.append('ref', 'strategy');
        // 裸 fetch 传 FormData(不经 api(): 它固定 JSON 编码); 通用登录态上传, 个人数据不带 X-Data-As
        var res = await fetch('/api/files/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
        var d = await res.json().catch(function(){ return {}; });
        if (!res.ok || !d.success) throw new Error(d.message || '上传失败');
        return d.attachment;
      }
    });
    ta._mdeRoot = ta.closest('.mde');
    ta.style.display = '';   // 清掉 pages.js 里的内联 display:none, 显隐改由 .mde 根接管
  }
  ta.value = content || '';
  ta.dispatchEvent(new Event('input'));   // 同步刷新预览分段
  var writeBtn = ta._mdeRoot.querySelector('.mde-seg button[data-m="write"]');
  if (writeBtn) writeBtn.click();         // 每次进入回到"写"分段
  document.getElementById('stratView').style.display = 'none';
  ta._mdeRoot.style.display = 'block';
  document.getElementById('stratEdit').style.display = 'none';
  document.getElementById('stratSave').style.display = 'inline-block';
  document.getElementById('stratCancel').style.display = 'inline-block';
  setTimeout(function(){ ta.focus(); }, 30);
}
// 保存当前位置+尺寸到 localStorage (仅桌面, 手机端由 CSS 强制布局, 不写)
function _stratPersistBox(panel){
  if (_stratIsMobile()) return;
  try {
    localStorage.setItem('stratPanelPos', JSON.stringify({
      left: parseInt(panel.style.left, 10) || panel.getBoundingClientRect().left,
      top: parseInt(panel.style.top, 10) || panel.getBoundingClientRect().top,
      width: panel.offsetWidth,
      height: panel.offsetHeight
    }));
  } catch(e){}
}
function _stratBindDrag(){
  var panel = document.getElementById('stratPanel');
  var head = document.getElementById('stratHead');
  if (!panel || !head) return;
  var dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
  function down(clientX, clientY){
    if (_stratIsMobile()) return;   // 手机: 面板贴底固定, 禁拖动
    dragging = true;
    var rect = panel.getBoundingClientRect();
    // 切换到 left/top 定位, 释放 right/bottom; 同时锁死当前宽高避免 resize:both 被右侧夹紧改变
    panel.style.left = rect.left + 'px'; panel.style.top = rect.top + 'px';
    panel.style.right = 'auto'; panel.style.bottom = 'auto';
    panel.style.width = rect.width + 'px'; panel.style.height = rect.height + 'px';
    sx = clientX; sy = clientY; ox = rect.left; oy = rect.top;
    document.body.style.userSelect = 'none';
  }
  function move(clientX, clientY){
    if (!dragging) return;
    var nx = ox + (clientX - sx), ny = oy + (clientY - sy);
    var w = panel.offsetWidth, h = panel.offsetHeight;
    nx = Math.max(4, Math.min(window.innerWidth - w - 4, nx));
    ny = Math.max(4, Math.min(window.innerHeight - h - 4, ny));
    panel.style.left = nx + 'px'; panel.style.top = ny + 'px';
  }
  function up(){
    if (!dragging) return;
    dragging = false;
    document.body.style.userSelect = '';
    _stratPersistBox(panel);
  }
  head.addEventListener('mousedown', function(e){
    // 点击按钮/关闭区不触发拖动
    if (e.target.closest('button') || e.target.closest('.strat-close')) return;
    down(e.clientX, e.clientY); e.preventDefault();
  });
  document.addEventListener('mousemove', function(e){ move(e.clientX, e.clientY); });
  document.addEventListener('mouseup', up);
  head.addEventListener('touchstart', function(e){
    if (_stratIsMobile()) return;
    if (e.target.closest('button') || e.target.closest('.strat-close')) return;
    var t = e.touches[0]; down(t.clientX, t.clientY);
    if (e.cancelable) e.preventDefault();   // 屏蔽浏览器边缘手势(返回/翻页)
  }, {passive: false});
  document.addEventListener('touchmove', function(e){
    if (!dragging) return; var t = e.touches[0]; move(t.clientX, t.clientY);
    if (e.cancelable) e.preventDefault();
  }, {passive: false});
  document.addEventListener('touchend', up);
  // 监听 resize:both 拖角落造成的尺寸变化, 持久化 (ResizeObserver 覆盖桌面主流浏览器)
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(function(){
      if (panel.style.display === 'none' || _stratIsMobile()) return;
      _stratPersistBox(panel);
    });
    ro.observe(panel);
  }
}
// FAB 悬浮按钮可拖动: 位移 < 阈值视为点击(打开面板), 否则视为拖动(仅挪位置, 存 localStorage)
// 手机上 CSS 已把 fab 缩到 48px 右下 16px, 但用户仍可能需要挪开避免挡视线
function _stratBindFabDrag(){
  var fab = document.getElementById('stratFab');
  if (!fab) return;
  var DRAG_THRESHOLD = 5;   // 位移 <5px 判定点击
  var dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
  // 恢复上次 FAB 位置(桌面/手机通用; 一份 storage)
  function _restoreFabPos(){
    try {
      var pos = JSON.parse(localStorage.getItem('stratFabPos') || 'null');
      if (pos && typeof pos.left === 'number' && typeof pos.top === 'number') {
        var w = fab.offsetWidth || 52, h = fab.offsetHeight || 52;
        var left = Math.max(4, Math.min(window.innerWidth - w - 4, pos.left));
        var top = Math.max(4, Math.min(window.innerHeight - h - 4, pos.top));
        fab.style.left = left + 'px'; fab.style.top = top + 'px';
        fab.style.right = 'auto'; fab.style.bottom = 'auto';
      }
    } catch(e){}
  }
  _restoreFabPos();
  window.addEventListener('resize', _restoreFabPos);   // 屏幕方向/尺寸变化时夹回视口
  function down(clientX, clientY){
    dragging = true; moved = false;
    var rect = fab.getBoundingClientRect();
    fab.style.left = rect.left + 'px'; fab.style.top = rect.top + 'px';
    fab.style.right = 'auto'; fab.style.bottom = 'auto';
    sx = clientX; sy = clientY; ox = rect.left; oy = rect.top;
    document.body.style.userSelect = 'none';
  }
  function move(clientX, clientY){
    if (!dragging) return;
    var dx = clientX - sx, dy = clientY - sy;
    if (!moved && (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD)) moved = true;
    if (!moved) return;
    var w = fab.offsetWidth, h = fab.offsetHeight;
    var nx = Math.max(4, Math.min(window.innerWidth - w - 4, ox + dx));
    var ny = Math.max(4, Math.min(window.innerHeight - h - 4, oy + dy));
    fab.style.left = nx + 'px'; fab.style.top = ny + 'px';
  }
  function up(){
    if (!dragging) return;
    dragging = false;
    document.body.style.userSelect = '';
    if (moved) {
      try { localStorage.setItem('stratFabPos', JSON.stringify({ left: parseInt(fab.style.left,10), top: parseInt(fab.style.top,10) })); } catch(e){}
    } else {
      // 未达拖动阈值 -> 视为点击, 打开面板
      _stratOpen();
    }
  }
  fab.addEventListener('mousedown', function(e){ down(e.clientX, e.clientY); e.preventDefault(); });
  document.addEventListener('mousemove', function(e){ move(e.clientX, e.clientY); });
  document.addEventListener('mouseup', up);
  fab.addEventListener('touchstart', function(e){
    var t = e.touches[0]; down(t.clientX, t.clientY);
    // 一按下就 preventDefault, 屏蔽浏览器边缘手势(返回/翻页)与页面滚动
    if (e.cancelable) e.preventDefault();
  }, {passive: false});
  document.addEventListener('touchmove', function(e){
    if (!dragging) return; var t = e.touches[0]; move(t.clientX, t.clientY);
    if (e.cancelable) e.preventDefault();   // 拖动中禁页面滚动 & 手势
  }, {passive: false});
  document.addEventListener('touchend', up);
  fab.addEventListener('touchcancel', up);
  // 阻断浏览器原生 click(手机上 touchend 后仍会补一次), 由我们自己在 up() 里派发"点击=打开"
  fab.addEventListener('click', function(e){ e.preventDefault(); e.stopPropagation(); });
}
function initStrategyPanel(){
  // 预取附件大小上限(与待办同一全局配置); 失败保持默认 5, 服务端仍强校验
  api('/api/public/attach-max-mb').then(function(d){
    if (d && d.max_mb) _stratMaxMb = d.max_mb;
  }).catch(function(){});
  // 拉取当前内容, 决定入口形态; 失败时保持默认 CTA 可见, 不阻塞用户
  api('/api/fund/strategy').then(function(d){
    _stratLoaded = d && d.content || '';
    _stratRefreshEntry(_stratLoaded);
  }).catch(function(err){
    console.warn('[strategy] load failed:', err && err.message);
    _stratRefreshEntry('');   // 兜底: 显示 CTA 按钮, 用户仍可进入编辑并保存
  });
  _stratBindFabDrag();   // FAB 悬浮按钮可拖动(手机端尤其需要, 避免挡视线)
  // 顶栏统一入口（旧 FAB/CTA 已由 CSS 隐藏，DOM 与拖拽逻辑保留）：有内容开查看态，空内容直接进编辑
  var stratTopBtn = document.getElementById('stratTopBtn');
  if (stratTopBtn) stratTopBtn.addEventListener('click', function(){
    _stratOpen();
    if (!_stratLoaded || !_stratLoaded.trim()) _stratShowEdit(_stratLoaded);
  });
  document.getElementById('stratSetup').addEventListener('click', function(){
    _stratOpen(); _stratShowEdit(_stratLoaded);
  });
  document.getElementById('stratClose').addEventListener('click', _stratClose);
  document.getElementById('stratEdit').addEventListener('click', function(){ _stratShowEdit(_stratLoaded); });
  document.getElementById('stratCancel').addEventListener('click', function(){ _stratShowView(_stratLoaded); });
  bindClickBusy(document.getElementById('stratSave'), async function(){
    var v = document.getElementById('stratEditor').value;
    var r = await api('/api/fund/strategy', { method: 'PUT', body: { content: v }, loadingText: '正在保存投资策略…' });
    if (r && r.success) {
      _stratLoaded = v;
      _stratRefreshEntry(_stratLoaded);
      _stratShowView(_stratLoaded);
    }
  });
  _stratBindDrag();
}
`;

// 免密加仓公开页 JS（无需登录，通过 URL 中的 token 操作）
const PUBLIC_BUY_JS = `
var token = location.pathname.split('/').filter(Boolean).pop();
var msg = document.getElementById('msg');
var profitChartInst = null;
// 加仓选日期时回填净值: 服务端下发的历史净值 map(YYYY-MM-DD -> nav), 与"今天"字符串一并保存
var _navMap = {};
var _todayStr = '';
var _curNavCache = 0;

function drawProfitChart(series) {
  var box = document.getElementById('chartBox');
  var canvas = document.getElementById('profitChart');
  var tbody = document.getElementById('profitTbody');
  if (!box || !canvas || !tbody) return;
  if (!series || !series.length) { box.style.display = 'none'; return; }
  box.style.display = 'block';
  var labels = series.map(function(s){ return s.date.slice(5); });
  var data = series.map(function(s){ return s.profit; });
  if (profitChartInst) profitChartInst.destroy();
  profitChartInst = new Chart(canvas, {
    type:'line',
    data:{ labels: labels, datasets:[{ label:'持仓收益(元)', data: data, borderColor:'#4a6cf7', backgroundColor:'rgba(74,108,247,.12)', fill:true, tension:.3 }] },
    options:{ plugins:{ legend:{ display:false } }, scales:{ y:{ title:{ display:true, text:'收益(元)' } } } }
  });
  // 明细表：日期倒序，含较前一天差额
  var sign = function(n){ return (n>=0?'+':'') + n; };
  var rows = [];
  for (var i = series.length - 1; i >= 0; i--) {
    var s = series[i];
    var delta = i > 0 ? Math.round((s.profit - series[i-1].profit) * 100) / 100 : null;
    var pc = s.profit >= 0 ? 'var(--up)' : 'var(--down)';
    var dc = delta != null ? (delta >= 0 ? 'var(--up)' : 'var(--down)') : 'var(--faint)';
    var dt = delta != null ? sign(delta) + ' 元' : '—';
    rows.push('<tr><td data-label="日期">' + s.date + '</td>' +
      '<td data-label="持仓收益" style="color:' + pc + '">' + sign(s.profit) + ' 元</td>' +
      '<td data-label="较前一天" style="color:' + dc + '">' + dt + '</td></tr>');
  }
  tbody.innerHTML = rows.join('');
}

// 日期变更时同步净值输入框: 今天=实时估值, 历史日查 map, 缺失清空让用户手填
function syncBuyNavByDate() {
  var dEl = document.getElementById('buyDate');
  var nEl = document.getElementById('buyNav');
  if (!dEl || !nEl) return;
  var d = dEl.value;
  if (!d) return;
  if (d === _todayStr) { nEl.value = _curNavCache || ''; nEl.placeholder = '当前估值净值'; return; }
  if (_navMap[d] != null) { nEl.value = _navMap[d]; nEl.placeholder = ''; return; }
  nEl.value = '';
  nEl.placeholder = '该日无净值数据，请手填';
}

async function loadInfo() {
  try {
    setLoadingProgress(90);   // 单请求：推进度条爬升，营造实时加载进度感
    var d = await api('/api/public/fund/' + token, { loadingText: '正在加载基金信息与近30天收益曲线…' });
    var f = d.fund;
    _todayStr = d.today || '';
    _curNavCache = f.current_nav || 0;
    _navMap = {};
    (d.navHistory||[]).forEach(function(h){ _navMap[h.date] = h.nav; });
    document.getElementById('fundName').textContent = f.name + ' (' + f.code + ')';
    // 封存提示：加仓成功后 loadInfo 会重跑，用固定 id 防止重复插入
    var arcBox = document.getElementById('content');
    var oldTip = document.getElementById('arcTip');
    if (f.archived && !oldTip) {
      var tip = document.createElement('p');
      tip.id = 'arcTip';
      tip.className = 'muted';
      tip.style.cssText = 'font-size:12px;text-align:center;margin:0 0 10px;';
      tip.textContent = '该基金已封存，仍可加仓，但不再计入收益统计与日报。';
      arcBox.insertBefore(tip, arcBox.firstChild);
    } else if (!f.archived && oldTip) oldTip.remove();
    document.getElementById('curNav').textContent = f.current_nav + ' (' + (f.gszzl>=0?'+':'') + f.gszzl + '%)';
    document.getElementById('curShares').textContent = fmtMoney(f.shares);
    document.getElementById('curCost').textContent = f.cost_nav;
    document.getElementById('buyNav').value = f.current_nav || '';
    var dEl = document.getElementById('buyDate');
    if (dEl && _todayStr) {
      dEl.value = _todayStr;
      dEl.max = _todayStr;
    }
    document.getElementById('content').style.display = 'block';
    drawProfitChart(d.profitSeries);
  } catch(e) {
    document.getElementById('content').innerHTML = '<p class="msg err" style="display:block;">' + esc(e.message) + '</p>';
  }
}
var _bdEl = document.getElementById('buyDate');
if (_bdEl) _bdEl.addEventListener('change', syncBuyNavByDate);
document.getElementById('buyForm').addEventListener('submit', async function(e){
  e.preventDefault();
  var payload = {
    amount: document.getElementById('amount').value,
    buyNav: document.getElementById('buyNav').value || undefined,
    buyDate: (document.getElementById('buyDate')||{}).value || undefined
  };
  try {
    var r = await api('/api/public/fund/' + token + '/buy', { method:'POST', body: payload });
    showMsg(msg, '加仓成功！新增 ' + r.addShares + ' 份，当前共 ' + r.newShares + ' 份，成本净值 ' + r.newCostNav, true);
    await loadInfo();
    document.getElementById('amount').value = '';
  } catch(err) { showMsg(msg, err.message, false); }
});
loadInfo();
bindQuickLogin('fund');
`;

// 体重曲线页 JS
const WEIGHT_JS = `
bindLogout();
bindModal();
mountDataSwitcher('weight');
var wChart = null, cmpChart = null;
var members = [];
var unit = 'jin';
var COLORS = ['#667eea','#f5222d','#52c41a','#faad14','#13c2c2','#722ed1','#eb2f96','#fa8c16'];
// 成员头像底色：按 member.id 稳定取色（与资产 TYPE_COLOR 同色系，彩底白字首字）
var MEMBER_COLORS = ['#7C3AED','#34b34a','#f97316','#0ea5e9','#A855F7','#13c2c2'];

function unitLabel(){ return unit === 'kg' ? '公斤' : '斤'; }
function toDisplay(kg){ return unit === 'jin' ? Math.round(kg * 2 * 10) / 10 : kg; }
function toKg(v){ v = parseFloat(v); return unit === 'jin' ? v / 2 : v; }
function todayStr(){ var d = new Date(Date.now() + 8*3600*1000); return d.toISOString().slice(0,10); }
var allRecords = [];
// 统一只显示成员名：好友成员也不再拼「属主昵称·」前缀（用户意志，2026-11）
function mdName(m){
  return m.name;
}
// 当前是否在 X-Data-As 共享数据源（好友功能只属于本人身份，共享时隐藏入口）
function weightSharingSource(){ return !!dataShareGet('weight'); }

// Hero 体重看板：大字最新体重 + 大白话差值 Pill + 渐变 SVG Sparkline + 区间定位条
var _lastHeroWeight = null;
function renderWeightHero(mid, allRecs) {
  var numEl = document.getElementById('heroNum');
  var unitEl = document.getElementById('heroUnit');
  var metaEl = document.getElementById('heroMeta');
  var deltasEl = document.getElementById('heroDeltas');
  var sparkEl = document.getElementById('heroSpark');
  var posEl = document.getElementById('wRangePosBox');
  if (!numEl || !unitEl || !metaEl || !deltasEl || !sparkEl) return;
  unitEl.textContent = unitLabel();
  var m = mid != null ? members.filter(function(x){ return x.id === mid; })[0] : null;
  if (!m) {
    metaEl.textContent = '最新体重';
    numEl.textContent = '--';
    deltasEl.innerHTML = '';
    sparkEl.innerHTML = '';
    if (posEl) posEl.style.display = 'none';
    _lastHeroWeight = null;
    return;
  }
  var recs = allRecs.filter(function(r){ return r.member_id === m.id; })
    .sort(function(a, b){ return a.record_date < b.record_date ? -1 : 1; });
  if (!recs.length) {
    metaEl.textContent = mdName(m) + ' · 暂无记录';
    numEl.textContent = '--';
    deltasEl.innerHTML = '';
    sparkEl.innerHTML = '';
    if (posEl) posEl.style.display = 'none';
    _lastHeroWeight = null;
    return;
  }
  var latest = recs[recs.length - 1];
  var latestV = toDisplay(latest.weight);
  _lastHeroWeight = latestV;
  var round1 = function(n){ return Math.round(n * 10) / 10; };
  metaEl.textContent = mdName(m) + ' · 最近称重 ' + latest.record_date.slice(5).replace('-', '/');
  numEl.textContent = String(latestV);

  // 找不晚于指定日期的最近一条记录
  function nearestBefore(day){ for (var i = recs.length - 1; i >= 0; i--) { if (recs[i].record_date <= day) return recs[i]; } return null; }
  function shiftDays(baseStr, n){
    var d = new Date(Date.parse(baseStr + 'T00:00:00'));
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  }
  var prev = null;
  for (var i = recs.length - 1; i >= 0; i--) { if (recs[i].record_date < latest.record_date) { prev = recs[i]; break; } }
  var refWeek = nearestBefore(shiftDays(latest.record_date, 7));
  var refMonth = nearestBefore(shiftDays(latest.record_date, 30));

  function pill(label, ref) {
    if (!ref) return '<span class="weight-delta-pill">' + label + ' <b>暂无对比</b></span>';
    var d = round1(latestV - toDisplay(ref.weight));
    var cls = d < 0 ? 'down' : d > 0 ? 'up' : '';
    var txt = d < 0 ? ('轻了 ' + Math.abs(d)) : d > 0 ? ('重了 ' + d) : '持平';
    return '<span class="weight-delta-pill ' + cls + '">' + label + ' <b>' + txt + '</b></span>';
  }
  deltasEl.innerHTML = pill('比上次', prev) + pill('比上周', refWeek) + pill('比上月', refMonth);

  // Sparkline：取最近 20 条，归一化到 260×64 视框 + 渐变填充
  var pts = recs.slice(-20).map(function(r){ return toDisplay(r.weight); });
  if (posEl) {
    if (pts.length >= 2) {
      var pMin = Math.min.apply(null, pts), pMax = Math.max.apply(null, pts);
      var pct = pMax > pMin ? Math.max(4, Math.min(96, Math.round((latestV - pMin) / (pMax - pMin) * 100))) : 50;
      var U = unitLabel();
      var gapMin = round1(latestV - pMin);
      var posDesc = gapMin <= 0
        ? ('就是近期最轻（比最重轻了 ' + round1(pMax - latestV) + ' ' + U + '）')
        : ('离近期最轻还差 ' + gapMin + ' ' + U);
      posEl.style.display = 'block';
      posEl.innerHTML =
        '<div class="weight-range-pos__head"><span>近 ' + pts.length + ' 次区间</span><strong style="color:' + (gapMin <= 0 ? 'var(--ok-text)' : 'var(--text-strong)') + ';">' + posDesc + '</strong></div>' +
        '<div class="weight-range-pos__track"><div class="weight-range-pos__dot" style="left:' + pct + '%"></div></div>' +
        '<div class="weight-range-pos__labels"><span>最轻 <b style="color:var(--ok-text);">' + pMin + '</b></span><span>← 越往左越轻</span><span>最重 <b>' + pMax + '</b></span></div>';
    } else {
      posEl.style.display = 'none';
    }
  }
  if (pts.length < 2) { sparkEl.innerHTML = ''; return; }
  var W = 260, H = 64, pad = 6;
  var min = Math.min.apply(null, pts), max = Math.max.apply(null, pts);
  var span = (max - min) || 1;
  var stepX = (W - pad * 2) / (pts.length - 1);
  var coords = pts.map(function(v, i){
    var x = pad + i * stepX;
    var y = pad + (H - pad * 2) * (1 - (v - min) / span);
    return [round1(x), round1(y)];
  });
  var linePts = coords.map(function(c){ return c[0] + ',' + c[1]; }).join(' ');
  var areaPts = linePts + ' ' + coords[coords.length - 1][0] + ',' + H + ' ' + coords[0][0] + ',' + H;
  var lastPt = coords[coords.length - 1];
  sparkEl.innerHTML =
    '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<defs><linearGradient id="wHeroGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#10B981" stop-opacity="0.22"/><stop offset="100%" stop-color="#10B981" stop-opacity="0"/></linearGradient></defs>' +
      '<polygon fill="url(#wHeroGrad)" points="' + areaPts + '"/>' +
      '<polyline fill="none" stroke="#10B981" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="' + linePts + '"/>' +
      '<circle cx="' + lastPt[0] + '" cy="' + lastPt[1] + '" r="4" fill="#10B981" stroke="var(--surface)" stroke-width="1.5"/>' +
    '</svg>';
}

function applyFilter() {
  var s = document.getElementById('fStart').value;
  var e = document.getElementById('fEnd').value;
  var filtered = allRecords.filter(function(r){
    if (s && r.record_date < s) return false;
    if (e && r.record_date > e) return false;
    return true;
  });
  // 曲线/记录表只统计启用成员（停用成员历史数据保留但不展示）
  var active = members.filter(function(m){ return !m.disabled; });
  // 本人成员（is_self，兜底自己拥有的第一个）：默认/点「自己」时智能分析与历史记录的对象
  var selfM = active.filter(function(m){ return m.is_self && !m.friend && !m.shared; })[0]
    || active.filter(function(m){ return !m.friend && !m.shared; })[0]
    || active[0] || null;
  var selfId = selfM ? selfM.id : null;
  // 智能分析/历史记录选择失效（停用/删除/好友停用）→ 回本人；曲线聚焦失效 → 回全部对比
  if (wInsightMid != null && !active.some(function(m){ return m.id === wInsightMid; })) wInsightMid = selfId;
  if (wInsightMid == null) wInsightMid = selfId;
  if (wChartFocus != null && !active.some(function(m){ return m.id === wChartFocus; })) wChartFocus = null;
  drawChart(active, filtered, wChartFocus);
  // 历史记录跟随曲线焦点：null=全部成员，选中成员=只看该成员
  renderRecordTable(active, filtered, wChartFocus);
  renderWeightInsight(active, filtered, wInsightMid, selfId);
  renderWeightHero(wInsightMid, allRecords);
}
// chip 选择后统一重绘三处（曲线/智能分析/历史记录）
function redrawWeightViews() {
  var f = document.getElementById('fStart').value;
  var e = document.getElementById('fEnd').value;
  var filtered = allRecords.filter(function(r){
    if (f && r.record_date < f) return false;
    if (e && r.record_date > e) return false;
    return true;
  });
  var active = members.filter(function(m){ return !m.disabled; });
  drawChart(active, filtered, wChartFocus);
  var selfM = active.filter(function(m){ return m.is_self && !m.friend && !m.shared; })[0]
    || active.filter(function(m){ return !m.friend && !m.shared; })[0]
    || active[0] || null;
  renderRecordTable(active, filtered, wChartFocus);
  renderWeightInsight(active, filtered, wInsightMid, selfM ? selfM.id : null);
  renderWeightHero(wInsightMid, allRecords);
}

async function loadAll() {
  var data = await api('/api/weight/chart');
  members = data.members;
  allRecords = data.records;
  unit = data.weight_unit || 'jin';
  var us = document.getElementById('unitSel');
  if (us) us.value = unit;
  // 单位分段控件：隐藏 select 是值载体，seg 按钮负责展示与点击
  var seg = document.getElementById('unitSeg');
  if (seg) Array.prototype.forEach.call(seg.querySelectorAll('button'), function(b){
    b.classList.toggle('on', b.getAttribute('data-v') === unit);
  });
  renderMembers(data.members);
  // 录入下拉只列启用成员；好友成员只读，不能替对方录入（管理列表 renderMembers 仍显示已停用，灰色可重新启用）
  renderMemberSelect(data.members.filter(function(m){ return !m.disabled && !m.friend; }));
  updateUnitLabels();
  var dateInput = document.getElementById('recDate');
  if (dateInput && !dateInput.value) dateInput.value = todayStr();
  applyFilter();
  // 竞赛结果：启用成员（自己/共享/好友）多于 1 人才开赛
  var rb = document.getElementById('wRaceBtn');
  if (rb) rb.style.display = members.filter(function(m){ return !m.disabled; }).length > 1 ? '' : 'none';
  // 新布局：竞赛卡片整体显隐（按钮仍在卡内，上方 style.display 保持兼容）
  var rbox = document.getElementById('wRaceBox');
  if (rbox) rbox.style.display = members.filter(function(m){ return !m.disabled; }).length > 1 ? '' : 'none';
}
function updateUnitLabels() {
  var l = document.getElementById('recWeightLabel');
  if (l) l.textContent = '体重(' + unitLabel() + ')';
}
function renderMembers(list) {
  var box = document.getElementById('memberList');
  box.innerHTML = list.map(function(m){
    var sharedTag = m.shared ? ' <span class="tag user" style="padding:0 6px;border-radius:8px;font-size:11px;">共享</span>' : '';
    var friendTag = m.friend ? ' <span class="tag" style="padding:0 6px;border-radius:8px;font-size:11px;background:var(--hover-brand);color:var(--brand-text);">好友</span>' : '';
    var offTag = m.disabled ? ' <span class="tag" style="background:var(--surface-2);color:var(--muted);padding:0 6px;border-radius:8px;font-size:11px;">已停用</span>' : '';
    // 自己的启用成员已对好友可见时加小眼睛提示（停用中好友本就看不到，不显示以免误解）
    var visMark = (!m.shared && !m.friend && !m.disabled && m.friend_visible) ? ' <span title="对好友可见" style="display:inline-flex;align-items:center;vertical-align:-2px;">' + ICONS.eye + '</span>' : '';
    var nameStyle = m.disabled ? 'color:var(--muted);text-decoration:line-through;' : 'color:inherit;';
    // 已停用 / 好友成员不可录入：名字渲染为不可点击的纯文本（共享引用 shared 仍可写，保持可点）
    var clickable = !m.disabled && !m.friend;
    var nameHtml = clickable
      ? '<a href="#" onclick="selMember(' + m.id + ');return false;" style="' + nameStyle + 'text-decoration:none;">' + esc(mdName(m)) + '</a>'
      : '<span title="' + (m.friend ? '好友成员，仅可查看' : '成员已停用') + '" style="' + nameStyle + 'cursor:default;">' + esc(mdName(m)) + '</span>';
    var avatar = '<span class="w-member-avatar' + (m.disabled ? ' is-off' : '') + '" style="background:' + MEMBER_COLORS[Math.abs(m.id) % MEMBER_COLORS.length] + '">' + esc(mdName(m).charAt(0)) + '</span>';
    return '<span class="tag user" style="margin:2px 4px;padding:4px 12px 4px 5px;' + (m.disabled ? 'opacity:.75;' : '') + '">' +
      avatar + nameHtml + sharedTag + friendTag + visMark + offTag +
      ' <a href="#" title="更多操作" onclick="mMenu(' + m.id + ');return false;" style="margin-left:2px;color:var(--muted);font-weight:bold;text-decoration:none;">⋯</a></span>';
  }).join('') || '<span class="muted">暂无成员</span>';
}
function selMember(id) {
  var sel = document.getElementById('recMember');
  // 仅当下拉里确实存在该成员（启用且非好友只读）才选中，避免浏览器回退选中第一项
  if (!sel) return;
  if (!Array.prototype.some.call(sel.options, function(o){ return o.value === String(id); })) return;
  sel.value = id;
}
function renderMemberSelect(list) {
  var sel = document.getElementById('recMember');
  var cur = sel.value;
  sel.innerHTML = list.map(function(m){ return '<option value="' + m.id + '">' + esc(m.name) + '</option>'; }).join('');
  if (cur) sel.value = cur; // 保持选择, 默认第一个(浏览器默认选中首项)
}
// selectedMid=null 且成员>1：全部成员对比模式（全彩实测线，不画均值）；
// selectedMid 有值（单成员自动选中/手动 chip 选中）：聚焦该成员——其实测线实色加粗、
// 附橙色均值虚线，其余成员实测线淡化。_mid/_avg/_color 供联动识别（Chart.js 忽略未知字段）
function drawChart(mlist, records, selectedMid) {
  var byMember = {};
  mlist.forEach(function(m){ byMember[m.id] = { name: mdName(m), data: {} }; });
  var dates = {};
  records.forEach(function(r){ if (byMember[r.member_id]) { byMember[r.member_id].data[r.record_date] = toDisplay(r.weight); dates[r.record_date] = 1; } });
  var labels = Object.keys(dates).sort();
  var focusMid = selectedMid != null ? selectedMid : (mlist.length === 1 ? mlist[0].id : null);
  var datasets = [];
  mlist.forEach(function(m, i){
    var color = COLORS[i % COLORS.length];
    var series = labels.map(function(d){ var v = byMember[m.id].data[d]; return v != null ? v : null; });
    var mLabel = mdName(m);
    var focused = focusMid != null && m.id === focusMid;
    datasets.push({ label: mLabel, data: series, _mid: m.id, _avg: false, _color: color,
      borderColor: focusMid == null || focused ? color : 'rgba(150,156,170,.35)',
      backgroundColor: focused ? 'rgba(124,58,237,0.12)' : color,
      fill: focused ? true : false,
      spanGaps: true, tension: .32,
      borderWidth: focused ? 2.6 : 2, pointRadius: 0, pointHitRadius: 14 });
    // 均值虚线只属于聚焦成员（全部对比模式不画任何均值）
    if (focused) {
      var have = series.filter(function(v){ return v != null; });
      if (have.length) {
        var mavg = Math.round(have.reduce(function(s, v){ return s + v; }, 0) / have.length * 10) / 10;
        datasets.push({ label: mLabel + ' 均值', data: labels.map(function(){ return mavg; }),
          _mid: m.id, _avg: true, _color: color,
          borderColor: '#f97316', borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, fill: false });
      }
    }
  });
  if (wChart) wChart.destroy();
  var el = document.getElementById('weightChart');
  wChart = new Chart(el, { type: 'line', data: { labels: labels, datasets: datasets },
    options: {
      // index：同一日期的所有成员一起进 tooltip（nearest 只出单点，成员点重叠/悬在线段上时会被点密的线抢走）
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top', filter: function(item){ return (item.text || '').indexOf(' 均值') === -1; } },
        // 聚焦某成员时 tooltip 只留该成员实测线（淡化的其他成员不进提示）；全部对比模式仍按日期列出所有成员
        tooltip: { filter: function(item){ return !item.dataset._avg && (focusMid == null || item.dataset._mid === focusMid); } }
      },
      scales: { y: { title: { display: true, text: '体重(' + unitLabel() + ')' } } }
    } });
}

// wInsightMid：智能分析/历史记录当前成员（默认本人 is_self，永不为 null——无成员时空态）
// wChartFocus：曲线聚焦成员；null=全部成员对比（点「自己」时的状态：曲线全部、判断/记录看本人）
var wInsightMid = null, wChartFocus = null, _wCtx = null;
/**
 * 体重智能分析：最新体重 vs 区间均值 + 较昨日/上周/上月 + 区间基准。
 * 体重方向不做好坏评判，差值用中性色 + ↑/↓ 箭头；周/月对比取全量记录就近基准日。
 * @param {Array} mlist - 启用成员
 * @param {Array} filtered - 当前区间内记录
 */
function renderWeightInsight(mlist, filtered, mid, selfId) {
  _wCtx = { mlist: mlist, filtered: filtered };
  var box = document.getElementById('wInsight');
  if (!box) return;
  var sortAsc = function(a){ return a.slice().sort(function(x, y){ return x.record_date < y.record_date ? -1 : 1; }); };
  var recsOf = function(list, memberId){ return sortAsc(list.filter(function(r){ return r.member_id === memberId; })); };
  if (!mlist.length || mid == null) { box.innerHTML = ''; return; }
  // chips：「自己」=曲线全部对比+判断看本人；成员按钮=曲线/判断/历史都聚焦该成员
  var chipsHtml = function() {
    if (mlist.length <= 1) return '';
    var selfOn = wChartFocus == null ? ' class="on"' : '';
    var selfBtn = selfId != null
      ? '<button type="button" data-self="1" data-self-id="' + selfId + '"' + selfOn + '>全部</button>'
      : '';
    return '<div class="jn-members">' + selfBtn + mlist.map(function(x){
      return '<button type="button" data-mid="' + x.id + '"' + (wChartFocus === x.id ? ' class="on"' : '') + '>' + esc(mdName(x)) + '</button>';
    }).join('') + '</div>';
  };
  var m = mlist.filter(function(x){ return x.id === mid; })[0];
  if (!m) { box.innerHTML = ''; return; }
  // 全部态（点「全部」/默认）判断对象是本人成员，标题标「（默认）」；只有自己一个启用成员时无需标注
  var defTag = (wChartFocus == null && mid === selfId && mlist.length > 1) ? '（默认）' : '';
  // 排行榜入口：手机端落在智能分析标题行（PC 端用侧栏竞赛卡，.jn-race-btn 默认隐藏）
  var raceBtn = members.filter(function(x){ return !x.disabled; }).length > 1
    ? '<button type="button" class="jn-race-btn" id="wRaceBtn" onclick="openRaceModal()">' + ICONS.trophy + '排行榜</button>' : '';
  // 选中成员在当前区间无记录：渲染空态卡（保留成员切换）
  if (!recsOf(filtered, mid).length) {
    box.innerHTML = '<div class="jn-sm"><div class="jn-sm__head"><div class="jn-title-row"><span class="jn-sm__title">' + ICONS.lightbulb + '智能分析 · ' + esc(mdName(m)) + defTag + '</span>' + raceBtn + '</div></div>' +
      chipsHtml() + '<p class="jn-sm__p" style="color:var(--muted)">这段时间还没有 TA 的体重记录</p></div>';
    bindWeightChips(box, mlist, filtered);
    enhanceInsightNumbers(box);
    return;
  }
  var recs = recsOf(filtered, mid);                // 区间内（升序）
  var allM = recsOf(allRecords, mid);              // 全量（升序，周月对比用）
  var vals = recs.map(function(r){ return toDisplay(r.weight); });
  var round1 = function(n){ return Math.round(n * 10) / 10; };
  var avg = round1(vals.reduce(function(s, v){ return s + v; }, 0) / vals.length);
  var latest = recs[recs.length - 1];
  var latestV = toDisplay(latest.weight);
  var hero = round1(latestV - avg);
  var md = function(d){ return d.slice(5).replace('-', '/'); };
  var sign1 = function(n){ return (n > 0 ? '+' : '') + round1(n); };
  var U = function(){ return ' ' + unitLabel(); };

  // 固定窗口（全量记录）：近 7 天 [今天-6, 今天]，前 7 天 [今天-13, 今天-7]
  function dateShift(base, n){ var d = new Date(base + 'T00:00:00'); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); }
  function meanBetween(lo, hi) {
    var v = allM.filter(function(r){ return r.record_date >= lo && r.record_date <= hi; }).map(function(r){ return toDisplay(r.weight); });
    return v.length ? round1(v.reduce(function(s, x){ return s + x; }, 0) / v.length) : null;
  }
  var t = todayStr();
  var m7 = meanBetween(dateShift(t, 6), t);
  var mp7 = meanBetween(dateShift(t, 13), dateShift(t, 7));
  // 基准日：不晚于指定日期的最近一条记录
  function nearestBefore(day){ for (var i = allM.length - 1; i >= 0; i--) { if (allM[i].record_date <= day) return allM[i]; } return null; }
  var prev = null;
  for (var i = allM.length - 1; i >= 0; i--) { if (allM[i].record_date < latest.record_date) { prev = allM[i]; break; } }
  var refWeek = nearestBefore(dateShift(t, 7));
  var refMonth = nearestBefore(dateShift(t, 30));

  var flat = Math.abs(hero) < 0.3;
  var heroDiffTxt = flat ? '和这段时间的平均差不多' : ('比这段时间的平均' + (hero > 0 ? '重 ' : '轻 ') + Math.abs(hero) + U());
  var msg = (flat ? '体重' + heroDiffTxt : heroDiffTxt) + '，最新 ' + latestV + U() + '。';
  if (m7 != null && mp7 != null) {
    var tr = round1(m7 - mp7);
    msg += '近 7 天平均 ' + m7 + U() + '，' +
      (Math.abs(tr) < 0.3 ? '和前一周差不多。' : '比前一周（' + mp7 + U() + '）' + (tr < 0 ? '轻了 ' : '重了 ') + Math.abs(tr) + U() + '。');
  }

  function metric(label, value, isBase) {
    return '<div class="jn-metric' + (isBase ? ' jn-metric--base' : '') + '"><span>' + label + '</span><b>' + value + '</b></div>';
  }
  function cell(label, base, ref) {
    if (!ref) return '<div class="jn-delta is-off"><div class="jn-delta__l">' + label + '</div>' +
      '<div class="jn-delta__v">数据不足</div><div class="jn-delta__s">更早无记录</div></div>';
    var d = round1(base - toDisplay(ref.weight));
    var ar = d < 0 ? '↓' : d > 0 ? '↑' : '';
    return '<div class="jn-delta"><div class="jn-delta__l">' + label + '</div>' +
      '<div class="jn-delta__v"><span class="ar" style="color:var(--muted)">' + ar + '</span>' + sign1(d) + U() + '</div>' +
      '<div class="jn-delta__s">' + md(ref.record_date) + ' · ' + toDisplay(ref.weight) + U() + '</div></div>';
  }
  var chips = chipsHtml();
  var hi = vals.indexOf(Math.max.apply(null, vals)), lo = vals.indexOf(Math.min.apply(null, vals));
  // 副标题：统计区间（跟随上方筛选）+ 虚线归属；「自己」态曲线为全部对比、不显示均值线
  var allDates = filtered.map(function(r){ return r.record_date; }).sort();
  var rangeText = allDates.length ? md(allDates[0]) + ' – ' + md(allDates[allDates.length - 1]) : '';
  var sub = (wChartFocus == null)
    ? rangeText + '（按上面选的时间统计）· 曲线图对比所有成员；点名字只看 TA，点「全部」看所有人'
    : rangeText + '（按上面选的时间统计）· 图中橙色虚线是「' + esc(mdName(m)) + '」这段时间的平均体重';

  // 完整分析（弹窗用）：chips/排行榜入口留在摘要卡驱动曲线，不进弹窗（也避免 wRaceBtn 重复 id）
  var badgeCls = flat ? 'flat' : (hero > 0 ? 'up' : 'down');
  var fullHtml =
    '<div class="jn jn--weight"><div class="jn-head"><div><h3>智能分析 · ' + esc(mdName(m)) + defTag + '</h3>' +
      '<div class="jn-sub">' + sub + '</div></div></div>' +
      '<div class="jn-hero"><div class="jn-hero__num">' + sign1(hero) + U() + '</div>' +
      '<div class="jn-hero__calc">最新 ' + latestV + U() + '（' + md(latest.record_date) + '）· 这段时间平均 ' + avg + U() + '</div></div>' +
      '<div class="jn-note flat tone-' + badgeCls + '" data-insight-focus="avg-diff">' + esc(msg) + '</div>' +
      '<div class="jn-deltas">' +
        cell('较昨日', latestV, prev) +
        cell('较上周', latestV, refWeek) +
        cell('较上月', latestV, refMonth) +
      '</div>' +
      '<div class="jn-metrics">' +
        metric('这段时间平均', avg + U(), true) +
        metric('这段时间最高', vals[hi] + U() + ' · ' + md(recs[hi].record_date)) +
        metric('这段时间最低', vals[lo] + U() + ' · ' + md(recs[lo].record_date)) +
        metric('记录天数', recs.length + ' 天') +
      '</div></div>';

  // 摘要卡：hero 中性色（体重只呈现方向不做好坏）+ 灰 chip 结论 + 三格区间变化；chips/排行榜入口留卡底驱动曲线
  // 三格对比的是具体某一天（昨日/上周同日/上月同日的最近记录），标签行必须带出参照日期
  function smCell(label, ref) {
    if (!ref) return '<div class="jn-sm-delta is-off"><div class="jn-sm-delta__l">' + label + '</div>' +
      '<div class="jn-sm-delta__v">数据不足</div></div>';
    var d = round1(latestV - toDisplay(ref.weight));
    var ar = d < 0 ? '↓' : d > 0 ? '↑' : '';
    return '<div class="jn-sm-delta"><div class="jn-sm-delta__l"><span>' + label + '</span>' +
      '<span class="jn-sm-delta__d">' + md(ref.record_date) + '</span></div>' +
      '<div class="jn-sm-delta__v"><span class="ar">' + ar + '</span>' + sign1(d) + U() + '</div></div>';
  }
  var badgeCls = flat ? 'flat' : (hero > 0 ? 'up' : 'down');
  var badgeCls = flat ? 'flat' : (hero > 0 ? 'up' : 'down');
  box.innerHTML =
    '<div class="w-insight-pill tone-' + badgeCls + '">' +
      '<div class="w-insight-pill__top">' +
        '<span class="w-insight-badge ' + badgeCls + '">趋势解读</span>' +
        '<span class="w-insight-msg" data-insight-focus="' + (flat ? 'flat' : 'avg-diff') + '">' + esc(msg) + '</span>' +
        raceBtn +
        '<button type="button" class="jn-sm__more" id="wInsightMore" style="margin-left:auto;">详细分析 ›</button>' +
      '</div>' +
      chips +
    '</div>';
  var wMore = document.getElementById('wInsightMore');
  if (wMore) wMore.addEventListener('click', function(){
    openInsightModal('智能分析 · ' + mdName(m), fullHtml, ICONS.lightbulb);
  });

  bindWeightChips(box, mlist, filtered);
  enhanceInsightNumbers(box);
}

// chip 绑定（每次 innerHTML 重建后重绑；不用委托，避免动态容器在部分 WebView 的事件差异）
// 「自己」=全部态：曲线全部对比(无均值)、判断卡看本人、历史记录全部；
// 成员按钮=聚焦态：曲线只突出该成员+均值、判断卡与历史记录都只看该成员
function bindWeightChips(box, mlist, filtered) {
  var selfBtn = box.querySelector('button[data-self]');
  if (selfBtn) selfBtn.addEventListener('click', function(){
    var selfId = parseInt(selfBtn.getAttribute('data-self-id'), 10);
    wChartFocus = null;
    wInsightMid = selfId;
    redrawWeightViews();
  });
  Array.prototype.forEach.call(box.querySelectorAll('button[data-mid]'), function(btn){
    btn.addEventListener('click', function(){
      var id = parseInt(btn.getAttribute('data-mid'), 10);
      wChartFocus = id;
      wInsightMid = id;
      redrawWeightViews();
    });
  });
}
function renderRecordTable(mlist, records, focusMid) {
  var nameOf = {}; mlist.forEach(function(m){ nameOf[m.id] = mdName(m); });
  var friendOf = {}; mlist.forEach(function(m){ friendOf[m.id] = !!m.friend; });
  var listEl = document.getElementById('recList');
  var countEl = document.getElementById('recCountHint');
  var tb = document.getElementById('recTbody');
  if (focusMid != null) records = records.filter(function(r){ return r.member_id === focusMid; });
  var deltaOf = {};
  var byMember = {};
  records.forEach(function(r){ (byMember[r.member_id] = byMember[r.member_id] || []).push(r); });
  Object.keys(byMember).forEach(function(mid){
    var arr = byMember[mid].slice().sort(function(a,b){ return (a.record_date||'').localeCompare(b.record_date||''); });
    for (var i = 1; i < arr.length; i++) deltaOf[arr[i].id] = arr[i].weight - arr[i-1].weight;
  });
  var sorted = records.slice().sort(function(a,b){ return (b.record_date||'').localeCompare(a.record_date||''); });
  if (countEl) countEl.textContent = '共 ' + sorted.length + ' 条';
  if (listEl) {
    if (!sorted.length) {
      listEl.innerHTML = '<div class="muted" style="text-align:center;padding:24px 0;font-size:13px;">这段时间还没有体重记录</div>';
    } else {
      var U = unit === 'kg' ? 'kg' : '斤';
      listEl.innerHTML = sorted.map(function(r){
        var dwKg = deltaOf[r.id];
        var dw = dwKg != null ? Math.round((unit === 'jin' ? dwKg * 2 : dwKg) * 10) / 10 : null;
        var cls = dw == null ? '' : (dw < 0 ? 'down' : (dw > 0 ? 'up' : ''));
        var chipTxt = dw == null ? '首次' : (dw < 0 ? ('轻 ' + Math.abs(dw)) : (dw > 0 ? ('重 ' + dw) : '持平'));
        var ops = friendOf[r.member_id]
          ? '<span class="w-hist-ops" aria-hidden="true"></span>'
          : '<span class="w-hist-ops"><button type="button" class="w-hist-op" onclick="recEdit(' + r.id + ',' + r.weight + ",'" + r.record_date + "'" + ')">改</button>' +
            '<button type="button" class="w-hist-op del" onclick="recDel(' + r.id + ')">删</button></span>';
        var shortDate = (r.record_date || '').slice(5);
        return '<div class="w-hist-row">' +
          '<div class="w-hist-left">' +
            '<span class="w-hist-dot ' + cls + '"></span>' +
            '<span class="w-hist-date">' + esc(shortDate) + '</span>' +
            '<span class="w-hist-name">' + esc(nameOf[r.member_id] || '') + '</span>' +
          '</div>' +
          '<div class="w-hist-right">' +
            '<span class="w-hist-val">' + toDisplay(r.weight) + ' ' + U + '</span>' +
            '<span class="w-hist-chip ' + cls + '">' + chipTxt + '</span>' +
            ops +
          '</div>' +
        '</div>';
      }).join('');
    }
  }
  if (tb) tb.innerHTML = '';
}
// 增减单元格：增重红色↑、减重绿色↓（箭头表方向，不重复 +/- 与单位，窄列容得下），无上一条显示 —
function deltaCell(deltaKg) {
  if (deltaKg == null) return '<span class="muted">—</span>';
  // kg 模式直接相减会出现 0.2999… 浮点尾差，统一保留 1 位小数
  var d = Math.round(toDisplay(Math.abs(deltaKg)) * 10) / 10;
  if (deltaKg > 0) return '<span style="color:var(--danger);font-weight:700;">↑' + d + '</span>';
  if (deltaKg < 0) return '<span style="color:var(--ok-text);font-weight:700;">↓' + d + '</span>';
  return '<span class="muted">0</span>';
}

// 成员「⋯ 更多」菜单：改名/链接/上移下移/禁用启用/删除 收进一个弹窗，手机好操作
window.mMenu = function(id){
  var m = members.filter(function(x){ return x.id === id; })[0];
  if (!m) return;
  // ownIds 仅含自己拥有的成员（共享引用与好友只读成员都不参与排序）
  var own = !m.shared && !m.friend;
  var ownIds = members.filter(function(x){ return !x.shared && !x.friend; }).map(function(x){ return x.id; });
  var oi = ownIds.indexOf(id);
  function btn(label, onclick, cls, disabled){
    if (disabled) return '<button class="btn gray" style="width:100%;margin-bottom:8px;" disabled>' + label + '</button>';
    return '<button class="btn ' + (cls || 'gray') + '" style="width:100%;margin-bottom:8px;" onclick="' + onclick + '">' + label + '</button>';
  }
  var html;
  if (m.friend) {
    // 好友成员：只读，唯一操作是解除整段好友关系
    html = btn(ICONS.heart_off + '解除好友关系（不影响对方数据）', 'closeModal();fRemove(' + m.owner_id + ')', 'danger');
  } else {
    html = btn(ic('edit') + '改名', 'closeModal();mRename(' + id + ')') +
      btn(ICONS.link + '分享 / 填写链接', 'closeModal();mShare(' + id + ')');
    if (own) {
      // 停用成员必须先启用才能对好友开放：已开放时仍允许关闭，未开放时按钮禁用
      if (m.disabled) {
        html += btn(m.friend_visible ? ICONS.eye_off + '对好友隐藏' : ICONS.eye + '已停用，不可对好友开放',
          m.friend_visible ? 'closeModal();fToggleVisible(' + id + ',0)' : '', 'gray', !m.friend_visible);
      } else {
        html += btn(m.friend_visible ? ICONS.eye_off + '对好友隐藏' : ICONS.eye + '对好友可见', 'closeModal();fToggleVisible(' + id + ',' + (m.friend_visible ? 0 : 1) + ')');
      }
      html +=
        btn(ICONS.arrow_up + '上移', 'closeModal();mMove(' + id + ',-1)', 'gray', oi <= 0) +
        btn(ICONS.arrow_down + '下移', 'closeModal();mMove(' + id + ',1)', 'gray', oi < 0 || oi >= ownIds.length - 1) +
        btn(m.disabled ? ICONS.play + '启用' : ICONS.pause + '禁用', 'closeModal();mToggleDisable(' + id + ')') +
        btn(ic('trash') + '删除', 'closeModal();mDel(' + id + ')', 'danger');
    } else {
      html += btn('移除共享（不影响属主数据）', 'closeModal();mDel(' + id + ')', 'danger');
    }
  }
  html += '<button class="btn gray" style="width:100%;" onclick="closeModal()">取消</button>';
  openModal('成员：' + mdName(m), html);
};
// 自己成员的「对好友可见」开关（仅本人成员，后端再校属主）
window.fToggleVisible = async function(id, show){
  try {
    await api('/api/weight/members/' + id, { method:'PUT', body:{ friend_visible: !!show } });
    await loadAll();
  } catch(e){ alertModal(e.message, {ok:false}); }
};
// 解除好友（双向，不影响双方已有数据）
window.fRemove = async function(ownerId){
  confirmModal('解除好友', '解除后，你们俩的体重页里都看不到对方了，之前记的数据不会丢。\\n如果你们还在同一个组队：队里还有别的好友，你就还在队里；跟队里所有人都解除了，才会自动退队。\\n确认解除吗？', async function(){
    try { await api('/api/weight/friends/' + ownerId, { method:'DELETE' }); await loadAll(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
};
// 上移/下移：仅在自己的成员间调整顺序，提交完整有序 id 列表
window.mMove = async function(id, dir){
  var own = members.filter(function(x){ return !x.shared; });
  var i = own.map(function(x){ return x.id; }).indexOf(id);
  var j = i + dir;
  if (i < 0 || j < 0 || j >= own.length) return;
  var t = own[i]; own[i] = own[j]; own[j] = t;
  try { await api('/api/weight/members/reorder', { method:'PUT', body:{ ids: own.map(function(x){ return x.id; }) } }); await loadAll(); }
  catch(e){ alertModal(e.message, {ok:false}); }
};
// 禁用/启用（仅属主）：停用后曲线/录入/日报隐藏，数据保留
window.mToggleDisable = async function(id){
  var m = members.filter(function(x){ return x.id === id; })[0];
  if (!m) return;
  try { await api('/api/weight/members/' + id, { method:'PUT', body:{ disabled: !m.disabled } }); await loadAll(); }
  catch(e){ alertModal(e.message, {ok:false}); }
};
// 删除：属主可选「仅移除(保留数据,同名可恢复)」或「连数据一起删」；共享方仅解除引用
window.mDel = async function(id){
  var m = members.filter(function(x){ return x.id === id; })[0];
  if (!m) return;
  if (m.shared) {
    confirmModal('移除共享', '移除该共享成员？（不影响属主数据）', async function(){
      try { await api('/api/weight/members/' + id, { method:'DELETE' }); await loadAll(); } catch(e){ alertModal(e.message, {ok:false}); }
    });
    return;
  }
  openModal('删除成员：' + m.name,
    '<p style="line-height:1.6;margin-bottom:14px;">选择删除方式：</p>' +
    '<button class="btn" id="mDelArc" style="width:100%;margin-bottom:8px;">仅移除成员（保留历史数据，以后新建同名可恢复）</button>' +
    '<button class="btn danger" id="mDelPurge" style="width:100%;margin-bottom:8px;">删除成员及其全部体重记录（不可恢复）</button>' +
    '<button class="btn gray" style="width:100%;" onclick="closeModal()">取消</button>');
  document.getElementById('mDelArc').addEventListener('click', async function(){
    try { await api('/api/weight/members/' + id, { method:'DELETE' }); closeModal(); await loadAll(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
  document.getElementById('mDelPurge').addEventListener('click', function(){
    closeModal();
    confirmModal('确认删除全部数据', '将永久删除「' + m.name + '」及其所有体重记录，且不可恢复。确认？', async function(){
      try { await api('/api/weight/members/' + id + '?purge=1', { method:'DELETE' }); await loadAll(); }
      catch(e){ alertModal(e.message, {ok:false}); await loadAll(); }
    });
  });
};
window.mRename = function(id){
  var m = members.filter(function(x){ return x.id === id; })[0];
  var curName = m ? m.name : '';
  openModal('修改成员名',
    '<label for="mReName">成员名称</label><input id="mReName" value="' + esc(curName) + '">' +
    '<div style="margin-top:12px;"><button class="btn" id="mReConfirm">保存</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  document.getElementById('mReConfirm').addEventListener('click', async function(){
    var name = document.getElementById('mReName').value;
    try { await api('/api/weight/members/' + id, { method:'PUT', body:{ name: name } }); closeModal(); await loadAll(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
};
window.mShare = async function(id, reset){
  async function openShare(doReset) {
    var d = await api('/api/weight/members/' + id + '/share-link' + (doReset ? '?reset=1' : ''));
    openModal('免密填写链接',
      '<p class="muted">此链接长期有效，打开无需登录即可填写该成员当天体重。</p>' +
      '<input id="wShareUrl" value="' + esc(d.link) + '" readonly style="margin-bottom:8px;">' +
      '<button class="btn" onclick="wCopy()">复制链接</button> ' +
      '<button class="btn gray" onclick="mShare(' + id + ', true)">重置链接</button>' +
      (doReset ? '<p class="msg ok" style="margin-top:8px;">链接已重置，旧链接已失效</p>' : ''));
  }
  if (reset) return confirmModal('重置链接', '重置后，旧链接将立即失效，已分享出去的旧链接将无法再使用。确认重置？', function(){ return openShare(true); });
  try { await openShare(false); } catch(e){ alertModal(e.message, {ok:false}); }
};
window.wCopy = function(){ var el=document.getElementById('wShareUrl'); el.select(); try{document.execCommand('copy');alertModal('已复制');}catch(e){alertModal('请手动复制', {ok:false});} };
window.recEdit = function(id, curKg, curDate){
  openModal('修改记录',
    '<label for="reD">日期</label><input id="reD" type="date" value="' + curDate + '">' +
    '<label for="reW">体重(' + unitLabel() + ')</label><input id="reW" type="number" step="0.1" value="' + toDisplay(curKg) + '">' +
    '<div style="margin-top:12px;"><button class="btn" id="reConfirm">保存</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  document.getElementById('reConfirm').addEventListener('click', async function(){
    try {
      await api('/api/weight/records/' + id, { method:'PUT', body:{
        weight: toKg(document.getElementById('reW').value),
        record_date: document.getElementById('reD').value
      }});
      closeModal(); await loadAll();
    } catch(e){ alertModal(e.message, {ok:false}); }
  });
};
window.recDel = async function(id){
  confirmModal('删除记录', '删除该记录?', async function(){
    try { await api('/api/weight/records/' + id, { method:'DELETE' }); await loadAll(); } catch(e){ alertModal(e.message, {ok:false}); }
  });
};

document.getElementById('mAdd').addEventListener('click', function(){
  openModal('新建成员',
    '<label for="mName">成员名称</label><input id="mName">' +
    '<div style="margin-top:12px;"><button class="btn" id="mConfirm">创建</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  document.getElementById('mConfirm').addEventListener('click', async function(){
    var name = (document.getElementById('mName').value || '').trim();
    if (!name) { alertModal('请填写成员名称', {ok:false}); return; }
    try {
      var d = await api('/api/weight/members', { method:'POST', body:{ name: name } });
      // 命中同名已归档(软删)成员: 确认是否恢复并关联历史数据
      if (d.needConfirm) {
        closeModal();
        confirmModal('恢复历史成员',
          '「' + d.archivedName + '」此前被移除，但其历史体重记录仍保留。恢复该成员并关联历史记录？',
          async function(){
            try { await api('/api/weight/members', { method:'POST', body:{ name: name, restore: true } }); await loadAll(); alertModal('已恢复「' + d.archivedName + '」及其历史记录'); }
            catch(e){ alertModal(e.message, {ok:false}); }
          });
        return;
      }
      closeModal(); await loadAll();
    } catch(e){ alertModal(e.message, {ok:false}); }
  });
});
document.getElementById('recAdd').addEventListener('click', async function(){
  var w = document.getElementById('recWeight').value;
  if (!w) { alertModal('请填写体重', {ok:false}); return; }
  var payload = { member_id: document.getElementById('recMember').value, weight: toKg(w),
    record_date: document.getElementById('recDate').value || undefined };
  try { var r = await api('/api/weight/records', { method:'POST', body: payload }); alertModal(r.message);
    document.getElementById('recWeight').value = ''; await loadAll(); }
  catch(e){ alertModal(e.message, {ok:false}); }
});
// 单位设置：分段控件（斤/公斤），隐藏 select#unitSel 仅作值载体
var unitSeg = document.getElementById('unitSeg');
var unitSel = document.getElementById('unitSel');
if (unitSeg) unitSeg.addEventListener('click', async function(ev){
  var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-v]') : null;
  if (!btn) return;
  var v = btn.getAttribute('data-v');
  if (v === unit) return;
  if (unitSel) unitSel.value = v;
  try { await api('/api/weight/unit', { method:'PUT', body:{ weight_unit: v } }); await loadAll(); }
  catch(e){ alertModal(e.message, {ok:false}); }
});

// ==================== 体重好友 ====================

// X-Data-As 共享数据源：好友关系属于本人身份，隐藏好友入口、不处理邀请链接
if (weightSharingSource()) {
  var _fb = document.getElementById('fFriend');
  if (_fb) _fb.style.display = 'none';
}

// 「👥 好友」面板：邀请链接管理 + 我的成员开放开关 + 好友列表
async function openFriendPanel() {
  var [d, td] = await Promise.all([api('/api/weight/friends'), api('/api/weight/team')]);
  var inviteHtml;
  if (d.invite) {
    inviteHtml =
      '<label for="fInviteUrl">我的邀请链接（发给家人朋友，对方登录后打开，你们就互相加好友了）</label>' +
      '<input id="fInviteUrl" value="' + esc(d.invite.link) + '" readonly style="margin-bottom:8px;">' +
      '<button class="btn" onclick="fCopyInvite()">复制链接</button> ' +
      '<button class="btn gray" onclick="fResetInvite()">重置链接</button>' +
      '<p class="muted" style="font-size:12px;line-height:1.6;margin:6px 0 0;">重置后旧链接马上作废，已经加上的好友不受影响。</p>';
  } else {
    inviteHtml =
      '<button class="btn" id="fGenInvite" style="width:100%;">生成我的邀请链接</button>' +
      '<p class="muted" style="font-size:12px;line-height:1.6;margin:6px 0 0;">加了好友就能在体重页互相看曲线，只能看、不能帮对方记体重，适合家人朋友一起打卡 PK。</p>';
  }
  // 组队打卡区块：一个链接，进来的所有人两两成为好友
  var teamHtml;
  if (td.team) {
    var tRows = td.team.members.map(function(m){
      var right;
      if (m.is_owner) {
        right = '<span class="tag" style="padding:0 6px;border-radius:8px;font-size:11px;background:var(--hover-brand);color:var(--brand-text);">队长</span>';
      } else {
        // 能打开此面板即本人是队长：非队长成员显示互见状态与踢出入口
        right = (m.mutual ? '' : '<span class="tag" title="你已经和他解除好友，互相看不到曲线了；他还在队里，以后有新人入队仍会自动和他加好友" style="padding:0 6px;border-radius:8px;font-size:11px;background:var(--hover-bg);color:var(--muted);">未互见</span>') +
          '<button class="btn sm danger" onclick="fKick(' + m.uid + ')">踢出</button>';
      }
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 0;border-bottom:1px solid var(--border);">' +
        '<span>' + esc(m.nickname) + ' <span class="muted" style="font-size:12px;">@' + esc(m.username) + '</span></span>' +
        '<span style="display:flex;align-items:center;gap:6px;">' + right + '</span></div>';
    }).join('');
    teamHtml =
      '<label for="fTeamUrl">组队打卡链接（发给家人朋友，谁打开链接加入，大家就自动互相加好友、互相看曲线）</label>' +
      '<input id="fTeamUrl" value="' + esc(td.team.link) + '" readonly style="margin-bottom:8px;">' +
      '<button class="btn" onclick="fCopyTeam()">复制链接</button> ' +
      '<button class="btn gray" onclick="fResetTeam()">重置链接</button>' +
      '<p class="muted" style="font-size:12px;line-height:1.6;margin:6px 0 0;">重置后旧链接马上作废，队里的人和互相可见的关系都保留。当前队里 ' + td.team.members.length + ' 人。</p>' +
      '<div style="margin-top:6px;">' + tRows + '</div>' +
      '<button class="btn danger" style="width:100%;margin-top:10px;" onclick="fDissolve()">解散队伍</button>';
  } else {
    teamHtml =
      '<button class="btn" id="fGenTeam" style="width:100%;">生成组队链接</button>' +
      '<p class="muted" style="font-size:12px;line-height:1.6;margin:6px 0 0;">把链接发给家人朋友：打开链接加入的人会自动互相加好友、互相看到本人那条体重曲线（只能看），适合一群人一起打卡。不想让某人看？在下面「我的好友」里单独跟他解除就行。</p>';
  }
  // 我的成员对好友可见开关：默认全部关闭，由本人显式开放代表自己的成员
  var myMembers = members.filter(function(m){ return !m.shared && !m.friend && !m.archived; });
  var memHtml = myMembers.length ? myMembers.map(function(m){
    // 停用成员不能对好友开放：已开放的允许直接关闭，未开放的只显示「已停用」（先启用才能开放）
    var action;
    if (m.disabled) {
      action = m.friend_visible
        ? '<button class="btn sm" onclick="fSetVisible(' + m.id + ',0)">' + ICONS.eye_off + '对好友隐藏</button>'
        : '<span class="muted" style="font-size:12px;">已停用，先启用才能开放</span>';
    } else {
      action = '<button class="btn sm ' + (m.friend_visible ? '' : 'gray') + '" onclick="fSetVisible(' + m.id + ',' + (m.friend_visible ? 0 : 1) + ')">' +
        (m.friend_visible ? ICONS.check_circle + '好友可见' : '对好友开放') + '</button>';
    }
    return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid var(--border);">' +
      '<span>' + esc(m.name) + (m.disabled ? ' <span class="muted" style="font-size:12px;">(已停用)</span>' : '') + '</span>' +
      action + '</div>';
  }).join('') : '<p class="muted" style="margin:4px 0 0;">你还没有成员。</p>';
  var visibleCount = myMembers.filter(function(m){ return m.friend_visible; }).length;
  var flist = (d.friends || []).map(function(f){
    return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid var(--border);">' +
      '<span>' + esc(f.nickname) + ' <span class="muted" style="font-size:12px;">@' + esc(f.username) + '</span></span>' +
      '<button class="btn sm danger" onclick="fRemove(' + f.uid + ')">解除</button></div>';
  }).join('') || '<p class="muted" style="margin:8px 0 0;">还没有好友，生成邀请链接发给家人朋友吧。</p>';
  openModal('体重好友',
    '<div style="margin-bottom:16px;">' + inviteHtml + '</div>' +
    '<div style="margin-bottom:16px;padding-top:14px;border-top:1px dashed var(--border);">' +
      '<h3 style="font-size:14px;margin:0 0 6px;">组队打卡</h3>' + teamHtml + '</div>' +
    '<div style="background:var(--hover-brand);color:var(--brand-text);border-radius:10px;padding:8px 12px;font-size:12px;line-height:1.6;margin-bottom:14px;">' + ICONS.lightbulb + '在体重页「体重曲线」旁边点「' + ICONS.trophy + '竞赛结果」，能看到一张排行榜：你、你的家人、还有好友开放的成员都在上面，按打卡天数、减了多少、稳不稳定来排名。</div>' +
    '<h3 style="font-size:14px;margin:0 0 4px;">谁对好友可见</h3>' +
    '<p class="muted" style="font-size:12px;line-height:1.6;margin:0 0 6px;">加好友时，系统已自动把你最早建的那条档案（一般就是你本人）开放给好友看了；其他家人的档案默认藏着，在这里手动打开后好友才能看到，也可以把本人的关掉。当前开放了 ' + visibleCount + ' 条。</p>' +
    memHtml +
    '<h3 style="font-size:14px;margin:14px 0 6px;">我的好友</h3>' + flist);
  var gen = document.getElementById('fGenInvite');
  if (gen) gen.addEventListener('click', async function(){
    try { await api('/api/weight/friend-invite', { method:'POST' }); closeModal(); await openFriendPanel(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
  var genTeam = document.getElementById('fGenTeam');
  if (genTeam) genTeam.addEventListener('click', async function(){
    try { await api('/api/weight/team', { method:'POST' }); closeModal(); await openFriendPanel(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
}
window.fCopyInvite = function(){
  var el = document.getElementById('fInviteUrl');
  if (!el) return;
  el.select();
  try { document.execCommand('copy'); alertModal('已复制'); } catch(e){ alertModal('请手动复制', {ok:false}); }
};
window.fResetInvite = function(){
  confirmModal('重置邀请链接', '重置后旧链接马上作废，已经加上的好友不受影响。确认重置？', async function(){
    try { await api('/api/weight/friend-invite', { method:'POST', body:{ reset:true } }); closeModal(); await openFriendPanel(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
};
window.fCopyTeam = function(){
  var el = document.getElementById('fTeamUrl');
  if (!el) return;
  el.select();
  try { document.execCommand('copy'); alertModal('已复制'); } catch(e){ alertModal('请手动复制', {ok:false}); }
};
window.fResetTeam = function(){
  confirmModal('重置组队链接', '重置后旧链接马上作废，队里的人和互相可见的关系都保留。确认重置？', async function(){
    try { await api('/api/weight/team', { method:'POST', body:{ reset:true } }); closeModal(); await openFriendPanel(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
};
// 队长踢人：移出队伍并解除其与队内所有人的好友关系
window.fKick = function(uid){
  confirmModal('踢出队员', '踢出后，对方立刻退出本队，和队里所有人的好友关系也一起解除（互相看不到曲线了）。他在别的组队里的关系不受影响，以后重新打开本队链接还能再加回来。确认踢出？', async function(){
    try { await api('/api/weight/team/members/' + uid, { method:'DELETE' }); closeModal(); await openFriendPanel(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
};
// 队长解散：删队、链接失效、队内两两好友关系全部解除
window.fDissolve = function(){
  confirmModal('解散队伍', '解散后，组队链接马上作废，队里所有人的好友关系全部解除、彼此再也看不到曲线。大家在其他组队里的关系不受影响。确认解散？', async function(){
    try { await api('/api/weight/team', { method:'DELETE' }); closeModal(); await openFriendPanel(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
};
// 成员「⋯」菜单与好友面板共用：切换某成员对好友是否可见
window.fSetVisible = async function(id, show){
  try {
    await api('/api/weight/members/' + id, { method:'PUT', body:{ friend_visible: !!show } });
    await loadAll();
    var mask = document.getElementById('modalMask');
    if (mask && mask.classList.contains('show')) await openFriendPanel();
  } catch(e){ alertModal(e.message, {ok:false}); }
};
var fFriendBtn = document.getElementById('fFriend');
if (fFriendBtn) fFriendBtn.addEventListener('click', function(){
  openFriendPanel().catch(function(e){ alertModal(e.message, {ok:false}); });
});

// ?wlink=<token>：好友邀请链接落地，确认后成为双向好友并刷新
(function handleWeightInviteLink(){
  if (weightSharingSource()) return;
  var token = new URLSearchParams(location.search).get('wlink');
  if (!token) return;
  try { history.replaceState(null, '', location.pathname); } catch(e){}
  confirmModal('接受好友邀请',
    '加上好友后，你们俩就能互相看到对方的体重曲线——只能看，不能帮对方记体重。\\n默认只开放代表你自己的那条档案（一般就是你本人），家里其他人的档案对方看不到。\\n想改谁能看：点「👥 好友」→「谁对好友可见」。',
    async function(){
      try {
        var r = await api('/api/weight/friends/accept', { method:'POST', body:{ token: token } });
        alertModal(r.message);
        location.reload();
      } catch(e){ alertModal(e.message, {ok:false}); }
    });
})();

// ?tlink=<token>：组队链接落地，确认后加入，与队内所有人两两成为好友并刷新
(function handleWeightTeamLink(){
  if (weightSharingSource()) return;
  var token = new URLSearchParams(location.search).get('tlink');
  if (!token) return;
  try { history.replaceState(null, '', location.pathname); } catch(e){}
  confirmModal('加入组队',
    '加入后，凡是用这个链接进来的人，都会自动互相加好友、互相看到体重曲线——只能看，不能帮别人记体重。\\n每个人默认只开放代表自己的那条档案（一般就是本人），其他家人默认藏着。\\n不想让某人看？之后在「👥 好友」里单独跟他解除好友就行。',
    async function(){
      try {
        var r = await api('/api/weight/team/join', { method:'POST', body:{ token: token } });
        alertModal(r.message);
        location.reload();
      } catch(e){ alertModal(e.message, {ok:false}); }
    });
})();

// ==================== 减肥竞赛排行榜 ====================
// 弹窗内独立区间（不跟随页面筛选）：d30 默认 / month / d60 / year / custom
var raceRange = 'd30';
// 预设区间闭区间，右端=今天
function racePresetBounds() {
  var t = todayStr();
  function shift(n){ var d = new Date(t + 'T00:00:00'); d.setDate(d.getDate() - n); return d.toISOString().slice(0,10); }
  if (raceRange === 'd30') return { lo: shift(29), hi: t };
  if (raceRange === 'd60') return { lo: shift(59), hi: t };
  if (raceRange === 'year') return { lo: t.slice(0,4) + '-01-01', hi: t };
  if (raceRange === 'month') return { lo: t.slice(0,8) + '01', hi: t };
  return { lo: null, hi: null };
}
function currentRaceBounds() {
  if (raceRange !== 'custom') return racePresetBounds();
  var s = document.getElementById('rcStart');
  var e = document.getElementById('rcEnd');
  return { lo: (s && s.value) || null, hi: (e && e.value) || null };
}
// 减重展示（入参 kg 差值，负=减重），色系与历史记录表 deltaCell 一致
function raceDeltaHtml(deltaKg) {
  var v = toDisplay(deltaKg);
  var abs = Math.abs(v);
  if (abs < 0.05) return '<span class="rc-flat">持平</span>';
  var n = Math.round(abs * 10) / 10;
  if (deltaKg < 0) return '<span class="rc-down">↓ -' + n + ' ' + unitLabel() + '</span>';
  return '<span class="rc-up">↑ +' + n + ' ' + unitLabel() + '</span>';
}
function raceAvatar(m) {
  return '<span class="rc-avatar">' + esc(mdName(m).slice(0, 1)) + '</span>';
}
function raceTags(m) {
  return (m.friend ? '<span class="rc-tag rc-tag--friend">好友</span>' : '') +
    (m.shared ? '<span class="rc-tag">共享</span>' : '');
}
// 核心计算：active 启用成员 → 区间统计 → 三维名次积分 → 总榜
function raceCompute() {
  var active = members.filter(function(m){ return !m.disabled; });
  var b = currentRaceBounds();
  var inRange = allRecords.filter(function(r){
    if (b.lo && r.record_date < b.lo) return false;
    if (b.hi && r.record_date > b.hi) return false;
    return true;
  });
  var stats = [];
  active.forEach(function(m){
    var rs = inRange.filter(function(r){ return r.member_id === m.id; })
      .sort(function(a, c){ return a.record_date < c.record_date ? -1 : 1; });
    if (rs.length < 2) { stats.push({ m: m, n: rs.length }); return; }
    var vals = rs.map(function(r){ return r.weight; }); // kg
    var delta = vals[vals.length - 1] - vals[0];
    var cv = null; // 变异系数%，n>=3 才计算
    if (vals.length >= 3) {
      var mean = vals.reduce(function(s, v){ return s + v; }, 0) / vals.length;
      if (mean > 0) {
        var variance = vals.reduce(function(s, v){ return s + (v - mean) * (v - mean); }, 0) / vals.length;
        cv = Math.sqrt(variance) / mean * 100;
      }
    }
    stats.push({ m: m, n: rs.length, days: rs.length, delta: delta, cv: cv });
  });
  var qualified = stats.filter(function(x){ return x.n >= 2; });
  var insufficient = stats.filter(function(x){ return x.n < 2; });
  var P = qualified.length;
  // 单维标准竞争排名（同值同名次，下一名顺延）；score=true 越大越好，否则越小越好
  function rankBy(key, biggerBetter) {
    var arr = qualified.slice().sort(function(a, c){
      if (a[key] === c[key]) return a.m.id - c.m.id;
      return biggerBetter ? (a[key] > c[key] ? -1 : 1) : (a[key] < c[key] ? -1 : 1);
    });
    var ranks = {};
    arr.forEach(function(x, i){
      if (i > 0 && arr[i-1][key] === x[key]) ranks[x.m.id] = ranks[arr[i-1].m.id];
      else ranks[x.m.id] = i + 1;
    });
    return ranks;
  }
  var rankDays = rankBy('days', true);
  var rankDelta = rankBy('delta', false);
  // 稳定性：仅 n>=3 按 cv 升序排名；n=2 不参与该维排名，统一末位 P 积 1 分
  var rankCv = {};
  qualified.filter(function(x){ return x.cv != null; })
    .sort(function(a, c){ return a.cv === c.cv ? a.m.id - c.m.id : (a.cv < c.cv ? -1 : 1); })
    .forEach(function(x, i, arr){
      if (i > 0 && arr[i-1].cv === x.cv) rankCv[x.m.id] = rankCv[arr[i-1].m.id];
      else rankCv[x.m.id] = i + 1;
    });
  qualified.forEach(function(x){
    x.rDays = rankDays[x.m.id];
    x.rDelta = rankDelta[x.m.id];
    x.rCv = rankCv[x.m.id] != null ? rankCv[x.m.id] : P;
    x.score = (P - x.rDays + 1) + (P - x.rDelta + 1) + (P - x.rCv + 1);
  });
  // 总分降序；tiebreak：减重更多 → 打卡更多 → 更稳 → id
  function cvKey(x){ return x.cv == null ? 1e18 : x.cv; }
  qualified.sort(function(a, c){
    if (a.score !== c.score) return c.score - a.score;
    if (a.delta !== c.delta) return a.delta < c.delta ? -1 : 1;
    if (a.days !== c.days) return c.days - a.days;
    if (cvKey(a) !== cvKey(c)) return cvKey(a) < cvKey(c) ? -1 : 1;
    return a.m.id - c.m.id;
  });
  qualified.forEach(function(x, i){
    if (i > 0) {
      var p = qualified[i-1];
      x.pos = (p.score === x.score && p.delta === x.delta && p.days === x.days && cvKey(p) === cvKey(x)) ? p.pos : i + 1;
    } else x.pos = 1;
  });
  var hitDates = inRange.map(function(r){ return r.record_date; }).sort();
  var selfM = active.filter(function(m){ return m.is_self && !m.friend && !m.shared; })[0]
    || active.filter(function(m){ return !m.friend && !m.shared; })[0] || null;
  return {
    active: active, qualified: qualified, insufficient: insufficient, P: P,
    hasAny: hitDates.length > 0, hitLo: hitDates[0] || '', hitHi: hitDates[hitDates.length-1] || '',
    selfM: selfM
  };
}
function renderRaceBody() {
  var box = document.getElementById('rcBody');
  var sub = document.getElementById('rcSub');
  if (!box) return;
  var r = raceCompute();
  if (sub) {
    sub.innerHTML = r.hasAny
      ? '统计区间 <b>' + r.hitLo + ' 至 ' + r.hitHi + '</b> · ' + r.active.length + ' 名成员' + (r.P ? ' · ' + r.P + ' 人入榜' : '')
      : '';
  }
  if (r.active.length < 2) { box.innerHTML = '<div class="rc-empty">启用成员不足 2 人，暂无竞赛。</div>'; return; }
  if (!r.hasAny) {
    box.innerHTML = '<div class="rc-empty">该区间内暂无体重记录<br>换个更长的区间或调整自定义日期试试</div>';
    return;
  }
  if (!r.P) {
    box.innerHTML = '<div class="rc-empty">该区间内所有人的记录都不足 2 条<br>暂无法排名，换个更长的区间试试</div>' + raceInsufficientHtml(r);
    return;
  }
  // 我的名次卡 + 一体化榜单（含前 3 名奖牌与单项王标签，避免重复占屏）+ 数据不足
  box.innerHTML =
    raceMeHtml(r) +
    '<div class="rc-sec" style="margin-top:12px;">排行榜</div>' + raceListHtml(r) + raceInsufficientHtml(r);
}
// 我的名次：紧凑横条（名次 + 名/总分进度条 + 总分/打卡/效果三格）；未入榜灰态
function raceMeHtml(r) {
  if (!r.selfM) return '';
  var x = null;
  for (var i = 0; i < r.qualified.length; i++) {
    if (r.qualified[i].m.id === r.selfM.id) { x = r.qualified[i]; break; }
  }
  if (!x) {
    var z = r.insufficient.filter(function(q){ return q.m.id === r.selfM.id; })[0];
    return '<div class="rc-me is-off"><div class="rc-me__rank">—</div>' +
      '<div class="rc-me__mid"><div class="rc-me__name">' + esc(mdName(r.selfM)) + '</div>' +
      '<div style="font-size:11px;color:var(--muted);margin-top:4px;">本区间仅 ' + (z ? z.n : 0) + ' 条记录，满 2 条才计入排名</div></div></div>';
  }
  var maxScore = r.qualified[0].score;
  return '<div class="rc-me"><div class="rc-me__rank">' + x.pos + '<small> / ' + r.P + '</small></div>' +
    '<div class="rc-me__mid"><div class="rc-me__name">' + esc(mdName(x.m)) + '</div>' +
    '<div class="rc-me__bar"><i style="width:' + Math.round(x.score / maxScore * 100) + '%"></i></div></div>' +
    '<div class="rc-me__stats">' +
      '<div><div class="v">' + x.score + '</div><div class="l">总分</div></div>' +
      '<div><div class="v">' + x.days + '天</div><div class="l">打卡</div></div>' +
      '<div><div class="v">' + raceDeltaHtml(x.delta) + '</div><div class="l">效果</div></div>' +
    '</div></div>';
}
// 单项冠军：发丝线三格（坚持王/减重王/稳定王），全员 n<3 时稳定王数据不足
function raceWinsHtml(r) {
  function best(key, bigger) {
    return r.qualified.slice().sort(function(a, b){
      if (a[key] === b[key]) return a.m.id - b.m.id;
      return bigger ? (a[key] > b[key] ? -1 : 1) : (a[key] < b[key] ? -1 : 1);
    })[0];
  }
  var daysBest = best('days', true);
  var deltaBest = best('delta', false);
  var cvList = r.qualified.filter(function(x){ return x.cv != null; });
  var cvBest = cvList.length
    ? cvList.slice().sort(function(a, b){
        return a.cv === b.cv ? a.m.id - b.m.id : (a.cv < b.cv ? -1 : 1);
      })[0]
    : null;
  function cell(label, icon, x, v, u) {
    if (!x) return '<div class="rc-win rc-win--off"><div class="rc-win__l">' + label + '</div>' +
      '<div class="rc-win__v">—</div><div class="rc-win__n">数据不足</div></div>';
    return '<div class="rc-win"><div class="rc-win__l">' + icon + label + '</div>' +
      '<div class="rc-win__v">' + v + '<small>' + u + '</small></div>' +
      '<div class="rc-win__n">' + esc(mdName(x.m)) + '</div></div>';
  }
  var dVal = Math.round(Math.abs(toDisplay(deltaBest.delta)) * 10) / 10;
  return '<div class="rc-sec">单项冠军</div><div class="rc-wins">' +
    cell('坚持王', ICONS.calendar, daysBest, daysBest.days, '天') +
    cell('减重王', ICONS.arrow_down, deltaBest, dVal, unitLabel()) +
    cell('稳定王', ICONS.bar_chart, cvBest, cvBest ? (Math.round(cvBest.cv * 10) / 10) : null, '%') +
    '</div>';
}
// 总榜前三领奖台：CSS 渐变金属环 + 头像名次角标（替代 emoji），冠军恒在中间且突出；
// 并列第一时左列留空（另一冠军在完整榜中同样挂名次色）；P=2/1 缺位留空列保持居中
function racePodiumHtml(r) {
  var first = r.qualified[0];
  var second = r.qualified[1] && r.qualified[1].pos === 2 ? r.qualified[1] : null;
  var third = null;
  for (var i = 0; i < r.qualified.length; i++) {
    if (r.qualified[i].pos === 3) { third = r.qualified[i]; break; }
  }
  function col(x, pos) {
    if (!x) return '<div class="rc-pcol"></div>';
    var crown = pos === 1 ? '<span class="rc-pcol__crown"></span>' : '';
    return '<div class="rc-pcol rc-pcol--' + pos + '">' +
      '<div class="rc-pcol__ring">' + crown +
        '<span class="rc-pcol__av">' + esc(mdName(x.m).slice(0, 1)) + '</span>' +
        '<span class="rc-pcol__badge">' + pos + '</span></div>' +
      '<div class="rc-pcol__name">' + esc(mdName(x.m)) + '</div>' +
      '<div class="rc-pcol__delta">' + raceDeltaHtml(x.delta) + '</div>' +
      '<div class="rc-pcol__days">打卡 ' + x.days + ' 天</div>' +
      '<div class="rc-pcol__base"><b>' + x.score + '</b><span>总分</span></div>' +
    '</div>';
  }
  return '<div class="rc-sec">总榜前三</div><div class="rc-podium">' +
    col(second, 2) + col(first, 1) + col(third, 3) + '</div>' +
    '<div class="rc-podium-note">' + r.hitLo + ' ~ ' + r.hitHi + ' · 按总分排名</div>';
}
// 一体化榜单：前 3 名奖牌 + 单项王标签直接挂在成员名旁，一目了然
function raceListHtml(r) {
  function bestId(key, bigger) {
    var list = r.qualified.filter(function(x){ return x[key] != null; });
    if (!list.length) return null;
    return list.slice().sort(function(a, b){
      if (a[key] === b[key]) return a.m.id - b.m.id;
      return bigger ? (a[key] > b[key] ? -1 : 1) : (a[key] < b[key] ? -1 : 1);
    })[0].m.id;
  }
  var daysBestId = bestId('days', true);
  var deltaBestId = bestId('delta', false);
  var cvBestId = bestId('cv', false);
  var medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
  var rows = r.qualified.map(function(x){
    var isMe = r.selfM && x.m.id === r.selfM.id;
    var rankCls = x.pos <= 3 ? ' rc-rank--' + x.pos : '';
    var posHtml = medals[x.pos] || x.pos;
    var awards = '';
    if (x.m.id === deltaBestId) awards += '<span class="rc-award is-warn">⚡ 减重王</span>';
    if (x.m.id === daysBestId) awards += '<span class="rc-award">🔥 坚持王</span>';
    if (x.m.id === cvBestId) awards += '<span class="rc-award">⚖ 稳定王</span>';
    return '<div class="rc-row' + (isMe ? ' is-me' : '') + (x.pos === 1 ? ' is-top1' : '') + '">' +
      '<span class="rc-rank' + rankCls + '">' + posHtml + '</span>' +
      raceAvatar(x.m) +
      '<div class="rc-row__who"><div class="rc-row__name">' + esc(mdName(x.m)) + raceTags(x.m) + awards + '</div>' +
      '<div class="rc-row__meta">打卡 ' + x.days + ' 天 · 综合 ' + x.score + ' 分</div></div>' +
      '<span class="rc-row__delta">' + raceDeltaHtml(x.delta) + '</span>' +
    '</div>';
  }).join('');
  return '<div class="rc-list">' + rows + '</div>';
}
// 数据不足区（区间内 0-1 条记录，不入榜）
function raceInsufficientHtml(r) {
  if (!r.insufficient.length) return '';
  return '<div class="rc-note"><b>数据不足 · 不计排名</b><br>' +
    r.insufficient.map(function(x){
      return esc(mdName(x.m)) + '（区间内 ' + x.n + ' 条记录）';
    }).join('、') + '：满 2 条记录才能入榜。</div>';
}
// 规则说明视图（? 按钮切换；减肥效果口径附具体例子）
function raceRulesHtml() {
  return '<button type="button" class="btn sm gray" id="rcBack">← 返回榜单</button>' +
    '<h3>谁能参赛</h3>' +
    '<p>体重页上<b>全部启用成员</b>自动参赛：你自己、家庭成员、共享引用的成员、好友对你开放的成员。停用或归档成员不参赛；解除好友后对方自动退出。</p>' +
    '<h3>入榜门槛</h3>' +
    '<p>统计区间内有 <b>≥ 2 条</b>体重记录才能进入排名；只有 0–1 条记录的成员会列在榜单下方「数据不足」，不参与积分。</p>' +
    '<h3>三个维度</h3>' +
    '<ul>' +
      '<li><b>坚持天数</b>：区间内的打卡天数，天数越多越靠前。</li>' +
      '<li><b>减肥效果</b>：区间内<b>最后一条</b>体重 − <b>第一条</b>体重（按该成员实际有记录的日期，不是区间自然日起点）。减得越多越靠前；增重排在后面，只呈现数据、不做好坏评价。<br>例：近30天内，10/04 第一次记录 136 斤、11/02 最后一次 129.6 斤 → 减重 6.4 斤；若 10/20 才开始记，就用 11/02 与 10/20 比较。</li>' +
      '<li><b>稳定性</b>：<span class="formula">变异系数 = 体重标准差 ÷ 平均体重</span>，波动越小越靠前。至少 3 条记录才参与该维度排名；恰好 2 条时，该维度按末位计 1 分。</li>' +
    '</ul>' +
    '<h3>积分与排名</h3>' +
    '<p>每个维度按名次单独计分：P 人参赛时第 1 名得 P 分、第 2 名得 P−1 分，依次递减；成绩相同则<b>并列同名次、同分</b>，下一名次顺延（如两人并列第 1，下一人是第 3）。三个维度得分相加为<b>总分</b>，总分高者排前。</p>' +
    '<p>总分相同时，依次比较：减肥效果 → 坚持天数 → 稳定性，仍相同则并列。</p>' +
    '<h3>怎么看榜单</h3>' +
    '<p>「单项冠军」是三个维度各自的第一名；「总榜前三」按总分排名颁奖；下方完整榜单可查每个人的三维成绩与总分。</p>' +
    '<h3>统计区间</h3>' +
    '<p>区间在弹窗内独立选择，与体重曲线页的时间筛选互不影响。</p>' +
    '<h3>隐私</h3>' +
    '<p>榜单只呈现减重量、打卡天数与波动幅度，<b>不展示任何人的绝对体重</b>。</p>';
}
function raceShowRules() {
  var b = document.getElementById('rcBoard');
  var rl = document.getElementById('rcRules');
  if (b) b.hidden = true;
  if (rl) rl.hidden = false;
  var t = document.getElementById('modalTitle');
  if (t) t.textContent = '竞赛规则说明';
}
function raceShowBoard() {
  var b = document.getElementById('rcBoard');
  var rl = document.getElementById('rcRules');
  if (rl) rl.hidden = true;
  if (b) b.hidden = false;
  var t = document.getElementById('modalTitle');
  if (t) t.innerHTML = ICONS.trophy + '减肥竞赛';
}
function openRaceModal() {
  var ctl = '<div class="rc-controls">' +
    '<select id="rcRange" class="btn sm gray" style="width:auto;padding:4px 8px;">' +
    '<option value="month">本月</option><option value="d30">近30天</option><option value="d60">近60天</option>' +
    '<option value="year">本年</option><option value="custom">自定义</option></select>' +
    '<span class="rc-dates" id="rcCustom"><input type="date" id="rcStart"> 至 <input type="date" id="rcEnd"></span>' +
    '<span class="rc-spacer"></span>' +
    '<button type="button" class="rc-help" id="rcHelp" title="竞赛规则说明" aria-label="竞赛规则说明">?</button></div>';
  var body =
    '<div id="rcBoard">' + ctl + '<div class="rc-sub" id="rcSub"></div><div id="rcBody"></div></div>' +
    '<div class="rc-rules" id="rcRules" hidden>' + raceRulesHtml() + '</div>';
  openModal('减肥竞赛', body, null, false, ICONS.trophy);
  var sel = document.getElementById('rcRange');
  if (sel) {
    sel.value = raceRange;
    sel.addEventListener('change', function(){
      raceRange = this.value;
      var cs = document.getElementById('rcCustom');
      if (cs) cs.classList.toggle('show', raceRange === 'custom');
      renderRaceBody();
    });
  }
  var cs = document.getElementById('rcCustom');
  if (cs) cs.classList.toggle('show', raceRange === 'custom');
  var rs = document.getElementById('rcStart');
  var re = document.getElementById('rcEnd');
  if (rs) rs.addEventListener('change', renderRaceBody);
  if (re) re.addEventListener('change', renderRaceBody);
  var help = document.getElementById('rcHelp');
  if (help) help.addEventListener('click', raceShowRules);
  var back = document.getElementById('rcBack');
  if (back) back.addEventListener('click', raceShowBoard);
  renderRaceBody();
}
var wRaceBtnSideEl = document.getElementById('wRaceBtnSide');
if (wRaceBtnSideEl) wRaceBtnSideEl.addEventListener('click', openRaceModal);

// 超管对比
// 用户显示名：昵称（账号）；昵称缺失或与账号相同时仅显示账号
function cmpUserLabel(u) {
  return (u.nickname && u.nickname !== u.username) ? (u.nickname + '（' + u.username + '）') : u.username;
}
async function initCompare() {
  var wrap = document.getElementById('compareCard');
  if (!wrap) return;
  try {
    var d = await api('/api/admin/users');
    var box = document.getElementById('cmpUsers');
    box.innerHTML = d.users.map(function(u){
      return '<label style="display:inline-block;margin:2px 8px;font-weight:normal;"><input type="checkbox" value="' + u.id + '" style="width:auto;"> ' + esc(cmpUserLabel(u)) + '</label>';
    }).join('');
    wrap.style.display = 'block';
  } catch(e){ /* 非超管忽略 */ }
}
// 超管：引用其他账号的成员到自己名下
var allShareMembers = [];
function renderShareOptions(kw) {
  var sel = document.getElementById('shareMemberSel');
  var k = (kw || '').trim().toLowerCase();
  var list = allShareMembers.filter(function(m){
    if (!k) return true;
    return [m.name, m.owner_nick, m.owner_name].some(function(v){
      return v && String(v).toLowerCase().indexOf(k) >= 0;
    });
  });
  sel.innerHTML = list.map(function(m){
    return '<option value="' + m.id + '">' + esc(m.name) + ' · ' + esc(m.owner_nick || m.owner_name) + '</option>';
  }).join('') || '<option value="">暂无可引用的成员</option>';
}
async function initShare() {
  var wrap = document.getElementById('shareCard');
  if (!wrap) return;
  try {
    var d = await api('/api/admin/weight/all-members');
    // 排除已在我名下的成员（自己拥有的 + 已引用的）
    var ownedIds = {};
    members.forEach(function(m){ ownedIds[m.id] = 1; });
    allShareMembers = d.members.filter(function(m){ return !ownedIds[m.id]; });
    var search = document.getElementById('shareMemberSearch');
    if (search) search.value = '';
    renderShareOptions('');
    wrap.style.display = 'block';
  } catch(e){ /* 非超管忽略 */ }
}
async function runShare() {
  var sel = document.getElementById('shareMemberSel');
  var mid = sel && sel.value ? parseInt(sel.value, 10) : NaN;
  if (isNaN(mid)) { alertModal('请选择要引用的成员', {ok:false}); return; }
  try {
    var r = await api('/api/admin/weight/share', { method:'POST', body:{ member_id: mid } });
    alertModal(r.message); await loadAll(); await initShare();
  } catch(e){ alertModal(e.message, {ok:false}); }
}
async function runCompare() {
  var ids = Array.prototype.slice.call(document.querySelectorAll('#cmpUsers input:checked')).map(function(x){ return x.value; });
  if (!ids.length) { alertModal('请至少选择一个用户', {ok:false}); return; }
  var d = await api('/api/admin/weight/compare?userIds=' + ids.join(','));
  var byKey = {}; var dates = {};
  d.records.forEach(function(r){
    var key = r.owner_id + '-' + r.member_name;
    if (!byKey[key]) byKey[key] = { ownerId: r.owner_id, memberName: r.member_name, pts: {} };
    byKey[key].pts[r.record_date] = toDisplay(r.weight); dates[r.record_date] = 1;
  });
  var labels = Object.keys(dates).sort();
  var keys = Object.keys(byKey);
  var datasets = keys.map(function(k, i){
    var g = byKey[k];
    // 超管多用户对比同样只显示成员名（用户拍板，2026-11）；跨账号同名成员靠勾选框的用户名区分
    var label = g.memberName;
    return { label: label, data: labels.map(function(dt){ return g.pts[dt] != null ? g.pts[dt] : null; }),
      borderColor: COLORS[i % COLORS.length], backgroundColor: COLORS[i % COLORS.length], spanGaps: true, tension: .3 };
  });
  if (cmpChart) cmpChart.destroy();
  cmpChart = new Chart(document.getElementById('compareChart'), { type: 'line', data: { labels: labels, datasets: datasets },
    options: { plugins: { legend: { position: 'top' } } } });
  // 有对比数据后才允许放大查看（空图不挂按钮）
  var cv = document.getElementById('compareChart');
  if (datasets.length && cv.hasAttribute('data-fs-skip')) {
    cv.removeAttribute('data-fs-skip');
    initChartFullscreen();
  }
}
var cmpBtn = document.getElementById('cmpRun');
if (cmpBtn) cmpBtn.addEventListener('click', runCompare);
var shareBtn = document.getElementById('shareRun');
if (shareBtn) shareBtn.addEventListener('click', runShare);
var shareSearchEl = document.getElementById('shareMemberSearch');
if (shareSearchEl) shareSearchEl.addEventListener('input', function(){ renderShareOptions(this.value); });

// 时间筛选 + 胶囊联动 + 快捷微调
function initFilter() {
  var sel = document.getElementById('rangePreset');
  var pills = document.getElementById('wRangePills');
  var customBtn = document.getElementById('wCustomDateBtn');
  var customBox = document.getElementById('wCustomDates');
  restoreSelectPref(sel, 'weightRangePreset');
  function syncRangePills(customActive){
    if (!pills) return;
    pills.querySelectorAll('button[data-val]').forEach(function(b){
      b.classList.toggle('active', customActive !== true && b.dataset.val === sel.value);
    });
  }
  if (pills) {
    syncRangePills();
    pills.addEventListener('click', function(e){
      var b = e.target.closest('button[data-val]');
      if (!b) return;
      sel.value = b.dataset.val;
      if (customBox) customBox.style.display = 'none';
      if (customBtn) customBtn.classList.remove('active');
      syncRangePills();
      saveSelectPref(sel, 'weightRangePreset');
      applyPreset();
    });
  }
  if (customBtn && customBox) {
    customBtn.addEventListener('click', function(){
      var show = customBox.style.display === 'none';
      customBox.style.display = show ? 'flex' : 'none';
      customBtn.classList.toggle('active', show);
      syncRangePills(show);
    });
  }
  document.querySelectorAll('.w-step-btn').forEach(function(btn){
    btn.addEventListener('click', function(){
      var inp = document.getElementById('recWeight');
      if (!inp) return;
      var base = parseFloat(inp.value);
      if (isNaN(base)) base = _lastHeroWeight != null ? _lastHeroWeight : (unit === 'kg' ? 65 : 130);
      inp.value = (Math.round((base + parseFloat(btn.dataset.wstep)) * 10) / 10).toFixed(1);
    });
  });
  function applyPreset(){
    var r = rangeByPreset(sel.value);
    document.getElementById('fStart').value = r[0];
    document.getElementById('fEnd').value = r[1];
    applyFilter();
  }
  sel.addEventListener('change', function(){ syncRangePills(); saveSelectPref(sel, 'weightRangePreset'); applyPreset(); });
  document.getElementById('fStart').addEventListener('change', function(){ syncRangePills(true); applyFilter(); });
  document.getElementById('fEnd').addEventListener('change', function(){ syncRangePills(true); applyFilter(); });
  applyPreset(); // 默认本月（偏好恢复后即按记忆值）
}

// 推送配置（体重日报）
var wPushHourPick = null;
var wPushChannelPick = null;
async function loadPush() {
  var chs = await api('/api/notify/channels');
  var items = chs.channels.map(function(c){ return { value: c.id, label: c.name + ' [' + chTypeLabel(c.type) + ']' }; });
  var d = await api('/api/push/weight');
  wPushChannelPick = initListPick(document.getElementById('pushCh'), items, d.config.channel_ids || []);
  document.getElementById('pushFmt').value = d.config.format || 'text';
  wPushHourPick = initMultiPick(document.getElementById('pushHour'), 0, 23, d.config.hours || [10], function(n){ return n + '点'; });
  document.getElementById('pushEn').checked = !!d.config.enabled;
  setPushSummary(!!d.config.enabled);
}
var pushSave = document.getElementById('pushSave');
if (pushSave) pushSave.addEventListener('click', async function(){
  if (!requirePushChannels(wPushChannelPick)) return;
  try {
    await api('/api/push/weight', { method:'PUT', body:{
      channel_ids: wPushChannelPick ? wPushChannelPick.getValues() : [],
      format: document.getElementById('pushFmt').value,
      hours: wPushHourPick ? wPushHourPick.getString() : '10',
      enabled: document.getElementById('pushEn').checked
    }});
    setPushSummary(document.getElementById('pushEn').checked);
    alertModal('推送配置已保存');
  } catch(e){ alertModal(e.message, {ok:false}); }
});
var pushSend = document.getElementById('pushSend');
if (pushSend) pushSend.addEventListener('click', async function(){
  if (!requirePushChannels(wPushChannelPick)) return;
  var btn = this; btn.disabled = true; btn.textContent = '推送中...';
  try { setLoadingProgress(90); var r = await api('/api/push/weight/send', { method:'POST', loadingText: '正在发送体重日报…' }); alertModal(r.message || '已推送'); }
  catch(e){ alertModal(e.message, { ok:false }); }
  finally { btn.disabled = false; btn.textContent = '立即推送'; }
});

(async function(){
  try { await loadAll(); initFilter(); await loadPush(); await initCompare(); await initShare(); }
  catch(e){ if (String(e.message).indexOf('登录')>=0) navTo('/login'); else alertModal(e.message, {ok:false}); }
})();
`;

// 体重免密填写公开页 JS
const PUBLIC_WEIGHT_JS = `
var token = location.pathname.split('/').filter(Boolean).pop();
var msg = document.getElementById('msg');
var pwChart = null;
var pUnit = 'jin';
function pLabel(){ return pUnit === 'kg' ? '公斤' : '斤'; }
function pDisplay(kg){ return pUnit === 'jin' ? Math.round(kg*2*10)/10 : kg; }
function pKg(v){ v = parseFloat(v); return pUnit === 'jin' ? v/2 : v; }

// 真实连续打卡天数：从今天(或最近打卡日)起往回数，日期连续则累加，断签即止
function calcStreak(records, today){
  if (!records || !records.length) return 0;
  var set = {};
  records.forEach(function(r){ if (r.record_date) set[r.record_date] = 1; });
  // 未打卡时从昨天起算，避免今日未打卡就显示 0 打断连续感
  var cur = set[today] ? today : _shiftDay(today, -1);
  var n = 0;
  while (set[cur]) { n++; cur = _shiftDay(cur, -1); }
  return n;
}
function _shiftDay(ymd, delta){
  var d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0,10);
}
// 火苗强度：天数越多火越旺
function renderStreak(streak){
  var el = document.getElementById('streakLine');
  if (!el) return;
  if (streak <= 0) { el.style.display = 'none'; return; }
  var flames = streak >= 100 ? '🔥🔥🔥' : streak >= 30 ? '🔥🔥' : '🔥';
  el.style.display = 'block';
  el.innerHTML = '<span class="wk-flame">' + flames + '</span> 连续打卡 ' + streak + ' 天';
}
// 里程碑庆祝：命中 7/30/100 天弹成功弹窗
function milestoneCheer(streak){
  var map = { 7: '坚持满一周啦，习惯正在养成！🎉', 30: '连续打卡满 30 天，太自律了！🏆', 100: '连续 100 天！了不起的毅力！👑' };
  if (map[streak]) alertModal(map[streak], { title: '连续打卡 ' + streak + ' 天' });
}
// 本月打卡日历热力图：打过卡的日子绿色，justDay 为刚打卡的日子加点亮动画
function renderCalendar(records, today, justDay){
  var box = document.getElementById('calBox');
  if (!box) return;
  var month = today.slice(0,7);
  var done = {};
  records.forEach(function(r){ if ((r.record_date||'').slice(0,7) === month) done[r.record_date] = 1; });
  var y = parseInt(month.slice(0,4),10), mo = parseInt(month.slice(5,7),10);
  var first = new Date(Date.UTC(y, mo-1, 1));
  var startWd = first.getUTCDay(); // 0=周日
  var daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  var heads = ['日','一','二','三','四','五','六'];
  var html = '<div style="color:var(--muted);font-size:13px;margin-bottom:6px;">' + mo + ' 月打卡</div><div class="wk-cal-grid">';
  heads.forEach(function(h){ html += '<div class="wk-cal-head">' + h + '</div>'; });
  for (var i=0;i<startWd;i++) html += '<div></div>';
  for (var d=1;d<=daysInMonth;d++){
    var ymd = month + '-' + (d<10?'0':'') + d;
    var cls = 'wk-cal-cell';
    if (done[ymd]) cls += ' wk-cal-done';
    if (ymd === today) cls += ' wk-cal-today';
    if (justDay && ymd === justDay) cls += ' wk-cal-pop';
    html += '<div class="' + cls + '">' + d + '</div>';
  }
  html += '</div>';
  box.innerHTML = html;
}
// 数字滚动：把今日体重从 0 滚到实际值
function animateWeight(elId, target){
  var el = document.getElementById(elId);
  if (!el) return;
  var dur = 700, start = null, from = 0;
  function step(ts){
    if (start === null) start = ts;
    var p = Math.min(1, (ts - start) / dur);
    var val = (from + (target - from) * p);
    el.value = (Math.round(val*10)/10);
    if (p < 1) requestAnimationFrame(step);
    else el.value = target;
  }
  requestAnimationFrame(step);
}
// 情绪反馈：对比昨日，减重😄 增重💪 持平😐
function renderMood(records, today){
  var box = document.getElementById('moodBox');
  if (!box) return;
  var asc = records.slice().sort(function(a,b){ return (a.record_date||'').localeCompare(b.record_date||''); });
  if (asc.length < 2) { box.textContent = ''; return; }
  var last = asc[asc.length-1], prev = asc[asc.length-2];
  if (last.record_date !== today) { box.textContent = ''; return; }
  var delta = last.weight - prev.weight;
  var v = pDisplay(Math.abs(delta));
  if (delta < 0) { box.style.color = 'var(--ok)'; box.textContent = '😄 较上次 -' + v + ' ' + pLabel() + '，继续加油！'; }
  else if (delta > 0) { box.style.color = 'var(--warn)'; box.textContent = '💪 较上次 +' + v + ' ' + pLabel() + '，明天会更好！'; }
  else { box.style.color = 'var(--muted)'; box.textContent = '😐 与上次持平，稳住！'; }
}
// 五彩纸屑：从页面顶部中间喷洒，短暂飘落后自动清除
function confetti(){
  var cvs = document.createElement('canvas');
  cvs.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:10002;';
  cvs.width = window.innerWidth; cvs.height = window.innerHeight;
  document.body.appendChild(cvs);
  var ctx = cvs.getContext('2d');
  var colors = ['#f5222d','#faad14','#52c41a','#4a6cf7','#eb2f96','#13c2c2'];
  var parts = [];
  for (var i=0;i<120;i++){
    parts.push({ x: cvs.width/2, y: cvs.height*0.28,
      vx:(Math.random()-0.5)*10, vy:(Math.random()*-8-3),
      c: colors[i % colors.length], s: 4+Math.random()*5, r: Math.random()*Math.PI, vr:(Math.random()-0.5)*0.3 });
  }
  var frames = 0;
  function tick(){
    ctx.clearRect(0,0,cvs.width,cvs.height);
    parts.forEach(function(p){
      p.vy += 0.28; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.c; ctx.fillRect(-p.s/2,-p.s/2,p.s,p.s*0.6); ctx.restore();
    });
    frames++;
    if (frames < 130) requestAnimationFrame(tick);
    else cvs.remove();
  }
  requestAnimationFrame(tick);
}

async function loadInfo() {
  try {
    var d = await api('/api/public/weight/' + token);
    pUnit = d.weight_unit || 'jin';
    document.getElementById('memberName').textContent = d.member.name;
    document.getElementById('streakTitle').textContent = d.title;
    document.getElementById('monthDays').textContent = '本月已打卡 ' + d.monthDays + ' 天';
    document.getElementById('todayDate').value = d.today;
    document.getElementById('weightLabel').textContent = '今日体重(' + pLabel() + ')';
    if (d.todayWeight != null) {
      // 今日已录入：显示数据、锁定输入、隐藏提交按钮，不允许重复录入
      document.getElementById('weight').value = pDisplay(d.todayWeight);
      document.getElementById('weight').disabled = true;
      var sb = document.querySelector('#wForm button[type=submit]');
      if (sb) sb.style.display = 'none';
      showMsg(msg, '今日已录入：' + pDisplay(d.todayWeight) + ' ' + pLabel() + '，不可重复录入', true);
    }
    document.getElementById('content').style.display = 'block';
    renderStreak(calcStreak(d.records, d.today));
    renderCalendar(d.records, d.today);
    renderMood(d.records, d.today);
    // 曲线图失败（如 Chart.js 未加载）不应炸掉整个打卡页：隐藏画布，表单/日历/历史照常
    try { drawMini(d.records); } catch(_) { var _miniEl = document.getElementById('miniChart'); if (_miniEl) _miniEl.style.display = 'none'; }
    renderHist(d.records);
    return d;
  } catch(e) {
    document.getElementById('content').innerHTML = '<p class="msg err" style="display:block;">' + esc(e.message) + '</p>';
    return null;
  }
}
// 最近记录列表（升序算相邻增减）：增重红色加粗↑, 减重绿色↓
function renderHist(records) {
  var box = document.getElementById('histBox');
  if (!box) return;
  if (!records || !records.length) { box.innerHTML = ''; return; }
  var asc = records.slice().sort(function(a,b){ return (a.record_date||'').localeCompare(b.record_date||''); });
  var recent = asc.slice(-7);
  var rows = recent.map(function(r, i){
    var cell = '<span style="color:var(--muted);">—</span>';
    if (i > 0) {
      var delta = r.weight - recent[i-1].weight;
      var v = pDisplay(Math.abs(delta));
      if (delta > 0) cell = '<span style="color:var(--danger);font-weight:700;">↑ +' + v + ' ' + pLabel() + '</span>';
      else if (delta < 0) cell = '<span style="color:var(--ok-text);">↓ -' + v + ' ' + pLabel() + '</span>';
      else cell = '<span style="color:var(--muted);">0</span>';
    }
    return '<tr><td data-label="日期" style="padding:4px 0;text-align:left;">' + esc(r.record_date) + '</td>' +
      '<td data-label="体重" style="padding:4px 0;text-align:right;">' + pDisplay(r.weight) + ' ' + pLabel() + '</td>' +
      '<td data-label="较上次" style="padding:4px 0;text-align:right;">' + cell + '</td></tr>';
  }).reverse().join('');
  box.innerHTML = '<div style="color:var(--muted);font-size:13px;margin-bottom:4px;">最近记录</div>' +
    '<table style="width:100%;border-collapse:collapse;font-size:13px;color:var(--muted);">' +
    '<thead><tr><th style="text-align:left;font-weight:600;">日期</th><th style="text-align:right;font-weight:600;">体重</th><th style="text-align:right;font-weight:600;">较上次</th></tr></thead>' +
    '<tbody>' + rows + '</tbody></table>';
}
function drawMini(records) {
  var el = document.getElementById('miniChart');
  if (!el || !records.length) return;
  var recent = records.slice(-7);
  var labels = recent.map(function(r){ return r.record_date; });
  var data = recent.map(function(r){ return pDisplay(r.weight); });
  if (pwChart) pwChart.destroy();
  pwChart = new Chart(el, { type:'line', data:{ labels: labels, datasets:[{ label:'体重('+pLabel()+')', data: data, borderColor:'#667eea', tension:.3 }] },
    options:{ plugins:{ legend:{ display:false } } } });
}
document.getElementById('wForm').addEventListener('submit', async function(e){
  e.preventDefault();
  try {
    var shown = parseFloat(document.getElementById('weight').value); // 提交前的显示值(当前单位)，用于数字滚动
    await api('/api/public/weight/' + token, { method:'POST', body:{ weight: pKg(shown) } });
    showMsg(msg, '今日体重已记录！', true);
    var d = await loadInfo();
    confetti();
    if (d) {
      var streak = calcStreak(d.records, d.today);
      renderCalendar(d.records, d.today, d.today); // 今日格点亮动画
      if (!isNaN(shown)) animateWeight('weight', shown);
      milestoneCheer(streak);
    }
  } catch(err){ showMsg(msg, err.message, false); }
});
loadInfo();
bindQuickLogin('weight');
`;

// 体重免密报告查看页 JS（曲线图，无需登录）
const WEIGHT_REPORT_JS = `
var token = location.pathname.split('/').filter(Boolean).pop();
var COLORS = ['#667eea','#f5222d','#52c41a','#faad14','#13c2c2','#722ed1','#eb2f96','#fa8c16'];
(async function(){
  try {
    var d = await api('/api/public/weight-report/' + token);
    var unit = d.weight_unit || 'jin';
    var uLabel = unit === 'kg' ? '公斤' : '斤';
    var disp = function(kg){ return unit === 'jin' ? Math.round(kg*2*10)/10 : kg; };
    // 默认只显示近30天记录（含今日共30天，与登录态体重曲线一致；近30天无数据则回退全部）
    var nowCN = Date.now() + 8*3600*1000;
    var rptTo = new Date(nowCN).toISOString().slice(0,10);
    var rptFrom = new Date(nowCN - 29*86400000).toISOString().slice(0,10);
    var recs = d.records.filter(function(r){ var dt = r.record_date||''; return dt >= rptFrom && dt <= rptTo; });
    if (!recs.length) recs = d.records;
    var byMember = {};
    d.members.forEach(function(m){ byMember[m.id] = {}; });
    var dates = {};
    recs.forEach(function(r){ if (byMember[r.member_id]) { byMember[r.member_id][r.record_date] = disp(r.weight); dates[r.record_date] = 1; } });
    var labels = Object.keys(dates).sort();
    var datasets = d.members.map(function(m, i){
      return { label: m.name, data: labels.map(function(dt){ return byMember[m.id][dt] != null ? byMember[m.id][dt] : null; }),
        borderColor: COLORS[i % COLORS.length], spanGaps: true, tension: .3 };
    });
    new Chart(document.getElementById('rptChart'), { type:'line', data:{ labels: labels, datasets: datasets },
      // index + intersect:false：手机触摸无需精确命中数据点，按 x 位置出当日 tooltip（同登录态体重曲线）
      options:{ interaction:{ mode:'index', intersect:false },
        plugins:{ legend:{ position:'top' },
          tooltip:{ callbacks:{ label:function(it){ return it.dataset.label + ': ' + it.parsed.y + ' ' + uLabel; } } } },
        scales:{ y:{ title:{ display:true, text:'体重('+uLabel+')' } } } } });
    renderRptHist(d.members, recs, disp, uLabel);
    document.getElementById('content').style.display = 'block';
  } catch(e){ document.getElementById('content').innerHTML = '<p class="msg err" style="display:block;">' + esc(e.message) + '</p>'; }
})();
// 历史记录表格：按成员分组算相邻增减(升序)，展示倒序；增重红色加粗↑，减重绿色↓
function renderRptHist(members, records, disp, uLabel) {
  var box = document.getElementById('rptHist');
  if (!box) return;
  var nameOf = {}; members.forEach(function(m){ nameOf[m.id] = m.name; });
  var deltaOf = {};
  var byMember = {};
  records.forEach(function(r){ (byMember[r.member_id] = byMember[r.member_id] || []).push(r); });
  Object.keys(byMember).forEach(function(mid){
    var arr = byMember[mid].slice().sort(function(a,b){ return (a.record_date||'').localeCompare(b.record_date||''); });
    for (var i = 1; i < arr.length; i++) deltaOf[arr[i].id] = arr[i].weight - arr[i-1].weight;
  });
  var sorted = records.slice().sort(function(a,b){ return (b.record_date||'').localeCompare(a.record_date||''); });
  var rows = sorted.map(function(r){
    var cell = '<span style="color:var(--muted);">—</span>';
    var delta = deltaOf[r.id];
    if (delta != null) {
      var v = disp(Math.abs(delta));
      if (delta > 0) cell = '<span style="color:var(--danger);font-weight:700;">↑ +' + v + ' ' + uLabel + '</span>';
      else if (delta < 0) cell = '<span style="color:var(--ok-text);">↓ -' + v + ' ' + uLabel + '</span>';
      else cell = '<span style="color:var(--muted);">0</span>';
    }
    return '<tr><td data-label="日期">' + esc(r.record_date) + '</td>' +
      '<td data-label="成员">' + esc(nameOf[r.member_id]||'') + '</td>' +
      '<td data-label="体重">' + disp(r.weight) + ' ' + uLabel + '</td>' +
      '<td data-label="较上次">' + cell + '</td></tr>';
  }).join('') || '<tr><td colspan="4" class="muted">暂无记录</td></tr>';
  box.innerHTML = '<h3 style="margin:0 0 10px;font-size:16px;">历史记录</h3>' +
    '<div class="scroll-box"><table><thead><tr><th>日期</th><th>成员</th><th>体重</th><th>较上次</th></tr></thead>' +
    '<tbody>' + rows + '</tbody></table></div>';
}
bindQuickLogin('weight-report');
`;

// 资产免密报告查看页 JS
const ASSET_REPORT_JS = `
var token = location.pathname.split('/').filter(Boolean).pop();
var TYPE_LABEL = { bank:'银行卡', alipay:'支付宝', wechat:'微信', investment:'投资', credit:'信用支付', cash:'现金' };
var TYPE_COLOR = { bank:'#7C3AED', alipay:'#34b34a', wechat:'#0ea5e9', cash:'#f97316', investment:'#A855F7', credit:'#cf1322' };
(async function(){
  try {
    var d = await api('/api/public/asset-report/' + token);
    var r = d.report;
    // 最近 12 个月（months 已升序，取末尾 12 项）
    var allMonths = r.months || [];
    var recent = allMonths.slice(-12);
    var recentSet = {}; recent.forEach(function(m){ recentSet[m] = 1; });
    var idxMap = {}; allMonths.forEach(function(m, i){ idxMap[m] = i; });
    var months = recent;
    var netWorthSeries = recent.map(function(m){ return r.netWorthSeries[idxMap[m]]; });
    var savingSeries = recent.map(function(m){ return r.savingSeries[idxMap[m]]; });
    // 当月各类型合计（后端 byTypeTotal 已为最新月）
    renderTypeTotal(r.byTypeTotal || [], r.latestMonth);
    // 月度记录明细（仅最近 12 个月，对齐登录页明细：月份/类型/钱包/金额/更新时间）
    renderMonthDetail(d.wallets || [], d.records || [], recentSet);
    // 净资产趋势
    new Chart(document.getElementById('netChart'), { type:'line',
      data:{ labels: months, datasets:[{ label:'净资产', data: netWorthSeries, borderColor:'#667eea', tension:.3 }] },
      options:{ plugins:{ legend:{ display:false } }, scales:{ y:{ title:{ display:true, text:'净资产(元)' } } } } });
    // 每月净存
    new Chart(document.getElementById('consumeChart'), { type:'bar',
      data:{ labels: months, datasets:[{ label:'净存', data: savingSeries,
        backgroundColor: function(c){ return c.raw < 0 ? '#cf1322' : '#389e0d'; } }] },
      options:{ plugins:{ legend:{ display:false } }, scales:{ y:{ title:{ display:true, text:'每月净存(元, 负为减少)' } } } } });
    document.getElementById('content').style.display = 'block';
  } catch(e){ document.getElementById('content').innerHTML = '<p class="msg err" style="display:block;">' + esc(e.message) + '</p>'; }
})();
function renderTypeTotal(list, latestMonth) {
  var box = document.getElementById('typeTotalBox');
  if (!box) return;
  if (!list.length) { box.innerHTML = '<p class="muted">暂无记录</p>'; return; }
  var cells = list.map(function(t){
    var extra = t.type==='investment' ? '<div class="muted" style="font-size:12px;">本金 '+t.principal+' / 收益 '+t.profit+'</div>' : '';
    var label = (TYPE_LABEL[t.type]||t.type) + (t.type==='credit' ? ' <span class="tag debt"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:2px;"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>负债</span>' : '');
    return '<div class="stat" style="min-width:120px;"><div class="num" style="font-size:18px;">'+ fmtMoney(t.balance, {frac:2}) +'</div><div class="lbl">'+label+'</div>'+extra+'</div>';
  }).join('');
  var tag = latestMonth ? '（' + latestMonth + '）' : '';
  box.innerHTML = '<div class="muted" style="margin-bottom:6px;">各类型余额合计' + tag + '</div><div class="grid-stats">'+cells+'</div>';
}
function recordTypeOwnerHtml(type, owner) {
  var typeColor = TYPE_COLOR[type] || 'var(--muted)';
  return '<span class="as-rec-type-owner"><span class="as-rec-owner">' + esc(owner || '本人') + '</span>' +
    '<span class="as-rec-type-pill" style="background:' + typeColor + ';border-color:' + typeColor + ';">' + esc(TYPE_LABEL[type] || type || '') + '</span></span>';
}
function renderMonthDetail(wlist, records, recentSet) {
  var body = document.getElementById('mttBody');
  if (!body) return;
  // 统计报告页口径与后端一致：封存钱包及其记录不展示
  var activeIds = {};
  wlist.forEach(function(w){ if (!w.archived) activeIds[w.id] = 1; });
  wlist = wlist.filter(function(w){ return !w.archived; });
  records = records.filter(function(r){ return activeIds[r.wallet_id]; });
  var nameOf = {}, typeOf = {}, ownerOf = {};
  wlist.forEach(function(w){ nameOf[w.id] = w.name; typeOf[w.id] = w.type; ownerOf[w.id] = w.owner_name || ''; });
  // 仅最近 12 个月；排序：月份倒序 → 类型 → 钱包名 → 录入时间倒序（对齐登录页 renderMonthTable）
  var sorted = records.filter(function(r){ return recentSet[r.month]; }).sort(function(a,b){
    if (a.month !== b.month) return b.month < a.month ? -1 : 1;
    var ta = typeOf[a.wallet_id]||'', tb2 = typeOf[b.wallet_id]||'';
    if (ta !== tb2) return ta.localeCompare(tb2);
    var na = nameOf[a.wallet_id]||'', nb = nameOf[b.wallet_id]||'';
    if (na !== nb) return na.localeCompare(nb);
    return (b.created_at||'').localeCompare(a.created_at||'');
  });
  body.innerHTML = sorted.map(function(r){
    return '<tr><td data-label="月份">' + r.month + '</td>' +
      '<td data-label="所属">' + recordTypeOwnerHtml(typeOf[r.wallet_id], ownerOf[r.wallet_id]) + '</td>' +
      '<td data-label="钱包">' + esc(nameOf[r.wallet_id]||'') + '</td>' +
      '<td data-label="金额">' + fmtMoney(r.balance, {frac:2}) + (r.principal||r.profit ? ' <span class="muted">(本金'+ fmtMoney(r.principal, {frac:2}) +'/收益'+ fmtMoney(r.profit, {frac:2}) +')</span>' : '') + '</td>' +
      '<td data-label="更新时间" class="muted">' + fmtDbTime(r.created_at) + '</td></tr>';
  }).join('') || '<tr><td colspan="5" class="muted">暂无记录</td></tr>';
}
bindQuickLogin('asset-report');
`;

// 基金持仓分布免密报告页 JS（doughnut 饼图，无需登录）
const FUND_REPORT_JS = `
var token = location.pathname.split('/').filter(Boolean).pop();
var COLORS = ['#667eea','#f5222d','#52c41a','#faad14','#13c2c2','#722ed1','#eb2f96','#fa8c16','#a0d911','#2f54eb'];
function sign(n){ return fmtSign(n); }
(async function(){
  try {
    setLoadingProgress(90);   // 单请求：推进度条爬升，营造实时加载进度感
    var d = await api('/api/public/fund-report/' + token, { loadingText: '正在加载持仓分布与收益数据…' });
    // 饼图（持仓分布）
    var labels = d.items.map(function(i){ return i.name; });
    var data = d.items.map(function(i){ return i.value; });
    var bg = labels.map(function(_, i){ return COLORS[i % COLORS.length]; });
    new Chart(document.getElementById('pieChart'), { type:'doughnut',
      data:{ labels: labels, datasets:[{ data: data, backgroundColor: bg }] },
      options:{ plugins:{ legend:{ position:'bottom' } } } });
    // 每日总收益曲线（近 30 天，联动）
    var series = d.profitSeries || [];
    if (series.length) {
      var pl = series.map(function(s){ return s.date.slice(5); });
      var pv = series.map(function(s){ return s.profit; });
      new Chart(document.getElementById('profitChart'), { type:'line',
        data:{ labels: pl, datasets:[{ label:'总收益', data: pv, borderColor:'#667eea', tension:0.3 }] },
        options:{ responsive:true, maintainAspectRatio:true, aspectRatio:2.5, plugins:{ legend:{ display:false } } } });
      // 明细表（日期倒序）
      document.getElementById('profitBox').style.display = 'block';
      var rows = [];
      for (var i=series.length-1;i>=0;i--) {
        var s = series[i], dc = s.delta != null ? (s.delta>=0?'var(--up)':'var(--down)') : 'var(--faint)';
        var dt = s.delta != null ? sign(s.delta) : '—';
        var pc = s.profit>=0?'var(--up)':'var(--down)';
        rows.push('<tr><td data-label="日期">'+s.date+'</td><td data-label="总收益" style="color:'+pc+'">'+sign(s.profit)+' 元</td><td data-label="较前一天增长" style="color:'+dc+'">'+dt+' 元</td></tr>');
      }
      document.getElementById('profitTbody').innerHTML = rows.join('');
    }
    document.getElementById('content').style.display = 'block';
  } catch(e){ document.getElementById('content').innerHTML = '<p class="msg err" style="display:block;">' + esc(e.message) + '</p>'; }
})();
bindQuickLogin('fund-report');
`;

// 资产报表页 JS
const ASSET_JS = `
bindLogout();
bindModal();
mountDataSwitcher('asset');
var wallets = [];
var TYPE_LABEL = { bank:'银行卡', alipay:'支付宝', wechat:'微信', investment:'投资', credit:'信用支付', cash:'现金' };
var TYPE_ORDER = ['bank','alipay','wechat','cash','investment','credit'];
var TYPE_COLOR = { bank:'#7C3AED', alipay:'#34b34a', wechat:'#0ea5e9', cash:'#f97316', investment:'#A855F7', credit:'#cf1322' };
// 各钱包类型线性图标（currentColor 白色，配 TYPE_COLOR 彩底圆角块）
var TYPE_ICONS = {
  bank: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
  alipay: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>',
  wechat: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
  cash: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/></svg>',
  investment: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>',
  credit: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
};
var nwChart = null, csChart = null, compChart = null;
function curMonth(){ var d=new Date(Date.now()+8*3600*1000); return d.toISOString().slice(0,7); }
function assetMoney(v) {
  if (v === null || v === undefined) return '—';
  var n = Number(v);
  return isFinite(n) ? '¥' + fmtMoney(n, {frac:2}) : '—';
}
function shiftAssetMonth(month, delta) {
  var y = parseInt(month.slice(0,4), 10);
  var mi = parseInt(month.slice(5,7), 10) - 1 + delta;
  y += Math.floor(mi / 12);
  mi = ((mi % 12) + 12) % 12;
  return y + '-' + ('0' + (mi + 1)).slice(-2);
}
// 月份控件复用全站日历选择器；资产数据按 YYYY-MM 统计
function assetDateRange(preset) {
  // 结束月固定取当前系统月，不跟随最后一次钱包录入月份
  var endMonth = curMonth();
  var year = Number(endMonth.slice(0, 4));
  var startMonth = preset === 'year'
    ? year + '-01'
    : shiftAssetMonth(endMonth, preset === '6m' ? -5 : -11);
  return [startMonth, preset === 'year' ? year + '-12' : endMonth];
}
function sumWalletMonth(month) {
  var map = {};
  (fullRecords || []).forEach(function(r){
    if (month && r.month === month) map[r.wallet_id] = Math.round(((map[r.wallet_id]||0) + (r.balance||0)) * 100) / 100;
  });
  return map;
}
var fullReport = null, fullRecords = [];
function validChanges(series, limit) {
  var list = (series || []).filter(function(v){ return v != null && isFinite(v); });
  return limit ? list.slice(-limit) : list;
}
function avgNum(list) {
  if (!list || !list.length) return null;
  return list.reduce(function(a,b){ return a+b; }, 0) / list.length;
}
function sumNum(list) {
  if (!list || !list.length) return null;
  return list.reduce(function(a,b){ return a+b; }, 0);
}
function signedMoney(v) {
  if (v == null || !isFinite(v)) return '—';
  var sign = v >= 0 ? '+¥' : '-¥';
  return sign + fmtMoney(Math.abs(v), {frac:2});
}
// 资产金额智能单位（钱包卡 + 「钱都放在哪」类型卡共用，PC/手机一致）：默认 ≥1万显示 x.xx万、<1万保留精确元值，点金额可切回原始精确值，localStorage 记忆
var walletUnitRaw = false;
try { walletUnitRaw = localStorage.getItem('assetWalletUnit') === 'raw'; } catch (e) { walletUnitRaw = false; }
function walletUseWan(v) {
  return !walletUnitRaw && isFinite(v) && Math.abs(v) >= 10000;
}
// 智能余额（替代该处 assetMoney）：大额转「万」自表单位不带 ¥，小额仍走 assetMoney 精确元
function walletMoney(v) {
  if (v == null || !isFinite(Number(v))) return assetMoney(v);
  if (walletUseWan(Number(v))) return (Number(v) / 10000).toFixed(2) + '万';
  return assetMoney(v);
}
// 智能环比（替代该处 signedMoney）：大额转万并保留正负号，小额仍走 signedMoney
function walletSigned(v) {
  if (v == null || !isFinite(v)) return '—';
  if (walletUseWan(v)) return (v < 0 ? '-' : '+') + (Math.abs(v) / 10000).toFixed(2) + '万';
  return signedMoney(v);
}
window.toggleWalletUnit = function () {
  walletUnitRaw = !walletUnitRaw;
  try { localStorage.setItem('assetWalletUnit', walletUnitRaw ? 'raw' : 'smart'); } catch (e) {}
  renderWallets(wallets);
  if (fullReport) renderTypeTotal(fullReport.byTypeTotal || []);
};
function setTrendNum(id, v) {
  var el = document.getElementById(id);
  if (!el) return;
  var base = el.getAttribute('data-base-class') || 'num';
  el.textContent = signedMoney(v);
  el.className = base + ' ' + (v > 0 ? 'is-up' : (v < 0 ? 'is-down' : 'is-flat'));
}
function setAssetText(id, text) {
  var el = document.getElementById(id);
  if (el) el.textContent = text;
}
// 年度目标金额脱敏：仅真实金额（目标额/差额）挂 MoneyMask 跟随资产模块眼睛；未设置/已达标等非金额文案保持明文
function setGoalMoneyText(id, text, isMoney) {
  var el = document.getElementById(id);
  if (!el) return;
  if (isMoney && window.MoneyMask) {
    el.classList.add('js-money-mask');
    window.MoneyMask.setText(el, text);
  } else {
    el.classList.remove('js-money-mask', 'is-masked');
    el.textContent = text;
  }
}
function setGoalProgress(goal) {
  var raw = goal ? Number(goal.progress) : 0;
  var pct = Math.max(0, Math.min(100, isFinite(raw) ? raw : 0));
  var bar = document.getElementById('goalBar');
  if (bar) {
    // 环形进度（SVG circle）：按周长换算 stroke-dashoffset；保留对旧横条 div 的兜底
    if (bar.tagName === 'circle') {
      var C = 2 * Math.PI * 46;
      bar.style.strokeDasharray = C.toFixed(2);
      bar.style.strokeDashoffset = (C * (1 - pct / 100)).toFixed(2);
    } else {
      bar.style.width = pct.toFixed(1) + '%';
    }
  }
  var wrap = document.getElementById('goalProgress');
  if (wrap) {
    var achieved = !!(goal && Number(goal.progress) >= 100);
    wrap.classList.toggle('is-achieved', achieved);
    wrap.classList.toggle('is-pending', !achieved);
    wrap.setAttribute('aria-valuenow', String(Math.round(pct)));
  }
}

async function loadAll() {
  var d = await api('/api/asset/report');
  wallets = d.wallets;
  fullReport = d.report;
  fullRecords = d.records;
  renderWallets(d.wallets);
  var asContainer = document.querySelector('.as-container');
  if (asContainer) {
    var wasEmpty = asContainer.classList.contains('as-is-empty');
    var isEmpty = !fullReport || !fullReport.months || !fullReport.months.length;
    asContainer.classList.toggle('as-is-empty', isEmpty);
    if (wasEmpty && !isEmpty && window.Chart) {
      setTimeout(function(){
        asContainer.querySelectorAll('canvas').forEach(function(c){
          try {
            var inst = Chart.getChart(c);
            if (inst && typeof inst.resize === 'function') inst.resize();
          } catch(_) {}
        });
        window.dispatchEvent(new Event('resize'));
      }, 60);
    }
  }
  renderSummary(d.report, d.goal, d.year);
  applyAssetFilter();
}
// 日期选择器按所属月份过滤图表与记录表（汇总卡片始终显示最新月, 不受筛选影响）
function applyAssetFilter() {
  var startEl = document.getElementById('afStart');
  var endEl = document.getElementById('afEnd');
  var s = startEl ? startEl.value.slice(0, 7) : '';
  var e = endEl ? endEl.value.slice(0, 7) : '';
  var inRange = function(m){ if (s && m < s) return false; if (e && m > e) return false; return true; };
  var months = fullReport.months.filter(inRange);
  var idx = fullReport.months.map(function(m,i){ return inRange(m) ? i : -1; }).filter(function(i){ return i>=0; });
  var report = {
    months: months,
    netWorthSeries: idx.map(function(i){ return fullReport.netWorthSeries[i]; }),
    savingSeries: idx.map(function(i){ return fullReport.savingSeries[i]; })
  };
  drawCharts(report);
  var mtt = fullReport.monthlyTypeTotals || { types: [], rows: [] };
  renderMonthlyTypeTotals({ types: mtt.types, rows: mtt.rows.filter(function(row){ return inRange(row.month); }) });
  renderMonthTable(wallets, fullRecords.filter(function(r){ return inRange(r.month); }));
}
function renderWallets(list) {
  var tb = document.getElementById('walletTbody');
  var month = (fullReport && fullReport.latestMonth) || '';
  var prevMonth = (fullReport && fullReport.prevMonth) || '';
  var monthWord = !month || month === curMonth() ? '本月' : Number(month.slice(5, 7)) + '月';
  var curMap = sumWalletMonth(month);
  var prevMap = sumWalletMonth(prevMonth);
  var tag = document.getElementById('walletMonthTag');
  if (tag) tag.textContent = month ? '（统计月份：' + month + '）' : '';
  var walletCount = document.getElementById('walletCount');
  var walletCard = document.querySelector('.as-wallet-card');
  var onboarding = document.getElementById('assetOnboarding');
  var onboardingTitle = document.getElementById('assetOnboardingTitle');
  var onboardingText = document.getElementById('assetOnboardingText');
  var onboardingBtn = document.getElementById('assetOnboardingBtn');
  var activeWallets = list.filter(function(w){ return !w.archived; });
  var hasRecords = !!(fullReport && fullReport.months && fullReport.months.length);
  var onboardingMode = hasRecords ? '' : (activeWallets.length ? 'record' : 'wallet');
  if (walletCard) walletCard.setAttribute('data-onboarding', onboardingMode);
  if (onboarding) onboarding.hidden = !onboardingMode;
  if (onboardingTitle && onboardingText && onboardingBtn) {
    if (onboardingMode === 'record') {
      onboardingTitle.textContent = '录入这个月的余额';
      onboardingText.textContent = '钱包已建好。先给一个钱包录入本月金额，其他钱包可逐张录入。';
      onboardingBtn.textContent = '去录入第一笔余额';
    } else if (onboardingMode === 'wallet') {
      onboardingTitle.textContent = '先新建一个钱包';
      onboardingText.textContent = '先建银行卡、支付宝或信用支付，再录入每月余额，净资产会自动汇总。';
      onboardingBtn.textContent = '新建第一个钱包';
    }
  }
  if (onboardingBtn) onboardingBtn.setAttribute('data-mode', onboardingMode);
  if (walletCount) walletCount.textContent = list.filter(function(w){ return !w.archived; }).length;

  var typeOrder = function(t) {
    var i = TYPE_ORDER.indexOf(t);
    return i < 0 ? TYPE_ORDER.length : i;
  };
  var sorted = list.slice().sort(function(a,b){
    if (a.type !== b.type) return typeOrder(a.type) - typeOrder(b.type);
    if (a.name !== b.name) return (a.name||'').localeCompare(b.name||'');
    return (b.created_at||'').localeCompare(a.created_at||'');
  });
  var formula = document.getElementById('walletFormula');
  if (formula) {
    var assetNames = sorted.filter(function(w){ return w.type !== 'credit' && !w.archived; }).map(function(w){ return esc(w.name); });
    var creditNames = sorted.filter(function(w){ return w.type === 'credit' && !w.archived; }).map(function(w){ return esc(w.name); });
    // 本月口径收进问号弹窗：手机端标题不显示月份（.as-formula-month 仅 ≤640 可见，PC 隐藏保持原样）
    var monthLine = month ? '<div class="as-formula-month">统计月份：' + month + '</div>' : '';
    formula.innerHTML = monthLine + '<strong>合计方式：</strong>' +
      (assetNames.length ? assetNames.join(' + ') : '普通钱包与投资钱包') + ' − ' +
      (creditNames.length ? creditNames.join(' + ') : '信用支付负债') + ' = ' + monthWord + '家庭净资产。';
  }

  if (tb) tb.innerHTML = '';
  var cardList = document.getElementById('walletCardList');
  if (cardList) {
    if (!sorted.length) {
      cardList.innerHTML = '';
    } else {
      // 按所属人分组：本人组('')最前，其余按人名排序；PC 仅人名，手机额外显示统计月，手机分组跨两列
      var ownerGroups = [], ownerMap = {};
      sorted.forEach(function(w){
        var key = w.owner_name || '';
        if (!ownerMap[key]) { ownerMap[key] = { key: key, name: key || '本人', items: [] }; ownerGroups.push(ownerMap[key]); }
        ownerMap[key].items.push(w);
      });
      ownerGroups.sort(function(a,b){
        if (!a.key) return -1;
        if (!b.key) return 1;
        return a.name.localeCompare(b.name, 'zh');
      });
      cardList.innerHTML = (sorted.length ? '<div class="as-wallet-cols"><span>钱包</span><span>余额</span><span>较上月</span><span>操作</span></div>' : '') +
        ownerGroups.map(function(g){
        var manage = g.key
          ? '<button type="button" class="as-wallet-group__manage" data-owner-manage="' + esc(g.name) + '" aria-label="管理人员 ' + esc(g.name) + '">管理</button>'
          : '';
        var monthLabel = month
          ? '<span class="as-wallet-group__month">' + esc(month) + '</span><span class="as-wallet-group__sep" aria-hidden="true">·</span>'
          : '';
        var personIcon = '<span class="as-wallet-group__person" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>';
        return '<div class="as-wallet-group">' + monthLabel + personIcon + '<b>' + esc(g.name) + '</b>' + manage + '</div>' +
          '<div class="as-wallet-group__body">' + g.items.map(function(w){
        var amt = curMap[w.id];
        var prev = prevMap[w.id];
        var diff = null, unrecorded = false;
        if (amt != null || prev != null) {
          var sgn = w.type === 'credit' ? -1 : 1;
          diff = Math.round(((amt || 0) - (prev || 0)) * sgn * 100) / 100;
          if (amt == null && prev != null) unrecorded = true;
        }
        var amtText = amt != null ? walletMoney(amt) : '—';
        var diffMain = diff == null ? '暂无对比' : walletSigned(diff);
        // 「N月未录」全文；第三行 chip 可横滑，长文案不再盖按钮，无需手机精简
        var diffText = diffMain + (unrecorded ? ' · ' + monthWord + '未录' : '');
        var diffCls = diff == null ? 'is-flat' : (diff > 0 ? 'is-up' : (diff < 0 ? 'is-down' : 'is-flat'));
        var ICO_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';
        var ICO_DOTS = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg>';
        var ICO_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
        var ICO_CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 13.5"/></svg>';
        // 图标即录入入口（封存钱包禁点且灰化）；录入同时收进三点菜单，封存钱包菜单不出现录入项
        var icCls = 'as-wallet-ic' + (w.archived ? ' as-wallet-ic--off' : ' as-wallet-ic--tap');
        var icClick = w.archived ? '' : ' onclick="wRec(' + w.id + ",'" + w.type + "'" + ')"';
        var menuRec = w.archived ? '' :
          '<button type="button" onclick="wRec(' + w.id + ",'" + w.type + "'" + ')">' + ICO_PLUS + '录入</button>';
        // 操作区：PC 维持「录入/编辑/记录」三文字按钮（手机增强元素默认隐藏）；手机端 CSS 只留三点菜单
        var ops = '<button type="button" class="btn sm as-w-rec" title="录入" onclick="wRec(' + w.id + ",'" + w.type + "'" + ')">' +
            '<span class="as-w-btn-ic">' + ICO_PLUS + '</span><span class="as-w-btn-tx">录入</span></button>' +
          '<button type="button" class="btn sm asset-btn--secondary as-w-edit" onclick="wEdit(' + w.id + ')">编辑</button>' +
          '<button type="button" class="btn sm gray as-w-logs" onclick="wLogs(' + w.id + ')">记录</button>' +
          '<span class="dropdown as-w-more">' +
            '<button type="button" class="btn sm gray as-w-more-btn" title="更多操作" aria-label="更多操作" onclick="toggleDropdown(this)">' +
              '<span class="as-w-btn-ic">' + ICO_DOTS + '</span></button>' +
            '<span class="dropdown-menu">' + menuRec +
              '<button type="button" onclick="wEdit(' + w.id + ')">' + ICO_EDIT + '编辑</button>' +
              '<button type="button" onclick="wLogs(' + w.id + ')">' + ICO_CLOCK + '记录</button></span>' +
          '</span>';
        return '<div class="as-wallet-row' + (w.archived ? ' is-archived' : '') + '">' +
          '<div class="as-wallet-main"><span class="as-wallet-dot" style="background:' + TYPE_COLOR[w.type] + '"></span>' +
            '<span class="' + icCls + '" style="background:' + TYPE_COLOR[w.type] + '"' + icClick + '>' + (TYPE_ICONS[w.type] || '') + '</span>' +
            '<span class="as-wallet-id"><span class="as-wallet-name">' + esc(w.name) + (w.archived ? ' <span class="tag">已封存</span>' : '') + '</span>' +
            '<span class="as-wallet-type">' + esc(TYPE_LABEL[w.type] || w.type) + '</span></span></div>' +
          '<div class="as-wallet-money">' + amtText + '</div>' +
          '<div class="as-wallet-delta ' + diffCls + '"><span class="as-wallet-chip">' + diffText + '</span></div>' +
          '<div class="as-wallet-ops">' + ops + '</div></div>';
        }).join('') + '</div>';
      }).join('');
      if (fullReport) {
        cardList.innerHTML += '<div class="as-wallet-row as-wallet-total">' +
          '<div class="as-wallet-main"><span class="as-wallet-name">自动合计 · 净资产</span></div>' +
          '<div class="as-wallet-money js-money-mask">' + walletMoney(fullReport.latest.netWorth) + '</div>' +
          '<div class="as-wallet-delta ' + (fullReport.netWorthChange > 0 ? 'is-up' : fullReport.netWorthChange < 0 ? 'is-down' : 'is-flat') + '">' + walletSigned(fullReport.netWorthChange) + '</div>' +
          '<div class="as-wallet-ops"><span class="tag ok">已汇总</span></div></div>';
      }
    }
  }

  // 动态重建后重新挂载脱敏节点（合计行 .js-money-mask）；autoMount 幂等，不覆盖 Hero 已有 data-money
  if (window.MoneyMask) window.MoneyMask.mount();
}
function renderSummary(report, goal, year) {
  var latestAssets = Number(report.latest.assets) || 0;
  var latestDebt = Math.abs(Number(report.latest.debt) || 0);
  var sAssetsEl = document.getElementById('sAssets');
  var sDebtEl = document.getElementById('sDebt');
  // 接入公共金额脱敏：有 MoneyMask 走 setText（保留显/隐状态），兜底直接写文本
  if (window.MoneyMask) {
    window.MoneyMask.setText(sAssetsEl, assetMoney(latestAssets));
    window.MoneyMask.setText(sDebtEl, assetMoney(latestDebt));
  } else {
    if (sAssetsEl) sAssetsEl.textContent = assetMoney(latestAssets);
    if (sDebtEl) sDebtEl.textContent = assetMoney(latestDebt);
  }
  var sNetEl = document.getElementById('sNet');
  // 接入公共金额脱敏：有 MoneyMask 走 setText（保留显/隐状态），兜底直接写文本
  if (window.MoneyMask) window.MoneyMask.setText(sNetEl, assetMoney(report.latest.netWorth));
  else if (sNetEl) sNetEl.textContent = assetMoney(report.latest.netWorth);
  var latestMonth = report.latestMonth || '';
  var monthWord = !latestMonth || latestMonth === curMonth()
    ? '本月'
    : Number(latestMonth.slice(5, 7)) + '月';
  document.getElementById('sMonth').textContent = latestMonth
    ? latestMonth.slice(0, 4) + '年' + Number(latestMonth.slice(5, 7)) + '月数据'
    : '—';
  var chgLabelEl = document.getElementById('sChgLabel');
  if (chgLabelEl) chgLabelEl.textContent = monthWord;
  var aiCurLabel = document.getElementById('aiCurLabel');
  if (aiCurLabel) aiCurLabel.textContent = monthWord + '增加';

  var series = report.savingSeries || [];
  var changes = validChanges(series);
  var latestChange = report.netWorthChange != null && isFinite(report.netWorthChange)
    ? report.netWorthChange
    : (changes.length ? changes[changes.length - 1] : null);
  var avg6 = avgNum(validChanges(series, 6));
  var avg12 = avgNum(validChanges(series, 12));
  var total12 = sumNum(validChanges(series, 12));
  var diff6 = latestChange != null && avg6 != null ? latestChange - avg6 : null;
  var lowIndex = -1, lowValue = null;
  var start = Math.max(0, series.length - 12);
  for (var i = start; i < series.length; i++) {
    var v = series[i];
    if (v == null || !isFinite(v)) continue;
    if (lowValue === null || v < lowValue) { lowValue = v; lowIndex = i; }
  }
  var lowMonth = lowIndex >= 0 ? report.months[lowIndex] : null;

  setTrendNum('sChange', latestChange);
  setTrendNum('aiAvg6', avg6);
  setTrendNum('aiAvg12', avg12);
  setTrendNum('aiTotal12', total12);
  setAssetText('aiLowest', lowMonth ? lowMonth + ' ' + signedMoney(lowValue) : '—');

  // 智能分析摘要卡：hero 核心差值 + 语义 chip + 单轨对比（紫条=本月值，橙刻度=近6月均值）
  var elVs6 = document.getElementById('aiVs6');
  var elVerdict = document.getElementById('aiVerdict');
  var elBars = document.getElementById('aiBars');
  var elCurVal = document.getElementById('aiCurVal');
  var elCurFill = document.getElementById('aiCurFill');
  var elAvgTick = document.getElementById('aiAvgTick');
  // 资产语义：好=绿、差=红；chip 类名沿用基金红涨绿跌命名（--neg 绿 / --pos 红），此处显式映射
  function setVerdict(text, mode) {
    if (!elVerdict) return;
    elVerdict.textContent = text;
    elVerdict.className = 'as-insight-badge' + (mode === 'good' ? ' is-up'
      : mode === 'bad' ? ' is-down' : '');
  }
  function setHero(v, mode) {
    if (!elVs6) return;
    elVs6.textContent = signedMoney(v);
    elVs6.className = 'jn-sm__num' + (mode === 'good' ? ' is-up' : mode === 'bad' ? ' is-down' : ' is-flat');
  }
  if (elCurVal) elCurVal.textContent = signedMoney(latestChange);
  if (latestChange == null) {
    // 数据不足：无本月变化，隐藏双条
    setHero(null, 'flat');
    setVerdict('数据不足', 'flat');
    if (elBars) elBars.style.display = 'none';
  } else if (latestChange < 0) {
    // 本月减少：hero 即本月变化（红），无对比条
    setHero(latestChange, 'bad');
    setVerdict(monthWord + '净资产减少', 'bad');
    if (elBars) elBars.style.display = 'none';
  } else if (avg6 == null) {
    // 有本月变化但历史不足 6 月：只呈现本月，暂不对比
    setHero(latestChange, latestChange > 0 ? 'good' : 'flat');
    setVerdict('已记录' + monthWord + '变化', 'flat');
    if (elBars) elBars.style.display = 'none';
  } else {
    // 同单位金额可比例：单轨紫条（本月值）+ 橙色均值刻度
    if (elBars) elBars.style.display = 'grid';
    var barScale = Math.max(Math.abs(latestChange), Math.abs(avg6), 1);
    var curW = Math.round(Math.abs(latestChange) / barScale * 100);
    var avgW = Math.round(Math.abs(avg6) / barScale * 100);
    if (elCurFill) elCurFill.style.width = curW + '%';
    if (elAvgTick) elAvgTick.style.left = avgW + '%';
    if (elCurVal) elCurVal.style.color = latestChange > 0 ? 'var(--ok-text)' : 'var(--muted)';
    if (diff6 > 0) {
      setHero(diff6, 'good');
      setVerdict('比平时多存了', 'good');
    } else if (diff6 < 0) {
      setHero(diff6, 'bad');
      setVerdict('比平时少存了', 'bad');
    } else {
      setHero(diff6, 'flat');
      setVerdict('和平时差不多', 'flat');
    }
  }

  var note = document.getElementById('aiNote');
  if (note) {
    var msg = '—';
    if (latestChange == null) {
      msg = '至少连续录入两个月的钱包余额，才能看出' + monthWord + '变化。';
    } else if (latestChange < 0) {
      msg = monthWord + '净资产比上月少了 ' + assetMoney(Math.abs(latestChange)) + '，建议看看是哪里花多了，还是有钱包漏录了。';
    } else if (avg6 == null) {
      msg = monthWord + '净资产增加了 ' + assetMoney(latestChange) + '，再录几个月，就能和近 6 个月的平均水平对比了。';
    } else if (latestChange === 0) {
      msg = monthWord + '净资产和上月一样多。';
    } else if (diff6 >= 0) {
      msg = monthWord + '净资产增加了 ' + assetMoney(latestChange) + '，比近 6 个月平均水平（' + signedMoney(avg6) + '）多存了 ' + assetMoney(diff6) + '。';
    } else {
      msg = monthWord + '净资产增加了 ' + assetMoney(latestChange) + '，比近 6 个月平均水平（' + signedMoney(avg6) + '）少存了 ' + assetMoney(Math.abs(diff6)) + '，可以看看' + monthWord + '是不是有大额支出。';
    }
    note.textContent = msg;
    note.className = 'as-insight-msg tone-' + (latestChange < 0 || (diff6 != null && diff6 < 0) ? 'down' : (diff6 > 0 || latestChange > 0 ? 'up' : 'flat'));
    enhanceInsightNumbers(note);
  }

  var goalEdit = document.getElementById('goalEdit');
  if (goalEdit) {
    goalEdit.textContent = year + ' 年度存钱目标';
    goalEdit.dataset.target = goal ? goal.target : '';
    goalEdit.dataset.year = year || '';
  }
  setGoalMoneyText('goalTarget', goal ? assetMoney(goal.target) : '未设置', !!goal);
  setAssetText('goalPercent', goal ? Number(goal.progress).toFixed(1) + '%' : '—');
  setGoalMoneyText('goalLeft', goal ? (Number(goal.progress) >= 100 ? '已达标' : assetMoney(Math.max(0, goal.remaining))) : '—', !!(goal && Number(goal.progress) < 100));
  setGoalProgress(goal);
  renderTypeTotal(report.byTypeTotal || []);
  renderComposition(report, report.byTypeTotal || []);
}
// 各类型最新月合计：比例条与类型卡均支持点击/触摸选中，选中后常驻显示金额和占比
function renderTypeTotal(list) {
  var box = document.getElementById('typeTotalBox');
  if (!box) return;
  var bar = document.getElementById('asTypeBar');
  var tip = document.getElementById('asTypeTip');
  var balanceMap = {};
  list.forEach(function(t){ balanceMap[t.type] = t.balance; });
  var positiveTotal = TYPE_ORDER
    .filter(function(type){ return type !== 'credit'; })
    .reduce(function(sum, type){ return sum + Math.max(0, balanceMap[type] || 0); }, 0);
  var selected = box.getAttribute('data-selected') || '';

  function selectType(type) {
    selected = type;
    box.setAttribute('data-selected', type);
    Array.prototype.forEach.call(box.querySelectorAll('.asset-type-cell'), function(cell){
      cell.classList.toggle('is-on', cell.getAttribute('data-type') === type);
    });
    if (bar) {
      Array.prototype.forEach.call(bar.querySelectorAll('.as-type-bar__seg'), function(seg){
        seg.classList.toggle('is-on', seg.getAttribute('data-type') === type);
        seg.setAttribute('aria-pressed', seg.getAttribute('data-type') === type ? 'true' : 'false');
      });
    }
    if (!tip) return;
    if (!type) {
      tip.textContent = '点下方色块或类型，查看金额与占比';
      return;
    }
    var value = Number(balanceMap[type] || 0);
    var label = TYPE_LABEL[type] || type;
    if (type === 'credit') {
      tip.textContent = label + '：' + walletMoney(Math.abs(value)) + ' · 负债，不计入资产占比';
    } else {
      var pct = positiveTotal ? (Math.max(0, value) / positiveTotal * 100).toFixed(1) : '0.0';
      tip.textContent = label + '：' + walletMoney(value) + ' · 占正资产 ' + pct + '%';
    }
  }

  var cells = TYPE_ORDER.map(function(type){
    var v = balanceMap[type] == null ? 0 : balanceMap[type];
    var isCredit = type === 'credit';
    var pctTxt = isCredit ? '负债' : (positiveTotal ? (Math.max(0, v) / positiveTotal * 100).toFixed(1) + '%' : '');
    return '<div class="asset-type-cell' + (selected === type ? ' is-on' : '') + '" data-type="' + type + '" role="button" tabindex="0" aria-label="查看' + (TYPE_LABEL[type] || type) + '金额与占比">' +
      '<span class="asset-type-ic" style="background:' + TYPE_COLOR[type] + '">' + (TYPE_ICONS[type] || '') + '</span>' +
      '<span class="asset-type-cell__body">' +
        '<span class="asset-type-cell__n">' + TYPE_LABEL[type] + (isCredit ? '（负债）' : '') + '</span>' +
        '<b class="asset-type-cell__v' + (isCredit ? ' is-down' : '') + '">' + walletMoney(v) + '</b>' +
      '</span>' +
      '<span class="asset-type-cell__p">' + pctTxt + '</span>' +
    '</div>';
  }).join('');
  box.innerHTML = cells;
  box.onclick = function(e){
    // 点金额：切换智能/精确单位（与钱包卡同一开关），不触发类型选中
    if (e.target.closest && e.target.closest('.asset-type-cell__v')) { window.toggleWalletUnit(); return; }
    var cell = e.target.closest('.asset-type-cell');
    if (cell) selectType(cell.getAttribute('data-type'));
  };
  box.onkeydown = function(e){
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var cell = e.target.closest('.asset-type-cell');
    if (cell) { e.preventDefault(); selectType(cell.getAttribute('data-type')); }
  };

  if (bar) {
    var typesWithValue = TYPE_ORDER.filter(function(type){
      return type !== 'credit' && Number(balanceMap[type] || 0) > 0;
    });
    if (positiveTotal > 0 && typesWithValue.length) {
      bar.style.display = 'flex';
      bar.innerHTML = typesWithValue.map(function(type){
        var v = Math.max(0, balanceMap[type] || 0);
        var pct = v / positiveTotal * 100;
        return '<button type="button" class="as-type-bar__seg' + (selected === type ? ' is-on' : '') + '" data-type="' + type + '" ' +
          'style="width:' + pct.toFixed(2) + '%;background:' + TYPE_COLOR[type] + '" aria-label="' + (TYPE_LABEL[type] || type) + ' ' + pct.toFixed(1) + '%" aria-pressed="' + (selected === type ? 'true' : 'false') + '"></button>';
      }).join('');
      bar.onclick = function(e){
        var seg = e.target.closest('.as-type-bar__seg');
        if (seg) selectType(seg.getAttribute('data-type'));
      };
    } else {
      bar.style.display = 'none';
      bar.innerHTML = '';
      bar.onclick = null;
    }
  }
  selectType(selected);
}
function renderComposition(report, list) {
  var donut = document.getElementById('typeDonut');
  var legend = document.getElementById('typeLegend');
  if (!donut || !legend) return;
  // 标题随最新数据月份动态显示（首屏静态「最新月资产构成」兜底）
  var compTitle = document.getElementById('compTitle');
  var monthLabel = report.latestMonth ? (+report.latestMonth.slice(5, 7)) + '月' : '';
  if (compTitle && monthLabel) compTitle.textContent = monthLabel + '资产构成';
  // 跟在标题后的年份补充小字（中点由 CSS 生成；无数据时为空，:empty 自动隐藏并保留静态兜底文案）
  var compYear = document.getElementById('compYear');
  if (compYear) compYear.textContent = report.latestMonth ? report.latestMonth.slice(0, 4) : '';
  var balanceMap = {};
  list.forEach(function(t){ balanceMap[t.type] = t.balance; });
  var positive = TYPE_ORDER.filter(function(type){ return type !== 'credit'; });
  var assets = report.latest.assets || 0;
  // 真实 doughnut（替换原 conic-gradient 假饼图）：手机点击扇区可出 tooltip；只画正资产类型
  var labels = [], data = [], colors = [];
  positive.forEach(function(type){
    var value = balanceMap[type] || 0;
    if (value > 0) { labels.push(TYPE_LABEL[type]); data.push(value); colors.push(TYPE_COLOR[type]); }
  });
  if (compChart) { compChart.destroy(); compChart = null; }
  donut.style.background = data.length ? 'transparent' : 'var(--surface-2)';
  donut.innerHTML =
    '<canvas id="typeDonutChart" role="img" aria-label="' + (monthLabel || '最新月') + '资产构成饼图"></canvas>' +
    '<div class="asset-donut__center"><div>资产构成<br><strong>' + assetMoney(assets) + '</strong></div></div>';
  if (data.length) {
    var centerCover = donut.querySelector('.asset-donut__center');
    compChart = new Chart(document.getElementById('typeDonutChart'), {
      type: 'doughnut',
      data: { labels: labels, datasets: [{
        data: data, backgroundColor: colors, hoverOffset: 4,
        borderColor: assetCssVar('--surface', '#ffffff'), borderWidth: 1
      }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: {
          legend: { display: false },
          // tooltip 画在 canvas 内部，会落进环心被不透明中心圆盖住：
          // tooltip 打开/关闭时联动隐藏中心圆（鼠标移出、触摸后外部点击均触发）
          tooltip: {
            callbacks: {
              title: function() { return ''; },   // 标题与 label 类型名重复，去掉
              label: function(c) {
                var t = c.parsed || 0;
                var pct = assets ? (t / assets * 100).toFixed(1) : '0.0';
                return c.label + '：' + assetMoney(t) + ' · ' + pct + '%';
              }
            }
          }
        },
        onHover: function(_evt, els) { if (centerCover) centerCover.style.visibility = els.length ? 'hidden' : ''; }
      },
      plugins: [{
        id: 'aaDonutTip',
        afterDraw: function(c) {
          if (centerCover) centerCover.style.visibility = c.tooltip && c.tooltip._active && c.tooltip._active.length ? 'hidden' : '';
        }
      }]
    });
  }
  legend.innerHTML = positive.map(function(type){
    var value = balanceMap[type] || 0;
    var pct = assets ? (value / assets * 100).toFixed(1) : '0.0';
    return '<div class="asset-legend-row"><i style="background:' + TYPE_COLOR[type] + '"></i><span>' + TYPE_LABEL[type] + '</span><b>' + assetMoney(value) + ' · ' + pct + '%</b></div>';
  }).join('') +
    '<div class="asset-legend-row"><i style="background:var(--danger)"></i><span>信用支付负债</span><b class="is-down">' + assetMoney(Math.abs(report.latest.debt || 0)) + '</b></div>';
}
// 月度各类型合计：PC 表格（表头动态，逐月一行）+ 手机卡片（月份标题 + 净资产，两列有值类型磁贴），月份倒序；净资产为负标红
function renderMonthlyTypeTotals(mtt) {
  var head = document.getElementById('mttHead'), body = document.getElementById('mttBody');
  if (!head || !body) return;
  var types = mtt.types || [];
  head.innerHTML = '<tr><th>月份</th>' +
    types.map(function(t){ return '<th>' + (TYPE_LABEL[t]||t) + '</th>'; }).join('') +
    '<th>净资产</th></tr>';
  var rows = (mtt.rows || []).slice().sort(function(a,b){ return b.month < a.month ? -1 : 1; });
  body.innerHTML = rows.map(function(row){
    var tds = types.map(function(t){
      var v = row.totals[t];
      return '<td data-label="' + (TYPE_LABEL[t]||t) + '">' + (v != null ? fmtMoney(v, {frac:2}) : '—') + '</td>';
    }).join('');
    var netColor = row.net < 0 ? ' style="color:var(--danger);font-weight:bold;"' : '';
    return '<tr><td data-label="月份">' + row.month + '</td>' + tds +
      '<td data-label="净资产"' + netColor + '>' + fmtMoney(row.net, {frac:2}) + '</td></tr>';
  }).join('') || '<tr><td colspan="' + (types.length + 2) + '" class="muted cell-empty">暂无记录</td></tr>';
  // 手机端卡片：只渲染该月有记录的类型（totals 非空），信用支付标负债并标红
  var cards = document.getElementById('mttCards');
  if (!cards) return;
  cards.innerHTML = rows.map(function(row){
    var cells = types.filter(function(t){ return row.totals[t] != null; }).map(function(t){
      var isCredit = t === 'credit';
      var label = (TYPE_LABEL[t] || t) + (isCredit ? '（负债）' : '');
      return '<div class="as-mtt-cell">' +
        '<span class="as-mtt-ic" style="background:' + TYPE_COLOR[t] + '">' + (TYPE_ICONS[t] || '') + '</span>' +
        '<span class="as-mtt-name">' + label + '</span>' +
        '<b class="as-mtt-val' + (isCredit ? ' is-down' : '') + '">' + fmtMoney(row.totals[t], {frac:2}) + '</b></div>';
    }).join('');
    var monthLabel = row.month.slice(0, 4) + '年' + Number(row.month.slice(5, 7)) + '月';
    return '<div class="as-mtt-card">' +
      '<div class="as-mtt-card__head"><b class="as-mtt-card__month">' + monthLabel + '</b>' +
        '<span class="as-mtt-card__net' + (row.net < 0 ? ' is-down' : '') + '">净资产 <b>' + fmtMoney(row.net, {frac:2}) + '</b></span></div>' +
      '<div class="as-mtt-grid">' + cells + '</div></div>';
  }).join('') || '<div class="muted as-mtt-empty">暂无记录</div>';
}
function assetCssVar(name, fallback) {
  var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}
function drawCharts(report) {
  var brandColor = assetCssVar('--brand-strong', '#7C3AED');
  var okColor = assetCssVar('--ok', '#34b34a');
  var dangerColor = assetCssVar('--danger', '#cf1322');
  var avgColor = '#f97316';
  if (nwChart) nwChart.destroy();
  nwChart = new Chart(document.getElementById('netChart'), {
    type:'line',
    data:{ labels: report.months, datasets:[{
      label:'净资产', data: report.netWorthSeries, borderColor:brandColor,
      backgroundColor:'rgba(124,58,237,.18)', fill:true, tension:.32, pointRadius:2, pointHitRadius:12
    }] },
    // index 模式 + intersect:false：手机触摸无需精确命中 2px 数据点，按 x 位置出 tooltip（同基金收益曲线图）
    options:{ responsive:true, maintainAspectRatio:false, interaction:{ mode:'index', intersect:false }, plugins:{ legend:{ display:false } } }
  });
  var sourceSeries = (fullReport && fullReport.savingSeries) ? fullReport.savingSeries : report.savingSeries;
  var avg = avgNum(validChanges(sourceSeries, 6));
  var avgData = (report.savingSeries || []).map(function(v){
    return v != null && isFinite(v) && avg != null ? avg : null;
  });
  if (csChart) csChart.destroy();
  csChart = new Chart(document.getElementById('consumeChart'), {
    type:'bar',
    data:{ labels: report.months, datasets:[
      { label:'每月变化', data: report.savingSeries, maxBarThickness:38, borderRadius:6,
        backgroundColor: function(c){ return c.raw < 0 ? dangerColor : okColor; } },
      { type:'line', label:'近6个月平均', data:avgData, borderColor:avgColor, backgroundColor:avgColor,
        borderDash:[6,6], pointRadius:0, pointHoverRadius:0, pointHitRadius:12, fill:false, tension:0, order:1 }
    ] },
    options:{ responsive:true, maintainAspectRatio:false, interaction:{ mode:'index', intersect:false }, plugins:{ legend:{ display:false } } }
  });
}
function recordTypeOwnerHtml(type, owner) {
  var typeColor = TYPE_COLOR[type] || 'var(--muted)';
  return '<span class="as-rec-type-owner"><span class="as-rec-owner">' + esc(owner || '本人') + '</span>' +
    '<span class="as-rec-type-pill" style="background:' + typeColor + ';border-color:' + typeColor + ';">' + esc(TYPE_LABEL[type] || type || '') + '</span></span>';
}
function renderMonthTable(wlist, records) {
  var nameOf = {}, typeOf = {}, arcOf = {}, ownerOf = {}; wlist.forEach(function(w){ nameOf[w.id] = w.name; typeOf[w.id] = w.type; arcOf[w.id] = w.archived; ownerOf[w.id] = w.owner_name || ''; });
  var tb = document.getElementById('recTbody');
  // 排序：月度倒序，同月内按创建时间倒序（最新录入在最上）
  var sorted = records.slice().sort(function(a,b){
    if (a.month !== b.month) return b.month < a.month ? -1 : 1;
    return (b.created_at||'').localeCompare(a.created_at||'');
  });
  var recordsSummary = document.getElementById('asRecordsSummary');
  if (recordsSummary) recordsSummary.textContent = sorted.length ? (sorted.length + ' 笔') : '';
  tb.innerHTML = sorted.map(function(r){
    return '<tr><td data-label="月份">' + r.month + '</td>' +
      '<td data-label="所属">' + recordTypeOwnerHtml(typeOf[r.wallet_id], ownerOf[r.wallet_id]) + '</td>' +
      '<td data-label="钱包">' + esc(nameOf[r.wallet_id]||'') + (arcOf[r.wallet_id] ? ' <span class="muted" style="font-size:12px;">(封存)</span>' : '') + '</td>' +
      '<td data-label="金额">' + fmtMoney(r.balance, {frac:2}) + (r.principal||r.profit ? ' <span class="muted">(本金'+ fmtMoney(r.principal, {frac:2}) +'/收益'+ fmtMoney(r.profit, {frac:2}) +')</span>' : '') + '</td>' +
      '<td data-label="更新时间" class="muted">' + fmtDbTime(r.created_at) + '</td>' +
      '<td data-label="操作"><button class="btn sm gray" onclick="recEditRow(' + r.id + ')">修改</button> ' +
        '<button class="btn sm danger" onclick="recDelRow(' + r.id + ')">删除</button></td></tr>';
  }).join('') || '<tr><td colspan="6" class="muted cell-empty">暂无记录</td></tr>';
}

// 钱包归属与类型上下文：所属人深色加粗，类型灰色加粗；''=本人，所有动态文本先转义
function walletOwnerTypeHtml(w) {
  var owner = (w && w.owner_name) || '本人';
  var type = (w && TYPE_LABEL[w.type]) || (w && w.type) || '';
  return '<p class="as-rec-wallet-type"><b>' + esc(owner) + '</b>' +
    (type ? '<span class="as-rec-wallet-type__kind">（' + esc(type) + '）</span>' : '') + '</p>';
}
// 录入/修改某月记录。preset: 预填 { balance | total, profit }
// editId: 传入=修改该条记录(PUT)；不传=新增一条(POST, 弹窗内可直接选月, 保存后保留弹窗可连续录入)
function openRecModal(id, type, month, preset, editId) {
  var w = wallets.filter(function(x){return x.id===id;})[0];
  preset = preset || {};
  // 与全站日历选择器保持一致；资产记录按月保存
  var typeMeta = walletOwnerTypeHtml(w);
  var monthField = '<label for="fMonth">月份</label><input id="fMonth" type="month" value="' + month + '">';
  var fields = type === 'investment'
    ? '<label for="fTotal">当前总资产(元)</label><input id="fTotal" type="number" step="0.01" value="' + (preset.total != null ? preset.total : '') + '">' +
      '<label for="fProfit">持有收益(元)</label><input id="fProfit" type="number" step="0.01" value="' + (preset.profit != null ? preset.profit : '') + '">' +
      '<p class="muted" id="principalHint">本金将自动计算 = 总资产 − 收益</p>'
    : '<label for="fBalance">本月余额(元)</label><input id="fBalance" type="number" step="0.01" value="' + (preset.balance != null ? preset.balance : '') + '">';
  // 新增模式三按钮: 保存(提交并关闭) / 连续录入(提交后弹窗保留继续录下一条) / 取消;
  // 修改模式只需 保存 / 取消(修改单条不存在"连续录入"语义)
  var actions = editId
    ? '<div style="margin-top:12px;"><button class="btn" id="recConfirm">保存</button> <button class="btn gray" onclick="closeModal()">取消</button></div>'
    : '<div style="margin-top:12px;"><button class="btn" id="recConfirm">保存</button> <button class="btn gray" id="recContinue">连续录入</button> <button class="btn gray" onclick="closeModal()">取消</button></div>';
  openModal(editId ? '修改 · ' + w.name + ' (' + month + ')' : '录入 · ' + w.name,
    typeMeta + monthField + fields +
    '<p class="msg ok" id="recSavedHint" style="display:none;margin:8px 0 0;">已保存，可继续录入下一条</p>' +
    actions, null, true);
  if (type === 'investment') {
    var calc = function(){
      var t = parseFloat(document.getElementById('fTotal').value)||0;
      var p = parseFloat(document.getElementById('fProfit').value)||0;
      document.getElementById('principalHint').textContent = '本金（自动）= ' + Math.round((t-p)*100)/100 + ' 元';
    };
    document.getElementById('fTotal').addEventListener('input', calc);
    document.getElementById('fProfit').addEventListener('input', calc);
  }
  // 提交表单: 校验 + POST(新增)/PUT(修改); 成功返回 true, 失败弹窗提示并返回 false
  async function submitRec() {
    var mm = document.getElementById('fMonth').value;
    if (!mm) { alertModal('请选择月份', {ok:false}); return false; }
    var payload = { month: mm };
    if (type === 'investment') { payload.total = document.getElementById('fTotal').value; payload.profit = document.getElementById('fProfit').value; }
    else payload.balance = document.getElementById('fBalance').value;
    try {
      if (editId) {
        await api('/api/asset/records/' + editId, { method:'PUT', body: payload });
      } else {
        payload.wallet_id = id;
        await api('/api/asset/records', { method:'POST', body: payload });
      }
      return true;
    }
    catch(e){ alertModal(e.message, {ok:false}); return false; }
  }
  // 保存: 提交成功后关闭弹窗并刷新
  document.getElementById('recConfirm').addEventListener('click', async function(){
    if (await submitRec()) { closeModal(); await loadAll(); }
  });
  // 连续录入(仅新增模式): 提交成功后弹窗保留、月份不动, 清空金额并聚焦, 后台刷新数据
  var btnContinue = document.getElementById('recContinue');
  if (btnContinue) btnContinue.addEventListener('click', async function(){
    if (!(await submitRec())) return;
    var hint = document.getElementById('recSavedHint');
    if (hint) hint.style.display = '';
    if (type === 'investment') {
      document.getElementById('fTotal').value = '';
      document.getElementById('fProfit').value = '';
      document.getElementById('principalHint').textContent = '本金将自动计算 = 总资产 − 收益';
      document.getElementById('fTotal').focus();
    } else {
      document.getElementById('fBalance').value = '';
      document.getElementById('fBalance').focus();
    }
    await loadAll();
  });
}
// 查看某钱包在页面所选时间区间内的全部记录（同月可能多条；月份倒序、创建时间倒序）
window.wLogs = function(id){
  var w = wallets.filter(function(x){return x.id===id;})[0];
  if (!w) return;
  // 区间口径与 applyAssetFilter 一致：读取顶部 afStart/afEnd（YYYY-MM）
  var startEl = document.getElementById('afStart');
  var endEl = document.getElementById('afEnd');
  var s = startEl ? startEl.value.slice(0, 7) : '';
  var e = endEl ? endEl.value.slice(0, 7) : '';
  var inRange = function(m){ if (s && m < s) return false; if (e && m > e) return false; return true; };
  var recs = (fullRecords||[]).filter(function(r){ return r.wallet_id===id && inRange(r.month); })
    .slice().sort(function(a,b){
      if (a.month !== b.month) return b.month < a.month ? -1 : 1;
      return (b.created_at||'').localeCompare(a.created_at||'');
    });
  var rows = recs.map(function(r){
    return '<tr><td data-label="月份">' + r.month + '</td>' +
      '<td data-label="金额">' + fmtMoney(r.balance, {frac:2}) + (r.principal||r.profit ? ' <span class="muted">(本金'+ fmtMoney(r.principal, {frac:2}) +'/收益'+ fmtMoney(r.profit, {frac:2}) +')</span>' : '') + '</td>' +
      '<td data-label="更新时间" class="muted">' + fmtDbTime(r.created_at) + '</td></tr>';
  }).join('') || '<tr><td colspan="3" class="muted">该区间暂无记录</td></tr>';
  var rangeTag = (s || e) ? '（' + (s || '更早') + ' ~ ' + (e || '至今') + '）' : '';
  openModal('记录 · ' + w.name + rangeTag,
    walletOwnerTypeHtml(w) +
    '<table><thead><tr><th>月份</th><th>金额</th><th>更新时间</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<div class="asset-record-admin"><button class="btn sm gray" onclick="closeModal();wShare(' + id + ')">录入链接</button>' +
    '<button class="btn sm gray" onclick="closeModal();toggleWalletArchived(' + id + ',' + (w.archived ? 1 : 0) + ')">' + (w.archived ? '解封' : '封存') + '</button>' +
    '<button class="btn sm danger" onclick="closeModal();wDel(' + id + ')">删除钱包</button>' +
    '<button class="btn sm gray" onclick="closeModal()">关闭</button></div>');
};
// 录入（新增一条）：弹窗内月份默认当月、可改选任意月，支持连续录入
window.wRec = function(id, type){ openRecModal(id, type, curMonth(), null); };
// 修改某条已有月度记录（按 id, 可改月份）
window.recEditRow = function(recId){
  var rec = fullRecords.filter(function(r){ return r.id===recId; })[0];
  if (!rec) return;
  var w = wallets.filter(function(x){return x.id===rec.wallet_id;})[0];
  if (!w) return;
  var preset = { balance: rec.balance, total: rec.balance, profit: rec.profit };
  openRecModal(rec.wallet_id, w.type, rec.month, preset, recId);
};
// 删除某条月度记录（确认弹窗展示该条内容：月份/所属人/类型/钱包/金额）
window.recDelRow = async function(id){
  var rec = fullRecords.filter(function(r){ return r.id===id; })[0];
  var w = rec ? wallets.filter(function(x){return x.id===rec.wallet_id;})[0] : null;
  var info = rec
    ? rec.month + ' · ' + (w ? (w.owner_name || '本人') + ' · ' + (TYPE_LABEL[w.type]||w.type) + ' · ' + w.name : '未知钱包') +
      ' · 金额 ' + fmtMoney(rec.balance, {frac:2}) +
      (rec.principal||rec.profit ? '（本金' + fmtMoney(rec.principal, {frac:2}) + '/收益' + fmtMoney(rec.profit, {frac:2}) + '）' : '')
    : '';
  confirmModal('删除月度记录', '确定删除这条记录吗？' + (info ? '\\n' + info : ''), async function(){
    try { await api('/api/asset/records/' + id, { method:'DELETE' }); await loadAll(); } catch(e){ alertModal(e.message, {ok:false}); }
  });
};
window.wEdit = function(id){
  var w = wallets.filter(function(x){return x.id===id;})[0];
  var opts = Object.keys(TYPE_LABEL).map(function(k){ return '<option value="'+k+'"'+(k===w.type?' selected':'')+'>'+TYPE_LABEL[k]+'</option>'; }).join('');
  openModal('编辑钱包',
    '<label for="eType">类型</label><select id="eType">' + opts + '</select>' +
    '<label for="eName">名称</label><input id="eName" value="' + esc(w.name) + '">' +
    '<label for="eOwner">所属人（谁的钱包）</label><select id="eOwner">' + ownerOptionsHtml(w.owner_name || '') + '</select>' +
    '<input id="eOwnerNew" placeholder="输入人员名字" maxlength="30" style="display:none;">' +
    (w.archived ? '<p class="muted" style="margin-top:8px;">该钱包已封存（不进入统计与月报，仍可录入）；如需解封，请点「记录」按钮。</p>' : '') +
    '<div style="margin-top:12px;"><button class="btn" id="eConfirm">保存</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  bindOwnerSwitch('eOwner', 'eOwnerNew');
  document.getElementById('eConfirm').addEventListener('click', async function(){
    var owner = resolveOwnerInput('eOwner', 'eOwnerNew');
    if (owner === null) return;
    try { await api('/api/asset/wallets/' + id, { method:'PUT', body:{ type: document.getElementById('eType').value, name: document.getElementById('eName').value, owner_name: owner } }); closeModal(); await loadAll(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
};
// 封存/解封钱包：翻转 archived，类型/名称原样回传（PUT 要求完整字段）
window.toggleWalletArchived = function(id, archived){
  var w = wallets.filter(function(x){return x.id===id;})[0];
  if (!w) return;
  var next = archived ? 0 : 1;
  confirmModal(next ? '封存钱包' : '解封钱包',
    next ? '封存后该钱包不进入资产统计与月报，历史和新录入的明细仍保留可见。确认封存？'
         : '解封后该钱包恢复进入资产统计与月报。确认解封？',
    async function(){
      try { await api('/api/asset/wallets/' + id, { method:'PUT', body:{ type: w.type, name: w.name, archived: !!next } }); await loadAll(); }
      catch(e){ alertModal(e.message, {ok:false}); }
    });
};
window.wDel = async function(id){
  confirmModal('删除钱包', '删除该钱包?', async function(){
    try { await api('/api/asset/wallets/' + id, { method:'DELETE' }); await loadAll(); } catch(e){ alertModal(e.message, {ok:false}); }
  });
};
window.wShare = async function(id, reset){
  async function openShare(doReset) {
    var d = await api('/api/asset/wallets/' + id + '/share-link' + (doReset ? '?reset=1' : ''));
    openModal('免密录入链接',
      '<p class="muted">此链接长期有效，打开无需登录即可录入该钱包当月金额。</p>' +
      '<input id="aShareUrl" value="' + esc(d.link) + '" readonly style="margin-bottom:8px;">' +
      '<button class="btn" onclick="aCopy()">复制链接</button> ' +
      '<button class="btn gray" onclick="wShare(' + id + ', true)">重置链接</button>' +
      (doReset ? '<p class="msg ok" style="margin-top:8px;">链接已重置，旧链接已失效</p>' : ''));
  }
  if (reset) return confirmModal('重置链接', '重置后，旧链接将立即失效，已分享出去的旧链接将无法再使用。确认重置？', function(){ return openShare(true); });
  try { await openShare(false); } catch(e){ alertModal(e.message, {ok:false}); }
};
window.aCopy = function(){ var el=document.getElementById('aShareUrl'); el.select(); try{document.execCommand('copy');alertModal('已复制');}catch(e){alertModal('请手动复制', {ok:false});} };

// 所属人下拉选项：本人('') + 已有人名 + 「＋新建人员…」；selected 为当前值（新建传 ''）
function ownerOptionsHtml(selected) {
  var names = [];
  wallets.forEach(function(w){
    var n = w.owner_name || '';
    if (n && names.indexOf(n) < 0) names.push(n);
  });
  names.sort(function(a,b){ return a.localeCompare(b, 'zh'); });
  return '<option value=""' + (!selected ? ' selected' : '') + '>本人</option>' +
    names.map(function(n){ return '<option value="' + esc(n) + '"' + (n === selected ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') +
    '<option value="__new">＋新建人员…</option>';
}
// 选「＋新建人员…」时显出输入框
function bindOwnerSwitch(selId, inputId) {
  var sel = document.getElementById(selId), inp = document.getElementById(inputId);
  if (!sel || !inp) return;
  sel.addEventListener('change', function(){ inp.style.display = sel.value === '__new' ? 'block' : 'none'; });
}
// 取最终 owner_name：选已有人员返回其值；选新加时取输入框文本（trim ≤30），空输入提示并返回 null 中止提交
function resolveOwnerInput(selId, inputId) {
  var sel = document.getElementById(selId);
  if (sel.value !== '__new') return sel.value;
  var v = (document.getElementById(inputId).value || '').trim().slice(0, 30);
  if (!v) { alertModal('请输入人员名字', {ok:false}); return null; }
  return v;
}
// 人员管理：改名（整组批量更新）或转移给本人/其他人员后删除该人员；钱包与记录不动
function ownerManage(name) {
  var count = wallets.filter(function(w){ return (w.owner_name || '') === name; }).length;
  var others = [];
  wallets.forEach(function(w){
    var n = w.owner_name || '';
    if (n && n !== name && others.indexOf(n) < 0) others.push(n);
  });
  others.sort(function(a,b){ return a.localeCompare(b, 'zh'); });
  var targetOpts = '<option value="">本人</option>' +
    others.map(function(n){ return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join('');
  openModal('管理人员 · ' + esc(name),
    '<p class="muted" style="margin-bottom:10px;">名下 ' + count + ' 个钱包；改名或转移不会影响余额与月度记录。</p>' +
    '<label for="oRename">重命名为</label><input id="oRename" maxlength="30" value="' + esc(name) + '">' +
    '<div style="margin-top:10px;"><button class="btn" id="oRenameSave">保存改名</button></div>' +
    '<div style="border-top:1px solid var(--border);margin:16px 0;"></div>' +
    '<label for="oTransferTo">转移给</label><select id="oTransferTo">' + targetOpts + '</select>' +
    '<p class="asset-small muted" style="margin:8px 0 0;">转移后原人员从分组和下拉中消失；若新名称已有钱包，将合并为同一组。</p>' +
    '<div style="margin-top:12px;"><button class="btn danger" id="oTransfer">转移并删除该人员</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  async function submit(to, emptyMsg) {
    var target = (to || '').trim();
    if (emptyMsg && !target) { alertModal(emptyMsg, {ok:false}); return; }
    try {
      await api('/api/asset/owners', { method:'PUT', body:{ from: name, to: target } });
      closeModal(); await loadAll();
    } catch(e) { alertModal(e.message, {ok:false}); }
  }
  document.getElementById('oRenameSave').addEventListener('click', function(){
    submit(document.getElementById('oRename').value, '请输入新的人员名字');
  });
  document.getElementById('oTransfer').addEventListener('click', function(){
    submit(document.getElementById('oTransferTo').value, '');
  });
}
function openWalletForm(){
  var opts = Object.keys(TYPE_LABEL).map(function(k){ return '<option value="'+k+'">'+TYPE_LABEL[k]+'</option>'; }).join('');
  openModal('新建钱包',
    '<label for="nType">类型</label><select id="nType">' + opts + '</select>' +
    '<label for="nName">钱包名称（如：招商银行储蓄卡）</label><input id="nName">' +
    '<label for="nOwner">所属人（谁的钱包）</label><select id="nOwner">' + ownerOptionsHtml('') + '</select>' +
    '<input id="nOwnerNew" placeholder="输入人员名字" maxlength="30" style="display:none;">' +
    '<div style="margin-top:12px;"><button class="btn" id="nConfirm">创建</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  bindOwnerSwitch('nOwner', 'nOwnerNew');
  document.getElementById('nConfirm').addEventListener('click', async function(){
    var owner = resolveOwnerInput('nOwner', 'nOwnerNew');
    if (owner === null) return;
    try { await api('/api/asset/wallets', { method:'POST', body:{ type: document.getElementById('nType').value, name: document.getElementById('nName').value, owner_name: owner } }); closeModal(); await loadAll(); }
    catch(e){ alertModal(e.message, {ok:false}); }
  });
}
document.getElementById('walletAdd').addEventListener('click', openWalletForm);
// 钱包卡金额点击切换单位（事件委托，renderWallets 重建节点后仍生效）；三点按钮在独立 ops 区不会误触
var walletCardListEl = document.getElementById('walletCardList');
if (walletCardListEl) walletCardListEl.addEventListener('click', function (e) {
  var t = e.target;
  if (!t || !t.closest) return;
  // 所属人组头「管理」：打开改名/转移弹窗，不触发金额单位切换
  var manageBtn = t.closest('[data-owner-manage]');
  if (manageBtn) { ownerManage(manageBtn.getAttribute('data-owner-manage')); return; }
  // 脱敏金额（合计净资产）交给 MoneyMask 控制显隐，不触发智能/精确单位切换
  if (t.closest('.js-money-mask')) return;
  if (t.closest('.as-wallet-money, .as-wallet-delta')) window.toggleWalletUnit();
});
var walletFormulaHelp = document.getElementById('walletFormulaHelp');
if (walletFormulaHelp) walletFormulaHelp.addEventListener('click', function(){
  var formula = document.getElementById('walletFormula');
  openModal('合计方式', '<div class="asset-notice">' + (formula ? formula.innerHTML : '普通钱包与投资钱包 − 信用支付负债 = 本月家庭净资产。') + '</div>' +
    '<p class="asset-small" style="margin:12px 0 0;">投资钱包保留本金和持有收益；信用支付按负债扣减；封存钱包不计入统计。</p>');
});
var assetOnboardingBtn = document.getElementById('assetOnboardingBtn');
if (assetOnboardingBtn) assetOnboardingBtn.addEventListener('click', function(){
  if (assetOnboardingBtn.getAttribute('data-mode') === 'record') {
    var first = wallets.filter(function(w){ return !w.archived; })[0];
    if (first) { openRecModal(first.id, first.type, curMonth(), null); return; }
  }
  openWalletForm();
});
function openGoalModal() {
  var edit = document.getElementById('goalEdit');
  var goalYear = edit ? edit.dataset.year : '';
  openModal('设置' + (goalYear ? goalYear + '年' : '当年') + '目标净资产',
    '<label for="goalModalInput">' + (goalYear ? goalYear + '年' : '当年') + '目标净资产(元)</label><input id="goalModalInput" type="number" step="0.01" value="' + (edit && edit.dataset.target ? edit.dataset.target : '') + '">' +
    '<div style="margin-top:12px;"><button class="btn" id="goalModalSave">保存</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  document.getElementById('goalModalSave').addEventListener('click', async function(){
    try {
      await api('/api/asset/goal', { method:'PUT', body:{ target_amount: document.getElementById('goalModalInput').value } });
      closeModal(); await loadAll(); alertModal('目标已保存');
    } catch(e){ alertModal(e.message, {ok:false}); }
  });
}
var goalEditBtn = document.getElementById('goalEditBtn');
if (goalEditBtn) goalEditBtn.addEventListener('click', openGoalModal);

// 时间筛选（按月，默认最近 12 个月）
function initAssetFilter() {
  var sel = document.getElementById('afPreset');
  var pills = document.getElementById('afRangePills');
  var customBtn = document.getElementById('afCustomBtn');
  var customBox = document.getElementById('afCustomMonths');
  restoreSelectPref(sel, 'assetRangePreset');
  function syncPills(customActive){
    if (!pills) return;
    Array.prototype.forEach.call(pills.querySelectorAll('button[data-val]'), function(b){
      b.classList.toggle('active', customActive !== true && b.dataset.val === sel.value);
    });
  }
  function fillPreset(){
    var r = assetDateRange(sel.value);
    document.getElementById('afStart').value = r[0];
    document.getElementById('afEnd').value = r[1];
  }
  function applyPreset(){
    fillPreset();
    applyAssetFilter();
  }
  if (pills) {
    syncPills();
    pills.addEventListener('click', function(e){
      var b = e.target.closest('button[data-val]');
      if (!b) return;
      sel.value = b.dataset.val;
      if (customBox) customBox.classList.remove('is-open');
      if (customBtn) customBtn.classList.remove('active');
      syncPills();
      saveSelectPref(sel, 'assetRangePreset');
      applyPreset();
    });
  }
  if (customBtn && customBox) {
    customBtn.addEventListener('click', function(){
      var show = !customBox.classList.contains('is-open');
      customBox.classList.toggle('is-open', show);
      customBtn.classList.toggle('active', show);
      syncPills(show);
    });
  }
  sel.addEventListener('change', function(){ syncPills(); saveSelectPref(sel, 'assetRangePreset'); applyPreset(); });
  document.getElementById('afStart').addEventListener('change', function(){ syncPills(true); applyAssetFilter(); });
  document.getElementById('afEnd').addEventListener('change', function(){ syncPills(true); applyAssetFilter(); });
  applyPreset();
}
// 推送配置（资产月报）
var aPushDayPick = null, aPushHourPick = null, aPushChannelPick = null;
async function loadPush() {
  var chs = await api('/api/notify/channels');
  var items = chs.channels.map(function(c){ return { value: c.id, label: c.name + ' [' + chTypeLabel(c.type) + ']' }; });
  var d = await api('/api/push/asset');
  aPushChannelPick = initListPick(document.getElementById('pushCh'), items, d.config.channel_ids || []);
  document.getElementById('pushFmt').value = d.config.format || 'text';
  aPushDayPick = initMultiPick(document.getElementById('pushDay'), 1, 28, d.config.days || [15], function(n){ return n + '号'; });
  aPushHourPick = initMultiPick(document.getElementById('pushHour'), 0, 23, d.config.hours || [9], function(n){ return n + '点'; });
  document.getElementById('pushEn').checked = !!d.config.enabled;
  setPushSummary(!!d.config.enabled);

}
document.getElementById('pushSave').addEventListener('click', async function(){
  if (!requirePushChannels(aPushChannelPick)) return;
  try {
    await api('/api/push/asset', { method:'PUT', body:{
      channel_ids: aPushChannelPick ? aPushChannelPick.getValues() : [],
      format: document.getElementById('pushFmt').value,
      days: aPushDayPick ? aPushDayPick.getString() : '15',
      hours: aPushHourPick ? aPushHourPick.getString() : '9',
      enabled: document.getElementById('pushEn').checked
    }});
    setPushSummary(document.getElementById('pushEn').checked);
    alertModal('推送配置已保存');
  } catch(e){ alertModal(e.message, {ok:false}); }
});
var aPushSend = document.getElementById('pushSend');
if (aPushSend) aPushSend.addEventListener('click', async function(){
  if (!requirePushChannels(aPushChannelPick)) return;
  var btn = this; btn.disabled = true; btn.textContent = '推送中...';
  try { setLoadingProgress(90); var r = await api('/api/push/asset/send', { method:'POST', loadingText: '正在发送资产月报…' }); alertModal(r.message || '已推送'); }
  catch(e){ alertModal(e.message, { ok:false }); }
  finally { btn.disabled = false; btn.textContent = '立即推送'; }
});

// ============ 月度复盘（Markdown 手动记录，不参与统计） ============
var aaMde = null, aaMonth = '', aaDirty = false, aaMaxMb = 5;
api('/api/public/attach-max-mb').then(function(d){ if (d && d.max_mb) aaMaxMb = d.max_mb; }).catch(function(){});
function aaDefaultMonth(){ return (fullReport && fullReport.latestMonth) || curMonth(); }
// 填写弹窗：月份在上、Markdown 编辑器在下；同月再次保存覆盖
window.openAnalysisEditor = function(month){
  aaMonth = month || aaDefaultMonth();
  aaDirty = false;
  openModal('写月度复盘',
    '<div class="row"><div><label for="aaMonth">月份</label><input id="aaMonth" type="month"></div></div>' +
    '<textarea id="aaContent"></textarea>' +
    '<div style="margin-top:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
      '<button class="btn sm gray" id="aaHistory" type="button">' + ICONS.history + '查看历史记录</button>' +
      '<span><button class="btn gray" id="aaCancel" type="button">取消</button> <button class="btn" id="aaSave" type="button">保存</button></span>' +
    '</div>', null, true);
  var monEl = document.getElementById('aaMonth');
  var ta = document.getElementById('aaContent');
  monEl.value = aaMonth;
  aaMde = mountMarkdownEditor(ta, {
    maxMb: aaMaxMb,
    upload: async function(file){
      var fd = new FormData();
      fd.append('file', file);
      fd.append('ref', 'asset_analysis');
      // 裸 fetch（不经 api() 的 JSON 编码）；个人数据不带 X-Data-As
      var res = await fetch('/api/files/upload', { method:'POST', body:fd, credentials:'same-origin' });
      var d = await res.json().catch(function(){ return {}; });
      if (!res.ok || !d.success) throw new Error(d.message || '上传失败');
      return d.attachment;
    }
  });
  ta.addEventListener('input', function(){ aaDirty = true; });
  aaLoadMonth(aaMonth);
  monEl.addEventListener('change', function(){
    if (monEl.value === aaMonth || !/^[0-9]{4}-[0-9]{2}$/.test(monEl.value)) { monEl.value = aaMonth; return; }
    if (aaDirty) {
      // 先回退 select 显示：取消即保持当前月份；确认后在回调里切到目标月份
      var targetMonth = monEl.value;
      monEl.value = aaMonth;
      confirmModal('切换月份', '当前月份的修改尚未保存，切换将丢失内容。确定切换？', function(){
        monEl.value = targetMonth;
        aaMonth = targetMonth;
        aaLoadMonth(targetMonth);
      });
      return;
    }
    aaMonth = monEl.value;
    aaLoadMonth(aaMonth);
  });
  document.getElementById('aaHistory').addEventListener('click', function(){ openAnalysisHistory(); });
  document.getElementById('aaCancel').addEventListener('click', closeModal);
  document.getElementById('aaSave').addEventListener('click', async function(){
    var btn = this, content = aaMde.getValue().trim();
    if (!content) { alertModal('请填写分析内容', { ok:false }); return; }
    btn.disabled = true;
    try {
      await api('/api/asset/analyses/' + aaMonth, { method:'PUT', body:{ content } });
      aaDirty = false;
      closeModal();
      alertModal('分析已保存');
    } catch(e){ alertModal(e.message, { ok:false }); }
    finally { btn.disabled = false; }
  });
};
// 载入某月已存内容到当前编辑器（空月清空）；写值后手动触发 input 刷新预览，再复位脏标记
async function aaLoadMonth(month){
  try {
    var d = await api('/api/asset/analyses/' + month);
    var ta = document.getElementById('aaContent');
    if (!ta) return;
    ta.value = d.analysis ? d.analysis.content : '';
    ta.dispatchEvent(new Event('input'));
    aaDirty = false;
  } catch(e){ alertModal(e.message, { ok:false }); }
}
// 历史记录卡片墙：年份筛选（默认本年），整表拉取后本地按年过滤；每月一张固定宽高卡片，Markdown 截断渐隐
var _aaRowsCache = null, _aaYear = '';
window.openAnalysisHistory = async function(){
  var d = await api('/api/asset/analyses');
  _aaRowsCache = d.analyses || [];
  if (!_aaYear) _aaYear = curMonth().slice(0, 4);
  renderAaHistory();
};
function renderAaHistory() {
  var all = _aaRowsCache || [];
  // 年份选项：数据中出现过的年份 ∪ 本年，降序；另加「全部」
  var years = {};
  all.forEach(function(r){ years[r.month.slice(0, 4)] = 1; });
  years[curMonth().slice(0, 4)] = 1;
  var yearList = Object.keys(years).sort().reverse();
  // 'all' 为合法值不能重置；仅具体年份已无数据时回退到最新年
  if (_aaYear !== 'all' && yearList.indexOf(_aaYear) < 0) _aaYear = yearList[0];
  var yearOpts = '<option value="all">全部</option>' +
    yearList.map(function(y){ return '<option value="' + y + '"' + (y === _aaYear ? ' selected' : '') + '>' + y + ' 年</option>'; }).join('');
  var rows = _aaYear === 'all' ? all : all.filter(function(r){ return r.month.slice(0, 4) === _aaYear; });
  var html =
    '<div style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
      '<button class="btn sm" id="aaWrite" type="button">' + ic('edit') + '写本月复盘</button>' +
      // 年份下拉必须用普通 select（class 带 btn 会被全站日期选择器接管，'all' 值被重置成当年）
      '<label style="font-size:13px;color:var(--muted);">年份 <select id="aaYear" style="padding:5px 8px;border:1px solid var(--border-strong);border-radius:7px;background:var(--surface);color:var(--text);font-family:inherit;">' + yearOpts + '</select></label>' +
    '</div>';
  if (!rows.length) {
    html += '<p class="muted" style="text-align:center;padding:36px 0;">' + (_aaYear === 'all' ? '还没有月度复盘记录' : _aaYear + ' 年还没有月度复盘记录') + '</p>';
  } else {
    html += '<div class="aa-wall">' + rows.map(function(r){
      return '<div class="aa-card" data-month="' + r.month + '" role="button" tabindex="0">' +
        '<div class="aa-card-h"><b>' + r.month + '</b><span class="muted" style="font-size:11px;">' + fmtDbTime(r.updated_at) + '</span></div>' +
        '<div class="aa-card-b md-body">' + renderMarkdown(r.content) + '</div>' +
      '</div>';
    }).join('') + '</div>';
  }
  // 大弹窗：PC 上卡片墙横排多列（aa-wall auto-fill 200px），手机仍单列
  openModal('月度复盘 · 历史记录', html, 'modal-mask--lg');
  Array.prototype.forEach.call(document.querySelectorAll('.aa-card-b'), function(b){ mdTaskToBoxes(b); });
  var writeBtn = document.getElementById('aaWrite');
  if (writeBtn) writeBtn.addEventListener('click', function(){ openAnalysisEditor(); });
  document.getElementById('aaYear').addEventListener('change', function(){
    _aaYear = this.value;
    renderAaHistory();
  });
  Array.prototype.forEach.call(document.querySelectorAll('.aa-card'), function(c){
    function open(){ openAnalysisDetail(c.getAttribute('data-month'), rows); }
    c.addEventListener('click', open);
    c.addEventListener('keydown', function(e){ if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
}
// 删除分析的二次确认：独立遮罩弹层（不用 confirmModal——它复用 #modalMask 且确认时先关弹窗，
// 会把背后的历史墙一起关掉）；视觉与 confirmModal 一致，确认后就地刷新当前年份的卡片墙
function aaConfirmDelete(month){
  var mask = document.createElement('div');
  mask.className = 'modal-mask show';
  mask.setAttribute('role', 'dialog');
  mask.setAttribute('aria-modal', 'true');
  mask.setAttribute('aria-label', '删除月度复盘');
  mask.innerHTML = '<div class="modal-box">' +
    '<div class="modal-head"><span>删除月度复盘</span><button type="button" class="aa-del-x" style="cursor:pointer;color:var(--muted);font-size:22px;line-height:1;padding:0;border:0;background:transparent;">&times;</button></div>' +
    '<div class="modal-body">' +
      '<p style="line-height:1.6;word-break:break-all;white-space:pre-line;">确定删除 ' + esc(month) + ' 的月度复盘吗？删除后不可恢复。</p>' +
      '<div style="text-align:right;margin-top:18px;"><button type="button" class="btn gray aa-del-cancel">取消</button> <button type="button" class="btn danger aa-del-ok">确认</button></div>' +
    '</div></div>';
  function close(){ mask.remove(); unlockBodyScroll(); }
  document.body.appendChild(mask);
  lockBodyScroll();
  // 破坏性操作：打开焦点落「取消」安全项，避免误触确认
  try { mask.querySelector('.aa-del-cancel').focus({ preventScroll: true }); } catch (e) { mask.querySelector('.aa-del-cancel').focus(); }
  mask.querySelector('.aa-del-x').addEventListener('click', close);
  mask.querySelector('.aa-del-cancel').addEventListener('click', close);
  mask.addEventListener('click', function(e){ if (e.target === mask) close(); });
  mask.querySelector('.aa-del-ok').addEventListener('click', async function(){
    var btn = this; btn.disabled = true;
    try {
      await api('/api/asset/analyses/' + month, { method:'DELETE' });
      // 更新缓存后关闭确认层，就地重渲染历史墙（保持当前年份）
      _aaRowsCache = (_aaRowsCache || []).filter(function(r){ return r.month !== month; });
      close();
      renderAaHistory();
    } catch(e) { btn.disabled = false; alertModal(e.message, { ok:false }); }
  });
}
// 卡片详情：只读全屏查看器，可跳编辑或删除
function openAnalysisDetail(month, rows){
  var row = rows.filter(function(r){ return r.month === month; })[0];
  if (!row) return;
  var mask = openMarkdownViewer(month + ' 月度复盘', row.content, {
    actionsHtml: '<button class="btn sm gray" id="aaVEdit" type="button">编辑此月</button>' +
                 '<button class="btn sm danger" id="aaVDel" type="button">删除</button>'
  });
  mask.querySelector('#aaVEdit').addEventListener('click', function(){
    mask.closeViewer();
    openAnalysisEditor(month);
  });
  mask.querySelector('#aaVDel').addEventListener('click', function(){
    // 先关只读查看器，再弹独立删除确认层（历史墙保留在背后，确认后就地刷新）
    mask.closeViewer();
    aaConfirmDelete(month);
  });
}
var aaEntry = document.getElementById('aaEntry');
if (aaEntry) aaEntry.addEventListener('click', function(){ openAnalysisEditor(); });
// 智能分析摘要化：结论复制进弹窗；基准指标收进 hidden 模板（id 保留，setTrendNum 照常更新），点击克隆去 id 后进弹窗
var aaMore = document.getElementById('aaMore');
if (aaMore) aaMore.addEventListener('click', function(){
  var tpl = document.getElementById('aiMore');
  if (!tpl) return;
  var clone = tpl.cloneNode(true);
  clone.removeAttribute('hidden');
  Array.prototype.forEach.call(clone.querySelectorAll('[id]'), function(el){ el.removeAttribute('id'); });
  var note = document.getElementById('aiNote');
  var noteClone = note ? note.cloneNode(true) : null;
  var noteHtml = '';
  if (noteClone) {
    noteClone.removeAttribute('id');
    noteClone.classList.add('jn-note');
    noteHtml = noteClone.outerHTML;
  }
  openModal('资产智能分析', noteHtml + clone.innerHTML, 'modal-mask--lg', false, ICONS.lightbulb);
  enhanceInsightNumbers(document.getElementById('modalBody'));
});

// 低频表 Tab：月度各类型合计 / 月度记录 两个 pane 显隐互换（纯前端，表格渲染与 id 不变）
Array.prototype.forEach.call(document.querySelectorAll('.as-tabs button'), function(btn){
  btn.addEventListener('click', function(){
    Array.prototype.forEach.call(document.querySelectorAll('.as-tabs button'), function(b){
      b.classList.toggle('is-on', b === btn);
    });
    var pane = btn.dataset.pane;
    document.getElementById('paneMtt').classList.toggle('is-on', pane === 'mtt');
    document.getElementById('paneRec').classList.toggle('is-on', pane === 'rec');
  });
});

(async function(){
  try {
    await loadAll(); initAssetFilter(); await loadPush();
    // 小组件「新建钱包」深链：?add=1 自动弹新建钱包表单（参数消费后清除，刷新页面不重复弹）
    if (new URLSearchParams(location.search).get('add') === '1') {
      history.replaceState(null, '', location.pathname);
      openWalletForm();
    }
  }
  catch(e){ if (String(e.message).indexOf('登录')>=0) navTo('/login'); else alertModal(e.message, {ok:false}); }
})();
`;

// 资产免密录入公开页 JS
const PUBLIC_ASSET_JS = `
var token = location.pathname.split('/').filter(Boolean).pop();
var msg = document.getElementById('msg');
var TYPE_LABEL = { bank:'银行卡', alipay:'支付宝', wechat:'微信', investment:'投资', credit:'信用支付', cash:'现金' };
var wType = '';
var walletChartInst = null;

function drawWalletChart(series, year) {
  var box = document.getElementById('chartBox');
  if (!series || !series.length) { box.style.display = 'none'; return; }
  document.getElementById('chartYear').textContent = year;
  box.style.display = 'block';
  var labels = series.map(function(s){ return s.month.slice(5) + '月'; });
  var data = series.map(function(s){ return s.balance; });
  if (walletChartInst) walletChartInst.destroy();
  walletChartInst = new Chart(document.getElementById('walletChart'), {
    type:'line',
    data:{ labels: labels, datasets:[{ label:'余额(元)', data: data, borderColor:'#4a6cf7', backgroundColor:'rgba(74,108,247,.12)', fill:true, tension:.3 }] },
    options:{ plugins:{ legend:{ display:false } }, scales:{ y:{ title:{ display:true, text:'余额(元)' } } } }
  });
}

async function loadInfo() {
  try {
    var d = await api('/api/public/asset/' + token);
    wType = d.wallet.type;
    document.getElementById('walletName').textContent = d.wallet.name;
    document.getElementById('walletOwnerName').textContent = d.wallet.owner_name || '本人';
    document.getElementById('walletTypeName').textContent = '（' + (TYPE_LABEL[d.wallet.type] || d.wallet.type) + '）';
    document.getElementById('monthLabel').textContent = d.month + ' 月';
    // 封存提示：录入成功后 loadInfo 会重跑，用固定 id 防止重复插入
    var arcBox = document.getElementById('content');
    var oldTip = document.getElementById('arcTip');
    if (d.wallet.archived && !oldTip) {
      var tip = document.createElement('p');
      tip.id = 'arcTip';
      tip.className = 'muted';
      tip.style.cssText = 'font-size:12px;text-align:center;margin:0 0 10px;';
      tip.textContent = '该钱包已封存，新记录仍可保存，但不再计入资产统计。';
      arcBox.insertBefore(tip, arcBox.firstChild);
    } else if (!d.wallet.archived && oldTip) oldTip.remove();
    var box = document.getElementById('fields');
    if (wType === 'investment') {
      box.innerHTML = '<label for="fTotal">当前总资产(元)</label><input id="fTotal" type="number" step="0.01">' +
        '<label for="fProfit">持有收益(元)</label><input id="fProfit" type="number" step="0.01">' +
        '<p class="muted" id="pHint">本金将自动计算 = 总资产 − 收益</p>';
    } else {
      box.innerHTML = '<label for="fBalance">本月余额(元)</label><input id="fBalance" type="number" step="0.01">';
    }
    document.getElementById('content').style.display = 'block';
    drawWalletChart(d.series, d.year);
  } catch(e) {
    document.getElementById('content').innerHTML = '<p class="msg err" style="display:block;">' + esc(e.message) + '</p>';
  }
}
document.getElementById('aForm').addEventListener('submit', async function(e){
  e.preventDefault();
  var payload = {};
  if (wType === 'investment') { payload.total = document.getElementById('fTotal').value; payload.profit = document.getElementById('fProfit').value; }
  else payload.balance = document.getElementById('fBalance').value;
  try {
    await api('/api/public/asset/' + token, { method:'POST', body: payload });
    showMsg(msg, '本月记录已保存！可继续录入下一条', true);
    document.getElementById('aForm').reset();
    await loadInfo();  // 刷新当年曲线
  }
  catch(err){ showMsg(msg, err.message, false); }
});
loadInfo();
bindQuickLogin('asset');
`;

// ============ 待办树渲染核心（三页共用，内联注入） ============
// 提供 buildTree(rows)->trees、renderTree(container, trees, opts) 纯 DOM 构建。
// opts 回调决定各页能力：{ today, hideDone, onToggle, onEdit, onDel, onAddChildSubmit, onShare, readOnly }
// onAddChildSubmit(node, payload) → Promise: 由业务侧封装 api + reload; 卡片/树/详情页共用同一 submitFn 通道
// 用 createElement + addEventListener，规避模板串内引号转义。
const TODO_TREE_CORE = `
// 手机完整树操作菜单(⋯): 把行内已有操作钮(不含拖拽/⋯自身)列成弹层, 点击代理到原按钮,
// 复用各页面既有的 handler/二次确认, 无需重绑。桌面 CSS 隐藏 ⋯, 菜单不会被触发。
var _todoOpMenuRow = null;
var _todoOpMenuEl = null;
function _todoOpDocClose(e){
  if (_todoOpMenuRow && !(e.target.closest && (e.target.closest('.todo-op-menu') || e.target.closest('.todo-more')))) todoCloseOpMenu();
}
function _todoOpKeyClose(e){ if (e.key === 'Escape') todoCloseOpMenu(); }
function todoCloseOpMenu(){
  if (!_todoOpMenuRow) return;
  if (_todoOpMenuEl) _todoOpMenuEl.remove();
  _todoOpMenuEl = null;
  _todoOpMenuRow.classList.remove('op-menu-open');
  _todoOpMenuRow = null;
  document.body.classList.remove('todo-opmenu');
  document.removeEventListener('click', _todoOpDocClose, true);
  document.removeEventListener('keydown', _todoOpKeyClose, true);
  window.removeEventListener('scroll', todoCloseOpMenu, true);
  window.removeEventListener('resize', todoCloseOpMenu);
}
function todoOpMenuToggle(row, opsEl){
  if (_todoOpMenuRow === row) { todoCloseOpMenu(); return; }
  todoCloseOpMenu();
  var menu = document.createElement('div');
  menu.className = 'todo-op-menu';
  Array.prototype.forEach.call(opsEl.querySelectorAll('.todo-op'), function(btn){
    if (btn.classList.contains('todo-more') || btn.classList.contains('todo-drag') || btn.classList.contains('todo-fold')) return;
    var item = document.createElement('button');
    item.type = 'button';
    item.className = 'todo-op-menu__item' + (btn.classList.contains('danger') ? ' danger' : '');
    item.innerHTML = btn.innerHTML + '<span>' + esc(btn.title || '') + '</span>';
    item.addEventListener('click', function(ev){
      ev.stopPropagation();
      var target = btn;
      todoCloseOpMenu();
      target.click();
    });
    menu.appendChild(item);
  });
  menu.addEventListener('click', function(e){ e.stopPropagation(); });
  var isMobile = window.matchMedia && window.matchMedia('(max-width:640px)').matches;
  if (isMobile) {
    // 手机端挂到 body，用 fixed 对齐三点按钮，脱离全屏树/行容器的堆叠与裁剪上下文。
    menu.classList.add('todo-op-menu--fixed');
    document.body.appendChild(menu);
    var anchor = opsEl.querySelector('.todo-more') || row;
    var rect = anchor.getBoundingClientRect();
    var menuW = menu.offsetWidth || 162;
    var menuH = menu.offsetHeight || 0;
    var menuLeft = Math.max(8, Math.min(Math.round(rect.right - menuW - 4), Math.round(window.innerWidth - menuW - 8)));
    var menuTop = Math.round(rect.bottom + 4);
    if (menuH && menuTop + menuH > window.innerHeight - 8) {
      menuTop = Math.max(8, Math.round(rect.top - menuH - 4));
    }
    menu.style.position = 'fixed';
    menu.style.right = 'auto';
    menu.style.top = menuTop + 'px';
    menu.style.left = menuLeft + 'px';
  } else {
    row.appendChild(menu);
  }
  _todoOpMenuEl = menu;
  row.classList.add('op-menu-open');
  document.body.classList.add('todo-opmenu');
  _todoOpMenuRow = row;
  setTimeout(function(){ document.addEventListener('click', _todoOpDocClose, true); }, 0);
  document.addEventListener('keydown', _todoOpKeyClose, true);
  window.addEventListener('scroll', todoCloseOpMenu, true);
  window.addEventListener('resize', todoCloseOpMenu);
}
// ============ 行右滑操作（手机：手指在内容上向左滑，露出右侧圆形操作钮） ============
// specs: [{icon, title, fn, danger?}]；PC(>640px) no-op，行 DOM 结构不变
var _todoSwipeOpenMain = null;
function _todoSwipeIsMobile(){ return !!(window.matchMedia && window.matchMedia('(max-width:640px)').matches); }
function todoSwipeCloseAll(){
  if (!_todoSwipeOpenMain) return;
  var m = _todoSwipeOpenMain;
  _todoSwipeOpenMain = null;
  m.style.transform = '';
  if (m.parentNode) m.parentNode.classList.remove('is-open');
}
function todoSwipeEnable(row, specs){
  if (!_todoSwipeIsMobile() || !row || !specs || !specs.length) return;
  // acts 右侧操作层（底层）
  var acts = document.createElement('div');
  acts.className = 'todo-swipe__acts';
  specs.forEach(function(sp){
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'todo-swipe__btn' + (sp.danger ? ' danger' : '');
    b.title = sp.title; b.setAttribute('aria-label', sp.title);
    b.innerHTML = '<span class="todo-swipe__btn__c">' + sp.icon + '</span>' +
      '<span class="todo-swipe__btn__t">' + esc(sp.title) + '</span>';
    b.addEventListener('click', function(e){
      e.stopPropagation();
      var fn = sp.fn;
      todoSwipeCloseAll();
      fn();
    });
    acts.appendChild(b);
  });
  // main 平移层：原有子节点全部收进，行父子结构不被破坏
  var main = document.createElement('div');
  main.className = 'todo-swipe__main';
  while (row.firstChild) main.appendChild(row.firstChild);
  row.classList.add('todo-swipe');
  row.appendChild(acts);
  row.appendChild(main);

  var actsW = 0, tracking = false, decided = false, horizontal = false;
  var sx = 0, sy = 0, startX = 0, dx = 0, dy = 0, t0 = 0;
  var inChipScroll = false;  // 起手是否落在第二行 chips 横滑内层
  function baseX(){ return _todoSwipeOpenMain === main ? -actsW : 0; }
  function onStart(e){
    // App 壳：触摸期间禁用原生 SwipeRefresh（JS preventDefault 挡不住原生父容器）
    try {
      if (typeof window._appShellPullDisable === 'function') window._appShellPullDisable();
      else if (window.AppShell && typeof window.AppShell.setPullRefresh === 'function') window.AppShell.setPullRefresh(false);
    } catch(err){}
    var t = e.touches[0];
    tracking = true; decided = false; horizontal = false;
    sx = t.clientX; sy = t.clientY; dx = 0; dy = 0;
    // 起手是否在第二行：target 命中 meta，或触点 Y 落在第二行矩形带（含 chips 上下 padding 间隙，
    // 单靠 closest 会漏——点在 body padding 间隙时 target 不是 meta 的后代，卡片仍被拖动）
    var src = e.target;
    inChipScroll = !!(src && src.closest && src.closest('.todo-card__meta'));
    if (!inChipScroll) {
      var metaEl = row.querySelector('.todo-card__meta');
      if (metaEl) {
        var mr = metaEl.getBoundingClientRect();
        if (t.clientY >= mr.top - 10 && t.clientY <= mr.bottom + 10) inChipScroll = true;
      }
    }
    actsW = acts.offsetWidth;
    startX = baseX();
    t0 = Date.now();
  }
  function onMove(e){
    if (!tracking) return;
    var t = e.touches[0];
    dx = t.clientX - sx;
    dy = t.clientY - sy;
    if (!decided) {
      // 3px 即判方向：尽早确认水平手势，避免原生下拉刷新先成立
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
      decided = true;
      horizontal = Math.abs(dx) > Math.abs(dy);
      // 第二行整条（含 padding 间隙）：不拖卡片，手势让给 chips 横滑
      if (horizontal && inChipScroll) horizontal = false;
      // 操作层在右侧：未打开时只接受向左滑（向右无意义）；已打开时向右滑用于收回
      var closing = _todoSwipeOpenMain === main; // 本卡片操作层当前露出
      if (horizontal && dx > 0 && !closing) horizontal = false;
      if (horizontal) {
        main.classList.add('no-anim');
        row.classList.add('swiping'); // acts 开始可见
      }
    }
    if (!horizontal) return;
    if (e.cancelable) e.preventDefault(); // 水平手势锁纵向滚动
    var nx = startX + dx;
    // 未打开态右移不越过 0；已打开态右移用于收回（从 -actsW 回到 0），仍不越过 0
    if (nx > 0) nx = 0;
    if (nx < -actsW) nx = -actsW + (nx + actsW) * 0.3;        // 左缘阻尼
    main.style.transform = nx ? 'translateX(' + nx + 'px)' : '';
  }
  function onEnd(e){
    if (!tracking) return;
    tracking = false;
    main.classList.remove('no-anim');
    row.classList.remove('swiping');
    // 恢复原生下拉刷新状态（按当前滚动位置重算）
    try {
      if (typeof window._appShellReport === 'function') window._appShellReport();
      else if (window.AppShell && typeof window.AppShell.setPullRefresh === 'function') window.AppShell.setPullRefresh(true);
    } catch(err){}
    if (decided && horizontal) {
      var vx = dx / Math.max(1, Date.now() - t0);             // px/ms
      if (dx < -actsW * 0.32 || vx < -0.35) {
        main.style.transform = 'translateX(-' + actsW + 'px)';
        if (_todoSwipeOpenMain && _todoSwipeOpenMain !== main) todoSwipeCloseAll();
        // 与气泡菜单互斥：右滑打开时收起新建/显示菜单
        if (typeof closeAddMenu === 'function') closeAddMenu();
        if (typeof closeDisplayMenu === 'function') closeDisplayMenu();
        // 与「添加子任务」内联框互斥：复用添加框单例注册的 closeFn 收口
        if (_todoAddFormCloser) {
          var addCloser = _todoAddFormCloser; _todoAddFormCloser = null;
          try { addCloser(); } catch (addErr) {}
        }
        _todoSwipeOpenMain = main;
        row.classList.add('is-open');
        return;
      }
      main.style.transform = '';
      if (_todoSwipeOpenMain === main) {
        _todoSwipeOpenMain = null;
        row.classList.remove('is-open');
      }
    } else if (_todoSwipeOpenMain === main) {
      // open 态原地抬手（非水平滑动）：点空白即关闭，touchend 在触摸场景比 click 可靠
      var ct = e.changedTouches && e.changedTouches[0];
      var far = ct ? (Math.abs(ct.clientX - sx) > 10 || Math.abs(ct.clientY - sy) > 10) : false;
      var onInteractive = e.target.closest && e.target.closest('button,a,input,textarea,select');
      if (!far && !onInteractive) todoSwipeCloseAll();
    }
  }
  main.addEventListener('touchstart', onStart, { passive: true });
  main.addEventListener('touchmove', onMove, { passive: false });
  main.addEventListener('touchend', onEnd);
  main.addEventListener('touchcancel', onEnd);
  // open 态首击只关闭：捕获阶段拦截（main 内子层详情点击在冒泡才触发）；交互元素自身处理
  main.addEventListener('click', function(e){
    if (_todoSwipeOpenMain !== main) return;
    if (e.target.closest && e.target.closest('button,a,input,textarea,select')) return;
    todoSwipeCloseAll();
    e.stopPropagation();
  }, true);
  // acts 按钮之间的灰色空白：点空白同样关闭（点按钮由按钮自身处理）
  acts.addEventListener('click', function(e){
    if (e.target.closest && e.target.closest('.todo-swipe__btn')) return;
    todoSwipeCloseAll();
    e.stopPropagation();
  });
}
/* open 态点滑开卡片【之外】任意空白（卡片外全屏、其他行）也关闭——与「添加子任务」弹窗的
   document 级关闭一致。点该卡片内部时 closest('.todo-swipe.is-open') 命中、交给 main/acts 自身处理，
   不抢 acts 按钮。常驻监听、仅在有滑开层时动作。 */
document.addEventListener('click', function(e){
  if (!_todoSwipeOpenMain) return;
  var t = e.target;
  if (t && t.closest && t.closest('.todo-swipe.is-open')) return;
  todoSwipeCloseAll();
}, true);
// ============ 任务表单草稿（防 App 切后台被系统回收进程后丢输入） ============
// 只暂存标题/备注文字(丢失成本最高); 日期/优先级/重复等选择项不暂存, 避免与勾选联动错位。
// 正常保存/取消都会走 closeModal → __todoDraftClose 清除; 仅异常退出(进程被杀)才会留下草稿。
var TODO_DRAFT_KEY = 'todo_form_draft';
function todoDraftGet(scope) {
  try {
    var d = JSON.parse(localStorage.getItem(TODO_DRAFT_KEY) || 'null');
    return (d && d.scope === scope) ? d : null;
  } catch (e) { return null; }
}
function todoDraftPut(scope, title, note, extra) {
  try {
    var rec = { scope: scope, title: title || '', note: note || '' };
    if (extra) { for (var k in extra) rec[k] = extra[k]; }
    localStorage.setItem(TODO_DRAFT_KEY, JSON.stringify(rec));
  } catch (e) {}
}
function todoDraftClear() { try { localStorage.removeItem(TODO_DRAFT_KEY); } catch (e) {} }
// 弹窗含任务表单(#tfDraftScope)时调用: 同 scope 草稿回填, 输入实时保存, 注册关闭清除钩子
function todoBindFormDraft() {
  var scopeEl = document.getElementById('tfDraftScope');
  var titleEl = document.getElementById('tfTitle');
  if (!scopeEl || !titleEl) return;
  var scope = scopeEl.value || 'new';
  var d = todoDraftGet(scope);
  var noteEl = document.getElementById('tfNote');
  if (d) {
    if (d.raw_title || d.title) {
      titleEl.value = d.raw_title || d.title;
      if (d.suppressed) titleEl.__todoSuppressedRanges = d.suppressed;
    }
    if (d.note && noteEl) noteEl.value = d.note;
    if (d.natural_due !== undefined) titleEl.__todoNaturalDraftDue = d.natural_due;
    titleEl.dispatchEvent(new Event('input'));
    if (noteEl) noteEl.dispatchEvent(new Event('input')); // 触发自动增高与 md 编辑器同步
  }
  var box = document.getElementById('modalBody');
  function save() {
    todoDraftPut(scope, titleEl.value, noteEl ? noteEl.value : '', todoEditorDraftExtra(titleEl));
  }
  if (box) { box.addEventListener('input', save); box.addEventListener('change', save); }
  window.__todoDraftClose = function () { window.__todoDraftClose = null; todoDraftClear(); };
}
// 视图循环: card(卡片) → tree(完整树) → accordion(手风琴) → flat(速览) → card
// 系统默认循环；账号在设置页自定义后由 todoApplyViewCycle 覆盖（首项=进入待办的默认视图）
// 初始化: localStorage 记录合法视图时沿用, 否则暂落 card(保首帧), profile 到达后再按账号循环校正
var TODO_DEFAULT_VIEW_CYCLE = ['card', 'tree', 'accordion', 'flat', 'timeline'];
var _todoViewCycle = TODO_DEFAULT_VIEW_CYCLE.slice();
// 视图切换按钮文案
var TODO_VIEW_LABELS = {
  card: { icon: ICONS.cards, name: '卡片视图' },
  accordion: { icon: ICONS.accordion, name: '手风琴' },
  flat: { icon: ICONS.flat, name: '速览视图' },
  tree: { icon: ICONS.tree, name: '完整树' },
  timeline: { icon: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="vertical-align:-3px;margin-right:4px;"><line x1="6" y1="3" x2="6" y2="21"/><circle cx="6" cy="5" r="1.7"/><circle cx="6" cy="12" r="1.7"/><circle cx="6" cy="19" r="1.7"/><line x1="10.5" y1="5" x2="20" y2="5"/><line x1="10.5" y1="12" x2="20" y2="12"/><line x1="10.5" y1="19" x2="20" y2="19"/></svg>', name: '时间轴' }
};
// 全屏顶栏切换钮图标：与当前视图一致（点击切换后图标随名称一起变）；
// 按钮专用，统一 24x24 / stroke-width 2 / round、无行内尺寸（由 .fs-segbtn svg 控大小）
var TODO_VIEW_ICONS = {
  card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="14" height="14" rx="2"/><path d="M8 2h12a2 2 0 0 1 2 2v12"/></svg>',
  accordion: ICONS.accordion,
  flat: ICONS.flat,
  tree: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="4" r="2"/><circle cx="6" cy="20" r="2"/><circle cx="18" cy="20" r="2"/><path d="M12 6v4M12 10l-6 8M12 10l6 8"/></svg>',
  timeline: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="6" y1="3" x2="6" y2="21"/><circle cx="6" cy="5" r="1.7"/><circle cx="6" cy="12" r="1.7"/><circle cx="6" cy="19" r="1.7"/><line x1="10.5" y1="5" x2="20" y2="5"/><line x1="10.5" y1="12" x2="20" y2="12"/><line x1="10.5" y1="19" x2="20" y2="19"/></svg>'
};
var _todoView = 'card';
try {
  var _v = localStorage.getItem('todoView');
  if (_v === 'card' || _v === 'accordion' || _v === 'flat' || _v === 'tree' || _v === 'timeline') _todoView = _v;
} catch(e){}
// 立即给 body 打上 .todo-fs-on 类, CSS 立刻应用全屏样式(隐藏 topbar/card + 显示 #todoFullscreen),
// 避免异步 loadTodos → applyTodoView 之间出现"默认页闪一下"的视觉抖动.
// 注意: DOM 迁移(把 #todoTree 挪进全屏容器)仍在 applyTodoView 里完成, 但那之前 #todoTree 只是空壳, 用户不会察觉.
// 守卫 #todoFullscreen: 仅待办四页挂全屏态; 仪表盘也加载本 core(复用 openTodoDetail 原地弹详情),
// 它没有该元素, 绝不能挂 todo-fs-on, 否则整页布局会被切成待办全屏(侧栏/卡片消失).
if (document.getElementById('todoFullscreen')) {
  // 冷启动期: todo-fs-boot 让 CSS 隐藏全局遮罩, 由全屏内纸飞机环承接; 首屏收尾时移除
  var _fsBootMark = function () {
    document.body.classList.add('todo-fs-on', 'todo-fs-boot');
    // SMIL 不受 CSS 媒体查询控制, reduced-motion 下直接暂停纸飞机飞行(静帧停在缺口起点)
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      var svgs = document.querySelectorAll('#todoFsLoading svg');
      for (var i = 0; i < svgs.length; i++) { try { svgs[i].pauseAnimations(); } catch (e) {} }
    }
  };
  if (document.body) _fsBootMark();
  else document.addEventListener('DOMContentLoaded', _fsBootMark, { once: true });
}

// ============ 全屏首屏 loading 收尾（结构/样式见 pages.js TODO_FS_LOADING_HTML / layout.js .fs-load-*） ============
// 冷启动 B 纸飞机环由 HTML/CSS 自启动; 首屏列表渲染成功调 todoFsBootFinish(一次性)隐藏并让卡片错峰落位;
// 失败调 todoFsBootFail 切失败态, 点「重新加载」期间显示 A 卡片骨架(200ms 延迟挂载, 快请求无感)。
var _fsBootFinished = false;
var _fsSkelTimer = null;
function _fsLoadingEl() { return document.getElementById('todoFsLoading'); }
function todoFsBootFinish() {
  if (_fsBootFinished) return;
  _fsBootFinished = true;
  clearTimeout(_fsSkelTimer);
  document.body.classList.remove('todo-fs-boot');
  var el = _fsLoadingEl();
  if (el) { el.classList.remove('is-skel', 'is-fail'); el.classList.add('is-done'); }
  // 列表首帧错峰落位: 仅全屏态(#todoTree 已迁入 .todo-fs-main); 650ms 后摘类, 后续重绘不再动画
  var tree = document.getElementById('todoTree');
  var fsMain = document.querySelector('#todoFullscreen .todo-fs-main');
  if (tree && fsMain && tree.parentNode === fsMain) {
    tree.classList.add('fs-boot-in');
    setTimeout(function () { tree.classList.remove('fs-boot-in'); }, 650);
  }
}
function todoFsBootFail(retryFn, message) {
  clearTimeout(_fsSkelTimer);
  document.body.classList.remove('todo-fs-boot');
  var el = _fsLoadingEl();
  if (!el) return;
  var msg = document.getElementById('todoFsFailMsg');
  if (msg) msg.textContent = message || '清单没加载出来';
  el.classList.remove('is-skel');
  el.classList.add('is-fail');
  var btn = document.getElementById('todoFsRetry');
  if (btn && !btn.__fsRetryBound) {
    btn.__fsRetryBound = 1;
    btn.addEventListener('click', function () {
      el.classList.remove('is-fail');
      document.body.classList.add('todo-fs-boot');
      clearTimeout(_fsSkelTimer);
      _fsSkelTimer = setTimeout(function () { el.classList.add('is-skel'); }, 200);
      // 成功由加载函数内部 todoFsBootFinish 收尾(连带摘掉骨架); 失败会再次进入本函数显示失败态
      try { retryFn(); } catch (e) { /* 各加载函数自带 catch, 这里兜底 */ }
    });
  }
}
// ESC 键退全屏用: 保存 applyTodoView 每次传入的最新 getRowsFn / onDrawTree
// 全局 keydown 只绑一次(_todoEscBound), 从这里读最新引用, 避免闭包旧值
var _todoEscCtx = { getRows: null, onDraw: null };
// 卡片模式下打开的顶层任务 id；null 表示卡片列表
var _todoDetailRootId = null;
// 当前「任务详情」查看弹层(openTodoDetail)的任务 id；无弹层为 null。
// 供原生壳深链去重：已在同详情时不再整页 loadUrl，避免历史栈多一层要返回两次
var _todoViewingId = null;
// 详情视图持久化(App 切后台进程被系统回收后, restoreState 只恢复历史栈不恢复 JS 运行时状态,
// 页面会重新加载回卡片列表 → 打开的详情连同底部子任务输入框一起消失): 按页面路径隔离,
// 渲染时写入, 退出详情清除, 重载首帧校验该 id 仍是当前树的顶层任务后恢复
var _todoDetailPersistKey = 'todoDetailRoot:' + location.pathname;
var _todoDetailRestored = false;
function todoPersistDetail(id) {
  try {
    if (id == null) localStorage.removeItem(_todoDetailPersistKey);
    else localStorage.setItem(_todoDetailPersistKey, String(id));
  } catch (e) {}
}
// 首帧一次性恢复: 仅在有数据的 card 列表帧调用, 持久 id 仍存在于当前树才回到详情
function todoMaybeRestoreDetail(trees) {
  if (_todoDetailRestored) return null;
  _todoDetailRestored = true;
  if (!trees || !trees.length) return null; // 数据未就绪, 等后续帧再判定
  try {
    var id = parseInt(localStorage.getItem(_todoDetailPersistKey), 10);
    if (isFinite(id) && trees.some(function (t) { return t.id === id; })) {
      _todoDetailRootId = id;
      return id;
    }
  } catch (e) {}
  return null;
}
// 快捷"添加子任务"内联框(openInlineAddChild)的持久化: 它是临时 DOM, App 切后台进程被杀后
// 重载就消失。打开即记录父任务 id(空框也要能恢复), 输入实时存标题/备注/日期, 关闭即清。
// 恢复锁: 用户点"保存/添加"后, submitFn 内部会先全量重绘再返回, 此时草稿记录尚未清除,
// 不能把"保存引发的重绘"误判为进程恢复而重新展开输入框。仅内存态, 页面重载即为 false(正常恢复)。
var _todoAddRestoreLocked = false;
function todoLockAddRestore() { _todoAddRestoreLocked = true; }
function todoUnlockAddRestore() { _todoAddRestoreLocked = false; }
var TODO_INLINE_KEY = 'todo_inline_add';
function todoInlineRec() { try { return JSON.parse(localStorage.getItem(TODO_INLINE_KEY) || 'null'); } catch (e) { return null; } }
function todoInlineWrite(o) { try { localStorage.setItem(TODO_INLINE_KEY, JSON.stringify(o)); } catch (e) {} }
function todoInlineClear() { try { localStorage.removeItem(TODO_INLINE_KEY); } catch (e) {} }
// 每次树渲染后尝试恢复: 页面加载存在多次重绘(视图应用一帧 + 异步 loadTodos 重绘一帧),
// 不能做一次性恢复——程序化展开的框会被后续 innerHTML 重绘冲掉。改为每帧检查:
// 记录在、父任务在当前树里、其下方还没有展开中的内联框时, 程序化点 ➕ 重新展开(并回填草稿);
// 用户取消/保存会清记录, 重绘即不再展开。父任务不在当前视图(筛选/数据未就绪)本帧跳过, 等下一帧。
function todoRestoreInlineAdd(container) {
  if (_todoAddRestoreLocked) return; // 保存引发的重绘: 不恢复
  var rec = todoInlineRec();
  if (!rec || !rec.parent || !container || !container.querySelector) return;
  var row = container.querySelector('.todo-node[data-id="' + rec.parent + '"]');
  if (!row) return;
  var nxt = row.nextElementSibling;
  if (nxt && nxt.classList && nxt.classList.contains('todo-inline-add')) return; // 已展开, 不重复点
  var btn = row.querySelector('[data-addchild]');
  if (btn) btn.click();
}
// 侧边抽屉开合: null=按视口默认(PC 开/手机收), true/false=用户显式选择
var _todoDrawerOpen = null;
try { var _d = localStorage.getItem('todoDrawer'); if (_d === '1') _todoDrawerOpen = true; else if (_d === '0') _todoDrawerOpen = false; } catch(e){}
// 分类过滤: null 或 '__all__' 均视作不过滤; '__none__' 表示未分类; 其他值为分类名
var _todoCategory = null;
// 叶子口径计数：只数末端叶子（无子任务的节点），与后端 countStats/statsOfReport 一致
// 顶层任务若无子任务, 自身不算入进度（返回 {0,0}）
// 完成祖先剪枝: 已完成的中间节点代表该支已结算, 其下叶子不再计入(整支从进度消失),
//   与 countStats 的 hasDoneAncestor / flattenPending 的 node.done 剪枝同口径
function todoLeafCount(node) {
  if (node.done) return { total: 0, done: 0 }; // 自身已完成: 整支已结算
  var total = 0, done = 0;
  (function walk(n){
    n.children.forEach(function(c){
      if (c.done && c.children.length > 0) return; // 完成的中间层: 整支剔除
      if (c.children.length === 0) { total++; if (c.done) done++; }
      else walk(c);
    });
  })(node);
  return { total: total, done: done };
}
// 卡片视图手机预览：与 todoLeafCount 同口径遍历最终叶子（完成的中间层整支剔除），
// 额外携带前 2 个叶子的标题/完成态供进度条与预览行渲染
function todoCardPreview(node) {
  var total = 0, done = 0, leaves = [];
  (function walk(n){
    n.children.forEach(function(c){
      if (c.done && c.children.length > 0) return;
      if (c.children.length === 0) {
        total++;
        if (c.done) done++;
        if (leaves.length < 2) leaves.push({ title: c.title, done: !!c.done });
      } else walk(c);
    });
  })(node);
  return { total: total, done: done, leaves: leaves };
}
// 手风琴「仅展开今日」判据：子树内是否存在今天到期的未完成最终叶子（有效日期沿祖先链继承）
function todoSubtreeDueToday(node, today) {
  if (!today) return false;
  var hit = false;
  (function walk(n){
    if (hit || n.done) return;
    if (n.children.length === 0) {
      if (todoDetailEffDue(n) === today) hit = true;
      return;
    }
    n.children.forEach(walk);
  })(node);
  return hit;
}
// 子树完成信息(遍历含 node 自身): any=是否存在已完成节点; last=最大的 done_at(无则 null)
// 用于"已完成"筛选收纳含已完成子任务的 child_due 容器, 及卡片"最近完成"chip
function todoSubtreeDoneInfo(node) {
  var any = false, last = null;
  (function walk(n){
    if (n.done) {
      any = true;
      if (n.done_at && (!last || n.done_at > last)) last = n.done_at;
    }
    n.children.forEach(walk);
  })(node);
  return { any: any, last: last };
}
// 周期任务整树克隆预览: 遍历 node 的全部子孙, 给出 all/pending 两种复制模式的计划
// 返回 { rows:[{title,done,skipInPending}], total, doneCount, pendingCount, hasDone }
// pending 模式下已完成节点整枝跳过(其下后代即使自身未完成也 skipInPending=true), 与存储层拓扑跳过同口径
function todoRecurClonePlan(node) {
  var rows = [];
  (function walk(n, ancestorDone){
    n.children.forEach(function(c){
      var skip = ancestorDone || !!c.done;
      rows.push({ title: c.title, done: !!c.done, skipInPending: skip });
      walk(c, skip);
    });
  })(node, false);
  var doneCount = 0, pendingCount = 0;
  rows.forEach(function(r){
    if (r.done) doneCount++;
    if (!r.skipInPending) pendingCount++;
  });
  return { rows: rows, total: rows.length, doneCount: doneCount, pendingCount: pendingCount, hasDone: doneCount > 0 };
}
// 前端镜像后端 todo.service.js 的 effDueOf / rootDueOf, 同口径(唯一事实源在后端):
//   todoEffDueRow(flatRow, byId): 沿 parent 链找第一个非空 due_date(自身优先; 旧模式=继承顶层日期)
//   todoRootDue(treeNode): 顶层显示日期 = 自身 due_date 优先, 否则取子树未完成节点有效日期的最小值
//     旧模式下顶层自身必有日期, 恒等于 root.due_date; 新模式(child_due)下取"最早到期的未完成子任务"
function todoEffDueRow(r, byId) {
  var cur = r, seen = {};
  while (cur) {
    if (seen[cur.id]) break;
    seen[cur.id] = 1;
    if (cur.due_date) return cur.due_date;
    cur = (cur.parent_id != null && byId[cur.parent_id]) ? byId[cur.parent_id] : null;
  }
  return null;
}
function todoRootDue(root) {
  if (root.due_date) return root.due_date;
  var min = null;
  (function walk(n, inherited){
    if (n.done) return; // 完成节点整枝不参与(与后端 rootDueOf 一致)
    var own = n.due_date || inherited;
    if (n.children.length > 0) { n.children.forEach(function(c){ walk(c, own); }); return; }
    // child_due 空壳(任意层级)是分组容器, 不用继承来的日期冒充到期叶子(与后端 rootDueOf 一致)
    if (!n.child_due && own && (!min || own < min)) min = own;
  })(root, null);
  return min;
}
// 主任务色带用优先级: 旧模式(未勾选各自截止)=自身; child_due=最早到期未完成子任务
// (与 todoRootDue 找同一叶子)的优先级; 无有效到期叶子或该子任务无优先级 → null(不显示色带)
function todoRootPri(root) {
  if (!root.child_due) return root.priority != null ? root.priority : null;
  var leaf = null;
  (function walk(n, inherited){
    if (n.done) return;
    var own = n.due_date || inherited;
    if (n.children.length > 0) { n.children.forEach(function(c){ walk(c, own); }); return; }
    if (!n.child_due && own && (!leaf || own < leaf.due)) leaf = { due: own, pri: n.priority };
  })(root, null);
  return leaf ? (leaf.pri != null ? leaf.pri : null) : null;
}
// 按到期日分组开关：localStorage 'todoGroupByDue'；未存默认关闭，"1" 开启
function todoLoadGroupByDue() {
  try { return localStorage.getItem('todoGroupByDue') === '1'; }
  catch (e) { return false; }
}
function todoSaveGroupByDue(v) {
  try { localStorage.setItem('todoGroupByDue', v ? '1' : '0'); }
  catch (e) { /* 存储被禁仅本次生效 */ }
}
var _todoGroupByDue = todoLoadGroupByDue();
var _todoDueGroupCollapsed = new Set();

// 主列表排序：独立于分组的单独设置，localStorage 'todoSortMode'
//   'default'  手动排序（sort_order+id，默认）
//   'due_asc'  到期日 早→晚（逾期在前），无日期沉底
//   'due_desc' 到期日 晚→早，无日期沉底
function todoLoadSortMode() {
  var v;
  try { v = localStorage.getItem('todoSortMode'); } catch (e) { v = null; }
  return (v === 'due_asc' || v === 'due_desc') ? v : 'default';
}
function todoSaveSortMode(m) {
  try { localStorage.setItem('todoSortMode', m); } catch (e) { /* 忽略 */ }
}
var _todoSortMode = todoLoadSortMode();
// 时间轴「补齐无任务日期」开关：localStorage 'todoTimelineFullAxis'；未存默认关闭（紧凑轴，只挂有任务的日期）
function todoLoadTimelineFullAxis() {
  try { return localStorage.getItem('todoTimelineFullAxis') === '1'; }
  catch (e) { return false; }
}
function todoSaveTimelineFullAxis(v) {
  try { localStorage.setItem('todoTimelineFullAxis', v ? '1' : '0'); }
  catch (e) { /* 存储被禁仅本次生效 */ }
}
var _todoTimelineFullAxis = todoLoadTimelineFullAxis();
// 卡片进度条+子任务预览开关：localStorage 'todoCardPreview'；opt-in，未存默认关闭，仅显式 '1' 开启
function todoLoadCardPreview() {
  try { return localStorage.getItem('todoCardPreview') === '1'; }
  catch (e) { return false; }
}
function todoSaveCardPreview(v) {
  try { localStorage.setItem('todoCardPreview', v ? '1' : '0'); }
  catch (e) { /* 存储被禁仅本次生效 */ }
}
var _todoCardPreview = todoLoadCardPreview();
// 时间轴紧凑模式（贴边两列+吸顶 pill+定位今天）开关：localStorage 'todoTimelineCompact'；opt-in，未存默认关闭
function todoLoadTimelineCompact() {
  try { return localStorage.getItem('todoTimelineCompact') === '1'; }
  catch (e) { return false; }
}
function todoSaveTimelineCompact(v) {
  try { localStorage.setItem('todoTimelineCompact', v ? '1' : '0'); }
  catch (e) { /* 存储被禁仅本次生效 */ }
}
var _todoTimelineCompact = todoLoadTimelineCompact();
// 隐藏已完成：localStorage 'todoHideDone'；未存按 true（与历史 checkbox 写死 checked 同口径）
function todoLoadHideDone() {
  try { return localStorage.getItem('todoHideDone') !== '0'; }
  catch (e) { return true; }
}
function todoSaveHideDone(v) {
  try { localStorage.setItem('todoHideDone', v ? '1' : '0'); }
  catch (e) { /* 存储被禁仅本次生效 */ }
}
var _todoHideDone = todoLoadHideDone();
// 标题日期词模式：默认原位胶囊；设置页/账号 profile 校正后写本机缓存，供首帧表单使用
var _todoDueInputMode = (function(){
  try { return localStorage.getItem('todoDueInputMode') === 'remove' ? 'remove' : 'chip'; }
  catch (e) { return 'chip'; }
})();
function todoSetDueInputMode(mode) {
  _todoDueInputMode = mode === 'remove' ? 'remove' : 'chip';
  try { localStorage.setItem('todoDueInputMode', _todoDueInputMode); } catch (e) {}
}
// 视图与标题输入偏好整包同步：DB(users.todo_view_opts) 为准，localStorage 各键作本机缓存（首帧用）。
// 应用一份设置（profile 校正）：写运行时变量 → 同步 #hideDone/#hideDoneFs → 回写缓存；
// 与缓存现状有差异且传入 onDrawTree 时重绘一次。onDrawTree 缺省（公开页/仪表盘）只同步状态。
function todoApplyViewOpts(o, onDrawTree) {
  if (!o || typeof o !== 'object') return;
  var sort = (o.sort === 'due_asc' || o.sort === 'due_desc') ? o.sort : 'default';
  var hide = o.hide_done !== false;
  var group = o.group_by_due === true;
  var fullAxis = o.timeline_full_axis === true;
  var cardPreview = o.card_preview === true;
  var tlCompact = o.timeline_compact === true;
  todoSetDueInputMode(o.due_input_mode);
  var changed = sort !== _todoSortMode || hide !== _todoHideDone
    || group !== _todoGroupByDue || fullAxis !== _todoTimelineFullAxis
    || cardPreview !== _todoCardPreview || tlCompact !== _todoTimelineCompact;
  _todoSortMode = sort;
  _todoHideDone = hide;
  _todoGroupByDue = group;
  _todoTimelineFullAxis = fullAxis;
  _todoCardPreview = cardPreview;
  _todoTimelineCompact = tlCompact;
  todoSaveSortMode(sort);
  todoSaveHideDone(hide);
  todoSaveGroupByDue(group);
  todoSaveTimelineFullAxis(fullAxis);
  todoSaveCardPreview(cardPreview);
  todoSaveTimelineCompact(tlCompact);
  var orig = document.getElementById('hideDone');
  if (orig && orig.checked !== hide) {
    orig.checked = hide;
    var fs = document.getElementById('hideDoneFs');
    if (fs) fs.checked = hide;
  }
  if (changed && typeof onDrawTree === 'function') onDrawTree();
}
// 菜单任意项变更后防抖整包 PUT（800ms 合并连点，与重绘防抖同量级）；失败静默：本机缓存仍生效
var _todoViewOptsSaveTimer = null;
function todoScheduleSaveViewOpts() {
  if (typeof api !== 'function') return;
  if (_todoViewOptsSaveTimer) clearTimeout(_todoViewOptsSaveTimer);
  _todoViewOptsSaveTimer = setTimeout(function () {
    _todoViewOptsSaveTimer = null;
    try {
      // silent: 菜单即时切换不弹全局 loading 遮罩，只做后台同步
      api('/api/auth/todo-view-opts', {
        method: 'PUT',
        silent: true,
        body: {
          sort: _todoSortMode,
          hide_done: _todoHideDone,
          group_by_due: _todoGroupByDue,
          timeline_full_axis: _todoTimelineFullAxis,
          card_preview: _todoCardPreview,
          timeline_compact: _todoTimelineCompact,
          due_input_mode: _todoDueInputMode
        }
      }).catch(function () {});
    } catch (e) { /* 离线等场景静默，缓存保留本机状态 */ }
  }, 800);
}
/** 顶层树排序（主列表用，不改变原数组）；日期口径 todoRootDue，无日期沉底 */
function todoSortRoots(trees, mode) {
  if (mode !== 'due_asc' && mode !== 'due_desc') return trees;
  var out = trees.slice();
  out.sort(function (a, b) {
    var ad = todoRootDue(a), bd = todoRootDue(b);
    if (!ad || !bd) {
      if (!ad && !bd) return (a.sort_order - b.sort_order) || (a.id - b.id);
      return ad ? -1 : 1; // 无日期恒沉底
    }
    if (ad === bd) return (a.sort_order - b.sort_order) || (a.id - b.id);
    if (mode === 'due_asc') return ad < bd ? -1 : 1;
    return ad < bd ? 1 : -1;
  });
  return out;
}
/** 速览/时间轴叶子排序: 先按所属主任务定位(主任务 sort_order→代表日期→创建时间),
 *  同一主任务内再按叶子自身(sort_order→有效截止日→创建时间);
 *  due_asc 日期/创建时间早→晚, 其余晚→早(与其他视图默认一致); 无日期恒沉底。
 *  避免同一天多个主任务的子任务全局混排互相穿插(A-1,B-1,B-2,A-2) */
function todoSortFlatLeaves(leaves, mode) {
  var asc = mode === 'due_asc';
  // 日期/创建时间方向比较: asc 早→晚, 其余晚→早
  function dirCmp(a, b) { return ((a < b) === asc) ? -1 : 1; }
  // 单个任务比较: sort_order 恒升序 → 日期(方向, 空沉底) → 创建时间(方向, 空沉底) → id
  function entityCmp(a, b) {
    if (a.sort !== b.sort) return a.sort < b.sort ? -1 : 1;
    if (a.due !== b.due) {
      if (!a.due) return 1; if (!b.due) return -1; // 无日期恒沉底
      return dirCmp(a.due, b.due);
    }
    if (a.created !== b.created) {
      if (!a.created) return 1; if (!b.created) return -1;
      return dirCmp(a.created, b.created);
    }
    return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
  }
  function rootKey(leaf) {
    var r = leaf.node._root;
    return { sort: r.sort_order, due: todoRootDue(r) || '', created: r.created_at || '', id: r.id };
  }
  function leafKey(leaf) {
    var n = leaf.node;
    return { sort: n.sort_order, due: leaf.effDue || '', created: n.created_at || '', id: n.id };
  }
  leaves.sort(function (a, b) {
    var rc = entityCmp(rootKey(a), rootKey(b));
    return rc !== 0 ? rc : entityCmp(leafKey(a), leafKey(b));
  });
}
/**
 * 顶层树按代表日期归组（主列表分组层，组内顺序不变）：
 * key 'YYYY-MM-DD' 升序（逾期最早 → 未来），无日期 'none' 沉最后
 * @returns {Array<{key:string,roots:Array}>}
 */
function todoGroupRootsByDue(trees) {
  var map = new Map();
  trees.forEach(function (r) {
    var k = todoRootDue(r) || 'none';
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  });
  // 纯归组不排序：组顺序与组内顺序沿用传入 roots（排序由独立的 todoSortMode 控制）
  var keys = Array.from(map.keys()).filter(function (k) { return k !== 'none'; });
  if (map.has('none')) keys.push('none');
  return keys.map(function (k) { return { key: k, roots: map.get(k) }; });
}
// 顶层时间过滤(四套页面共享): 按顶层显示日期 todoRootDue 归类
// filter ∈ all | planned(计划中) | cur(今日+逾期) | today | overdue | future | memo | done
function todoRootPassFilter(n, filter, t) {
  var d = todoRootDue(n);
  // 计划中 = 有截止日期的任务(全部 - 备忘录): 用原始字段判断, done 不清空 due_date,
  // 故已完成的有日期任务仍属计划中(受"隐藏已完成"复选框控制显隐); child_due 容器子任务带日期也算
  if (filter === 'planned') return !!(n.due_date || n.child_due);
  if (filter === 'cur')     return !!(d && t && d <= t);
  if (filter === 'today')   return d === t;
  if (filter === 'overdue') return !!(d && t && d < t);
  if (filter === 'future')  return !!(d && t && d > t);
  if (filter === 'memo')    return !d && !n.child_due; // child_due 空容器是分组壳, 不算备忘录
  // 已完成: 顶层自身完成, 或子树内存在已完成节点(child_due 容器自身未完成、但已有子任务完成时也收纳)
  if (filter === 'done')    return !!n.done || todoSubtreeDoneInfo(n).any;
  return true; // all
}
// 已完成 tab 顶层排序: 按子树最近完成时间倒序(刚完成的清单/任务在最前), 无完成日期沉底
function todoDoneRootCmp(a, b) {
  var ad = todoSubtreeDoneInfo(a).last || '';
  var bd = todoSubtreeDoneInfo(b).last || '';
  if (ad !== bd) {
    if (!ad) return 1;
    if (!bd) return -1;
    return ad < bd ? 1 : -1;
  }
  return (a.sort_order - b.sort_order) || (a.id - b.id);
}
// 叶子级日期剪枝(与日报 pruneDueLeaves 同口径): cur/today/overdue/future 筛选下,
//   未完成叶子的有效日期(自身 due_date 优先, 否则继承最近有日期祖先)须符合当前筛选才保留;
//   孩子被剪空的中间父整支隐藏。done 节点原样保留, 由"隐藏已完成"开关与渲染器收口。
//   all/planned/memo/done 不剪, 主任务内子任务全貌保留。返回新树, 不改原树。
function todoPruneLeavesByFilter(trees, filter, t) {
  if (filter !== 'cur' && filter !== 'today' && filter !== 'overdue' && filter !== 'future') return trees;
  function leafPass(own) {
    if (filter === 'cur')     return !!(own && own <= t);
    if (filter === 'today')   return own === t;
    if (filter === 'overdue') return !!(own && own < t);
    return !!(own && own > t); // future
  }
  function prune(n, inherited) {
    var own = n.due_date || inherited;
    if (n.children.length > 0) {
      var kids = [];
      for (var i = 0; i < n.children.length; i++) {
        var c = prune(n.children[i], own);
        if (c) kids.push(c);
      }
      return kids.length ? Object.assign({}, n, { children: kids }) : null;
    }
    if (n.done) return Object.assign({}, n);
    if (n.child_due) return null; // child_due 分组壳不用继承日期冒充叶子
    return leafPass(own) ? Object.assign({}, n) : null;
  }
  var out = [];
  trees.forEach(function(n){
    var p = prune(n, null);
    if (p) out.push(p);
  });
  return out;
}
// 按筛选归类顶层任务（日期取顶层显示日期 todoRootDue: 旧模式=自身 due_date; 新模式=最早到期子任务）
// 各待办页面(登录态/公开报告/协作)共用, 依赖各页面自有的全局 _filter
function todoFilterTrees(trees, today) {
  var t = today || todayStr();
  var out = trees.filter(function(n){ return todoRootPassFilter(n, _filter, t); });
  // 再按叶子口径剪枝: cur/today/overdue/future 下隐藏树内不符合日期的子任务(与日报一致)
  out = todoPruneLeavesByFilter(out, _filter, t);
  // 已完成 tab: 覆盖卡片默认的"显示日期倒序", 改按最近完成时间倒序(刚完成的清单/任务在最前)
  if (_filter === 'done') out.sort(todoDoneRootCmp);
  return out;
}
// 时间筛选 tab → 图表下拉框默认区间映射:
//   today  → 7d  (今天筛选就看近 7 天趋势)
//   其它筛选(all/overdue/future/memo/done/cur) → month (当月, 与统计口径一致)
//   页面没有 #chartRange 就直接返回目标 range 值, 页面可以据此更新 _curRange
// 返回值: 目标 range 字符串
function todoFilterToRange(filter) { return filter === 'today' ? '7d' : 'month'; }
// 同步时间筛选到图表下拉框: 如果页面存在 #chartRange, 把对应 data-range 的按钮标 active 并触发 click
// (触发 click 会走 bindTodoRange 里的 handler, 由页面自己更新 _curRange 并重画图表)
function syncChartRangeToFilter(filter) {
  var box = document.getElementById('chartRange');
  if (!box) return;
  var target = todoFilterToRange(filter);
  var btn = box.querySelector('button[data-range="' + target + '"]');
  if (!btn || btn.classList.contains('active')) return;
  btn.click();
}
// range → 中文文案(用于 stats 上方灰字提示"当前视图: xxx"里的时间段部分)
function todoRangeLabel(range) {
  return ({ 'month':'当月', '7d':'近7天', '30d':'近30天', '60d':'近60天', '6m':'近半年', '1y':'近1年', '3y':'近3年' })[range] || range;
}
// filter → 顶层筛选口径中文
function todoFilterLabel(filter) {
  return ({ all:'全部', planned:'计划中', today:'今日', overdue:'逾期', future:'未来', memo:'备忘录', done:'已完成', cur:'今日+逾期' })[filter] || filter;
}
// 更新 stats 上方的"当前视图"灰字提示:
//   filter = 顶层筛选口径; range = 已完成计数所依赖的时间窗(与 chartRange 下拉框联动)
//   显示格式: "当前筛选：xxx  ·  已完成计数：range 窗口内"
// 无 #statsHint 时静默返回, 不影响未接入的页面
function updateStatsHint(filter, range) {
  var el = document.getElementById('statsHint');
  if (!el) return;
  el.textContent = '';
  var filterItem = document.createElement('span');
  filterItem.className = 'todo-stats-hint__item';
  filterItem.textContent = '当前筛选：' + todoFilterLabel(filter);
  var dot = document.createElement('span');
  dot.className = 'todo-stats-hint__dot';
  dot.textContent = '·';
  var rangeItem = document.createElement('span');
  rangeItem.className = 'todo-stats-hint__item';
  rangeItem.textContent = '已完成计数：' + todoRangeLabel(range) + '内完成';
  el.appendChild(filterItem);
  el.appendChild(dot);
  el.appendChild(rangeItem);
}
// range → { fromDay, toDay } (YYYY-MM-DD, 闭区间)
//   month  = today 所在月 1 号 → today
//   7d/30d/60d = 最近 N 天(含今日)
//   6m/1y/3y  = 最近 N 月的 1 号 → today
function todoRangeWindow(range, today) {
  if (!today || today.length < 10) return { fromDay: '', toDay: '' };
  var y = +today.slice(0, 4), m = +today.slice(5, 7), d = +today.slice(8, 10);
  function pad(n){ return (n<10?'0':'') + n; }
  function fmt(yr, mo, day){ return yr + '-' + pad(mo) + '-' + pad(day); }
  function endMs(){ return Date.UTC(y, m-1, d); }
  var days = ({ '7d':7, '30d':30, '60d':60 })[range];
  // 当月: 整月区间 (月首 → 月末), 而非"月初至今"
  //   —— stats 计数按截止日期, 本月内未来到期的已完成也应算入
  if (range === 'month') {
    var lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate(); // m 月最后一天
    return { fromDay: fmt(y, m, 1), toDay: fmt(y, m, lastDay) };
  }
  if (days) {
    var f = new Date(endMs() - (days - 1) * 86400000);
    return { fromDay: f.toISOString().slice(0, 10), toDay: today };
  }
  var months = ({ '6m':6, '1y':12, '3y':36 })[range];
  if (months) {
    var start = new Date(Date.UTC(y, m - months, 1));
    return { fromDay: start.toISOString().slice(0, 10), toDay: today };
  }
  return { fromDay: fmt(y, m, 1), toDay: today }; // 兜底当月起(不应到达)
}
// 按 filter (空间) 与 range (时间) 双维度统计已完成叶子任务数
//   时间维度以"叶子有效截止日期(todoEffDueRow)"衡量, 不是完成日期(done_at)
//   —— 用户预期是"当月/近30天等区间到期的已完成", 完成时间可能跨月
//   旧模式叶子有效日期=顶层 due_date; 新模式(child_due)叶子用自身 due_date
//   filter 决定空间口径:
//     today          = 有效 due_date === today
//     overdue        = 有效 due_date < today
//     future         = 有效 due_date > today
//     memo           = 无有效 due_date (备忘录; 时间窗对它不适用, 直接豁免)
//     cur            = 有效 due_date <= today (今日+逾期)
//     all / done / planned = 全部有 due_date 的空间 (planned 计划中=有截止日期; 备忘录无有效日期, 被上面 !rdue 排除)
//   range 决定 due_date 时间窗: due_date 必须落在 todoRangeWindow(range, today) 闭区间内
//   memo 分支豁免时间窗(无截止日期不受"当月"约束)
// rows 为扁平数据; 只算叶子(hasChild 排除父任务)
function todoDoneByFilter(rows, filter, today, range) {
  var byId = {}; rows.forEach(function(r){ byId[r.id] = r; });
  var hasChild = {};
  rows.forEach(function(r){ if (r.parent_id != null) hasChild[r.parent_id] = 1; });
  var win = todoRangeWindow(range || 'month', today);
  var count = 0;
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (hasChild[r.id]) continue; // 只算叶子
    if (!r.done) continue;
    var rdue = todoEffDueRow(r, byId);
    // memo 语义: 只统计无截止日期的备忘录, 时间窗对它无意义
    if (filter === 'memo') {
      if (rdue) continue;
      if (r.child_due) continue; // child_due 空容器是分组壳, 不算备忘录
      count++;
      continue;
    }
    // 其它 filter: 时间窗按顶层 due_date 卡, 无 due_date 的排除
    if (!rdue) continue;
    if (win.fromDay && rdue < win.fromDay) continue;
    if (win.toDay && rdue > win.toDay) continue;
    // 空间过滤: 按 filter 判断叶子归属
    if (filter === 'today') {
      if (rdue !== today) continue;
    } else if (filter === 'overdue') {
      if (!(today && rdue < today)) continue;
    } else if (filter === 'future') {
      if (!(today && rdue > today)) continue;
    } else if (filter === 'cur') {
      if (!(today && rdue <= today)) continue;
    }
    // all / done / 其它: 只受时间窗约束
    count++;
  }
  return count;
}
// 基于可见顶层树重算 pending / overdue / memo(叶子口径, 与后端 countStats 一致)
//   叶子有效日期 = 自身 due_date 优先, 否则继承最近有日期的祖先(旧模式=顶层 due_date)
//   pending: 未完成叶子且有有效 due_date(不含备忘录)
//   overdue: 未完成叶子且有效 due_date < today
//   memo:    未完成叶子且无有效 due_date
// trees: 已按当前 _filter 过滤后的顶层数组
function todoStatsByVisible(trees, today) {
  var pending = 0, overdue = 0, memo = 0, dueToday = 0, dueFuture = 0;
  function walk(node, inheritedDue) {
    if (node.done) return;
    var own = node.due_date || inheritedDue;
    if (node.children.length > 0) {
      node.children.forEach(function(c){ walk(c, own); });
      return;
    }
    if (!own) { if (!node.child_due) memo++; return; } // child_due 空容器(分组壳)不计备忘录
    pending++;
    if (today && own < today) overdue++;
    if (today && own === today) dueToday++; // 今天到期：与逾期同一次叶子遍历，YYYY-MM-DD 字典序即日期序
    if (today && own > today) dueFuture++; // 未来到期：三段互斥且之和恒等于 pending
  }
  trees.forEach(function(root){ walk(root, root.due_date); });
  return { pending: pending, overdue: overdue, memo: memo, today: dueToday, future: dueFuture };
}
// 前端版 shiftDate: 与后端 services/todo.service.js 的 shiftDate 逻辑一致
// dueDate: YYYY-MM-DD; recurrence: 'daily'|'weekly'|'monthly'|'yearly'|'monthly_nth_weekday'
// jumpToCurrent=true 时以 todayStr 为基准找该周期最近未来日
// interval: 每隔 N 个周期; 缺省或 <1 归一为 1
// nth/weekday: 仅 monthly_nth_weekday 用; nth 1..5(5=最后一个), weekday 0..6(0=周日)
function shiftDateLocal(dueDate, recurrence, jumpToCurrent, todayStr, interval, nth, weekday) {
  var step = (interval != null && interval >= 1) ? Math.floor(interval) : 1;
  var parts = dueDate.split('-');
  var y = +parts[0], m = +parts[1], d = +parts[2];
  function clamp(yr, mo, day){ var last = new Date(Date.UTC(yr, mo, 0)).getUTCDate(); return Math.min(day, last); }
  function fmt(yr, mo, day){ return yr + '-' + (mo<10?'0':'') + mo + '-' + (day<10?'0':'') + day; }
  // 从 (year, month) 向后跨 k 个月, 返回 [newYear, newMonth]; month 从 1 起
  function addMonths(year, month, k) {
    var idx = (year * 12 + (month - 1)) + k;
    return [Math.floor(idx / 12), (idx % 12) + 1];
  }
  // 该月第 n 个 weekday 的日号; n=5 或该月不足 n 个时取该月最后一个 weekday
  function nthWeekdayOf(year, month, n, wd) {
    var first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    var firstOff = ((wd - first) + 7) % 7;
    var first1 = 1 + firstOff;
    var last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (n >= 5) {
      var lastWd = new Date(Date.UTC(year, month - 1, last)).getUTCDay();
      var lastOff = ((lastWd - wd) + 7) % 7;
      return last - lastOff;
    }
    var cand = first1 + (n - 1) * 7;
    if (cand > last) {
      var lastWd2 = new Date(Date.UTC(year, month - 1, last)).getUTCDay();
      var lastOff2 = ((lastWd2 - wd) + 7) % 7;
      return last - lastOff2;
    }
    return cand;
  }
  // ============ monthly_nth_weekday 分支 ============
  if (recurrence === 'monthly_nth_weekday') {
    var n = (nth != null && nth >= 1 && nth <= 5) ? Math.floor(nth) : null;
    var wd = (weekday != null && weekday >= 0 && weekday <= 6) ? Math.floor(weekday) : null;
    if (n == null || wd == null) return dueDate;
    if (!jumpToCurrent) {
      var mm = addMonths(y, m, step);
      return fmt(mm[0], mm[1], nthWeekdayOf(mm[0], mm[1], n, wd));
    }
    var _today = todayStr || new Date(Date.now() + 8*3600*1000).toISOString().slice(0,10);
    var _tp = _today.split('-');
    var _ty = +_tp[0], _tm = +_tp[1], _td = +_tp[2];
    var cy0 = _ty, cm0 = _tm;
    for (var i = 0; i < 240; i++) {
      var day = nthWeekdayOf(cy0, cm0, n, wd);
      if (cy0 > _ty || (cy0 === _ty && (cm0 > _tm || (cm0 === _tm && day > _td)))) {
        return fmt(cy0, cm0, day);
      }
      var _mm = addMonths(cy0, cm0, step); cy0 = _mm[0]; cm0 = _mm[1];
    }
    return fmt(cy0, cm0, nthWeekdayOf(cy0, cm0, n, wd));
  }
  if (!jumpToCurrent) {
    if (recurrence === 'daily') { var t = Date.UTC(y, m-1, d) + step * 86400000; return new Date(t).toISOString().slice(0,10); }
    if (recurrence === 'weekly') { var t2 = Date.UTC(y, m-1, d) + step * 7 * 86400000; return new Date(t2).toISOString().slice(0,10); }
    if (recurrence === 'monthly') { var mm = addMonths(y, m, step); return fmt(mm[0], mm[1], clamp(mm[0], mm[1], d)); }
    if (recurrence === 'yearly') { var ny2 = y + step; return fmt(ny2, m, clamp(ny2, m, d)); }
    return dueDate;
  }
  var today = todayStr || new Date(Date.now() + 8*3600*1000).toISOString().slice(0,10);
  var tp = today.split('-');
  var ty = +tp[0], tm = +tp[1], td = +tp[2];
  if (recurrence === 'daily') {
    if (step === 1) { var tt = Date.UTC(ty, tm-1, td) + 86400000; return new Date(tt).toISOString().slice(0,10); }
    var ms = Date.UTC(y, m-1, d);
    var target = Date.UTC(ty, tm-1, td);
    while (ms <= target) ms += step * 86400000;
    return new Date(ms).toISOString().slice(0,10);
  }
  if (recurrence === 'weekly') {
    if (step === 1) {
      var dow = new Date(Date.UTC(y, m-1, d)).getUTCDay();
      var todayMs = Date.UTC(ty, tm-1, td);
      var tdow = new Date(todayMs).getUTCDay();
      var deltaDays = (dow - tdow + 7) % 7;
      if (deltaDays === 0) deltaDays = 7;
      return new Date(todayMs + deltaDays * 86400000).toISOString().slice(0,10);
    }
    var ms2 = Date.UTC(y, m-1, d);
    var target2 = Date.UTC(ty, tm-1, td);
    while (ms2 <= target2) ms2 += step * 7 * 86400000;
    return new Date(ms2).toISOString().slice(0,10);
  }
  if (recurrence === 'monthly') {
    if (step === 1) {
      if (td < d) return fmt(ty, tm, clamp(ty, tm, d));
      var nm2 = tm===12?1:tm+1; var ny3 = tm===12?ty+1:ty;
      return fmt(ny3, nm2, clamp(ny3, nm2, d));
    }
    var cy = y, cm = m;
    while (cy < ty || (cy === ty && (cm < tm || (cm === tm && clamp(cy, cm, d) <= td)))) {
      var mm2 = addMonths(cy, cm, step); cy = mm2[0]; cm = mm2[1];
    }
    return fmt(cy, cm, clamp(cy, cm, d));
  }
  if (recurrence === 'yearly') {
    if (step === 1) {
      if (tm < m || (tm === m && td < d)) return fmt(ty, m, clamp(ty, m, d));
      return fmt(ty + 1, m, clamp(ty + 1, m, d));
    }
    var cy2 = y;
    while (cy2 < ty || (cy2 === ty && (m < tm || (m === tm && clamp(cy2, m, d) <= td)))) {
      cy2 += step;
    }
    return fmt(cy2, m, clamp(cy2, m, d));
  }
  return dueDate;
}
// 分类计数(口径跟随当前视图):
//   卡片视图(card/default): 数顶层主任务 —— 画面展示多少张主任务卡片就是多少, 一棵任务树算 1
//   其余视图(手风琴/速览/完整树/时间轴): 子任务已暴露, 数末端叶子 —— 与速览 renderTodoFlat 的叶子同口径
// 返回 { __all__: N, __none__: N, '工作': N, ... }; 仅未完成任务占计数(已完成不计)
function todoCatCounts(rows) {
  var m = { __all__: 0, __none__: 0 };
  var cardView = (typeof _todoView === 'undefined' || _todoView === 'default' || _todoView === 'card');
  if (cardView) {
    rows.forEach(function(r){
      if (r.parent_id != null) return;
      if (r.shared_cat_id != null) return; // 共享分类任务不计入个人文本分类
      if (r.done) return; // 已完成任务不占分类计数
      m.__all__++;
      if (!r.category) m.__none__++;
      else { m[r.category] = (m[r.category] || 0) + 1; }
    });
    return m;
  }
  // 叶子口径: 与速览同套叶子(todoEachLeaf; 自身或祖先完成均视为已完成);
  // 分类沿 parent 链继承、遇 child_due 容器隔断(与 todoPruneByCategory 命中口径一致)
  todoEachLeaf(todoBuildTree(rows), 'root', function(it){
    var n = it.node;
    if (it.done) return; // 已完成(含被完成祖先收编的叶子)不计
    if (n.shared_cat_id != null) return; // 共享分类不计入个人文本分类
    if (n.child_due) return; // 分组空壳无文本分类归属
    m.__all__++;
    var c = null;
    for (var cur = n; cur; cur = cur._parent){
      if (cur.child_due) break;
      if (cur.category) { c = cur.category; break; }
    }
    if (!c) m.__none__++;
    else { m[c] = (m[c] || 0) + 1; }
  });
  return m;
}
// 从 rows 提取去重排序的分类列表(仅个人文本分类, 不含共享分类)
function todoCatDistinct(rows) {
  var set = {};
  rows.forEach(function(r){ if (r.category && r.shared_cat_id == null) set[r.category] = 1; });
  return Object.keys(set).sort(function(a, b){ return a.localeCompare(b); });
}
// 重复徽章文案: recurrence + interval → "每日" / "每2周" / "每3月" / ...
//   interval 缺省或 ≤1 时省略数字: "每日" / "每周" / "每月" / "每年"
//   interval ≥2: daily→"每2天"(注意 daily 无 interval 时展示"每日", 与旧数据一致), 其它按 每N周/月/年
//   monthly_nth_weekday: 需要 nth/weekday, "每月第 N 个周 X" (N=5 显示为"最后一个")
function todoRecurLabel(recurrence, interval, nth, weekday) {
  var n = (interval != null && interval >= 1) ? Math.floor(interval) : 1;
  if (recurrence === 'daily')   return n > 1 ? ('每' + n + '天') : '每日';
  if (recurrence === 'weekly')  return n > 1 ? ('每' + n + '周') : '每周';
  if (recurrence === 'monthly') return n > 1 ? ('每' + n + '月') : '每月';
  if (recurrence === 'yearly')  return n > 1 ? ('每' + n + '年') : '每年';
  if (recurrence === 'monthly_nth_weekday') {
    var NTH = { 1:'第一个', 2:'第二个', 3:'第三个', 4:'第四个', 5:'最后一个' };
    var WD  = ['周日','周一','周二','周三','周四','周五','周六'];
    var pos = NTH[nth] || '';
    var w = (weekday != null) ? WD[weekday] : '';
    if (!pos || !w) return n > 1 ? ('每' + n + '月') : '每月';
    return n > 1 ? ('每' + n + '月的' + pos + w) : ('每月' + pos + w);
  }
  return recurrence || '';
}
// 待办弹窗: 绑定"重复"下拉与"每 N 单位"数字框、monthly_nth_weekday 双下拉的联动
//   选中"不重复" → 隐藏数字框 + 隐藏 nth/weekday
//   选中 daily/weekly/monthly/yearly → 显示数字框, 单位文案切换为 天/周/月/年
//   选中 monthly_nth_weekday → 显示数字框(单位=月) + 显示 nth/weekday 两下拉
// 幂等: __recBound 标记避免重复绑定
function todoBindRecurUI() {
  var sel = document.getElementById('tfRecur');
  if (sel && !sel.__recBound) {
    sel.__recBound = 1;
    var box = document.getElementById('tfRecurNBox');
    var unit = document.getElementById('tfRecurUnit');
    var nthWrap = document.getElementById('tfNthWrap');
    var UNITS = { daily:'天', weekly:'周', monthly:'月', monthly_nth_weekday:'月', yearly:'年' };
    sel.addEventListener('change', function(){
      var v = sel.value;
      if (box) box.style.display = v ? 'inline-flex' : 'none';
      if (unit && v) unit.textContent = UNITS[v] || '天';
      if (nthWrap) nthWrap.style.display = (v === 'monthly_nth_weekday') ? 'flex' : 'none';
    });
  }
  // child_due 勾选框独立绑定: 勾选态表单没有重复块, 但取消勾选必须立刻重新显示日期/重复块
  var cd = document.getElementById('tfChildDue');
  if (cd && !cd.__cdBound) {
    cd.__cdBound = 1;
    function syncChildDue(){
      var on = cd.checked;
      var advanced = document.querySelector('.todo-form-advanced');
      if (on && advanced) advanced.open = true;
      var dueWrap = document.getElementById('tfDueWrap');
      var dueRow = document.getElementById('tfDueRow');
      var recurWrap = document.getElementById('tfRecurWrap');
      var memoTip = document.getElementById('tfMemoTip');
      var cdTip = document.getElementById('tfChildDueTip');
      if (dueWrap) dueWrap.style.display = on ? 'none' : 'block';
      // 编辑弹窗「截止日期」label 与清空钮同行（#tfDueRow），勾选时整块隐藏（新建 sheet 无此元素）
      if (dueRow) dueRow.style.display = on ? 'none' : 'block';
      if (recurWrap) recurWrap.style.display = on ? 'none' : 'block';
      if (memoTip) memoTip.style.display = on ? 'none' : 'block';
      if (cdTip) cdTip.style.display = on ? 'block' : 'none';
      // 取消勾选(主任务/任意层子任务)后整支回到"跟随本任务日期", 本任务需要日期作锚点:
      // 空框自动填今天, 避免保存成无日期备忘录(主任务)或被"日期必填"拦截(子任务)
      if (!on) {
        var dueEl = document.getElementById('tfDue');
        if (dueEl && !dueEl.value) dueEl.value = todoTodayStr();
      }
    }
    cd.addEventListener('change', syncChildDue);
    syncChildDue();
  }
}
// 弹窗内分类下拉填充: 先清空 sel 里除固定项外的所有 option, 再插入现有分类
// currentValue 为当前任务的分类(编辑时非空); 若不在下拉列表则动态插入并选中
// opts.disableShared: 禁用共享分类选项(归属不可改)：共享分类内部任务、成员视角下别人的共享子任务
function todoFillCategoryOptions(rows, currentValue, opts) {
  opts = opts || {};
  var sel = document.getElementById('tfCatSel');
  if (!sel) return;
  // 固定两项: '' (无分类) / '__new__' (新建)
  var frag = document.createDocumentFragment();
  var optNone = document.createElement('option'); optNone.value = ''; optNone.textContent = '（无分类）'; frag.appendChild(optNone);
  var cats = todoCatDistinct(rows);
  if (currentValue && currentValue.indexOf('sc:') !== 0 && cats.indexOf(currentValue) < 0) cats.push(currentValue);
  cats.forEach(function(c){
    var o = document.createElement('option'); o.value = c; o.textContent = c; frag.appendChild(o);
  });
  var optNew = document.createElement('option'); optNew.value = '__new__'; optNew.textContent = '➕ 新建分类…'; frag.appendChild(optNew);
  // 共享分类(仅登录态页面有 _sharedCats; 免密页为空不渲染): value='sc:<catId>'
  var scs = (typeof _sharedCats !== 'undefined' && _sharedCats) ? _sharedCats : [];
  if (scs.length) {
    var og = document.createElement('optgroup');
    og.label = '👥 共享分类';
    scs.forEach(function(c){
      var o = document.createElement('option');
      o.value = 'sc:' + c.cat_id;
      o.textContent = '👥 ' + c.name + (c.role === 'owner' ? '' : ' · ' + c.owner_name);
      if (opts.disableShared) o.disabled = true;
      og.appendChild(o);
    });
    frag.appendChild(og);
  }
  sel.innerHTML = '';
  sel.appendChild(frag);
  sel.value = currentValue || '';
  // 绑定切换事件, 避免重复绑定
  if (!sel.__catBound) {
    sel.__catBound = 1;
    sel.addEventListener('change', function(){
      var input = document.getElementById('tfCatNew');
      if (!input) return;
      if (sel.value === '__new__') { input.style.display = 'block'; input.focus(); }
      else input.style.display = 'none';
    });
  }
}
// 渲染侧边分类目录 —— rows 为当前用户全部扁平待办, onSelect(key) 点击回调
// key 取值: '__all__' | '__none__' | '<分类名>'
function renderTodoDrawer(rows, onSelect) {
  var box = document.getElementById('drawerList');
  if (!box) return;
  var counts = todoCatCounts(rows);
  var cats = todoCatDistinct(rows);
  var cur = _todoCategory == null ? '__all__' : _todoCategory;
  box.innerHTML = '';

  // 时间筛选段: 页面存在 #todoFilter (主页) 时镜像其按钮进抽屉, 点击代理触发原按钮 click
  // 抽屉是全屏态下的目录, 需要把顶栏筛选也提上来, 移动端可整体在抽屉里操作
  var fbar = document.getElementById('todoFilter');
  if (fbar) {
    var section1 = document.createElement('div');
    section1.className = 'todo-drawer__section';
    var title1 = document.createElement('div'); title1.className = 'todo-drawer__section-title'; title1.innerHTML = ICONS.calendar + '时间筛选';
    section1.appendChild(title1);
    var timeCounts = todoTimeCounts(rows);
    Array.prototype.forEach.call(fbar.querySelectorAll('button[data-filter]'), function(btn){
      var key = btn.getAttribute('data-filter');
      var it = document.createElement('div');
      var isActive = btn.classList.contains('active');
      it.className = 'todo-drawer__item todo-drawer__item--time' + (isActive ? ' active' : '');
      var l = document.createElement('span'); l.className = 'todo-drawer__label'; l.textContent = btn.textContent.trim();
      var c = document.createElement('span'); c.className = 'todo-drawer__count'; c.textContent = '(' + (timeCounts[key] || 0) + ')';
      it.appendChild(l); it.appendChild(c);
      // 「全部」悬浮明细: 未完成(=计划中数量) / 备忘录 / 已完成; 三项互斥且之和等于全部
      if (key === 'all') {
        it.title = '未完成（计划中）：' + timeCounts.planned +
          '｜备忘录：' + timeCounts.memo +
          '｜已完成：' + timeCounts.done;
      }
      it.addEventListener('click', function(){
        // 触发原按钮 click, 由主页面 handler 更新 #todoFilter active + drawTree
        btn.click();
        // 抽屉里的选中态跟随重绘: 点完之后重画自己, 让 .active 落在新选的时间项
        renderTodoDrawer(rows, onSelect);
      });
      section1.appendChild(it);
    });
    box.appendChild(section1);
  }

  // 隐藏已完成段: 页面存在 #hideDone 时镜像一份, 点击代理触发原复选框 change
  var origHide = document.getElementById('hideDone');
  if (origHide) {
    var section2 = document.createElement('div');
    section2.className = 'todo-drawer__section';
    var it2 = document.createElement('label');
    it2.className = 'todo-drawer__item todo-drawer__item--hide';
    var cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = !!origHide.checked; cb.style.marginRight = '8px'; cb.style.width = 'auto';
    var lb = document.createElement('span'); lb.className = 'todo-drawer__label'; lb.textContent = '隐藏已完成';
    it2.appendChild(cb); it2.appendChild(lb);
    cb.addEventListener('change', function(){ origHide.checked = cb.checked; origHide.dispatchEvent(new Event('change')); });
    section2.appendChild(it2);
    box.appendChild(section2);
  }

  // 分类段: 原有内容, 增加分段标题
  var section3 = document.createElement('div');
  section3.className = 'todo-drawer__section';
  var title3 = document.createElement('div'); title3.className = 'todo-drawer__section-title'; title3.textContent = '📂 分类';
  section3.appendChild(title3);
  // renameFn(key)/delFn(key): 传入时该项尾部渲染 ✎ 改名 / ✕ 删除按钮
  //   (仅登录态页面定义了全局 onTodoRenameCat/onTodoDeleteCat; 免密页无此函数即无入口)
  function addItem(key, label, icon, delFn, renameFn) {
    var it = document.createElement('div');
    it.className = 'todo-drawer__item' + (cur === key ? ' active' : '');
    it.setAttribute('data-key', key);
    var l = document.createElement('span'); l.className = 'todo-drawer__label'; l.textContent = (icon ? icon + ' ' : '') + label;
    var c = document.createElement('span'); c.className = 'todo-drawer__count'; c.textContent = '(' + (counts[key] || 0) + ')';
    it.appendChild(l); it.appendChild(c);
    if (renameFn) {
      var e = document.createElement('button');
      e.className = 'todo-drawer__edit';
      e.type = 'button';
      e.textContent = '✎';
      e.title = '重命名分类';
      e.addEventListener('click', function(ev){ ev.stopPropagation(); renameFn(key); });
      it.appendChild(e);
    }
    if (delFn) {
      var d = document.createElement('button');
      d.className = 'todo-drawer__del';
      d.type = 'button';
      d.textContent = '✕';
      d.title = '删除分类（任务转为未分类）';
      d.addEventListener('click', function(ev){ ev.stopPropagation(); delFn(key); });
      it.appendChild(d);
    }
    it.addEventListener('click', function(){ if (onSelect) onSelect(key); });
    section3.appendChild(it);
  }
  addItem('__all__', '全部', '📋');
  addItem('__none__', '未分类', '📌');
  var catDelFn = (typeof onTodoDeleteCat === 'function') ? onTodoDeleteCat : null;
  var catRenameFn = (typeof onTodoRenameCat === 'function') ? onTodoRenameCat : null;
  cats.forEach(function(c){ addItem(c, c, null, catDelFn, catRenameFn); });
  box.appendChild(section3);

  // 共享分类段(仅登录态页面有 _sharedCats 数据; 免密页为空数组即不渲染)
  // key='sc:<catId>', 由 todoRowsByCategory 按 shared_cat_id 筛选; 计数为该分类下未完成的顶层任务数
  var scs = (typeof _sharedCats !== 'undefined' && _sharedCats) ? _sharedCats : [];
  if (scs.length) {
    // 一次遍历统计各共享分类未完成的顶层任务数与其中的备忘录数, 避免每个分类都 filter 全量 rows
    // 备忘录口径同时间筛选: 未完成 + 无截止日期 + 非 child_due 容器
    var scCount = {};
    var scMemo = {};
    rows.forEach(function(r){
      if (r.parent_id == null && r.shared_cat_id != null && !r.done) {
        scCount[r.shared_cat_id] = (scCount[r.shared_cat_id] || 0) + 1;
        if (!r.due_date && !r.child_due) scMemo[r.shared_cat_id] = (scMemo[r.shared_cat_id] || 0) + 1;
      }
    });
    var section4 = document.createElement('div');
    section4.className = 'todo-drawer__section';
    var title4 = document.createElement('div');
    title4.className = 'todo-drawer__section-title';
    title4.innerHTML = ICONS.users + '共享分类';
    section4.appendChild(title4);
    scs.forEach(function(c){
      var key = 'sc:' + c.cat_id;
      var it = document.createElement('div');
      it.className = 'todo-drawer__item' + (cur === key ? ' active' : '');
      var l = document.createElement('span');
      l.className = 'todo-drawer__label';
      l.innerHTML = ICONS.users + esc(c.name + (c.role === 'owner' ? '' : ' · ' + c.owner_name));
      var cc = document.createElement('span');
      cc.className = 'todo-drawer__count';
      cc.textContent = '(' + (scCount[c.cat_id] || 0) + ')';
      // 悬浮明细: 计划中(=该分类视图下"计划中"筛选数量) / 备忘录; 两者之和=括号内未完成总数
      it.title = '未完成（计划中）：' + ((scCount[c.cat_id] || 0) - (scMemo[c.cat_id] || 0)) +
        '｜备忘录：' + (scMemo[c.cat_id] || 0);
      it.appendChild(l); it.appendChild(cc);
      it.addEventListener('click', function(){ if (onSelect) onSelect(key); });
      section4.appendChild(it);
    });
    box.appendChild(section4);
  }

  var foot = document.getElementById('drawerFoot');
  if (foot) foot.textContent = '共 ' + cats.length + ' 个分类' + (scs.length ? ' · ' + scs.length + ' 个共享' : '');
}
// 时间维度计数(口径跟随当前视图):
//   卡片视图(card/default): 顶层树口径(与 todoFilterTrees 同) —— 一棵主任务树算 1, 日期取 todoRootDue
//   其余视图(手风琴/速览/完整树/时间轴): 叶子口径 —— 与速览 renderTodoFlat 暴露的叶子一一对应,
//     日期取 todoDetailEffDue(沿 parent 链继承); 桶互斥: 已完成(含祖先完成)只进 done
// 桶: 全部/计划中/今日+逾期/今日/逾期/未来/备忘录/已完成
function todoTimeCounts(rows) {
  var today = new Date(Date.now() + 8*3600*1000).toISOString().slice(0,10);
  var m = { all: 0, planned: 0, cur: 0, today: 0, overdue: 0, future: 0, memo: 0, done: 0 };
  var cardView = (typeof _todoView === 'undefined' || _todoView === 'default' || _todoView === 'card');
  if (cardView) {
    todoBuildTree(rows).forEach(function(r){
      m.all++;
      if (r.done) { m.done++; return; } // 已完成仅进 done 桶; 计划中等未完成口径不计
      if (r.due_date || r.child_due) m.planned++; // 计划中(仅未完成): 顶层自身有日期 或 child_due 容器(子任务带日期)
      var due = todoRootDue(r);
      if (!due) { if (!r.child_due) m.memo++; return; } // child_due 空容器(分组壳)不计备忘录
      if (due === today) { m.today++; m.cur++; }
      else if (due < today) { m.overdue++; m.cur++; }
      else m.future++;
    });
    return m;
  }
  // 叶子口径: 收集规则与 renderTodoFlat 完全一致(含顶层 child_due 空壳排除)
  todoEachLeaf(todoBuildTree(rows), 'root', function(it){
    var n = it.node;
    if (n.parent_id == null && !(n.children || []).length && n.child_due) return;
    m.all++;
    if (it.done) { m.done++; return; }
    var due = todoDetailEffDue(n);
    if (!due) { if (!n.child_due) m.memo++; return; } // child_due 壳(非顶层)不占备忘录
    m.planned++;
    if (due === today) { m.today++; m.cur++; }
    else if (due < today) { m.overdue++; m.cur++; }
    else m.future++;
  });
  return m;
}
// 抽屉当前是否展开(内部推导)
function todoDrawerIsOpen() {
  if (_todoDrawerOpen == null) return (typeof window !== 'undefined' && window.innerWidth > 640);
  return !!_todoDrawerOpen;
}
// 应用视图状态到 DOM: body class / 全屏容器显隐 / #todoTree 与 #todoCrumb DOM 迁移 / 视图按钮文案 / 抽屉显隐
// 传入 rows 获取函数(避免闭包捕获旧引用)与"重绘树"回调(applyTodoView 内部会最终触发 onDrawTree)
function applyTodoView(getRowsFn, onDrawTree) {
  var body = document.body;
  var fs = document.getElementById('todoFullscreen');
  var tree = document.getElementById('todoTree');
  var crumb = document.getElementById('todoCrumb');
  var fsHost = fs ? fs.querySelector('.todo-fs-main') : null;
  var drawer = document.getElementById('todoDrawer');
  var mask = document.getElementById('todoDrawerMask');
  var vBtn = document.getElementById('viewToggle');
  var vBtnFs = document.getElementById('viewSwitchBtn');
  var exitBtn = document.getElementById('exitFullscreen');
  var dBtn = document.getElementById('drawerToggle');

  // 视图按钮分工:
  //   vBtn (默认页外壳): 进入全屏, 文案 = 循环首项（账号默认视图）
  //   vBtnFs (全屏顶栏): 与分类/添加钮同款的带文字按钮, 当前视图图标 + 当前视图名, 点击在循环内前进一步
  //   exitBtn (全屏顶栏): 任意全屏态下点一下直接回默认页
  var vDefault = TODO_VIEW_LABELS[_todoViewCycle[0]] || TODO_VIEW_LABELS.card;
  if (vBtn) vBtn.innerHTML = vDefault.icon + vDefault.name;
  var vcur = TODO_VIEW_LABELS[_todoView] || TODO_VIEW_LABELS.card;
  if (vBtnFs) {
    var vi = _todoViewCycle.indexOf(_todoView);
    var vnext = TODO_VIEW_LABELS[_todoViewCycle[vi >= 0 ? (vi + 1) % _todoViewCycle.length : 0]] || TODO_VIEW_LABELS.card;
    // 固定循环图标 + 当前视图名；悬停 title / 读屏给出"下一视图"去向名
    var vico = TODO_VIEW_ICONS[_todoView] || TODO_VIEW_ICONS.card;
    vBtnFs.innerHTML = vico + '<span class="fs-segbtn-name">' + vcur.name + '</span>';
    vBtnFs.title = '切换到' + vnext.name;
    vBtnFs.setAttribute('aria-label', '切换到' + vnext.name);
    // 循环仅 1 项时没有可切换视图，隐藏图标按钮
    vBtnFs.style.display = _todoViewCycle.length > 1 ? '' : 'none';
    if (!vBtnFs.__fsBound) {
      vBtnFs.__fsBound = 1;
      bindClickBusy(vBtnFs, function(){
        swapTodoFullscreenMode(getRowsFn, onDrawTree);
        return Promise.resolve();
      });
    }
  }
  if (exitBtn) {
    if (!exitBtn.__exitBound) {
      exitBtn.__exitBound = 1;
      bindClickBusy(exitBtn, function(){
        exitTodoFullscreen(getRowsFn, onDrawTree);
        return Promise.resolve();
      });
    }
  }

  // ESC 键退出全屏(PC 端体验): 保存最新回调, 幂等绑定 document keydown 一次
  _todoEscCtx.getRows = getRowsFn;
  _todoEscCtx.onDraw = onDrawTree;
  if (!document.__todoEscBound) {
    document.__todoEscBound = 1;
    document.addEventListener('keydown', function(e){
      if (e.key !== 'Escape' && e.keyCode !== 27) return;
      // 优先关 modal: modal 用 #modalMask.show 表示打开, 之前误判 #modal 永远拿不到导致 ESC 越过 modal 直退全屏
      // pinned 仅拦截遮罩点击, ESC 仍可关闭
      var mask = document.getElementById('modalMask');
      if (mask && mask.classList.contains('show')) {
        closeModal();
        return;
      }
      // 免密协作页(/t/ /tc/)锁定全屏: 无退出入口, ESC 不退出(modal 已在上一步优先关闭)
      if (window.__todoFsLocked) return;
      if (_todoView === 'default') return; // 非全屏态且无 modal, 交还系统默认
      if (todoDrawerIsOpen() && window.innerWidth <= 640) {
        // 窄屏下抽屉浮层态优先关抽屉
        _todoDrawerOpen = false;
        try { localStorage.setItem('todoDrawer', '0'); } catch(er){}
        applyTodoView(_todoEscCtx.getRows, _todoEscCtx.onDraw);
        return;
      }
      exitTodoFullscreen(_todoEscCtx.getRows, _todoEscCtx.onDraw);
    });
  }

  // DOM 迁移: default 时 tree/crumb 回归"清单卡片"内的初始容器; 非 default 时挪到全屏容器主区域
  // 通过在页面初始位置留一个 anchor 元素 (id="todoTreeHome") 来记录初始父节点
  var home = document.getElementById('todoTreeHome');
  if (_todoView === 'default') {
    body.classList.remove('todo-fs-on');
    if (home && tree && tree.parentNode !== home) {
      if (crumb) home.appendChild(crumb);
      home.appendChild(tree);
    }
  } else {
    body.classList.add('todo-fs-on');
    if (fsHost && tree && tree.parentNode !== fsHost) {
      if (crumb) fsHost.appendChild(crumb);
      fsHost.appendChild(tree);
    }
  }

  // 抽屉: 仅在全屏态下有意义
  if (drawer) {
    if (_todoView === 'default') {
      drawer.classList.remove('open');
      drawer.classList.add('closed');
      if (mask) mask.classList.remove('show');
    } else {
      var open = todoDrawerIsOpen();
      drawer.classList.toggle('closed', !open);
      drawer.classList.toggle('open', open);
      if (mask) mask.classList.toggle('show', open && window.innerWidth <= 640);
    }
  }

  // 抽屉切换按钮: 仅在全屏态下显示
  if (dBtn) dBtn.style.display = (_todoView === 'default') ? 'none' : '';

  // 手机端全屏顶栏滚动方向隐藏/显示: 幂等绑定一次, 仅监听 .todo-fs-main 的 scroll
  // PC 端(> 640px)不生效, 靠 CSS media query 保证 sticky 只在窄屏定义
  var fsMain = fs ? fs.querySelector('.todo-fs-main') : null;
  var fsTop = fs ? fs.querySelector('.todo-fs-top') : null;
  if (fsMain && fsTop && !fsMain.__scrollHideBound) {
    fsMain.__scrollHideBound = 1;
    var lastY = 0, ticking = 0, resumeTimer = null;
    fsMain.addEventListener('scroll', function(){
      if (window.innerWidth > 640) return; // PC 不做
      if (ticking) return;
      ticking = 1;
      requestAnimationFrame(function(){
        var y = fsMain.scrollTop, dy = y - lastY;
        if (y > 40 && dy > 4) fsTop.classList.add('todo-fs-top--hidden');
        else if (dy < -4 || y <= 40) fsTop.classList.remove('todo-fs-top--hidden');
        lastY = y;
        ticking = 0;
      });
      // 停止滚动 200ms 后恢复显示
      if (resumeTimer) clearTimeout(resumeTimer);
      resumeTimer = setTimeout(function(){ fsTop.classList.remove('todo-fs-top--hidden'); }, 200);
    }, { passive: true });
  }
  // 每次切回默认页或视图变化, 强制显示顶栏(避免上次隐藏状态残留)
  if (fsTop) fsTop.classList.remove('todo-fs-top--hidden');

  // 全屏顶栏 #hideDoneFs 与页面 #hideDone 双向同步: 状态镜像 + 幂等绑定
  var hideFs = document.getElementById('hideDoneFs');
  var hideOrig = document.getElementById('hideDone');
  if (hideFs && hideOrig) {
    hideFs.checked = !!hideOrig.checked;
    if (!hideFs.__syncBound) {
      hideFs.__syncBound = 1;
      hideFs.addEventListener('change', function(){
        hideOrig.checked = hideFs.checked;
        hideOrig.dispatchEvent(new Event('change'));
      });
    }
  }

  // 触发一次树/卡片重绘 + 抽屉内容刷新
  if (typeof onDrawTree === 'function') onDrawTree();
  if (_todoView !== 'default' && typeof getRowsFn === 'function') {
    var rows = getRowsFn() || [];
    renderTodoDrawer(rows, function(key){
      _todoCategory = key === '__all__' ? null : key;
      // 分类切换后, 移动端可选择自动收起抽屉(留意: 桌面端不收, 避免视线跳)
      if (window.innerWidth <= 640) {
        _todoDrawerOpen = false;
        try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
      }
      applyTodoView(getRowsFn, onDrawTree);
    });
  }
}
// 数据变化(勾选/增删改, loadTodos 收尾)后用最新 rows 重算抽屉计数:
// applyTodoView 仅在切视图/筛选时重算抽屉, 不随 loadTodos 执行, 否则勾选后计数停在旧值(已完成仍被计数)。
// 仅全屏态且抽屉容器存在时重绘内容(不动开合状态); onSelect 复用最近一次 applyTodoView 的上下文。
function refreshTodoDrawer(rows) {
  if (_todoView === 'default') return;
  var box = document.getElementById('drawerList');
  if (!box) return;
  renderTodoDrawer(rows, function(key){
    _todoCategory = key === '__all__' ? null : key;
    if (window.innerWidth <= 640) {
      _todoDrawerOpen = false;
      try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
    }
    applyTodoView(_todoEscCtx.getRows, _todoEscCtx.onDraw);
  });
}
// 视图三态循环(旧, 已弃用): 保留以避免破坏未迁移调用点; 新按钮分工见下面三个函数
function cycleTodoView(getRowsFn, onDrawTree) {
  var next = { 'default': 'card', 'card': 'tree', 'tree': 'default' };
  _todoView = next[_todoView] || 'default';
  _todoDetailRootId = null;
  try { localStorage.setItem('todoView', _todoView); } catch(e){}
  applyTodoView(getRowsFn, onDrawTree);
}
// 默认页 → 全屏(单向进入): 目标为视图循环首项（账号默认视图）
function enterTodoFullscreen(getRowsFn, onDrawTree) {
  _todoView = _todoViewCycle[0] || 'card';
  _todoDetailRootId = null;
  try { localStorage.setItem('todoView', _todoView); } catch(e){}
  applyTodoView(getRowsFn, onDrawTree);
}
// 全屏内在视图循环内前进一步(不出全屏): 用于全屏顶栏的 viewSwitchBtn 图标按钮
function swapTodoFullscreenMode(getRowsFn, onDrawTree) {
  var idx = _todoViewCycle.indexOf(_todoView);
  _todoView = _todoViewCycle[idx >= 0 ? (idx + 1) % _todoViewCycle.length : 0] || 'card';
  _todoDetailRootId = null;
  try { localStorage.setItem('todoView', _todoView); } catch(e){}
  applyTodoView(getRowsFn, onDrawTree);
}
// 应用账号自定义视图循环(profile 到达后, 仅待办页调用): list 空/非法 = 系统三循环;
// 当前视图不在新循环内 → 落到首项(账号默认)并重绘
// enterFirst: 页面加载时传 true，兑现「进入待办时显示列表首项」：
// 全屏态一律按循环首项校正；默认页('default')不动，点视图切换进全屏时 enterTodoFullscreen 取首项。
function todoApplyViewCycle(list, getRowsFn, onDrawTree, enterFirst) {
  var cycle = Array.isArray(list) && list.length ? list : TODO_DEFAULT_VIEW_CYCLE;
  _todoViewCycle = cycle.slice();
  var toFirst = !!enterFirst && _todoView !== 'default';
  if (toFirst || _todoViewCycle.indexOf(_todoView) < 0) {
    _todoView = _todoViewCycle[0] || 'card';
    _todoDetailRootId = null;
    try { localStorage.setItem('todoView', _todoView); } catch(e){}
    if (typeof getRowsFn === 'function') applyTodoView(getRowsFn, onDrawTree);
  }
}
// 全屏 → 默认页(单向退出): 用于全屏顶栏的 exitFullscreen 按钮
function exitTodoFullscreen(getRowsFn, onDrawTree) {
  _todoView = 'default';
  _todoDetailRootId = null;
  try { localStorage.setItem('todoView', 'default'); } catch(e){}
  applyTodoView(getRowsFn, onDrawTree);
}
// 抽屉手动开合(全屏态下点 ☰ 或 ✕)
function toggleTodoDrawer(getRowsFn, onDrawTree) {
  _todoDrawerOpen = !todoDrawerIsOpen();
  try { localStorage.setItem('todoDrawer', _todoDrawerOpen ? '1' : '0'); } catch(e){}
  applyTodoView(getRowsFn, onDrawTree);
}
// 按分类预过滤行: 仅共享分类(sc:)在此按行筛(整棵树都带 shared_cat_id);
// 文本分类/未分类的树级剪枝见 todoPruneByCategory; _todoCategory 为空时原样返回
function todoRowsByCategory(rows) {
  if (_todoCategory == null || _todoCategory === '__all__') return rows;
  if (_todoCategory.indexOf('sc:') === 0) {
    var cid = Number(_todoCategory.slice(3));
    return rows.filter(function(r){ return r.shared_cat_id === cid; });
  }
  return rows;
}
// 文本分类目录下的树级剪枝:
// - 节点自身分类命中(无自身分类的跟随子任务按继承分类判定) → 整支保留;
// - child_due 节点自身不参与命中(其无分类是模式使然), 仅后代命中时作为容器保留,
//   且子女的分类继承重置(各自设分类);
// - __none__(未分类): 自身与继承分类均为空才算; 跟随有分类父任务的子任务不算
function todoPruneByCategory(trees) {
  if (_todoCategory == null || _todoCategory === '__all__') return trees;
  if (('' + _todoCategory).indexOf('sc:') === 0) return trees;
  var sel = _todoCategory;
  function prune(node, inheritedCat) {
    var ownCat = node.child_due ? null : (node.category || inheritedCat || null);
    var hit = node.child_due ? false
      : (sel === '__none__' ? !ownCat : ownCat === sel);
    if (hit) return node;
    var nextInh = node.child_due ? null : ownCat;
    if (node.children && node.children.length) {
      var kids = node.children.map(function(c){ return prune(c, nextInh); }).filter(Boolean);
      if (kids.length) return Object.assign({}, node, { children: kids });
    }
    return null;
  }
  return trees.map(function(t){ return prune(t, null); }).filter(Boolean);
}
// 速览/时间轴叶子色带用优先级: 沿链(含自身)找第一个有截止日期(due_date 非空)的节点,
// 用其优先级——跟随态子任务显示第一个有截止时间的上级; child_due 容器无日期自动跳过,
// 不会误用主任务上残留的旧优先级; 整条链都无日期(备忘录) → null 不显示色带
function todoEffPri(node) {
  var cur = node, seen = {};
  while (cur && !seen[cur.id]) {
    seen[cur.id] = 1;
    if (cur.due_date) return cur.priority != null ? cur.priority : null;
    cur = cur._parent;
  }
  return null;
}
function todoBuildTree(rows) {
  var byId = {}, roots = [];
  rows.forEach(function(r){ byId[r.id] = Object.assign({}, r, { children: [] }); });
  Object.keys(byId).forEach(function(k){
    var n = byId[k], pid = n.parent_id;
    if (pid != null && byId[pid]) byId[pid].children.push(n); else roots.push(n);
  });
  // 给每个节点挂顶层主任务指针 _root 与直接父指针 _parent(根为 null),
  // 供渲染徽章/表单门控(逐级 child_due 只看直接父)/内联添加表单读取
  // 注意: 必须用函数声明(或具名函数表达式后立即赋值给变量), 不能写 (function tag(){...});
  // 命名函数表达式的名字只在函数自身作用域可见, 外部 forEach 里调 tag 会 ReferenceError
  function tag(n, root, parent) {
    n._root = root;
    n._parent = parent || null;
    n.children.forEach(function(c){ tag(c, root, n); });
  }
  roots.forEach(function(r){ tag(r, r, null); });
  // 顶层排序: 未完成在前, 已完成(自身 done)沉底——重复任务勾出的旧周期实例不该夹在未完成任务中间。
  //   未完成组·手动模式(default): sort_order 优先(创建即同父递增、拖拽重写 0..n), 仅并列(克隆/迁移撞值)
  //     才回落到显示日期倒序(越晚越靠前, 无日期排最后); 日期模式(due_*)由 todoSortRoots 终排, 此处保持日期倒序。
  //   已完成组按完成时间倒序(刚完成在上); 同序再按 sort_order+id。
  // 注意: 未完成的 child_due 容器即使含已完成子任务仍属活跃清单, 不沉底(整清单自身勾选完成才沉)。
  // 显示日期取 todoRootDue: 旧模式=自身 due_date; 新模式=最早到期的未完成子任务
  roots.sort(function(a, b){
    if (!!a.done !== !!b.done) return a.done ? 1 : -1;
    if (a.done) {
      var aa = a.done_at || '', bb = b.done_at || '';
      if (aa !== bb) {
        if (!aa) return 1;
        if (!bb) return -1;
        return aa < bb ? 1 : -1;
      }
    } else {
      // 手动排序任何场合优先: sort_order 不同即定序, 不看日期
      if (_todoSortMode === 'default' && a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      var ad = todoRootDue(a) || '', bd = todoRootDue(b) || '';
      if (ad !== bd) {
        if (!ad) return 1;
        if (!bd) return -1;
        return ad < bd ? 1 : -1;
      }
    }
    return (a.sort_order - b.sort_order) || (a.id - b.id);
  });
  // 子任务排序(顶层卡片排序不受影响, 见上方 roots.sort):
  //   未完成在前; 手动模式(default)下 sort_order 优先(拖拽序), 仅并列(克隆/迁移撞值)才按有效截止日期
  //   升序(逾期→今天→未来, 无日期沉底); 日期模式(due_*)保持按日期升序;
  //   已完成沉底, 内部按完成时间倒序(刚完成在上), 无完成日期再回退创建序。
  // 旧模式子任务均无自身日期, effDue 沿父链继承到同一日期, 恒走回退键 = 原创建序, 行为不变。
  function childCmp(a, b){
    if (!!a.done !== !!b.done) return a.done ? 1 : -1;
    if (!a.done) {
      // 手动排序任何场合优先: sort_order 不同即定序, 不看日期
      if (_todoSortMode === 'default' && a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      var ad = todoEffDueRow(a, byId) || '', bd = todoEffDueRow(b, byId) || '';
      if (ad !== bd) {
        if (!ad) return 1;
        if (!bd) return -1;
        return ad < bd ? -1 : 1;
      }
    } else {
      var aa = a.done_at || '', bb = b.done_at || '';
      if (aa !== bb) {
        if (!aa) return 1;
        if (!bb) return -1;
        return aa < bb ? 1 : -1;
      }
    }
    return (a.sort_order - b.sort_order) || (a.id - b.id);
  }
  function sortRec(list){
    list.forEach(function(n){
      n.children.sort(childCmp);
      sortRec(n.children);
    });
  }
  sortRec(roots);
  return roots;
}
// 子树是否仍进行中（完成节点代表整枝结束，后代状态仅保留、不参与未完成展示）
function todoSubtreePending(node){
  return !node.done;
}
// 有效完成态：自身 done，或任一祖先已完成（祖先完成则整枝都属于完成，子孙不再算作未完成）
function todoEffDone(node){
  for (var n = node; n; n = n._parent) { if (n.done) return true; }
  return false;
}
// 按 shared_cat_id 查我加入的共享分类(名称/角色/主人名); 免密页无 _sharedCats → null
function todoSharedCat(catId) {
  var scs = (typeof _sharedCats !== 'undefined' && _sharedCats) ? _sharedCats : [];
  return scs.filter(function(c){ return c.cat_id === catId; })[0] || null;
}
var _todoCollapsed = {}; // id -> true 折叠状态（手风琴 + 详情子树共用，前端会话内保留，默认展开）
// 完整树【主列表】专用折叠态：id->true/false 为用户显式选择；未登记的有子女节点默认折叠。
// 不与 _todoCollapsed 合用：手风琴默认展开，且页面式详情里的子树始终默认展开（isDetail 分支）。
var _todoTreeCollapsed = {};
function renderTodoTree(container, trees, opts) {
  opts = opts || {};
  var today = opts.today || '';
  container.innerHTML = '';
  // opts.startDepth: 首层节点渲染时的 depth (默认 0); 用于详情页跳过 root 时把 root 的 children 视作首层
  // opts.forcedRootDue: 显式指定的顶层截止日期(供 startDepth>0 用, 因为首层不再是根节点)
  function walk(node, depth, rootDue) {
    if (opts.hideDone && !todoSubtreePending(node)) return null;
    // onlyDone(从"已完成"筛选进入详情): 只保留已完成节点;
    // 未完成节点仅当其后代表现过已完成项时保留为分组容器, 否则整枝隐藏
    if (opts.onlyDone && !node.done && !todoSubtreeDoneInfo(node).any) return null;
    // 有效截止日期：自身 due_date 优先，否则继承祖先（rootDue）。
    // 旧模式子任务自身无日期 → 继承顶层；新模式(child_due)子任务有自身日期 → 使用自身。
    // 详情页（显式传 forcedRootDue）首层是 root 的直接子任务，rootDue 由 forcedRootDue 兜底，
    // 否则 depth=0 取到子任务自身 null 会让孙任务继承到 null 被判成备忘录而不显示勾选框。
    var isDetail = Object.prototype.hasOwnProperty.call(opts, 'forcedRootDue');
    var effDue = node.due_date || rootDue;
    var isGhost = node._ghost === 1;
    // A 方案：真顶层主任务（非详情子树）卡片化，等级由顶部色带编码（与卡片视图同源）
    var cardRoot = depth === 0 && !isDetail;
    var rootPri = cardRoot ? todoRootPri(node) : null;
    var wrap = document.createElement('div');
    // bandcard 是卡片容器(白底/圆角), 恒加; pri-X 仅在有代表优先级时追加顶部色带
    wrap.className = 'todo-node' + (cardRoot ? ' todo-bandcard' + (rootPri != null ? ' pri-' + rootPri : '') : '')
      + (cardRoot && node.child_due ? ' cd-on' : '');
    if (cardRoot) {
      var bandEl = document.createElement('div');
      bandEl.className = 'todo-card__band';
      wrap.appendChild(bandEl);
    }
    wrap.setAttribute('data-depth', depth);
    wrap.setAttribute('data-id', node.id);
    wrap.style.setProperty('--depth', depth);

    var row = document.createElement('div');
    // is-root 仅真顶层主任务行(cardRoot); 详情首层是子任务不挂(否则露出 is-root 的品牌紫左条)。
    // 详情·各自截止: 自身有截止日期且有优先级的子任务才在本行挂左色带;
    // 旧模式详情(日期锚点在主任务)/无日期备忘录/视图2暴露的子任务均不挂
    var detailChildBand = isDetail && node._root && !!node._root.child_due && !!node.due_date && node.priority != null;
    row.className = 'todo-row'
      + (detailChildBand ? ' todo-row--priband pri-' + node.priority : '')
      + (node.done ? ' is-done' : '')
      + (cardRoot ? ' is-root' : '');
    row.style.setProperty('--depth', depth);
    var hasChildren = node.children.length > 0;
    // 折叠态分流：完整树主列表默认折叠(未显式操作过的有子女节点)，用户选择记 _todoTreeCollapsed；
    // 详情子树(isDetail)读 _todoCollapsed、默认展开，保持进详情即见全部子任务
    function nodeCollapsed() {
      if (!hasChildren) return false;
      if (isDetail) return !!_todoCollapsed[node.id];
      return Object.prototype.hasOwnProperty.call(_todoTreeCollapsed, node.id)
        ? !!_todoTreeCollapsed[node.id] : true;
    }
    function setNodeCollapsed(v) {
      if (isDetail) _todoCollapsed[node.id] = v;
      else _todoTreeCollapsed[node.id] = v;
    }

    // 折叠三角
    var caret = document.createElement('span');
    // 真顶层主任务的折叠移到行右侧(防与勾选误触); 左侧三角仅留不可点对齐占位
    // 仅手机端把根主任务折叠移到右侧; PC 保持左侧三角不变
    var caretMoveRight = cardRoot && window.matchMedia && window.matchMedia('(max-width:640px)').matches;
    caret.className = 'todo-caret' + ((hasChildren && !caretMoveRight) ? '' : ' leaf') + (nodeCollapsed() ? ' collapsed' : '');
    caret.textContent = '▼';
    row.appendChild(caret);

    // 备忘录子任务（自身与祖先均无有效截止日期）不显示完成按钮
    var isMemoChild = !effDue && (depth > 0 || Object.prototype.hasOwnProperty.call(opts, 'forcedRootDue'));
    if (!isMemoChild && !isGhost) {
      // 圆形勾选框（点击立即禁用防重，onToggle 完成后由重绘替换掉本按钮）
      var check = document.createElement('button');
      check.type = 'button';
      check.className = 'todo-check' + (node.done ? ' done' : '');
      check.title = node.done ? '取消完成' : '标记完成';
      if (opts.onToggle) check.addEventListener('click', async function(e){
        e.stopPropagation();
        if (check.disabled) return;
        // 重复任务从未完成→完成: 由页面侧弹选择器决定 jumpToCurrent
        // 旧模式重复在顶层; 新模式(child_due)重复可在叶子子任务上, 哪个节点有 recurrence 就弹哪个
        if (node.recurrence && !node.done && opts.onToggleRecur) {
          opts.onToggleRecur(node);
          return;
        }
        check.disabled = true;
        check.setAttribute('data-busy', '1');
        try { await opts.onToggle(node, !node.done); }
        finally { check.disabled = false; check.removeAttribute('data-busy'); }
      });
      row.appendChild(check);
    }

    // 子任务不挂优先级圆点（等级只由主任务色带表达；速览/时间轴才显示子任务各自色带）

    // 主体：标题 + 元信息
    var main = document.createElement('div');
    main.className = 'todo-main';
    var title = document.createElement('div');
    title.className = 'todo-title';
    // 共享图标：根任务(depth0)或共享叶子(无子女)标题前加人群图标; 中间分组的深层挂载交给 meta 芯片; 个人任务不显示
    var titleShared = node.shared_cat_id != null && (depth === 0 || !hasChildren);
    title.innerHTML = (isGhost ? ICONS.lock : (titleShared ? ICONS.users : '')) + esc(node.title);
    if (isGhost) title.style.color = 'var(--faint)';
    if (hasChildren) {
      var lc = todoLeafCount(node);
      // total=0 = 整支已完成结算, 不再显示进度
      if (lc.total > 0) {
        var cnt = document.createElement('span');
        cnt.className = 'todo-count';
        cnt.textContent = '(' + lc.done + '/' + lc.total + ')';
        title.appendChild(cnt);
      }
    }
    main.appendChild(title);
    var meta = document.createElement('div');
    meta.className = 'todo-meta';
    // child_due 模式标识: 统一放 meta 行首(行级 flex 项在手机窄行会被 4 个操作钮挤垮标题列);
    // 真顶层根=实心贴, 中间层分组(含详情页 depth0 的子任务)=描边胶囊
    var cdRealRoot = depth === 0 && !isDetail;
    if (node.child_due) {
      var cdMark = document.createElement('span');
      cdMark.className = cdRealRoot ? 'todo-cd-tag' : 'todo-chip cd-sub';
      cdMark.innerHTML = ICONS.branch + '各自截止';
      meta.appendChild(cdMark);
    }
    if (node.category) {
      var cc = document.createElement('span'); cc.className = 'todo-metatxt todo-cat-chip'; cc.textContent = node.category; meta.appendChild(cc);
    }
    // 行级挂载共享分类(个人树深层挂载): 仅中间分组节点(有子女)在此补人群分类名胶囊;
    // 共享叶子已在标题前缀显示图标(见 titleShared), 不在此重复; 整树共享由顶层标题表达, 行内不重复
    if (hasChildren && node.shared_cat_id != null && !(node._root && node._root.shared_cat_id != null)) {
      var scNode = todoSharedCat(node.shared_cat_id);
      var scChip = document.createElement('span');
      scChip.className = 'todo-metatxt todo-cat-chip';
      scChip.innerHTML = ICONS.users + esc(scNode ? scNode.name : '共享分类');
      if (scNode && scNode.owner_name) scChip.title = '共享分类 · ' + scNode.owner_name;
      meta.appendChild(scChip);
    }
    // 完整树顶层同卡片视图(todoRootDue)；其余节点只显示自身日期。
    // 跟随父级的任务不重复挂 chip；effDue 仍用于勾选/排序等业务判断。
    var chipDue = isGhost ? null : ((!isDetail && depth === 0) ? todoRootDue(node) : node.due_date);
    var dueChip = todoDueChip(chipDue, today, node.done, (!isDetail && depth === 0 && node.child_due) ? ICONS.child_due_frame : null);
    if (dueChip) {
      var dc = document.createElement('span');
      dc.className = dueChip.cls;
      if (chipDue) dc.title = chipDue; // 悬浮给完整日期(逾期只显示天数时补信息)
      dc.innerHTML = dueChip.html;
      meta.appendChild(dc);
    }
    // 闹钟: 谁绑定显示在谁的行(自身 alarm_minute); 过期/已完成/祖先完成由 helper 过滤
    if (todoAlarmTriggerMs(node, effDue) != null) meta.appendChild(todoAlarmChipEl(Number(node.alarm_minute)));
    // 重复徽章: 哪个节点设了重复就显示在哪个节点(旧模式仅顶层; 新模式可在叶子子任务上)
    if (node.recurrence) {
      var rc = document.createElement('span');
      rc.className = 'todo-metatxt';
      rc.innerHTML = ICONS.repeat + esc(todoRecurLabel(node.recurrence, node.recur_interval, node.recur_nth, node.recur_weekday));
      meta.appendChild(rc);
    }
    // 完成时间 chip：已完成且有完成日期时显示
    if (node.done && node.done_at) {
      var doneC = document.createElement('span');
      doneC.className = 'todo-metatxt';
      doneC.innerHTML = ICONS.check_circle + '完成于 ' + esc(node.done_at);
      meta.appendChild(doneC);
    }
    if (meta.childNodes.length) main.appendChild(meta);
    if (node.note) {
      var noteEl = document.createElement('div');
      // 备注一律单行省略（完整树 / 详情子任务列表均同主任务卡片口径），完整内容点进任务详情查看
      noteEl.className = 'todo-note todo-note--clip';
      noteEl.textContent = node.note;
      main.appendChild(noteEl);
    }
    row.appendChild(main);

    // 行内操作
    if (!opts.readOnly && !isGhost) {
      var ops = document.createElement('div');
      ops.className = 'todo-ops';
      // 子任务拖拽手柄：按住手柄拖动排序（手柄上禁用触摸滚动，规避移动端争抢）
      // 规则: "真顶层任务(顶层清单/完整树的 depth 0)"不给手柄, 但详情页里的 depth 0 其实是 root 的直接子任务
      // 判据: opts.forcedRootDue key 是否显式设置(详情页调用时会设, 无论值是不是 null); 用 hasOwnProperty 严判避免误伤备忘录清单
      var dragHandle = null;
      var isDetailChild = Object.prototype.hasOwnProperty.call(opts, 'forcedRootDue');
      var isRealRoot = depth === 0 && !isDetailChild;
      if (opts.onReorder && !isRealRoot) {
        dragHandle = document.createElement('button');
        dragHandle.type = 'button'; dragHandle.className = 'todo-op todo-drag'; dragHandle.title = '拖动排序';
        dragHandle.innerHTML = ICONS.drag;
        ops.appendChild(dragHandle);
      }
      // 添加子任务: 详情式（mountDetailAdder），同卡片视图详情
      if (opts.onAddChildSubmit) {
        var b1 = mkOp(ICONS.plus, '添加子任务', function(){
          todoOpenDetailAdder(wrap, node, function(payload){ return opts.onAddChildSubmit(node, payload); }, opts.onAddForRoot);
        });
        ops.appendChild(b1);
      }
      // 眼睛恒为「查看详情」弹层(onDetail/onEdit), 与卡片视图同一画面; 主体点击才走 onEnter 页面式详情
      if (opts.onDetail || opts.onEdit) {
        var b2 = mkOp(ICONS.view, '查看详情', function(){ (opts.onDetail || opts.onEdit)(node); });
        ops.appendChild(b2);
      }
      // 分享单元是整棵顶层清单(后端仅允许 parent_id==null), 不能只看渲染深度:
      // 详情页用 root.children 重新起渲(startDepth=0), 子任务 depth 也是 0, 会误显示本按钮
      if (opts.onShare && depth === 0 && node.parent_id == null) { var b3 = mkOp(ICONS.share, '协作链接', function(){ opts.onShare(node); }); ops.appendChild(b3); }
      if (opts.onDel)      { var b4 = mkOp(ICONS.trash, '删除',       function(){ opts.onDel(node); }, 'danger'); ops.appendChild(b4); }
      // 手机完整树: 操作收进「⋯」弹层(桌面/详情子树 CSS 隐藏此钮, 操作钮原样常显)
      if (ops.childNodes.length) {
        // 手机端根主任务: 折叠/展开子任务常驻操作区最右(⋯ 之前), 与左侧勾选物理远离防误触
        if (caretMoveRight && hasChildren) {
          var bFold = mkOp(ICONS.chevron, nodeCollapsed() ? '展开子任务' : '折叠子任务', function(){
            var collapsedNow = !nodeCollapsed();
            setNodeCollapsed(collapsedNow);
            bFold.classList.toggle('is-collapsed', collapsedNow);
            bFold.title = collapsedNow ? '展开子任务' : '折叠子任务';
            bFold.setAttribute('aria-label', bFold.title);
            childBox.classList.toggle('collapsed', collapsedNow);
          });
          bFold.classList.add('todo-fold');
          if (nodeCollapsed()) bFold.classList.add('is-collapsed');
          ops.appendChild(bFold);
        }
        var bMore = mkOp(ICONS.more, '更多操作', function(){ todoOpMenuToggle(row, ops); });
        bMore.classList.add('todo-more');
        ops.appendChild(bMore);
        row.appendChild(ops);
      }
      // 手柄插入后再绑定拖拽
      if (dragHandle) todoBindDrag(dragHandle, wrap, node, opts);
    }
    wrap.appendChild(row);

    var childBox = document.createElement('div');
    childBox.className = 'todo-children' + (nodeCollapsed() ? ' collapsed' : '');
    node.children.forEach(function(c){ var el = walk(c, depth + 1, effDue); if (el) childBox.appendChild(el); });
    wrap.appendChild(childBox);
    // 底部常驻「添加子任务」（同卡片视图详情）；叶子点 ＋ 时动态挂载
    if (hasChildren && opts.onAddChildSubmit) {
      mountDetailAdder(childBox, node, function(payload){ return opts.onAddChildSubmit(node, payload); }, opts.onAddForRoot);
    }

    // 手风琴式分工：点小三角展开/折叠子任务；点主体(标题/meta/备注)弹任务详情
    // (根主任务三角已移右侧, 左侧占位不绑点击)
    if (hasChildren && !caretMoveRight) {
      caret.style.cursor = 'pointer';
      caret.addEventListener('click', function(e){
        e.stopPropagation();
        var collapsedNow = !nodeCollapsed();
        setNodeCollapsed(collapsedNow);
        caret.classList.toggle('collapsed', collapsedNow);
        childBox.classList.toggle('collapsed', collapsedNow);
      });
    }
    // 顶层主任务主体点击进页面式详情；中间层/叶子仍打开信息弹窗
    var _enterRoot = depth === 0 && !isDetail && !!opts.onEnter;
    var actFn = _enterRoot ? opts.onEnter : (opts.onDetail || opts.onEdit);
    if (actFn) {
      main.style.cursor = 'pointer';
      main.addEventListener('click', function(e){
        e.stopPropagation();
        actFn(node);
      });
    }
    return wrap;
  }
  function mkOp(icon, title, fn, extraClass) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'todo-op' + (extraClass ? ' ' + extraClass : ''); b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = icon;
    b.addEventListener('click', function(e){ e.stopPropagation(); fn(); });
    return b;
  }
  var any = false;
  var startDepth = opts.startDepth || 0;
  // 顶层任务的继承日期: 优先 opts.forcedRootDue(详情页明确传入); 否则用顶层自身 due_date
  // 不能传 todoRootDue(子树最小日期): 否则新模式下无自身日期的子任务会错误继承兄弟的日期
  trees.forEach(function(t){ var el = walk(t, startDepth, opts.forcedRootDue != null ? opts.forcedRootDue : t.due_date); if (el) { container.appendChild(el); any = true; } });
  if (!any) {
    // 详情页显式传 emptyHtml('' = 不挂空态): 底部 after() 已挂常驻「添加子任务」框,
    // 主列表口径的"点击上方按钮新建"在详情里没有对应入口, 会与下方输入框自相矛盾
    if (opts.emptyHtml != null) container.innerHTML = opts.emptyHtml;
    else container.innerHTML = opts.onlyDone
      ? '<div class="todo-empty">暂无已完成子任务</div>'
      : '<div class="todo-empty">🎉 暂无待办，点击上方按钮新建</div>';
  }
  // 进程重建首帧: 自动展开切后台前打开的快捷"添加子任务"内联框(openInlineAddChild 内部回填草稿)
  todoRestoreInlineAdd(container);
}
// 手风琴专用截止日期 chip（手机空间有限的精简口径）:
// 未完成逾期=红"逾期 N 天"; 其余 label 复用 todoDateLabel——今天/明天/后天、本周X、
// 本年 MM/DD、跨年 YY/MM/DD；配色同卡片视图(今天紫、明天/后天/本周X琥珀)；
// 不显示"N天后"、不带日历图标；已完成恒中性。无日期返回 null。
function todoAccDueChip(dueDate, today, done) {
  if (!dueDate) return null;
  var diff = todoDateDiff(dueDate, today);
  if (!done && diff != null && diff < 0) {
    return { cls: 'todo-chip due overdue', html: '逾期 ' + (-diff) + ' 天' };
  }
  var label = todoDateLabel(dueDate, today);
  // 配色与卡片视图 todoDueChip 对齐：今天=today 紫；明天/后天/本周X=soon 琥珀；其余中性灰
  var cls = 'todo-chip due';
  if (!done && diff === 0) cls += ' today';
  else if (!done && (diff === 1 || label === '后天' || label.charAt(0) === '本')) cls += ' soon';
  return { cls: cls, html: esc(label) };
}
// 手风琴视图：仪表盘式圆点行（行间细分隔线、无卡片框），悬停浮现操作组；
// opts 契约与 renderTodoTree 完全一致（today/onToggle/onAddChildSubmit/onReorder/onDel/onShare/onDetail/readOnly/onlyDone/forcedRootDue/startDepth）
// 手风琴视图级工具条（仅展开今日 / 全部折叠；手机端显示、PC 由 CSS 隐藏）：纯视图态折叠，不发请求、不整树重绘。
// 抽成模块级供未分组渲染与按日分组渲染共用，保证一个手风琴视图只建一个条；
// querySelectorAll 深度扫描 .todo-bandcard，按日分组时卡片在各组体内部也能命中。
function todoBuildAccBar(container, rootMap, today) {
  var accBar = document.createElement('div');
  accBar.className = 'todo-acc-bar';
  var accBtnToday = document.createElement('button');
  accBtnToday.type = 'button';
  accBtnToday.className = 'todo-acc-bar__btn';
  accBtnToday.textContent = '仅展开今日';
  var accBtnFold = document.createElement('button');
  accBtnFold.type = 'button';
  accBtnFold.className = 'todo-acc-bar__btn';
  accBtnFold.textContent = '全部折叠';
  accBar.appendChild(accBtnToday);
  accBar.appendChild(accBtnFold);
  container.appendChild(accBar);
  function applyAccFolds(onlyToday) {
    Array.prototype.forEach.call(container.querySelectorAll('.todo-bandcard'), function (wrap) {
      var caretBtn = wrap.querySelector('.todo-acc__caret');
      var kids = wrap.querySelector('.todo-acc__kids');
      // solo 组 caret 是 leaf 占位、kids 不可折叠，跳过
      if (!caretBtn || caretBtn.classList.contains('leaf') || !kids) return;
      var id = wrap.getAttribute('data-id');
      var fold = onlyToday ? !todoSubtreeDueToday(rootMap[id], today) : true;
      _todoCollapsed[id] = fold;
      caretBtn.classList.toggle('is-collapsed', fold);
      kids.classList.toggle('collapsed', fold);
    });
  }
  accBtnToday.addEventListener('click', function () { applyAccFolds(true); });
  accBtnFold.addEventListener('click', function () { applyAccFolds(false); });
}
function renderTodoAccordion(container, trees, opts) {
  opts = opts || {};
  var today = opts.today || '';
  container.innerHTML = '';
  // 详情态（forcedRootDue 显式传入，同老树判定）
  var isDetail = Object.prototype.hasOwnProperty.call(opts, 'forcedRootDue');
  // 顶层 root 映射：供工具条按 id 取节点判「今天到期」
  var rootMap = {};

  // 手机端快捷工具条（PC CSS 隐藏）：纯视图态折叠，不发请求、不整树重绘。
  // 按日分组(insideDueGroup)时工具条由 todoRenderGroupedByDue 在最外层统一建，组体子渲染不重复建。
  if (!isDetail && !opts.insideDueGroup) todoBuildAccBar(container, rootMap, today);

  // 悬停操作组：拖拽(可选) / 添加子任务 / 详情 / 协作(仅顶层) / 删除 / 更多(手机弹层)
  function buildOps(node, depth, rowEl, onAddClick) {
    if (opts.readOnly || node._ghost === 1) return null;
    var opsEl = document.createElement('div');
    opsEl.className = 'todo-ops';
    var dragHandle = null;
    var isRealRoot = depth === 0 && !isDetail;
    if (opts.onReorder && !isRealRoot) {
      dragHandle = document.createElement('button');
      dragHandle.type = 'button'; dragHandle.className = 'todo-op todo-drag'; dragHandle.title = '拖动排序';
      dragHandle.innerHTML = ICONS.drag;
      opsEl.appendChild(dragHandle);
    }
    if (opts.onAddChildSubmit) {
      var b1 = document.createElement('button');
      b1.type = 'button'; b1.className = 'todo-op'; b1.title = '添加子任务'; b1.innerHTML = ICONS.plus;
      b1.addEventListener('click', function(e){
        e.stopPropagation();
        onAddClick();
      });
      opsEl.appendChild(b1);
    }
    // 眼睛恒为「查看详情」弹层(onDetail/onEdit), 与卡片视图同一画面; 整行/标题点击才走 onEnter 页面式详情
    if (opts.onDetail || opts.onEdit) {
      var b2 = document.createElement('button');
      b2.type = 'button'; b2.className = 'todo-op'; b2.title = '查看详情'; b2.innerHTML = ICONS.view;
      b2.addEventListener('click', function(e){
        e.stopPropagation();
        (opts.onDetail || opts.onEdit)(node);
      });
      opsEl.appendChild(b2);
    }
    if (opts.onShare && depth === 0 && node.parent_id == null) {
      var b3 = document.createElement('button');
      b3.type = 'button'; b3.className = 'todo-op'; b3.title = '协作链接'; b3.innerHTML = ICONS.share;
      b3.addEventListener('click', function(e){
        e.stopPropagation(); opts.onShare(node);
      });
      opsEl.appendChild(b3);
    }
    if (opts.onDel) {
      var b4 = document.createElement('button');
      b4.type = 'button'; b4.className = 'todo-op danger'; b4.title = '删除'; b4.innerHTML = ICONS.trash;
      b4.addEventListener('click', function(e){
        e.stopPropagation(); opts.onDel(node);
      });
      opsEl.appendChild(b4);
    }
    if (opsEl.childNodes.length) {
      var bMore = document.createElement('button');
      bMore.type = 'button'; bMore.className = 'todo-op todo-more'; bMore.title = '更多操作'; bMore.innerHTML = ICONS.more;
      bMore.addEventListener('click', function(e){
        e.stopPropagation(); todoOpMenuToggle(rowEl, opsEl);
      });
      opsEl.appendChild(bMore);
    }
    return opsEl.childNodes.length ? opsEl : null;
  }

  // 叶子行：勾选圆 + 标题 + 悬停操作组 + 逾期日期
  function leafNode(node, depth, effDue) {
    var wrap = document.createElement('div');
    wrap.className = 'todo-node todo-acc';
    wrap.setAttribute('data-depth', depth);
    wrap.setAttribute('data-id', node.id);
    // 备忘录子任务（自身与祖先均无有效日期）不显示勾选框
    var isMemoChild = !effDue && (depth > 0 || isDetail);
    var showDone = todoEffDone(node); // 祖先已完成时整枝按完成展示
    var rowEl = document.createElement('div');
    rowEl.className = 'todo-acc__leafrow' + (showDone ? ' done' : '');
    if (!isMemoChild) {
      var check = document.createElement('button');
      check.type = 'button'; check.className = 'todo-check' + (showDone ? ' done' : '');
      check.title = node.done ? '取消完成' : (showDone ? '已随上级完成' : '标记完成');
      if (opts.onToggle) check.addEventListener('click', async function(e){
        e.stopPropagation();
        if (check.disabled) return;
        // 仅随上级完成：不能在此单独勾选/取消，先取消上级完成
        if (showDone && !node.done) return;
        if (node.recurrence && !node.done && opts.onToggleRecur) { opts.onToggleRecur(node); return; }
        check.disabled = true; check.setAttribute('data-busy', '1');
        try { await opts.onToggle(node, !node.done); }
        finally { check.disabled = false; check.removeAttribute('data-busy'); }
      });
      rowEl.appendChild(check);
    }
    // 叶子行不挂优先级圆点（等级只由主任务色带表达）
    var nameEl = document.createElement('span');
    nameEl.className = 'todo-acc__leafname';
    // 共享叶子标题前缀人群图标（各自截止容器下的共享子任务走此 leafNode，判叶子自身列）
    nameEl.innerHTML = (node.shared_cat_id != null ? ICONS.users : '') + esc(node.title);
    nameEl.addEventListener('click', function(e){
      e.stopPropagation();
      if (opts.onDetail || opts.onEdit) (opts.onDetail || opts.onEdit)(node);
    });
    rowEl.appendChild(nameEl);
    var opsEl = buildOps(node, depth, rowEl, function(){
      todoOpenDetailAdder(wrap, node, function(payload){ return opts.onAddChildSubmit(node, payload); }, opts.onAddForRoot);
    });
    if (opsEl) rowEl.appendChild(opsEl);
    // 日期 chip 同卡片视图（逾期红/今天紫/未来灰 N天后）；跟随上级时无自身日期不显示
    var leafChip0 = todoAccDueChip(node.due_date, today, showDone);
    if (leafChip0) {
      var dEl = document.createElement('span');
      dEl.className = leafChip0.cls; dEl.title = node.due_date;
      dEl.innerHTML = leafChip0.html;
      rowEl.appendChild(dEl);
    }
    // 闹钟: 谁绑定显示在谁的叶子行; showDone(含随上级完成)/过期由 helper 过滤
    if (todoAlarmTriggerMs(node, effDue) != null) rowEl.appendChild(todoAlarmChipEl(Number(node.alarm_minute)));
    wrap.appendChild(rowEl);
    // 拖拽绑定（手柄 PC；手机长按整行，手柄已隐藏）
    if (!opts.readOnly && opts.onReorder) {
      var handle = opsEl ? opsEl.querySelector('.todo-drag') : null;
      if (handle) todoBindDrag(handle, wrap, node, opts);
      else todoBindDrag(rowEl, wrap, node, opts);
    }
    return wrap;
  }

  function walk(node, depth, rootDue) {
    if (opts.hideDone && !todoSubtreePending(node)) return null;
    // onlyDone：只留已完成节点（与老树同口径）
    if (opts.onlyDone && !node.done && !todoSubtreeDoneInfo(node).any) return null;
    var effDue = node.due_date || rootDue;
    var isGhost = node._ghost === 1;
    // 顶层主任务无子任务 → solo 组（标题行 + 子位自身行，同仪表盘）；中间层叶子仍走叶子行
    var solo = node.children.length === 0 && depth === 0 && !isDetail;
    if (node.children.length === 0 && !solo) return leafNode(node, depth, effDue);

    // A 方案：真顶层主任务（非详情子树）卡片化，等级由顶部色带编码（与卡片视图同源）
    var cardRoot = depth === 0 && !isDetail;
    var rootPri = cardRoot ? todoRootPri(node) : null;
    if (cardRoot) rootMap[node.id] = node;
    var wrap = document.createElement('div');
    // bandcard 是卡片容器(白底/圆角), 恒加; pri-X 仅在有代表优先级时追加顶部色带
    wrap.className = 'todo-node todo-acc' + (cardRoot ? ' todo-bandcard' + (rootPri != null ? ' pri-' + rootPri : '') : '')
      + (cardRoot && node.child_due ? ' cd-on' : '');
    wrap.setAttribute('data-depth', depth);
    wrap.setAttribute('data-id', node.id);
    if (cardRoot) {
      var bandEl = document.createElement('div');
      bandEl.className = 'todo-card__band';
      wrap.appendChild(bandEl);
    }
    var rowEl = document.createElement('div');
    // 顶层主任务(非详情态)加 root 修饰，与中间层分组行拉开层级
    rowEl.className = 'todo-acc__row' + (cardRoot ? ' todo-acc__row--root' : '');
    // 顶层主行整行点击进页面式详情（caret 折叠、操作组各自 stopPropagation）
    if (cardRoot && opts.onEnter && !isGhost) {
      rowEl.style.cursor = 'pointer';
      rowEl.addEventListener('click', function(e){
        if (e.target.closest('.todo-acc__caret, .todo-ops')) return;
        opts.onEnter(node);
      });
    }
    var folded = !!_todoCollapsed[node.id];
    var caret = document.createElement('button');
    caret.type = 'button';
    caret.className = 'todo-acc__caret' + (solo ? ' leaf' : (folded ? ' is-collapsed' : ''));
    // solo 占位保留「•」；可折叠组用细线 SVG chevron 替代字符 ▼
    if (solo) caret.textContent = '•';
    else caret.innerHTML = ICONS.chevron;
    if (!solo) caret.addEventListener('click', function(e){
      e.stopPropagation();
      _todoCollapsed[node.id] = !_todoCollapsed[node.id];
      caret.classList.toggle('is-collapsed');
      kidsEl.classList.toggle('collapsed');
    });
    rowEl.appendChild(caret);
    // 子任务不挂优先级圆点（等级只由主任务色带表达）
    var nameEl = document.createElement('span');
    nameEl.className = 'todo-acc__name';
    nameEl.innerHTML = (isGhost ? ICONS.lock : (depth === 0 && node.shared_cat_id != null ? ICONS.users : '')) + esc(node.title);
    if (isGhost) nameEl.style.color = 'var(--faint)';
    nameEl.addEventListener('click', function(e){
      e.stopPropagation();
      var _go = cardRoot ? (opts.onEnter || opts.onDetail || opts.onEdit) : (opts.onDetail || opts.onEdit);
      if (_go) _go(node);
    });
    rowEl.appendChild(nameEl);
    // 「各自截止」（child_due）小图标，悬浮给说明
    if (node.child_due) {
      var cdEl = document.createElement('span');
      cdEl.className = 'todo-acc__cdmark'; cdEl.title = '子任务各自设置截止日期';
      cdEl.innerHTML = ICONS.branch;
      rowEl.appendChild(cdEl);
    }
    if (node.recurrence) {
      var repEl = document.createElement('span');
      repEl.className = 'todo-metatxt';
      repEl.innerHTML = ICONS.repeat + esc(todoRecurLabel(node.recurrence, node.recur_interval, node.recur_nth, node.recur_weekday));
      rowEl.appendChild(repEl);
    }
    // 行级挂载共享分类（与完整树同条件）：整树共享由 depth0 标题图标表达，这里只补个人树深层挂载
    if (node.shared_cat_id != null && !(node._root && node._root.shared_cat_id != null)) {
      var accSc = todoSharedCat(node.shared_cat_id);
      var accScEl = document.createElement('span');
      accScEl.className = 'todo-metatxt todo-cat-chip';
      accScEl.innerHTML = ICONS.users + esc(accSc ? accSc.name : '共享分类');
      if (accSc && accSc.owner_name) accScEl.title = '共享分类 · ' + accSc.owner_name;
      rowEl.appendChild(accScEl);
    }
    var opsEl = buildOps(node, depth, rowEl, function(){
      todoOpenDetailAdder(wrap, node, function(payload){ return opts.onAddChildSubmit(node, payload); }, opts.onAddForRoot);
    });
    if (opsEl) rowEl.appendChild(opsEl);
    // 右侧日期 chip：顶层同 todoRootDue，其余节点只显示自身日期，样式同卡片视图
    var chipDue = isGhost ? null : ((depth === 0 && !isDetail) ? todoRootDue(node) : node.due_date);
    var dueChip = todoAccDueChip(chipDue, today, todoEffDone(node));
    if (dueChip) {
      var gEl = document.createElement('span');
      gEl.className = dueChip.cls;
      if (chipDue) gEl.title = chipDue;
      gEl.innerHTML = dueChip.html;
      rowEl.appendChild(gEl);
    }
    // 闹钟: 谁绑定显示在谁的行(自身 alarm_minute); 过期/已完成由 helper 过滤
    if (todoAlarmTriggerMs(node, effDue) != null) rowEl.appendChild(todoAlarmChipEl(Number(node.alarm_minute)));
    wrap.appendChild(rowEl);
    var kidsEl = document.createElement('div');
    kidsEl.className = 'todo-acc__kids' + (solo ? '' : (folded ? ' collapsed' : ''));
    if (solo) {
      // 子位唯一行 = 主任务自身（勾选 = 完成主任务，同仪表盘 solo 组）
      var srow = document.createElement('div');
      srow.className = 'todo-acc__leafrow' + (node.done ? ' done' : '');
      var scheck = document.createElement('button');
      scheck.type = 'button'; scheck.className = 'todo-check' + (node.done ? ' done' : '');
      scheck.title = node.done ? '取消完成' : '标记完成';
      if (opts.onToggle) scheck.addEventListener('click', async function(e){
        e.stopPropagation();
        if (scheck.disabled) return;
        if (node.recurrence && !node.done && opts.onToggleRecur) { opts.onToggleRecur(node); return; }
        scheck.disabled = true; scheck.setAttribute('data-busy', '1');
        try { await opts.onToggle(node, !node.done); }
        finally { scheck.disabled = false; scheck.removeAttribute('data-busy'); }
      });
      srow.appendChild(scheck);
      var sname = document.createElement('span');
      sname.className = 'todo-acc__leafname'; sname.textContent = node.title;
      sname.addEventListener('click', function(e){
        e.stopPropagation();
        var _go = opts.onEnter || opts.onDetail || opts.onEdit;
        if (_go) _go(node);
      });
      srow.appendChild(sname);
      // 日期 chip 同卡片视图（逾期红/今天紫/未来灰）
      var soloChip0 = todoAccDueChip(effDue, today, node.done);
      if (soloChip0) {
        var sdEl = document.createElement('span');
        sdEl.className = soloChip0.cls; sdEl.title = effDue;
        sdEl.innerHTML = soloChip0.html;
        srow.appendChild(sdEl);
      }
      // 闹钟: solo 行即主任务自身
      if (todoAlarmTriggerMs(node, effDue) != null) srow.appendChild(todoAlarmChipEl(Number(node.alarm_minute)));
      kidsEl.appendChild(srow);
    } else {
      node.children.forEach(function(c){
        var el = walk(c, depth + 1, effDue);
        if (el) kidsEl.appendChild(el);
      });
    }
    wrap.appendChild(kidsEl);
    // 底部常驻「添加子任务」（同卡片视图详情；solo 组不挂，添加走标题行 ＋ / ⋯ 菜单）
    if (!solo && opts.onAddChildSubmit && !isGhost) {
      mountDetailAdder(kidsEl, node, function(payload){ return opts.onAddChildSubmit(node, payload); }, opts.onAddForRoot);
    }
    // 拖拽绑定
    if (!opts.readOnly && opts.onReorder && !isGhost) {
      var handle = opsEl ? opsEl.querySelector('.todo-drag') : null;
      if (handle) todoBindDrag(handle, wrap, node, opts);
    }
    return wrap;
  }

  var any = false;
  var startDepth = opts.startDepth || 0;
  trees.forEach(function(t){
    var el = walk(t, startDepth, opts.forcedRootDue != null ? opts.forcedRootDue : t.due_date);
    if (el) { container.appendChild(el); any = true; }
  });
  if (!any) container.innerHTML = opts.onlyDone
    ? '<div class="todo-empty">暂无已完成子任务</div>'
    : '<div class="todo-empty">🎉 暂无待办，点击上方按钮新建</div>';
  // 进程重建首帧：恢复切后台前打开的快捷添加框（与 renderTodoTree 同机制）
  todoRestoreInlineAdd(container);
}

// 速览视图（视图 id='flat'）：所有叶子拍平到组内第一层，与桌面小组件同源；
// 深层叶子在标题上方以面包屑显示祖先路径（root=组头不进面包屑）；不支持拖拽（排序走完整树）。
// opts 契约与 renderTodoTree 一致（today/onToggle/onAddChildSubmit/onDel/onShare/onDetail/readOnly/onlyDone/hideDone）
// 叶子卡片（时间轴 / 速览共用）：leaf = { node, path（标题链含主任务）, effDue }
//   scene='timeline' 日期已在轴上，不显示到期 chip；'flat' 显示到期 + 分类 chip
function todoLeafCard(leaf, opts, scene) {
  opts = opts || {};
  var n = leaf.node;
  var today = opts.today || '';
  var item = document.createElement('div');
  var effPri = todoEffPri(n);
  item.className = 'tl-item' + (effPri != null ? ' pri-' + effPri : '') + (n.done ? ' is-done' : '');
  var band = document.createElement('span');
  band.className = 'tl-item__priband';
  item.appendChild(band);

  var crumb = document.createElement('button');
  crumb.type = 'button'; crumb.className = 'tl-crumb';
  // 「各自截止」图标：仅当【直接父任务】勾选了 child_due 才挂，不能每张卡都放
  if (n._parent && n._parent.child_due) {
    var branchIc = document.createElement('span');
    branchIc.className = 'tl-crumb__ic';
    branchIc.title = '子任务各自设置截止日期';
    branchIc.innerHTML = ICONS.branch;
    crumb.appendChild(branchIc);
  }
  var pathEl = document.createElement('span');
  pathEl.className = 'tl-crumb__path';
  var parts = leaf.path.length ? leaf.path : [n.title];
  parts.forEach(function (p, i) {
    if (i > 0) {
      var sep = document.createElement('span');
      sep.className = 'sep'; sep.textContent = '/';
      pathEl.appendChild(sep);
    }
    var s = document.createElement('span');
    s.textContent = p;
    pathEl.appendChild(s);
  });
  crumb.appendChild(pathEl);
  var go = document.createElement('span');
  go.className = 'tl-crumb__go'; go.textContent = '›';
  crumb.appendChild(go);
  // 进主任务详情：登录态走整页详情(onEnter)；免密/报告页降级弹层详情(onDetail/onEdit)
  var goDetail = opts.onEnter || opts.onDetail || opts.onEdit;
  if (goDetail) {
    crumb.title = '进入主任务详情';
    crumb.addEventListener('click', function () { goDetail(n._root || n); });
  }
  item.appendChild(crumb);

  var body = document.createElement('div');
  body.className = 'tl-item__body';
  // 点击面包屑以外的卡片区域（标题/正文，不含勾选）：弹「查看详情」——与眼睛按钮同画面、针对该叶子任务
  var eyeDetail = opts.onDetail || opts.onEdit || opts.onEnter;
  if (eyeDetail) {
    body.classList.add('is-clickable');
    body.addEventListener('click', function (e) {
      if (e.target.closest('.todo-check')) return;
      eyeDetail(n);
    });
  }
  // 有日期才显示勾选（备忘录无勾选，口径与时间轴一致）
  if (leaf.effDue && opts.onToggle) {
    var check = document.createElement('button');
    check.type = 'button'; check.className = 'todo-check' + (n.done ? ' done' : '');
    check.title = n.done ? '取消完成' : '标记完成';
    check.addEventListener('click', async function (e) {
      e.stopPropagation();
      if (check.disabled) return;
      if (n.recurrence && !n.done && opts.onToggleRecur) { opts.onToggleRecur(n); return; }
      check.disabled = true; check.setAttribute('data-busy', '1');
      try { await opts.onToggle(n, !n.done); }
      finally { check.disabled = false; check.removeAttribute('data-busy'); }
    });
    body.appendChild(check);
  }
  var main = document.createElement('div');
  main.className = 'tl-item__main';
  var title = document.createElement('div');
  title.className = 'tl-item__title';
  // 共享叶子：标题最前面加人群图标（与组视图标题同口径）；判叶子自身列，深层挂载/solo 拍平均覆盖
  title.innerHTML = (n.shared_cat_id != null ? ICONS.users : '') + esc(n.title);
  main.appendChild(title);
  var meta = document.createElement('div');
  meta.className = 'tl-item__meta';
  var rootNode = n._root || n;
  if (scene !== 'timeline') {
    // 速览：到期 chip（时间轴日期在轴上，不重复显示）
    var dChip = todoAccDueChip(leaf.effDue, today, !!n.done);
    if (dChip) {
      var dEl = document.createElement('span');
      dEl.className = dChip.cls; dEl.title = leaf.effDue || '';
      dEl.innerHTML = dChip.html;
      meta.appendChild(dEl);
    }
    // 分类 chip：root 有文本分类且非共享分类
    if (rootNode.category && rootNode.shared_cat_id == null) {
      var catEl = document.createElement('span');
      catEl.className = 'todo-metatxt todo-cat-chip';
      catEl.textContent = rootNode.category;
      meta.appendChild(catEl);
    }
  }
  if (n.recurrence) {
    var rc = document.createElement('span');
    rc.className = 'todo-metatxt';
    rc.innerHTML = ICONS.repeat + esc(todoRecurLabel(n.recurrence, n.recur_interval, n.recur_nth, n.recur_weekday));
    meta.appendChild(rc);
  }
  // 闹钟: 谁绑定显示在谁的叶子卡; 放 scene 判断外, 速览与时间轴都显示; 过期/已完成由 helper 过滤
  if (todoAlarmTriggerMs(n, leaf.effDue) != null) meta.appendChild(todoAlarmChipEl(Number(n.alarm_minute)));
  if (meta.childNodes.length) main.appendChild(meta);
  body.appendChild(main);
  item.appendChild(body);
  return item;
}

// 速览视图：最终叶子纯拍平卡片流（不按主任务分组），排序/排除口径与时间轴一致
function renderTodoFlat(container, trees, opts) {
  opts = opts || {};
  var today = opts.today || '';
  container.innerHTML = '';
  // 1. 收集最终叶子（child_due 空容器不挂）
  var leaves = [];
  todoEachLeaf(trees, 'root', function (it) {
    var n = it.node;
    if (n.parent_id == null && !(n.children || []).length && n.child_due) return;
    leaves.push({ node: n, path: it.path, effDue: todoDetailEffDue(n) });
  });
  // 2. 按排序规则全局排: 默认倒序(晚→早, 同其他视图), 用户选升序才升; 无日期沉底
  todoSortFlatLeaves(leaves, _todoSortMode);
  if (!leaves.length) {
    container.innerHTML = '<div class="todo-empty">🎉 暂无待办，点击上方按钮新建</div>';
    return;
  }
  // 3. 未勾选「按到期日分组」：按 已逾期/今天/未来/未安排 四段语义分组（空段不渲染）；
  //    PC 端 .flat-sec 由 CSS display:contents 抹平为连续卡片流，视觉与旧纯卡片流一致
  if (!_todoGroupByDue) {
    var secBuckets = { overdue: [], today: [], future: [], none: [] };
    leaves.forEach(function (it) {
      if (!it.effDue) secBuckets.none.push(it);
      else if (it.effDue < today) secBuckets.overdue.push(it);
      else if (it.effDue === today) secBuckets.today.push(it);
      else secBuckets.future.push(it);
    });
    var SEC_META = [
      ['overdue', '已逾期'],
      ['today', '今天'],
      ['future', '未来'],
      ['none', '未安排']
    ];
    SEC_META.forEach(function (meta) {
      var arr = secBuckets[meta[0]];
      if (!arr.length) return;
      var sec = document.createElement('div');
      sec.className = 'flat-sec flat-sec--' + meta[0];
      var head = document.createElement('div');
      head.className = 'flat-sec__head';
      var nameEl = document.createElement('span');
      nameEl.className = 'flat-sec__name';
      nameEl.textContent = meta[1];
      var countEl = document.createElement('span');
      countEl.className = 'flat-sec__count';
      countEl.textContent = arr.length + ' 项';
      head.appendChild(nameEl);
      head.appendChild(countEl);
      sec.appendChild(head);
      var flatList = document.createElement('div');
      flatList.className = 'tl-card-list';
      arr.forEach(function (it) { flatList.appendChild(todoLeafCard(it, opts, 'flat')); });
      sec.appendChild(flatList);
      container.appendChild(sec);
    });
    return;
  }
  // 4. 勾选后再按日期分桶: 同日叶子(可能跨主任务、在 leaves 中不相邻)并入同组;
  //    组顺序显式按日期方向排序(叶子已按主任务聚簇, 不能再靠相邻切桶), 无日期 'none' 沉底
  container.className = 'todo-due-groups';
  var bucketMap = new Map();
  leaves.forEach(function (it) {
    var key = it.effDue || 'none';
    if (!bucketMap.has(key)) bucketMap.set(key, []);
    bucketMap.get(key).push(it);
  });
  var bucketKeys = Array.from(bucketMap.keys()).filter(function (k) { return k !== 'none'; });
  bucketKeys.sort(function (a, b) {
    return _todoSortMode === 'due_asc' ? (a < b ? -1 : 1) : (a < b ? 1 : -1);
  });
  if (bucketMap.has('none')) bucketKeys.push('none');
  bucketKeys.forEach(function (key) {
    var items = bucketMap.get(key);
    var head = todoBuildDueGroupHead(key, items.length, today);
    var body = document.createElement('div');
    body.className = 'tl-card-list';
    if (head.classList.contains('is-collapsed')) body.style.display = 'none';
    // 点组头折叠/展开（与主任务分组层同口径）
    head.addEventListener('click', function () {
      if (_todoDueGroupCollapsed.has(key)) _todoDueGroupCollapsed.delete(key);
      else _todoDueGroupCollapsed.add(key);
      head.classList.toggle('is-collapsed');
      body.style.display = body.style.display === 'none' ? '' : 'none';
    });
    container.appendChild(head);
    container.appendChild(body);
    items.forEach(function (it) { body.appendChild(todoLeafCard(it, opts, 'flat')); });
  });
}

// ============ 时间轴视图（timeline：竖轴挂日期节点，右侧挂子任务卡；点卡片面包屑进主任务详情） ============
// 滚动到「今天」日期行：FS 内相对 .todo-fs-main 留 64px（让过吸顶 fs-top 与日期 pill），
// 普通页相对窗口留 16px；减弱动态效果时瞬时定位
function todoScrollToToday(container) {
  var el = container.querySelector('.tl-day.is-today');
  if (!el) return;
  var scroller = todoScrollScroller(container);
  var top;
  if (scroller.classList && scroller.classList.contains('todo-fs-main')) {
    top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 64;
  } else {
    top = (window.scrollY || window.pageYOffset || 0) + el.getBoundingClientRect().top - 16;
  }
  top = Math.max(0, top);
  if (!prefersReducedMotion() && typeof scroller.scrollTo === 'function') {
    scroller.scrollTo({ top: top, behavior: 'smooth' });
  } else {
    scroller.scrollTop = top;
  }
}
function renderTodoTimeline(container, trees, opts) {
  opts = opts || {};
  var today = opts.today || '';
  container.innerHTML = '';
  // 紧凑模式为 opt-in 开关：仅显式开启才用贴边两列+定位工具条；默认挂 tl-legacy，窄屏 CSS 回退旧三列布局
  var compactTl = _todoTimelineCompact === true;
  container.classList.toggle('tl-legacy', !compactTl);
  function tlPad(n){ return (n < 10 ? '0' : '') + n; }

  // 手机端工具条（PC CSS 隐藏）：定位到今天；无今日桶时禁用。补齐空日开关仍在 FAB 显示菜单，不重复造控件
  if (compactTl) {
    var tlBar = document.createElement('div');
    tlBar.className = 'tl-tools';
    var tlLocate = document.createElement('button');
    tlLocate.type = 'button';
    tlLocate.className = 'tl-locate-btn';
    tlLocate.innerHTML = ICONS.target + '定位到今天';
    tlLocate.disabled = true;
    tlLocate.addEventListener('click', function () { todoScrollToToday(container); });
    tlBar.appendChild(tlLocate);
    container.appendChild(tlBar);
  }

  // 收集最终叶子（trees 已由主列表抽离 done 整枝）：
  // child_due 空容器（顶层无子女且勾选各自截止）不挂轴；叶子有效日期沿祖先链继承（与速览同口径）
  var leaves = [];
  todoEachLeaf(trees, 'root', function (it) {
    var n = it.node;
    if (n.parent_id == null && !(n.children || []).length && n.child_due) return;
    leaves.push({ node: n, path: it.path, effDue: todoDetailEffDue(n) });
  });
  // 按排序规则全局排: 默认倒序(晚→早, 同其他视图), 用户选升序才升; 无日期沉底
  todoSortFlatLeaves(leaves, _todoSortMode);

  // 单个日期行：日期标签列 / 轴列(竖线+节点圆点) / 卡片列
  function dayRow(date, items, isEmpty, isNone) {
    var row = document.createElement('div');
    row.className = 'tl-day' + (isEmpty ? ' is-empty' : '') + (isNone ? ' tl-day--none' : '');
    var diff = isNone ? null : todoDateDiff(date, today);
    if (diff != null && diff < 0) row.classList.add('is-over');
    else if (diff === 0) row.classList.add('is-today');
    // 相对日期汉字(与卡片视图同口径): 昨天/今天/明天/后天/本周X; 数字 MM/DD 不转换
    var human = (!isNone && diff != null) ? todoDateLabel(date, today) : '';
    var isRel = !!(human && ((diff >= -1 && diff <= 2) || human.charAt(0) === '本'));
    // 未来汉字(明天/后天/本周X)标黄; 昨天随 is-over 标红、今天随 is-today 标紫
    var isSoonWord = !!(isRel && diff != null && diff > 0 && (diff <= 2 || human.charAt(0) === '本'));
    if (isSoonWord) row.classList.add('is-soon');

    var label = document.createElement('div');
    label.className = 'tl-day__label';
    var big = document.createElement('b');
    // 跨年（日期年份 != 今年）显示 YY/MM/DD；today 缺失无法判断时按同年显示
    var crossYear = !isNone && today.length >= 10 && date.slice(0,4) !== today.slice(0,4);
    var mdCN = isNone ? '' : (+date.slice(5,7)) + '月' + (+date.slice(8,10)) + '日';
    big.textContent = isNone ? '未安排'
      : crossYear ? date.slice(2,4) + '/' + date.slice(5,7) + '/' + date.slice(8,10)
      : (isRel ? human : mdCN);
    label.appendChild(big);
    // 汉字主词时小字补 M月D日；其余小字显示星期（逾期显示「逾期 N 天」）
    var wkText = _CN_WEEKDAY[new Date(date + 'T00:00:00Z').getUTCDay()];
    if (!isRel && diff != null && diff < 0) wkText = '逾期 ' + (-diff) + ' 天';
    label.appendChild(document.createTextNode(isNone ? '无日期'
      : (isRel ? mdCN : wkText)));
    // 方案C：未来非汉字且 ≤30 天，倒计时单列第三行；超过 30 天只留周X
    if (!isNone && !isRel && diff != null && diff > 0 && diff <= 30) {
      var cd = document.createElement('span');
      cd.style.display = 'block';
      cd.style.color = 'var(--faint)';
      cd.textContent = diff + '天后';
      label.appendChild(cd);
    }
    row.appendChild(label);

    var rail = document.createElement('div');
    rail.className = 'tl-day__rail';
    var dot = document.createElement('span');
    dot.className = 'tl-dot';
    rail.appendChild(dot);
    row.appendChild(rail);

    var cards = document.createElement('div');
    cards.className = 'tl-day__cards';
    (items || []).forEach(function (it) { cards.appendChild(todoLeafCard(it, opts, 'timeline')); });
    row.appendChild(cards);
    return row;
  }

  // 枚举两个日期间的全部日历日（完整轴补齐空日用）
  function enumerateDays(a, b) {
    var out = [];
    var cur = Date.UTC(+a.slice(0,4), +a.slice(5,7)-1, +a.slice(8,10));
    var end = Date.UTC(+b.slice(0,4), +b.slice(5,7)-1, +b.slice(8,10));
    while (cur <= end) {
      var d = new Date(cur);
      out.push(d.getUTCFullYear() + '-' + tlPad(d.getUTCMonth()+1) + '-' + tlPad(d.getUTCDate()));
      cur += 86400000;
    }
    return out;
  }

  if (!leaves.length) {
    container.innerHTML = '<div class="todo-empty">🎉 暂无待办，点击上方 ＋ 新建</div>';
    return;
  }

  // 有日期叶子按日分桶: 同日叶子(跨主任务不相邻)并入同一行, 行内保持主任务聚簇顺序
  var buckets = new Map(), noneItems = [];
  leaves.forEach(function (it) {
    if (!it.effDue) { noneItems.push(it); return; }
    if (!buckets.has(it.effDue)) buckets.set(it.effDue, []);
    buckets.get(it.effDue).push(it);
  });
  // 存在今天的日期桶才允许定位（紧凑模式关闭时无工具条，tlLocate 为空）
  if (tlLocate) tlLocate.disabled = !(today && buckets.has(today));

  if (_todoTimelineFullAxis && buckets.size) {
    // 枚举范围取全部日期的 min/max(不依赖 bucket 顺序, 倒序时首尾会互换);
    // 日期行的排列方向跟随当前排序: 默认倒序(晚→早), 升序才早→晚
    var present = {}, dmin = null, dmax = null;
    buckets.forEach(function (items, key) {
      present[key] = items;
      if (!dmin || key < dmin) dmin = key;
      if (!dmax || key > dmax) dmax = key;
    });
    var allDays = enumerateDays(dmin, dmax);
    if (_todoSortMode !== 'due_asc') allDays.reverse();
    allDays.forEach(function (d) {
      container.appendChild(dayRow(d, present[d] || [], !present[d], false));
    });
  } else {
    // Map 按主任务聚簇插入, 日期行须显式按日期方向排序(升序早→晚, 默认倒序晚→早)
    var axisKeys = Array.from(buckets.keys());
    axisKeys.sort(function (a, b) {
      return _todoSortMode === 'due_asc' ? (a < b ? -1 : 1) : (a < b ? 1 : -1);
    });
    axisKeys.forEach(function (key) {
      container.appendChild(dayRow(key, buckets.get(key), false, false));
    });
  }
  // 无日期叶子：末尾虚线「未安排」节点
  if (noneItems.length) container.appendChild(dayRow(null, noneItems, false, true));
}

// ============ 已完成拍平沉底（全视图统一）：未完成抽离、done 节点收口 ============
// 未完成树：done 节点整支抽离（其下未完成后代随完成上级归并，不在上方独立出现）
function todoPendingTrees(trees){
  return trees.filter(function(n){return !n.done;}).map(function(n){
    return Object.assign({}, n, { children: todoPendingTrees(n.children || []) });
  });
}
// 叶子遍历器：钻到【最终叶子】(父完成也继续向下，不中途收口)
// scope='root' 全局(path 含主任务名) / 'detail' 详情(path 不含主任务名)
// cb({node,path,done,when,selfDone})：done=自身或任一祖先完成；when=收口完成日(最近完成上级)；selfDone=自身是否勾选
function todoEachLeaf(trees, scope, cb){
  function handle(c, pathToParent, ancDone, ancWhen){
    var cDone=ancDone||!!c.done;
    var cWhen=c.done ? (c.done_at||ancWhen||'') : (ancWhen||'');
    if((c.children||[]).length===0){ cb({node:c, path:pathToParent, done:cDone, when:cWhen, selfDone:!!c.done}); return; }
    (c.children||[]).forEach(function(g){ handle(g, pathToParent.concat(c.title), cDone, cWhen); });
  }
  trees.forEach(function(root){
    if((root.children||[]).length===0){ cb({node:root, path:[], done:!!root.done, when:root.done_at||'', selfDone:!!root.done}); return; }
    var base=scope==='root' ? [root.title] : [];
    (root.children||[]).forEach(function(c){ handle(c, base, !!root.done, root.done_at||''); });
  });
}
function todoDoneCmp(a,b){
  if(a.when!==b.when){ if(!a.when)return 1; if(!b.when)return -1; return a.when<b.when?1:-1; }
  return b.node.id-a.node.id;
}
// 全局已完成拍平项：有效完成(自身或祖先完成)的最终叶子，path 含主任务名，按完成日倒序
function todoCollectDoneItems(trees){
  var items=[];
  todoEachLeaf(trees,'root',function(it){ if(it.done) items.push(it); });
  items.sort(todoDoneCmp);
  return items;
}
// 单任务详情拍平项：钻到最终叶子；path 不含主任务名(主任务名=标题)；返回 {pend,done}
function todoCollectDetailItems(root){
  var pend=[], done=[];
  todoEachLeaf([root],'detail',function(it){ (it.done?done:pend).push(it); });
  pend.sort(function(a,b){
    var ad=todoDetailEffDue(a.node), bd=todoDetailEffDue(b.node);
    if(ad!==bd){ if(!ad)return 1; if(!bd)return -1; return ad<bd?-1:1; }
    return (a.node.sort_order-b.node.sort_order)||(a.node.id-b.node.id);
  });
  done.sort(todoDoneCmp);
  return {pend:pend, done:done};
}
// 有效截止日：沿 _parent 链找第一个非空 due_date（含主任务）
function todoDetailEffDue(node){
  for(var n=node;n;n=n._parent){ if(n.due_date) return n.due_date; }
  return '';
}
// 闹钟触发毫秒(不看过期): alarm_minute 存在 + 有效到期日(自身或沿父链继承, 与原生 reconcile 同口径)
// + 自身及祖先链未完成; 返回北京时区到期日当天 minute 时刻的毫秒, 条件不满足返回 null
function todoAlarmTriggerTime(node, effDue){
  if (!node || node.alarm_minute == null) return null;
  var d = effDue || todoDetailEffDue(node);
  var m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})/.exec(d || '');
  if (!m) return null;
  for (var p = node; p; p = p._parent) { if (p.done) return null; }
  return Date.UTC(+m[1], +m[2] - 1, +m[3]) + Number(node.alarm_minute) * 60000 - 8 * 3600000;
}
// 任务闹钟是否仍待响: 在 todoAlarmTriggerTime 基础上要求触发时刻严格晚于现在; 已过/无效返回 null
function todoAlarmTriggerMs(node, effDue){
  var t = todoAlarmTriggerTime(node, effDue);
  return (t != null && t > Date.now()) ? t : null;
}
// 卡片/详情面包屑用: 子树内"下一个待响闹钟"(触发时刻最早)。
// 旧模式闹钟只在主任务自身; child_due 聚合最早到期的未完成子任务, 与 todoRootDue 平行
function todoSubtreeNextAlarm(node){
  var best = null;
  (function walk(n){
    var t = todoAlarmTriggerMs(n, todoDetailEffDue(n));
    if (t != null && (!best || t < best.trig)) best = { trig: t, minute: Number(n.alarm_minute) };
    (n.children || []).forEach(walk);
  })(node);
  return best;
}
// 任务详情弹窗用: 子树内合格(有闹钟+有效日期+自身及祖先未完成)节点中触发时刻最早者, 不过滤过期,
// 额外返回 overdue 标志; 选取规则与 todoSubtreeNextAlarm 同为"最早", 仅放开过期并标记
function todoSubtreeAlarmAny(node){
  var best = null;
  (function walk(n){
    var t = todoAlarmTriggerTime(n, todoDetailEffDue(n));
    if (t != null && (!best || t < best.trig)) {
      best = { trig: t, minute: Number(n.alarm_minute), overdue: t <= Date.now() };
    }
    (n.children || []).forEach(walk);
  })(node);
  return best;
}
// 闹钟 meta chip: 铃图标 + HH:MM, 胶囊标签(中性灰, 同源 .todo-chip.due.future), 不挂 due 类
// (手风琴 hover 让位规则单独把 .todo-chip.alarm 与 due 同列, 避免与绝对定位 ops 重叠/劫持点击)
function todoAlarmChipEl(minute){
  var el = document.createElement('span');
  el.className = 'todo-chip alarm';
  el.title = '闹钟 ' + todoAlarmFormat(minute);
  el.innerHTML = ICONS.bell + esc(todoAlarmFormat(minute));
  return el;
}
// 弹窗层级面包屑：从主任务名(含)到直接父；主任务自身返回 []
function todoNodeCrumbPath(node){
  var path=[];
  for(var n=node._parent;n;n=n._parent) path.unshift(n.title);
  return path;
}
// created_at(UTC 'YYYY-MM-DD HH:MM:SS') 转北京(+8) 'YYYY-MM-DD HH:MM'
function todoFmtCreated(v){
  var m=String(v||'').match(/^(\\d{4})-(\\d{2})-(\\d{2})[ T](\\d{2}):(\\d{2})/);
  if(!m) return v ? String(v).slice(0,16) : '';
  var d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5]));
  d.setUTCMinutes(d.getUTCMinutes()+8*60);
  function p(n){return (n<10?'0':'')+n;}
  return d.getUTCFullYear()+'-'+p(d.getUTCMonth()+1)+'-'+p(d.getUTCDate())+' '+p(d.getUTCHours())+':'+p(d.getUTCMinutes());
}
// 通用拍平行（未完成/已完成）：勾选圆 + (层级面包屑+标题) + 右侧(到期chip/完成日)；点击标题弹详情
function todoFlatRow(item, opts){
  var n=item.node, isDone=!!item.done;
  var row=document.createElement('div');
  row.className='flat-item'+(isDone?' done':'')+(isDone&&!item.selfDone?' via-parent':'')+(item.path.length?'':' flat-item--nocrumb');
  if(!opts.readOnly && opts.onToggle){
    var check=document.createElement('button');
    check.type='button'; check.className='todo-check'+(isDone?' done':'');
    check.title=isDone?'取消完成':'标记完成';
    check.addEventListener('click',async function(e){
      e.stopPropagation();
      if(check.disabled)return;
      if(!isDone&&n.recurrence&&opts.onToggleRecur){opts.onToggleRecur(n);return;}
      check.disabled=true;check.setAttribute('data-busy','1');
      try{await opts.onToggle(n,!isDone);}
      finally{check.disabled=false;check.removeAttribute('data-busy');}
    });
    row.appendChild(check);
  }else{
    var sp=document.createElement('span');
    sp.className='todo-check readonly'+(isDone?' done':'');sp.setAttribute('aria-hidden','true');
    row.appendChild(sp);
  }
  var text=document.createElement('div');text.className='flat-text';
  if(item.path.length){
    var crumb=document.createElement('div');
    crumb.className='flat-crumb';crumb.textContent=item.path.join(' / ');
    text.appendChild(crumb);
  }
  var title=document.createElement('div');
  title.className='flat-title';
  // 共享归属：拍平行无顶层标题，标题前加人群图标（判叶子自身列，深层挂载也覆盖；ghost 沿用 root 判定）
  var flatRoot=n._root||n;
  title.innerHTML=(flatRoot._ghost===1?ICONS.lock:(n.shared_cat_id!=null?ICONS.users:''))+esc(n.title);
  if(flatRoot._ghost===1)title.style.color='var(--faint)';
  text.appendChild(title);
  row.appendChild(text);
  if(isDone){
    if(item.when){
      var dw=document.createElement('span');
      dw.className='flat-donewhen';dw.textContent=item.when.slice(5).replace('-','/');
      row.appendChild(dw);
    }
  }else{
    var eff=todoDetailEffDue(n);
    var chip0=todoAccDueChip(eff, opts.today, false);
    if(chip0){
      var ce=document.createElement('span');
      ce.className=chip0.cls;ce.title=eff||'';ce.innerHTML=chip0.html;
      row.appendChild(ce);
    }
  }
  if(opts.onDetail){
    title.style.cursor='pointer';row.style.cursor='pointer';
    title.addEventListener('click',function(e){e.stopPropagation();opts.onDetail(n);});
    row.addEventListener('click',function(e){
      if(e.target.closest&&e.target.closest('.todo-check'))return;
      opts.onDetail(n);
    });
  }
  return row;
}
// 挂载已完成拍平区；返回区元素(无项返回null)
function todoMountDoneZone(box, items, opts, title, tag){
  if(!items.length)return null;
  var zone=document.createElement('div');
  zone.className='todo-donezone';
  var head=document.createElement('div');
  head.className='todo-donezone__head';
  var ht=document.createElement('span');ht.textContent='✓ '+title+' ('+items.length+')';
  head.appendChild(ht);
  if(tag){
    var tg=document.createElement('span');
    tg.className='todo-donezone__tag';tg.textContent=tag;
    head.appendChild(tg);
  }
  zone.appendChild(head);
  items.forEach(function(it){zone.appendChild(todoFlatRow(it,opts));});
  box.appendChild(zone);
  return zone;
}

// 卡片视图：只渲染顶层任务, 一个顶层任务=一张卡片, 不展开子任务
// opts: today / onToggle / onEdit / onDel / onShare / onEnter / readOnly
function renderTodoCards(container, trees, opts) {
  opts = opts || {};
  var today = opts.today || '';
  container.innerHTML = '';
  container.className = 'todo-cards';
  // 隐藏已完成: 整枝无未完成叶子的顶层任务从卡片列表中剔除
  if (opts.hideDone) trees = trees.filter(function(root){ return todoSubtreePending(root); });
  if (trees.length === 0) {
    container.innerHTML = '<div class="todo-empty">🎉 暂无待办，点击上方按钮新建</div>';
    return;
  }
  trees.forEach(function(root){
    var hasChildren = root.children.length > 0;
    // 卡片一律可点击进入详情(只要提供了 onEnter); 详情里能加子任务/查看子任务
    var canEnter = !!opts.onEnter;
    var card = document.createElement('div');
    var rootPri = todoRootPri(root);
    card.className = 'todo-card' + (rootPri != null ? ' pri-' + rootPri : '') + (root.done ? ' is-done' : '') + (canEnter ? ' clickable' : '');
    card.setAttribute('data-id', root.id);

    // 顶部色带
    var band = document.createElement('div'); band.className = 'todo-card__band'; card.appendChild(band);

    // 内容区
    var body = document.createElement('div'); body.className = 'todo-card__body';
    var head = document.createElement('div'); head.className = 'todo-card__head';

    // 勾选框：主任务无论有无子任务都显示；readOnly 时始终不显示
    if (!opts.readOnly && opts.onToggle && root._ghost !== 1) {
      var check = document.createElement('button');
      check.type = 'button';
      check.className = 'todo-card__check' + (root.done ? ' done' : '');
      check.title = root.done ? '取消完成' : '标记完成';
      check.addEventListener('click', async function(e){
        e.stopPropagation();
        if (check.disabled) return;
        if (root.recurrence && root.parent_id == null && !root.done && opts.onToggleRecur) {
          opts.onToggleRecur(root);
          return;
        }
        check.disabled = true;
        check.setAttribute('data-busy', '1');
        try { await opts.onToggle(root, !root.done); }
        finally { check.disabled = false; check.removeAttribute('data-busy'); }
      });
      head.appendChild(check);
    }

    // 标题（共享分类任务加人群图标; 个人任务不显示）
    var title = document.createElement('div');
    title.className = 'todo-card__title';
    title.innerHTML = (root._ghost === 1 ? ICONS.lock : (root.shared_cat_id != null ? ICONS.users : '')) + esc(root.title);
    if (root._ghost === 1) title.style.color = 'var(--faint)';
    head.appendChild(title);
    body.appendChild(head);

    // 手机端进度条 + 子任务预览（PC 由 CSS 隐藏）；口径同 todoLeafCount，无子任务不渲染；
    // card_preview 为 opt-in 开关，仅显式开启才渲染（默认关闭，保持旧卡片）
    if (hasChildren && _todoCardPreview === true) {
      var pv = todoCardPreview(root);
      if (pv.total > 0) {
        var prog = document.createElement('div');
        prog.className = 'todo-card__prog';
        var progFill = document.createElement('div');
        progFill.className = 'todo-card__prog-fill';
        progFill.style.width = Math.round(pv.done / pv.total * 100) + '%';
        prog.appendChild(progFill);
        body.appendChild(prog);
        var subs = document.createElement('div');
        subs.className = 'todo-card__subs';
        pv.leaves.forEach(function (s) {
          var sub = document.createElement('div');
          sub.className = 'todo-card__sub';
          var mark = document.createElement('span');
          mark.className = 'todo-card__sub-mark' + (s.done ? ' is-done' : '');
          var subTitle = document.createElement('span');
          subTitle.className = 'todo-card__sub-title';
          subTitle.textContent = s.title;
          sub.appendChild(mark);
          sub.appendChild(subTitle);
          subs.appendChild(sub);
        });
        body.appendChild(subs);
      }
    }

    // meta 行：分类/重复/完成时间为弱化灰字, 日期 + 叶子进度保留语义 chip
    var meta = document.createElement('div'); meta.className = 'todo-card__meta';
    if (root.category) {
      var cc = document.createElement('span'); cc.className = 'todo-metatxt todo-cat-chip'; cc.textContent = root.category; meta.appendChild(cc);
    }
    // 卡片日期: 顶层显示日期 todoRootDue(旧模式=root.due_date; 新模式=最早到期的未完成子任务)
    var rootDue = todoRootDue(root);
    var rootDueChip = todoDueChip(rootDue, today, root.done, root.child_due ? ICONS.child_due_frame : null);
    if (rootDueChip) {
      var dc = document.createElement('span');
      dc.className = rootDueChip.cls;
      dc.title = rootDue;
      dc.innerHTML = rootDueChip.html;
      meta.appendChild(dc);
    }
    // 闹钟 chip: 旧模式即主任务自身; child_due 聚合子树下一个待响闹钟(过期/已完成由 helper 过滤)
    var rootAlarm = todoSubtreeNextAlarm(root);
    if (rootAlarm) meta.appendChild(todoAlarmChipEl(rootAlarm.minute));
    if (root.done && root.done_at) {
      var doneC = document.createElement('span');
      doneC.className = 'todo-metatxt';
      doneC.innerHTML = ICONS.check_circle + '完成于 ' + esc(root.done_at);
      meta.appendChild(doneC);
    }
    // 未完成容器出现在"已完成"筛选下(子树中有已完成子任务): 标注最近一次完成时间
    if (!root.done && opts.filter === 'done') {
      var lastDone = todoSubtreeDoneInfo(root).last;
      if (lastDone) {
        var ldChip = document.createElement('span');
        ldChip.className = 'todo-metatxt';
        ldChip.innerHTML = ICONS.check_circle + '最近完成 ' + esc(todoDateLabel(lastDone, today));
        meta.appendChild(ldChip);
      }
    }
    // 重复徽章: 主任务自身重复(旧模式)或子树中任一节点重复(新模式叶子重复), 取第一个用于展示
    var recurNode = root.recurrence ? root : null;
    if (!recurNode) {
      (function find(n){
        for (var i = 0; i < n.children.length; i++) {
          var c = n.children[i];
          if (c.recurrence) { recurNode = c; return; }
          find(c);
          if (recurNode) return;
        }
      })(root);
    }
    if (recurNode) {
      var rc = document.createElement('span');
      rc.className = 'todo-metatxt';
      rc.innerHTML = ICONS.repeat + esc(todoRecurLabel(recurNode.recurrence, recurNode.recur_interval, recurNode.recur_nth, recurNode.recur_weekday));
      meta.appendChild(rc);
    }
    // 叶子进度: 有子任务数叶子(todoLeafCount); 单主任务自身按 0/1 展示
    var lc = hasChildren ? todoLeafCount(root) : { total: 1, done: root.done ? 1 : 0 };
    // total=0 = 整支已完成结算, 不再显示进度 chip
    if (lc && lc.total > 0) {
      var pc = document.createElement('span');
      pc.className = 'todo-chip todo-card__count' + (lc.done === lc.total ? ' done' : '');
      pc.textContent = '📋 ' + lc.done + '/' + lc.total;
      meta.appendChild(pc);
    }
    // 手机：添加子任务/查看详情收为低调小图标固定卡片右缘（PC 隐藏）；
    // meta 无任何 chip 时收进标题行，第二行消失
    if (!opts.readOnly && root._ghost !== 1) {
      var quickHost = meta.childNodes.length ? meta : head;
      if (quickHost === meta) {
        var quickSpacer = document.createElement('span');
        quickSpacer.className = 'todo-card__quick-spacer';
        quickHost.appendChild(quickSpacer);
      }
      if (opts.onAddChildSubmit) {
        var qAdd = document.createElement('button');
        qAdd.type = 'button'; qAdd.className = 'todo-card__quick'; qAdd.title = '添加子任务';
        qAdd.innerHTML = ICONS.plus;
        qAdd.addEventListener('click', function(e){
          e.stopPropagation();
          openInlineAddChild(qAdd, root, function(payload){ return opts.onAddChildSubmit(root, payload); });
        });
        quickHost.appendChild(qAdd);
      }
      if (opts.onDetail || opts.onEdit) {
        var qEye = document.createElement('button');
        qEye.type = 'button'; qEye.className = 'todo-card__quick'; qEye.title = '查看详情';
        qEye.innerHTML = ICONS.view;
        qEye.addEventListener('click', function(e){
          e.stopPropagation();
          (opts.onDetail || opts.onEdit)(root);
        });
        quickHost.appendChild(qEye);
      }
    }
    if (meta.childNodes.length) {
      // 手机：把 chips 包进可横滑内层，固定的 + /眼睛留在 meta 外层不随 chips 滚动
      var chips = [];
      Array.prototype.slice.call(meta.childNodes).forEach(function(n){
        if (n.nodeType === 1 && !n.classList.contains('todo-card__quick') && !n.classList.contains('todo-card__quick-spacer')) chips.push(n);
      });
      if (chips.length) {
        var scroll = document.createElement('div');
        scroll.className = 'todo-card__meta-scroll';
        chips.forEach(function(c){ scroll.appendChild(c); });
        meta.insertBefore(scroll, meta.firstChild);
      }
      body.appendChild(meta);
      // 第二行不参与卡片右滑：触摸在 meta 内时阻断冒泡到 swipe-main，
      // chips 内层仍可原生横滑、固定钮 click 不受影响（click 不阻断）
      (function(metaEl){
        function block(e){ e.stopPropagation(); }
        metaEl.addEventListener('touchstart', block, true);
        metaEl.addEventListener('touchmove', block, true);
      })(meta);
    }

    // 备注单行截断（有则显示）
    if (root.note) {
      var noteEl = document.createElement('div');
      noteEl.className = 'todo-card__note';
      noteEl.textContent = root.note;
      body.appendChild(noteEl);
    }

    // 卡片视图只显示主任务（顶层），子任务通过整卡点击进入详情后在树视图中查看/勾选/管理
    card.appendChild(body);

    // 底部操作 + 进入指示
    if (!opts.readOnly || canEnter) {
      var foot = document.createElement('div'); foot.className = 'todo-card__foot';
      var ops = document.createElement('div'); ops.className = 'todo-card__ops';
      if (!opts.readOnly && root._ghost !== 1) {
        // 顶层卡片"添加子任务"入口: 点击就地内联输入(卡片下方), 不进详情不弹窗
        if (opts.onAddChildSubmit) {
          var addChildBtn = mkCardOp(ICONS.plus, '添加子任务', function(){
            openInlineAddChild(addChildBtn, root, function(payload){ return opts.onAddChildSubmit(root, payload); });
          });
          ops.appendChild(addChildBtn);
        }
        if (opts.onDetail || opts.onEdit) ops.appendChild(mkCardOp(ICONS.view, '查看详情', function(){ (opts.onDetail || opts.onEdit)(root); }));
        if (opts.onShare) ops.appendChild(mkCardOp(ICONS.share, '协作链接',   function(){ opts.onShare(root); }));
        if (opts.onDel)   ops.appendChild(mkCardOp(ICONS.trash, '删除',       function(){ opts.onDel(root); }, 'danger'));
      }
      foot.appendChild(ops);
      if (canEnter) {
        var enter = document.createElement('div');
        enter.className = 'todo-card__enter';
        enter.textContent = hasChildren ? '查看子任务 ▶' : '进入详情 ▶';
        foot.appendChild(enter);
      }
      card.appendChild(foot);
    }

    // child_due「子任务各自设置截止日期」: 右上角折角贴标识
    if (root.child_due) {
      card.classList.add('cd-on');
      var cdRibbon = document.createElement('span');
      cdRibbon.className = 'todo-cd-ribbon';
      cdRibbon.innerHTML = ICONS.branch + '各自截止';
      card.appendChild(cdRibbon);
    }
    // 整卡点击进入详情：忽略勾选/操作按钮区
    if (canEnter) {
      card.addEventListener('click', function(e){
        if (e.target.closest('.todo-card__check, .todo-card__ops, .todo-card__quick, .todo-cd-ribbon')) return;
        opts.onEnter(root);
      });
    }
    // 手机右滑操作：协作、删除（添加子任务/查看详情已在第二行）
    var cardSwipeSpecs = [];
    if (!opts.readOnly && root._ghost !== 1) {
      if (opts.onShare) cardSwipeSpecs.push({ icon: ICONS.share, title: '协作链接', fn: function(){ opts.onShare(root); } });
      if (opts.onDel) cardSwipeSpecs.push({ icon: ICONS.trash, title: '删除', danger: true, fn: function(){ opts.onDel(root); } });
    }
    todoSwipeEnable(card, cardSwipeSpecs);
    container.appendChild(card);
  });
}
// 卡片视图行内操作按钮工厂：与 renderTodoTree 内 mkOp 独立作用域, 避免重名污染
function mkCardOp(icon, title, fn, extraClass) {
  var b = document.createElement('button');
  b.type = 'button'; b.className = 'todo-op' + (extraClass ? ' ' + extraClass : ''); b.title = title;
  b.setAttribute('aria-label', title);
  b.innerHTML = icon;
  b.addEventListener('click', function(e){ e.stopPropagation(); fn(); });
  return b;
}
// 详情页"完成主任务/取消完成"文字链: 优先挂到 #todoTreeHome 后紧邻的 <p class="muted"> 提示文末尾
// 若页面无该提示文(免密页/报告页/全屏视图等), 兜底在 #todoTreeHome 末尾追加独立一行文字链
// 只读页(无 onToggle)不渲染; 未完成的顶层重复任务点击后走 onToggleRecur 弹窗(与卡片勾选框一致)
function todoAttachDoneLinkToTip(container, root, opts) {
  if (!opts.onToggle || opts.readOnly) return;
  var homeBox = container.parentNode;
  if (!homeBox) return;
  // 只找 #todoTreeHome 后紧邻的兄弟节点里第一个 <p class="muted">, 不跨 card 边界
  var tipEl = null, sib = homeBox.nextElementSibling;
  while (sib) {
    if (sib.tagName === 'P' && sib.classList && sib.classList.contains('muted')) { tipEl = sib; break; }
    sib = sib.nextElementSibling;
  }
  var link = document.createElement('button');
  link.type = 'button';
  link.className = 'todo-detail-done';
  link.textContent = root.done ? '↺ 取消完成' : '✓ 完成主任务';
  link.addEventListener('click', async function(e){
    e.stopPropagation();
    if (link.disabled) return;
    if (root.recurrence && root.parent_id == null && !root.done && opts.onToggleRecur) {
      opts.onToggleRecur(root);
      return;
    }
    link.disabled = true;
    link.setAttribute('data-busy', '1');
    try { await opts.onToggle(root, !root.done); }
    finally { link.disabled = false; link.removeAttribute('data-busy'); }
  });
  // "编辑主任务"与"完成主任务"同级同样式的低调文字链, 点击直接进编辑
  var editLink = null;
  if (opts.onEdit) {
    editLink = document.createElement('button');
    editLink.type = 'button';
    editLink.className = 'todo-detail-edit';
    editLink.textContent = '✎ 编辑主任务';
    editLink.addEventListener('click', function(e){
      e.stopPropagation();
      opts.onEdit(root);
    });
  }
  // "删除主任务"同排同级同样式文字链, 点击走 onDel(confirmDeleteTodo 二次确认)
  var delLink = null;
  if (opts.onDel) {
    delLink = document.createElement('button');
    delLink.type = 'button';
    delLink.className = 'todo-detail-del';
    delLink.textContent = '✕ 删除主任务';
    delLink.addEventListener('click', function(e){
      e.stopPropagation();
      opts.onDel(root);
    });
  }
  if (tipEl) {
    // 命中提示文: 追加到文字流末尾, 与提示同段同行
    link.style.cssText = 'background:none;border:0;padding:2px 6px;margin-left:8px;color:var(--muted);font-size:12px;text-decoration:underline;cursor:pointer;';
    tipEl.appendChild(link);
    if (editLink) { editLink.style.cssText = link.style.cssText; tipEl.appendChild(editLink); }
    if (delLink) {
      delLink.style.cssText = link.style.cssText;
      tipEl.appendChild(delLink);
    }
  } else {
    // 无提示文兜底: 独立一行, 靠右轻量文字链；颜色走 --onbg 适配彩色背景（深色实色变白）
    link.style.cssText = 'background:none;border:0;padding:6px 8px;color:var(--onbg,var(--muted));font-size:12px;text-decoration:underline;cursor:pointer;';
    var wrap = document.createElement('div');
    wrap.className = 'todo-detail-done-wrap';
    wrap.style.cssText = 'text-align:right;margin:12px 0 4px;';
    wrap.appendChild(link);
    if (editLink) { editLink.style.cssText = link.style.cssText; wrap.appendChild(editLink); }
    if (delLink) {
      delLink.style.cssText = link.style.cssText;
      wrap.appendChild(delLink);
    }
    homeBox.appendChild(wrap);
  }
}
// 滚动位置按"画面"记忆: 列表/详情/完整树共用 .todo-fs-main, 但重绘只应更新内容,
// 不能把滚动夹回顶部; 从详情返回列表时恢复列表上次的位置。
var _todoScrollTops = Object.create(null);
var _todoScrollCurrentKey = '';
var _todoScrollCurrentScroller = null;
function todoScrollScroller(container) {
  var main = document.querySelector ? document.querySelector('.todo-fs-main') : null;
  if (main && main.contains && main.contains(container)) return main;
  return {
    get scrollTop() { return window.scrollY || window.pageYOffset || 0; },
    set scrollTop(y) { window.scrollTo(0, y); }
  };
}
function todoScrollKey(view, detailRootId, scroller) {
  var scope = (scroller && scroller.classList && scroller.classList.contains('todo-fs-main')) ? 'fs' : 'page';
  return scope + ':' + (view === 'card' && detailRootId != null ? 'card:' + detailRootId : view);
}
function todoPreserveScroll(scroller, key, render, afterRender) {
  if (_todoScrollCurrentScroller && _todoScrollCurrentKey) {
    _todoScrollTops[_todoScrollCurrentKey] = _todoScrollCurrentScroller.scrollTop || 0;
  }
  render();
  if (afterRender) afterRender();
  scroller.scrollTop = Object.prototype.hasOwnProperty.call(_todoScrollTops, key) ? _todoScrollTops[key] : 0;
  _todoScrollCurrentScroller = scroller;
  _todoScrollCurrentKey = key;
}
/** 组体分发：按当前视图把 roots 渲染到 container（分组退化与普通列表共用） */
function todoRenderRootsByView(container, trees, opts, view) {
  if (view === 'accordion') renderTodoAccordion(container, trees, opts);
  else if (view === 'flat') renderTodoFlat(container, trees, opts);
  else if (view === 'tree') renderTodoTree(container, trees, opts);
  else renderTodoCards(container, trees, opts);
}
/**
 * 主列表分组层：顶层树按代表日期分组，组头配色复用 todoDueChip
 * （逾期红 / 今天紫 / 明天·本周X黄 / 其余中性），组体按当前视图渲染。
 * memo 筛选或整组无日期（'none'）时没有日期可分，退化为普通渲染。
 */
// 日期组头构造（主任务分组层与速览叶子分组共用）：
//   key='YYYY-MM-DD' | 'none'；count=件数；返回带日历方块/标题/件数/箭头的 head 元素（折叠态同步）
function todoBuildDueGroupHead(key, count, today) {
  var collapsed = _todoDueGroupCollapsed.has(key);
  var head = document.createElement('div');
  head.className = 'todo-due-group__head' + (collapsed ? ' is-collapsed' : '');
  if (key === 'none') {
    head.innerHTML =
      '<span class="todo-due-group__cal todo-due-group__cal--none">—</span>' +
      '<span class="todo-due-group__name">' + ICONS.folder + '未安排</span>' +
      '<span class="todo-due-group__count">' + count + ' 件</span>' +
      '<span class="todo-due-group__caret">▾</span>';
    return head;
  }
  var diff = todoDateDiff(key, today);
  var label = todoDateLabel(key, today);
  var tone = diff < 0 ? 'overdue'
    : diff === 0 ? 'today'
    : ((diff === 1 || label === '后天' || label.charAt(0) === '本') ? 'soon' : 'future');
  var mo = parseInt(key.slice(5, 7), 10);
  var dayNo = parseInt(key.slice(8, 10), 10);
  var wk = _CN_WEEKDAY[new Date(key + 'T00:00:00Z').getUTCDay()];
  // 副标题补标签缺失信息：汉字相对词(今天/本周X)有星期缺日期 → M月D日；
  // 数字日期(10/22)主标签已含月日、日历方块已有周X，未来 → M月·N天后（周X不再重复）；
  // 逾期/无 today 无法用「天后」，仍显示 M月·周X
  // 本常量是模板字符串，判断数字开头用 [0-9]，不要写 \d（反斜杠会被剥掉变成 /^d/）
  var subHTML = /^[0-9]/.test(label)
    ? '<small>' + mo + '月 · ' + ((diff != null && diff > 0) ? diff + '天后' : wk) + '</small>'
    : '<small>' + mo + '月' + dayNo + '日</small>';
  head.innerHTML =
    '<span class="todo-due-group__cal todo-due-group__cal--' + tone + '">' +
      (tone === 'overdue' ? '<i class="todo-due-group__overflag">逾</i>' : '') +
      '<b>' + dayNo + '</b><small>' + wk + '</small></span>' +
    '<span class="todo-due-group__name">' + label + subHTML + '</span>' +
    '<span class="todo-due-group__count">' + count + ' 件</span>' +
    '<span class="todo-due-group__caret">▾</span>';
  head.title = key;
  return head;
}
function todoRenderGroupedByDue(container, trees, opts, view) {
  var today = opts.today || '';
  var groups = todoGroupRootsByDue(trees);
  if (opts.filter === 'memo' || (groups.length === 1 && groups[0].key === 'none')) {
    todoRenderRootsByView(container, trees, opts, view);
    return;
  }
  container.innerHTML = '';
  container.className = 'todo-due-groups';
  // 手风琴的视图级工具条在最外层只建一个（各组体渲染器靠 insideDueGroup 跳过自建，避免每个日期组一条）
  var subOpts = opts;
  if (view === 'accordion') {
    var accRootMap = {};
    trees.forEach(function (t) { accRootMap[t.id] = t; });
    todoBuildAccBar(container, accRootMap, today);
    subOpts = Object.assign({}, opts, { insideDueGroup: true });
  }
  groups.forEach(function (g) {
    var head = todoBuildDueGroupHead(g.key, g.roots.length, today);
    var body = document.createElement('div');
    // 组体带视图类（与未分组容器同名）：手机端「只留 ⋯」收纳 CSS 等规则以容器类为祖先，
    // 缺类会导致按钮全暴露。卡片视图渲染器自设 todo-cards，无需预设。
    if (view === 'tree') body.className = 'todo-tree';
    else if (view === 'accordion') body.className = 'todo-acc';
    else if (view === 'flat') body.className = 'flat-view';
    // 折叠用行内 display：组体会被渲染器设 className（卡片视图 todo-cards=display:flex），
    // hidden 属性默认 display:none 会被 flex 覆盖，导致卡片视图折不上
    if (head.classList.contains('is-collapsed')) body.style.display = 'none';
    // 折叠态摘要：列出组内主任务名（单行截断），折叠后也能知道组里有哪些任务
    var summary = document.createElement('div');
    summary.className = 'todo-due-group__summary';
    summary.textContent = '📋 ' + g.roots.map(function (r) { return r.title; }).join('、');
    head.addEventListener('click', function () {
      if (_todoDueGroupCollapsed.has(g.key)) _todoDueGroupCollapsed.delete(g.key);
      else _todoDueGroupCollapsed.add(g.key);
      head.classList.toggle('is-collapsed');
      body.style.display = body.style.display === 'none' ? '' : 'none';
    });
    container.appendChild(head);
    container.appendChild(summary);
    container.appendChild(body);
    todoRenderRootsByView(body, g.roots, subOpts, view);
  });
}
// 视图调度器：opts.view + opts.detailRootId 决定渲染哪种
//   view='tree'                       → 完整树（多棵）
//   view='accordion'                  → 手风琴（嵌套分组）
//   view='flat'                       → 速览（叶子拍平 + 祖先面包屑）
//   view='card' && detailRootId==null → 顶层卡片列表
//   view='card' && detailRootId!=null → 单个顶层任务的完整子树 + 面包屑
// opts 其余键与 renderTodoTree/renderTodoCards 一致, 额外:
//   crumbEl: 面包屑 DOM; onExitDetail(): 返回按钮回调
// 手机端详情→清单：详情卡片右滑退出、清单自左滑入；PC 瞬时切换
function todoPhoneView() {
  return !!(window.matchMedia && window.matchMedia('(max-width:640px)').matches);
}
function todoExitDetailAnimate(container, done) {
  if (!todoPhoneView() || !container) { done(); return; }
  container.classList.add('todo-view-exit');
  var finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    container.classList.remove('todo-view-exit');
    done(); // drawTree 重绘会重建 container.className，之后补清单滑入
    container.classList.add('todo-view-enter');
    setTimeout(function(){ container.classList.remove('todo-view-enter'); }, 280);
  }
  setTimeout(finish,260);
}
// 清单→详情（点击整卡）：先让旧列表挂退出动画并等两帧(浏览器先绘制一帧反馈)，再同步 drawTree
// 重建整树(重建阻塞主线程期间界面停在退出态而非"点了没反应")，重建完给详情挂进入动画。
// drawFn 由各页面传入（drawTree 无参 / drawTree(visibleTrees()) 的差异在调用处包一层）。
// 手机左右滑屏、PC 淡入淡出，样式见 layout.js 的 todo-detail-push-out/in；与返回动画对称。
function todoEnterDetail(node, drawFn) {
  _todoDetailRootId = node.id;
  var box = document.getElementById('todoTree');
  if (box) box.classList.add('todo-detail-push-out');
  requestAnimationFrame(function(){ requestAnimationFrame(function(){
    drawFn();
    var box2 = document.getElementById('todoTree');
    if (box2) {
      box2.classList.add('todo-detail-push-in');
      setTimeout(function(){ box2.classList.remove('todo-detail-push-in'); }, 300);
    }
  }); });
}
// 重绘前清理容器内所有已挂载添加框(.todo-detail-adder)的全局资源:
// 树/手风琴会给每个有子女的节点预挂一个 adder(各带 ResizeObserver), 展开态还挂了 visualViewport/document
// 监听; 全量 innerHTML 重绘不调 collapse, 不清理则每次重绘都泄漏一批, 频繁切换排序/显隐后累积成卡顿。
function todoCleanupMountedAdders(container) {
  if (!container || !container.querySelectorAll) return;
  Array.prototype.forEach.call(container.querySelectorAll('.todo-detail-adder'), function(el){
    if (typeof el._todoCleanup === 'function') { try { el._todoCleanup(); } catch (e) {} }
  });
}
function todoRenderView(container, trees, opts) {
  opts = opts || {};
  todoCleanupMountedAdders(container); // 必须在本次 innerHTML 清掉旧 DOM 之前解绑旧 adder 的监听/Observer
  // 退出详情统一走右滑动画（各调用方 opts.onExitDetail 内容不变）
  var __origExit = opts.onExitDetail;
  if (__origExit) opts.onExitDetail = function(){ todoExitDetailAnimate(container, __origExit); };
  var view = opts.view || 'card';
  var scrollScroller = todoScrollScroller(container);
  function preserveScroll(key, render, afterRender) { return todoPreserveScroll(scrollScroller, key, render, afterRender); }
  // 本次重绘会清空容器, 所有临时添加框 DOM 都被销毁: 作废旧 closer,
  // 避免恢复链中新框注册时执行僵尸 close() 误清持久草稿(会导致切 App 回来框无法自动展开)
  _todoAddFormCloser = null;
  var crumb = opts.crumbEl || null;
  // 进程重建后首帧: 持久化的详情任务仍存在则回到详情视图(底部子任务输入框随其挂载并回填草稿)
  var detailRootId = opts.detailRootId;
  if (detailRootId == null && view === 'card') detailRootId = todoMaybeRestoreDetail(trees);
  container.className = view === 'accordion' ? 'todo-acc'
    : view === 'flat' ? 'flat-view'
    : view === 'timeline' ? 'timeline-view'
    : (view === 'card' && detailRootId == null ? 'todo-cards' : 'todo-tree');
  // 手风琴/速览主区铺白底（避免露出 body 暖白显黄），其余视图移除
  var _accFm = container.closest && container.closest('.todo-fs-main');
  if (_accFm) _accFm.classList.toggle('fs-main--acc', view === 'accordion' || view === 'flat');

  // 每次渲染先清理详情页"完成/编辑/删除主任务"文字链, 由详情分支按需重新挂载
  // 命中提示文时按钮挂在 .card 内的 <p> 里(homeBox.parentNode 范围), 兜底时挂在 homeBox 末尾;
  // 必须 querySelectorAll 全清(多次进出详情会累积), 且 del 链不能漏(旧实现只清 done/edit 各一个)
  var homeBox = container.parentNode;
  if (homeBox) {
    var scope = homeBox.parentNode || homeBox;
    var oldLinks = scope.querySelectorAll('.todo-detail-done,.todo-detail-edit,.todo-detail-del,.todo-detail-done-wrap');
    Array.prototype.forEach.call(oldLinks, function(el){ if (el.parentNode) el.parentNode.removeChild(el); });
  }

  // 已完成 tab：整页 = 全局已完成拍平大列表（无视视图）
  if (opts.filter === 'done') {
    if (crumb) crumb.style.display = 'none';
    document.body.classList.remove('todo-detail');
    todoPersistDetail(null);
    container.className = 'flat-view';
    var doneAll = todoCollectDoneItems(trees);
    container.innerHTML = '';
    if (!doneAll.length) container.innerHTML = '<div class="todo-empty">暂无已完成任务</div>';
    else doneAll.forEach(function(it){ container.appendChild(todoFlatRow(it, opts)); });
    return;
  }
  // 单个主任务详情
  if (detailRootId != null) {
    var droot = null;
    trees.forEach(function(t){ if (t.id === detailRootId) droot = t; });
    if (!droot) {
      // 目标顶层已消失（删除/被筛掉）——退回列表
      document.body.classList.remove('todo-detail');
      todoUnbindDetailTapToExit();
      todoPersistDetail(null);
      if (opts.onExitDetail) opts.onExitDetail();
      return;
    }
    todoRenderDetail(container, droot, opts, crumb, scrollScroller);
    return;
  }
  // 主列表：未完成抽离后按各视图渲染；已完成拍平沉底（受「隐藏已完成」控制）
  document.body.classList.remove('todo-detail');
  todoUnbindDetailTapToExit();
  if (crumb) crumb.style.display = 'none';
  todoPersistDetail(null); // 回到主列表即清除详情 id，避免刷新被 todoMaybeRestoreDetail 恢复
  var pending = todoSortRoots(todoPendingTrees(trees), _todoSortMode);
  var viewOpts = {};
  for (var vk in opts) if (Object.prototype.hasOwnProperty.call(opts, vk)) viewOpts[vk] = opts[vk];
  viewOpts.hideDone = false; // done 已抽离，渲染器无需再按完成剪枝
  viewOpts.onlyDone = false;
  // 主列表深层子任务的「✕ 改为主任务」：切到该节点所属顶层主任务自己的添加框。
  // rootId 由 mountDetailAdder 传 node._root.id；data-owner-id 精确定位对应组、点其占位展开。
  // flat 组头添加本就归属顶层、不走此回调（renderTodoFlat 未传 onAddForRoot）。
  viewOpts.onAddForRoot = function (rootId) {
    if (rootId == null) return;
    var ph = container.querySelector('.todo-detail-adder[data-owner-id="' + rootId + '"] .todo-detail-adder__placeholder');
    if (ph) ph.click();
  };
  preserveScroll(todoScrollKey(view, null, scrollScroller), function(){
    // 仅登录态 /todo 页传 groupByDue（其开关入口在 + 新建菜单）；公开/报告/协作页不启用
    if (view === 'timeline') renderTodoTimeline(container, pending, viewOpts);
    else if (view === 'flat') renderTodoFlat(container, pending, viewOpts);
    else if (viewOpts.groupByDue) todoRenderGroupedByDue(container, pending, viewOpts, view);
    else if (view === 'accordion') renderTodoAccordion(container, pending, viewOpts);
    else if (view === 'tree') renderTodoTree(container, pending, viewOpts);
    else renderTodoCards(container, pending, viewOpts);
  });
  if (!opts.hideDone) {
    todoMountDoneZone(container, todoCollectDoneItems(trees), opts, '已完成', '跨任务 · 沉在最底部');
  }
}
/* 手机端详情：点内容外空白区域返回（与"添加子任务弹窗点外部关闭"同语义）。
   仅 ≤640px、tap(非滑动) 生效；PC 有 ← 返回钮不启用。进入详情幂等绑定，退回列表解绑。 */
var _detailTapHandler = null;
function todoBindDetailTapToExit(onExit) {
  todoUnbindDetailTapToExit();
  if (!onExit) return;
  var moved = false, sx = 0, sy = 0;
  function ts(e){ moved = false; var t = e.touches[0]; sx = t.clientX; sy = t.clientY; }
  function tm(e){ var t = e.touches[0]; if (Math.abs(t.clientX-sx) > 10 || Math.abs(t.clientY-sy) > 10) moved = true; }
  function clk(e){
    if (moved) return;                                  // 滚动的松手不触发
    if (!window.matchMedia('(max-width:640px)').matches) return;  // 仅手机
    // 有弹出层打开时，点外部只关该弹层、不退出详情：添加子任务面板 / 「⋯」操作菜单
    if (document.querySelector('.todo-detail-adder.editing')) return;
    if (document.querySelector('.todo-op-menu')) return;
    var t = e.target;
    // 本处理器在捕获阶段, 先于控件自身 click(其 stopPropagation 拦不住): 任何交互元素一律不退出,
    // 否则点页面顶栏/底部 Tab/已完成区勾选等详情外按钮会先触发重绘, 按钮自身动作丢失
    if (t && t.closest && t.closest(
      'button,a,input,select,textarea,label,[role="button"],[contenteditable="true"]')) return;
    // 落在内容区不退出：子任务行、已完成沉底区(.todo-donezone/.flat-item)、添加框、面包屑、
    // 顶栏、分组、主任务文字链、各类弹层
    if (t && t.closest && t.closest(
      '.todo-row,.flat-item,.todo-donezone,.todo-detail-adder,.todo-crumb,.todo-fs-top,.modal-mask,.dp-pop,.todo-due-group,.todo-detail-done,.todo-detail-edit,.todo-detail-del')) return;
    onExit();
  }
  document.addEventListener('touchstart', ts, true);
  document.addEventListener('touchmove', tm, true);
  document.addEventListener('click', clk, true);
  _detailTapHandler = { ts: ts, tm: tm, clk: clk };
}
function todoUnbindDetailTapToExit() {
  if (!_detailTapHandler) return;
  var h = _detailTapHandler;
  document.removeEventListener('touchstart', h.ts, true);
  document.removeEventListener('touchmove', h.tm, true);
  document.removeEventListener('click', h.clk, true);
  _detailTapHandler = null;
}
// 单主任务详情：面包屑 + 未完成拍平在上 + 已完成拍平沉底(受「隐藏已完成」控制)
function todoRenderDetail(container, root, opts, crumb, scrollScroller) {
  document.body.classList.add('todo-detail'); // 详情态隐藏悬浮"新建主任务"钮
  todoBindDetailTapToExit(opts.onExitDetail); // 手机点空白返回
  var data = todoCollectDetailItems(root);
  // render：面包屑 + 完成/编辑主任务链 + 未完成子任务【原嵌套树】(完成节点整枝剪掉)
  function render(){
    if (crumb) {
      crumb.style.display = 'flex';
      // 面包屑左色带随主任务代表优先级(同视图1/2/3口径): null 不显示
      var crumbPri = todoRootPri(root);
      crumb.className = 'todo-crumb' + (crumbPri != null ? ' pri-' + crumbPri : '');
      crumb.innerHTML = '';
      var back = document.createElement('button');
      back.type = 'button'; back.className = 'todo-crumb__back'; back.textContent = '← 返回';
      back.addEventListener('click', function(){ if (opts.onExitDetail) opts.onExitDetail(); });
      var t = document.createElement('div');
      t.className = 'todo-crumb__title';
      t.innerHTML = (root._ghost === 1 ? ICONS.lock : (root.shared_cat_id != null ? ICONS.users : '')) + esc(root.title);
      if (root._ghost === 1) t.style.color = 'var(--faint)';
      crumb.appendChild(back); crumb.appendChild(t);
      if (root.child_due) {
        var cdCrumb = document.createElement('span');
        cdCrumb.className = 'todo-cd-tag'; cdCrumb.innerHTML = ICONS.branch + '各自截止';
        crumb.appendChild(cdCrumb);
      }
      // 共享分类: 共享任务无个人文本分类, 标题人群图标之外在头部补分类名胶囊(名称取我加入的分类列表)
      if (root.shared_cat_id != null) {
        var sc0 = todoSharedCat(root.shared_cat_id);
        var scCrumb = document.createElement('span');
        scCrumb.className = 'todo-metatxt todo-cat-chip';
        scCrumb.innerHTML = ICONS.users + esc(sc0 ? sc0.name : '共享分类');
        if (sc0 && sc0.owner_name) scCrumb.title = '共享分类 · ' + sc0.owner_name;
        crumb.appendChild(scCrumb);
      }
      var rootDueChip = todoDueChip(todoRootDue(root), opts.today, root.done);
      if (rootDueChip) {
        var crumbDue = document.createElement('span');
        crumbDue.className = rootDueChip.cls; crumbDue.title = todoRootDue(root) || '';
        crumbDue.innerHTML = rootDueChip.html;
        crumb.appendChild(crumbDue);
      }
      // 闹钟: 与日期 chip 同口径聚合(旧模式=主任务自身; child_due=子树最早待响闹钟)
      var crumbAlarm = todoSubtreeNextAlarm(root);
      if (crumbAlarm) crumb.appendChild(todoAlarmChipEl(crumbAlarm.minute));
    }
    // "完成主任务 / 编辑主任务"文字链：挂提示文末尾，无提示文兜底独立一行；ghost 壳不挂
    if (root._ghost !== 1) todoAttachDoneLinkToTip(container, root, opts);
    container.className = 'todo-tree';
    container.innerHTML = '';
    if ((root.children || []).length) {
      var childOpts = {};
      for (var ck in opts) if (Object.prototype.hasOwnProperty.call(opts, ck)) childOpts[ck] = opts[ck];
      childOpts.startDepth = 0;
      childOpts.hideDone = true;  // 完成节点整枝剪掉；未完成嵌套树原样显示
      childOpts.onlyDone = false;
      childOpts.emptyHtml = '';   // 子任务全被剪枝(如均已完成)时不挂主列表空态, 添加框在详情底部
      childOpts.forcedRootDue = root.due_date;
      childOpts.onAddForRoot = function(){
        // 只点详情根级占位（.todo-tree 直接子节点那个）；container 内嵌套节点的占位排在前面，裸取第一个会点错
        var ph = container.querySelector('#todoTree > .todo-detail-adder .todo-detail-adder__placeholder');
        if (ph) ph.click();
      };
      renderTodoTree(container, root.children, childOpts);
    }
  }
  // after：常驻「添加子任务」按钮；已完成拍平区在其下方
  function after(){
    if (opts.onAddChildSubmit && root._ghost !== 1) {
      mountDetailAdder(container, root, function(payload){ return opts.onAddChildSubmit(root, payload); });
    }
    if (!opts.hideDone && data.done.length) {
      todoMountDoneZone(container, data.done, opts, '已完成', '仅本任务 · 详情内沉底');
    }
    // 整卡点击进入详情时容器被整体重建：浏览器本次点击产生的 selection 因原锚点(卡片)被移除，
    // 会被重新锚定到新 DOM（实测落到底部「添加子任务」按钮内）并在按钮中显示闪烁 caret；
    // 用户随后点面包屑，该 caret 还会迁移到面包屑文本。重绘完成后清掉这个误锚的 selection。
    try { window.getSelection().removeAllRanges(); } catch (e) {}
  }
  todoPersistDetail(root.id);
  todoPreserveScroll(scrollScroller, todoScrollKey('card', root.id, scrollScroller), render, after);
}
// 手机键盘弹起时把输入框"上移"到可视视区内(修复添加框被键盘盖住):
// 先 scrollIntoView, 再按 visualViewport 底边补差, 优先滚动最近的可滚动祖先(全屏区/弹窗遮罩), 兜底 window.scrollBy
function todoLiftIntoView(el) {
  if (!el) return;
  try { el.scrollIntoView({ block: 'nearest' }); } catch (e) {}
  var vv = window.visualViewport;
  if (!vv) return;
  var r = el.getBoundingClientRect();
  var delta = r.bottom - (vv.offsetTop + vv.height) + 8; // 可视视口底边(布局坐标) + 8px 余量(与键盘避让 GAP 同值)
  if (delta <= 0) return;
  for (var p = el.parentElement; p; p = p.parentElement) {
    var s = getComputedStyle(p);
    if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && p.scrollHeight > p.clientHeight) {
      p.scrollTop += delta;
      return;
    }
  }
  window.scrollBy(0, delta);
}
// 添加框单例: 同一时刻画面上只允许一个"添加子任务"输入框(内联框 openInlineAddChild 与
// 详情页底部常驻框 mountDetailAdder 互斥); 打开新框时注册, 注册动作先关掉旧框
var _todoAddFormCloser = null;
function todoRegisterAddForm(closeFn) {
  if (_todoAddFormCloser && _todoAddFormCloser !== closeFn) {
    try { _todoAddFormCloser(); } catch (e) {}
  }
  _todoAddFormCloser = closeFn;
}
function todoUnregisterAddForm(closeFn) {
  if (_todoAddFormCloser === closeFn) _todoAddFormCloser = null;
}
// 退出详情前收口当前打开的添加框(内联框 close / 底部常驻框 collapse, 都会清各自草稿),
// 并复位连续录入态: 保证"返回再进详情"是折叠的全新状态。
// 进程被杀不经过这里(直接重载), localStorage 草稿保留, 切 App 恢复不受影响。
function todoExitDetailCloseAddForm() {
  var closer = _todoAddFormCloser;
  _todoAddFormCloser = null;
  if (closer) { try { closer(); } catch (e) {} }
  window._todoAdderActive = 0;
}
// resize 多由软键盘弹起引起(只变高度): 此时重算视图会触发全量重绘, 销毁正在输入的
// 临时"添加子任务"框。仅在可视【宽度】变化(旋转/拖窗跨越 640px)时才重算, 与监听本意一致。
var _todoLastInnerWidth = window.innerWidth;
function todoApplyViewOnResize(getRowsFn, onDrawTree) {
  var w = window.innerWidth;
  if (w === _todoLastInnerWidth) return;
  _todoLastInnerWidth = w;
  if (_todoView !== 'default') applyTodoView(getRowsFn, onDrawTree);
}
// 内联添加框用的自包含"重复规则"控件(与编辑弹窗 todoFormHtml 同口径, 无 id 避免多实例冲突):
// 不重复 / 每日 / 每周 / 每月(按日期) / 每月第 N 个星期 X / 每年, 含"每 N 单位"数字框与 nth/星期双下拉
// 返回 { el, get() }; get() → { recurrence, recur_interval, recur_nth, recur_weekday }(不重复时全 null)
function todoBuildRecurControl() {
  var root = document.createElement('div');
  root.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:4px 0;flex:1 1 100%;';
  var sel = document.createElement('select');
  sel.style.cssText = 'padding:4px 8px;flex:1;min-width:150px;';
  [['', '不重复'], ['daily', '每日'], ['weekly', '每周'], ['monthly', '每月 (按日期, 如每月 5 号)'],
   ['monthly_nth_weekday', '每月第 N 个星期 X'], ['yearly', '每年']].forEach(function(o){
    var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op);
  });
  var nBox = document.createElement('span');
  nBox.style.cssText = 'display:none;align-items:center;gap:4px;color:var(--muted);font-size:13px;';
  var nInput = document.createElement('input');
  nInput.type = 'number'; nInput.min = '1'; nInput.max = '99'; nInput.value = '1';
  nInput.style.cssText = 'width:58px;padding:4px 6px;text-align:center;';
  var unit = document.createElement('span');
  nBox.appendChild(document.createTextNode('每')); nBox.appendChild(nInput); nBox.appendChild(unit);
  var nthWrap = document.createElement('div');
  nthWrap.style.cssText = 'display:none;gap:8px;align-items:center;flex-basis:100%;flex-wrap:wrap;';
  var nthSel = document.createElement('select'); nthSel.style.cssText = 'padding:4px 8px;flex:1;min-width:110px;';
  [['1', '第一个'], ['2', '第二个'], ['3', '第三个'], ['4', '第四个'], ['5', '最后一个']].forEach(function(o){
    var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; nthSel.appendChild(op);
  });
  var wdSel = document.createElement('select'); wdSel.style.cssText = 'padding:4px 8px;flex:1;min-width:110px;';
  [['1', '周一'], ['2', '周二'], ['3', '周三'], ['4', '周四'], ['5', '周五'], ['6', '周六'], ['0', '周日']].forEach(function(o){
    var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; wdSel.appendChild(op);
  });
  nthWrap.appendChild(document.createTextNode('的')); nthWrap.appendChild(nthSel); nthWrap.appendChild(wdSel);
  root.appendChild(sel); root.appendChild(nBox); root.appendChild(nthWrap);
  var UNITS = { daily: '天', weekly: '周', monthly: '月', monthly_nth_weekday: '月', yearly: '年' };
  function sync() {
    var v = sel.value;
    nBox.style.display = v ? 'inline-flex' : 'none';
    if (v) unit.textContent = UNITS[v] || '天';
    nthWrap.style.display = (v === 'monthly_nth_weekday') ? 'flex' : 'none';
  }
  sel.addEventListener('change', sync); sync();
  function get() {
    var v = sel.value;
    if (!v) return { recurrence: null, recur_interval: null, recur_nth: null, recur_weekday: null };
    var iv = parseInt(nInput.value, 10);
    if (!isFinite(iv) || iv < 1) iv = 1;
    if (iv > 99) iv = 99;
    var out = { recurrence: v, recur_interval: iv, recur_nth: null, recur_weekday: null };
    if (v === 'monthly_nth_weekday') {
      out.recur_nth = parseInt(nthSel.value, 10);
      out.recur_weekday = parseInt(wdSel.value, 10);
    }
    return out;
  }
  return { el: root, get: get };
}
// 内联子任务添加输入行(卡片视图 / 完整树视图): 收 标题(必填) + 截止日期(child_due 模式必填, 默认今天)
// + 重复规则(child_due 模式, 与编辑弹窗同口径) + 备注(可选).
// btnEl: 触发按钮 DOM, 用来定位"就近宿主"(优先卡片, 其次树节点行, 输入行插到宿主下方一行)
// parentNode: 数据节点; submitFn(payload)-> Promise (业务侧决定 API endpoint 和 reload)
// 详情页不用此函数, 详情页用 mountDetailAdder 在子任务列表末尾常驻一个输入行(MS To Do 风格)
// options.isDetail: 详情页内行 ＋(显示"添加到"面包屑); options.onAddForRoot: ✕ 改为主任务时展开主任务卡片
function openInlineAddChild(btnEl, parentNode, submitFn, options) {
  options = options || {};
  if (!btnEl || !parentNode || typeof submitFn !== 'function') return;
  // 与行右滑互斥：展开添加框前收起已打开的右滑层
  todoSwipeCloseAll();
  // 就近宿主: 卡片视图 → .todo-card; 完整树视图 → .todo-node
  var host = btnEl.closest ? (btnEl.closest('.todo-card') || btnEl.closest('.todo-node')) : null;
  if (!host || !host.parentNode) return;
  // 幂等: 同宿主下已有活跃输入行则直接聚焦并抬升到键盘上方
  var exist = host.nextElementSibling;
  if (exist && exist.classList && exist.classList.contains('todo-inline-add')) {
    var f0 = exist.querySelector('input, textarea');
    if (f0) { f0.focus(); todoLiftIntoView(exist); }
    return;
  }
  // 逐级门控: 能否给新子任务设日期/重复只看【直接父】是否勾选 child_due(与编辑弹窗同口径)
  var childDueMode = !!parentNode.child_due;
  // 进程重建恢复: 持久记录的父任务正是本任务时, 打开后回填标题/备注/日期且不抢焦点(不弹键盘)
  var _rec0 = todoInlineRec();
  var restoring = !!(_rec0 && _rec0.parent === parentNode.id);
  var box = document.createElement('div');
  box.className = 'todo-inline-add';
  var titleEl;
  if (childDueMode) titleEl = todoCreateTitleInput('todo-inline-add__title', '子任务标题(支持换行)');
  else {
    titleEl = document.createElement('textarea');
    titleEl.rows = 1; titleEl.placeholder = '子任务标题(支持换行)'; titleEl.className = 'todo-inline-add__title';
  }
  var noteEl = document.createElement('textarea');
  noteEl.rows = 1; noteEl.placeholder = '备注(可选)'; noteEl.className = 'todo-inline-add__note';
  var noteCtl = todoBindNoteToggle(noteEl); // 备注默认隐藏，点"添加备注"再展开（快捷添加）
  var dueEl = null, recurCtl = null;
  if (childDueMode) {
    var optRow = document.createElement('div');
    optRow.className = 'todo-inline-add__opts';
    optRow.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:4px 0;';
    dueEl = document.createElement('input');
    dueEl.type = 'date'; dueEl.className = 'todo-inline-add__due';
    dueEl.style.cssText = 'padding:4px 8px;';
    dueEl.value = todoTodayStr(); // 与编辑弹窗一致: 截止日期默认今天
    recurCtl = todoBuildRecurControl();
    optRow.appendChild(dueEl); optRow.appendChild(recurCtl.el);
    box.appendChild(optRow);
  }
  var actions = document.createElement('div'); actions.className = 'todo-inline-add__actions';
  var saveBtn = document.createElement('button'); saveBtn.type = 'button'; saveBtn.className = 'btn sm'; saveBtn.textContent = '保存';
  var cancelBtn = document.createElement('button'); cancelBtn.type = 'button'; cancelBtn.className = 'btn sm gray'; cancelBtn.textContent = '取消';
  var hint = document.createElement('span'); hint.className = 'todo-inline-add__hint muted';
  hint.textContent = childDueMode ? '可设置截止日期与重复' : '继承上级任务的日期/优先级/分类';
  actions.appendChild(saveBtn); actions.appendChild(cancelBtn); actions.appendChild(hint);
  box.insertBefore(titleEl, box.firstChild);
  box.appendChild(noteCtl.toggle);
  box.appendChild(noteEl);
  box.appendChild(actions);
  // 详情页: 卡片顶部"添加到：xxx"面包屑, 深层节点额外给 ✕ 改为主任务(主任务自身的直接子不显示)
  if (options.isDetail) {
    var crumbEl = document.createElement('div');
    crumbEl.className = 'todo-add-crumb';
    crumbEl.innerHTML = '<span>添加到：</span><b></b>';
    crumbEl.querySelector('b').textContent = parentNode.title;
    var isRootItself = parentNode._root && parentNode._root.id === parentNode.id;
    if (!isRootItself && options.onAddForRoot) {
      var resetBtn = document.createElement('button');
      resetBtn.type = 'button'; resetBtn.className = 'todo-add-crumb__reset';
      resetBtn.title = '改为主任务';
      resetBtn.innerHTML = '<span class="todo-add-crumb__reset-x">✕</span><span class="todo-add-crumb__reset-text">改为主任务</span>';
      resetBtn.addEventListener('click', function(){
        close();
        options.onAddForRoot();
      });
      crumbEl.appendChild(resetBtn);
    }
    box.insertBefore(crumbEl, titleEl);
    todoBindCrumbCompact(crumbEl);
  }
  host.parentNode.insertBefore(box, host.nextSibling);
  autoGrowTextarea(titleEl); autoGrowTextarea(noteEl);
  if (dueEl) {
    todoBindNaturalDue(titleEl, function(d) {
      dueEl.value = d;
      dueEl.dispatchEvent(new Event('change', { bubbles: true }));
    });
    dueEl.addEventListener('change', function() { todoSyncNaturalDueChip(titleEl, dueEl.value); });
  }
  // 单例: 注册关闭动作(打开本框会自动关掉画面上其它添加框); 键盘弹起时把输入框抬到可视区
  function onVV() { if (box.isConnected) todoLiftIntoView(box); }
  var suppress = false; // 本次 close 是否由保存触发(需解除恢复锁)
  function close() {
    todoInlineClear(); // 取消/保存成功/被其它添加框顶替: 清持久记录
    if (suppress) { suppress = false; todoUnlockAddRestore(); }
    document.removeEventListener('click', onDocClick, true);
    if (box.parentNode) box.parentNode.removeChild(box);
    if (window.visualViewport) window.visualViewport.removeEventListener('resize', onVV);
    todoUnregisterAddForm(close);
  }
  // 点击框外任意位置即收起(与 Esc/取消同语义): 捕获阶段监听, 行内按钮 stopPropagation 也拦得到。
  // 排除: 框内部、➕触发按钮(自身 handler 负责打开/聚焦)、弹窗内部(校验失败 alertModal 点确定要保留输入)。
  // 重绘把 box 销毁但没走 close 时, 借 isConnected 自清理, 不留僵尸监听。
  function onDocClick(e) {
    if (!box.isConnected) { document.removeEventListener('click', onDocClick, true); return; }
    var t = e.target;
    // .dp-pop: 自定义日期选择器弹层挂在 body 下, 点日期不能被判为框外点击
    if (t && t.closest && (t.closest('.todo-inline-add') || t.closest('[data-addchild]') || t.closest('.modal-mask') || t.closest('.dp-pop'))) return;
    close();
  }
  document.addEventListener('click', onDocClick, true);
  todoRegisterAddForm(close); // 可能先关掉旧框(其 close 已清旧记录), 之后再写本框记录
  function persist() {
    var draftExtra = todoEditorDraftExtra(titleEl);
    todoInlineWrite({
      parent: parentNode.id,
      title: titleEl.value || '',
      raw_title: draftExtra ? draftExtra.raw_title : (titleEl.value || ''),
      suppressed: draftExtra && draftExtra.suppressed ? draftExtra.suppressed : [],
      note: noteEl.value || '',
      due: dueEl ? dueEl.value : ''
    });
  }
  titleEl.addEventListener('input', persist);
  noteEl.addEventListener('input', persist);
  if (dueEl) dueEl.addEventListener('change', persist);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', onVV);
  if (restoring) {
    titleEl.value = _rec0.raw_title || _rec0.title || '';
    if (_rec0.suppressed) titleEl.__todoSuppressedRanges = _rec0.suppressed;
    noteEl.value = _rec0.note || '';
    if (_rec0.note) noteCtl.show(false);
    if (dueEl && typeof _rec0.due === 'string') dueEl.value = _rec0.due;
    titleEl.dispatchEvent(new Event('input')); // 触发 autoGrow; persist 同步落盘
    if (dueEl && typeof _rec0.due === 'string') {
      dueEl.value = _rec0.due;
      todoSyncNaturalDueChip(titleEl, dueEl.value);
    }
    noteEl.dispatchEvent(new Event('input'));
    // 恢复态不主动 focus/抬升(避免切回 App 就弹键盘); 用户点入即正常输入
  } else {
    persist(); // 用户主动打开: 空框也记录, 切后台被杀后整框可恢复
    setTimeout(function(){ titleEl.focus(); todoLiftIntoView(box); }, 50);
  }

  async function submit() {
    var title = todoEditorSaveTitle(titleEl);
    if (!title) { alertModal('请填写子任务标题', { ok: false }); titleEl.focus(); return; }
    // child_due 模式: 截止日期必填(默认今天, 被清空则拦截)
    if (childDueMode && dueEl && !dueEl.value) { alertModal('请选择截止日期（默认今天）', { ok: false }); dueEl.focus(); return; }
    if (saveBtn.disabled) return;
    saveBtn.disabled = true; cancelBtn.disabled = true;
    var payload = { title: title, parent_id: parentNode.id };
    var note = (noteEl.value || '').trim();
    if (note) payload.note = note;
    if (childDueMode) {
      payload.due_date = dueEl.value ? dueEl.value : null;
      var r = recurCtl.get();
      if (r.recurrence) {
        payload.recurrence = r.recurrence;
        payload.recur_interval = r.recur_interval;
        payload.recur_nth = r.recur_nth;
        payload.recur_weekday = r.recur_weekday;
      }
    }
    // 保存引发的重绘不应触发自动恢复(否则刚提交的内容会被重新展开): 上锁, close 后释放
    suppress = true;
    todoLockAddRestore();
    try {
      await submitFn(payload);
      close();
    } catch (err) {
      suppress = false; todoUnlockAddRestore();
      saveBtn.disabled = false; cancelBtn.disabled = false;
      if (typeof alertModal === 'function') alertModal((err && err.message) || '保存失败', {ok:false});
    }
  }
  saveBtn.addEventListener('click', submit);
  cancelBtn.addEventListener('click', close);
  // Enter 交给 textarea 默认换行行为, 不再拦截保存; 只保留 Esc 取消
  titleEl.addEventListener('keydown', function(e){ if (e.key === 'Escape') { e.preventDefault(); close(); } });
  noteEl.addEventListener('keydown', function(e){ if (e.key === 'Escape') { e.preventDefault(); close(); } });
}
// 内联添加框「备注」：默认隐藏走快捷添加（同新建表单把备注收进"更多选项"的口径），
// 点"📝 添加备注"就地展开。返回 { toggle, show(focus), reset() }：
// 草稿/恢复带备注时调 show(false) 直接展开，收起时 reset() 复位。
function todoBindNoteToggle(noteEl) {
  var toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'todo-addnote-toggle muted';
  toggle.textContent = '📝 添加备注';
  toggle.style.cssText = 'align-self:flex-start;border:none;background:none;padding:2px 0;font-size:13px;cursor:pointer;';
  noteEl.style.display = 'none';
  function show(focus) {
    noteEl.style.display = 'block';
    toggle.style.display = 'none';
    if (focus) noteEl.focus();
  }
  function reset() {
    noteEl.style.display = 'none';
    toggle.style.display = '';
  }
  toggle.addEventListener('click', function () { show(true); });
  return { toggle: toggle, show: show, reset: reset };
}
// 面包屑"添加到：xxx"标题过长(被省略号截断)时: 收起「改为主任务」文字只留 ✕ 图标, 保证单行不换行。
// 检测标题 b 自身 scrollWidth>clientWidth(b 有 min-width:0 会无限吸收收缩, crumb 整体不溢出, 不能测 crumb);
// 退出加迟滞: 须容器宽 >= 各部分全文宽之和, 防止 compact 让按钮变窄→b 松开→解除→又压缩 的反馈抖动
function todoBindCrumbCompact(crumbEl) {
  if (!crumbEl || typeof ResizeObserver === 'undefined') return null;
  var btnFullW = 0; // 按钮完整态宽(含文字), compact 后文字隐藏 scrollWidth 会变小, 需缓存
  function fullW() {
    var parts = crumbEl.children, w = 0;
    for (var i = 0; i < parts.length; i++) {
      var el = parts[i];
      w += (el.classList && el.classList.contains('todo-add-crumb__reset')) ? btnFullW : el.scrollWidth;
    }
    return w + Math.max(0, parts.length - 1) * 6;
  }
  function sync() {
    if (!crumbEl.isConnected) return;
    var bEl = crumbEl.querySelector('b');
    if (!bEl) return;
    if (!crumbEl.classList.contains('is-compact')) {
      var btnEl = crumbEl.querySelector('.todo-add-crumb__reset');
      if (btnEl) btnFullW = btnEl.scrollWidth;
    }
    if (bEl.scrollWidth > bEl.clientWidth + 1) {
      crumbEl.classList.add('is-compact');
    } else if (crumbEl.clientWidth + 1 >= fullW()) {
      crumbEl.classList.remove('is-compact');
    }
  }
  var ro = new ResizeObserver(function(){
    // 兜底: 元素被重绘移除而调用方未显式 disconnect 时, 移除会触发一次回调, 在此自断释放闭包
    if (!crumbEl.isConnected) { ro.disconnect(); return; }
    sync();
  });
  ro.observe(crumbEl);
  sync();
  return ro; // 调用方在 DOM 销毁时 disconnect，避免重绘泄漏 observer 及其闭包
}
// 详情页底部常驻"+ 添加子任务"占位行(MS To Do 风格): 点击在列表末尾就地展开为小卡片
// 卡片顶部面包屑明示添加目标；深层节点(非详情根)且提供 onAddForRoot 时额外给「✕ 改为主任务」
// container: 详情页 #todoTree 容器; parentNode: 当前任务; submitFn(payload)-> Promise;
// onAddForRoot(): 深层添加时切回给主任务添加
function mountDetailAdder(container, parentNode, submitFn, onAddForRoot) {
  if (!container || !parentNode || typeof submitFn !== 'function') return;
  var wrap = document.createElement('div');
  wrap.className = 'todo-detail-adder collapsed';
  wrap.setAttribute('data-owner-id', parentNode.id);

  var placeholder = document.createElement('button');
  placeholder.type = 'button'; placeholder.className = 'todo-detail-adder__placeholder';
  placeholder.innerHTML = '<span class="todo-detail-adder__plus">＋</span><span>添加子任务</span>';

  // 逐级门控: 能否给新子任务设日期/重复只看【直接父】是否勾选 child_due(与编辑弹窗同口径)
  var childDueMode = !!parentNode.child_due;
  var editor = document.createElement('div'); editor.className = 'todo-detail-adder__editor';
  var titleEl;
  if (childDueMode) titleEl = todoCreateTitleInput('todo-detail-adder__title', '子任务标题(支持换行)');
  else {
    titleEl = document.createElement('textarea');
    titleEl.rows = 1; titleEl.placeholder = '子任务标题(支持换行)'; titleEl.className = 'todo-detail-adder__title';
  }
  var noteEl = document.createElement('textarea');
  noteEl.rows = 1; noteEl.placeholder = '备注(可选)'; noteEl.className = 'todo-detail-adder__note';
  var noteCtl = todoBindNoteToggle(noteEl); // 备注默认隐藏，点"添加备注"再展开（快捷添加）
  var dueEl = null, recurCtl = null;
  if (childDueMode) {
    var optRow = document.createElement('div');
    optRow.className = 'todo-detail-adder__opts';
    optRow.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:4px 0;';
    dueEl = document.createElement('input');
    dueEl.type = 'date';
    dueEl.style.cssText = 'padding:4px 8px;';
    dueEl.value = todoTodayStr(); // 与编辑弹窗一致: 截止日期默认今天
    recurCtl = todoBuildRecurControl();
    optRow.appendChild(dueEl); optRow.appendChild(recurCtl.el);
    editor.appendChild(optRow);
  }
  var crumbEl = document.createElement('div');
  crumbEl.className = 'todo-add-crumb';
  crumbEl.innerHTML = '<span>添加到：</span><b></b>';
  crumbEl.querySelector('b').textContent = parentNode.title;
  // 深层节点(非详情根)：给「✕ 改为主任务」，切回给主任务添加（先收起本框，再程序化点根级占位）
  var isRootItself = parentNode._root && parentNode._root.id === parentNode.id;
  if (!isRootItself && typeof onAddForRoot === 'function') {
    var rootResetBtn = document.createElement('button');
    rootResetBtn.type = 'button'; rootResetBtn.className = 'todo-add-crumb__reset';
    rootResetBtn.title = '改为主任务';
    rootResetBtn.innerHTML = '<span class="todo-add-crumb__reset-x">✕</span><span class="todo-add-crumb__reset-text">改为主任务</span>';
    rootResetBtn.addEventListener('click', function () {
      collapse();
      onAddForRoot(parentNode._root ? parentNode._root.id : parentNode.id);
    });
    crumbEl.appendChild(rootResetBtn);
  }
  var row = document.createElement('div'); row.className = 'todo-detail-adder__row';
  var saveBtn = document.createElement('button'); saveBtn.type = 'button'; saveBtn.className = 'btn sm todo-detail-adder__save'; saveBtn.textContent = '添加';
  var cancelBtn = document.createElement('button'); cancelBtn.type = 'button'; cancelBtn.className = 'btn sm gray todo-detail-adder__cancel'; cancelBtn.textContent = '取消';
  var hint = document.createElement('span'); hint.className = 'todo-detail-adder__hint muted';
  hint.textContent = childDueMode ? '可设置截止日期与重复' : '继承上级任务的日期/优先级/分类';
  row.appendChild(saveBtn); row.appendChild(cancelBtn); row.appendChild(hint);
  editor.insertBefore(titleEl, editor.firstChild);
  editor.appendChild(noteCtl.toggle);
  editor.appendChild(noteEl);
  editor.appendChild(row);

  editor.insertBefore(crumbEl, editor.firstChild);
  var crumbRO = todoBindCrumbCompact(crumbEl);
  wrap.appendChild(placeholder); wrap.appendChild(editor);
  container.appendChild(wrap);
  autoGrowTextarea(titleEl); autoGrowTextarea(noteEl);
  if (dueEl) {
    todoBindNaturalDue(titleEl, function(d) {
      dueEl.value = d;
      dueEl.dispatchEvent(new Event('change', { bubbles: true }));
    });
    dueEl.addEventListener('change', function() { todoSyncNaturalDueChip(titleEl, dueEl.value); });
  }
  // 键盘弹起时把输入框抬到可视区(修复手机上被键盘盖住)
  function onVV() {
    if (!wrap.isConnected) { if (window.visualViewport) window.visualViewport.removeEventListener('resize', onVV); return; }
    if (wrap.classList.contains('editing')) todoLiftIntoView(wrap);
  }
  // 草稿(按直接父 id 隔离): 防 App 切后台进程被回收后, 详情页未保存的子任务输入丢失。
  // 只暂存标题/备注/日期; 取消(Esc)、保存成功走 collapse 清除, 仅异常退出保留。
  var DRAFT_KEY = 'todo_adder_draft_' + parentNode.id;
  function draftSave() {
    try {
      var t = titleEl.value || '', n = noteEl.value || '';
      var draftExtra = todoEditorDraftExtra(titleEl);
      var rawTitle = draftExtra ? draftExtra.raw_title : t;
      if (!t && !n && !rawTitle) { localStorage.removeItem(DRAFT_KEY); return; }
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        title: t, raw_title: rawTitle,
        suppressed: draftExtra && draftExtra.suppressed ? draftExtra.suppressed : [],
        note: n, due: dueEl ? dueEl.value : ''
      }));
    } catch (e) {}
  }
  function draftClear() { try { localStorage.removeItem(DRAFT_KEY); } catch (e) {} }
  function draftLoad() { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { return null; } }
  titleEl.addEventListener('input', draftSave);
  noteEl.addEventListener('input', draftSave);
  if (dueEl) dueEl.addEventListener('change', draftSave);
  // 进程重建后重挂载: 有草稿则展开回填(不抢焦点, 避免切回就弹键盘); 无草稿时沿用连续录入态
  var _draft = draftLoad();
  if (!_todoAddRestoreLocked && _draft && (_draft.title || _draft.note || _draft.raw_title)) {
    titleEl.value = _draft.raw_title || _draft.title || '';
    if (_draft.suppressed) titleEl.__todoSuppressedRanges = _draft.suppressed;
    noteEl.value = _draft.note || '';
    if (_draft.note) noteCtl.show(false);
    if (dueEl && typeof _draft.due === 'string') dueEl.value = _draft.due;
    titleEl.dispatchEvent(new Event('input'));
    if (dueEl && typeof _draft.due === 'string') {
      dueEl.value = _draft.due;
      todoSyncNaturalDueChip(titleEl, dueEl.value);
    }
    noteEl.dispatchEvent(new Event('input'));
    wrap.classList.remove('collapsed'); wrap.classList.add('editing');
    todoRegisterAddForm(collapse);
    bindDocClick();
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onVV);
  } else if (window._todoAdderActive) {
    // 若上次保存后处于连续录入态, 重绘后自动展开(与 expand 同口径: 注册单例 + 抬升)
    wrap.classList.remove('collapsed'); wrap.classList.add('editing');
    todoRegisterAddForm(collapse);
    bindDocClick();
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onVV);
    setTimeout(function(){ titleEl.focus(); todoLiftIntoView(wrap); }, 50);
  }

  // 点击框外任意位置即收起(与取消/Esc 同语义): 捕获阶段监听, 行内按钮 stopPropagation 也拦得到。
  // 排除: 框自身(含占位符)、弹窗内部(校验失败 alertModal 点确定要保留输入);
  // 重绘销毁 wrap 但没走 collapse 时借 isConnected 自清理, 不留僵尸监听。
  function onDocClick(e) {
    if (!wrap.isConnected) { document.removeEventListener('click', onDocClick, true); return; }
    var t = e.target;
    // .dp-pop: 自定义日期选择器弹层挂在 body 下, 点日期不能被判为框外点击
    if (t && t.closest && (t.closest('.todo-detail-adder') || t.closest('.modal-mask') || t.closest('.dp-pop'))) return;
    collapse();
  }
  function bindDocClick() {
    document.removeEventListener('click', onDocClick, true);
    document.addEventListener('click', onDocClick, true);
  }
  function expand() {
    wrap.classList.remove('collapsed');
    wrap.classList.add('editing');
    window._todoAdderActive = 1;
    // 单例: 展开本框会自动关掉画面上其它添加框
    todoRegisterAddForm(collapse);
    bindDocClick();
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onVV);
    setTimeout(function(){ titleEl.focus(); todoLiftIntoView(wrap); }, 50);
  }
  var suppress = false; // 本次 collapse 是否由保存触发(需解除恢复锁)
  function collapse() {
    // 先立即收起(display:none)给点击即时反馈, 再做清值/解绑: 否则先在 editor 可见态 dispatch input,
    // autoGrow 读 scrollHeight 触发强制同步布局, 任务多的详情页手机上表现为"点取消后卡一下才收起"。
    // 隐藏后清值/dispatch 的布局不可见且更省(display:none 元素 scrollHeight=0), 视觉效果一致。
    wrap.classList.remove('editing');
    wrap.classList.add('collapsed');
    window._todoAdderActive = 0;
    draftClear(); // 收起(取消/Esc/保存成功)即清草稿
    if (suppress) { suppress = false; todoUnlockAddRestore(); }
    titleEl.value = ''; noteEl.value = '';
    noteCtl.reset();
    if (dueEl) dueEl.value = todoTodayStr(); // 复位后截止日期仍默认今天
    // 触发一次 input 让 autoGrow 复位
    titleEl.dispatchEvent(new Event('input')); noteEl.dispatchEvent(new Event('input'));
    saveBtn.disabled = false; cancelBtn.disabled = false; // 收起时恢复按钮, 下次展开可再点
    if (window.visualViewport) window.visualViewport.removeEventListener('resize', onVV);
    document.removeEventListener('click', onDocClick, true);
    todoUnregisterAddForm(collapse);
  }
  async function submit() {
    var title = todoEditorSaveTitle(titleEl);
    if (!title) { alertModal('请填写子任务标题', { ok: false }); titleEl.focus(); return; }
    // child_due 模式: 截止日期必填(默认今天, 被清空则拦截)
    if (childDueMode && dueEl && !dueEl.value) { alertModal('请选择截止日期（默认今天）', { ok: false }); dueEl.focus(); return; }
    if (saveBtn.disabled) return;
    saveBtn.disabled = true; cancelBtn.disabled = true;
    var payload = { title: title, parent_id: parentNode.id };
    var note = (noteEl.value || '').trim();
    if (note) payload.note = note;
    if (childDueMode) {
      payload.due_date = dueEl.value ? dueEl.value : null;
      var r = recurCtl.get();
      if (r.recurrence) {
        payload.recurrence = r.recurrence;
        payload.recur_interval = r.recur_interval;
        payload.recur_nth = r.recur_nth;
        payload.recur_weekday = r.recur_weekday;
      }
    }
    try {
      // 先置 0: submitFn 内部会 loadTodos → 重绘详情, 新挂载的添加框读到 0 即保持折叠(不自动展开).
      // 必须在 await 之前 —— 重绘发生在 submitFn 内部, 晚了新框已按 1 展开.
      window._todoAdderActive = 0;
      // 保存引发的重绘不触发草稿自动恢复(否则刚提交的内容会被重新展开)
      suppress = true;
      todoLockAddRestore();
      await submitFn(payload);
      // 未重绘的极端情况下就地收起(重绘时本闭包持有的是已移除的旧 wrap, 操作无视觉影响)
      collapse();
    } catch (err) {
      suppress = false; todoUnlockAddRestore();
      saveBtn.disabled = false; cancelBtn.disabled = false;
      if (typeof alertModal === 'function') alertModal((err && err.message) || '保存失败', {ok:false});
    }
  }
  placeholder.addEventListener('click', expand);
  saveBtn.addEventListener('click', submit);
  cancelBtn.addEventListener('click', collapse);
  // Enter 保留 textarea 默认换行行为, 不再拦截提交; Esc 折回占位符(等价点取消)
  titleEl.addEventListener('keydown', function(e){ if (e.key === 'Escape') { e.preventDefault(); collapse(); } });
  noteEl.addEventListener('keydown', function(e){ if (e.key === 'Escape') { e.preventDefault(); collapse(); } });
  // 重绘(innerHTML 销毁 wrap)前由 todoCleanupMountedAdders 统一调用:
  // 断开 ResizeObserver、移除 visualViewport/document 监听, 否则频繁重绘会线性累积僵尸监听导致越来越卡。
  // 不清草稿——草稿在 localStorage, 由重绘后新挂载的 adder 恢复(与旧的直接销毁行为一致)。
  wrap._todoCleanup = function(){
    if (crumbRO) crumbRO.disconnect();
    if (window.visualViewport) window.visualViewport.removeEventListener('resize', onVV);
    document.removeEventListener('click', onDocClick, true);
    todoUnregisterAddForm(collapse);
  };
}
// 打开「添加子任务」（详情式 mountDetailAdder）：分组 adder 在子树容器内（已预挂），
// 叶子首次添加则动态挂载到 wrap；随后程序化点占位行展开编辑器
function todoOpenDetailAdder(wrap, node, submitFn, onAddForRoot) {
  // 只取属于 node 自身的添加框（按 owner id 精确匹配）；
  // wrap 内后代节点也各自挂了添加框，裸 querySelector('.todo-detail-adder') 会误取第一个
  var adderSel = '.todo-detail-adder[data-owner-id="' + node.id + '"]';
  var adder = wrap.querySelector(adderSel);
  if (!adder) {
    mountDetailAdder(wrap, node, submitFn, onAddForRoot);
    adder = wrap.querySelector(adderSel);
  }
  // 节点折叠时先展开子树，否则编辑器在隐藏容器内不可见
  var host = adder.closest ? adder.closest('.todo-acc__kids,.todo-children') : null;
  if (host && host.classList.contains('collapsed')) {
    host.classList.remove('collapsed');
    var caret0 = wrap.querySelector('.todo-acc__caret.is-collapsed,.todo-caret.collapsed');
    if (caret0) caret0.classList.remove('is-collapsed', 'collapsed');
    // 手风琴(acc kids)与页面式详情内子树(body.todo-detail)用 _todoCollapsed；
    // 完整树主列表用 _todoTreeCollapsed（默认折叠，➕展开即登记为用户显式展开）
    if (host.classList.contains('todo-acc__kids') || document.body.classList.contains('todo-detail')) {
      _todoCollapsed[node.id] = false;
    } else {
      _todoTreeCollapsed[node.id] = false;
    }
  }
  var ph = adder && adder.querySelector('.todo-detail-adder__placeholder');
  if (ph) ph.click();
}
// 速览(flat)叶子行的「添加子任务」：叶子行直接平铺在组容器内、无独立 .todo-node 包裹，
// 在该叶子行之后插一个 holder 挂载 adder；深层叶子的「✕ 改为主任务」经 onAddForRoot 切回组根级。
function todoOpenFlatLeafAdder(groupWrap, rowEl, node, submitFn, onAddForRoot) {
  var adderSel = '.todo-detail-adder[data-owner-id="' + node.id + '"]';
  var adder = groupWrap.querySelector(adderSel);
  if (!adder) {
    var holder = document.createElement('div');
    holder.className = 'flat-leaf-adder-holder';
    groupWrap.insertBefore(holder, rowEl.nextSibling);
    mountDetailAdder(holder, node, submitFn, onAddForRoot);
    adder = holder.querySelector('.todo-detail-adder');
  }
  var ph = adder && adder.querySelector('.todo-detail-adder__placeholder');
  if (ph) ph.click();
}
// 子任务拖拽排序（仅同级重排），两个入口共用一套 beginDrag/moveTo/finishDrag:
//   手机(触摸): 长按整行 ~350ms 进入拖拽 —— 长按期间移动 >10px 判定为滚动/左滑手势, 取消, 绝不抢滚动;
//               进入瞬间振动 + 行"抬起"(放大/阴影), 拖动时同父兄弟按位置实时让位, 松手提交, 未移动则回弹;
//               长按只在行主体生效(避开勾选框/操作按钮/输入区), 长按松手不会误触发行展开/折叠.
//   PC(鼠标/笔): 行尾拖拽手柄按住即拖(手柄在窄屏 CSS 隐藏, 手机只走长按).
// handle: 拖拽手柄按钮；wrap: 该节点 .todo-node 容器；node: 数据节点；opts.onReorder(parentId, ids)
function todoBindDrag(handle, wrap, node, opts) {
  var LONG_PRESS_MS = 350, MOVE_CANCEL = 10;
  var dragging = false, parentBox = null;
  var lpTimer = null, lpArmed = false, startX = 0, startY = 0, pulled = false;
  // App 原生壳下拉刷新(SwipeRefreshLayout)在原生层拦截触摸: 长按后拖动会被它抢走(WebView 收 touchcancel),
  // 导致"拖不动 + 触发下拉刷新". JS preventDefault 挡不住原生父容器, 必须经 AppShell 桥在长按手势期间禁用.
  // 禁用走桥的 _appShellPullDisable(同步去重状态), 否则手势结束后的恢复会被 report 的"状态未变"去重跳过.
  function appShellPullDisable() {
    try {
      if (typeof window._appShellPullDisable === 'function') window._appShellPullDisable();
      else if (window.AppShell && typeof window.AppShell.setPullRefresh === 'function') window.AppShell.setPullRefresh(false);
    } catch (e) {}
  }
  function appShellRefresh() {
    try {
      if (typeof window._appShellReport === 'function') window._appShellReport();
      else if (window.AppShell && typeof window.AppShell.setPullRefresh === 'function') window.AppShell.setPullRefresh(true);
    } catch (e) {}
  }

  function siblings() {
    return Array.prototype.filter.call(parentBox.children, function(el){
      return el.classList && el.classList.contains('todo-node');
    });
  }
  // 拖动中按 clientY 在同父兄弟中点定位插入(实时让位)
  function moveTo(y) {
    if (!dragging) return;
    var sibs = siblings();
    for (var i = 0; i < sibs.length; i++) {
      var el = sibs[i];
      if (el === wrap) continue;
      var r = el.getBoundingClientRect();
      var mid = r.top + r.height / 2;
      if (y < mid) { if (el !== wrap.nextSibling) parentBox.insertBefore(wrap, el); return; }
    }
    // 沉底: 插到最后一个 .todo-node 之后即可, 不能 appendChild——
    // 容器尾部恒有添加子任务框, 详情页还有已完成拍平区, append 会把任务挂到这些非节点元素下面
    var last = sibs[sibs.length - 1];
    if (last && last !== wrap) parentBox.insertBefore(wrap, last.nextSibling);
  }
  // 长按后松手浏览器会补一次合成 click(会展开/折叠子任务), 捕获阶段吞掉这一拍
  function suppressClickOnce() {
    function h(e){ e.stopPropagation(); e.preventDefault(); wrap.removeEventListener('click', h, true); }
    wrap.addEventListener('click', h, true);
    setTimeout(function(){ wrap.removeEventListener('click', h, true); }, 400);
  }
  function beginDrag() {
    if (dragging || !lpArmed) return;
    dragging = true; lpArmed = false;
    parentBox = wrap.parentNode; // .todo-children
    wrap.classList.add('dragging');
    document.body.classList.add('todo-dragging');
    if (navigator.vibrate) { try { navigator.vibrate(15); } catch(err){} }
    suppressClickOnce();
  }
  // 收集同父容器里 .todo-node 的 data-id 顺序(cleanup 不重置 parentBox, 松手后仍可读)
  function collectIds(box) {
    return Array.prototype.filter.call(box.children, function(el){
      return el.classList && el.classList.contains('todo-node');
    }).map(function(el){ return parseInt(el.getAttribute('data-id'), 10); });
  }
  function removePtrListeners() {
    document.removeEventListener('pointermove', onPtrMove, true);
    document.removeEventListener('pointerup', onPtrUp, true);
    document.removeEventListener('pointercancel', onPtrUp, true);
  }
  function removeTouchListeners() {
    document.removeEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    document.removeEventListener('touchend', onTouchEnd, true);
    document.removeEventListener('touchcancel', onTouchEnd, true);
  }
  function cleanup() {
    if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
    lpArmed = false;
    if (dragging) {
      dragging = false;
      wrap.classList.remove('dragging');
      document.body.classList.remove('todo-dragging');
    }
    if (pulled) { pulled = false; appShellRefresh(); } // 手势结束, 按当前滚动/弹窗状态恢复下拉刷新
    removePtrListeners();
    removeTouchListeners();
  }
  // 松手: 位置有变才提交(finishDrag 内按 DOM 顺序收集 ids, onReorder 端会重绘对齐)
  function finishDrag() {
    var wasDragging = dragging;
    var box = parentBox;
    cleanup();
    if (!wasDragging || !box) return;
    var pid = node.parent_id != null ? node.parent_id : null;
    opts.onReorder(pid, collectIds(box));
  }

  // ---- 手柄入口(PC 鼠标/笔; 触摸不走手柄, 窄屏手柄已隐藏) ----
  function onPtrMove(e) { if (!dragging) return; e.preventDefault(); moveTo(e.clientY); }
  function onPtrUp() { finishDrag(); }
  handle.addEventListener('pointerdown', function(e){
    if (e.pointerType === 'touch') return; // 触摸一律走整行长按
    e.preventDefault(); e.stopPropagation();
    parentBox = wrap.parentNode;
    lpArmed = true; beginDrag();
    document.addEventListener('pointermove', onPtrMove, true);
    document.addEventListener('pointerup', onPtrUp, true);
    document.addEventListener('pointercancel', onPtrUp, true);
  });
  // 手柄上点击不触发行展开
  handle.addEventListener('click', function(e){ e.stopPropagation(); });

  // ---- 整行长按入口(手机触摸) ----
  function onTouchStart(e) {
    if (dragging) return;
    if (!e.touches || e.touches.length !== 1) { lpArmed = false; return; }
    var tgt = e.target;
    // 嵌套 .todo-node(父行包含子行): 只处理"最近的任务节点是自己"的触摸, 子行触摸冒泡到父 wrap 不重复 arm.
    // 不调 stopPropagation, 以免挡住 document 上的全局左滑返回手势.
    var nearest = tgt.closest ? tgt.closest('.todo-node') : null;
    if (nearest !== wrap) return;
    // 只在行主体起手: 避开勾选框/操作按钮区/内联添加框/各类交互控件
    if (tgt.closest && (tgt.closest('.todo-check') || tgt.closest('.todo-ops') ||
        tgt.closest('.todo-inline-add') || tgt.closest('.todo-detail-adder') ||
        tgt.closest('input,textarea,select,button,a'))) { lpArmed = false; return; }
    cleanup(); // 清上一组残留监听/计时器
    var t = e.touches[0];
    startX = t.clientX; startY = t.clientY; lpArmed = true;
    lpTimer = setTimeout(function(){ if (lpArmed) beginDrag(); }, LONG_PRESS_MS);
    // touchmove 用 passive:false: 仅在已进入拖拽后 preventDefault 锁滚动; 未成立时不拦截, 滚动/手势正常
    document.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    document.addEventListener('touchend', onTouchEnd, true);
    document.addEventListener('touchcancel', onTouchEnd, true);
    // 长按手势一开始(按住等待期)就禁用原生下拉刷新: 350ms 后进入拖拽, 手指移动时 SwipeRefresh 已关闭,
    // 不会抢走 touch 序列; 抬手/取消时由 cleanup → appShellRefresh 按当前状态恢复
    appShellPullDisable(); pulled = true;
  }
  function onTouchMove(e) {
    if (dragging) {
      e.preventDefault(); // 进入拖拽后锁住页面滚动
      if (e.touches && e.touches.length === 1) moveTo(e.touches[0].clientY);
      return;
    }
    if (!lpArmed) return;
    var t = e.touches && e.touches[0];
    if (!t) return;
    // 长按未成立手指就移动超过阈值 → 让位给页面滚动/左滑返回, 取消本次长按
    if (Math.abs(t.clientX - startX) > MOVE_CANCEL || Math.abs(t.clientY - startY) > MOVE_CANCEL) {
      lpArmed = false;
      if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
    }
  }
  function onTouchEnd() {
    if (dragging) { finishDrag(); return; } // finishDrag 内 cleanup
    // 未进入拖拽的抬手(短按/滚动后抬手): cleanup 清计时器/监听并恢复下拉刷新, 保留原生 click(展开/折叠正常)
    cleanup();
  }
  wrap.addEventListener('touchstart', onTouchStart, { passive: true });
}
// 任务编辑表单 HTML：标题(多行长文本)/优先级/截止/重复/分类/备注
// isNew=true 新建；isChild=true 为子任务
// 逐级门控(开关只管一级): 子任务能否自设日期只看【直接父】是否勾选 child_due
// fopts:
//   childDueMode  (子任务): 直接父勾选了 child_due → 本任务可自设日期/重复/勾选自身开关
//   inheritDue    (子任务): 锁定跟随态下展示的有效截止日(沿祖先链继承到的日期)
//   lockChildDue  (主任务): true 时不渲染模式勾选框(/t/ 协作页根任务不允许切换模式)
//   forceChildDue (主任务): 与 lockChildDue 配合, 强制按勾选态呈现(隐藏主任务日期/重复)
//   memo          (新建主任务): 备忘录模式, 隐藏全部时间相关控件(截止日期/重复/子任务各自截止开关)
function todoInitPrioritySegmented(box) {
  var root = box && box.querySelector ? box.querySelector('.todo-priority') : document.querySelector('.todo-priority');
  if (!root) return;
  function sync() {
    Array.prototype.forEach.call(root.querySelectorAll('.todo-priority-option'), function(label) {
      label.classList.toggle('is-checked', !!label.querySelector('input:checked'));
    });
  }
  root.addEventListener('change', sync);
  sync();
}

// 值载体·日期/闹钟整块（todoInitAlarmForm 依赖 #tfDueWrap/#tfDue/#tfAlarmBtn/#tfAlarmClear）
// hidden=true：视觉隐藏（新建 sheet 图标栏用）；false：可见表单块（编辑弹窗）
// clearable=true（仅编辑弹窗·普通主任务）：日期框内输出 #tfDueClear 清空钮，有值才显示，
// 点击行为（转备忘录二次确认）由 openTodoEdit 绑定
function todoDueNativeHtml(defDue, hidden, initMinute, clearable) {
  // initMinute：编辑时库存权威闹钟值（即使本周期时间已过也照常回显）
  var initAttr = (initMinute != null && initMinute >= 0 && initMinute < 1440) ? ' data-init-minute="' + initMinute + '"' : '';
  if (hidden) {
    // 新建 sheet：视觉隐藏载体，平铺即可
    return '<div id="tfDueWrap" class="tform-native" data-alarm-minute=""' + initAttr + '>' +
      '<input id="tfDue" type="date" value="' + defDue + '">' +
      '<button type="button" id="tfAlarmBtn">' + ICONS.bell + '闹钟</button>' +
      '<button type="button" id="tfAlarmClear">取消闹钟</button>' +
    '</div>';
  }
  // 编辑弹窗：旧表单可见结构（date 内含清空钮 + 原生日历 glyph；外侧闹钟钮；闹钟清除钮整行）。
  // 清空钮绝对定位在日历 glyph 左侧（对齐见 .tf-due-clear CSS），无值时 visibility 占位隐藏
  var SVG_CROSS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  var clearHtml = clearable
    ? '<button type="button" id="tfDueClear" class="tf-due-clear" title="清空截止日期" tabindex="-1"' + (defDue ? '' : ' disabled') + '>' + SVG_CROSS + '</button>'
    : '';
  return '<div id="tfDueWrap" data-alarm-minute=""' + initAttr + '>' +
    '<div class="tf-due-rel">' +
      '<span class="tf-due-inputwrap' + (clearable ? ' is-clearable' : '') + '">' +
        '<input id="tfDue" type="date" value="' + defDue + '">' + clearHtml +
      '</span>' +
      '<button type="button" id="tfAlarmBtn" class="btn sm gray" style="flex:none;white-space:nowrap;">' + ICONS.bell + '闹钟</button>' +
    '</div>' +
    '<button type="button" id="tfAlarmClear" class="btn sm gray" style="display:none;margin-top:6px;width:100%;">取消闹钟</button>' +
  '</div>';
}
// 值载体·重复整块（todoBindRecurUI 依赖 #tfRecur/#tfRecurN/#tfRecurNth/#tfRecurWd 等 id）
function todoRecurNativeHtml(t, hidden) {
  return '<div id="tfRecurWrap"' + (hidden ? ' class="tform-native"' : '') + '>' +
    '<label for="tfRecur">重复</label>' +
    '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
      '<select id="tfRecur" style="flex:1;min-width:120px;">' +
        '<option value="">不重复</option>' +
        '<option value="daily"' + (t.recurrence === 'daily' ? ' selected' : '') + '>每日</option>' +
        '<option value="weekly"' + (t.recurrence === 'weekly' ? ' selected' : '') + '>每周</option>' +
        '<option value="monthly"' + (t.recurrence === 'monthly' ? ' selected' : '') + '>每月 (按日期, 如每月 5 号)</option>' +
        '<option value="monthly_nth_weekday"' + (t.recurrence === 'monthly_nth_weekday' ? ' selected' : '') + '>每月第 N 个星期 X</option>' +
        '<option value="yearly"' + (t.recurrence === 'yearly' ? ' selected' : '') + '>每年</option>' +
      '</select>' +
      '<span id="tfRecurNBox" style="display:' + (t.recurrence ? 'inline-flex' : 'none') + ';align-items:center;gap:4px;color:var(--muted);font-size:13px;">每' +
        '<input id="tfRecurN" type="number" min="1" max="99" value="' + (t.recur_interval && t.recur_interval >= 1 ? t.recur_interval : 1) + '" style="width:58px;padding:4px 6px;text-align:center;">' +
        '<span id="tfRecurUnit">' + (({ daily:'天', weekly:'周', monthly:'月', monthly_nth_weekday:'月', yearly:'年' })[t.recurrence] || '天') + '</span>' +
      '</span>' +
    '</div>' +
    '<div id="tfNthWrap" style="display:' + (t.recurrence === 'monthly_nth_weekday' ? 'flex' : 'none') + ';gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap;">' +
      '<span style="color:var(--muted);font-size:13px;">的</span>' +
      '<select id="tfRecurNth" style="flex:1;min-width:110px;">' +
        '<option value="1"' + (t.recur_nth === 1 ? ' selected' : '') + '>第一个</option>' +
        '<option value="2"' + (t.recur_nth === 2 ? ' selected' : '') + '>第二个</option>' +
        '<option value="3"' + (t.recur_nth === 3 ? ' selected' : '') + '>第三个</option>' +
        '<option value="4"' + (t.recur_nth === 4 ? ' selected' : '') + '>第四个</option>' +
        '<option value="5"' + (t.recur_nth === 5 ? ' selected' : '') + '>最后一个</option>' +
      '</select>' +
      '<select id="tfRecurWd" style="flex:1;min-width:110px;">' +
        '<option value="1"' + (t.recur_weekday === 1 ? ' selected' : '') + '>周一</option>' +
        '<option value="2"' + (t.recur_weekday === 2 ? ' selected' : '') + '>周二</option>' +
        '<option value="3"' + (t.recur_weekday === 3 ? ' selected' : '') + '>周三</option>' +
        '<option value="4"' + (t.recur_weekday === 4 ? ' selected' : '') + '>周四</option>' +
        '<option value="5"' + (t.recur_weekday === 5 ? ' selected' : '') + '>周五</option>' +
        '<option value="6"' + (t.recur_weekday === 6 ? ' selected' : '') + '>周六</option>' +
        '<option value="0"' + (t.recur_weekday === 0 ? ' selected' : '') + '>周日</option>' +
      '</select>' +
    '</div>' +
  '</div>';
}
// 日期简短标签："M月d日"
function tfDateShort(d) {
  var p = (d || '').split('-');
  if (p.length < 3) return d || '';
  var md = parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日';
  // 跨年：带 2 位年前缀，如 2027-12-20 → 27年12月20日；本年仍为 M月d日
  return p[0] === todoTodayStr().slice(0, 4) ? md : p[0].slice(2) + '年' + md;
}
function todoFormHtml(t, isNew, isChild, fopts) {
  t = t || {};
  fopts = fopts || {};
  var lockMode = !!fopts.lockChildDue;
  var memoMode = !!fopts.memo && isNew && !isChild;
  // 直接父是否允许自设日期: 主任务恒允许; 子任务看 fopts.childDueMode(调用方按直接父判定)
  var allowsDate = !isChild || !!fopts.childDueMode;
  // 锁定跟随态: 子任务且直接父未勾选 → 日期只读跟随
  var lockedChild = isChild && !allowsDate;
  // 自身勾选态: 锁定子任务恒 false; lockMode(/t/ 协作页)按 forceChildDue(调用方显式传入); 其余读 t.child_due
  var childDueOn = !lockedChild && (lockMode ? !!fopts.forceChildDue : !!t.child_due);
  // 重复是否可用: 锁定跟随子任务永不可; /t/ 锁定根勾选态不可; 子任务直接父勾选即可
  var recurAvailable = !lockedChild && (!isChild ? (!lockMode || !childDueOn) : allowsDate);
  var today = todoTodayStr();
  var defDue = (lockedChild || memoMode) ? '' : (t.due_date || (isNew ? today : ''));
  // 细线条 SVG（尺寸由 .tf-ic / box 的 CSS 控制）
  var SVG_CAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
  var SVG_BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
  var SVG_REPEAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>';
  var SVG_MORE = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
  var SVG_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  var draftScope = '<input type="hidden" id="tfDraftScope" value="' + (t.id ? 'edit:' + t.id : 'new') + '">';
  // 可设日期的新建标题用 contenteditable 承载原位日期胶囊；编辑/备忘录/跟随上级仍用原生 textarea
  var titleHtml = (isNew && !memoMode && !lockedChild)
      ? '<div id="tfTitle" class="tform-title todo-title-editor" data-autogrow="1" data-placeholder="准备做什么？">' + esc(t.title || '') + '</div>'
      : '<textarea id="tfTitle" class="tform-title" rows="1" data-autogrow="1" placeholder="准备做什么？">' + esc(t.title || '') + '</textarea>';
  // 抓手 + 标题 + 折叠的描述
  var head =
      titleHtml +
      '<button type="button" id="tfDescBtn" class="tform-desc' + (t.note ? ' has' : '') + '">备注</button>' +
      '<div id="tfDescWrap" class="tform-descwrap" style="display:none;">' +
        '<textarea id="tfNote" rows="2" data-autogrow="1" placeholder="补充说明…">' + esc(t.note || '') + '</textarea>' +
      '</div>';
  // 编辑态回传库存闹钟（含已过期）：浏览器无 native 能力时只读展示并原样回传，防止保存误清
  var dueNative = todoDueNativeHtml(defDue, true, isNew ? null : t.alarm_minute);
  // 值载体·重复: 完整结构保留，点「自定义」时搬到设置条末尾显示
  var recurNative = (recurAvailable && !memoMode) ? todoRecurNativeHtml(t, true) : '';
  // 值载体·优先级 radio（默认中）
  var priNative = '<span class="tform-native">' +
      '<label><input type="radio" name="tfPri" value="-1"' + (t.priority == null || t.priority === -1 ? ' checked' : '') + '></label>' +
      '<label><input type="radio" name="tfPri" value="2"' + (t.priority === 2 ? ' checked' : '') + '></label>' +
      '<label><input type="radio" name="tfPri" value="1"' + (t.priority === 1 ? ' checked' : '') + '></label>' +
      '<label><input type="radio" name="tfPri" value="0"' + (t.priority === 0 ? ' checked' : '') + '></label>' +
    '</span>';
  // 值载体·分类下拉与新分类输入（options 由 todoFillCategoryOptions 填充）
  var catNative =
      '<select id="tfCatSel" class="tform-native"><option value="">（无分类）</option><option value="__new__">➕ 新建分类…</option></select>' +
      '<input id="tfCatNew" class="tform-native">';
  // 值载体·child_due 勾选框: /t/ 协作页根(lockMode)、锁定子任务、备忘录不渲染
  var cdNative = (!lockedChild && !lockMode && !memoMode)
    ? '<input type="checkbox" id="tfChildDue"' + (childDueOn ? ' checked' : '') + ' class="tform-native">'
    : '';
  // 优先级/分类可用: 与"能设日期"同义(跟随子任务/备忘录/勾选各自截止时隐藏)
  var priCatAvailable = !lockedChild && !memoMode && !childDueOn;
  // 底部图标栏: 日期 → 闹钟 → 重复 → 各自截止(勾选框) → 更多
  var dueLabelTxt = !defDue ? '日期' : (defDue === today ? '今天' : tfDateShort(defDue));
  var bar = '<div class="tform-barwrap"><div class="tform-bar">' +
      (lockedChild
        ? '<span class="tf-ic is-disabled">' + SVG_CAL + '<span class="tf-ic__t">跟随上级</span></span>'
        : (memoMode ? ''
          : '<button type="button" class="tf-ic tf-dueitem" id="tfDueIc" data-tfic="due">' + SVG_CAL + '<span class="tf-ic__t" id="tfDueLabel">' + dueLabelTxt + '</span></button>')) +
      ((!lockedChild && !memoMode)
        ? '<button type="button" class="tf-ic tf-dueitem" id="tfAlarmIc">' + SVG_BELL + '<span class="tf-ic__t" id="tfAlarmLabel"></span></button>' +
          '<button type="button" class="tf-alarm-x tf-dueitem" id="tfAlarmClearGui" title="清除闹钟">✕</button>'
        : '') +
      (recurNative ? '<button type="button" class="tf-ic' + (t.recurrence ? ' is-on' : '') + '" id="tfRecurIc" data-tfic="recur">' + SVG_REPEAT + '</button>' : '') +
      (cdNative ? '<label class="tf-cd' + (childDueOn ? ' is-on' : '') + '" id="tfCdLabel">' + cdNative + '<span class="tf-cd__box">' + SVG_CHECK + '</span><span class="tf-cd__t">各自截止</span></label>' : '') +
      (priCatAvailable ? '<button type="button" class="tf-ic" data-tfic="more">' + SVG_MORE + '</button>' : '') +
      '</div>' +
      '<button type="button" id="tfCreate" class="tf-save">保存</button>' +
    '</div>';
  // 日期设置条
  var dueStrip = lockedChild ? '' : '<div class="tf-strip" data-strip="due">' +
      '<button type="button" class="tf-chip2" data-dueoff="0">今天</button>' +
      '<button type="button" class="tf-chip2" data-dueoff="1">明天</button>' +
      '<button type="button" class="tf-chip2" data-dueoff="2">后天</button>' +
      '<button type="button" class="tf-chip2" id="tfDueMon">下周一</button>' +
      '<button type="button" class="tf-chip2" id="tfDueCustom">自定义</button>' +
      '<button type="button" class="tf-chip2" id="tfDueNone">无日期</button>' +
    '</div>';
  // 重复设置条（自定义频率内联在末尾）
  var recurStrip = recurNative ? '<div class="tf-strip" data-strip="recur">' +
      '<button type="button" class="tf-chip2" data-recurv="">不重复</button>' +
      '<button type="button" class="tf-chip2" data-recurv="daily">每天</button>' +
      '<button type="button" class="tf-chip2" data-recurv="weekly">每周</button>' +
      '<button type="button" class="tf-chip2" data-recurv="monthly">每月</button>' +
      '<button type="button" class="tf-chip2" data-recurv="yearly">每年</button>' +
      '<button type="button" class="tf-chip2" id="tfRecurCustomBtn">自定义…</button>' +
      '<span id="tfRecurCustomRow"></span>' +
    '</div>' : '';
  // 更多设置条：优先级 + 分类（整条横向滑动，分类 chips 不嵌套滚动）
  var moreStrip = priCatAvailable ? '<div class="tf-strip" data-strip="more">' +
      '<span class="tf-strip-label">优先级</span>' +
      '<button type="button" class="tf-chip2" data-pri="-1"><i class="todo-pri-none-ic"></i>无</button>' +
      '<button type="button" class="tf-chip2" data-pri="0"><i class="todo-priority-dot pri-0"></i>低</button>' +
      '<button type="button" class="tf-chip2" data-pri="1"><i class="todo-priority-dot pri-1"></i>中</button>' +
      '<button type="button" class="tf-chip2" data-pri="2"><i class="todo-priority-dot pri-2"></i>高</button>' +
      '<span class="tf-strip-sep"></span>' +
      '<span class="tf-strip-label">分类</span>' +
      '<span id="tfCatChips"></span>' +
      '<span class="tf-catswitch">' +
        '<button type="button" class="tf-chip2" id="tfCatNewBtn">＋ 新建</button>' +
        '<span class="tf-catnew" id="tfCatNewWrap2"><input id="tfCatNewGui" placeholder="新分类名称，回车确认"><button type="button" id="tfCatNewOk" class="tf-catnew-ok" title="确认添加">＋</button></span>' +
      '</span>' +
    '</div>' : '';
  return '<div class="tform">' + draftScope + head + dueNative + recurNative + priNative + catNative
    + bar + dueStrip + recurStrip + moreStrip + '</div>';
}
// 编辑弹窗：旧表单外观。常显 标题 / 截止日期+闹钟 / 重复 / 各自截止；
// 优先级 / 分类 / 备注 收进折叠区（三角两态常驻，展开不消失）
function todoEditFormHtml(t, isChild, fopts) {
  t = t || {};
  fopts = fopts || {};
  var lockMode = !!fopts.lockChildDue;
  // 直接父是否允许自设日期: 主任务恒允许; 子任务看 fopts.childDueMode(调用方按直接父判定)
  var allowsDate = !isChild || !!fopts.childDueMode;
  // 锁定跟随态: 子任务且直接父未勾选 → 日期只读跟随
  var lockedChild = isChild && !allowsDate;
  var childDueOn = !lockedChild && (lockMode ? !!fopts.forceChildDue : !!t.child_due);
  var recurAvailable = !lockedChild && (!isChild ? (!lockMode || !childDueOn) : allowsDate);
  var defDue = lockedChild ? '' : (t.due_date || '');
  // 备忘录(顶层·无日期·未勾各自截止): 与新建备忘录动作一致, 不展示任何时间控件;
  // 日期/闹钟仍输出隐藏值载体(空值), 保存口径不变
  var memoEdit = !isChild && !lockedChild && !lockMode && !t.child_due && !defDue;
  var draftScope = '<input type="hidden" id="tfDraftScope" value="edit:' + t.id + '">';
  var s = '<label for="tfTitle">标题</label>' +
    '<textarea id="tfTitle" rows="2" data-autogrow="1" placeholder="要做什么？（支持换行）" style="resize:vertical;">' + esc(t.title || '') + '</textarea>';
  // 截止日期 + 闹钟（常显）
  if (lockedChild) {
    s += '<div style="padding:7px 10px;border:1px solid var(--border,#ddd);border-radius:8px;background:var(--muted-bg,#f7f7f7);color:var(--muted,#888);font-size:13px;line-height:1.5;">'
      + ICONS.calendar + '截止日期跟随上级任务' + (fopts.inheritDue ? '：<span style="white-space:nowrap;">' + esc(fopts.inheritDue) + '</span>' : '（上级暂未设置日期）') + '</div>';
  } else if (memoEdit) {
    // 备忘录: 仅保留隐藏值载体, 不显示日期/闹钟控件
    s += '<div id="tfDueRow" style="display:none;">' + todoDueNativeHtml('', true) + '</div>';
  } else {
    // 清空钮仅普通主任务（非协作锁定/非各自截止壳；子任务不能转备忘录）
    var clearable = !isChild && !lockMode && !childDueOn;
    s += '<div id="tfDueRow"><label for="tfDue">截止日期</label>' + todoDueNativeHtml(defDue, false, t.alarm_minute, clearable) + '</div>';
  }
  // 重复（常显；备忘录不渲染, todoFormRead 对缺失 #tfRecur 有 null 兜底）
  if (recurAvailable && !memoEdit) s += todoRecurNativeHtml(t, false);
  // 各自截止（常显勾选行；/t/ 协作页根 lockMode 与备忘录不渲染）
  if (!lockedChild && !lockMode && !memoEdit) {
    s += '<div id="tfChildDueRow">' +
      '<label style="display:flex;align-items:center;gap:8px;margin:2px 0 4px;cursor:pointer;font-weight:normal;white-space:nowrap;">' +
      '<input type="checkbox" id="tfChildDue"' + (childDueOn ? ' checked' : '') + ' style="width:auto;margin:0;flex:none;">' +
      '<span>子任务各自设置截止日期</span></label>' +
      '<p id="tfChildDueTip" class="muted" style="margin:-2px 0 10px;font-size:12px;display:' + (childDueOn ? 'block' : 'none') + ';">' +
      ICONS.map_pin + '本任务不设日期；直接子任务可各自设置截止日期与重复，本任务显示最早到期的子任务日期</p></div>';
  }
  // 折叠区：优先级 / 分类 / 备注（三角两态常驻）
  // 跟随子任务 / 勾选各自截止时优先级分类不可设, 折叠区只留备注;
  // 备忘录无优先级但保留文本分类(分类检索适配备忘录), 折叠区为「分类 / 备注」
  var priCatAvailable = !lockedChild && !childDueOn;
  var priorityField = '<div class="tfedit-pri"><label id="lbl-tfPriority">优先级</label><div class="todo-priority" role="group" aria-labelledby="lbl-tfPriority">' +
      '<label class="todo-priority-option" data-priority="-1"><input type="radio" name="tfPri" value="-1"' + (t.priority == null || t.priority === -1 ? ' checked' : '') + '><i class="todo-pri-none-ic"></i><span>无</span></label>' +
      '<label class="todo-priority-option" data-priority="0"><input type="radio" name="tfPri" value="0"' + (t.priority === 0 ? ' checked' : '') + '><i class="todo-priority-dot pri-0"></i><span>低</span></label>' +
      '<label class="todo-priority-option" data-priority="1"><input type="radio" name="tfPri" value="1"' + (t.priority === 1 ? ' checked' : '') + '><i class="todo-priority-dot pri-1"></i><span>中</span></label>' +
      '<label class="todo-priority-option" data-priority="2"><input type="radio" name="tfPri" value="2"' + (t.priority === 2 ? ' checked' : '') + '><i class="todo-priority-dot pri-2"></i><span>高</span></label>' +
    '</div></div>';
  var categoryFields = '<div class="tfedit-cat"><label for="tfCatSel">分类（可选）</label>' +
      '<select id="tfCatSel"><option value="">（无分类）</option><option value="__new__">➕ 新建分类…</option></select>' +
      '<input id="tfCatNew" placeholder="输入新分类名称" style="display:none;"></div>';
  // 跟随态子任务/各自截止壳不开放分类编辑, 但仍渲染隐藏 select 作值载体并回显当前共享归属:
  // 缺失会让 todoFormRead 把 shared_cat_id 读成 null, 保存共享任务时误判"移出共享分类"甚至真摘除
  var catCarrierFields = '<select id="tfCatSel" style="display:none;">' +
      (t.shared_cat_id != null ? '<option value="sc:' + t.shared_cat_id + '" selected></option>' : '') +
      '</select>';
  var noteField = '<label for="tfNote">备注（可选）</label>' +
      '<textarea id="tfNote" rows="2" data-autogrow="1" placeholder="补充说明…" style="resize:vertical;">' + esc(t.note || '') + '</textarea>';
  // 归属级联（仅子任务；openTodoEdit 传 canMove；协作页 lockMode 与自身勾选各自截止的任务不渲染）。
  // 折叠卡 DOM 由 todoInitParentCascade 填充，hidden 载体存目标父 id
  var parentField = (isChild && !lockMode && fopts.canMove)
    ? '<div class="tfedit-parent"><label for="tfParent">归属</label><div id="tfParentCascade"></div>' +
      '<input type="hidden" id="tfParent" data-self="' + t.id + '" data-current="' + (t.parent_id == null ? '' : t.parent_id) + '"></div>'
    : '';
  var caretSvg = '<span class="tfedit-more__caret"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg></span>';
  // 折叠区按实际字段拼接（跟随态子任务无优先级/分类但有归属；备忘录有分类无优先级/归属）
  var moreParts = [], moreBody = '';
  if (memoEdit) {
    moreParts = ['分类', '备注'];
    moreBody = categoryFields + noteField;
  } else {
    if (priCatAvailable) { moreParts.push('优先级', '分类'); moreBody += priorityField + categoryFields; }
    else { moreBody += catCarrierFields; }
    if (parentField) { moreParts.push('归属'); moreBody += parentField; }
    moreParts.push('备注');
    moreBody += noteField;
  }
  var moreTitle = '更多（' + moreParts.join(' / ') + '）';
  s += '<details class="tfedit-more" id="tfEditMore"><summary>' + caretSvg + ' <span id="tfMoreTitle">' + moreTitle + '</span></summary>' +
    '<div class="tfedit-more__body">' + moreBody + '</div></details>';
  return '<div class="tfedit' + (memoEdit ? ' is-memo' : '') + '">' + draftScope + s + '</div>';
}
function todoFormRead() {
  var dueEl = document.getElementById('tfDue');
  // 分类: 下拉 tfCatSel 选中 '__new__' 时读 tfCatNew 输入; 空字符串归一为 null
  var catSel = document.getElementById('tfCatSel');
  var catVal = catSel ? catSel.value : '';
  if (catVal === '__new__') {
    var catNewEl = document.getElementById('tfCatNew');
    catVal = catNewEl ? catNewEl.value.trim() : '';
  }
  // 共享分类选项 value='sc:<catId>': 归入共享分类(与文本分类互斥, category 置空)
  var sharedCatId = (catVal && catVal.indexOf('sc:') === 0) ? parseInt(catVal.slice(3), 10) : null;
  var priEl = document.querySelector('input[name="tfPri"]:checked');
  var out = {
    title: todoEditorSaveTitle(document.getElementById('tfTitle')),
    priority: priEl ? parseInt(priEl.value, 10) : -1,
    due_date: dueEl ? (dueEl.value || null) : null,
    category: (!sharedCatId && catVal) ? catVal : null,
    note: document.getElementById('tfNote').value.trim() || null,
    recurrence: (function(){ var e = document.getElementById('tfRecur'); return e ? (e.value || null) : null; })(),
    recur_interval: (function(){
      var e = document.getElementById('tfRecur');
      var n = document.getElementById('tfRecurN');
      if (!e || !e.value || !n) return null; // 无 recurrence 时不传, 后端自动 clamp 为 null
      var v = parseInt(n.value, 10);
      if (!isFinite(v) || v < 1) return 1;
      return Math.min(v, 99);
    })(),
    // monthly_nth_weekday 专属两列: 其它周期时忽略即可(后端 readRecurFields 会强制清空)
    recur_nth: (function(){
      var e = document.getElementById('tfRecur');
      var n = document.getElementById('tfRecurNth');
      if (!e || e.value !== 'monthly_nth_weekday' || !n) return null;
      var v = parseInt(n.value, 10);
      if (!isFinite(v) || v < 1 || v > 5) return null;
      return v;
    })(),
    recur_weekday: (function(){
      var e = document.getElementById('tfRecur');
      var w = document.getElementById('tfRecurWd');
      if (!e || e.value !== 'monthly_nth_weekday' || !w) return null;
      var v = parseInt(w.value, 10);
      if (!isFinite(v) || v < 0 || v > 6) return null;
      return v;
    })()
  };
  // child_due 勾选框存在(主任务/自由子任务)才输出该键; 锁定跟随态与协作页根任务不渲染, 后端即不切换模式
  var cdEl = document.getElementById('tfChildDue');
  if (cdEl) out.child_due = cdEl.checked ? 1 : 0;
  // 变更归属: 仅编辑子任务弹窗有 #tfParent；与 data-current（现值）相同则不带键，后端即不移动
  var parentSel = document.getElementById('tfParent');
  if (parentSel && String(parentSel.value) !== String(parentSel.getAttribute('data-current'))) {
    out.parent_id = parseInt(parentSel.value, 10);
  }
  // 始终携带: null=无分类/个人分类(编辑共享任务时即"移出共享"), 数字=移入该共享分类
  out.shared_cat_id = sharedCatId;
  // 闹钟时间: 取闹钟按钮维护在 #tfDueWrap 上的 data-alarm-minute；无值=null
  var alarmWrap = document.getElementById('tfDueWrap');
  var alarmRaw = alarmWrap ? alarmWrap.getAttribute('data-alarm-minute') : null;
  out.alarm_minute = (alarmRaw === null || alarmRaw === '') ? null : parseInt(alarmRaw, 10);
  return out;
}
// 滴答风格表单交互：图标栏 ⇄ 横滑设置条，chips 只写隐藏原生控件（值读取仍走 todoFormRead）
function todoInitTform(box) {
  var root = box.querySelector('.tform');
  if (!root || root.__tfInit) return;
  root.__tfInit = 1;
  var due = document.getElementById('tfDue');
  var titleEl = document.getElementById('tfTitle');
  var dueLabel = document.getElementById('tfDueLabel');
  var dueIc = document.getElementById('tfDueIc');
  var alarmIc = document.getElementById('tfAlarmIc');
  var recurIc = document.getElementById('tfRecurIc');
  var cdLabel = document.getElementById('tfCdLabel');
  var strips = root.querySelectorAll('.tf-strip');
  // 北京口径日期偏移（库内统一存日期串）
  function dateOffset(n) {
    var d = new Date(Date.now() + (8*3600 + n*24*3600)*1000);
    return d.toISOString().slice(0, 10);
  }
  function nextMonday() {
    var d = new Date(Date.now() + 8*3600*1000);
    var wd = d.getUTCDay(); // 0=周日 … 6=周六
    var add = wd === 1 ? 7 : ((1 - wd + 7) % 7);
    return dateOffset(add);
  }
  function closeStrips() {
    Array.prototype.forEach.call(strips, function(s){ s.classList.remove('show'); });
  }
  function toggleStrip(name) {
    Array.prototype.forEach.call(strips, function(s){
      var want = s.getAttribute('data-strip') === name;
      s.classList.toggle('show', want && !s.classList.contains('show'));
    });
  }
  // 分类 chips：镜像 tfCatSel 选项（todoFillCategoryOptions 重建后由 observer 同步）
  var catSel = document.getElementById('tfCatSel');
  var catChips = document.getElementById('tfCatChips');
  function syncCatChips() {
    if (!catChips || !catSel) return;
    catChips.innerHTML = '';
    function addChip(value, text) {
      var c = document.createElement('button');
      c.type = 'button'; c.className = 'tf-chip2'; c.textContent = text;
      if (catSel.value === value) c.classList.add('is-on');
      if (catSel.disabled) c.disabled = true;
      c.addEventListener('click', function(){
        catSel.value = value;
        var cnw = document.getElementById('tfCatNewWrap2');
        if (cnw) cnw.classList.remove('show');
        sync();
      });
      catChips.appendChild(c);
    }
    addChip('', '无分类');
    Array.prototype.forEach.call(catSel.children, function(o){
      if (o.tagName === 'OPTION' && o.value !== '' && o.value !== '__new__') addChip(o.value, o.textContent);
    });
    Array.prototype.forEach.call(catSel.querySelectorAll('optgroup option'), function(o){
      addChip(o.value, o.textContent);
    });
  }
  // 图标态/文字全量同步
  function sync() {
    var v = due ? due.value : '';
    if (titleEl && typeof todoSyncNaturalDueChip === 'function') todoSyncNaturalDueChip(titleEl, v);
    if (dueLabel) {
      dueLabel.textContent = !v ? '日期'
        : (v === dateOffset(0) ? '今天'
        : (v === dateOffset(1) ? '明天'
        : (v === dateOffset(2) ? '后天' : tfDateShort(v))));
    }
    if (dueIc) {
      dueIc.classList.toggle('is-on', !!v);
      Array.prototype.forEach.call(root.querySelectorAll('[data-dueoff]'), function(b){
        b.classList.toggle('is-on', v === dateOffset(parseInt(b.getAttribute('data-dueoff'), 10)));
      });
    }
    // 闹钟依赖日期：无日期（或浏览器无 native 能力）时置灰
    if (alarmIc) alarmIc.classList.toggle('is-disabled', !todoAlarmNative() || !v);
    var recurSel = document.getElementById('tfRecur');
    if (recurIc && recurSel) {
      recurIc.classList.toggle('is-on', !!recurSel.value);
      Array.prototype.forEach.call(root.querySelectorAll('[data-recurv]'), function(b){
        b.classList.toggle('is-on', b.getAttribute('data-recurv') === recurSel.value);
      });
    }
    var cd = document.getElementById('tfChildDue');
    if (cdLabel && cd) {
      root.classList.toggle('cd-on', cd.checked);
      cdLabel.classList.toggle('is-on', cd.checked);
      if (recurIc) recurIc.classList.toggle('is-disabled', cd.checked);
    }
    // 勾选各自截止时同步隐藏「更多(优先级/分类)」, 取消勾选恢复
    var moreIc = root.querySelector('[data-tfic="more"]');
    if (moreIc) moreIc.style.display = (cd && cd.checked) ? 'none' : '';
    var priEl = document.querySelector('input[name="tfPri"]:checked');
    Array.prototype.forEach.call(root.querySelectorAll('[data-pri]'), function(b){
      b.classList.toggle('is-on', !!priEl && b.getAttribute('data-pri') === priEl.value);
    });
    syncCatChips();
  }
  function setDue(v) {
    if (due.value !== v) {
      due.value = v;
      due.dispatchEvent(new Event('change', { bubbles: true }));
    }
    sync();
  }
  if (titleEl && due && dueIc) {
    todoBindNaturalDue(titleEl, function(d) { setDue(d); }, function() {
      var cdEl = document.getElementById('tfChildDue');
      return !cdEl || !cdEl.checked;
    });
  }
  function setRecur(v) {
    var sel = document.getElementById('tfRecur');
    if (sel.value !== v) {
      sel.value = v;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    sync();
  }
  // 描述折叠行
  var descBtn = document.getElementById('tfDescBtn');
  var descWrap = document.getElementById('tfDescWrap');
  if (descBtn) descBtn.addEventListener('click', function(){
    var open = descWrap.style.display !== 'none';
    descWrap.style.display = open ? 'none' : 'block';
    descBtn.classList.toggle('is-on', !open);
  });
  // 图标栏：日期/重复/更多 展开设置条
  Array.prototype.forEach.call(root.querySelectorAll('[data-tfic]'), function(b){
    b.addEventListener('click', function(){ toggleStrip(b.getAttribute('data-tfic')); });
  });
  // 闹钟图标：直接走 App native 时间选择器（浏览器无 native 时置灰）
  if (alarmIc) {
    if (!todoAlarmNative()) alarmIc.classList.add('is-disabled');
    alarmIc.addEventListener('click', function(){
      var btn = document.getElementById('tfAlarmBtn');
      if (btn) btn.click();
      closeStrips();
    });
    var dueWrap = document.getElementById('tfDueWrap');
    if (dueWrap) {
      var alarmLabel = document.getElementById('tfAlarmLabel');
      var alarmClearGui = document.getElementById('tfAlarmClearGui');
      function syncAlarm() {
        var raw = dueWrap.getAttribute('data-alarm-minute');
        var has = raw !== null && raw !== '';
        alarmIc.classList.toggle('is-on', has);
        if (alarmLabel) alarmLabel.textContent = has ? todoAlarmFormat(parseInt(raw, 10)) : '';
        // 浏览器无 native 能力：闹钟只读，清除小叉不出现（置灰图标与时刻文案仍展示）
        if (alarmClearGui) alarmClearGui.classList.toggle('show', has && !!todoAlarmNative());
      }
      new MutationObserver(syncAlarm).observe(dueWrap, { attributes: true, attributeFilter: ['data-alarm-minute'] });
      // 小叉代理隐藏的原生清除钮（minute 置空 + render，observer 自动收起叉号/文字）
      if (alarmClearGui) alarmClearGui.addEventListener('click', function(e){
        e.stopPropagation();
        var c = document.getElementById('tfAlarmClear');
        if (c) c.click();
      });
      syncAlarm();
    }
  }
  // 各自截止：label 原生勾选（点 label 自动 toggle 隐藏 checkbox），change 后隐藏日期闹钟并关闭设置条
  if (cdLabel) cdLabel.addEventListener('change', function(){
    var cdEl = document.getElementById('tfChildDue');
    if (cdEl && cdEl.checked && titleEl) todoClearNaturalDue(titleEl);
    closeStrips(); sync();
  });
  // 日期设置条
  Array.prototype.forEach.call(root.querySelectorAll('[data-dueoff]'), function(b){
    b.addEventListener('click', function(){
      setDue(dateOffset(parseInt(b.getAttribute('data-dueoff'), 10)));
      closeStrips();
    });
  });
  var mon = document.getElementById('tfDueMon');
  if (mon) mon.addEventListener('click', function(){ setDue(nextMonday()); closeStrips(); });
  var none = document.getElementById('tfDueNone');
  if (none) none.addEventListener('click', function(){ setDue(''); closeStrips(); });
  var custom = document.getElementById('tfDueCustom');
  if (custom) custom.addEventListener('click', function(){
    // 项目自带日历选择器（手机底部 sheet / PC 居中弹窗），不再使用系统原生
    todoOpenDatePicker({
      value: due.value || '',
      onPick: function(v){ setDue(v || ''); }
    });
  });
  if (due) due.addEventListener('change', function(){
    if (titleEl) todoSyncNaturalDueChip(titleEl, due.value);
    setTimeout(function(){ sync(); closeStrips(); }, 0);
  });
  // 重复设置条
  Array.prototype.forEach.call(root.querySelectorAll('[data-recurv]'), function(b){
    b.addEventListener('click', function(){
      setRecur(b.getAttribute('data-recurv'));
      closeStrips();
    });
  });
  var recurCustomBtn = document.getElementById('tfRecurCustomBtn');
  var recurCustomRow = document.getElementById('tfRecurCustomRow');
  if (recurCustomBtn) recurCustomBtn.addEventListener('click', function(){
    var w = document.getElementById('tfRecurWrap');
    if (w && w.parentNode !== recurCustomRow) {
      w.classList.remove('tform-native');
      recurCustomRow.appendChild(w);
    }
    recurCustomRow.classList.add('show');
  });
  // 更多·优先级
  Array.prototype.forEach.call(root.querySelectorAll('[data-pri]'), function(b){
    b.addEventListener('click', function(){
      var want = b.getAttribute('data-pri');
      // 按值匹配对应 radio（含 -1「无」），不依赖固定顺序下标
      Array.prototype.forEach.call(document.querySelectorAll('input[name="tfPri"]'), function(x){
        if (x.value === want) {
          x.checked = true;
          x.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      sync();
    });
  });
  // 更多·分类新建：按钮原地换成输入 chip，回车确认（tfCatNew 是 todoFormRead 的实际读取源）
  var catNewBtn = document.getElementById('tfCatNewBtn');
  var catNewWrap2 = document.getElementById('tfCatNewWrap2');
  var catNewGui = document.getElementById('tfCatNewGui');
  var catNew = document.getElementById('tfCatNew');
  if (catNewBtn) catNewBtn.addEventListener('click', function(){
    catSel.value = '__new__';
    catNewBtn.style.display = 'none';
    catNewWrap2.classList.add('show');
    setTimeout(function(){ catNewGui.focus(); }, 0);
  });
  // 确认新分类: 回车与右侧 ＋ 按钮共用; 加进下拉并选中, chips 行立即出现选中态
  function confirmCatNew() {
    var val = catNewGui.value.trim();
    if (val) {
      catNew.value = val;
      var exists = Array.prototype.some.call(catSel.querySelectorAll('option'), function(o){ return o.value === val; });
      if (!exists) {
        var o = document.createElement('option');
        o.value = val; o.textContent = val;
        catSel.insertBefore(o, catSel.querySelector('option[value="__new__"]'));
      }
      catSel.value = val;
      // 「＋ 新建」按钮复位, 下次可再建新分类
      catNewBtn.textContent = '＋ 新建';
      catNewBtn.classList.remove('is-on');
    }
    catNewWrap2.classList.remove('show');
    catNewBtn.style.display = '';
    syncCatChips();
  }
  if (catNewGui) {
    catNewGui.addEventListener('input', function(){
      catNew.value = catNewGui.value;
      catNewGui.style.width = Math.max(12, catNewGui.value.length + 2) + 'ch';
    });
    catNewGui.addEventListener('keydown', function(e){
      if (e.key === 'Enter') { e.preventDefault(); confirmCatNew(); }
    });
    var catNewOk = document.getElementById('tfCatNewOk');
    if (catNewOk) catNewOk.addEventListener('click', confirmCatNew);
  }
  if (catSel) new MutationObserver(function(){ try { syncCatChips(); } catch (e) {} })
    .observe(catSel, { childList: true, attributes: true });
  // PC：图标栏与各设置条支持鼠标按住拖拽横向滚动（拖动超过 4px 即判拖拽、吞掉随后 click）
  var fineMouse = window.matchMedia && window.matchMedia('(pointer:fine)').matches;
  if (fineMouse) {
    addDragScroll(root.querySelector('.tform-bar'));
    Array.prototype.forEach.call(root.querySelectorAll('.tf-strip'), addDragScroll);
  }
  sync();
}
// 鼠标拖拽横向滚动：mousedown 记录起点，移动超 4px 才拖拽，mouseup 拦截一次 click 防误触按钮
function addDragScroll(el) {
  if (!el) return;
  var down=false,moved=false,px=0,sl=0;
  el.addEventListener('mousedown', function(e){
    if (e.button !== 0) return;
    down=true;moved=false;px=e.pageX;sl=el.scrollLeft;
  });
  document.addEventListener('mousemove', function(e){
    if (!down) return;
    var d=e.pageX-px;
    if (!moved && Math.abs(d)>4) { moved=true; el.classList.add('dragging'); }
    if (moved) { el.scrollLeft=sl-d; e.preventDefault(); }
  });
  document.addEventListener('mouseup', function(){
    if (!down) return;
    down=false;
    el.classList.remove('dragging');
    if (moved) {
      var block=function(ev){ ev.preventDefault(); ev.stopPropagation(); el.removeEventListener('click',block,true); };
      el.addEventListener('click',block,true);
      setTimeout(function(){ el.removeEventListener('click',block,true); },0);
    }
  });
}
function todoAlarmNative() {
  try {
    var n = window.AppShell;
    if (n && typeof n.pickTodoAlarm === 'function' && typeof n.setTodoAlarm === 'function') return n;
  } catch (e) {}
  return null;
}
function todoAlarmFormat(minute) {
  var h = Math.floor(minute / 60);
  var m = minute % 60;
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}
function todoInitAlarmForm(box) {
  var native = todoAlarmNative();
  var root = box && box.querySelector ? box : document;
  var wrap = root.querySelector('#tfDueWrap');
  var due = wrap ? wrap.querySelector('#tfDue') : null;
  var btn = wrap ? wrap.querySelector('#tfAlarmBtn') : null;
  var clear = wrap ? wrap.querySelector('#tfAlarmClear') : null;
  if (!wrap || !due || !btn || !clear) return;
  var minute = null;
  var scope = document.getElementById('tfDraftScope');
  if (scope && scope.value.indexOf('edit:') === 0) {
    // 优先库存权威值（重复任务本周期闹钟已过时，本地闹钟已注销取不到，但库里值不变）
    var initRaw = wrap.getAttribute('data-init-minute');
    if (initRaw != null && initRaw !== '') minute = parseInt(initRaw, 10);
    else if (native) {
      var existing = native.getTodoAlarm(scope.value.slice(5));
      if (typeof existing === 'number' && existing >= 0 && existing < 1440) minute = existing;
    }
  }
  // 浏览器（无 AppShell）：闹钟只能在安卓端修改，这里只读回显库存值（含已过期），
  // data-alarm-minute 照常写入载体，todoFormRead 原样回传，避免编辑保存把安卓设置的闹钟清空
  if (!native) {
    var renderReadonly = function() {
      wrap.setAttribute('data-alarm-minute', minute == null ? '' : String(minute));
      btn.innerHTML = minute == null ? (ICONS.bell + '闹钟') : (ICONS.bell + todoAlarmFormat(minute));
      btn.classList.add('gray');
      btn.disabled = true;
      btn.style.display = 'inline-flex';
      btn.style.opacity = '.5';
      clear.style.display = 'none';
    };
    renderReadonly();
    // 清空日期转备忘录时 openTodoEdit 会程序化 click 本钮清载体（后端 dueDate 空亦强制写 null，双保险）
    clear.addEventListener('click', function() { minute = null; renderReadonly(); });
    return;
  }
  function render() {
    wrap.setAttribute('data-alarm-minute', minute == null ? '' : String(minute));
    if (minute == null) {
      btn.innerHTML = ICONS.bell + '闹钟';
      btn.classList.add('gray');
      clear.style.display = 'none';
    } else {
      btn.innerHTML = ICONS.bell + todoAlarmFormat(minute);
      btn.classList.remove('gray');
      clear.style.display = 'block';
    }
    btn.disabled = !due.value;
    btn.style.opacity = due.value ? '1' : '.5';
  }
  btn.style.display = 'inline-flex';
  btn.addEventListener('click', function() {
    if (!due.value) { alertModal('请先选择截止日期', { ok: false }); return; }
    var requestId = 'ta' + Date.now() + '_' + Math.random().toString(36).slice(2);
    window.__todoAlarmPickers = window.__todoAlarmPickers || {};
    window.__todoAlarmPickers[requestId] = function(selected) {
      if (typeof selected === 'number' && selected >= 0 && selected < 1440) {
        minute = selected;
        render();
      }
    };
    try {
      native.pickTodoAlarm(requestId, due.value, minute == null ? -1 : minute);
    } catch (e) {
      delete window.__todoAlarmPickers[requestId];
      alertModal(e.message || '无法打开时间选择器', { ok: false });
    }
  });
  clear.addEventListener('click', function() { minute = null; render(); });
  due.addEventListener('change', function() {
    if (minute != null && due.value) {
      var hour = Math.floor(minute / 60);
      var min = minute % 60;
      var text = due.value + 'T' + (hour < 10 ? '0' : '') + hour + ':' + (min < 10 ? '0' : '') + min;
      var pickedAt = new Date(text).getTime();
      if (!isFinite(pickedAt) || pickedAt <= Date.now()) {
        minute = null;
        alertModal('原闹钟时间已过，请重新设置', { ok: false });
      }
    }
    render();
  });
  render();
}
window.__todoAlarmPickResult = function(requestId, minute) {
  var map = window.__todoAlarmPickers || {};
  var callback = map[requestId];
  delete map[requestId];
  if (callback) callback(minute);
};
// 闹钟现由保存接口随任务提交（alarm_minute），本地闹钟注册/取消全部由列表 reconcile
// 对账驱动；本函数保留为保存链上的校验占位，恒通过
function todoAlarmSaveForm(id) {
  return true;
}
function todoAlarmReconcile(rows, full) {
  var native = todoAlarmNative();
  if (!native || typeof native.reconcileTodoAlarms !== 'function') return;
  // todoBuildTree 生成带 children 的新节点（不回写原 rows），展平为 id->树节点 映射：
  // 子任务快照必须取自树节点；effectiveDue/effectiveDone 沿 parent_id 仍可工作
  var byId = {};
  todoBuildTree(rows || []).forEach(function(root) {
    var stack = [root];
    while (stack.length) {
      var n = stack.pop();
      byId[n.id] = n;
      (n.children || []).forEach(function(c) { stack.push(c); });
    }
  });
  var treeRows = Object.keys(byId).map(function(k) { return byId[k]; });
  function effectiveDone(r) {
    var cur = r, seen = {};
    while (cur) {
      if (seen[cur.id]) break;
      seen[cur.id] = 1;
      if (cur.done) return true;
      cur = cur.parent_id != null ? byId[cur.parent_id] : null;
    }
    return false;
  }
  var tasks = treeRows.filter(function(r) { return r && r.id != null; }).map(function(r) {
    // 第一子层级快照：树节点 children 含全部直接子任务（已完成项用于完成计数）
    var childArr = (r.children || []).map(function(c) {
      return {
        id: String(c.id),
        title: c.title || '',
        due_date: c.due_date || null,
        done: !!c.done
      };
    });
    return {
      id: String(r.id),
      title: r.title || '',
      due_date: todoEffDueRow(r, byId) || '',
      done: effectiveDone(r),
      recur_from_id: r.recur_from_id == null ? null : Number(r.recur_from_id),
      children: childArr,
      child_due: r.child_due === 1,
      priority: r.priority == null ? null : Number(r.priority),
      category: r.category || null,
      recurrence: r.recurrence || null,
      shared_cat: r.shared_cat_id != null,
      alarm_minute: r.alarm_minute == null ? null : Number(r.alarm_minute)
    };
  });
  try { native.reconcileTodoAlarms(JSON.stringify({ tasks: tasks, full: !!full })); }
  catch (e) {}
}
function todoTodayStr(){ var d = new Date(Date.now() + 8*3600*1000); return d.toISOString().slice(0,10); }
// 从任务标题中识别中文截止日期。today 为 YYYY-MM-DD；返回 { due, index, length }，不修改原串。
// 无年份的月日取今天或之后最近的有效日期；显式年份严格校验，非法日期不识别、不删字。
function todoParseNaturalDue(text, today) {
  var raw = String(text || '');
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(today || '')) return null;
  var base = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  if (!isFinite(base)) return null;
  var DAY = 86400000;
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function ymd(dt) { return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate()); }
  function validDate(y, m, d) {
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }
  function monthDay(m, d) {
    var mon = +m, day = +d, y = +today.slice(0, 4), dt = null;
    for (var k = 0; k <= 8; k++) {
      var cand = validDate(y + k, mon, day);
      if (cand && cand.getTime() >= base) { dt = cand; break; }
    }
    return dt ? ymd(dt) : null;
  }
  var weekNums = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 0, '天': 0 };
  var rules = [
    { re: /([0-9]{4})年([0-9]{1,2})月([0-9]{1,2})(?![0-9])[日号]?/, get: function(m) {
      var dt = validDate(+m[1], +m[2], +m[3]);
      return dt ? ymd(dt) : null;
    }},
    { re: /([0-9]{4})[\/.\-]([0-9]{1,2})[\/.\-]([0-9]{1,2})(?![0-9])[日号]?/, get: function(m) {
      var dt = validDate(+m[1], +m[2], +m[3]);
      return dt ? ymd(dt) : null;
    }},
    { re: /([0-9]{1,2})(?:月|[\/.\-])([0-9]{1,2})(?![0-9])[日号]?/, get: function(m) { return monthDay(m[1], m[2]); }},
    { re: /(大后天|后天|明天|明日|今天|今日)/, get: function(m) {
      var offsets = { '今天': 0, '今日': 0, '明天': 1, '明日': 1, '后天': 2, '大后天': 3 };
      return ymd(new Date(base + offsets[m[1]] * DAY));
    }},
    { re: /(下下|下个|下|本|这)?(?:星期|周|礼拜)([一二三四五六日天])/, get: function(m) {
      var target = weekNums[m[2]];
      var baseDow = new Date(base).getUTCDay();
      var monday = base - ((baseDow + 6) % 7) * DAY;
      var prefix = m[1] || '';
      var dt;
      if (prefix === '下' || prefix === '下个' || prefix === '下下') {
        dt = monday + (prefix === '下下' ? 14 : 7) * DAY + ((target + 6) % 7) * DAY;
      } else if (prefix === '本' || prefix === '这') {
        dt = monday + ((target + 6) % 7) * DAY;
      } else {
        dt = base + ((target - baseDow + 7) % 7) * DAY;
      }
      return ymd(new Date(dt));
    }}
  ];
  for (var i = 0; i < rules.length; i++) {
    var match = rules[i].re.exec(raw);
    if (!match) continue;
    var due = rules[i].get(match);
    if (!due) return null;
    return { due: due, index: match.index, length: match[0].length };
  }
  return null;
}
// ============ 新建标题：原位日期胶囊编辑器 ============
// contenteditable 只用于新建标题；value 返回不含日期胶囊的正文供光标/识别使用，保存时由 todoEditorSaveTitle 还原日期原文。
// 普通文字与 BR 自行序列化，胶囊对 value 贡献 0 个字符。
var TODO_NL = String.fromCharCode(10);
function todoEditorNodeText(node, includeDateSource) {
  var out = '';
  function walk(n) {
    if (n.nodeType === 3) { out += n.nodeValue || ''; return; }
    if (n.nodeType !== 1 && n.nodeType !== 11) return;
    if (n.classList && n.classList.contains('todo-date-token')) {
      if (includeDateSource) {
        var source = n.getAttribute('data-source');
        if (!source) {
          var label = n.querySelector('.todo-date-token__label');
          source = label ? (label.textContent || '') : '';
        }
        out += source || '';
      }
      return;
    }
    if (n.tagName === 'BR') { out += TODO_NL; return; }
    var block = n.tagName === 'DIV' || n.tagName === 'P';
    if (block && out && out.charAt(out.length - 1) !== TODO_NL) out += TODO_NL;
    for (var i = 0; i < n.childNodes.length; i++) walk(n.childNodes[i]);
  }
  walk(node);
  return out;
}
function todoEditorAppendText(parent, text) {
  var parts = String(text || '').split(TODO_NL);
  for (var i = 0; i < parts.length; i++) {
    if (i) parent.appendChild(document.createElement('br'));
    if (parts[i]) parent.appendChild(document.createTextNode(parts[i]));
  }
}
function todoEditorSelection(el) {
  var sel = window.getSelection && window.getSelection();
  if (!sel || !sel.rangeCount || !el.contains(sel.anchorNode)) {
    var len = todoEditorNodeText(el).length;
    return { start: len, end: len };
  }
  function offsetOf(node, container, offset) {
    var range = document.createRange();
    range.selectNodeContents(node);
    range.setEnd(container, offset);
    return todoEditorNodeText(range.cloneContents()).length;
  }
  return {
    start: offsetOf(el, sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset),
    end: offsetOf(el, sel.getRangeAt(0).endContainer, sel.getRangeAt(0).endOffset)
  };
}
function todoEditorFocus(el) {
  try { el.focus({ preventScroll: true }); }
  catch (e) { try { el.focus(); } catch (_) {} }
}
function todoEditorCaretEnd(el) {
  todoEditorFocus(el);
  var range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  var sel = window.getSelection();
  sel.removeAllRanges(); sel.addRange(range);
}
function todoEditorSetCaret(el, pos) {
  todoEditorFocus(el);
  var remain = Math.max(0, pos);
  var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode: function(n) {
      var p = n.parentNode;
      if (p && p.closest && p.closest('.todo-date-token')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  var node;
  while ((node = walker.nextNode())) {
    var len = (node.nodeValue || '').length;
    if (remain <= len) {
      var range = document.createRange();
      range.setStart(node, remain); range.collapse(true);
      var sel = window.getSelection();
      sel.removeAllRanges(); sel.addRange(range);
      return;
    }
    remain -= len;
  }
  todoEditorCaretEnd(el);
}
function todoPrepareTitleEditor(el, options) {
  if (!el || el.__todoTitlePrepared) return el;
  options = options || {};
  el.__todoTitlePrepared = 1;
  el.setAttribute('contenteditable', 'true');
  el.setAttribute('role', 'textbox');
  el.setAttribute('aria-multiline', options.singleLine ? 'false' : 'true');
  function syncEmpty() {
    var empty = todoEditorNodeText(el).length === 0 && !el.querySelector('.todo-date-token');
    el.classList.toggle('is-empty', empty);
  }
  el.__todoSyncEmpty = syncEmpty;
  Object.defineProperty(el, 'value', {
    configurable: true,
    get: function() { return todoEditorNodeText(el); },
    set: function(v) {
      if (el.__todoNaturalCancel) el.__todoNaturalCancel();
      while (el.firstChild) el.removeChild(el.firstChild);
      el.__todoDateChip = null;
      el.__todoDatePos = 0;
      el.__todoNaturalTouched = 0;
      el.__todoNaturalDue = '';
      el.__todoSuppressedRanges = [];
      todoEditorAppendText(el, v == null ? '' : v);
      el.__todoLastRaw = el.value;
      syncEmpty();
    }
  });
  el.setSelectionRange = function(pos) { todoEditorSetCaret(el, pos || 0); };
  try {
    Object.defineProperty(el, 'selectionStart', { configurable: true, get: function() { return todoEditorSelection(el).start; } });
    Object.defineProperty(el, 'selectionEnd', { configurable: true, get: function() { return todoEditorSelection(el).end; } });
  } catch (e) { /* 某些旧 WebView 不允许重定义时，自然日期绑定仍可用内部选择函数 */ }
  el.addEventListener('input', syncEmpty);
  if (options.singleLine) {
    el.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && !e.isComposing) e.preventDefault();
    });
    el.addEventListener('paste', function(e) {
      var cd = e.clipboardData;
      if (!cd) return;
      e.preventDefault();
      var text = (cd.getData('text/plain') || '').split(String.fromCharCode(13)).join(' ').split(TODO_NL).join(' ');
      if (!text) return;
      if (document.execCommand('insertText', false, text)) return;
      var range = window.getSelection().getRangeAt(0);
      range.deleteContents();
      var node = document.createTextNode(text);
      range.insertNode(node);
      range.setStartAfter(node); range.collapse(true);
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  var max = parseInt(el.getAttribute('maxlength') || '', 10);
  if (isFinite(max) && max > 0) {
    el.addEventListener('input', function() {
      var value = el.value;
      if (value.length <= max) return;
      var caret = Math.min(todoEditorSelection(el).start, max);
      el.value = value.slice(0, max);
      todoEditorSetCaret(el, caret);
    });
  }
  syncEmpty();
  return el;
}
function todoCreateTitleInput(className, placeholder) {
  var el = document.createElement('div');
  el.className = (className || '') + ' todo-title-editor';
  el.setAttribute('data-placeholder', placeholder || '');
  el.setAttribute('data-autogrow', '1');
  return todoPrepareTitleEditor(el);
}
function todoNaturalDueLabel(due) {
  if (!due) return '';
  var today = todoTodayStr();
  if (due === today) return '今天';
  var p = today.split('-');
  var tomorrow = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + 1)).toISOString().slice(0, 10);
  if (due === tomorrow) return '明天';
  var after = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + 2)).toISOString().slice(0, 10);
  if (due === after) return '后天';
  return tfDateShort(due);
}
// 保存任务标题：胶囊未点 ✕ 时保留用户输入的日期原文；点 ✕ 后胶囊消失，标题自然不含日期词。
function todoEditorSaveTitle(input) {
  if (!input) return '';
  if (typeof input.__todoNaturalFlush === 'function') input.__todoNaturalFlush();
  return (input.__todoTitlePrepared ? todoEditorNodeText(input, true) : (input.value || '')).trim();
}
// 草稿需要保留日期原文与自然日期状态。
function todoEditorDraftExtra(input) {
  if (!input) return null;
  var extra = { raw_title: input.__todoTitlePrepared ? todoEditorNodeText(input, true) : input.value };
  if (input.__todoNaturalTouched) extra.natural_due = input.__todoNaturalDue || '';
  if (input.__todoSuppressedRanges && input.__todoSuppressedRanges.length) extra.suppressed = input.__todoSuppressedRanges;
  return extra;
}
function todoEditorChipPos(input) {
  var chip = input && input.__todoDateChip;
  if (!chip || !input.contains(chip)) return input && typeof input.__todoDatePos === 'number' ? input.__todoDatePos : 0;
  var range = document.createRange();
  range.selectNodeContents(input);
  range.setEndBefore(chip);
  return todoEditorNodeText(range.cloneContents()).length;
}
function todoEditorRangeForOffsets(input, start, end) {
  if (!input || end <= start) return null;
  var walker = document.createTreeWalker(input, NodeFilter.SHOW_TEXT, {
    acceptNode: function(n) {
      var p = n.parentNode;
      if (p && p.closest && p.closest('.todo-date-token')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  var range = document.createRange(), pos = 0, started = false, node;
  while ((node = walker.nextNode())) {
    var len = (node.nodeValue || '').length;
    if (!len) continue;
    if (!started && start <= pos + len) {
      range.setStart(node, Math.max(0, start - pos));
      started = true;
    }
    if (started && end <= pos + len) {
      range.setEnd(node, Math.max(0, end - pos));
      return range;
    }
    pos += len;
  }
  return null;
}
function todoEditorSyncPreviewHighlight() {
  var store = window.__todoDatePreviewStore;
  if (!store) return;
  if (!store.highlight && window.CSS && CSS.highlights && typeof Highlight === 'function') {
    store.highlight = new Highlight();
    CSS.highlights.set('todo-date-preview', store.highlight);
  }
  if (!store.highlight) return;
  store.highlight.clear();
  store.map.forEach(function(range, input) {
    if (!input || !input.isConnected || !range || !range.startContainer || !range.startContainer.isConnected) {
      store.map.delete(input);
      return;
    }
    try { store.highlight.add(range); } catch (e) {}
  });
}
function todoEditorClearPreview(input) {
  if (input) input.__todoDatePreview = null;
  var store = window.__todoDatePreviewStore;
  if (!store) return;
  if (input) store.map.delete(input);
  todoEditorSyncPreviewHighlight();
}
function todoEditorSetPreview(input, start, end, due) {
  var range = todoEditorRangeForOffsets(input, start, end);
  if (!range) { todoEditorClearPreview(input); return; }
  var store = window.__todoDatePreviewStore;
  if (!store) store = window.__todoDatePreviewStore = { map: new Map(), highlight: null };
  store.map.set(input, range);
  input.__todoDatePreview = { start: start, end: end, due: due };
  todoEditorSyncPreviewHighlight();
}
// 删除键解除胶囊后，原文以普通文本留在标题里；用纯文本区间屏蔽这段原文，避免下次输入时被再次识别。
function todoEditorSuppressedMask(input, raw) {
  var ranges = input && input.__todoSuppressedRanges;
  if (!ranges || !ranges.length) return raw;
  var chars = raw.split('');
  for (var i = 0; i < ranges.length; i++) {
    var r = ranges[i];
    for (var j = Math.max(0, r.start); j < Math.min(raw.length, r.end); j++) chars[j] = '\u0001';
  }
  return chars.join('');
}
function todoEditorSuppressedAdjustEdit(input, oldRaw, newRaw) {
  var ranges = input && input.__todoSuppressedRanges;
  if (!ranges || !ranges.length) return;
  var oldLen = oldRaw.length, newLen = newRaw.length;
  var p = 0;
  while (p < oldLen && p < newLen && oldRaw.charAt(p) === newRaw.charAt(p)) p++;
  var s = 0;
  while (s < oldLen - p && s < newLen - p && oldRaw.charAt(oldLen - 1 - s) === newRaw.charAt(newLen - 1 - s)) s++;
  var cs = p, ce = oldLen - s, delta = newLen - oldLen;
  var out = [];
  for (var i = 0; i < ranges.length; i++) {
    var r = ranges[i];
    if (ce <= r.start) out.push({ start: r.start + delta, end: r.end + delta, text: r.text });
    else if (cs >= r.end) out.push(r);
  }
  input.__todoSuppressedRanges = out;
}
function todoEditorSuppressedRemove(input, start, end) {
  var ranges = input && input.__todoSuppressedRanges;
  if (!ranges || !ranges.length || end <= start) return;
  var len = end - start, out = [];
  for (var i = 0; i < ranges.length; i++) {
    var r = ranges[i];
    if (r.end <= start) out.push(r);
    else if (r.start >= end) out.push({ start: r.start - len, end: r.end - len, text: r.text });
  }
  input.__todoSuppressedRanges = out;
}
function todoEditorSuppressedInsert(input, pos, len, text) {
  if (!input || !len) return;
  var ranges = input.__todoSuppressedRanges || [];
  var out = [];
  for (var i = 0; i < ranges.length; i++) {
    var r = ranges[i];
    if (r.start >= pos) out.push({ start: r.start + len, end: r.end + len, text: r.text });
    else out.push(r);
  }
  out.push({ start: pos, end: pos + len, text: text });
  input.__todoSuppressedRanges = out;
}
// 删除键解除胶囊：还原原文为普通文本，截止日期回落到今天；原文进入屏蔽区间，输入新日期后仍会重新成胶囊。
function todoEditorUnchipToText(input, side) {
  var chip = input && input.__todoDateChip;
  if (!chip || !input.contains(chip)) return;
  var source = chip.getAttribute('data-source');
  if (!source) {
    var label = chip.querySelector('.todo-date-token__label');
    source = label ? (label.textContent || '') : '';
  }
  var pos = todoEditorChipPos(input);
  if (chip.parentNode) chip.parentNode.replaceChild(document.createTextNode(source), chip);
  input.__todoDateChip = null;
  todoEditorSuppressedInsert(input, pos, source.length, source);
  var today = todoTodayStr();
  input.__todoNaturalTouched = 1;
  input.__todoNaturalDue = today;
  if (typeof input.__todoNaturalOnDate === 'function') input.__todoNaturalOnDate(today);
  if (input.__todoSyncEmpty) input.__todoSyncEmpty();
  input.__todoLastRaw = input.value;
  todoEditorSetCaret(input, side === 'after' ? pos + source.length : pos);
  var ev = new Event('input', { bubbles: true });
  ev.__todoSkipNatural = 1;
  input.dispatchEvent(ev);
}
function todoRemoveDateChip(input) {
  todoEditorClearPreview(input);
  var chip = input && input.__todoDateChip;
  if (chip && chip.parentNode) chip.parentNode.removeChild(chip);
  if (input) input.__todoDateChip = null;
  if (input && input.__todoSyncEmpty) input.__todoSyncEmpty();
}
// 手动改选日期时同步胶囊；due 为空表示移除胶囊（不再显示已取消的旧日期）
function todoSyncNaturalDueChip(input, due) {
  if (input && input.__todoNaturalTouched) input.__todoNaturalDue = due || '';
  var chip = input && input.__todoDateChip;
  if (!chip) return;
  if (!due) { todoRemoveDateChip(input); return; }
  chip.setAttribute('data-due', due);
  var label = chip.querySelector('.todo-date-token__label');
  if (label) label.textContent = todoNaturalDueLabel(due);
}
// 移除日期胶囊：传 fallbackDue（点击 ✕ 时为今天）则截止日期回落到该日期，否则清空（如勾选各自截止）
function todoClearNaturalDue(input, fallbackDue) {
  if (!input || !input.__todoDateChip) return;
  var due = fallbackDue || '';
  todoRemoveDateChip(input);
  input.__todoNaturalTouched = 1;
  input.__todoNaturalDue = due;
  if (typeof input.__todoNaturalOnDate === 'function') input.__todoNaturalOnDate(due);
}
// 输入时识别日期；composition 期间不处理，避免打断中文输入法。
// canParse 返回 false（如备忘录、跟随上级、各自截止）时保留原文。
function todoBindNaturalDue(input, onDate, canParse) {
  if (!input || input.__todoNaturalDueBound) return;
  input.__todoNaturalDueBound = 1;
  input.__todoNaturalOnDate = onDate;
  var composing = false;
  input.__todoNaturalCancel = function() { todoEditorClearPreview(input); };
  input.__todoNaturalFlush = function() { process(null, true); };
  function makeChip(due) {
    var chip = document.createElement('span');
    chip.className = 'todo-date-token';
    chip.contentEditable = 'false';
    chip.setAttribute('data-due', due);
    chip.title = '截止日期 ' + due;
    var label = document.createElement('span');
    label.className = 'todo-date-token__label';
    label.textContent = todoNaturalDueLabel(due);
    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'todo-date-token__x';
    x.setAttribute('aria-label', '删除截止日期');
    x.title = '删除日期';
    x.textContent = '×';
    x.addEventListener('click', function(e) {
      e.preventDefault(); e.stopPropagation();
      var caret = todoEditorSelection(input).start;
      todoClearNaturalDue(input, todoTodayStr());
      todoEditorSetCaret(input, caret);
      var ev = new Event('input', { bubbles: true });
      ev.__todoSkipNatural = 1;
      input.dispatchEvent(ev);
    });
    chip.appendChild(label); chip.appendChild(x);
    return chip;
  }
  function mountChip(before, after, due, source) {
    todoEditorClearPreview(input);
    var oldRawLen = input.value.length;
    var removeStart = before.length;
    var removeEnd = oldRawLen - after.length;
    if (removeEnd > removeStart) todoEditorSuppressedRemove(input, removeStart, removeEnd);
    while (input.firstChild) input.removeChild(input.firstChild);
    todoEditorAppendText(input, before);
    var chip = makeChip(due);
    chip.setAttribute('data-source', source || todoNaturalDueLabel(due));
    input.__todoDateChip = chip;
    input.appendChild(chip);
    todoEditorAppendText(input, after);
    input.__todoDatePos = before.length;
    input.__todoNaturalTouched = 1;
    input.__todoNaturalDue = due;
    input.__todoLastRaw = input.value;
    if (input.__todoSyncEmpty) input.__todoSyncEmpty();
    return chip;
  }
  function restoreCaretAfterTransform(raw, parsed, sel, hasChip) {
    var end = parsed.index + parsed.length;
    var atEnd = sel.end >= raw.length;
    if (atEnd) { todoEditorCaretEnd(input); return; }
    if (hasChip && sel.start >= parsed.index && sel.start <= end) {
      input.focus({ preventScroll: true });
      var chip = input.__todoDateChip;
      var range = document.createRange();
      if (chip && chip.parentNode) range.setStartAfter(chip);
      else range.selectNodeContents(input);
      range.collapse(true);
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(range);
      return;
    }
    var next = sel.start;
    if (sel.start > end) next -= parsed.length;
    todoEditorSetCaret(input, next);
  }
  function process(e, force) {
    if (e && e.__todoSkipNatural) return;
    if (composing || (canParse && !canParse())) { todoEditorClearPreview(input); return; }
    var raw = input.value;
    var prevRaw = typeof input.__todoLastRaw === 'string' ? input.__todoLastRaw : raw;
    if (prevRaw !== raw) {
      todoEditorSuppressedAdjustEdit(input, prevRaw, raw);
      input.__todoLastRaw = raw;
    }
    var hadFocus = document.activeElement === input;
    if (input.__todoDateChip) {
      todoEditorClearPreview(input);
      if (input.contains(input.__todoDateChip)) {
        input.__todoDatePos = todoEditorChipPos(input);
        return;
      }
      // 非 ✕ 路径（键盘/输入法/WebView 编辑）删掉胶囊节点：按原位置恢复，不能静默取消日期
      var lostChip = input.__todoDateChip;
      var lostDue = (lostChip && lostChip.getAttribute('data-due')) || input.__todoNaturalDue || '';
      var lostPos = typeof input.__todoDatePos === 'number' ? input.__todoDatePos : 0;
      input.__todoDateChip = null;
      if (lostDue) {
        var lostRaw = input.value;
        var restorePos = Math.max(0, Math.min(lostPos, lostRaw.length));
        var restored = mountChip(lostRaw.slice(0, restorePos), lostRaw.slice(restorePos), lostDue,
          (lostChip && lostChip.getAttribute('data-source')) || todoNaturalDueLabel(lostDue));
        if (hadFocus) {
          var rr = document.createRange();
          rr.setStartAfter(restored); rr.collapse(true);
          var rs = window.getSelection(); rs.removeAllRanges(); rs.addRange(rr);
        }
        if (typeof onDate === 'function') onDate(lostDue);
      } else if (typeof onDate === 'function') onDate('');
      return;
    }
    var parseRaw = todoEditorSuppressedMask(input, raw);
    var parsed = todoParseNaturalDue(parseRaw, todoTodayStr());
    if (!parsed) {
      if (input.__todoDatePreview) {
        todoEditorClearPreview(input);
        var resetToday = todoTodayStr();
        input.__todoNaturalTouched = 1;
        input.__todoNaturalDue = resetToday;
        if (typeof onDate === 'function') onDate(resetToday);
      }
      return;
    }
    // 数字日期停在末尾时先高亮原文并实时更新截止日期，等日期后出现非数字文本/失焦/提交再转胶囊
    if (!force && parsed.index + parsed.length === raw.length && /[0-9]$/.test(raw)) {
      todoEditorSetPreview(input, parsed.index, parsed.index + parsed.length, parsed.due);
      input.__todoNaturalTouched = 1;
      input.__todoNaturalDue = parsed.due;
      if (typeof onDate === 'function') onDate(parsed.due);
      return;
    }
    todoEditorClearPreview(input);
    var start = parsed.index, end = start + parsed.length;
    var before = raw.slice(0, start), after = raw.slice(end);
    if (start === 0 && after.charAt(0) === ' ') end += 1;
    else if (end === raw.length && before.charAt(before.length - 1) === ' ') start -= 1;
    else if (before.charAt(before.length - 1) === ' ' && after.charAt(0) === ' ') end += 1;
    // 空格清理可能扩大范围，重新对齐解析位置与文本
    before = raw.slice(0, start); after = raw.slice(end);
    var nativeInput = input.tagName === 'TEXTAREA' || input.tagName === 'INPUT';
    if (nativeInput || _todoDueInputMode === 'remove') {
      var oldStart = input.selectionStart, oldEnd = input.selectionEnd;
      var removedLen = end - start;
      input.value = before + after;
      input.__todoLastRaw = input.value;
      if (typeof input.setSelectionRange === 'function' && oldStart != null && (nativeInput || hadFocus)) {
        function shift(pos) {
          var next = pos <= start ? pos : (pos >= end ? pos - removedLen : start);
          return Math.max(0, Math.min(input.value.length, next));
        }
        input.setSelectionRange(shift(oldStart), shift(oldEnd == null ? oldStart : oldEnd));
      }
      input.__todoNaturalTouched = 1;
      input.__todoNaturalDue = parsed.due;
      if (typeof onDate === 'function') onDate(parsed.due);
      return;
    }
    var sel = todoEditorSelection(input);
    mountChip(before, after, parsed.due, raw.slice(parsed.index, parsed.index + parsed.length));
    if (hadFocus) restoreCaretAfterTransform(raw, { index: start, length: end - start }, sel, true);
    if (typeof onDate === 'function') onDate(parsed.due);
  }
  input.addEventListener('keydown', function(e) {
    if ((e.key !== 'Backspace' && e.key !== 'Delete') || e.isComposing) return;
    var chip = input.__todoDateChip;
    if (!chip || !input.contains(chip)) return;
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) return;
    var range = sel.getRangeAt(0);
    if (!input.contains(range.startContainer)) return;
    var edge = document.createRange();
    edge.setStartAfter(chip); edge.collapse(true);
    var afterChip = range.compareBoundaryPoints(Range.START_TO_START, edge) === 0;
    edge.setStartBefore(chip); edge.collapse(true);
    var beforeChip = range.compareBoundaryPoints(Range.START_TO_START, edge) === 0;
    if ((e.key === 'Backspace' && afterChip) || (e.key === 'Delete' && beforeChip)) {
      e.preventDefault();
      todoEditorUnchipToText(input, e.key === 'Backspace' ? 'after' : 'before');
    }
  });
  input.addEventListener('blur', function() { process(null, true); });
  input.addEventListener('compositionstart', function() { composing = true; });
  input.addEventListener('compositionend', function() { composing = false; process(); });
  input.addEventListener('input', function(e) {
    if (e && e.isComposing) return;
    process(e);
  });
  // 草稿/预填标题可能在绑定前已写入 value，立即补识别一次
  process();
  if (Object.prototype.hasOwnProperty.call(input, '__todoNaturalDraftDue')) {
    var draftDue = input.__todoNaturalDraftDue;
    delete input.__todoNaturalDraftDue;
    input.__todoNaturalTouched = 1;
    input.__todoNaturalDue = draftDue || '';
    if (!draftDue && input.__todoDateChip) todoRemoveDateChip(input);
    if (typeof onDate === 'function') onDate(draftDue || '');
    else if (input.__todoDateChip) todoSyncNaturalDueChip(input, draftDue || '');
  }
}
// 待办日期选择器：独立浮层（.tdp-mask）叠在任务弹窗之上，选完只关浮层、弹窗保留。
// 形态由 CSS 响应式决定：手机底部 sheet，PC 居中弹窗。
// 纯 UTC 日期运算，周起始为周日（与体重页 renderCalendar 一致）。
// opts.value：当前值 YYYY-MM-DD（可空）；opts.onPick(ymd)：选中回调；取消不回调。
function todoOpenDatePicker(opts) {
  opts = opts || {};
  var today = todoTodayStr();
  var hasVal = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(opts.value || '');
  var anchor = hasVal ? opts.value : today;
  var ap = anchor.split('-');
  var viewY = parseInt(ap[0], 10), viewM = parseInt(ap[1], 10); // 月 1..12
  var mode = 'day'; // day=日视图；month=选月；year=选年（动作对齐编辑弹窗的系统选择器）
  var selected = hasVal ? opts.value : '';
  var WD_NAMES = ['日','一','二','三','四','五','六'];
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  function ymdOf(y, m, d){ return y + '-' + pad(m) + '-' + pad(d); }
  // base 日期加 n 天（UTC 进位，自动处理跨月/跨年）
  function addDays(y, m, d, n) {
    var dt = new Date(Date.UTC(y, m - 1, d + n));
    return ymdOf(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  function nextMondayOf(y, m, d) {
    var wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    var diff = wd === 0 ? 1 : (8 - wd);
    return addDays(y, m, d, diff);
  }
  function formatSub(ymd) {
    if (!ymd) return '未设置截止日期';
    var p = ymd.split('-');
    var y = parseInt(p[0], 10), m = parseInt(p[1], 10), d = parseInt(p[2], 10);
    var wd = WD_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    var tp = today.split('-');
    var tom = addDays(+tp[0], +tp[1], +tp[2], 1);
    var curY = parseInt(tp[0], 10);
    var prefix = (y !== curY ? y + '年' : '') + m + '月' + d + '日 · 周' + wd;
    if (ymd === today) return prefix + ' · 今天';
    if (ymd === tom) return prefix + ' · 明天';
    return prefix;
  }
  var root, bodyEl;
  function draw() {
    if (!bodyEl) return;
    var tp = today.split('-');
    var curY = parseInt(tp[0], 10), curM = parseInt(tp[1], 10);
    var h;
    if (mode === 'year') {
      // 年视图：12 年一页，‹ › 翻页
      var yStart = Math.floor(viewY / 12) * 12;
      h = '<div class="tdp-nav">' +
        '<button type="button" class="tdp-nav__btn" id="tdpPrev" aria-label="上一组">‹</button>' +
        '<span class="tdp-nav__title">' + yStart + ' – ' + (yStart + 11) + '</span>' +
        '<button type="button" class="tdp-nav__btn" id="tdpNext" aria-label="下一组">›</button></div>';
      h += '<div class="tdp-ygrid">';
      for (var yi = 0; yi < 12; yi++) {
        var yy = yStart + yi;
        h += '<button type="button" class="tdp-cell' + (yy === curY ? ' is-today' : '') + '" data-y="' + yy + '">' + yy + '</button>';
      }
      h += '</div>';
      bodyEl.innerHTML = h;
      return;
    }
    if (mode === 'month') {
      // 月视图：本年 12 月，‹ › 翻年；标题年可点进年视图
      h = '<div class="tdp-nav">' +
        '<button type="button" class="tdp-nav__btn" id="tdpPrev" aria-label="上一年">‹</button>' +
        '<span class="tdp-nav__title"><button type="button" class="tdp-nav__pick" id="tdpGoYear">' + viewY + ' 年</button></span>' +
        '<button type="button" class="tdp-nav__btn" id="tdpNext" aria-label="下一年">›</button></div>';
      h += '<div class="tdp-mgrid">';
      for (var mi = 1; mi <= 12; mi++) {
        h += '<button type="button" class="tdp-cell' + (viewY === curY && mi === curM ? ' is-today' : '') + '" data-m="' + mi + '">' + mi + ' 月</button>';
      }
      h += '</div>';
      bodyEl.innerHTML = h;
      return;
    }
    // 日视图：标题年、月均可点，分别进年/月选择
    var atCurrent = viewY === curY && viewM === curM;
    h = '<div class="tdp-nav">' +
      '<button type="button" class="tdp-nav__btn" id="tdpPrev" aria-label="上一月">‹</button>' +
      '<span class="tdp-nav__title">' +
        '<button type="button" class="tdp-nav__pick" id="tdpGoYear">' + viewY + ' 年</button>' +
        '<button type="button" class="tdp-nav__pick" id="tdpGoMonth">' + viewM + ' 月</button>' +
        (atCurrent ? '' : '<button type="button" class="tdp-today-now" id="tdpNow">回到本月</button>') +
      '</span>' +
      '<button type="button" class="tdp-nav__btn" id="tdpNext" aria-label="下一月">›</button></div>';
    h += '<div class="tdp-grid">';
    WD_NAMES.forEach(function(d){ h += '<div class="tdp-dow">' + d + '</div>'; });
    var firstWd = new Date(Date.UTC(viewY, viewM - 1, 1)).getUTCDay();
    // 固定 42 格：从上月周日起；上下月补位日灰色显示，但仍可直接点选
    var start = new Date(Date.UTC(viewY, viewM - 1, 1 - firstWd));
    for (var i = 0; i < 42; i++) {
      var c = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + i));
      var ds = ymdOf(c.getUTCFullYear(), c.getUTCMonth() + 1, c.getUTCDate());
      var wd = c.getUTCDay();
      var cls = 'tdp-cell';
      if (wd === 0 || wd === 6) cls += ' is-wknd';
      if (c.getUTCMonth() + 1 !== viewM) cls += ' is-out';
      if (ds === today) cls += ' is-today';
      if (ds === selected) cls += ' is-sel';
      h += '<button type="button" class="' + cls + '" data-d="' + ds + '">' + c.getUTCDate() + '</button>';
    }
    h += '</div>';
    var qList = [
      { id: 'tdpQToday', label: '今天', d: today },
      { id: 'tdpQTomorrow', label: '明天', d: addDays(+tp[0], +tp[1], +tp[2], 1) },
      { id: 'tdpQNextMon', label: '下周一', d: nextMondayOf(+tp[0], +tp[1], +tp[2]) },
      { id: 'tdpQNextWeek', label: '下周今天', d: addDays(+tp[0], +tp[1], +tp[2], 7) }
    ];
    h += '<div class="tdp-foot">';
    qList.forEach(function(q){
      var qp = q.d.split('-');
      var qwd = WD_NAMES[new Date(Date.UTC(+qp[0], +qp[1] - 1, +qp[2])).getUTCDay()];
      h += '<button type="button" class="tdp-quick' + (selected === q.d ? ' is-active' : '') + '" id="' + q.id + '">' +
        '<span>' + q.label + '</span><small>' + (+qp[1]) + '/' + (+qp[2]) + ' 周' + qwd + '</small></button>';
    });
    h += '</div>';
    bodyEl.innerHTML = h;
  }
  function shiftMonth(k) {
    var idx = (viewY * 12 + (viewM - 1)) + k;
    viewY = Math.floor(idx / 12); viewM = (idx % 12) + 1;
    draw();
  }
  function stepNav(dir) {
    if (mode === 'day') shiftMonth(dir);
    else if (mode === 'month') { viewY += dir; draw(); }
    else { viewY += dir * 12; draw(); }
  }
  function close() {
    document.removeEventListener('keydown', onKey, true);
    if (!root || !root.parentNode) return;
    // 关闭路径(选日期/×/遮罩/ESC/系统返回)统一走退场动画，动画结束才移除节点
    if (root.classList.contains('tdp-closing')) return;
    function removeRoot() { if (root.parentNode) root.parentNode.removeChild(root); }
    // tdp 的 sheet 断点是 767；宽屏居中弹窗或减弱动效时瞬时移除
    var narrow = window.matchMedia && window.matchMedia('(max-width:767px)').matches;
    if (prefersReducedMotion() || !narrow) { removeRoot(); return; }
    var box = root.querySelector('.tdp-box');
    root.classList.add('tdp-closing');
    var timer = setTimeout(finish, 450); // 兜底：animationend 丢失也不留残节点
    function onEnd(e) { if (e.target === box && root.classList.contains('tdp-closing')) finish(); }
    function finish() {
      clearTimeout(timer);
      if (box) box.removeEventListener('animationend', onEnd);
      removeRoot();
    }
    if (box) box.addEventListener('animationend', onEnd);
  }
  function finish(v) {
    close();
    if (opts.onPick) opts.onPick(v);
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
  }
  // 独立浮层节点：不占用 #modalMask，底层任务弹窗原样保留
  root = document.createElement('div');
  root.className = 'tdp-mask';
  root.innerHTML = '<div class="tdp-box">' +
      '<div class="tdp-handle"></div>' +
      '<div class="tdp-head">' +
        '<div class="tdp-head__info">' +
          '<span class="tdp-head__title">选择截止日期</span>' +
          '<span class="tdp-head__sub' + (selected ? '' : ' is-empty') + '" id="tdpSub">' + formatSub(selected) + '</span>' +
        '</div>' +
        '<div class="tdp-head__acts">' +
          (selected ? '<button type="button" class="tdp-clear" id="tdpClear">清除</button>' : '') +
          '<button type="button" class="tdp-x" id="tdpClose" aria-label="关闭">&times;</button>' +
        '</div>' +
      '</div>' +
      '<div class="tdp-body"></div>' +
    '</div>';
  document.body.appendChild(root);
  bodyEl = root.querySelector('.tdp-body');
  draw();
  var box = root.querySelector('.tdp-box');
  var headEl = root.querySelector('.tdp-head');
  var handleEl = root.querySelector('.tdp-handle');
  // 顶部手柄/标题区下滑关闭手势（仅手机端）
  var dragY0 = 0, dragDy = 0, dragging = false;
  function onHeadStart(e) {
    if (!e.touches || e.touches.length !== 1) return;
    if (!(window.matchMedia && window.matchMedia('(max-width:767px)').matches)) return;
    dragY0 = e.touches[0].clientY; dragDy = 0; dragging = true;
    box.style.transition = 'none';
  }
  function onHeadMove(e) {
    if (!dragging || !e.touches || !e.touches.length) return;
    dragDy = Math.max(0, e.touches[0].clientY - dragY0);
    if (dragDy > 0) box.style.transform = 'translateY(' + dragDy + 'px)';
  }
  function onHeadEnd() {
    if (!dragging) return;
    dragging = false;
    box.style.transition = '';
    if (dragDy > 70) { box.style.transform = ''; close(); }
    else { box.style.transform = ''; }
  }
  [headEl, handleEl].forEach(function(el){
    if (!el) return;
    el.addEventListener('touchstart', onHeadStart, { passive: true });
    el.addEventListener('touchmove', onHeadMove, { passive: true });
    el.addEventListener('touchend', onHeadEnd, { passive: true });
  });
  // 日历区左右轻扫切月/切页
  var swX = 0, swY = 0, swOn = false;
  bodyEl.addEventListener('touchstart', function(e){
    if (!e.touches || e.touches.length !== 1) return;
    swX = e.touches[0].clientX; swY = e.touches[0].clientY; swOn = true;
  }, { passive: true });
  bodyEl.addEventListener('touchend', function(e){
    if (!swOn || !e.changedTouches || !e.changedTouches.length) return;
    swOn = false;
    var dx = e.changedTouches[0].clientX - swX;
    var dy = e.changedTouches[0].clientY - swY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      stepNav(dx < 0 ? 1 : -1);
    }
  }, { passive: true });
  root.addEventListener('click', function(e){ if (e.target === root) close(); });
  box.addEventListener('click', function(e){
    var t = e.target.closest ? e.target.closest('button') : null;
    if (!t || !box.contains(t)) return;
    var tp = today.split('-');
    if (t.id === 'tdpClose') close();
    else if (t.id === 'tdpClear') finish('');
    else if (t.id === 'tdpGoYear') { mode = 'year'; draw(); }
    else if (t.id === 'tdpGoMonth') { mode = 'month'; draw(); }
    else if (t.id === 'tdpPrev' || t.id === 'tdpNext') {
      stepNav(t.id === 'tdpPrev' ? -1 : 1);
    }
    else if (t.id === 'tdpNow') { mode = 'day'; viewY = parseInt(tp[0], 10); viewM = parseInt(tp[1], 10); draw(); }
    else if (t.id === 'tdpQToday') finish(today);
    else if (t.id === 'tdpQTomorrow') finish(addDays(+tp[0], +tp[1], +tp[2], 1));
    else if (t.id === 'tdpQNextMon') finish(nextMondayOf(+tp[0], +tp[1], +tp[2]));
    else if (t.id === 'tdpQNextWeek') finish(addDays(+tp[0], +tp[1], +tp[2], 7));
    else if (t.getAttribute('data-m')) { viewM = parseInt(t.getAttribute('data-m'), 10); mode = 'day'; draw(); }
    else if (t.getAttribute('data-y')) { viewY = parseInt(t.getAttribute('data-y'), 10); mode = 'day'; draw(); }
    else if (t.getAttribute('data-d')) finish(t.getAttribute('data-d'));
  });
  document.addEventListener('keydown', onKey, true);
}
// 待办趋势三线图（逐天直接计数，恒非负）：
//   总任务=未完成+当天完成(含逾期/完成/未完成全部)；未完成=当天到期+历史逾期；完成=当天勾选完成
var _todoChartInst = null;
function drawTodoChart(canvasId, series) {
  var el = document.getElementById(canvasId);
  if (!el || typeof Chart === 'undefined') return;
  if (_todoChartInst) { _todoChartInst.destroy(); _todoChartInst = null; }
  if (canvasId === 'todoChart') {
    var sumEl = document.getElementById('todoChartSummary');
    if (sumEl && series.labels && series.labels.length) {
      var doneVals = (series.done || []).map(function(v){ return Number(v) || 0; });
      var totalDone = doneVals.reduce(function(a, b){ return a + b; }, 0);
      var activeDays = doneVals.filter(function(v){ return v > 0; }).length;
      var avgDone = activeDays ? (Math.round(totalDone / activeDays * 10) / 10) : 0;
      var maxDone = doneVals.length ? Math.max.apply(null, doneVals) : 0;
      var maxIdx = doneVals.indexOf(maxDone);
      var maxLabel = maxIdx >= 0 && series.labels[maxIdx] ? series.labels[maxIdx] : '';
      var maxText = '';
      if (maxLabel) {
        if (maxLabel.length === 7) maxText = (+maxLabel.slice(5, 7)) + '月';
        else if (maxLabel.length >= 10) maxText = (+maxLabel.slice(5, 7)) + '月' + (+maxLabel.slice(8, 10)) + '日';
        else maxText = maxLabel;
      }
      var hasMax = maxDone > 0;
      sumEl.classList.toggle('is-two', !hasMax);
      sumEl.innerHTML = '<span class="todo-summary-pill">' +
          '<span class="todo-summary-label">这段时间共完成</span>' +
          '<b>' + totalDone + ' 件</b><small class="todo-summary-sub">&nbsp;</small></span>' +
        '<span class="todo-summary-pill">' +
          '<span class="todo-summary-label"><span class="todo-summary-label-full">有完成记录的日子平均</span><span class="todo-summary-label-short">有完成记录日均</span></span>' +
          '<b>' + avgDone + ' 件</b><small class="todo-summary-sub">&nbsp;</small></span>' +
        (hasMax ? '<span class="todo-summary-pill">' +
          '<span class="todo-summary-label">完成最多</span>' +
          '<b><span class="todo-summary-max-date">：' + (maxText ? maxText + ' · ' : '') + '</span>' + maxDone + ' 件</b>' +
          '<small class="todo-summary-sub">' + maxText + '</small></span>' : '');
    }
  }
  // 手机无 hover: 图下常驻一行点击提示(仅插一次, canvas 复绘不重复插)
  if (!el.parentNode.querySelector('.todo-chart-hint')) {
    var hint = document.createElement('div');
    hint.className = 'todo-chart-hint muted';
    hint.style.cssText = 'font-size:12px;text-align:center;margin:2px 2px 8px;line-height:1.5;';
    hint.textContent = '💡 点击图上的数据点，可查看当天（按月查看时为当月）的任务明细';
    el.parentNode.insertBefore(hint, el.nextSibling);
  }
  // 轻点判定: 记录按下位置/时间(只绑一次, 复绘不重复), onClick 中排除长按与滑动
  if (!el._todoTapBound) {
    el._todoTapBound = true;
    el._todoTapDown = null;
    el.addEventListener('pointerdown', function(e){
      el._todoTapDown = { x: e.clientX, y: e.clientY, t: Date.now() };
    }, { passive: true });
  }
  _todoChartInst = new Chart(el, {
    type: 'line',
    data: { labels: series.labels, datasets: [
      { label: '总任务', data: series.total, borderColor: '#7c3aed', backgroundColor: 'rgba(124,58,237,.10)', fill: false, tension: .3, borderWidth: 2, pointHitRadius: 16, hidden: true },
      { label: '未完成', data: series.open, borderColor: '#4a6cf7', backgroundColor: 'rgba(74,108,247,.12)', fill: false, tension: .3, pointHitRadius: 16, hidden: true },
      { label: '当天完成', type: 'bar', data: series.done, borderColor: '#7C3AED', backgroundColor: 'rgba(124,58,237,.62)', hoverBackgroundColor: '#7C3AED', borderRadius: 5, maxBarThickness: 18, order: 1, fill: false, tension: .3, pointHitRadius: 16 }
    ] },
    options: {
      // 整列命中: 手指点在某天一竖条附近即可(不必精确点中小圆点), 手机触摸友好
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top' },
        // 悬停数字点时提示可点击钻取当天(当月)任务明细，明细与曲线数字同口径
        tooltip: {
          callbacks: {
            footer: function(items) {
              if (!items.length || !series.details) return '';
              var d = series.details[items[0].index];
              if (!d) return '';
              var n = d.done.length + d.open.length;
              return n ? '🖱️ 点击查看' + (d.label.length === 7 ? '当月' : '当天') + ' ' + n + ' 条任务' : '';
            }
          }
        }
      },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      onClick: function(evt, elements) {
        if (!elements.length) return;
        // 触摸: 仅"近似轻点"(位移 ≤12px 且时长 ≤600ms)才钻取; 长按/拖动不弹
        var d0 = el._todoTapDown;
        var n = evt.native || {};
        if (d0 && n.clientX != null && (Math.abs(n.clientX - d0.x) > 12 ||
            Math.abs(n.clientY - d0.y) > 12 || Date.now() - d0.t > 600)) return;
        todoShowChartDetail(series, elements[0].index);
      }
    }
  });
}
// 折线图钻取弹窗：列出某一格(日/月)计入曲线的任务，分「完成 / 未完成」两组，
// 与该格 total/open/done 数字逐条对账（收编条目带"随主任务完成"，逾期条目标红）
function todoShowChartDetail(series, index) {
  var d = series.details && series.details[index];
  if (!d) return;
  var isMonth = d.label.length === 7;
  var title = isMonth
    ? (+d.label.slice(0, 4)) + ' 年 ' + (+d.label.slice(5, 7)) + ' 月任务明细'
    : (+d.label.slice(5, 7)) + ' 月 ' + (+d.label.slice(8, 10)) + ' 日任务明细';
  var today = todayStr();
  function pill(text, color, bg) {
    return '<span style="display:inline-block;border-radius:10px;padding:0 8px;margin-left:6px;font-size:12px;font-weight:600;color:' + color + ';background:' + bg + ';white-space:nowrap;">' + text + '</span>';
  }
  function row(it, kind) {
    var dl = todoDateLabel(it.due, today);
    var tags = it.adopted ? pill('随主任务完成', 'var(--brand)', 'var(--hover-brand)') : '';
    if (kind === 'done') {
      if (it.late) tags += pill('逾期补做', 'var(--danger)', 'var(--danger-bg)');
    } else if (it.late) {
      tags += pill('已逾期', 'var(--danger)', 'var(--danger-bg)');
    }
    var icon = kind === 'done' ? ICONS.check_circle : (it.late ? ICONS.warn : ICONS.hourglass);
    var titleColor = kind === 'done' ? 'var(--muted)' : 'var(--text)';
    var titleDeco = kind === 'done' ? 'text-decoration:line-through;' : '';
    // 默认不展示层级, 仅在有祖先的行尾放「层级」小按钮, 点击在下方展开祖先链(再点收起)
    var hasPath = !!(it.path && it.path.length);
    var lvBtn = hasPath
      ? '<button type="button" class="todo-dtl-lv" style="flex:0 0 auto;border:1px solid var(--border);background:transparent;color:var(--muted);border-radius:10px;padding:0 8px;font-size:11px;line-height:1.8;cursor:pointer;">层级</button>'
      : '';
    var dateHtml = it.due
      ? ICONS.calendar + esc(dl)
      : '<span title="未设置截止日期，随主任务完成计入">∅ 无日期</span>';
    var rowHtml = '<div class="todo-dtl-row" style="display:flex;align-items:center;gap:6px;padding:7px 2px;">' +
      '<span style="flex:0 0 auto;">' + icon + '</span>' +
      '<span style="flex:1;min-width:0;word-break:break-all;">' +
        '<span style="' + titleDeco + 'color:' + titleColor + ';">' + esc(it.title) + tags + '</span>' +
      '</span>' +
      '<span class="muted" style="flex:0 0 auto;font-size:12px;white-space:nowrap;">' + dateHtml + '</span>' +
      lvBtn +
    '</div>';
    var pathHtml = '';
    if (hasPath) {
      // 阶梯树: 每层缩进 + └ 连接线, 末行为当前任务(加粗 + "本条"徽章), 层级一目了然
      var chainHtml = it.path.map(function(p, i){
        var indent = 10 + i * 14;
        var branch = i === 0 ? '' : '<span style="opacity:.55;margin-right:4px;">└</span>';
        return '<div style="padding:1px 0 1px ' + indent + 'px;color:var(--muted);">' + branch + esc(p) + '</div>';
      }).join('');
      var selfIndent = 10 + it.path.length * 14;
      var selfHtml = '<div style="padding:1px 0 1px ' + selfIndent + 'px;color:var(--text);font-weight:600;">' +
        '<span style="opacity:.55;margin-right:4px;">└</span>' + esc(it.title) +
        '<span style="margin-left:6px;padding:0 7px;border-radius:9px;font-size:11px;font-weight:600;color:var(--brand-text);background:var(--hover-brand);">本条</span></div>';
      pathHtml = '<div class="todo-dtl-path" style="display:none;margin:0 2px 7px 24px;padding:8px 10px;border-radius:8px;background:var(--code-bg);font-size:12px;line-height:1.8;word-break:break-all;">' +
        chainHtml + selfHtml +
      '</div>';
    }
    // 行与展开块包在同一 item 内, 分隔线落在整组底部, 展开内容视觉上仍属于本任务
    return '<div class="todo-dtl-item" style="border-bottom:1px solid var(--border);">' + rowHtml + pathHtml + '</div>';
  }
  function group(heading, list, kind) {
    if (!list.length) return '';
    var h = '<h4 style="margin:14px 0 6px;font-size:14px;">' + heading + '（' + list.length + '）</h4>';
    return h + list.map(function(it){ return row(it, kind); }).join('');
  }
  var doneWord = isMonth ? '当月完成' : '当天完成';
  var openWord = isMonth ? '月末仍未完成' : '当天未完成（含历史逾期）';
  var total = d.done.length + d.open.length;
  var body = total
    ? group(ICONS.check_circle + doneWord, d.done, 'done') + group(ICONS.hourglass + openWord, d.open, 'open')
    : '<p class="muted" style="line-height:1.7;">这' + (isMonth ? '个月' : '天') + '没有到期的任务。<br>还没到期的任务，在到期或做完之前不会出现在这里。</p>';
  openModal(title, body);
  // 「层级」按钮: 在所属任务下方展开/收起祖先链(弹窗 innerHTML 每次重建, 直接绑新元素)
  Array.prototype.forEach.call(document.querySelectorAll('#modalBody .todo-dtl-lv'), function(btn){
    btn.addEventListener('click', function(){
      var item = btn.closest('.todo-dtl-item');
      var p = item ? item.querySelector('.todo-dtl-path') : null;
      if (!p) return;
      var open = p.style.display !== 'none';
      p.style.display = open ? 'none' : 'block';
      btn.textContent = open ? '层级' : '收起';
    });
  });
}
// 共享：区间按钮组绑定，点击回调 fn(range)
function bindTodoRange(fn) {
  var box = document.getElementById('chartRange');
  if (!box) return;
  box.addEventListener('click', function(e){
    var btn = e.target.closest('button[data-range]');
    if (!btn) return;
    box.querySelectorAll('button').forEach(function(b){ b.classList.remove('active'); });
    btn.classList.add('active');
    fn(btn.getAttribute('data-range'));
  });
}
// 共享：趋势图手动刷新按钮，点击调 fn() 重拉图重绘；加载中转 ⏳ 并禁用防重点
function bindTodoChartRefresh(fn) {
  Array.prototype.forEach.call(document.querySelectorAll('.todo-chart-refresh'), function(btn){
    if (btn.__bound) return;
    btn.__bound = 1;
    btn.addEventListener('click', async function(){
      if (btn.disabled) return;
      btn.disabled = true;
      btn.classList.add('loading'); // SVG 旋转, 不替换内容(保留图标)
      // 最短 500ms 可视时长: 请求太快完成时也能清楚看到"刷新中"
      var minShown = new Promise(function(r){ setTimeout(r, 500); });
      try { await Promise.all([fn(), minShown]); }
      finally { btn.disabled = false; btn.classList.remove('loading'); }
    });
  });
}
// 指标卡「?」说明：纯白话，每个都带例子
function taExplain(key) {
  var T = {
    streak: { t: '连续按时做完是什么', h:
      '从昨天开始往前数，连续多少天「当天到期的任务都按时做完了」。\\n\\n' +
      '• 当天没有到期任务：空一天，不打断连续；\\n' +
      '• 当天有任务过了当天还没做完：连续天数就断了；\\n' +
      '• 今天还没过完，不计入。\\n\\n' +
      '卡片下方的小字是历史上最长的一次连续天数。' },
    win: { t: '最终做完比例是什么', h:
      '这段时间（近30/60天）内到期的任务，最后到底做没做完的比例。\\n\\n' +
      '哪怕过了截止日才补做，也算做完。\\n\\n' +
      '例：9月2日到期的任务，9月9日才做完 → 这个比例算它做完，但日历里9月2日仍标红（当天没按时做完）。' },
    ontime: { t: '按时做完比例是什么', h:
      '在截止日当天或之前就做完的任务，占到期任务的比例。\\n\\n' +
      '过期后才补做的不算按时；提前把主任务勾完成、连带收掉的未到期子任务算按时。\\n\\n' +
      '和「最终做完比例」的差别：补做的任务会算进「最终做完比例」，但不算「按时做完比例」。' },
    over: { t: '逾期比例是什么', h:
      '任务到了截止日当天结束时还没做完，就算一次逾期。这个比例 = 逾期任务数 ÷ 到期任务数。\\n\\n' +
      '之后补做了也仍然算逾期（日历上那天还是红色）。\\n\\n' +
      '今天还没过完，可能还有任务会在今天做完，所以今天不计入。' },
    heat: { t: '达标日历怎么看', h:
      '每个方块代表一天，颜色看当天到期任务的完成情况：\\n\\n' +
      '🟩 绿色：当天到期的任务全部按时做完；\\n' +
      '🟥 红色：有任务到当天结束还没做完（后来补做也仍标红）；\\n' +
      '⬜ 灰色：当天没有到期任务，不会打断连续天数；\\n' +
      '🔲 紫色虚线方框：今天，还没过完，暂时不评定。\\n\\n' +
      '手机上点一下方块（电脑上鼠标悬停）能看到当天到期几件、完成几件。' }
  };
  var x = T[key];
  if (x) taInfoModal(x.t, x.h);
}
// 分析弹窗通用说明浮层(同 alertModal 模式): 不替换 #modalMask 内容, 关掉后分析弹窗仍在；text 支持 \n 换行
// extraHtml 追加在摘要文本之后（调用方须自行转义其中的用户内容）
function taInfoModal(title, text, extraHtml) {
  var mask = document.createElement('div');
  mask.className = 'modal-mask show';
  mask.style.zIndex = '10001';
  mask.setAttribute('role', 'dialog');
  mask.setAttribute('aria-modal', 'true');
  mask.setAttribute('aria-label', title);
  mask.innerHTML =
    '<div class="modal-box"><div class="modal-head"><span>' + esc(title) + '</span></div>' +
    '<div class="modal-body">' +
      '<p style="line-height:1.9;white-space:pre-line;word-break:break-all;margin:0;">' + esc(text) + '</p>' +
      (extraHtml || '') +
      '<div style="text-align:right;margin-top:14px;"><button type="button" class="btn ta-explain-ok">知道了</button></div>' +
    '</div></div>';
  document.body.appendChild(mask);
  // 焦点落「知道了」动作钮
  try { mask.querySelector('.ta-explain-ok').focus({ preventScroll: true }); } catch (e) { mask.querySelector('.ta-explain-ok').focus(); }
  var close = function(){ mask.remove(); };
  mask.querySelector('.ta-explain-ok').addEventListener('click', close);
  mask.addEventListener('click', function(e){ if (e.target === mask) close(); });
}
// 任务分析弹窗：关键数据 + 智能分析（报告视图）+ 7列达标日历热力图
// buildUrl(days) 由调用页提供：登录态 /api/todo/analyze，公开页 /api/public/todo-analyze/:token
var _taDays = 30;
function openTodoAnalysis(buildUrl) {
  _taDays = 30;
  var body =
    '<div class="ta-top-row">' +
      '<span class="muted" style="font-size:12px;">统计周期</span>' +
      '<div class="todo-range" id="taRange"><button data-days="30" class="active">近30天</button><button data-days="60">近60天</button></div>' +
    '</div>' +
    '<section class="ta-insight-card" id="taInsightCard">' +
      '<div class="ta-insight-head"><span class="ta-insight-title">' + ICONS.lightbulb + '智能解读</span><span class="ta-hero-badge" id="taHero">正在分析</span></div>' +
      '<div class="ta-insight-msg" id="taNote">正在整理最近的完成节奏…</div>' +
      '<div class="ta-insight-highlights" id="taHighlights"></div>' +
    '</section>' +
    '<section class="ta-hero-card">' +
      '<div class="ta-hero-top">' +
        '<div><div class="ta-hero-label">按时完成率</div><div class="ta-hero-big" id="taOnTimeRate">—</div></div>' +
        '<div class="ta-hero-side"><span>最终完成（含补做）</span><b id="taWinRate">-</b></div>' +
      '</div>' +
      '<div class="ta-kpis">' +
        '<div class="ta-kpi" id="taStreakCard"><b id="taStreak">-</b><span id="taBest">连续达标</span></div>' +
        '<div class="ta-kpi" id="taOverCard"><b id="taOverRate">-</b><span>逾期未完</span></div>' +
      '</div>' +
    '</section>' +
    '<div class="ta-compare-title">和最近比一比</div>' +
    '<div class="ta-compare-grid" id="taDeltas"></div>' +
    '<div class="ta-head"><h3 class="ta-h">达标日历</h3>' +
      '<span class="muted" style="font-size:12px;" id="taCalSub">点击方块看当天明细</span></div>' +
    '<div class="ta-heat-wrap">' +
      '<div class="ta-dow"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>' +
      '<div class="ta-heat" id="taHeat"></div>' +
    '</div>' +
    '<div class="ta-legend"><span><i class="lg-win"></i>全部按时</span><span><i class="lg-fail"></i>有逾期</span><span><i class="lg-idle"></i>无任务</span><span><i class="lg-pending"></i>今天</span></div>';
  openModal('任务分析', body, 'modal-mask--lg', false, ICONS.bar_chart);
  // 指标卡/标题「?」说明按钮(弹窗 innerHTML 每次重建, 直接绑新元素)
  Array.prototype.forEach.call(document.querySelectorAll('#modalBody .ta-help'), function(btn){
    btn.addEventListener('click', function(){ taExplain(btn.getAttribute('data-help')); });
  });

  function pct(v) { return v == null ? '—' : Math.round(v * 100) + '%'; }
  // YYYY-MM-DD（北京日期）按 UTC 解析取星期，返回周一起算 0..6
  function weekdayMon(dateStr) { return (new Date(dateStr + 'T00:00:00Z').getUTCDay() + 6) % 7; }
  function mdShort(s) { return s ? s.slice(5).replace('-', '/') : ''; }
  function signPp(n) { return (n > 0 ? '+' : '') + n; }

  // 智能分析卡：近7天按时率 vs 区间均值 + 周/月环比 + 基准统计（数据来自 buildAnalysis.insight）
  function renderTodoInsight(a) {
    var x = a.insight || {};
    var insightCard = document.getElementById('taInsightCard');
    if (insightCard) insightCard.className = 'ta-insight-card tone-' + (x.tone || 'flat');
    var hero = document.getElementById('taHero');
    if (x.heroPp == null) { hero.textContent = '近7天 —'; hero.style.color = ''; }
    else {
      hero.textContent = '近7天 ' + (x.heroPp >= 0 ? '+' : '') + x.heroPp + '%';
      hero.style.color = x.tone === 'bad' ? 'var(--danger)' : x.tone === 'good' ? 'var(--ok-text)' : '';
    }

    var note = document.getElementById('taNote');
    var msg;
    if (x.heroPp == null) {
      msg = '再用几天、攒一些到期任务后，这里会自动给出对比结论。';
    } else if (x.tone === 'bad') {
      msg = '最近 7 天按时完成率是 <b>' + pct(x.rate7) + '</b>，比近' + a.days + '天平均 <b>' + pct(x.rateRange) + '</b> 低了 <b>' + Math.abs(x.heroPp) + ' 个百分点</b>';
      if (x.lastFailDate) msg += '，最近一次逾期在 <b>' + mdShort(x.lastFailDate) + '</b>';
      msg += '。可以先看看是不是任务排得太满。';
    } else if (x.tone === 'good') {
      msg = '最近 7 天按时完成率达到 <b>' + pct(x.rate7) + '</b>，比近' + a.days + '天平均 <b>' + pct(x.rateRange) + '</b> 高了 <b>' + x.heroPp + ' 个百分点</b>，最近的节奏很稳，继续保持！';
    } else {
      msg = '最近 7 天按时完成率是 <b>' + pct(x.rate7) + '</b>，与近' + a.days + '天平均 <b>' + pct(x.rateRange) + '</b> 基本持平。';
    }
    note.innerHTML = msg;

    var highlights = document.getElementById('taHighlights');
    var y = x.yesterday;
    if (highlights) {
      var wowCls = x.wowPp == null ? '' : (x.wowPp >= 0 ? ' is-good' : ' is-bad');
      var wowVal = x.wowPp == null ? '—' : ((x.wowPp > 0 ? '+' : '') + x.wowPp + ' 个百分点');
      var yesterdayVal = y && y.planned > 0 ? (y.done + ' / ' + y.planned + ' 件') : '无到期任务';
      highlights.innerHTML =
        '<div class="ta-highlight"><span>近7天按时率</span><b>' + pct(x.rate7) + '</b><small>区间平均 ' + pct(x.rateRange) + '</small></div>' +
        '<div class="ta-highlight"><span>昨天完成</span><b>' + yesterdayVal + '</b><small>' + (y ? mdShort(y.date) : '暂无记录') + '</small></div>' +
        '<div class="ta-highlight' + wowCls + '"><span>近7天较前一周</span><b>' + wowVal + '</b><small>按按时完成率比较</small></div>';
    }

    function cell(l, v, sub, vCls, off) {
      return '<div class="ta-compare-cell' + (off ? ' is-off' : '') + '"><span>' + l + '</span>' +
        '<b class="' + (off ? '' : vCls) + '">' + v + '</b>' +
        '<small>' + (sub || '') + '</small></div>';
    }
    function ppCell(label, n, sub) {
      if (n == null) return cell(label, '数据不足', sub, '', true);
      var ar = n > 0 ? '↑ ' : n < 0 ? '↓ ' : '';
      return cell(label, ar + Math.abs(n) + ' 个百分点', sub, n >= 0 ? 'is-up' : 'is-down');
    }
    var y = x.yesterday;
    var d1 = (y && y.planned > 0)
      ? cell('昨天', y.done + '/' + y.planned + ' 件', mdShort(y.date), y.done >= y.planned ? 'is-up' : 'is-down')
      : cell('昨天', '无任务', y ? mdShort(y.date) : '', '');
    var d2 = ppCell('较上周', x.wowPp, '本周 ' + pct(x.rate7));
    var d3 = x.momPp != null
      ? ppCell('较上月', x.momPp, '近30天对比')
      : cell('日均到期', x.avgDue == null ? '—' : x.avgDue + ' 件', '有任务日均', '');
    document.getElementById('taDeltas').innerHTML = d1 + d2 + d3;
  }

  // 点击日历方块展示当日明细（与方块 title 同口径；手机端无 hover，点击是主要查看方式）
  function showDayDetail(item) {
    var weekNames = '一二三四五六日';
    var head = (item.mark === 'pending' ? '今天 · ' : '') +
      parseInt(item.date.slice(5, 7), 10) + '月' + parseInt(item.date.slice(8, 10), 10) +
      '日 周' + weekNames[weekdayMon(item.date)];
    var text;
    if (item.mark === 'idle') text = '当天没有到期任务。';
    else if (item.mark === 'pending') text = '今天还没过完，暂时不评定。\\n到期 ' + item.planned + ' 件 · 已完成 ' + item.done + ' 件';
    else text = '到期 ' + item.planned + ' 件\\n最终做完 ' + item.done + ' 件（含过期补做）\\n当天没做完 ' + item.overdue + ' 件（后来补做也仍计逾期）';
    var extra = '';
    if (item.tasks && item.tasks.length) {
      var rows = item.tasks.map(function(t){
        var prefix = (t.path && t.path.length)
          ? '<span class="ta-day-path">' + t.path.map(esc).join(' / ') + ' / </span>'
          : '';
        var cls, note;
        if (!t.done) {
          cls = item.mark === 'pending' ? 'is-pending' : 'is-open';
          note = item.mark === 'pending' ? '未完成' : '当天没做完';
        } else if (!t.day || t.day <= item.date) {
          cls = 'is-ok';
          note = t.adopted ? '随主任务完成' : '按时做完';
        } else {
          cls = 'is-late';
          note = mdShort(t.day) + ' 补做';
        }
        return '<li class="' + cls + '"><i class="ta-day-dot"></i>' +
          '<span class="ta-day-title">' + prefix + esc(t.title) + '</span>' +
          '<span class="ta-day-state">' + note + '</span></li>';
      }).join('');
      // 默认折叠：摘要先给件数，展开才看逐任务列表
      extra = '<details class="ta-day-details"><summary>当日明细（' + item.tasks.length + ' 件）</summary>' +
        '<ul>' + rows + '</ul></details>';
    }
    taInfoModal(head, text, extra);
  }

  function render(a) {
    enhanceInsightNumbers(document.getElementById('modalBody'));
    document.getElementById('taStreak').textContent = a.currentStreak + ' 天';
    document.getElementById('taBest').textContent = a.longestStreak ? '连续达标(最长' + a.longestStreak + '天)' : '连续达标';
    document.getElementById('taWinRate').textContent = pct(a.winRate);
    document.getElementById('taOnTimeRate').textContent = pct(a.onTimeRate);
    document.getElementById('taOverRate').textContent = pct(a.overdueRate);
    document.getElementById('taStreakCard').classList.toggle('is-good', a.currentStreak > 0);
    document.getElementById('taOverCard').classList.toggle('is-bad', a.overdueRate > 0);
    document.getElementById('taOverCard').classList.toggle('is-good', !(a.overdueRate > 0));

    var heat = document.getElementById('taHeat');
    heat.innerHTML = '';
    var lead = weekdayMon(a.daily[0].date);
    for (var i = 0; i < lead; i++) heat.appendChild(document.createElement('span'));
    a.daily.forEach(function(item){
      var c = document.createElement('div');
      c.className = 'ta-cell ' + item.mark;
      var label = item.date.slice(5).replace('-', '/');
      if (item.mark === 'idle') c.title = label + ' 无到期任务';
      else if (item.mark === 'pending') c.title = label + ' 今天还没过完：到期 ' + item.planned + ' / 已完成 ' + item.done;
      else c.title = label + ' 到期 ' + item.planned + ' / 完成 ' + item.done + ' / 当天没做完 ' + item.overdue;
      // 有任务日 / 今天格内显示日期（日），无任务日留空
      if (item.mark !== 'idle') c.textContent = item.date.slice(8);
      c.addEventListener('click', function(){ showDayDetail(item); });
      heat.appendChild(c);
    });

    // 报告视图（智能分析）：替代原「每日完成走势」混合图，解读由文字报告承担
    renderTodoInsight(a);
    enhanceInsightNumbers(document.getElementById('taNote'));
    document.getElementById('taCalSub').textContent = '近 ' + a.days + ' 天';
  }

  async function load() {
    try {
      var d = await api(buildUrl(_taDays));
      render(d.analysis);
    } catch(e) { alertModal(e.message, { ok: false }); }
  }

  document.getElementById('taRange').addEventListener('click', function(e){
    var b = e.target.closest('button[data-days]');
    if (!b) return;
    this.querySelectorAll('button').forEach(function(x){ x.classList.remove('active'); });
    b.classList.add('active');
    _taDays = parseInt(b.getAttribute('data-days'), 10);
    load();
  });
  load();
}
// 庆祝数量：叶子口径，完成父任务代表整枝结束，其后代不再计入
// datedOnly=true 时排除无截止日期的备忘录，与主页面/报告页的“未完成”统计一致
// 逐级门控: 统计 node 子树中「有有效截止日(自身优先否则继承祖先)且未完成」的叶子数
// (只数后代不含 node 自身; 已完成分支整支跳过; child_due 空壳不计), 与后端 countStats 同口径。
function todoPendingDatedLeaves(node) {
  var n = 0;
  function walk(x, inheritedDue) {
    if (x.done) return;
    var own = x.due_date || inheritedDue;
    if (x.children && x.children.length) {
      x.children.forEach(function(c){ walk(c, own); });
      return;
    }
    if (!x.child_due && own) n++;
  }
  (node.children || []).forEach(function(c){ walk(c, node.due_date || null); });
  return n;
}
// 子树内是否存在逐级开关(node 自身或任一后代勾选 child_due):
// 只有含独立日期子任务的自由子树, 勾选父任务完成前才需要二次确认
function todoSubtreeHasChildDue(node) {
  if (node.child_due) return true;
  return (node.children || []).some(todoSubtreeHasChildDue);
}
// 勾选未完成→完成前的二次提醒: node 自身或后代勾了 child_due(子任务有独立截止时间),
// 且其下仍有带有效截止时间的未完成叶子时弹窗; 传统整枝(日期全继承)/无未完成叶子直接放行。
// 返回 Promise: true=继续提交, false=用户取消
function todoConfirmDoneIfPending(node, done) {
  if (!done) return Promise.resolve(true);
  if (!todoSubtreeHasChildDue(node)) return Promise.resolve(true);
  var pending = todoPendingDatedLeaves(node);
  if (!pending) return Promise.resolve(true);
  return new Promise(function(resolve){
    var msg = '该任务下还有 ' + pending + ' 个带截止时间的子任务未完成。\\n仍要标记为已完成吗？\\n确认后这些子任务将随该任务一并视为完成。';
    openModal('确认完成任务',
      '<p style="line-height:1.7;word-break:break-all;white-space:pre-line;">' + esc(msg) + '</p>' +
      '<div style="text-align:right;margin-top:18px;"><button type="button" class="btn gray" id="cdCancel">取消</button> <button type="button" class="btn danger" id="cdConfirm">仍要完成</button></div>');
    document.getElementById('cdCancel').addEventListener('click', function(){ closeModal(); resolve(false); });
    bindClickBusy(document.getElementById('cdConfirm'), async function(){ closeModal(); resolve(true); });
  });
}
function todoCelebrationCount(trees, datedOnly) {
  var total = 0, done = 0;
  function walk(node, inheritedDue) {
    if (node.done && node.children.length > 0) return;
    var own = node.due_date || inheritedDue;
    if (node.children.length > 0) {
      node.children.forEach(function(c){ walk(c, own); });
      return;
    }
    if (node.child_due) return; // 空壳分组容器不计(与 countStats 叶子口径一致)
    if (datedOnly && !own) return;
    total++;
    if (node.done) done++;
  }
  (trees || []).forEach(function(root){ walk(root, root.due_date); });
  return { remaining: total - done, total: total };
}
// 完成任务的庆祝特效：撒花 + toast，显示剩余数与按完成度分级的激励词
// remaining=未完成数, total=总数（含子任务）
function todoCelebrate(remaining, total) {
  var pct = total > 0 ? (total - remaining) / total : 0;
  var msg;
  if (total > 0 && remaining === 0) msg = '🎉 全部完成！今天的你太靠谱了！';
  else if (pct >= 0.8) msg = '🔥 就差一点，胜利在望！';
  else if (pct >= 0.5) msg = '💪 已过半，保持这个节奏！';
  else if (pct >= 0.2) msg = '✨ 势头不错，继续加油！';
  else msg = '👍 迈出第一步，积少成多！';
  var tip = remaining > 0 ? ('还剩 ' + remaining + ' 个待办') : '清单已清空 🧹';
  todoConfetti(total > 0 && remaining === 0);
  todoToast(msg, tip);
}
// 撒花：从顶部飘落的彩色碎片；grand=true 时数量更多、持续更久
function todoConfetti(grand) {
  if (typeof Element === 'undefined' || !Element.prototype.animate) return;
  var colors = ['#4a6cf7', '#52c41a', '#faad14', '#f5222d', '#eb2f96', '#13c2c2'];
  var n = grand ? 90 : 40;
  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99999;overflow:hidden;';
  document.body.appendChild(box);
  var vh = window.innerHeight || 800;
  for (var i = 0; i < n; i++) {
    var p = document.createElement('div');
    var size = 6 + Math.floor(Math.random() * 9);
    p.style.cssText = 'position:absolute;top:-24px;left:' + (Math.random() * 100) + 'vw;width:' + size + 'px;height:' + size + 'px;background:' + colors[i % colors.length] + ';border-radius:' + (Math.random() < 0.5 ? '50%' : '2px') + ';';
    box.appendChild(p);
    var xdrift = (Math.random() * 2 - 1) * 180;
    var rot = (Math.random() * 2 - 1) * 720;
    p.animate([
      { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
      { transform: 'translate(' + xdrift + 'px,' + (vh + 80) + 'px) rotate(' + rot + 'deg)', opacity: 0.9 }
    ], { duration: 1600 + Math.random() * 1500, easing: 'cubic-bezier(.2,.6,.4,1)', delay: Math.random() * 260, fill: 'forwards' });
  }
  setTimeout(function(){ box.remove(); }, grand ? 3400 : 2800);
}
// 居中提示条：主文案 + 副文案，自动淡出
// tone='info' 时为蓝色信息卡(非成就提示, 不撒花), 省略为默认深色庆祝卡
function todoToast(msg, tip, tone) {
  var old = document.getElementById('todoToast');
  if (old) old.remove();
  var t = document.createElement('div');
  t.id = 'todoToast';
  var bg = tone === 'info' ? 'rgba(28,60,130,.93)' : 'rgba(30,34,45,.92)';
  t.style.cssText = 'position:fixed;left:50%;top:20%;transform:translateX(-50%);z-index:100000;pointer-events:none;background:' + bg + ';color:#fff;padding:14px 22px;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.25);text-align:center;max-width:80vw;';
  var icoHtml = tone === 'info' ? '<span data-toast-ico style="display:inline-flex;align-items:center;">' + ICONS.refresh + '</span> ' : '';
  t.innerHTML = '<div style="font-size:18px;font-weight:700;margin-bottom:4px;">' + icoHtml + esc(msg) + '</div><div style="font-size:13px;opacity:.85;">' + esc(tip) + '</div>';
  document.body.appendChild(t);
  if (Element.prototype.animate) {
    t.animate([
      { opacity: 0, transform: 'translateX(-50%) translateY(-12px) scale(.92)' },
      { opacity: 1, transform: 'translateX(-50%) translateY(0) scale(1)' }
    ], { duration: 240, easing: 'ease-out' });
    // 信息卡: 图标转一圈, 呼应"已同步/已刷新"语义
    if (tone === 'info') {
      var ico = t.querySelector('[data-toast-ico]');
      if (ico) ico.animate(
        [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-360deg)' }],
        { duration: 650, easing: 'cubic-bezier(.2,.7,.3,1)' }
      );
    }
  }
  setTimeout(function(){
    if (Element.prototype.animate) {
      var a = t.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-in', fill: 'forwards' });
      a.onfinish = function(){ t.remove(); };
    } else { t.remove(); }
  }, 1800);
}
// 重复完成(旧画面/多端已完成): 复用完成提示同款居中卡片动画的信息版
function todoAlreadyDoneToast() {
  todoToast('该任务已在其他设备完成', '已为你刷新为最新状态', 'info');
}
// 文件大小格式化
function fmtSize(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}
// 只读任务详情：md 备注渲染 + 附件列表；opts={today,editable,onEdit,listAttachments}
async function openTodoDetail(node, opts) {
  opts = opts || {};
  var today = opts.today || '';
  // 层级面包屑: 优先显式传入, 否则沿 _parent 从主任务名(含)到直接父（主任务自身为空）
  var crumbPath = opts.crumbPath || todoNodeCrumbPath(node);
  // 有效截止日: 自身优先, 否则沿 _parent 链继承最近祖先日期(与列表徽章/统计同口径)
  var due = node.due_date || '', dueInherited = false;
  if (!due && node._parent) {
    var p = node._parent, seen = {};
    while (p && !seen[p.id]) {
      seen[p.id] = 1;
      if (p.due_date) { due = p.due_date; dueInherited = true; break; }
      p = p._parent || null;
    }
  }
  var meta = [];
  if (due) {
    var over = !node.done && !!today && due < today;
    // "今天"挂浅紫样式类(与面包屑/子任务行同语言); 逾期仍走行内红色
    var isToday = !node.done && !!today && due === today;
    meta.push('<span class="td-chip' + (isToday ? ' td-chip--today' : '') + '"' + (dueInherited ? ' title="截止日期跟随上级任务"' : '')
      + (over ? ' style="color:var(--danger);border-color:var(--danger);"' : '') + '>'
      + ICONS.calendar + esc(todoDateLabel(due, today))
      + (dueInherited ? '<span style="opacity:.65;">·跟随上级</span>' : '') + '</span>');
  }
  // 闹钟: 子树最早闹钟(含已过期, 过期用 td-chip--overdue 淡化; 完成/随上级完成由聚合过滤), 排在日期后
  var alarmInfo = todoSubtreeAlarmAny(node);
  if (alarmInfo) {
    meta.push('<span class="td-chip' + (alarmInfo.overdue ? ' td-chip--overdue' : '') + '" title="'
      + (alarmInfo.overdue ? '闹钟已过 ' : '闹钟 ') + esc(todoAlarmFormat(alarmInfo.minute)) + '">'
      + ICONS.bell + esc(todoAlarmFormat(alarmInfo.minute)) + '</span>');
  }
  if (node.recurrence) meta.push('<span class="td-chip">' + ICONS.repeat + esc(todoRecurLabel(node.recurrence, node.recur_interval, node.recur_nth, node.recur_weekday)) + '</span>');
  if (node.category) meta.push('<span class="todo-metatxt todo-cat-chip">' + esc(node.category) + '</span>');
  if (node.shared_cat_id != null) meta.push('<span class="td-chip">' + ICONS.users + '共享</span>');
  // 优先级标签按节点自身: null/-1(无)或非法值不显示(跟随子任务/各自截止主任务同样不显示)
  if (node.priority === 0 || node.priority === 1 || node.priority === 2) {
    var priName = ['⚪ 低', '🟡 中', '🔴 高'][node.priority];
    meta.push('<span class="td-chip">' + esc(priName) + '</span>');
  }
  // 子任务预览: 普通主任务列出第一子层级的未完成项(已完成不显示, 孙级不在此展开);
  //   勾选"子任务各自设置截止日期"(child_due)则严格只显示截止最近的 1 个未完成子任务
  //   (自身有 due_date 在前按日期升序, 无日期沉底, 再回退 sort_order+id), 勾选完成后下次进弹窗自动浮现下一个
  var subsHtml = '';
  var subsView = [];
  if (node.children && node.children.length) {
    var pendingSubs = node.children.filter(function(c){ return !todoEffDone(c); }); // 未完成口径: 自身或任一祖先完成即随之为完成
    var focusOne = node.child_due === 1;
    subsView = pendingSubs;
    if (focusOne) {
      subsView = pendingSubs.slice().sort(function(a, b){
        if (!!a.due_date !== !!b.due_date) return a.due_date ? -1 : 1;
        if (a.due_date && b.due_date && a.due_date !== b.due_date) return a.due_date < b.due_date ? -1 : 1;
        return (a.sort_order - b.sort_order) || (a.id - b.id);
      }).slice(0, 1);
    }
    var doneCount = node.children.length - pendingSubs.length;
    var headTxt = focusOne ? '最近到期' : '子任务';
    var headMeta = focusOne
      ? (pendingSubs.length > 1 ? ' <span class="muted">共 ' + pendingSubs.length + ' 项待办，只显示最近到期的 1 项</span>' : '')
      : ' <span class="muted">' + pendingSubs.length + ' 项待办' + (doneCount ? ' · ' + doneCount + ' 项已完成' : '') + '</span>';
    var rowsHtml;
    if (!subsView.length) {
      rowsHtml = '<div class="td-sub-empty">🎉 子任务已全部完成</div>';
    } else {
      rowsHtml = subsView.map(function(c, i){
        // 子任务只显示自身日期: 跟随上级日期(c.due_date 为空)的不再重复挂 chip(日期已在上级信息行);
        // 自身有日期时照常显示, "今天"按 CSS 柔化为灰 chip
        var cChip = todoDueChip(c.due_date, today, false);
        var diff = todoDateDiff(c.due_date, today);
        var nextCls = focusOne ? ' td-sub--next' + (diff != null && diff < 0 ? ' is-over' : (diff === 0 ? ' is-today' : '')) : '';
        var check = opts.onToggle
          ? '<button type="button" class="todo-check" data-tdsub="' + i + '" title="标记完成"></button>'
          : '<span class="todo-check readonly" aria-hidden="true"></span>';
        return '<div class="td-sub' + nextCls + '">' + check
          + '<span class="td-sub__t">' + esc(c.title) + '</span>'
          + (cChip ? '<span class="' + cChip.cls + '" title="' + c.due_date + '">' + cChip.html + '</span>' : '')
          + '</div>';
      }).join('');
    }
    subsHtml = '<div class="td-subs"><div class="td-subs__head">' + headTxt + headMeta + '</div>' + rowsHtml + '</div>';
  }
  // child_due 模式标识(与列表同语言): 顶层主任务=实心贴, 中间层子分组=描边胶囊; 叶子无。
  // 放在 td-meta(截止日期 chip 行)最前, 与日期/优先级同一行
  var cdChip = '';
  if (node.child_due) {
    cdChip = node.parent_id == null
      ? '<span class="todo-cd-tag">' + ICONS.branch + '各自截止</span>'
      : '<span class="todo-chip cd-sub">' + ICONS.branch + '各自截止</span>';
  }
  // 底部弱化脚注: 创建(UTC→北京)+创建人 / 完成(北京日期)+完成人; 人名为空(个人/匿名)只显示时间
  var created = todoFmtCreated(node.created_at);
  var creatorName = node.created_by_name || '';
  // 生效完成节点: 自身勾选优先, 否则取最近的已完成祖先(祖先完成则整枝随之完成, 口径同 todoEffDone/todoEachLeaf)
  var doneNode = null;
  for (var dn = node; dn; dn = dn._parent) { if (dn.done) { doneNode = dn; break; } }
  var timeRows = [];
  if (created) timeRows.push('<span>' + ICONS.clock + '创建：' + esc(created) + (creatorName ? ' · ' + esc(creatorName) : '') + '</span>');
  if (doneNode && doneNode.done_at) {
    var doneName = doneNode.done_by_name || '';
    timeRows.push('<span>' + ICONS.check_circle + '完成：' + esc(doneNode.done_at)
      + (doneName ? ' · ' + esc(doneName) : '')
      + (doneNode !== node ? '（随上级完成）' : '') + '</span>');
  }
  var timesHtml = timeRows.length ? '<div class="td-times">' + timeRows.join('') + '</div>' : '';
  var body =
    '<div class="td-title">' + (node._ghost === 1 ? ICONS.lock : '') + esc(node.title) + '</div>' +
    '<div class="td-meta">' + cdChip + meta.join('') + '</div>' +
    (crumbPath.length ? '<div class="td-crumb">' + ICONS.folder + esc(crumbPath.join(' / ')) + '</div>' : '') +
    subsHtml +
    (node.note
      ? '<div class="md-body" id="tdNote">' + renderMarkdown(node.note) + '</div>'
      : '<p class="muted" style="font-size:13px;margin:4px 0 0;">无备注</p>') +
    (node._ghost === 1 ? '' :
      '<div class="td-att-title">附件 <span id="tdAttCount" class="muted"></span></div>' +
      '<div class="td-att-list" id="tdAttList"><div class="muted" style="font-size:13px;">加载中…</div></div>') +
    timesHtml;
  var headActions = opts.editable
    ? '<button type="button" class="btn sm" id="tdEditBtn">' + ICONS.edit + ' 编辑</button>'
    : '';
  openModal('任务详情', headActions + body, 'modal-mask--lg', false, ic('edit'));
  _todoViewingId = node.id;
  mdTaskToBoxes(document.getElementById('tdNote'));
  if (opts.editable) {
    document.getElementById('tdEditBtn').addEventListener('click', function(){
      closeModal();
      if (opts.onEdit) opts.onEdit(node);
    });
  }
  // 子任务勾选: 调页面回调完成后关闭弹窗(回调内部已 loadTodos 刷新列表)
  if (opts.onToggle) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-tdsub]'), function(btn){
      btn.addEventListener('click', async function(){
        if (btn.disabled) return;
        var c = subsView[parseInt(btn.getAttribute('data-tdsub'), 10)];
        if (!c) return;
        btn.disabled = true;
        btn.setAttribute('data-busy', '1');
        try {
          var doneOk = await opts.onToggle(c, true);
          if (doneOk !== false) closeModal(); // 取消确认/失败时保留详情弹窗
        }
        finally { btn.disabled = false; btn.removeAttribute('data-busy'); }
      });
    });
  }
  if (node._ghost === 1) return;
  var box = document.getElementById('tdAttList');
  try {
    var atts = opts.listAttachments ? await opts.listAttachments(node.id) : [];
    document.getElementById('tdAttCount').textContent = atts.length ? '(' + atts.length + ')' : '';
    if (!atts.length) { box.innerHTML = '<div class="muted" style="font-size:13px;">暂无附件</div>'; return; }
    box.innerHTML = atts.map(function(a) {
      var inner = a.is_image
        ? '<img class="td-att-img" src="' + esc(a.url) + '" alt="' + esc(a.origin_name) + '" loading="lazy">'
        : '<span class="td-att-ph">' + ICONS.paperclip + '</span>';
      return '<a class="td-att" href="' + esc(a.url) + '" target="_blank" rel="noopener noreferrer">' +
        inner + '<span class="td-att-nm">' + esc(a.origin_name) + '</span><span class="td-att-sz muted">' + fmtSize(a.size) + '</span></a>';
    }).join('');
  } catch (e) {
    box.innerHTML = '<div class="muted" style="font-size:13px;">附件加载失败</div>';
  }
}
// 原生壳深链去重查询：当前主任务详情 root 与查看弹层 view（无则对应字段为 null）
window._appTodoDeeplinkState = function () {
  return JSON.stringify({ root: _todoDetailRootId, view: _todoViewingId });
};
`;

// ============ 待办清单页（登录态） ============
const TODO_JS = `
bindLogout();
bindModal();
mountDataSwitcher('todo');
var _rows = [];
var _stats = { pending:0, overdue:0, done:0, total:0 };
function todayStr(){ var d = new Date(Date.now() + 8*3600*1000); return d.toISOString().slice(0,10); }

// 悬浮新建钮可拖动: 位移 < 阈值保持原点击新建, 否则仅挪位置并记忆, 避免挡住列表内容
function todoBindMainFab(){
  var fab = document.querySelector('.m-fab');
  if (!fab) return;
  var POS_KEY = 'todoFabPos';
  var TH = 6;
  var dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
  function restore(){
    try {
      var pos = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
      if (pos && typeof pos.left === 'number' && typeof pos.top === 'number') {
        var w = fab.offsetWidth || 56, h = fab.offsetHeight || 56;
        fab.style.left = Math.max(4, Math.min(window.innerWidth - w - 4, pos.left)) + 'px';
        fab.style.top = Math.max(4, Math.min(window.innerHeight - h - 4, pos.top)) + 'px';
        fab.style.right = 'auto'; fab.style.bottom = 'auto';
      }
    } catch(e){}
  }
  restore();
  window.addEventListener('resize', restore);
  function down(x, y){
    dragging = true; moved = false;
    var r = fab.getBoundingClientRect();
    fab.style.left = r.left + 'px'; fab.style.top = r.top + 'px';
    fab.style.right = 'auto'; fab.style.bottom = 'auto';
    sx = x; sy = y; ox = r.left; oy = r.top;
  }
  function move(x, y){
    if (!dragging) return;
    var dx = x - sx, dy = y - sy;
    if (!moved && (Math.abs(dx) > TH || Math.abs(dy) > TH)) moved = true;
    if (!moved) return;
    var w = fab.offsetWidth, h = fab.offsetHeight;
    fab.style.left = Math.max(4, Math.min(window.innerWidth - w - 4, ox + dx)) + 'px';
    fab.style.top = Math.max(4, Math.min(window.innerHeight - h - 4, oy + dy)) + 'px';
  }
  function up(){
    if (!dragging) return;
    dragging = false;
    if (moved) {
      // 本次合成 click 需吞掉（FAB 新建代理在 document 冒泡，本钮监听先到）
      fab.dataset.swipeMoved = '1';
      try { localStorage.setItem(POS_KEY, JSON.stringify({ left: parseInt(fab.style.left, 10), top: parseInt(fab.style.top, 10) })); } catch(e){}
    }
  }
  fab.addEventListener('mousedown', function(e){ down(e.clientX, e.clientY); });
  document.addEventListener('mousemove', function(e){ move(e.clientX, e.clientY); });
  document.addEventListener('mouseup', up);
  fab.addEventListener('touchstart', function(e){
    var t = e.touches[0]; down(t.clientX, t.clientY);
  }, { passive: true });
  document.addEventListener('touchmove', function(e){
    if (!dragging) return;
    var t = e.touches[0]; move(t.clientX, t.clientY);
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  document.addEventListener('touchend', up);
  fab.addEventListener('touchcancel', up);
  fab.addEventListener('click', function(e){
    if (fab.dataset.swipeMoved === '1') {
      e.stopPropagation(); e.preventDefault();
      fab.dataset.swipeMoved = '';
    }
  });
}
todoBindMainFab();

async function loadTodos() {
  var data = await api('/api/todo/list');
  // 共享分类列表不在此刷新: 首屏由初始化并行加载, 成员变动(加入/退出/踢人/解散)后显式刷新,
  // 避免每次勾选/新建都多一个串行请求
  _rows = data.todos || [];
  // 目录停在文本分类时, 数据变化后该分类在当前时间筛选下已无任务 → 目录回全部 + 定位计划中
  if (_todoCategory != null && _todoCategory !== '__all__' &&
      ('' + _todoCategory).indexOf('sc:') !== 0) {
    var catVisible = todoFilterTrees(todoPruneByCategory(todoBuildTree(_rows)));
    if (!catVisible.length) {
      _todoCategory = null;
      if (_filter !== 'planned') {
        _filter = 'planned';
        Array.prototype.forEach.call(document.querySelectorAll('#todoFilter button[data-filter]'), function(b){
          b.classList.toggle('active', b.getAttribute('data-filter') === 'planned');
        });
      }
    }
  }
  var s = data.stats || { pending:0, overdue:0, done:0, total:0, memo:0 };
  _stats = s;
  renderPendingStats();
  document.getElementById('stDone').textContent = todoDoneByFilter(_rows, _filter, todayStr(), _curRange);
  updateStatsHint(_filter, _curRange);
  drawTree();
  // 同步重算抽屉计数(勾选/增删改后数字立即更新, 避免已完成任务仍占计数)
  refreshTodoDrawer(_rows);
  todoAlarmReconcile(_rows, true);
  // 记录本页最近一次成功加载时间：供原生壳回前台时判断是否需要软刷新
  window._todoLoadedAt = Date.now();
  // App 原生壳: 列表已与服务端同步(增删改/勾选/排序/共享分类变动的统一收尾),
  // 通知立即刷新桌面, 不等 15 分钟周期 Worker; 普通浏览器无此函数, no-op.
  if (typeof window._appShellTodoChanged === 'function') window._appShellTodoChanged();
}
var _filter = 'planned'; // all | planned | cur | today | overdue | future | memo | done ; 默认计划中(有截止日期)
// 程序化切换时间筛选 tab: 触发对应按钮 click, 复用现有 handler(active 态/统计/图表联动/drawTree 全套)
function switchTodoFilter(f) {
  if (_filter === f) return;
  var btn = document.querySelector('#todoFilter button[data-filter="' + f + '"]');
  if (!btn) return;
  btn.click();
  // 抽屉时间项是渲染时的 active 快照, 程序切换后同步重绘, 否则抽屉仍高亮旧筛选
  refreshTodoDrawer(_rows);
}
// 按当前 _filter 过滤后的可见顶层树重算 未完成/已逾期/备忘录 三项统计
// 与已完成一栏保持一致的联动风格; 已完成节点(整枝)不计入
function renderPendingStats() {
  var trees = todoFilterTrees(todoPruneByCategory(todoBuildTree(todoRowsByCategory(_rows))));
  var s = todoStatsByVisible(trees, todayStr());
  document.getElementById('stPending').textContent = s.pending;
  document.getElementById('stOverdue').textContent = s.overdue;
  document.getElementById('stMemo').textContent = s.memo;
  // Hero 副标（仅登录态主页有此元素，免密页 getElementById 为 null 静默跳过）
  // 三段常显且互斥：今天 + 未来 + 逾期 恒等于 pending 大数字，0 也显示以便对账组成
  var hintEl = document.getElementById('todoTodayHint');
  var storyEl = document.getElementById('todoStory');
  if (storyEl) {
    if (s.pending === 0) {
      storyEl.innerHTML = '今天的事情<em>全部搞定</em>啦，可以安心休息';
    } else if (s.overdue > 0) {
      storyEl.innerHTML = '还有 <em>' + s.pending + '</em> 件事没完成，<span class="od">优先处理 ' + s.overdue + ' 件逾期</span>';
    } else {
      storyEl.innerHTML = '还有 <em>' + s.pending + '</em> 件事没完成，按自己的节奏来';
    }
  }
  if (hintEl) {
    if (s.pending > 0) {
      hintEl.innerHTML =
        '<span class="todo-hero__seg todo-hero__seg--today">今天到期 ' + s.today + ' 项</span>' +
        '<i class="todo-hero__dot">·</i>' +
        '<span class="todo-hero__seg todo-hero__seg--future">未来 ' + s.future + ' 项</span>' +
        '<i class="todo-hero__dot">·</i>' +
        '<em>' + s.overdue + ' 项已逾期</em>';
    } else {
      hintEl.innerHTML = '<span>今天没有到期任务</span>';
    }
  }
  var rootEl = document.getElementById('todoRootCount');
  if (rootEl) rootEl.textContent = trees.length;
}
// 视图 3 态循环需要的一对回调: 取当前 rows / 触发树重绘
function _todoGetRows() { return _rows; }
// 编辑弹窗·归属级联折叠框（#tfParentCascade + hidden #tfParent）：
// 每层一个可折叠 details：summary 左「主任务 / XX 的下级」右选中名（整条即面包屑），点开列该层
// 未完成节点，点节点=选中并自动展开下一层；第一级=全部未完成主任务（含其他主任务，排除 done/ghost）。
// 可任意跨树、选上下平级。被编辑节点自身是穿透项（is-self，定位针标记）：点它只展开下一级不改目标，
// 选其后代=树旋转；hidden 值=path 中最后一个非 self 节点；=data-current 时 todoFormRead 不带 parent_id。
function todoInitParentCascade() {
  var box = document.getElementById('tfParentCascade');
  var hidden = document.getElementById('tfParent');
  if (!box || !hidden || box.__init) return;
  box.__init = 1;
  var selfId = parseInt(hidden.getAttribute('data-self'), 10);
  var curRaw = hidden.getAttribute('data-current');
  var currentId = curRaw ? parseInt(curRaw, 10) : null;
  var roots = todoBuildTree(_rows);
  var byId = {};
  roots.forEach(function(rt){
    var stk = [rt];
    while (stk.length) { var n0 = stk.pop(); byId[n0.id] = n0; (n0.children || []).forEach(function(c){ stk.push(c); }); }
  });
  function visibleKids(n) {
    return (n ? (n.children || []) : roots).filter(function(c){ return !c.done && c._ghost !== 1; });
  }
  // path=导航经过的节点（可能含 self 穿透节点）；初始为当前父上溯到主任务的链
  var path = [];
  var cur0 = currentId != null ? byId[currentId] : null;
  while (cur0) { path.unshift(cur0); cur0 = cur0._parent; }
  // 选择后自动展开的层级（初始全折叠，逐层点开）
  var autoOpen = -1;
  var SVG_CARET = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>';
  function targetId() {
    for (var i = path.length - 1; i >= 0; i--) if (path[i].id !== selfId) return path[i].id;
    return null;
  }
  function render() {
    box.innerHTML = '';
    var tid = targetId();
    hidden.value = tid == null ? '' : String(tid);
    // 层数 = path.length + 1：末层是最深选中节点的下级（供继续深入）；无下级则不渲染
    for (var k = 0; k <= path.length; k++) {
      var parentNode = k === 0 ? null : path[k - 1];
      var kids = visibleKids(parentNode);
      if (k > 0 && !kids.length) break;
      var sel = k < path.length ? path[k] : null;
      var d = document.createElement('details');
      d.className = 'tf-cas-lvl';
      if (k === autoOpen) d.open = true;
      var tLabel = k === 0 ? '主任务' : (parentNode.title + ' 的下级');
      var vText = sel ? (sel.id === selfId ? '📍 当前任务' : sel.title) : '';
      var sum = document.createElement('summary');
      sum.className = 'tf-cas-lvl__sum';
      sum.innerHTML =
        '<span class="tf-cas-lvl__t">' + esc(tLabel) + '</span>' +
        '<span class="tf-cas-lvl__v' + (vText ? '' : ' is-ph') + '">' + (vText ? esc(vText) : '点击选择…') + '</span>' +
        '<span class="tf-cas-lvl__c">' + SVG_CARET + '</span>';
      d.appendChild(sum);
      var opts = document.createElement('div');
      opts.className = 'tf-cas-opts';
      kids.forEach(function(c){
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'tf-cas-opt' +
          ((sel && c.id === sel.id) ? ' is-on' : '') +
          (c.id === selfId ? ' is-self' : '');
        b.setAttribute('data-k', String(k));
        b.setAttribute('data-v', c.id === selfId ? '__self__' : String(c.id));
        b.innerHTML = '<span class="tf-cas-opt__t">' +
          esc(c.id === selfId ? '📍 当前任务（点击展开其下级）' : c.title) + '</span>' +
          (visibleKids(c).length ? '<span class="tf-cas-opt__go">›</span>' : '');
        opts.appendChild(b);
      });
      d.appendChild(opts);
      box.appendChild(d);
    }
  }
  function onPick(k, v) {
    var base = path.slice(0, k);
    if (v === '__self__') path = base.concat([byId[selfId]]);
    else {
      var n = byId[parseInt(v, 10)];
      if (n) path = base.concat([n]);
    }
    autoOpen = k + 1; // 选中后自动展开下一层
    render();
  }
  // 事件委托：选项按钮（summary 的折叠由 details 原生处理）
  box.addEventListener('click', function(e){
    var b = e.target.closest ? e.target.closest('.tf-cas-opt') : null;
    if (!b || !box.contains(b)) return;
    onPick(parseInt(b.getAttribute('data-k'), 10), b.getAttribute('data-v'));
  });
  render();
}
// 打开任务编辑弹窗（任务详情「编辑」按钮与卡片操作入口共用；小组件 ?edit 深链现先进查看视图）
function openTodoEdit(node) {
  var isChild = node.parent_id != null;
  // 逐级门控: 子任务能否自设日期只看【直接父】(_parent)是否勾选; inheritDue 供锁定跟随态只读显示
  var _byId = {}; _rows.forEach(function(r){ _byId[r.id] = r; });
  var fopts = isChild
    ? { childDueMode: !!(node._parent && node._parent.child_due),
        inheritDue: todoEffDueRow(node, _byId) || '' }
    : {};
  // 归属级联选择器仅登录态主页子任务开放（协作页 lockMode、顶层任务、自身勾选各自截止的容器任务不渲染；
  // 容器任务里的子任务不受影响，仍可换归属）
  if (isChild && !node.child_due) fopts.canMove = true;
  // 子任务弹窗标题带所属主任务名(组件深链 ?edit 与卡片/树编辑共用), 明确当前在编辑哪个清单下的任务
  var _rootTitle = isChild && node._root ? node._root.title : '';
  var _modalTitle = isChild
    ? (_rootTitle ? '编辑子任务 · ' + _rootTitle : '编辑子任务')
    : '编辑任务';
  openModal(_modalTitle, todoEditFormHtml(node, isChild, fopts) +
    '<div style="margin-top:12px;"><button class="btn" id="tfSave">保存</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  // 备注是富文本：折叠区首次展开时挂 Markdown 编辑器（multipart 直连，随数据源带头）
  var _editMore = document.getElementById('tfEditMore');
  var _mdeMounted = false;
  if (_editMore) _editMore.addEventListener('toggle', function(){
    if (!_editMore.open || _mdeMounted) return;
    _mdeMounted = true;
    (async function(){
      var noteEl = document.getElementById('tfNote');
      if (!noteEl) return;
      var lim = await api('/api/public/attach-max-mb').catch(function(){ return { max_mb: 5 }; });
      mountMarkdownEditor(noteEl, {
        maxMb: window.__ROLE__ === 'admin' ? 0 : (lim.max_mb || 5),
        upload: async function(file) {
          var fd = new FormData();
          fd.append('todo_id', node.id);
          fd.append('file', file);
          fd.append('ref', 'todo_note');
          var headers = {};
          var asUid = dataShareGet('todo');
          if (asUid) headers['X-Data-As'] = asUid;
          var res = await fetch('/api/todo/attachments', { method: 'POST', headers: headers, body: fd });
          var d = await res.json().catch(function(){ return {}; });
          if (!res.ok || !d.success) throw new Error(d.message || '上传失败');
          return d.attachment;
        }
      });
    })();
  });
  // 编辑时分类归属规则:
  //   个人顶层任务 → 共享分类可选(移入); 共享顶层任务 → 共享选项灰显回显, 选"无分类"/个人分类即移出(仅分类 owner);
  //   非 owner 成员(editor) → 整个分类下拉禁用(别人创建的共享任务不可移入/移出); 子任务 → 归属继承父任务, 共享选项禁用
  var _catPref = node.shared_cat_id != null ? ('sc:' + node.shared_cat_id) : (node.category || '');
  var _isSharedRoot = !isChild && node.shared_cat_id != null;
  var _myCatRole = null;
  if (_isSharedRoot) {
    var _mc = _sharedCats.filter(function(c){ return c.cat_id === node.shared_cat_id; })[0];
    _myCatRole = _mc ? _mc.role : null;
  }
  // 共享分类可选 = 根是个人树(_root 无共享标签) 且 当前行归属本人(树主人)：
  //   个人顶层/子任务本人可挂载；本人深层挂载的共享子任务可摘除/换挂；
  //   共享分类整树(含其内部子任务)与成员视角下别人的共享子任务一律禁用。
  var _personalTreeRoot = node._root && node._root.shared_cat_id == null;
  var _isTreeOwner = node.user_id === window.__USER_ID__;
  todoFillCategoryOptions(_rows, _catPref, { disableShared: !(_personalTreeRoot && _isTreeOwner) });
  if (_isSharedRoot && _myCatRole !== 'owner') {
    var _catSelEl = document.getElementById('tfCatSel');
    if (_catSelEl) _catSelEl.disabled = true;
  }
  // 日期框清空钮（框外细线钮）：点击先在日期行内联二次确认（不能用 confirmModal——它会先关掉编辑弹窗）
  var _dueRow = document.getElementById('tfDueRow');
  var _dueEl = document.getElementById('tfDue');
  var _dueClear = document.getElementById('tfDueClear');
  function _syncDueClear() {
    if (!_dueClear || !_dueEl) return;
    // 框内绝对定位：用 visibility 占位隐藏（无值时不挡日历 glyph，也不引起输入框文字跳动）
    _dueClear.disabled = !_dueEl.value;
    _dueClear.style.visibility = _dueEl.value ? 'visible' : 'hidden';
  }
  // 确认清空：表单当场进入备忘录态（日期/闹钟/重复/各自截止/优先级清值隐藏，文本分类与共享归属保留）
  var _memoEntering = false;
  function _enterEditMemo() {
    _memoEntering = true;
    var _er = document.querySelector('.tfedit');
    if (_er) _er.classList.add('is-memo');
    if (_dueEl) _dueEl.value = '';
    var _alarmClear = document.getElementById('tfAlarmClear');
    if (_alarmClear) _alarmClear.click(); // 复用闹钟初始化逻辑清 data-alarm-minute
    var _rec = document.getElementById('tfRecur');
    if (_rec) { _rec.value = ''; _rec.dispatchEvent(new Event('change')); }
    var _priNone = document.querySelector('input[name="tfPri"][value="-1"]');
    if (_priNone) {
      _priNone.checked = true;
      Array.prototype.forEach.call(document.querySelectorAll('.todo-priority-option'), function(l){
        l.classList.toggle('is-checked', !!l.querySelector('input:checked'));
      });
    }
    // syncChildDue 初始化给这些块写过 inline display:block（优先级高于 CSS），需手动压掉
    var _dr = document.getElementById('tfDueRow'); if (_dr) _dr.style.display = 'none';
    var _dw = document.getElementById('tfDueWrap'); if (_dw) _dw.style.display = 'none';
    var _rw = document.getElementById('tfRecurWrap'); if (_rw) _rw.style.display = 'none';
    _syncDueClear();
    var _mt = document.getElementById('tfMoreTitle');
    if (_mt) _mt.textContent = '更多（分类 / 备注）';
  }
  if (_dueRow && _dueEl && _dueClear) {
    var _lastDue = _dueEl.value;
    _syncDueClear();
    var _dueCf = document.createElement('div');
    _dueCf.className = 'tf-due-confirm';
    _dueCf.style.display = 'none';
    _dueCf.innerHTML =
      '<span class="tf-due-confirm__msg">清空后将变为备忘录任务，闹钟、重复与优先级会清除（分类保留）</span>' +
      '<button type="button" class="btn sm danger" id="tfDueClearOk">确认清空</button>' +
      '<button type="button" class="btn sm gray" id="tfDueClearNo">取消</button>';
    _dueRow.appendChild(_dueCf);
    function _askClear() { _dueCf.style.display = 'flex'; }
    _dueClear.addEventListener('click', _askClear);
    // 键盘/原生途径把日期清空也必须走同一确认：取消恢复旧值；改到别的日期则更新旧值
    _dueEl.addEventListener('change', function(){
      if (!_memoEntering && !_dueEl.value && _lastDue) { _askClear(); return; }
      _lastDue = _dueEl.value;
      _syncDueClear();
    });
    _dueCf.querySelector('#tfDueClearNo').addEventListener('click', function(){
      _dueCf.style.display = 'none';
      if (!_dueEl.value && _lastDue) _dueEl.value = _lastDue; // 键盘清空路径：恢复
      _syncDueClear();
    });
    _dueCf.querySelector('#tfDueClearOk').addEventListener('click', function(){
      _dueCf.style.display = 'none';
      _lastDue = '';
      _enterEditMemo();
    });
  }
  // 子任务归属级联选择器
  if (document.getElementById('tfParentCascade')) todoInitParentCascade();
  var _doSave = async function(body){
    await api('/api/todo/' + node.id, { method:'PUT', body: body });
    if (!todoAlarmSaveForm(node.id)) return;
    closeModal(); await loadTodos(); await loadChart();
    // child_due 任一方向切换都会改动整支日期归属(勾选→自身无日期; 取消→清空整支后代日期),
    // 当前节点在"今日+逾期"等筛选下可能消失 → 按落点自动定位: 勾选→计划中; 取消无日期→备忘录
    if (body.child_due === 1) switchTodoFilter('planned');
    else if (body.child_due === 0 && node.child_due === 1) switchTodoFilter(body.due_date ? 'planned' : 'memo');
    // 普通主任务清空截止日期转备忘录（未动 child_due 开关）→ 同样定位到备忘录筛选
    else if (!isChild && !node.child_due && node.due_date && !body.due_date) switchTodoFilter('memo');
  };
  bindClickBusy(document.getElementById('tfSave'), async function(){
    var body = todoFormRead();
    if (!body.title) { alertModal('请填写标题', {ok:false}); return; }
    // 自由子任务(直接父勾选)且未勾自身开关时, 截止日期必填(与快捷添加框同口径)
    if (isChild && fopts.childDueMode && body.child_due !== 1 && !body.due_date) { alertModal('请选择截止日期（默认今天），或勾选"子任务各自设置截止日期"', {ok:false}); return; }
    // 变更归属(换父): 新父未开各自截止时整支日期/重复/优先级将清空跟随, 二次确认;
    // 新父是 child_due 壳时日期保留不打扰; confirmModal 会关弹窗, body 已读取, 确认后直接保存
    var _parentSel = document.getElementById('tfParent');
    if (_parentSel && String(_parentSel.value) !== String(node.parent_id)) {
      var _np = _byId[parseInt(_parentSel.value, 10)];
      if (_np && _np.child_due !== 1 && body.due_date) {
        confirmModal(
          '变更归属',
          '新上级未开启「子任务各自设置截止日期」，移动后该任务及其子任务的截止日期、重复与优先级将清空并跟随上级，是否继续？',
          function(){ return _doSave(body); }
        );
        return;
      }
    }
    // 归属变更(移入/移出共享分类)影响整棵任务树可见性, 二次确认(复用 confirmModal; 取消即放弃本次编辑)
    var _fromCat = node.shared_cat_id != null ? node.shared_cat_id : null;
    var _toCat = body.shared_cat_id ? parseInt(body.shared_cat_id, 10) : null;
    if (_toCat !== _fromCat && (_toCat != null || _fromCat != null)) {
      var _movingIn = _toCat != null;
      var _scName = _movingIn
        ? ((_sharedCats.filter(function(c){ return c.cat_id === _toCat; })[0] || {}).name || '共享分类')
        : '';
      confirmModal(
        _movingIn ? '移入共享分类' : '移出共享分类',
        _movingIn
          ? '该任务及其全部子任务将移入「' + _scName + '」，分类全体成员可见、可编辑（仅创建者可删除）。确认移入？'
          : '该任务及其全部子任务将移回你的个人清单，其他分类成员将不再可见。确认移出？',
        function(){ return _doSave(body); }
      );
      return;
    }
    await _doSave(body);
  });
}
// 勾选完成统一处理(列表勾选与任务详情弹窗子任务勾选共用): 二次确认 → 提交 → 刷新 → 庆祝
// 返回 false 表示未完成(用户取消确认或请求失败), 调用方据此保留弹窗
function todoTransferSubtreeAlarms(node, oldRows, newRows) {
  var native = todoAlarmNative();
  if (!native || typeof native.getTodoAlarm !== 'function' || typeof native.setTodoAlarm !== 'function' || !node || node.id == null) return;
  var source = oldRows || _rows || [];
  var oldIds = new Set([String(node.id)]);
  var pending = true;
  while (pending) {
    pending = false;
    source.forEach(function(r) {
      if (r && r.id != null && r.parent_id != null && oldIds.has(String(r.parent_id)) && !oldIds.has(String(r.id))) {
        oldIds.add(String(r.id));
        pending = true;
      }
    });
  }
  var minutes = {};
  oldIds.forEach(function(id) {
    var minute = native.getTodoAlarm(id);
    if (Number(minute) === minute && isFinite(minute) && minute >= 0 && minute < 1440) minutes[id] = minute;
  });
  if (!Object.keys(minutes).length) return;
  var byId = {};
  (newRows || []).forEach(function(r) { if (r && r.id != null) byId[r.id] = r; });
  (newRows || []).forEach(function(r) {
    if (!r || r.id == null || r.recur_from_id == null) return;
    var newId = String(r.id), oldId = String(r.recur_from_id);
    if (oldIds.has(newId) || !Object.prototype.hasOwnProperty.call(minutes, oldId)) return;
    var due = todoEffDueRow(r, byId);
    if (!due) return;
    try {
      var result = native.setTodoAlarm(JSON.stringify({
        id: newId,
        title: (r.title || '待办提醒').trim() || '待办提醒',
        due_date: due,
        minute: minutes[oldId]
      }));
      if (result && result !== 'ok' && window.console) console.warn('todo alarm transfer failed:', result);
    } catch (e) {
      if (window.console) console.warn('todo alarm transfer failed:', e && e.message);
    }
  });
}
function todoCancelSubtreeAlarms(node, rows) {
  var native = todoAlarmNative();
  if (!native || typeof native.cancelTodoAlarm !== 'function' || !node || node.id == null) return;
  var source = rows || _rows || [];
  var ids = new Set([String(node.id)]);
  var pending = true;
  while (pending) {
    pending = false;
    source.forEach(function(r) {
      if (r && r.id != null && r.parent_id != null && ids.has(String(r.parent_id)) && !ids.has(String(r.id))) {
        ids.add(String(r.id));
        pending = true;
      }
    });
  }
  ids.forEach(function(id) {
    try { native.cancelTodoAlarm(id); } catch (e) {}
  });
}
async function todoToggleDone(node, done) {
  if (!(await todoConfirmDoneIfPending(node, done))) return false;
  try {
    var alarmRows = _rows.slice();
    var r0 = await api('/api/todo/' + node.id + '/done', { method:'PUT', body:{ done: done }, silent:true });
    await loadTodos(); await loadChart();
    if (done) {
      todoTransferSubtreeAlarms(node, alarmRows, _rows);
      todoCancelSubtreeAlarms(node, alarmRows);
      if (r0.duplicated) todoAlreadyDoneToast();
      else {
        var cc = todoCelebrationCount(todoBuildTree(_rows), true);
        todoCelebrate(cc.remaining, cc.total);
      }
    }
    return true;
  }
  catch(e){ alertModal(e.message, {ok:false}); return false; }
}
// 排序方式切换的轻量路径：仅"卡片主列表 + 仅顺序变化"时，复用现有 .todo-card DOM 按新序移动，
// 不重建卡片、不碰底部已完成沉底区(其顺序只与完成时间有关、与排序方式无关)，
// 避免取消隐藏已完成后大量 DOM 被全量 innerHTML 重建引发的偶发掉帧(实测重建后单帧可达 24~32ms)。
// 返回 true=已处理；false=视图/结构/集合不符，调用方回退全量 drawTree。
function quickReorderCards() {
  if (_todoDetailRootId != null) return false;
  var view = (_todoView === 'default' || _todoView === 'card') ? 'card' : _todoView;
  if (view !== 'card' || _filter === 'done' || _todoGroupByDue) return false;
  var container = document.getElementById('todoTree');
  if (!container) return false;
  var cardEls = Array.prototype.filter.call(container.children, function(el){
    return el.classList && el.classList.contains('todo-card');
  });
  if (!cardEls.length) return false;
  // 容器直接子节点只允许 .todo-card 与(可选,末尾)单个 .todo-donezone；出现别的元素说明结构不符
  var anchor = null;
  for (var i = 0; i < container.children.length; i++) {
    var ch = container.children[i];
    var isCard = ch.classList && ch.classList.contains('todo-card');
    var isZone = ch.classList && ch.classList.contains('todo-donezone');
    if (isCard) continue;
    if (isZone && !anchor) { anchor = ch; continue; }
    return false;
  }
  // 与 drawTree 完全相同的过滤链，得到未完成主任务的新顺序
  var trees = todoFilterTrees(todoPruneByCategory(todoBuildTree(todoRowsByCategory(_rows))));
  var pending = todoSortRoots(todoPendingTrees(trees), _todoSortMode);
  if (pending.length !== cardEls.length) return false; // 集合不一致(显隐/筛选差异)，回退全量
  var byId = {};
  cardEls.forEach(function(c){ byId[c.getAttribute('data-id')] = c; });
  for (var k = 0; k < pending.length; k++) if (!byId[pending[k].id]) return false;
  var same = cardEls.every(function(c, idx){ return c.getAttribute('data-id') == pending[idx].id; });
  if (same) return true; // 顺序未变，无需移动
  pending.forEach(function(r){ container.insertBefore(byId[r.id], anchor); });
  return true;
}
function drawTree() {
  // 已完成 tab 下强制显示完成项，否则遵从复选框
  var hideDone = _filter === 'done' ? false : document.getElementById('hideDone').checked;
  // 先按抽屉选中的分类过滤扁平 rows, 再按 filter tab 过滤顶层
  var trees = todoFilterTrees(todoPruneByCategory(todoBuildTree(todoRowsByCategory(_rows))));
  var container = document.getElementById('todoTree');
  var crumb = document.getElementById('todoCrumb');
  todoRenderView(container, trees, {
    view: _todoView === 'default' ? 'card' : _todoView,
    detailRootId: _todoDetailRootId,
    crumbEl: crumb,
    today: todayStr(), hideDone: hideDone, filter: _filter,
    groupByDue: _todoGroupByDue,
    onExitDetail: function(){ todoExitDetailCloseAddForm(); _todoDetailRootId = null; drawTree(); },
    onEnter: function(node){ todoEnterDetail(node, drawTree); },
    onDetail: function(node){
      openTodoDetail(node, {
        today: todayStr(),
        editable: node._ghost !== 1,
        onEdit: function(n){ openTodoEdit(n); },
        onToggle: todoToggleDone,
        listAttachments: async function(id){
          var r = await api('/api/todo/' + id + '/attachments');
          return r.attachments || [];
        }
      });
    },
    onToggleRecur: function(node){
      var dueDate = node.due_date || todayStr();
      var defaultNext = shiftDateLocal(dueDate, node.recurrence, false, todayStr(), node.recur_interval, node.recur_nth, node.recur_weekday);
      var jumpNext = shiftDateLocal(dueDate, node.recurrence, true, todayStr(), node.recur_interval, node.recur_nth, node.recur_weekday);
      var sameDate = defaultNext === jumpNext;
      var _t = todayStr();
      // 子任务中存在已完成项时, 让用户选下一周期的复制方式; 全部未完成则不显示(恒为全量复制)
      var plan = todoRecurClonePlan(node);
      var modeSec = '';
      if (plan.hasDone) {
        modeSec =
          '<p style="margin:14px 0 6px;font-weight:600;">下一周期的子任务 <span class="muted" style="font-weight:400;">· 本周期有 ' + plan.doneCount + ' 项已完成</span></p>' +
          '<label style="display:block;padding:8px 4px;"><input type="radio" name="rmode" value="all" checked style="width:auto;margin-right:8px;"> 全量复制并重置（默认）<br><span class="muted" style="margin-left:26px;">复制全部 ' + plan.total + ' 项，已完成的 ' + plan.doneCount + ' 项重置为未完成</span></label>' +
          '<label style="display:block;padding:8px 4px;"><input type="radio" name="rmode" value="pending" style="width:auto;margin-right:8px;"> 仅复制未完成<br><span class="muted" style="margin-left:26px;">只带走 ' + plan.pendingCount + ' 项没做完的，已完成事项不再重复</span></label>' +
          '<div id="rrPlanPreview" style="margin-top:8px;padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2);font-size:13px;"></div>';
      }
      var html =
        '<p style="margin:6px 0;">' + ic('edit') + esc(node.title) + '（' + todoRecurLabel(node.recurrence, node.recur_interval, node.recur_nth, node.recur_weekday) + '）</p>' +
        '<p class="muted" style="margin:4px 0 14px;">本次截止：' + esc(todoDateLabel(dueDate, _t)) + ' <span style="color:var(--faint);">(' + dueDate + ')</span></p>' +
        '<p style="margin:6px 0;">完成后自动生成下一条任务，日期：</p>' +
        '<label style="display:block;padding:8px 4px;"><input type="radio" name="rjump" value="0" checked style="width:auto;margin-right:8px;"> ' + todoDateLabel(defaultNext, _t) + ' <span style="color:var(--faint);font-size:12px;">(' + defaultNext + ')</span>（下一周期，默认）</label>' +
        (sameDate ? '' :
          '<label style="display:block;padding:8px 4px;"><input type="radio" name="rjump" value="1" style="width:auto;margin-right:8px;"> ' + todoDateLabel(jumpNext, _t) + ' <span style="color:var(--faint);font-size:12px;">(' + jumpNext + ')</span>（跳到当前周期）</label>') +
        modeSec +
        '<div style="text-align:right;margin-top:14px;"><button type="button" class="btn gray" onclick="closeModal()">取消</button> <button type="button" class="btn" id="rrConfirm">完成并生成</button></div>';
      openModal('完成重复任务', html, null, false, ICONS.check_circle);
      // 复制模式预览: 随选项实时重绘下一周期清单
      function renderRrPlan(){
        var box = document.getElementById('rrPlanPreview');
        if (!box) return;
        var rmEl = document.querySelector('input[name="rmode"]:checked');
        var mode = rmEl ? rmEl.value : 'all';
        var lines = plan.rows.map(function(r){
          var t = esc(r.title);
          if (mode === 'pending' && r.skipInPending) {
            return '<div style="padding:2px 0;color:var(--muted);"><span style="display:inline-block;width:16px;">○</span><span style="text-decoration:line-through;">' + t + '</span> <span style="font-size:12px;">不复制</span></div>';
          }
          if (mode === 'all' && r.done) {
            return '<div style="padding:2px 0;"><span style="display:inline-block;width:16px;">○</span>' + t + ' <span style="font-size:12px;color:var(--ok-text);">↺ 重置为未完成</span></div>';
          }
          return '<div style="padding:2px 0;"><span style="display:inline-block;width:16px;">○</span>' + t + '</div>';
        }).join('');
        box.innerHTML = '<div class="muted" style="margin-bottom:6px;">下一周期将创建：</div>' + lines;
      }
      if (plan.hasDone) {
        Array.prototype.forEach.call(document.querySelectorAll('input[name="rmode"]'), function(el){
          el.addEventListener('change', renderRrPlan);
        });
        renderRrPlan();
      }
      bindClickBusy(document.getElementById('rrConfirm'), async function(){
        var jr = document.querySelector('input[name="rjump"]:checked');
        var jumpToCurrent = !!(jr && jr.value === '1');
        var rm = document.querySelector('input[name="rmode"]:checked');
        var cloneMode = rm ? rm.value : 'all';
        var alarmRows = _rows.slice();
        var r0 = await api('/api/todo/' + node.id + '/done', { method:'PUT', body:{ done: true, jumpToCurrent: jumpToCurrent, cloneMode: cloneMode } });
        closeModal();
        await loadTodos(); await loadChart();
        todoTransferSubtreeAlarms(node, alarmRows, _rows);
        todoCancelSubtreeAlarms(node, alarmRows);
        if (r0.duplicated) todoAlreadyDoneToast();
        else {
          var cc = todoCelebrationCount(todoBuildTree(_rows), true);
          todoCelebrate(cc.remaining, cc.total);
        }
      });
    },
    onToggle: function(node, done){ return todoToggleDone(node, done); },
    onEdit: function(node){ openTodoEdit(node); },
    onAddChildSubmit: async function(node, payload){
      await api('/api/todo', { method:'POST', body: payload });
      await loadTodos(); await loadChart();
    },
    onDel: function(node){ confirmDeleteTodo(node); },
    onShare: function(node){ todoShareLink(node.id); },
    onReorder: async function(parentId, ids){
      try { await api('/api/todo/reorder', { method:'PUT', body:{ parent_id: parentId, ids: ids } }); await loadTodos(); }
      catch(e){ alertModal(e.message, {ok:false}); await loadTodos(); }
    }
  });
}
function confirmDeleteTodo(node) {
  // 个人主任务子树内深层挂载(共享给他人、行归属本人)的子任务数：随主任务级联删除，需明确提示。
  // 共享分类整树根(node 自身有共享标签)的删除不统计——其下任务本就是共享任务，沿用原弹窗。
  var _sharedInTree = 0;
  if (node.shared_cat_id == null) {
    (function count(n){
      (n.children || []).forEach(function(c){
        if (c.shared_cat_id != null && c.user_id === node.user_id) _sharedInTree++;
        count(c);
      });
    })(node);
  }
  var _sharedTip = _sharedInTree
    ? '<p style="color:var(--danger);line-height:1.6;">其中含 <b>' + _sharedInTree + '</b> 个共享给他人的子任务，删除后其他成员将看不到。</p>'
    : '';
  openModal('删除任务',
    '<p style="line-height:1.6;">删除「' + esc(node.title) + '」及其全部子任务？</p>' +
    _sharedTip +
    '<div style="text-align:right;margin-top:18px;"><button type="button" class="btn gray" onclick="closeModal()">取消</button> <button type="button" class="btn danger" id="tdDelConfirm">删除</button></div>');
  bindClickBusy(document.getElementById('tdDelConfirm'), async function(){
    await api('/api/todo/' + node.id, { method:'DELETE' });
    todoCancelSubtreeAlarms(node, _rows);
    closeModal(); await loadTodos(); await loadChart();
    // 若删除的是当前详情页的根节点, 退回卡片列表
    if (_todoDetailRootId === node.id) _todoDetailRootId = null;
  });
}
window.todoShareLink = async function(id, reset){
  async function openShare(doReset) {
    var d = await api('/api/todo/' + id + '/share-link' + (doReset ? '?reset=1' : ''));
    openModal('免密协作链接',
      '<p class="muted">此链接长期有效，打开无需登录即可查看、添加、勾选该清单下的任务。</p>' +
      '<input id="tShareUrl" value="' + esc(d.link) + '" readonly style="margin-bottom:8px;">' +
      '<button class="btn" onclick="todoCopy()">复制链接</button> ' +
      '<button class="btn gray" onclick="todoShareLink(' + id + ', true)">重置链接</button>' +
      (doReset ? '<p class="msg ok" style="margin-top:8px;">链接已重置，旧链接已失效</p>' : ''));
  }
  if (reset) return confirmModal('重置链接', '重置后，旧链接将立即失效，已分享出去的旧链接将无法再使用。确认重置？', function(){ return openShare(true); });
  try { await openShare(false); } catch(e){ alertModal(e.message, {ok:false}); }
};
window.todoCopy = function(){ var el=document.getElementById('tShareUrl'); el.select(); try{document.execCommand('copy');alertModal('已复制');}catch(e){alertModal('请手动复制', {ok:false});} };
function openAddForm(parentId, title, isChild, memo) {
  // 子任务: 按【直接父】的 child_due 决定表单(直接父勾选即可自设日期/重复);
  // 直接父未勾选时为锁定跟随态, 只读展示将继承的有效日期
  // memo: 新建备忘录(仅顶层), 表单隐藏全部时间相关控件
  var fopts = {};
  if (parentId != null) {
    var pRow = _rows.filter(function(r){ return r.id === parentId; })[0];
    if (pRow) {
      var _byId = {}; _rows.forEach(function(r){ _byId[r.id] = r; });
      fopts = { childDueMode: !!pRow.child_due, inheritDue: todoEffDueRow(pRow, _byId) || '' };
    }
  } else if (memo) {
    fopts = { memo: true };
  }
  openModal(title, todoFormHtml({}, true, !!isChild, fopts), null, true);
  // 新建时若抽屉选中了分类则预填下拉(文本分类或共享分类 sc:<id>), 便于连续录入
  // 子任务: 父在个人树即可选共享分类(深层挂载, 行归属不变); 父在共享分类则继承、禁用
  var pref = (_todoCategory && _todoCategory !== '__none__') ? _todoCategory : '';
  var _parentPersonal = parentId == null || (!!pRow && pRow.shared_cat_id == null);
  todoFillCategoryOptions(_rows, pref, { disableShared: !_parentPersonal });
  bindClickBusy(document.getElementById('tfCreate'), async function(){
    var body = todoFormRead();
    if (!body.title) { alertModal('请填写标题', {ok:false}); return; }
    if (parentId != null) body.parent_id = parentId;
    var d = await api('/api/todo', { method:'POST', body: body });
    todoAlarmSaveForm(d.id);
    closeModal(); await loadTodos(); await loadChart();
    // 顶层新建后自动定位时间筛选: 任务(各自截止空容器/有日期)→计划中, 无日期备忘录→备忘录;
    // 子任务跟随父任务所在视图, 不切换
    if (parentId == null) {
      var asMemo = !!memo || (body.child_due !== 1 && !body.due_date);
      switchTodoFilter(asMemo ? 'memo' : 'planned');
    }
  });
}
// ==================== 共享分类（登录账号 + 邀请码协作）====================
// 我参与的共享分类缓存(mine 接口): [{cat_id, name, role, owner_name, member_count, code}]
// 定义在共享核心里, 免密页面不填充(为空), 抽屉渲染时空数组即不显示该段
var _sharedCats = [];
async function loadSharedCats() {
  try { var d = await api('/api/todo/shared-cats/mine'); _sharedCats = d.cats || []; }
  catch(e) { _sharedCats = []; }
}
// 复制到剪贴板: 优先 Clipboard API(需安全上下文), 降级 execCommand; 不依赖设置页的 dsFallbackCopy
function scCopy(text, okMsg) {
  function ok(){ todoToast(okMsg || '已复制到剪贴板'); }
  function fallback() {
    var t = document.createElement('textarea');
    t.value = text;
    t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(t);
    t.focus(); t.select();
    var copied = false;
    try { copied = document.execCommand('copy'); } catch (e) { copied = false; }
    document.body.removeChild(t);
    if (copied) ok();
    else alertModal('复制失败，请手动复制：' + text, { ok: false });
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(ok, fallback);
  } else fallback();
}
// 共享分类主面板：新建/加入 + 我参与的分类列表
function openSharedCatPanel() {
  api('/api/todo/shared-cats/mine').then(function(d){
    _sharedCats = d.cats || [];
    var rows = _sharedCats.map(function(c){
      var roleTag = c.role === 'owner'
        ? '<span class="todo-chip cat">创建者</span>'
        : '<span class="todo-chip" style="background:var(--surface-2);color:var(--muted);">成员</span>';
      var ops;
      if (c.role === 'owner') {
        ops = '<button class="btn sm gray" onclick="scInvite(' + c.cat_id + ')">邀请</button> '
            + '<button class="btn sm gray" onclick="scMembers(' + c.cat_id + ')">成员(' + c.member_count + ')</button> '
            + '<button class="btn sm danger" onclick="scDissolve(' + c.cat_id + ')">解散</button>';
      } else {
        ops = '<button class="btn sm danger" onclick="scLeave(' + c.cat_id + ')">退出</button>';
      }
      return '<div style="padding:10px 0;border-bottom:1px solid var(--border);">'
        + '<div style="font-weight:600;margin-bottom:6px;">' + ICONS.users + esc(c.name) + ' ' + roleTag
        + '<span class="muted" style="font-size:12px;font-weight:normal;">' + (c.role === 'owner' ? '' : '来自 ' + esc(c.owner_name) + ' · ') + c.member_count + ' 人</span></div>'
        + '<div style="text-align:right;">' + ops + '</div>'
        + '</div>';
    }).join('');
    openModal('共享分类',
      '<div style="margin-bottom:12px;">'
      + '<button class="btn sm" onclick="scCreate()" style="margin-right:6px;">' + ic('plus') + '新建共享分类</button>'
      + '<button class="btn sm gray" onclick="scJoin()">' + ICONS.link + '加入分类</button>'
      + '</div>'
      + (rows || '<p class="muted">还没有共享分类。新建一个，或凭家人的邀请码加入。</p>')
      + '<div style="text-align:right;margin-top:12px;"><button class="btn gray" onclick="closeModal()">关闭</button></div>',
      null, false, ICONS.users);
  }).catch(function(e){ alertModal(e.message, {ok:false}); });
}
function scCreate() {
  openModal('新建共享分类',
    '<p class="muted" style="margin:0 0 8px;">创建一个共享分类（如「家庭」），家人凭邀请码加入后，分类下的待办对大家可见可协作，也会出现在每位成员的日报中。</p>' +
    '<input id="scNewName" placeholder="分类名称，如：家庭" style="width:100%;padding:8px;border:1px solid var(--border-strong);border-radius:6px;box-sizing:border-box;">' +
    '<div style="text-align:right;margin-top:14px;"><button class="btn gray" onclick="closeModal()">取消</button> <button class="btn" id="scCreateOk">创建</button></div>', null, true);
  bindClickBusy(document.getElementById('scCreateOk'), async function(){
    var name = (document.getElementById('scNewName').value || '').trim();
    if (!name) { alertModal('请填写分类名称', {ok:false}); return; }
    var r = await api('/api/todo/shared-cats', { method:'POST', body:{ name: name } });
    closeModal();
    await loadSharedCats(); await loadTodos();
    openCatInvite(r.id, r.code, r.link, true);
  });
}
function scJoin() {
  openModal('加入共享分类',
    '<p class="muted" style="margin:0 0 8px;">输入家人分享的 8 位邀请码（或直接打开家人发的邀请链接）。</p>' +
    '<input id="scJoinCode" placeholder="邀请码" style="width:100%;padding:8px;border:1px solid var(--border-strong);border-radius:6px;box-sizing:border-box;letter-spacing:2px;">' +
    '<div style="text-align:right;margin-top:14px;"><button class="btn gray" onclick="closeModal()">取消</button> <button class="btn" id="scJoinOk">加入</button></div>', null, true);
  bindClickBusy(document.getElementById('scJoinOk'), async function(){
    var code = (document.getElementById('scJoinCode').value || '').trim();
    if (!code) { alertModal('请输入邀请码', {ok:false}); return; }
    var r = await api('/api/todo/shared-cats/join', { method:'POST', body:{ code: code } });
    closeModal();
    await loadSharedCats(); await loadTodos(); await loadChart();
    todoToast(r.message || '已加入共享分类');
    openSharedCatPanel();
  });
}
// 邀请码/链接（owner）；code/link 缺省时拉取
async function openCatInvite(id, code, link, justCreated) {
  if (!code) {
    var d = await api('/api/todo/shared-cats/' + id + '/invite');
    code = d.code; link = d.link;
  }
  openModal(justCreated ? '共享分类已创建' : '邀请家人',
    '<p style="margin:0 0 8px;">把邀请链接发给家人，家人登录后打开链接即可加入；也可在「加入分类」中手动输入 8 位邀请码。</p>' +
    '<div style="background:var(--surface-2);border-radius:6px;padding:10px;margin-bottom:10px;">' +
      '<div style="font-size:22px;font-weight:700;letter-spacing:3px;text-align:center;">' + esc(code) + '</div></div>' +
    '<input readonly value="' + esc(link || '') + '" onfocus="this.select()" style="width:100%;padding:8px;border:1px solid var(--border-strong);border-radius:6px;box-sizing:border-box;margin-bottom:10px;">' +
    '<div style="text-align:right;"><button class="btn gray" id="scInvReset">重置邀请码</button> <button class="btn gray" id="scInvCopy">复制链接</button> <button class="btn" onclick="closeModal()">完成</button></div>');
  document.getElementById('scInvCopy').addEventListener('click', function(){ scCopy(link); });
  document.getElementById('scInvReset').addEventListener('click', function(){
    confirmModal('重置邀请码', '重置后旧邀请码立即失效（已加入的成员不受影响）。确认？', async function(){
      var r = await api('/api/todo/shared-cats/' + id + '/invite/reset', { method:'POST' });
      todoToast('邀请码已重置，旧码已失效');
      openCatInvite(id, r.code, null, false);
    });
  });
}
function scInvite(id) {
  openCatInvite(id, null, null, false).catch(function(e){ alertModal(e.message, {ok:false}); });
}
function scMembers(id) {
  api('/api/todo/shared-cats/' + id + '/members').then(function(d){
    var rows = d.members.map(function(m){
      var tag = m.role === 'owner'
        ? '<span class="todo-chip cat">创建者</span>'
        : '<span class="todo-chip" style="background:var(--surface-2);color:var(--muted);">成员</span>';
      var kick = (m.role !== 'owner')
        ? ' <button class="btn sm gray" onclick="scKick(' + id + ',' + m.user_id + ')">移出</button>' : '';
      return '<div style="padding:8px 0;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;">'
        + '<span>' + ICONS.user + esc(m.nickname) + ' ' + tag + '</span>' + kick + '</div>';
    }).join('');
    openModal('成员管理 · ' + d.name,
      rows + '<div style="text-align:right;margin-top:12px;"><button class="btn gray" onclick="closeModal()">关闭</button></div>');
  }).catch(function(e){ alertModal(e.message, {ok:false}); });
}
function scKick(catId, uid) {
  confirmModal('移出成员', '确定把该成员移出分类？移出后其将看不到该分类的待办（不影响已录入的数据）。', async function(){
    await api('/api/todo/shared-cats/' + catId + '/members/' + uid, { method:'DELETE' });
    await loadSharedCats();
    todoToast('已移出该成员');
    openSharedCatPanel();
  });
  return false;
}
function scLeave(id) {
  confirmModal('退出共享分类', '退出后你将不再看到该分类的待办与日报内容（可凭邀请码重新加入）。确认？', async function(){
    await api('/api/todo/shared-cats/' + id + '/leave', { method:'POST' });
    closeModal();
    await loadSharedCats(); await loadTodos(); await loadChart();
    todoToast('已退出共享分类');
    openSharedCatPanel();
  });
}
function scDissolve(id) {
  confirmModal('解散共享分类', '解散后分类下的任务保留为你的个人待办（摘掉共享标签），所有成员失去访问权。确认解散？', async function(){
    await api('/api/todo/shared-cats/' + id, { method:'DELETE' });
    closeModal();
    await loadSharedCats(); await loadTodos(); await loadChart();
    todoToast('已解散，任务保留为个人待办');
    openSharedCatPanel();
  });
}
// 删除个人文本分类(抽屉「📂 分类」段 ✕): 仅摘掉分类标签, 任务全部保留为未分类;
// 免密页(public/report/collab)未定义此函数, 抽屉自动不渲染删除按钮
function onTodoDeleteCat(name) {
  var n = 0;
  _rows.forEach(function(r){ if (r.parent_id == null && r.shared_cat_id == null && r.category === name) n++; });
  confirmModal('删除分类', '删除后分类「' + name + '」下的 ' + n + ' 个顶层任务将转为「未分类」，任务本身不会被删除。确认删除？', async function(){
    await api('/api/todo/categories?name=' + encodeURIComponent(name), { method: 'DELETE' });
    if (_todoCategory === name) _todoCategory = null;
    await loadTodos();
    if (_todoView !== 'default') applyTodoView(_todoGetRows, drawTree);
    todoToast('分类已删除，任务已转为未分类');
  });
}
// 重命名个人文本分类(抽屉「📂 分类」段 ✎): 弹窗输入新名, 该分类下任务批量改挂; 重名由后端拒绝
function onTodoRenameCat(name) {
  openModal('重命名分类',
    '<p class="muted" style="margin:0 0 8px;">输入新的分类名称，该分类下所有任务将同步改挂新名称。</p>' +
    '<input id="catRenameInput" value="' + esc(name) + '" placeholder="分类名称" style="width:100%;padding:8px;border:1px solid var(--border-strong);border-radius:6px;box-sizing:border-box;">' +
    '<div style="text-align:right;margin-top:14px;"><button class="btn gray" onclick="closeModal()">取消</button> <button class="btn" id="catRenameOk">保存</button></div>', null, true);
  var input = document.getElementById('catRenameInput');
  if (input) {
    input.focus(); input.select();
    input.addEventListener('keydown', function(e){ if (e.key === 'Enter') document.getElementById('catRenameOk').click(); });
  }
  bindClickBusy(document.getElementById('catRenameOk'), async function(){
    var newName = (input.value || '').trim();
    if (!newName) { alertModal('请填写分类名称', {ok:false}); return; }
    if (newName === name) { closeModal(); return; }
    await api('/api/todo/categories', { method: 'PUT', body: { old: name, name: newName } });
    closeModal();
    if (_todoCategory === name) _todoCategory = newName;
    await loadTodos();
    if (_todoView !== 'default') applyTodoView(_todoGetRows, drawTree);
    todoToast('分类已重命名');
  });
}
bindClickBusy(document.getElementById('tListBtn'), function(){ openSharedCatPanel(); return Promise.resolve(); });
// 右下角 FAB / 顶栏加号: 在锚点(优先可见 FAB, 否则顶栏钮)旁弹出气泡菜单
// 两个选项: 带日期的任务 / 无日期的备忘录; 点外部/Esc/滚动/再点一次关闭
var _addMenu = null;
function _onAddMenuDoc(e){
  if (_addMenu && !_addMenu.contains(e.target) && !(e.target.closest && e.target.closest('.m-fab,#tAdd,#tAddFs'))) closeAddMenu();
}
function _onAddMenuKey(e){ if (e.key === 'Escape') closeAddMenu(); }
function closeAddMenu() {
  if (!_addMenu) return;
  _addMenu.remove(); _addMenu = null;
  document.removeEventListener('click', _onAddMenuDoc, true);
  document.removeEventListener('keydown', _onAddMenuKey, true);
  window.removeEventListener('scroll', closeAddMenu, true);
  window.removeEventListener('resize', closeAddMenu);
}
function openAddChooser(ev) {
  // 与行右滑互斥：开菜单前收起右滑层
  todoSwipeCloseAll();
  if (_addMenu) { closeAddMenu(); return; }
  // FAB 是 layout 全局视觉代理(点击后程序触发本按钮), 手机上气泡应对准 FAB 本体;
  // PC/无 FAB 场景回退到真实按钮(顶栏加号), 菜单向下展开
  var anchor = ev && ev.currentTarget;
  var fab = document.querySelector('.m-fab');
  var fabVisible = fab && fab.getBoundingClientRect().width > 0 && !document.body.classList.contains('todo-detail');
  if (fabVisible) anchor = fab;
  if (!anchor) return;
  var r = anchor.getBoundingClientRect();
  var menu = document.createElement('div');
  menu.className = 'fab-menu';
  menu.innerHTML =
    '<button type="button" class="fab-menu__item" data-k="task">'
    +   '<span class="fab-menu__ic">' + ICONS.calendar + '</span>'
    +   '<span class="fab-menu__t">新建任务</span></button>'
    + '<button type="button" class="fab-menu__item" data-k="memo">'
    +   '<span class="fab-menu__ic" style="background:var(--surface-2);color:var(--muted-2);">' + ICONS.edit + '</span>'
    +   '<span class="fab-menu__t">新建备忘录</span></button>';
  document.body.appendChild(menu);
  // 右缘对齐锚点右侧, 但不贴出屏幕
  var right = Math.max(12, window.innerWidth - r.right);
  menu.style.right = right + 'px';
  // 下方空间不足(FAB 贴底)→ 出现在上方; 否则(顶栏钮)出现在下方
  var above = (window.innerHeight - r.bottom) < 100;
  if (above) menu.style.bottom = (window.innerHeight - r.top + 10) + 'px';
  else menu.style.top = (r.bottom + 10) + 'px';
  // 超窄屏防溢出左缘
  if (menu.getBoundingClientRect().left < 12) { menu.style.right = 'auto'; menu.style.left = '12px'; }
  menu.querySelectorAll('.fab-menu__item').forEach(function(b){
    b.addEventListener('click', function(){
      var memo = b.dataset.k === 'memo';
      closeAddMenu();
      openAddForm(null, memo ? '新建备忘录' : '新建任务', false, memo);
    });
  });
  _addMenu = menu;
  // 延后一帧再绑外部点击, 避免本次触发点击立即关闭菜单
  setTimeout(function(){ document.addEventListener('click', _onAddMenuDoc, true); }, 0);
  document.addEventListener('keydown', _onAddMenuKey, true);
  window.addEventListener('scroll', closeAddMenu, true);
  window.addEventListener('resize', closeAddMenu);
}
['tAdd', 'tAddFs'].forEach(function(id){
  var el = document.getElementById(id);
  if (el) el.addEventListener('click', openAddChooser);
});
// 「👁 显示」气泡菜单（与 + 新建菜单同机制）：按到期日分组 / 隐藏已完成 两个开关
var _displayMenu = null;
function _onDisplayMenuDoc(e){
  if (_displayMenu && !_displayMenu.contains(e.target) &&
      !(e.target.closest && e.target.closest('#displayOpts,#displayOptsFs'))) closeDisplayMenu();
}
function _onDisplayMenuKey(e){ if (e.key === 'Escape') closeDisplayMenu(); }
function closeDisplayMenu() {
  if (!_displayMenu) return;
  _displayMenu.remove(); _displayMenu = null;
  document.removeEventListener('click', _onDisplayMenuDoc, true);
  document.removeEventListener('keydown', _onDisplayMenuKey, true);
  window.removeEventListener('scroll', closeDisplayMenu, true);
  window.removeEventListener('resize', closeDisplayMenu);
}
function openDisplayChooser(ev) {
  todoSwipeCloseAll();
  if (_displayMenu) { closeDisplayMenu(); return; }
  var anchor = ev && ev.currentTarget;
  if (!anchor) return;
  var r = anchor.getBoundingClientRect();
  var hideOrig = document.getElementById('hideDone');
  var hideOn = !!(hideOrig && hideOrig.checked);
  var menu = document.createElement('div');
  menu.className = 'fab-menu';
  var SORT_SHORT = { default: '默认', due_asc: '早→晚', due_desc: '晚→早' };
  function mainHtml() {
    // 卡片进度预览/时间轴紧凑两项是手机窄屏专属：其新样式仅在 @media max-width:640px 显示，
    // PC 宽屏由 CSS 隐藏（见 layout.js），宽屏不展示这两个开关，避免「能勾选却看不到效果」。
    // 判据与 layout.js 媒体查询同源用 matchMedia；菜单每次打开重新生成本 HTML，宽度变化实时生效。
    var isNarrow = window.matchMedia && window.matchMedia('(max-width:640px)').matches;
    var mobileOnly = !isNarrow ? '' :
        '<button type="button" class="fab-menu__item" data-k="card-preview">'
      +   '<span class="fab-menu__ic" style="background:var(--surface-2);color:var(--muted-2);">' + ICONS.cards + '</span>'
      +   '<span class="fab-menu__t">卡片进度预览</span>'
      +   '<span class="fab-menu__mark">' + (_todoCardPreview ? '✓' : '') + '</span></button>'
      + '<button type="button" class="fab-menu__item" data-k="tl-compact">'
      +   '<span class="fab-menu__ic" style="background:var(--surface-2);color:var(--muted-2);">' + ICONS.target + '</span>'
      +   '<span class="fab-menu__t">时间轴紧凑模式</span>'
      +   '<span class="fab-menu__mark">' + (_todoTimelineCompact ? '✓' : '') + '</span></button>';
    return '<button type="button" class="fab-menu__item" data-k="group">'
      +   '<span class="fab-menu__ic">' + ICONS.calendar + '</span>'
      +   '<span class="fab-menu__t">按到期日分组</span>'
      +   '<span class="fab-menu__mark">' + (_todoGroupByDue ? '✓' : '') + '</span></button>'
      + '<button type="button" class="fab-menu__item" data-k="hide">'
      +   '<span class="fab-menu__ic" style="background:var(--surface-2);color:var(--muted-2);">' + ICONS.eye_off + '</span>'
      +   '<span class="fab-menu__t">隐藏已完成</span>'
      +   '<span class="fab-menu__mark">' + (hideOn ? '✓' : '') + '</span></button>'
      + '<button type="button" class="fab-menu__item" data-k="sort">'
      +   '<span class="fab-menu__ic" style="background:var(--surface-2);color:var(--muted-2);">' + ICONS.shuffle + '</span>'
      +   '<span class="fab-menu__t">排序方式</span>'
      +   '<span class="fab-menu__mark" style="font-size:12px;">' + SORT_SHORT[_todoSortMode] + '</span></button>'
      + '<button type="button" class="fab-menu__item" data-k="tl-full">'
      +   '<span class="fab-menu__ic" style="background:var(--surface-2);color:var(--muted-2);">' + ICONS.clock + '</span>'
      +   '<span class="fab-menu__t">时间轴补齐空日期</span>'
      +   '<span class="fab-menu__mark">' + (_todoTimelineFullAxis ? '✓' : '') + '</span></button>'
      + mobileOnly
      + '<button type="button" class="fab-menu__item" data-k="bg">'
      +   '<span class="fab-menu__ic" style="background:var(--surface-2);color:var(--muted-2);">' + ICONS.palette + '</span>'
      +   '<span class="fab-menu__t">切换背景</span></button>';
  }
  function sortHtml() {
    function row(m, label) {
      return '<button type="button" class="fab-menu__item" data-sort="' + m + '">'
        + '<span class="fab-menu__t">' + label + '</span>'
        + '<span class="fab-menu__mark">' + (_todoSortMode === m ? '✓' : '') + '</span></button>';
    }
    return '<button type="button" class="fab-menu__item" data-k="sort-back">'
      + '<span class="fab-menu__t" style="color:var(--muted);">← 返回</span></button>'
      + row('default', '手动排序（默认）')
      + row('due_asc', '到期日 早→晚（逾期在前）')
      + row('due_desc', '到期日 晚→早');
  }
  menu.innerHTML = mainHtml();
  document.body.appendChild(menu);
  // 定位与 + 新建菜单一致：右缘对齐，下方空间不足出上方，超窄屏防溢出
  menu.style.right = Math.max(12, window.innerWidth - r.right) + 'px';
  if ((window.innerHeight - r.bottom) < 100)
    menu.style.bottom = (window.innerHeight - r.top + 10) + 'px';
  else menu.style.top = (r.bottom + 10) + 'px';
  if (menu.getBoundingClientRect().left < 12) { menu.style.right = 'auto'; menu.style.left = '12px'; }
  // 先关菜单并让浏览器绘制一帧, 再跑全量 drawTree: 否则同步重建整棵树期间单线程锁住,
  // 菜单虽然移除但要等重绘结束才上屏, 体感就是"点了先卡一下"; 双 rAF 与键盘避让同写法
  // quickFn: 可选快路径(排序纯重排), 返回 true=已处理跳过全量 drawTree, false/抛错=回退全量。
  function redrawNextFrame(quickFn) {
    closeDisplayMenu();
    // 重绘合并: 连点排序/显隐时只保留一次待执行重绘(执行时读到的是最新 _todoSortMode),
    // 否则每次点击都排一个双 rAF 全量重建, 快速连点会在接下来多帧里接连重建造成"偶尔一卡"。
    // 已排队: 仍是快路径点击则保留既有(可能已被全量请求置 null); 本次需要全量(无 quickFn)必须降级为全量,
    // 否则排序快路径会把隐藏已完成/分组这类结构变化也吞掉只做重排
    if (window.__todoRedrawQueued) { if (!quickFn) window.__todoQuick = null; return; }
    window.__todoRedrawQueued = true;
    window.__todoQuick = quickFn || null;
    requestAnimationFrame(function(){ requestAnimationFrame(function(){
      window.__todoRedrawQueued = false;
      var qf = window.__todoQuick; window.__todoQuick = null;
      if (qf) { var handled = false; try { handled = qf(); } catch (e) { handled = false; } if (handled) return; }
      drawTree();
    }); });
  }
  function bindItems() {
    menu.querySelectorAll('.fab-menu__item').forEach(function(b){
      b.addEventListener('click', function(){
        if (b.dataset.sort != null) {
          _todoSortMode = b.dataset.sort;
          todoSaveSortMode(_todoSortMode);
          todoScheduleSaveViewOpts();
          redrawNextFrame(quickReorderCards); // 卡片主列表走纯重排快路径, 失败内部回退全量 drawTree
          return;
        }
        if (b.dataset.k === 'sort') { menu.innerHTML = sortHtml(); bindItems(); return; }
        if (b.dataset.k === 'sort-back') { menu.innerHTML = mainHtml(); bindItems(); return; }
        if (b.dataset.k === 'bg') { closeDisplayMenu(); bgOpen(); return; }
        if (b.dataset.k === 'tl-full') {
          _todoTimelineFullAxis = !_todoTimelineFullAxis;
          todoSaveTimelineFullAxis(_todoTimelineFullAxis);
        } else if (b.dataset.k === 'card-preview') {
          _todoCardPreview = !_todoCardPreview;
          todoSaveCardPreview(_todoCardPreview);
        } else if (b.dataset.k === 'tl-compact') {
          _todoTimelineCompact = !_todoTimelineCompact;
          todoSaveTimelineCompact(_todoTimelineCompact);
        } else if (b.dataset.k === 'group') {
          _todoGroupByDue = !_todoGroupByDue;
          todoSaveGroupByDue(_todoGroupByDue);
        } else if (b.dataset.k === 'hide' && hideOrig) {
          hideOrig.checked = !hideOrig.checked;
          _todoHideDone = hideOrig.checked;
          todoSaveHideDone(_todoHideDone);
          // 镜像全屏顶栏 checkbox（CORE 仅有 fs→orig 方向绑定，这里手动同步）
          var hideFs = document.getElementById('hideDoneFs');
          if (hideFs) hideFs.checked = hideOrig.checked;
        }
        todoScheduleSaveViewOpts();
        redrawNextFrame();
      });
    });
  }
  bindItems();
  _displayMenu = menu;
  setTimeout(function(){ document.addEventListener('click', _onDisplayMenuDoc, true); }, 0);
  document.addEventListener('keydown', _onDisplayMenuKey, true);
  window.addEventListener('scroll', closeDisplayMenu, true);
  window.addEventListener('resize', closeDisplayMenu);
}
['displayOpts', 'displayOptsFs'].forEach(function(id){
  var el = document.getElementById(id);
  if (el) el.addEventListener('click', openDisplayChooser);
});
// 视图三态循环: default → card → tree → default
bindClickBusy(document.getElementById('viewToggle'), function(){
  enterTodoFullscreen(_todoGetRows, drawTree);
  return Promise.resolve();
});
// 抽屉切换按钮 ☰
bindClickBusy(document.getElementById('drawerToggle'), function(){
  toggleTodoDrawer(_todoGetRows, drawTree);
  return Promise.resolve();
});
// 抽屉右上角 ✕
bindClickBusy(document.getElementById('drawerClose'), function(){
  _todoDrawerOpen = false;
  try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
  applyTodoView(_todoGetRows, drawTree);
  return Promise.resolve();
});
// 抽屉遮罩点击关闭(仅手机, CSS 控制显隐)
document.getElementById('todoDrawerMask').addEventListener('click', function(){
  _todoDrawerOpen = false;
  try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
  applyTodoView(_todoGetRows, drawTree);
});
// 视口【宽度】变化时刷新抽屉状态(用户拖窗跨越 640px 边界/旋转); 软键盘只变高度, 不重绘
window.addEventListener('resize', function(){ todoApplyViewOnResize(_todoGetRows, drawTree); });
// 隐藏已完成：首帧前按本机缓存校正 checkbox（HTML 写死 checked，缓存 '0' 时取消）
(function(){
  var _hd = document.getElementById('hideDone');
  if (!_hd) return;
  _hd.checked = _todoHideDone;
  var _hdfs = document.getElementById('hideDoneFs');
  if (_hdfs) _hdfs.checked = _todoHideDone;
})();
// 三个入口（全屏顶栏 #hideDoneFs、抽屉镜像均 dispatch 回本复选框）统一在此收口：缓存 + 入库 + 重绘
document.getElementById('hideDone').addEventListener('change', function(){
  _todoHideDone = this.checked;
  todoSaveHideDone(_todoHideDone);
  todoScheduleSaveViewOpts();
  drawTree();
});
// 筛选 tab：点击切换 active 并重绘
document.getElementById('todoFilter').addEventListener('click', function(e){
  var btn = e.target.closest('button[data-filter]');
  if (!btn) return;
  _filter = btn.getAttribute('data-filter');
  Array.prototype.forEach.call(this.querySelectorAll('button'), function(b){ b.classList.remove('active'); });
  btn.classList.add('active');
  // 未完成/已逾期/备忘录 按当前筛选后的可见顶层树重算
  renderPendingStats();
  // 已完成计数按 filter × range 双维度联动
  document.getElementById('stDone').textContent = todoDoneByFilter(_rows, _filter, todayStr(), _curRange);
  updateStatsHint(_filter, _curRange);
  // 图表下拉框联动: today→7d, 其它→month
  syncChartRangeToFilter(_filter);
  drawTree();
});

// 每日完成情况图（含子任务），默认当月
var _curRange = 'month';
async function loadChart() {
  try {
    var d = await api('/api/todo/chart?range=' + _curRange);
    drawTodoChart('todoChart', d.series);
  } catch(e){ /* 图表失败不阻断页面 */ }
}
bindTodoRange(function(r){
  _curRange = r;
  // range 变化: stDone 时间窗跟着变
  document.getElementById('stDone').textContent = todoDoneByFilter(_rows, _filter, todayStr(), _curRange);
  updateStatsHint(_filter, _curRange);
  loadChart();
});
bindTodoChartRefresh(loadChart);
// 任务分析弹窗（登录态，随 X-Data-As 数据源切换）
document.getElementById('todoAnalyzeBtn').addEventListener('click', function(){
  openTodoAnalysis(function(days){ return '/api/todo/analyze?days=' + days; });
});

// 推送配置（待办日报）
var tPushHourPick = null, tPushChannelPick = null;
async function loadPush() {
  // 两个请求互不依赖, 并行发出省一个往返(高 RTT 环境明显)
  var _rs = await Promise.all([api('/api/notify/channels'), api('/api/push/todo')]);
  var chs = _rs[0], d = _rs[1];
  var items = chs.channels.map(function(c){ return { value: c.id, label: c.name + ' [' + chTypeLabel(c.type) + ']' }; });
  tPushChannelPick = initListPick(document.getElementById('pushCh'), items, d.config.channel_ids || []);
  document.getElementById('pushFmt').value = d.config.format || 'text';
  tPushHourPick = initMultiPick(document.getElementById('pushHour'), 0, 23, d.config.hours || [9], function(n){ return n + '点'; });
  document.getElementById('pushEn').checked = !!d.config.enabled;
  setPushSummary(!!d.config.enabled);
}
bindClickBusy(document.getElementById('pushSave'), async function(){
  if (!requirePushChannels(tPushChannelPick)) return;
  await api('/api/push/todo', { method:'PUT', body:{
    channel_ids: tPushChannelPick ? tPushChannelPick.getValues() : [],
    format: document.getElementById('pushFmt').value,
    hours: tPushHourPick ? tPushHourPick.getString() : '9',
    enabled: document.getElementById('pushEn').checked
  }});
  setPushSummary(document.getElementById('pushEn').checked);
  alertModal('推送配置已保存');
});
bindClickBusy(document.getElementById('pushSend'), async function(){
  if (!requirePushChannels(tPushChannelPick)) return;
  setLoadingProgress(90);
  var r = await api('/api/push/todo/send', { method:'POST', loadingText: '正在发送待办日报…' });
  alertModal(r.message || '已推送');
});

(async function(){
  try {
    // 先解析深链: ?root=<id> 在首次渲染前就锁定详情视图, 避免先闪列表再进详情
    var _q = new URLSearchParams(location.search);
    var _deepRoot = _q.get('root');
    if (_deepRoot) { _todoDetailRootId = Number(_deepRoot); }
    // 首屏请求全部并行发出(互不依赖, DOM 元素均在静态 HTML 中), 等待总时长取最慢者而非累加
    var _catsReady = loadSharedCats();
    var _chartReady = loadChart();
    var _pushReady = loadPush();
    await loadTodos();
    await _catsReady; await _chartReady; await _pushReady;
    // 应用视图状态: localStorage 里可能已有 'card'/'tree', 首次进入直接全屏
    // （?root 已在加载前解析为 _todoDetailRootId, 首帧直接渲染详情, 不闪列表）
    applyTodoView(_todoGetRows, drawTree);
    // 全屏冷启动 loading(B 纸飞机环)收尾: 隐藏动画 + 列表错峰落位
    todoFsBootFinish();
    // 账号自定义视图循环（设置页配置）：profile 到达后校正，当前视图不在循环内则落首项（账号默认）
    try {
      var _viewPf = await api('/api/auth/profile');
      todoApplyViewCycle(_viewPf.profile.todo_view_list, _todoGetRows, drawTree, true);
      // 「显示」菜单设置：DB 有值即以 DB 为准校正本机缓存（有差异才重绘）；
      // DB 为 NULL（首次升级的老用户）则把本机现有缓存选择上云，不用全默认冲掉旧习惯
      if (_viewPf.profile.todo_view_opts) todoApplyViewOpts(_viewPf.profile.todo_view_opts, drawTree);
      else todoScheduleSaveViewOpts();
    } catch(_e){}
    // ?join=<code>: 邀请链接落地, 确认后加入共享分类(加入成功会刷新列表, 抽屉出现该分类)
    var _joinCode = _q.get('join');
    if (_joinCode) {
      history.replaceState(null, '', location.pathname);
      confirmModal('加入共享分类', '确认加入该共享分类？加入后，分类下待办会出现在你的待办页（左侧抽屉「共享分类」）与每日日报中。', async function(){
        try {
          var r = await api('/api/todo/shared-cats/join', { method:'POST', body:{ code: _joinCode } });
          await loadSharedCats();
          await loadTodos(); await loadChart();
          alertModal(r.message || '已加入');
        } catch(e) { alertModal(e.message, {ok:false}); }
      });
    }
    // 深链消费过参数后清地址, 避免刷新重复弹窗（_deepRoot 时连 root 一起清）
    if (_deepRoot || _q.get('add') || _q.get('addChild') || _q.get('edit') || _q.get('join')) history.replaceState(null, '', location.pathname);
    // 小组件「新增」入口: ?add=1 新建主任务(顶层, 不进详情)
    if (_q.get('add') === '1') {
      history.replaceState(null, '', location.pathname);
      openAddForm(null, '新建任务', false);
    }
    // ?addChild: 在详情画面上弹该主任务的添加子任务表单
    var _addChildId = _q.get('addChild');
    if (_addChildId) {
      history.replaceState(null, '', location.pathname);
      var _addParent = (_rows || []).filter(function(r){ return String(r.id) === String(_addChildId); })[0];
      openAddForm(Number(_addChildId), _addParent && _addParent.title ? '添加子任务 · ' + _addParent.title : '添加子任务', true);
    }
    // ?edit: 小组件点子任务深链, 与列表点击一致先弹任务详情(查看视图), 详情内「编辑」再进表单。
    // 必须从 todoBuildTree 树节点取(openTodoEdit 读 node.children/node._root,
    // 扁平 _rows 节点无 children 会抛 undefined.length)
    var _editId = _q.get('edit');
    if (_editId) {
      history.replaceState(null, '', location.pathname);
      var _node = (function(){
        var found = null;
        (function walk(list){
          list.forEach(function(n){
            if (found) return;
            if (String(n.id) === String(_editId)) { found = n; return; }
            walk(n.children || []);
          });
        })(todoBuildTree(_rows || []));
        return found;
      })();
      if (_node) openTodoDetail(_node, {
        today: todayStr(),
        editable: true,
        onEdit: function(n){ openTodoEdit(n); },
        // 与列表「查看详情」眼睛图标完全一致：弹层内可直接勾选完成
        onToggle: todoToggleDone,
        listAttachments: async function(id){
          var r = await api('/api/todo/' + id + '/attachments');
          return r.attachments || [];
        }
      });
    }
  }
  catch(e){
    // 登录失效跳登录; 其余(网络错误等)交给全屏失败态, 可「重新加载」整页重试
    if (String(e.message).indexOf('登录')>=0) navTo('/login');
    else todoFsBootFail(function(){ location.reload(); }, e.message || '清单没加载出来');
  }
})();

// 顶栏「一句话回车快录」：默认今日到期，标题中的日期词会实时识别为截止日期
(function bindTodoQuickAdd() {
  var inp = document.getElementById('todoQuickInput');
  var btn = document.getElementById('todoQuickBtn');
  if (!inp || !btn) return;
  todoPrepareTitleEditor(inp, { singleLine: true });
  var dueDate = todayStr();
  var dueChip = document.getElementById('todoQuickDue');
  function syncDueChip() {
    if (!dueChip) return;
    var isToday = dueDate === todayStr();
    dueChip.hidden = !dueDate || isToday;
    if (dueDate && !isToday) dueChip.textContent = '截止 ' + tfDateShort(dueDate);
  }
  todoBindNaturalDue(inp, function(d) { dueDate = d; syncDueChip(); });
  syncDueChip();
  async function submitQuick() {
    var title = todoEditorSaveTitle(inp);
    if (!title) { inp.focus(); return; }
    var submittedDue = dueDate;
    btn.disabled = true;
    try {
      await api('/api/todo', { method: 'POST', body: { title: title, due_date: submittedDue }, silent: true });
      inp.value = '';
      dueDate = todayStr();
      syncDueChip();
      await loadTodos();
      await loadChart();
      todoToast(!submittedDue ? '已添加无截止日期待办' : (submittedDue === todayStr() ? '已添加今日待办' : '已添加，截止 ' + tfDateShort(submittedDue)));
    } catch (err) {
      alertModal(err.message || '添加失败', { ok: false });
    } finally {
      btn.disabled = false;
    }
  }
  btn.addEventListener('click', submitQuick);
  inp.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submitQuick(); }
  });
})();

// ===== 待办全屏背景：底部弹层 + 实时预览卡片，保存后仅待办全屏生效 =====
var bgSaved = null;
var bgTemp = '';
async function bgEnsureSaved() {
  if (bgSaved === null) {
    try {
      var pf = await api('/api/auth/profile');
      bgSaved = pf.profile.todo_bg_theme || '';
    } catch(e) { bgSaved = ''; }
  }
  return bgSaved;
}
function bgCatOf(v){ return v === '' ? 'none' : (v.indexOf('solid-') === 0 ? 'solid' : 'grad'); }
function bgSyncSheet() {
  // 临时改 data-bg：全屏背景与预览样图靠 CSS 属性选择器实时跟随
  document.documentElement.dataset.bg = bgTemp;
  var cat = bgCatOf(bgTemp);
  document.querySelectorAll('.bg-cattab').forEach(function(t){
    t.classList.toggle('on', t.dataset.cat === cat);
  });
  document.querySelectorAll('.bg-swgroup').forEach(function(g){
    g.classList.toggle('show', g.dataset.cat === cat);
    g.querySelectorAll('.bg-sw').forEach(function(s){
      s.classList.toggle('on', (s.dataset.bg || '') === bgTemp);
    });
  });
}
async function bgOpen() {
  bgTemp = await bgEnsureSaved();
  document.getElementById('bgSheetMask').classList.add('on');
  bgSyncSheet();
}
function bgClose(revert) {
  document.getElementById('bgSheetMask').classList.remove('on');
  // 取消时恢复已保存背景；保存成功后 data-bg 已是目标值，无需回退
  if (revert) document.documentElement.dataset.bg = bgSaved || '';
}
/* 分类 tab：仅切换显示哪个色块组（不改 bgTemp） */
document.getElementById('bgCatTabs').addEventListener('click', function(e){
  var t = e.target.closest('.bg-cattab');
  if (!t) return;
  document.querySelectorAll('.bg-cattab').forEach(function(x){ x.classList.toggle('on', x === t); });
  document.querySelectorAll('.bg-swgroup').forEach(function(g){
    g.classList.toggle('show', g.dataset.cat === t.dataset.cat);
  });
});
/* 色块：设定临时背景并实时预览 */
document.querySelectorAll('.bg-swgroup').forEach(function(g){
  g.addEventListener('click', function(e){
    var s = e.target.closest('.bg-sw');
    if (s) { bgTemp = s.dataset.bg || ''; bgSyncSheet(); }
  });
  bindSwDrag(g);
});
/* PC 鼠标按住色块组左右拖拽滚动；触屏走原生 overflow 滚动 */
function bindSwDrag(box){
  var down=false, startX=0, startL=0, moved=false;
  box.addEventListener('mousedown', function(e){
    down=true; moved=false; startX=e.pageX; startL=box.scrollLeft;
  });
  box.addEventListener('mousemove', function(e){
    if(!down) return;
    var dx=e.pageX-startX;
    if(!moved && Math.abs(dx)>4){ moved=true; box.classList.add('dragging'); }
    if(moved){ box.scrollLeft=startL-dx; e.preventDefault(); }
  });
  window.addEventListener('mouseup', function(){
    if(!down) return; down=false; box.classList.remove('dragging');
  });
  /* 拖拽结束那一下 click 拦截，避免松手时误选中色块 */
  box.addEventListener('click', function(e){
    if(moved){ e.stopPropagation(); e.preventDefault(); moved=false; }
  }, true);
}
document.getElementById('bgCancel').addEventListener('click', function(){ bgClose(true); });
document.getElementById('bgSheetMask').addEventListener('click', function(e){
  // 仅点击遮罩本身关闭，点面板不关闭
  if (e.target === this) bgClose(true);
});
document.getElementById('bgSave').addEventListener('click', async function(){
  try {
    await api('/api/auth/bg', { method:'PUT', body:{ bg: bgTemp } });
    bgSaved = bgTemp;
    bgClose(false);
    showToast('背景已应用', true);
  } catch(err){ showToast(err.message, false); }
});
`;

// ============ 待办免密协作公开页 ============
const PUBLIC_TODO_JS = `
bindModal();
bindQuickLogin('todo');
// 应用链接主人的视图循环偏好(服务端注入 #todoOwnerPrefs): 与登录态同口径校正当前视图,
// 不传 getRowsFn 仅设状态不重绘, 首绘交给 loadPublic 首次 applyTodoView; 失败静默走系统默认循环
try {
  var _ownerPrefsEl = document.getElementById('todoOwnerPrefs');
  if (_ownerPrefsEl) todoApplyViewCycle(JSON.parse(_ownerPrefsEl.textContent).todo_view_list, null, null, true);
} catch(_e) {}
// 免密协作页锁定全屏: 页面无退出入口, ESC 处理器按此标记放行; 访问者本机残留 default 态时强制进循环首项
window.__todoFsLocked = true;
if (_todoView === 'default') {
  _todoView = _todoViewCycle[0] || 'card';
  try { localStorage.setItem('todoView', _todoView); } catch(e){}
}
// 免密页无目录入口: 强制抽屉关闭(PC 宽屏默认开, 且登录态可能把 todoDrawer 记忆为 1)
_todoDrawerOpen = false;
try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
var _token = location.pathname.split('/').filter(Boolean).pop();
var _rows = [], _rootId = null, _today = '';
var _curRange = 'month';

// 单清单协作页编辑任务（仅编辑已有任务挂 md 编辑器；附件走清单 share_token）
function openPublicEdit(node) {
  var isChild = node.id !== _rootId;
  // 逐级门控: 子任务看【直接父】; 协作页不允许切换任何开关(root 锁定, 子任务表单不输出勾选框)
  var _byId = {}; _rows.forEach(function(r){ _byId[r.id] = r; });
  var fopts = isChild
    // 协作页子任务同样不允许切换开关(lockChildDue), 但容器状态按现值 forceChildDue 呈现
    ? { childDueMode: !!(node._parent && node._parent.child_due),
        inheritDue: todoEffDueRow(node, _byId) || '', lockChildDue: true, forceChildDue: !!node.child_due }
    : { lockChildDue: true, forceChildDue: !!node.child_due };
  openModal('编辑任务', todoFormHtml(node, false, isChild, fopts) +
    '<div style="margin-top:12px;"><button class="btn" id="tfSave">保存</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  todoFillCategoryOptions(_rows, node.category || '');
  (async function(){
    var noteEl = document.getElementById('tfNote'); if (!noteEl) return;
    var lim = await api('/api/public/attach-max-mb').catch(function(){ return { max_mb: 5 }; });
    mountMarkdownEditor(noteEl, {
      maxMb: lim.max_mb || 5,
      upload: async function(file) {
        var fd = new FormData();
        fd.append('todo_id', node.id);
        fd.append('file', file);
        fd.append('ref', 'todo_note');
        var res = await fetch('/api/public/todo-att/' + _token, { method: 'POST', body: fd });
        var d = await res.json().catch(function(){ return {}; });
        if (!res.ok || !d.success) throw new Error(d.message || '上传失败');
        return d.attachment;
      }
    });
  })();
  bindClickBusy(document.getElementById('tfSave'), async function(){
    var body = todoFormRead();
    if (!body.title) { alertModal('请填写标题', {ok:false}); return; }
    await api('/api/public/todo/' + _token + '/' + node.id, { method:'PUT', body: body });
    if (!todoAlarmSaveForm(node.id)) return;
    closeModal(); await loadPublic();
  });
}
async function loadPublic() {
  var msg = document.getElementById('msg');
  try {
    var d = await api('/api/public/todo/' + _token);
    _rows = d.todos || [];
    _rootId = d.root.id;
    _today = d.today || '';
    document.getElementById('rootTitle').textContent = d.root.title;
    document.getElementById('ownerLine').textContent = d.owner_name ? ('来自 ' + d.owner_name + ' 的共享清单') : '';
    document.getElementById('content').style.display = 'block';
    var trees = visibleTrees();
    renderStats(trees);
    drawTree(trees);
    todoAlarmReconcile(_rows, false);
    loadChart();
    // 应用视图状态(抽屉/全屏/按钮文案); onDrawTree 仅重绘可见树, 不重新 loadPublic(避免死循环)
    // 这个 fn 也会被 viewSwitchBtn/exitFullscreen 等按钮的幂等绑定捕获, 必须能触发实际重绘
    applyTodoView(_todoGetRows, function(){ drawTree(visibleTrees()); });
    todoFsBootFinish();
  } catch(e) {
    // 首屏失败→全屏失败态(可重试); 已有数据后的刷新失败沿用顶部 msg, 不打断列表
    if (_fsBootFinished) showMsg(msg, e.message || '链接无效', false);
    else todoFsBootFail(loadPublic, e.message || '清单没加载出来');
  }
}
// 可见树：免密协作页只覆盖一棵指定子树(被分享的顶层任务本身), 无论其 due_date
// 直接返回 todoBuildTree(_rows) 即可, 不做日期过滤(否则备忘录/未来任务会被误藏)
function visibleTrees() {
  return todoBuildTree(_rows);
}
// 统计（口径同日报 statsOfReport）：基于可见树，叶子有效日期=自身 due_date 优先否则继承祖先
// 已完成一栏改为"当月完成"(免密单链接页无 filter, 默认按月)
function renderStats(trees) {
  var pending = 0, overdue = 0;
  function walk(node, inheritedDue){
    // 完成节点代表该分支已结束，后代状态保留但不计入未完成/逾期
    if (node.done) return;
    var own = node.due_date || inheritedDue;
    if (node.children.length > 0) {
      // 有子任务：父不计入，仅递归统计子任务（叶子口径，与后端 countStats 一致）
      node.children.forEach(function(c){ walk(c, own); });
      return;
    }
    if (node.child_due) return; // child_due 新模式空容器(此页即被分享的根任务本身)是分组壳, 不计待办
    if (!node.done) {
      pending++;
      if (own && _today && own < _today) overdue++;
    }
  }
  trees.forEach(function(root){ walk(root, root.due_date); });
  document.getElementById('stPending').textContent = pending;
  document.getElementById('stOverdue').textContent = overdue;
  document.getElementById('stDone').textContent = todoDoneByFilter(_rows, 'all', _today, _curRange);
  // 单链接页无 filter tab, 固定 all 语义(未完成/已逾期为可见子树, 已完成按 _curRange 时间窗)
  updateStatsHint('all', _curRange);
}
async function loadChart() {
  try { var c = await api('/api/public/todo-chart/' + _token + '?range=' + _curRange); drawTodoChart('todoChart', c.series); }
  catch(e){ /* 图表失败不阻断 */ }
}
// 为 applyTodoView 提供 rows(用可见的扁平原始数据构造抽屉计数)
function _todoGetRows() { return _rows; }
function drawTree(trees) {
  var container = document.getElementById('todoTree');
  var crumb = document.getElementById('todoCrumb');
  // 若已切到 tree/card 全屏, 用扁平 rows 按分类过滤后重建树; 默认页面沿用传入的 visibleTrees
  // 免密协作页范围本就限定在该子树, 不再叠加日期过滤(与 visibleTrees 一致)
  var effectiveTrees = trees;
  if (_todoView !== 'default' && _todoCategory != null && _todoCategory !== '__all__') {
    effectiveTrees = todoPruneByCategory(todoBuildTree(todoRowsByCategory(_rows)));
  }
  // 免密单链接页只覆盖一个顶层子树, 时间筛选无意义; 仅支持"隐藏已完成"
  // 免密页无"隐藏已完成"开关: 恒隐藏, 防止分享后他人看到已完成任务
  var hideDone = true;
  todoRenderView(container, effectiveTrees, {
    view: _todoView === 'default' ? 'card' : _todoView,
    detailRootId: _todoDetailRootId,
    crumbEl: crumb,
    today: _today, hideDone: hideDone,
    onExitDetail: function(){ todoExitDetailCloseAddForm(); _todoDetailRootId = null; drawTree(visibleTrees()); },
    onEnter: function(node){ todoEnterDetail(node, function(){ drawTree(visibleTrees()); }); },
    onDetail: function(node){
      openTodoDetail(node, {
        today: _today,
        editable: true,
        onEdit: function(n){ openPublicEdit(n); },
        listAttachments: async function(id){
          var r = await api('/api/public/todo-att/' + _token + '?todo_id=' + id);
          return r.attachments || [];
        }
      });
    },
    onToggle: async function(node, done){
      if (!(await todoConfirmDoneIfPending(node, done))) return;
      try {
        var r0 = await api('/api/public/todo/' + _token + '/' + node.id + '/done', { method:'PUT', body:{ done: done }, silent:true });
        await loadPublic();
        if (done) {
          if (r0.duplicated) { todoAlreadyDoneToast(); }
          else {
            // 庆祝口径与可见列表一致：完成父任务后整枝不再计入
            var cc = todoCelebrationCount(visibleTrees());
            todoCelebrate(cc.remaining, cc.total);
          }
        }
      }
      catch(e){ alertModal(e.message, {ok:false}); }
    },
    onEdit: openPublicEdit,
    onAddChildSubmit: async function(node, payload){
      await api('/api/public/todo/' + _token, { method:'POST', body: payload });
      await loadPublic();
    },
    onReorder: async function(parentId, ids){
      try { await api('/api/public/todo/' + _token + '/reorder', { method:'PUT', body:{ parent_id: parentId, ids: ids } }); await loadPublic(); }
      catch(e){ alertModal(e.message, {ok:false}); await loadPublic(); }
    }
  });
}
function openAddForm(parentId, title) {
  // 单清单页恒为子任务: 按【直接父】(缺省挂根任务) child_due 决定日期/重复控件(新建即为叶子)
  var _pid = parentId != null ? parentId : _rootId;
  var pRow = _rows.filter(function(r){ return r.id === _pid; })[0];
  var _byId = {}; _rows.forEach(function(r){ _byId[r.id] = r; });
  var fopts = { childDueMode: !!(pRow && pRow.child_due),
    inheritDue: pRow ? (todoEffDueRow(pRow, _byId) || '') : '' };
  openModal(title, todoFormHtml({}, true, true, fopts), null, true);
  var pref = (_todoCategory && _todoCategory !== '__none__' && _todoCategory !== '__all__') ? _todoCategory : '';
  todoFillCategoryOptions(_rows, pref);
  bindClickBusy(document.getElementById('tfCreate'), async function(){
    var body = todoFormRead();
    if (!body.title) { alertModal('请填写标题', {ok:false}); return; }
    if (parentId != null) body.parent_id = parentId;
    var d = await api('/api/public/todo/' + _token, { method:'POST', body: body });
    todoAlarmSaveForm(d.id);
    closeModal(); await loadPublic();
  });
}
bindClickBusy(document.getElementById('tAddRoot'), function(){ openAddForm(_rootId, '添加任务'); return Promise.resolve(); });
bindClickBusy(document.getElementById('tAddFs'), function(){ openAddForm(_rootId, '添加任务'); return Promise.resolve(); });
// 视图三态循环
bindClickBusy(document.getElementById('viewToggle'), function(){
  enterTodoFullscreen(_todoGetRows, function(){ loadPublic(); });
  return Promise.resolve();
});
// 抽屉切换
bindClickBusy(document.getElementById('drawerToggle'), function(){
  toggleTodoDrawer(_todoGetRows, function(){ loadPublic(); });
  return Promise.resolve();
});
bindClickBusy(document.getElementById('drawerClose'), function(){
  _todoDrawerOpen = false;
  try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
  applyTodoView(_todoGetRows, function(){ loadPublic(); });
  return Promise.resolve();
});
document.getElementById('todoDrawerMask').addEventListener('click', function(){
  _todoDrawerOpen = false;
  try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
  applyTodoView(_todoGetRows, function(){ loadPublic(); });
});
window.addEventListener('resize', function(){ todoApplyViewOnResize(_todoGetRows, function(){ loadPublic(); }); });
bindTodoChartRefresh(loadChart);
// hideDone 复选框: 变化时仅重绘可见树, 不重拉数据
var _hb = document.getElementById('hideDone');
if (_hb) _hb.addEventListener('change', function(){ drawTree(visibleTrees()); });
loadPublic();
`;

// ============ 待办免密报告查看页（只读） ============
const TODO_REPORT_JS = `
bindModal();
bindQuickLogin('todo-report');
// 应用链接主人的视图循环偏好(服务端注入 #todoOwnerPrefs): 与登录态同口径校正当前视图,
// 不传 getRowsFn 仅设状态不重绘, 首绘交给报告数据加载后的首次 applyTodoView; 失败静默走系统默认循环
try {
  var _ownerPrefsEl = document.getElementById('todoOwnerPrefs');
  if (_ownerPrefsEl) todoApplyViewCycle(JSON.parse(_ownerPrefsEl.textContent).todo_view_list, null, null, true);
} catch(_e) {}
// 免密页无目录入口: 强制抽屉关闭(PC 宽屏默认开, 且登录态可能把 todoDrawer 记忆为 1)
_todoDrawerOpen = false;
try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
var _token = location.pathname.split('/').filter(Boolean).pop();
var _curRange = 'month';
var _rows = [], _trees = [], _today = '';
var _filter = 'cur'; // all | cur | today | overdue | future | memo | done ; 默认今日+逾期
function _todoGetRows() { return _rows; }
async function loadChart() {
  try { var c = await api('/api/public/todo-chart/' + _token + '?range=' + _curRange); drawTodoChart('todoChart', c.series); }
  catch(e){ /* 图表失败不阻断 */ }
}
// 任务分析弹窗（免密报告页，report_token 用户级口径）
(function(){
  var btn = document.getElementById('todoAnalyzeBtn');
  if (btn) btn.addEventListener('click', function(){
    openTodoAnalysis(function(days){ return '/api/public/todo-analyze/' + _token + '?days=' + days; });
  });
})();
// 按当前 _filter 过滤后的可见顶层树重算 未完成/已逾期 两项统计(此页无 memo 卡片)
function renderPendingStats() {
  // 与 drawTree/登录态同函数: 顶层 cur 过滤 + 树内叶子剪枝, 否则未来叶子会被多算
  var trees = todoFilterTrees(_trees, _today);
  var s = todoStatsByVisible(trees, _today);
  document.getElementById('stPending').textContent = s.pending;
  document.getElementById('stOverdue').textContent = s.overdue;
  // Hero 副标（报告页固定 cur 口径，只有今天/逾期两类，0 也常显以便与大数字对账）
  var hintEl = document.getElementById('todoTodayHint');
  var storyEl = document.getElementById('todoStory');
  if (storyEl) {
    if (s.pending === 0) {
      storyEl.innerHTML = '今天的事情<em>全部搞定</em>啦，可以安心休息';
    } else if (s.overdue > 0) {
      storyEl.innerHTML = '还有 <em>' + s.pending + '</em> 件事没完成，<span class="od">优先处理 ' + s.overdue + ' 件逾期</span>';
    } else {
      storyEl.innerHTML = '还有 <em>' + s.pending + '</em> 件事没完成，按自己的节奏来';
    }
  }
  if (hintEl) {
    if (s.pending > 0) {
      hintEl.innerHTML =
        '<span class="todo-hero__seg todo-hero__seg--today">今天到期 ' + s.today + ' 项</span>' +
        '<i class="todo-hero__dot">·</i>' +
        '<em>' + s.overdue + ' 项已逾期</em>';
    } else {
      hintEl.innerHTML = '<span>今天没有到期任务</span>';
    }
  }
  var rootEl = document.getElementById('todoRootCount');
  if (rootEl) rootEl.textContent = trees.length;
}
function drawTree() {
  // 时间筛选 tab: 与登录态 TODO_JS 逻辑一致(顶层显示日期 todoRootDue 口径; done tab 收纳含已完成子任务的容器)
  var trees = todoFilterTrees(_trees, _today);
  // 全屏态下按抽屉选中的分类过滤扁平 rows 重新建树
  if (_todoView !== 'default' && _todoCategory != null && _todoCategory !== '__all__') {
    var byCat = todoPruneByCategory(todoBuildTree(todoRowsByCategory(_rows)));
    // 分类过滤后再按当前 filter 过滤一次(保持两者协同)
    trees = todoFilterTrees(byCat, _today);
  }
  // 已完成 tab 下强制显示完成项, 否则遵从复选框
  // 免密页无"隐藏已完成"开关: 恒隐藏, 防止分享后他人看到已完成任务(恒 cur 无 done tab)
  var hideDone = true;
  todoRenderView(document.getElementById('todoTree'), trees, {
    view: _todoView === 'default' ? 'card' : _todoView,
    detailRootId: _todoDetailRootId,
    crumbEl: document.getElementById('todoCrumb'),
    today: _today, hideDone: hideDone, filter: _filter,
    onExitDetail: function(){ todoExitDetailCloseAddForm(); _todoDetailRootId = null; drawTree(); },
    onEnter: function(node){ todoEnterDetail(node, drawTree); },
    onDetail: function(node){
      openTodoDetail(node, {
        today: _today,
        editable: true,
        onEdit: function(n){ openReportEdit(n); },
        listAttachments: async function(id){
          var r = await api('/api/public/todo-att/' + _token + '?todo_id=' + id);
          return r.attachments || [];
        }
      });
    },
    // 顶层重复任务勾选前弹窗选下一日期(与 TODO_COLLAB_JS 同口径)
    onToggleRecur: function(node){
      var dueDate = node.due_date || _today;
      var defaultNext = shiftDateLocal(dueDate, node.recurrence, false, _today, node.recur_interval, node.recur_nth, node.recur_weekday);
      var jumpNext = shiftDateLocal(dueDate, node.recurrence, true, _today, node.recur_interval, node.recur_nth, node.recur_weekday);
      var sameDate = defaultNext === jumpNext;
      var html =
        '<p style="margin:6px 0;">' + ic('edit') + esc(node.title) + '（' + todoRecurLabel(node.recurrence, node.recur_interval, node.recur_nth, node.recur_weekday) + '）</p>' +
        '<p class="muted" style="margin:4px 0 14px;">本次截止：' + esc(todoDateLabel(dueDate, _today)) + ' <span style="color:var(--faint);">(' + dueDate + ')</span></p>' +
        '<p style="margin:6px 0;">完成后自动生成下一条任务，日期：</p>' +
        '<label style="display:block;padding:8px 4px;"><input type="radio" name="rjump" value="0" checked style="width:auto;margin-right:8px;"> ' + todoDateLabel(defaultNext, _today) + ' <span style="color:var(--faint);font-size:12px;">(' + defaultNext + ')</span>（下一周期，默认）</label>' +
        (sameDate ? '' :
          '<label style="display:block;padding:8px 4px;"><input type="radio" name="rjump" value="1" style="width:auto;margin-right:8px;"> ' + todoDateLabel(jumpNext, _today) + ' <span style="color:var(--faint);font-size:12px;">(' + jumpNext + ')</span>（跳到当前周期）</label>') +
        '<div style="text-align:right;margin-top:14px;"><button type="button" class="btn gray" onclick="closeModal()">取消</button> <button type="button" class="btn" id="rrConfirm">完成并生成</button></div>';
      openModal('完成重复任务', html, null, false, ICONS.check_circle);
      bindClickBusy(document.getElementById('rrConfirm'), async function(){
        var jr = document.querySelector('input[name="rjump"]:checked');
        var jumpToCurrent = !!(jr && jr.value === '1');
        var r0 = await api('/api/public/todo-all/' + _token + '/' + node.id + '/done', { method:'PUT', body:{ done: true, jumpToCurrent: jumpToCurrent } });
        closeModal();
        await reloadReport();
        if (r0.duplicated) todoAlreadyDoneToast();
      });
    },
    onToggle: async function(node, done){
      if (!(await todoConfirmDoneIfPending(node, done))) return;
      try {
        var r0 = await api('/api/public/todo-all/' + _token + '/' + node.id + '/done', { method:'PUT', body:{ done: done }, silent:true });
        await reloadReport();
        if (done) {
          if (r0.duplicated) { todoAlreadyDoneToast(); }
          else {
            // 庆祝口径与当前任务树一致：完成父任务后整枝不再计入
            var cc = todoCelebrationCount(_trees, true);
            todoCelebrate(cc.remaining, cc.total);
          }
        }
      }
      catch(e){ alertModal(e.message, {ok:false}); }
    },
    onEdit: function(node){ openReportEdit(node); },
    onAddChildSubmit: async function(node, payload){
      await api('/api/public/todo-all/' + _token, { method:'POST', body: payload });
      await reloadReport();
    },
    onReorder: async function(parentId, ids){
      try { await api('/api/public/todo-all/' + _token + '/reorder', { method:'PUT', body:{ parent_id: parentId, ids: ids } }); await reloadReport(); }
      catch(e){ alertModal(e.message, {ok:false}); await reloadReport(); }
    }
  });
}
// 编辑任务弹窗(报告页 /tr/, 走 todo-all API); opts.onEdit 与组件 ?edit 深链共用
function openReportEdit(node) {
  var isChild = node.parent_id != null;
  // 报告页(所有者本人): 逐级门控, 子任务按【直接父】child_due 决定能否自设日期/切开关
  var _byId = {}; _rows.forEach(function(r){ _byId[r.id] = r; });
  var fopts = isChild
    ? { childDueMode: !!(node._parent && node._parent.child_due),
        inheritDue: todoEffDueRow(node, _byId) || '' }
    : {};
  var _rootTitle = isChild && node._root ? node._root.title : '';
  openModal(isChild ? (_rootTitle ? '编辑子任务 · ' + _rootTitle : '编辑子任务') : '编辑任务',
    todoFormHtml(node, false, isChild, fopts) +
    '<div style="margin-top:12px;"><button class="btn" id="tfSave">保存</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  todoFillCategoryOptions(_rows, node.category || '');
  (async function(){
    var noteEl = document.getElementById('tfNote'); if (!noteEl) return;
    var lim = await api('/api/public/attach-max-mb').catch(function(){ return { max_mb: 5 }; });
    mountMarkdownEditor(noteEl, {
      maxMb: lim.max_mb || 5,
      upload: async function(file) {
        var fd = new FormData();
        fd.append('todo_id', node.id);
        fd.append('file', file);
        fd.append('ref', 'todo_note');
        var res = await fetch('/api/public/todo-att/' + _token, { method: 'POST', body: fd });
        var d = await res.json().catch(function(){ return {}; });
        if (!res.ok || !d.success) throw new Error(d.message || '上传失败');
        return d.attachment;
      }
    });
  })();
  bindClickBusy(document.getElementById('tfSave'), async function(){
    var body = todoFormRead();
    if (!body.title) { alertModal('请填写标题', {ok:false}); return; }
    await api('/api/public/todo-all/' + _token + '/' + node.id, { method:'PUT', body: body });
    if (!todoAlarmSaveForm(node.id)) return;
    closeModal(); await reloadReport();
  });
}
// 新建任务/子任务弹窗: parentId=null → 顶层主任务(可设日期/重复/独立截止模式); 传 id → 子任务
// 与 TODO_COLLAB_JS 同口径, 走 report_token 的 /api/public/todo-all/:token API
function openAddForm(parentId, title, isChild) {
  // 子任务: 按【直接父】的 child_due 决定表单(直接父勾选即可自设日期/重复);
  // 直接父未勾选时为锁定跟随态, 只读展示将继承的有效日期
  var fopts = {};
  if (parentId != null) {
    var pRow = _rows.filter(function(r){ return r.id === parentId; })[0];
    if (pRow) {
      var _byId = {}; _rows.forEach(function(r){ _byId[r.id] = r; });
      fopts = { childDueMode: !!pRow.child_due, inheritDue: todoEffDueRow(pRow, _byId) || '' };
    }
  }
  openModal(title, todoFormHtml({}, true, !!isChild, fopts), null, true);
  var pref = (_todoCategory && _todoCategory !== '__none__' && _todoCategory !== '__all__') ? _todoCategory : '';
  todoFillCategoryOptions(_rows, pref);
  bindClickBusy(document.getElementById('tfCreate'), async function(){
    var body = todoFormRead();
    if (!body.title) { alertModal('请填写标题', {ok:false}); return; }
    if (parentId != null) body.parent_id = parentId;
    var d = await api('/api/public/todo-all/' + _token, { method:'POST', body: body });
    todoAlarmSaveForm(d.id);
    closeModal(); await reloadReport();
  });
}
// 刷新数据并重绘: 勾选后调用, 重新拉 report + 重算 stats + 重画树
async function reloadReport() {
  var d = await api('/api/public/todo-report/' + _token);
  _rows = d.todos || [];
  _trees = todoBuildTree(_rows);
  _today = d.today || '';
  renderPendingStats();
  document.getElementById('stDone').textContent = todoDoneByFilter(_rows, _filter, _today, _curRange);
  updateStatsHint(_filter, _curRange);
  drawTree();
  todoAlarmReconcile(_rows, true);
  loadChart();
}
(async function(){
  try {
    // 先解析深链: ?root=<id> 在首帧渲染前就锁定详情视图, 避免先闪列表再进详情
    var _rq = new URLSearchParams(location.search);
    var _deepRoot = _rq.get('root');
    if (_deepRoot) _todoDetailRootId = Number(_deepRoot);
    var d = await api('/api/public/todo-report/' + _token);
    document.getElementById('content').style.display = 'block';
    _rows = d.todos || [];
    _trees = todoBuildTree(_rows);
    _today = d.today || '';
    // 未完成/已逾期: 按当前 _filter 过滤后的可见顶层树重算
    renderPendingStats();
    // 已完成一栏: 按 _filter × _curRange 双维度联动
    document.getElementById('stDone').textContent = todoDoneByFilter(_rows, _filter, _today, _curRange);
    updateStatsHint(_filter, _curRange);
    // 视图三态循环
    bindClickBusy(document.getElementById('viewToggle'), function(){
      enterTodoFullscreen(_todoGetRows, drawTree);
      return Promise.resolve();
    });
    // 新建主任务: 常规态 / 全屏态两处入口共用 openAddForm(null,...)
    bindClickBusy(document.getElementById('tAddRoot'), function(){ openAddForm(null, '新建任务', false); return Promise.resolve(); });
    bindClickBusy(document.getElementById('tAddFs'), function(){ openAddForm(null, '新建任务', false); return Promise.resolve(); });
    // 抽屉切换
    bindClickBusy(document.getElementById('drawerToggle'), function(){
      toggleTodoDrawer(_todoGetRows, drawTree);
      return Promise.resolve();
    });
    bindClickBusy(document.getElementById('drawerClose'), function(){
      _todoDrawerOpen = false;
      try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
      applyTodoView(_todoGetRows, drawTree);
      return Promise.resolve();
    });
    document.getElementById('todoDrawerMask').addEventListener('click', function(){
      _todoDrawerOpen = false;
      try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
      applyTodoView(_todoGetRows, drawTree);
    });
    window.addEventListener('resize', function(){ todoApplyViewOnResize(_todoGetRows, drawTree); });
    // 首次应用视图状态(会触发 drawTree)
    applyTodoView(_todoGetRows, drawTree);
    // 全屏冷启动 loading(B 纸飞机环)收尾
    todoFsBootFinish();
    // hideDone / 时间筛选 tab: 与登录态同结构
    var _hb = document.getElementById('hideDone');
    if (_hb) _hb.addEventListener('change', drawTree);
    var _tf = document.getElementById('todoFilter');
    if (_tf) _tf.addEventListener('click', function(e){
      var btn = e.target.closest('button[data-filter]');
      if (!btn) return;
      _filter = btn.getAttribute('data-filter');
      Array.prototype.forEach.call(this.querySelectorAll('button'), function(b){ b.classList.remove('active'); });
      btn.classList.add('active');
      // 未完成/已逾期: 按当前筛选后的可见顶层树重算
      renderPendingStats();
      // 已完成计数按 filter × range 双维度联动
      document.getElementById('stDone').textContent = todoDoneByFilter(_rows, _filter, _today, _curRange);
      updateStatsHint(_filter, _curRange);
      // 图表下拉框联动: today→7d, 其它→month
      syncChartRangeToFilter(_filter);
      drawTree();
    });
    bindTodoRange(function(r){
      _curRange = r;
      document.getElementById('stDone').textContent = todoDoneByFilter(_rows, _filter, _today, _curRange);
      updateStatsHint(_filter, _curRange);
      loadChart();
    });
    await loadChart();
    bindTodoChartRefresh(loadChart);
    // ?root 已在加载前解析(_todoDetailRootId), 首帧即详情, 不再在此 drawTree
    if (_deepRoot || _rq.get('add') || _rq.get('addChild') || _rq.get('edit')) history.replaceState(null, '', location.pathname);
    // ?add=1 新建主任务(顶层, 不进详情)
    if (_rq.get('add') === '1') {
      history.replaceState(null, '', location.pathname);
      openAddForm(null, '新建任务', false);
    }
    // ?addChild: 在详情画面上弹添加子任务表单
    var _addChildId = _rq.get('addChild');
    if (_addChildId) {
      history.replaceState(null, '', location.pathname);
      var _addParent = (_rows || []).filter(function(r){ return String(r.id) === String(_addChildId); })[0];
      openAddForm(Number(_addChildId), _addParent && _addParent.title ? '添加子任务 · ' + _addParent.title : '添加子任务', true);
    }
    // ?edit: 小组件点子任务深链(免密页), 先弹任务详情(查看视图), 「编辑」再进表单(须树节点)
    var _editId = _rq.get('edit');
    if (_editId) {
      history.replaceState(null, '', location.pathname);
      var _enode = (function(){
        var found = null;
        (function walk(list){
          list.forEach(function(n){
            if (found) return;
            if (String(n.id) === String(_editId)) { found = n; return; }
            walk(n.children || []);
          });
        })(_trees || []);
        return found;
      })();
      if (_enode) openTodoDetail(_enode, {
        today: _today,
        editable: true,
        onEdit: function(n){ openReportEdit(n); },
        listAttachments: async function(id){
          var r = await api('/api/public/todo-att/' + _token + '?todo_id=' + id);
          return r.attachments || [];
        }
      });
    }
  } catch(e) {
    // innerHTML 只替换子节点, body class 不会跟着没; 手动摘掉避免全局遮罩被永久压制
    document.body.classList.remove('todo-fs-on', 'todo-fs-boot');
    document.body.innerHTML = '<div class="todo-empty" style="margin-top:60px;">' + esc(e.message || '链接无效') + '</div>';
  }
})();
`;

// ============ 待办免密汇总协作页（跨全部清单，今天+逾期，可写） ============
const TODO_COLLAB_JS = `
bindModal();
bindQuickLogin('todo-report');
// 应用链接主人的视图循环偏好(服务端注入 #todoOwnerPrefs): 与登录态同口径校正当前视图,
// 不传 getRowsFn 仅设状态不重绘, 首绘交给 loadCollab 首次 applyTodoView; 失败静默走系统默认循环
try {
  var _ownerPrefsEl = document.getElementById('todoOwnerPrefs');
  if (_ownerPrefsEl) todoApplyViewCycle(JSON.parse(_ownerPrefsEl.textContent).todo_view_list, null, null, true);
} catch(_e) {}
// 免密协作页锁定全屏: 页面无退出入口, ESC 处理器按此标记放行; 访问者本机残留 default 态时强制进循环首项
window.__todoFsLocked = true;
if (_todoView === 'default') {
  _todoView = _todoViewCycle[0] || 'card';
  try { localStorage.setItem('todoView', _todoView); } catch(e){}
}
// 免密页无目录入口: 强制抽屉关闭(PC 宽屏默认开, 且登录态可能把 todoDrawer 记忆为 1)
_todoDrawerOpen = false;
try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
var _token = location.pathname.split('/').filter(Boolean).pop();
var _rows = [], _today = '';
var _curRange = 'month';
// 汇总协作页固定 'cur' (今日+逾期, 与日报口径一致); 筛选 tab 已下线
var _filter = 'cur';

// 汇总协作页编辑任务（仅编辑已有任务挂 md 编辑器；附件走 report_token 用户级口径）
function openPublicEdit(node) {
  var isChild = node.parent_id != null;
  // 逐级门控(汇总页为所有者本人, 任意层开关可切): 子任务看【直接父】
  var _byId = {}; _rows.forEach(function(r){ _byId[r.id] = r; });
  var fopts = isChild
    ? { childDueMode: !!(node._parent && node._parent.child_due),
        inheritDue: todoEffDueRow(node, _byId) || '' }
    : {};
  openModal('编辑任务', todoFormHtml(node, false, isChild, fopts) +
    '<div style="margin-top:12px;"><button class="btn" id="tfSave">保存</button> <button class="btn gray" onclick="closeModal()">取消</button></div>', null, true);
  todoFillCategoryOptions(_rows, node.category || '');
  (async function(){
    var noteEl = document.getElementById('tfNote'); if (!noteEl) return;
    var lim = await api('/api/public/attach-max-mb').catch(function(){ return { max_mb: 5 }; });
    mountMarkdownEditor(noteEl, {
      maxMb: lim.max_mb || 5,
      upload: async function(file) {
        var fd = new FormData();
        fd.append('todo_id', node.id);
        fd.append('file', file);
        fd.append('ref', 'todo_note');
        var res = await fetch('/api/public/todo-att/' + _token, { method: 'POST', body: fd });
        var d = await res.json().catch(function(){ return {}; });
        if (!res.ok || !d.success) throw new Error(d.message || '上传失败');
        return d.attachment;
      }
    });
  })();
  bindClickBusy(document.getElementById('tfSave'), async function(){
    var body = todoFormRead();
    if (!body.title) { alertModal('请填写标题', {ok:false}); return; }
    await api('/api/public/todo-all/' + _token + '/' + node.id, { method:'PUT', body: body });
    if (!todoAlarmSaveForm(node.id)) return;
    closeModal(); await loadCollab();
  });
}
async function loadCollab() {
  var msg = document.getElementById('msg');
  try {
    var d = await api('/api/public/todo-report/' + _token);
    _rows = d.todos || [];
    _today = d.today || '';
    if (d.owner_name) document.getElementById('ownerTitle').textContent = d.owner_name + ' 的待办';
    document.getElementById('content').style.display = 'block';
    var trees = visibleTrees();
    renderStats(trees);
    drawTree(trees);
    todoAlarmReconcile(_rows, true);
    loadChart();
    // 应用视图状态; onDrawTree 仅重绘可见树, 不重新 loadCollab(避免死循环)
    // 这个 fn 也会被 viewSwitchBtn/exitFullscreen 等按钮的幂等绑定捕获, 必须能触发实际重绘
    applyTodoView(_todoGetRows, function(){ drawTree(visibleTrees()); });
    todoFsBootFinish();
  } catch(e) {
    // 首屏失败→全屏失败态(可重试); 已有数据后的刷新失败沿用顶部 msg, 不打断列表
    if (_fsBootFinished) showMsg(msg, e.message || '链接无效', false);
    else todoFsBootFail(loadCollab, e.message || '清单没加载出来');
  }
}
// 可见树: 固定 cur(今日+逾期), 与登录态 todoFilterTrees 同口径——
// 顶层按显示日期过滤, 再剪掉树内未来/无日期叶子(否则它们会随今日到期的父清单显示并被统计)
function visibleTrees() {
  return todoFilterTrees(todoBuildTree(_rows), _today);
}
// 统计（口径同后端 countStats）：基于可见树, 叶子任务; 备忘录(顶层无 due_date)不计入 pending/overdue
// 已完成一栏按 _filter 联动: cur→今日+逾期完成, today→今日, overdue/future/memo→各自类别, all/done→当月
function renderStats(trees) {
  var s = todoStatsByVisible(trees, _today);
  document.getElementById('stPending').textContent = s.pending;
  document.getElementById('stOverdue').textContent = s.overdue;
  document.getElementById('stDone').textContent = todoDoneByFilter(_rows, _filter, _today, _curRange);
  updateStatsHint(_filter, _curRange);
}
async function loadChart() {
  try { var c = await api('/api/public/todo-chart/' + _token + '?range=' + _curRange); drawTodoChart('todoChart', c.series); }
  catch(e){ /* 图表失败不阻断 */ }
}
function _todoGetRows() { return _rows; }
function drawTree(trees) {
  // 全屏态下按抽屉选中的分类过滤扁平 rows 重新建可见树(遵从 _filter, 顶层显示日期口径)
  var effectiveTrees = trees;
  // done tab: 默认/全屏两口径都按最近完成时间倒序(与登录页/报告页一致)
  if (_filter === 'done') effectiveTrees = effectiveTrees.slice().sort(todoDoneRootCmp);
  if (_todoView !== 'default' && _todoCategory != null && _todoCategory !== '__all__') {
    var byCat = todoPruneByCategory(todoBuildTree(todoRowsByCategory(_rows)));
    effectiveTrees = todoFilterTrees(byCat, _today);
  }
  // 已完成 tab 强制显示, 其它遵从复选框
  // 免密页无"隐藏已完成"开关: 恒隐藏, 防止分享后他人看到已完成任务(恒 cur 无 done tab)
  var hideDone = true;
  todoRenderView(document.getElementById('todoTree'), effectiveTrees, {
    view: _todoView === 'default' ? 'card' : _todoView,
    detailRootId: _todoDetailRootId,
    crumbEl: document.getElementById('todoCrumb'),
    today: _today, hideDone: hideDone, filter: _filter,
    onExitDetail: function(){ todoExitDetailCloseAddForm(); _todoDetailRootId = null; drawTree(visibleTrees()); },
    onEnter: function(node){ todoEnterDetail(node, function(){ drawTree(visibleTrees()); }); },
    onDetail: function(node){
      openTodoDetail(node, {
        today: _today,
        editable: true,
        onEdit: function(n){ openPublicEdit(n); },
        listAttachments: async function(id){
          var r = await api('/api/public/todo-att/' + _token + '?todo_id=' + id);
          return r.attachments || [];
        }
      });
    },
    onToggleRecur: function(node){
      var dueDate = node.due_date || _today;
      var defaultNext = shiftDateLocal(dueDate, node.recurrence, false, _today, node.recur_interval, node.recur_nth, node.recur_weekday);
      var jumpNext = shiftDateLocal(dueDate, node.recurrence, true, _today, node.recur_interval, node.recur_nth, node.recur_weekday);
      var sameDate = defaultNext === jumpNext;
      var html =
        '<p style="margin:6px 0;">' + ic('edit') + esc(node.title) + '（' + todoRecurLabel(node.recurrence, node.recur_interval, node.recur_nth, node.recur_weekday) + '）</p>' +
        '<p class="muted" style="margin:4px 0 14px;">本次截止：' + esc(todoDateLabel(dueDate, _today)) + ' <span style="color:var(--faint);">(' + dueDate + ')</span></p>' +
        '<p style="margin:6px 0;">完成后自动生成下一条任务，日期：</p>' +
        '<label style="display:block;padding:8px 4px;"><input type="radio" name="rjump" value="0" checked style="width:auto;margin-right:8px;"> ' + todoDateLabel(defaultNext, _today) + ' <span style="color:var(--faint);font-size:12px;">(' + defaultNext + ')</span>（下一周期，默认）</label>' +
        (sameDate ? '' :
          '<label style="display:block;padding:8px 4px;"><input type="radio" name="rjump" value="1" style="width:auto;margin-right:8px;"> ' + todoDateLabel(jumpNext, _today) + ' <span style="color:var(--faint);font-size:12px;">(' + jumpNext + ')</span>（跳到当前周期）</label>') +
        '<div style="text-align:right;margin-top:14px;"><button type="button" class="btn gray" onclick="closeModal()">取消</button> <button type="button" class="btn" id="rrConfirm">完成并生成</button></div>';
      openModal('完成重复任务', html, null, false, ICONS.check_circle);
      bindClickBusy(document.getElementById('rrConfirm'), async function(){
        var jr = document.querySelector('input[name="rjump"]:checked');
        var jumpToCurrent = !!(jr && jr.value === '1');
        // 汇总协作页仍走 public API, 但可传 jumpToCurrent(后端会忽略并强制 false)
        var r0 = await api('/api/public/todo-all/' + _token + '/' + node.id + '/done', { method:'PUT', body:{ done: true, jumpToCurrent: jumpToCurrent } });
        closeModal();
        await loadCollab();
        if (r0.duplicated) todoAlreadyDoneToast();
      });
    },
    onToggle: async function(node, done){
      if (!(await todoConfirmDoneIfPending(node, done))) return;
      try {
        var r0 = await api('/api/public/todo-all/' + _token + '/' + node.id + '/done', { method:'PUT', body:{ done: done }, silent:true });
        await loadCollab();
        if (done) {
          if (r0.duplicated) { todoAlreadyDoneToast(); }
          else {
            // datedOnly=true 排除备忘录, 与画面未完成栏(todoStatsByVisible)口径一致
            var cc = todoCelebrationCount(visibleTrees(), true);
            todoCelebrate(cc.remaining, cc.total);
          }
        }
      }
      catch(e){ alertModal(e.message, {ok:false}); }
    },
    onEdit: openPublicEdit,
    onAddChildSubmit: async function(node, payload){
      await api('/api/public/todo-all/' + _token, { method:'POST', body: payload });
      await loadCollab();
    },
    onReorder: async function(parentId, ids){
      try { await api('/api/public/todo-all/' + _token + '/reorder', { method:'PUT', body:{ parent_id: parentId, ids: ids } }); await loadCollab(); }
      catch(e){ alertModal(e.message, {ok:false}); await loadCollab(); }
    }
  });
}
function openAddForm(parentId, title, isChild) {
  // 主任务: 汇总页为所有者本人, 可勾选 child_due 独立截止模式(fopts={});
  // 子任务: 按【直接父】的 child_due 决定表单(直接父勾选即可自设日期/重复), 父未勾选即锁定跟随
  var fopts = {};
  if (parentId != null) {
    var pRow = _rows.filter(function(r){ return r.id === parentId; })[0];
    if (pRow) {
      var _byId = {}; _rows.forEach(function(r){ _byId[r.id] = r; });
      fopts = { childDueMode: !!pRow.child_due, inheritDue: todoEffDueRow(pRow, _byId) || '' };
    }
  }
  openModal(title, todoFormHtml({}, true, !!isChild, fopts), null, true);
  var pref = (_todoCategory && _todoCategory !== '__none__' && _todoCategory !== '__all__') ? _todoCategory : '';
  todoFillCategoryOptions(_rows, pref);
  bindClickBusy(document.getElementById('tfCreate'), async function(){
    var body = todoFormRead();
    if (!body.title) { alertModal('请填写标题', {ok:false}); return; }
    if (parentId != null) body.parent_id = parentId;
    var d = await api('/api/public/todo-all/' + _token, { method:'POST', body: body });
    todoAlarmSaveForm(d.id);
    closeModal(); await loadCollab();
  });
}
bindClickBusy(document.getElementById('tAddRoot'), function(){ openAddForm(null, '新建任务', false); return Promise.resolve(); });
bindClickBusy(document.getElementById('tAddFs'), function(){ openAddForm(null, '新建任务', false); return Promise.resolve(); });
// 视图三态循环
bindClickBusy(document.getElementById('viewToggle'), function(){
  enterTodoFullscreen(_todoGetRows, function(){ loadCollab(); });
  return Promise.resolve();
});
// 抽屉切换
bindClickBusy(document.getElementById('drawerToggle'), function(){
  toggleTodoDrawer(_todoGetRows, function(){ loadCollab(); });
  return Promise.resolve();
});
bindClickBusy(document.getElementById('drawerClose'), function(){
  _todoDrawerOpen = false;
  try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
  applyTodoView(_todoGetRows, function(){ loadCollab(); });
  return Promise.resolve();
});
document.getElementById('todoDrawerMask').addEventListener('click', function(){
  _todoDrawerOpen = false;
  try { localStorage.setItem('todoDrawer', '0'); } catch(e){}
  applyTodoView(_todoGetRows, function(){ loadCollab(); });
});
window.addEventListener('resize', function(){ todoApplyViewOnResize(_todoGetRows, function(){ loadCollab(); }); });
bindTodoChartRefresh(loadChart);
// hideDone / 时间筛选 tab: 与登录态 TODO_JS 一致, 变化时仅重绘可见树, 不重拉数据
var _hb = document.getElementById('hideDone');
if (_hb) _hb.addEventListener('change', function(){ drawTree(visibleTrees()); });
var _tf = document.getElementById('todoFilter');
if (_tf) _tf.addEventListener('click', function(e){
  var btn = e.target.closest('button[data-filter]');
  if (!btn) return;
  _filter = btn.getAttribute('data-filter');
  Array.prototype.forEach.call(this.querySelectorAll('button'), function(b){ b.classList.remove('active'); });
  btn.classList.add('active');
  // 未完成/已逾期/已完成 三项均按当前筛选后的可见顶层树重算
  var trees = visibleTrees();
  renderStats(trees);
  updateStatsHint(_filter, _curRange);
  syncChartRangeToFilter(_filter);
  drawTree(trees);
});
loadCollab();
`;

// APP 下载页 JS（正文渲染 + 超管 Markdown 编辑弹窗）
const DOWNLOAD_JS = `
(function(){
  // 页面级弹窗绑定（叉号/遮罩点击）：COMMON_JS 不含此绑定，须由页面 JS 自行调用
  bindModal();
  var data = { md: '', at: '' };
  var dataEl = document.getElementById('dlData');
  try { data = JSON.parse(dataEl.textContent || '{}'); } catch (e) {}

  // 更新时间按全局时区显示（与公告同口径）
  function fmtTime(v){
    var n = parseInt(v, 10);
    if (!n) return '';
    var off = (typeof window.__TZ_OFFSET__ === 'number' && isFinite(window.__TZ_OFFSET__)) ? window.__TZ_OFFSET__ : 8;
    var d = new Date(n + off * 3600 * 1000);
    var p = function(x){ return (x < 10 ? '0' : '') + x; };
    return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }
  var meta = document.getElementById('dlMeta');
  if (meta) meta.textContent = data.at ? ('最后更新：' + fmtTime(data.at)) : '';

  var box = document.getElementById('dlContent');
  if (box && data.md) box.innerHTML = renderMarkdown(data.md);

  function openEditor(){
    openModal('APP 下载页内容',
      '<div style="margin-bottom:12px;"><textarea id="dlEdText" rows="10" style="width:100%;" placeholder="支持 Markdown：用 [⬇ 下载 APK](下载地址) 放置下载链接，也可上传二维码图片"></textarea></div>' +
      '<div id="dlEdMsg" class="msg"></div>' +
      '<div style="text-align:right;margin-top:12px;">' +
        '<button type="button" class="btn gray" id="dlEdCancel">取消</button> ' +
        '<button type="button" class="btn" id="dlEdSave">保存</button>' +
      '</div>', 'modal-mask--lg', true);
    var ta = document.getElementById('dlEdText');
    // 附件/图片上传通道与公告编辑器一致；超管豁免大小上限（maxMb:0=不限，服务端同样豁免）
    mountMarkdownEditor(ta, {
      maxMb: 0,
      upload: async function(file){
        var fd = new FormData();
        fd.append('file', file);
        fd.append('ref', 'app_download');
        var res = await fetch('/api/files/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
        var d = await res.json().catch(function(){ return {}; });
        if (!res.ok || !d.success) throw new Error(d.message || '上传失败');
        return d.attachment;
      }
    });
    ta.value = data.md || '';
    ta.dispatchEvent(new Event('input'));
    document.getElementById('dlEdCancel').addEventListener('click', closeModal);
    document.getElementById('dlEdSave').addEventListener('click', function(){
      var btn = this;
      if (btn.disabled) return;
      btn.disabled = true;
      var done = function(){ btn.disabled = false; };
      var put = async function(md){
        try {
          await api('/api/admin/settings/app-download', { method: 'PUT', body: { content: md } });
          location.reload();
        } catch (e) {
          var em = document.getElementById('dlEdMsg');
          if (em) showMsg(em, e.message, false); else showToast(e.message, false);
          done();
        }
      };
      if (ta.value.trim()) { put(ta.value); return; }
      // 空内容保存 = 下线：二次确认，避免误清空
      confirmModal('清空下载页', '内容保存为空后，所有用户将看到「暂未提供下载内容」。确认清空？', function(){ put(''); });
      done();
    });
  }

  var editBtn = document.getElementById('dlEditBtn');
  if (editBtn) editBtn.addEventListener('click', openEditor);
  var emptyBtn = document.getElementById('dlEmptyEditBtn');
  if (emptyBtn) emptyBtn.addEventListener('click', openEditor);
})();
`;

export {
  COMMON_JS, LOGIN_JS, CHANGE_PASSWORD_JS, FORGOT_PASSWORD_JS, RESET_PASSWORD_JS,
  DASHBOARD_JS, ADMIN_JS, SETUP_JS, MONITOR_JS, FUND_JS,
  PUBLIC_BUY_JS, WEIGHT_JS, PUBLIC_WEIGHT_JS, SETTINGS_JS, ASSET_JS, PUBLIC_ASSET_JS, CHANNELS_JS,
  WEIGHT_REPORT_JS, ASSET_REPORT_JS, FUND_REPORT_JS,
  TODO_TREE_CORE, TODO_JS, PUBLIC_TODO_JS, TODO_REPORT_JS, TODO_COLLAB_JS, STORAGE_ADMIN_JS,
  DOWNLOAD_JS
};
