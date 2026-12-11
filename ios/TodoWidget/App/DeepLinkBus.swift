import Foundation

/// 深链总线：处理自定义 URL Scheme `todowidget://`。
/// host 约定：
/// - `todowidget://open?path=<站内路径>`：在对应 WebView 槽位打开网页
/// - `todowidget://alarm?...`：任务闹钟响铃页（T18 接入）
/// - `todowidget://refresh`：触发小组件/数据刷新（T20 接入）
enum DeepLinkBus {
    @MainActor
    static func handle(_ url: URL, slotStore: WebViewSlotStore, environment: AppEnvironment) {
        guard url.scheme == "todowidget" else { return }
        switch url.host {
        case "open":
            guard
                let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
                let path = components.queryItems?.first(where: { $0.name == "path" })?.value,
                path.hasPrefix("/")
            else { return }
            slotStore.open(path: path, baseURL: environment.baseURL)
        case "alarm":
            // 外部/小组件兜底唤起飞铃：通知主路径走 NotificationDelegate，此处解析 alarm_json 快照
            guard
                let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
                let raw = components.queryItems?.first(where: { $0.name == "alarm_json" })?.value,
                let data = raw.data(using: .utf8),
                let alarm = try? JSONCoders.apiDecoder.decode(StoredTaskAlarm.self, from: data)
            else { return }
            AlarmRingingController.shared.present(alarm, firedKey: alarm.key)
        case "refresh":
            // T20：接 WidgetCenter.reloadAllTimelines 与后台刷新
            break
        default:
            break
        }
    }
}
