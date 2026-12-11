import WidgetKit
import SwiftUI

/// 体重桌面小组件：small/medium 速览、large 成员卡 + 主曲线。
struct WeightWidget: Widget {
    let kind: String = "WeightWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: ModuleWidgetConfigurationIntent.self,
            provider: ModuleTimelineProvider(module: .weight)
        ) { entry in
            WeightWidgetRootView(entry: entry)
                .containerBackgroundRemovableCompat()
        }
        .configurationDisplayName("体重速览")
        .description("展示今日体重与趋势曲线，可在桌面切换成员")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
