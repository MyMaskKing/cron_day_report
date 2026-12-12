import Foundation
import WidgetKit

/// 补偿队列项：持久化于 SharedStore，App 冷启动/回前台/后台刷新时重试。
/// 服务端勾选与提醒动作均幂等（重复任务 duplicated 兜底），重试安全。
struct RetryItem: Codable, Equatable {
    /// 去重身份：reminder:<action> / alarm:<根 todoId>
    let itemID: String
    let kind: Kind
    /// kind=.reminder 时的动作（complete/tomorrow）
    var reminderAction: String?
    /// kind=.alarmComplete 时的闹钟全量快照（蛇形 JSON，drain 时重新展开目标 id）
    var alarmJSON: String?
    /// 入队时间（epoch 秒），仅用于诊断
    let enqueuedAt: TimeInterval

    enum Kind: String, Codable {
        case reminder
        case alarmComplete
    }
}

/// 断网补偿队列：承接每日提醒动作与闹钟完成动作的失败重试。
/// 去重口径对齐 Android：提醒按动作名、闹钟按根 todoId（贪睡去前缀），同身份只保留最早一项。
@MainActor
final class RetryQueue: ReminderRetryQueuing, AlarmCompleteQueuing {
    static let shared = RetryQueue()

    private let store: SharedStoring
    private let api: APIClienting

    init(store: SharedStoring = SharedStore(),
         api: APIClienting = URLSessionAPIClient()) {
        self.store = store
        self.api = api
    }

    // MARK: - 入队（协议入口，调用点均在 MainActor）

    func enqueueReminderAction(_ action: ReminderAction) {
        enqueue(RetryItem(
            itemID: "reminder:\(action.rawValue)",
            kind: .reminder,
            reminderAction: action.rawValue,
            alarmJSON: nil,
            enqueuedAt: Date().timeIntervalSince1970
        ))
    }

    func enqueueAlarmComplete(alarm: StoredTaskAlarm) {
        guard let snapshot = (try? JSONCoders.apiEncoder.encode(alarm))
            .flatMap({ String(data: $0, encoding: .utf8) }) else { return }
        let rootID = AlarmRules.stripSnooze(alarm.todoId)
        enqueue(RetryItem(
            itemID: "alarm:\(rootID)",
            kind: .alarmComplete,
            reminderAction: nil,
            alarmJSON: snapshot,
            enqueuedAt: Date().timeIntervalSince1970
        ))
    }

    /// 当前队列快照（测试与诊断用）
    func items() -> [RetryItem] {
        load()
    }

    // MARK: - 重试

    /// 逐项处理：成功移除、网络/5xx 保留、4xx 永久失败移除；sid 缺失整体保留等下次登录。
    func drainNow() async {
        var pending = load()
        guard !pending.isEmpty else { return }
        let sid = store.string(SharedKey.sid) ?? ""
        guard !sid.isEmpty else { return }

        var changed = false
        for item in pending {
            let outcome = await process(item, sid: sid)
            switch outcome {
            case .succeeded, .permanentFailure:
                pending.removeAll { $0.itemID == item.itemID }
                changed = true
            case .retryable:
                break
            }
        }
        if changed {
            save(pending)
            WidgetCenter.shared.reloadAllTimelines()
        }
    }

    // MARK: - 私有

    /// 端内持久化专用 codec：RetryItem 是本地补偿队列、非网络 DTO，用默认 camelCase 编解码。
    /// 不能用 JSONCoders.api（snake 策略）——convertFromSnakeCase 对连续大写缩写
    /// （itemID/alarmJSON）往返不对称：编码 item_id 后解码只还原成 itemId，恒抛 keyNotFound。
    private enum PersistenceCodec {
        static let encoder = JSONEncoder()
        static let decoder = JSONDecoder()
    }

    private enum Outcome {
        case succeeded
        case retryable
        case permanentFailure
    }

    private func process(_ item: RetryItem, sid: String) async -> Outcome {
        switch item.kind {
        case .reminder:
            guard let raw = item.reminderAction, let action = ReminderAction(rawValue: raw) else {
                return .permanentFailure
            }
            do {
                let response = try await api.reminderAction(
                    baseURL: AppConfig.getBaseURL(store: store),
                    sid: sid, token: "", action: action
                )
                return response.success ? .succeeded : .retryable
            } catch {
                return classify(error)
            }
        case .alarmComplete:
            guard let json = item.alarmJSON,
                  let data = json.data(using: .utf8),
                  let alarm = try? JSONCoders.apiDecoder.decode(StoredTaskAlarm.self, from: data) else {
                return .permanentFailure
            }
            let targetIDs = AlarmRules.completeTargetIds(alarm)
            guard !targetIDs.isEmpty else { return .permanentFailure }
            let baseURL = URL(string: alarm.baseUrl) ?? AppConfig.getBaseURL(store: store)
            var anyRetryable = false
            for id in targetIDs {
                do {
                    _ = try await api.markDone(baseURL: baseURL, sid: sid, token: "", todoID: id)
                } catch {
                    switch classify(error) {
                    case .permanentFailure: continue
                    case .retryable, .succeeded: anyRetryable = true
                    }
                }
            }
            return anyRetryable ? .retryable : .succeeded
        }
    }

    /// 4xx 永久失败不重试；网络错误/5xx 保留队列
    private func classify(_ error: Error) -> Outcome {
        if let apiError = error as? APIError,
           case let .http(status, _, _, _) = apiError,
           (400...499).contains(status) {
            return .permanentFailure
        }
        return .retryable
    }

    private func enqueue(_ item: RetryItem) {
        var current = load()
        // 同身份去重：保留最早入队项，丢弃新请求（服务端幂等，双保险）
        guard !current.contains(where: { $0.itemID == item.itemID }) else { return }
        current.append(item)
        save(current)
        AppLog.d("Retry", "补偿队列入队：\(item.itemID)，当前 \(current.count) 项")
    }

    private func load() -> [RetryItem] {
        guard let data = store.data(SharedKey.retryQueue) else { return [] }
        return (try? PersistenceCodec.decoder.decode([RetryItem].self, from: data)) ?? []
    }

    private func save(_ items: [RetryItem]) {
        guard let data = try? PersistenceCodec.encoder.encode(items) else { return }
        store.set(data, for: SharedKey.retryQueue)
    }
}
