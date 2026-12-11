import SwiftUI
import UserNotifications

/// 「我的」原生页，对齐 Android `MeScreen` 菜单结构（权限说明按 iOS 平台改写）。
struct MeView: View {
    @EnvironmentObject private var environment: AppEnvironment
    @EnvironmentObject private var themeManager: ThemeManager
    @Environment(\.appColors) private var colors

    let onOpenPath: (String) -> Void
    let onLogout: () -> Void
    let onChangeServer: () -> Void
    let onOpenAlarmManager: () -> Void

    @StateObject private var logExporter = LogExporter()
    @State private var showThemePicker = false
    @State private var showLogShare = false
    @State private var showReminderSheet = false
    @State private var reminderCustomText = ""
    @State private var reminderResultMessage = ""
    @State private var showReminderResult = false
    @State private var notificationAuthorized: Bool?
    @State private var showNoLogHint = false

    private var isLoggedIn: Bool {
        (environment.store.string(SharedKey.sid) ?? "").isNotEmpty
    }

    private var isAdmin: Bool {
        environment.store.string(SharedKey.role) == "admin"
    }

    private var displayName: String {
        environment.store.string(SharedKey.username) ?? ""
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    accountHeader
                    featureGroup
                    localGroup
                    permissionCard
                    logoutButton
                }
                .padding(16)
            }
            .background(colors.background)
            .navigationTitle("我的")
        }
        .sheet(isPresented: $showThemePicker) {
            ThemePicker()
                .environmentObject(themeManager)
                .presentationDetents([.medium])
        }
        .sheet(isPresented: $showLogShare) {
            if let url = logExporter.exportURL {
                ShareSheetView(items: [url])
            }
        }
        .alert("暂无可导出的日志", isPresented: $showNoLogHint) {
            Button("知道了", role: .cancel) {}
        }
        .sheet(isPresented: $showReminderSheet) {
            ReminderTestSheet(customText: $reminderCustomText) { result in
                showReminderSheet = false
                reminderResultMessage = result.message
                showReminderResult = true
            }
        }
        .alert("提示", isPresented: $showReminderResult) {
            Button("知道了", role: .cancel) {}
        } message: {
            Text(reminderResultMessage)
        }
        .onAppear(perform: refreshNotificationStatus)
    }

    // MARK: - 账号

    private var accountHeader: some View {
        HStack(spacing: 12) {
            Image(systemName: "person.crop.circle.fill")
                .font(.system(size: 42))
                .foregroundStyle(colors.primary)
            VStack(alignment: .leading, spacing: 4) {
                Text(isLoggedIn ? (displayName.isEmpty ? "已登录" : displayName) : "未登录")
                    .font(.headline)
                    .foregroundStyle(colors.onSurface)
                if isLoggedIn, isAdmin {
                    Text("管理员")
                        .font(.caption2)
                        .padding(.horizontal, 8).padding(.vertical, 3)
                        .background(colors.secondaryContainer, in: Capsule())
                        .foregroundStyle(colors.onSecondaryContainer)
                } else if !isLoggedIn {
                    Text("请在待办页登录后同步账号信息")
                        .font(.caption)
                        .foregroundStyle(colors.onSurfaceVariant)
                }
            }
            Spacer()
        }
        .padding(16)
        .background(colors.surface, in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(colors.outlineVariant, lineWidth: 1))
    }

    // MARK: - 网页功能入口

    private var featureGroup: some View {
        MeGroup(colors: colors) {
            MeRow(colors: colors, icon: "square.grid.2x2", title: "仪表盘", subtitle: "今日概览与功能入口", divider: true) {
                onOpenPath("/dashboard")
            }
            MeRow(colors: colors, icon: "radar", title: "网站监控", subtitle: "查看定时任务与访问记录", divider: true) {
                onOpenPath("/monitor")
            }
            MeRow(colors: colors, icon: "bell.badge", title: "通知渠道", subtitle: "企业微信 / Webhook / 邮件", divider: true) {
                onOpenPath("/channels")
            }
            MeRow(colors: colors, icon: "gearshape", title: "推送与个人设置", subtitle: "日报推送、个人账号与系统设置", divider: isAdmin) {
                onOpenPath("/settings")
            }
            if isAdmin {
                MeRow(colors: colors, icon: "person.2", title: "用户管理", subtitle: "管理员可用，切换身份/管理用户") {
                    onOpenPath("/admin")
                }
            }
        }
    }

    // MARK: - 本机能力

    private var localGroup: some View {
        MeGroup(colors: colors) {
            MeRow(colors: colors, icon: "paintpalette", title: "主题外观", subtitle: "浅色 / 暗色 / 护眼，随账号同步", divider: true) {
                showThemePicker = true
            }
            MeRow(colors: colors, icon: "clock.badge", title: "模拟待办提醒", subtitle: "预览早档/晚档通知与自定义文案", divider: true) {
                showReminderSheet = true
            }
            MeRow(colors: colors, icon: "alarm", title: "闹钟与铃声", subtitle: "铃声选择、试听与待响闹钟管理", divider: true) {
                onOpenAlarmManager()
            }
            MeRow(colors: colors, icon: "safari", title: "在浏览器中打开", subtitle: "用系统浏览器查看服务页面", divider: true) {
                openInBrowser()
            }
            MeRow(colors: colors, icon: "server.rack", title: "服务器地址", subtitle: environment.baseURL.absoluteString, divider: true) {
                onChangeServer()
            }
            MeRow(colors: colors, icon: "square.and.arrow.up", title: "导出日志", subtitle: "打包诊断日志，便于反馈问题") {
                if logExporter.prepareExport() {
                    showLogShare = true
                } else {
                    showNoLogHint = true
                }
            }
        }
    }

    // MARK: - 通知权限引导（iOS 版权限说明）

    private var permissionCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("通知权限说明")
                .font(.subheadline.bold())
                .foregroundStyle(colors.onSecondaryContainer)
            Text("待办闹钟与每日提醒依赖系统通知。请在系统设置中允许本 App 通知，并开启响亮模式；锁屏点击通知可执行完成、贪睡等操作。")
                .font(.caption)
                .foregroundStyle(colors.onSurfaceVariant)
            HStack {
                if let authorized = notificationAuthorized {
                    Text(authorized ? "当前状态：已授权" : "当前状态：未授权")
                        .font(.caption2)
                        .foregroundStyle(authorized ? Color(hex: 0x16A34A) : colors.error)
                }
                Spacer()
                Button("系统设置") {
                    if let url = URL(string: UIApplication.openSettingsURLString) {
                        UIApplication.shared.open(url)
                    }
                }
                .font(.caption)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(colors.secondaryContainer, in: RoundedRectangle(cornerRadius: 10))
    }

    private var logoutButton: some View {
        Button(role: .destructive) {
            onLogout()
        } label: {
            Label("退出登录", systemImage: "rectangle.portrait.and.arrow.right")
                .font(.body.weight(.medium))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(colors.surface, in: RoundedRectangle(cornerRadius: 14))
                .foregroundStyle(colors.error)
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(colors.outlineVariant, lineWidth: 1))
        }
        .disabled(!isLoggedIn)
        .opacity(isLoggedIn ? 1 : 0.5)
    }

    // MARK: - 动作

    private func openInBrowser() {
        UIApplication.shared.open(environment.baseURL)
    }

    private func refreshNotificationStatus() {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            Task { @MainActor in
                self.notificationAuthorized = (settings.authorizationStatus == .authorized
                    || settings.authorizationStatus == .provisional)
            }
        }
    }
}

// MARK: - 复用组件

struct MeGroup<Content: View>: View {
    let colors: AppColors
    @ViewBuilder var content: () -> Content

    var body: some View {
        VStack(spacing: 0) {
            content()
        }
        .background(colors.surface, in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(colors.outlineVariant, lineWidth: 1))
    }
}

struct MeRow: View {
    let colors: AppColors
    let icon: String
    let title: String
    let subtitle: String
    var divider: Bool = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 16))
                    .foregroundStyle(colors.primary)
                    .frame(width: 34, height: 34)
                    .background(colors.secondaryContainer, in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(colors.onSurface)
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(colors.onSurfaceVariant)
                        .lineLimit(1)
                }
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.caption)
                    .foregroundStyle(colors.onSurfaceVariant.opacity(0.6))
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
        }
        .buttonStyle(.plain)
        .if(divider) { view in
            view.overlay(alignment: .bottom) {
                Divider().background(colors.outlineVariant).padding(.leading, 60)
            }
        }
    }
}

private extension String {
    var isNotEmpty: Bool { !isEmpty }
}
