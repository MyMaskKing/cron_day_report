import Foundation
import WebKit
import WidgetKit

/// HttpOnly Cookie 同步：WebView 登录后提取 sid 写入共享存储，退出/换服务器时整体清理。
/// 对齐 Android `MainActivity.onPageFinished` 的 sid 提取与 `onChangeBaseUrl` 清理。
enum CookieSync {
    /// 注册 cookie 变更监听：sid 写入/更新落库，sid 删除（空值）清库。
    /// WKHTTPCookieStore 只提供 observer 协议模式且对 observer 为 weak 持有，
    /// 故返回的 observer 必须由调用方强持有，否则回调会静默失效。
    /// @MainActor：cookieStore.add(_:) 为 MainActor 隔离方法，调用点在 MainActor 导航回调中。
    @MainActor
    @discardableResult
    static func observeSid(dataStore: WKWebsiteDataStore, store: SharedStoring) -> SidCookieObserver {
        let observer = SidCookieObserver(store: store)
        // Swift 3+ 现行名是 add(_:)（ObjC addObserver: 已 obsoleted，编译器 fix-it 实证）；
        // 单参数仅匹配本类方法，不会撞 NSObject 的多参数 KVO/通知同名方法。cookieStore 对 observer 为 weak 持有
        dataStore.httpCookieStore.add(observer)
        return observer
    }

    /// 清空网站数据（Cookie/缓存/本地存储），并清掉端上会话相关键。
    /// 换服务器或退出登录后调用，要求重新登录。
    /// @MainActor：WKWebsiteDataStore 的 fetch/remove 为 MainActor 隔离方法，调用点均在 View 的 MainActor 任务中。
    @MainActor
    static func resetWebsiteData(dataStore: WKWebsiteDataStore, store: SharedStoring) async {
        let allTypes = WKWebsiteDataStore.allWebsiteDataTypes()
        // fetch/remove 在本 SDK 仅有 completionHandler 形态、无 async 重载，用 continuation 桥接
        let records = await withCheckedContinuation { continuation in
            dataStore.fetchDataRecords(ofTypes: allTypes) { records in
                continuation.resume(returning: records)
            }
        }
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            dataStore.removeData(ofTypes: allTypes, for: records) {
                continuation.resume()
            }
        }
        store.remove(SharedKey.sid)
        store.remove(SharedKey.role)
        store.remove(SharedKey.username)
        store.remove(SharedKey.defaultHome)
    }
}

/// sid 专用 cookie 变更观察者。WKHTTPCookieStoreObserver 回调不带具体变更项，
/// 每次回调全量拉取 cookie 定位 sid；回调线程不固定，UserDefaults 与 WidgetCenter 均线程安全。
final class SidCookieObserver: NSObject, WKHTTPCookieStoreObserver {
    private let store: SharedStoring

    init(store: SharedStoring) {
        self.store = store
    }

    func cookiesDidChange(in cookieStore: WKHTTPCookieStore) {
        cookieStore.getAllCookies { cookies in
            // 无 sid cookie 时不动存储，避免其他 cookie 变更把登录态误删
            guard let sidCookie = cookies.first(where: { $0.name == "sid" }) else { return }
            if sidCookie.value.isEmpty {
                self.store.remove(SharedKey.sid)
            } else {
                self.store.set(sidCookie.value, for: SharedKey.sid)
            }
            // 登录态变化立即驱动小组件刷新（登录后出数据、退出后回未登录态）
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}
