import AVFoundation
import AudioToolbox
import Foundation

/// 响铃页音频引擎：AVAudioPlayer 无限循环 + Timer 节拍震动。
/// 对齐 Android `AlarmRingingService`：.playback 会话使机身静音开关不压制（同 STREAM_ALARM 契约），
/// 无声档不播音频只震动；iOS 无公开持续震动 API，以周期系统震动模拟 Android waveform 循环。
@MainActor
final class AlarmAudioPlayer {
    /// 震动节拍（秒），接近 Android pattern 0,800,600,800,600 的循环体感
    private static let vibrationInterval: TimeInterval = 1.4

    private var player: AVAudioPlayer?
    private var vibrationTimer: Timer?

    func start(_ choice: AlarmSoundChoice) {
        stop()

        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .default, options: [])
            try session.setActive(true)
        } catch {
            AppLog.w("Alarm", "音频会话激活失败：\(error.localizedDescription)")
        }

        if let url = choice.loopFileURL() {
            do {
                let player = try AVAudioPlayer(contentsOf: url)
                player.numberOfLoops = -1
                player.prepareToPlay()
                player.play()
                self.player = player
            } catch {
                AppLog.e("Alarm", "闹钟铃声播放失败：\(choice.cafFileName ?? "nil")", error: error)
            }
        } else if choice != .silent {
            AppLog.e("Alarm", "闹钟铃声文件缺失：\(choice.cafFileName ?? "nil")")
        }

        startVibration()
    }

    func stop() {
        player?.stop()
        player = nil
        vibrationTimer?.invalidate()
        vibrationTimer = nil
        try? AVAudioSession.sharedInstance().setActive(
            false, options: [.notifyOthersOnDeactivation]
        )
    }

    private func startVibration() {
        AudioServicesPlayAlertSound(SystemSoundID(kSystemSoundID_Vibrate))
        vibrationTimer = Timer.scheduledTimer(withTimeInterval: Self.vibrationInterval, repeats: true) { _ in
            AudioServicesPlayAlertSound(SystemSoundID(kSystemSoundID_Vibrate))
        }
    }
}
