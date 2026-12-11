import XCTest
@testable import TodoWidget

final class ModelDecodingTests: XCTestCase {

    // MARK: - 辅助

    private func loadFixture(_ name: String) -> Data {
        guard let url = Bundle(for: Self.self).url(forResource: name, withExtension: "json"),
              let data = try? Data(contentsOf: url) else {
            XCTFail("缺少 fixture：\(name).json")
            return Data()
        }
        return data
    }

    private func decode<T: Decodable>(_ type: T.Type, from data: Data) -> T? {
        try? JSONCoders.apiDecoder.decode(T.self, from: data)
    }

    // MARK: - 待办

    func testDecodeTodoFixture() throws {
        let resp = try JSONCoders.apiDecoder.decode(TodoWidgetResponse.self, from: loadFixture("todo"))
        XCTAssertTrue(resp.success)
        XCTAssertEqual(resp.ownerName, "小明")
        XCTAssertEqual(resp.stats.overdue, 1)
        XCTAssertEqual(resp.groups.count, 2)

        let first = resp.groups[0]
        XCTAssertEqual(first.id, 100)
        XCTAssertTrue(first.shared)
        XCTAssertEqual(first.children.count, 2)
        XCTAssertEqual(first.children[1].dueLabel, "逾期 1 天")
        XCTAssertTrue(first.children[1].overdue)
        XCTAssertEqual(first.children[0].path, ["季度报告"])

        XCTAssertEqual(resp.tomorrowGroups.count, 1)
        XCTAssertEqual(resp.tomorrowGroups[0].children.first?.title, "预约体检")
    }

    /// 旧后端最小响应：缺字段全部回退默认值，不抛错。
    func testDecodeTodoEmptyObjectUsesDefaults() throws {
        let resp = try JSONCoders.apiDecoder.decode(TodoWidgetResponse.self, from: Data("{}".utf8))
        XCTAssertFalse(resp.success)
        XCTAssertNil(resp.ownerName)
        XCTAssertTrue(resp.groups.isEmpty)
        XCTAssertEqual(resp.stats.total, 0)
        XCTAssertTrue(resp.tomorrowGroups.isEmpty)
    }

    /// 后端新增未知字段时旧版 App 忽略不崩。
    func testDecodeIgnoresUnknownFields() throws {
        let json = """
        { "success": true, "future_field": { "nested": [1, 2] }, "groups": [] }
        """.data(using: .utf8)!
        let resp = try JSONCoders.apiDecoder.decode(TodoWidgetResponse.self, from: json)
        XCTAssertTrue(resp.success)
        XCTAssertTrue(resp.groups.isEmpty)
    }

    // MARK: - 体重

    func testDecodeWeightFixture() throws {
        let resp = try JSONCoders.apiDecoder.decode(WeightWidgetResponse.self, from: loadFixture("weight"))
        XCTAssertEqual(resp.unit, "jin")
        XCTAssertEqual(resp.addPath, "/w/abc123")
        XCTAssertEqual(resp.members.count, 2)
        XCTAssertTrue(resp.members[0].isSelf)
        XCTAssertTrue(resp.members[0].filledToday)
        XCTAssertNil(resp.members[1].addPath)

        XCTAssertEqual(resp.series.count, 2)
        XCTAssertEqual(resp.series[0].points.count, 2)
        XCTAssertEqual(resp.series[0].points[1].weight, 70.2, accuracy: 0.0001)
        let delta = try XCTUnwrap(resp.series[0].delta)
        XCTAssertEqual(delta, -0.3, accuracy: 0.0001)
        // 无记录成员的可选值为 nil、点集为空
        XCTAssertNil(resp.series[1].latestWeight)
        XCTAssertTrue(resp.series[1].points.isEmpty)
    }

    // MARK: - 基金

    func testDecodeFundFixture() throws {
        let resp = try JSONCoders.apiDecoder.decode(FundWidgetResponse.self, from: loadFixture("fund"))
        XCTAssertEqual(resp.totals.value, 10800.5, accuracy: 0.0001)
        let profitDelta = try XCTUnwrap(resp.profitDelta)
        XCTAssertEqual(profitDelta, 120.25, accuracy: 0.0001)
        XCTAssertEqual(resp.holdings.count, 1)
        let h = resp.holdings[0]
        XCTAssertEqual(h.code, "000001")
        XCTAssertEqual(h.gszzl, 1.23, accuracy: 0.0001)
        XCTAssertFalse(h.navStale)
        XCTAssertEqual(h.weightPct, 100.0, accuracy: 0.0001)
        XCTAssertEqual(resp.signal, "可加仓")
    }

    // MARK: - 资产

    func testDecodeAssetFixture() throws {
        let resp = try JSONCoders.apiDecoder.decode(AssetWidgetResponse.self, from: loadFixture("asset"))
        XCTAssertEqual(resp.month, "2026-12")
        XCTAssertEqual(resp.latest.netWorth, 48000.0, accuracy: 0.0001)
        let netWorthChange = try XCTUnwrap(resp.netWorthChange)
        XCTAssertEqual(netWorthChange, 1500.0, accuracy: 0.0001)
        let progress = try XCTUnwrap(resp.goal?.progress)
        XCTAssertEqual(progress, 48.0, accuracy: 0.0001)
        XCTAssertEqual(resp.typeTotals.count, 2)
        XCTAssertEqual(resp.typeTotals[0].type, "bank")
    }

    func testDecodeAssetWithoutGoal() throws {
        let json = """
        { "success": true, "latest": {}, "net_series": [], "type_totals": [] }
        """.data(using: .utf8)!
        let resp = try JSONCoders.apiDecoder.decode(AssetWidgetResponse.self, from: json)
        XCTAssertNil(resp.goal)
        XCTAssertEqual(resp.latest.assets, 0)
        XCTAssertTrue(resp.netSeries.isEmpty)
    }

    // MARK: - 模块枚举

    func testWidgetModuleContracts() {
        XCTAssertEqual(WidgetModule.weight.rawValue, "weight")
        XCTAssertEqual(WidgetModule.weight.prefix, "wgt_")
        XCTAssertEqual(WidgetModule.fund.prefix, "fnd_")
        XCTAssertEqual(WidgetModule.asset.prefix, "ast_")
        XCTAssertEqual(WidgetModule.fund.authPath, "/api/fund-widget")
        XCTAssertEqual(WidgetModule.asset.publicPath, "/api/public/asset-widget/")
        XCTAssertEqual(WidgetModule.allCases.count, 3)
    }
}
