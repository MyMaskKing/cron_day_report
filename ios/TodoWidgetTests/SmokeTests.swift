import XCTest

/// 链路冒烟测试：验证 CI 模拟器测试作业可启动、用例可执行。后续任务在此 target 增补真实用例。
final class SmokeTests: XCTestCase {
    func testTestHarnessRuns() {
        XCTAssertTrue(true)
    }
}
