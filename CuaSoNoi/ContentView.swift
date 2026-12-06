import SwiftUI
import PhotosUI

struct ContentView: View {
    @EnvironmentObject private var pip: PiPManager
    @State private var pickerItems: [PhotosPickerItem] = []
    @State private var loadingImages = false
    @FocusState private var editingText: Bool

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                previewSection
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        Picker("Chế độ", selection: $pip.mode) {
                            ForEach(FloatMode.allCases) { Text($0.title).tag($0) }
                        }
                        .pickerStyle(.segmented)

                        if pip.mode == .text {
                            textSection
                        } else {
                            imageSection
                        }
                        helpSection
                    }
                    .padding()
                }
                .scrollDismissesKeyboard(.interactively)
            }
            .navigationTitle("Cửa Sổ Nổi")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Xong") { editingText = false }
                }
            }
        }
        .onAppear { pip.setup() }
        .onChange(of: pickerItems) { items in loadImages(items) }
        .alert("Thông báo", isPresented: Binding(
            get: { pip.errorMessage != nil },
            set: { if !$0 { pip.errorMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(pip.errorMessage ?? "")
        }
    }

    // MARK: - Xem trước + nút điều khiển

    private var previewSection: some View {
        VStack(spacing: 10) {
            PiPPreviewView(displayLayer: pip.displayLayer)
                .frame(maxWidth: .infinity)
                .frame(height: 210)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(alignment: .topTrailing) {
                    if pip.isActive {
                        Label("Đang nổi", systemImage: "pip")
                            .font(.caption.bold())
                            .padding(6)
                            .background(.green.opacity(0.85), in: Capsule())
                            .padding(8)
                    }
                }

            HStack(spacing: 12) {
                Button { pip.skip(forward: false) } label: {
                    Image(systemName: "backward.fill").frame(width: 44, height: 44)
                }
                Button { pip.togglePlaying() } label: {
                    Image(systemName: pip.isPlaying ? "pause.fill" : "play.fill").frame(width: 44, height: 44)
                }
                Button { pip.skip(forward: true) } label: {
                    Image(systemName: "forward.fill").frame(width: 44, height: 44)
                }
                Button { pip.restart() } label: {
                    Image(systemName: "arrow.counterclockwise").frame(width: 44, height: 44)
                }

                Spacer()

                Button {
                    editingText = false
                    pip.isActive ? pip.stopPiP() : pip.startPiP()
                } label: {
                    Label(pip.isActive ? "Tắt nổi" : "Bật nổi",
                          systemImage: pip.isActive ? "pip.exit" : "pip.enter")
                        .font(.headline)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(pip.isActive ? Color.red : Color.accentColor, in: Capsule())
                        .foregroundStyle(.white)
                }
            }
            .buttonStyle(.plain)
            .font(.title3)
        }
        .padding(.horizontal)
        .padding(.vertical, 10)
        .background(Color(.secondarySystemBackground))
    }

    // MARK: - Văn bản

    private var textSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("Nội dung cần đọc").font(.headline)
                Spacer()
                Button {
                    if let s = UIPasteboard.general.string { pip.text = s; pip.restart() }
                } label: { Label("Dán", systemImage: "doc.on.clipboard") }
                Button(role: .destructive) { pip.text = ""; pip.restart() } label: {
                    Label("Xoá", systemImage: "trash")
                }
            }
            .labelStyle(.titleAndIcon)
            .font(.subheadline)

            TextEditor(text: $pip.text)
                .focused($editingText)
                .frame(minHeight: 160)
                .padding(6)
                .scrollContentBackground(.hidden)
                .background(Color(.tertiarySystemBackground), in: RoundedRectangle(cornerRadius: 10))

            sliderRow(title: "Cỡ chữ", value: $pip.fontSize, range: 20...120, step: 2,
                      display: "\(Int(pip.fontSize))")
            sliderRow(title: "Tốc độ cuộn", value: $pip.speed, range: 10...300, step: 5,
                      display: "\(Int(pip.speed))")

            Toggle("Căn giữa", isOn: $pip.centered)

            VStack(alignment: .leading) {
                Text("Màu").font(.subheadline)
                Picker("Màu", selection: $pip.theme) {
                    ForEach(ColorTheme.allCases) { Text($0.title).tag($0) }
                }
                .pickerStyle(.menu)
            }

            VStack(alignment: .leading) {
                Text("Hình dạng cửa sổ").font(.subheadline)
                Picker("Tỉ lệ", selection: $pip.ratio) {
                    ForEach(WindowRatio.allCases) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
            }
        }
    }

    // MARK: - Ảnh

    private var imageSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            PhotosPicker(selection: $pickerItems, maxSelectionCount: 30, matching: .images) {
                Label(pip.images.isEmpty ? "Chọn ảnh" : "Chọn lại ảnh (\(pip.images.count))",
                      systemImage: "photo.on.rectangle")
                    .frame(maxWidth: .infinity)
                    .padding()
                    .background(Color(.tertiarySystemBackground), in: RoundedRectangle(cornerRadius: 10))
            }

            if loadingImages {
                ProgressView("Đang tải ảnh…")
            }

            if !pip.images.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(pip.images.indices, id: \.self) { index in
                            Image(uiImage: pip.images[index])
                                .resizable()
                                .scaledToFill()
                                .frame(width: 70, height: 70)
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 8)
                                        .stroke(index == pip.currentIndex ? Color.accentColor : .clear, lineWidth: 3)
                                )
                                .onTapGesture { pip.currentIndex = index }
                        }
                    }
                }

                sliderRow(title: "Tự chuyển ảnh sau (khi bấm ▶︎)", value: $pip.slideSeconds,
                          range: 2...30, step: 1, display: "\(Int(pip.slideSeconds)) giây")
            }
        }
    }

    // MARK: - Hướng dẫn

    private var helpSection: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Cách dùng với CapCut").font(.headline)
            Group {
                Text("1. Nhập văn bản hoặc chọn ảnh, chỉnh cỡ chữ / tốc độ.")
                Text("2. Bấm **Bật nổi** (hoặc vuốt về màn hình chính) → cửa sổ nổi xuất hiện.")
                Text("3. Mở CapCut → Lồng tiếng / Ghi âm. Kéo cửa sổ ra góc, chụm/kéo 2 ngón để phóng to thu nhỏ.")
                Text("4. Trong cửa sổ nổi: ▶︎ để cuộn chữ (hoặc chạy ảnh), ⏪ ⏩ để lùi / tiến.")
                Text("Nếu không thấy cửa sổ: Cài đặt → Cài đặt chung → Hình trong hình → bật “Tự động bắt đầu PiP”.")
                    .foregroundStyle(.secondary)
            }
            .font(.footnote)
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.tertiarySystemBackground), in: RoundedRectangle(cornerRadius: 10))
    }

    // MARK: - Helpers

    private func sliderRow(title: String, value: Binding<Double>, range: ClosedRange<Double>,
                           step: Double, display: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(title).font(.subheadline)
                Spacer()
                Text(display).font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
            }
            Slider(value: value, in: range, step: step)
        }
    }

    private func loadImages(_ items: [PhotosPickerItem]) {
        guard !items.isEmpty else { return }
        loadingImages = true
        Task {
            var loaded: [UIImage] = []
            for item in items {
                if let data = try? await item.loadTransferable(type: Data.self),
                   let image = UIImage(data: data) {
                    loaded.append(image.downscaled(maxSide: 2048))
                }
            }
            await MainActor.run {
                pip.images = loaded
                loadingImages = false
            }
        }
    }
}
