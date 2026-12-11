import SwiftUI

/// 三模块小组件色板，色值逐字对齐 Android `WidgetCommon.kt#LightRaw/DarkRaw`。
/// 不跟随系统深色，由配置 Intent 的 widgetTheme 手动切换。
struct ModulePalette {
    let text: Color
    let sub: Color
    let brand: Color
    let red: Color
    let blue: Color
    let green: Color
    let warn: Color
    let card: Color
    let panel: Color
    let header: Color

    static let light = ModulePalette(
        text: Color(hex: 0x14141E),
        sub: Color(hex: 0x666E8F),
        brand: Color(hex: 0x7C3AED),
        red: Color(hex: 0xCF1322),
        blue: Color(hex: 0x2563EB),
        green: Color(hex: 0x16A34A),
        warn: Color(hex: 0xD46B08),
        card: Color(hex: 0xFFFFFF),
        panel: Color(hex: 0xEDEDED),
        header: Color(hex: 0xF5F5F5)
    )

    static let dark = ModulePalette(
        text: Color(hex: 0xF2F1F7),
        sub: Color(hex: 0xB6B0CC),
        brand: Color(hex: 0xB97BFF),
        red: Color(hex: 0xFF6B6B),
        blue: Color(hex: 0x60A5FA),
        green: Color(hex: 0x4ADE80),
        warn: Color(hex: 0xFBBF24),
        card: Color(hex: 0x38383A),
        panel: Color(hex: 0x1C1C1E),
        header: Color(hex: 0x2C2C2E)
    )

    /// 信用负债独立暖橙，浅深主题同色（对齐 Android typeColor credit 0xFFE8833A）
    static let creditOrange = Color(hex: 0xE8833A)

    static func palette(theme: String) -> ModulePalette {
        theme == "dark" ? .dark : .light
    }

    /// 中性分隔/未选中底色：text 色 8% alpha
    var lineBg: Color { text.opacity(0.08) }
}

extension ModulePalette {
    /// 灰底比卡片更透：alpha = 不透明度/100 × 0.9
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
