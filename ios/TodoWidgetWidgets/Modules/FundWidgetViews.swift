import SwiftUI
import WidgetKit

/// 基金小组件根视图：A 股习惯红涨绿跌。小/中尺寸现值速览，大尺寸统计 + 曲线 + 持仓。
struct FundWidgetRootView: View {
    let entry: ModuleTimelineEntry
    @Environment(\.widgetFamily) private var family

    private var frame: ModuleWidgetFrame { entry.frame }
    private var config: ModuleWidgetConfig { frame.config }
    private var palette: ModulePalette { .palette(theme: config.widgetTheme) }

    private var data: FundWidgetResponse? {
        guard let cache = frame.cache else { return nil }
        return try? JSONCoders.apiDecoder.decode(FundWidgetResponse.self, from: cache)
    }

    var body: some View {
        VStack(spacing: 0) {
            if !frame.ready {
                ModuleNotReadyView(module: .fund, fontScale: config.fontScale, palette: palette)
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
            module: .fund,
            fontScale: config.fontScale,
            opacity: config.opacity,
            palette: palette,
            addPath: data?.addPath
        ) {
            if let data, !data.isEmptyPortfolio {
                ModuleChipView(
                    text: ModuleFormat.signedPct(data.totals.rate),
                    foreground: fundColor(data.totals.rate, palette: palette),
                    background: data.totals.rate >= 0
                        ? palette.red.opacity(0.12) : palette.green.opacity(0.12),
                    fontScale: config.fontScale
                )
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        if let data, !data.isEmptyPortfolio {
            if family == .systemLarge {
                FundLargeView(data: data, frame: frame, palette: palette)
            } else {
                FundSmallView(data: data, frame: frame, palette: palette)
            }
        } else if frame.failed {
            ModuleFailedCard(message: frame.failedMessage, opacity: config.opacity,
                             fontScale: config.fontScale, palette: palette)
        } else if data == nil {
            ModuleLoadingCard(opacity: config.opacity, fontScale: config.fontScale, palette: palette)
        } else {
            ModuleEmptyView(module: .fund, fontScale: config.fontScale, palette: palette)
        }
    }

    private var openURL: URL? {
        guard let path = data?.openPath else { return nil }
        return ModuleLink.deepLink(path: path)
    }
}

private extension FundWidgetResponse {
    /// 空持仓判据：后端空组合早返回（无持仓且现值为 0）。
    var isEmptyPortfolio: Bool { holdings.isEmpty && totals.value == 0 }
}

// MARK: - 小卡

private struct FundSmallView: View {
    let data: FundWidgetResponse
    let frame: ModuleWidgetFrame
    let palette: ModulePalette

    private var config: ModuleWidgetConfig { frame.config }

    var body: some View {
        ModuleCardView(opacity: config.opacity, palette: palette, compact: true) {
            if frame.failed {
                ModuleFailedLine(message: frame.failedMessage,
                                 fontScale: config.fontScale, palette: palette)
            }
            HStack(alignment: .center, spacing: 6) {
                VStack(alignment: .leading, spacing: 1) {
                    Text("现值（元）")
                        .font(WidgetFont.fs(config.fontScale, 9))
                        .foregroundStyle(palette.sub)
                        .lineLimit(1)
                    Text(ModuleFormat.num(data.totals.value, 0))
                        .font(WidgetFont.fs(config.fontScale, 15, weight: .bold))
                        .foregroundStyle(palette.text)
                        .lineLimit(1)
                    Text("\(ModuleFormat.signed(data.totals.profit, 0))（\(ModuleFormat.signedPct(data.totals.rate))）")
                        .font(WidgetFont.fs(config.fontScale, 9, weight: .bold))
                        .foregroundStyle(fundColor(data.totals.profit, palette: palette))
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
                sparkline
            }
            FundSmallFoot(data: data, frame: frame, palette: palette)
                .padding(.top, 2)
        }
    }

    @ViewBuilder
    private var sparkline: some View {
        let points = data.profitSeries.map(\.profit)
        if points.count >= 2 {
            SparklineCanvas(
                values: points,
                color: data.totals.profit >= 0 ? palette.red : palette.green,
                dotStroke: palette.card
            )
            .frame(width: 80, height: 36)
        }
    }
}

/// 小卡底部分段：昨日差额、头部持仓、总数，三段均分。
private struct FundSmallFoot: View {
    let data: FundWidgetResponse
    let frame: ModuleWidgetFrame
    let palette: ModulePalette

    private var config: ModuleWidgetConfig { frame.config }

    var body: some View {
        HStack(spacing: 4) {
            HStack(spacing: 2) {
                Text("昨日")
                    .font(WidgetFont.fs(config.fontScale, 10))
                    .foregroundStyle(palette.sub)
                Text(data.profitDelta.map { ModuleFormat.signed($0, 0) } ?? "--")
                    .font(WidgetFont.fs(config.fontScale, 10, weight: .bold))
                    .foregroundStyle(fundColor(data.profitDelta, palette: palette))
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
            if let top = data.holdings.first {
                HStack(spacing: 3) {
                    Text(top.name)
                        .font(WidgetFont.fs(config.fontScale, 10))
                        .foregroundStyle(palette.sub)
                        .lineLimit(1)
                    Text(ModuleFormat.signedPct(top.rate))
                        .font(WidgetFont.fs(config.fontScale, 10, weight: .bold))
                        .foregroundStyle(fundColor(top.rate, palette: palette))
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
            }
            Text("共 \(data.holdingCount) 只")
                .font(WidgetFont.fs(config.fontScale, 10))
                .foregroundStyle(palette.sub)
                .lineLimit(1)
        }
    }
}

// MARK: - 大卡

private struct FundLargeView: View {
    let data: FundWidgetResponse
    let frame: ModuleWidgetFrame
    let palette: ModulePalette

    private var config: ModuleWidgetConfig { frame.config }
    private var points: [Double] { data.profitSeries.map(\.profit) }

    var body: some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(spacing: WidgetMetrics.cardGap) {
                ModuleCardView(opacity: config.opacity, palette: palette) {
                    if frame.failed {
                        ModuleFailedLine(message: frame.failedMessage,
                                         fontScale: config.fontScale, palette: palette)
                    }
                    HStack(spacing: 4) {
                        FundStatCell(label: "总本金", value: ModuleFormat.num(data.totals.cost, 0),
                                     valueColor: palette.text, config: config, palette: palette)
                        FundStatCell(label: "现值", value: ModuleFormat.num(data.totals.value, 0),
                                     valueColor: palette.text, config: config, palette: palette)
                        FundStatCell(label: "总收益", value: ModuleFormat.signed(data.totals.profit, 0),
                                     valueColor: fundColor(data.totals.profit, palette: palette),
                                     config: config, palette: palette)
                    }
                    Group {
                        if points.count >= 2 {
                            SparklineCanvas(
                                values: points,
                                color: data.totals.profit >= 0 ? palette.red : palette.green,
                                dotStroke: palette.card
                            )
                            .frame(height: 48)
                        } else {
                            Text("收益曲线数据不足")
                                .font(WidgetFont.fs(config.fontScale, 10))
                                .foregroundStyle(palette.sub)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 14)
                        }
                    }
                    .padding(.top, 4)
                    HStack(spacing: 2) {
                        Text("近 30 天组合收益 · 较昨日")
                            .font(WidgetFont.fs(config.fontScale, 10))
                            .foregroundStyle(palette.sub)
                            .lineLimit(1)
                        Text("\(data.profitDelta.map { ModuleFormat.signed($0, 0) + " 元" } ?? "--")")
                            .font(WidgetFont.fs(config.fontScale, 10, weight: .bold))
                            .foregroundStyle(fundColor(data.profitDelta, palette: palette))
                            .lineLimit(1)
                    }
                    .padding(.top, 2)
                    if let signal = data.signal, !signal.isEmpty {
                        Text(signal)
                            .font(WidgetFont.fs(config.fontScale, 10))
                            .foregroundStyle(palette.warn)
                            .lineLimit(2)
                            .padding(.top, 4)
                    }
                }

                ModuleCardView(opacity: config.opacity, palette: palette) {
                    ForEach(data.holdings.prefix(3), id: \.id) { holding in
                        HoldingRow(holding: holding, config: config, palette: palette)
                    }
                    HStack(spacing: 4) {
                        Text(staleNames)
                            .font(WidgetFont.fs(config.fontScale, 9))
                            .foregroundStyle(palette.warn)
                            .lineLimit(1)
                        Spacer(minLength: 0)
                        if let openPath = data.openPath, let url = ModuleLink.deepLink(path: openPath) {
                            Link(destination: url) {
                                Text("查看全部 \(data.holdingCount) 只 ▸")
                                    .font(WidgetFont.fs(config.fontScale, 10, weight: .bold))
                                    .foregroundStyle(palette.brand)
                                    .lineLimit(1)
                            }
                        }
                    }
                    .padding(.top, 3)
                }
            }
            .padding(.bottom, 6)
        }
    }

    private var staleNames: String {
        let names = data.holdings.filter(\.navStale).map(\.name)
        return names.isEmpty ? "" : "⚠️ \(names.joined(separator: "、")) 净值缓存兜底"
    }
}

private struct FundStatCell: View {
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

private struct HoldingRow: View {
    let holding: FundHolding
    let config: ModuleWidgetConfig
    let palette: ModulePalette

    var body: some View {
        HStack(alignment: .center, spacing: 6) {
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    Text(holding.name)
                        .font(WidgetFont.fs(config.fontScale, 12, weight: .bold))
                        .foregroundStyle(palette.text)
                        .lineLimit(1)
                    ModuleChipView(
                        text: "占 \(ModuleFormat.num(holding.weightPct, 0))%",
                        foreground: palette.sub,
                        background: palette.sub.opacity(0.15),
                        fontScale: config.fontScale
                    )
                }
                HStack(spacing: 0) {
                    if holding.navStale {
                        Text("⚠️ ")
                            .font(WidgetFont.fs(config.fontScale, 10))
                            .foregroundStyle(palette.warn)
                    }
                    Text("现价 \(ModuleFormat.num(holding.currentNav, 4))（")
                        .font(WidgetFont.fs(config.fontScale, 10))
                        .foregroundStyle(palette.sub)
                    Text(ModuleFormat.signedPct(holding.gszzl))
                        .font(WidgetFont.fs(config.fontScale, 10, weight: .bold))
                        .foregroundStyle(fundColor(holding.gszzl, palette: palette))
                    Text("）")
                        .font(WidgetFont.fs(config.fontScale, 10))
                        .foregroundStyle(palette.sub)
                }
                .lineLimit(1)
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 0) {
                Text(ModuleFormat.signed(holding.profit, 0))
                    .font(WidgetFont.fs(config.fontScale, 12, weight: .bold))
                    .foregroundStyle(fundColor(holding.profit, palette: palette))
                    .lineLimit(1)
                Text(ModuleFormat.signedPct(holding.rate))
                    .font(WidgetFont.fs(config.fontScale, 10))
                    .foregroundStyle(fundColor(holding.rate, palette: palette))
                    .lineLimit(1)
            }
        }
        .padding(.vertical, 3)
    }
}
