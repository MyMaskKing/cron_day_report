import Foundation

/// 网络层错误。对齐 Android：非 2xx 优先透传后端 ErrorResponse.message，否则带 method+url/status。
enum APIError: LocalizedError {
    case nonHTTP
    case http(status: Int, message: String?, method: String, url: URL)
    case invalidRedirect
    case tooManyRedirects

    var errorDescription: String? {
        switch self {
        case .nonHTTP:
            return "非 HTTP 响应"
        case let .http(status, message, method, url):
            return message ?? "\(method) \(url.absoluteString) → HTTP \(status)"
        case .invalidRedirect:
            return "无效重定向"
        case .tooManyRedirects:
            return "重定向次数超限"
        }
    }
}
