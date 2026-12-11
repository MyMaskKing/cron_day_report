import WidgetKit
import SwiftUI

/// 时间线条目
struct TodoTimelineEntry: TimelineEntry {
    let date: Date
    let frame: TodoWidgetFrame

    static func placeholder() -> TodoTimelineEntry {
        let config = TodoWidgetConfig()
        let sample = TodoWidgetResponse(
            success: true,
            ownerName: "示例",
            today: nil,
            stats: WidgetStats(),
            groups: [
                WidgetGroup(
                    id: 1,
                    title: "示例任务组",
                    children: [WidgetItem(id: 2, title: "这是一条待办")]
                )
            ],
            tomorrowGroups: []
        )
        return TodoTimelineEntry(
            date: Date(),
            frame: TodoWidgetFrame(
                ready: true, data: sample, failed: false,
                failedMessage: "", updated: Date(), config: config
            )
        )
    }
}

/// 待办小组件时间线提供者。15 分钟仅为建议值，实际刷新受系统预算约束。
/// AppIntents 配置（非 INIntent）必须用 AppIntentTimelineProvider，iOS 17+。
struct TodoTimelineProvider: AppIntentTimelineProvider {
    typealias Entry = TodoTimelineEntry
    typealias Intent = TodoWidgetConfigurationIntent

    func placeholder(in context: Context) -> TodoTimelineEntry {
        TodoTimelineEntry.placeholder()
    }

    // AppIntentTimelineProvider 要求的方法基础名为 snapshot/timeline（旧 IntentTimelineProvider 带 get 前缀）
    func snapshot(for intent: Intent, in context: Context) async -> Entry {
        if context.isPreview {
            return TodoTimelineEntry.placeholder()
        }
        return await makeEntry(intent: intent)
    }

    func timeline(for intent: Intent, in context: Context) async -> Timeline<Entry> {
        let entry = await makeEntry(intent: intent)
        // 对齐 Android 15 分钟周期；系统预算可能拉长实际间隔，不保证准点
        let nextRefresh = Date().addingTimeInterval(15 * 60)
        return Timeline(entries: [entry], policy: .after(nextRefresh))
    }

    private func makeEntry(intent: Intent) async -> Entry {
        let store = SharedStore()
        let config = TodoWidgetConfig(intent: intent, store: store)
        let loader = TodoWidgetLoader(api: URLSessionAPIClient(), store: store)
        let frame = await loader.load(config: config)
        return TodoTimelineEntry(date: Date(), frame: frame)
    }
}
