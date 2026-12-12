import XCTest
@testable import TodoWidget

/// 临时行为探针：实证 Swift 5.9 合成器对 property wrapper 宽松解码的真实行为。
/// 全部 do-catch 不 fail，用 PROBE_RESULT 打印每种写法对「缺键 {}」与「完整 JSON」的表现，
/// 定位 DecodableDefault 缺键抛 keyNotFound 的根因后删除本文件。
final class ProbeDecodingTests: XCTestCase {

    // A：当前工程写法——wrapper + 属性显式默认值
    private struct ProbeA: Decodable {
        @DefaultFalse var flag: Bool = false
        @DefaultArray var items: [String] = []
    }

    // B：去掉属性默认值，仅靠 wrapper（对照默认值是否是触发点）
    private struct ProbeB: Decodable {
        @DefaultFalse var flag: Bool
    }

    // C：普通可选属性（语言基准，缺键必然不抛）
    private struct ProbeC: Decodable {
        var flag: Bool?
    }

    // D：手写 init(from:) + decodeIfPresent（确定性兜底基准）
    private struct ProbeD: Decodable {
        var flag: Bool
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            flag = try c.decodeIfPresent(Bool.self, forKey: .flag) ?? false
        }
        enum CodingKeys: String, CodingKey { case flag }
    }

    private func attempt<T: Decodable>(_ type: T.Type, _ json: String) -> String {
        do {
            _ = try JSONCoders.apiDecoder.decode(T.self, from: Data(json.utf8))
            return "OK"
        } catch {
            return "THROW(\(String(describing: error).prefix(60)))"
        }
    }

    func testWrapperFallbackBehaviors() {
        print("PROBE_RESULT A empty=\(attempt(ProbeA.self, "{}")) full=\(attempt(ProbeA.self, #"{"flag":true,"items":[]}"#))")
        print("PROBE_RESULT B empty=\(attempt(ProbeB.self, "{}")) full=\(attempt(ProbeB.self, #"{"flag":true}"#))")
        print("PROBE_RESULT C empty=\(attempt(ProbeC.self, "{}")) full=\(attempt(ProbeC.self, #"{"flag":true}"#))")
        print("PROBE_RESULT D empty=\(attempt(ProbeD.self, "{}")) full=\(attempt(ProbeD.self, #"{"flag":true}"#))")
    }
}
