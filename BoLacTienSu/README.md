# Bộ Lạc Tiền Sử 3D

Game 3D chạy trên trình duyệt (Safari trên iPhone, Chrome, máy tính) — mô phỏng một bộ lạc thời tiền sử:
xây làng, giao việc cho dân, thu thập tài nguyên, khám phá vùng đất phủ sương mù và sinh tồn qua ngày đêm.
Viết bằng JavaScript thuần + [three.js](https://threejs.org) (đã kèm sẵn trong `lib/`), không cần cài đặt hay build.

## Chơi thử

**Trên máy tính:**
```bash
cd BoLacTienSu
npx http-server -p 8080     # hoặc: python3 -m http.server 8080
```
Mở `http://localhost:8080`. (Phải chạy qua máy chủ web, mở thẳng file `index.html` sẽ không chạy vì dùng ES modules.)

**Trên iPhone:** đưa thư mục `BoLacTienSu` lên bất kỳ hosting tĩnh nào (GitHub Pages, Netlify…), mở bằng Safari,
rồi **Chia sẻ → Thêm vào MH chính** để chơi toàn màn hình như một app. Cần iOS 16.4 trở lên.

## Điều khiển

| Thao tác | Cảm ứng | Chuột / bàn phím |
|---|---|---|
| Di chuyển bản đồ | kéo 1 ngón | kéo chuột trái, WASD / mũi tên |
| Phóng to / thu nhỏ | chụm 2 ngón, nút + / − | con lăn |
| Xoay góc nhìn | xoay 2 ngón, nút xoay | kéo chuột phải, Q / E |
| Chọn người / công trình / hang động | chạm | nhấp |

## Hệ thống trong game

- **Thế giới:** địa hình sinh thủ tục 256×256 với núi tuyết, đồi, rừng 3 loài cây, sông có chỗ lội, hồ, thác nước,
  đá, bụi quả, cỏ hoa; ngày đêm (1 ngày = 4 phút), nắng / nhiều mây / mưa / sương mù.
- **Nhân vật:** mỗi người dân có khuôn mặt (mắt, gờ mày, mũi, tai, tóc, râu), màu da, vóc dáng riêng; trang phục đổi theo
  4 thời kỳ; hoạt ảnh đi, chạy, chặt cây, đào đá, hái quả, làm ruộng, xây, săn, ăn, uống, ngủ, ngồi, nhảy múa.
- **Tài nguyên:** gỗ, đá, quả mọng, thịt, ngũ cốc, nước, công cụ, đồng, sắt, đá quý.
- **Công trình (12 loại, 2–4 cấp):** Lửa trại trung tâm, Nhà ở, Kho chứa, Trại đốn gỗ, Chòi hái lượm, Chòi lấy nước,
  Mỏ đá (đá/đồng/sắt), Trại săn, Ruộng, Chuồng thú, Xưởng chế tạo, Tháp canh, Cột Tổ Tiên. Có giàn giáo khi xây, nâng cấp, phá bỏ.
- **Dân cư tự động:** giao việc bằng nút +/−; dân tự đi làm, mang đồ về kho, ăn, uống, ngủ trong nhà ban đêm,
  tự ra sông uống / hái quả khi kho cạn, phụ xây công trình bị bỏ dở; đủ nhà + lương thực thì sinh con, trẻ lớn lên đi làm;
  có tuổi già. Có thể chọn một người và **Ra lệnh** trực tiếp (đi tới, thu hoạch, giúp xây, trinh sát).
- **Sinh tồn:** đói, khát, mệt, sức khoẻ; bầy sói xuất hiện ban đêm (sợ lửa trại), thợ săn xua đuổi.
- **Khám phá:** sương mù che bản đồ; trinh sát theo hướng hoặc chạm bản đồ nhỏ; 3 hang động, 2 di tích cổ (phần thưởng
  vĩnh viễn), mỏ đồng / sắt ở chân núi, 2 bộ lạc khác (giao thương, tặng quà, kết đồng minh → có người đến gia nhập).
- **Thời kỳ:** Nguyên thuỷ → Đồ đá → Đồ đồng → Đồ sắt, mỗi thời kỳ mở khoá công trình, cấp nâng cấp, công cụ và trang phục.
- **Nhiệm vụ:** 19 nhiệm vụ nối tiếp dẫn dắt người chơi, có phần thưởng.
- **Lưu game:** tự lưu mỗi 45 giây và khi rời app (localStorage); sao chép / nhập **mã lưu** để chuyển sang máy khác.
- **Âm thanh:** tổng hợp trực tiếp bằng Web Audio, không cần file âm thanh. Nhạc nền bộ lạc tự sáng tác theo thời gian thực
  (trống da, gõ tre, đàn đá, sáo trúc, tù và; thêm chiêng đồng từ Thời kỳ Đồ đồng), đổi tâm trạng theo ngày / đêm / mưa.
  Âm thanh môi trường theo vị trí camera: gió, sông, thác, mưa, sấm, chim, dế, lửa trại, sói tru. Tiếng chặt cây, đào đá,
  xây, hái, cuốc đất, múc nước của từng người dân to nhỏ và lệch trái / phải theo vị trí. Có tiếng cho xây xong, nhiệm vụ,
  em bé chào đời, lên thời kỳ… Chỉnh âm lượng trong Menu, nút loa để tắt nhanh. Trên iPhone, âm thanh bắt đầu sau lần chạm đầu tiên.
- **Hiệu năng:** cây, đá, cỏ dùng InstancedMesh; mỗi người dân ~11 lần vẽ nhờ gộp hình; chế độ đồ hoạ Thấp cho điện thoại.

## Cấu trúc code

| File | Vai trò |
|---|---|
| `js/world.js` | Địa hình, nước, thác, rừng, đá, bụi quả, cỏ, hang động, di tích, trại bộ lạc |
| `js/fow.js` | Sương mù khám phá (gắn vào shader của mọi vật thể) |
| `js/environment.js` | Bầu trời, mặt trời / trăng, sao, ngày đêm, mây, mưa |
| `js/audio.js` | Nhạc nền và hiệu ứng âm thanh (Web Audio) |
| `js/camera.js` | Camera 3/4 cảm ứng |
| `js/character.js` | Người tiền sử và động vật 3D + hoạt ảnh |
| `js/nav.js` | Lưới dẫn đường A* |
| `js/villagers.js` | AI dân làng: nhu cầu, công việc, ngủ, lệnh |
| `js/wildlife.js` | Hươu, lợn rừng, sói, dê |
| `js/buildings.js`, `js/models.js` | Công trình, đặt / xây / nâng cấp, mô hình từng cấp |
| `js/explore.js`, `js/quests.js` | Khám phá, bộ lạc khác, nhiệm vụ |
| `js/game.js` | Điều phối: kinh tế, dân số, chọn đối tượng, vòng lặp, lưu / tải |
| `js/ui.js`, `css/style.css` | Giao diện tiếng Việt |
| `js/data.js` | Số liệu cân bằng: tài nguyên, công trình, thời kỳ, nghề |

## Đã kiểm thử

Mỗi giai đoạn được chạy thử tự động trong Chromium (mô phỏng tăng tốc nhiều ngày game) trước khi làm tiếp:
tìm đường qua sông, ra lệnh, thu hoạch, xây và nâng cấp, nhu cầu ăn / uống / ngủ, sinh con, sói, trinh sát, hang động,
di tích, giao thương, nhiệm vụ, lên thời kỳ, lưu → tải → chơi tiếp, xuất / nhập mã lưu, và thao tác cảm ứng trên màn hình
iPhone 13 giả lập (kéo, chụm, chạm chọn người, đặt công trình). Một "người chơi máy" chơi từ đầu không gian lận đạt
Thời kỳ Đồ đồng và ~50 dân sau khoảng 14 ngày game.
