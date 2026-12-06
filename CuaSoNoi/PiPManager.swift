import AVKit
import AVFoundation
import UIKit

enum FloatMode: String, CaseIterable, Identifiable {
    case text
    case image

    var id: String { rawValue }
    var title: String { self == .text ? "Văn bản" : "Ảnh" }
}

/// Quản lý cửa sổ nổi (Picture in Picture).
/// iOS không cho app vẽ đè lên app khác, nên ta biến văn bản / ảnh thành
/// khung hình video và hiển thị qua PiP — cửa sổ nổi được trên CapCut, Camera…
final class PiPManager: NSObject, ObservableObject {
    let displayLayer = AVSampleBufferDisplayLayer()

    // MARK: Cài đặt (lưu lại giữa các lần mở app)

    @Published var mode: FloatMode { didSet { save(mode.rawValue, "mode"); markDirty() } }
    @Published var text: String { didSet { save(text, "text"); styleChanged() } }
    @Published var fontSize: Double { didSet { save(fontSize, "fontSize"); styleChanged() } }
    @Published var speed: Double { didSet { save(speed, "speed") } }
    @Published var ratio: WindowRatio { didSet { save(ratio.rawValue, "ratio"); styleChanged() } }
    @Published var theme: ColorTheme { didSet { save(theme.rawValue, "theme"); styleChanged(); needsImageRender = true } }
    @Published var centered: Bool { didSet { save(centered, "centered"); styleChanged() } }
    @Published var slideSeconds: Double { didSet { save(slideSeconds, "slideSeconds") } }

    // MARK: Trạng thái

    @Published var images: [UIImage] = [] {
        didSet { currentIndex = 0; needsImageRender = true; markDirty() }
    }
    @Published var currentIndex = 0 { didSet { needsImageRender = true; markDirty() } }
    @Published private(set) var isPlaying = false
    @Published private(set) var isActive = false
    @Published private(set) var isPossible = false
    @Published var errorMessage: String?

    private let renderer = FrameRenderer()
    private var controller: AVPictureInPictureController?
    private var possibleObservation: NSKeyValueObservation?
    private var timer: DispatchSourceTimer?
    private var lastTick = CACurrentMediaTime()

    private var offset: CGFloat = 0
    private var styleVersion = 0
    private var needsRender = true
    private var needsImageRender = true
    private var cachedImageFrame: CVPixelBuffer?
    private var cachedFrame: CVPixelBuffer?
    private var ticksSinceEnqueue = 0
    private var slideElapsed: Double = 0

    private let defaults = UserDefaults.standard

    override init() {
        let d = UserDefaults.standard
        _mode = Published(initialValue: FloatMode(rawValue: d.string(forKey: "mode") ?? "") ?? .text)
        _text = Published(initialValue: d.string(forKey: "text") ?? "")
        _fontSize = Published(initialValue: d.object(forKey: "fontSize") as? Double ?? 44)
        _speed = Published(initialValue: d.object(forKey: "speed") as? Double ?? 60)
        _ratio = Published(initialValue: WindowRatio(rawValue: d.string(forKey: "ratio") ?? "") ?? .wide)
        _theme = Published(initialValue: ColorTheme(rawValue: d.string(forKey: "theme") ?? "") ?? .whiteOnBlack)
        _centered = Published(initialValue: d.object(forKey: "centered") as? Bool ?? false)
        _slideSeconds = Published(initialValue: d.object(forKey: "slideSeconds") as? Double ?? 5)
        super.init()
        displayLayer.videoGravity = .resizeAspect
        displayLayer.backgroundColor = UIColor.black.cgColor
    }

    private func save(_ value: Any, _ key: String) { defaults.set(value, forKey: key) }
    private func styleChanged() { styleVersion += 1; markDirty() }
    private func markDirty() { needsRender = true }

    // MARK: - Khởi tạo

    func setup() {
        startTimer()
        guard controller == nil else { return }
        guard AVPictureInPictureController.isPictureInPictureSupported() else {
            errorMessage = "Thiết bị này không hỗ trợ Hình trong hình (PiP)."
            return
        }
        activateAudioSession()

        let source = AVPictureInPictureController.ContentSource(
            sampleBufferDisplayLayer: displayLayer,
            playbackDelegate: self
        )
        let controller = AVPictureInPictureController(contentSource: source)
        controller.delegate = self
        // Vuốt về màn hình chính là cửa sổ nổi tự bật.
        controller.canStartPictureInPictureAutomaticallyFromInline = true
        possibleObservation = controller.observe(\.isPictureInPicturePossible,
                                                 options: [.initial, .new]) { [weak self] c, _ in
            DispatchQueue.main.async { self?.isPossible = c.isPictureInPicturePossible }
        }
        self.controller = controller
    }

    private func activateAudioSession() {
        // PiP cần audio session dạng playback. mixWithOthers để không làm
        // gián đoạn âm thanh / ghi âm của CapCut.
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .moviePlayback, options: [.mixWithOthers])
        try? session.setActive(true)
    }

    private func startTimer() {
        guard timer == nil else { return }
        let timer = DispatchSource.makeTimerSource(queue: .main)
        timer.schedule(deadline: .now(), repeating: .milliseconds(33))
        timer.setEventHandler { [weak self] in self?.tick() }
        timer.resume()
        lastTick = CACurrentMediaTime()
        self.timer = timer
    }

    // MARK: - Điều khiển

    func startPiP() {
        activateAudioSession()
        needsRender = true
        tick()
        guard let controller else {
            setup()
            return
        }
        if controller.isPictureInPicturePossible {
            controller.startPictureInPicture()
        } else {
            errorMessage = "Chưa bật được cửa sổ nổi. Hãy kiểm tra Cài đặt > Cài đặt chung > Hình trong hình đã bật, rồi thử lại."
        }
    }

    func stopPiP() {
        controller?.stopPictureInPicture()
    }

    func setPlaying(_ playing: Bool) {
        isPlaying = playing
        slideElapsed = 0
        if playing, mode == .text, offset >= renderer.maxOffset(for: ratio.size) {
            offset = 0 // đã cuộn hết thì chạy lại từ đầu
        }
        markDirty()
        controller?.invalidatePlaybackState()
    }

    func togglePlaying() { setPlaying(!isPlaying) }

    func restart() {
        offset = 0
        if !images.isEmpty { currentIndex = 0 }
        markDirty()
    }

    /// Tua: văn bản cuộn nửa khung, ảnh thì chuyển ảnh.
    func skip(forward: Bool) {
        switch mode {
        case .text:
            let step = ratio.size.height * 0.5 * (forward ? 1 : -1)
            offset = min(max(0, offset + step), renderer.maxOffset(for: ratio.size))
        case .image:
            guard !images.isEmpty else { return }
            currentIndex = (currentIndex + (forward ? 1 : -1) + images.count) % images.count
            slideElapsed = 0
        }
        markDirty()
    }

    // MARK: - Vòng vẽ (~30 khung/giây)

    private func tick() {
        let now = CACurrentMediaTime()
        let dt = min(now - lastTick, 0.1)
        lastTick = now

        switch mode {
        case .text:
            if isPlaying {
                let limit = renderer.maxOffset(for: ratio.size)
                offset += CGFloat(speed * dt)
                if offset >= limit {
                    offset = limit
                    setPlaying(false)
                }
                needsRender = true
            }
        case .image:
            if isPlaying, images.count > 1 {
                slideElapsed += dt
                if slideElapsed >= slideSeconds {
                    slideElapsed = 0
                    currentIndex = (currentIndex + 1) % images.count
                }
            }
        }

        ticksSinceEnqueue += 1
        // Vẽ lại khi có thay đổi; ngoài ra cứ ~0.5s gửi lại khung cũ để PiP luôn có hình.
        guard needsRender || ticksSinceEnqueue >= 15 else { return }

        if needsRender {
            switch mode {
            case .text:
                let style = TextStyle(text: text, fontSize: CGFloat(fontSize), theme: theme,
                                      centered: centered, width: ratio.size.width)
                cachedFrame = renderer.renderText(style: style, version: styleVersion,
                                                  size: ratio.size, offset: offset)
            case .image:
                if needsImageRender || cachedImageFrame == nil {
                    let image = images.indices.contains(currentIndex) ? images[currentIndex] : nil
                    cachedImageFrame = renderer.renderImage(image, background: theme.background)
                    needsImageRender = false
                }
                cachedFrame = cachedImageFrame
            }
            needsRender = false
        }
        enqueue(cachedFrame)
    }

    private func enqueue(_ pixelBuffer: CVPixelBuffer?) {
        guard let pixelBuffer, let sample = renderer.sampleBuffer(from: pixelBuffer) else { return }
        if displayLayer.status == .failed || displayLayer.requiresFlushToResumeDecoding {
            displayLayer.flush()
        }
        displayLayer.enqueue(sample)
        ticksSinceEnqueue = 0
    }
}

// MARK: - AVPictureInPictureControllerDelegate

extension PiPManager: AVPictureInPictureControllerDelegate {
    func pictureInPictureControllerWillStartPictureInPicture(_ pictureInPictureController: AVPictureInPictureController) {
        isActive = true
    }

    func pictureInPictureControllerDidStopPictureInPicture(_ pictureInPictureController: AVPictureInPictureController) {
        isActive = false
    }

    func pictureInPictureController(_ pictureInPictureController: AVPictureInPictureController,
                                    failedToStartPictureInPictureWithError error: Error) {
        isActive = false
        errorMessage = "Không bật được cửa sổ nổi: \(error.localizedDescription)"
    }

    func pictureInPictureController(_ pictureInPictureController: AVPictureInPictureController,
                                    restoreUserInterfaceForPictureInPictureStopWithCompletionHandler completionHandler: @escaping (Bool) -> Void) {
        completionHandler(true)
    }
}

// MARK: - Nút điều khiển trong cửa sổ nổi (▶︎ / ⏸ / tua)

extension PiPManager: AVPictureInPictureSampleBufferPlaybackDelegate {
    func pictureInPictureController(_ pictureInPictureController: AVPictureInPictureController,
                                    setPlaying playing: Bool) {
        DispatchQueue.main.async { self.setPlaying(playing) }
    }

    func pictureInPictureControllerTimeRangeForPlayback(_ pictureInPictureController: AVPictureInPictureController) -> CMTimeRange {
        CMTimeRange(start: .zero, duration: CMTime(seconds: 3600, preferredTimescale: 600))
    }

    func pictureInPictureControllerIsPlaybackPaused(_ pictureInPictureController: AVPictureInPictureController) -> Bool {
        !isPlaying
    }

    func pictureInPictureController(_ pictureInPictureController: AVPictureInPictureController,
                                    didTransitionToRenderSize newRenderSize: CMVideoDimensions) {}

    func pictureInPictureController(_ pictureInPictureController: AVPictureInPictureController,
                                    skipByInterval skipInterval: CMTime,
                                    completion completionHandler: @escaping () -> Void) {
        let forward = skipInterval.seconds >= 0
        DispatchQueue.main.async {
            self.skip(forward: forward)
            completionHandler()
        }
    }
}
