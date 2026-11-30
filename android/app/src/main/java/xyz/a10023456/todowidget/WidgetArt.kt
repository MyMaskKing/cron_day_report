package xyz.a10023456.todowidget

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.layout.height
import androidx.glance.layout.width
import androidx.glance.appwidget.cornerRadius

/**
 * 曲线绘制：Glance 1.1.0 没有 Canvas 组件，统一用 Android Canvas 把折线/面积/均值虚线
 * 绘成 Bitmap 再交给 Glance Image。几何口径与 demo/module-widgets-demo.html 的 sparkline 对齐。
 */
object WidgetArt {

    private const val PAD_PX = 4f

    /**
     * 纯函数建 Bitmap。
     * @param values 升序数值序列（少于 2 个点返回 null，由调用方兜底占位）
     * @param colorArgb 折线/面积色
     * @param dotStrokeArgb 末点描边色（传卡片底色，使圆点与背景分离）
     */
    fun sparkBitmap(
        widthPx: Int,
        heightPx: Int,
        values: DoubleArray,
        colorArgb: Int,
        dotStrokeArgb: Int,
        showAvg: Boolean = false,
        showArea: Boolean = false,
        tiny: Boolean = false
    ): Bitmap? {
        if (widthPx <= 0 || heightPx <= 0 || values.size < 2) return null
        val bmp = Bitmap.createBitmap(widthPx, heightPx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)

        val min = values.min()
        val max = values.max()
        val range = if (max > min) max - min else 1.0
        val stepX = (widthPx - PAD_PX * 2) / (values.size - 1)
        fun x(i: Int) = PAD_PX + i * stepX
        fun y(v: Double) =
            (heightPx - PAD_PX - ((v - min) / range) * (heightPx - PAD_PX * 2)).toFloat()

        val linePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = if (tiny) 1.4f else 2f
            strokeJoin = Paint.Join.ROUND
            strokeCap = Paint.Cap.ROUND
            color = colorArgb
        }

        // 面积填充（同色 14% alpha，铺到画布底边）
        if (showArea) {
            val areaPath = Path().apply {
                moveTo(x(0), heightPx.toFloat())
                values.forEachIndexed { i, v -> lineTo(x(i), y(v)) }
                lineTo(x(values.size - 1), heightPx.toFloat())
                close()
            }
            val areaPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.FILL
                color = Color.argb(36, Color.red(colorArgb), Color.green(colorArgb), Color.blue(colorArgb))
            }
            canvas.drawPath(areaPath, areaPaint)
        }

        // 均值虚线
        if (showAvg) {
            val avg = values.average()
            val avgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = 1f
                color = colorArgb
                alpha = 140
                pathEffect = DashPathEffect(floatArrayOf(4f, 3f), 0f)
            }
            canvas.drawLine(PAD_PX, y(avg), widthPx - PAD_PX, y(avg), avgPaint)
        }

        // 折线
        val linePath = Path()
        values.forEachIndexed { i, v ->
            if (i == 0) linePath.moveTo(x(i), y(v)) else linePath.lineTo(x(i), y(v))
        }
        canvas.drawPath(linePath, linePaint)

        // 末点高亮：外圈描边 + 内芯实色
        val lastX = x(values.size - 1)
        val lastY = y(values.last())
        val dotR = if (tiny) 2f else 3.2f
        val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
            color = dotStrokeArgb
        }
        val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
            color = colorArgb
        }
        canvas.drawCircle(lastX, lastY, dotR + 1.2f, strokePaint)
        canvas.drawCircle(lastX, lastY, dotR, dotPaint)
        return bmp
    }
}

/**
 * Glance 可用的曲线图。固定 dp 尺寸（Glance 测量受限，不做自适应），按密度建 Bitmap，
 * 数据/尺寸/颜色变化时重建。
 */
@Composable
fun Sparkline(
    values: List<Double>,
    color: androidx.compose.ui.graphics.Color,
    widthDp: Dp,
    heightDp: Dp,
    modifier: GlanceModifier = GlanceModifier,
    showAvg: Boolean = false,
    showArea: Boolean = false,
    tiny: Boolean = false,
    dotStroke: androidx.compose.ui.graphics.Color = androidx.compose.ui.graphics.Color.White
) {
    // Glance 1.1.0 无 LocalDensity（1.2.0 才有），用 displayMetrics.density 手算 dp→px
    val context = LocalContext.current
    val density = context.resources.displayMetrics.density
    val widthPx = (widthDp.value * density).toInt()
    val heightPx = (heightDp.value * density).toInt()
    val bitmap = remember(values, widthPx, heightPx, color, showAvg, showArea, tiny, dotStroke) {
        WidgetArt.sparkBitmap(
            widthPx = widthPx,
            heightPx = heightPx,
            values = values.toDoubleArray(),
            colorArgb = color.toArgb(),
            dotStrokeArgb = dotStroke.toArgb(),
            showAvg = showAvg,
            showArea = showArea,
            tiny = tiny
        )
    }
    if (bitmap != null) {
        Image(
            provider = ImageProvider(bitmap),
            contentDescription = null,
            modifier = modifier.width(widthDp).height(heightDp).cornerRadius(2.dp)
        )
    }
}
