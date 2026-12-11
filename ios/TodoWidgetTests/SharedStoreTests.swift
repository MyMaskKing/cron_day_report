import XCTest
@testable import TodoWidget

final class SharedStoreTests: XCTestCase {
    /// group 可用：同 suite 读写互通，键名不加前缀。
    func testGroupAvailableReadWriteRoundTrip() {
        let suite = UserDefaults(suiteName: "test.group.\(#function)")!
        suite.removePersistentDomain(forName: "test.group.\(#function)")
        let store = SharedStore(groupStore: suite, fallback: UserDefaults(suiteName: "test.fb.\(#function)")!)

        XCTAssertTrue(store.groupAvailable)

        store.set("abc123", for: SharedKey.sid)
        XCTAssertEqual(store.string(SharedKey.sid), "abc123")
        XCTAssertEqual(suite.string(forKey: SharedKey.sid), "abc123")

        store.set(80, for: SharedKey.opacity(2))
        XCTAssertEqual(store.integer(SharedKey.opacity(2)), 80)

        store.set(true, for: SharedKey.failed(2))
        XCTAssertTrue(store.bool(SharedKey.failed(2)))

        let payload = Data([0x01, 0x02, 0x03])
        store.set(payload, for: SharedKey.cache(2))
        XCTAssertEqual(store.data(SharedKey.cache(2)), payload)

        store.remove(SharedKey.sid)
        XCTAssertNil(store.string(SharedKey.sid))
    }

    /// group 不可用（模拟免费账号）：不崩溃、降级容器可读写且带 widgetonly_ 前缀。
    func testDegradedWithoutGroupUsesFallbackWithPrefix() {
        let fallbackSuite = "test.fallback.\(#function)"
        let fallback = UserDefaults(suiteName: fallbackSuite)!
        fallback.removePersistentDomain(forName: fallbackSuite)
        let store = SharedStore(groupStore: nil, fallback: fallback)

        XCTAssertFalse(store.groupAvailable)

        store.set("tok", for: SharedKey.token(7))
        XCTAssertEqual(store.string(SharedKey.token(7)), "tok")
        // 物理键带前缀，证明降级隔离生效
        XCTAssertEqual(fallback.string(forKey: "widgetonly_" + SharedKey.token(7)), "tok")
        XCTAssertNil(fallback.string(forKey: SharedKey.token(7)))

        store.set(1, for: SharedKey.font(7))
        XCTAssertEqual(store.integer(SharedKey.font(7)), 1)
    }
}
