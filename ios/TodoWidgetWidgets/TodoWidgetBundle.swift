import WidgetKit
import SwiftUI

/// Widget Extension 入口：待办 + 体重/基金/资产三个模块小组件。
@main
struct TodoWidgetBundle: WidgetBundle {
    var body: some Widget {
        TodoWidget()
        WeightWidget()
        FundWidget()
        AssetWidget()
    }
}
