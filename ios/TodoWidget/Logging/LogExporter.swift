import SwiftUI
import UIKit

/// 系统分享面板包装：导出诊断日志，对齐 Android FileProvider + ACTION_SEND。
struct ShareSheetView: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

/// 日志导出入口：生成导出文件并驱动分享面板。
@MainActor
final class LogExporter: ObservableObject {
    @Published var exportURL: URL?

    /// 生成导出文件；无日志时返回 false 由调用方提示。
    @discardableResult
    func prepareExport() -> Bool {
        guard AppLog.hasLogFile(), let url = AppLog.makeExportFile() else {
            return false
        }
        exportURL = url
        return true
    }

    func clear() {
        exportURL = nil
    }
}
