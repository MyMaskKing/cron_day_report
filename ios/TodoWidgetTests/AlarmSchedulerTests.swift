import XCTest
@testable import TodoWidget

final class AlarmSchedulerTests: XCTestCase {

    // MARK: - 触发时刻

    func testTriggerDateMapsMinuteToHourAndMinute() {
        let date = AlarmRules.triggerDate(dueDate: "2026-12-25", minute: 20 * 60 + 30)
        let components = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date!)
        XCTAssertEqual(components.year, 2026)
        XCTAssertEqual(components.month, 12)
        XCTAssertEqual(components.day, 25)
        XCTAssertEqual(components.hour, 20)
        XCTAssertEqual(components.minute, 30)
        XCTAssertEqual(components.second, 0)
    }

    func testTriggerDateNilForInvalidDate() {
        XCTAssertNil(AlarmRules.triggerDate(dueDate: "12-25", minute: 0))
        XCTAssertNil(AlarmRules.triggerDate(dueDate: "", minute: 0))
    }

    // MARK: - 校验顺序（逐句对齐 Android 中文文案）

    func testValidationErrorOrderAndCopy() {
        let future = Date().addingTimeInterval(3600)
        XCTAssertEqual(
            AlarmRules.validationError(notificationsAuthorized: false, todoID: "1", title: "t",
                                       minute: 0, triggerDate: future, now: Date()),
            "请先在系统设置中允许精确闹钟"
        )
        XCTAssertEqual(
            AlarmRules.validationError(notificationsAuthorized: true, todoID: "  ", title: "t",
                                       minute: 0, triggerDate: future, now: Date()),
            "任务标识无效"
        )
        XCTAssertEqual(
            AlarmRules.validationError(notificationsAuthorized: true, todoID: "1", title: "",
                                       minute: 0, triggerDate: future, now: Date()),
            "任务标题不能为空"
        )
        XCTAssertEqual(
            AlarmRules.validationError(notificationsAuthorized: true, todoID: "1", title: "t",
                                       minute: 1440, triggerDate: future, now: Date()),
            "闹钟时间无效"
        )
        XCTAssertEqual(
            AlarmRules.validationError(notificationsAuthorized: true, todoID: "1", title: "t",
                                       minute: -1, triggerDate: future, now: Date()),
            "闹钟时间无效"
        )
        XCTAssertEqual(
            AlarmRules.validationError(notificationsAuthorized: true, todoID: "1", title: "t",
                                       minute: 0, triggerDate: nil, now: Date()),
            "截止日期无效"
        )
        let past = Date().addingTimeInterval(-60)
        XCTAssertEqual(
            AlarmRules.validationError(notificationsAuthorized: true, todoID: "1", title: "t",
                                       minute: 0, triggerDate: past, now: Date()),
            "提醒时间已过，请重新选择时间"
        )
        XCTAssertNil(
            AlarmRules.validationError(notificationsAuthorized: true, todoID: "1", title: "t",
                                       minute: 0, triggerDate: future, now: Date())
        )
    }

    // MARK: - 完成目标展开

    func testCompleteTargetIdsChildDuePicksEarliestPendingChild() {
        let alarm = StoredTaskAlarm(
            baseUrl: "https://x", todoId: "10", title: "父", dueDate: "2026-12-25",
            minute: 60, requestCode: 30000,
            children: [
                TaskAlarmChild(id: "101", title: "已完成", dueDate: "2026-12-20", done: true),
                TaskAlarmChild(id: "102", title: "无日期", dueDate: nil, done: false),
                TaskAlarmChild(id: "103", title: "最早", dueDate: "2026-12-21", done: false),
                TaskAlarmChild(id: "104", title: "较晚", dueDate: "2026-12-22", done: false)
            ],
            childDue: true
        )
        XCTAssertEqual(AlarmRules.completeTargetIds(alarm), [103])
    }

    func testCompleteTargetIdsChildDueWithoutPendingReturnsEmpty() {
        let alarm = StoredTaskAlarm(
            baseUrl: "https://x", todoId: "10", title: "父", dueDate: "2026-12-25",
            minute: 60, requestCode: 30000,
            children: [TaskAlarmChild(id: "101", title: "全完成", dueDate: nil, done: true)],
            childDue: true
        )
        XCTAssertEqual(AlarmRules.completeTargetIds(alarm), [])
    }

    func testCompleteTargetIdsReturnsAllPendingChildrenOrSelf() {
        let withChildren = StoredTaskAlarm(
            baseUrl: "https://x", todoId: "10", title: "父", dueDate: "2026-12-25",
            minute: 60, requestCode: 30000,
            children: [
                TaskAlarmChild(id: "101", title: "a", dueDate: nil, done: false),
                TaskAlarmChild(id: "102", title: "b", dueDate: nil, done: true),
                TaskAlarmChild(id: "103", title: "c", dueDate: nil, done: false)
            ]
        )
        XCTAssertEqual(AlarmRules.completeTargetIds(withChildren), [101, 103])

        let solo = StoredTaskAlarm(
            baseUrl: "https://x", todoId: "10", title: "独立", dueDate: "2026-12-25",
            minute: 60, requestCode: 30000
        )
        XCTAssertEqual(AlarmRules.completeTargetIds(solo), [10])

        let snooze = StoredTaskAlarm(
            baseUrl: "https://x", todoId: "__snooze__10", title: "贪睡", dueDate: "2026-12-25",
            minute: 60, requestCode: 30001
        )
        XCTAssertEqual(AlarmRules.completeTargetIds(snooze), [10])

        let nonNumeric = StoredTaskAlarm(
            baseUrl: "https://x", todoId: "abc", title: "测试闹钟", dueDate: "2026-12-25",
            minute: 60, requestCode: 30002
        )
        XCTAssertEqual(AlarmRules.completeTargetIds(nonNumeric), [])
    }

    // MARK: - 贪睡前缀

    func testSnoozePrefixHelpers() {
        let snoozeID = AlarmRules.snoozeTodoID(originalTodoID: "10")
        XCTAssertEqual(snoozeID, "__snooze__10")
        XCTAssertTrue(AlarmRules.isSnooze(StoredTaskAlarm(
            baseUrl: "https://x", todoId: snoozeID, title: "t", dueDate: "2026-12-25",
            minute: 0, requestCode: 1
        )))
        XCTAssertEqual(AlarmRules.stripSnooze(snoozeID), "10")
    }

    // MARK: - 存储

    func testAlarmStoreUpsertFindRemoveAndRequestCode() {
        let store = AlarmStore(store: DictionaryStore())
        let baseUrl = "https://cron.example"
        let first = store.upsert(baseUrl: baseUrl, todoId: "1", title: "任务一",
                                 dueDate: "2026-12-25", minute: 60)
        XCTAssertEqual(first.requestCode, 30000)
        XCTAssertEqual(first.key, StoredTaskAlarm.taskAlarmKey(baseUrl: baseUrl, todoId: "1"))

        let second = store.upsert(baseUrl: baseUrl, todoId: "2", title: "任务二",
                                  dueDate: "2026-12-26", minute: 120)
        XCTAssertEqual(second.requestCode, 30001)

        // 同 key 覆盖保留 requestCode、更新字段
        let updated = store.upsert(baseUrl: baseUrl, todoId: "1", title: "任务一改",
                                   dueDate: "2026-12-27", minute: 180)
        XCTAssertEqual(updated.requestCode, 30000)
        XCTAssertEqual(updated.title, "任务一改")
        XCTAssertEqual(store.list().count, 2)

        XCTAssertEqual(store.find(key: first.key)?.minute, 180)
        store.remove(key: first.key)
        XCTAssertNil(store.find(key: first.key))
        XCTAssertEqual(store.list().count, 1)
    }

    func testAlarmStorePersistsAcrossInstances() {
        let backing = DictionaryStore()
        let store1 = AlarmStore(store: backing)
        _ = store1.upsert(baseUrl: "https://x", todoId: "9", title: "持久",
                          dueDate: "2026-12-25", minute: 0)
        let store2 = AlarmStore(store: backing)
        XCTAssertEqual(store2.list().first?.todoId, "9")
        XCTAssertEqual(store2.list().first?.requestCode, 30000)
    }
}

/// 内存版 SharedStoring，供不依赖 App Group/UserDefaults 的单测使用。
private final class DictionaryStore: SharedStoring {
    var groupAvailable = true
    private var strings: [String: String] = [:]
    private var ints: [String: Int] = [:]
    private var doubles: [String: Double] = [:]
    private var bools: [String: Bool] = [:]
    private var datas: [String: Data] = [:]

    func string(_ key: String) -> String? { strings[key] }
    func set(_ value: String?, for key: String) { strings[key] = value }
    func integer(_ key: String) -> Int { ints[key] ?? 0 }
    func set(_ value: Int, for key: String) { ints[key] = value }
    func double(_ key: String) -> Double { doubles[key] ?? 0 }
    func set(_ value: Double, for key: String) { doubles[key] = value }
    func bool(_ key: String) -> Bool { bools[key] ?? false }
    func set(_ value: Bool, for key: String) { bools[key] = value }
    func data(_ key: String) -> Data? { datas[key] }
    func set(_ data: Data?, for key: String) { datas[key] = data }
    func remove(_ key: String) {
        strings.removeValue(forKey: key)
        ints.removeValue(forKey: key)
        doubles.removeValue(forKey: key)
        bools.removeValue(forKey: key)
        datas.removeValue(forKey: key)
    }
}
