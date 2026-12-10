"""Chỉnh màu da sang tông người Việt (sáng, hơi vàng ngà, ít đỏ / nâu) cho:
  - ảnh da dùng chung của thư viện 200 người: textures/people/skin_*_c.jpg (chạy sau ptex.py)
  - ảnh da nhúng trong models/hero.glb (nhân vật chính)
Giữ nguyên vân da, lông mày, râu: chỉ nâng độ sáng (×1,40) và giảm độ bão hoà (×0,66) trong HSV, đẩy nhẹ sắc độ sang vàng.
Ảnh nguồn của MakeHuman là "lightskinned" phương Tây được nhuộm nâu (tone 0.70/0.52/0.40) nên ra da nâu rám.

Chạy: python3 skin_vn.py <thư mục ThanhPho>        (chỉ chạy MỘT lần trên ảnh gốc: chạy lại sẽ sáng thêm)
"""
import io, json, os, struct, sys, glob
import numpy as np
from PIL import Image

V_GAIN, S_GAIN, HUE_SHIFT = 1.40, 0.66, 1.2


def vn(img):
    hsv = np.asarray(img.convert('RGB').convert('HSV')).astype(float)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    h = h + np.where((h > 8) & (h < 40), HUE_SHIFT, 0)
    out = np.stack([h, s * S_GAIN, np.clip(v * V_GAIN, 0, 255)], -1).astype(np.uint8)
    return Image.fromarray(out, 'HSV').convert('RGB')


def median(img):
    a = np.asarray(img.convert('RGB')).reshape(-1, 3).astype(float)
    return np.median(a[a.sum(1) > 60], 0).round().tolist()


def fix_glb(path, names=('skin_color',)):
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    J = json.loads(b[20:20 + jl])
    bl = struct.unpack('<I', b[20 + jl:24 + jl])[0]
    BIN = b[28 + jl:28 + jl + bl]
    views = [BIN[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in J['bufferViews']]
    for im in J['images']:
        if im.get('name') in names:
            src = Image.open(io.BytesIO(views[im['bufferView']]))
            out = vn(src)
            buf = io.BytesIO(); out.save(buf, 'JPEG', quality=90)
            print(path, im['name'], median(src), '->', median(out))
            views[im['bufferView']] = buf.getvalue()
            im['mimeType'] = 'image/jpeg'
    nb = bytearray()
    for v, d in zip(J['bufferViews'], views):
        while len(nb) % 4: nb.append(0)
        v['byteOffset'] = len(nb); v['byteLength'] = len(d); nb += d
    while len(nb) % 4: nb.append(0)
    J['buffers'][0]['byteLength'] = len(nb)
    js = json.dumps(J, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    total = 12 + 8 + len(js) + 8 + len(nb)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(nb), 0x004E4942)); f.write(nb)


if __name__ == '__main__':
    root = sys.argv[1]
    only = sys.argv[2] if len(sys.argv) > 2 else 'all'
    if only in ('all', 'people'):
        for f in sorted(glob.glob(os.path.join(root, 'textures/people/skin_*_c.jpg'))):
            src = Image.open(f); out = vn(src); out.save(f, quality=88)
            print(os.path.basename(f), median(src), '->', median(out))
    if only in ('all', 'hero'):
        fix_glb(os.path.join(root, 'models/hero.glb'))
