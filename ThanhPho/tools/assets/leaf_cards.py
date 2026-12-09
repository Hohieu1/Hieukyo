"""Ghép thẻ cành lá (RGBA) từ ảnh lá Poly Haven (CC0) cho tán cây dạng thẻ alpha.
python3 leaf_cards.py <thư mục models Poly Haven> <thư mục ra>"""
import sys, random, math
from PIL import Image, ImageFilter, ImageDraw
src, out = sys.argv[1], sys.argv[2]
random.seed(7)

def alpha_of(im):
    g = im.convert('L').point(lambda v: 255 if v > 34 else (0 if v < 14 else (v - 14) * 12))
    return g.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))

def leaves_island():
    im = Image.open(f'{src}/island_tree_02/textures/island_tree_02_leaves_diff_1k.jpg').convert('RGB')
    a = alpha_of(im); rgba = im.copy(); rgba.putalpha(a)
    # 8 lá trong ảnh: 5 hàng trên, 3 hàng dưới
    boxes = [(0, 0, 170, 470), (170, 0, 350, 470), (350, 0, 520, 470), (520, 0, 690, 470), (690, 0, 860, 470),
             (0, 600, 180, 1024), (180, 600, 400, 1024), (400, 600, 590, 1024)]
    out = []
    for b in boxes:
        c = rgba.crop(b); bb = c.getchannel('A').point(lambda v: 255 if v > 60 else 0).getbbox()
        if bb: out.append(c.crop(bb))
    return out

def card(leaves, size=512, n=60, tint=(1, 1, 1)):
    cv = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(cv)
    # cành chính và các nhánh phụ toả ra
    twigs = []
    base = (size * 0.5, size * 0.99)
    for k in range(5):
        a = math.radians(-90 + (k - 2) * 26 + random.uniform(-8, 8))
        ln = size * random.uniform(0.62, 0.9)
        end = (base[0] + math.cos(a) * ln, base[1] + math.sin(a) * ln)
        d.line([base, end], fill=(64, 56, 36, 255), width=3)
        twigs.append((base, end, a))
    items = []
    for i in range(n):
        (bx, by), (ex, ey), a = random.choice(twigs)
        t = random.uniform(0.25, 1.0)
        x, y = bx + (ex - bx) * t, by + (ey - by) * t
        side = random.choice((-1, 1))
        L = size * random.uniform(0.13, 0.2) * (0.75 + 0.35 * t)
        ang = math.degrees(-a) - 90 + side * random.uniform(25, 60)
        shade = random.uniform(0.55, 1.05)
        items.append((y, x, L, ang, shade, random.choice(leaves)))
    items.sort(key=lambda it: -it[4])          # lá tối (phía sau) vẽ trước
    for y, x, L, ang, shade, lf in items:
        lf = lf.resize((max(4, int(L * lf.width / lf.height)), int(L)), Image.LANCZOS)
        r = lf.rotate(ang, expand=True, resample=Image.BICUBIC)
        r = Image.merge('RGBA', [c.point(lambda v, k=shade * tt: min(255, int(v * k))) for c, tt in zip(r.split()[:3], tint)] + [r.getchannel('A')])
        ox = x + math.cos(math.radians(-ang - 90)) * L * 0.45 - r.width / 2
        oy = y + math.sin(math.radians(-ang - 90)) * L * 0.45 - r.height / 2
        cv.alpha_composite(r, (int(max(0, min(size - r.width, ox))), int(max(0, min(size - r.height, oy)))))
    return cv

lv = leaves_island()
card(lv).save(f'{out}/leafcard_a.png')
card(lv, n=75, tint=(0.8, 1.0, 0.74)).save(f'{out}/leafcard_b.png')
print('lá', len(lv))
