import SwiftUI
import WidgetKit

/// 待办小组件根视图：面板背景 + 标题栏 + 内容区，按尺寸 family 裁剪信息量。
struct TodoWidgetRootView: View {
    let entry: TodoTimelineEntry
    @Environment(\.widgetFamily) private var family

    private var frame: TodoWidgetFrame { entry.frame }
    private var config: TodoWidgetConfig { frame.config }
    private var palette: WidgetPalette { .palette(theme: config.widgetTheme) }

    var body: some View {
        VStack(spacing: 0) {
            Header(
                data: frame.data,
                config: config,
                palette: palette,
                compact: family == .systemSmall
            )
            content
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(palette.panelColor(opacity: config.opacity))
        .clipShape(RoundedRectangle(cornerRadius: WidgetMetrics.rootRadius))
        .widgetURL(deepLinkURL(path: config.sid.isEmpty ? "/tr/\(config.token)" : "/todo"))
    }

    @ViewBuilder
    private var content: some View {
        if !frame.ready {
            WidgetNotReady(fontScale: config.fontScale, palette: palette)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                if frame.failed {
                    WidgetFailureLine(
                        message: frame.failedMessage,
                        fontScale: config.fontScale,
                        palette: palette
                    )
                }
                bodyContent
            }
            .padding(.horizontal, 10)
            .padding(.top, 8)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }

    @ViewBuilder
    private var bodyContent: some View {
        let groups = frame.data?.groups ?? []
        if groups.isEmpty {
            WidgetEmptyCard(
                failed: frame.failed,
                fontScale: config.fontScale,
                palette: palette,
                opacity: config.opacity
            )
        } else if config.simpleMode {
            simpleList(groups)
        } else {
            groupedList(groups)
        }
    }

    private func groupedList(_ groups: [WidgetGroup]) -> some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(spacing: WidgetMetrics.cardGap) {
                ForEach(groups, id: \.id) { group in
                    GroupCard(
                        group: group,
                        config: config,
                        palette: palette,
                        identifier: config.cacheIdentifier
                    )
                }
            }
            .padding(.bottom, 6)
        }
    }

    private func simpleList(_ groups: [WidgetGroup]) -> some View {
        let items = groups.flatMap { $0.children }
        return ScrollView(.vertical, showsIndicators: false) {
            VStack(spacing: WidgetMetrics.cardGap) {
                ForEach(items, id: \.id) { item in
                    WidgetCardContainer(palette: palette, opacity: config.opacity) {
                        ChildRow(item: item, config: config, palette: palette, showBreadcrumb: true)
                    }
                }
            }
            .padding(.bottom, 6)
        }
    }

    private func deepLinkURL(path: String) -> URL? {
        var components = URLComponents()
        components.scheme = "todowidget"
        components.host = "open"
        components.queryItems = [URLQueryItem(name: "path", value: path)]
        return components.url
    }
}

// MARK: - 标题栏

private struct Header: View {
    let data: TodoWidgetResponse?
    let config: TodoWidgetConfig
    let palette: WidgetPalette
    let compact: Bool

    var body: some View {
        HStack(spacing: 6) {
            Text("📝 待办")
                .font(WidgetFont.fs(config.fontScale, 14, weight: .bold))
                .foregroundStyle(palette.text)
            if let stats = data?.stats, stats.today > 0 || stats.overdue > 0 {
                StatsChip(text: "今日 \(stats.today) · 逾期 \(stats.overdue)", config: config, palette: palette)
            }
            Spacer(minLength: 4)
            if !compact {
                Button(intent: RefreshTodoWidgetIntent()) {
                    Text("↻").font(WidgetFont.fs(config.fontScale, 16, weight: .bold))
                }
                .buttonStyle(.plain)
                .foregroundStyle(palette.brand)
                // ＋ 新增：跳 App 待办页并由网页识别 ?add=1
                Link(destination: addURL) {
                    Text("＋").font(WidgetFont.fs(config.fontScale, 17, weight: .bold))
                }
                .foregroundStyle(palette.brand)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(palette.headerColor(opacity: config.opacity))
    }

    private var addURL: URL {
        var components = URLComponents()
        components.scheme = "todowidget"
        components.host = "open"
        components.queryItems = [URLQueryItem(name: "path", value: "/todo?add=1")]
        return components.url!
    }
}

private struct StatsChip: View {
    let text: String
    let config: TodoWidgetConfig
    let palette: WidgetPalette

    var body: some View {
        Text(text)
            .font(WidgetFont.fs(config.fontScale, 10, weight: .medium))
            .foregroundStyle(palette.today)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(palette.cardColor(opacity: config.opacity), in: Capsule())
    }
}

// MARK: - 分组卡片与任务行

private struct GroupCard: View {
    let group: WidgetGroup
    let config: TodoWidgetConfig
    let palette: WidgetPalette
    let identifier: String

    var body: some View {
        WidgetCardContainer(palette: palette, opacity: config.opacity) {
            GroupTitleRow(
                group: group,
                config: config,
                palette: palette,
                identifier: identifier
            )
            if !(group.collapsible && isCollapsed) {
                ForEach(group.children, id: \.id) { child in
                    ChildRow(item: child, config: config, palette: palette, showBreadcrumb: false)
                }
            }
        }
    }

    private var isCollapsed: Bool {
        SharedStore().bool(WidgetCacheKey.todoCollapsed(identifier: identifier, rootID: group.id))
    }
}

private struct GroupTitleRow: View {
    let group: WidgetGroup
    let config: TodoWidgetConfig
    let palette: WidgetPalette
    let identifier: String

    var body: some View {
        HStack(spacing: 6) {
            if group.collapsible {
                Button(intent: ToggleCollapseIntent(
                    identifier: identifier,
                    rootID: Int(group.id),
                    collapsed: SharedStore().bool(
                        WidgetCacheKey.todoCollapsed(identifier: identifier, rootID: group.id)
                    )
                )) {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 10, weight: .bold))
                        .rotationEffect(.degrees(isCollapsed ? 0 : 90))
                }
                .buttonStyle(.plain)
                .foregroundStyle(palette.sub)
            }
            if group.shared {
                Text("👥").font(WidgetFont.fs(config.fontScale, 11))
            }
            if group.ghost {
                Text("🔒").font(WidgetFont.fs(config.fontScale, 11))
            }
            Text(group.title)
                .font(WidgetFont.fs(config.fontScale, 13, weight: .bold))
                .foregroundStyle(palette.text)
                .lineLimit(1)
            Spacer(minLength: 4)
            if !group.dueLabel.isEmpty {
                Text(group.dueLabel)
                    .font(WidgetFont.fs(config.fontScale, 10))
                    .foregroundStyle(group.overdue ? palette.overdue : palette.sub)
                    .lineLimit(1)
            }
        }
        .padding(.vertical, 3)
    }

    private var isCollapsed: Bool {
        SharedStore().bool(WidgetCacheKey.todoCollapsed(identifier: identifier, rootID: group.id))
    }
}

struct ChildRow: View {
    let item: WidgetItem
    let config: TodoWidgetConfig
    let palette: WidgetPalette
    let showBreadcrumb: Bool

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Button(intent: ToggleDoneIntent(todoID: Int(item.id), token: config.token)) {
                Circle()
                    .stroke(palette.brand, lineWidth: 1.8)
                    .frame(width: WidgetMetrics.checkCircleSize, height: WidgetMetrics.checkCircleSize)
            }
            .buttonStyle(.plain)

            VStack(alignment: .leading, spacing: 2) {
                if showBreadcrumb, let parent = item.path.last {
                    Text(parent)
                        .font(WidgetFont.fs(config.fontScale, 9))
                        .foregroundStyle(palette.sub)
                        .lineLimit(1)
                }
                Text(item.title)
                    .font(WidgetFont.fs(config.fontScale, 13))
                    .foregroundStyle(palette.text)
                    .lineLimit(config.wrapChild ? nil : 1)
                if !item.dueLabel.isEmpty {
                    Text(item.dueLabel)
                        .font(WidgetFont.fs(config.fontScale, 10))
                        .foregroundStyle(item.overdue ? palette.overdue : palette.today)
                        .lineLimit(1)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 3)
    }
}
