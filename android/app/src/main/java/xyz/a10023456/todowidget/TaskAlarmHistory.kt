package xyz.a10023456.todowidget

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

/**
 * 本机闹钟历史事件：实际响铃或过期未响被清理时留痕，回答用户「这个闹钟到底响没响」。
 * 只存本机（task_alarm_meta SP），与服务端无关、不参与 reconcile 对账，自动轮转保留最近 5 条。
 */
@Serializable
data class TaskAlarmEvent(
    val title: String,
    val todoId: String,
    val baseUrl: String,
    /** 计划触发时间（毫秒）；无法解析时为 0，UI 显示「时间未知」。 */
    val scheduledAtMs: Long,
    /** 记录时刻：fired=实际响铃时刻，missed=清理发现过期的时刻。 */
    val eventAtMs: Long,
    /** [KIND_FIRED] 实际响铃；[KIND_MISSED] 过期未响被清理。 */
    val kind: String
) {
    companion object {
        const val KIND_FIRED = "fired"
        const val KIND_MISSED = "missed"
    }
}

object TaskAlarmHistory {
    private const val PREFS = "task_alarm_meta"
    private const val KEY_HISTORY = "history"
    private const val MAX_EVENTS = 5

    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    fun list(context: Context): List<TaskAlarmEvent> {
        val raw = prefs(context).getString(KEY_HISTORY, null) ?: return emptyList()
        return runCatching {
            json.decodeFromString(ListSerializer(TaskAlarmEvent.serializer()), raw)
        }.getOrDefault(emptyList())
    }

    fun recordFired(context: Context, alarm: StoredTaskAlarm, scheduledAtMs: Long) {
        prepend(
            context,
            TaskAlarmEvent(
                title = alarm.title,
                todoId = alarm.todoId,
                baseUrl = alarm.baseUrl,
                scheduledAtMs = scheduledAtMs,
                eventAtMs = System.currentTimeMillis(),
                kind = TaskAlarmEvent.KIND_FIRED
            )
        )
    }

    fun recordMissed(context: Context, alarm: StoredTaskAlarm, scheduledAtMs: Long) {
        prepend(
            context,
            TaskAlarmEvent(
                title = alarm.title,
                todoId = alarm.todoId,
                baseUrl = alarm.baseUrl,
                scheduledAtMs = scheduledAtMs,
                eventAtMs = System.currentTimeMillis(),
                kind = TaskAlarmEvent.KIND_MISSED
            )
        )
    }

    private fun prepend(context: Context, event: TaskAlarmEvent) {
        val merged = (listOf(event) + list(context)).take(MAX_EVENTS)
        prefs(context).edit()
            .putString(
                KEY_HISTORY,
                json.encodeToString(ListSerializer(TaskAlarmEvent.serializer()), merged)
            )
            .apply()
    }

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
