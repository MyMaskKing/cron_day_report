import SwiftUI
import UIKit

/// 响铃页 fullScreenCover 的数据身份
extension StoredTaskAlarm: Identifiable {
    var id: String { key }
}

/// 全屏响铃页：强制深色玻璃风（不随用户主题，保证锁屏/夜间可读），对齐 Android `AlarmScreen`。
/// 循环铃声与震动由 AlarmRingingController 管理，本视图只负责呈现与操作回调。
struct AlarmRingingView: View {
    let alarm: StoredTaskAlarm
    let controller: AlarmRingingController

    var body: some View {
        ZStack {
            AlarmPalette.bg.ignoresSafeArea()
            glow(color: Color(hex: 0xB46BFF).opacity(0.45), center: .topTrailing, radius: 0.95)
            glow(color: Color(hex: 0x4E8DF8).opacity(0.28), center: .center, radius: 0.9)
            glow(color: Color(hex: 0xFF8A66).opacity(0.20), center: .topLeading, radius: 0.75)

            VStack(spacing: 0) {
                ScrollView {
                    VStack(spacing: 18) {
                        topBar
                        clock
                        focusCard
                    }
                    .padding(.horizontal, 20)
                    .padding(.vertical, 20)
                    .frame(maxWidth: .infinity)
                }
                bottomBar
            }
            .padding(.leading, 14)
            .padding(.trailing, 14)
            .padding(.bottom, 14)
            .padding(.top, 64)
            .background(AlarmPalette.glass, in: RoundedRectangle(cornerRadius: 26))
            .overlay(
                RoundedRectangle(cornerRadius: 26)
                    .stroke(AlarmPalette.glassBorder, lineWidth: 1)
            )
        }
    }

    // MARK: - 顶栏与时钟

    private var topBar: some View {
        HStack {
            Text("⏰ 待办闹钟")
                .font(.system(size: 11.5, weight: .semibold))
                .foregroundStyle(AlarmPalette.accentText)
                .padding(.horizontal, 11)
                .padding(.vertical, 5)
                .background(AlarmPalette.chip, in: Capsule())
            Spacer()
            Text(Self.dateFormatter.string(from: Date()))
                .font(.system(size: 12))
                .foregroundStyle(AlarmPalette.muted)
        }
    }

    private var clock: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            Text(Self.timeFormatter.string(from: context.date))
                .font(.system(size: 54, weight: .bold))
                .foregroundStyle(AlarmPalette.text)
        }
    }

    // MARK: - 任务聚焦卡

    private var focusCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(alarm.title)
                .font(.system(size: 25, weight: .bold))
                .foregroundStyle(AlarmPalette.text)
                .fixedSize(horizontal: false, vertical: true)
            metaChips
            childrenSection
            HStack {
                Spacer()
                Button("查看详情 ›") { openDetail() }
                    .font(.system(size: 12))
                    .foregroundStyle(AlarmPalette.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(AlarmPalette.focusCardBg, in: RoundedRectangle(cornerRadius: 22))
        .overlay(
            RoundedRectangle(cornerRadius: 22)
                .stroke(AlarmPalette.focusCardBorder, lineWidth: 1)
        )
    }

    @ViewBuilder
    private var metaChips: some View {
        let chips = buildChips()
        if !chips.isEmpty {
            FlexibleChips(chips: chips)
        }
    }

    private func buildChips() -> [String] {
        var chips: [String] = []
        if let due = Self.dayFormatter.date(from: alarm.dueDate) {
            let today = Calendar.current.startOfDay(for: Date())
            if Calendar.current.isDate(due, inSameDayAs: today) {
                chips.append("📅 今天")
            } else if let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: today),
                      Calendar.current.isDate(due, inSameDayAs: tomorrow) {
                chips.append("📅 明天")
            } else {
                chips.append("📅 \(Self.monthDayFormatter.string(from: due))")
            }
        }
        if alarm.recurrence != nil { chips.append("🔁 重复") }
        if let category = alarm.category, !category.isEmpty { chips.append("〔\(category)〕") }
        if alarm.sharedCat { chips.append("👥 共享") }
        if let priority = alarm.priority {
            let name: String
            switch priority {
            case 0: name = "⚪ 低"
            case 1: name = "🟡 中"
            case 2: name = "🔴 高"
            default: name = ""
            }
            if !name.isEmpty { chips.append("⭐ \(name)") }
        }
        if alarm.childDue { chips.append("🔀 各自截止") }
        return chips
    }

    @ViewBuilder
    private var childrenSection: some View {
        if !alarm.children.isEmpty {
            // ViewBuilder 内只能放视图表达式与 let 声明，命令式 if/else 赋值移到 childrenSectionData()
            let (viewList, head) = childrenSectionData()
            VStack(alignment: .leading, spacing: 8) {
                Text(head)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(AlarmPalette.muted)
                if viewList.isEmpty {
                    Text("🎉 子任务已全部完成")
                        .font(.system(size: 15))
                        .foregroundStyle(AlarmPalette.muted)
                } else {
                    ForEach(viewList, id: \.id) { child in
                        childRow(child)
                    }
                }
            }
        }
    }

    /// 子任务区块的数据准备：各自截止只取最近到期 1 项，否则展示全部待办；同步生成标题文案。
    private func childrenSectionData() -> (viewList: [TaskAlarmChild], head: String) {
        let pending = alarm.children.filter { !$0.done }
        let doneCount = alarm.children.count - pending.count
        if alarm.childDue {
            let viewList = Array(sortedByDue(pending).prefix(1))
            let head = "最近到期" + (alarm.children.count > 1 ? "  共 \(alarm.children.count) 项，只显示最近到期 1 项" : "")
            return (viewList, head)
        } else {
            let head = "子任务  \(pending.count) 项待办" + (doneCount > 0 ? " · \(doneCount) 项已完成" : "")
            return (pending, head)
        }
    }

    private func sortedByDue(_ children: [TaskAlarmChild]) -> [TaskAlarmChild] {
        children.sorted { lhs, rhs in
            let lhsNil = lhs.dueDate == nil
            let rhsNil = rhs.dueDate == nil
            if lhsNil != rhsNil { return rhsNil }
            if lhs.dueDate != rhs.dueDate { return (lhs.dueDate ?? "") < (rhs.dueDate ?? "") }
            return lhs.id < rhs.id
        }
    }

    private func childRow(_ child: TaskAlarmChild) -> some View {
        HStack(spacing: 11) {
            Circle()
                .strokeBorder(Color(hex: 0x5A6280), lineWidth: 1.5)
                .frame(width: 19, height: 19)
            Text(child.title)
                .font(.system(size: 14))
                .foregroundStyle(Color(hex: 0xD6D9E6))
                .fixedSize(horizontal: false, vertical: true)
            Spacer()
            if let dueDate = child.dueDate,
               let due = Self.dayFormatter.date(from: dueDate) {
                Text(dueLabel(due))
                    .font(.system(size: 12))
                    .foregroundStyle(AlarmPalette.muted)
            }
        }
        .padding(.vertical, 8)
    }

    private func dueLabel(_ due: Date) -> String {
        let today = Calendar.current.startOfDay(for: Date())
        if Calendar.current.isDate(due, inSameDayAs: today) { return "今天" }
        if let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: today),
           Calendar.current.isDate(due, inSameDayAs: tomorrow) { return "明天" }
        return Self.monthDayFormatter.string(from: due)
    }

    // MARK: - 底部操作

    private var bottomBar: some View {
        VStack(spacing: 10) {
            Button {
                controller.stop()
            } label: {
                Text("停止")
                    .font(.system(size: 19, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 58)
                    .background(AlarmPalette.stopRed, in: Capsule())
            }
            HStack(spacing: 10) {
                circleAction(icon: "moon.zzz", label: "再等一会", filled: false) {
                    controller.snooze()
                }
                if !AlarmRules.completeTargetIds(alarm).isEmpty {
                    circleAction(icon: "checkmark", label: "完成", filled: true) {
                        Task { await controller.complete() }
                    }
                }
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
    }

    private func circleAction(icon: String, label: String, filled: Bool, action: @escaping () -> Void) -> some View {
        VStack(spacing: 8) {
            Button(action: action) {
                Image(systemName: icon)
                    .font(.system(size: 24, weight: .semibold))
                    .foregroundStyle(filled ? .white : AlarmPalette.accentText)
                    .frame(width: 60, height: 60)
                    .background(
                        Circle().fill(filled ? AlarmPalette.doneGreen : .clear)
                    )
                    .overlay(
                        Circle().strokeBorder(AlarmPalette.accentBorder, lineWidth: filled ? 0 : 1.5)
                    )
            }
            Text(label)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(filled ? AlarmPalette.doneText : AlarmPalette.accentText)
        }
        .frame(maxWidth: .infinity)
    }

    // MARK: - 查看详情（先停铃再走深链）

    private func openDetail() {
        controller.stop()
        let path: String
        if alarm.todoId == AlarmRingingController.testAlarmID || AlarmRules.isSnooze(alarm) {
            path = "/todo"
        } else {
            let encoded = alarm.todoId.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? alarm.todoId
            path = "/todo?edit=\(encoded)"
        }
        let encodedPath = path.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? path
        if let url = URL(string: "todowidget://open?path=\(encodedPath)") {
            UIApplication.shared.open(url)
        }
    }

    // MARK: - 氛围光与格式化器

    private func glow(color: Color, center: UnitPoint, radius: Double) -> some View {
        GeometryReader { proxy in
            RadialGradient(
                colors: [color, .clear],
                center: center,
                startRadius: 0,
                endRadius: min(proxy.size.width, proxy.size.height) * radius
            )
        }
        .ignoresSafeArea()
    }

    private static let dateFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.dateFormat = "M月d日 EEEE"
        return formatter
    }()

    private static let timeFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "HH:mm"
        return formatter
    }()

    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    private static let monthDayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.dateFormat = "MM-dd"
        return formatter
    }()
}

// MARK: - 固定色板（逐值对齐 Android A 方案，不随主题）

enum AlarmPalette {
    static let bg = Color(hex: 0x14141E)
    static let glass = Color(hex: 0x222236).opacity(0.74)
    static let glassBorder = Color.white.opacity(0.12)
    static let focusCardBg = Color.white.opacity(0.08)
    static let focusCardBorder = Color.white.opacity(0.14)
    static let text = Color(hex: 0xF2F3F8)
    static let muted = Color(hex: 0x8A90A6)
    static let accentText = Color(hex: 0xD3B4FF)
    static let accentBorder = Color(hex: 0xB97BFF).opacity(0.62)
    static let chip = Color(hex: 0xA855F7).opacity(0.22)
    static let stopRed = Color(hex: 0xFF3B30)
    static let doneGreen = Color(hex: 0x34C759)
    static let doneText = Color(hex: 0x46D36B)
}

// MARK: - Chips 流式布局（对齐 FlowRow，左到右自动换行）

struct FlexibleChips: View {
    let chips: [String]

    var body: some View {
        FlexWrap(spacing: 8, runSpacing: 8) {
            ForEach(chips, id: \.self) { chip in
                Text(chip)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(AlarmPalette.accentText)
                    .padding(.horizontal, 11)
                    .padding(.vertical, 5)
                    .background(AlarmPalette.chip, in: Capsule())
            }
        }
    }
}

/// 简易流式布局：按可用宽度自动换行
struct FlexWrap: Layout {
    var spacing: CGFloat = 8
    var runSpacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var rowWidth: CGFloat = 0
        var rowHeight: CGFloat = 0
        var totalHeight: CGFloat = 0
        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if rowWidth + size.width > maxWidth, rowWidth > 0 {
                totalHeight += rowHeight + runSpacing
                rowWidth = size.width
                rowHeight = size.height
            } else {
                rowWidth += size.width + spacing
                rowHeight = max(rowHeight, size.height)
            }
        }
        totalHeight += rowHeight
        return CGSize(width: min(maxWidth, rowWidth), height: totalHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX
        var y = bounds.minY
        var rowHeight: CGFloat = 0
        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if x + size.width > bounds.maxX, x > bounds.minX {
                x = bounds.minX
                y += rowHeight + runSpacing
                rowHeight = 0
            }
            subview.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}
