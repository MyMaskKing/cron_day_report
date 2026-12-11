import Foundation

/// 宽松解码支撑：对齐 kotlinx.serialization 的 `ignoreUnknownKeys + coerceInputValues + 默认值`。
/// Swift 合成 Codable 对带默认值的非可选属性在键缺失时仍抛 keyNotFound，
/// 故用属性包装器统一「解码失败/键缺失/显式 null」时回退默认值，旧后端不下发新字段不崩。
protocol DecodableDefaultSource {
    associatedtype Value: Decodable
    static var defaultValue: Value { get }
}

@propertyWrapper
struct DecodableDefault<Source: DecodableDefaultSource>: Decodable {
    var wrappedValue: Source.Value

    init(wrappedValue: Source.Value) {
        self.wrappedValue = wrappedValue
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        // null、类型不符、键缺失任一情况都回退默认值
        wrappedValue = (try? container.decode(Source.Value.self)) ?? Source.defaultValue
    }
}

// 条件遵守：仅当包装值本身可编码时该 wrapper 才可编码（纯解码模型不被拖累）
extension DecodableDefault: Encodable where Source.Value: Encodable {
    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(wrappedValue)
    }
}

enum DefaultSources {
    enum EmptyString: DecodableDefaultSource {
        static let defaultValue = ""
    }
    enum ZeroInt: DecodableDefaultSource {
        static let defaultValue = 0
    }
    enum ZeroDouble: DecodableDefaultSource {
        static let defaultValue = 0.0
    }
    enum False: DecodableDefaultSource {
        static let defaultValue = false
    }
    enum EmptyArray<T: Decodable>: DecodableDefaultSource {
        static var defaultValue: [T] { [] }
    }
}

typealias DefaultString = DecodableDefault<DefaultSources.EmptyString>
typealias DefaultInt = DecodableDefault<DefaultSources.ZeroInt>
typealias DefaultDouble = DecodableDefault<DefaultSources.ZeroDouble>
typealias DefaultFalse = DecodableDefault<DefaultSources.False>
typealias DefaultArray<T: Decodable> = DecodableDefault<DefaultSources.EmptyArray<T>>
