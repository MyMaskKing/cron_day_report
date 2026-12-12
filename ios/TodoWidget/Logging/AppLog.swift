import Foundation
import UIKit

/// 本地文件日志，对齐 Android `AppLog`：
/// 仅记录 App 自身日志、不含 sid/token；logs/app.log + app.log.1 双文件轮转，上限可配置（生产 512KB）。
/// 导出由用户手动触发，无任何自动上报。
enum AppLog {
    private static let logDirectoryName = "logs"
    private static let logFileName = "app.log"
    private static let oldLogFileName = "app.log.1"
    private static let exportDirectoryName = "log_export"

    /// 轮转上限，测试可改小
    static var maxBytes: UInt64 = 512 * 1024

    private static let queue = DispatchQueue(label: "xyz.a10023456.todowidget.applog")
    private static let dateFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd HH:mm:ss.SSS"
        return formatter
    }()

    /// 注入自定义日志目录（测试用）；生产用 App 沙盒 Documents/logs。
    static var directoryOverride: URL?

    private static func logDirectory() -> URL {
        if let directoryOverride {
            return directoryOverride
        }
        let base = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent(logDirectoryName, isDirectory: true)
    }

    private static func currentFileURL() -> URL {
        logDirectory().appendingPathComponent(logFileName)
    }

    static func d(_ tag: String, _ message: String) {
        write(level: "D", tag: tag, message: message)
    }

    static func w(_ tag: String, _ message: String) {
        write(level: "W", tag: tag, message: message)
    }

    static func e(_ tag: String, _ message: String, error: Error? = nil) {
        let full = error.map { "\(message) | \($0)" } ?? message
        write(level: "E", tag: tag, message: full)
    }

    /// 崩溃同步落盘（signal handler 场景），不走异步队列。
    static func fatal(_ message: String) {
        let line = "\(dateFormatter.string(from: Date())) FATAL \(message)\n"
        syncWrite(line)
    }

    private static func write(level: String, tag: String, message: String) {
        let line = "\(dateFormatter.string(from: Date())) \(level) [\(tag)] \(message)\n"
        queue.async { syncWrite(line) }
    }

    /// 阻塞等待已排队的日志全部落盘（串行队列 sync 空块，排在前面的写 block 必先执行完）。
    /// 供测试与导出前确定性等待，避免靠固定超时轮询异步落盘产生 flaky。
    static func flush() {
        queue.sync {}
    }

    /// 串行同步写：超限先轮转（当前文件改名 .1 覆盖旧文件），再追加。
    private static func syncWrite(_ line: String) {
        let dir = logDirectory()
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let fileURL = currentFileURL()

        if let attrs = try? FileManager.default.attributesOfItem(atPath: fileURL.path),
           let size = attrs[.size] as? UInt64,
           size >= maxBytes {
            let oldURL = dir.appendingPathComponent(oldLogFileName)
            try? FileManager.default.removeItem(at: oldURL)
            try? FileManager.default.moveItem(at: fileURL, to: oldURL)
        }

        let data = Data(line.utf8)
        if FileManager.default.fileExists(atPath: fileURL.path) {
            if let handle = try? FileHandle(forWritingTo: fileURL) {
                defer { try? handle.close() }
                try? handle.seekToEnd()
                try? handle.write(contentsOf: data)
            }
        } else {
            try? data.write(to: fileURL, options: .atomic)
        }
    }

    static func hasLogFile() -> Bool {
        let dir = logDirectory()
        let current = dir.appendingPathComponent(logFileName)
        let old = dir.appendingPathComponent(oldLogFileName)
        return FileManager.default.fileExists(atPath: current.path)
            || FileManager.default.fileExists(atPath: old.path)
    }

    /// 在 caches/log_export 生成导出文件（先旧后新拼接，带设备信息头），返回分享用 URL。
    static func makeExportFile() -> URL? {
        let dir = logDirectory()
        let current = dir.appendingPathComponent(logFileName)
        let old = dir.appendingPathComponent(oldLogFileName)
        guard FileManager.default.fileExists(atPath: current.path)
            || FileManager.default.fileExists(atPath: old.path) else {
            return nil
        }

        let exportDir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent(exportDirectoryName, isDirectory: true)
        try? FileManager.default.createDirectory(at: exportDir, withIntermediateDirectories: true)

        let stamp = exportTimestampFormatter.string(from: Date())
        let out = exportDir.appendingPathComponent("todo-widget-\(stamp).log")

        var content = exportHeader()
        if FileManager.default.fileExists(atPath: old.path) {
            content += "===== \(oldLogFileName)（较早日志）=====\n"
            content += (try? String(contentsOf: old, encoding: .utf8)) ?? ""
            content += "\n"
        }
        if FileManager.default.fileExists(atPath: current.path) {
            content += "===== \(logFileName)（最新日志）=====\n"
            content += (try? String(contentsOf: current, encoding: .utf8)) ?? ""
        }
        try? content.write(to: out, atomically: true, encoding: .utf8)
        return out
    }

    private static var exportTimestampFormatter: DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyyMMdd-HHmmss"
        return formatter
    }

    private static func exportHeader() -> String {
        let device = UIDevice.current
        return """
        定时 Post 诊断日志
        时间：\(dateFormatter.string(from: Date()))
        系统：iOS \(device.systemVersion)
        机型：\(device.model)
        App：\(appVersion())
        （仅含 App 运行日志，不含会话凭证）

        """
    }

    private static func appVersion() -> String {
        let info = Bundle.main.infoDictionary
        let version = info?["CFBundleShortVersionString"] as? String ?? "unknown"
        let build = info?["CFBundleVersion"] as? String ?? "unknown"
        return "\(version)(\(build))"
    }
}
