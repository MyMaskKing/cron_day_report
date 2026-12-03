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
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.Row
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
 * 体重小组件：小卡（4×2）只看当前成员今日值与迷你趋势，底部成员分段条；
 * 大卡（4×4）支持成员切换、主曲线（带均值虚线）与成员行迷你曲线。
 * 状态帧走 [ModuleWidgetStateStore]，缓存/失败/遮罩口径与待办 widget 一致。
 */
class WeightAppWidget : GlanceAppWidget() {
    // Exact：桌面 resize 后重新组合并更新 LocalSize，否则默认 Single 模式下尺寸恒为初始 110dp，永远切不到大卡
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val widgetId = id.resolveAppWidgetId(context)
        // 与待办同口径：新 session 先从 SP 重读一帧，让 6s 惰性过期的遮罩立即回落
        ModuleWidgetStateStore.publish(context, WidgetModule.WEIGHT, widgetId)
        maybeWeightAutoRefresh(context, widgetId)
        provideContent {
            val frame by ModuleWidgetStateStore.observe(context, WidgetModule.WEIGHT, widgetId)
                .collectAsState()
            WeightRoot(frame, widgetId)
        }
    }
}

/** 初始化自动刷新阈值：对齐周期 Work（30 分钟），无缓存/过期/跨自然日时静默拉一次。 */
private const val WEIGHT_AUTO_REFRESH_STALE_MS = 30L * 60 * 1000

private fun maybeWeightAutoRefresh(context: Context, widgetId: Int) {
    if (widgetId < 0) return
    val ready = Prefs.isLoggedIn(context) || Prefs.isConfigured(context, widgetId)
    if (!ready) return
    if (Prefs.isModuleCacheStale(context, WidgetModule.WEIGHT, widgetId, WEIGHT_AUTO_REFRESH_STALE_MS)) {
        ModuleWidgetActionWorker.enqueue(context, WidgetModule.WEIGHT, widgetId, silent = true)
    }
}

/** jin=斤展示（库内 kg×2，保留 1 位）；kg 原值保留 1 位。 */
private fun WeightWidgetResponse.displayWeight(kg: Double?): Double? =
    if (kg == null) null else if (unit == "kg") kg else kg * 2.0

private val WeightWidgetResponse.unitLabel: String
    get() = if (unit == "kg") "公斤" else "斤"

private fun fullUrl(baseUrl: String, path: String?): String? = path?.let { baseUrl + it }

/** 当前选中成员：SP 记忆优先，回退本人成员，再回退首位。 */
private fun selectMember(data: WeightWidgetResponse, selectedId: Long): WeightMember =
    data.members.firstOrNull { it.id == selectedId }
        ?: data.members.firstOrNull { it.is_self }
        ?: data.members.first()

private fun WeightWidgetResponse.seriesOf(memberId: Long): WeightSeries? =
    series.firstOrNull { it.member_id == memberId }

/** 增重红 / 减重绿 / 持平或无对比灰。 */
private fun weightDeltaColor(delta: Double?, dark: Boolean): ColorProvider = when {
    delta == null -> mwColors(dark).sub
    delta > 0 -> mwColors(dark).red
    delta < 0 -> mwColors(dark).green
    else -> mwColors(dark).sub
}

private fun weightDeltaText(delta: Double?, unitLabel: String): String = when {
    delta == null -> "暂无对比"
    delta > 0 -> "↑ ${mwNum(abs(delta), 1)} $unitLabel · 较上次"
    delta < 0 -> "↓ ${mwNum(abs(delta), 1)} $unitLabel · 较上次"
    else -> "持平 · 较上次"
}

@Composable
private fun WeightRoot(frame: ModuleWidgetStateStore.ModuleFrame, widgetId: Int) {
    val dark = frame.widgetTheme == "dark"
    val context = LocalContext.current
    val data = ModuleWidgetRepo.cached(
        context, WidgetModule.WEIGHT, widgetId, WeightWidgetResponse.serializer()
    )
    val baseUrl = Prefs.getBaseUrl(context, widgetId)
    val size = LocalSize.current
    AppLog.d(
        "TodoWidget",
        "WeightRoot widget=$widgetId size=${size.width.value.toInt()}x${size.height.value.toInt()} large=${mwIsLarge(size)}"
    )
    Box(modifier = GlanceModifier.fillMaxSize(), contentAlignment = Alignment.TopStart) {
        ModuleScaffold(frame.opacity, dark) {
            if (!frame.ready) {
                ModuleNotReady(WidgetModule.WEIGHT, frame.fontScale, dark)
                return@ModuleScaffold
            }
            val unfilled = data?.members?.count { !it.filled_today } ?: 0
            ModuleHeader(
                module = WidgetModule.WEIGHT,
                widgetId = widgetId,
                opacity = frame.opacity,
                fontScale = frame.fontScale,
                dark = dark,
                // ＋=本人成员免密打卡 /w/:token；本人缺失/无 token 时后端下发 null，ModuleHeader 不渲染 ＋
                addUrl = fullUrl(baseUrl, data?.add_path),
                chip = if (unfilled > 0) {
                    {
                        ModuleChip(
                            "$unfilled 人未填",
                            mwColors(dark).red,
                            ColorProvider(mwRaw(dark).red.copy(alpha = 0.12f)),
                            frame.fontScale
                        )
                    }
                } else null
            )
            // body 顶部留 6dp：白卡上沿与标题栏之间的呼吸间隙；bottom 1dp 守 110dp 预算
            val bodyModifier = GlanceModifier.fillMaxWidth().defaultWeight()
                .padding(start = 10.dp, end = 10.dp, top = 6.dp, bottom = 1.dp)
            Column(modifier = bodyModifier) {
                when {
                    data != null && data.members.isNotEmpty() -> {
                        if (mwIsLarge()) {
                            WeightLarge(frame, widgetId, data, baseUrl, dark)
                        } else {
                            WeightSmall(frame, widgetId, data, baseUrl, dark)
                        }
                    }
                    frame.failed -> WeightFailedCard(frame, dark)
                    data == null -> WeightLoadingCard(frame, dark)
                    else -> ModuleEmpty(WidgetModule.WEIGHT, frame.fontScale, dark)
                }
            }
        }
        if (frame.ready && frame.uiState != "idle") {
            ModuleOverlay(frame.uiState, frame.uiMsg, frame.fontScale)
        }
    }
}

/** 拉取失败且无缓存：卡片内提示，绝不伪装成「没有成员」。 */
@Composable
private fun WeightFailedCard(frame: ModuleWidgetStateStore.ModuleFrame, dark: Boolean) {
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

/** 已配置但首次拉取尚未返回：中性加载提示。 */
@Composable
private fun WeightLoadingCard(frame: ModuleWidgetStateStore.ModuleFrame, dark: Boolean) {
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
private fun WeightSmall(
    frame: ModuleWidgetStateStore.ModuleFrame,
    widgetId: Int,
    data: WeightWidgetResponse,
    baseUrl: String,
    dark: Boolean
) {
    val member = selectMember(data, frame.selectedMember)
    val s = data.seriesOf(member.id)
    val w = mwColors(dark)
    val openUrl = fullUrl(baseUrl, data.open_path)
    // 用户意志：4×2 同样白卡包裹；compact 紧凑内边距 + hero 9/15/9sp 守住 110dp 不裁剪
    ModuleCard(frame.opacity, dark, compact = true) {
        if (frame.failed) {
            WeightFailedLine(frame, dark)
        }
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
                    "${member.name} · 今日",
                    style = TextStyle(color = w.sub, fontSize = mwFs(frame.fontScale, 9)),
                    maxLines = 1
                )
                Spacer(GlanceModifier.height(1.dp))
                Row(verticalAlignment = Alignment.Bottom) {
                    val latest = data.displayWeight(s?.latest_weight)
                    Text(
                        if (latest != null) mwNum(latest, 1) else "--",
                        style = TextStyle(
                            color = w.text,
                            fontSize = mwFs(frame.fontScale, 15),
                            fontWeight = FontWeight.Bold
                        )
                    )
                    Spacer(GlanceModifier.width(3.dp))
                    Text(
                        data.unitLabel,
                        style = TextStyle(color = w.sub, fontSize = mwFs(frame.fontScale, 9))
                    )
                }
                Spacer(GlanceModifier.height(1.dp))
                Text(
                    weightDeltaText(s?.delta?.let { data.displayWeight(it) }, data.unitLabel),
                    style = TextStyle(
                        color = weightDeltaColor(s?.delta, dark),
                        fontSize = mwFs(frame.fontScale, 9)
                    ),
                    maxLines = 1
                )
            }
            Spacer(GlanceModifier.width(6.dp))
            val points = s?.points.orEmpty().mapNotNull { data.displayWeight(it.weight) }
            if (points.size >= 2) {
                Sparkline(
                    values = points,
                    color = mwRaw(dark).blue,
                    widthDp = 80.dp,
                    heightDp = 36.dp,
                    showAvg = false,
                    dotStroke = mwRaw(dark).card
                )
            }
        }
        Spacer(GlanceModifier.height(2.dp))
        MemberSegRow(frame, widgetId, data, dark)
    }
}

// ==================== 大卡 4×4 ====================

@Composable
private fun ColumnScope.WeightLarge(
    frame: ModuleWidgetStateStore.ModuleFrame,
    widgetId: Int,
    data: WeightWidgetResponse,
    baseUrl: String,
    dark: Boolean
) {
    val member = selectMember(data, frame.selectedMember)
    val s = data.seriesOf(member.id)
    val raw = mwRaw(dark)
    val openUrl = fullUrl(baseUrl, data.open_path)
    // 曲线宽度必须在 LazyColumn 外取 LocalSize：item 在独立 RemoteViews 中组合，内部 LocalSize 是 item 自身尺寸
    val curveWidth = LocalSize.current.width - 40.dp

    // 大卡可滚动（待办 widget 同款 LazyColumn→ListView）：卡片逐张拆 item、稳定 itemId、卡外 Spacer 留真缝隙
    LazyColumn(modifier = GlanceModifier.fillMaxWidth().defaultWeight()) {
        item(itemId = 0L) {
            Column {
                if (frame.failed) {
                    WeightFailedLine(frame, dark)
                }
                // 卡片一：成员分段条 + 主曲线（均值虚线）
                ModuleCard(frame.opacity, dark) {
                    MemberSegRow(frame, widgetId, data, dark)
                    Spacer(GlanceModifier.height(6.dp))
                    val points = s?.points.orEmpty().mapNotNull { data.displayWeight(it.weight) }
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
                                color = raw.blue,
                                widthDp = curveWidth,
                                heightDp = 70.dp,
                                showAvg = true,
                                dotStroke = raw.card
                            )
                        } else {
                            Text(
                                "记录不足，暂无曲线",
                                style = TextStyle(color = mwColors(dark).sub, fontSize = mwFs(frame.fontScale, 11)),
                                modifier = GlanceModifier.padding(vertical = 20.dp)
                            )
                        }
                    }
                }
                Spacer(GlanceModifier.height(MW_CARD_GAP))
            }
        }
        // 一人一卡：ListView item 自身不能内部滚动，成员拆卡才能保证成员多时全部可滑达
        data.members.forEach { m ->
            item(itemId = m.id) {
                Column {
                    ModuleCard(frame.opacity, dark) {
                        MemberRow(frame, widgetId, data, m, dark, baseUrl)
                    }
                    Spacer(GlanceModifier.height(MW_CARD_GAP))
                }
            }
        }
    }
}

@Composable
private fun MemberRow(
    frame: ModuleWidgetStateStore.ModuleFrame,
    widgetId: Int,
    data: WeightWidgetResponse,
    member: WeightMember,
    dark: Boolean,
    baseUrl: String
) {
    val w = mwColors(dark)
    val raw = mwRaw(dark)
    val s = data.seriesOf(member.id)
    // 成员行「去录入」跳该成员自己的打卡页（后端按成员下发 add_path），不再共用顶层本人链接
    val addUrl = fullUrl(baseUrl, member.add_path)
    Row(
        modifier = GlanceModifier.fillMaxWidth().padding(vertical = 2.dp).clickable(
            actionRunCallback<WeightMemberSwitchAction>(
                actionParametersOf(
                    Keys.AppWidgetId to widgetId,
                    WidgetKeys.MemberId to member.id
                )
            )
        ),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = GlanceModifier.defaultWeight()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    member.name,
                    style = TextStyle(
                        color = w.text,
                        fontSize = mwFs(frame.fontScale, 12),
                        fontWeight = FontWeight.Bold
                    ),
                    maxLines = 1
                )
                if (member.is_self) {
                    Spacer(GlanceModifier.width(4.dp))
                    ModuleChip(
                        "本人",
                        w.brand,
                        ColorProvider(raw.brand.copy(alpha = 0.12f)),
                        frame.fontScale
                    )
                }
            }
            Spacer(GlanceModifier.height(1.dp))
            val todayWeight = data.displayWeight(s?.latest_weight)
            if (member.filled_today && todayWeight != null) {
                Text(
                    "今日 ${mwNum(todayWeight, 1)} ${data.unitLabel}",
                    style = TextStyle(color = w.sub, fontSize = mwFs(frame.fontScale, 10)),
                    maxLines = 1
                )
            } else {
                Text(
                    "今日未填",
                    style = TextStyle(color = w.red, fontSize = mwFs(frame.fontScale, 10)),
                    maxLines = 1
                )
            }
        }
        Spacer(GlanceModifier.width(6.dp))
        val points = s?.points.orEmpty().mapNotNull { data.displayWeight(it.weight) }
        if (points.size >= 2) {
            Sparkline(
                values = points,
                color = if (member.filled_today) raw.blue else raw.sub,
                widthDp = 46.dp,
                heightDp = 20.dp,
                tiny = true,
                dotStroke = raw.card
            )
        } else {
            Spacer(GlanceModifier.width(46.dp))
        }
        Spacer(GlanceModifier.width(6.dp))
        if (!member.filled_today) {
            if (addUrl != null) {
                Text(
                    "去录入",
                    style = TextStyle(
                        color = w.brand,
                        fontSize = mwFs(frame.fontScale, 10),
                        fontWeight = FontWeight.Bold
                    ),
                    // Glance 1.1.0 无 border 修饰，用品牌淡底胶囊替代描边按钮
                    modifier = GlanceModifier
                        .background(ColorProvider(raw.brand.copy(alpha = 0.15f)))
                        .cornerRadius(6.dp)
                        .padding(horizontal = 6.dp, vertical = 2.dp)
                        .clickable(
                            actionStartActivity<MainActivity>(
                                actionParametersOf(Keys.Url to addUrl)
                            )
                        )
                )
            } else {
                Spacer(GlanceModifier.width(40.dp))
            }
        } else {
            Column(horizontalAlignment = Alignment.End) {
                val delta = s?.delta?.let { data.displayWeight(it) }
                Text(
                    if (delta == null) "--" else "${if (delta > 0) "↑" else if (delta < 0) "↓" else "–"}${mwNum(abs(delta), 1)}",
                    style = TextStyle(
                        color = weightDeltaColor(s?.delta, dark),
                        fontSize = mwFs(frame.fontScale, 12),
                        fontWeight = FontWeight.Bold
                    ),
                    maxLines = 1
                )
                Text(
                    "较上次",
                    style = TextStyle(color = w.sub, fontSize = mwFs(frame.fontScale, 9)),
                    maxLines = 1
                )
            }
        }
    }
}

/** 成员分段条：选中项品牌淡紫底，未填今日者名后红点；点击纯本地切换并立即重组。 */
@Composable
private fun MemberSegRow(
    frame: ModuleWidgetStateStore.ModuleFrame,
    widgetId: Int,
    data: WeightWidgetResponse,
    dark: Boolean
) {
    val raw = mwRaw(dark)
    val selectedId = selectMember(data, frame.selectedMember).id
    Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        data.members.forEachIndexed { index, m ->
            if (index > 0) Spacer(GlanceModifier.width(5.dp))
            val selected = m.id == selectedId
            Row(
                modifier = GlanceModifier
                    .defaultWeight()
                    .background(
                        if (selected) ColorProvider(raw.brand.copy(alpha = 0.15f))
                        else mwLineBg(dark)
                    )
                    .cornerRadius(50.dp)
                    .clickable(
                        actionRunCallback<WeightMemberSwitchAction>(
                            actionParametersOf(
                                Keys.AppWidgetId to widgetId,
                                WidgetKeys.MemberId to m.id
                            )
                        )
                    )
                    .padding(horizontal = 7.dp, vertical = 1.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    m.name,
                    style = TextStyle(
                        color = if (selected) mwColors(dark).brand else mwColors(dark).sub,
                        fontSize = mwFs(frame.fontScale, 10),
                        fontWeight = FontWeight.Bold
                    ),
                    maxLines = 1
                )
                if (!m.filled_today) {
                    Spacer(GlanceModifier.width(3.dp))
                    Box(
                        modifier = GlanceModifier
                            .size(6.dp)
                            .background(mwColors(dark).red)
                            .cornerRadius(50.dp)
                    ) {}
                }
            }
        }
    }
}

/** 失败但有缓存：内容顶部内联警告，下方继续展示旧数据。 */
@Composable
private fun WeightFailedLine(frame: ModuleWidgetStateStore.ModuleFrame, dark: Boolean) {
    Text(
        "⚠️ ${friendlyErrorMsg(frame.failedMsg)}",
        style = TextStyle(color = mwColors(dark).red, fontSize = mwFs(frame.fontScale, 10)),
        maxLines = 2
    )
    Spacer(GlanceModifier.height(3.dp))
}
