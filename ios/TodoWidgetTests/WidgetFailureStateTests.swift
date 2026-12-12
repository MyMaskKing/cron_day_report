import XCTest
@testable import TodoWidget

/// 可脚本化的假网络客户端：仅待办取数可配置，其余方法给安全默认值。
final class FakeAPIClient: APIClienting {
    var todoResult: Result<TodoWidgetResponse, Error> = .success(TodoWidgetResponse())
    private(set) var todoCallCount = 0

    func fetchTodoWidget(baseURL: URL, sid: String, token: String, scope: TodoScope) async throws -> TodoWidgetResponse {
        todoCallCount += 1
        switch todoResult {
        case let .success(response): return response
        case let .failure(error): throw error
        }
    }

    func fetchModuleWidget(_ module: WidgetModule, baseURL: URL, sid: String, token: String) async throws -> Data {
        Data("{}".utf8)
    }

    func markDone(baseURL: URL, sid: String, token: String, todoID: Int64) async throws -> DoneResponse {
        DoneResponse()
    }

    func reminderAction(baseURL: URL, sid: String, token: String, action: ReminderAction) async throws -> ReminderActionResponse {
        ReminderActionResponse()
    }

    func fetchAccountInfo(baseURL: URL, sid: String) async -> AccountInfo? { nil }
    func fetchDefaultHome(baseURL: URL, sid: String) async -> String? { nil }
}

final class WidgetFailureStateTests: XCTestCase {
    private var store: SharedStore!
    private var client: FakeAPIClient!
    private var loader: TodoWidgetLoader!
    private let baseURL = URL(string: "https://example.test")!
    private var suiteName: String!

    override func setUp() {
        super.setUp()
        suiteName = "test.widget.\(UUID().uuidString)"
        store = SharedStore(groupStore: UserDefaults(suiteName: suiteName), fallback: .standard)
        client = FakeAPIClient()
        // 测试用极短退避，不等待真实 2s/4s
        loader = TodoWidgetLoader(api: client, store: store, maxAttempts: 3, retryDelays: [0.01, 0.01])
        AppConfig.setBaseURL(store: store, url: baseURL)
    }

    override func tearDown() {
        UserDefaults(suiteName: suiteName)?.removePersistentDomain(forName: suiteName)
        super.tearDown()
    }

    private func makeConfig(sid: String = "", token: String = "tok") -> TodoWidgetConfig {
        TodoWidgetConfig(sid: sid, token: token)
    }

    private func seedCachedResponse(config: TodoWidgetConfig) {
        let cached = TodoWidgetResponse(
            success: true, ownerName: "旧缓存", today: nil,
            stats: WidgetStats(), groups: [WidgetGroup(id: 9, title: "缓存任务")], tomorrowGroups: []
        )
        if let data = try? JSONCoders.apiEncoder.encode(cached) {
            store.set(data, for: WidgetCacheKey.todoCache(identifier: config.cacheIdentifier))
        }
    }

    // MARK: - 失败态

    func testFatal401DoesNotRetryAndReturnsCacheWithFriendlyText() async {
        seedCachedResponse(config: makeConfig())
        client.todoResult = .failure(APIError.http(
            status: 401, message: "unauthorized", method: "GET", url: baseURL
        ))

        let frame = await loader.load(config: makeConfig())

        XCTAssertEqual(client.todoCallCount, 1, "401 属配置类错误，立即放弃不重试")
        XCTAssertTrue(frame.failed)
        XCTAssertEqual(frame.failedMessage, "登录失效，请打开 App 重新登录")
        XCTAssertEqual(frame.data?.ownerName, "旧缓存", "失败时仍返回上次缓存")
        XCTAssertEqual(frame.data?.groups.first?.id, 9)
    }

    func testTransientNetworkErrorRetriesThreeTimes() async {
        client.todoResult = .failure(URLError(.timedOut))
        let frame = await loader.load(config: makeConfig())

        // 临时探针：取 URLError.timedOut 在 CI 模拟器上的真实描述与映射后文案
        print("PROBE_TIMEOUT_NSERROR_DESC=\((URLError(.timedOut) as NSError).localizedDescription)")
        print("PROBE_TIMEOUT_FRAME_MSG=\(frame.failedMessage)")
        XCTAssertEqual(client.todoCallCount, 3)
        XCTAssertTrue(frame.failed)
        XCTAssertTrue(frame.failedMessage.contains("网络连不上"), "实际失败文案：\(frame.failedMessage)")
        XCTAssertNil(frame.data)
    }

    func test404MapsToServerAddressMessage() async {
        client.todoResult = .failure(APIError.http(
            status: 404, message: nil, method: "GET", url: baseURL
        ))
        let frame = await loader.load(config: makeConfig())
        XCTAssertEqual(client.todoCallCount, 1)
        XCTAssertEqual(frame.failedMessage, "服务器地址有误（404），请检查服务器设置")
    }

    // MARK: - 成功态

    func testSuccessPersistsCacheAndClearsFailure() async {
        let response = TodoWidgetResponse(
            success: true, ownerName: "本人", today: "2026-12-11",
            stats: WidgetStats(), groups: [WidgetGroup(id: 1, title: "新任务")], tomorrowGroups: []
        )
        client.todoResult = .success(response)

        let frame = await loader.load(config: makeConfig())
        XCTAssertEqual(client.todoCallCount, 1)
        XCTAssertFalse(frame.failed)
        XCTAssertEqual(frame.data?.ownerName, "本人")
        XCTAssertNotNil(frame.updated)

        // 缓存可读回
        let cached = loader.cached(config: makeConfig())
        XCTAssertEqual(cached?.groups.first?.title, "新任务")
        XCTAssertFalse(store.bool(WidgetCacheKey.todoFailed(identifier: makeConfig().cacheIdentifier)))
    }

    func testNotReadySkipsNetwork() async {
        let frame = await loader.load(config: TodoWidgetConfig(sid: "", token: ""))
        XCTAssertFalse(frame.ready)
        XCTAssertEqual(client.todoCallCount, 0)
    }

    // MARK: - 错误文案纯函数补充

    func testFriendlyErrorTextBranches() {
        XCTAssertEqual(WidgetErrorText.friendly("HTTP 500"), "服务器异常（HTTP 500），稍后自动重试")
        XCTAssertTrue(WidgetErrorText.friendly("SSLHandshake failed").contains("证书"))
        XCTAssertEqual(WidgetErrorText.friendly(""), "连接失败，稍后自动重试")
        XCTAssertEqual(WidgetErrorText.friendly("后端返回 success=false"), "连接失败：后端返回 success=false")
    }
}
