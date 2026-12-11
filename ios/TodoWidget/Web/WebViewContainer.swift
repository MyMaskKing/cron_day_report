import SwiftUI
import WebKit

/// WKWebView 的 SwiftUI 封装：按槽位从池取保活实例，承载加载失败遮罩。
/// 主文档请求带 X-App-Shell 头；app_shell Cookie 由 WebViewPool 导航完成后安装。
struct WebViewContainer: UIViewRepresentable {
    let slotKey: String
    let corePath: String
    @EnvironmentObject private var environment: AppEnvironment
    @EnvironmentObject private var pool: WebViewPool
    @ObservedObject var slotStore: WebViewSlotStore

    func makeUIView(context: Context) -> WKWebView {
        let webView = pool.webView(for: slotKey, environment: environment)
        loadIfNeeded(webView)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        loadIfNeeded(webView)
    }

    /// 仅在目标逻辑 URL 变化时加载，避免 SwiftUI 重绘触发重复请求。
    private func loadIfNeeded(_ webView: WKWebView) {
        let target = slotStore.slotTargetURLs[slotKey]
            ?? environment.baseURL.appendingPathComponent(corePath)
        guard webView.url != target else { return }
        var request = URLRequest(url: target)
        request.setValue(WebHeaderConfig.shellHeaderValue, forHTTPHeaderField: WebHeaderConfig.shellHeaderName)
        request.timeoutInterval = 15
        webView.load(request)
    }
}

/// 加载失败遮罩：SSL 与普通错误分开提示，提供重试。
struct WebLoadErrorOverlay: View {
    let state: WebLoadState
    let onRetry: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: state == .sslFailed ? "lock.shield" : "wifi.exclamationmark")
                .font(.system(size: 34))
                .foregroundStyle(.secondary)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            Button("重试", action: onRetry)
                .buttonStyle(.bordered)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemBackground))
    }

    private var message: String {
        switch state {
        case .sslFailed:
            return "证书校验失败，可能当前网络存在劫持，请切换网络后重试"
        case let .failed(text):
            return "页面加载失败：\(text)"
        default:
            return ""
        }
    }
}
