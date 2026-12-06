import UIKit
import CoreMedia
import CoreVideo

/// Tỉ lệ khung của cửa sổ nổi (PiP lấy tỉ lệ theo kích thước khung hình video).
enum WindowRatio: String, CaseIterable, Identifiable {
    case wide = "16:9"
    case standard = "4:3"
    case square = "1:1"
    case tall = "3:4"
    case portrait = "9:16"

    var id: String { rawValue }

    var size: CGSize {
        switch self {
        case .wide: return CGSize(width: 960, height: 540)
        case .standard: return CGSize(width: 800, height: 600)
        case .square: return CGSize(width: 720, height: 720)
        case .tall: return CGSize(width: 600, height: 800)
        case .portrait: return CGSize(width: 540, height: 960)
        }
    }
}

/// Bảng màu chữ / nền.
enum ColorTheme: String, CaseIterable, Identifiable {
    case whiteOnBlack
    case yellowOnBlack
    case greenOnBlack
    case blackOnWhite

    var id: String { rawValue }

    var title: String {
        switch self {
        case .whiteOnBlack: return "Trắng / Đen"
        case .yellowOnBlack: return "Vàng / Đen"
        case .greenOnBlack: return "Xanh / Đen"
        case .blackOnWhite: return "Đen / Trắng"
        }
    }

    var foreground: UIColor {
        switch self {
        case .whiteOnBlack: return .white
        case .yellowOnBlack: return UIColor(red: 1, green: 0.84, blue: 0.1, alpha: 1)
        case .greenOnBlack: return UIColor(red: 0.35, green: 1, blue: 0.5, alpha: 1)
        case .blackOnWhite: return .black
        }
    }

    var background: UIColor {
        switch self {
        case .blackOnWhite: return .white
        default: return .black
        }
    }
}

struct TextStyle {
    var text: String
    var fontSize: CGFloat
    var theme: ColorTheme
    var centered: Bool
    var width: CGFloat
}

/// Vẽ văn bản / ảnh vào CVPixelBuffer rồi gói thành CMSampleBuffer
/// để đưa vào AVSampleBufferDisplayLayer (nguồn của cửa sổ PiP).
final class FrameRenderer {
    let padding: CGFloat = 28
    /// Vị trí vạch đọc (tỉ lệ theo chiều cao khung).
    let guideFraction: CGFloat = 0.3

    private var pool: CVPixelBufferPool?
    private var poolSize: CGSize = .zero
    private var formatDescription: CMVideoFormatDescription?

    private let textStorage = NSTextStorage()
    private let layoutManager = NSLayoutManager()
    private let textContainer = NSTextContainer(size: .zero)
    private var layoutVersion = -1
    private(set) var textHeight: CGFloat = 0

    init() {
        textContainer.lineFragmentPadding = 0
        layoutManager.addTextContainer(textContainer)
        textStorage.addLayoutManager(layoutManager)
    }

    // MARK: - Văn bản

    private func layoutText(_ style: TextStyle, version: Int) {
        guard version != layoutVersion else { return }
        layoutVersion = version

        let paragraph = NSMutableParagraphStyle()
        paragraph.alignment = style.centered ? .center : .natural
        paragraph.lineSpacing = style.fontSize * 0.25
        paragraph.paragraphSpacing = style.fontSize * 0.5

        let font = UIFont.systemFont(ofSize: style.fontSize, weight: .semibold)
        let content = style.text.isEmpty ? "Nhập hoặc dán văn bản cần đọc vào ô bên dưới…" : style.text
        let attributed = NSAttributedString(string: content, attributes: [
            .font: font,
            .foregroundColor: style.theme.foreground,
            .paragraphStyle: paragraph
        ])
        textStorage.setAttributedString(attributed)
        textContainer.size = CGSize(width: style.width - padding * 2,
                                    height: CGFloat.greatestFiniteMagnitude)
        layoutManager.ensureLayout(for: textContainer)
        textHeight = ceil(layoutManager.usedRect(for: textContainer).height)
    }

    /// Độ cuộn tối đa: dòng cuối chạm vạch đọc.
    func maxOffset(for size: CGSize) -> CGFloat {
        max(0, textHeight + padding - size.height * guideFraction)
    }

    func renderText(style: TextStyle, version: Int, size: CGSize, offset: CGFloat) -> CVPixelBuffer? {
        layoutText(style, version: version)
        let background = style.theme.background
        return draw(size: size) { ctx in
            background.setFill()
            ctx.fill(CGRect(origin: .zero, size: size))

            let visible = CGRect(x: 0, y: offset - padding,
                                 width: textContainer.size.width, height: size.height)
            let range = layoutManager.glyphRange(forBoundingRect: visible, in: textContainer)
            if range.length > 0 {
                layoutManager.drawGlyphs(forGlyphRange: range,
                                         at: CGPoint(x: padding, y: padding - offset))
            }

            drawFades(ctx, size: size, color: background)
            drawGuide(ctx, size: size)
        }
    }

    private func drawFades(_ ctx: CGContext, size: CGSize, color: UIColor) {
        let fade = min(60, size.height * 0.1)
        let colors = [color.cgColor, color.withAlphaComponent(0).cgColor] as CFArray
        guard let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(),
                                        colors: colors, locations: [0, 1]) else { return }
        ctx.drawLinearGradient(gradient, start: CGPoint(x: 0, y: 0),
                               end: CGPoint(x: 0, y: fade), options: [])
        ctx.drawLinearGradient(gradient, start: CGPoint(x: 0, y: size.height),
                               end: CGPoint(x: 0, y: size.height - fade), options: [])
    }

    private func drawGuide(_ ctx: CGContext, size: CGSize) {
        let y = size.height * guideFraction
        ctx.setFillColor(UIColor.systemRed.withAlphaComponent(0.85).cgColor)
        ctx.move(to: CGPoint(x: 0, y: y - 14))
        ctx.addLine(to: CGPoint(x: 16, y: y))
        ctx.addLine(to: CGPoint(x: 0, y: y + 14))
        ctx.closePath()
        ctx.fillPath()
    }

    // MARK: - Ảnh

    func renderImage(_ image: UIImage?, background: UIColor) -> CVPixelBuffer? {
        guard let image, image.size.width > 0, image.size.height > 0 else {
            let size = WindowRatio.wide.size
            return draw(size: size) { ctx in
                UIColor.black.setFill()
                ctx.fill(CGRect(origin: .zero, size: size))
                let attrs: [NSAttributedString.Key: Any] = [
                    .font: UIFont.systemFont(ofSize: 40, weight: .semibold),
                    .foregroundColor: UIColor.white
                ]
                let text = "Chưa chọn ảnh" as NSString
                let textSize = text.size(withAttributes: attrs)
                text.draw(at: CGPoint(x: (size.width - textSize.width) / 2,
                                      y: (size.height - textSize.height) / 2),
                          withAttributes: attrs)
            }
        }

        let maxSide: CGFloat = 1080
        let scale = maxSide / max(image.size.width, image.size.height)
        let width = max(2, (image.size.width * scale / 2).rounded() * 2)
        let height = max(2, (image.size.height * scale / 2).rounded() * 2)
        let size = CGSize(width: width, height: height)
        return draw(size: size) { ctx in
            background.setFill()
            ctx.fill(CGRect(origin: .zero, size: size))
            image.draw(in: CGRect(origin: .zero, size: size))
        }
    }

    // MARK: - Pixel buffer / Sample buffer

    private func makePixelBuffer(size: CGSize) -> CVPixelBuffer? {
        if pool == nil || poolSize != size {
            let attributes: [String: Any] = [
                kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
                kCVPixelBufferWidthKey as String: Int(size.width),
                kCVPixelBufferHeightKey as String: Int(size.height),
                kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any](),
                kCVPixelBufferCGImageCompatibilityKey as String: true,
                kCVPixelBufferCGBitmapContextCompatibilityKey as String: true
            ]
            var newPool: CVPixelBufferPool?
            CVPixelBufferPoolCreate(kCFAllocatorDefault, nil, attributes as CFDictionary, &newPool)
            pool = newPool
            poolSize = size
            formatDescription = nil
        }
        guard let pool else { return nil }
        var buffer: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &buffer)
        return buffer
    }

    /// Vẽ bằng hệ toạ độ UIKit (gốc trên-trái) vào một pixel buffer mới.
    private func draw(size: CGSize, _ body: (CGContext) -> Void) -> CVPixelBuffer? {
        guard let buffer = makePixelBuffer(size: size) else { return nil }
        CVPixelBufferLockBaseAddress(buffer, [])
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }

        guard let context = CGContext(
            data: CVPixelBufferGetBaseAddress(buffer),
            width: CVPixelBufferGetWidth(buffer),
            height: CVPixelBufferGetHeight(buffer),
            bitsPerComponent: 8,
            bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
        ) else { return nil }

        context.translateBy(x: 0, y: size.height)
        context.scaleBy(x: 1, y: -1)
        UIGraphicsPushContext(context)
        body(context)
        UIGraphicsPopContext()
        return buffer
    }

    func sampleBuffer(from pixelBuffer: CVPixelBuffer) -> CMSampleBuffer? {
        if formatDescription == nil
            || !CMVideoFormatDescriptionMatchesImageBuffer(formatDescription!, imageBuffer: pixelBuffer) {
            var description: CMVideoFormatDescription?
            CMVideoFormatDescriptionCreateForImageBuffer(allocator: kCFAllocatorDefault,
                                                         imageBuffer: pixelBuffer,
                                                         formatDescriptionOut: &description)
            formatDescription = description
        }
        guard let formatDescription else { return nil }

        var timing = CMSampleTimingInfo(
            duration: CMTime(value: 1, timescale: 30),
            presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()),
            decodeTimeStamp: .invalid
        )
        var sampleBuffer: CMSampleBuffer?
        CMSampleBufferCreateReadyWithImageBuffer(allocator: kCFAllocatorDefault,
                                                 imageBuffer: pixelBuffer,
                                                 formatDescription: formatDescription,
                                                 sampleTiming: &timing,
                                                 sampleBufferOut: &sampleBuffer)
        guard let sampleBuffer else { return nil }

        if let attachments = CMSampleBufferGetSampleAttachmentsArray(sampleBuffer, createIfNecessary: true),
           CFArrayGetCount(attachments) > 0 {
            let dict = unsafeBitCast(CFArrayGetValueAtIndex(attachments, 0), to: CFMutableDictionary.self)
            CFDictionarySetValue(dict,
                                 Unmanaged.passUnretained(kCMSampleAttachmentKey_DisplayImmediately).toOpaque(),
                                 Unmanaged.passUnretained(kCFBooleanTrue).toOpaque())
        }
        return sampleBuffer
    }
}

extension UIImage {
    /// Thu nhỏ ảnh để tiết kiệm bộ nhớ (ảnh iPhone gốc rất lớn).
    func downscaled(maxSide: CGFloat) -> UIImage {
        let longest = max(size.width, size.height)
        guard longest > maxSide else { return self }
        let scale = maxSide / longest
        let newSize = CGSize(width: (size.width * scale).rounded(), height: (size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        return UIGraphicsImageRenderer(size: newSize, format: format).image { _ in
            draw(in: CGRect(origin: .zero, size: newSize))
        }
    }
}
