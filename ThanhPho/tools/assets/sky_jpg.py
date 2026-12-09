"""HDRI Poly Haven (CC0) -> ảnh bầu trời JPG (sRGB, ACES nhẹ) + hướng mặt trời.
python sky_jpg.py -- <in.hdr> <out.jpg> <exposure>   (cần module bpy để đọc .hdr)"""
import bpy, sys, json, numpy as np
from PIL import Image
src, out, ex = sys.argv[-3], sys.argv[-2], float(sys.argv[-1])
img = bpy.data.images.load(src)
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, :3]
lum = px @ np.array([0.2126, 0.7152, 0.0722], np.float32)
y, x = np.unravel_index(np.argmax(lum[: h // 2]), lum[: h // 2].shape)
az = (x / w) * 360.0 - 180.0          # độ, theo trục u của ảnh equirect
el = 90.0 - (y / h) * 180.0
c = px * ex
c = c / (1.0 + c) * 1.25               # Reinhard có đẩy sáng
c = np.clip(c, 0, 1) ** (1 / 2.2)
Image.fromarray((c * 255 + 0.5).astype(np.uint8)).save(out, quality=86, optimize=True, progressive=True)
print(json.dumps({'file': out.split('/')[-1], 'u': x / w, 'v': y / h, 'az': az, 'el': el, 'peak': float(lum.max()), 'mean': float(lum.mean())}))
