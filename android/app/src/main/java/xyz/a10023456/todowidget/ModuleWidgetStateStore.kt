package xyz.a10023456.todowidget

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.util.concurrent.ConcurrentHashMap

/**
 * 体重/基金/资产小组件的进程级可观察存储，机制与待办 [WidgetStateStore] 完全一致：
 * 每 (module, appWidgetId) 一个 [StateFlow]，组合内 collectAsState 订阅，任何线程写入即驱动
 * 存活 session 重组；SP 仍是唯一持久层，[publish] 每次从 SP 全量重读。
 */
object ModuleWidgetStateStore {

    /** 单个模块小组件的渲染帧。cache 为后端响应原始 JSON，渲染时各模块自行 decode。 */
    data class ModuleFrame(
        val module: WidgetModule,
        val ready: Boolean,
        val cache: String?,
        val failed: Boolean,
        val failedMsg: String,
        val uiState: String, // idle | loading | done | error
        val uiMsg: String,
        val updated: Long,
        val opacity: Int,
        val fontScale: Int,
        val widgetTheme: String,
        val selectedMember: Long // 体重成员切换用，-1=未选择；其余模块忽略
    )

    private val flows = ConcurrentHashMap<String, MutableStateFlow<ModuleFrame>>()

    private fun flowKey(module: WidgetModule, widgetId: Int) = "${module.prefix}$widgetId"

    fun observe(context: Context, module: WidgetModule, widgetId: Int): StateFlow<ModuleFrame> =
        flows.getOrPut(flowKey(module, widgetId)) {
            MutableStateFlow(readFrame(context, module, widgetId))
        }

    /** 从 SP 全量重读并发布。任何写 SP 的代码路径之后调用。 */
    fun publish(context: Context, module: WidgetModule, widgetId: Int) {
        flows.getOrPut(flowKey(module, widgetId)) {
            MutableStateFlow(readFrame(context, module, widgetId))
        }.value = readFrame(context, module, widgetId)
    }

    /** 删除小组件时清掉进程级状态流（含持有的缓存数据）。 */
    fun remove(module: WidgetModule, widgetId: Int) {
        flows.remove(flowKey(module, widgetId))
    }

    /** 遮罩/结果状态：写 SP（进程死亡兜底）+ 发布到流（驱动重组）。 */
    fun setUiState(context: Context, module: WidgetModule, widgetId: Int, state: String, msg: String) {
        Prefs.setModuleUiState(context, module, widgetId, state, msg)
        publish(context, module, widgetId)
    }

    private fun readFrame(context: Context, module: WidgetModule, widgetId: Int): ModuleFrame {
        val (state, msg) = Prefs.getModuleUiState(context, module, widgetId)
        return ModuleFrame(
            module = module,
            ready = Prefs.isLoggedIn(context) || Prefs.isConfigured(context, widgetId),
            cache = Prefs.getModuleCache(context, module, widgetId),
            failed = Prefs.isModuleFailed(context, module, widgetId),
            failedMsg = Prefs.getModuleFailedMsg(context, module, widgetId),
            uiState = state,
            uiMsg = msg,
            updated = Prefs.getModuleLastUpdated(context, module, widgetId),
            opacity = Prefs.getOpacity(context, widgetId),
            fontScale = Prefs.getFontScale(context, widgetId),
            widgetTheme = Prefs.getWidgetTheme(context, widgetId),
            selectedMember = Prefs.getSelectedMember(context, module, widgetId)
        )
    }
}
