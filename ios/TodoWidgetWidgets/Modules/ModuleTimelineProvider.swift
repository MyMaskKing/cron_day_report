import Foundation
import AppIntents
import WidgetKit

/// 三模块共用配置 Intent（module 由具体 Widget 固定，不出现在编辑参数里）。
struct ModuleWidgetConfigurationIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "小组件配置"

    @Parameter(title: "免密 Token", default: "")
    var token: String

    @Parameter(title: "背景不透明度 0-100", default: 100)
    var opacity: Int

    @Parameter(title: "字号", default: WidgetFontScaleOption.medium)
    var fontScale: WidgetFontScaleOption

    @Parameter(title: "主题", default: WidgetThemeOption.light)
    var widgetTheme: WidgetThemeOption

    init() {}
}

extension ModuleWidgetConfig {
    init(module: WidgetModule, intent: ModuleWidgetConfigurationIntent, store: SharedStoring) {
        self.module = module
        self.sid = store.string(SharedKey.sid) ?? ""
        self.token = intent.token.trimmingCharacters(in: .whitespacesAndNewlines)
        self.opacity = min(max(intent.opacity, 0), 100)
        self.fontScale = intent.fontScale.rawValue
        self.widgetTheme = intent.widgetTheme.rawValue
        self.selectedMember = Int64(store.integer(
            WidgetCacheKey.moduleMember(module: module,
                                        identifier: sid.isEmpty ? "tok_\(token)" : "auth")
        ))
    }
}

/// 模块时间线条目
struct ModuleTimelineEntry: TimelineEntry {
    let date: Date
    let frame: ModuleWidgetFrame
}

/// 模块时间线提供者，module 在 Widget 构造时固定。
/// AppIntents 配置（非 INIntent）必须用 AppIntentTimelineProvider，iOS 17+。
struct ModuleTimelineProvider: AppIntentTimelineProvider {
    typealias Entry = ModuleTimelineEntry
    typealias Intent = ModuleWidgetConfigurationIntent

    let module: WidgetModule

    func placeholder(in context: Context) -> ModuleTimelineEntry {
        let config = ModuleWidgetConfig(module: module)
        return ModuleTimelineEntry(
            date: Date(),
            frame: ModuleWidgetFrame(
                module: module, ready: true, cache: nil, failed: false,
                failedMessage: "", updated: nil, config: config
            )
        )
    }

    // AppIntentTimelineProvider 要求的方法基础名为 snapshot/timeline（旧 IntentTimelineProvider 带 get 前缀）
    func snapshot(for intent: Intent, in context: Context) async -> Entry {
        context.isPreview ? placeholder(in: context) : await makeEntry(intent: intent)
    }

    func timeline(for intent: Intent, in context: Context) async -> Timeline<Entry> {
        let entry = await makeEntry(intent: intent)
        return Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(15 * 60)))
    }

    private func makeEntry(intent: Intent) async -> Entry {
        let store = SharedStore()
        let config = ModuleWidgetConfig(module: module, intent: intent, store: store)
        let loader = ModuleWidgetLoader(api: URLSessionAPIClient(), store: store)
        let frame = await loader.load(module: module, config: config)
        return ModuleTimelineEntry(date: Date(), frame: frame)
    }
}

/// 体重成员切换（纯本地，对齐 Android WeightMemberSwitchAction）。
struct SwitchWeightMemberIntent: AppIntent {
    static var title: LocalizedStringResource = "切换体重成员"
    static var openAppWhenRun: Bool = false

    // AppIntents 的 @Parameter 仅支持 Int，存储键仍按 Int64 语义，落库时直接用 Int
    @Parameter(title: "成员 ID")
    var memberID: Int

    @Parameter(title: "缓存身份")
    var identifier: String

    init() {}

    init(memberID: Int, identifier: String) {
        self.memberID = memberID
        self.identifier = identifier
    }

    func perform() async throws -> some IntentResult {
        SharedStore().set(memberID,
                          for: WidgetCacheKey.moduleMember(module: .weight, identifier: identifier))
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}
