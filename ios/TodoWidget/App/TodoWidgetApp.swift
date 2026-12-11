import SwiftUI
import UserNotifications

/// 主 App 入口。挂载全局依赖容器、主题环境，安装崩溃捕获。
@main
struct TodoWidgetApp: App {
    @StateObject private var environment: AppEnvironment
    @StateObject private var themeManager: ThemeManager

    init() {
        CrashReporter.bootstrap()
        AppLog.d("App", "启动")
        let env = AppEnvironment()
        _environment = StateObject(wrappedValue: env)
        _themeManager = StateObject(wrappedValue: ThemeManager(store: env.store))
        // 通知代理与提醒/闹钟分类必须在 App 启动时安装，保证后台/锁屏动作可达
        UNUserNotificationCenter.current().delegate = NotificationDelegate.shared
        // BGTaskScheduler 注册必须在启动完成前
        BackgroundRefreshTask.register()
        Task { @MainActor in
            ReminderScheduler.shared.registerCategories()
            AlarmScheduler.shared.registerCategories()
        }
    }

    var body: some Scene {
        WindowGroup {
            AppRootView()
                .environmentObject(environment)
                .environmentObject(themeManager)
                .environment(\.appColors, themeManager.colors)
                .tint(themeManager.colors.primary)
        }
    }
}
