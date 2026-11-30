package xyz.a10023456.todowidget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.actionParametersOf
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.Row
import androidx.glance.layout.RowScope
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import kotlin.math.abs

/**
 * 资产小组件：小卡（4×2）净资产 + 迷你趋势 + 年度目标细条；
 * 大卡（4×4）三数统计、近 12 月净资产面积图、目标进度卡与六类钱包当月分布（信用为负债暖色）。
 */
class AssetAppWidget : GlanceAppWidget() {
    // Exact：桌面 resize 后重新组合并更新 LocalSize，否则默认 Single 模式下尺寸恒为初始 110dp，永远切不到大卡
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val widgetId = id.resolveAppWidgetId(context)
        ModuleWidgetStateStore.publish(context, WidgetModule.ASSET, widgetId)
        maybeAssetAutoRefresh(context, widgetId)
        provideContent {
            val frame by ModuleWidgetStateStore.observe(context, WidgetModule.ASSET, widgetId)
                .collectAsState()
            AssetRoot(frame, widgetId)
        }
    }
}

private const val ASSET_AUTO_REFRESH_STALE_MS = 30L * 60 * 1000

private fun maybeAssetAutoRefresh(context: Context, widgetId: Int) {
    if (widgetId < 0) return
    val ready = Prefs.isLoggedIn(context) || Prefs.isConfigured(context, widgetId)
    if (!ready) return
    if (Prefs.isModuleCacheStale(context, WidgetModule.ASSET, widgetId, ASSET_AUTO_REFRESH_STALE_MS)) {
        ModuleWidgetActionWorker.enqueue(context, WidgetModule.ASSET, widgetId, silent = true)
    }
}

private fun fullAssetUrl(baseUrl: String, path: String?): String? = path?.let { baseUrl + it }

/** 资产语义：增长绿、下降红、零/空灰。 */
private fun assetColor(v: Double?, dark: Boolean): ColorProvider = when {
    v == null || v == 0.0 -> mwColors(dark).sub
    v > 0 -> mwColors(dark).green
    else -> mwColors(dark).red
}

/** 大额简写：≥1 万显示 x.x 万，保留负号（信用负债展示为负值）。 */
private fun wan(v: Double): String {
    val a = abs(v)
    val s = if (a >= 10000.0) "${mwNum(a / 10000.0, 1)}万" else mwNum(a, 0)
    return if (v < 0) "-$s" else s
}

/** 钱包类型 → 中文名与固定色（与 demo 分布条同色，信用为独立暖橙）。 */
private fun typeLabel(type: String): String = when (type) {
    "bank" -> "银行卡"
    "alipay" -> "支付宝"
    "wechat" -> "微信"
    "investment" -> "投资"
    "credit" -> "信用"
    "cash" -> "现金"
    else -> type
}

private fun typeColor(type: String, dark: Boolean): Color {
    val raw = mwRaw(dark)
    return when (type) {
        "bank" -> raw.brand
        "investment" -> raw.blue
        "alipay" -> raw.green
        "cash" -> raw.warn
        "wechat" -> raw.sub
        "credit" -> Color(0xFFE8833A)
        else -> raw.sub
    }
}

@Composable
private fun AssetRoot(frame: ModuleWidgetStateStore.ModuleFrame, widgetId: Int) {
    val dark = frame.widgetTheme == "dark"
    val context = LocalContext.current
    val data = ModuleWidgetRepo.cached(
        context, WidgetModule.ASSET, widgetId, AssetWidgetResponse.serializer()
    )
    val baseUrl = Prefs.getBaseUrl(context, widgetId)
    val size = LocalSize.current
    android.util.Log.d(
        "TodoWidget",
        "AssetRoot widget=$widgetId size=${size.width.value.toInt()}x${size.height.value.toInt()} large=${mwIsLarge(size)}"
    )
    Box(modifier = GlanceModifier.fillMaxSize(), contentAlignment = Alignment.TopStart) {
        ModuleScaffold(frame.opacity, dark) {
            if (!frame.ready) {
                ModuleNotReady(WidgetModule.ASSET, frame.fontScale, dark)
                return@ModuleScaffold
            }
            ModuleHeader(
                module = WidgetModule.ASSET,
                widgetId = widgetId,
                opacity = frame.opacity,
                fontScale = frame.fontScale,
                dark = dark,
                // add_path 缺失时 ＋ 退化为模块主页（PLAN 3.2 深链契约）
                addUrl = fullAssetUrl(baseUrl, data?.add_path) ?: fullAssetUrl(baseUrl, data?.open_path),
                chip = data?.month?.takeIf { it.isNotBlank() }?.let { m ->
                    {
                        ModuleChip(
                            "$m 月报",
                            mwColors(dark).sub,
                            ColorProvider(mwRaw(dark).sub.copy(alpha = 0.15f)),
                            frame.fontScale
                        )
                    }
                }
            )
            Column(
                // body 顶部留 6dp：白卡上沿与标题栏之间的呼吸间隙；bottom 1dp 守 110dp 预算
                modifier = GlanceModifier.fillMaxWidth().defaultWeight()
                    .padding(start = 10.dp, end = 10.dp, top = 6.dp, bottom = 1.dp)
            ) {
                when {
                    data != null && !data.month.isNullOrBlank() -> {
                        if (mwIsLarge()) AssetLarge(frame, data, baseUrl, dark)
                        else AssetSmall(frame, data, baseUrl, dark)
                    }
                    frame.failed -> AssetFailedCard(frame, dark)
                    data == null -> AssetLoadingCard(frame, dark)
                    else -> ModuleEmpty(WidgetModule.ASSET, frame.fontScale, dark)
                }
            }
        }
        if (frame.ready && frame.uiState != "idle") {
            ModuleOverlay(frame.uiState, frame.uiMsg, frame.fontScale)
        }
    }
}

@Composable
private fun AssetFailedCard(frame: ModuleWidgetStateStore.ModuleFrame, dark: Boolean) {
    ModuleCard(frame.opacity, dark) {
        Box(
            modifier = GlanceModifier.fillMaxWidth().padding(vertical = 14.dp),
            contentAlignment = Alignment.Center
        ) {
            Text(
                "⚠️ ${friendlyErrorMsg(frame.failedMsg)}，暂无缓存数据，将自动重试",
                style = TextStyle(color = mwColors(dark).red, fontSize = mwFs(frame.fontScale, 12)),
                maxLines = 2
            )
        }
    }
}

@Composable
private fun AssetLoadingCard(frame: ModuleWidgetStateStore.ModuleFrame, dark: Boolean) {
    ModuleCard(frame.opacity, dark) {
        Box(
            modifier = GlanceModifier.fillMaxWidth().padding(vertical = 14.dp),
            contentAlignment = Alignment.Center
        ) {
            Text(
                "加载中…",
                style = TextStyle(color = mwColors(dark).sub, fontSize = mwFs(frame.fontScale, 12))
            )
        }
    }
}

// ==================== 小卡 4×2 ====================

@Composable
private fun AssetSmall(
    frame: ModuleWidgetStateStore.ModuleFrame,
    data: AssetWidgetResponse,
    baseUrl: String,
    dark: Boolean
) {
    val w = mwColors(dark)
    val raw = mwRaw(dark)
    val openUrl = fullAssetUrl(baseUrl, data.open_path)
    // 用户意志：4×2 同样白卡包裹；compact 紧凑内边距 + hero 9/15/9sp 守住 110dp 不裁剪
    ModuleCard(frame.opacity, dark, compact = true) {
        if (frame.failed) AssetFailedLine(frame, dark)
        Row(
            modifier = GlanceModifier.fillMaxWidth().then(
                if (openUrl != null) {
                    GlanceModifier.clickable(
                        actionStartActivity<MainActivity>(actionParametersOf(Keys.Url to openUrl))
                    )
                } else GlanceModifier
            ),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = GlanceModifier.defaultWeight()) {
                Text(
                    "净资产（元）",
                    style = TextStyle(color = w.sub, fontSize = mwFs(frame.fontScale, 9)),
                    maxLines = 1
                )
                Spacer(GlanceModifier.height(1.dp))
                Text(
                    mwNum(data.latest.net_worth, 0),
                    style = TextStyle(
                        color = w.text,
                        fontSize = mwFs(frame.fontScale, 15),
                        fontWeight = FontWeight.Bold
                    ),
                    maxLines = 1
                )
                Spacer(GlanceModifier.height(1.dp))
                val change = data.net_worth_change
                val changeText = when {
                    change == null -> "暂无上月对比"
                    change > 0 -> "↑+${mwNum(change, 0)} 较上月"
                    change < 0 -> "↓${mwNum(change, 0)} 较上月"
                    else -> "持平 · 较上月"
                }
                Text(
                    changeText,
                    style = TextStyle(
                        color = assetColor(change, dark),
                        fontSize = mwFs(frame.fontScale, 9),
                        fontWeight = FontWeight.Bold
                    ),
                    maxLines = 1
                )
            }
            Spacer(GlanceModifier.width(6.dp))
            val points = data.net_series.map { it.net }
            if (points.size >= 2) {
                Sparkline(
                    values = points,
                    color = raw.green,
                    widthDp = 80.dp,
                    heightDp = 36.dp,
                    showArea = true,
                    dotStroke = raw.card
                )
            }
        }
        val goal = data.goal
        if (goal != null && goal.target > 0) {
            Spacer(GlanceModifier.height(1.dp))
            // 小卡单行：固定宽细进度条 + 百分比，避免两行文字撑爆 110dp
            val trackW = 64.dp
            val frac = (goal.progress.coerceIn(0.0, 100.0) / 100.0).toFloat()
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = GlanceModifier.width(trackW).height(4.dp)
                        .background(ColorProvider(raw.sub.copy(alpha = 0.15f)))
                        .cornerRadius(50.dp)
                ) {
                    if (frac > 0.01f) {
                        Box(
                            modifier = GlanceModifier.width(trackW * frac).height(4.dp)
                                .background(ColorProvider(raw.brand))
                                .cornerRadius(50.dp)
                        ) {}
                    }
                }
                Spacer(GlanceModifier.width(6.dp))
                Text(
                    "🎯 目标 ${mwNum(goal.progress, 0)}%",
                    style = TextStyle(color = mwColors(dark).sub, fontSize = mwFs(frame.fontScale, 9)),
                    maxLines = 1
                )
            }
        }
    }
}

// ==================== 大卡 4×4 ====================

@Composable
private fun ColumnScope.AssetLarge(
    frame: ModuleWidgetStateStore.ModuleFrame,
    data: AssetWidgetResponse,
    baseUrl: String,
    dark: Boolean
) {
    val raw = mwRaw(dark)
    val openUrl = fullAssetUrl(baseUrl, data.open_path)
    // 曲线/进度条宽度必须在 LazyColumn 外取 LocalSize：item 在独立 RemoteViews 中组合，内部 LocalSize 是 item 自身尺寸
    val curveWidth = LocalSize.current.width - 40.dp

    // 大卡可滚动（待办 widget 同款 LazyColumn→ListView）：卡片逐张拆 item、稳定 itemId、卡外 Spacer 留真缝隙
    LazyColumn(modifier = GlanceModifier.fillMaxWidth().defaultWeight()) {
        item(itemId = 0L) {
            Column {
                if (frame.failed) AssetFailedLine(frame, dark)
                // 卡片一：三数统计 + 面积趋势
                ModuleCard(frame.opacity, dark) {
                    Row(modifier = GlanceModifier.fillMaxWidth()) {
                        AssetStatCell("资产合计", mwNum(data.latest.assets, 0), mwColors(dark).text, mwColors(dark).sub, frame.fontScale)
                        AssetStatCell("负债(信用)", mwNum(data.latest.debt, 0), mwColors(dark).warn, mwColors(dark).sub, frame.fontScale)
                        AssetStatCell("净资产", mwNum(data.latest.net_worth, 0), mwColors(dark).text, mwColors(dark).sub, frame.fontScale)
                    }
                    Spacer(GlanceModifier.height(4.dp))
                    val points = data.net_series.map { it.net }
                    Box(
                        modifier = GlanceModifier.fillMaxWidth().then(
                            if (openUrl != null) {
                                GlanceModifier.clickable(
                                    actionStartActivity<MainActivity>(actionParametersOf(Keys.Url to openUrl))
                                )
                            } else GlanceModifier
                        ),
                        contentAlignment = Alignment.Center
                    ) {
                        if (points.size >= 2) {
                            Sparkline(
                                values = points,
                                color = raw.green,
                                widthDp = curveWidth,
                                heightDp = 60.dp,
                                showArea = true,
                                dotStroke = raw.card
                            )
                        } else {
                            Text(
                                "趋势数据不足",
                                style = TextStyle(color = mwColors(dark).sub, fontSize = mwFs(frame.fontScale, 10)),
                                modifier = GlanceModifier.padding(vertical = 16.dp)
                            )
                        }
                    }
                    Spacer(GlanceModifier.height(2.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "近 ${points.size} 个月净资产 · 环比 ",
                            style = TextStyle(color = mwColors(dark).sub, fontSize = mwFs(frame.fontScale, 10)),
                            maxLines = 1
                        )
                        val change = data.net_worth_change
                        Text(
                            if (change != null) "${if (change > 0) "+" else ""}${mwNum(change, 0)} 元" else "--",
                            style = TextStyle(
                                color = assetColor(change, dark),
                                fontSize = mwFs(frame.fontScale, 10),
                                fontWeight = FontWeight.Bold
                            ),
                            maxLines = 1
                        )
                    }
                }
                Spacer(GlanceModifier.height(MW_CARD_GAP))
            }
        }

        // 卡片二：年度目标（无目标则整 item 省略）
        val goal = data.goal
        if (goal != null && goal.target > 0) {
            item(itemId = 1L) {
                Column {
                    ModuleCard(frame.opacity, dark) {
                        Text(
                            "🎯 年度目标 ${mwNum(goal.target, 0)} 元",
                            style = TextStyle(
                                color = mwColors(dark).text,
                                fontSize = mwFs(frame.fontScale, 11),
                                fontWeight = FontWeight.Bold
                            ),
                            maxLines = 1
                        )
                        Spacer(GlanceModifier.height(5.dp))
                        GoalProgressBar(goal, thin = false, dark = dark, barWidth = curveWidth)
                        Spacer(GlanceModifier.height(4.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                "已完成 ${mwNum(goal.progress, 0)}% · 还差 ",
                                style = TextStyle(color = mwColors(dark).sub, fontSize = mwFs(frame.fontScale, 10)),
                                maxLines = 1
                            )
                            Text(
                                "${wan(goal.remaining)} 元",
                                style = TextStyle(
                                    color = mwColors(dark).text,
                                    fontSize = mwFs(frame.fontScale, 10),
                                    fontWeight = FontWeight.Bold
                                ),
                                maxLines = 1
                            )
                        }
                    }
                    Spacer(GlanceModifier.height(MW_CARD_GAP))
                }
            }
        }

        // 卡片三：钱包分布（无分布则整 item 省略）
        if (data.type_totals.isNotEmpty()) {
            item(itemId = 2L) {
                Column {
                    ModuleCard(frame.opacity, dark) {
                        Text(
                            "钱包分布（当月）",
                            style = TextStyle(
                                color = mwColors(dark).sub,
                                fontSize = mwFs(frame.fontScale, 11),
                                fontWeight = FontWeight.Bold
                            ),
                            maxLines = 1
                        )
                        Spacer(GlanceModifier.height(5.dp))
                        DistributionBar(data, dark, curveWidth)
                        Spacer(GlanceModifier.height(5.dp))
                        DistributionLegend(frame, data, dark)
                    }
                    Spacer(GlanceModifier.height(MW_CARD_GAP))
                }
            }
        }
    }
}

@Composable
private fun RowScope.AssetStatCell(
    label: String,
    value: String,
    valueColor: ColorProvider,
    labelColor: ColorProvider,
    fontScale: Int
) {
    Column(modifier = GlanceModifier.defaultWeight()) {
        Text(
            label,
            style = TextStyle(color = labelColor, fontSize = mwFs(fontScale, 10)),
            maxLines = 1
        )
        Spacer(GlanceModifier.height(1.dp))
        Text(
            value,
            style = TextStyle(
                color = valueColor,
                fontSize = mwFs(fontScale, 13),
                fontWeight = FontWeight.Bold
            ),
            maxLines = 1
        )
    }
}

/**
 * 目标进度条：品牌紫填充 + 次级灰轨道，按比例切固定 dp 宽度。
 * barWidth 由调用方在 LazyColumn 外算好传入（item 内 LocalSize 是 item 自身尺寸，不能直接读）。
 * Glance 1.1.0 的 defaultWeight() 无参，不支持自定义权重。
 */
@Composable
private fun GoalProgressBar(goal: AssetGoal, thin: Boolean, dark: Boolean, barWidth: Dp) {
    val raw = mwRaw(dark)
    val frac = (goal.progress.coerceIn(0.0, 100.0) / 100.0).toFloat()
    val barHeight = if (thin) 4.dp else 8.dp
    Box(
        modifier = GlanceModifier.fillMaxWidth().height(barHeight)
            .background(ColorProvider(raw.sub.copy(alpha = 0.15f)))
            .cornerRadius(50.dp)
    ) {
        if (frac > 0.005f) {
            Box(
                modifier = GlanceModifier
                    .width(barWidth * frac)
                    .height(barHeight)
                    .background(ColorProvider(raw.brand))
                    .cornerRadius(50.dp)
            ) {}
        }
    }
}

/** 堆叠分布条：按各类型余额比例切固定 dp 宽度，信用负债同条展示（暖橙）。 */
@Composable
private fun DistributionBar(data: AssetWidgetResponse, dark: Boolean, barWidth: Dp) {
    val total = data.type_totals.sumOf { it.balance }
    if (total <= 0) return
    Row(
        modifier = GlanceModifier.fillMaxWidth().height(8.dp)
            .background(ColorProvider(mwRaw(dark).sub.copy(alpha = 0.15f)))
            .cornerRadius(50.dp)
    ) {
        data.type_totals.forEach { t ->
            val frac = (t.balance / total).toFloat()
            if (frac > 0.005f) {
                Box(
                    modifier = GlanceModifier
                        .width(barWidth * frac)
                        .height(8.dp)
                        .background(ColorProvider(typeColor(t.type, dark)))
                ) {}
            }
        }
    }
}

/** 图例：两列排布，色点 + 类型名 + 金额（信用显示为负额）。 */
@Composable
private fun DistributionLegend(
    frame: ModuleWidgetStateStore.ModuleFrame,
    data: AssetWidgetResponse,
    dark: Boolean
) {
    val rows = data.type_totals.chunked(2)
    rows.forEach { pair ->
        Row(modifier = GlanceModifier.fillMaxWidth().padding(vertical = 1.dp)) {
            LegendItem(frame, pair[0], dark, GlanceModifier.defaultWeight())
            if (pair.size == 2) {
                LegendItem(frame, pair[1], dark, GlanceModifier.defaultWeight())
            } else {
                Spacer(GlanceModifier.defaultWeight())
            }
        }
    }
}

@Composable
private fun LegendItem(
    frame: ModuleWidgetStateStore.ModuleFrame,
    t: AssetTypeTotal,
    dark: Boolean,
    modifier: GlanceModifier
) {
    val display = if (t.type == "credit") -abs(t.balance) else t.balance
    Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically) {
        Box(
            modifier = GlanceModifier.size(8.dp)
                .background(ColorProvider(typeColor(t.type, dark)))
                .cornerRadius(2.dp)
        ) {}
        Spacer(GlanceModifier.width(4.dp))
        Text(
            "${typeLabel(t.type)} ${wan(display)}",
            style = TextStyle(color = mwColors(dark).sub, fontSize = mwFs(frame.fontScale, 9)),
            maxLines = 1
        )
    }
}

@Composable
private fun AssetFailedLine(frame: ModuleWidgetStateStore.ModuleFrame, dark: Boolean) {
    Text(
        "⚠️ ${friendlyErrorMsg(frame.failedMsg)}",
        style = TextStyle(color = mwColors(dark).red, fontSize = mwFs(frame.fontScale, 10)),
        maxLines = 2
    )
    Spacer(GlanceModifier.height(3.dp))
}
