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

## 2. NPC có đời sống riêng — XONG (bản 1)

Tệp chính: `js/traffic/life.js`, nối vào `js/traffic/pedestrians.js`.

Đã chạy được:
- **Lịch sinh hoạt theo giờ** cho 8 nhóm người: học sinh, văn phòng, cao tuổi, lao động, thanh niên, người lớn, trung niên, tự do.
  - Ai ra phố lúc nào và đang làm gì đều theo lịch.
  - Các hoạt động: đi làm / đi học, đi dạo, đi việc, đi ăn, tập thể dục, đi chơi.
  - Mỗi hoạt động có nhịp đi riêng, xác suất dừng lại và xác suất ghé quán riêng.
- **Hành vi khi đi bộ:**
  - dừng xem điện thoại, ngó hàng, đứng chờ;
  - tránh người chơi đứng chắn.
- **Nhóm bạn / người nhà** 2–3 người cùng lứa:
  - đi cạnh nhau, cùng sang đường;
  - dừng lại nói chuyện, cười đùa và quay mặt vào nhau;
  - người dẫn ngồi quán thì người đi cùng ghé chỗ trống bên cạnh.
- **Cảm xúc:** bình thường, vui, sợ, giận, hoảng loạn. Thể hiện bằng hoạt ảnh và bong bóng lời nói có màu theo cảm xúc.
- **Phản ứng với người chơi:**
  - Bị va khi người chơi chạy: người nóng tính quay lại cãi, chỉ tay; người hiền giật mình rồi đi tiếp.
  - Bị đánh: trúng đòn, lảo đảo, ngã sau vài đòn, rồi dậy chạy. Người nóng tính đứng lại chửi.
  - Người chứng kiến:
    - đứng gần thì ôm đầu sợ rồi chạy;
    - đứng xa thì bỏ chạy, giơ điện thoại quay video hoặc đứng nhìn;
    - người bán hàng quay sang nhìn.
- **Hoạt ảnh mới cho bộ 200 người**: sợ hãi, cãi nhau, cười, ngồi ăn, ra hiệu dừng, thủ thế, đấm, đá, trúng đòn, ngã. Xem `docs/npc_hoat_anh_moi.jpg`.
- Sửa lỗi cũ: người rời quán mất độ lệch trên vỉa hè nên vị trí thành NaN và biến khỏi cảnh.

Số đo (mô phỏng 45 s mỗi mốc giờ, quanh phố Đinh Tiên Hoàng):

| Giờ | Hoạt động của người đi bộ |
|---|---|
| 6 h 30 | đi làm / đi học 13, tập thể dục 2 |
| 12 h | đi ăn 31 (gồm người đang ngồi quán) |
| 20 h 30 | đi chơi 12, đi dạo 3, có 4 nhóm bạn |

- Va chạm: 6/6 người phản ứng (4 cãi lại, 2 sợ rồi đi tiếp).
- Đánh: nạn nhân trúng 3 đòn rồi ngã; 4 người xung quanh bỏ chạy, 2 người bán hàng quay sang nhìn.
- Không có lỗi JavaScript; không còn NPC bị vị trí NaN.

Ảnh: `docs/gta2_fight.jpg` (người bị đánh ngã, người khác bỏ chạy), `docs/gta2_group.jpg` (hai người bạn dừng lại nói chuyện).

Chưa có hoặc còn hạn chế:
- Người bị đánh chưa đánh trả: thuộc hệ thống 5.
- NPC chưa có nhà hay chỗ làm cố định để đi về; lịch chỉ quyết định ai đang ở ngoài phố và làm gì.
- Khuôn mặt NPC chưa đổi nét theo cảm xúc (người mẫu không có khối biểu cảm).
- Chạy trốn đôi khi xuống lòng đường (xe sẽ phanh vì người này được tính là vật cản).
