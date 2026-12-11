import Foundation
import UserNotifications
import WidgetKit

/// 每日早晚提醒调度。对齐 Android `ReminderNotifier` 的 check 模型：
/// App 启动/回前台/后台刷新时判断时间窗，实时拉取待办、有候选才发，当日同档不重发。
/// 固定时间口径（reminder_config.xml）：早 08:30、晚 21:00，用户不可配。
@MainActor
final class ReminderScheduler {
    static let shared = ReminderScheduler()

    // MARK: - 常量（逐字对齐 Android）

    static let morningHour = 8
    static let morningMinute = 30
    static let eveningHour = 21
    static let eveningMinute = 0

    /// 任务闹钟响铃后的避让窗口（秒），窗口内不发每日提醒
    static let fireGuardInterval: TimeInterval = 5 * 60

    static let typeMorning = "morning"
    static let typeEvening = "evening"

    // 通知/分类标识
    static let idMorning = "reminder_morning"
    static let idEvening = "reminder_evening"
    static let idTest = "reminder_test"
    static let idCustomTest = "reminder_custom_test"
    static let idActionComplete = "reminder_action_complete"
    static let idActionTomorrow = "reminder_action_tomorrow"

    static let categoryBoth = "todo_reminder"
    static let categoryCompleteOnly = "todo_reminder_complete"
    static let actionComplete = "reminder.complete"
    static let actionTomorrow = "reminder.tomorrow"

    private let store: SharedStoring
    private let api: APIClienting
    private let center: UNUserNotificationCenter

    init(store: SharedStoring = SharedStore(),
         api: APIClienting = URLSessionAPIClient(),
         center: UNUserNotificationCenter = .current()) {
        self.store = store
        self.api = api
        self.center = center
    }

    // MARK: - 注册与权限

    /// 注册通知分类（幂等，App 启动调用）
    func registerCategories() {
        let complete = UNNotificationAction(
            identifier: Self.actionComplete, title: "全部完成",
            options: []
        )
        let tomorrow = UNNotificationAction(
            identifier: Self.actionTomorrow, title: "放到明天",
            options: []
        )
        let both = UNNotificationCategory(
            identifier: Self.categoryBoth,
            actions: [complete, tomorrow],
            intentIdentifiers: [], options: []
        )
        let completeOnly = UNNotificationCategory(
            identifier: Self.categoryCompleteOnly,
            actions: [complete],
            intentIdentifiers: [], options: []
        )
        center.setNotificationCategories([both, completeOnly])
    }

    /// 显式入口（测试通知/闹钟）才申请权限，启动不弹
    func requestAuthorization() async -> Bool {
        do {
            let granted = try await center.requestAuthorization(options: [.alert, .sound, .badge])
            store.set(true, for: SharedKey.notificationPermissionRequested)
            return granted
        } catch {
            AppLog.e("Reminder", "通知权限申请失败：\(error.localizedDescription)")
            return false
        }
    }

    func isAuthorized() async -> Bool {
        await withCheckedContinuation { continuation in
            center.getNotificationSettings { settings in
                continuation.resume(returning: settings.authorizationStatus == .authorized
                    || settings.authorizationStatus == .provisional)
            }
        }
    }

    // MARK: - 每日检查

    /// 周期检查：时间窗 + 当日去重 + 闹钟避让 + 实时拉数。无候选不发也不标记，等下次补发。
    func check(now: Date = Date()) async {
        guard !(store.string(SharedKey.sid) ?? "").isEmpty else { return }
        guard await isAuthorized() else { return }

        let type = reminderType(now: now)
        let today = dateString(now)
        // 当日已发；或尚未到早档时刻
        guard let type else { return }
        if store.string(SharedKey.reminderSentDate(type)) == today { return }

        // 闹钟 5 分钟避让：本次跳过且不标记，等下一次检查补发
        let lastFire = store.double(SharedKey.alarmLastFire)
        if lastFire > 0 && now.timeIntervalSince1970 - lastFire < Self.fireGuardInterval { return }

        guard let data = try? await api.fetchTodoWidget(
            baseURL: AppConfig.getBaseURL(store: store),
            sid: store.string(SharedKey.sid) ?? "",
            token: "",
            scope: .all
        ) else { return }

        let owner = store.string(SharedKey.username) ?? ""
        guard let snapshot = ReminderContent.snapshot(data: data, today: today, owner: owner) else { return }

        if type == Self.typeMorning {
            guard let text = ReminderContent.morningText(
                todayCount: snapshot.todayCount, overdueCount: snapshot.overdueCount
            ) else { return }
            let canComplete = snapshot.todayCount > 0 || snapshot.overdueCount > 0
            let canPostpone = snapshot.todayCount > 0
            deliver(
                identifier: Self.idMorning, type: type, today: today, text: text,
                lines: ReminderContent.lines(snapshot.morningGroups),
                canComplete: canComplete, canPostpone: canPostpone
            )
        } else {
            guard let text = ReminderContent.eveningText(
                tomorrowCount: snapshot.tomorrowCount, overdueCount: snapshot.overdueCount
            ) else { return }
            // 逾期组在前、明日组在后；截断时自然先截明日组尾部，逾期优先保留
            deliver(
                identifier: Self.idEvening, type: type, today: today, text: text,
                lines: ReminderContent.lines(snapshot.eveningGroups + snapshot.tomorrowGroups),
                canComplete: snapshot.overdueCount > 0, canPostpone: false
            )
        }
        store.set(today, for: SharedKey.reminderSentDate(type))
    }

    /// 当前时间所属提醒档位：早 08:30–21:00 前为早档，21:00 起为晚档；此前 nil
    private func reminderType(now: Date) -> String? {
        let comps = Calendar.current.dateComponents([.hour, .minute], from: now)
        let minutesOfDay = (comps.hour ?? 0) * 60 + (comps.minute ?? 0)
        let morningStart = Self.morningHour * 60 + Self.morningMinute
        let eveningStart = Self.eveningHour * 60 + Self.eveningMinute
        if minutesOfDay < morningStart { return nil }
        return minutesOfDay >= eveningStart ? Self.typeEvening : Self.typeMorning
    }

    // MARK: - 测试通知（「我的」页入口）

    /// 模拟一次提醒。forceEvening=nil 按真实时间判档；返回 UI 提示文案与是否成功。
    func showTest(forceEvening: Bool?) async -> ReminderTestResult {
        guard await requestAuthorizationOrReject() else {
            return ReminderTestResult(ok: false, message: "请先在系统设置中允许本 App 通知")
        }
        guard !(store.string(SharedKey.sid) ?? "").isEmpty else {
            return ReminderTestResult(ok: false, message: "请先登录后再模拟待办提醒")
        }
        let data: TodoWidgetResponse
        do {
            data = try await api.fetchTodoWidget(
                baseURL: AppConfig.getBaseURL(store: store),
                sid: store.string(SharedKey.sid) ?? "",
                token: "",
                scope: .all
            )
        } catch {
            return ReminderTestResult(ok: false, message: "最新待办刷新失败，请检查网络或登录状态后重试")
        }
        let today = dateString(Date())
        let owner = store.string(SharedKey.username) ?? ""
        guard let snapshot = ReminderContent.snapshot(data: data, today: today, owner: owner) else {
            return ReminderTestResult(ok: false, message: "暂无可模拟的待办提醒数据")
        }
        let isEvening = forceEvening ?? (reminderType(now: Date()) == Self.typeEvening)
        let content = UNMutableNotificationContent()
        content.title = "待办提醒"
        content.sound = .default
        content.threadIdentifier = Self.idTest

        if isEvening {
            let text = ReminderContent.eveningText(
                tomorrowCount: snapshot.tomorrowCount, overdueCount: snapshot.overdueCount
            ) ?? "明日暂无待办，当前也没有逾期"
            content.subtitle = text
            content.body = bodyText(text: text,
                                    lines: ReminderContent.lines(snapshot.eveningGroups + snapshot.tomorrowGroups))
            content.categoryIdentifier = categoryID(
                canComplete: snapshot.overdueCount > 0, canPostpone: false
            ) ?? ""
        } else {
            let text = ReminderContent.morningText(
                todayCount: snapshot.todayCount, overdueCount: snapshot.overdueCount
            ) ?? "今日暂无到期或逾期待办"
            content.subtitle = text
            content.body = bodyText(text: text, lines: ReminderContent.lines(snapshot.morningGroups))
            content.categoryIdentifier = categoryID(
                canComplete: snapshot.todayCount > 0 || snapshot.overdueCount > 0,
                canPostpone: snapshot.todayCount > 0
            ) ?? ""
        }
        content.userInfo = ["type": isEvening ? Self.typeEvening : Self.typeMorning, "date": today, "test": true]
        deliverImmediately(identifier: Self.idTest, content: content)
        return ReminderTestResult(ok: true, message: "测试通知已发送")
    }

    /// 自定义内容测试通知：不拉数据、不写已发标记、不带动作按钮
    func showCustomTest(_ raw: String) async -> ReminderTestResult {
        let content = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !content.isEmpty else { return ReminderTestResult(ok: false, message: "内容不能为空") }
        guard await requestAuthorizationOrReject() else {
            return ReminderTestResult(ok: false, message: "请先在系统设置中允许本 App 通知")
        }
        let notification = UNMutableNotificationContent()
        notification.title = "待办提醒"
        notification.body = content
        notification.sound = .default
        notification.threadIdentifier = Self.idCustomTest
        deliverImmediately(identifier: Self.idCustomTest, content: notification)
        return ReminderTestResult(ok: true, message: "测试通知已发送")
    }

    /// 动作执行结果通知（对齐 Android showActionResult）
    func showActionResult(action: ReminderAction, success: Bool, count: Int, error: String?) {
        let text: String
        if !success {
            text = "操作失败" + (error?.isEmpty == false ? "：\(error!)" : "")
        } else if action == .complete {
            text = count > 0 ? "已完成 \(count) 件待办" : "没有需要完成的待办"
        } else {
            text = count > 0 ? "已将 \(count) 件今日待办移到明天" : "没有需要改期的今日待办"
        }
        let content = UNMutableNotificationContent()
        content.title = "待办提醒"
        content.body = text
        content.sound = .default
        let identifier = action == .complete ? Self.idActionComplete : Self.idActionTomorrow
        deliverImmediately(identifier: identifier, content: content)
    }

    /// 撤销早晚两条通知（待投递 + 已展示）
    func cancelReminders() {
        center.removePendingNotificationRequests(withIdentifiers: [Self.idMorning, Self.idEvening])
        center.removeDeliveredNotifications(withIdentifiers: [Self.idMorning, Self.idEvening])
    }

    // MARK: - 私有

    private func requestAuthorizationOrReject() async -> Bool {
        let settings = await withCheckedContinuation { continuation in
            center.getNotificationSettings { continuation.resume(returning: $0.authorizationStatus) }
        }
        if settings == .authorized || settings == .provisional { return true }
        return await requestAuthorization()
    }

    private func deliver(identifier: String, type: String, today: String, text: String,
                         lines: [String], canComplete: Bool, canPostpone: Bool) {
        let content = UNMutableNotificationContent()
        content.title = "待办提醒"
        content.subtitle = text
        content.body = bodyText(text: text, lines: lines)
        content.sound = .default
        content.threadIdentifier = type
        content.userInfo = ["type": type, "date": today]
        if let category = categoryID(canComplete: canComplete, canPostpone: canPostpone) {
            content.categoryIdentifier = category
        }
        deliverImmediately(identifier: identifier, content: content)
    }

    private func deliverImmediately(identifier: String, content: UNNotificationContent) {
        let request = UNNotificationRequest(identifier: identifier, content: content, trigger: nil)
        center.add(request) { error in
            if let error {
                AppLog.e("Reminder", "通知投递失败 \(identifier)：\(error.localizedDescription)")
            }
        }
    }

    private func categoryID(canComplete: Bool, canPostpone: Bool) -> String? {
        if canComplete && canPostpone { return Self.categoryBoth }
        if canComplete { return Self.categoryCompleteOnly }
        return nil
    }

    private func bodyText(text: String, lines: [String]) -> String {
        lines.isEmpty ? text : lines.joined(separator: "\n")
    }

    private func dateString(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }
}
