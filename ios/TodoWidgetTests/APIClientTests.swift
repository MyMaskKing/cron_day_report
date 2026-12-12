import XCTest
@testable import TodoWidget

/// 可脚本化的 URLProtocol：拦截请求、返回预置响应并记录全部请求供断言。
final class MockURLProtocol: URLProtocol {
    private static let lock = NSLock()
    private static var handler: ((URLRequest) throws -> (HTTPURLResponse, Data?))?
    private static var recorded: [URLRequest] = []

    static func setHandler(_ handler: @escaping (URLRequest) throws -> (HTTPURLResponse, Data?)) {
        lock.lock(); defer { lock.unlock() }
        Self.handler = handler
    }

    static func snapshot() -> [URLRequest] {
        lock.lock(); defer { lock.unlock() }
        return recorded
    }

    static func reset() {
        lock.lock(); defer { lock.unlock() }
        handler = nil
        recorded.removeAll()
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        Self.lock.lock()
        let handler = Self.handler
        Self.recorded.append(request)
        Self.lock.unlock()

        do {
            let (response, data) = try handler!(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            if let data {
                client?.urlProtocol(self, didLoad: data)
            }
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

final class APIClientTests: XCTestCase {
    private var client: URLSessionAPIClient!
    private let baseURL = URL(string: "http://example.test")!

    override func setUp() {
        super.setUp()
        MockURLProtocol.reset()
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        config.timeoutIntervalForRequest = 15
        client = URLSessionAPIClient(configuration: config)
    }

    private func respond(status: Int, headers: [String: String] = [:], body: Data?) -> (HTTPURLResponse, Data?) {
        let response = HTTPURLResponse(
            url: baseURL,
            statusCode: status,
            httpVersion: "HTTP/1.1",
            headerFields: headers
        )!
        return (response, body)
    }

    /// URLSession 把请求交给 URLProtocol 前会将 httpBody 转存为 httpBodyStream，
    /// 拦截侧读到的 httpBody 为 nil，需兼容两种形态取回请求体。
    private func httpBody(of request: URLRequest) -> Data? {
        if let body = request.httpBody { return body }
        guard let stream = request.httpBodyStream else { return nil }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 1024)
        while stream.hasBytesAvailable {
            let count = stream.read(&buffer, maxLength: buffer.count)
            if count <= 0 { break }
            data.append(buffer, count: count)
        }
        return data
    }

    private let todoBody = Data(#"{"success":true,"groups":[],"stats":{}}"#.utf8)
    private let doneBody = Data(#"{"success":true,"message":"已完成"}"#.utf8)

    // MARK: - 双口径路径与鉴权头

    func testFetchTodoWidgetWithSidUsesAuthPathAndCookie() async throws {
        MockURLProtocol.setHandler { [unowned self] request in
            self.respond(status: 200, body: self.todoBody)
        }
        let result = try await client.fetchTodoWidget(baseURL: baseURL, sid: "session123", token: "", scope: .cur)
        XCTAssertTrue(result.success)

        let request = MockURLProtocol.snapshot().first!
        XCTAssertEqual(request.url?.path, "/api/todo-widget")
        XCTAssertEqual(request.url?.query, "scope=cur&limit=20")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Cookie"), "sid=session123")
    }

    func testFetchTodoWidgetWithoutSidUsesPublicTokenPath() async throws {
        MockURLProtocol.setHandler { [unowned self] request in
            self.respond(status: 200, body: self.todoBody)
        }
        _ = try await client.fetchTodoWidget(baseURL: baseURL, sid: "", token: "tok999", scope: .all)

        let request = MockURLProtocol.snapshot().first!
        XCTAssertEqual(request.url?.path, "/api/public/todo-widget/tok999")
        XCTAssertEqual(request.url?.query, "scope=all&limit=20")
        XCTAssertNil(request.value(forHTTPHeaderField: "Cookie"))
    }

    // MARK: - 重定向不得把 PUT 降级为 GET

    func testRedirect301PreservesPutMethodAndBody() async throws {
        MockURLProtocol.setHandler { request in
            if request.url?.scheme == "http" {
                // 模拟 Cloudflare http→https 301
                let https = request.url!.absoluteString.replacingOccurrences(of: "http://", with: "https://")
                return (HTTPURLResponse(
                    url: request.url!,
                    statusCode: 301,
                    httpVersion: "HTTP/1.1",
                    headerFields: ["Location": https]
                )!, nil)
            }
            return (HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: nil)!, self.doneBody)
        }

        let result = try await client.markDone(baseURL: baseURL, sid: "s", token: "", todoID: 42)
        XCTAssertTrue(result.success)

        let requests = MockURLProtocol.snapshot()
        XCTAssertEqual(requests.count, 2)
        XCTAssertEqual(requests[0].url?.scheme, "http")
        XCTAssertEqual(requests[1].url?.scheme, "https")
        // 关键断言：第二跳仍是 PUT 且 body 未丢
        XCTAssertEqual(requests[1].httpMethod, "PUT")
        XCTAssertEqual(httpBody(of: requests[1]), Data(#"{"done":true}"#.utf8))
        XCTAssertEqual(requests[1].value(forHTTPHeaderField: "Content-Type"), "application/json; charset=utf-8")
    }

    func testTooManyRedirectsThrows() async {
        MockURLProtocol.setHandler { request in
            (HTTPURLResponse(
                url: request.url!,
                statusCode: 302,
                httpVersion: "HTTP/1.1",
                headerFields: ["Location": request.url!.absoluteString]
            )!, nil)
        }
        do {
            _ = try await client.markDone(baseURL: baseURL, sid: "s", token: "", todoID: 1)
            XCTFail("应抛出重定向超限")
        } catch let error as APIError {
            if case .tooManyRedirects = error { /* 预期 */ } else {
                XCTFail("错误类型不符：\(error)")
            }
        } catch {
            XCTFail("错误类型不符：\(error)")
        }
        // 初始 + 3 跳 = 4 次请求
        XCTAssertEqual(MockURLProtocol.snapshot().count, 4)
    }

    // MARK: - 错误透传

    func testNon2xxThrowsServerMessage() async {
        let errorBody = Data(#"{"success":false,"message":"登录状态已失效，请重新登录"}"#.utf8)
        MockURLProtocol.setHandler { [unowned self] request in
            self.respond(status: 401, body: errorBody)
        }
        do {
            _ = try await client.fetchTodoWidget(baseURL: baseURL, sid: "bad", token: "", scope: .cur)
            XCTFail("应抛错")
        } catch let error as APIError {
            guard case let .http(status, message, method, _) = error else {
                return XCTFail("错误类型不符：\(error)")
            }
            XCTAssertEqual(status, 401)
            XCTAssertEqual(message, "登录状态已失效，请重新登录")
            XCTAssertEqual(method, "GET")
        } catch {
            XCTFail("错误类型不符：\(error)")
        }
    }

    // MARK: - UA 与超时

    func testUserAgentAndTimeoutConfigured() async throws {
        MockURLProtocol.setHandler { [unowned self] request in
            self.respond(status: 200, body: self.todoBody)
        }
        _ = try await client.fetchTodoWidget(baseURL: baseURL, sid: "s", token: "", scope: .cur)
        let request = MockURLProtocol.snapshot().first!
        XCTAssertEqual(request.value(forHTTPHeaderField: "User-Agent"), "TodoWidgetApp (iOS)")
        XCTAssertEqual(request.timeoutInterval, 15)
    }

    // MARK: - 提醒动作

    func testReminderActionPathAndBody() async throws {
        let body = Data(#"{"success":true,"count":2}"#.utf8)
        MockURLProtocol.setHandler { [unowned self] request in
            self.respond(status: 200, body: body)
        }
        let result = try await client.reminderAction(baseURL: baseURL, sid: "s", token: "", action: .tomorrow)
        XCTAssertEqual(result.count, 2)

        let request = MockURLProtocol.snapshot().first!
        XCTAssertEqual(request.url?.path, "/api/todo/reminder/tomorrow")
        XCTAssertEqual(request.httpMethod, "PUT")
        XCTAssertEqual(httpBody(of: request), Data("{}".utf8))
    }

    func testModuleWidgetUsesAuthAndPublicPaths() async throws {
        MockURLProtocol.setHandler { [unowned self] request in
            self.respond(status: 200, body: Data("{}".utf8))
        }
        _ = try await client.fetchModuleWidget(.fund, baseURL: baseURL, sid: "s", token: "")
        XCTAssertEqual(MockURLProtocol.snapshot()[0].url?.path, "/api/fund-widget")

        MockURLProtocol.reset()
        MockURLProtocol.setHandler { [unowned self] request in
            self.respond(status: 200, body: Data("{}".utf8))
        }
        _ = try await client.fetchModuleWidget(.asset, baseURL: baseURL, sid: "", token: "tk")
        XCTAssertEqual(MockURLProtocol.snapshot()[0].url?.path, "/api/public/asset-widget/tk")
    }
}
