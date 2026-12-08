# Dựng nhân vật 3D (dân làng nam — mẫu thử)

Bộ script dựng nhân vật người thật bằng Blender (bpy, chạy không giao diện) và xuất GLB có xương, hoạt ảnh thân và hoạt ảnh khuôn mặt.

## Nguồn tài sản (đều CC0, dùng thương mại tự do)
- **MakeHuman** (dữ liệu được cấp phép lại CC0 năm 2020): lưới người gốc `base.obj`, các target hình thể/khuôn mặt, khung xương `default.mhskel` (163 xương, có xương mặt), trọng số da, các đơn vị biểu cảm `face-poseunits.bvh`, mắt, lông mày, lông mi, răng, lưỡi, tóc `ponytail01`, da.
- **Poly Haven** (CC0): vân da thuộc, vải bố, lông thú, gỗ, đá dùng cho quần áo và công cụ.
- Không dùng tệp `.mhpose` (AGPL) — trọng số biểu cảm do mình tự viết trong `anims.py`.

## Chạy
```
MH_DATA=…/makehuman/data MH_ASSETS=…/assets PH_TEX=…/polyhaven CB_WORK=/tmp/cb \
  python build.py out.glb          # bpy 5.x
python repack.py out.glb ../../nhanvat/models/danlang_nam.glb   # nén ảnh cho điện thoại
```

## Tệp
- `mh.py` — đọc dữ liệu MakeHuman (obj, target, xương, trọng số, mhclo).
- `skin.py` — vật liệu da PBR (màu, pháp tuyến lỗ chân lông, nhám, AO nướng), râu dạng lớp vỏ sợi, mắt/tóc.
- `clothes.py` — váy da thú, thắt lưng, tấm da lông, quấn chân, vòng cổ nanh.
- `anims.py` — tư thế và hoạt ảnh: đứng, đi, chạy, chặt cây, nhặt đồ, làm việc, chiến đấu, mang vác; biểu cảm mặt.
- `tools.py` — rìu đá và giáo đá gắn vào cổ tay phải.
- `render.py` — ảnh xem trước bằng Cycles.
