import Foundation

// MARK: - 待办小组件

/// 后端 `/api/todo-widget` 与 `/api/public/todo-widget/:token` 响应。
/// 字段对齐 Android `Models.kt#WidgetResponse`；解码统一用 convertFromSnakeCase。
struct TodoWidgetResponse: Decodable {
    @DefaultFalse var success: Bool = false
    var ownerName: String?
    var today: String?
    @DecodableDefault<WidgetStats> var stats: WidgetStats = WidgetStats()
    @DefaultArray var groups: [WidgetGroup] = []
    /// 明日到期分组（晚档提醒明细）；旧后端不下发时为空数组
    @DefaultArray var tomorrowGroups: [WidgetGroup] = []
}

struct WidgetStats: Decodable {
    @DefaultInt var total: Int = 0
    @DefaultInt var done: Int = 0
    @DefaultInt var pending: Int = 0
    @DefaultInt var overdue: Int = 0
    @DefaultInt var memo: Int = 0
    @DefaultInt var today: Int = 0
    @DefaultInt var tomorrow: Int = 0
}

/// 缺键时回退空统计（DecodableDefault 的泛型 Source，必须显式声明，wrappedValue 形式无法推断 Source）
extension WidgetStats: DecodableDefaultSource {
    static var defaultValue: WidgetStats { WidgetStats() }
}

struct WidgetGroup: Decodable {
    let id: Int64
    @DefaultString var title: String = ""
    @DefaultString var dueLabel: String = ""
    @DefaultFalse var overdue: Bool = false
    @DefaultFalse var recurring: Bool = false
    @DefaultFalse var collapsible: Bool = false
    /// 共享分类任务，标题前显示人群图标
    @DefaultFalse var shared: Bool = false
    /// 投影祖先壳（别人个人树主任务）：只读、标题加锁
    @DefaultFalse var ghost: Bool = false
    @DefaultString var ownDueLabel: String = ""
    @DefaultArray var children: [WidgetItem] = []
}

struct WidgetItem: Decodable {
    let id: Int64
    @DefaultString var title: String = ""
    /// 祖先标题链（不含顶层分组、不含自身）
    @DefaultArray var path: [String] = []
    @DefaultString var dueLabel: String = ""
    @DefaultString var ownDueLabel: String = ""
    @DefaultFalse var overdue: Bool = false
    @DefaultFalse var shared: Bool = false
}

// MARK: - 勾选与提醒动作响应

/// `PUT /api/todo/:id/done` 响应
struct DoneResponse: Decodable {
    @DefaultFalse var success: Bool = false
    var message: String?
    @DefaultFalse var cloned: Bool = false
    var nextId: Int64?
    var nextDue: String?
}

/// `PUT .../reminder/:action` 响应
struct ReminderActionResponse: Decodable {
    @DefaultFalse var success: Bool = false
    var message: String?
    @DefaultInt var count: Int = 0
}

/// 后端通用错误体 `{success:false, message}`
struct ErrorResponse: Decodable {
    @DefaultFalse var success: Bool = false
    var message: String?
}

// MARK: - 请求枚举

/// 待办小组件数据范围，对齐 Android scope 取值
enum TodoScope: String, Codable, CaseIterable {
    case cur
    case today
    case overdue
    case all
}

/// 每日提醒快捷动作，对齐 Android `ReminderNotifier.ACTION_*`
enum ReminderAction: String {
    case complete
    case tomorrow
}
