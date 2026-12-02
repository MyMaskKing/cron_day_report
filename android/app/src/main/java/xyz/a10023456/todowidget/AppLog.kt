package xyz.a10023456.todowidget

import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import androidx.core.content.FileProvider
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

/**
 * 应用文件日志：方法签名与 android.util.Log 对齐，双写 logcat（开发体验不变）与
 * filesDir/logs/app.log（普通用户可导出协查）。单文件超 [MAX_LOG_BYTES] 轮转一个 .1 备份，
 * 写入走单线程守护线程串行落盘，调用方不阻塞。
 *
 * 隐私：只记录 App 自身日志，不含 sid/token；导出由用户手动触发、分享目标用户自选，无任何自动上报。
 */
object AppLog {
    private const val LOG_DIR = "logs"
    private const val LOG_FILE = "app.log"
    private const val LOG_FILE_OLD = "app.log.1"
    private const val EXPORT_DIR = "log_export"
    private const val MAX_LOG_BYTES = 512L * 1024L

    private val io = Executors.newSingleThreadExecutor { r ->
        Thread(r, "app-log-writer").apply { isDaemon = true }
    }
    private val stampFormat = SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.US)
    private val exportNameFormat = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss", Locale.US)

    @Volatile
    private var appContext: Context? = null

    /** Application.onCreate 调用一次：安装全局崩溃捕获，FATAL 行同步落盘后交回系统默认 handler。 */
    fun init(context: Context) {
        if (appContext != null) return
        appContext = context.applicationContext
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            runCatching { writeSync("E", "FATAL", "未捕获异常 (thread=${thread.name})", throwable) }
            previous?.uncaughtException(thread, throwable)
        }
    }

    fun d(tag: String, msg: String) {
        Log.d(tag, msg)
        enqueue("D", tag, msg, null)
    }

    fun i(tag: String, msg: String) {
        Log.i(tag, msg)
        enqueue("I", tag, msg, null)
    }

    fun w(tag: String, msg: String) {
        Log.w(tag, msg)
        enqueue("W", tag, msg, null)
    }

    fun w(tag: String, msg: String, t: Throwable?) {
        Log.w(tag, msg, t)
        enqueue("W", tag, msg, t)
    }

    fun e(tag: String, msg: String) {
        Log.e(tag, msg)
        enqueue("E", tag, msg, null)
    }

    fun e(tag: String, msg: String, t: Throwable?) {
        Log.e(tag, msg, t)
        enqueue("E", tag, msg, t)
    }

    /** 是否存在可导出的日志文件；无日志时「我的」页直接提示，不生成空导出。 */
    fun hasLogFile(context: Context): Boolean {
        val dir = File(context.applicationContext.filesDir, LOG_DIR)
        return File(dir, LOG_FILE).exists() || File(dir, LOG_FILE_OLD).exists()
    }

    /**
     * 在 cacheDir/log_export 生成带设备信息头的导出文件（先旧后新拼接），
     * 每次导出清空旧产物避免缓存堆积。调用方应在 IO 线程执行。
     */
    fun buildExportFile(context: Context): File {
        val ctx = context.applicationContext
        val exportDir = File(ctx.cacheDir, EXPORT_DIR).apply {
            mkdirs()
            listFiles()?.forEach { it.delete() }
        }
        val out = File(
            exportDir,
            "todowidget-log-${LocalDateTime.now().format(exportNameFormat)}.log"
        )
        val logDir = File(ctx.filesDir, LOG_DIR)
        out.bufferedWriter().use { writer ->
            writer.write(buildHeader(ctx))
            File(logDir, LOG_FILE_OLD).takeIf { it.exists() }?.let { old ->
                writer.write("===== $LOG_FILE_OLD（较早日志）=====\n")
                old.bufferedReader().use { it.copyTo(writer) }
                writer.write("\n")
            }
            File(logDir, LOG_FILE).takeIf { it.exists() }?.let { current ->
                writer.write("===== $LOG_FILE（最新日志）=====\n")
                current.bufferedReader().use { it.copyTo(writer) }
            }
        }
        return out
    }

    /** 经 FileProvider 临时授权拉起系统分享面板；零存储权限。 */
    fun shareFile(context: Context, file: File) {
        val ctx = context.applicationContext
        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, "定时 Post 诊断日志")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        ctx.startActivity(
            Intent.createChooser(intent, "导出诊断日志").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        )
    }

    private fun enqueue(level: String, tag: String, msg: String, t: Throwable?) {
        if (appContext == null) return
        io.execute { runCatching { writeSync(level, tag, msg, t) } }
    }

    private fun writeSync(level: String, tag: String, msg: String, t: Throwable?) {
        val ctx = appContext ?: return
        val dir = File(ctx.filesDir, LOG_DIR).apply { mkdirs() }
        val file = File(dir, LOG_FILE)
        if (file.exists() && file.length() >= MAX_LOG_BYTES) {
            File(dir, LOG_FILE_OLD).delete()
            file.renameTo(File(dir, LOG_FILE_OLD))
        }
        val line = buildString {
            append(stampFormat.format(Date())).append(' ')
            append(level).append('/').append(tag).append(": ").append(msg)
            if (t != null) append('\n').append(stackTraceOf(t))
            append('\n')
        }
        file.appendText(line)
    }

    private fun stackTraceOf(t: Throwable): String {
        val sw = StringWriter()
        t.printStackTrace(PrintWriter(sw))
        return sw.toString().trimEnd()
    }

    @Suppress("DEPRECATION")
    private fun buildHeader(ctx: Context): String {
        val pkg = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pkg.longVersionCode
        } else {
            pkg.versionCode.toLong()
        }
        val host = AppConfig.getBaseUrl(ctx)
            .removePrefix("https://").removePrefix("http://")
        return buildString {
            append("===== 定时 Post 诊断日志 =====\n")
            append("导出时间: ").append(stampFormat.format(Date())).append('\n')
            append("应用版本: ").append(pkg.versionName ?: "unknown")
                .append(" (").append(versionCode).append(")\n")
            append("Android: ").append(Build.VERSION.RELEASE)
            append(" (API ").append(Build.VERSION.SDK_INT).append(")\n")
            append("设备: ").append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append('\n')
            append("服务器: ").append(host).append('\n')
            append("通知权限: ").append(yesNo(TaskAlarmScheduler.notificationsEnabled(ctx))).append('\n')
            append("精确闹钟: ").append(yesNo(TaskAlarmScheduler.canScheduleExactAlarms(ctx))).append('\n')
            append("全屏Intent: ").append(yesNo(TaskAlarmScheduler.canUseFullScreenIntent(ctx))).append('\n')
            append("电池优化白名单: ")
                .append(yesNo(TaskAlarmScheduler.isIgnoringBatteryOptimizations(ctx))).append('\n')
            append("================================\n\n")
        }
    }

    private fun yesNo(v: Boolean): String = if (v) "已开启" else "未开启"
}
