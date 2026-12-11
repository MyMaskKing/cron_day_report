import Foundation

/// 拦截自动重定向：关闭系统行为，把 3xx 当普通响应交回调用方手动跟随。
/// 独立类避免 URLSession 与 client 之间形成强引用环（session 强持有 delegate）。
final class RedirectBlocker: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        // 传 nil：拒绝自动跳转，3xx 响应原样交付，由 URLSessionAPIClient 手动重建请求
        completionHandler(nil)
    }
}

/// URLSession 实现。固定口径照 Android `ApiClient`：
/// 15s 三超时、UA `TodoWidgetApp (iOS)`、3xx 手动跟随最多 3 跳且保持 method/body。
final class URLSessionAPIClient: APIClienting {
    private static let userAgent = "TodoWidgetApp (iOS)"
    private static let timeout: TimeInterval = 15
    private static let maxRedirects = 3
    private static let todoLimit = 20

    private let session: URLSession
    private let decoder = JSONCoders.apiDecoder

    init(configuration: URLSessionConfiguration? = nil) {
        let config = configuration ?? Self.defaultConfiguration()
        self.session = URLSession(configuration: config, delegate: RedirectBlocker(), delegateQueue: nil)
    }

    private static func defaultConfiguration() -> URLSessionConfiguration {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = timeout
        config.timeoutIntervalForResource = timeout
        config.httpAdditionalHeaders = ["User-Agent": userAgent]
        return config
    }

    // MARK: - APIClienting

    func fetchTodoWidget(baseURL: URL, sid: String, token: String, scope: TodoScope) async throws -> TodoWidgetResponse {
        let path: String
        if sid.isNotEmpty {
            path = "/api/todo-widget?scope=\(scope.rawValue)&limit=\(Self.todoLimit)"
        } else {
            path = "/api/public/todo-widget/\(Self.encoded(token))?scope=\(scope.rawValue)&limit=\(Self.todoLimit)"
        }
        let data = try await dataFor(path: path, baseURL: baseURL, sid: sid, method: "GET")
        return try decoder.decode(TodoWidgetResponse.self, from: data)
    }

    func fetchModuleWidget(_ module: WidgetModule, baseURL: URL, sid: String, token: String) async throws -> Data {
        let path = sid.isNotEmpty ? module.authPath : module.publicPath + Self.encoded(token)
        return try await dataFor(path: path, baseURL: baseURL, sid: sid, method: "GET")
    }

    func markDone(baseURL: URL, sid: String, token: String, todoID: Int64) async throws -> DoneResponse {
        let path = sid.isNotEmpty
            ? "/api/todo/\(todoID)/done"
            : "/api/public/todo-all/\(Self.encoded(token))/\(todoID)/done"
        let data = try await dataFor(path: path, baseURL: baseURL, sid: sid, method: "PUT", jsonBody: #"{"done":true}"#)
        return try decoder.decode(DoneResponse.self, from: data)
    }

    func reminderAction(baseURL: URL, sid: String, token: String, action: ReminderAction) async throws -> ReminderActionResponse {
        let path = sid.isNotEmpty
            ? "/api/todo/reminder/\(action.rawValue)"
            : "/api/public/todo-all/\(Self.encoded(token))/reminder/\(action.rawValue)"
        let data = try await dataFor(path: path, baseURL: baseURL, sid: sid, method: "PUT", jsonBody: "{}")
        return try decoder.decode(ReminderActionResponse.self, from: data)
    }

    func fetchAccountInfo(baseURL: URL, sid: String) async -> AccountInfo? {
        guard sid.isNotEmpty else { return nil }
        do {
            let data = try await dataFor(path: "/api/auth/me", baseURL: baseURL, sid: sid, method: "GET")
            let payload = try decoder.decode(AccountInfoEnvelope.self, from: data)
            let user = payload.user
            let role = (user.role == "admin" || user.role == "user") ? user.role : "user"
            let name = user.nickname.trimmingCharacters(in: .whitespaces)
            let display = name.isEmpty ? user.username.trimmingCharacters(in: .whitespaces) : name
            return AccountInfo(name: display, role: role)
        } catch {
            return nil
        }
    }

    func fetchDefaultHome(baseURL: URL, sid: String) async -> String? {
        guard sid.isNotEmpty else { return nil }
        do {
            let data = try await dataFor(path: "/api/auth/profile", baseURL: baseURL, sid: sid, method: "GET")
            let payload = try decoder.decode(DefaultHomeEnvelope.self, from: data)
            let home = payload.profile.defaultHome
            return (home == "todo" || home == "dashboard") ? home : nil
        } catch {
            return nil
        }
    }

    // MARK: - 内部

    /// 统一请求执行：鉴权头、手动重定向、非 2xx 错误映射。
    private func dataFor(path: String, baseURL: URL, sid: String, method: String, jsonBody: String? = nil) async throws -> Data {
        let base = AppConfig.normalize(baseURL.absoluteString)
        guard let url = URL(string: base.absoluteString + path) else {
            throw APIError.invalidRedirect
        }

        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = Self.timeout
        request.setValue(Self.userAgent, forHTTPHeaderField: "User-Agent")
        if sid.isNotEmpty {
            request.setValue("sid=\(sid)", forHTTPHeaderField: "Cookie")
        }
        if let jsonBody {
            request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
            request.httpBody = Data(jsonBody.utf8)
        }

        let (data, response) = try await execute(request)
        guard (200..<300).contains(response.statusCode) else {
            let message = try? decoder.decode(ErrorResponse.self, from: data).message
            throw APIError.http(status: response.statusCode, message: message, method: method, url: url)
        }
        return data
    }

    /// 手动跟随 3xx：保持原 method/body/headers，最多 `maxRedirects` 跳。
    /// 系统自动跳转已由 RedirectBlocker 关闭（防止 301/302 把 PUT 降级为 GET）。
    private func execute(_ initialRequest: URLRequest) async throws -> (Data, HTTPURLResponse) {
        var request = initialRequest
        var hops = 0
        while true {
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                throw APIError.nonHTTP
            }
            if [301, 302, 307, 308].contains(http.statusCode) {
                guard hops < Self.maxRedirects else { throw APIError.tooManyRedirects }
                guard let location = http.value(forHTTPHeaderField: "Location"),
                      let resolved = URL(string: location, relativeTo: http.url ?? request.url)?.absoluteURL else {
                    throw APIError.invalidRedirect
                }
                // 复制原请求仅替换 URL，method/body/headers 原样保留
                var redirected = request
                redirected.url = resolved
                request = redirected
                hops += 1
                continue
            }
            return (data, http)
        }
    }

    private static func encoded(_ token: String) -> String {
        token.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? token
    }

    // MARK: - 仅用于解析 /api/auth/me 与 /api/auth/profile 的最小信封

    private struct AccountInfoEnvelope: Decodable {
        let user: UserBody
        struct UserBody: Decodable {
            let role: String
            let nickname: String
            let username: String
        }
    }

    private struct DefaultHomeEnvelope: Decodable {
        let profile: ProfileBody
        struct ProfileBody: Decodable {
            let defaultHome: String
        }
    }
}

private extension String {
    /// 空串判断本地化，避免到处写 `!sid.isEmpty`
    var isNotEmpty: Bool { !isEmpty }
}
