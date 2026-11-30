package xyz.a10023456.todowidget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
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
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.provideContent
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
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider

/**
 * 基金小组件：A 股习惯红涨绿跌。小卡（4×2）现值+总收益+30 天迷你曲线；
 * 大卡（4×4）三数统计、30 天组合收益曲线、信号条与持仓前 3 行（含占比、净值兜底标记）。
 */
class FundAppWidget : GlanceAppWidget() {
    // Exact：桌面 resize 后重新组合并更新 LocalSize，否则默认 Single 模式下尺寸恒为初始 110dp，永远切不到大卡
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val widgetId = id.resolveAppWidgetId(context)
        ModuleWidgetStateStore.publish(context, WidgetModule.FUND, widgetId)
        maybeFundAutoRefresh(context, widgetId)
        provideContent {
            val frame by ModuleWidgetStateStore.observe(context, WidgetModule.FUND, widgetId)
                .collectAsState()
            FundRoot(frame, widgetId)
        }
    }
}

private const val FUND_AUTO_REFRESH_STALE_MS = 30L * 60 * 1000

private fun maybeFundAutoRefresh(context: Context, widgetId: Int) {
    if (widgetId < 0) return
    val ready = Prefs.isLoggedIn(context) || Prefs.isConfigured(context, widgetId)
    if (!ready) return
    if (Prefs.isModuleCacheStale(context, WidgetModule.FUND, widgetId, FUND_AUTO_REFRESH_STALE_MS)) {
        ModuleWidgetActionWorker.enqueue(context, WidgetModule.FUND, widgetId, silent = true)
    }
}

private fun fullFundUrl(baseUrl: String, path: String?): String? = path?.let { baseUrl + it }

/** 红涨绿跌：正值红、负值绿、零/空灰。 */
private fun fundColor(v: Double?, dark: Boolean): ColorProvider = when {
    v == null || v == 0.0 -> mwColors(dark).sub
    v > 0 -> mwColors(dark).red
    else -> mwColors(dark).green
}

/** 带符号数字（负号由格式化自带，正数补 +）。 */
private fun signed(v: Double, decimals: Int): String =
    (if (v > 0) "+" else "") + mwNum(v, decimals)

private fun signedPct(v: Double): String = "${signed(v, 2)}%"

/** 空持仓判据：后端空组合早返回（无持仓且现值为 0）。 */
private fun FundWidgetResponse.isEmptyPortfolio(): Boolean =
    holdings.isEmpty() && totals.value == 0.0

@Composable
private fun FundRoot(frame: ModuleWidgetStateStore.ModuleFrame, widgetId: Int) {
    val dark = frame.widgetTheme == "dark"
    val context = LocalContext.current
    val data = ModuleWidgetRepo.cached(
        context, WidgetModule.FUND, widgetId, FundWidgetResponse.serializer()
    )
    val baseUrl = Prefs.getBaseUrl(context, widgetId)
    val size = LocalSize.current
    android.util.Log.d(
        "TodoWidget",
        "FundRoot widget=$widgetId size=${size.width.value.toInt()}x${size.height.value.toInt()} large=${mwIsLarge(size)}"
    )
    Box(modifier = GlanceModifier.fillMaxSize(), contentAlignment = Alignment.TopStart) {
        ModuleScaffold(frame.opacity, dark) {
            if (!frame.ready) {
                ModuleNotReady(WidgetModule.FUND, frame.fontScale, dark)
                return@ModuleScaffold
            }
            ModuleHeader(
                module = WidgetModule.FUND,
                widgetId = widgetId,
                opacity = frame.opacity,
                fontScale = frame.fontScale,
                dark = dark,
                // add_path 缺失时 ＋ 退化为模块主页（PLAN 3.2 深链契约）
                addUrl = fullFundUrl(baseUrl, data?.add_path) ?: fullFundUrl(baseUrl, data?.open_path),
                chip = data?.takeIf { !it.isEmptyPortfolio() }?.let { d ->
                    {
                        ModuleChip(
                            signedPct(d.totals.rate),
                            fundColor(d.totals.rate, dark),
                            ColorProvider(
                                mwRaw(dark).let { raw ->
                                    (if (d.totals.rate >= 0) raw.red else raw.green)
                                        .copy(alpha = 0.12f)
                                }
                            ),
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
                    data != null && !data.isEmptyPortfolio() -> {
                        if (mwIsLarge()) FundLarge(frame, data, baseUrl, dark)
                        else FundSmall(frame, data, baseUrl, dark)
                    }
                    frame.failed -> FundFailedCard(frame, dark)
                    data == null -> FundLoadingCard(frame, dark)
                    else -> ModuleEmpty(WidgetModule.FUND, frame.fontScale, dark)
                }
            }
        }
        if (frame.ready && frame.uiState != "idle") {
            ModuleOverlay(frame.uiState, frame.uiMsg, frame.fontScale)
        }
    }
}

@Composable
private fun FundFailedCard(frame: ModuleWidgetStateStore.ModuleFrame, dark: Boolean) {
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
private fun FundLoadingCard(frame: ModuleWidgetStateStore.ModuleFrame, dark: Boolean) {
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
private fun FundSmall(
    frame: ModuleWidgetStateStore.ModuleFrame,
    data: FundWidgetResponse,
    baseUrl: String,
    dark: Boolean
) {
    val w = mwColors(dark)
    val raw = mwRaw(dark)
    val openUrl = fullFundUrl(baseUrl, data.open_path)
    // 用户意志：4×2 同样白卡包裹；compact 紧凑内边距 + hero 9/15/9sp 守住 110dp 不裁剪
    ModuleCard(frame.opacity, dark, compact = true) {
        if (frame.failed) FundFailedLine(frame, dark)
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
                    "现值（元）",
                    style = TextStyle(color = w.sub, fontSize = mwFs(frame.fontScale, 9)),
                    maxLines = 1
                )
                Spacer(GlanceModifier.height(1.dp))
                Text(
                    mwNum(data.totals.value, 0),
                    style = TextStyle(
                        color = w.text,
                        fontSize = mwFs(frame.fontScale, 15),
                        fontWeight = FontWeight.Bold
                    ),
                    maxLines = 1
                )
                Spacer(GlanceModifier.height(1.dp))
                Text(
                    "${signed(data.totals.profit, 0)}（${signedPct(data.totals.rate)}）",
                    style = TextStyle(
                        color = fundColor(data.totals.profit, dark),
                        fontSize = mwFs(frame.fontScale, 9),
                        fontWeight = FontWeight.Bold
                    ),
                    maxLines = 1
                )
            }
            Spacer(GlanceModifier.width(6.dp))
            val points = data.profit_series.map { it.profit }
            if (points.size >= 2) {
                Sparkline(
                    values = points,
                    color = if (data.totals.profit >= 0) raw.red else raw.green,
                    widthDp = 80.dp,
                    heightDp = 36.dp,
                    dotStroke = raw.card
                )
            }
        }
        Spacer(GlanceModifier.height(2.dp))
        FundSmallFoot(frame, data, dark)
    }
}

/** 小卡底部分段：昨日差额、头部持仓、总数，三段均分。 */
@Composable
private fun FundSmallFoot(
    frame: ModuleWidgetStateStore.ModuleFrame,
    data: FundWidgetResponse,
    dark: Boolean
) {
    val w = mwColors(dark)
    val top = data.holdings.firstOrNull()
    Row(
        modifier = GlanceModifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(modifier = GlanceModifier.defaultWeight(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                "昨日 ",
                style = TextStyle(color = w.sub, fontSize = mwFs(frame.fontScale, 10)),
                maxLines = 1
            )
            Text(
                data.profit_delta?.let { signed(it, 0) } ?: "--",
                style = TextStyle(
                    color = fundColor(data.profit_delta, dark),
                    fontSize = mwFs(frame.fontScale, 10),
                    fontWeight = FontWeight.Bold
                ),
                maxLines = 1
            )
        }
        if (top != null) {
            Row(
                modifier = GlanceModifier.defaultWeight(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    top.name,
                    style = TextStyle(color = w.sub, fontSize = mwFs(frame.fontScale, 10)),
                    maxLines = 1
                )
                Spacer(GlanceModifier.width(3.dp))
                Text(
                    signedPct(top.rate),
                    style = TextStyle(
                        color = fundColor(top.rate, dark),
                        fontSize = mwFs(frame.fontScale, 10),
                        fontWeight = FontWeight.Bold
                    ),
                    maxLines = 1
                )
            }
        } else {
            Spacer(GlanceModifier.defaultWeight())
        }
        Text(
            "共 ${data.holding_count} 只",
            style = TextStyle(color = w.sub, fontSize = mwFs(frame.fontScale, 10)),
            maxLines = 1
        )
    }
}

// ==================== 大卡 4×4 ====================

@Composable
private fun ColumnScope.FundLarge(
    frame: ModuleWidgetStateStore.ModuleFrame,
    data: FundWidgetResponse,
    baseUrl: String,
    dark: Boolean
) {
    val raw = mwRaw(dark)
    val openUrl = fullFundUrl(baseUrl, data.open_path)
    // 曲线宽度必须在 LazyColumn 外取 LocalSize：item 在独立 RemoteViews 中组合，内部 LocalSize 是 item 自身尺寸
    val curveWidth = LocalSize.current.width - 40.dp

    // 大卡可滚动（待办 widget 同款 LazyColumn→ListView）：卡片逐张拆 item、稳定 itemId、卡外 Spacer 留真缝隙
    LazyColumn(modifier = GlanceModifier.fillMaxWidth().defaultWeight()) {
        item(itemId = 0L) {
            Column {
                if (frame.failed) FundFailedLine(frame, dark)
                // 卡片一：三数统计 + 30 天曲线 + 信号
                ModuleCard(frame.opacity, dark) {
                    Row(modifier = GlanceModifier.fillMaxWidth()) {
                        FundStatCell("总本金", mwNum(data.totals.cost, 0), mwColors(dark).text, mwColors(dark).sub, frame.fontScale)
                        FundStatCell("现值", mwNum(data.totals.value, 0), mwColors(dark).text, mwColors(dark).sub, frame.fontScale)
                        FundStatCell(
                            "总收益",
                            signed(data.totals.profit, 0),
                            fundColor(data.totals.profit, dark),
                            mwColors(dark).sub,
                            frame.fontScale
                        )
                    }
                    Spacer(GlanceModifier.height(4.dp))
                    val points = data.profit_series.map { it.profit }
                    Box(modifier = GlanceModifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        if (points.size >= 2) {
                            Sparkline(
                                values = points,
                                color = if (data.totals.profit >= 0) raw.red else raw.green,
                                widthDp = curveWidth,
                                heightDp = 48.dp,
                                dotStroke = raw.card
                            )
                        } else {
                            Text(
                                "收益曲线数据不足",
                                style = TextStyle(color = mwColors(dark).sub, fontSize = mwFs(frame.fontScale, 10)),
                                modifier = GlanceModifier.padding(vertical = 14.dp)
                            )
                        }
                    }
                    Spacer(GlanceModifier.height(2.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "近 30 天组合收益 · 较昨日 ",
                            style = TextStyle(color = mwColors(dark).sub, fontSize = mwFs(frame.fontScale, 10)),
                            maxLines = 1
                        )
                        Text(
                            "${data.profit_delta?.let { signed(it, 0) + " 元" } ?: "--"}",
                            style = TextStyle(
                                color = fundColor(data.profit_delta, dark),
                                fontSize = mwFs(frame.fontScale, 10),
                                fontWeight = FontWeight.Bold
                            ),
                            maxLines = 1
                        )
                    }
                    if (!data.signal.isNullOrBlank()) {
                        Spacer(GlanceModifier.height(4.dp))
                        Text(
                            data.signal,
                            style = TextStyle(color = mwColors(dark).warn, fontSize = mwFs(frame.fontScale, 10)),
                            maxLines = 2
                        )
                    }
                }
                Spacer(GlanceModifier.height(MW_CARD_GAP))
            }
        }
        item(itemId = 1L) {
            Column {
                // 卡片二：持仓前 3 行 + 兜底/查看全部
                ModuleCard(frame.opacity, dark) {
                    data.holdings.take(3).forEach { h ->
                        HoldingRow(frame, h, dark)
                    }
                    val staleNames = data.holdings.filter { it.nav_stale }.joinToString("、") { it.name }
                    Row(
                        modifier = GlanceModifier.fillMaxWidth().padding(top = 3.dp, bottom = 1.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            if (staleNames.isNotBlank()) "⚠️ $staleNames 净值缓存兜底" else "",
                            style = TextStyle(color = mwColors(dark).warn, fontSize = mwFs(frame.fontScale, 9)),
                            maxLines = 1,
                            modifier = GlanceModifier.defaultWeight()
                        )
                        if (openUrl != null) {
                            Text(
                                "查看全部 ${data.holding_count} 只 ▸",
                                style = TextStyle(
                                    color = mwColors(dark).brand,
                                    fontSize = mwFs(frame.fontScale, 10),
                                    fontWeight = FontWeight.Bold
                                ),
                                maxLines = 1,
                                modifier = GlanceModifier.clickable(
                                    actionStartActivity<MainActivity>(actionParametersOf(Keys.Url to openUrl))
                                )
                            )
                        }
                    }
                }
                Spacer(GlanceModifier.height(MW_CARD_GAP))
            }
        }
    }
}

@Composable
private fun RowScope.FundStatCell(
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

@Composable
private fun HoldingRow(
    frame: ModuleWidgetStateStore.ModuleFrame,
    h: FundHolding,
    dark: Boolean
) {
    val w = mwColors(dark)
    val raw = mwRaw(dark)
    Row(
        modifier = GlanceModifier.fillMaxWidth().padding(vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = GlanceModifier.defaultWeight()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    h.name,
                    style = TextStyle(
                        color = w.text,
                        fontSize = mwFs(frame.fontScale, 12),
                        fontWeight = FontWeight.Bold
                    ),
                    maxLines = 1,
                    modifier = GlanceModifier.defaultWeight()
                )
                Spacer(GlanceModifier.width(4.dp))
                ModuleChip(
                    "占 ${mwNum(h.weight_pct, 0)}%",
                    w.sub,
                    ColorProvider(raw.sub.copy(alpha = 0.15f)),
                    frame.fontScale
                )
            }
            Spacer(GlanceModifier.height(1.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (h.nav_stale) {
                    Text(
                        "⚠️ ",
                        style = TextStyle(color = w.warn, fontSize = mwFs(frame.fontScale, 10)),
                        maxLines = 1
                    )
                }
                Text(
                    "现价 ${mwNum(h.current_nav, 4)}（",
                    style = TextStyle(color = w.sub, fontSize = mwFs(frame.fontScale, 10)),
                    maxLines = 1
                )
                Text(
                    signedPct(h.gszzl),
                    style = TextStyle(
                        color = fundColor(h.gszzl, dark),
                        fontSize = mwFs(frame.fontScale, 10),
                        fontWeight = FontWeight.Bold
                    ),
                    maxLines = 1
                )
                Text(
                    "）",
                    style = TextStyle(color = w.sub, fontSize = mwFs(frame.fontScale, 10)),
                    maxLines = 1
                )
            }
        }
        Spacer(GlanceModifier.width(6.dp))
        Column(horizontalAlignment = Alignment.End) {
            Text(
                signed(h.profit, 0),
                style = TextStyle(
                    color = fundColor(h.profit, dark),
                    fontSize = mwFs(frame.fontScale, 12),
                    fontWeight = FontWeight.Bold
                ),
                maxLines = 1
            )
            Text(
                signedPct(h.rate),
                style = TextStyle(
                    color = fundColor(h.rate, dark),
                    fontSize = mwFs(frame.fontScale, 10)
                ),
                maxLines = 1
            )
        }
    }
}

@Composable
private fun FundFailedLine(frame: ModuleWidgetStateStore.ModuleFrame, dark: Boolean) {
    Text(
        "⚠️ ${friendlyErrorMsg(frame.failedMsg)}",
        style = TextStyle(color = mwColors(dark).red, fontSize = mwFs(frame.fontScale, 10)),
        maxLines = 2
    )
    Spacer(GlanceModifier.height(3.dp))
}
