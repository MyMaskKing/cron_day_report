import Foundation
import SwiftUI

/// 三模块小组件格式化与语义色，逐句对齐 Android 三个 *WidgetUi.kt 的私有 helper。
enum ModuleFormat {
    /// 千分位数字（固定小数位，US locale 规避部分地区逗号小数点）。
    static func num(_ v: Double, _ decimals: Int) -> String {
        String(format: "%,.\(decimals)f", locale: Locale(identifier: "en_US_POSIX"), v)
    }

    /// 带符号数字（负号由格式化自带，正数补 +）。
    static func signed(_ v: Double, _ decimals: Int) -> String {
        (v > 0 ? "+" : "") + num(v, decimals)
    }

    static func signedPct(_ v: Double) -> String { "\(signed(v, 2))%" }

    /// 大额简写：≥1 万显示 x.x 万，保留负号（信用负债展示为负值）。
    static func wan(_ v: Double) -> String {
        let a = abs(v)
        let s = a >= 10000 ? "\(num(a / 10000, 1))万" : num(a, 0)
        return v < 0 ? "-\(s)" : s
    }

    /// 钱包类型 → 中文名
    static func typeLabel(_ type: String) -> String {
        switch type {
        case "bank": return "银行卡"
        case "alipay": return "支付宝"
        case "wechat": return "微信"
        case "investment": return "投资"
        case "credit": return "信用"
        case "cash": return "现金"
        default: return type
        }
    }
}

/// 模块深链：站内相对路径包成 todowidget://open?path=，由 App 端 DeepLinkBus 接走。
enum ModuleLink {
    static func deepLink(path: String) -> URL? {
        guard path.hasPrefix("/") else { return nil }
        var components = URLComponents()
        components.scheme = "todowidget"
        components.host = "open"
        components.queryItems = [URLQueryItem(name: "path", value: path)]
        return components.url
    }
}

// MARK: - 体重换算

extension WeightWidgetResponse {
    /// jin=斤展示（库内 kg×2，保留 1 位）；kg 原值保留 1 位。
    func displayWeight(_ kg: Double?) -> Double? {
        guard let kg else { return nil }
        return unit == "kg" ? kg : kg * 2.0
    }

    var unitLabel: String { unit == "kg" ? "公斤" : "斤" }

    /// 当前选中成员：本地记忆优先，回退本人成员，再回退首位。
    func selectMember(selectedID: Int64) -> WeightMember? {
        members.first { $0.id == selectedID }
            ?? members.first { $0.isSelf }
            ?? members.first
    }

    func series(of memberID: Int64) -> WeightSeries? {
        series.first { $0.memberId == memberID }
    }
}

// MARK: - 语义色

/// 红涨绿跌（基金）：正值红、负值绿、零/空灰。
func fundColor(_ v: Double?, palette: ModulePalette) -> Color {
    guard let v, v != 0 else { return palette.sub }
    return v > 0 ? palette.red : palette.green
}

/// 资产语义：增长绿、下降红、零/空灰。
func assetColor(_ v: Double?, palette: ModulePalette) -> Color {
    guard let v, v != 0 else { return palette.sub }
    return v > 0 ? palette.green : palette.red
}

/// 增重红 / 减重绿 / 持平或无对比灰。
func weightDeltaColor(_ delta: Double?, palette: ModulePalette) -> Color {
    guard let delta else { return palette.sub }
    if delta > 0 { return palette.red }
    if delta < 0 { return palette.green }
    return palette.sub
}

/// 体重较上次文案
func weightDeltaText(_ delta: Double?, unitLabel: String) -> String {
    guard let delta else { return "暂无对比" }
    if delta > 0 { return "↑ \(ModuleFormat.num(abs(delta), 1)) \(unitLabel) · 较上次" }
    if delta < 0 { return "↓ \(ModuleFormat.num(abs(delta), 1)) \(unitLabel) · 较上次" }
    return "持平 · 较上次"
}

/// 钱包类型固定色（与 demo 分布条同色，信用为独立暖橙）。
func typeColor(_ type: String, palette: ModulePalette) -> Color {
    switch type {
    case "bank": return palette.brand
    case "investment": return palette.blue
    case "alipay": return palette.green
    case "cash": return palette.warn
    case "wechat": return palette.sub
    case "credit": return ModulePalette.creditOrange
    default: return palette.sub
    }
}
