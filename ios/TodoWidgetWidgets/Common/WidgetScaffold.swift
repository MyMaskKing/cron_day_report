import SwiftUI

/// 未配置/未登录占位，对齐 Android NotReady。
struct WidgetNotReady: View {
    let fontScale: Int
    let palette: WidgetPalette

    var body: some View {
        VStack(spacing: 6) {
            Text("📝").font(.system(size: 22))
            Text("打开 App 登录后显示待办")
                .font(WidgetFont.fs(fontScale, 13, weight: .medium))
                .foregroundStyle(palette.brand)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .padding(16)
    }
}

/// 空数据/失败占位卡片。
struct WidgetEmptyCard: View {
    let failed: Bool
    let fontScale: Int
    let palette: WidgetPalette
    let opacity: Int

    var body: some View {
        WidgetCardContainer(palette: palette, opacity: opacity) {
            Text(failed ? "⚠️ 连接失败，暂无缓存数据，将自动重试" : "🎉 当前范围没有待办")
                .font(WidgetFont.fs(fontScale, 13))
                .foregroundStyle(failed ? palette.overdue : palette.sub)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
        }
    }
}

/// 卡片容器：圆角 12、卡片色随不透明度，内边距对齐 Android CardScaffold（左右 12/上 6/下 3）。
struct WidgetCardContainer<Content: View>: View {
    let palette: WidgetPalette
    let opacity: Int
    @ViewBuilder var content: () -> Content

    var body: some View {
        VStack(spacing: 0) {
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(palette.cardColor(opacity: opacity), in: RoundedRectangle(cornerRadius: WidgetMetrics.cardRadius))
        .padding(.horizontal, 12)
        .padding(.top, 6)
        .padding(.bottom, 3)
    }
}

/// 失败提示行（有缓存时列表继续展示在下方）。
struct WidgetFailureLine: View {
    let message: String
    let fontScale: Int
    let palette: WidgetPalette

    var body: some View {
        Text("⚠️ \(message)")
            .font(WidgetFont.fs(fontScale, 11))
            .foregroundStyle(palette.overdue)
            .lineLimit(2)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.bottom, 2)
    }
}
