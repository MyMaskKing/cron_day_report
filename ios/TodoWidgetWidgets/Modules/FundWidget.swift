import WidgetKit
import SwiftUI

/// 基金桌面小组件：small/medium 现值速览、large 统计曲线与持仓。
struct FundWidget: Widget {
    let kind: String = "FundWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: ModuleWidgetConfigurationIntent.self,
            provider: ModuleTimelineProvider(module: .fund)
        ) { entry in
            FundWidgetRootView(entry: entry)
                .containerBackgroundRemovableCompat()
        }
        .configurationDisplayName("基金速览")
        .description("展示组合现值、收益曲线与持仓概况")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
