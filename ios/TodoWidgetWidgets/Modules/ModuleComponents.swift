import SwiftUI

/// 三模块公共骨架：面板、标题栏、白卡片、状态视图。
/// 布局与尺寸逐字对齐 Android `WidgetCommon.kt`（dp≈pt）。

// MARK: - 统计胶囊

struct ModuleChipView: View {
    let text: String
    let foreground: Color
    let background: Color
    let fontScale: Int

    var body: some View {
        Text(text)
            .font(WidgetFont.fs(fontScale, 10, weight: .bold))
            .foregroundStyle(foreground)
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background(background, in: Capsule())
            .lineLimit(1)
    }
}

// MARK: - 标题栏

struct ModuleHeaderView<Chip: View>: View {
    let module: WidgetModule
    let fontScale: Int
    let opacity: Int
    let palette: ModulePalette
    /// ＋ 快捷动作的站内相对路径，nil 不渲染
    let addPath: String?
    @ViewBuilder var chip: () -> Chip

    var body: some View {
        HStack(spacing: 6) {
            Text("\(module.emoji) \(module.title)")
                .font(WidgetFont.fs(fontScale, 14, weight: .bold))
                .foregroundStyle(palette.text)
            chip()
            Spacer(minLength: 4)
            Button(intent: RefreshModuleWidgetIntent(module: module)) {
                Text("↻").font(WidgetFont.fs(fontScale, 16, weight: .bold))
            }
            .buttonStyle(.plain)
            .foregroundStyle(palette.brand)
            if let addPath, let url = ModuleLink.deepLink(path: addPath) {
                Link(destination: url) {
                    Text("＋").font(WidgetFont.fs(fontScale, 17, weight: .bold))
                }
                .foregroundStyle(palette.brand)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(palette.headerColor(opacity: opacity))
    }
}

/// 无 chip 的标题栏便利构造
extension ModuleHeaderView where Chip == EmptyView {
    init(module: WidgetModule, fontScale: Int, opacity: Int,
         palette: ModulePalette, addPath: String?) {
        self.init(module: module, fontScale: fontScale, opacity: opacity,
                  palette: palette, addPath: addPath) { EmptyView() }
    }
}

// MARK: - 白卡片

struct ModuleCardView<Content: View>: View {
    let opacity: Int
    let palette: ModulePalette
    /// 小卡紧凑内边距（垂直收紧，左右不变）
    var compact: Bool = false
    @ViewBuilder var content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(palette.cardColor(opacity: opacity),
                    in: RoundedRectangle(cornerRadius: WidgetMetrics.cardRadius))
        .padding(.horizontal, 10)
        .padding(.top, compact ? 4 : 7)
        .padding(.bottom, compact ? 3 : 5)
    }
}

// MARK: - 状态视图

/// 未配置（未登录且无 token）：点击进 App 对应模块页。
struct ModuleNotReadyView: View {
    let module: WidgetModule
    let fontScale: Int
    let palette: ModulePalette

    var body: some View {
        VStack(spacing: 6) {
            Text(module.emoji).font(.system(size: 22))
            Text(module.notReadyText)
                .font(WidgetFont.fs(fontScale, 13, weight: .medium))
                .foregroundStyle(palette.brand)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .padding(16)
        .widgetURL(ModuleLink.deepLink(path: module.webPath))
    }
}

/// 已配置但无业务数据。
struct ModuleEmptyView: View {
    let module: WidgetModule
    let fontScale: Int
    let palette: ModulePalette

    var body: some View {
        VStack(spacing: 6) {
            Text("📭").font(.system(size: 22))
            Text(module.emptyText)
                .font(WidgetFont.fs(fontScale, 12))
                .foregroundStyle(palette.sub)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 16)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// 首次拉取尚未返回：中性加载提示。
struct ModuleLoadingCard: View {
    let opacity: Int
    let fontScale: Int
    let palette: ModulePalette

    var body: some View {
        ModuleCardView(opacity: opacity, palette: palette) {
            Text("加载中…")
                .font(WidgetFont.fs(fontScale, 12))
                .foregroundStyle(palette.sub)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
        }
    }
}

/// 拉取失败且无缓存：卡片内提示，绝不伪装成「没有数据」。
struct ModuleFailedCard: View {
    let message: String
    let opacity: Int
    let fontScale: Int
    let palette: ModulePalette

    var body: some View {
        ModuleCardView(opacity: opacity, palette: palette) {
            Text("⚠️ \(message)，暂无缓存数据，将自动重试")
                .font(WidgetFont.fs(fontScale, 12))
                .foregroundStyle(palette.red)
                .lineLimit(2)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
        }
    }
}

/// 失败但有缓存：内容顶部内联警告，下方继续展示旧数据。
struct ModuleFailedLine: View {
    let message: String
    let fontScale: Int
    let palette: ModulePalette

    var body: some View {
        Text("⚠️ \(message)")
            .font(WidgetFont.fs(fontScale, 10))
            .foregroundStyle(palette.red)
            .lineLimit(2)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.bottom, 3)
    }
}

extension WidgetModule {
    /// 模块在 App 内的网页路径（未配置态整卡点击入口）
    var webPath: String { "/\(rawValue)" }
}
