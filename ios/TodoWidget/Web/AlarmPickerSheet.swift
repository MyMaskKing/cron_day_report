import SwiftUI
import WebKit

/// 闹钟时间选择请求状态：网页 pickTodoAlarm 后由原生 sheet 承接，
/// 结果经 `window.__todoAlarmPickResult(requestId, minute)` 回传，取消回 -1（对齐 Android）。
@MainActor
final class AlarmPickController: ObservableObject {
    struct Request: Identifiable, Equatable {
        let id: String
        let dueDate: String
        let currentMinute: Int
    }

    @Published var request: Request?
    private weak var webView: WKWebView?

    func present(requestID: String, dueDate: String, currentMinute: Int, webView: WKWebView) {
        self.webView = webView
        self.request = Request(id: requestID, dueDate: dueDate, currentMinute: currentMinute)
    }

    /// 确认选择：回传当天分钟数（0-1439）
    func confirm(date: Date) {
        let components = Calendar.current.dateComponents([.hour, .minute], from: date)
        let minute = (components.hour ?? 0) * 60 + (components.minute ?? 0)
        finish(minute: minute)
    }

    /// 取消/授权失败：对齐 Android 回 -1
    func cancel() {
        finish(minute: -1)
    }

    private func finish(minute: Int) {
        guard let req = request else { return }
        let js = "window.__todoAlarmPickResult && window.__todoAlarmPickResult(\(Self.jsLiteral(req.id)), \(minute));"
        webView?.evaluateJavaScript(js, completionHandler: nil)
        request = nil
    }

    /// 把 Swift 字符串编码为 JS 字符串字面量（含引号与转义），对齐 Android JSONObject.quote。
    static func jsLiteral(_ value: String) -> String {
        if let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
           let array = String(data: data, encoding: .utf8),
           array.count >= 2 {
            // 数组形式 ["..."]，去掉外层 [ ]
            return String(array.dropFirst().dropLast())
        }
        return "\"\(value)\""
    }
}

/// 时分选择 sheet（仅小时分钟，对齐 Android TimePicker）。
struct AlarmPickerSheet: View {
    let request: AlarmPickController.Request
    let onConfirm: (Date) -> Void
    let onCancel: () -> Void

    @State private var pickedDate: Date

    init(request: AlarmPickController.Request, onConfirm: @escaping (Date) -> Void, onCancel: @escaping () -> Void) {
        self.request = request
        self.onConfirm = onConfirm
        self.onCancel = onCancel
        let calendar = Calendar.current
        if request.currentMinute >= 0, request.currentMinute < 1440 {
            let base = calendar.startOfDay(for: Date())
            _pickedDate = State(initialValue: calendar.date(byAdding: .minute, value: request.currentMinute, to: base) ?? Date())
        } else {
            _pickedDate = State(initialValue: Date())
        }
    }

    var body: some View {
        VStack(spacing: 20) {
            Text("选择提醒时间")
                .font(.headline)
            Text("截止日期：\(request.dueDate)")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            DatePicker("", selection: $pickedDate, displayedComponents: .hourAndMinute)
                .datePickerStyle(.wheel)
                .labelsHidden()
            HStack(spacing: 12) {
                Button("取消", role: .cancel) { onCancel() }
                    .buttonStyle(.bordered)
                Button("确定") { onConfirm(pickedDate) }
                    .buttonStyle(.borderedProminent)
            }
        }
        .padding(24)
        .presentationDetents([.medium])
    }
}
