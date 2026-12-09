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

## 3. Hàng quán (cần làm – khu phố mẫu trước)
Quán trà đá (bàn nhựa thấp, ghế xanh/đỏ, cốc, bình trà, thùng đá) ⬜ · Xe bánh mì inox + tủ kính ⬜ · Cửa hàng kem (lấy cảm hứng, không dùng nhãn hiệu thật) ⬜ · Phở, bún chả, bún riêu, cà phê vỉa hè, tạp hoá, cơm bình dân, quầy hoa quả, xe hàng rong ⬜

## 4. Phương tiện (cần làm)
✅ Xe tay ga (TD, `models/env/moto.glb`, nhuộm màu từng chiếc) · ✅ Ô tô con sedan (TD, `car.glb`, vòm bánh cắt thật) · ⬜ Xe số, xe điện, xe ôm, xe ôm công nghệ (áo khoác màu chung, không dùng nhãn hiệu thật), xe buýt + bảng số tuyến + điểm dừng, taxi, ô tô, xe tải nhỏ, xe đạp, xe đạp điện ⬜
(Poly Haven không có xe CC0 → tự dựng trong Blender bằng mặt cong, không dùng khối hộp.)

## 5. Người dân NPC (cần làm)
Người đi làm, học sinh, sinh viên, người già, người bán hàng, nhân viên, tài xế xe ôm, shipper, người tập thể dục ⬜
Dựng từ MakeHuman (CC0) với nhiều tỷ lệ cơ thể, khuôn mặt, trang phục; dùng chung bộ xương và hoạt ảnh của nhân vật chính.

## 6. Âm thanh (cần làm)
Còi, động cơ, xe buýt, tiếng nói, rao hàng, chuông xe đạp, nền đô thị ⬜ – âm thanh 3D theo khoảng cách (Web Audio).
