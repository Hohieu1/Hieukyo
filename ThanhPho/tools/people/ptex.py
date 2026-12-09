"""Ảnh vật liệu dùng chung cho cả thư viện người (mọi người cùng UV MakeHuman nên da/tóc/vải dùng chung được).

Ra thư mục textures/people/:
  skin_<bộ>_c.jpg      màu da (đã chuẩn hoá về tông sáng; màu đỉnh từng người nhân thêm tông da riêng)
  skin_n_<m|f>.jpg, skin_orm_<m|f>.jpg   pháp tuyến lỗ chân lông/râu, độ nhám (dùng chung theo giới)
  hair_<kiểu>.webp     tóc xám có kênh alpha (màu đỉnh nhuộm màu tóc), brow_<kiểu>.webp, eyes.jpg
  shoe_<mã>.jpg        giày MakeHuman đã khử màu để nhuộm theo từng người
  cloth_<hoa văn>.jpg  vải: plain, knit, denim, stripe, plaid, check, floral, dot, linen (xám, nhuộm theo màu đỉnh)
  cloth_n.jpg          pháp tuyến sợi vải; acc_straw.jpg (nan nón lá), acc_leather.jpg

Chạy: CB_DIR=... MH_DATA=... MH_ASSETS=... CB_WORK=... python ptex.py roster.json outdir"""
import os, sys, json, shutil
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageFilter

ROSTER, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
people = json.load(open(ROSTER))
rng = np.random.default_rng(7)


def save(a, name, q=88):
    a = np.clip(a, 0, 1)
    im = Image.fromarray((a * 255 + 0.5).astype(np.uint8))
    p = os.path.join(OUT, name)
    if name.endswith('.webp'): im.save(p, quality=q, method=6)
    else: im.convert('RGB').save(p, quality=q, optimize=True)
    return p


def blur(a, s):
    im = Image.fromarray((np.clip(a, 0, 1) * 65535).astype(np.uint16) if a.ndim == 2 else (np.clip(a, 0, 1) * 255).astype(np.uint8))
    if a.ndim == 2:
        im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(s)), np.float32) / 255


def noise(S, sigma, seed):
    r = np.random.default_rng(seed).random((S, S)).astype(np.float32)
    # lặp cạnh để ảnh lát liền
    big = np.tile(r, (3, 3))
    b = blur(big, sigma)[S:2 * S, S:2 * S]
    b = (b - b.mean()) / (b.std() + 1e-6)
    return b


def height_to_normal(h, k):
    gx = np.roll(h, -1, 1) - np.roll(h, 1, 1); gy = np.roll(h, -1, 0) - np.roll(h, 1, 0)
    n = np.stack([-gx * k, gy * k, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


# ------------------------------------------------------------------ vải (lát liền, 512)
S = 512
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S
weave = 0.5 + 0.5 * np.sin(xx * S * np.pi / 2) * np.sin(yy * S * np.pi / 2)
grain = noise(S, 0.8, 1) * 0.04 + noise(S, 6, 2) * 0.03


def fabric(base):
    return np.clip(base * (0.94 + 0.06 * weave) + grain, 0, 1)


pats = {}
pats['plain'] = fabric(np.full((S, S), 0.93))
pats['knit'] = fabric(0.9 + 0.08 * np.sin(xx * 2 * np.pi * 64) ** 2)
tw = ((xx + yy) * 96) % 1.0
pats['denim'] = np.clip(0.78 + 0.22 * (tw < 0.5) + noise(S, 0.6, 3) * 0.08 + noise(S, 20, 4) * 0.06, 0, 1)
pats['stripe'] = fabric(np.where((yy * 6) % 1.0 < 0.5, 0.95, 0.45))
pl = (((xx * 4) % 1.0 < 0.22).astype(np.float32) + ((yy * 4) % 1.0 < 0.22).astype(np.float32))
thin = ((((xx * 4) % 1.0 > 0.6) & ((xx * 4) % 1.0 < 0.64)) | (((yy * 4) % 1.0 > 0.6) & ((yy * 4) % 1.0 < 0.64))).astype(np.float32)
pats['plaid'] = fabric(0.95 - 0.25 * pl - 0.25 * thin)
chk = (((xx * 8).astype(int) + (yy * 8).astype(int)) % 2).astype(np.float32)
pats['check'] = fabric(0.95 - 0.18 * ((xx * 8) % 1.0 < 0.5) - 0.18 * ((yy * 8) % 1.0 < 0.5))
# hoa nhí: chấm cánh hoa ngẫu nhiên (lặp cạnh)
fl = np.zeros((S, S), np.float32)
for _ in range(70):
    cx, cy = rng.random(2) * S; r = rng.uniform(9, 16); ang = rng.random() * 6.28
    for k in range(5):
        a = ang + k * 2 * np.pi / 5
        px, py = cx + np.cos(a) * r * 0.6, cy + np.sin(a) * r * 0.6
        dx = (xx * S - px + S / 2) % S - S / 2; dy = (yy * S - py + S / 2) % S - S / 2
        fl = np.maximum(fl, np.clip(1 - (dx * dx + dy * dy) / (r * 0.45) ** 2, 0, 1))
    dx = (xx * S - cx + S / 2) % S - S / 2; dy = (yy * S - cy + S / 2) % S - S / 2
    fl = np.maximum(fl, 0.6 * np.clip(1 - (dx * dx + dy * dy) / (r * 0.25) ** 2, 0, 1))
pats['floral'] = fabric(0.95 - 0.55 * np.clip(fl * 1.6, 0, 1))
dots = np.zeros((S, S), np.float32)
for i in range(8):
    for j in range(8):
        cx = (i + 0.5 + 0.5 * (j % 2)) * S / 8; cy = (j + 0.5) * S / 8
        dx = (xx * S - cx + S / 2) % S - S / 2; dy = (yy * S - cy + S / 2) % S - S / 2
        dots = np.maximum(dots, (dx * dx + dy * dy < 100).astype(np.float32))
pats['dot'] = fabric(0.95 - 0.5 * blur(dots, 0.8))
pats['linen'] = np.clip(0.9 + 0.06 * noise(S, 0.5, 5) + 0.05 * np.sin(yy * S * 0.9 + noise(S, 3, 6) * 2) * (noise(S, 1, 7) > 1.2), 0, 1)
for k, a in pats.items():
    save(np.repeat(a[..., None], 3, -1), f'cloth_{k}.jpg', 85)
h = weave * 0.6 + noise(S, 1.2, 8) * 0.25 + noise(S, 12, 9) * 0.35   # nếp nhăn mềm + sợi
save(height_to_normal(h, 1.2), 'cloth_n.jpg', 88)
# nan nón lá: vòng đồng tâm theo v, gân lá theo u
straw = 0.78 + 0.12 * np.sin(yy * 2 * np.pi * 3) ** 8 * -1 + 0.08 * np.sin(xx * 2 * np.pi * 40 + noise(S, 2, 10)) + noise(S, 0.7, 11) * 0.05
save(np.repeat(np.clip(straw, 0, 1)[..., None], 3, -1), 'acc_straw.jpg', 85)
PH = os.environ.get('PH_TEX')
if PH and os.path.exists(os.path.join(PH, 'brown_leather_diff.jpg')):
    im = Image.open(os.path.join(PH, 'brown_leather_diff.jpg')).convert('L').resize((256, 256), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255; a = a / a.mean() * 0.9
    save(np.repeat(a[..., None], 3, -1), 'acc_leather.jpg', 85)

# ------------------------------------------------------------------ tóc, lông mày, mắt, giày
MA = os.environ['MH_ASSETS']; MD = os.environ['MH_DATA']
for hstyle in sorted({p['hair'] for p in people if p['hair']}):
    src = os.path.join(MA, 'hair', hstyle)
    png = [f for f in os.listdir(src) if f.endswith('_diffuse.png')][0]
    im = Image.open(os.path.join(src, png)).convert('RGBA')
    im = im.resize((min(im.width, 1024), min(im.height, 1024)), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255
    rgb, al = a[..., :3], a[..., 3]
    lum = rgb.mean(-1)
    l2 = lum / (lum[al > 0.5].mean() + 1e-3)
    l2 = np.where(al > 0.05, np.clip(0.3 + 0.6 * l2 ** 1.3, 0, 1), 0.6)
    save(np.concatenate([np.repeat(l2[..., None], 3, -1), al[..., None]], -1), f'hair_{hstyle}.webp', 90)
for b in sorted({p['brows'] for p in people}):
    im = Image.open(os.path.join(MA, 'eyebrows', b, b + '.png')).convert('RGBA').resize((256, 128), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255
    al = a[..., 3] if a[..., 3].std() > 0.01 else 1 - a[..., :3].mean(-1)
    save(np.concatenate([np.ones(a.shape[:2] + (3,)), al[..., None]], -1), f'brow_{b}.webp', 90)
e = np.asarray(Image.open(os.path.join(MD, 'eyes/materials/brown_eye.png')).convert('RGB').resize((256, 256), Image.LANCZOS), np.float32) / 255
r, g, b_ = e[..., 0], e[..., 1], e[..., 2]
iris = np.clip((r - np.maximum(g, b_) * 1.25) / 0.15, 0, 1)[..., None]
brown = np.array([0.22, 0.13, 0.07]) * np.clip(e.mean(-1, keepdims=True) / 0.25, 0, 1.6)
save(e * (1 - iris) + brown * iris, 'eyes.jpg', 90)
for k in sorted({p['shoes']['k'] for p in people if p['shoes']['k'].startswith('shoes')}):
    src = os.path.join(MA, 'clothes', k, k + '_diffuse.png')
    a = np.asarray(Image.open(src).convert('RGB').resize((512, 512), Image.LANCZOS), np.float32) / 255
    lum = a.mean(-1, keepdims=True)
    sat = a - lum
    # khử phần lớn màu gốc; chuẩn hoá độ sáng để nhân màu từng người
    out = lum / (lum.mean() + 1e-3) * 0.75 + sat * 0.25
    save(np.repeat(out.mean(-1, keepdims=True), 3, -1) * 0.85 + out * 0.15, f'shoe_{k}.jpg', 85)
    npath = os.path.join(MA, 'clothes', k, k + '_normal.png')
    if os.path.exists(npath):
        Image.open(npath).convert('RGB').resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, f'shoe_{k}_n.jpg'), quality=88)
print('vải, tóc, giày xong')

# ------------------------------------------------------------------ da (Blender: nướng mặt nạ râu/da đầu/AO)
if os.environ.get('SKIP_SKIN'): sys.exit(0)
import pbuild as PB
import skin as SK
# mặt nạ râu/da đầu và AO giống nhau với mọi người cùng giới (cùng UV) → nướng một lần mỗi giới
_cache = {}; _cur = {'g': None}
_bvm, _bao = SK.bake_vertex_masks, SK.bake_ao
def _bvm_c(ob, channels, name, size=SK.TEX):
    k = (_cur['g'], 'm', name)
    if k not in _cache: _cache[k] = _bvm(ob, channels, name, size)
    return _cache[k]
def _bao_c(ob, others, name, size=SK.TEX, samples=32):
    k = (_cur['g'], 'a', name)
    if k not in _cache: _cache[k] = _bao(ob, others, name, size, samples)
    return _cache[k]
SK.bake_vertex_masks, SK.bake_ao = _bvm_c, _bao_c
sets = {}
for p in people:
    stem = p['skin'].replace('_diffuse', '').replace('.png', '').replace('lightskinned_', '')
    key = stem + ('_s' if p.get('stubble') else '')
    sets.setdefault(key, p)
done_shared = set()
for key, p in sorted(sets.items()):
    _cur['g'] = p['gender']
    pr = PB.Person(dict(p, face=[], shape=[], macro=dict(p['macro'], age=0.5, weight=0.5, muscle=0.5, height=0.5), stature=1.68 if p['gender'] == 'M' else 1.56))
    PB.reset(); PB.MATS.clear()
    pr.armature(); pr.body()
    body = pr.body_ob
    for m in list(body.modifiers): body.modifiers.remove(m)
    SK.skin_material(body, pr.coords, PB.SKEL, skin_file=p['skin'], tone=(0.70, 0.52, 0.40), has_beard=bool(p.get('stubble')))
    td = os.path.join(SK.WORK, 'tex')
    Image.open(os.path.join(td, 'skin_color.jpg')).resize((1024, 1024), Image.LANCZOS).save(os.path.join(OUT, f'skin_{key}_c.jpg'), quality=86)
    g = 'm' if p['gender'] == 'M' else 'f'
    if g not in done_shared and (g == 'f' or p.get('stubble')):
        Image.open(os.path.join(td, 'skin_normal.jpg')).resize((1024, 1024), Image.LANCZOS).save(os.path.join(OUT, f'skin_n_{g}.jpg'), quality=88)
        Image.open(os.path.join(td, 'skin_orm.jpg')).resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, f'skin_orm_{g}.jpg'), quality=88)
        done_shared.add(g)
    print('da', key, flush=True)
