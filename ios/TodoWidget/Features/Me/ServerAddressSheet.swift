import SwiftUI
import WebKit

/// 服务器地址修改：保存即清 Cookie 与端上会话，要求重新登录（对齐 Android onChangeBaseUrl）。
struct ServerAddressSheet: View {
    @EnvironmentObject private var environment: AppEnvironment
    @Environment(\.appColors) private var colors
    @Environment(\.dismiss) private var dismiss

    @State private var input: String = ""
    @State private var resolved: URL?
    @State private var saving = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("http(s)://...", text: $input)
                        .keyboardType(.URL)
                        .autocapitalization(.none)
                        .autocorrectionDisabled()
                        .onChange(of: input) { _, _ in
                            resolved = AppConfig.normalize(input)
                        }
                } header: {
                    Text("服务器地址")
                } footer: {
                    Text("修改后将清除当前会话并重新连接；不自动升级 http→https，兼容局域网纯 http 部署")
                }

                Section("保存后生效地址") {
                    Text((resolved ?? AppConfig.defaultBaseURL).absoluteString)
                        .foregroundStyle(colors.onSurfaceVariant)
                }
            }
            .navigationTitle("服务器地址")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存并重新连接") { save() }
                        .disabled(saving)
                }
            }
            .onAppear {
                input = environment.baseURL.absoluteString
                resolved = environment.baseURL
            }
        }
    }

    private func save() {
        saving = true
        let target = AppConfig.normalize(input)
        AppConfig.setBaseURL(store: environment.store, url: target)
        // 清网站数据与端上会话键
        Task {
            await CookieSync.resetWebsiteData(
                dataStore: WKWebsiteDataStore.default(),
                store: environment.store
            )
            NotificationCenter.default.post(name: .serverBaseURLDidChange, object: target)
            saving = false
            dismiss()
        }
    }
}

extension Notification.Name {
    static let serverBaseURLDidChange = Notification.Name("TodoWidget.serverBaseURLDidChange")
}
