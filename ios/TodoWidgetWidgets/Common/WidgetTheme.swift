import SwiftUI

/// 小组件手动主题色板（light/dark），不跟随系统深色，色值对齐 Android `WLight/WDark`。
struct WidgetPalette {
    let text: Color
    let sub: Color
    let overdue: Color
    let today: Color
    let brand: Color
    let panel: Color
    let header: Color
    let card: Color

    static let light = WidgetPalette(
        text: Color(hex: 0x14141E),
        sub: Color(hex: 0x666E8F),
        overdue: Color(hex: 0xCF1322),
        today: Color(hex: 0x2563EB),
        brand: Color(hex: 0x7C3AED),
        panel: Color(hex: 0xEDEDED),
        header: Color(hex: 0xF5F5F5),
        card: Color(hex: 0xFFFFFF)
    )

    static let dark = WidgetPalette(
        text: Color(hex: 0xF2F1F7),
        sub: Color(hex: 0xB6B0CC),
        overdue: Color(hex: 0xFF6B6B),
        today: Color(hex: 0x60A5FA),
        brand: Color(hex: 0xB97BFF),
        panel: Color(hex: 0x1C1C1E),
        header: Color(hex: 0x2C2C2E),
        card: Color(hex: 0x38383A)
    )

    static func palette(theme: String) -> WidgetPalette {
        theme == "dark" ? .dark : .light
    }
}

/// 小组件视觉常量，对齐 Android WidgetUi（dp≈pt）。
enum WidgetMetrics {
    static let cardGap: CGFloat = 5
    static let cardRadius: CGFloat = 12
    static let rootRadius: CGFloat = 22
    static let panelAlphaScale: Double = 0.9
    static let checkCircleSize: CGFloat = 22
}

/// 字号档位：0=小 0.88、1=中 1、2=大 1.15，对齐 Android fontFactor。
enum WidgetFont {
    static func factor(_ scale: Int) -> Double {
        switch scale {
        case 0: return 0.88
        case 2: return 1.15
        default: return 1.0
        }
    }

    static func fs(_ scale: Int, _ base: CGFloat, weight: Font.Weight = .regular) -> Font {
        Font.system(size: base * CGFloat(factor(scale)), weight: weight)
    }
}

extension WidgetPalette {
    /// 灰底面板：alpha = 不透明度/100 × 0.9
    func panelColor(opacity: Int) -> Color {
        panel.opacity(Double(opacity) / 100.0 * WidgetMetrics.panelAlphaScale)
    }

    func headerColor(opacity: Int) -> Color {
        header.opacity(Double(opacity) / 100.0)
    }

    func cardColor(opacity: Int) -> Color {
        card.opacity(Double(opacity) / 100.0)
    }
}
