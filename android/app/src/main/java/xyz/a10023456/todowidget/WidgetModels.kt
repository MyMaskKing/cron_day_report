package xyz.a10023456.todowidget

import kotlinx.serialization.Serializable

/**
 * 体重/基金/资产三类小组件的后端响应模型，字段与 src/api 下 *-widget 端点契约一一对应。
 * 统一宽松解析（ignoreUnknownKeys + coerceInputValues，见 ModuleWidgetRepo.json），
 * 旧后端不下发的字段走默认值不崩。
 */

// ==================== 体重 ====================

@Serializable
data class WeightWidgetResponse(
    val success: Boolean = false,
    val today: String? = null,
    /** jin=斤（库内 kg×2 展示），kg=公斤 */
    val unit: String = "jin",
    val open_path: String? = null,
    val add_path: String? = null,
    val members: List<WeightMember> = emptyList(),
    val series: List<WeightSeries> = emptyList()
)

@Serializable
data class WeightMember(
    val id: Long,
    val name: String,
    val is_self: Boolean = false,
    val filled_today: Boolean = false,
    /** 该成员自己的免密打卡链接 /w/:token，无 token 为 null（旧后端不下发时走默认 null） */
    val add_path: String? = null
)

@Serializable
data class WeightPoint(
    /** MM-DD */
    val date: String,
    /** 库内 kg 原值，单位换算由端上按 unit 处理 */
    val weight: Double
)

@Serializable
data class WeightSeries(
    val member_id: Long,
    val points: List<WeightPoint> = emptyList(),
    val latest_weight: Double? = null,
    val latest_date: String? = null,
    /** 末条较前一条差值（kg），首条为 null */
    val delta: Double? = null,
    /** 区间均值（kg），无记录为 null */
    val avg: Double? = null
)

// ==================== 基金 ====================

@Serializable
data class FundWidgetResponse(
    val success: Boolean = false,
    val open_path: String? = null,
    val add_path: String? = null,
    val totals: FundTotals = FundTotals(),
    /** 今日总收益较昨日差额，无昨日快照为 null */
    val profit_delta: Double? = null,
    val profit_series: List<FundProfitPoint> = emptyList(),
    val holding_count: Int = 0,
    val holdings: List<FundHolding> = emptyList(),
    /** 首条可读的组合/持仓信号，无则 null */
    val signal: String? = null
)

@Serializable
data class FundTotals(
    val cost: Double = 0.0,
    val value: Double = 0.0,
    val profit: Double = 0.0,
    val rate: Double = 0.0
)

@Serializable
data class FundProfitPoint(
    /** YYYY-MM-DD */
    val date: String,
    val profit: Double
)

@Serializable
data class FundHolding(
    val id: Long,
    val code: String,
    val name: String,
    val value: Double = 0.0,
    val profit: Double = 0.0,
    val rate: Double = 0.0,
    /** 日涨幅 %（带符号） */
    val gszzl: Double = 0.0,
    val current_nav: Double = 0.0,
    /** 实时净值缺失、走缓存/成本价兜底时 true */
    val nav_stale: Boolean = false,
    /** 占组合现值百分比 */
    val weight_pct: Double = 0.0
)

// ==================== 资产 ====================

@Serializable
data class AssetWidgetResponse(
    val success: Boolean = false,
    /** 最新有记录月份 YYYY-MM，无记录为 null */
    val month: String? = null,
    val open_path: String? = null,
    val add_path: String? = null,
    val latest: AssetLatest = AssetLatest(),
    /** 净资产较上月差额，无上月为 null */
    val net_worth_change: Double? = null,
    val prev_month: String? = null,
    val net_series: List<AssetNetPoint> = emptyList(),
    val goal: AssetGoal? = null,
    val type_totals: List<AssetTypeTotal> = emptyList()
)

@Serializable
data class AssetLatest(
    val assets: Double = 0.0,
    /** 信用支付负债（正数） */
    val debt: Double = 0.0,
    val net_worth: Double = 0.0
)

@Serializable
data class AssetNetPoint(
    val month: String,
    val net: Double
)

@Serializable
data class AssetGoal(
    val target: Double = 0.0,
    val current: Double = 0.0,
    val remaining: Double = 0.0,
    /** 完成百分比 0-100 */
    val progress: Double = 0.0
)

@Serializable
data class AssetTypeTotal(
    /** bank/alipay/wechat/investment/credit/cash */
    val type: String,
    val balance: Double = 0.0
)
