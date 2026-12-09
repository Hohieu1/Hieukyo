"""Nén lại ảnh trong GLB để tải nhanh trên điện thoại (giữ nguyên lưới, xương, hoạt ảnh).
Chạy:  python repack.py in.glb out.glb [--game]"""
import sys, json, struct, io
from PIL import Image

# tên ảnh → (cạnh tối đa, định dạng, chất lượng)
RULES = {
    'skin_color': (2048, 'JPEG', 86), 'skin_normal': (2048, 'JPEG', 82), 'skin_orm': (1024, 'JPEG', 80),
    'beard_shell': (1024, 'PNG', 0), 'fur_shell': (1024, 'PNG', 0), 'hair_color': (1024, 'PNG', 0),
}
DEFAULT = (1024, 'JPEG', 80)
# bản nhẹ cho game trên điện thoại
GAME_RULES = {
    'skin_color': (1024, 'JPEG', 84), 'skin_normal': (512, 'JPEG', 80), 'skin_orm': (256, 'JPEG', 80),
    'hair_color': (512, 'PNG', 0), 'hair_normal': (256, 'JPEG', 80), 'eye_brown': (256, 'JPEG', 84),
    # quần áo hiện đại (nhân vật chính nhìn gần): ảnh màu nét hơn
    'male_casualsuit05_diffuse': (1024, 'JPEG', 82), 'shoes06_diffuse': (512, 'JPEG', 82),
}
GAME_DEFAULT = (512, 'JPEG', 78)


def recode(data, name, mime):
    im = Image.open(io.BytesIO(data)); im.load()
    if GAME:
        side, fmt, q = GAME_RULES.get(name, (256, 'JPEG', 78) if name.endswith(('_orm', '_n')) else GAME_DEFAULT)
    else:
        side, fmt, q = RULES.get(name, DEFAULT)
    if fmt == 'JPEG' and mime == 'image/png' and im.mode in ('RGBA', 'LA'):
        fmt = 'PNG'
    if max(im.size) > side:
        im = im.resize((side, side * im.size[1] // im.size[0]), Image.LANCZOS)
    out = io.BytesIO()
    if fmt == 'PNG':
        if im.mode == 'RGBA':
            # ảnh sợi tóc/râu: lượng tử hoá bảng màu giữ kênh alpha
            im = im.quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        im.save(out, 'PNG', optimize=True)
        return out.getvalue(), 'image/png'
    im.convert('RGB').save(out, 'JPEG', quality=q, optimize=True, progressive=False)
    return out.getvalue(), 'image/jpeg'


def main(src, dst):
    b = open(src, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    bin0 = 20 + jl + 8
    blob = b[bin0:bin0 + struct.unpack('<I', b[20 + jl:24 + jl])[0]]
    img_views = {im['bufferView']: im for im in j.get('images', [])}
    new, views = bytearray(), []
    for i, v in enumerate(j['bufferViews']):
        data = blob[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']]
        if i in img_views:
            im = img_views[i]
            data, im['mimeType'] = recode(data, im.get('name', ''), im.get('mimeType'))
        while len(new) % 4: new.append(0)
        v2 = dict(v); v2['byteOffset'] = len(new); v2['byteLength'] = len(data)
        new += data; views.append(v2)
    while len(new) % 4: new.append(0)
    j['bufferViews'] = views; j['buffers'][0]['byteLength'] = len(new)
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(new)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(js), b'JSON')); f.write(js)
        f.write(struct.pack('<I4s', len(new), b'BIN\x00')); f.write(new)
    print('repacked', len(b) // 1024, '→', total // 1024, 'KB')


GAME = False

if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a != '--game']
    GAME = '--game' in sys.argv
    main(args[0], args[1])
