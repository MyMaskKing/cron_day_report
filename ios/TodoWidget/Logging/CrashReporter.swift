import Foundation

/// 崩溃捕获：NSException 与常见致命信号统一写 FATAL 后交回系统默认处理。
/// 对齐 Android `AppLog.init` 安装全局崩溃捕获；仅本地落盘，无自动上报。
enum CrashReporter {
    private static var installed = false
    private static var previousExceptionHandler: (@convention(c) (NSException) -> Void)?

    private static let monitoredSignals: [Int32] = [SIGABRT, SIGILL, SIGSEGV, SIGBUS, SIGTRAP, SIGFPE]
    private static var previousSignalHandlers = [Int32: sig_t]()

    /// 显式安装方法（Swift 无 dispatch_once，用静态标志保证幂等）。
    private static func installOnce() {
        guard !installed else { return }
        installed = true

        previousExceptionHandler = NSGetUncaughtExceptionHandler()
        NSSetUncaughtExceptionHandler { exception in
            AppLog.fatal("未捕获异常 \(exception.name.rawValue): \(exception.reason ?? "")\n\(exception.callStackSymbols.joined(separator: "\n"))")
            previousExceptionHandler?(exception)
        }

        for signalValue in monitoredSignals {
            previousSignalHandlers[signalValue] = signal(signalValue) { signalValue in
                AppLog.fatal("致命信号 \(signalValue)")
                // 恢复默认处理并重新抛出，保留系统崩溃弹窗与日志
                signal(signalValue, SIG_DFL)
                raise(signalValue)
            }
        }
    }

    /// 由 App 入口调用
    static func bootstrap() {
        installOnce()
    }
}
