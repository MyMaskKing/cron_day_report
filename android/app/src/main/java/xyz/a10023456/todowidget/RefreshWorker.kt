package xyz.a10023456.todowidget

import android.content.Context
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.updateAll
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/** 周期拉取所有已添加小组件数据并更新。周期 30 分钟（待办类信息无需更高频率）。 */
class RefreshWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        // 枚举桌面上当前存在的小组件（登录态为全局会话，不再依赖每个 widget 的 token）
        val ids = GlanceAppWidgetManager(applicationContext)
            .getGlanceIds(TodoAppWidget::class.java)
            .map { it.resolveAppWidgetId(applicationContext) }
            .filter { it >= 0 }
        // 桌面四类小组件全空：取消周期任务，避免删光后仍每 30 分钟空跑
        // （覆盖旧版本注册的残留周期；正常删除路径在 onDeleted 已取消）
        if (ids.isEmpty() && WidgetModule.entries.all {
                existingModuleWidgetIds(applicationContext, it).isEmpty()
            }
        ) {
            cancelPeriodic(applicationContext)
            WidgetRefreshScheduler.cancel(applicationContext)
            return Result.success()
        }
        val loggedIn = Prefs.isLoggedIn(applicationContext)
        val refreshedIds = mutableListOf<Int>()
        var anyTransientFailure = false
        ids.forEach { id ->
            val configured = loggedIn || Prefs.isConfigured(applicationContext, id)
            if (!configured) return@forEach
            if (WidgetRepo.refresh(applicationContext, id)) {
                refreshedIds.add(id)
            } else {
                val msg = Prefs.getFailedMsg(applicationContext, id)
                val isFatal = Regex("""HTTP\s*(401|403|404)\b""").containsMatchIn(msg)
                if (!isFatal) anyTransientFailure = true
            }
        }
        // 体重/基金/资产：各刷各的模块前缀缓存，瞬态失败同样触发 WorkManager 重试
        WidgetModule.entries.forEach { module ->
            if (refreshModuleOnce(applicationContext, module, loggedIn)) {
                anyTransientFailure = true
            }
        }
        ReminderNotifier.check(applicationContext, refreshedIds)
        withContext(Dispatchers.Main) {
            TodoAppWidget().updateAll(applicationContext)
            WidgetModule.entries.forEach { module ->
                runCatching { moduleWidget(module).updateAll(applicationContext) }
            }
        }
        if (anyTransientFailure && runAttemptCount < 3) {
            return Result.retry()
        }
        return Result.success()
    }

    companion object {
        private const val WORK_NAME = "todo_widget_refresh"
        private const val WORK_NAME_NOW = "todo_widget_refresh_now"

        /**
         * 刷新某模块桌面上的全部小组件（模块前缀缓存互不影响）。
         * @return 是否出现可重试的瞬态失败（401/403/404 配置类错误不计）
         */
        private suspend fun refreshModuleOnce(
            context: Context,
            module: WidgetModule,
            loggedIn: Boolean
        ): Boolean {
            val ids = existingModuleWidgetIds(context, module)
            if (ids.isEmpty()) return false
            var transient = false
            ids.forEach { id ->
                val configured = loggedIn || Prefs.isConfigured(context, id)
                if (!configured) return@forEach
                val ok = ModuleWidgetRepo.refresh(context, module, id)
                if (!ok) {
                    val msg = Prefs.getModuleFailedMsg(context, module, id)
                    if (!Regex("""HTTP\s*(401|403|404)\b""").containsMatchIn(msg)) {
                        transient = true
                    }
                }
            }
            return transient
        }

        /** 周期刷新（30 分钟，系统调度，App 关闭也能跑）。 */
        fun enqueue(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = PeriodicWorkRequestBuilder<RefreshWorker>(30, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 1, TimeUnit.MINUTES)
                .build()
            // KEEP：避免每次 onUpdate 重置 30 分钟计时器
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request
            )
        }

        /** 取消周期刷新（删除最后一个小组件时调用）。 */
        fun cancelPeriodic(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
        }

        /** 立即刷新一次（登录/手动刷新后调用）。 */
        fun enqueueImmediate(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = OneTimeWorkRequestBuilder<RefreshWorker>()
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                WORK_NAME_NOW,
                ExistingWorkPolicy.REPLACE,
                request
            )
        }

        /**
         * 进程内直接拉取所有桌面小组件数据并刷新（登录成功 / App 内网页待办变更后调用）：
         * WorkManager 一次性任务可能被系统延迟，这里在调用进程内直连拉取保证即时上屏
         * （成功写入缓存会顺带清掉旧 failed 标志，见 Prefs.setCache）。
         * 本函数立即返回，拉取在 IO 线程进行；高频调用方（网页连续变更）需自行防抖。
         */
        fun refreshAllNow(context: Context) {
            CoroutineScope(Dispatchers.IO).launch {
                val ids = runCatching {
                    GlanceAppWidgetManager(context)
                        .getGlanceIds(TodoAppWidget::class.java)
                        .map { it.resolveAppWidgetId(context) }
                        .filter { it >= 0 }
                }.getOrDefault(emptyList())
                val refreshedIds = mutableListOf<Int>()
                ids.forEach { id ->
                    if (WidgetRepo.refresh(context, id)) refreshedIds.add(id)
                }
                // 三模块同步刷新（登录成功/网页变更后调用，模块缓存同样需要即时上屏）
                val loggedIn = Prefs.isLoggedIn(context)
                WidgetModule.entries.forEach { refreshModuleOnce(context, it, loggedIn) }
                ReminderNotifier.check(context, refreshedIds)
                // updateAll 必须在主线程（Glance 组合需要主线程推进）
                withContext(Dispatchers.Main) {
                    runCatching { TodoAppWidget().updateAll(context) }
                    WidgetModule.entries.forEach { module ->
                        runCatching { moduleWidget(module).updateAll(context) }
                    }
                }
            }
        }
    }
}
