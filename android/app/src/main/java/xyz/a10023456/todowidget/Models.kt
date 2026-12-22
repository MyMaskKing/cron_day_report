package xyz.a10023456.todowidget

import kotlinx.serialization.Serializable

/** 小组件数据：后端 /api/public/todo-widget/:token 的响应 */
@Serializable
data class WidgetResponse(
    val success: Boolean = false,
    val owner_name: String? = null,
    val today: String? = null,
    val stats: WidgetStats = WidgetStats(),
    val groups: List<WidgetGroup> = emptyList(),
    /** 明日到期分组（晚档提醒明细，独立于小组件 scope；旧后端不下发时为空列表） */
    val tomorrow_groups: List<WidgetGroup> = emptyList()
)

@Serializable
data class WidgetStats(
    val total: Int = 0,
    val done: Int = 0,
    val pending: Int = 0,
    val overdue: Int = 0,
    val memo: Int = 0,
    /** 今日到期的未完成叶子任务数（标题栏 📅 统计；旧后端不下发时为 0） */
    val today: Int = 0,
    /** 明日到期的未完成叶子任务数（晚间本地提醒用；旧后端不下发时为 0） */
    val tomorrow: Int = 0
)

@Serializable
data class WidgetGroup(
    val id: Long,
    val title: String,
    val due_label: String = "",
    val overdue: Boolean = false,
    val recurring: Boolean = false,
    val collapsible: Boolean = false,
    /** 共享分类任务（shared_cat_id 非空）：标题前显示人群图标；旧后端不下发时为 false。 */
    val shared: Boolean = false,
    /** 投影祖先壳（别人个人树的主任务）：只读，标题加 🔒、不显示添子＋ */
    val ghost: Boolean = false,
    /** 直接父是否勾选“各自截止”：决定快速添加子任务时能否填写/识别日期；旧后端缺省为 false。 */
    val child_due: Boolean = false,
    /** 主任务自身绑定日期的徽章；自身未绑定时为空串（区别于 due_label 的聚合/继承口径）。 */
    val own_due_label: String = "",
    val children: List<WidgetItem> = emptyList()
)

@Serializable
data class WidgetItem(
    val id: Long,
    val title: String,
    /** 祖先标题链（不含顶层分组、不含自身）；直接子节点为空，用于标题上方显示面包屑。 */
    val path: List<String> = emptyList(),
    /** 有效截止日期标签（新模式子任务为自身日期；旧后端不下发时为空串，旧版 App 忽略不崩）。 */
    val due_label: String = "",
    /** 自身绑定日期的徽章；日期继承自祖先时为空串，通知靠它避免日期重复展示。 */
    val own_due_label: String = "",
    /** 是否逾期（未完成且过期），控制日期徽章颜色。 */
    val overdue: Boolean = false,
    /** 共享分类叶子（判叶子自身 shared_cat_id，深层挂载也带）：标题前显示人群图标；旧后端不下发时为 false。 */
    val shared: Boolean = false
)

/** PUT /api/public/todo-all/:token/:id/done 响应 */
@Serializable
data class DoneResponse(
    val success: Boolean = false,
    val message: String? = null,
    val cloned: Boolean = false,
    val next_id: Long? = null,
    val next_due: String? = null
)

/** Reminder quick-action response. */
@Serializable
data class ReminderActionResponse(
    val success: Boolean = false,
    val message: String? = null,
    val count: Int = 0
)

/** 通用错误体（后端失败时返回 {success:false, message}） */
@Serializable
data class ErrorResponse(
    val success: Boolean = false,
    val message: String? = null
)
