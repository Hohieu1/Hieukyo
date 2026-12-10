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

## 3. Cửa hàng và kinh tế

Tất cả nằm trên dãy phố mẫu Trần Nguyên Hãn, sát nơi xuất phát. Tên cửa hàng, ngân hàng và cây xăng đều là tên hư cấu.

| Cửa hàng | Nhà | Giờ mở | Làm được gì |
|---|---|---|---|
| Phở Bò Cô Tư | tube02 | 6:00–13:30, 17:00–22:00 | gọi món, ngồi ăn, trả tiền theo hoá đơn |
| Cơm Bình Dân Bà Sáu | tube09 | 10:00–14:00, 17:00–21:00 | như trên |
| Cà Phê Góc Phố | tube10 | 7:00–23:00 | gọi đồ uống, ngồi uống, trả tiền |
| Tạp Hoá Mini 24h | shop01 | cả ngày | mua nước, bánh, mì cốc (dùng ngay) |
| Thời Trang Mây | tube07 | 9:00–22:00 | thử đồ, mua áo khoác / áo phông / quần / mũ / kính |
| Ngân Hàng Sông Hồng | tube08 | 8:00–16:30 | gửi và rút tiền tại quầy; ATM bên ngoài rút 24/7 (phí 1.100 ₫) |
| Sửa Xe Anh Tuấn | tube04 | 7:00–19:00 | bán mũ bảo hiểm; bảng giá vá săm, thay dầu… |
| Xăng Dầu Phố Cổ | lô góc ngã tư (thay biệt thự villa02) | 5:00–23:00 | cửa hàng tiện lợi; bảng giá xăng |

**Cách chơi.** Đứng trước cửa hàng, dòng gợi ý hiện tên, tình trạng và giờ mở. Bấm **E** (trên điện thoại là nút "Vào") để mở bảng mua bán, **Esc** để đóng.

**Quán ăn:**
- Chọn món rồi bấm "Gọi món & ngồi ăn". Nhân vật ngồi vào ghế trống; mỗi quán giữ riêng một ghế cho người chơi.
- Trong lúc ăn, no, máu và thể lực tăng dần.
- Ăn xong, chủ quán nói "em tính tiền nhé" và mang hoá đơn ghi từng món. Trả bằng tiền mặt.
- Nếu không đủ tiền mặt, hoá đơn chỉ đường ra ATM.
- Đứng dậy đi xa quán 9 m khi chưa trả tiền là **ăn quỵt**:
  - chủ quán la lên;
  - người ngồi gần quay ra nói "Ăn quỵt kìa!";
  - quán ghi nợ và không bán tiếp cho tới khi bạn trả nợ;
  - game phát sự kiện `crime` để hệ thống 5 (cảnh sát) dùng.

**Chỉ số mới:**
- **No / đói** (thanh màu cam dưới thanh thể lực):
  - giảm từ no đến đói sau khoảng 25 phút chơi;
  - dưới 15%: hồi thể lực chậm một nửa, kèm thông báo đói;
  - 0%: mất máu chậm.
- **Tài khoản ngân hàng:** khởi đầu 2.000.000 ₫, lãi 0,1% mỗi ngày trong game.
- Tiền mặt, tài khoản, đồ đã mua, đồ đang mặc và các khoản nợ đều được lưu.

**Thời trang:**
- Đổi màu áo khoác, áo trong và quần ngay trên ảnh vải của nhân vật chính. Ảnh được phân vùng áo khoác / áo sọc / quần jean; nếp vải và đường may vẫn giữ nguyên.
- Phụ kiện gắn vào xương đầu: mũ lưỡi trai, kính râm, mũ bảo hiểm 3/4.
- Thử đồ thấy ngay trên người. Đóng bảng mà chưa mua thì trả lại đồ cũ.

**NPC:**
- Mỗi cửa hàng có người bán: bà bán phở, thợ sửa xe ngồi ghế thấp cạnh xe, bảo vệ ngân hàng, nhân viên bơm xăng, thu ngân.
- Khách tự ghé vào ngồi ăn hoặc uống, xem quần áo, xếp hàng ATM.
- Khách quán ăn và cà phê ra quầy trả tiền trước khi đi; đôi khi có bong bóng lời nói "Tính tiền cho anh".
- Hết giờ thì khách ăn nốt rồi về, người bán dọn hàng, cửa cuốn kéo xuống. Biển hộp đèn sáng khi trời tối.

**Số đo kiểm thử** (trình duyệt Chromium, dựng hình bằng phần mềm):
- 8/8 cửa hàng dựng xong và đều có người bán.
- Lúc 12 h:
  - phở 7–8 khách;
  - cà phê 5–6;
  - cơm 3–4;
  - thời trang 2;
  - tạp hoá 2;
  - ATM 1–2.
- Lúc 15 h, quán phở và quán cơm đóng cửa và khách lần lượt rời đi.
- Ăn phở bò tái và trà đá: no tăng 54, hoá đơn 55.000 ₫, trả xong tiền mặt giảm đúng 55.000 ₫.
- Ăn quỵt cơm sườn: nợ 40.000 ₫, quán từ chối bán; trả nợ xong thì bán lại.
- Rút ATM 500.000 ₫: tài khoản giảm 501.100 ₫. Gửi tại quầy 100.000 ₫: tài khoản tăng 100.000 ₫.
- Quầy ngân hàng lúc 20 h báo đóng cửa và chỉ ra cây ATM.
- Mua áo khoác da bò 650.000 ₫ và mũ lưỡi trai 90.000 ₫. Quần kaki 320.000 ₫ không mua được vì không đủ tiền, nút Mua bị khoá.
- Không có lỗi JavaScript.

Ảnh:
- `docs/gta3_cua_hang.jpg`: các cửa hàng, cây xăng, cửa cuốn buổi tối.
- `docs/gta3_ca_phe.jpg`: gợi ý E và bảng gọi đồ uống khi đang chơi.
- `docs/gta3_hoa_don.jpg`: hoá đơn quán phở.
- `docs/gta3_an_va_mua_do.jpg`: ngồi ăn cơm; mặc áo khoác vừa mua.
- `docs/gta3_trang_phuc.jpg`: mũ lưỡi trai, kính râm, mũ bảo hiểm, đổi màu áo và quần.

Chưa có hoặc còn hạn chế:
- Sửa xe và đổ xăng chỉ hiện bảng giá. Cần xe máy của người chơi, sẽ có ở hệ thống 6 (lái xe).
- Không vào được bên trong nhà; mọi giao dịch diễn ra ở quầy trên vỉa hè hoặc trước cửa, đúng kiểu phố Hà Nội.
- Thời trang chỉ đổi màu và phụ kiện, chưa đổi kiểu dáng quần áo.
- Doanh thu của khách NPC chỉ là con số ước lượng, chưa ảnh hưởng gì tới gameplay.
- Nhà tube09 và tube10 còn biển cũ ở tầng trên, nằm trên biển cửa hàng mới.

## 4. Bản đồ địa điểm, lái xe, cướp xe, ẩu đả — XONG (bản 1)

### Bản đồ hiển thị mọi cửa hàng
- **Bản đồ nhỏ** (góc trên trái): ký hiệu riêng cho từng loại. Có phở, cơm, cà phê, tạp hoá, thời trang, ngân hàng/ATM, sửa xe, cây xăng. Quán đang đóng hiện mờ.
- Ký hiệu **xe của bạn** và **điểm đến** luôn hiện. Khi ở ngoài tầm, chúng được ghim ở mép bản đồ để biết hướng.
- **Bản đồ lớn** (M):
  - Danh sách địa điểm bên trái, kèm trạng thái mở/đóng và khoảng cách.
  - Bấm một dòng để đặt điểm đến (cờ tím), hoặc chạm thẳng lên bản đồ.
  - Khi thu nhỏ, các quán gộp thành một chấm có số. Nhãn tên không chồng lên nhau.
- Đến nơi (cách dưới 7 m) thì có thông báo và cờ tự bỏ.

![Bản đồ lớn](gta4_ban_do_dia_diem.jpg)

### Lái xe (js/player/driving.js)
- **Xe của bạn:** một chiếc xe số đỗ ngay cạnh chỗ xuất phát, xăng còn ít. Bấm **F** để lên.
- **Điều khiển:**
  - W ga, S phanh/lùi, A/D lái, Shift tăng tốc, Space phanh tay.
  - H còi: người đi bộ phía trước giật mình tránh.
  - L đèn pha: có đèn chiếu thật lên mặt đường.
  - Z/C xi-nhan: nháy và tự tắt sau khi rẽ xong.
  - Có đèn phanh.
- **Vật lý:**
  - Xe máy nghiêng khi cua, bánh quay, bánh trước bẻ lái.
  - Ô tô và xe tải có quán tính, ga, phanh và cua khác nhau.
- **Va chạm:**
  - Tường, cây, cột: xe bật lại và mất độ bền.
  - Xe AI: xe AI dừng lại và bấm còi. Đâm mạnh vào xe máy AI thì người lái ngã ra đường, xe đổ nằm lại.
  - Người đi bộ: đi chậm thì đẩy họ sang bên. Đi nhanh thì họ ngã; người xung quanh chạy, quay video hoặc la lên.
- **Xăng và độ bền:**
  - Hết xăng (hoặc hết pin với xe máy điện) thì xe không tăng tốc được.
  - Dưới 35% độ bền: xe bốc khói và chạy chậm. 0% thì không chạy được.
- **Bảng đồng hồ:**
  - Kim tốc độ, km/h, số D/R/N/P.
  - Thanh xăng (số lít), thanh độ bền.
  - Đèn báo xi-nhan, đèn pha, phanh tay; số km đã đi.
- **Xuống xe:** dừng lại rồi bấm F. Xe đỗ lại thành "xe của bạn" (hiện trên bản đồ, lên lại được) và chặn đường xe AI.
- **Điện thoại:** cần ảo để lái. Các nút đổi thành Phanh tay, Còi, Đèn, Tăng tốc; có thêm nút Xe / Xuống xe.
- **Cây xăng** (trụ bơm) và **tiệm sửa xe** giờ phục vụ thật:
  - Đổ đầy RON 95 / E5 hoặc đổ 50.000 ₫. Giá tính theo số lít còn thiếu.
  - Sửa toàn bộ: giá theo % hỏng. Thay dầu, má phanh, vá săm, rửa xe.
  - Không đủ tiền mặt thì nút bị khoá.

![Lái xe máy](gta4_lai_xe_may.jpg)
![Ô tô ban đêm, đèn pha, xi-nhan](gta4_o_to_dem.jpg)
![Lái xe trên điện thoại](gta4_lai_xe_dien_thoai.jpg)
![Cây xăng](gta4_cay_xang.jpg)

### Cướp xe
- Đứng cạnh xe máy, ô tô hoặc taxi đang chạy chậm (dưới khoảng 32 km/h; xe buýt thì không), bấm F.
- Nhân vật đẩy người lái xuống. Người lái thành người đi bộ ngã ra đường. Với ô tô, tài xế bị lôi ra.
- Sau đó người lái:
  - chạy kêu "Cướp xe! Cướp xe!", hoặc
  - nếu nóng tính thì đứng dậy **lao vào đánh lại**.
- Người xung quanh phản ứng. Hệ thống phát sự kiện `crime` (`cuop_xe`, `dam_nguoi`) để hệ thống công an (bước 5) dùng sau.

![Cướp xe](gta4_cuop_xe.jpg)

### Đấm đá và NPC đánh trả
- Đấm: J hoặc chuột trái. Đá: K hoặc chuột phải. Dòng phím tắt luôn hiện ở góc dưới phải trên máy tính.
- **NPC nóng tính bị đánh thì đánh lại:**
  - Áp sát (chạy khi xa, bước khi gần), thủ thế, đấm hoặc đá xen kẽ.
  - Mỗi đòn trúng mất 6–11 máu. Nhân vật chính khựng lại, lùi nửa bước, có thông báo "Bị đánh trả!".
  - NPC đôi khi đỡ được đòn (giảm sát thương).
- NPC bỏ cuộc khi máu thấp ("Đừng đánh nữa!" rồi chạy), khi người chơi chạy xa, lên xe hoặc bất tỉnh.
- Người đang cãi nhau có thể leo thang thành ẩu đả.

![NPC đánh trả](gta4_npc_danh_tra.jpg)

### Kiểm thử thật (Chromium, swiftshader)

| Tình huống | Kết quả đo |
|---|---|
| Cướp xe máy có người lái | Người lái ngã xuống, `jacked: 1`. Nhân vật lên xe sau 0,75 s |
| Cướp ô tô gia đình / taxi | Tài xế bị lôi ra. Có tài xế quay lại đánh (`fights: 4`) |
| Chạy thẳng 6 s | 38 km/h, 46 m. Xăng giảm 2,77 → 2,75 L |
| Cua phải | Xe nghiêng 0,42 rad |
| Đâm người ở 31 km/h | Người đi bộ ngã (`down`), máu còn 16 |
| Đâm tường ở 54 km/h | Độ bền 95 → 65 % |
| Xuống xe | Xe thành "xe của bạn", hiện trên bản đồ |
| Đổ 50.000 ₫ | +2,1 L, trừ đúng 50.000 ₫ |
| Sửa xe hỏng 60 % (ô tô) | Mất 540.000 ₫, độ bền về 100 % |
| NPC đánh trả | 2 đòn, trúng 2. Người chơi 97 → 80 máu |
| Người chơi đánh lại 6 đòn | NPC còn 8 máu thì bỏ chạy |
| Lỗi JavaScript | 0 (máy tính và iPhone 13 ngang) |

**Chưa có / còn hạn chế:**
- Công an truy đuổi: xem mục 5 bên dưới.
- Ngồi trong ô tô không nhìn thấy nhân vật qua kính tối màu.
- Hoạt ảnh kéo người lái là đẩy nhanh, chưa có cảnh mở cửa và lôi ra.
- Xe AI đâm vào nhau không bị hỏng; chỉ xe của người chơi có độ bền.
- Chỉ đường mới là ghim cờ trên bản đồ, chưa vẽ tuyến đường đi.

### Âm thanh chửi nhau khi ẩu đả (js/core/voice.js)
- Câu trong bong bóng thoại của người đang **giận / hoảng / sợ** đều được nói thành tiếng. Ví dụ: "Mày thích ăn đòn à?", "Đồ mất dạy!", "Á à, dám đánh à!", "Cứu với!", "Thôi… thôi, tha cho tôi".
- Có hai cách nói, không tải tệp âm thanh nào:
  - **Đọc tiếng Việt:** dùng giọng đọc của máy (iPhone, Android, Windows… có giọng vi-VN). Cao độ và tốc độ thay theo nam/nữ và cơn giận.
  - **Giả giọng:** khi máy không có giọng tiếng Việt. Mỗi chữ là một âm tiết. Nguyên âm lấy formant theo chữ cái. Cao độ theo dấu thanh: sắc lên, huyền xuống, hỏi trũng, ngã gãy, nặng tụt. Khi giận thì giọng cao, nhanh và khàn.
- Có tiếng **bịch** khi đấm trúng, **huỵch** khi đá hoặc bị xe húc, và tiếng **"hự / á / ối"** khi trúng đòn.
- Người lao vào đánh vừa áp sát vừa chửi. Bị đánh trả thì họ cay cú ("Mày được lắm!"). Thấy người chơi chạy thì họ trêu ("Chạy đâu cho thoát!").
- Nhân vật chính cũng quát lại ("Lại đây!", "Thích thì nhích!") với bong bóng thoại trên đầu.
- Tiếng nhỏ dần theo khoảng cách, có trái/phải. Tối đa 3 giọng giả cùng lúc.
- Menu → **"Tiếng chửi / kêu la"**: Đọc tiếng Việt / Giả giọng / Tắt.
- Nghe mẫu giả giọng: [tieng_chui_mau.wav](tieng_chui_mau.wav).
- **Kiểm thử:** trong game có 6 câu nói, 3 tiếng đấm, 2 tiếng "hự", 0 lỗi. Máy thử không có giọng tiếng Việt nên chạy bằng giả giọng.

## 5. Công an truy đuổi (js/world/police.js)

Lực lượng **hư cấu**: không dùng phù hiệu, logo hay biển số thật. Đồng phục màu ô liu, mũ bảo hiểm ô liu (tổ xe máy) hoặc mũ kê-pi hư cấu (tổ ô tô). Xe trắng có đèn đỏ–xanh và biển xanh "TUẦN TRA".

**Mức truy nã (sao):**

| Hành vi | Sao | Ghi chú |
|---|---|---|
| Cướp xe | +2 (tối đa 5) | Người dân báo tin sau 3–6 s; nếu công an đứng gần (< 45 m) thì lên sao ngay |
| Đánh người ngã / đánh người trước mặt công an | +1 | |
| Ăn quỵt | +1 | |
| Đánh công an | +1, tối đa 5 | |

**Số xe được điều đến:** 1★ 1 xe máy · 2★ 2 xe máy · 3★ 2 xe máy + 1 ô tô · 4★ 3 xe máy + 2 ô tô · 5★ 4 xe máy + 2 ô tô.

**Cách công an làm việc:**
- Xe xuất hiện trên đường cách 65–120 m, thường sau lưng camera. Xe tìm đường ngắn nhất trên mạng đường thật (A*). Khi cách dưới 28 m và nhìn thấy người chơi thì lao thẳng tới. Xe tránh tường, xe khác và gạt người đi bộ. Khi kẹt thì lùi ra, kẹt mãi ở xa thì được thay xe khác.
- Có còi hụ (to dần khi xe tới gần) và loa: "Xe phía trước dừng lại!".
- Khi tới gần mà người chơi đi bộ hoặc chạy xe dưới 3 m/s, cán bộ xuống xe và chạy bộ đuổi theo. Người chơi ngồi trên xe đứng yên thì bị lôi ra khỏi xe.
- **≤ 2 sao:** đứng yên gần cán bộ khoảng 1 s thì bị còng.
- **≥ 3 sao, hoặc đã chống trả:** cán bộ dùng dùi cui (5 + 1,6×sao máu mỗi đòn). Máu dưới 30–40 thì bị bắt.
- **Bị bắt:**
  - phạt 300.000 ₫ × số sao, trừ tiền mặt trước rồi đến tài khoản ngân hàng;
  - xe cướp bị tịch thu;
  - người chơi được thả ở trụ sở công an phường;
  - màn hình "BỊ BẮT" hiện ra.
- **Cắt đuôi:** ra khỏi tầm nhìn (50 + 12×sao m, có tính vật cản) trong 10 + 4×sao giây. Lúc đó sao nhấp nháy, bản đồ nhỏ hiện vòng đỏ là vùng công an lùng sục. Hết giờ thì hết truy nã và xe quay về.
- Người chơi đánh được cán bộ: 3 đòn là ngã. Cán bộ dậy sau 12 s.
- Bản đồ nhỏ hiện chấm đỏ–xanh nhấp nháy cho xe tuần tra, chấm nhỏ cho cán bộ đi bộ.

![Xe tuần tra](gta5_xe_tuan_tra.jpg)
![Cán bộ xuống xe vây bắt](gta5_can_bo_bat.jpg)
![Đánh công an: 5 sao](gta5_danh_cong_an_5_sao.jpg)
![Bị bắt](gta5_bi_bat.jpg)

**Kiểm thử trong trình duyệt (Chromium, máy tính, chạy cả chuỗi):**

| Bước | Kết quả đo |
|---|---|
| Cướp xe máy | 0 sao; tin báo đang chờ |
| Sau ~6 s | 2 sao; xe máy tuần tra xuất hiện cách 85–106 m, chạy 63–68 km/h |
| Công an tới | 2 xe máy cách 6–9 m, đã nhìn thấy người chơi |
| Vây bắt | 2 lần xuống xe; bị lôi khỏi xe; bị bắt |
| Bị bắt ở 2 sao | Phạt 600.000 ₫ (tiền mặt 500.000 ₫ + 100.000 ₫ từ tài khoản); xe cướp bị tịch thu |
| Trốn: 1 sao, chạy xa 220 m | Xe tuần tra ở 174–207 m không thấy → hết truy nã (escapes 1) |
| Đánh công an ở 3 sao | Đánh trúng 4 đòn → 5 sao; 6–7 đòn dùi cui; máu 100 → 20–25; bị bắt |
| Lỗi JavaScript | 0 (chạy 3 lần) |

**Chưa có / còn hạn chế:**
- Chưa có trực thăng, chốt chặn hay bắn súng. Công an chỉ dùng dùi cui.
- Không có đồn công an thật trên bản đồ. "Trụ sở phường" là một điểm cố định gần chỗ xuất phát.
- Xe công an đi xuyên đèn đỏ và không bị hỏng khi đâm.
- Còi hụ tổng hợp bằng WebAudio. Đã có trong mã nhưng chưa nghe thử được trong máy thử (máy thử không phát âm thanh).
- Chưa thử trên điện thoại riêng cho phần này. Sao truy nã nằm ở góc trên phải, dùng chung bố cục cũ.
