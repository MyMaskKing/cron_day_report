package xyz.a10023456.todowidget

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionParametersOf
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.cornerRadius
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
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider

/**
 * 三类新小组件的公共定义：模块枚举、配色（与待办 WLight/WDark 同值，新增 green 语义色）、
 * 面板/标题/卡片骨架与状态视图。待办 WidgetUi.kt 保持不动，两套命名以 mw 前缀隔离。
 */

/** 模块标识：prefix 同时用作 SP key 与 StateFlow key 前缀，保证四模块同 appWidgetId 也不撞键。 */
enum class WidgetModule(
    val prefix: String,
    val emoji: String,
    val title: String,
    val notReadyText: String,
    val emptyText: String
) {
    WEIGHT("wgt_", "⚖️", "体重", "打开 App 登录后显示体重", "还没有体重成员，去 App 体重页添加"),
    FUND("fnd_", "📈", "基金", "打开 App 登录后显示基金", "当前没有持仓，去 App 基金页添加"),
    ASSET("ast_", "💰", "资产", "打开 App 登录后显示资产", "本月还没有资产记录，去 App 录入第一条")
}

/** 公共 ActionParameters 键。 */
object WidgetKeys {
    val Module = ActionParameters.Key<String>("widgetModule")
    val MemberId = ActionParameters.Key<Long>("widgetMemberId")
}

// ==================== 配色 ====================

/** 原始 ARGB 色（Canvas 绘图等需要 [Color] 而非 ColorProvider 的场景）。 */
data class MWRawColors(
    val text: Color,
    val sub: Color,
    val brand: Color,
    val red: Color,
    val blue: Color,
    val green: Color,
    val warn: Color,
    val card: Color
)

private val LightRaw = MWRawColors(
    text = Color(0xFF14141E),
    sub = Color(0xFF666E8F),
    brand = Color(0xFF7C3AED),
    red = Color(0xFFCF1322),
    blue = Color(0xFF2563EB),
    green = Color(0xFF16A34A),
    warn = Color(0xFFD46B08),
    card = Color(0xFFFFFFFF)
)

private val DarkRaw = MWRawColors(
    text = Color(0xFFF2F1F7),
    sub = Color(0xFFB6B0CC),
    brand = Color(0xFFB97BFF),
    red = Color(0xFFFF6B6B),
    blue = Color(0xFF60A5FA),
    green = Color(0xFF4ADE80),
    warn = Color(0xFFFBBF24),
    card = Color(0xFF38383A)
)

/** 三模块统一语义色（ColorProvider 形态，供 Glance 组件直接消费）。public 以支撑跨文件 [mwColors] 返回类型。 */
class MWColors(r: MWRawColors) {
    val text = ColorProvider(r.text)
    val sub = ColorProvider(r.sub)
    val brand = ColorProvider(r.brand)
    val red = ColorProvider(r.red)
    val blue = ColorProvider(r.blue)
    val green = ColorProvider(r.green)
    val warn = ColorProvider(r.warn)
}

private val MWLight = MWColors(LightRaw)
private val MWDark = MWColors(DarkRaw)

/** 按小组件主题取配色（dark=true 深色），不跟随系统深色，由设置手动切换。 */
fun mwColors(dark: Boolean): MWColors = if (dark) MWDark else MWLight

/** 同主题的原始 Color 集（供 Bitmap 曲线取色）。 */
fun mwRaw(dark: Boolean): MWRawColors = if (dark) DarkRaw else LightRaw

/** 灰底比卡片/标题栏更透：最终 alpha = (不透明度/100) × 0.9，与待办 PANEL_ALPHA_SCALE 一致。 */
private const val MW_PANEL_ALPHA_SCALE = 0.9f

fun mwPanelBg(opacity: Int, dark: Boolean): ColorProvider =
    ColorProvider(
        (if (dark) Color(0xFF1C1C1E) else Color(0xFFEDEDED))
            .copy(alpha = (opacity / 100f) * MW_PANEL_ALPHA_SCALE)
    )

fun mwHeaderBg(opacity: Int, dark: Boolean): ColorProvider =
    ColorProvider(
        (if (dark) Color(0xFF2C2C2E) else Color(0xFFF5F5F5))
            .copy(alpha = opacity / 100f)
    )

fun mwCardBg(opacity: Int, dark: Boolean): ColorProvider =
    ColorProvider(
        (if (dark) Color(0xFF38383A) else Color(0xFFFFFFFF))
            .copy(alpha = opacity / 100f)
    )

/** 中性分隔/未选中底色：对齐 demo --line（text 色 8% alpha，浅深主题同源），白卡内的分段条用它才能与卡面区分。 */
fun mwLineBg(dark: Boolean): ColorProvider =
    ColorProvider(mwRaw(dark).text.copy(alpha = 0.08f))

// ==================== 尺寸 / 字号 ====================

val MW_PANEL_RADIUS = 22.dp
val MW_CARD_RADIUS = 12.dp
val MW_CARD_GAP = 5.dp

/** 字号档位（Prefs fontScale 0=小 1=中 2=大）→ 缩放系数，与待办 fontFactor 同值。 */
private fun mwFontFactor(scale: Int): Float = when (scale) {
    0 -> 0.88f
    2 -> 1.15f
    else -> 1f
}

fun mwFs(scale: Int, baseSp: Int) = (baseSp * mwFontFactor(scale)).sp

/** 千分位数字（固定小数位，US locale 规避部分地区逗号小数点）。 */
fun mwNum(v: Double, decimals: Int): String =
    String.format(java.util.Locale.US, "%,.${decimals}f", v)

/** 大/小卡断点：高度 ≥150dp 走 4×4 大卡布局，否则 4×2 速览布局。 */
@Composable
fun mwIsLarge(size: DpSize = androidx.glance.LocalSize.current): Boolean = size.height >= 150.dp

// ==================== 骨架 ====================

/** 整个小组件面板：灰底 + 22dp 圆角，内容由调用方填充（标题栏 + 正文）。 */
@Composable
fun ModuleScaffold(opacity: Int, dark: Boolean, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(mwPanelBg(opacity, dark))
            .cornerRadius(MW_PANEL_RADIUS),
        content = content
    )
}

/**
 * 标题栏：emoji+模块名、可选 chip 区、右侧 ↻ 刷新 / ＋ 快捷动作 / ⚙️ 配置。
 * 与待办 Header 同布局语言；addUrl 为 null 时不渲染 ＋。
 */
@Composable
fun ModuleHeader(
    module: WidgetModule,
    widgetId: Int,
    opacity: Int,
    fontScale: Int,
    dark: Boolean,
    addUrl: String?,
    chip: (@Composable RowScope.() -> Unit)? = null
) {
    val w = mwColors(dark)
    Row(
        modifier = GlanceModifier
            .fillMaxWidth()
            .background(mwHeaderBg(opacity, dark))
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            "${module.emoji} ${module.title}",
            style = TextStyle(fontWeight = FontWeight.Bold, fontSize = mwFs(fontScale, 14), color = w.text)
        )
        if (chip != null) {
            Spacer(GlanceModifier.width(6.dp))
            chip()
        }
        Spacer(GlanceModifier.defaultWeight())
        Text(
            "↻",
            style = TextStyle(fontSize = mwFs(fontScale, 16), color = w.brand, fontWeight = FontWeight.Bold),
            modifier = GlanceModifier.clickable(
                actionRunCallback<ModuleRefreshAction>(
                    actionParametersOf(
                        WidgetKeys.Module to module.name,
                        Keys.AppWidgetId to widgetId
                    )
                )
            )
        )
        if (addUrl != null) {
            Spacer(GlanceModifier.width(12.dp))
            Text(
                "＋",
                style = TextStyle(fontSize = mwFs(fontScale, 17), color = w.brand, fontWeight = FontWeight.Bold),
                modifier = GlanceModifier.clickable(
                    actionStartActivity<MainActivity>(actionParametersOf(Keys.Url to addUrl))
                )
            )
        }
        Spacer(GlanceModifier.width(12.dp))
        Text(
            "⚙️",
            style = TextStyle(fontSize = mwFs(fontScale, 14), color = w.sub),
            modifier = GlanceModifier.clickable(
                actionStartActivity<ConfigActivity>(
                    actionParametersOf(
                        Keys.AppWidgetId to widgetId,
                        WidgetKeys.Module to module.name
                    )
                )
            )
        )
    }
}

/** 统计胶囊 chip。 */
@Composable
fun ModuleChip(text: String, color: ColorProvider, bg: ColorProvider, fontScale: Int) {
    Text(
        text,
        style = TextStyle(fontSize = mwFs(fontScale, 10), color = color, fontWeight = FontWeight.Bold),
        modifier = GlanceModifier
            .background(bg)
            .cornerRadius(50.dp)
            .padding(horizontal = 7.dp, vertical = 3.dp)
    )
}

/**
 * 白卡片容器（12dp 圆角），卡片间距由调用方放 Spacer(MW_CARD_GAP)。
 * compact=true 供 4×2 小卡：110dp 预算下垂直内边距收紧（左右不变），大卡/状态卡走默认值。
 */
@Composable
fun ModuleCard(
    opacity: Int,
    dark: Boolean,
    compact: Boolean = false,
    content: @Composable ColumnScope.() -> Unit
) {
    Column(
        modifier = GlanceModifier
            .fillMaxWidth()
            .background(mwCardBg(opacity, dark))
            .cornerRadius(MW_CARD_RADIUS)
            .padding(
                start = 10.dp,
                end = 10.dp,
                top = if (compact) 4.dp else 7.dp,
                bottom = if (compact) 3.dp else 5.dp
            ),
        content = content
    )
}

// ==================== 状态视图 ====================

/** 未配置（未登录且无 token）：点击进 App。 */
@Composable
fun ModuleNotReady(module: WidgetModule, fontScale: Int, dark: Boolean) {
    Box(
        modifier = GlanceModifier.fillMaxSize().clickable(actionStartActivity<MainActivity>()),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(module.emoji, style = TextStyle(fontSize = 22.sp))
            Spacer(GlanceModifier.height(6.dp))
            Text(
                module.notReadyText,
                style = TextStyle(
                    color = mwColors(dark).brand,
                    fontWeight = FontWeight.Medium,
                    fontSize = mwFs(fontScale, 13)
                )
            )
        }
    }
}

/** 已配置但无业务数据。 */
@Composable
fun ModuleEmpty(module: WidgetModule, fontScale: Int, dark: Boolean) {
    Box(modifier = GlanceModifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("📭", style = TextStyle(fontSize = 22.sp))
            Spacer(GlanceModifier.height(6.dp))
            Text(
                module.emptyText,
                style = TextStyle(color = mwColors(dark).sub, fontSize = mwFs(fontScale, 12)),
                modifier = GlanceModifier.padding(horizontal = 16.dp)
            )
        }
    }
}

/**
 * 点击处理中的遮罩：半透明覆盖层拦截误触，居中状态图标 + 文案。
 * state：loading=⏳ / error=❌ / done=🎉，与待办 WidgetOverlay 同口径。
 */
@Composable
fun ModuleOverlay(state: String, msg: String, fontScale: Int) {
    val (emoji, bg) = when (state) {
        "loading" -> "⏳" to Color(0x9914141E)
        "error" -> "❌" to Color(0xDD14141E)
        else -> "🎉" to Color(0xDD14141E)
    }
    Box(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(ColorProvider(bg))
            .cornerRadius(MW_PANEL_RADIUS)
            .clickable(actionRunCallback<NoopAction>()),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(emoji, style = TextStyle(fontSize = mwFs(fontScale, 30)))
            Spacer(GlanceModifier.height(8.dp))
            Text(
                msg,
                style = TextStyle(
                    color = ColorProvider(Color.White),
                    fontSize = mwFs(fontScale, 13),
                    fontWeight = FontWeight.Medium
                )
            )
        }
    }
}
