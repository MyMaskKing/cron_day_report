import Foundation

/// 体重/基金/资产三类小组件响应，字段对齐 Android `WidgetModels.kt` 与后端 *-widget 端点。
/// 旧后端不下发的字段经 `@DecodableDefault` 回退默认值，不崩。

// MARK: - 模块标识

/// 模块枚举：rawValue 即网络路径片段；prefix 同时用作共享存储键前缀，
/// 保证四模块同 widgetID 不撞键。对齐 Android `WidgetCommon.kt#WidgetModule`。
enum WidgetModule: String, CaseIterable, Codable {
    case weight
    case fund
    case asset

    var prefix: String {
        switch self {
        case .weight: return "wgt_"
        case .fund: return "fnd_"
        case .asset: return "ast_"
        }
    }

    var emoji: String {
        switch self {
        case .weight: return "⚖️"
        case .fund: return "📈"
        case .asset: return "💰"
        }
    }

    var title: String {
        switch self {
        case .weight: return "体重"
        case .fund: return "基金"
        case .asset: return "资产"
        }
    }

    var notReadyText: String {
        switch self {
        case .weight: return "打开 App 登录后显示体重"
        case .fund: return "打开 App 登录后显示基金"
        case .asset: return "打开 App 登录后显示资产"
        }
    }

    var emptyText: String {
        switch self {
        case .weight: return "还没有体重成员，去 App 体重页添加"
        case .fund: return "当前没有持仓，去 App 基金页添加"
        case .asset: return "本月还没有资产记录，去 App 录入第一条"
        }
    }

    /// 登录态端点路径
    var authPath: String { "/api/\(rawValue)-widget" }
    /// 免密端点路径前缀（后接 token）
    var publicPath: String { "/api/public/\(rawValue)-widget/" }
}

// MARK: - 体重

struct WeightWidgetResponse: Decodable {
    @DefaultFalse var success: Bool = false
    var today: String?
    /// jin=斤（库内 kg×2 展示），kg=公斤
    @DefaultString var unit: String = ""
    var openPath: String?
    var addPath: String?
    @DefaultArray var members: [WeightMember] = []
    @DefaultArray var series: [WeightSeries] = []
}

struct WeightMember: Decodable {
    let id: Int64
    @DefaultString var name: String = ""
    @DefaultFalse var isSelf: Bool = false
    @DefaultFalse var filledToday: Bool = false
    /// 该成员自己的免密打卡链接 /w/:token，无 token 为 nil
    var addPath: String?
}

struct WeightPoint: Decodable {
    /// MM-DD
    @DefaultString var date: String = ""
    /// 库内 kg 原值，单位换算由端上按 unit 处理
    @DefaultDouble var weight: Double = 0
}

struct WeightSeries: Decodable {
    let memberId: Int64
    @DefaultArray var points: [WeightPoint] = []
    var latestWeight: Double?
    var latestDate: String?
    /// 末条较前一条差值（kg），首条为 nil
    var delta: Double?
    /// 区间均值（kg），无记录为 nil
    var avg: Double?
}

// MARK: - 基金

struct FundWidgetResponse: Decodable {
    @DefaultFalse var success: Bool = false
    var openPath: String?
    var addPath: String?
    @DecodableDefault<FundTotals> var totals: FundTotals = FundTotals()
    /// 今日总收益较昨日差额，无昨日快照为 nil
    var profitDelta: Double?
    @DefaultArray var profitSeries: [FundProfitPoint] = []
    @DefaultInt var holdingCount: Int = 0
    @DefaultArray var holdings: [FundHolding] = []
    /// 首条可读的组合/持仓信号，无则 nil
    var signal: String?
}

struct FundTotals: Decodable {
    @DefaultDouble var cost: Double = 0
    @DefaultDouble var value: Double = 0
    @DefaultDouble var profit: Double = 0
    @DefaultDouble var rate: Double = 0
}

/// 缺键时回退零值汇总
extension FundTotals: DecodableDefaultSource {
    static var defaultValue: FundTotals { FundTotals() }
}

struct FundProfitPoint: Decodable {
    /// YYYY-MM-DD
    @DefaultString var date: String = ""
    @DefaultDouble var profit: Double = 0
}

struct FundHolding: Decodable {
    let id: Int64
    @DefaultString var code: String = ""
    @DefaultString var name: String = ""
    @DefaultDouble var value: Double = 0
    @DefaultDouble var profit: Double = 0
    @DefaultDouble var rate: Double = 0
    /// 日涨幅 %（带符号）
    @DefaultDouble var gszzl: Double = 0
    @DefaultDouble var currentNav: Double = 0
    /// 实时净值缺失、走缓存/成本价兜底时 true
    @DefaultFalse var navStale: Bool = false
    /// 占组合现值百分比
    @DefaultDouble var weightPct: Double = 0
}

// MARK: - 资产

struct AssetWidgetResponse: Decodable {
    @DefaultFalse var success: Bool = false
    /// 最新有记录月份 YYYY-MM，无记录为 nil
    var month: String?
    var openPath: String?
    var addPath: String?
    @DecodableDefault<AssetLatest> var latest: AssetLatest = AssetLatest()
    /// 净资产较上月差额，无上月为 nil
    var netWorthChange: Double?
    var prevMonth: String?
    @DefaultArray var netSeries: [AssetNetPoint] = []
    var goal: AssetGoal?
    @DefaultArray var typeTotals: [AssetTypeTotal] = []
}

struct AssetLatest: Decodable {
    @DefaultDouble var assets: Double = 0
    /// 信用支付负债（正数）
    @DefaultDouble var debt: Double = 0
    @DefaultDouble var netWorth: Double = 0
}

/// 缺键时回退零值最新快照
extension AssetLatest: DecodableDefaultSource {
    static var defaultValue: AssetLatest { AssetLatest() }
}

struct AssetNetPoint: Decodable {
    /// YYYY-MM
    @DefaultString var month: String = ""
    @DefaultDouble var net: Double = 0
}

struct AssetGoal: Decodable {
    @DefaultDouble var target: Double = 0
    @DefaultDouble var current: Double = 0
    @DefaultDouble var remaining: Double = 0
    /// 完成百分比 0-100
    @DefaultDouble var progress: Double = 0
}

struct AssetTypeTotal: Decodable {
    /// bank/alipay/wechat/investment/credit/cash
    @DefaultString var type: String = ""
    @DefaultDouble var balance: Double = 0
}
