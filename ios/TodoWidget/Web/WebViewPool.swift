import Foundation
import SwiftUI
import WebKit

/// 单个槽位的加载状态（SSL 失败与普通网络失败分开展示，对齐 Android WebViewError 分支）。
enum WebLoadState: Equatable {
    case idle
    case loading
    case sslFailed
    case failed(message: String)
}

/// 按槽位缓存 WKWebView 实例，保证切 Tab 不重建、滚动位置与页面栈保活。
/// 所有 WKWebView 的创建与访问均在主线程。
@MainActor
final class WebViewPool: ObservableObject {
    @Published private(set) var loadStates: [String: WebLoadState] = [:]
    /// 默认首页是否为仪表盘：驱动底部 dashboard Tab 显隐（对齐 Android dashTab）
    @Published var dashboardEnabled = false

    private var webviews: [String: WKWebView] = [:]
    private let navigationManager = WebViewNavigationManager()
    private let bridge = JSBridgeCoordinator.shared
    private weak var environment: AppEnvironment?

    func configure(environment: AppEnvironment) {
        self.environment = environment
    }

    func webView(for slot: String, environment: AppEnvironment) -> WKWebView {
        if let existing = webviews[slot] {
            return existing
        }
        self.environment = environment

        let configuration = WKWebViewConfiguration()
        let dataStore = WKWebsiteDataStore.default()
        configuration.websiteDataStore = dataStore
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        // 注入 window.AppShell shim 与异步消息 handler（网页代码零改动）
        bridge.install(into: configuration, environment: environment)

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = navigationManager
        webView.uiDelegate = bridge
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.bounces = true
        webView.isOpaque = false
        webView.backgroundColor = .clear

        navigationManager.attach(
            webView: webView,
            slot: slot,
            pool: self,
            environment: environment,
            dataStore: dataStore
        )

        webviews[slot] = webView
        loadStates[slot] = .idle
        return webView
    }

    func update(slot: String, state: WebLoadState) {
        loadStates[slot] = state
    }

    func reload(slot: String) {
        webviews[slot]?.reload()
    }

    /// 全部槽位重新加载（换服务器/退出登录后调用）
    func reloadAll() {
        for webView in webviews.values {
            webView.reload()
        }
    }

    /// 下拉刷新开关，对齐 Android setPullRefresh：网页触摸冲突区域禁用，默认启用。
    func setPullRefresh(enabled: Bool, for webView: WKWebView) {
        if enabled {
            guard webView.scrollView.refreshControl == nil else { return }
            let refresh = UIRefreshControl()
            refresh.addAction(UIAction { [weak webView] _ in
                webView?.reload()
            }, for: .valueChanged)
            webView.scrollView.refreshControl = refresh
        } else {
            webView.scrollView.refreshControl = nil
        }
    }

    func endRefreshing(for webView: WKWebView) {
        webView.scrollView.refreshControl?.endRefreshing()
    }
}

/// 统一处理所有池内 WebView 的导航回调：shell cookie、sid 监听、加载态、账号信息刷新。
@MainActor
final class WebViewNavigationManager: NSObject, WKNavigationDelegate {
    private struct Binding {
        weak var pool: WebViewPool?
        let slot: String
        let environment: AppEnvironment
        let dataStore: WKWebsiteDataStore
        var didInstallObservers = false
        var lastLoadedURL: URL?
    }

    private var bindings: [ObjectIdentifier: Binding] = [:]
    // WKHTTPCookieStore 对 observer 为 weak 持有，必须在此强引用，否则 sid 监听静默失效
    private var cookieObservers: [SidCookieObserver] = []

    func attach(webView: WKWebView, slot: String, pool: WebViewPool, environment: AppEnvironment, dataStore: WKWebsiteDataStore) {
        bindings[ObjectIdentifier(webView)] = Binding(
            pool: pool,
            slot: slot,
            environment: environment,
            dataStore: dataStore
        )
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        guard var binding = bindings[ObjectIdentifier(webView)] else { return }
        binding.pool?.update(slot: binding.slot, state: .loading)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard var binding = bindings[ObjectIdentifier(webView)] else { return }
        binding.pool?.update(slot: binding.slot, state: .idle)
        binding.pool?.endRefreshing(for: webView)

        // 首个导航完成时安装 shell cookie 与 sid 监听（每实例一次）
        if !binding.didInstallObservers {
            binding.didInstallObservers = true
            bindings[ObjectIdentifier(webView)] = binding
            let baseURL = binding.environment.baseURL
            Task {
                await WebHeaderConfig.installShellCookie(dataStore: binding.dataStore, baseURL: baseURL)
            }
            cookieObservers.append(
                CookieSync.observeSid(dataStore: binding.dataStore, store: binding.environment.store)
            )
        }
        refreshAccountIfNeeded(binding: binding)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard let binding = bindings[ObjectIdentifier(webView)] else { return }
        let nsError = error as NSError
        // 证书错误不放行，提示切换网络（对齐 Android：SSL 劫持/家宽 PPPoE 窗口场景）
        if nsError.domain == NSURLErrorDomain,
           nsError.code == NSURLErrorServerCertificateUntrusted ||
            nsError.code == NSURLErrorServerCertificateHasUnknownRoot {
            binding.pool?.update(slot: binding.slot, state: .sslFailed)
        } else if nsError.code == NSURLErrorCancelled {
            // 重定向/新导航取消旧请求，忽略
        } else {
            binding.pool?.update(slot: binding.slot, state: .failed(message: nsError.localizedDescription))
        }
    }

    /// sid 变化后拉取账号角色/昵称与默认首页，失败静默保留旧值（对齐 Android 兜底）。
    private func refreshAccountIfNeeded(binding: Binding) {
        let store = binding.environment.store
        let sid = store.string(SharedKey.sid) ?? ""
        guard !sid.isEmpty else { return }
        let baseURL = binding.environment.baseURL
        let api = binding.environment.api
        Task {
            if let info = await api.fetchAccountInfo(baseURL: baseURL, sid: sid) {
                store.set(info.role, for: SharedKey.role)
                store.set(info.name, for: SharedKey.username)
            }
            if let home = await api.fetchDefaultHome(baseURL: baseURL, sid: sid) {
                store.set(home, for: SharedKey.defaultHome)
            }
        }
    }
}
