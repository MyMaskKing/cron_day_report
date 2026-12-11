import Foundation

/// 闹钟纯规则层：时间换算、入参校验、完成目标展开、贪睡前缀。
/// 不依赖 UserNotifications，全部可单测；对齐 Android `TaskAlarmScheduler` 的判定口径。
enum AlarmRules {
    /// 贪睡瞬态闹钟的 todoId 前缀
    static let snoozePrefix = "__snooze__"

    /// 截止日（yyyy-MM-dd）+ 分钟数 → 本机时区触发时刻；无法解析返回 nil。
    static func triggerDate(dueDate: String, minute: Int) -> Date? {
        let dateFormatter = DateFormatter()
        dateFormatter.locale = Locale(identifier: "en_US_POSIX")
        dateFormatter.dateFormat = "yyyy-MM-dd"
        guard let day = dateFormatter.date(from: dueDate) else { return nil }
        var components = Calendar.current.dateComponents([.year, .month, .day], from: day)
        components.hour = minute / 60
        components.minute = minute % 60
        components.second = 0
        return Calendar.current.date(from: components)
    }

    /// upsert 入参校验，返回 nil 表示通过；否则返回与 Android 逐句一致的中文错误。
    static func validationError(
        notificationsAuthorized: Bool,
        todoID: String,
        title: String,
        minute: Int,
        triggerDate: Date?,
        now: Date
    ) -> String? {
        // iOS 无「精确闹钟」授权项，这里对应系统通知权限未授予
        if !notificationsAuthorized { return "请先在系统设置中允许精确闹钟" }
        if todoID.trimmingCharacters(in: .whitespaces).isEmpty { return "任务标识无效" }
        if title.trimmingCharacters(in: .whitespaces).isEmpty { return "任务标题不能为空" }
        if !(0...1439).contains(minute) { return "闹钟时间无效" }
        if triggerDate == nil { return "截止日期无效" }
        if triggerDate! <= now { return "提醒时间已过，请重新选择时间" }
        return nil
    }

    /// 闹钟页「完成」要勾选的任务 id：
    /// childDue 时只取最早到期的一个未完成子任务（无日期排后、再按 id）；
    /// 否则取全部未完成子任务，没有子任务时勾任务本身；贪睡 id 去前缀还原；非数字返回空。
    static func completeTargetIds(_ alarm: StoredTaskAlarm) -> [Int64] {
        if alarm.childDue {
            let earliest = alarm.children
                .filter { !$0.done }
                .sorted { lhs, rhs in
                    let lhsNil = lhs.dueDate == nil
                    let rhsNil = rhs.dueDate == nil
                    if lhsNil != rhsNil { return rhsNil }
                    if lhs.dueDate != rhs.dueDate { return (lhs.dueDate ?? "") < (rhs.dueDate ?? "") }
                    return lhs.id < rhs.id
                }
                .first
            if let id = earliest?.id, let value = Int64(id) { return [value] }
            return []
        }
        let pendingChildren = alarm.children
            .filter { !$0.done }
            .compactMap { Int64($0.id) }
        if !pendingChildren.isEmpty { return pendingChildren }
        let originalID = alarm.todoId.replacingOccurrences(of: snoozePrefix, with: "")
        return Int64(originalID).map { [$0] } ?? []
    }

    static func isSnooze(_ alarm: StoredTaskAlarm) -> Bool {
        alarm.todoId.hasPrefix(snoozePrefix)
    }

    static func snoozeTodoID(originalTodoID: String) -> String {
        snoozePrefix + originalTodoID
    }

    static func stripSnooze(_ todoID: String) -> String {
        todoID.replacingOccurrences(of: snoozePrefix, with: "")
    }
}
