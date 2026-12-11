import Foundation

/// 统一编解码器：蛇形转驼峰，配合 `@DecodableDefault` 实现与 Android 一致的宽松解码。
enum JSONCoders {
    static let apiDecoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }()

    static let apiEncoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        return encoder
    }()
}
