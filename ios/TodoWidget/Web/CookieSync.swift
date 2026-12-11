import Foundation
import WebKit
import WidgetKit

/// HttpOnly Cookie 同步：WebView 登录后提取 sid 写入共享存储，退出/换服务器时整体清理。
/// 对齐 Android `MainActivity.onPageFinished` 的 sid 提取与 `onChangeBaseUrl` 清理。
enum CookieSync {
    /// 注册 cookie 变更监听：sid 写入/更新落库，sid 删除（空值）清库。
    /// 回调线程不保证为主线程，UserDefaults 与 WidgetCenter 均线程安全。
    static func observeSid(dataStore: WKWebsiteDataStore, store: SharedStoring) {
        dataStore.httpCookieStore.observe { cookie in
            guard cookie.name == "sid" else { return }
            if cookie.value.isEmpty {
                store.remove(SharedKey.sid)
            } else {
                store.set(cookie.value, for: SharedKey.sid)
            }
            // 登录态变化立即驱动小组件刷新（登录后出数据、退出后回未登录态）
            WidgetCenter.shared.reloadAllTimelines()
        }
    }

    /// 清空网站数据（Cookie/缓存/本地存储），并清掉端上会话相关键。
    /// 换服务器或退出登录后调用，要求重新登录。
    static func resetWebsiteData(dataStore: WKWebsiteDataStore, store: SharedStoring) async {
        let allTypes = WKWebsiteDataStore.allWebsiteDataTypes()
        let records = (try? await dataStore.fetchDataRecords(ofTypes: allTypes)) ?? []
        await dataStore.removeData(ofTypes: allTypes, for: records)
        store.remove(SharedKey.sid)
        store.remove(SharedKey.role)
        store.remove(SharedKey.username)
        store.remove(SharedKey.defaultHome)
    }
}
