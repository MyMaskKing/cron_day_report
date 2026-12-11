import Foundation
import SwiftUI

/// WebView 多槽位保活状态。对齐 Android `AppShell`：
/// 核心路径（/dashboard /todo /fund /weight /asset）各自独立 WebView 切 Tab 不重载，
/// 其余非核心页共用 aux 槽。纯路由逻辑抽为 static 方法供单测。
final class WebViewSlotStore: ObservableObject {
    static let corePaths = ["/dashboard", "/todo", "/fund", "/weight", "/asset"]
    static let auxKey = "aux"

    /// 当前已创建的槽位 key（含核心路径与可能的 aux）
    @Published private(set) var slotKeys: [String] = ["/todo"]
    /// 各槽位当前逻辑 URL（不含刷新 nonce）
    @Published private(set) var slotTargetURLs: [String: URL] = [:]
    /// 当前激活槽位
    @Published private(set) var activeSlotKey: String = "/todo"

    // MARK: - 纯路由（可单测）

    /// URL 命中哪个槽位：核心路径独立槽，其余 aux。对齐 Android slotKeyForUrl。
    static func slotKey(forPath path: String?) -> String {
        guard let path else { return auxKey }
        return corePaths.first(where: { path == $0 || path.hasPrefix($0 + "/") }) ?? auxKey
    }

    /// URL 对应底部 Tab 下标；非核心页返回 -1（底部高亮「我的」由调用方处理）。对齐 Android tabIndexFor。
    static func tabIndex(forPath path: String?, tabPaths: [String?]) -> Int {
        guard let path else { return -1 }
        return tabPaths.firstIndex { tabPath in
            guard let tabPath else { return false }
            return path == tabPath || path.hasPrefix(tabPath + "/")
        } ?? -1
    }

    // MARK: - 状态变更

    /// 在指定槽位打开一个站内路径（深链/网页内路由调用）。
    func open(path: String, baseURL: URL) {
        let slot = Self.slotKey(forPath: path)
        if !slotKeys.contains(slot) {
            slotKeys.append(slot)
        }
        let base = AppConfig.normalize(baseURL.absoluteString)
        slotTargetURLs[slot] = URL(string: base.absoluteString + path)
        activeSlotKey = slot
    }

    func setActive(slot: String) {
        if slotKeys.contains(slot) {
            activeSlotKey = slot
        }
    }
}
