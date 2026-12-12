import Foundation

/// 待办小组件数据仓储：拉取、缓存、失败回退。
/// 退避/致命错误口径对齐 Android `WidgetRepo`：3 次尝试、2s/4s 退避、401/403/404 立即放弃。
/// 纯 Foundation 逻辑、不依赖 WidgetKit，故可进 XCTest。
final class TodoWidgetLoader {
    private let api: APIClienting
    private let store: SharedStoring
    private let maxAttempts: Int
    private let retryDelays: [TimeInterval]
    private let encoder = JSONCoders.apiEncoder
    private let decoder = JSONCoders.apiDecoder

    init(api: APIClienting, store: SharedStoring,
         maxAttempts: Int = 3, retryDelays: [TimeInterval] = [2, 4]) {
        self.api = api
        self.store = store
        self.maxAttempts = maxAttempts
        self.retryDelays = retryDelays
    }

    /// 拉取并产出渲染帧；任何失败都不抛，返回带缓存/错误文案的帧。
    func load(config: TodoWidgetConfig) async -> TodoWidgetFrame {
        guard config.ready else {
            return TodoWidgetFrame(
                ready: false,
                data: cached(config: config),
                failed: false,
                failedMessage: "",
                updated: updatedDate(config: config),
                config: config
            )
        }

        var lastMessage = ""
        for attempt in 1...maxAttempts {
            do {
                let response = try await api.fetchTodoWidget(
                    baseURL: AppConfig.getBaseURL(store: store),
                    sid: config.sid,
                    token: config.token,
                    scope: config.scope
                )
                if response.success {
                    persist(response: response, config: config)
                    return TodoWidgetFrame(
                        ready: true,
                        data: response,
                        failed: false,
                        failedMessage: "",
                        updated: Date(),
                        config: config
                    )
                }
                lastMessage = "后端返回 success=false"
            } catch let error as APIError {
                // 统一前置 HTTP 状态码：WidgetErrorText.friendly 靠 "HTTP <code>" 识别 401/403/404，
                // 而 errorDescription 在后端 message 非空时只返回消息、丢状态码，会使登录失效提示退化成兜底文案
                if case let .http(status, message, _, _) = error {
                    let detail = message ?? error.errorDescription ?? "连接失败"
                    lastMessage = "HTTP \(status) \(detail)"
                } else {
                    lastMessage = error.errorDescription ?? "连接失败"
                }
                if Self.isFatal(error: error) {
                    break
                }
            } catch let error as URLError {
                // localizedDescription 跟随系统语言（中文模拟器为「未能完成操作…」），
                // 无法靠关键词稳定归类；用 errorCode 构造稳定标识交 WidgetErrorText 映射
                lastMessage = "URLError \(error.errorCode)"
            } catch {
                lastMessage = (error as NSError).localizedDescription
            }

            if attempt < maxAttempts {
                let delayIndex = min(attempt - 1, retryDelays.count - 1)
                try? await Task.sleep(nanoseconds: UInt64(retryDelays[delayIndex] * 1_000_000_000))
            }
        }

        markFailed(message: lastMessage, config: config)
        return TodoWidgetFrame(
            ready: true,
            data: cached(config: config),
            failed: true,
            failedMessage: WidgetErrorText.friendly(lastMessage),
            updated: updatedDate(config: config),
            config: config
        )
    }

    /// 读最近一次缓存
    func cached(config: TodoWidgetConfig) -> TodoWidgetResponse? {
        guard let data = store.data(WidgetCacheKey.todoCache(identifier: config.cacheIdentifier)) else {
            return nil
        }
        return try? decoder.decode(TodoWidgetResponse.self, from: data)
    }

    // MARK: - 私有

    private func persist(response: TodoWidgetResponse, config: TodoWidgetConfig) {
        let identifier = config.cacheIdentifier
        if let data = try? encoder.encode(response) {
            store.set(data, for: WidgetCacheKey.todoCache(identifier: identifier))
        }
        store.set(Date().timeIntervalSince1970, for: WidgetCacheKey.todoUpdated(identifier: identifier))
        store.set(false, for: WidgetCacheKey.todoFailed(identifier: identifier))
        store.remove(WidgetCacheKey.todoFailedMsg(identifier: identifier))
    }

    private func markFailed(message: String, config: TodoWidgetConfig) {
        let identifier = config.cacheIdentifier
        store.set(true, for: WidgetCacheKey.todoFailed(identifier: identifier))
        store.set(message, for: WidgetCacheKey.todoFailedMsg(identifier: identifier))
    }

    private func updatedDate(config: TodoWidgetConfig) -> Date? {
        let interval = store.double(WidgetCacheKey.todoUpdated(identifier: config.cacheIdentifier))
        return interval > 0 ? Date(timeIntervalSince1970: interval) : nil
    }

    private static func isFatal(error: APIError) -> Bool {
        guard case let .http(status, _, _, _) = error else { return false }
        return status == 401 || status == 403 || status == 404
    }
}
