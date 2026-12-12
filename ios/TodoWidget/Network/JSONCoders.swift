import Foundation

/// 统一编解码器：蛇形转驼峰。宽松解码（缺键/ null 回退默认值）由各模型在
/// extension 手写 init(from:) + decodeIfPresent 实现——本工具链下 property wrapper
/// 与带默认值属性缺键均抛 keyNotFound，详见 TodoModels/WidgetModels。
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
