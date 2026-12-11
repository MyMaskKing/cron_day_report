import AppIntents
import WidgetKit

/// 桌面直接勾选完成（iOS 17 交互式 Widget）。失败处理在 T19 接入补偿队列。
struct ToggleDoneIntent: AppIntent {
    static var title: LocalizedStringResource = "完成待办"
    static var openAppWhenRun: Bool = false

    // AppIntents 的 @Parameter 仅支持 Int（Int64 不 conform _IntentValue），调用网络层时再转 Int64
    @Parameter(title: "任务 ID")
    var todoID: Int

    @Parameter(title: "免密 Token", default: "")
    var token: String

    init() {}

    init(todoID: Int, token: String) {
        self.todoID = todoID
        self.token = token
    }

    func perform() async throws -> some IntentResult {
        let store = SharedStore()
        let api = URLSessionAPIClient()
        let sid = store.string(SharedKey.sid) ?? ""
        _ = try await api.markDone(
            baseURL: AppConfig.getBaseURL(store: store),
            sid: sid,
            token: token,
            todoID: Int64(todoID)
        )
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

/// 分组折叠/展开：纯本地状态，写共享存储后刷新时间线。
struct ToggleCollapseIntent: AppIntent {
    static var title: LocalizedStringResource = "折叠分组"
    static var openAppWhenRun: Bool = false

    @Parameter(title: "缓存身份")
    var identifier: String

    @Parameter(title: "分组 ID")
    var rootID: Int

    @Parameter(title: "当前已折叠", default: false)
    var collapsed: Bool

    init() {}

    init(identifier: String, rootID: Int, collapsed: Bool) {
        self.identifier = identifier
        self.rootID = rootID
        self.collapsed = collapsed
    }

    func perform() async throws -> some IntentResult {
        let store = SharedStore()
        store.set(!collapsed, for: WidgetCacheKey.todoCollapsed(identifier: identifier, rootID: Int64(rootID)))
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

/// 手动刷新。
struct RefreshTodoWidgetIntent: AppIntent {
    static var title: LocalizedStringResource = "刷新待办"
    static var openAppWhenRun: Bool = false

    init() {}

    func perform() async throws -> some IntentResult {
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}
