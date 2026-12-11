import Foundation
import AppIntents

/// Intent 暴露的范围选项（AppEnum），与共享层 `TodoScope` 双向映射。
enum WidgetScopeOption: String, AppEnum {
    case cur
    case today
    case overdue
    case all

    // AppEnum 同时要求 TypeDisplayRepresentable 与 CaseDisplayRepresentable，两个静态属性缺一不可
    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "数据范围")
    static var caseDisplayRepresentations: [WidgetScopeOption: DisplayRepresentation] = [
        .cur: "当前",
        .today: "今日",
        .overdue: "逾期",
        .all: "全部"
    ]

    var scope: TodoScope {
        TodoScope(rawValue: rawValue) ?? .cur
    }
}

/// Intent 暴露的手动主题选项，不跟随系统深色。
enum WidgetThemeOption: String, AppEnum {
    case light
    case dark

    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "小组件主题")
    static var caseDisplayRepresentations: [WidgetThemeOption: DisplayRepresentation] = [
        .light: "浅色",
        .dark: "深色"
    ]
}

/// 字号档位：0=小 1=中 2=大
enum WidgetFontScaleOption: Int, AppEnum {
    case small = 0
    case medium = 1
    case large = 2

    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "字号")
    static var caseDisplayRepresentations: [WidgetFontScaleOption: DisplayRepresentation] = [
        .small: "小",
        .medium: "中",
        .large: "大"
    ]
}

/// 桌面编辑面板的配置 Intent。已登录且 App Group 可用时 token 可留空（自动走 sid）。
struct TodoWidgetConfigurationIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "待办速览"
    static var description = IntentDescription("展示今日与逾期待办，可在桌面直接勾选完成")

    @Parameter(title: "免密 Token", default: "")
    var token: String

    @Parameter(title: "数据范围", default: WidgetScopeOption.cur)
    var scope: WidgetScopeOption

    @Parameter(title: "背景不透明度 0-100", default: 100)
    var opacity: Int

    @Parameter(title: "字号", default: WidgetFontScaleOption.medium)
    var fontScale: WidgetFontScaleOption

    @Parameter(title: "子任务标题换行", default: false)
    var wrapChild: Bool

    @Parameter(title: "简洁列表模式", default: false)
    var simpleMode: Bool

    @Parameter(title: "主题", default: WidgetThemeOption.light)
    var widgetTheme: WidgetThemeOption

    init() {}
}

/// 运行时配置（Intent 投影 + 共享存储 sid）。
struct TodoWidgetConfig {
    let sid: String
    let token: String
    let scope: TodoScope
    let opacity: Int
    let fontScale: Int
    let wrapChild: Bool
    let simpleMode: Bool
    let widgetTheme: String

    init(intent: TodoWidgetConfigurationIntent, store: SharedStoring) {
        self.sid = store.string(SharedKey.sid) ?? ""
        self.token = intent.token.trimmingCharacters(in: .whitespacesAndNewlines)
        self.scope = intent.scope.scope
        self.opacity = min(max(intent.opacity, 0), 100)
        self.fontScale = intent.fontScale.rawValue
        self.wrapChild = intent.wrapChild
        self.simpleMode = intent.simpleMode
        self.widgetTheme = intent.widgetTheme.rawValue
    }

    /// 测试/预览用全参构造
    init(sid: String = "", token: String = "", scope: TodoScope = .cur,
         opacity: Int = 100, fontScale: Int = 1, wrapChild: Bool = false,
         simpleMode: Bool = false, widgetTheme: String = "light") {
        self.sid = sid
        self.token = token
        self.scope = scope
        self.opacity = opacity
        self.fontScale = fontScale
        self.wrapChild = wrapChild
        self.simpleMode = simpleMode
        self.widgetTheme = widgetTheme
    }

    var ready: Bool { !sid.isEmpty || !token.isEmpty }

    /// 缓存身份：sid 口径固定 auth；免密口径按 token 分区
    var cacheIdentifier: String {
        sid.isEmpty ? "tok_\(token)" : "auth"
    }
}
