# Hải Thành — Kiến trúc kỹ thuật

Game thế giới mở 3D góc nhìn thứ ba / thứ nhất, chạy trên trình duyệt (iPhone, Android, máy tính).
Bối cảnh, nhân vật, bản đồ và tài sản đều là của riêng dự án. Lấy cảm hứng thể loại từ các game thành phố mở,
nhưng không sao chép tên, nhân vật, bản đồ hay hình ảnh của game nào.

Công nghệ: JavaScript (ES module, không cần bước build) + three.js r180 (WebGL 2).
Nhân vật dựng bằng Blender (bpy) từ dữ liệu MakeHuman CC0, xuất GLB có xương và hoạt ảnh
(xem `BoLacTienSu/tools/charbuild`).

## 1. Nguyên tắc

1. **Mỗi hệ thống là một module độc lập**, giao tiếp qua `Game` (đối tượng trung tâm) và `EventBus`.
   Không module nào đụng vào DOM hay trạng thái nội bộ của module khác.
2. **Mô phỏng bước cố định** 60 Hz (vật lý, AI, va chạm); vẽ theo tốc độ màn hình. Nhờ vậy di chuyển
   giống nhau trên máy nhanh và máy chậm, và kiểm thử tự động chạy được không cần màn hình.
3. **Dữ liệu tách khỏi mã**: bố cục thành phố (`world/layout.js`), chỉ số nhân vật (`config.js`).
   Thêm quận mới = thêm dữ liệu, không sửa bộ sinh.
4. **Mọi tính năng đã có trong game đều chạy thật.** Không có nút giả, không có màn hình "sắp có".
   Tính năng chưa làm thì chưa xuất hiện trong game.
5. **Hiệu năng cho điện thoại là điều kiện bắt buộc**: gộp hình học theo khối phố, dùng instancing,
   bóng đổ chỉ quanh người chơi, giới hạn tỉ lệ điểm ảnh.

## 2. Cấu trúc thư mục

```
ThanhPho/
├── index.html            khung trang, importmap three.js
├── manifest.json         cài lên màn hình chính như app
├── css/style.css         giao diện HUD, menu, điều khiển cảm ứng
├── lib/                  three.js r180 + GLTFLoader, SkeletonUtils, BufferGeometryUtils
├── models/hero.glb       nhân vật chính (xương MakeHuman 163 xương, 14 hoạt ảnh thân + 7 hoạt ảnh mặt)
├── docs/KIEN_TRUC.md     tài liệu này
└── js/
    ├── main.js           khởi động: tạo Game, màn hình chờ, menu chính
    ├── config.js         hằng số: tốc độ, trọng lực, máu, thể lực, kỹ năng, chất lượng đồ hoạ
    ├── game.js           lớp Game: giữ mọi hệ thống, vòng lặp bước cố định, lưu / tải
    ├── core/
    │   ├── events.js     EventBus (on / off / emit)
    │   ├── input.js      gộp bàn phím, chuột (khoá con trỏ), cảm ứng, tay cầm → "hành động"
    │   ├── save.js       lưu / tải localStorage có phiên bản, tự lưu định kỳ
    │   └── rng.js        sinh số ngẫu nhiên có hạt giống (thành phố giống nhau mỗi lần chơi)
    ├── world/
    │   ├── layout.js     dữ liệu bản đồ: lưới khối phố, loại quận, công viên, bờ biển
    │   ├── textures.js   sinh vân mặt tiền (cửa sổ, đèn đêm), nhựa đường, vỉa hè, cỏ, cát
    │   ├── city.js       dựng thành phố từ layout: đường, vỉa hè, nhà, mái, công viên, cây, đèn
    │   ├── collision.js  thế giới va chạm tĩnh: hộp AABB + lưới băm không gian, dò mặt đất, bắn tia
    │   ├── props.js      vật thể tương tác: ghế băng (ngồi), bao cát (đấm tập)
    │   └── sky.js        chu kỳ ngày đêm: mặt trời, bầu trời, sương, đèn đường, cửa sổ sáng đêm
    ├── player/
    │   ├── character.js  nạp GLB, bộ trộn hoạt ảnh, chuyển clip mượt, chồng hoạt ảnh mặt
    │   ├── controller.js máy trạng thái di chuyển: đứng/đi/chạy/chạy nhanh/nhảy/rơi/leo/đánh/ngồi
    │   └── stats.js      máu, thể lực, kỹ năng (Thể lực, Sức mạnh) tăng theo luyện tập
    ├── camera/
    │   └── camera.js     camera sau lưng có va chạm tường, góc nhìn thứ nhất, thu phóng
    └── ui/
        ├── hud.js        thanh máu / thể lực, đồng hồ, gợi ý tương tác, thông báo
        ├── minimap.js    bản đồ nhỏ xoay theo hướng nhìn + bản đồ lớn
        ├── touch.js      cần điều khiển ảo, vùng xoay nhìn, nút hành động
        └── menu.js       menu tạm dừng: tiếp tục, lưu, tải, cài đặt, hướng dẫn
```

## 3. Luồng chạy

```
main.js → new Game(canvas)
  ├─ Engine: renderer, scene, camera, resize
  ├─ Input (nghe sự kiện DOM, gamepad poll mỗi khung)
  ├─ World: City.build(layout) → Collision.add(hộp) ; Sky
  ├─ Player: Character.load('models/hero.glb') ; Controller ; Stats
  ├─ CameraRig
  └─ UI: HUD, Minimap, Touch, Menu

Mỗi khung hình (requestAnimationFrame):
  input.poll()                       ← đọc tay cầm
  while (tích luỹ ≥ 1/60):           ← bước cố định
      controller.step(dt)            ← di chuyển + va chạm + trạng thái
      stats.step(dt) ; sky.step(dt)
  character.update(dt_thật)          ← hoạt ảnh
  cameraRig.update(dt_thật)          ← camera theo người chơi, tránh tường
  hud / minimap update ; renderer.render
```

## 4. Hệ thống va chạm

- Mọi vật cản tĩnh là **hộp AABB** `{minX,minY,minZ,maxX,maxY,maxZ}` đặt vào lưới băm ô 16 m.
- Nhân vật là **hình trụ** bán kính 0,35 m, cao 1,8 m.
  - Ngang: đẩy hình tròn ra khỏi các hộp chắn ngang thân (trừ phần dưới bước chân 0,45 m).
  - Dọc: mặt đất = đỉnh hộp cao nhất dưới chân trong bán kính → bước lên vỉa hè, bậc thềm, ghế.
  - Leo: chạm tường có mép cao 0,6–2,3 m trên chân + bấm nhảy → leo lên mép.
- Camera bắn tia (slab test) từ vai nhân vật ra sau, gặp hộp thì kéo lại gần.

## 5. Lộ trình các giai đoạn

Mỗi giai đoạn kết thúc bằng một bản chơi được, có kiểm thử tự động (Playwright) trước khi sang giai đoạn sau.

| GĐ | Nội dung | Trạng thái |
|----|----------|-----------|
| 1 | Kiến trúc, nhân vật chính (đi, chạy, chạy nhanh, nhảy, leo mép, đấm, đá, ngồi), khu phố trung tâm + công viên + bờ biển, va chạm, camera góc 3/góc 1, máu, thể lực, kỹ năng, ngày đêm, bản đồ nhỏ, lưu / tải, điều khiển cảm ứng + phím chuột + tay cầm | **đang làm** |
| 2 | Người dân (NPC) đi bộ theo vỉa hè, lịch sinh hoạt theo giờ, phản ứng khi bị đánh / sợ hãi; thời tiết (mưa, sương mù) | |
| 3 | Xe: lên/xuống xe, lái ô tô và xe máy có vật lý bánh xe, va chạm, hư hỏng; giao thông AI theo làn, đèn tín hiệu | |
| 4 | Cảnh sát tuần tra, mức truy nã 1–5 sao, truy đuổi bằng chân và bằng xe, mất dấu | |
| 5 | Tiền, cửa hàng (quần áo, đồ ăn, vũ khí), đổi trang phục, vũ khí cận chiến và súng | |
| 6 | Mở rộng bản đồ: khu dân cư, biệt thự, khu ổ chuột, khu công nghiệp, bến cảng, cao tốc, cầu, hầm, núi; nhà vào được bên trong; nhà ở, gara | |
| 7 | Nhiệm vụ chính / phụ, cốt truyện, đoạn hội thoại; tối ưu và đánh bóng | |

## 6. Lưu tiến trình

Khoá `haithanh.save.v1` trong localStorage:
`{ version, savedAt, player:{x,y,z,heading,health,stamina}, skills:{stamina,strength}, time:{day,hour}, settings }`.
Tự lưu mỗi 30 giây và khi rời trang; có lưu / tải thủ công trong menu.
Phiên bản lưu tăng khi đổi cấu trúc; bản lưu cũ được chuyển đổi hoặc bỏ qua an toàn.
