import Foundation

/// 闹钟携带的第一子层级子任务快照（随网页 reconcile 刷新），对齐 Android `TaskAlarmChild`。
struct TaskAlarmChild: Codable, Equatable {
    let id: String
    var title: String
    var dueDate: String?
    var done: Bool
}

/// 任务级本地闹钟记录；仅保存在本机，事实源在服务端 alarm_minute。
/// 字段与 Android `StoredTaskAlarm` 一一对应，蛇形 JSON 经 JSONCoders 转换。
struct StoredTaskAlarm: Codable, Equatable {
    var baseUrl: String
    var todoId: String
    var title: String
    var dueDate: String
    var minute: Int
    var requestCode: Int
    var children: [TaskAlarmChild] = []
    var childDue: Bool = false
    var priority: Int?
    var category: String?
    var recurrence: String?
    var sharedCat: Bool = false

    var key: String { Self.taskAlarmKey(baseUrl: baseUrl, todoId: todoId) }

    static func taskAlarmKey(baseUrl: String, todoId: String) -> String {
        "\(baseUrl)|\(todoId)"
    }
}

/// 任务闹钟本地存储：全部记录序列化为一条 JSON 存共享存储，作为通知调度的运行时注册数据。
final class AlarmStore {
    static let storageKey = "task_alarms"
    static let firstRequestCode = 30000

    /// 贪睡瞬态闹钟的 todoId 前缀：与服务端任务闹钟区分，reconcile 不对账
    static let snoozePrefix = "__snooze__"

    private let store: SharedStoring

    init(store: SharedStoring = SharedStore()) {
        self.store = store
    }

    func list() -> [StoredTaskAlarm] {
        guard let data = store.data(Self.storageKey) else { return [] }
        return (try? JSONCoders.apiDecoder.decode([StoredTaskAlarm].self, from: data)) ?? []
    }

    func find(key: String) -> StoredTaskAlarm? {
        list().first { $0.key == key }
    }

    /// 同 key 覆盖更新；新记录分配递增 requestCode（对齐 Android 30000 起）。
    @discardableResult
    func upsert(
        baseUrl: String,
        todoId: String,
        title: String,
        dueDate: String,
        minute: Int,
        children: [TaskAlarmChild] = [],
        childDue: Bool = false,
        priority: Int? = nil,
        category: String? = nil,
        recurrence: String? = nil,
        sharedCat: Bool = false
    ) -> StoredTaskAlarm {
        var current = list()
        let key = StoredTaskAlarm.taskAlarmKey(baseUrl: baseUrl, todoId: todoId)
        if let index = current.firstIndex(where: { $0.key == key }) {
            current[index].title = title
            current[index].dueDate = dueDate
            current[index].minute = minute
            current[index].children = children
            current[index].childDue = childDue
            current[index].priority = priority
            current[index].category = category
            current[index].recurrence = recurrence
            current[index].sharedCat = sharedCat
            save(current)
            return current[index]
        }
        let requestCode = (current.map(\.requestCode).max() ?? (Self.firstRequestCode - 1)) + 1
        let alarm = StoredTaskAlarm(
            baseUrl: baseUrl,
            todoId: todoId,
            title: title,
            dueDate: dueDate,
            minute: minute,
            requestCode: requestCode,
            children: children,
            childDue: childDue,
            priority: priority,
            category: category,
            recurrence: recurrence,
            sharedCat: sharedCat
        )
        current.append(alarm)
        save(current)
        return alarm
    }

    func remove(key: String) {
        save(list().filter { $0.key != key })
    }

    private func save(_ alarms: [StoredTaskAlarm]) {
        guard let data = try? JSONCoders.apiEncoder.encode(alarms) else { return }
        store.set(data, for: Self.storageKey)
    }
}
