package xyz.a10023456.todowidget

import android.content.Context
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.updateAll
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/**
 * 体重/基金/资产小组件的后台动作托管：目前只有「手动刷新」。
 * 与待办 [WidgetActionWorker] 同思路——ActionCallback 只负责立刻上 loading 遮罩，
 * 网络请求与终态交给 WorkManager，进程被杀也会重跑，终态帧不丢。
 */
class ModuleWidgetActionWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val widgetId = inputData.getInt(KEY_WIDGET_ID, -1)
        val moduleName = inputData.getString(KEY_MODULE)
        val silent = inputData.getBoolean(KEY_SILENT, false)
        if (widgetId < 0 || moduleName == null) return Result.success()
        val module = runCatching { WidgetModule.valueOf(moduleName) }.getOrNull()
            ?: return Result.success()

        try {
            // 手动刷新：用户正在使用手机、网络通常活跃，2 次（间隔 2s）兼顾弱网与等待时长
            val ok = ModuleWidgetRepo.refresh(applicationContext, module, widgetId, maxAttempts = 2)
            if (!silent) {
                ModuleWidgetStateStore.setUiState(
                    applicationContext, module, widgetId,
                    if (ok) "done" else "error",
                    if (ok) "已更新" else friendlyErrorMsg(Prefs.getModuleFailedMsg(applicationContext, module, widgetId))
                )
                repaint(module)
                // 结果遮罩停留给用户阅读，随后主动回落 idle——SP 的 6s 过期是惰性的，
                // 没有 publish 触发不会自行重绘（与待办 WidgetActionWorker 同口径）
                delay(RESULT_HOLD_MS)
                ModuleWidgetStateStore.setUiState(applicationContext, module, widgetId, "idle", "")
            }
            // 主线程重绘（Glance 组合/翻译需要主线程推进），失败不影响终态落库
            repaint(module)
        } catch (e: CancellationException) {
            // 被新动作 REPLACE 取消：不要写终态覆盖新动作的 loading
            throw e
        } catch (e: Exception) {
            AppLog.e(TAG, "module action failed: ${module.name}, widget=$widgetId", e)
            if (!silent) {
                ModuleWidgetStateStore.setUiState(
                    applicationContext, module, widgetId, "error",
                    e.message?.let { friendlyErrorMsg(it) } ?: "操作失败"
                )
                delay(RESULT_HOLD_MS)
                ModuleWidgetStateStore.setUiState(applicationContext, module, widgetId, "idle", "")
                repaint(module)
            }
        }
        return Result.success()
    }

    /** 主线程重绘；runCatching 兜底：重绘失败不能中断后续状态复位。 */
    private suspend fun repaint(module: WidgetModule) {
        withContext(Dispatchers.Main) {
            runCatching { moduleWidget(module).updateAll(applicationContext) }
                .onFailure { AppLog.e(TAG, "updateAll failed: ${it.message}") }
        }
    }

    companion object {
        private const val TAG = "TodoWidget"
        const val KEY_WIDGET_ID = "module_widget_id"
        const val KEY_MODULE = "module_widget_module"
        private const val KEY_SILENT = "module_widget_silent"

        /** 手动动作 unique work 名前缀；[ModuleMaskResetWorker] 据此查询动作是否仍在执行。 */
        const val WORK_PREFIX = "module_action_"

        /**
         * silent 初始化刷新专用前缀：必须与手动动作隔离——silent 不写遮罩终态，
         * 若 REPLACE 掉手动动作（被取消时不写终态），loading 遮罩将无人清除而常驻。
         */
        const val WORK_PREFIX_SILENT = "module_action_silent_"

        /** 结果遮罩停留时长，给用户阅读庆祝词/错误。 */
        private const val RESULT_HOLD_MS = 1400L

        fun enqueue(context: Context, module: WidgetModule, widgetId: Int, silent: Boolean = false) {
            val request = OneTimeWorkRequestBuilder<ModuleWidgetActionWorker>()
                .setInputData(
                    workDataOf(
                        KEY_WIDGET_ID to widgetId,
                        KEY_MODULE to module.name,
                        KEY_SILENT to silent
                    )
                )
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                (if (silent) WORK_PREFIX_SILENT else WORK_PREFIX) + module.prefix + widgetId,
                ExistingWorkPolicy.REPLACE,
                request
            )
            // 手动动作连带遮罩兜底，防止终态丢失（进程被杀/任务未调度/异常退避）导致遮罩常驻
            if (!silent) ModuleMaskResetWorker.enqueue(context, module, widgetId)
        }
    }
}

/** 模块 → 其 GlanceAppWidget 实例（各 widget class 在本文件之后的 *WidgetUi.kt 中定义）。 */
fun moduleWidget(module: WidgetModule): GlanceAppWidget = when (module) {
    WidgetModule.WEIGHT -> WeightAppWidget()
    WidgetModule.FUND -> FundAppWidget()
    WidgetModule.ASSET -> AssetAppWidget()
}

/** 枚举桌面上存在的某类小组件 appWidgetId。 */
suspend fun existingModuleWidgetIds(context: Context, module: WidgetModule): List<Int> =
    runCatching {
        GlanceAppWidgetManager(context)
            .getGlanceIds(moduleWidget(module)::class.java)
            .map { it.resolveAppWidgetId(context) }
            .filter { it >= 0 }
    }.getOrDefault(emptyList())

/**
 * 三模块小组件的遮罩兜底 Worker，职责与待办 [MaskResetWorker] 完全一致：
 * 手动刷新生效时连带延迟入队，独立任务名，不被动作任务 REPLACE，任务持久化（进程被杀后仍会补跑）。
 *
 * 遮罩消失本应由 [ModuleWidgetActionWorker] 写终态（done/error → idle）驱动，但终态可能丢失：
 * 进程在广播结束后被杀且动作任务未被及时调度、动作任务异常进入重试退避等。SP 的 6s 过期是惰性的
 * ——只在读 SP 时生效，不会自行触发重绘。本 Worker 延时后主动检查：动作任务仍在 RUNNING 则跳过，
 * 其余情况一律强制回落 idle 并重绘一次。
 */
class ModuleMaskResetWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val widgetId = inputData.getInt(ModuleWidgetActionWorker.KEY_WIDGET_ID, -1)
        val moduleName = inputData.getString(ModuleWidgetActionWorker.KEY_MODULE)
        if (widgetId < 0 || moduleName == null) return Result.success()
        val module = runCatching { WidgetModule.valueOf(moduleName) }.getOrNull()
            ?: return Result.success()
        val (state, _) = Prefs.getModuleUiState(applicationContext, module, widgetId)
        val actionRunning = runCatching {
            WorkManager.getInstance(applicationContext)
                .getWorkInfosForUniqueWork(ModuleWidgetActionWorker.WORK_PREFIX + module.prefix + widgetId)
                .get()
                .any { it.state == WorkInfo.State.RUNNING }
        }.getOrDefault(false)
        if (state == "loading" && actionRunning) {
            AppLog.d(TAG, "module mask reset: action still running, skip. ${module.name}/$widgetId")
            return Result.success()
        }
        AppLog.d(
            TAG,
            "module mask reset: force idle. state=$state, actionRunning=$actionRunning, ${module.name}/$widgetId"
        )
        // 幂等回落：idle 时 remove 键并发布一帧，顺带清掉"SP 已过期但屏幕仍是旧遮罩帧"的残留
        ModuleWidgetStateStore.setUiState(applicationContext, module, widgetId, "idle", "")
        withContext(Dispatchers.Main) {
            runCatching { moduleWidget(module).updateAll(applicationContext) }
        }
        return Result.success()
    }

    companion object {
        private const val TAG = "TodoWidget"
        private const val MASK_WORK_PREFIX = "module_mask_"

        /** 延时口径与待办 MaskResetWorker 一致：覆盖快速失败 + 1.4s 结果停留，弱网由 RUNNING 检查跳过。 */
        private const val MASK_DELAY_MS = 13000L

        fun enqueue(context: Context, module: WidgetModule, widgetId: Int) {
            val request = OneTimeWorkRequestBuilder<ModuleMaskResetWorker>()
                .setInputData(
                    workDataOf(
                        ModuleWidgetActionWorker.KEY_WIDGET_ID to widgetId,
                        ModuleWidgetActionWorker.KEY_MODULE to module.name
                    )
                )
                .setInitialDelay(MASK_DELAY_MS, TimeUnit.MILLISECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                MASK_WORK_PREFIX + module.prefix + widgetId,
                ExistingWorkPolicy.REPLACE,
                request
            )
        }
    }
}
