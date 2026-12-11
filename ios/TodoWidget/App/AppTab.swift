import Foundation

/// 底部 Tab 定义。对齐 Android：待办/基金/体重/资产/我的五个常驻 Tab，
/// 仪表盘（dashboard）仅在账号默认首页偏好为 dashboard 时条件插入。
enum AppTab: String, CaseIterable {
    case dashboard
    case todo
    case fund
    case weight
    case asset
    case me

    /// 原生标题
    var title: String {
        switch self {
        case .dashboard: return "仪表盘"
        case .todo: return "待办"
        case .fund: return "基金"
        case .weight: return "体重"
        case .asset: return "资产"
        case .me: return "我的"
        }
    }

    /// SF Symbols 图标名
    var systemImage: String {
        switch self {
        case .dashboard: return "square.grid.2x2"
        case .todo: return "checklist"
        case .fund: return "chart.line.uptrend.xyaxis"
        case .weight: return "scalemass"
        case .asset: return "wallet.pass"
        case .me: return "person.circle"
        }
    }

    /// 对应网页核心路径；「我的」是原生页，为 nil
    var corePath: String? {
        switch self {
        case .dashboard: return "/dashboard"
        case .todo: return "/todo"
        case .fund: return "/fund"
        case .weight: return "/weight"
        case .asset: return "/asset"
        case .me: return nil
        }
    }
}
