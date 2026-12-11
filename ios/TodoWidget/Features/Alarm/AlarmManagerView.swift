import SwiftUI

/// 闹钟管理页：铃声选择、试听、待响闹钟列表。对齐 Android `MeScreen` 的闹钟 BottomSheet 能力。
struct AlarmManagerView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.appColors) private var colors

    private let scheduler: AlarmScheduler
    private let ringing: AlarmRingingController
    private let store: SharedStoring

    @State private var alarms: [StoredTaskAlarm] = []
    @State private var soundChoice: AlarmSoundChoice

    init(scheduler: AlarmScheduler = .shared,
         ringing: AlarmRingingController = .shared,
         store: SharedStoring = SharedStore()) {
        self.scheduler = scheduler
        self.ringing = ringing
        self.store = store
        _soundChoice = State(initialValue: AlarmSoundChoice.current(store: store))
    }

    var body: some View {
        NavigationStack {
            List {
                Section("闹钟铃声") {
                    Picker("铃声", selection: Binding(
                        get: { soundChoice },
                        set: { newValue in
                            soundChoice = newValue
                            newValue.save(to: store)
                        }
                    )) {
                        ForEach(AlarmSoundChoice.allCases, id: \.self) { choice in
                            Text(choice.displayName).tag(choice)
                        }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }

                Section {
                    Button {
                        ringing.presentTestAlarm()
                    } label: {
                        Label("播放试听铃声", systemImage: "speaker.wave.2.fill")
                    }
                } footer: {
                    Text("试听按真实闹钟方式循环播放并震动，5 分钟自动停止；不会写入闹钟列表。")
                }

                Section("待响闹钟（\(alarms.count)）") {
                    if alarms.isEmpty {
                        Text("暂无待响闹钟")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(alarms) { alarm in
                            VStack(alignment: .leading, spacing: 4) {
                                HStack(spacing: 6) {
                                    if AlarmRules.isSnooze(alarm) {
                                        Text("贪睡")
                                            .font(.caption2)
                                            .padding(.horizontal, 6).padding(.vertical, 2)
                                            .background(colors.secondaryContainer, in: Capsule())
                                    }
                                    Text(alarm.title)
                                        .font(.subheadline.weight(.medium))
                                        .foregroundStyle(colors.onSurface)
                                        .lineLimit(1)
                                }
                                Text(timeText(alarm))
                                    .font(.caption)
                                    .foregroundStyle(colors.onSurfaceVariant)
                            }
                        }
                        .onDelete(perform: delete)
                    }
                }
            }
            .navigationTitle("闹钟与铃声")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { dismiss() }
                }
            }
            .onAppear { reload() }
        }
    }

    // MARK: - 动作

    private func reload() {
        alarms = scheduler.listAlarms()
    }

    private func delete(at offsets: IndexSet) {
        for index in offsets {
            scheduler.deleteAlarm(key: alarms[index].key)
        }
        reload()
    }

    private func timeText(_ alarm: StoredTaskAlarm) -> String {
        let hour = String(format: "%02d", alarm.minute / 60)
        let minute = String(format: "%02d", alarm.minute % 60)
        return "\(alarm.dueDate) \(hour):\(minute)"
    }
}
