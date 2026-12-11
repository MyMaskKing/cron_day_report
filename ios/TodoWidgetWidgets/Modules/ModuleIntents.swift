import AppIntents
import WidgetKit

/// 三模块手动刷新：reload 全部时间线，provider 重新拉取。
struct RefreshModuleWidgetIntent: AppIntent {
    static var title: LocalizedStringResource = "刷新小组件"
    static var openAppWhenRun: Bool = false

    @Parameter(title: "模块")
    var moduleRaw: String

    init() {}

    init(module: WidgetModule) {
        self.moduleRaw = module.rawValue
    }

    func perform() async throws -> some IntentResult {
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}
