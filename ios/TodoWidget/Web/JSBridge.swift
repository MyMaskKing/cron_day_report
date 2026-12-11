import Foundation
import WebKit

// MARK: - 桥接协议（实现由后续任务注入）

/// 闹钟同步桥：网页对 set/get/cancel 是同步调用，经 prompt 桥在主线程同步执行。
/// T17 由 AlarmScheduler 实现。
protocol AlarmBridging {
    /// 对应 Android setTodoAlarm：返回 "ok" 或中文错误文案
    func upsertFromJSON(_ raw: String) -> String
    /// 对应 getTodoAlarm：返回分钟数，无记录 -1
    func minuteOf(todoID: String) -> Int
    /// 对应 cancelTodoAlarm
    func cancel(todoID: String)
    /// 对应 reconcileTodoAlarms：网页全量/增量对账本地闹钟
    func reconcile(_ raw: String)
}

/// 小组件刷新入口：T20 接 WidgetCenter，当前先做防抖占位。
protocol WidgetReloading {
    func reloadWidgetsDebounced()
}

// MARK: - 纯路由逻辑（可单测）

/// 异步单向消息（WKScriptMessageHandler）解析结果。
enum JSBridgeAction: Equatable {
    case todoChanged
    case pickTodoAlarm(requestID: String, dueDate: String, currentMinute: Int)
    case setPullRefresh(Bool)
    case setDefaultHome(String)
    case markMottoShown
    case reconcileTodoAlarms(raw: String)
}

/// 同步消息（prompt 桥）解析结果。网页侧这些方法必须同步拿返回值。
enum JSSyncCall: Equatable {
    case setTodoAlarm(raw: String)
    case getTodoAlarm(todoID: String)
    case cancelTodoAlarm(todoID: String)
    case hasMottoShown
}

enum JSBridgeRouter {
    /// prompt 协议前缀，仅拦截此前缀，网页自身 prompt 放行。
    static let syncPrefix = "__appshell__:"

    static func action(for messageName: String, body: Any?) -> JSBridgeAction? {
        switch messageName {
        case "todoChanged":
            return .todoChanged
        case "setPullRefresh":
            return .setPullRefresh((body as? Bool) ?? false)
        case "setDefaultHome":
            guard let home = body as? String else { return nil }
            return .setDefaultHome(home)
        case "markMottoShown":
            return .markMottoShown
        case "reconcileTodoAlarms":
            guard let raw = body as? String else { return nil }
            return .reconcileTodoAlarms(raw: raw)
        case "pickTodoAlarm":
            guard let parts = body as? [Any], parts.count >= 2,
                  let requestID = parts[0] as? String,
                  let dueDate = parts[1] as? String else { return nil }
            let minute = (parts.count >= 3 ? parts[2] as? Int : nil) ?? -1
            return .pickTodoAlarm(requestID: requestID, dueDate: dueDate, currentMinute: minute)
        default:
            return nil
        }
    }

    static func syncCall(forPrompt prompt: String, payload: String?) -> JSSyncCall? {
        guard prompt.hasPrefix(syncPrefix) else { return nil }
        let name = String(prompt.dropFirst(syncPrefix.count))
        switch name {
        case "setTodoAlarm":
            return .setTodoAlarm(raw: payload ?? "")
        case "getTodoAlarm":
            guard let todoID = payload else { return nil }
            return .getTodoAlarm(todoID: todoID)
        case "cancelTodoAlarm":
            guard let todoID = payload else { return nil }
            return .cancelTodoAlarm(todoID: todoID)
        case "hasMottoShown":
            return .hasMottoShown
        default:
            return nil
        }
    }
}

// MARK: - 进程级冷启动勉励状态（对齐 Android AppMottoSession）

@MainActor
final class AppMottoSession {
    static let shared = AppMottoSession()
    private(set) var shownThisColdStart = false
    func markShown() { shownThisColdStart = true }
}

// MARK: - 防抖工具（todoChanged 800ms，对齐 Android）

final class Debouncer {
    private let delay: TimeInterval
    private var task: Task<Void, Never>?

    init(delay: TimeInterval = 0.8) {
        self.delay = delay
    }

    func schedule(_ action: @escaping () -> Void) {
        task?.cancel()
        let nanos = UInt64(delay * 1_000_000_000)
        task = Task {
            try? await Task.sleep(nanoseconds: nanos)
            guard !Task.isCancelled else { return }
            action()
        }
    }

    func cancel() {
        task?.cancel()
    }
}

/// 弱引用代理，避免 WKUserContentController 强引用 handler 形成循环。
final class WeakScriptMessageProxy: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

// MARK: - 桥接协调器

/// 安装 AppShell shim、分发异步消息、处理同步 prompt 桥。
/// 所有 WKWebView 共享一个实例；网页代码零改动（仍调 window.AppShell.xxx）。
@MainActor
final class JSBridgeCoordinator: NSObject {
    static let shared = JSBridgeCoordinator()

    /// 异步消息名（与注入 JS 的 messageHandlers 名一致）
    static let asyncMessageNames = [
        "todoChanged", "pickTodoAlarm", "setPullRefresh", "setDefaultHome",
        "markMottoShown", "reconcileTodoAlarms"
    ]

    private let proxy = WeakScriptMessageProxy()
    private let widgetDebouncer = Debouncer(delay: 0.8)

    weak var environment: AppEnvironment?
    var alarmBridge: AlarmBridging?
    var widgetReloader: WidgetReloading?
    var onPickAlarm: ((String, String, Int, WKWebView) -> Void)?
    var onPullRefreshChange: ((Bool, WKWebView) -> Void)?
    var onDefaultHomeChange: ((String) -> Void)?
    var onReconcileAlarms: ((String) -> Void)?

    /// 在 WKWebView 配置期注入 shim 与消息 handler。
    func install(into configuration: WKWebViewConfiguration, environment: AppEnvironment) {
        self.environment = environment
        let userContent = configuration.userContentController
        let script = WKUserScript(
            source: Self.appShellShim,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: false
        )
        userContent.addUserScript(script)
        proxy.target = self
        for name in Self.asyncMessageNames {
            userContent.add(proxy, name: name)
        }
    }

    /// 同步 prompt 桥处理，返回给 JS 的字符串。
    func handleSync(_ call: JSSyncCall) -> String {
        switch call {
        case let .setTodoAlarm(raw):
            return alarmBridge?.upsertFromJSON(raw) ?? "本地闹钟未就绪"
        case let .getTodoAlarm(todoID):
            return String(alarmBridge?.minuteOf(todoID: todoID) ?? -1)
        case let .cancelTodoAlarm(todoID):
            alarmBridge?.cancel(todoID: todoID)
            return ""
        case .hasMottoShown:
            return AppMottoSession.shared.shownThisColdStart ? "1" : "0"
        }
    }

    /// documentStart 注入：把 window.AppShell 构造成与 Android JavascriptInterface 同名同方法的 shim。
    /// 同步方法经 prompt 桥（WKUIDelegate 同步回调），单向通知经 messageHandlers。
    static let appShellShim = #"""
    (function () {
      if (window.AppShell) return;
      var P = "__appshell__:";
      window.AppShell = {
        todoChanged: function () {
          try { window.webkit.messageHandlers.todoChanged.postMessage(null); } catch (e) {}
        },
        pickTodoAlarm: function (requestId, dueDate, currentMinute) {
          try { window.webkit.messageHandlers.pickTodoAlarm.postMessage([requestId, dueDate, currentMinute]); } catch (e) {}
        },
        setTodoAlarm: function (raw) {
          return window.prompt(P + "setTodoAlarm", raw);
        },
        getTodoAlarm: function (todoId) {
          var v = window.prompt(P + "getTodoAlarm", String(todoId));
          var n = parseInt(v, 10);
          return isFinite(n) ? n : -1;
        },
        cancelTodoAlarm: function (todoId) {
          try { window.prompt(P + "cancelTodoAlarm", String(todoId)); } catch (e) {}
        },
        setPullRefresh: function (on) {
          try { window.webkit.messageHandlers.setPullRefresh.postMessage(!!on); } catch (e) {}
        },
        setDefaultHome: function (home) {
          try { window.webkit.messageHandlers.setDefaultHome.postMessage(String(home)); } catch (e) {}
        },
        hasMottoShown: function () {
          return window.prompt(P + "hasMottoShown", "") === "1";
        },
        markMottoShown: function () {
          try { window.webkit.messageHandlers.markMottoShown.postMessage(null); } catch (e) {}
        },
        reconcileTodoAlarms: function (raw) {
          try { window.webkit.messageHandlers.reconcileTodoAlarms.postMessage(String(raw)); } catch (e) {}
        }
      };
    })();
    """#
}

// MARK: - 异步消息分发

extension JSBridgeCoordinator: WKScriptMessageHandler {
    nonisolated func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        let name = message.name
        let body = message.body
        MainActor.assumeIsolated {
            guard let action = JSBridgeRouter.action(for: name, body: body) else { return }
            dispatch(action, source: message.webView)
        }
    }

    private func dispatch(_ action: JSBridgeAction, source webView: WKWebView?) {
        switch action {
        case .todoChanged:
            // 800ms 防抖后刷新小组件（T20 接真实 WidgetCenter）
            widgetDebouncer.schedule { [weak self] in
                self?.widgetReloader?.reloadWidgetsDebounced()
            }
        case let .pickTodoAlarm(requestID, dueDate, minute):
            if let webView {
                onPickAlarm?(requestID, dueDate, minute, webView)
            }
        case let .setPullRefresh(enabled):
            if let webView {
                onPullRefreshChange?(enabled, webView)
            }
        case let .setDefaultHome(home):
            onDefaultHomeChange?(home)
        case .markMottoShown:
            AppMottoSession.shared.markShown()
        case let .reconcileTodoAlarms(raw):
            if let onReconcileAlarms {
                onReconcileAlarms(raw)
            } else {
                alarmBridge?.reconcile(raw)
            }
        }
    }
}

// MARK: - 同步 prompt 桥（WKUIDelegate）

extension JSBridgeCoordinator: WKUIDelegate {
    nonisolated func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (String) -> Void
    ) {
        MainActor.assumeIsolated {
            if let call = JSBridgeRouter.syncCall(forPrompt: prompt, payload: defaultText) {
                // 同步桥：JS 线程阻塞等待该回调，语义对齐 Android @JavascriptInterface 同步返回
                completionHandler(handleSync(call))
            } else {
                // 非桥接前缀：网页自身 prompt，默认放行不弹窗
                completionHandler(defaultText ?? "")
            }
        }
    }
}
