import Foundation

/// 当前登录账号信息，对齐 Android `ApiClient.fetchAccountInfo` 的 (name, role)。
struct AccountInfo {
    /// 展示名：nickname 非空用 nickname，否则 username
    let name: String
    /// 仅接受 admin/user，其余兜底 user
    let role: String
}

/// 服务端 API 客户端协议。优先用 App 登录会话 Cookie（sid）调登录态接口；
/// 未登录时回退免密 report_token 接口。对齐 Android `ApiClient` 方法面。
protocol APIClienting {
    /// 待办小组件分组数据（固定 limit=20，对齐 Android）
    func fetchTodoWidget(baseURL: URL, sid: String, token: String, scope: TodoScope) async throws -> TodoWidgetResponse
    /// 三模块小组件：返回原始 JSON Data，由各模块自行解码（对齐 Android fetchWidgetRaw）
    func fetchModuleWidget(_ module: WidgetModule, baseURL: URL, sid: String, token: String) async throws -> Data
    /// 勾选完成；已完成的重复任务由后端自动滚动
    func markDone(baseURL: URL, sid: String, token: String, todoID: Int64) async throws -> DoneResponse
    /// 每日提醒通知内快捷动作
    func reminderAction(baseURL: URL, sid: String, token: String, action: ReminderAction) async throws -> ReminderActionResponse
    /// 当前会话账号信息，失败返回 nil（调用方按 user 兜底）
    func fetchAccountInfo(baseURL: URL, sid: String) async -> AccountInfo?
    /// 默认首页偏好（todo|dashboard），失败/非法返回 nil
    func fetchDefaultHome(baseURL: URL, sid: String) async -> String?
}
