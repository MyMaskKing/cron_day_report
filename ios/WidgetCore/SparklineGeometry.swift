import Foundation
import CoreGraphics

/// 曲线几何换算纯函数：把数值数组映射为绘制区域内的点集，可单测。
/// SwiftUI Canvas 只负责连线/填充，不掺数值计算。
enum SparklineGeometry {
    struct Point: Equatable {
        let x: CGFloat
        let y: CGFloat
    }

    /// - Parameters:
    ///   - values: 按时间升序的数值
    ///   - size: 绘制区域尺寸
    ///   - padding: 四周留边
    static func normalize(values: [Double], size: CGSize, padding: CGFloat = 2) -> [Point] {
        guard !values.isEmpty else { return [] }
        let drawWidth = max(0, size.width - padding * 2)
        let drawHeight = max(0, size.height - padding * 2)
        let minValue = values.min() ?? 0
        let maxValue = values.max() ?? 0
        let range = maxValue - minValue

        if values.count == 1 {
            // 单点置于水平起点、垂直中线
            return [Point(x: padding, y: padding + drawHeight / 2)]
        }

        let stepX = drawWidth / CGFloat(values.count - 1)
        return values.enumerated().map { index, value in
            let x = padding + stepX * CGFloat(index)
            // 所有值相等时统一落中线，避免除零
            let ratio = range == 0 ? 0.5 : CGFloat((value - minValue) / range)
            let y = padding + drawHeight * (1 - ratio)
            return Point(x: x, y: y)
        }
    }

    /// 均值虚线的 y 坐标
    static func averageY(values: [Double], size: CGSize, padding: CGFloat = 2) -> CGFloat? {
        guard !values.isEmpty else { return nil }
        let drawHeight = max(0, size.height - padding * 2)
        let minValue = values.min() ?? 0
        let maxValue = values.max() ?? 0
        let range = maxValue - minValue
        let avg = values.reduce(0, +) / Double(values.count)
        let ratio = range == 0 ? 0.5 : CGFloat((avg - minValue) / range)
        return padding + drawHeight * (1 - ratio)
    }
}
