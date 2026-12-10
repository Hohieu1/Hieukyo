# Nâng cấp "Hà Nội thu nhỏ" – trạng thái từng hệ thống

Ngăn xếp thật của dự án: JavaScript ES module thuần + three.js r180, va chạm tự viết (`js/world/collision.js`),
không có bước build (chạy thẳng bằng máy chủ tĩnh). Không dùng TypeScript / Vite / Rapier.

Kiểm thử: Chromium headless (swiftshader), mô phỏng trực tiếp `pop.update()` với bước 0,1 s, đo bằng số liệu trong game.

## 1. Giao thông và đèn tín hiệu — XONG (bản 1)

Đã chạy được:
- Đèn 2 pha: xanh 13 s, vàng 3 s, đỏ toàn phần 1 s (`js/traffic/signals.js`).
- Đỏ: dừng trước vạch. Vàng: mỗi xe quyết định một lần (kịp phanh êm thì dừng, không thì đi tiếp, không đổi ý).
- Theo xe trước bằng mô hình IDM, phanh khi xe trước dừng, xếp hàng ở đèn đỏ.
- Xe máy len khe, chỉ khi bên cạnh trống; xe đứng yên không còn trượt ngang.
- Rẽ qua nút bằng đường cong; chỗ ra bên kia đang có xe đứng thì chờ ở vạch (xe máy tìm khe bên cạnh).
- Né người chơi / người đứng dưới lòng đường; gỡ kẹt khi khoá nhau.
- Còi (`hornLogic`):
  - người chơi chắn đường;
  - người đi bộ dưới đường;
  - xe trước đứng im khi không có đèn đỏ;
  - giục khi đèn vừa chuyển xanh;
  - xe máy xin vượt.
- Âm thanh WebAudio tự tổng hợp (`js/core/audio.js`):
  - nền máy xe theo số xe gần và tốc độ;
  - còi xe máy, ô tô, xe tải, xe buýt có trái / phải và nhỏ dần theo khoảng cách;
  - tiếng người rì rầm;
  - chỉnh âm lượng trong menu.
- Người đi bộ: chờ ở vạch, quay nhìn trái – phải rồi mới bước. Đèn cho người đi bộ vẫn chờ xe đang lao tới.

Số đo (90 s, 8 h sáng, quanh nút Trần Nguyên Hãn):

| Chỉ số | Trước khi sửa | Sau khi sửa |
|---|---|---|
| Xe vào nút giao (có đèn) | 263 | 247 |
| Xe vượt đèn đỏ | 4 | **0** |
| Khung có cặp xe chồng nhau | 181 | **4** |
| Hàng chờ dài nhất | — | 29 xe |

Ảnh `docs/gta1_den_do.jpg` (17 h 30) cho thấy xe máy dừng ở vạch khi đèn đỏ.

Chưa có hoặc còn hạn chế:
- Taxi tấp lề đón khách: thuộc hệ thống 4.
- Xe từ hai hướng cắt nhau trong lòng nút đôi khi sượt sát.
- Còi là âm tổng hợp, chưa phải bản ghi thật.
