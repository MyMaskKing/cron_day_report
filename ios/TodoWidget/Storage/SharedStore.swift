import Foundation

/// 共享存储实现。
/// - App Group 可用：读写 group UserDefaults，App 与 Extension 互通（sid 口径）。
/// - 不可用（免费账号期 entitlement 不生效）：降级到注入的 fallback 容器，
///   键名加 `widgetonly_` 前缀与未来 group 恢复后的同名键隔离；Widget 仅能走 token 自包含。
final class SharedStore: SharedStoring {
    static let groupIdentifier = "group.xyz.a10023456.todowidget"

    /// 降级容器内键名前缀，仅在 group 不可用时添加。
    private static let fallbackPrefix = "widgetonly_"

    private let groupStore: UserDefaults?
    private let fallback: UserDefaults

    var groupAvailable: Bool { groupStore != nil }

    /// 生产入口：探测 App Group UserDefaults 与共享容器目录，双双非空才判定可用。
    convenience init() {
        let suite = UserDefaults(suiteName: Self.groupIdentifier)
        let containerURL = FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: Self.groupIdentifier)
        let group: UserDefaults? = (suite != nil && containerURL != nil) ? suite : nil
        self.init(groupStore: group, fallback: .standard)
    }

    /// 测试/注入入口：显式指定 group 存储（传 nil 模拟免费账号降级）与降级容器。
    init(groupStore: UserDefaults?, fallback: UserDefaults) {
        self.groupStore = groupStore
        self.fallback = fallback
    }

    // ── 路由：group 可用走 group，否则走 fallback 并加前缀 ──
    private var target: UserDefaults {
        groupStore ?? fallback
    }

    private func routed(_ key: String) -> String {
        groupStore != nil ? key : Self.fallbackPrefix + key
    }

    func string(_ key: String) -> String? {
        target.string(forKey: routed(key))
    }

    func set(_ value: String?, for key: String) {
        target.set(value, forKey: routed(key))
    }

    func integer(_ key: String) -> Int {
        target.integer(forKey: routed(key))
    }

    func set(_ value: Int, for key: String) {
        target.set(value, forKey: routed(key))
    }

    func double(_ key: String) -> Double {
        target.double(forKey: routed(key))
    }

    func set(_ value: Double, for key: String) {
        target.set(value, forKey: routed(key))
    }

    func bool(_ key: String) -> Bool {
        target.bool(forKey: routed(key))
    }

    func set(_ value: Bool, for key: String) {
        target.set(value, forKey: routed(key))
    }

    func data(_ key: String) -> Data? {
        target.data(forKey: routed(key))
    }

    func set(_ data: Data?, for key: String) {
        target.set(data, forKey: routed(key))
    }

    func remove(_ key: String) {
        target.removeObject(forKey: routed(key))
    }
}
