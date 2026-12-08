> Repo này có 2 dự án: **Cửa Sổ Nổi** (app iPhone, bên dưới) và **[Bộ Lạc Tiền Sử 3D](BoLacTienSu/README.md)** (game 3D chạy trên trình duyệt).

# Cửa Sổ Nổi (iPhone)

App iPhone hiển thị **văn bản cuộn** hoặc **ảnh** trong một **cửa sổ nổi** đè lên app khác
(CapCut, Camera, TikTok…) — dùng để nhìn kịch bản / ảnh khi đọc lồng tiếng, ghi âm, quay video.

## Cách hoạt động

iOS không cho app vẽ đè lên app khác. Cách duy nhất là **Hình trong hình (Picture in Picture)**.
App vẽ chữ / ảnh thành khung hình video (30 khung/giây) rồi đưa vào cửa sổ PiP, nên cửa sổ:

- nổi trên mọi app, kéo đi đâu cũng được, chụm 2 ngón để phóng to / thu nhỏ;
- nút **▶︎ / ⏸** trong cửa sổ = bắt đầu / dừng cuộn chữ (hoặc tự chuyển ảnh);
- nút **⏪ / ⏩** = lùi / tiến nửa khung chữ (hoặc ảnh trước / ảnh sau);
- vạch đỏ bên trái là vị trí dòng đang đọc.

## Tính năng

- Chế độ **Văn bản**: dán kịch bản, chỉnh cỡ chữ, tốc độ cuộn, màu, căn giữa, hình dạng cửa sổ (16:9, 4:3, 1:1, 3:4, 9:16).
- Chế độ **Ảnh**: chọn tối đa 30 ảnh, chạm để chọn ảnh hiển thị, tự chuyển ảnh sau N giây.
- Cài đặt và văn bản được lưu lại.

## Cài lên iPhone

### Cách 1 — Có máy Mac
```bash
brew install xcodegen
xcodegen generate
open CuaSoNoi.xcodeproj
```
Trong Xcode: chọn target **CuaSoNoi** → *Signing & Capabilities* → chọn Team (Apple ID miễn phí cũng được)
→ cắm iPhone → bấm ▶︎ Run.

### Cách 2 — Không có Mac (dùng Windows)
1. Mỗi lần push code, GitHub Actions tự build file `CuaSoNoi.ipa` (chưa ký).
   Vào tab **Actions** của repo → chọn lần chạy mới nhất → tải **CuaSoNoi-ipa**.
2. Cài file `.ipa` bằng **Sideloadly** hoặc **AltStore** trên Windows với Apple ID của bạn
   (Apple ID miễn phí: app hết hạn sau 7 ngày, cài lại là dùng tiếp).
3. Trên iPhone: Cài đặt → Cài đặt chung → Quản lý VPN & Thiết bị → tin cậy Apple ID của bạn;
   và bật **Chế độ nhà phát triển** (Cài đặt → Quyền riêng tư & Bảo mật) nếu được hỏi.

## Dùng với CapCut

1. Mở app, nhập văn bản (hoặc chọn ảnh), chỉnh cỡ chữ / tốc độ.
2. Bấm **Bật nổi** (hoặc chỉ cần vuốt về màn hình chính).
3. Mở CapCut → **Âm thanh → Lồng tiếng**. Kéo cửa sổ nổi ra chỗ không che nút ghi.
4. Bấm ▶︎ trong cửa sổ nổi để chữ bắt đầu cuộn, rồi bấm ghi âm trong CapCut.

Nếu cửa sổ không hiện: **Cài đặt → Cài đặt chung → Hình trong hình → bật "Tự động bắt đầu PiP"**.

## Cấu trúc code

| File | Vai trò |
|---|---|
| `CuaSoNoi/PiPManager.swift` | Quản lý PiP, vòng vẽ 30 fps, nút điều khiển trong cửa sổ nổi |
| `CuaSoNoi/FrameRenderer.swift` | Vẽ chữ (TextKit) / ảnh vào pixel buffer → sample buffer |
| `CuaSoNoi/ContentView.swift` | Giao diện tiếng Việt |
| `CuaSoNoi/PiPPreviewView.swift` | Khung xem trước (bắt buộc để iOS cho bật PiP) |
| `project.yml` | Cấu hình XcodeGen (tạo file `.xcodeproj`) |
| `.github/workflows/build-ipa.yml` | Build `.ipa` tự động trên GitHub |

Yêu cầu: iOS 16 trở lên.
