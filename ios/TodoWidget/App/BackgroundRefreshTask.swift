import BackgroundTasks
import Foundation
import WidgetKit

/// 后台刷新：BGAppRefreshTask 由系统按预算调度（不承诺频率），
/// 执行时重刷全部 Widget timeline、排空补偿队列、补跑每日提醒检查。
/// 对齐 Android RefreshWorker 周期任务的 best-effort 定位。
enum BackgroundRefreshTask {
    /// 与 Info.plist `BGTaskSchedulerPermittedIdentifiers` 严格一致
    static let identifier = "xyz.a10023456.todowidget.refresh"
    /// 建议最早触发间隔（秒），系统仅作提示
    private static let earliestInterval: TimeInterval = 15 * 60

    /// App 启动早期注册（SwiftUI App.init 调用，早于场景建立）。
    /// 保持 nonisolated：注册 API 与 scheduleNext 均不要求主线程，且 App.init 为 nonisolated 上下文。
    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: nil) { task in
            guard let refreshTask = task as? BGAppRefreshTask else {
                task.setTaskCompleted(success: false)
                return
            }
            Task { @MainActor in
                await handle(refreshTask)
            }
        }
        scheduleNext()
    }

    /// 提交下一次后台刷新请求；重复 submit 同 identifier 会替换旧请求
    static func scheduleNext() {
        let request = BGAppRefreshTaskRequest(identifier: identifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: earliestInterval)
        do {
            try BGTaskScheduler.shared.submit(request)
        } catch {
            AppLog.w("Background", "后台刷新调度失败：\(error.localizedDescription)")
        }
    }

    /// 任务体：先排下一次，再并行做三件事，过期或取消即收尾
    @MainActor
    static func handle(_ task: BGAppRefreshTask) async {
        scheduleNext()
        let work = Task {
            WidgetCenter.shared.reloadAllTimelines()
            await RetryQueue.shared.drainNow()
            await ReminderScheduler.shared.check()
        }
        task.expirationHandler = {
            work.cancel()
        }
        _ = await work.result
        task.setTaskCompleted(success: true)
    }
}

/// JS 桥 todoChanged 的 Widget 刷新落地：防抖已在 JSBridgeCoordinator 内完成（800ms），
/// 此处只负责真正调用 WidgetCenter。
final class WidgetCenterReloader: WidgetReloading {
    func reloadWidgetsDebounced() {
        WidgetCenter.shared.reloadAllTimelines()
    }
}
