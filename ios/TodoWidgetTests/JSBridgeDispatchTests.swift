import XCTest
@testable import TodoWidget

final class JSBridgeDispatchTests: XCTestCase {

    // MARK: - 异步消息路由

    func testAsyncActionRouting() {
        XCTAssertEqual(
            JSBridgeRouter.action(for: "todoChanged", body: nil),
            .todoChanged
        )
        XCTAssertEqual(
            JSBridgeRouter.action(for: "setPullRefresh", body: false),
            .setPullRefresh(false)
        )
        XCTAssertEqual(
            JSBridgeRouter.action(for: "setDefaultHome", body: "dashboard"),
            .setDefaultHome("dashboard")
        )
        XCTAssertEqual(
            JSBridgeRouter.action(for: "markMottoShown", body: nil),
            .markMottoShown
        )
    }

    func testPickTodoAlarmBodyDecoding() {
        let action = JSBridgeRouter.action(
            for: "pickTodoAlarm",
            body: ["req-1", "2026-12-20", 720]
        )
        XCTAssertEqual(
            action,
            .pickTodoAlarm(requestID: "req-1", dueDate: "2026-12-20", currentMinute: 720)
        )
    }

    func testPickTodoAlarmMissingMinuteFallsBackToMinusOne() {
        let action = JSBridgeRouter.action(for: "pickTodoAlarm", body: ["req-2", "2026-12-20"])
        XCTAssertEqual(action, .pickTodoAlarm(requestID: "req-2", dueDate: "2026-12-20", currentMinute: -1))
    }

    func testReconcileTodoAlarmsRouting() {
        let payload = #"{"tasks":[],"full":true}"#
        XCTAssertEqual(
            JSBridgeRouter.action(for: "reconcileTodoAlarms", body: payload),
            .reconcileTodoAlarms(raw: payload)
        )
        XCTAssertNil(JSBridgeRouter.action(for: "reconcileTodoAlarms", body: nil))
    }

    func testUnknownMessageIgnored() {
        XCTAssertNil(JSBridgeRouter.action(for: "nonexistent", body: nil))
        XCTAssertNil(JSBridgeRouter.action(for: "setDefaultHome", body: nil))
    }

    // MARK: - 同步 prompt 桥路由

    func testSyncCallRouting() {
        XCTAssertEqual(
            JSBridgeRouter.syncCall(forPrompt: "__appshell__:getTodoAlarm", payload: "88"),
            .getTodoAlarm(todoID: "88")
        )
        XCTAssertEqual(
            JSBridgeRouter.syncCall(forPrompt: "__appshell__:cancelTodoAlarm", payload: "9"),
            .cancelTodoAlarm(todoID: "9")
        )
        XCTAssertEqual(
            JSBridgeRouter.syncCall(forPrompt: "__appshell__:hasMottoShown", payload: nil),
            .hasMottoShown
        )
        if case let .setTodoAlarm(raw) = JSBridgeRouter.syncCall(
            forPrompt: "__appshell__:setTodoAlarm",
            payload: #"{"id":1}"#
        ) {
            XCTAssertEqual(raw, #"{"id":1}"#)
        } else {
            XCTFail("应解析为 setTodoAlarm")
        }
    }

    func testNonBridgePromptIgnored() {
        XCTAssertNil(JSBridgeRouter.syncCall(forPrompt: "普通网页 prompt", payload: "x"))
        XCTAssertNil(JSBridgeRouter.syncCall(forPrompt: "", payload: nil))
    }

    // MARK: - 勉励会话与防抖

    @MainActor
    func testMottoSessionStartsFalseAndMarksShown() {
        let session = AppMottoSession()
        XCTAssertFalse(session.shownThisColdStart)
        session.markShown()
        XCTAssertTrue(session.shownThisColdStart)
    }

    func testDebouncerCancelsPreviousWork() async {
        let counter = Counter()
        let debouncer = Debouncer(delay: 0.05)
        debouncer.schedule { counter.increment() }
        debouncer.schedule { counter.increment() }
        debouncer.schedule { counter.increment() }
        try? await Task.sleep(nanoseconds: 150_000_000)
        await MainActor.run {
            XCTAssertEqual(counter.value, 1, "连续调度只执行最后一次")
        }
    }

    // 非隔离：Debouncer.schedule 收普通 () -> Void 闭包，累加器不能标 @MainActor，
    // 否则闭包内 increment() 变成跨隔离 async 调用；测试用例仅单线程访问，无并发问题。
    private final class Counter {
        var value = 0
        func increment() { value += 1 }
    }
}
