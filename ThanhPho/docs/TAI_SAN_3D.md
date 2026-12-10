# Danh sách tài sản 3D – Phố Hà Nội

Trạng thái: ✅ đã có trong game · 🟡 đang làm · ⬜ chưa làm.
Nguồn: **PH** = Poly Haven (CC0) đã giảm đa giác bằng Blender · **TD** = tự dựng (Blender/mã), vân PBR thật · **MH** = MakeHuman (CC0).
Mọi mô hình lặp lại được vẽ bằng InstancedMesh, chỉ trong bán kính quanh người chơi; cây có 2 mức chi tiết (LOD).

## 1. Nhà cửa (dựng theo dữ liệu OSM thật, mặt tiền PBR)
| Tài sản | Trạng thái | Ghi chú |
|---|---|---|
| Nhà ống 3–6 tầng | ✅ TD | Vân PBR (`textures/facade/tube_*`): cửa đi ban công, cửa sổ chớp xanh, song sắt, vệt ố. Số tầng ước lượng theo diện tích khi OSM thiếu chiều cao |
| Nhà mặt phố, tầng 1 cửa hàng | ✅ TD | Vân `shop_*`: cửa cuốn kéo nửa, kệ hàng, mặt kính |
| Chung cư cũ | ✅ TD | Vân `apartment_*`: khung sắt “chuồng cọp”, cửa nhôm |
| Văn phòng / cao ốc kính | ✅ TD | Vân `office_*`, `glass_*`: kính phản chiếu trời (IBL) |
| Biệt thự Pháp | ✅ TD | Vân `villa_*` |
| Lan can mái | ✅ TD | Hình học theo viền mái |
| Ban công lan can sắt hoa (4 cỡ) | ✅ TD | Instanced |
| Bồn nước inox trên mái | ✅ TD | Instanced |
| Nhà phố cổ mặt tiền hẹp (mái ngói) | ⬜ | Cần mô hình riêng |
| Cửa hàng tiện lợi | ⬜ | |
| Nhà trong ngõ nhỏ | ⬜ | |
| Mái hiên / mái che bạt | ⬜ | |
| Biển số nhà, camera an ninh | ⬜ | |

## 2. Đồ vật đường phố
| Tài sản | Trạng thái | Ghi chú |
|---|---|---|
| Cây phố (xà cừ, bàng, cây non) – 2 LOD | ✅ TD | Thân/cành vỏ cây PBR, tán thẻ lá ảnh thật, lá đung đưa |
| Cột đèn (có bóng sáng ban đêm) | ✅ PH | street_lamp_01 |
| Cột điện + dây điện võng | ✅ PH + TD | modular_electricity_poles; dây nối giữa các cột |
| Tủ điện | ✅ PH | utility_box_01 |
| Cục nóng điều hoà | ✅ PH | exterior_aircon_unit |
| Biển hiệu tiếng Việt (hộp đèn) | ✅ TD | 32 mẫu, sáng ban đêm |
| Trụ cứu hoả, thùng rác, nắp cống | ✅ PH | |
| Ghế nhựa, ghế đẩu, két, chậu cây | ✅ PH | |
| Cửa cuốn (mô hình) | 🟡 PH | rollershutter_door đã xử lý, chưa đặt |
| Bó vỉa, rãnh nước, vạch kẻ đường | ✅ TD | Vạch theo bề rộng đường thật |

## 3. Hàng quán / hoạt động đường phố
✅ Quán trà đá (bàn thấp, ghế nhựa đỏ/xanh, ấm, cốc trà, biển "TRÀ ĐÁ") · ✅ Xe bánh mì (tủ kính, bánh, bánh xe, biển chữ) · ✅ Nhà chờ xe buýt (mái, kính, ghế dài, biển "XE BUÝT") · ✅ Vạch sang đường ở nút giao · ✅ Đèn tín hiệu 3 bóng (`js/traffic/streetprops.js`, `signals.js`, dựng thủ tục).
⬜ Phở, bún chả, cơm bình dân, quầy hoa quả, hàng rong.

## 4. Phương tiện (`models/vehicles/`, dựng bằng `tools/assets/vehicles2.py`, 5–8 nghìn tam giác/xe)
✅ Xe số kiểu Wave, Sirius, Exciter · ✅ Xe tay ga kiểu Vision, Air Blade, Lead · ✅ Xe điện · ✅ Taxi, ô tô gia đình, ô tô công nghệ, xe tải giao hàng · ✅ Xe buýt 10,5 m (2 cửa bên phải mở trượt, kính, biển LED tuyến vẽ chữ khi chạy) · ✅ Giá đỡ điện thoại cho tài xế công nghệ.
Hình dáng lấy cảm hứng từ các dòng xe phổ biến; **không dùng tên / logo thương hiệu thật**: màu sắc nhận diện hư cấu (taxi trắng/xanh lá, xe buýt vàng dải đỏ).
⬜ Xe đạp, xe đạp điện.

## 5. Người dân NPC — thư viện 200 người (`models/people/<id>.glb`, `data/people.json`)
✅ 100 nam (M001–M100) + 100 nữ (F001–F100) dựng từ MakeHuman CC0 (`tools/people/`): khuôn mặt, dáng người, chiều cao, tóc, da, trang phục, giày dép, phụ kiện khác nhau (200 chữ ký cấu trúc khác nhau, không phải chỉ đổi màu áo).
Nhóm: thanh niên, trưởng thành, trung niên, cao tuổi, văn phòng, lao động, bán hàng, tài xế, học sinh/sinh viên, tự do.
Tài xế: 6 áo xanh lá (xe công nghệ), 6 áo vàng-đen (xe công nghệ), 4 xe ôm truyền thống — ba vai riêng trong AI.
Mỗi người 2 mức chi tiết (≈10,5 nghìn / 3 nghìn tam giác), ~150 KB. Hoạt ảnh dùng chung (`people_anims_m/f.glb`): đứng, đi, đi kiểu người già, chạy, nói chuyện, nghe điện thoại, vẫy, nhìn quanh, ngồi ghế đẩu, ngồi uống trà, ngồi ghế, lái xe máy, ngồi sau, ngồi xe xem điện thoại, ngồi xe nghỉ.
AI: `js/traffic/` — mạng đường từ OSM (`tools/hanoi/build_roads.py` → `data/hanoi/g_*.json`), xe chạy theo làn bên phải, đèn tín hiệu, giữ khoảng cách, xe buýt ghé điểm dừng; người đi bộ trên vỉa hè, sang đường ở vạch, chờ đèn, tránh nhau, ngồi quán, xếp hàng, chờ xe buýt lên/xuống; tài xế chờ khách, đón khách.

## 6. Động vật đường phố (`models/animals/`, dựng bằng `tools/assets/animals.py`)
| Tài sản | Trạng thái | Ghi chú |
|---|---|---|
| Chó ta (vàng / đen / đỏ / vện) | ✅ TD | ~7 nghìn tam giác, tai dựng, đuôi cong; lông: màu đỉnh theo vùng + vân PBR (albedo, normal, roughness). Hoạt ảnh: đứng vẫy đuôi, đi, chạy kiệu, đánh hơi, ngồi, nằm — chân bám đất bằng IK |
| Mèo mướp (mướp / xám / vàng) | ✅ TD | ~5 nghìn tam giác, sọc vằn, trán chữ M. Đứng, đi, chạy, ngồi, nằm |
| Chim bồ câu | ✅ TD | ~2,6 nghìn tam giác, cổ ánh xanh tím, 2 vạch cánh, chân đỏ. Đứng, đi gật đầu, mổ thóc, vỗ cánh bay, lượn |
AI (`js/traffic/animals.js`): chó lang thang trên vỉa hè, tránh người chơi; mèo ngồi/nằm sát nhà, giật mình thì chạy; bồ câu theo đàn, người hoặc xe tới gần thì cả đàn bay lên; đàn chim bay ngang trời.

## 7. Giao thông đông theo khu vực
Số xe theo mặt đường quanh người chơi và theo giờ. Xe máy "nền" (`js/traffic/crowd.js`): mẫu xe + người lái thật trong thư viện, tư thế lái ép thành lưới tĩnh, vẽ bằng InstancedMesh; tới gần thì đổi sang xe đầy đủ đúng người đó. Tối đa 220 xe nền (máy mạnh) / 90 (điện thoại).

## 8. Âm thanh (cần làm)
Còi, động cơ, xe buýt, tiếng nói, rao hàng, chuông xe đạp, nền đô thị ⬜ – âm thanh 3D theo khoảng cách (Web Audio).

## 9. Nhà cửa Hà Nội — khu phố mẫu (Trần Nguyên Hãn)

Bộ dựng: `tools/assets/houses.py` (Blender, `python houses.py -- <ra> <vân Poly Haven>`), xuất `models/houses/<id>.gltf` + `tex/` dùng chung, `houses.json` (kích thước, số tầng, số tam giác, mô tả).
Mỗi căn có ID riêng và kiến trúc riêng (không phải một khối đổi màu): tường khoét ô cửa có chiều sâu, khung + kính lùi vào trong,
ban công / lô gia / tầng đua, lan can (sắt hoa, song sắt, inox, kính, con tiện), cửa chớp gỗ, cửa cuốn, cửa xếp, cửa gỗ ván ô,
mái Thái, mái ngói âm dương, mansard, sân thượng có bồn inox, bình năng lượng mặt trời, mái tôn, giàn hoa giấy, cục nóng, biển hiệu tiếng Việt (thương hiệu hư cấu), biển số nhà.

| ID | Loại | Mô tả |
|---|---|---|
| tube01–tube10 | Nhà ống mặt phố | 3–7 tầng, 3,4–5,2 m mặt tiền, 10 kiểu kiến trúc khác nhau (xem `docs/nha_ong_10.jpg`) |
| oldq01, oldq02 | Phố cổ | 2 tầng mái ngói âm dương; 3 tầng kiểu 1920 tường hoa |
| shop01 | Cửa hàng mặt phố | siêu thị mini 6 m, mái bạt, kệ hàng |
| tapthe01 | Tập thể cũ | 5 tầng, 25 căn, chuồng cọp, dây phơi, gạch thông gió, ki-ốt tầng 1, mái tôn cơi nới |
| ngo01–ngo06 | Nhà trong ngõ | 2–5 tầng, hai bên Ngõ 18 |
| villa01 | Biệt thự Pháp thuộc địa | 2 tầng + mái, đối xứng, khối giữa nhô có cửa vòm, ban công con tiện, trán tường tam giác, chớp xanh, mái ngói đỏ 4 dốc, cửa sổ mái, ống khói, hàng rào hoa sắt, vườn cỏ, cây |
| villa02 | Biệt thự Art Deco 1930 | mái bằng, góc tròn dải kính ngang, gờ chỉ ngang, tháp cầu thang cửa tròn, mái đua trên cột tròn, rào song sắt |
| cc01 | Chung cư cao tầng | 2 tầng đế thương mại kính + 16 tầng tháp, lô gia kính, lam đứng, khung vương miện mái (đặt sau nhà tập thể) |
| cc02 | Chung cư mini | 9 tầng, tầng trệt để xe, ban công inox phơi đồ, cục nóng, bồn nước, mái tôn (đặt sau dãy nhà ống) |

Trong game (`js/world/sampleBlock.js`): bờ bắc phố Trần Nguyên Hãn cạnh điểm xuất phát; nhà/cây bản đồ OSM trong vùng bị gỡ (`City.excl` → worker).
Ngõ bê tông, cột điện + dây võng, dây vào từng nhà, biển "NGÕ 18", xe máy đỗ (nhiều màu), ghế nhựa quán cơm/cà phê, chậu cây, thùng rác, cây xanh, cục nóng tường ngõ. Va chạm: tường bao + mái đứng được.
Hiệu năng: vật liệu dùng chung theo tên, màu sơn trong màu đỉnh; thân nhà gộp cả khu (~40 lệnh vẽ), chi tiết nhỏ chia 4 cụm, chỉ hiện trong 75 m (45 m ở chất lượng thấp); chất lượng thấp bỏ normal/roughness map và bóng.
Ảnh xem trước: `docs/nha_ong_10.jpg`, `docs/nha_pho_co_ngo.jpg`, `docs/nha_tap_the.jpg`, `docs/biet_thu_chung_cu.jpg` (số tam giác trên 3 ảnh đầu là trước khi tối ưu tường; số hiện tại ở `models/houses/houses.json`).
Va chạm biệt thự/chung cư theo `body` (thân nhà) và `fence` (hàng rào) trong houses.json; vườn đi vào được qua cổng... (cổng khép, có va chạm cổng hở 3,4 m để đi vào sân).
