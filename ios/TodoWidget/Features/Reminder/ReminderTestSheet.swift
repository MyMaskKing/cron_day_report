import SwiftUI

/// 「我的」页模拟待办提醒面板，对齐 Android MeScreen BottomSheet：
/// 早档/晚档实时拉数预览 + 自定义多行文案测试通知。
struct ReminderTestSheet: View {
    @Environment(\.appColors) private var colors
    @Environment(\.dismiss) private var dismiss
    @Binding var customText: String

    /// 闭包回传结果提示文案（由 MeView 弹 alert）
    let onResult: (_ result: ReminderTestResult) -> Void

    @State private var sending = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text("选择要预览的推送时段或输入自定义内容")
                        .font(.caption)
                        .foregroundStyle(colors.onSurfaceVariant)
                    Button {
                        send { await ReminderScheduler.shared.showTest(forceEvening: false) }
                    } label: {
                        Text("早档 · 今日到期 + 逾期")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                    }
                    .disabled(sending)
                    .buttonStyle(.borderedProminent)
                    .tint(colors.primary)

                    Button {
                        send { await ReminderScheduler.shared.showTest(forceEvening: true) }
                    } label: {
                        Text("晚档 · 逾期 + 明日待办")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                    }
                    .disabled(sending)
                    .buttonStyle(.borderedProminent)
                    .tint(colors.primary)

                    Text("自定义测试内容（支持多行）：")
                        .font(.caption)
                        .foregroundStyle(colors.onSurfaceVariant)
                    TextEditor(text: $customText)
                        .frame(minHeight: 90)
                        .padding(8)
                        .background(colors.secondaryContainer, in: RoundedRectangle(cornerRadius: 10))
                    Button {
                        send { await ReminderScheduler.shared.showCustomTest(customText) }
                    } label: {
                        Text("发送自定义测试通知")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                    }
                    .disabled(sending || customText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    .buttonStyle(.borderedProminent)
                    .tint(colors.primary)
                }
                .padding(20)
            }
            .background(colors.background)
            .navigationTitle("模拟待办提醒")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                }
            }
        }
    }

    private func send(_ work: @escaping () async -> ReminderTestResult) {
        sending = true
        Task {
            let result = await work()
            await MainActor.run {
                sending = false
                onResult(result)
            }
        }
    }
}

/// 测试通知发送结果，ok=false 时 message 为失败原因
struct ReminderTestResult {
    let ok: Bool
    let message: String
}
