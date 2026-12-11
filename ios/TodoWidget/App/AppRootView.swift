import SwiftUI
import WebKit

/// App 根视图：底部 TabView + 多 WebView 槽位 + aux 全屏覆盖页 + 原生「我的」。
struct AppRootView: View {
    @EnvironmentObject private var environment: AppEnvironment
    @EnvironmentObject private var themeManager: ThemeManager
    @Environment(\.appColors) private var colors
    @StateObject private var slotStore = WebViewSlotStore()
    @StateObject private var pool = WebViewPool()
    @StateObject private var alarmPicker = AlarmPickController()
    @StateObject private var alarmScheduler = AlarmScheduler()
    @StateObject private var ringing = AlarmRingingController.shared
    @State private var selection: AppTab = .todo
    @State private var showAuxCover = false
    @State private var showServerSheet = false
    @State private var showAlarmManager = false
    @State private var auxPath = "/settings"
    @Environment(\.scenePhase) private var scenePhase

    private var visibleTabs: [AppTab] {
        pool.dashboardEnabled
            ? [.dashboard, .todo, .fund, .weight, .asset, .me]
            : [.todo, .fund, .weight, .asset, .me]
    }

    var body: some View {
        TabView(selection: $selection) {
            ForEach(visibleTabs, id: \.self) { tab in
                rootContent(for: tab)
                    .tabItem {
                        Label(tab.title, systemImage: tab.systemImage)
                    }
                    .tag(tab)
            }
        }
        .tint(colors.primary)
        .onAppear {
            pool.configure(environment: environment)
            installBridgeCallbacks()
            installRetryQueues()
            Task {
                await alarmScheduler.refreshAuthorization()
                await ReminderScheduler.shared.check()
                await RetryQueue.shared.drainNow()
            }
        }
        .onChange(of: scenePhase) { _, phase in
            // 回前台补发每日提醒并刷新通知授权缓存（对齐 Android 打开 App 时 check）
            if phase == .active {
                Task {
                    await alarmScheduler.refreshAuthorization()
                    await ReminderScheduler.shared.check()
                    await RetryQueue.shared.drainNow()
                }
            }
        }
        .onOpenURL { url in
            DeepLinkBus.handle(url, slotStore: slotStore, environment: environment)
        }
        .onChange(of: slotStore.activeSlotKey) { _, newValue in
            if let tab = visibleTabs.first(where: { $0.corePath == newValue }) {
                selection = tab
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: .serverBaseURLDidChange)) { _ in
            pool.reloadAll()
        }
        .sheet(item: $alarmPicker.request) { request in
            AlarmPickerSheet(
                request: request,
                onConfirm: { alarmPicker.confirm(date: $0) },
                onCancel: { alarmPicker.cancel() }
            )
        }
        .sheet(isPresented: $showServerSheet) {
            ServerAddressSheet()
                .environmentObject(environment)
        }
        .fullScreenCover(isPresented: $showAuxCover) {
            auxCover
        }
        .sheet(isPresented: $showAlarmManager) {
            AlarmManagerView()
        }
        .fullScreenCover(item: $ringing.currentAlarm) { alarm in
            AlarmRingingView(alarm: alarm, controller: ringing)
        }
    }

    // MARK: - 非核心页全屏覆盖（/settings /monitor 等）

    private var auxCover: some View {
        VStack(spacing: 0) {
            HStack {
                Text(auxPath).font(.subheadline).foregroundStyle(colors.onSurfaceVariant)
                Spacer()
                Button {
                    showAuxCover = false
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.title3)
                        .foregroundStyle(colors.onSurfaceVariant)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(colors.surface)
            Divider()
            WebViewContainer(slotKey: WebViewSlotStore.auxKey, corePath: auxPath, slotStore: slotStore)
                .environmentObject(pool)
        }
        .background(colors.background)
    }

    private func installBridgeCallbacks() {
        let bridge = JSBridgeCoordinator.shared
        bridge.environment = environment
        bridge.alarmBridge = alarmScheduler
        bridge.widgetReloader = WidgetCenterReloader()
        bridge.onReconcileAlarms = { [weak alarmScheduler] raw in
            alarmScheduler?.reconcile(raw)
        }
        bridge.onPickAlarm = { [weak alarmPicker] requestID, dueDate, minute, webView in
            alarmPicker?.present(requestID: requestID, dueDate: dueDate, currentMinute: minute, webView: webView)
        }
        bridge.onPullRefreshChange = { [weak pool] enabled, webView in
            pool?.setPullRefresh(enabled: enabled, for: webView)
        }
        bridge.onDefaultHomeChange = { [weak pool] home in
            pool?.dashboardEnabled = (home == "dashboard")
        }
    }

    /// 断网补偿队列注入提醒/闹钟两个动作处理器
    private func installRetryQueues() {
        ReminderActionHandler.shared.retryQueue = RetryQueue.shared
        ringing.completeQueue = RetryQueue.shared
    }

    /// 「我的」入口路由：核心路径切 Tab，其余进 aux 全屏 WebView。
    private func openPath(_ path: String) {
        let slot = WebViewSlotStore.slotKey(forPath: path)
        slotStore.open(path: path, baseURL: environment.baseURL)
        if slot == WebViewSlotStore.auxKey {
            auxPath = path
            showAuxCover = true
        } else if let tab = visibleTabs.first(where: { $0.corePath == slot }) {
            selection = tab
        }
    }

    private func logout() {
        Task {
            await CookieSync.resetWebsiteData(
                dataStore: WKWebsiteDataStore.default(),
                store: environment.store
            )
            pool.reloadAll()
        }
    }

    @ViewBuilder
    private func rootContent(for tab: AppTab) -> some View {
        if tab == .me {
            MeView(
                onOpenPath: { openPath($0) },
                onLogout: { logout() },
                onChangeServer: { showServerSheet = true },
                onOpenAlarmManager: { showAlarmManager = true }
            )
            .environmentObject(pool)
        } else if let path = tab.corePath {
            ZStack {
                WebViewContainer(slotKey: path, corePath: path, slotStore: slotStore)
                    .environmentObject(pool)
                if let state = pool.loadStates[path], state == .sslFailed || state.isFailed {
                    WebLoadErrorOverlay(state: state) {
                        pool.reload(slot: path)
                    }
                }
            }
        }
    }
}

private extension WebLoadState {
    var isFailed: Bool {
        if case .failed = self { return true }
        return false
    }
}
