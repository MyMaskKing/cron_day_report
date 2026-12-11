import Foundation
import WebKit

/// App 壳标识配置。对齐 Android `APP_HEADERS` 与 `app_shell=1` Cookie：
/// 后端 `src/index.js` 命中任一标识即隐藏网页顶部导航、改由原生底部 Tab 承载。
enum WebHeaderConfig {
    static let shellCookieName = "app_shell"
    static let shellCookieValue = "1"
    static let shellHeaderName = "X-App-Shell"
    static let shellHeaderValue = "1"

    /// 向指定 dataStore 写入 app_shell Cookie（Path=/，页面内跳转自动续带）。
    static func installShellCookie(dataStore: WKWebsiteDataStore, baseURL: URL) async {
        let cookie = HTTPCookie(properties: [
            .name: shellCookieName,
            .value: shellCookieValue,
            .domain: baseURL.host ?? "",
            .path: "/",
            .secure: baseURL.scheme == "https"
        ])
        if let cookie {
            await dataStore.httpCookieStore.setCookie(cookie)
        }
    }
}
