import WidgetKit
import SwiftUI

/// 资产桌面小组件：small/medium 净资产速览、large 统计面积图与目标/分布。
struct AssetWidget: Widget {
    let kind: String = "AssetWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: ModuleWidgetConfigurationIntent.self,
            provider: ModuleTimelineProvider(module: .asset)
        ) { entry in
            AssetWidgetRootView(entry: entry)
                .containerBackgroundRemovableCompat()
        }
        .configurationDisplayName("资产速览")
        .description("展示净资产趋势、年度目标与钱包分布")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
