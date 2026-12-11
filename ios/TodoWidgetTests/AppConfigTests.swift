import XCTest
@testable import TodoWidget

final class AppConfigTests: XCTestCase {
    func testNormalizeTrimsWhitespaceAndTrailingSlash() {
        let url = AppConfig.normalize("  https://example.com/  ")
        XCTAssertEqual(url.absoluteString, "https://example.com")
    }

    func testNormalizeRemovesAllTrailingSlashes() {
        let url = AppConfig.normalize("https://example.com/a//")
        XCTAssertEqual(url.absoluteString, "https://example.com/a")
    }

    func testNormalizeRejectsMissingSchemeAndFallsBack() {
        XCTAssertEqual(AppConfig.normalize("example.com"), AppConfig.defaultBaseURL)
        XCTAssertEqual(AppConfig.normalize("ftp://example.com"), AppConfig.defaultBaseURL)
        XCTAssertEqual(AppConfig.normalize("   "), AppConfig.defaultBaseURL)
    }

    func testNormalizeKeepsHttps() {
        XCTAssertEqual(
            AppConfig.normalize("https://cron.example.org").absoluteString,
            "https://cron.example.org"
        )
    }

    /// 关键约束：不得自动升级 http→https（自托管纯 http 部署依赖此行为）。
    func testNormalizeKeepsPlainHttp() {
        let url = AppConfig.normalize("http://192.168.1.10:8787/")
        XCTAssertEqual(url.absoluteString, "http://192.168.1.10:8787")
        XCTAssertEqual(url.scheme, "http")
    }

    func testGetBaseURLFallsBackWhenUnset() {
        let store = SharedStore(groupStore: nil, fallback: UserDefaults(suiteName: #function)!)
        XCTAssertEqual(AppConfig.getBaseURL(store: store), AppConfig.defaultBaseURL)
    }
}
