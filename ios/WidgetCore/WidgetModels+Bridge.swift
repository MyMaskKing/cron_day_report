import Foundation

/// 把拉取失败的原始错误映射为用户可读中文文案，逐句对齐 Android `friendlyErrorMsg`。
/// 无法归类时原样带出后端中文信息；三模块与待办共用。
enum WidgetErrorText {
    static func friendly(_ raw: String?) -> String {
        let s = raw ?? ""
        if let code = httpCode(in: s) {
            switch code {
            case "401", "403":
                return "登录失效，请打开 App 重新登录"
            case "404":
                return "服务器地址有误（404），请检查服务器设置"
            default:
                if code.hasPrefix("5") {
                    return "服务器异常（HTTP \(code)），稍后自动重试"
                }
            }
        }
        let lower = s.lowercased()
        if lower.contains("connection closed") || lower.contains("connection shutdown") {
            return "网络连接中断，正在自动重试"
        }
        if lower.contains("certpath") || lower.contains("trust anchor")
            || lower.contains("sslhandshake") || lower.contains("pkix path") {
            return "网络安全证书校验失败，恢复后自动重试"
        }
        if lower.contains("cannot find") || lower.contains("cannot connect")
            || lower.contains("network is unreachable") || lower.contains("timeout")
            || lower.contains("timed out") || lower.contains("超时")
            || lower.contains("urlerror")
            || lower.contains("ssl") || lower.contains("找不到主机") || lower.contains("网络") {
            return "网络连不上服务器，恢复后自动重试"
        }
        if !s.isEmpty {
            return "连接失败：\(s)"
        }
        return "连接失败，稍后自动重试"
    }

    private static func httpCode(in s: String) -> String? {
        guard let range = s.range(of: #"HTTP\s*(\d{3})"#, options: .regularExpression) else {
            return nil
        }
        let matched = String(s[range])
        return String(matched.filter { $0.isNumber })
    }
}

/// Widget 缓存/失败标志的共享存储键。WidgetKit 无 Android appWidgetId 等价公开标识，
/// 改按数据身份（sid 口径固定 auth，免密口径按 token）分区，同身份多实例共享缓存。
enum WidgetCacheKey {
    static func todoCache(identifier: String) -> String { "todo_cache_\(identifier)" }
    static func todoFailed(identifier: String) -> String { "todo_failed_\(identifier)" }
    static func todoFailedMsg(identifier: String) -> String { "todo_failed_msg_\(identifier)" }
    static func todoUpdated(identifier: String) -> String { "todo_updated_\(identifier)" }
    static func todoCollapsed(identifier: String, rootID: Int64) -> String {
        "todo_collapsed_\(identifier)_\(rootID)"
    }

    static func moduleCache(module: WidgetModule, identifier: String) -> String {
        "\(module.prefix)cache_\(identifier)"
    }
    static func moduleFailed(module: WidgetModule, identifier: String) -> String {
        "\(module.prefix)failed_\(identifier)"
    }
    static func moduleFailedMsg(module: WidgetModule, identifier: String) -> String {
        "\(module.prefix)failed_msg_\(identifier)"
    }
    static func moduleUpdated(module: WidgetModule, identifier: String) -> String {
        "\(module.prefix)updated_\(identifier)"
    }
    static func moduleMember(module: WidgetModule, identifier: String) -> String {
        "\(module.prefix)member_\(identifier)"
    }
}

/// 待办小组件渲染帧，对齐 Android WidgetFrame（去掉进程态字段，遮罩由 Intent 交互期临时呈现）。
struct TodoWidgetFrame {
    let ready: Bool
    let data: TodoWidgetResponse?
    let failed: Bool
    let failedMessage: String
    let updated: Date?
    let config: TodoWidgetConfig
}
