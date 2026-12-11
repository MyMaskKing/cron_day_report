import XCTest
import CoreGraphics
@testable import TodoWidget

final class SparklineTests: XCTestCase {
    private let size = CGSize(width: 100, height: 40)
    private let padding: CGFloat = 2

    func testEmptyValuesProduceNoPoints() {
        XCTAssertEqual(SparklineGeometry.normalize(values: [], size: size), [])
        XCTAssertNil(SparklineGeometry.averageY(values: [], size: size))
    }

    func testSinglePointSitsAtStartAndVerticalMiddle() {
        let points = SparklineGeometry.normalize(values: [10], size: size, padding: padding)
        XCTAssertEqual(points.count, 1)
        XCTAssertEqual(points[0].x, padding, accuracy: 0.001)
        XCTAssertEqual(points[0].y, 20, accuracy: 0.001)
    }

    func testTwoPointsSpanFullWidth() {
        let points = SparklineGeometry.normalize(values: [0, 10], size: size, padding: padding)
        XCTAssertEqual(points[0].x, padding, accuracy: 0.001)
        XCTAssertEqual(points[1].x, 98, accuracy: 0.001)
        // 最小值在底部、最大值在顶部
        XCTAssertEqual(points[0].y, 38, accuracy: 0.001)
        XCTAssertEqual(points[1].y, 2, accuracy: 0.001)
    }

    func testEqualValuesDoNotDivideByZeroAndStayMiddle() {
        let points = SparklineGeometry.normalize(values: [5, 5, 5], size: size, padding: padding)
        XCTAssertEqual(points.map(\.y), Array(repeating: CGFloat(20), count: 3))
        let avgY = SparklineGeometry.averageY(values: [5, 5], size: size, padding: padding)
        XCTAssertEqual(avgY ?? 0, 20, accuracy: 0.001)
    }

    func testXPositionsEvenlyDistributed() {
        let points = SparklineGeometry.normalize(values: [1, 2, 3], size: size, padding: padding)
        XCTAssertEqual(points.count, 3)
        XCTAssertEqual(points[0].x, 2, accuracy: 0.001)
        XCTAssertEqual(points[1].x, 50, accuracy: 0.001)
        XCTAssertEqual(points[2].x, 98, accuracy: 0.001)
    }
}
