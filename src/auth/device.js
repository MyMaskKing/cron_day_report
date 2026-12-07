/**
 * 设备识别：从请求 UA / 头部判断登录设备类型与描述
 * 纯函数、无存储、无 node: 依赖，双宿主（Workers / Node）通用
 *
 * 三端口径：
 *  - android：安卓 App（WebView 与原生 OkHttp 均在 UA 追加 TodoWidgetApp 标记）
 *  - mobile：手机/平板浏览器（Android、iPhone、iPad 等）
 *  - pc：其余桌面浏览器
 */

const APP_MARK = 'TodoWidgetApp';

/** 取 User-Agent（request 对象或裸字符串均可） */
function uaOf(request) {
  if (!request) return '';
  if (typeof request === 'string') return request;
  return String(request.headers && request.headers.get ? request.headers.get('User-Agent') || '' : '');
}

/**
 * 设备类型
 * @returns {'android'|'mobile'|'pc'}
 */
function detectDevice(request) {
  const ua = uaOf(request);
  if (ua.indexOf(APP_MARK) >= 0) return 'android';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return 'mobile';
  return 'pc';
}

/**
 * 设备中文描述（会话列表展示用）
 * @returns {string}
 */
function describeDevice(request, device) {
  const ua = uaOf(request);
  const kind = device || detectDevice(request);
  if (kind === 'android') return '安卓 App';
  if (kind === 'mobile') {
    if (/iPhone|iPod/i.test(ua)) return 'iPhone 浏览器';
    if (/iPad/i.test(ua)) return 'iPad 浏览器';
    if (/Android/i.test(ua)) return 'Android 浏览器';
    return '手机浏览器';
  }
  if (/Windows/i.test(ua)) return 'Windows 浏览器';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac 浏览器';
  if (/Linux/i.test(ua)) return 'Linux 浏览器';
  if (/CrOS/i.test(ua)) return 'ChromeOS 浏览器';
  return '电脑浏览器';
}

/**
 * 客户端 IP：CF 取 CF-Connecting-IP；反代取 X-Forwarded-For 首段；都没有返回空串
 * @returns {string}
 */
function clientIp(request) {
  if (!request || !request.headers || !request.headers.get) return '';
  const cf = request.headers.get('CF-Connecting-IP');
  if (cf) return cf.trim();
  const xff = request.headers.get('X-Forwarded-For');
  if (xff) return xff.split(',')[0].trim();
  return '';
}

export { detectDevice, describeDevice, clientIp, APP_MARK };
