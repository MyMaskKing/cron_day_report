import SwiftUI

// MARK: - Hex 构造

extension Color {
    /// 用 0xRRGGBB 构造，对齐 Android `Color(0xFF......)`。
    init(hex: UInt32) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(red: r, green: g, blue: b)
    }
}

// MARK: - 三主题色板

/// 原生壳配色，色值逐字对齐 Android `Theme.kt`。主题 key 与网页一致：light/dark/eye。
struct AppColors {
    let primary: Color
    let onPrimary: Color
    let secondaryContainer: Color
    let onSecondaryContainer: Color
    let background: Color
    let onBackground: Color
    let surface: Color
    let onSurface: Color
    let surfaceVariant: Color
    let onSurfaceVariant: Color
    let outline: Color
    let outlineVariant: Color
    let error: Color

    static let light = AppColors(
        primary: Color(hex: 0x7C3AED),
        onPrimary: Color(hex: 0xFFFFFF),
        secondaryContainer: Color(hex: 0xF3EEFE),
        onSecondaryContainer: Color(hex: 0x5B21B6),
        background: Color(hex: 0xF7F6F3),
        onBackground: Color(hex: 0x1B1D24),
        surface: Color(hex: 0xFFFFFF),
        onSurface: Color(hex: 0x1B1D24),
        surfaceVariant: Color(hex: 0xF2F1EC),
        onSurfaceVariant: Color(hex: 0x8A8E99),
        outline: Color(hex: 0xEAE8E1),
        outlineVariant: Color(hex: 0xE9ECF3),
        error: Color(hex: 0xCF1322)
    )

    static let dark = AppColors(
        primary: Color(hex: 0xB97BFF),
        onPrimary: Color(hex: 0x220049),
        secondaryContainer: Color(hex: 0x3A2D57),
        onSecondaryContainer: Color(hex: 0xE9DDFF),
        background: Color(hex: 0x131319),
        onBackground: Color(hex: 0xECECF1),
        surface: Color(hex: 0x1D1E27),
        onSurface: Color(hex: 0xECECF1),
        surfaceVariant: Color(hex: 0x2A2B36),
        onSurfaceVariant: Color(hex: 0x9AA0B0),
        outline: Color(hex: 0x2D2F3C),
        outlineVariant: Color(hex: 0x2D2F3C),
        error: Color(hex: 0xFF6B6B)
    )

    static let eye = AppColors(
        primary: Color(hex: 0x9333EA),
        onPrimary: Color(hex: 0xFFFFFF),
        secondaryContainer: Color(hex: 0xF1E6F9),
        onSecondaryContainer: Color(hex: 0x6B21A8),
        background: Color(hex: 0xF3EEE0),
        onBackground: Color(hex: 0x4A4030),
        surface: Color(hex: 0xFBF8F0),
        onSurface: Color(hex: 0x4A4030),
        surfaceVariant: Color(hex: 0xF0EBDE),
        onSurfaceVariant: Color(hex: 0x7D7358),
        outline: Color(hex: 0xE3DBC4),
        outlineVariant: Color(hex: 0xE3DBC4),
        error: Color(hex: 0xCF1322)
    )

    static func colors(for key: String) -> AppColors {
        switch key {
        case "dark": return .dark
        case "eye": return .eye
        default: return .light
        }
    }
}

// MARK: - 环境注入

private struct AppColorsKey: EnvironmentKey {
    static let defaultValue = AppColors.light
}

extension EnvironmentValues {
    var appColors: AppColors {
        get { self[AppColorsKey.self] }
        set { self[AppColorsKey.self] = newValue }
    }
}

// MARK: - 主题管理

/// 主题状态：权威值在账号，端上记录本机最近选择（对齐 Android Prefs.app_theme）。
@MainActor
final class ThemeManager: ObservableObject {
    @Published private(set) var themeKey: String
    // var 而非 let：下方 assumeIsolated 闭包内赋值，Swift 确定初始化分析不穿透闭包，let 会报 cannot assign
    private var store: SharedStoring

    // nonisolated：SwiftUI App.init 为非隔离上下文，需在此构造 ThemeManager（StateObject）。
    // @Published 存储属性不允许在非隔离 init 直接变更（SE-0327 仅放行普通属性，且 Swift 6 也将收紧），
    // App.init 实际运行于主线程，故用 assumeIsolated 进入 MainActor 隔离域完成初始化，同 JSBridge WK 回调模式。
    nonisolated init(store: SharedStoring) {
        MainActor.assumeIsolated {
            self.store = store
            self.themeKey = store.string(SharedKey.appTheme) ?? "light"
        }
    }

    var colors: AppColors { AppColors.colors(for: themeKey) }

    func update(_ key: String) {
        themeKey = key
        store.set(key, for: SharedKey.appTheme)
    }
}

// MARK: - 条件修饰

extension View {
    /// 仅在条件成立时应用变换，避免分支视图重复。
    @ViewBuilder
    func `if`<Transform: View>(_ condition: Bool, transform: (Self) -> Transform) -> some View {
        if condition {
            transform(self)
        } else {
            self
        }
    }
}
