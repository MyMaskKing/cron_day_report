package xyz.a10023456.todowidget

import android.content.Context
import android.util.Log
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.updateAll
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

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

        // 手动刷新：用户正在使用手机、网络通常活跃，2 次（间隔 2s）兼顾弱网与等待时长
        val ok = ModuleWidgetRepo.refresh(applicationContext, module, widgetId, maxAttempts = 2)
        if (!silent) {
            ModuleWidgetStateStore.setUiState(
                applicationContext, module, widgetId,
                if (ok) "done" else "error",
                if (ok) "已更新" else friendlyErrorMsg(Prefs.getModuleFailedMsg(applicationContext, module, widgetId))
            )
        }
        // 主线程重绘（Glance 组合/翻译需要主线程推进），失败不影响终态落库
        withContext(Dispatchers.Main) {
            runCatching { moduleWidget(module).updateAll(applicationContext) }
                .onFailure { Log.e(TAG, "updateAll failed: ${it.message}") }
        }
        return Result.success()
    }

    companion object {
        private const val TAG = "TodoWidget"
        const val KEY_WIDGET_ID = "module_widget_id"
        const val KEY_MODULE = "module_widget_module"
        private const val KEY_SILENT = "module_widget_silent"

        fun enqueue(context: Context, module: WidgetModule, widgetId: Int, silent: Boolean = false) {
            val request = OneTimeWorkRequestBuilder<ModuleWidgetActionWorker>()
                .setInputData(
                    androidx.work.workDataOf(
                        KEY_WIDGET_ID to widgetId,
                        KEY_MODULE to module.name,
                        KEY_SILENT to silent
                    )
                )
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                "module_action_${module.prefix}$widgetId",
                ExistingWorkPolicy.REPLACE,
                request
            )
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
