import Foundation
import SwiftUI
import UserNotifications
import WidgetKit

/// 闹钟「完成」动作断网补偿协议，T19 RetryQueue 落地实现；本任务先接线，失败时入队、无实现则仅记录日志。
protocol AlarmCompleteQueuing: AnyObject {
    func enqueueAlarmComplete(alarm: StoredTaskAlarm)
}

/// 响铃状态机：承接通知响应与响铃页操作，管理循环铃声/震动生命周期与 5 分钟超时。
/// iOS 平台差异：系统通知到点只响一遍内置声音，用户点通知/动作唤起 App 后才由本控制器播放循环铃声。
@MainActor
final class AlarmRingingController: ObservableObject {
    static let shared = AlarmRingingController()

    /// 试听用虚拟任务 id，对齐 Android TEST_ALARM_TODO_ID；不写存储、不调度通知
    static let testAlarmID = "__alarm_test__"
    /// 响铃自动停止时长，对齐 Android RINGING_TIMEOUT_MS = 5 分钟
    static let ringingTimeout: TimeInterval = 5 * 60
    /// 试听通知/示例闹钟的 requestCode，对齐 Android TEST_NOTIFICATION_ID = 29999
    private static let testRequestCode = 29999

    @Published private(set) var currentAlarm: StoredTaskAlarm?

    /// 供 SwiftUI fullScreenCover(item:) 使用的绑定。currentAlarm 保持 private(set) 封装，
    /// 外部经绑定置 nil（手势/编程关闭）统一走 stop() 完整停铃清场，避免绕过音频生命周期；
    /// 按钮路径（stop/snooze/complete）内部 dismiss 经 getter 变化驱动关闭，不会触发此 setter。
    var coverBinding: Binding<StoredTaskAlarm?> {
        Binding(
            get: { self.currentAlarm },
            set: { newValue in
                if newValue == nil { self.stop() }
            }
        )
    }

    private var firedKey: String?
    private let audio = AlarmAudioPlayer()
    private var timeoutTask: Task<Void, Never>?
    private let scheduler: AlarmScheduler
    private let store: SharedStoring
    private let api: APIClienting
    weak var completeQueue: AlarmCompleteQueuing?

    init(scheduler: AlarmScheduler = .shared,
         store: SharedStoring = SharedStore(),
         api: APIClienting = URLSessionAPIClient()) {
        self.scheduler = scheduler
        self.store = store
        self.api = api
    }

    // MARK: - 呈现与停止

    /// 展示响铃页并开始循环铃声；firedKey 为对应通知/存储主键，试听闹钟传 nil。
    func present(_ alarm: StoredTaskAlarm, firedKey: String?) {
        if currentAlarm != nil { stop() }
        currentAlarm = alarm
        self.firedKey = firedKey
        audio.start(AlarmSoundChoice.current(store: store))
        scheduleTimeout()
    }

    /// 停止：停铃、清理记录与通知、关闭响铃页
    func stop() {
        guard let alarm = currentAlarm else { return }
        audio.stop()
        timeoutTask?.cancel()
        if let firedKey, alarm.todoId != Self.testAlarmID {
            scheduler.markFired(key: firedKey)
        }
        dismiss()
    }

    /// 贪睡：测试闹钟仅停铃（对齐 Android 测试闹钟不写贪睡）；真实闹钟清原记录后重排 5 分钟瞬态
    func snooze() {
        guard let alarm = currentAlarm else { return }
        audio.stop()
        timeoutTask?.cancel()
        if alarm.todoId != Self.testAlarmID {
            if let firedKey { scheduler.markFired(key: firedKey) }
            scheduler.snooze(alarm)
        }
        dismiss()
    }

    /// 完成：展开目标 id 逐个勾选，随后按真实闹钟清理记录
    func complete() async {
        guard let alarm = currentAlarm else { return }
        audio.stop()
        timeoutTask?.cancel()
        let targetIDs = AlarmRules.completeTargetIds(alarm)
        if !targetIDs.isEmpty {
            await runComplete(ids: targetIDs, alarm: alarm)
        }
        if let firedKey, alarm.todoId != Self.testAlarmID {
            scheduler.markFired(key: firedKey)
        }
        dismiss()
    }

    /// 通知动作入口（App 可能在后台被唤起，无响铃页）
    func handle(response: UNNotificationResponse) async {
        let userInfo = response.notification.request.content.userInfo
        guard let alarm = scheduler.alarm(from: userInfo) else {
            AppLog.w("Alarm", "通知响应取不到闹钟数据，仅清理通知")
            if let key = userInfo[AlarmScheduler.userInfoKey] as? String {
                scheduler.markFired(key: key)
            }
            return
        }
        let key = userInfo[AlarmScheduler.userInfoKey] as? String
        switch response.actionIdentifier {
        case UNNotificationDismissActionIdentifier:
            // 用户主动划掉通知：不弹响铃页，记录留待 pruneExpired 清理
            dismiss()
        case AlarmScheduler.actionStop:
            audio.stop()
            timeoutTask?.cancel()
            if let key, alarm.todoId != Self.testAlarmID { scheduler.markFired(key: key) }
            dismiss()
        case AlarmScheduler.actionSnooze:
            audio.stop()
            timeoutTask?.cancel()
            if alarm.todoId != Self.testAlarmID {
                if let key { scheduler.markFired(key: key) }
                scheduler.snooze(alarm)
            }
            dismiss()
        case AlarmScheduler.actionComplete:
            await finishWithoutRing(alarm: alarm, key: key)
        default:
            // 点击通知本体：进响铃页循环播放
            present(alarm, firedKey: key)
        }
    }

    /// 「我的」页试听：构造示例任务直接响铃，不落存储
    func presentTestAlarm() {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        let today = formatter.string(from: Date())
        let components = Calendar.current.dateComponents([.hour, .minute], from: Date())
        let alarm = StoredTaskAlarm(
            baseUrl: AppConfig.getBaseURL(store: store).absoluteString,
            todoId: Self.testAlarmID,
            title: "闹钟试听 · 示例任务",
            dueDate: today,
            minute: (components.hour ?? 0) * 60 + (components.minute ?? 0),
            requestCode: Self.testRequestCode,
            children: [
                TaskAlarmChild(id: "1", title: "已完成的子任务", dueDate: nil, done: true),
                TaskAlarmChild(id: "2", title: "待办子任务示例", dueDate: today, done: false),
                TaskAlarmChild(id: "3", title: "再添加一项也可以", dueDate: nil, done: false)
            ],
            childDue: false,
            priority: 1,
            category: nil,
            recurrence: "daily",
            sharedCat: false
        )
        present(alarm, firedKey: nil)
    }

    // MARK: - 私有

    /// 后台完成动作：不呈现响铃页，直接勾选并清理
    private func finishWithoutRing(alarm: StoredTaskAlarm, key: String?) async {
        let targetIDs = AlarmRules.completeTargetIds(alarm)
        if !targetIDs.isEmpty {
            await runComplete(ids: targetIDs, alarm: alarm)
        }
        if let key, alarm.todoId != Self.testAlarmID {
            scheduler.markFired(key: key)
        }
        dismiss()
    }

    private func runComplete(ids: [Int64], alarm: StoredTaskAlarm) async {
        let sid = store.string(SharedKey.sid) ?? ""
        // 单账号口径：固定登录态 sid，无免密 token 分支（与 ReminderActionHandler 一致）
        guard !sid.isEmpty else {
            AppLog.w("Alarm", "完成动作入补偿队列：登录已失效")
            completeQueue?.enqueueAlarmComplete(alarm: alarm)
            return
        }
        let baseURL = URL(string: alarm.baseUrl) ?? AppConfig.getBaseURL(store: store)
        var anyRetryable = false
        for id in ids {
            do {
                _ = try await api.markDone(baseURL: baseURL, sid: sid, token: "", todoID: id)
            } catch let error as APIError {
                // 4xx 永久失败不重试（任务不存在/无权限）；网络错误/5xx 入补偿队列
                if case let .http(status, _, _, _) = error, (400...499).contains(status) {
                    AppLog.w("Alarm", "勾选 \(id) 永久失败：\(error.errorDescription ?? "")")
                } else {
                    anyRetryable = true
                }
            } catch {
                anyRetryable = true
            }
        }
        if anyRetryable {
            completeQueue?.enqueueAlarmComplete(alarm: alarm)
        }
        WidgetCenter.shared.reloadAllTimelines()
    }

    private func scheduleTimeout() {
        timeoutTask?.cancel()
        timeoutTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(Self.ringingTimeout * 1_000_000_000))
            guard !Task.isCancelled else { return }
            AppLog.d("Alarm", "响铃超时自动停止")
            self?.stop()
        }
    }

    private func dismiss() {
        currentAlarm = nil
        firedKey = nil
    }
}

// MARK: - 通知代理闹钟分支（提醒分支见 ReminderActionHandler.swift）

extension NotificationDelegate {
    /// 闹钟通知响应分发；返回 true 表示已承接
    @MainActor
    func handleAlarmResponse(_ response: UNNotificationResponse, completion: @escaping () -> Void) -> Bool {
        guard response.notification.request.content.categoryIdentifier == AlarmScheduler.categoryID else {
            return false
        }
        Task { @MainActor in
            await AlarmRingingController.shared.handle(response: response)
            completion()
        }
        return true
    }

    /// 前台收到闹钟通知：直接弹响铃页循环播放，不再展示系统 banner
    @MainActor
    func alarmPresentationOptions(for notification: UNNotification) -> UNNotificationPresentationOptions? {
        guard notification.request.content.categoryIdentifier == AlarmScheduler.categoryID else {
            return nil
        }
        if let alarm = AlarmScheduler.shared.alarm(from: notification.request.content.userInfo) {
            AlarmRingingController.shared.present(
                alarm,
                firedKey: notification.request.content.userInfo[AlarmScheduler.userInfoKey] as? String
            )
        }
        return []
    }
}
