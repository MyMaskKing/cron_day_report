import SwiftUI
import WidgetKit

/// 体重小组件根视图：小/中尺寸走 4×2 速览，大尺寸走成员卡 + 主曲线。
struct WeightWidgetRootView: View {
    let entry: ModuleTimelineEntry
    @Environment(\.widgetFamily) private var family

    private var frame: ModuleWidgetFrame { entry.frame }
    private var config: ModuleWidgetConfig { frame.config }
    private var palette: ModulePalette { .palette(theme: config.widgetTheme) }

    private var data: WeightWidgetResponse? {
        guard let cache = frame.cache else { return nil }
        return try? JSONCoders.apiDecoder.decode(WeightWidgetResponse.self, from: cache)
    }

    var body: some View {
        VStack(spacing: 0) {
            if !frame.ready {
                ModuleNotReadyView(module: .weight, fontScale: config.fontScale, palette: palette)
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
            module: .weight,
            fontScale: config.fontScale,
            opacity: config.opacity,
            palette: palette,
            addPath: data?.addPath
        ) {
            if let data, unfilledCount(data) > 0 {
                ModuleChipView(
                    text: "\(unfilledCount(data)) 人未填",
                    foreground: palette.red,
                    background: palette.red.opacity(0.12),
                    fontScale: config.fontScale
                )
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        if let data, !data.members.isEmpty {
            if family == .systemLarge {
                WeightLargeView(data: data, frame: frame, palette: palette)
            } else {
                WeightSmallView(data: data, frame: frame, palette: palette)
            }
        } else if frame.failed {
            ModuleFailedCard(message: frame.failedMessage, opacity: config.opacity,
                             fontScale: config.fontScale, palette: palette)
        } else if data == nil {
            ModuleLoadingCard(opacity: config.opacity, fontScale: config.fontScale, palette: palette)
        } else {
            ModuleEmptyView(module: .weight, fontScale: config.fontScale, palette: palette)
        }
    }

    private var openURL: URL? {
        guard let path = data?.openPath else { return nil }
        return ModuleLink.deepLink(path: path)
    }

    private func unfilledCount(_ data: WeightWidgetResponse) -> Int {
        data.members.filter { !$0.filledToday }.count
    }
}

// MARK: - 小卡

private struct WeightSmallView: View {
    let data: WeightWidgetResponse
    let frame: ModuleWidgetFrame
    let palette: ModulePalette

    private var config: ModuleWidgetConfig { frame.config }
    private var member: WeightMember? { data.selectMember(selectedID: config.selectedMember) }

    var body: some View {
        ModuleCardView(opacity: config.opacity, palette: palette, compact: true) {
            if frame.failed {
                ModuleFailedLine(message: frame.failedMessage,
                                 fontScale: config.fontScale, palette: palette)
            }
            if let member {
                let series = data.series(of: member.id)
                HStack(alignment: .center, spacing: 6) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text("\(member.name) · 今日")
                            .font(WidgetFont.fs(config.fontScale, 9))
                            .foregroundStyle(palette.sub)
                            .lineLimit(1)
                        HStack(alignment: .bottom, spacing: 3) {
                            Text(latestText(series))
                                .font(WidgetFont.fs(config.fontScale, 15, weight: .bold))
                                .foregroundStyle(palette.text)
                            Text(data.unitLabel)
                                .font(WidgetFont.fs(config.fontScale, 9))
                                .foregroundStyle(palette.sub)
                        }
                        Text(weightDeltaText(data.displayWeight(series?.delta), unitLabel: data.unitLabel))
                            .font(WidgetFont.fs(config.fontScale, 9))
                            .foregroundStyle(weightDeltaColor(series?.delta, palette: palette))
                            .lineLimit(1)
                    }
                    Spacer(minLength: 0)
                    sparkline(series: series, height: 36, showAvg: false, tiny: false)
                }
                WeightMemberSegRow(data: data, frame: frame, palette: palette)
                    .padding(.top, 2)
            }
        }
    }

    private func latestText(_ series: WeightSeries?) -> String {
        guard let latest = data.displayWeight(series?.latestWeight) else { return "--" }
        return ModuleFormat.num(latest, 1)
    }

    @ViewBuilder
    func sparkline(series: WeightSeries?, height: CGFloat, showAvg: Bool, tiny: Bool) -> some View {
        let points = (series?.points ?? []).compactMap { data.displayWeight($0.weight) }
        if points.count >= 2 {
            SparklineCanvas(values: points, color: palette.blue, dotStroke: palette.card,
                            showAvg: showAvg, tiny: tiny)
                .frame(width: 80, height: height)
        }
    }
}

// MARK: - 大卡

private struct WeightLargeView: View {
    let data: WeightWidgetResponse
    let frame: ModuleWidgetFrame
    let palette: ModulePalette

    private var config: ModuleWidgetConfig { frame.config }
    private var member: WeightMember? { data.selectMember(selectedID: config.selectedMember) }

    var body: some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(spacing: WidgetMetrics.cardGap) {
                ModuleCardView(opacity: config.opacity, palette: palette) {
                    WeightMemberSegRow(data: data, frame: frame, palette: palette)
                    if let member {
                        let series = data.series(of: member.id)
                        let points = (series?.points ?? []).compactMap { data.displayWeight($0.weight) }
                        Group {
                            if points.count >= 2 {
                                SparklineCanvas(values: points, color: palette.blue,
                                                dotStroke: palette.card, showAvg: true)
                                    .frame(height: 70)
                            } else {
                                Text("记录不足，暂无曲线")
                                    .font(WidgetFont.fs(config.fontScale, 11))
                                    .foregroundStyle(palette.sub)
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 20)
                            }
                        }
                        .padding(.top, 6)
                    }
                }
                ForEach(data.members, id: \.id) { member in
                    ModuleCardView(opacity: config.opacity, palette: palette) {
                        WeightMemberRow(member: member, data: data, frame: frame, palette: palette)
                    }
                }
            }
            .padding(.bottom, 6)
        }
    }
}

/// 成员行：名字列点击切换本地选中，右侧迷你曲线 + 录入/差值。
private struct WeightMemberRow: View {
    let member: WeightMember
    let data: WeightWidgetResponse
    let frame: ModuleWidgetFrame
    let palette: ModulePalette

    private var config: ModuleWidgetConfig { frame.config }
    private var series: WeightSeries? { data.series(of: member.id) }

    var body: some View {
        HStack(alignment: .center, spacing: 6) {
            Button(intent: SwitchWeightMemberIntent(
                memberID: Int(member.id), identifier: config.cacheIdentifier
            )) {
                VStack(alignment: .leading, spacing: 1) {
                    HStack(spacing: 4) {
                        Text(member.name)
                            .font(WidgetFont.fs(config.fontScale, 12, weight: .bold))
                            .foregroundStyle(palette.text)
                            .lineLimit(1)
                        if member.isSelf {
                            ModuleChipView(text: "本人", foreground: palette.brand,
                                           background: palette.brand.opacity(0.12),
                                           fontScale: config.fontScale)
                        }
                    }
                    todayText
                }
            }
            .buttonStyle(.plain)

            Spacer(minLength: 0)
            miniSparkline
            trailing
        }
        .padding(.vertical, 2)
    }

    @ViewBuilder
    private var todayText: some View {
        if member.filledToday, let today = data.displayWeight(series?.latestWeight) {
            Text("今日 \(ModuleFormat.num(today, 1)) \(data.unitLabel)")
                .font(WidgetFont.fs(config.fontScale, 10))
                .foregroundStyle(palette.sub)
                .lineLimit(1)
        } else {
            Text("今日未填")
                .font(WidgetFont.fs(config.fontScale, 10))
                .foregroundStyle(palette.red)
                .lineLimit(1)
        }
    }

    @ViewBuilder
    private var miniSparkline: some View {
        let points = (series?.points ?? []).compactMap { data.displayWeight($0.weight) }
        if points.count >= 2 {
            SparklineCanvas(
                values: points,
                color: member.filledToday ? palette.blue : palette.sub,
                dotStroke: palette.card, tiny: true
            )
            .frame(width: 46, height: 20)
        } else {
            Color.clear.frame(width: 46, height: 20)
        }
    }

    @ViewBuilder
    private var trailing: some View {
        if !member.filledToday {
            if let addPath = member.addPath, let url = ModuleLink.deepLink(path: addPath) {
                Link(destination: url) {
                    Text("去录入")
                        .font(WidgetFont.fs(config.fontScale, 10, weight: .bold))
                        .foregroundStyle(palette.brand)
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(palette.brand.opacity(0.15), in: RoundedRectangle(cornerRadius: 6))
                }
            } else {
                Color.clear.frame(width: 40)
            }
        } else {
            VStack(alignment: .trailing, spacing: 0) {
                Text(deltaText)
                    .font(WidgetFont.fs(config.fontScale, 12, weight: .bold))
                    .foregroundStyle(weightDeltaColor(series?.delta, palette: palette))
                    .lineLimit(1)
                Text("较上次")
                    .font(WidgetFont.fs(config.fontScale, 9))
                    .foregroundStyle(palette.sub)
            }
        }
    }

    private var deltaText: String {
        guard let delta = data.displayWeight(series?.delta) else { return "--" }
        let arrow: String
        if delta > 0 { arrow = "↑" } else if delta < 0 { arrow = "↓" } else { arrow = "–" }
        return "\(arrow)\(ModuleFormat.num(abs(delta), 1))"
    }
}

/// 成员分段条：选中项品牌淡紫底，未填今日者名后红点；点击纯本地切换并立即重组。
struct WeightMemberSegRow: View {
    let data: WeightWidgetResponse
    let frame: ModuleWidgetFrame
    let palette: ModulePalette

    private var config: ModuleWidgetConfig { frame.config }
    private var selectedID: Int64 { data.selectMember(selectedID: config.selectedMember)?.id ?? -1 }

    var body: some View {
        HStack(spacing: 5) {
            ForEach(data.members, id: \.id) { member in
                let selected = member.id == selectedID
                Button(intent: SwitchWeightMemberIntent(
                    memberID: Int(member.id), identifier: config.cacheIdentifier
                )) {
                    HStack(spacing: 3) {
                        Text(member.name)
                            .font(WidgetFont.fs(config.fontScale, 10, weight: .bold))
                            .foregroundStyle(selected ? palette.brand : palette.sub)
                            .lineLimit(1)
                        if !member.filledToday {
                            Circle()
                                .fill(palette.red)
                                .frame(width: 6, height: 6)
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 1)
                    .background(
                        selected ? palette.brand.opacity(0.15) : palette.lineBg,
                        in: Capsule()
                    )
                }
                .buttonStyle(.plain)
            }
        }
    }
}
