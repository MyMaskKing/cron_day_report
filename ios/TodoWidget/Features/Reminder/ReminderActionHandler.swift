import Foundation
import UserNotifications
import WidgetKit

/// 提醒动作失败后的补偿队列协议，T19 落地实现；本任务先接线，失败时入队、无实现则仅提示。
protocol ReminderRetryQueuing: AnyObject {
    func enqueueReminderAction(_ action: ReminderAction)
}

/// 通知动作「全部完成 / 放到明天」处理，对齐 Android `ReminderActionWorker`。
/// 单账号口径：固定走 App 登录态 sid，无免密 token 分支。
@MainActor
final class ReminderActionHandler {
    static let shared = ReminderActionHandler()

    private let store: SharedStoring
    private let api: APIClienting
    private let scheduler: ReminderScheduler
    weak var retryQueue: ReminderRetryQueuing?

    init(store: SharedStoring = SharedStore(),
         api: APIClienting = URLSessionAPIClient(),
         scheduler: ReminderScheduler = .shared) {
        self.store = store
        self.api = api
        self.scheduler = scheduler
    }

    /// 供 UNUserNotificationCenterDelegate 调用，按 actionIdentifier 分发
    func handle(identifier: String) async {
        switch identifier {
        case ReminderScheduler.actionComplete:
            await handle(.complete)
        case ReminderScheduler.actionTomorrow:
            await handle(.tomorrow)
        default:
            break
        }
    }

    func handle(_ action: ReminderAction) async {
        let sid = store.string(SharedKey.sid) ?? ""
        guard !sid.isEmpty else {
            scheduler.showActionResult(action: action, success: false, count: 0, error: "登录已失效")
            return
        }
        do {
            let response = try await api.reminderAction(
                baseURL: AppConfig.getBaseURL(store: store),
                sid: sid,
                token: "",
                action: action
            )
            if response.success {
                WidgetCenter.shared.reloadAllTimelines()
                scheduler.showActionResult(action: action, success: true, count: response.count, error: nil)
            } else {
                retryQueue?.enqueueReminderAction(action)
                scheduler.showActionResult(action: action, success: false, count: 0, error: response.message)
            }
        } catch {
            // 断网等失败：交补偿队列（T19），先给出失败提示
            retryQueue?.enqueueReminderAction(action)
            scheduler.showActionResult(
                action: action, success: false, count: 0,
                error: (error as? APIError)?.errorDescription ?? error.localizedDescription
            )
        }
    }
}

/// 系统通知中心代理：承接提醒动作按钮与闹钟通知，分别转发给对应处理器。
final class NotificationDelegate: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationDelegate()

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        Task { @MainActor in
            // 闹钟通知（含三动作与点击本体）优先承接；否则走每日提醒动作
            if handleAlarmResponse(response, completion: completionHandler) { return }
            let identifier = response.actionIdentifier
            if identifier == ReminderScheduler.actionComplete
                || identifier == ReminderScheduler.actionTomorrow {
                await ReminderActionHandler.shared.handle(identifier: identifier)
            }
            completionHandler()
        }
    }

    /// 前台收到通知：闹钟走响铃页（不弹 banner），其余正常横幅展示
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        let alarmOptions = await MainActor.run {
            alarmPresentationOptions(for: notification)
        }
        if let alarmOptions {
            return alarmOptions
        }
        return [.banner, .list, .sound]
    }
}
