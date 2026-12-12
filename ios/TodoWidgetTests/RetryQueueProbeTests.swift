import XCTest
@testable import TodoWidget

/// 临时探针：定位 RetryQueue enqueue 后 items() 恒为 0 的真实环节。
/// 逐层打印 RetryItem 编解码、SharedStore Data 存取、真实入队后的原始数据，定位后删除。
@MainActor
final class RetryQueueProbeTests: XCTestCase {

    func testProbeRetryQueuePipeline() {
        // 1) RetryItem 编解码往返
        let item = RetryItem(
            itemID: "reminder:complete", kind: .reminder,
            reminderAction: "complete", alarmJSON: nil, enqueuedAt: 123
        )
        do {
            let data = try JSONCoders.apiEncoder.encode([item])
            print("PROBE_RQ encoded_json=\(String(data: data, encoding: .utf8) ?? "?")")
            let back = try JSONCoders.apiDecoder.decode([RetryItem].self, from: data)
            print("PROBE_RQ roundtrip_count=\(back.count) first=\(back.first?.itemID ?? "nil")")
        } catch {
            print("PROBE_RQ ROUNDTRIP_ERROR=\(error)")
        }

        // 2) 真实 SharedStore 的 Data 存取
        let suite = "probe.rq.\(UUID().uuidString)"
        let store = SharedStore(groupStore: UserDefaults(suiteName: suite), fallback: .standard)
        if let d = try? JSONCoders.apiEncoder.encode([item]) {
            store.set(d, for: SharedKey.retryQueue)
            let read = store.data(SharedKey.retryQueue)
            print("PROBE_RQ store_write_bytes=\(d.count) read_bytes=\(read?.count ?? -1)")
            if let read {
                print("PROBE_RQ store_decode=\(((try? JSONCoders.apiDecoder.decode([RetryItem].self, from: read)) ?? []).count)")
            }
        }
        UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite)

        // 3) 真实 RetryQueue 入队后，直接读底层 store 原始数据
        let suite2 = "probe.rq2.\(UUID().uuidString)"
        let store2 = SharedStore(groupStore: UserDefaults(suiteName: suite2), fallback: .standard)
        let queue = RetryQueue(store: store2, api: FlakyProbeClient())
        queue.enqueueReminderAction(.complete)
        let raw = store2.data(SharedKey.retryQueue)
        print("PROBE_RQ after_enqueue raw_exists=\(raw != nil) bytes=\(raw?.count ?? -1) json=\(raw.flatMap { String(data: $0, encoding: .utf8) } ?? "nil")")
        print("PROBE_RQ items_count=\(queue.items().count)")
        UserDefaults(suiteName: suite2)?.removePersistentDomain(forName: suite2)
    }
}

private final class FlakyProbeClient: APIClienting {
    func markDone(baseURL: URL, sid: String, token: String, todoID: Int64) async throws -> DoneResponse { DoneResponse() }
    func reminderAction(baseURL: URL, sid: String, token: String, action: ReminderAction) async throws -> ReminderActionResponse { ReminderActionResponse() }
    func fetchTodoWidget(baseURL: URL, sid: String, token: String, scope: TodoScope) async throws -> TodoWidgetResponse { TodoWidgetResponse() }
    func fetchModuleWidget(_ module: WidgetModule, baseURL: URL, sid: String, token: String) async throws -> Data { Data() }
    func fetchAccountInfo(baseURL: URL, sid: String) async -> AccountInfo? { nil }
    func fetchDefaultHome(baseURL: URL, sid: String) async -> String? { nil }
}
