import Foundation
import Combine
import UserNotifications

/// 任务级本地闹钟调度：以 UNCalendarNotificationTrigger 替代 Android AlarmManager，
/// 存储与错误文案对齐 `TaskAlarmScheduler`/`TaskAlarmStore`。
@MainActor
final class AlarmScheduler: ObservableObject, AlarmBridging {
    static let shared = AlarmScheduler()

    /// 通知分类，动作按钮在 registerCategories() 注册
    static let categoryID = "todo_task_alarm"
    /// userInfo 键：本地存储主键 / 闹钟全量 JSON 快照
    static let userInfoKey = "task_alarm_key"
    static let userInfoJSON = "alarm_json"
    /// 贪睡默认延迟（秒），对齐 Android SNOOZE_DELAY_MS = 5 分钟
    static let snoozeDelay: TimeInterval = 5 * 60

    private let store: AlarmStore
    private let defaults: SharedStoring
    private let center: UNUserNotificationCenter
    /// 通知授权缓存：同步桥方法不能 await 权限查询，由 App 启动/回前台刷新
    private(set) var notificationsAuthorized = false

    init(store: AlarmStore = AlarmStore(),
         defaults: SharedStoring = SharedStore(),
         center: UNUserNotificationCenter = .current()) {
        self.store = store
        self.defaults = defaults
        self.center = center
    }

    // MARK: - 授权缓存

    func refreshAuthorization() async {
        let settings = await withCheckedContinuation { continuation in
            center.getNotificationSettings { continuation.resume(returning: $0.authorizationStatus) }
        }
        notificationsAuthorized = (settings == .authorized || settings == .provisional)
    }

    // MARK: - 通知分类（动作按钮由系统在通知上直接渲染）

    /// 动作标识，对齐计划口径 alarm.stop / alarm.snooze / alarm.complete
    static let actionStop = "alarm.stop"
    static let actionSnooze = "alarm.snooze"
    static let actionComplete = "alarm.complete"

    /// 注册闹钟通知分类（幂等，App 启动调用）
    func registerCategories() {
        let stop = UNNotificationAction(identifier: Self.actionStop, title: "停止", options: .destructive)
        let snooze = UNNotificationAction(identifier: Self.actionSnooze, title: "再等一会", options: [])
        let complete = UNNotificationAction(identifier: Self.actionComplete, title: "完成", options: [])
        let category = UNNotificationCategory(
            identifier: Self.categoryID,
            actions: [stop, snooze, complete],
            intentIdentifiers: [],
            options: []
        )
        center.setNotificationCategories([category])
    }

    /// 从通知 userInfo 还原闹钟：优先查本地存储（最新数据），
    /// 记录已被过期清理时回退通知内嵌快照（对齐 Android EXTRA_ALARM_JSON）。
    func alarm(from userInfo: [AnyHashable: Any]) -> StoredTaskAlarm? {
        if let key = userInfo[Self.userInfoKey] as? String, let stored = store.find(key: key) {
            return stored
        }
        guard let raw = userInfo[Self.userInfoJSON] as? String,
              let data = raw.data(using: .utf8),
              let alarm = try? JSONCoders.apiDecoder.decode(StoredTaskAlarm.self, from: data) else {
            return nil
        }
        return alarm
    }

    // MARK: - AlarmBridging（JS 同步桥）

    func upsertFromJSON(_ raw: String) -> String {
        guard let payload = try? JSONCoders.apiDecoder.decode(WebTaskAlarm.self, from: Data(raw.utf8)) else {
            return "本地闹钟数据无效"
        }
        return upsert(
            baseUrl: AppConfig.getBaseURL(store: defaults).absoluteString,
            todoID: payload.id,
            title: payload.title,
            dueDate: payload.dueDate,
            minute: payload.minute,
            children: payload.children.map {
                TaskAlarmChild(id: $0.id, title: $0.title, dueDate: $0.dueDate, done: $0.done)
            },
            childDue: payload.childDue,
            priority: payload.priority,
            category: payload.category,
            recurrence: payload.recurrence,
            sharedCat: payload.sharedCat
        )
    }

    func minuteOf(todoID: String) -> Int {
        let baseURL = normalizedBaseURL()
        let key = StoredTaskAlarm.taskAlarmKey(baseUrl: baseURL, todoId: todoID)
        return store.find(key: key)?.minute ?? -1
    }

    func cancel(todoID: String) {
        let baseURL = normalizedBaseURL()
        let key = StoredTaskAlarm.taskAlarmKey(baseUrl: baseURL, todoId: todoID)
        guard let alarm = store.find(key: key) else { return }
        cancelStored(alarm)
    }

    func reconcile(_ raw: String) {
        guard let payload = try? JSONCoders.apiDecoder.decode(WebTaskAlarmSync.self, from: Data(raw.utf8)) else {
            return
        }
        pruneExpired()
        let baseURL = normalizedBaseURL()
        // 同 id 重复时保留首条（网页正常不会下发重复键，uniquingKeysWith 仅为防 trap 兜底）
        let byKey = Dictionary(
            payload.tasks.map {
                (StoredTaskAlarm.taskAlarmKey(baseUrl: baseURL, todoId: $0.id), $0)
            },
            uniquingKeysWith: { first, _ in first }
        )
        let now = Date()

        // ① 服务端带闹钟且未过期的任务 upsert 并注册；过期的删本地旧记录
        for task in payload.tasks {
            guard let alarmMinute = task.alarmMinute, !task.done, !task.dueDate.isEmpty else { continue }
            let key = StoredTaskAlarm.taskAlarmKey(baseUrl: baseURL, todoId: task.id)
            guard let trigger = AlarmRules.triggerDate(dueDate: task.dueDate, minute: alarmMinute) else {
                if let stale = store.find(key: key) { cancelStored(stale) }
                continue
            }
            if trigger <= now {
                if let stale = store.find(key: key) { cancelStored(stale) }
                continue
            }
            let alarm = store.upsert(
                baseUrl: baseURL,
                todoId: task.id,
                title: task.title.isEmpty ? "待办提醒" : String(task.title.prefix(120)),
                dueDate: task.dueDate,
                minute: alarmMinute,
                children: task.children.map {
                    TaskAlarmChild(id: $0.id, title: $0.title, dueDate: $0.dueDate, done: $0.done)
                },
                childDue: task.childDue,
                priority: task.priority,
                category: task.category,
                recurrence: task.recurrence,
                sharedCat: task.sharedCat
            )
            schedule(alarm, trigger: trigger)
        }

        // ② 本地有、但已不该存在的记录：full 缺席 / done / 无日期 / 闹钟被取消 → 删除
        for stored in store.list()
        where stored.baseUrl == baseURL && !AlarmRules.isSnooze(stored) {
            let task = byKey[stored.key]
            let gone: Bool
            if let task {
                gone = task.done || task.dueDate.isEmpty || task.alarmMinute == nil
            } else {
                gone = payload.full
            }
            if gone { cancelStored(stored) }
        }

        // ③ 取消未触发的贪睡：原任务已完成 / 闹钟被移除（full 缺席同取消）
        for snooze in store.list()
        where snooze.baseUrl == baseURL && AlarmRules.isSnooze(snooze) {
            let originalID = AlarmRules.stripSnooze(snooze.todoId)
            let originalKey = StoredTaskAlarm.taskAlarmKey(baseUrl: baseURL, todoId: originalID)
            let original = byKey[originalKey]
            let cancel: Bool
            if let original {
                cancel = original.done || original.alarmMinute == nil
            } else {
                cancel = payload.full
            }
            if cancel { cancelStored(snooze) }
        }
    }

    // MARK: - upsert / 取消 / 列表

    /// 返回 "ok" 或与 Android 逐句一致的中文错误
    func upsert(
        baseUrl: String,
        todoID: String,
        title: String,
        dueDate: String,
        minute: Int,
        children: [TaskAlarmChild] = [],
        childDue: Bool = false,
        priority: Int? = nil,
        category: String? = nil,
        recurrence: String? = nil,
        sharedCat: Bool = false
    ) -> String {
        let normalizedBase = baseUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let trigger = AlarmRules.triggerDate(dueDate: dueDate, minute: minute)
        if let error = AlarmRules.validationError(
            notificationsAuthorized: notificationsAuthorized,
            todoID: todoID,
            title: title,
            minute: minute,
            triggerDate: trigger,
            now: Date()
        ) {
            return error
        }
        let alarm = store.upsert(
            baseUrl: normalizedBase,
            todoId: todoID,
            title: String(title.prefix(120)),
            dueDate: dueDate,
            minute: minute,
            children: children,
            childDue: childDue,
            priority: priority,
            category: category,
            recurrence: recurrence,
            sharedCat: sharedCat
        )
        schedule(alarm, trigger: trigger!)
        return "ok"
    }

    /// 删除所有触发时间已过（或无法解析）的本地闹钟，含贪睡瞬态
    func pruneExpired(now: Date = Date()) {
        for alarm in store.list() {
            let trigger = AlarmRules.triggerDate(dueDate: alarm.dueDate, minute: alarm.minute)
            if trigger == nil || trigger! <= now {
                cancelStored(alarm)
            }
        }
    }

    /// 打开闹钟管理先清过期，再按日期/分钟排序列出待响项（含未触发的贪睡）
    func listAlarms() -> [StoredTaskAlarm] {
        pruneExpired()
        return store.list().sorted { lhs, rhs in
            if lhs.dueDate != rhs.dueDate { return lhs.dueDate < rhs.dueDate }
            return lhs.minute < rhs.minute
        }
    }

    func deleteAlarm(key: String) {
        if let alarm = store.find(key: key) {
            cancelStored(alarm)
        }
    }

    /// 贪睡：本次停铃，注册 delay 后触发的本地瞬态闹钟（不写服务端）
    func snooze(_ alarm: StoredTaskAlarm, delay: TimeInterval = AlarmScheduler.snoozeDelay) {
        guard notificationsAuthorized else { return }
        let triggerAt = Date().addingTimeInterval(delay)
        let components = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: triggerAt)
        let dateFormatter = DateFormatter()
        dateFormatter.locale = Locale(identifier: "en_US_POSIX")
        dateFormatter.dateFormat = "yyyy-MM-dd"
        let dueDate = dateFormatter.string(from: triggerAt)
        let minute = (components.hour ?? 0) * 60 + (components.minute ?? 0)
        let originalID = AlarmRules.stripSnooze(alarm.todoId)
        let stored = store.upsert(
            baseUrl: alarm.baseUrl,
            todoId: AlarmRules.snoozeTodoID(originalTodoID: originalID),
            title: alarm.title,
            dueDate: dueDate,
            minute: minute,
            children: alarm.children,
            childDue: alarm.childDue,
            priority: alarm.priority,
            category: alarm.category,
            recurrence: nil,
            sharedCat: false
        )
        let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
        schedule(stored, trigger: trigger, components: components)
    }

    /// 到点触发后的留痕：写最近响铃时间（供每日提醒 5 分钟避让）+ 删记录 + 清通知。
    /// 记录可能已被 pruneExpired 清理，lastFire 仍无条件写入，不依赖记录存在。
    func markFired(key: String) {
        let alarm = store.find(key: key)
        defaults.set(Date().timeIntervalSince1970, for: SharedKey.alarmLastFire)
        store.remove(key: key)
        center.removePendingNotificationRequests(withIdentifiers: [key])
        center.removeDeliveredNotifications(withIdentifiers: [key])
        if let alarm {
            AppLog.d("Alarm", "闹钟已响铃：\(alarm.title)")
        }
    }

    /// 重装/权限恢复后按存储重建全部待响通知
    func rescheduleAll() {
        for alarm in store.list() {
            guard let trigger = AlarmRules.triggerDate(dueDate: alarm.dueDate, minute: alarm.minute),
                  trigger > Date() else {
                cancelStored(alarm)
                continue
            }
            schedule(alarm, trigger: trigger)
        }
    }

    // MARK: - 私有

    private func normalizedBaseURL() -> String {
        AppConfig.getBaseURL(store: defaults).absoluteString
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    }

    private func cancelStored(_ alarm: StoredTaskAlarm) {
        center.removePendingNotificationRequests(withIdentifiers: [alarm.key])
        center.removeDeliveredNotifications(withIdentifiers: [alarm.key])
        store.remove(key: alarm.key)
    }

    private func schedule(_ alarm: StoredTaskAlarm, trigger date: Date) {
        let components = Calendar.current.dateComponents(
            [.year, .month, .day, .hour, .minute], from: date
        )
        let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
        schedule(alarm, trigger: trigger, components: components)
    }

    private func schedule(_ alarm: StoredTaskAlarm,
                          trigger: UNCalendarNotificationTrigger,
                          components: DateComponents) {
        let content = UNMutableNotificationContent()
        content.title = alarm.title
        content.body = bodyText(alarm)
        // 声音跟随「我的」页铃声配置；无声档为 nil（通知静默，响铃页仅震动）
        content.sound = AlarmSoundChoice.current(store: defaults).notificationSound()
        content.categoryIdentifier = Self.categoryID
        // 全量快照随通知携带：App 未运行期间记录可能已被过期清理，响应时据此兜底还原
        let snapshot = (try? JSONCoders.apiEncoder.encode(alarm))
            .flatMap { String(data: $0, encoding: .utf8) }
        content.userInfo = [
            Self.userInfoKey: alarm.key,
            Self.userInfoJSON: snapshot ?? "",
            "base_url": alarm.baseUrl,
            "todo_id": alarm.todoId
        ]
        let request = UNNotificationRequest(
            identifier: alarm.key, content: content, trigger: trigger
        )
        center.add(request) { [weak self] error in
            // 调度失败回滚存储，对齐 Android schedule 抛错后 remove
            if let error {
                AppLog.e("Alarm", "通知调度失败：\(error.localizedDescription)")
                Task { @MainActor in self?.store.remove(key: alarm.key) }
            }
        }
    }

    private func bodyText(_ alarm: StoredTaskAlarm) -> String {
        let hour = String(format: "%02d", alarm.minute / 60)
        let minute = String(format: "%02d", alarm.minute % 60)
        return "\(alarm.dueDate) \(hour):\(minute)"
    }
}

// MARK: - 网页 reconcile/set 载荷（对齐 Android WebTaskAlarm 系列）
// 宽松解码同 TodoModels：纯 Decodable + 显式 CodingKeys + extension init(decodeIfPresent)。

private struct WebTaskChild: Decodable {
    let id: String
    var title: String = ""
    var dueDate: String?
    var done: Bool = false

    enum CodingKeys: String, CodingKey {
        case id, title, dueDate, done
    }
}

private extension WebTaskChild {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        dueDate = try c.decodeIfPresent(String.self, forKey: .dueDate)
        done = try c.decodeIfPresent(Bool.self, forKey: .done) ?? false
    }
}

private struct WebTaskAlarm: Decodable {
    let id: String
    var title: String = ""
    var dueDate: String = ""
    var minute: Int = 0
    var done: Bool = false
    var children: [WebTaskChild] = []
    var childDue: Bool = false
    var priority: Int?
    var category: String?
    var recurrence: String?
    var sharedCat: Bool = false
    var alarmMinute: Int?

    enum CodingKeys: String, CodingKey {
        case id, title, dueDate, minute, done, children, childDue
        case priority, category, recurrence, sharedCat, alarmMinute
    }
}

private extension WebTaskAlarm {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        dueDate = try c.decodeIfPresent(String.self, forKey: .dueDate) ?? ""
        minute = try c.decodeIfPresent(Int.self, forKey: .minute) ?? 0
        done = try c.decodeIfPresent(Bool.self, forKey: .done) ?? false
        children = try c.decodeIfPresent([WebTaskChild].self, forKey: .children) ?? []
        childDue = try c.decodeIfPresent(Bool.self, forKey: .childDue) ?? false
        priority = try c.decodeIfPresent(Int.self, forKey: .priority)
        category = try c.decodeIfPresent(String.self, forKey: .category)
        recurrence = try c.decodeIfPresent(String.self, forKey: .recurrence)
        sharedCat = try c.decodeIfPresent(Bool.self, forKey: .sharedCat) ?? false
        alarmMinute = try c.decodeIfPresent(Int.self, forKey: .alarmMinute)
    }
}

private struct WebTaskAlarmSync: Decodable {
    var tasks: [WebTaskAlarm] = []
    var full: Bool = false

    enum CodingKeys: String, CodingKey {
        case tasks, full
    }
}

private extension WebTaskAlarmSync {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        tasks = try c.decodeIfPresent([WebTaskAlarm].self, forKey: .tasks) ?? []
        full = try c.decodeIfPresent(Bool.self, forKey: .full) ?? false
    }
}
