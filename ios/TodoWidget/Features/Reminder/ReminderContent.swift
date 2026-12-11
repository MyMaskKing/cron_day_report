import Foundation

/// 每日提醒文案纯函数层，逐句对齐 Android `ReminderNotifier.kt` 的过滤/排序/拼装规则。
/// 不碰任何系统框架，全部可单测；通知投递在 `ReminderScheduler`。
enum ReminderContent {
    /// 叶子状态：ordinal 即聚拢排序优先级（逾期→今日→明日）
    enum LeafStatus: Int, Equatable {
        case overdue = 0
        case today = 1
        case tomorrow = 2
    }

    struct Leaf: Equatable {
        let title: String
        let dueLabel: String
        /// 直接上一级（path 末级，空时回退组标题）；solo 独立任务为空串
        let parent: String
        let status: LeafStatus
    }

    /// 通知分组：owner 为账号展示名，单账号时行内不渲染
    struct Group: Equatable {
        let owner: String
        let leaves: [Leaf]
    }

    struct Snapshot: Equatable {
        let date: String
        let todayCount: Int
        let overdueCount: Int
        let tomorrowCount: Int
        let morningGroups: [Group]
        let eveningGroups: [Group]
        let tomorrowGroups: [Group]
    }

    /// 通知内任务条数上限；超限前 N-1 条放任务、末行放引导
    static let maxLines = 6

    // MARK: - 快照

    /// 从一次 todo-widget 响应构建提醒快照；数据非当日或 success=false 返回 nil（对齐 Android 跳过口径）。
    static func snapshot(data: TodoWidgetResponse, today: String, owner: String) -> Snapshot? {
        guard data.success, data.today == today else { return nil }
        var morningGroups: [Group] = []
        var eveningGroups: [Group] = []
        var tomorrowGroups: [Group] = []
        for group in data.groups {
            if let g = filterGroup(group, owner: owner, evening: false) { morningGroups.append(g) }
            if let g = filterGroup(group, owner: owner, evening: true) { eveningGroups.append(g) }
        }
        for group in data.tomorrowGroups {
            tomorrowGroups.append(tomorrowGroup(group, owner: owner))
        }
        return Snapshot(
            date: today,
            todayCount: data.stats.today,
            overdueCount: data.stats.overdue,
            tomorrowCount: data.stats.tomorrow,
            morningGroups: morningGroups,
            eveningGroups: eveningGroups,
            tomorrowGroups: tomorrowGroups
        )
    }

    /// 普通 groups 的通知口径过滤：早档收逾期或今日叶子，晚档仅收逾期叶子；组内无候选则整组隐藏。
    static func filterGroup(_ group: WidgetGroup, owner: String, evening: Bool) -> Group? {
        if !group.collapsible {
            // solo 组（无子任务的独立任务，服务端回退根自身一行）：parent 留空不渲染父级
            guard let item = group.children.first, leafPass(item: item, evening: evening) else { return nil }
            let status: LeafStatus = item.overdue ? .overdue : .today
            return Group(owner: owner, leaves: [
                Leaf(title: item.title, dueLabel: item.dueLabel, parent: "", status: status)
            ])
        }
        let leaves = group.children.compactMap { item -> Leaf? in
            guard leafPass(item: item, evening: evening) else { return nil }
            let status: LeafStatus = item.overdue ? .overdue : .today
            return Leaf(
                title: item.title,
                dueLabel: item.dueLabel,
                parent: item.path.last ?? group.title,
                status: status
            )
        }
        return leaves.isEmpty ? nil : Group(owner: owner, leaves: leaves)
    }

    /// 晚档只看逾期；早档看逾期或今日（dueLabel 含「今天」，规避 all scope 混入的未来/无日期项）。
    static func leafPass(item: WidgetItem, evening: Bool) -> Bool {
        if evening { return item.overdue }
        return item.overdue || item.dueLabel.contains("今天")
    }

    /// 明日组：服务端已把叶子有效日期限定为明天，端上不再过滤，状态统一 TOMORROW。
    static func tomorrowGroup(_ group: WidgetGroup, owner: String) -> Group {
        guard group.collapsible else {
            let item = group.children.first
            return Group(owner: owner, leaves: [
                Leaf(title: item?.title ?? "", dueLabel: item?.dueLabel ?? "",
                     parent: "", status: .tomorrow)
            ])
        }
        let leaves = group.children.map {
            Leaf(title: $0.title, dueLabel: $0.dueLabel,
                 parent: $0.path.last ?? group.title, status: .tomorrow)
        }
        return Group(owner: owner, leaves: leaves)
    }

    // MARK: - 计数句

    static func morningText(todayCount: Int, overdueCount: Int) -> String? {
        if todayCount > 0 && overdueCount > 0 {
            return "今日到期 \(todayCount) 件，逾期 \(overdueCount) 件"
        }
        if todayCount > 0 { return "今日到期 \(todayCount) 件" }
        if overdueCount > 0 { return "有 \(overdueCount) 件逾期待办" }
        return nil
    }

    static func eveningText(tomorrowCount: Int, overdueCount: Int) -> String? {
        if tomorrowCount > 0 && overdueCount > 0 {
            return "明日有 \(tomorrowCount) 件待办；另有 \(overdueCount) 件逾期未完成"
        }
        if tomorrowCount > 0 { return "明日有 \(tomorrowCount) 件待办" }
        if overdueCount > 0 { return "有 \(overdueCount) 件逾期待办" }
        return nil
    }

    // MARK: - 明细行

    /// 拍平为任务行：先按状态聚拢（稳定排序保同态原序），超 maxLines 时前 N-1 行任务、末行引导；
    /// 多账号行内带 [昵称]。
    static func lines(_ groups: [Group]) -> [String] {
        guard !groups.isEmpty else { return [] }
        let multiAccount = Set(groups.map(\.owner)).count > 1
        let rows = groups.flatMap { group in
            group.leaves.map { (owner: multiAccount ? group.owner : nil, leaf: $0) }
        }
        // sortedBy 稳定保序：枚举显式做稳定排序，不依赖标准库排序稳定性
        let sorted = stableSorted(rows) { $0.leaf.status.rawValue < $1.leaf.status.rawValue }
        let lines = sorted.map { buildLine(leaf: $0.leaf, owner: $0.owner) }
        guard lines.count > maxLines else { return lines }
        let hidden = lines.count - (maxLines - 1)
        return Array(lines.prefix(maxLines - 1)) + ["还有 \(hidden) 件，点击查看全部 ➡️"]
    }

    /// 单任务行：状态色点紧贴标题（🔴逾期/🔵今日/🟢明日），[昵称]? 在前；
    /// 日期与直接父级收进同一个 ⇨ 复合块；solo 任务无 『父级』 段。
    static func buildLine(leaf: Leaf, owner: String?) -> String {
        var line = dotEmoji(leaf.status)
        if let owner, !owner.isEmpty { line += "[\(owner)] " }
        line += leaf.title
        if !leaf.dueLabel.isEmpty {
            // 服务端徽章形如「⚠️ 逾期 昨天」「📅 明天」：取首个空格之后，逾期再剥「逾期 」前缀
            var plainDate = leaf.dueLabel
            if let space = plainDate.firstIndex(of: " ") {
                plainDate = String(plainDate[plainDate.index(after: space)...])
            }
            if leaf.status == .overdue {
                plainDate = plainDate.replacingOccurrences(of: "逾期 ", with: "")
            }
            line += " ⇨ \(plainDate)"
            if !leaf.parent.isEmpty {
                line += "『\(leaf.parent)』"
            }
        }
        return line
    }

    static func dotEmoji(_ status: LeafStatus) -> String {
        switch status {
        case .overdue: return "🔴"
        case .today: return "🔵"
        case .tomorrow: return "🟢"
        }
    }

    /// 稳定排序：相同键保持原相对次序
    private static func stableSorted<T>(_ elements: [T], by areIncreasing: (T, T) -> Bool) -> [T] {
        elements.enumerated()
            .sorted { lhs, rhs in
                if areIncreasing(lhs.element, rhs.element) { return true }
                if areIncreasing(rhs.element, lhs.element) { return false }
                return lhs.offset < rhs.offset
            }
            .map(\.element)
    }
}
