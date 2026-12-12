import Foundation

// MARK: - 待办小组件

/// 后端 `/api/todo-widget` 与 `/api/public/todo-widget/:token` 响应。
/// 字段对齐 Android `Models.kt#WidgetResponse`；解码统一用 convertFromSnakeCase。
/// 宽松解码说明：本工具链合成 Decodable 对带默认值属性缺键仍抛 keyNotFound（实测探针证伪
/// property wrapper 兜底），故在 extension 手写 init(from:)，全部走 decodeIfPresent ?? 默认值；
/// init 放 extension 不抑制主定义的 memberwise/无参构造器，encode(to:) 仍自动合成。
struct TodoWidgetResponse: Codable {
    var success: Bool = false
    var ownerName: String?
    var today: String?
    var stats: WidgetStats = WidgetStats()
    var groups: [WidgetGroup] = []
    /// 明日到期分组（晚档提醒明细）；旧后端不下发时为空数组
    var tomorrowGroups: [WidgetGroup] = []
}

extension TodoWidgetResponse {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        success = try c.decodeIfPresent(Bool.self, forKey: .success) ?? false
        ownerName = try c.decodeIfPresent(String.self, forKey: .ownerName)
        today = try c.decodeIfPresent(String.self, forKey: .today)
        stats = try c.decodeIfPresent(WidgetStats.self, forKey: .stats) ?? WidgetStats()
        groups = try c.decodeIfPresent([WidgetGroup].self, forKey: .groups) ?? []
        tomorrowGroups = try c.decodeIfPresent([WidgetGroup].self, forKey: .tomorrowGroups) ?? []
    }
}

struct WidgetStats: Codable {
    var total: Int = 0
    var done: Int = 0
    var pending: Int = 0
    var overdue: Int = 0
    var memo: Int = 0
    var today: Int = 0
    var tomorrow: Int = 0
}

extension WidgetStats {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        total = try c.decodeIfPresent(Int.self, forKey: .total) ?? 0
        done = try c.decodeIfPresent(Int.self, forKey: .done) ?? 0
        pending = try c.decodeIfPresent(Int.self, forKey: .pending) ?? 0
        overdue = try c.decodeIfPresent(Int.self, forKey: .overdue) ?? 0
        memo = try c.decodeIfPresent(Int.self, forKey: .memo) ?? 0
        today = try c.decodeIfPresent(Int.self, forKey: .today) ?? 0
        tomorrow = try c.decodeIfPresent(Int.self, forKey: .tomorrow) ?? 0
    }
}

struct WidgetGroup: Codable {
    let id: Int64
    var title: String = ""
    var dueLabel: String = ""
    var overdue: Bool = false
    var recurring: Bool = false
    var collapsible: Bool = false
    /// 共享分类任务，标题前显示人群图标
    var shared: Bool = false
    /// 投影祖先壳（别人个人树主任务）：只读、标题加锁
    var ghost: Bool = false
    var ownDueLabel: String = ""
    var children: [WidgetItem] = []
}

extension WidgetGroup {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        // id 为主键，缺失属数据异常，保持强制解码
        id = try c.decode(Int64.self, forKey: .id)
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        dueLabel = try c.decodeIfPresent(String.self, forKey: .dueLabel) ?? ""
        overdue = try c.decodeIfPresent(Bool.self, forKey: .overdue) ?? false
        recurring = try c.decodeIfPresent(Bool.self, forKey: .recurring) ?? false
        collapsible = try c.decodeIfPresent(Bool.self, forKey: .collapsible) ?? false
        shared = try c.decodeIfPresent(Bool.self, forKey: .shared) ?? false
        ghost = try c.decodeIfPresent(Bool.self, forKey: .ghost) ?? false
        ownDueLabel = try c.decodeIfPresent(String.self, forKey: .ownDueLabel) ?? ""
        children = try c.decodeIfPresent([WidgetItem].self, forKey: .children) ?? []
    }
}

struct WidgetItem: Codable {
    let id: Int64
    var title: String = ""
    /// 祖先标题链（不含顶层分组、不含自身）
    var path: [String] = []
    var dueLabel: String = ""
    var ownDueLabel: String = ""
    var overdue: Bool = false
    var shared: Bool = false
}

extension WidgetItem {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int64.self, forKey: .id)
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        path = try c.decodeIfPresent([String].self, forKey: .path) ?? []
        dueLabel = try c.decodeIfPresent(String.self, forKey: .dueLabel) ?? ""
        ownDueLabel = try c.decodeIfPresent(String.self, forKey: .ownDueLabel) ?? ""
        overdue = try c.decodeIfPresent(Bool.self, forKey: .overdue) ?? false
        shared = try c.decodeIfPresent(Bool.self, forKey: .shared) ?? false
    }
}

// MARK: - 勾选与提醒动作响应

/// `PUT /api/todo/:id/done` 响应
struct DoneResponse: Decodable {
    var success: Bool = false
    var message: String?
    var cloned: Bool = false
    var nextId: Int64?
    var nextDue: String?

    // 纯 Decodable + 手写 init 后编译器不再隐式合成 CodingKeys，需显式声明
    enum CodingKeys: String, CodingKey {
        case success, message, cloned, nextId, nextDue
    }
}

extension DoneResponse {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        success = try c.decodeIfPresent(Bool.self, forKey: .success) ?? false
        message = try c.decodeIfPresent(String.self, forKey: .message)
        cloned = try c.decodeIfPresent(Bool.self, forKey: .cloned) ?? false
        nextId = try c.decodeIfPresent(Int64.self, forKey: .nextId)
        nextDue = try c.decodeIfPresent(String.self, forKey: .nextDue)
    }
}

/// `PUT .../reminder/:action` 响应
struct ReminderActionResponse: Decodable {
    var success: Bool = false
    var message: String?
    var count: Int = 0

    enum CodingKeys: String, CodingKey {
        case success, message, count
    }
}

extension ReminderActionResponse {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        success = try c.decodeIfPresent(Bool.self, forKey: .success) ?? false
        message = try c.decodeIfPresent(String.self, forKey: .message)
        count = try c.decodeIfPresent(Int.self, forKey: .count) ?? 0
    }
}

/// 后端通用错误体 `{success:false, message}`
struct ErrorResponse: Decodable {
    var success: Bool = false
    var message: String?

    enum CodingKeys: String, CodingKey {
        case success, message
    }
}

extension ErrorResponse {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        success = try c.decodeIfPresent(Bool.self, forKey: .success) ?? false
        message = try c.decodeIfPresent(String.self, forKey: .message)
    }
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
