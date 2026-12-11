import Foundation

/// 全局依赖容器：共享存储、网络客户端、服务器地址。
/// 主 App 与后续 Widget/Intent 经环境或单例取用，避免散落全局状态。
final class AppEnvironment: ObservableObject {
    let store: SharedStoring
    let api: APIClienting

    init(store: SharedStoring? = nil, api: APIClienting? = nil) {
        self.store = store ?? SharedStore()
        self.api = api ?? URLSessionAPIClient()
    }

    /// 当前全局服务器地址（小组件未单独配置时回退到此）
    var baseURL: URL {
        AppConfig.getBaseURL(store: store)
    }
}
