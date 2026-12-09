# Phố Hà Nội — Kiến trúc kỹ thuật

Game thế giới mở góc nhìn thứ ba / thứ nhất chạy trên trình duyệt (ưu tiên iPhone Safari), dựng bằng three.js.
Bản đồ là **Hà Nội thật**: mọi toà nhà, con đường, cây cầu, hồ, sông, công viên, đường sắt và tên phố lấy từ
OpenStreetMap (© Những người đóng góp OpenStreetMap, giấy phép ODbL — ghi nguồn trong game, trên bản đồ lớn và menu).
Cốt truyện, nhân vật, nhiệm vụ đều là sáng tác riêng.

Vùng phủ hiện tại: nội thành ~16 × 18 km quanh Hồ Gươm (Hoàn Kiếm, Ba Đình, Đống Đa, Hai Bà Trưng, Tây Hồ,
Cầu Giấy, Thanh Xuân, Hoàng Mai, Long Biên…). Mở rộng thêm chỉ cần tải thêm ô z14 và chạy lại công cụ dựng bản đồ.

## 1. Nguyên tắc

- Mỗi giai đoạn chạy được, kiểm thử được, không có mã giả.
- Dữ liệu tách khỏi mã: bản đồ là JSON + ảnh trong `data/hanoi/`, dựng lại bằng `tools/hanoi/build_map.py`.
- Điện thoại trước: chỉ nạp 3 × 3 ô 1 km quanh người chơi, dựng hình học trong Web Worker,
  nhà gộp theo loại mặt tiền (khoảng 10 lệnh vẽ cho một ô), vân bề mặt sinh bằng canvas (không phải tải ảnh).
- Mô phỏng bước cố định 60 Hz, hình vẽ theo khung hình của máy.
- Mọi điều khiển đi qua `Input` (bàn phím, chuột, cảm ứng, tay cầm) thành "hành động" chung.

## 2. Cấu trúc thư mục

```
ThanhPho/
  index.html            khung trang, HUD, nút cảm ứng, menu, màn tải
  css/style.css
  lib/                  three.js r180 + GLTFLoader (MIT)
  models/hero.glb       nhân vật chính (MakeHuman CC0, dựng bằng BoLacTienSu/tools/charbuild, biến thể 'hero')
  data/hanoi/
    index.json          khung bản đồ, danh sách ô, tên phường / khu phố, ghi nguồn
    c_<i>_<j>.json      một ô 1 km (toạ độ đề-xi-mét từ góc tây bắc ô)
    map.png             ảnh bản đồ tổng 4 m/điểm ảnh cho bản đồ nhỏ / lớn
  tools/hanoi/build_map.py   ô vector OpenMapTiles z14 → dữ liệu trên
  js/
    main.js             màn tải, Chơi mới / Chơi tiếp
    game.js             ghép hệ thống, vòng lặp, lưu / tải, menu
    config.js           hằng số (tốc độ, trọng lực, thể lực, chất lượng đồ hoạ)
    core/               events (kênh sự kiện), input, save (localStorage có phiên bản), rng
    world/
      city.js           nạp / gỡ ô, tạo lưới, cây ven đường, va chạm, tên đường, tìm chỗ đứng
      chunkWorker.js    Web Worker: JSON ô → mảng đỉnh (tường, mái, đường, nước, cỏ, ray)
      collision.js      lưới không gian: đoạn tường, hộp, sàn đa giác; đẩy ra, mặt đất, bắn tia
      textures.js       mặt tiền (kính, văn phòng, chung cư, nhà ống, cửa hàng, biệt thự) + đèn cửa sổ đêm
      sky.js            giờ trong ngày, mặt trời / trăng, màu trời, sương, sao
    player/
      character.js      nạp GLB, trộn hoạt ảnh thân + mặt
      controller.js     đi / chạy / chạy nhanh, nhảy, rơi, leo mép, đấm, đá, ngồi, chết / hồi sinh
      stats.js          máu, thể lực, kỹ năng (tăng khi luyện), tiền
    camera/followCam.js camera sau vai kiểu GTA, tránh tường, phóng to, góc nhìn thứ nhất
    ui/                 hud, maps (nhỏ + lớn), touch (cần ảo + nút)
  docs/KIEN_TRUC.md
```

## 3. Dữ liệu bản đồ

Toạ độ cục bộ: gốc tại tâm Hồ Gươm (21.0288, 105.8524), x hướng đông, z hướng nam, y lên, đơn vị mét
(Mercator nhân cos vĩ độ gốc). Mỗi ô 1 km:

| khoá | nội dung |
|---|---|
| b | toà nhà: chiều cao, độ cao đáy, vòng ngoài (render_height của OSM, mặc định 6 m) |
| r / p / k | mặt đường xe (nới rộng theo cấp đường) / lối đi bộ / mặt cầu |
| w | mặt nước đã trừ phần cầu (bờ nước là tường chắn, cầu đi qua được) |
| g | cỏ, công viên (0) và rừng cây (1) |
| t / n / tr | đường ray / tên đường (đường gấp khúc) / cây ven đường |

Chọn mặt tiền theo chiều cao và diện tích: ≥ 45 m kính / văn phòng; 20–45 m chung cư / văn phòng;
nhà nhỏ dưới 260 m² là nhà ống (62% có tầng trệt cửa hàng mái hiên sọc); màu tường theo bảng màu phố cổ.

## 4. Luồng chạy một khung hình

1. `Input.poll` gộp mọi thiết bị.
2. Bước mô phỏng 60 Hz: `Controller.update` (di chuyển theo hướng camera, va chạm, trọng lực, hoạt ảnh).
3. `Hero.update` (bộ trộn hoạt ảnh), `Sky.update` (giờ, ánh sáng), đèn cửa sổ theo độ tối.
4. `FollowCam.update` (xoay, tránh tường).
5. HUD, bản đồ nhỏ, tự lưu mỗi 60 giây và khi chuyển ứng dụng.
6. `City.update`: xin worker ô mới gần trước, dựng tối đa 1 ô mỗi khung hình, gỡ ô xa.

## 5. Va chạm

`Collision` là lưới băm ô 8 m, nạp / gỡ theo nhóm (mỗi ô bản đồ một nhóm):
- **đoạn tường** (cạnh toà nhà theo đúng đường viền thật, bờ nước): đẩy hình tròn nhân vật ra theo điểm gần nhất;
- **sàn đa giác** (mái nhà): đứng lên được; leo mép tường thấp rồi đi trên mái;
- **hộp** (thân cây, đồ vật sau này).
Camera bắn tia từ vai ra để không xuyên tường.

## 6. Lộ trình

| GĐ | nội dung | trạng thái |
|---|---|---|
| 1 | bản đồ Hà Nội thật, nhân vật, di chuyển, leo, đấm / đá, máu / thể lực / kỹ năng, ngày đêm, bản đồ, lưu / tải, điều khiển cảm ứng | đang làm |
| 2 | người đi đường (NPC) đi trên vỉa hè, đánh nhau, phản ứng | |
| 3 | xe máy, ô tô, giao thông theo làn trên mạng đường thật, đèn giao thông | |
| 4 | công an và mức truy nã | |
| 5 | nhiệm vụ, cốt truyện, tiền, cửa hàng, quần áo | |
| 6 | vũ khí, nhà ở, thời tiết (mưa, nồm, sương) | |
| 7 | âm thanh, tối ưu, nội thất vào được | |

## 7. Lưu tiến trình

`localStorage['phohanoi.save.v1']`: `{version, savedAt, player:{x,y,z,yaw}, stats:{health, stamina, skills, money}, hour, cam}`.
Bản lưu sai phiên bản hoặc hỏng bị bỏ qua an toàn. Cài đặt (đồ hoạ, độ nhạy, đảo trục) ở `phohanoi.settings`.
