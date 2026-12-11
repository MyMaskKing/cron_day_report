import XCTest
@testable import TodoWidget

final class ReminderContentTests: XCTestCase {

    // MARK: - 快照与过滤

    func testSnapshotNilWhenNotSuccessOrDateMismatch() throws {
        let stale = try decode(#"{"success":true,"today":"2026-12-10","stats":{},"groups":[]}"#)
        XCTAssertNil(ReminderContent.snapshot(data: stale, today: "2026-12-11", owner: "我"))

        let failed = try decode(#"{"success":false,"today":"2026-12-11","stats":{},"groups":[]}"#)
        XCTAssertNil(ReminderContent.snapshot(data: failed, today: "2026-12-11", owner: "我"))
    }

    func testSnapshotCountsAndGroups() throws {
        let json = """
        {
          "success": true,
          "today": "2026-12-11",
          "stats": {"today": 1, "overdue": 1, "tomorrow": 1},
          "groups": [
            {"id": 1, "collapsible": true, "title": "工作", "children": [
              {"id": 11, "title": "逾期任务", "due_label": "⚠️ 逾期 昨天", "overdue": true, "path": ["工作"]},
              {"id": 12, "title": "今日任务", "due_label": "📅 今天 18:00", "overdue": false, "path": ["工作"]},
              {"id": 13, "title": "未来任务", "due_label": "📅 后天", "overdue": false, "path": ["工作"]}
            ]},
            {"id": 2, "collapsible": false, "title": "独立任务", "children": [
              {"id": 21, "title": "独立逾期", "due_label": "⚠️ 逾期 周一", "overdue": true}
            ]}
          ],
          "tomorrow_groups": [
            {"id": 3, "collapsible": true, "title": "明日", "children": [
              {"id": 31, "title": "明日任务", "due_label": "📅 明天", "overdue": false}
            ]}
          ]
        }
        """
        let data = try decode(json)
        let snapshot = try XCTUnwrap(ReminderContent.snapshot(data: data, today: "2026-12-11", owner: "我"))

        XCTAssertEqual(snapshot.todayCount, 1)
        XCTAssertEqual(snapshot.overdueCount, 1)
        XCTAssertEqual(snapshot.tomorrowCount, 1)

        // 早档：逾期 + 今日；未来项被过滤
        let morningTitles = snapshot.morningGroups.flatMap(\.leaves).map(\.title)
        XCTAssertEqual(morningTitles, ["逾期任务", "今日任务", "独立逾期"])
        // 晚档：仅逾期
        let eveningTitles = snapshot.eveningGroups.flatMap(\.leaves).map(\.title)
        XCTAssertEqual(eveningTitles, ["逾期任务", "独立逾期"])
        // 明日组不经端上过滤
        XCTAssertEqual(snapshot.tomorrowGroups.flatMap(\.leaves).map(\.status), [.tomorrow])

        // solo 组 parent 为空串；普通叶子取 path 末级
        let solo = try XCTUnwrap(snapshot.morningGroups.first { $0.leaves.contains { $0.title == "独立逾期" } })
        XCTAssertEqual(solo.leaves.first?.parent, "")
        let workLeaf = try XCTUnwrap(snapshot.morningGroups.flatMap(\.leaves).first { $0.title == "今日任务" })
        XCTAssertEqual(workLeaf.parent, "工作")
    }

    func testLeafPass() throws {
        let overdue = WidgetItem.fixture(id: 1, title: "a", dueLabel: "⚠️ 逾期 昨天", overdue: true)
        let today = WidgetItem.fixture(id: 2, title: "b", dueLabel: "📅 今天", overdue: false)
        let future = WidgetItem.fixture(id: 3, title: "c", dueLabel: "📅 明天", overdue: false)
        XCTAssertTrue(ReminderContent.leafPass(item: overdue, evening: true))
        XCTAssertFalse(ReminderContent.leafPass(item: today, evening: true))
        XCTAssertTrue(ReminderContent.leafPass(item: overdue, evening: false))
        XCTAssertTrue(ReminderContent.leafPass(item: today, evening: false))
        XCTAssertFalse(ReminderContent.leafPass(item: future, evening: false))
    }

    // MARK: - 计数句

    func testMorningAndEveningText() {
        XCTAssertEqual(ReminderContent.morningText(todayCount: 2, overdueCount: 1),
                       "今日到期 2 件，逾期 1 件")
        XCTAssertEqual(ReminderContent.morningText(todayCount: 2, overdueCount: 0), "今日到期 2 件")
        XCTAssertEqual(ReminderContent.morningText(todayCount: 0, overdueCount: 3), "有 3 件逾期待办")
        XCTAssertNil(ReminderContent.morningText(todayCount: 0, overdueCount: 0))

        XCTAssertEqual(ReminderContent.eveningText(tomorrowCount: 2, overdueCount: 1),
                       "明日有 2 件待办；另有 1 件逾期未完成")
        XCTAssertEqual(ReminderContent.eveningText(tomorrowCount: 2, overdueCount: 0), "明日有 2 件待办")
        XCTAssertEqual(ReminderContent.eveningText(tomorrowCount: 0, overdueCount: 3), "有 3 件逾期待办")
        XCTAssertNil(ReminderContent.eveningText(tomorrowCount: 0, overdueCount: 0))
    }

    // MARK: - 明细行

    func testBuildLineFormatsDateBlockAndStripsOverduePrefix() {
        let leaf = ReminderContent.Leaf(
            title: "写周报", dueLabel: "⚠️ 逾期 昨天", parent: "工作", status: .overdue
        )
        XCTAssertEqual(
            ReminderContent.buildLine(leaf: leaf, owner: nil),
            "🔴写周报 ⇨ 昨天『工作』"
        )
        let solo = ReminderContent.Leaf(title: "取快递", dueLabel: "📅 今天", parent: "", status: .today)
        XCTAssertEqual(ReminderContent.buildLine(leaf: solo, owner: "家人"),
                       "🔵[家人] 取快递 ⇨ 今天")
        let noDate = ReminderContent.Leaf(title: "无日期", dueLabel: "", parent: "", status: .today)
        XCTAssertEqual(ReminderContent.buildLine(leaf: noDate, owner: nil), "🔵无日期")
    }

    func testLinesSortByStatusAndPrefixDots() {
        let groups = [
            ReminderContent.Group(owner: "我", leaves: [
                .init(title: "明日", dueLabel: "", parent: "", status: .tomorrow),
                .init(title: "今日", dueLabel: "", parent: "", status: .today),
                .init(title: "逾期", dueLabel: "", parent: "", status: .overdue)
            ])
        ]
        XCTAssertEqual(ReminderContent.lines(groups), ["🔴逾期", "🔵今日", "🟢明日"])
    }

    func testLinesCollapseBeyondSixAndHintCount() {
        let leaves = (1...8).map {
            ReminderContent.Leaf(title: "任务\($0)", dueLabel: "", parent: "", status: .today)
        }
        let lines = ReminderContent.lines([ReminderContent.Group(owner: "我", leaves: leaves)])
        XCTAssertEqual(lines.count, 6)
        XCTAssertEqual(lines.last, "还有 3 件，点击查看全部 ➡️")
        XCTAssertEqual(lines.first, "🔵任务1")
    }

    func testLinesShowOwnerOnlyForMultiAccount() {
        let groups = [
            ReminderContent.Group(owner: "甲", leaves: [
                .init(title: "甲任务", dueLabel: "", parent: "", status: .today)
            ]),
            ReminderContent.Group(owner: "乙", leaves: [
                .init(title: "乙任务", dueLabel: "", parent: "", status: .today)
            ])
        ]
        let lines = ReminderContent.lines(groups)
        XCTAssertEqual(lines, ["🔵[甲] 甲任务", "🔵[乙] 乙任务"])
    }

    func testEmptyGroupsProduceNoLines() {
        XCTAssertEqual(ReminderContent.lines([]), [])
    }

    // MARK: - 辅助

    private func decode(_ json: String) throws -> TodoWidgetResponse {
        try JSONCoders.apiDecoder.decode(TodoWidgetResponse.self, from: Data(json.utf8))
    }
}

private extension WidgetItem {
    /// 测试夹具：只覆盖关心的字段，其余走宽松解码默认值
    static func fixture(id: Int64, title: String, dueLabel: String, overdue: Bool) -> WidgetItem {
        let json = """
        {"id": \(id), "title": "\(title)", "due_label": "\(dueLabel)", "overdue": \(overdue)}
        """
        // swiftlint:disable:next force_try
        return try! JSONCoders.apiDecoder.decode(WidgetItem.self, from: Data(json.utf8))
    }
}
