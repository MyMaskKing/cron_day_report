package xyz.a10023456.todowidget

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.action.ActionParameters
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext

/**
 * 体重/基金/资产小组件的 Glance 动作与 Receiver。
 * ActionCallback 只做瞬时反馈（遮罩/本地状态），网络请求统一交 [ModuleWidgetActionWorker]，
 * 理由与待办 [WidgetActions] 相同：广播结束进程可能被杀，WorkManager 任务不丢终态。
 */

/** 刷新：立即画 loading 遮罩，拉取与结果提示交由 Worker。 */
class ModuleRefreshAction : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        val module = parameters[WidgetKeys.Module]
            ?.let { runCatching { WidgetModule.valueOf(it) }.getOrNull() } ?: return
        val widgetId = parameters[Keys.AppWidgetId] ?: glanceId.resolveAppWidgetId(context)
        val appCtx = context.applicationContext
        ModuleWidgetStateStore.setUiState(appCtx, module, widgetId, "loading", "刷新中…")
        runCatching { moduleWidget(module).update(appCtx, glanceId) }
        ModuleWidgetActionWorker.enqueue(appCtx, module, widgetId)
    }
}

/** 体重成员切换：纯本地 SP 状态 + 立即重组，无网络。 */
class WeightMemberSwitchAction : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        val widgetId = parameters[Keys.AppWidgetId] ?: glanceId.resolveAppWidgetId(context)
        val memberId = parameters[WidgetKeys.MemberId] ?: -1L
        if (memberId <= 0) return
        val appCtx = context.applicationContext
        Prefs.setSelectedMember(appCtx, WidgetModule.WEIGHT, widgetId, memberId)
        ModuleWidgetStateStore.publish(appCtx, WidgetModule.WEIGHT, widgetId)
        runCatching { WeightAppWidget().update(appCtx, glanceId) }
    }
}

/** 桌面四类小组件是否一个都不剩（调度取消判据），供删除回调与后台调度共用。 */
internal suspend fun noWidgetAtAll(context: Context): Boolean {
    val manager = GlanceAppWidgetManager(context)
    if (runCatching { manager.getGlanceIds(TodoAppWidget::class.java) }.getOrDefault(emptyList()).isNotEmpty()) {
        return false
    }
    return WidgetModule.entries.none { existingModuleWidgetIds(context, it).isNotEmpty() }
}

/** 三模块 Receiver 的公共生命周期：首次放置/系统更新拉取、删除清理与调度级联。 */
abstract class BaseModuleWidgetReceiver(protected val module: WidgetModule) : GlanceAppWidgetReceiver() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: android.appwidget.AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        super.onUpdate(context, appWidgetManager, appWidgetIds)
        // 周期 Work 为四类共用（unique 名 KEEP，重复注册幂等），AlarmManager 链同理
        RefreshWorker.enqueue(context)
        WidgetRefreshScheduler.scheduleNext(context)
        val ready = Prefs.isLoggedIn(context)
        appWidgetIds.forEach { id ->
            if (ready || Prefs.isConfigured(context, id)) {
                CoroutineScope(Dispatchers.IO).launch {
                    ModuleWidgetRepo.refresh(context, module, id)
                    withContext(Dispatchers.Main) {
                        runCatching { moduleWidget(module).updateAll(context) }
                    }
                }
            }
        }
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        appWidgetIds.forEach { id ->
            Prefs.clear(context, id)
            Prefs.clearModule(context, module, id)
            ModuleWidgetStateStore.remove(module, id)
        }
        super.onDeleted(context, appWidgetIds)
        // getGlanceIds 是 suspend，onDeleted 非协程上下文，runBlocking 同步完成（轻量 IPC，同待办做法）
        val empty = runBlocking { noWidgetAtAll(context) }
        if (empty) {
            RefreshWorker.cancelPeriodic(context)
            WidgetRefreshScheduler.cancel(context)
        }
    }
}

class WeightAppWidgetReceiver : BaseModuleWidgetReceiver(WidgetModule.WEIGHT) {
    override val glanceAppWidget: GlanceAppWidget = WeightAppWidget()
}

class FundAppWidgetReceiver : BaseModuleWidgetReceiver(WidgetModule.FUND) {
    override val glanceAppWidget: GlanceAppWidget = FundAppWidget()
}

class AssetAppWidgetReceiver : BaseModuleWidgetReceiver(WidgetModule.ASSET) {
    override val glanceAppWidget: GlanceAppWidget = AssetAppWidget()
}
