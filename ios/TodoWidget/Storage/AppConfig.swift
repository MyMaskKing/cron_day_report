import Foundation

/// App 级配置：服务器地址。对齐 Android `AppConfig.kt`。
/// 小组件未单独配地址时回退到此；规范化规则逐句对齐 Android：
/// trim、去尾部 `/`、必须 http(s) 前缀、不自动升级 http→https、非法回退默认地址。
enum AppConfig {
    /// 编译期默认地址，对齐 Android `DEFAULT_BASE_URL`
    static let defaultBaseURL = URL(string: "https://cron.10023456.xyz")!

    /// 规范化用户输入的服务器地址。
    /// - 不自动升级 http→https：兼容局域网 Docker / 自托管纯 http 部署（Info.plist 已开 ATS 任意加载）。
    static func normalize(_ raw: String) -> URL {
        let trimmedWhitespace = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        // 对齐 Kotlin trimEnd('/')：去掉全部尾部斜杠
        var trimmed = trimmedWhitespace
        while trimmed.hasSuffix("/") {
            trimmed.removeLast()
        }
        guard trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") else {
            return defaultBaseURL
        }
        return URL(string: trimmed) ?? defaultBaseURL
    }

    /// 全局服务器地址（存共享存储，App 与 Widget 同读）。
    static func getBaseURL(store: SharedStoring) -> URL {
        guard let raw = store.string(SharedKey.baseURL), !raw.isEmpty else {
            return defaultBaseURL
        }
        return normalize(raw)
    }

    static func setBaseURL(store: SharedStoring, url: URL) {
        store.set(url.absoluteString, for: SharedKey.baseURL)
    }
}
