import XCTest
@testable import TodoWidget

final class WebViewSlotTests: XCTestCase {
    func testCorePathsResolveToIndependentSlots() {
        XCTAssertEqual(WebViewSlotStore.slotKey(forPath: "/todo"), "/todo")
        XCTAssertEqual(WebViewSlotStore.slotKey(forPath: "/todo/123?edit=1"), "/todo")
        XCTAssertEqual(WebViewSlotStore.slotKey(forPath: "/fund"), "/fund")
        XCTAssertEqual(WebViewSlotStore.slotKey(forPath: "/weight/members"), "/weight")
        XCTAssertEqual(WebViewSlotStore.slotKey(forPath: "/asset"), "/asset")
        XCTAssertEqual(WebViewSlotStore.slotKey(forPath: "/dashboard"), "/dashboard")
    }

    func testUnknownPathsFallBackToAuxSlot() {
        XCTAssertEqual(WebViewSlotStore.slotKey(forPath: "/settings"), "aux")
        XCTAssertEqual(WebViewSlotStore.slotKey(forPath: "/login"), "aux")
        XCTAssertEqual(WebViewSlotStore.slotKey(forPath: nil), "aux")
        // 前缀误匹配防护：/todolist 不应命中 /todo
        XCTAssertEqual(WebViewSlotStore.slotKey(forPath: "/todolist"), "aux")
    }

    func testTabIndexMatchesAndroidLogic() {
        let tabPaths: [String?] = ["/todo", "/fund", "/weight", "/asset", nil]
        XCTAssertEqual(WebViewSlotStore.tabIndex(forPath: "/todo", tabPaths: tabPaths), 0)
        XCTAssertEqual(WebViewSlotStore.tabIndex(forPath: "/fund/9", tabPaths: tabPaths), 1)
        XCTAssertEqual(WebViewSlotStore.tabIndex(forPath: "/settings", tabPaths: tabPaths), -1)
        XCTAssertEqual(WebViewSlotStore.tabIndex(forPath: nil, tabPaths: tabPaths), -1)
    }

    func testOpenCreatesSlotAndStoresLogicalURL() {
        let store = WebViewSlotStore()
        let base = URL(string: "https://example.test")!
        store.open(path: "/settings", baseURL: base)
        XCTAssertEqual(store.activeSlotKey, "aux")
        XCTAssertTrue(store.slotKeys.contains("aux"))
        XCTAssertEqual(store.slotTargetURLs["aux"]?.absoluteString, "https://example.test/settings")

        store.open(path: "/todo", baseURL: base)
        XCTAssertEqual(store.activeSlotKey, "/todo")
        XCTAssertEqual(store.slotTargetURLs["/todo"]?.absoluteString, "https://example.test/todo")
    }
}
