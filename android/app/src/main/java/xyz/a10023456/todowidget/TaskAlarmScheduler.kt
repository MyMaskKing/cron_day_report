package xyz.a10023456.todowidget

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** 任务级本地闹钟：由 Android AlarmManager 唤醒本 App，不写入系统时钟 App。 */
object TaskAlarmScheduler {
    const val CHANNEL_ID = "todo_task_alarm"
    const val EXTRA_KEY = "task_alarm_key"
    private const val CHANNEL_NAME = "闹钟铃声设置"

    private const val FULL_SCREEN_REQUEST = 15000

    // 贪睡瞬态闹钟的 todoId 前缀：与服务端任务闹钟区分，reconcile 不对账
    const val SNOOZE_TODO_PREFIX = "__snooze__"

    private const val META_PREFS = "task_alarm_meta"
    private const val KEY_LAST_FIRE = "last_fire_ms"

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    @Serializable
    private data class WebTaskChild(
        val id: String,
        val title: String = "",
        @SerialName("due_date") val dueDate: String? = null,
        val done: Boolean = false
    )

    @Serializable
    private data class WebTaskAlarm(
        val id: String,
        val title: String = "",
        @SerialName("due_date") val dueDate: String = "",
        val minute: Int = 0,
        val done: Boolean = false,
        @SerialName("recur_from_id") val recurFromId: Long? = null,
        val children: List<WebTaskChild> = emptyList(),
        @SerialName("child_due") val childDue: Boolean = false,
        val priority: Int? = null,
        val category: String? = null,
        val recurrence: String? = null,
        @SerialName("shared_cat") val sharedCat: Boolean = false,
        @SerialName("alarm_minute") val alarmMinute: Int? = null
    )

    private fun WebTaskAlarm.toChildren(): List<TaskAlarmChild> =
        children.map { TaskAlarmChild(it.id, it.title, it.dueDate, it.done) }

    @Serializable
    private data class WebTaskAlarmSync(
        val tasks: List<WebTaskAlarm> = emptyList(),
        val full: Boolean = false
    )

    fun setFromJson(context: Context, baseUrl: String, raw: String): String {
        val payload = runCatching {
            json.decodeFromString<WebTaskAlarm>(raw)
        }.getOrElse { return "本地闹钟数据无效" }
        return upsert(
            context, baseUrl,
            todoId = payload.id,
            title = payload.title,
            dueDate = payload.dueDate,
            minute = payload.minute,
            children = payload.toChildren(),
            childDue = payload.childDue,
            priority = payload.priority,
            category = payload.category,
            recurrence = payload.recurrence,
            sharedCat = payload.sharedCat
        )
    }

    fun canScheduleExactAlarms(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
        val manager = context.getSystemService(AlarmManager::class.java) ?: return false
        return manager.canScheduleExactAlarms()
    }

    fun exactAlarmSettingsIntent(context: Context): Intent? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null
        return Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
            data = Uri.parse("package:${context.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    fun applicationDetailsSettingsIntent(context: Context): Intent =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.parse("package:${context.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }

    /**
     * 是否可使用全屏 Intent（Android 14+）：闹钟应用凭 USE_EXACT_ALARM 默认获得；
     * 未获得时 setFullScreenIntent 会降级为普通通知（锁屏只剩一行）。低版本无需此授权。
     */
    fun canUseFullScreenIntent(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true
        val manager = context.getSystemService(NotificationManager::class.java) ?: return false
        return manager.canUseFullScreenIntent()
    }

    /** 打开本 App 的「全屏通知」授权页（Android 14+）；打不开则回退应用详情页。 */
    fun openFullScreenIntentSettings(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return false
        val intent = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
            data = Uri.parse("package:${context.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (runCatching { context.startActivity(intent) }.isSuccess) return true
        return runCatching {
            context.startActivity(applicationDetailsSettingsIntent(context))
        }.isSuccess
    }

    fun isIgnoringBatteryOptimizations(context: Context): Boolean {
        val powerManager = context.getSystemService(android.os.PowerManager::class.java) ?: return false
        return powerManager.isIgnoringBatteryOptimizations(context.packageName)
    }

    fun openBatteryOptimizationSettings(context: Context): Boolean {
        val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val opened = runCatching { context.startActivity(intent) }.isSuccess
        if (opened) return true
        return runCatching {
            context.startActivity(applicationDetailsSettingsIntent(context))
        }.isSuccess
    }

    fun openExactAlarmSettings(context: Context): Boolean {
        if (canScheduleExactAlarms(context)) return true
        val intent = exactAlarmSettingsIntent(context) ?: return false
        val opened = runCatching { context.startActivity(intent) }.isSuccess
        if (opened) return true
        return runCatching {
            context.startActivity(applicationDetailsSettingsIntent(context))
        }.isSuccess
    }

    fun notificationsEnabled(context: Context): Boolean =
        NotificationManagerCompat.from(context).areNotificationsEnabled()

    fun openNotificationSettings(context: Context): Boolean {
        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
            putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching { context.startActivity(intent) }.isSuccess
    }

    /**
     * 创建「待办闹钟」系统渠道：用户在系统通知设置里改铃声、关震动即对真实闹钟生效
     * （铃声由 Service 的 MediaPlayer 读取渠道声音循环播放，不用该渠道直接发通知）。
     */
    fun createChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        // 一次性改名迁移：名字不符（旧"待办闹钟"）则删除重建；之后复用渠道、保留用户自定义
        val existing = manager.getNotificationChannel(CHANNEL_ID)
        if (existing != null) {
            if (existing.name?.toString() == CHANNEL_NAME) return
            manager.deleteNotificationChannel(CHANNEL_ID)
        }

        val sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val attributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        val channel = NotificationChannel(
            CHANNEL_ID,
            CHANNEL_NAME,
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "闹钟的铃声与震动在此设置；响铃时循环播放直到停止"
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 800, 600, 800, 600)
            setSound(sound, attributes)
            lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(channel)
    }

    /** 打开系统设置中「待办闹钟」渠道详情（铃声/震动在此设置）。 */
    fun openAlarmChannelSettings(context: Context): Boolean {
        createChannel(context)
        val intent = Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
            putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            putExtra(Settings.EXTRA_CHANNEL_ID, CHANNEL_ID)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching { context.startActivity(intent) }.isSuccess
    }

    fun upsert(
        context: Context,
        baseUrl: String,
        todoId: String,
        title: String,
        dueDate: String,
        minute: Int,
        children: List<TaskAlarmChild> = emptyList(),
        childDue: Boolean = false,
        priority: Int? = null,
        category: String? = null,
        recurrence: String? = null,
        sharedCat: Boolean = false
    ): String {
        if (!canScheduleExactAlarms(context)) return "请先在系统设置中允许精确闹钟"
        if (todoId.isBlank()) return "任务标识无效"
        if (title.isBlank()) return "任务标题不能为空"
        if (minute !in 0..1439) return "闹钟时间无效"
        val triggerAt = triggerAtMillis(dueDate, minute) ?: return "截止日期无效"
        if (triggerAt <= System.currentTimeMillis()) return "提醒时间已过，请重新选择时间"

        val alarm = TaskAlarmStore.upsert(
            context = context,
            baseUrl = baseUrl.trimEnd('/'),
            todoId = todoId,
            title = title.take(120),
            dueDate = dueDate,
            minute = minute,
            children = children,
            childDue = childDue,
            priority = priority,
            category = category,
            recurrence = recurrence,
            sharedCat = sharedCat
        )
        try {
            schedule(context, alarm, triggerAt)
        } catch (e: RuntimeException) {
            TaskAlarmStore.remove(context, alarm.key)
            throw e
        }
        return "ok"
    }

    fun minuteOf(context: Context, baseUrl: String, todoId: String): Int {
        val key = StoredTaskAlarm.taskAlarmKey(baseUrl.trimEnd('/'), todoId)
        return TaskAlarmStore.find(context, key)?.minute ?: -1
    }

    fun cancel(context: Context, baseUrl: String, todoId: String) {
        val key = StoredTaskAlarm.taskAlarmKey(baseUrl.trimEnd('/'), todoId)
        TaskAlarmStore.find(context, key)?.let { cancelStored(context, it) }
    }

    /**
     * 删除所有触发时间已过（或无法解析）的本地闹钟，含贪睡瞬态；
     * 打开闹钟管理、对账前调用，避免列表里残留错过的闹钟。
     */
    fun pruneExpired(context: Context) {
        val now = System.currentTimeMillis()
        TaskAlarmStore.list(context).forEach { a ->
            val t = triggerAtMillis(a.dueDate, a.minute)
            if (t == null || t <= now) {
                // 过期未响（含关机错过、贪睡瞬态过期）：先留痕「已错过」再清理
                TaskAlarmHistory.recordMissed(context, a, t ?: 0L)
                cancelStored(context, a)
            }
        }
    }

    fun listAlarms(context: Context): List<StoredTaskAlarm> {
        // 打开闹钟管理先清掉过期记录（含未真正响起、错过的贪睡），再列出待响项
        pruneExpired(context)
        // 未触发的贪睡记录也显示（副标题标注"贪睡中 HH:MM 再响"），可手动取消
        return TaskAlarmStore.list(context)
            .sortedWith(compareBy({ it.dueDate }, { it.minute }))
    }

    /** 是否贪睡瞬态记录。 */
    fun isSnoozeAlarm(alarm: StoredTaskAlarm): Boolean =
        alarm.todoId.startsWith(SNOOZE_TODO_PREFIX)

    fun deleteAlarm(context: Context, key: String) {
        TaskAlarmStore.find(context, key)?.let { cancelStored(context, it) }
    }

    fun reconcile(context: Context, baseUrl: String, raw: String) {
        // 先清过期记录：兜底本地有但本次 payload 不含（非 full）的错过闹钟
        pruneExpired(context)
        val payload = runCatching {
            json.decodeFromString<WebTaskAlarmSync>(raw)
        }.getOrNull() ?: return
        val normalizedBase = baseUrl.trimEnd('/')
        val byKey = payload.tasks.associateBy {
            StoredTaskAlarm.taskAlarmKey(normalizedBase, it.id)
        }
        val now = System.currentTimeMillis()

        // 贪睡瞬态记录（__snooze__ 前缀）不参与对账，由其自身触发/过期管理
        val storedAlarms = TaskAlarmStore.list(context)
            .filter { it.baseUrl == normalizedBase && !it.todoId.startsWith(SNOOZE_TODO_PREFIX) }

        // ① 服务端带闹钟且未过期的任务 upsert 并注册（含新增、重装/多设备恢复、重复滚动）；
        //    过期的不构建、本地旧记录删除
        payload.tasks.forEach { task ->
            val alarmMinute = task.alarmMinute ?: return@forEach
            if (task.done || task.dueDate.isBlank()) return@forEach
            val triggerAt = triggerAtMillis(task.dueDate, alarmMinute)
            val taskKey = StoredTaskAlarm.taskAlarmKey(normalizedBase, task.id)
            // 已过期（或无法解析时间）：不构建本地闹钟；本地若有旧记录留痕后删除
            if (triggerAt == null || triggerAt <= now) {
                TaskAlarmStore.find(context, taskKey)?.let {
                    TaskAlarmHistory.recordMissed(context, it, triggerAt ?: 0L)
                    cancelStored(context, it)
                }
                return@forEach
            }
            if (!canScheduleExactAlarms(context)) return@forEach
            val stored = TaskAlarmStore.upsert(
                context = context,
                baseUrl = normalizedBase,
                todoId = task.id,
                title = task.title.ifBlank { "待办提醒" }.take(120),
                dueDate = task.dueDate,
                minute = alarmMinute,
                children = task.toChildren(),
                childDue = task.childDue,
                priority = task.priority,
                category = task.category,
                recurrence = task.recurrence,
                sharedCat = task.sharedCat
            )
            schedule(context, stored, triggerAt)
        }

        // ② 本地有、但已不该存在的记录：任务 full 缺席 / done / 无日期 / 闹钟被取消 → 删除
        storedAlarms.forEach { stored ->
            val task = byKey[stored.key]
            val gone = when {
                task == null -> payload.full
                task.done || task.dueDate.isBlank() || task.alarmMinute == null -> true
                else -> false
            }
            if (gone) cancelStored(context, stored)
        }

        // ③ 取消未触发的贪睡：其原任务已完成 / 闹钟被移除（full 缺席同取消）；
        //    避免任务完成后贪睡还响一次、重复任务贪睡与新周期双响
        TaskAlarmStore.list(context)
            .filter { it.baseUrl == normalizedBase && it.todoId.startsWith(SNOOZE_TODO_PREFIX) }
            .forEach { snoozeRec ->
                val origId = snoozeRec.todoId.removePrefix(SNOOZE_TODO_PREFIX)
                val origTask = byKey[StoredTaskAlarm.taskAlarmKey(normalizedBase, origId)]
                val cancel = when {
                    origTask == null -> payload.full
                    origTask.done || origTask.alarmMinute == null -> true
                    else -> false
                }
                if (cancel) cancelStored(context, snoozeRec)
            }
    }

    fun rescheduleAll(context: Context) {
        if (!canScheduleExactAlarms(context)) return
        TaskAlarmStore.list(context).forEach { alarm ->
            val triggerAt = triggerAtMillis(alarm.dueDate, alarm.minute)
            if (triggerAt != null && triggerAt > System.currentTimeMillis()) {
                schedule(context, alarm, triggerAt)
            } else {
                // 过期记录不再保留：留痕「已错过」（关机/更新错过的核心场景），取消系统闹钟并删本地记录
                TaskAlarmHistory.recordMissed(context, alarm, triggerAt ?: 0L)
                cancelStored(context, alarm)
            }
        }
    }

    fun fire(context: Context, key: String) {
        val alarm = TaskAlarmStore.find(context, key) ?: return
        // 在 AlarmManager 广播的豁免窗口内（本函数由 Receiver.onReceive 同步调用）
        // 直接拉起全屏闹钟页：解决锁屏/后台时 Service 稍后启动 Activity 被系统拦截的问题
        AlarmActivity.start(context, alarm)
        // 触发即删本地记录（重复滚动由后端 alarm_minute 复制，不依赖本地迁移）；
        // 删前留痕「已响铃」，贪睡瞬态同样走此路径
        TaskAlarmHistory.recordFired(
            context,
            alarm,
            triggerAtMillis(alarm.dueDate, alarm.minute) ?: 0L
        )
        TaskAlarmStore.remove(context, key)
        val firedAt = System.currentTimeMillis()
        context.getSharedPreferences(META_PREFS, Context.MODE_PRIVATE)
            .edit().putLong(KEY_LAST_FIRE, firedAt).apply()
        // 启动响铃服务；真实闹钟路径由 Receiver 已拉起页面，Service 不再重复启动 Activity
        AlarmRingingService.start(context, alarm, launchActivity = false)
        // 闹钟能响说明设备已唤醒：入队一次持久化静默刷新，让桌面小组件立刻追上今日待办；
        // 否则只能等 30 分钟周期 Worker（Doze 下可能继续延迟）
        runCatching { RefreshWorker.enqueueImmediate(context) }
    }

    /**
     * 贪睡：本次停铃，注册 delayMs 后触发的**本地瞬态闹钟**（不写服务端）。
     * 瞬态记录 todoId 带 __snooze__ 前缀，reconcile 不对账，到点触发后即删；
     * 渲染快照（标题/子任务）沿用原闹钟记录。
     */
    fun snooze(
        context: Context,
        alarm: StoredTaskAlarm,
        originalFireAtMs: Long,
        delayMs: Long
    ) {
        if (!canScheduleExactAlarms(context)) return
        val triggerAt = System.currentTimeMillis() + delayMs
        val zoned = java.time.Instant.ofEpochMilli(triggerAt)
            .atZone(java.time.ZoneId.systemDefault())
        val origTodoId = alarm.todoId.removePrefix(SNOOZE_TODO_PREFIX)
        val stored = TaskAlarmStore.upsert(
            context = context,
            baseUrl = alarm.baseUrl,
            todoId = SNOOZE_TODO_PREFIX + origTodoId,
            title = alarm.title,
            dueDate = zoned.toLocalDate().toString(),
            minute = zoned.hour * 60 + zoned.minute,
            children = alarm.children,
            childDue = alarm.childDue,
            priority = alarm.priority,
            category = alarm.category,
            recurrence = null,
            sharedCat = false
        )
        schedule(context, stored, triggerAt)
    }

    /**
     * 闹钟页「完成」要勾选的任务 id 列表：
     * 各自截止(child_due)只勾本次聚焦的最早到期未完成子任务（与响铃页展示规则一致，所见即所勾）；
     * 传统父任务有未完成子任务时勾全部未完成子任务（父由服务端按自动结算偏好处理，不直接勾父），
     * 无未完成子任务（叶子/子已全完成）时勾任务本身。
     * 贪睡瞬态 id 去 __snooze__ 前缀还原原任务；测试闹钟 id 非数字返回空列表。
     */
    fun completeTargetIds(alarm: StoredTaskAlarm): List<Long> {
        if (alarm.childDue) {
            return listOfNotNull(
                alarm.children
                    .filter { !it.done }
                    .sortedWith(
                        compareBy(
                            { it.dueDate == null },
                            { it.dueDate ?: "" },
                            { it.id }
                        )
                    )
                    .firstOrNull()
                    ?.id
                    ?.toLongOrNull()
            )
        }
        val pendingChildren = alarm.children
            .filter { !it.done }
            .mapNotNull { it.id.toLongOrNull() }
        if (pendingChildren.isNotEmpty()) return pendingChildren
        return listOfNotNull(alarm.todoId.removePrefix(SNOOZE_TODO_PREFIX).toLongOrNull())
    }

    /** 最近一次任务闹钟到点触发的时间戳（毫秒）；从未触发过返回 0。 */
    fun lastFireAtMillis(context: Context): Long =
        context.getSharedPreferences(META_PREFS, Context.MODE_PRIVATE)
            .getLong(KEY_LAST_FIRE, 0L)

    private fun schedule(context: Context, alarm: StoredTaskAlarm, triggerAt: Long) {
        val alarmManager = context.getSystemService(AlarmManager::class.java)
            ?: throw IllegalStateException("系统闹钟服务不可用")
        val operation = Intent(context, TaskAlarmReceiver::class.java).apply {
            action = TaskAlarmReceiver.ACTION_FIRE
            putExtra(EXTRA_KEY, alarm.key)
        }
        val operationIntent = PendingIntent.getBroadcast(
            context,
            alarm.requestCode,
            operation,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val info = AlarmManager.AlarmClockInfo(triggerAt, showIntent(context, alarm))
        alarmManager.setAlarmClock(info, operationIntent)
    }

    private fun cancelStored(context: Context, alarm: StoredTaskAlarm) {
        cancelPending(context, alarm)
        TaskAlarmStore.remove(context, alarm.key)
    }

    private fun cancelPending(context: Context, alarm: StoredTaskAlarm) {
        val alarmManager = context.getSystemService(AlarmManager::class.java)
        val operation = Intent(context, TaskAlarmReceiver::class.java).apply {
            action = TaskAlarmReceiver.ACTION_FIRE
            putExtra(EXTRA_KEY, alarm.key)
        }
        PendingIntent.getBroadcast(
            context,
            alarm.requestCode,
            operation,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )?.let { pending ->
            alarmManager?.cancel(pending)
            pending.cancel()
        }
        NotificationManagerCompat.from(context).cancel(alarm.requestCode)
    }

    private fun showIntent(context: Context, alarm: StoredTaskAlarm): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(Keys.Url.name, alarm.baseUrl + "/todo?edit=" + Uri.encode(alarm.todoId))
        }
        return PendingIntent.getActivity(
            context,
            alarm.requestCode + FULL_SCREEN_REQUEST,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun triggerAtMillis(dueDate: String, minute: Int): Long? {
        return runCatching {
            val date = LocalDate.parse(dueDate)
            val time = LocalTime.of(minute / 60, minute % 60)
            date.atTime(time)
                .atZone(ZoneId.systemDefault())
                .toInstant()
                .toEpochMilli()
        }.getOrNull()
    }
}