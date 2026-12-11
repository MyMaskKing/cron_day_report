import Foundation

/// 共享存储协议：主 App 与 Widget Extension 经 App Group UserDefaults 互通。
/// 对齐 Android `Prefs`（SP `todo_widget_prefs`）的存取面，键名见 `SharedKey`。
protocol SharedStoring: AnyObject {
    /// App Group 是否可用。免费账号/未声明 entitlement 时为 false，
    /// 调用方（尤其 Widget）据此降级为 token 自包含路径。
    var groupAvailable: Bool { get }

    func string(_ key: String) -> String?
    func set(_ value: String?, for key: String)

    func integer(_ key: String) -> Int
    func set(_ value: Int, for key: String)

    func double(_ key: String) -> Double
    func set(_ value: Double, for key: String)

    func bool(_ key: String) -> Bool
    func set(_ value: Bool, for key: String)

    func data(_ key: String) -> Data?
    func set(_ data: Data?, for key: String)

    func remove(_ key: String)
}

/// 全量键名。静态常量对应 Android 固定键；带 widgetId 的动态键用静态方法生成，
/// 命名逐字对齐 Android `xxx_$widgetId` 形态（改为字符串插值）。
enum SharedKey {
    // ── 全局（App 级）──
    static let sid = "sid"
    static let appTheme = "app_theme"
    static let role = "account_role"
    static let username = "account_username"
    static let defaultHome = "default_home"
    static let baseURL = "base_url"
    static let notificationPermissionRequested = "notification_permission_requested"

    // ── 任务闹钟最近一次响铃时间（epoch 秒），T17 写入；每日提醒 5 分钟避让窗口读它 ──
    static let alarmLastFire = "alarm_last_fire"

    // ── 闹钟铃声选择（AlarmSoundChoice.rawValue），缺省清脆叮咚 ──
    static let alarmSound = "alarm_sound"

    // ── 断网补偿队列（RetryItem 数组 JSON），跨冷启动持久化 ──
    static let retryQueue = "retry_queue"

    // ── 每日提醒当天已发送记录，type ∈ morning|evening ──
    static func reminderSentDate(_ type: String) -> String { "reminder_\(type)_date" }

    // ── 待办小组件（按 widget 实例 id）──
    static func token(_ widgetID: Int) -> String { "token_\(widgetID)" }
    static func scope(_ widgetID: Int) -> String { "scope_\(widgetID)" }
    static func opacity(_ widgetID: Int) -> String { "opacity_\(widgetID)" }
    static func font(_ widgetID: Int) -> String { "font_\(widgetID)" }
    static func wrapChild(_ widgetID: Int) -> String { "wrapchild_\(widgetID)" }
    static func simpleMode(_ widgetID: Int) -> String { "simple_\(widgetID)" }
    static func widgetTheme(_ widgetID: Int) -> String { "wtheme_\(widgetID)" }
    static func perWidgetBaseURL(_ widgetID: Int) -> String { "baseurl_\(widgetID)" }
    static func collapsed(_ widgetID: Int, rootID: Int64) -> String { "collapsed_\(widgetID)_\(rootID)" }
    static func cache(_ widgetID: Int) -> String { "cache_\(widgetID)" }
    static func updated(_ widgetID: Int) -> String { "updated_\(widgetID)" }
    static func failed(_ widgetID: Int) -> String { "failed_\(widgetID)" }
    static func failedMsg(_ widgetID: Int) -> String { "failed_msg_\(widgetID)" }
    static func uiState(_ widgetID: Int) -> String { "ui_state_\(widgetID)" }
    static func uiMsg(_ widgetID: Int) -> String { "ui_msg_\(widgetID)" }
    static func uiUntil(_ widgetID: Int) -> String { "ui_until_\(widgetID)" }
}
