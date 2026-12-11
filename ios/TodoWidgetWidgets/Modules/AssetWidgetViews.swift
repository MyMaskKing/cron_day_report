import SwiftUI
import WidgetKit

/// 资产小组件根视图：增长绿、下降红。小/中尺寸净资产速览，大尺寸统计 + 面积图 + 目标/分布。
struct AssetWidgetRootView: View {
    let entry: ModuleTimelineEntry
    @Environment(\.widgetFamily) private var family

    private var frame: ModuleWidgetFrame { entry.frame }
    private var config: ModuleWidgetConfig { frame.config }
    private var palette: ModulePalette { .palette(theme: config.widgetTheme) }

    private var data: AssetWidgetResponse? {
        guard let cache = frame.cache else { return nil }
        return try? JSONCoders.apiDecoder.decode(AssetWidgetResponse.self, from: cache)
    }

    var body: some View {
        VStack(spacing: 0) {
            if !frame.ready {
                ModuleNotReadyView(module: .asset, fontScale: config.fontScale, palette: palette)
            } else {
                header
                content
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(palette.panelColor(opacity: config.opacity))
        .clipShape(RoundedRectangle(cornerRadius: WidgetMetrics.rootRadius))
        .widgetURL(openURL)
    }

    private var header: some View {
        ModuleHeaderView(
            module: .asset,
            fontScale: config.fontScale,
            opacity: config.opacity,
            palette: palette,
            addPath: data?.addPath
        ) {
            if let month = data?.month, !month.isEmpty {
                ModuleChipView(
                    text: "\(month) 月报",
                    foreground: palette.sub,
                    background: palette.sub.opacity(0.15),
                    fontScale: config.fontScale
                )
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        if let data, let month = data.month, !month.isEmpty {
            if family == .systemLarge {
                AssetLargeView(data: data, frame: frame, palette: palette)
            } else {
                AssetSmallView(data: data, frame: frame, palette: palette)
            }
        } else if frame.failed {
            ModuleFailedCard(message: frame.failedMessage, opacity: config.opacity,
                             fontScale: config.fontScale, palette: palette)
        } else if data == nil {
            ModuleLoadingCard(opacity: config.opacity, fontScale: config.fontScale, palette: palette)
        } else {
            ModuleEmptyView(module: .asset, fontScale: config.fontScale, palette: palette)
        }
    }

    private var openURL: URL? {
        guard let path = data?.openPath else { return nil }
        return ModuleLink.deepLink(path: path)
    }
}

// MARK: - 小卡

private struct AssetSmallView: View {
    let data: AssetWidgetResponse
    let frame: ModuleWidgetFrame
    let palette: ModulePalette

    private var config: ModuleWidgetConfig { frame.config }
    private var points: [Double] { data.netSeries.map(\.net) }

    var body: some View {
        ModuleCardView(opacity: config.opacity, palette: palette, compact: true) {
            if frame.failed {
                ModuleFailedLine(message: frame.failedMessage,
                                 fontScale: config.fontScale, palette: palette)
            }
            HStack(alignment: .center, spacing: 6) {
                VStack(alignment: .leading, spacing: 1) {
                    Text("净资产（元）")
                        .font(WidgetFont.fs(config.fontScale, 9))
                        .foregroundStyle(palette.sub)
                        .lineLimit(1)
                    Text(ModuleFormat.num(data.latest.netWorth, 0))
                        .font(WidgetFont.fs(config.fontScale, 15, weight: .bold))
                        .foregroundStyle(palette.text)
                        .lineLimit(1)
                    Text(changeText)
                        .font(WidgetFont.fs(config.fontScale, 9, weight: .bold))
                        .foregroundStyle(assetColor(data.netWorthChange, palette: palette))
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
                if points.count >= 2 {
                    SparklineCanvas(values: points, color: palette.green,
                                    dotStroke: palette.card, showArea: true)
                        .frame(width: 80, height: 36)
                }
            }
            if let goal = data.goal, goal.target > 0 {
                let frac = min(max(goal.progress / 100.0, 0), 1)
                HStack(spacing: 6) {
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(palette.sub.opacity(0.15))
                            if frac > 0.01 {
                                Capsule()
                                    .fill(palette.brand)
                                    .frame(width: geo.size.width * frac)
                            }
                        }
                    }
                    .frame(width: 64, height: 4)
                    Text("🎯 目标 \(ModuleFormat.num(goal.progress, 0))%")
                        .font(WidgetFont.fs(config.fontScale, 9))
                        .foregroundStyle(palette.sub)
                        .lineLimit(1)
                }
                .padding(.top, 1)
            }
        }
    }

    private var changeText: String {
        guard let change = data.netWorthChange else { return "暂无上月对比" }
        if change > 0 { return "↑+\(ModuleFormat.num(change, 0)) 较上月" }
        if change < 0 { return "↓\(ModuleFormat.num(change, 0)) 较上月" }
        return "持平 · 较上月"
    }
}

// MARK: - 大卡

private struct AssetLargeView: View {
    let data: AssetWidgetResponse
    let frame: ModuleWidgetFrame
    let palette: ModulePalette

    private var config: ModuleWidgetConfig { frame.config }
    private var points: [Double] { data.netSeries.map(\.net) }

    var body: some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(spacing: WidgetMetrics.cardGap) {
                ModuleCardView(opacity: config.opacity, palette: palette) {
                    if frame.failed {
                        ModuleFailedLine(message: frame.failedMessage,
                                         fontScale: config.fontScale, palette: palette)
                    }
                    HStack(spacing: 4) {
                        AssetStatCell(label: "资产合计", value: ModuleFormat.num(data.latest.assets, 0),
                                      valueColor: palette.text, config: config, palette: palette)
                        AssetStatCell(label: "负债(信用)", value: ModuleFormat.num(data.latest.debt, 0),
                                      valueColor: palette.warn, config: config, palette: palette)
                        AssetStatCell(label: "净资产", value: ModuleFormat.num(data.latest.netWorth, 0),
                                      valueColor: palette.text, config: config, palette: palette)
                    }
                    Group {
                        if points.count >= 2 {
                            SparklineCanvas(values: points, color: palette.green,
                                            dotStroke: palette.card, showArea: true)
                                .frame(height: 60)
                        } else {
                            Text("趋势数据不足")
                                .font(WidgetFont.fs(config.fontScale, 10))
                                .foregroundStyle(palette.sub)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 16)
                        }
                    }
                    .padding(.top, 4)
                    HStack(spacing: 2) {
                        Text("近 \(points.count) 个月净资产 · 环比")
                            .font(WidgetFont.fs(config.fontScale, 10))
                            .foregroundStyle(palette.sub)
                            .lineLimit(1)
                        Text(ringText)
                            .font(WidgetFont.fs(config.fontScale, 10, weight: .bold))
                            .foregroundStyle(assetColor(data.netWorthChange, palette: palette))
                            .lineLimit(1)
                    }
                    .padding(.top, 2)
                }

                if let goal = data.goal, goal.target > 0 {
                    ModuleCardView(opacity: config.opacity, palette: palette) {
                        Text("🎯 年度目标 \(ModuleFormat.num(goal.target, 0)) 元")
                            .font(WidgetFont.fs(config.fontScale, 11, weight: .bold))
                            .foregroundStyle(palette.text)
                            .lineLimit(1)
                        GoalBar(goal: goal, palette: palette)
                            .padding(.top, 5)
                        HStack(spacing: 2) {
                            Text("已完成 \(ModuleFormat.num(goal.progress, 0))% · 还差")
                                .font(WidgetFont.fs(config.fontScale, 10))
                                .foregroundStyle(palette.sub)
                                .lineLimit(1)
                            Text("\(ModuleFormat.wan(goal.remaining)) 元")
                                .font(WidgetFont.fs(config.fontScale, 10, weight: .bold))
                                .foregroundStyle(palette.text)
                                .lineLimit(1)
                        }
                        .padding(.top, 4)
                    }
                }

                if !data.typeTotals.isEmpty {
                    ModuleCardView(opacity: config.opacity, palette: palette) {
                        Text("钱包分布（当月）")
                            .font(WidgetFont.fs(config.fontScale, 11, weight: .bold))
                            .foregroundStyle(palette.sub)
                        DistributionBar(typeTotals: data.typeTotals, palette: palette)
                            .padding(.top, 5)
                        DistributionLegend(typeTotals: data.typeTotals,
                                           fontScale: config.fontScale, palette: palette)
                            .padding(.top, 5)
                    }
                }
            }
            .padding(.bottom, 6)
        }
    }

    private var ringText: String {
        guard let change = data.netWorthChange else { return "--" }
        let prefix = change > 0 ? "+" : ""
        return "\(prefix)\(ModuleFormat.num(change, 0)) 元"
    }
}

private struct AssetStatCell: View {
    let label: String
    let value: String
    let valueColor: Color
    let config: ModuleWidgetConfig
    let palette: ModulePalette

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(label)
                .font(WidgetFont.fs(config.fontScale, 10))
                .foregroundStyle(palette.sub)
                .lineLimit(1)
            Text(value)
                .font(WidgetFont.fs(config.fontScale, 13, weight: .bold))
                .foregroundStyle(valueColor)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// 年度目标进度条：品牌紫填充 + 次级灰轨道。
private struct GoalBar: View {
    let goal: AssetGoal
    let palette: ModulePalette

    var body: some View {
        let frac = min(max(goal.progress / 100.0, 0), 1)
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(palette.sub.opacity(0.15))
                if frac > 0.005 {
                    Capsule()
                        .fill(palette.brand)
                        .frame(width: geo.size.width * frac)
                }
            }
        }
        .frame(height: 8)
    }
}

/// 堆叠分布条：按各类型余额比例切宽，信用负债同条展示（暖橙）。
private struct DistributionBar: View {
    let typeTotals: [AssetTypeTotal]
    let palette: ModulePalette

    var body: some View {
        let total = typeTotals.map(\.balance).reduce(0, +)
        GeometryReader { geo in
            if total > 0 {
                HStack(spacing: 0) {
                    ForEach(typeTotals, id: \.type) { item in
                        let frac = item.balance / total
                        if frac > 0.005 {
                            Rectangle()
                                .fill(typeColor(item.type, palette: palette))
                                .frame(width: geo.size.width * frac)
                        }
                    }
                }
                .clipShape(Capsule())
            } else {
                Capsule().fill(palette.sub.opacity(0.15))
            }
        }
        .frame(height: 8)
        .background(palette.sub.opacity(0.15), in: Capsule())
    }
}

/// 图例：两列排布，色点 + 类型名 + 金额（信用显示为负额）。
private struct DistributionLegend: View {
    let typeTotals: [AssetTypeTotal]
    let fontScale: Int
    let palette: ModulePalette

    var body: some View {
        let rows = typeTotals.chunked(into: 2)
        VStack(spacing: 2) {
            ForEach(rows.indices, id: \.self) { index in
                HStack(spacing: 4) {
                    LegendItem(item: rows[index][0], fontScale: fontScale, palette: palette)
                    if rows[index].count == 2 {
                        LegendItem(item: rows[index][1], fontScale: fontScale, palette: palette)
                    } else {
                        Spacer()
                    }
                }
            }
        }
    }
}

private struct LegendItem: View {
    let item: AssetTypeTotal
    let fontScale: Int
    let palette: ModulePalette

    private var display: Double {
        item.type == "credit" ? -abs(item.balance) : item.balance
    }

    var body: some View {
        HStack(spacing: 4) {
            RoundedRectangle(cornerRadius: 2)
                .fill(typeColor(item.type, palette: palette))
                .frame(width: 8, height: 8)
            Text("\(ModuleFormat.typeLabel(item.type)) \(ModuleFormat.wan(display))")
                .font(WidgetFont.fs(fontScale, 9))
                .foregroundStyle(palette.sub)
                .lineLimit(1)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private extension Array {
    func chunked(into size: Int) -> [[Element]] {
        stride(from: 0, to: count, by: size).map {
            Array(self[$0..<Swift.min($0 + size, count)])
        }
    }
}
