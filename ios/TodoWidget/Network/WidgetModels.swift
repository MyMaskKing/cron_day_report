import Foundation

/// 体重/基金/资产三类小组件响应，字段对齐 Android `WidgetModels.kt` 与后端 *-widget 端点。
/// 旧后端不下发的字段经手写 decodeIfPresent 回退默认值，不崩。
/// 宽松解码说明同 TodoModels：本工具链 property wrapper/属性默认值缺键均抛错，
/// 故纯 Decodable 模型统一显式 CodingKeys + extension init(from:)。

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
    var success: Bool = false
    var today: String?
    /// jin=斤（库内 kg×2 展示），kg=公斤
    var unit: String = ""
    var openPath: String?
    var addPath: String?
    var members: [WeightMember] = []
    var series: [WeightSeries] = []

    enum CodingKeys: String, CodingKey {
        case success, today, unit, openPath, addPath, members, series
    }
}

extension WeightWidgetResponse {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        success = try c.decodeIfPresent(Bool.self, forKey: .success) ?? false
        today = try c.decodeIfPresent(String.self, forKey: .today)
        unit = try c.decodeIfPresent(String.self, forKey: .unit) ?? ""
        openPath = try c.decodeIfPresent(String.self, forKey: .openPath)
        addPath = try c.decodeIfPresent(String.self, forKey: .addPath)
        members = try c.decodeIfPresent([WeightMember].self, forKey: .members) ?? []
        series = try c.decodeIfPresent([WeightSeries].self, forKey: .series) ?? []
    }
}

struct WeightMember: Decodable {
    let id: Int64
    var name: String = ""
    var isSelf: Bool = false
    var filledToday: Bool = false
    /// 该成员自己的免密打卡链接 /w/:token，无 token 为 nil
    var addPath: String?

    enum CodingKeys: String, CodingKey {
        case id, name, isSelf, filledToday, addPath
    }
}

extension WeightMember {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int64.self, forKey: .id)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        isSelf = try c.decodeIfPresent(Bool.self, forKey: .isSelf) ?? false
        filledToday = try c.decodeIfPresent(Bool.self, forKey: .filledToday) ?? false
        addPath = try c.decodeIfPresent(String.self, forKey: .addPath)
    }
}

struct WeightPoint: Decodable {
    /// MM-DD
    var date: String = ""
    /// 库内 kg 原值，单位换算由端上按 unit 处理
    var weight: Double = 0

    enum CodingKeys: String, CodingKey {
        case date, weight
    }
}

extension WeightPoint {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        date = try c.decodeIfPresent(String.self, forKey: .date) ?? ""
        weight = try c.decodeIfPresent(Double.self, forKey: .weight) ?? 0
    }
}

struct WeightSeries: Decodable {
    let memberId: Int64
    var points: [WeightPoint] = []
    var latestWeight: Double?
    var latestDate: String?
    /// 末条较前一条差值（kg），首条为 nil
    var delta: Double?
    /// 区间均值（kg），无记录为 nil
    var avg: Double?

    enum CodingKeys: String, CodingKey {
        case memberId, points, latestWeight, latestDate, delta, avg
    }
}

extension WeightSeries {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        memberId = try c.decode(Int64.self, forKey: .memberId)
        points = try c.decodeIfPresent([WeightPoint].self, forKey: .points) ?? []
        latestWeight = try c.decodeIfPresent(Double.self, forKey: .latestWeight)
        latestDate = try c.decodeIfPresent(String.self, forKey: .latestDate)
        delta = try c.decodeIfPresent(Double.self, forKey: .delta)
        avg = try c.decodeIfPresent(Double.self, forKey: .avg)
    }
}

// MARK: - 基金

struct FundWidgetResponse: Decodable {
    var success: Bool = false
    var openPath: String?
    var addPath: String?
    var totals: FundTotals = FundTotals()
    /// 今日总收益较昨日差额，无昨日快照为 nil
    var profitDelta: Double?
    var profitSeries: [FundProfitPoint] = []
    var holdingCount: Int = 0
    var holdings: [FundHolding] = []
    /// 首条可读的组合/持仓信号，无则 nil
    var signal: String?

    enum CodingKeys: String, CodingKey {
        case success, openPath, addPath, totals, profitDelta, profitSeries
        case holdingCount, holdings, signal
    }
}

extension FundWidgetResponse {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        success = try c.decodeIfPresent(Bool.self, forKey: .success) ?? false
        openPath = try c.decodeIfPresent(String.self, forKey: .openPath)
        addPath = try c.decodeIfPresent(String.self, forKey: .addPath)
        totals = try c.decodeIfPresent(FundTotals.self, forKey: .totals) ?? FundTotals()
        profitDelta = try c.decodeIfPresent(Double.self, forKey: .profitDelta)
        profitSeries = try c.decodeIfPresent([FundProfitPoint].self, forKey: .profitSeries) ?? []
        holdingCount = try c.decodeIfPresent(Int.self, forKey: .holdingCount) ?? 0
        holdings = try c.decodeIfPresent([FundHolding].self, forKey: .holdings) ?? []
        signal = try c.decodeIfPresent(String.self, forKey: .signal)
    }
}

struct FundTotals: Decodable {
    var cost: Double = 0
    var value: Double = 0
    var profit: Double = 0
    var rate: Double = 0

    enum CodingKeys: String, CodingKey {
        case cost, value, profit, rate
    }
}

extension FundTotals {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        cost = try c.decodeIfPresent(Double.self, forKey: .cost) ?? 0
        value = try c.decodeIfPresent(Double.self, forKey: .value) ?? 0
        profit = try c.decodeIfPresent(Double.self, forKey: .profit) ?? 0
        rate = try c.decodeIfPresent(Double.self, forKey: .rate) ?? 0
    }
}

struct FundProfitPoint: Decodable {
    /// YYYY-MM-DD
    var date: String = ""
    var profit: Double = 0

    enum CodingKeys: String, CodingKey {
        case date, profit
    }
}

extension FundProfitPoint {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        date = try c.decodeIfPresent(String.self, forKey: .date) ?? ""
        profit = try c.decodeIfPresent(Double.self, forKey: .profit) ?? 0
    }
}

struct FundHolding: Decodable {
    let id: Int64
    var code: String = ""
    var name: String = ""
    var value: Double = 0
    var profit: Double = 0
    var rate: Double = 0
    /// 日涨幅 %（带符号）
    var gszzl: Double = 0
    var currentNav: Double = 0
    /// 实时净值缺失、走缓存/成本价兜底时 true
    var navStale: Bool = false
    /// 占组合现值百分比
    var weightPct: Double = 0

    enum CodingKeys: String, CodingKey {
        case id, code, name, value, profit, rate, gszzl, currentNav, navStale, weightPct
    }
}

extension FundHolding {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int64.self, forKey: .id)
        code = try c.decodeIfPresent(String.self, forKey: .code) ?? ""
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        value = try c.decodeIfPresent(Double.self, forKey: .value) ?? 0
        profit = try c.decodeIfPresent(Double.self, forKey: .profit) ?? 0
        rate = try c.decodeIfPresent(Double.self, forKey: .rate) ?? 0
        gszzl = try c.decodeIfPresent(Double.self, forKey: .gszzl) ?? 0
        currentNav = try c.decodeIfPresent(Double.self, forKey: .currentNav) ?? 0
        navStale = try c.decodeIfPresent(Bool.self, forKey: .navStale) ?? false
        weightPct = try c.decodeIfPresent(Double.self, forKey: .weightPct) ?? 0
    }
}

// MARK: - 资产

struct AssetWidgetResponse: Decodable {
    var success: Bool = false
    /// 最新有记录月份 YYYY-MM，无记录为 nil
    var month: String?
    var openPath: String?
    var addPath: String?
    var latest: AssetLatest = AssetLatest()
    /// 净资产较上月差额，无上月为 nil
    var netWorthChange: Double?
    var prevMonth: String?
    var netSeries: [AssetNetPoint] = []
    var goal: AssetGoal?
    var typeTotals: [AssetTypeTotal] = []

    enum CodingKeys: String, CodingKey {
        case success, month, openPath, addPath, latest, netWorthChange
        case prevMonth, netSeries, goal, typeTotals
    }
}

extension AssetWidgetResponse {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        success = try c.decodeIfPresent(Bool.self, forKey: .success) ?? false
        month = try c.decodeIfPresent(String.self, forKey: .month)
        openPath = try c.decodeIfPresent(String.self, forKey: .openPath)
        addPath = try c.decodeIfPresent(String.self, forKey: .addPath)
        latest = try c.decodeIfPresent(AssetLatest.self, forKey: .latest) ?? AssetLatest()
        netWorthChange = try c.decodeIfPresent(Double.self, forKey: .netWorthChange)
        prevMonth = try c.decodeIfPresent(String.self, forKey: .prevMonth)
        netSeries = try c.decodeIfPresent([AssetNetPoint].self, forKey: .netSeries) ?? []
        goal = try c.decodeIfPresent(AssetGoal.self, forKey: .goal)
        typeTotals = try c.decodeIfPresent([AssetTypeTotal].self, forKey: .typeTotals) ?? []
    }
}

struct AssetLatest: Decodable {
    var assets: Double = 0
    /// 信用支付负债（正数）
    var debt: Double = 0
    var netWorth: Double = 0

    enum CodingKeys: String, CodingKey {
        case assets, debt, netWorth
    }
}

extension AssetLatest {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        assets = try c.decodeIfPresent(Double.self, forKey: .assets) ?? 0
        debt = try c.decodeIfPresent(Double.self, forKey: .debt) ?? 0
        netWorth = try c.decodeIfPresent(Double.self, forKey: .netWorth) ?? 0
    }
}

struct AssetNetPoint: Decodable {
    /// YYYY-MM
    var month: String = ""
    var net: Double = 0

    enum CodingKeys: String, CodingKey {
        case month, net
    }
}

extension AssetNetPoint {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        month = try c.decodeIfPresent(String.self, forKey: .month) ?? ""
        net = try c.decodeIfPresent(Double.self, forKey: .net) ?? 0
    }
}

struct AssetGoal: Decodable {
    var target: Double = 0
    var current: Double = 0
    var remaining: Double = 0
    /// 完成百分比 0-100
    var progress: Double = 0

    enum CodingKeys: String, CodingKey {
        case target, current, remaining, progress
    }
}

extension AssetGoal {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        target = try c.decodeIfPresent(Double.self, forKey: .target) ?? 0
        current = try c.decodeIfPresent(Double.self, forKey: .current) ?? 0
        remaining = try c.decodeIfPresent(Double.self, forKey: .remaining) ?? 0
        progress = try c.decodeIfPresent(Double.self, forKey: .progress) ?? 0
    }
}

struct AssetTypeTotal: Decodable {
    /// bank/alipay/wechat/investment/credit/cash
    var type: String = ""
    var balance: Double = 0

    enum CodingKeys: String, CodingKey {
        case type, balance
    }
}

extension AssetTypeTotal {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        type = try c.decodeIfPresent(String.self, forKey: .type) ?? ""
        balance = try c.decodeIfPresent(Double.self, forKey: .balance) ?? 0
    }
}
