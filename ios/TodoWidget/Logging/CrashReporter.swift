import Foundation

/// 崩溃捕获：NSException 与常见致命信号统一写 FATAL 后交回系统默认处理。
/// 对齐 Android `AppLog.init` 安装全局崩溃捕获；仅本地落盘，无自动上报。
enum CrashReporter {
    private static var installed = false

    /// 由 App 入口调用
    static func bootstrap() {
        guard !installed else { return }
        installed = true
        crashReporterInstall()
    }
}

// MARK: - C 函数指针处理器（文件级全局）

// NSSetUncaughtExceptionHandler/signal 要求 @convention(c) 闭包，
// 不能捕获任何上下文（含静态方法里的隐式 Self），故前置句柄状态放文件级全局，
// 闭包内仅以全限定名访问全局符号——全局变量按符号访问、不属于捕获。
private var crashPreviousExceptionHandler: (@convention(c) (NSException) -> Void)?
private var crashPreviousSignalHandlers: [Int32: sig_t] = [:]
private let crashMonitoredSignals: [Int32] = [SIGABRT, SIGILL, SIGSEGV, SIGBUS, SIGTRAP, SIGFPE]

private func crashReporterInstall() {
    crashPreviousExceptionHandler = NSGetUncaughtExceptionHandler()
    NSSetUncaughtExceptionHandler { exception in
        AppLog.fatal("未捕获异常 \(exception.name.rawValue): \(exception.reason ?? "")\n\(exception.callStackSymbols.joined(separator: "\n"))")
        crashPreviousExceptionHandler?(exception)
    }

    for signalValue in crashMonitoredSignals {
        crashPreviousSignalHandlers[signalValue] = signal(signalValue) { signalValue in
            AppLog.fatal("致命信号 \(signalValue)")
            // 恢复默认处理并重新抛出，保留系统崩溃弹窗与日志
            signal(signalValue, SIG_DFL)
            raise(signalValue)
        }
    }
}
