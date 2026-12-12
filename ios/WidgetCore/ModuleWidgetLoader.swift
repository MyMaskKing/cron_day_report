import Foundation

/// 三模块小组件运行时配置（Intent 投影 + 共享存储 sid）。
struct ModuleWidgetConfig {
    let module: WidgetModule
    let sid: String
    let token: String
    let opacity: Int
    let fontScale: Int
    let widgetTheme: String
    /// 体重当前选中成员 id，-1=未选择（视图回退首个成员）
    let selectedMember: Int64

    var ready: Bool { !sid.isEmpty || !token.isEmpty }

    var cacheIdentifier: String {
        sid.isEmpty ? "tok_\(token)" : "auth"
    }

    /// 占位/预览用全默认构造
    init(module: WidgetModule) {
        self.module = module
        self.sid = ""
        self.token = ""
        self.opacity = 100
        self.fontScale = 1
        self.widgetTheme = "light"
        self.selectedMember = -1
    }

    init(module: WidgetModule, sid: String, token: String, opacity: Int,
         fontScale: Int, widgetTheme: String, selectedMember: Int64) {
        self.module = module
        self.sid = sid
        self.token = token
        self.opacity = opacity
        self.fontScale = fontScale
        self.widgetTheme = widgetTheme
        self.selectedMember = selectedMember
    }
}

/// 模块渲染帧：缓存原始 JSON，由各模块视图自行解码（对齐 Android ModuleFrame.cache 字符串）。
struct ModuleWidgetFrame {
    let module: WidgetModule
    let ready: Bool
    let cache: Data?
    let failed: Bool
    let failedMessage: String
    let updated: Date?
    let config: ModuleWidgetConfig
}

/// 三模块统一仓储：退避/致命错误口径与 TodoWidgetLoader 一致。
final class ModuleWidgetLoader {
    private let api: APIClienting
    private let store: SharedStoring
    private let maxAttempts: Int
    private let retryDelays: [TimeInterval]

    init(api: APIClienting, store: SharedStoring,
         maxAttempts: Int = 3, retryDelays: [TimeInterval] = [2, 4]) {
        self.api = api
        self.store = store
        self.maxAttempts = maxAttempts
        self.retryDelays = retryDelays
    }

    func load(module: WidgetModule, config: ModuleWidgetConfig) async -> ModuleWidgetFrame {
        guard config.ready else {
            return ModuleWidgetFrame(
                module: module, ready: false, cache: cached(module: module, config: config),
                failed: false, failedMessage: "", updated: updatedDate(module: module, config: config), config: config
            )
        }

        var lastMessage = ""
        for attempt in 1...maxAttempts {
            do {
                let data = try await api.fetchModuleWidget(
                    module,
                    baseURL: AppConfig.getBaseURL(store: store),
                    sid: config.sid,
                    token: config.token
                )
                persist(module: module, config: config, data: data)
                return ModuleWidgetFrame(
                    module: module, ready: true, cache: data, failed: false,
                    failedMessage: "", updated: Date(), config: config
                )
            } catch let error as APIError {
                lastMessage = error.errorDescription ?? "连接失败"
                if Self.isFatal(error: error) { break }
            } catch let error as URLError {
                // 同 TodoWidgetLoader：本地化描述不可靠，用 errorCode 稳定标识网络错误
                lastMessage = "URLError \(error.errorCode)"
            } catch {
                lastMessage = (error as NSError).localizedDescription
            }
            if attempt < maxAttempts {
                let delayIndex = min(attempt - 1, retryDelays.count - 1)
                try? await Task.sleep(nanoseconds: UInt64(retryDelays[delayIndex] * 1_000_000_000))
            }
        }

        markFailed(module: module, config: config, message: lastMessage)
        return ModuleWidgetFrame(
            module: module, ready: true,
            cache: cached(module: module, config: config),
            failed: true,
            failedMessage: WidgetErrorText.friendly(lastMessage),
            updated: updatedDate(module: module, config: config),
            config: config
        )
    }

    func cached(module: WidgetModule, config: ModuleWidgetConfig) -> Data? {
        store.data(WidgetCacheKey.moduleCache(module: module, identifier: config.cacheIdentifier))
    }

    // MARK: - 私有

    private func persist(module: WidgetModule, config: ModuleWidgetConfig, data: Data) {
        let id = config.cacheIdentifier
        store.set(data, for: WidgetCacheKey.moduleCache(module: module, identifier: id))
        store.set(Date().timeIntervalSince1970,
                  for: WidgetCacheKey.moduleUpdated(module: module, identifier: id))
        store.set(false, for: WidgetCacheKey.moduleFailed(module: module, identifier: id))
        store.remove(WidgetCacheKey.moduleFailedMsg(module: module, identifier: id))
    }

    private func markFailed(module: WidgetModule, config: ModuleWidgetConfig, message: String) {
        let id = config.cacheIdentifier
        store.set(true, for: WidgetCacheKey.moduleFailed(module: module, identifier: id))
        store.set(message, for: WidgetCacheKey.moduleFailedMsg(module: module, identifier: id))
    }

    private func updatedDate(module: WidgetModule, config: ModuleWidgetConfig) -> Date? {
        let interval = store.double(WidgetCacheKey.moduleUpdated(module: module, identifier: config.cacheIdentifier))
        return interval > 0 ? Date(timeIntervalSince1970: interval) : nil
    }

    private static func isFatal(error: APIError) -> Bool {
        guard case let .http(status, _, _, _) = error else { return false }
        return status == 401 || status == 403 || status == 404
    }
}
