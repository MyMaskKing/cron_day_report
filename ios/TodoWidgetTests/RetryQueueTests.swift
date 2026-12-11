import XCTest
@testable import TodoWidget

@MainActor
final class RetryQueueTests: XCTestCase {

    // MARK: - 断网重试：两次失败保留、第三次成功清空

    func testAlarmCompleteRetriedUntilSuccessThenCleared() async {
        let store = DictionaryStore()
        store.set("sid-value", for: SharedKey.sid)
        let api = FlakyAPIClient(failuresBeforeSuccess: 2)
        let queue = RetryQueue(store: store, api: api)

        queue.enqueueAlarmComplete(alarm: Self.sampleAlarm(todoID: "10"))
        XCTAssertEqual(queue.items().count, 1)

        await queue.drainNow()
        XCTAssertEqual(queue.items().count, 1)
        XCTAssertEqual(api.markDoneCalls, 1)

        await queue.drainNow()
        XCTAssertEqual(queue.items().count, 1)
        XCTAssertEqual(api.markDoneCalls, 2)

        await queue.drainNow()
        XCTAssertEqual(queue.items().count, 0)
        XCTAssertEqual(api.markDoneCalls, 3)
    }

    // MARK: - 冷启动重建不丢项

    func testQueuePersistsAcrossInstances() {
        let backing = DictionaryStore()
        let first = RetryQueue(store: backing, api: FlakyAPIClient())
        first.enqueueReminderAction(.complete)
        first.enqueueAlarmComplete(alarm: Self.sampleAlarm(todoID: "20"))

        let second = RetryQueue(store: backing, api: FlakyAPIClient())
        XCTAssertEqual(second.items().count, 2)
        XCTAssertEqual(second.items().map(\.kind), [.reminder, .alarmComplete])
    }

    // MARK: - 闹钟按根 todoID 去重（贪睡前缀不产生新项）

    func testAlarmDedupByRootTodoIDIncludingSnooze() {
        let queue = RetryQueue(store: DictionaryStore(), api: FlakyAPIClient())
        queue.enqueueAlarmComplete(alarm: Self.sampleAlarm(todoID: "10"))
        queue.enqueueAlarmComplete(alarm: Self.sampleAlarm(todoID: AlarmRules.snoozeTodoID(originalTodoID: "10")))
        XCTAssertEqual(queue.items().count, 1)
    }

    // MARK: - 提醒按动作去重并可成功清空

    func testReminderDedupAndDrainSuccess() async {
        let store = DictionaryStore()
        store.set("sid-value", for: SharedKey.sid)
        let api = FlakyAPIClient()
        let queue = RetryQueue(store: store, api: api)

        queue.enqueueReminderAction(.complete)
        queue.enqueueReminderAction(.complete)
        XCTAssertEqual(queue.items().count, 1)

        await queue.drainNow()
        XCTAssertEqual(queue.items().count, 0)
        XCTAssertEqual(api.reminderCalls, 1)
    }

    // MARK: - 4xx 永久失败直接移除

    func testClientError4xxDropsItem() async {
        let store = DictionaryStore()
        store.set("sid-value", for: SharedKey.sid)
        let url = URL(string: "https://x.example/api/todo/10/done")!
        let api = FlakyAPIClient(permanentError: .http(status: 404, message: nil, method: "PUT", url: url))
        let queue = RetryQueue(store: store, api: api)

        queue.enqueueAlarmComplete(alarm: Self.sampleAlarm(todoID: "10"))
        await queue.drainNow()
        XCTAssertEqual(queue.items().count, 0)
    }

    // MARK: - 未登录整体保留，不产生网络调用

    func testMissingSidKeepsQueueUntouched() async {
        let api = FlakyAPIClient()
        let queue = RetryQueue(store: DictionaryStore(), api: api)
        queue.enqueueReminderAction(.tomorrow)

        await queue.drainNow()
        XCTAssertEqual(queue.items().count, 1)
        XCTAssertEqual(api.reminderCalls, 0)
    }

    // MARK: - 辅助

    private static func sampleAlarm(todoID: String) -> StoredTaskAlarm {
        StoredTaskAlarm(
            baseUrl: "https://x.example",
            todoId: todoID,
            title: "测试闹钟",
            dueDate: "2026-12-25",
            minute: 9 * 60,
            requestCode: 30000
        )
    }
}

/// 前 N 次调用抛断网错误、之后成功的假客户端；可切换为永久 4xx。
private final class FlakyAPIClient: APIClienting {
    private let failuresBeforeSuccess: Int
    private let permanentError: APIError?
    private(set) var markDoneCalls = 0
    private(set) var reminderCalls = 0

    init(failuresBeforeSuccess: Int = 0, permanentError: APIError? = nil) {
        self.failuresBeforeSuccess = failuresBeforeSuccess
        self.permanentError = permanentError
    }

    func markDone(baseURL: URL, sid: String, token: String, todoID: Int64) async throws -> DoneResponse {
        markDoneCalls += 1
        if let permanentError { throw permanentError }
        if markDoneCalls <= failuresBeforeSuccess { throw URLError(.notConnectedToInternet) }
        return try JSONCoders.apiDecoder.decode(
            DoneResponse.self, from: Data(#"{"success":true}"#.utf8)
        )
    }

    func reminderAction(baseURL: URL, sid: String, token: String,
                        action: ReminderAction) async throws -> ReminderActionResponse {
        reminderCalls += 1
        if let permanentError { throw permanentError }
        if reminderCalls <= failuresBeforeSuccess { throw URLError(.notConnectedToInternet) }
        return try JSONCoders.apiDecoder.decode(
            ReminderActionResponse.self, from: Data(#"{"success":true,"count":1}"#.utf8)
        )
    }

    func fetchTodoWidget(baseURL: URL, sid: String, token: String,
                         scope: TodoScope) async throws -> TodoWidgetResponse {
        throw APIError.nonHTTP
    }

    func fetchModuleWidget(_ module: WidgetModule, baseURL: URL,
                           sid: String, token: String) async throws -> Data {
        Data()
    }

    func fetchAccountInfo(baseURL: URL, sid: String) async -> AccountInfo? { nil }

    func fetchDefaultHome(baseURL: URL, sid: String) async -> String? { nil }
}

/// 内存版 SharedStoring，与 AlarmSchedulerTests 同构（跨测试文件不可见故各自定义）。
private final class DictionaryStore: SharedStoring {
    var groupAvailable = true
    private var strings: [String: String] = [:]
    private var ints: [String: Int] = [:]
    private var doubles: [String: Double] = [:]
    private var bools: [String: Bool] = [:]
    private var datas: [String: Data] = [:]

    func string(_ key: String) -> String? { strings[key] }
    func set(_ value: String?, for key: String) { strings[key] = value }
    func integer(_ key: String) -> Int { ints[key] ?? 0 }
    func set(_ value: Int, for key: String) { ints[key] = value }
    func double(_ key: String) -> Double { doubles[key] ?? 0 }
    func set(_ value: Double, for key: String) { doubles[key] = value }
    func bool(_ key: String) -> Bool { bools[key] ?? false }
    func set(_ value: Bool, for key: String) { bools[key] = value }
    func data(_ key: String) -> Data? { datas[key] }
    func set(_ data: Data?, for key: String) { datas[key] = data }
    func remove(_ key: String) {
        strings.removeValue(forKey: key)
        ints.removeValue(forKey: key)
        doubles.removeValue(forKey: key)
        bools.removeValue(forKey: key)
        datas.removeValue(forKey: key)
    }
}
