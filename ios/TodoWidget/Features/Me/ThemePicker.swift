import SwiftUI

/// 三主题选择：浅色/暗色/护眼，写共享存储并即时驱动原生壳重组。
struct ThemePicker: View {
    @EnvironmentObject private var themeManager: ThemeManager
    @Environment(\.appColors) private var colors
    @Environment(\.dismiss) private var dismiss

    private let options: [(key: String, title: String, icon: String)] = [
        ("light", "浅色", "sun.max"),
        ("dark", "暗色", "moon.stars"),
        ("eye", "护眼", "leaf")
    ]

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(options, id: \.key) { option in
                        Button {
                            themeManager.update(option.key)
                            dismiss()
                        } label: {
                            HStack {
                                Label(option.title, systemImage: option.icon)
                                    .foregroundStyle(colors.onSurface)
                                Spacer()
                                if themeManager.themeKey == option.key {
                                    Image(systemName: "checkmark")
                                        .foregroundStyle(colors.primary)
                                }
                            }
                        }
                    }
                } footer: {
                    Text("切换后将同步保存至当前账号，网页内主题由账号偏好独立控制")
                }
            }
            .navigationTitle("主题外观")
            .navigationBarTitleDisplayMode(.inline)
        }
    }
}
