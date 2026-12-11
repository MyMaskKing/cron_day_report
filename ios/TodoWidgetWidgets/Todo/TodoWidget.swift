import WidgetKit
import SwiftUI

/// 待办桌面小组件：small/medium/large 三尺寸，配置经 `TodoWidgetConfigurationIntent`。
struct TodoWidget: Widget {
    let kind: String = "TodoWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: TodoWidgetConfigurationIntent.self,
            provider: TodoTimelineProvider()
        ) { entry in
            TodoWidgetRootView(entry: entry)
                .containerBackgroundRemovableCompat()
        }
        .configurationDisplayName("待办速览")
        .description("展示今日与逾期待办，可在桌面直接勾选完成")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

extension View {
    /// iOS 17 容器背景适配：保证小组件有默认材质底，再由根视图面板色覆盖。
    @ViewBuilder
    func containerBackgroundRemovableCompat() -> some View {
        if #available(iOS 17.0, *) {
            self.containerBackground(for: .widget) { Color.clear }
        } else {
            self
        }
    }
}
