import XCTest
@testable import TodoWidget

/// 临时行为探针（第二轮）：确定最小改动的宽松解码方案。
/// 第一轮已证：singleValue 形态的 property wrapper 缺键必抛 keyNotFound（A/B 均 THROW）。
/// 本轮验证「普通存储属性 + 默认值」由编译器合成 decodeIfPresent 兜底是否可靠，
/// 以及显式 null 的行为，据此决定能否用「删 wrapper 注解、保留默认值」机械替换 88 处。
final class ProbeDecodingTests: XCTestCase {

    // 普通存储属性 + 默认值（拟议方案的目标形态）
    private struct Plain: Decodable {
        var flag: Bool = false
        var name: String = ""
        var count: Int = 0
        var items: [String] = []
    }

    // 嵌套模型默认值（对齐 WidgetStats 场景）
    private struct Inner: Decodable {
        var total: Int = 0
    }
    private struct Outer: Decodable {
        var inner: Inner = Inner()
        var groups: [Inner] = []
    }

    // 合成 init 的 wrapper（无自定义 decoder init）+ 属性默认值，对照 wrapper 是否还有救
    @propertyWrapper
    struct SynthWrap<T: Decodable>: Decodable {
        var wrappedValue: T
        init(wrappedValue: T) { self.wrappedValue = wrappedValue }
    }
    private struct WrappedSynth: Decodable {
        @SynthWrap var flag: Bool = false
    }

    private func attempt<T: Decodable>(_ type: T.Type, _ json: String) -> String {
        do {
            _ = try JSONCoders.apiDecoder.decode(T.self, from: Data(json.utf8))
            return "OK"
        } catch {
            return "THROW(\(String(describing: error).prefix(50)))"
        }
    }

    func testPlainDefaultFallback() {
        print("PROBE2 plain empty=\(attempt(Plain.self, "{}"))")
        print("PROBE2 plain null=\(attempt(Plain.self, #"{"flag":null,"name":null,"count":null,"items":null}"#))")
        print("PROBE2 plain full=\(attempt(Plain.self, #"{"flag":true,"name":"x","count":3,"items":["a"]}"#))")
        print("PROBE2 nested empty=\(attempt(Outer.self, "{}"))")
        print("PROBE2 nested partial=\(attempt(Outer.self, #"{"inner":{}}"#))")
        print("PROBE2 synthwrap empty=\(attempt(WrappedSynth.self, "{}"))")
    }
}
