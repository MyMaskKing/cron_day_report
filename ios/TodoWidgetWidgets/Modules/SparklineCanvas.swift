import SwiftUI

/// SwiftUI Canvas 曲线图，替代 Android Bitmap 方案（WidgetArt.sparkBitmap）。
/// 几何换算全部在 `SparklineGeometry` 纯函数内，可单测；本视图只负责绘制。
struct SparklineCanvas: View {
    let values: [Double]
    let color: Color
    /// 末点描边色（传卡片底色，使圆点与背景分离）
    let dotStroke: Color
    var showAvg: Bool = false
    var showArea: Bool = false
    var tiny: Bool = false

    private var lineWidth: CGFloat { tiny ? 1.4 : 2 }
    private var dotRadius: CGFloat { tiny ? 2 : 3.2 }

    var body: some View {
        Canvas { context, size in
            let points = SparklineGeometry.normalize(values: values, size: size, padding: 2)
            guard points.count >= 2 else { return }
            let cgPoints = points.map { CGPoint(x: $0.x, y: $0.y) }

            // 面积填充（同色 14% alpha，铺到画布底边）
            if showArea {
                var areaPath = Path()
                areaPath.move(to: CGPoint(x: cgPoints[0].x, y: size.height))
                cgPoints.forEach { areaPath.addLine(to: $0) }
                areaPath.addLine(to: CGPoint(x: cgPoints[cgPoints.count - 1].x, y: size.height))
                areaPath.closeSubpath()
                context.fill(areaPath, with: .color(color.opacity(0.14)))
            }

            // 均值虚线（alpha 140/255，4 实 3 虚）
            if showAvg, let avgY = SparklineGeometry.averageY(values: values, size: size, padding: 2) {
                var dashPath = Path()
                dashPath.move(to: CGPoint(x: 2, y: avgY))
                dashPath.addLine(to: CGPoint(x: size.width - 2, y: avgY))
                context.stroke(
                    dashPath,
                    with: .color(color.opacity(140.0 / 255.0)),
                    style: StrokeStyle(lineWidth: 1, dash: [4, 3])
                )
            }

            // 折线
            var linePath = Path()
            linePath.move(to: cgPoints[0])
            cgPoints.dropFirst().forEach { linePath.addLine(to: $0) }
            context.stroke(
                linePath,
                with: .color(color),
                style: StrokeStyle(lineWidth: lineWidth, lineCap: .round, lineJoin: .round)
            )

            // 末点高亮：外圈描边 + 内芯实色
            if let last = cgPoints.last {
                context.fill(
                    Circle().path(in: CGRect(
                        x: last.x - dotRadius - 1.2, y: last.y - dotRadius - 1.2,
                        width: (dotRadius + 1.2) * 2, height: (dotRadius + 1.2) * 2
                    )),
                    with: .color(dotStroke)
                )
                context.fill(
                    Circle().path(in: CGRect(
                        x: last.x - dotRadius, y: last.y - dotRadius,
                        width: dotRadius * 2, height: dotRadius * 2
                    )),
                    with: .color(color)
                )
            }
        }
    }
}
