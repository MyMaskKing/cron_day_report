import Foundation
import UserNotifications

/// 闹钟铃声选择。iOS 平台限制：通知声只能用 main bundle 内置音频（线性 PCM/IMA4，≤30s）
/// 或系统默认，不能像 Android 那样读取系统闹钟铃声库/用户音乐，故内置三档 caf 加系统默认/无声。
enum AlarmSoundChoice: String, CaseIterable {
    /// 清脆叮咚（默认）
    case chime
    /// 雷达双音
    case radar
    /// 柔和慢铃
    case soft
    /// 系统默认通知声
    case systemDefault
    /// 无声：通知不挂声音，响铃页仅震动
    case silent

    /// 「我的」页铃声选择器显示名
    var displayName: String {
        switch self {
        case .chime: return "清脆叮咚"
        case .radar: return "雷达提醒"
        case .soft: return "柔和慢铃"
        case .systemDefault: return "系统默认"
        case .silent: return "无声（仅震动）"
        }
    }

    /// bundle 内置 caf 文件名；系统默认/无声无内置文件
    var cafFileName: String? {
        switch self {
        case .chime: return "alarm_chime.caf"
        case .radar: return "alarm_radar.caf"
        case .soft: return "alarm_soft.caf"
        case .systemDefault, .silent: return nil
        }
    }

    /// 本地通知挂用的声音；无声档返回 nil（通知静默，震动由响铃页负责）
    func notificationSound() -> UNNotificationSound? {
        switch self {
        case .systemDefault:
            return .default
        case .silent:
            return nil
        case .chime, .radar, .soft:
            guard let fileName = cafFileName else { return .default }
            return UNNotificationSound(named: UNNotificationSoundName(fileName))
        }
    }

    /// 响铃页 AVAudioPlayer 循环播放的 bundle 文件 URL。
    /// 系统默认声没有 bundle URL、无法循环播放，回退到内置清脆档；无声档返回 nil。
    func loopFileURL() -> URL? {
        let fileName: String
        switch self {
        case .silent:
            return nil
        case .systemDefault:
            fileName = "alarm_chime.caf"
        case .chime, .radar, .soft:
            fileName = cafFileName ?? "alarm_chime.caf"
        }
        return Bundle.main.url(forResource: fileName, withExtension: nil)
    }

    /// 读取当前选择；存储值缺失/非法时回退默认档
    static func current(store: SharedStoring) -> AlarmSoundChoice {
        guard let raw = store.string(SharedKey.alarmSound),
              let choice = AlarmSoundChoice(rawValue: raw) else {
            return .chime
        }
        return choice
    }

    func save(to store: SharedStoring) {
        store.set(rawValue, for: SharedKey.alarmSound)
    }
}
