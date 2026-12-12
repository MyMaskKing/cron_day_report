import XCTest
@testable import TodoWidget

final class AppLogTests: XCTestCase {
    private var tempDir: URL!

    override func setUp() {
        super.setUp()
        tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("applog-\(UUID().uuidString)", isDirectory: true)
        try? FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
        AppLog.directoryOverride = tempDir
        AppLog.maxBytes = 200
    }

    override func tearDown() {
        AppLog.directoryOverride = nil
        AppLog.maxBytes = 512 * 1024
        try? FileManager.default.removeItem(at: tempDir)
        super.tearDown()
    }

    private func waitForLogFile(named name: String) -> URL {
        // directoryOverride 注入的是日志目录本身（等价生产 Documents/logs），文件直接落在其下
        let url = tempDir.appendingPathComponent(name)
        let predicate = NSPredicate { _, _ in
            FileManager.default.fileExists(atPath: url.path)
        }
        let expectation = XCTNSPredicateExpectation(predicate: predicate, object: nil)
        wait(for: [expectation], timeout: 3)
        return url
    }

    func testWriteCreatesLogFile() {
        AppLog.w("TestTag", "一条警告")
        let url = waitForLogFile(named: "app.log")
        let content = (try? String(contentsOf: url, encoding: .utf8)) ?? ""
        XCTAssertTrue(content.contains("W [TestTag] 一条警告"))
        // 隐私约束：日志不包含凭证字段
        XCTAssertFalse(content.contains("sid="))
    }

    func testRotationWhenExceedingMaxBytes() {
        // 每条约 40+ 字节，连续写必然突破 200B 上限
        for i in 0..<20 {
            AppLog.e("Rot", "第 \(i) 条错误日志内容")
        }
        let current = waitForLogFile(named: "app.log")
        let old = waitForLogFile(named: "app.log.1")
        XCTAssertTrue(FileManager.default.fileExists(atPath: old.path))
        let currentSize = (try? FileManager.default.attributesOfItem(atPath: current.path)[.size] as? UInt64) ?? 0
        XCTAssertLessThanOrEqual(currentSize, AppLog.maxBytes + 200)
    }

    func testExportFileContainsHeaderAndBothLogs() {
        AppLog.d("Exp", "导出测试")
        _ = waitForLogFile(named: "app.log")
        // 触发一次轮转产生 .1
        AppLog.maxBytes = 1
        AppLog.w("Exp", "强制轮转")
        _ = waitForLogFile(named: "app.log.1")

        let exportURL = AppLog.makeExportFile()
        XCTAssertNotNil(exportURL)
        let content = (try? String(contentsOf: exportURL!, encoding: .utf8)) ?? ""
        XCTAssertTrue(content.contains("定时 Post 诊断日志"))
        XCTAssertTrue(content.contains("app.log.1"))
        XCTAssertTrue(content.contains("app.log"))
    }

    func testHasLogFileReflectsExistence() {
        XCTAssertFalse(AppLog.hasLogFile())
        AppLog.d("X", "落盘")
        _ = waitForLogFile(named: "app.log")
        XCTAssertTrue(AppLog.hasLogFile())
    }
}
