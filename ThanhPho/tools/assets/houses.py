"""Nhà cửa Hà Nội tự dựng (Blender): nhà ống, nhà phố cổ, cửa hàng mặt phố, nhà tập thể cũ, nhà trong ngõ.

Mỗi căn là một mô hình có chiều sâu thật: tường khoét ô cửa (ô cửa có má tường, khung, kính lùi vào trong),
tầng đua / ban công nhô ra, lan can (sắt hoa, song sắt, inox, kính, con tiện), cửa chớp gỗ, cửa cuốn, cửa xếp,
cửa gỗ ván ô, biển hiệu tiếng Việt, mái hiên, mái ngói âm dương, mái Thái, mái tôn, sân thượng, bồn nước inox,
bình nóng lạnh năng lượng mặt trời, cục nóng điều hoà, chậu cây, giàn hoa giấy, chuồng cọp, dây phơi, gạch thông gió.
Kích thước theo thật (tầng 3,3–4,2 m, mặt tiền 3,2–6 m, sâu 10–18 m).

Vật liệu PBR: vân Poly Haven CC0 (vữa, vữa sơn, tôn, cửa cuốn, bê tông, gạch) + vân sinh thủ tục (ngói, gỗ, đá ốp,
gạch men, gạch thẻ, lan can sắt, gạch thông gió, lá cây…), mỗi vân có albedo + normal + roughness.
Màu sơn theo căn ghi trong tên vật liệu ('ten#rrggbb'); vật liệu cắt alpha bắt đầu 'a_'.
Mỗi căn xuất GLTF riêng (2 nút: 'main' = khối nhà, 'detail' = chi tiết nhỏ ẩn khi ở xa), vân dùng chung thư mục tex/.

Quy ước: mặt tiền quay -Y (Blender) = +Z (glTF), gốc ở giữa mép mặt tiền, mặt đất; nhà kéo về +Y (sâu).
python houses.py -- <thư mục ra> <thư mục vân Poly Haven>"""
import bpy, sys, os, math, json, colorsys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else '/tmp/houses'
PH = argv[1] if len(argv) > 1 else ''
TEX = os.path.join(OUT, 'tex')
os.makedirs(TEX, exist_ok=True)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
FONT_C = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'


def log(*a): print('[houses]', *a, flush=True)


# ====================================================================== vân PBR
def save(name, arr, alpha=None):
    a = (np.clip(arr, 0, 1) * 255).astype(np.uint8)
    if alpha is not None:
        rgba = np.dstack([a, (np.clip(alpha, 0, 1) * 255).astype(np.uint8)])
        Image.fromarray(rgba, 'RGBA').save(os.path.join(TEX, name + '.png'))
        return name + '.png'
    Image.fromarray(a).save(os.path.join(TEX, name + '.jpg'), quality=86)
    return name + '.jpg'


def normal_from(h, s=2.0):
    gy, gx = np.gradient(h)
    nx, ny, nz = -gx * s, gy * s, np.ones_like(h)
    L = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.dstack([nx / L, ny / L, nz / L]) * 0.5 + 0.5


def noise(n, scale, seed):
    r = np.random.default_rng(seed)
    f = np.fft.fft2(r.standard_normal((n, n)))
    ky, kx = np.meshgrid(np.fft.fftfreq(n), np.fft.fftfreq(n), indexing='ij')
    g = np.exp(-(kx * kx + ky * ky) * (n / scale) ** 2)
    h = np.real(np.fft.ifft2(f * g)); return (h - h.mean()) / (h.std() + 1e-9)


def blur(a, r): return np.array(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))) / 255.0


TEXS = {}      # tên → dict(d=, n=, r= (ảnh hoặc số), tile=(u m, v m), alpha)


def ph_tex(name, src, tile, size=512, gray=False, gain=1.0, grime=0.0, seed=0, contrast=1.0):
    """vân Poly Haven: albedo (có thể đưa về xám để tô màu sơn + vệt ố), normal, roughness"""
    d = os.path.join(PH, src)
    def ld(k):
        f = [x for x in os.listdir(d) if f'_{k}_' in x][0]
        return np.asarray(Image.open(os.path.join(d, f)).convert('RGB').resize((size, size), Image.LANCZOS)) / 255.0
    alb = ld('diff')
    if gray:
        g = alb.mean(-1, keepdims=True); g = (g - g.mean()) / (g.std() + 1e-6); alb = np.repeat(0.84 + g * 0.045 * contrast, 3, -1)
    alb = alb * gain
    if grime > 0:    # vệt ố chảy dọc (mưa), loang chân tường, rêu
        n = size; r = np.random.default_rng(seed)
        streak = np.zeros((n, n))
        for _ in range(60):
            x = r.integers(0, n); w = r.integers(2, 14); L = r.integers(n // 6, n)
            y0 = r.integers(0, n // 3)
            col = np.linspace(1, 0.1, L) * r.uniform(0.3, 1)
            for k in range(w): streak[y0:y0 + L, (x + k) % n] = np.maximum(streak[y0:y0 + L, (x + k) % n], col[:len(streak[y0:y0 + L, 0])] * (1 - abs(k - w / 2) / w))
        streak = blur(streak, 3)
        blot = np.clip(noise(n, 24, seed + 1) * 0.5 + 0.2, 0, 1)
        dark = np.clip(streak * 0.55 + blot * 0.35, 0, 1) * grime
        moss = np.clip((np.linspace(0, 1, n)[:, None] - 0.82) * 6, 0, 1) * np.clip(noise(n, 40, seed + 2) + 0.6, 0, 1) * grime
        alb = alb * (1 - dark[..., None] * 0.35)
        alb = alb * (1 - moss[..., None]) + np.array([0.22, 0.25, 0.16]) * moss[..., None]
    nrm = ld('nor_gl'); rough = ld('rough')[..., 0]
    TEXS[name] = dict(d=save(name + '_d', alb), n=save(name + '_n', nrm), r=save(name + '_r', np.dstack([rough] * 3)), tile=tile)


def proc_tex(name, alb, h, rough, tile, alpha=None, ns=2.0):
    TEXS[name] = dict(d=save(name + '_d', alb, alpha), n=save(name + '_n', normal_from(h, ns)),
                      r=save(name + '_r', np.dstack([rough] * 3) if np.ndim(rough) == 2 else np.full((8, 8, 3), rough)), tile=tile, alpha=alpha is not None)


def make_textures():
    n = 512
    y, x = np.mgrid[0:n, 0:n] / n
    if PH:
        ph_tex('plaster', 'painted_plaster_wall', (3.0, 3.0), gray=True, grime=0.35, seed=1)
        ph_tex('plaster_old', 'plastered_wall_02', (3.4, 3.4), gray=True, grime=0.9, seed=2, contrast=1.6)
        ph_tex('stucco', 'white_stucco', (2.5, 2.5), gray=True, grime=0.2, seed=3)
        ph_tex('plaster_grey', 'grey_plaster_02', (3.0, 3.0), gray=True, grime=0.5, seed=4, contrast=1.3)
        ph_tex('brick_patch', 'red_brick_plaster_patch_02', (3.0, 3.0))
        ph_tex('tole', 'corrugated_iron_02', (1.5, 1.5))
        ph_tex('shutter', 'painted_metal_shutter', (2.4, 2.4), size=512)
        ph_tex('concrete', 'concrete_floor_worn_001', (3.0, 3.0), size=512)
        ph_tex('concrete2', 'brushed_concrete', (2.0, 2.0), size=512)
        ph_tex('grass', 'leafy_grass', (2.5, 2.5), size=512)
    r = np.random.default_rng(5)
    # ngói ta (âm dương): rãnh cong theo hàng dọc mái, các hàng chồng mí
    u = (x * 8) % 1; v = (y * 10) % 1
    h = np.cos((u - 0.5) * np.pi) * 0.8 + (1 - v) * 0.35
    terr = np.array([0.55, 0.26, 0.16]) * (0.82 + 0.18 * noise(n, 30, 6)[..., None] * 0.6)
    edge = (v > 0.9)[..., None]
    alb = terr * (1 - 0.35 * edge) * (0.75 + 0.25 * np.cos((u - 0.5) * np.pi)[..., None])
    moss = np.clip(noise(n, 18, 7) - 0.9, 0, 1)[..., None]
    alb = alb * (1 - moss * 0.7) + np.array([0.18, 0.2, 0.12]) * moss * 0.7
    proc_tex('roof_tile', alb, h, np.clip(0.78 + 0.1 * noise(n, 20, 8), 0, 1), (1.4, 1.4), ns=6)
    # ngói đỏ tây (mái Thái): ngói sóng dập máy, đều màu
    u = (x * 6) % 1; v = (y * 8) % 1
    h = np.abs(np.sin(u * np.pi)) * 0.7 + (1 - v) * 0.25
    alb = np.array([0.62, 0.2, 0.12]) * (0.85 + 0.15 * np.abs(np.sin(u * np.pi)))[..., None] * (1 - 0.3 * (v > 0.92))[..., None]
    proc_tex('roof_red', alb, h, 0.55, (1.6, 1.6), ns=5)
    # gỗ ván ô (cửa gỗ phố cổ): khung + ô ván, thớ gỗ
    grain = noise(n, 6, 9) * 0.25 + np.sin((x * 60 + noise(n, 30, 10) * 2)) * 0.15
    panel = ((x * 2) % 1 > 0.12) & ((x * 2) % 1 < 0.88) & ((y * 3) % 1 > 0.1) & ((y * 3) % 1 < 0.9)
    h = panel * -0.6 + grain * 0.2
    alb = np.array([0.36, 0.2, 0.11])[None, None] * (0.85 + grain[..., None] * 0.6) * (1 - 0.2 * (~panel))[..., None]
    proc_tex('wood_door', alb, blur(h, 1.5), np.clip(0.55 + grain * 0.2, 0, 1), (1.0, 2.6), ns=4)
    # cửa chớp lá sách (màu trắng để tô xanh / nâu)
    sl = (y * 18) % 1
    h = np.where(sl < 0.75, sl, (1 - sl) * 3) + noise(n, 40, 11) * 0.03
    alb = np.dstack([0.85 - 0.25 * (sl > 0.75)] * 3) * (0.9 + 0.1 * noise(n, 20, 12))[..., None]
    proc_tex('louvre', alb, h, 0.6, (0.6, 1.0), ns=5)
    # đá granite ốp (mạch 0,6 × 0,6 m)
    sp = noise(n, 160, 13); speck = (sp > 1.3) * 0.5 - (sp < -1.4) * 0.4
    joint = (((x * 4) % 1) < 0.012) | (((y * 4) % 1) < 0.012)
    alb = np.dstack([0.55 + 0.12 * noise(n, 80, 14) * 0.5 + speck * 0.3] * 3) * np.array([1.0, 0.98, 0.96]) * (1 - 0.5 * joint)[..., None]
    proc_tex('granite', alb, -(joint * 1.0), np.where(joint, 0.8, 0.28), (2.4, 2.4), ns=3)
    # gạch men ốp tường (30 × 60 cm)
    joint = (((x * 4) % 1) < 0.02) | (((y * 8) % 1) < 0.03)
    alb = np.dstack([0.92 - 0.04 * noise(n, 60, 15) * 0.4] * 3) * (1 - 0.45 * joint)[..., None]
    proc_tex('ceramic', alb, -(joint * 1.0), np.where(joint, 0.8, 0.12), (1.2, 2.4), ns=3)
    # gạch thẻ đỏ (mặt tiền ốp gạch trần)
    row = np.floor(y * 16); off = (row % 2) * 0.5
    bu = (x * 4 + off) % 1; bv = (y * 16) % 1
    joint = (bu < 0.04) | (bv < 0.1)
    bc = r.uniform(0.8, 1.1, (16, 8))
    tint = bc[np.clip(row.astype(int), 0, 15), np.clip(((x * 4 + off) % 8).astype(int) % 8, 0, 7)]
    alb = np.where(joint[..., None], np.array([0.62, 0.6, 0.55]), np.array([0.56, 0.24, 0.15]) * tint[..., None])
    proc_tex('brick', alb, -(joint * 1.0) + noise(n, 80, 16) * 0.05, np.where(joint, 0.9, 0.7), (1.0, 1.0), ns=3)
    # lam gỗ nhựa (mặt tiền hiện đại)
    s = (x * 10) % 1
    alb = np.array([0.5, 0.33, 0.2]) * (0.8 + 0.2 * np.sin(y * 30 + noise(n, 30, 17))[..., None]) * (1 - 0.6 * (s > 0.85))[..., None]
    proc_tex('wood_slat', alb, -((s > 0.85) * 1.0), 0.5, (1.0, 1.0), ns=4)
    # --- vân cắt alpha (RGBA)
    def canvas(w=512, h=512): im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); return im, ImageDraw.Draw(im)
    def alpha_tex(name, im, tile, rough=0.45, ns=2.5):
        a = np.asarray(im) / 255.0
        hgt = blur(a[..., 3], 2)
        proc_tex(name, a[..., :3], hgt, rough, tile, alpha=a[..., 3], ns=ns)
    # lan can sắt hoa (ô 1 m × 1 m)
    im, d = canvas(); c = (40, 42, 44, 255)
    d.rectangle([0, 0, 511, 22], fill=c); d.rectangle([0, 489, 511, 511], fill=c)
    for k in range(0, 512, 128): d.rectangle([k, 0, k + 10, 511], fill=c)
    for k in range(4):
        cx = k * 128 + 64
        d.ellipse([cx - 44, 120, cx + 44, 250], outline=c, width=9); d.ellipse([cx - 44, 262, cx + 44, 392], outline=c, width=9)
        d.arc([cx - 30, 40, cx + 30, 120], 0, 180, fill=c, width=8); d.arc([cx - 30, 392, cx + 30, 472], 180, 360, fill=c, width=8)
        d.ellipse([cx - 9, 247, cx + 9, 265], fill=c)
    alpha_tex('a_iron_ornate', im, (1.0, 1.0))
    # song sắt dọc
    im, d = canvas()
    d.rectangle([0, 0, 511, 26], fill=c); d.rectangle([0, 470, 511, 490], fill=c)
    for k in range(0, 512, 52): d.rectangle([k, 0, k + 12, 511], fill=c)
    alpha_tex('a_iron_bars', im, (1.0, 1.0))
    # chuồng cọp (lưới ô vuông sắt, gỉ)
    im, d = canvas(); cr = (70, 55, 45, 255)
    for k in range(0, 512, 128): d.rectangle([k, 0, k + 14, 511], fill=cr)
    for k in range(0, 512, 32): d.rectangle([k, 0, k + 6, 511], fill=cr)
    for k in range(0, 512, 170): d.rectangle([0, k, 511, k + 12], fill=cr)
    alpha_tex('a_cage', im, (1.2, 1.2))
    # cửa xếp (mắt cáo)
    im, d = canvas()
    for k in range(-512, 1024, 64):
        d.line([k, 0, k + 512, 511], fill=c, width=8); d.line([k + 512, 0, k, 511], fill=c, width=8)
    for k in range(0, 512, 64): d.rectangle([k, 0, k + 12, 511], fill=c)
    alpha_tex('a_gate', im, (0.8, 1.0))
    # gạch thông gió (gạch hoa bê tông 20 cm)
    im, d = canvas(); g = (196, 190, 176, 255)
    for i in range(4):
        for j in range(4):
            x0, y0 = i * 128, j * 128
            d.rectangle([x0, y0, x0 + 127, y0 + 127], fill=g)
            d.ellipse([x0 + 26, y0 + 26, x0 + 102, y0 + 102], fill=(0, 0, 0, 0))
            d.rectangle([x0 + 54, y0 + 10, x0 + 74, y0 + 118], fill=g); d.rectangle([x0 + 10, y0 + 54, x0 + 118, y0 + 74], fill=g)
    alpha_tex('a_breeze', im, (0.8, 0.8), rough=0.85)
    # giàn hoa giấy / lá leo
    im, d = canvas(); rr = np.random.default_rng(21)
    for _ in range(900):
        cx, cy = rr.integers(0, 512, 2); s = rr.integers(8, 20); a = rr.uniform(0, 6.28)
        pink = rr.random() < 0.35
        col = (int(rr.uniform(190, 235)), int(rr.uniform(40, 80)), int(rr.uniform(120, 170)), 255) if pink else (int(rr.uniform(40, 80)), int(rr.uniform(90, 140)), int(rr.uniform(30, 60)), 255)
        pts = [(cx + math.cos(a) * s, cy + math.sin(a) * s), (cx + math.cos(a + 1.9) * s * 0.45, cy + math.sin(a + 1.9) * s * 0.45),
               (cx - math.cos(a) * s * 0.6, cy - math.sin(a) * s * 0.6), (cx + math.cos(a - 1.9) * s * 0.45, cy + math.sin(a - 1.9) * s * 0.45)]
        d.polygon(pts, fill=col)
    alpha_tex('a_leaves', im, (1.2, 1.2), rough=0.7)
    # lưới quạt cục nóng điều hoà
    im = Image.new('RGB', (256, 256), (222, 220, 212)); d = ImageDraw.Draw(im)
    for k in range(6): d.ellipse([40 + k * 12, 40 + k * 12, 216 - k * 12, 216 - k * 12], outline=(60, 60, 60), width=3)
    d.line([128, 40, 128, 216], fill=(60, 60, 60), width=3); d.line([40, 128, 216, 128], fill=(60, 60, 60), width=3)
    for k in range(0, 256, 10): d.line([235, k, 252, k], fill=(150, 150, 145), width=3)
    a = np.asarray(im) / 255.0
    proc_tex('ac_front', a, a.mean(-1), 0.5, (1, 1), ns=3)
    # nội thất cửa hàng (kệ hàng nhiều màu, ánh đèn)
    im = Image.new('RGB', (512, 512), (40, 36, 32)); d = ImageDraw.Draw(im); rr = np.random.default_rng(31)
    for row in range(5):
        y0 = 40 + row * 92
        d.rectangle([0, y0 + 70, 511, y0 + 78], fill=(150, 140, 120))
        xk = 0
        while xk < 512:
            w = int(rr.integers(14, 46)); hh = int(rr.integers(30, 68))
            base = rr.integers(60, 210, 3); col = tuple(int(v * 0.55 + base.mean() * 0.45) for v in base)
            d.rectangle([xk, y0 + 70 - hh, xk + w - 3, y0 + 69], fill=col); xk += w
    a = np.asarray(im) / 255.0
    proc_tex('shop_inside', a, a.mean(-1) * 0.3, 0.6, (4, 3), ns=1)
    # trong nhà tối (sau kính)
    a = np.full((64, 64, 3), 0.08) + noise(64, 8, 33)[..., None] * 0.02
    proc_tex('interior', a, np.zeros((64, 64)), 0.8, (3, 3), ns=0.1)
    log('vân:', len(TEXS))


# ---------------------------------------------------------------- biển hiệu, biển số nhà
SIGN_N = [0]


# biển hiệu ngang + biển số nhà gom vào 2 tấm atlas (mọi căn dùng chung 1 vật liệu → ít lệnh vẽ)
ATLAS = {'signs': dict(img=Image.new('RGB', (2048, 2048), (90, 90, 90)), cols=2, rows=8, sw=1024, sh=256, n=0),
         'plates': dict(img=Image.new('RGB', (1024, 1024), (24, 70, 150)), cols=8, rows=12, sw=128, sh=80, n=0)}


def atlas_put(key, im):
    A = ATLAS[key]; k = A['n']; A['n'] += 1
    assert k < A['cols'] * A['rows'], key + ' atlas đầy'
    A['img'].paste(im, ((k % A['cols']) * A['sw'], (k // A['cols']) * A['sh']))
    return f'{key}@{k}'


def atlas_uv(mat, u, v):
    key, k = mat.split('@'); A = ATLAS[key]; k = int(k)
    W, H = A['img'].size
    c, r = k % A['cols'], k // A['cols']
    return key, ((c + u) * A['sw'] / W, 1 - ((r + 1) * A['sh'] - v * A['sh']) / H)


def finish_atlases():
    for key, A in ATLAS.items():
        a = np.asarray(A['img']) / 255.0
        proc_tex(key, a, np.zeros(a.shape[:2]), 0.4, (1, 1), ns=0)


def sign_tex(lines, bg, fg, w=1024, h=256, border=None, sub_fg=None):
    im = Image.new('RGB', (w, h), bg); d = ImageDraw.Draw(im)
    if border: d.rectangle([6, 6, w - 7, h - 7], outline=border, width=8)
    main = lines[0]; sub = lines[1] if len(lines) > 1 else None
    vertical = h > w
    if vertical:    # biển dọc: chữ xếp từng chữ cái theo chiều dọc
        letters = [c for c in main if c != ' ']
        hm = min(int(w * 0.8), int(h * 0.94 / len(letters)))
        f = ImageFont.truetype(FONT_C, hm)
        for i, c in enumerate(letters):
            d.text(((w - f.getlength(c)) / 2, h * 0.03 + i * hm * 1.0), c, font=f, fill=fg)
    else:
        hm = int(h * (0.5 if sub else 0.62))
        f = ImageFont.truetype(FONT_C, hm)
        while f.getlength(main) > w * 0.92 and hm > 12: hm -= 4; f = ImageFont.truetype(FONT_C, hm)
        y0 = int(h * (0.1 if sub else 0.18))
        d.text(((w - f.getlength(main)) / 2, y0), main, font=f, fill=fg)
        if sub:
            hs = int(h * 0.2); fs = ImageFont.truetype(FONT, hs)
            while fs.getlength(sub) > w * 0.9 and hs > 10: hs -= 2; fs = ImageFont.truetype(FONT, hs)
            d.text(((w - fs.getlength(sub)) / 2, h * 0.68), sub, font=fs, fill=sub_fg or fg)
    if (w, h) == (1024, 256): return atlas_put('signs', im)
    SIGN_N[0] += 1
    name = f'sign{SIGN_N[0]:02d}'
    a = np.asarray(im) / 255.0
    proc_tex(name, a, np.zeros(a.shape[:2]), 0.35, (1, 1), ns=0)
    return name


PLATES = {}


def plate_tex(num):
    if num in PLATES: return PLATES[num]
    im = Image.new('RGB', (256, 160), (24, 70, 150)); d = ImageDraw.Draw(im)
    d.rectangle([6, 6, 249, 153], outline=(240, 240, 240), width=5)
    t = str(num); hm = 92
    f = ImageFont.truetype(FONT, hm)
    while f.getlength(t) > 220: hm -= 6; f = ImageFont.truetype(FONT, hm)
    d.text(((256 - f.getlength(t)) / 2, 80 - hm * 0.62), t, font=f, fill=(250, 250, 250))
    PLATES[num] = atlas_put('plates', im.resize((128, 80), Image.LANCZOS))
    return PLATES[num]


# ====================================================================== dựng hình
class MB:
    """gom hình theo vật liệu; UV theo mét (chia cho kích thước lát của vân)"""
    def __init__(self):
        self.parts = {}

    def P(self, mat):
        return self.parts.setdefault(mat, ([], [], []))

    def face(self, mat, pts, uvs):
        V, F, U = self.P(mat)
        b = len(V); V.extend(pts); F.append(list(range(b, b + len(pts)))); U.extend(uvs)

    def quad_uv(self, mat, pts, tu=None, tv=None):
        """mặt phẳng tứ giác, UV theo kích thước thật (lát theo vân) hoặc 0..1 khi tu/tv = 'fit'"""
        t = tile_of(mat)
        a, b, c, d = [np.array(p, float) for p in pts]
        w = np.linalg.norm(b - a); h = np.linalg.norm(d - a)
        if tu == 'fit': us = [0, 1, 1, 0]; vs = [0, 0, 1, 1]
        if '@' in mat:
            uv = [atlas_uv(mat, u, v) for u, v in zip(us, vs)]
            self.face(uv[0][0], [tuple(p) for p in (a, b, c, d)], [q[1] for q in uv]); return
        else: us = [0, w / t[0], w / t[0], 0]; vs = [0, 0, h / t[1], h / t[1]]
        self.face(mat, [tuple(p) for p in (a, b, c, d)], list(zip(us, vs)))

    def box(self, mat, x0, x1, y0, y1, z0, z1, skip=''):
        if x1 < x0: x0, x1 = x1, x0
        if y1 < y0: y0, y1 = y1, y0
        if z1 < z0: z0, z1 = z1, z0
        t = tile_of(mat); tu, tv = t
        def f(pts, uv): self.face(mat, pts, [(a / tu, b / tv) for a, b in uv])
        if '-y' not in skip: f([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], [(x0, z0), (x1, z0), (x1, z1), (x0, z1)])
        if '+y' not in skip: f([(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)], [(-x1, z0), (-x0, z0), (-x0, z1), (-x1, z1)])
        if '-x' not in skip: f([(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)], [(-y1, z0), (-y0, z0), (-y0, z1), (-y1, z1)])
        if '+x' not in skip: f([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], [(y0, z0), (y1, z0), (y1, z1), (y0, z1)])
        if '+z' not in skip: f([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], [(x0, -y0), (x1, -y0), (x1, -y1), (x0, -y1)])
        if '-z' not in skip: f([(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)], [(x0, y1), (x1, y1), (x1, y0), (x0, y0)])

    def cyl(self, mat, cx, cy, z0, z1, r, n=12, axis='z', caps=True, r1=None):
        r1 = r if r1 is None else r1
        t = tile_of(mat)
        def P(a, z, rr):
            if axis == 'z': return (cx + math.cos(a) * rr, cy + math.sin(a) * rr, z)
            if axis == 'x': return (z, cx + math.cos(a) * rr, cy + math.sin(a) * rr)
            return (cx + math.cos(a) * rr, z, cy + math.sin(a) * rr)
        for k in range(n):
            a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
            u0, u1 = a0 * r / t[0], a1 * r / t[0]
            self.face(mat, [P(a0, z0, r), P(a1, z0, r), P(a1, z1, r1), P(a0, z1, r1)], [(u0, z0 / t[1]), (u1, z0 / t[1]), (u1, z1 / t[1]), (u0, z1 / t[1])])
        if caps:
            self.face(mat, [P(2 * math.pi * k / n, z1, r1) for k in range(n)], [(0.5 + 0.5 * math.cos(2 * math.pi * k / n), 0.5 + 0.5 * math.sin(2 * math.pi * k / n)) for k in range(n)])
            self.face(mat, [P(2 * math.pi * k / n, z0, r) for k in reversed(range(n))], [(0.5, 0.5)] * n)

    def prism(self, mat, poly2d, y0, y1, xform=lambda p: p):
        """lăng trụ từ đa giác trong mặt phẳng XZ (mặt tiền), đùn theo Y"""
        t = tile_of(mat)
        n = len(poly2d)
        F = [xform((x, y0, z)) for x, z in poly2d]; B = [xform((x, y1, z)) for x, z in poly2d]
        self.face(mat, F, [(x / t[0], z / t[1]) for x, z in poly2d])
        self.face(mat, B[::-1], [(-x / t[0], z / t[1]) for x, z in poly2d[::-1]])
        for k in range(n):
            a, b = k, (k + 1) % n
            L = math.dist(poly2d[a], poly2d[b])
            self.face(mat, [F[a], F[b], B[b], B[a]], [(0, 0), (L / t[0], 0), (L / t[0], (y1 - y0) / t[1]), (0, (y1 - y0) / t[1])])

    def build(self, name):
        mats = list(self.parts.keys())
        V, F, U, MI = [], [], [], []
        for mi, m in enumerate(mats):
            v, f, u = self.parts[m]
            b = len(V); V.extend(v); U.extend(u)
            for ff in f: F.append([i + b for i in ff]); MI.append(mi)
        me = bpy.data.meshes.new(name)
        me.from_pydata(V, [], F)
        uv = me.uv_layers.new(name='UV')
        for p in me.polygons:
            for li in p.loop_indices: uv.data[li].uv = U[me.loops[li].vertex_index]
        for m in mats: me.materials.append(material(m))
        for p, mi in zip(me.polygons, MI): p.material_index = mi
        me.validate(); me.update()
        ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
        return ob


def tile_of(mat):
    base = mat.split('#')[0]
    if base in TEXS: return TEXS[base]['tile']
    return (1.0, 1.0)


MATS = {}
PLAIN = {   # vật liệu không vân: màu, nhám, kim loại
    'glass': ((0.18, 0.22, 0.25), 0.06, 0.6), 'glass_blue': ((0.15, 0.28, 0.33), 0.05, 0.6),
    'alu': ((0.75, 0.76, 0.78), 0.35, 0.9), 'alu_dark': ((0.2, 0.21, 0.22), 0.4, 0.8), 'inox': ((0.8, 0.8, 0.82), 0.22, 1.0),
    'iron': ((0.12, 0.12, 0.13), 0.6, 0.6), 'rust': ((0.35, 0.2, 0.12), 0.85, 0.3),
    'paint_white': ((0.9, 0.9, 0.88), 0.6, 0.0), 'plastic': ((0.85, 0.85, 0.82), 0.5, 0.0), 'pot': ((0.55, 0.28, 0.17), 0.8, 0.0),
    'soil': ((0.18, 0.12, 0.08), 0.95, 0.0), 'cable': ((0.05, 0.05, 0.05), 0.6, 0.0), 'solar': ((0.08, 0.1, 0.16), 0.15, 0.5),
    'light': ((1.0, 0.95, 0.8), 0.3, 0.0), 'glass_rail': ((0.6, 0.75, 0.75), 0.05, 0.2),
}


def material(key):
    if key in MATS: return MATS[key]
    base, _, hexc = key.partition('#')
    m = bpy.data.materials.new(key); m.use_nodes = True
    nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    if base in TEXS:
        T = TEXS[base]
        ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = bpy.data.images.load(os.path.join(TEX, T['d']))
        nt.links.new(ti.outputs['Color'], bs.inputs['Base Color'])
        if T.get('alpha'):
            nt.links.new(ti.outputs['Alpha'], bs.inputs['Alpha'])
            try: m.surface_render_method = 'DITHERED'
            except Exception: m.blend_method = 'CLIP'
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = bpy.data.images.load(os.path.join(TEX, T['n'])); tn.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
        tr = nt.nodes.new('ShaderNodeTexImage'); tr.image = bpy.data.images.load(os.path.join(TEX, T['r'])); tr.image.colorspace_settings.name = 'Non-Color'
        sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tr.outputs['Color'], sp.inputs['Color']); nt.links.new(sp.outputs['Red'], bs.inputs['Roughness'])
    else:
        c, rgh, met = PLAIN.get(base, ((0.7, 0.7, 0.7), 0.6, 0.0))
        bs.inputs['Base Color'].default_value = (*c, 1); bs.inputs['Roughness'].default_value = rgh; bs.inputs['Metallic'].default_value = met
    MATS[key] = m
    return m


# ====================================================================== bộ phận kiến trúc
def wall_with_openings(mb, mat, x0, x1, z0, z1, y, t, openings, back=False):
    """tường mặt tiền dày t (từ y tới y+t) khoét các ô (ox0, ox1, oz0, oz1) — chia lưới ô, bỏ ô trống.
    Chỉ sinh mặt nhìn thấy: mặt ngoài, má cửa (cạnh giáp ô trống) và hai đầu tường; mặt trong chỉ khi back=True"""
    xs = sorted({x0, x1, *[o[0] for o in openings], *[o[1] for o in openings]})
    zs = sorted({z0, z1, *[o[2] for o in openings], *[o[3] for o in openings]})
    xs = [v for v in xs if x0 <= v <= x1]; zs = [v for v in zs if z0 <= v <= z1]
    ni, nj = len(xs) - 1, len(zs) - 1
    solid = [[not any(o[0] < (xs[i] + xs[i + 1]) / 2 < o[1] and o[2] < (zs[j] + zs[j + 1]) / 2 < o[3] for o in openings)
              for j in range(nj)] for i in range(ni)]
    for i in range(ni):
        for j in range(nj):
            if not solid[i][j]: continue
            sk = [] if back else ['+y']
            if i > 0 and solid[i - 1][j]: sk.append('-x')
            if i < ni - 1 and solid[i + 1][j]: sk.append('+x')
            if j > 0 and solid[i][j - 1]: sk.append('-z')
            if j < nj - 1 and solid[i][j + 1]: sk.append('+z')
            mb.box(mat, xs[i], xs[i + 1], y, y + t, zs[j], zs[j + 1], skip=' '.join(sk))


def merge_rot(dst, src, ang, tx, ty):
    """chép hình của src vào dst, xoay quanh trục Z góc ang rồi dời (tx, ty) — dựng mặt bên / mặt sau từ mặt tiền"""
    c, s_ = math.cos(ang), math.sin(ang)
    for mat, (V, F, U) in src.parts.items():
        Vd, Fd, Ud = dst.P(mat)
        b = len(Vd)
        Vd.extend((x * c - y * s_ + tx, x * s_ + y * c + ty, z) for x, y, z in V)
        Fd.extend([i + b for i in f] for f in F); Ud.extend(U)


def window(mb, dt, x0, x1, z0, z1, y, kind='alu', shutter=None, grille=False, sill=True, mullion=2, transom=False):
    """khung + kính lùi trong ô cửa (y = mặt ngoài tường); cửa chớp mở hai bên; song sắt ngoài"""
    rec = 0.1; fw = 0.05
    fm = {'alu': 'alu', 'wood': 'paint_white', 'dark': 'alu_dark', 'woodbrown': 'louvre#6b4a2e'}[kind]
    yy = y + rec
    mb.box(fm, x0, x1, yy, yy + 0.06, z1 - fw, z1); mb.box(fm, x0, x1, yy, yy + 0.06, z0, z0 + fw)
    mb.box(fm, x0, x0 + fw, yy, yy + 0.06, z0, z1); mb.box(fm, x1 - fw, x1, yy, yy + 0.06, z0, z1)
    for k in range(1, mullion):
        xm = x0 + (x1 - x0) * k / mullion
        mb.box(fm, xm - fw / 2, xm + fw / 2, yy, yy + 0.06, z0, z1)
    if transom:
        zt = z1 - (z1 - z0) * 0.22
        mb.box(fm, x0, x1, yy, yy + 0.06, zt - fw / 2, zt + fw / 2)
    mb.quad_uv('glass', [(x0, yy + 0.03, z0), (x1, yy + 0.03, z0), (x1, yy + 0.03, z1), (x0, yy + 0.03, z1)])
    mb.box('interior', x0, x1, yy + 0.6, yy + 0.62, z0, z1)              # trong nhà tối phía sau kính
    if sill: mb.box('concrete2', x0 - 0.06, x1 + 0.06, y - 0.06, y + 0.14, z0 - 0.06, z0)
    if shutter:   # cửa chớp lá sách mở ra hai bên tường
        w = (x1 - x0) / 2
        dt.box(shutter, x0 - w, x0, y - 0.04, y - 0.01, z0, z1)
        dt.box(shutter, x1, x1 + w, y - 0.04, y - 0.01, z0, z1)
    if grille:
        dt.quad_uv('a_iron_bars', [(x0, y - 0.05, z0), (x1, y - 0.05, z0), (x1, y - 0.05, z1), (x0, y - 0.05, z1)])


def arch_window(mb, dt, wallmat, x0, x1, z0, zs, y, t, shutter=None):
    """cửa vòm kiểu Pháp: mảng tường trên có mép cong + khung kính vòm"""
    r = (x1 - x0) / 2; cx = (x0 + x1) / 2; n = 8
    top = zs + r + 0.25
    arc = [(cx + math.cos(math.pi * k / n) * r, zs + math.sin(math.pi * k / n) * r) for k in range(n + 1)]
    poly = [(x1, zs), (x1, top), (x0, top), (x0, zs)] + arc[::-1][1:-1][::-1]
    # tách thành hai nửa lồi để tránh mặt lõm
    half1 = [(x1, zs), (x1, top), (cx, top)] + [p for p in arc if p[0] >= cx - 1e-6][::-1][:-0 or None]
    mb.prism(wallmat, [(x1, zs), (x1, top), (cx, top), (cx, zs + r)] + [p for p in arc[1:n // 2]][::-1], y, y + t)
    mb.prism(wallmat, [(cx, zs + r), (cx, top), (x0, top), (x0, zs)] + [p for p in arc[n // 2 + 1:n]][::-1], y, y + t)
    window(mb, dt, x0, x1, z0, zs, y, 'wood', shutter=shutter, mullion=2)
    # kính phần vòm
    yy = y + 0.13
    mb.face('glass', [(cx, yy, zs)] + [(px, yy, pz) for px, pz in arc], [(0, 0)] * (n + 2))
    # khoá đá đỉnh vòm + gờ chỉ
    dt.box('stucco', cx - 0.09, cx + 0.09, y - 0.05, y, zs + r - 0.05, zs + r + 0.2)
    return top


def railing(mb, dt, style, x0, x1, y, z, h=1.05, ys=None):
    """lan can dọc theo trục X tại mặt y (từ z tới z+h)"""
    if style == 'baluster':
        mb.box('stucco', x0, x1, y - 0.06, y + 0.06, z + h - 0.1, z + h)
        mb.box('stucco', x0, x1, y - 0.06, y + 0.06, z, z + 0.1)
        n = max(2, int((x1 - x0) / 0.2))
        for k in range(n):
            cx = x0 + (k + 0.5) * (x1 - x0) / n
            dt.cyl('stucco', cx, y, z + 0.1, z + 0.35, 0.045, 6, r1=0.06)
            dt.cyl('stucco', cx, y, z + 0.35, z + h - 0.1, 0.06, 6, r1=0.035)
        return
    if style == 'glass':
        mb.quad_uv('glass_rail', [(x0, y, z + 0.05), (x1, y, z + 0.05), (x1, y, z + h), (x0, y, z + h)])
        mb.box('inox', x0, x1, y - 0.03, y + 0.03, z + h, z + h + 0.05)
        return
    if style == 'inox':
        for zz in (z + h, z + h * 0.66, z + h * 0.33):
            dt.cyl('inox', y, zz, x0, x1, 0.022, 8, axis='x', caps=False)
        for xx in np.linspace(x0 + 0.03, x1 - 0.03, max(2, int((x1 - x0) / 1.2) + 1)):
            dt.cyl('inox', xx, y, z, z + h, 0.025, 8)
        return
    tex = {'ornate': 'a_iron_ornate', 'bars': 'a_iron_bars'}[style]
    mb.quad_uv(tex, [(x0, y, z), (x1, y, z), (x1, y, z + h), (x0, y, z + h)])
    mb.box('iron', x0, x1, y - 0.03, y + 0.03, z + h - 0.03, z + h + 0.02)


def balcony(mb, dt, x0, x1, y, z, depth, style, slab='concrete2', sides=True):
    """ban công nhô ra trước mặt tường y một khoảng depth, sàn ở cao độ z"""
    mb.box(slab, x0, x1, y - depth, y, z - 0.14, z)
    railing(mb, dt, style, x0, x1, y - depth + 0.04, z)
    if sides:
        for xs in (x0, x1):
            if style in ('ornate', 'bars'):
                mb.quad_uv('a_iron_ornate' if style == 'ornate' else 'a_iron_bars', [(xs, y, z), (xs, y - depth + 0.04, z), (xs, y - depth + 0.04, z + 1.05), (xs, y, z + 1.05)])
            elif style == 'glass':
                mb.quad_uv('glass_rail', [(xs, y, z + 0.05), (xs, y - depth + 0.04, z + 0.05), (xs, y - depth + 0.04, z + 1.05), (xs, y, z + 1.05)])
            elif style == 'baluster':
                mb.box('stucco', xs - 0.06, xs + 0.06, y - depth + 0.04, y, z, z + 1.05)


def aircon(dt, x, y, z, yaw_front=True):
    """cục nóng điều hoà trên giá sắt, gắn ngoài tường (y = mặt tường)"""
    w, d, h = 0.78, 0.28, 0.55
    dt.box('plastic', x - w / 2, x + w / 2, y - d - 0.05, y - 0.05, z, z + h, skip='-y')
    dt.quad_uv('ac_front', [(x - w / 2, y - d - 0.05, z), (x + w / 2, y - d - 0.05, z), (x + w / 2, y - d - 0.05, z + h), (x - w / 2, y - d - 0.05, z + h)], 'fit')
    dt.box('iron', x - w / 2, x - w / 2 + 0.03, y - d - 0.1, y, z - 0.04, z)
    dt.box('iron', x + w / 2 - 0.03, x + w / 2, y - d - 0.1, y, z - 0.04, z)
    dt.cyl('cable', x + w / 2 - 0.1, y - 0.1, z - 1.2, z + 0.1, 0.012, 5, caps=False)


def plant(dt, x, y, z, s=1.0, rng=None):
    """chậu cây: chậu đất nung + tán lá (thẻ lá chéo nhau)"""
    rng = rng or np.random.default_rng(int(x * 100 + y * 10))
    r = 0.16 * s; h = 0.32 * s
    dt.cyl('pot', x, y, z, z + h, r * 0.75, 10, r1=r)
    dt.cyl('soil', x, y, z + h - 0.03, z + h - 0.02, r * 0.95, 10)
    H = 0.45 * s + rng.uniform(0, 0.3) * s
    for k in range(3):
        a = k * math.pi / 3 + rng.uniform(0, 0.5); c, sn = math.cos(a) * 0.32 * s, math.sin(a) * 0.32 * s
        dt.quad_uv('a_leaves', [(x - c, y - sn, z + h - 0.05), (x + c, y + sn, z + h - 0.05), (x + c, y + sn, z + h + H), (x - c, y - sn, z + h + H)], 'fit')


def water_tank(dt, x, y, z, horizontal=True):
    """bồn nước inox trên giá"""
    for dx in (-0.45, 0.45):
        dt.box('iron', x + dx - 0.03, x + dx + 0.03, y - 0.4, y + 0.4, z, z + 0.5)
    if horizontal:
        dt.cyl('inox', y, z + 0.95, x - 0.75, x + 0.75, 0.45, 14, axis='x')
    else:
        dt.cyl('inox', x, y, z + 0.5, z + 1.8, 0.5, 14)


def solar_heater(dt, x, y, z):
    dt.box('iron', x - 0.8, x + 0.8, y, y + 0.05, z, z + 0.8)
    dt.cyl('inox', y + 0.1, z + 1.25, x - 0.9, x + 0.9, 0.2, 10, axis='x')
    # dàn ống thuỷ tinh nghiêng
    p = [(x - 0.85, y - 0.4, z + 0.1), (x + 0.85, y - 0.4, z + 0.1), (x + 0.85, y + 0.05, z + 1.1), (x - 0.85, y + 0.05, z + 1.1)]
    dt.quad_uv('solar', p, 'fit'); dt.quad_uv('solar', p[::-1], 'fit')


def gable_roof(mb, mat, x0, x1, y0, y1, z, rise, over=0.5, ridge_axis='x', ridge_mat='roof_tile'):
    """mái dốc hai mái; ridge_axis 'x' = nóc chạy song song mặt phố (mái dốc ra phố)"""
    if ridge_axis == 'x':
        ym = (y0 + y1) / 2
        for ya, yb in ((y0 - over, ym), (y1 + over, ym)):
            pts = [(x0 - 0.05, ya, z), (x1 + 0.05, ya, z), (x1 + 0.05, yb, z + rise), (x0 - 0.05, yb, z + rise)]
            if ya > yb: pts = [pts[1], pts[0], pts[3], pts[2]]
            L = math.hypot(yb - ya, rise)
            mb.face(mat, pts, [(0, 0), ((x1 - x0) / tile_of(mat)[0], 0), ((x1 - x0) / tile_of(mat)[0], L / tile_of(mat)[1]), (0, L / tile_of(mat)[1])])
            # mặt dưới mái (diềm)
            mb.face('concrete2', pts[::-1], [(0, 0)] * 4)
        # đầu hồi tam giác
        for xs in (x0, x1):
            mb.face('plaster_old#d8c49a', [(xs, y0, z), (xs, y1, z), (xs, ym, z + rise)] if xs == x1 else [(xs, y1, z), (xs, y0, z), (xs, ym, z + rise)], [(0, 0), (1, 0), (0.5, 0.5)])
        mb.cyl(ridge_mat, ym, z + rise + 0.04, x0 - 0.1, x1 + 0.1, 0.09, 8, axis='x')
    return z + rise


def hip_roof(mb, mat, x0, x1, y0, y1, z, rise, over=0.45):
    """mái Thái (mái chóp 4 dốc, ngói đỏ) — kiểu nhà ống hiện đại"""
    X0, X1, Y0, Y1 = x0 - over, x1 + over, y0 - over, y1 + over
    cx = (x0 + x1) / 2; L = (Y1 - Y0) - (X1 - X0)
    ra = (cx, Y0 + (X1 - X0) / 2, z + rise); rb = (cx, Y1 - (X1 - X0) / 2, z + rise)
    if L <= 0: ra = rb = (cx, (Y0 + Y1) / 2, z + rise)
    t = tile_of(mat)
    def F(pts): mb.face(mat, pts, [(p[0] / t[0] + p[1] / t[0], p[2] / t[1] * 1.6) for p in pts])
    F([(X0, Y0, z), (X1, Y0, z), ra])
    F([(X1, Y1, z), (X0, Y1, z), rb])
    F([(X1, Y0, z), (X1, Y1, z), rb, ra])
    F([(X0, Y1, z), (X0, Y0, z), ra, rb])
    mb.face('concrete2', [(X0, Y0, z), (X0, Y1, z), (X1, Y1, z), (X1, Y0, z)], [(0, 0)] * 4)
    mb.box('stucco', X0, X1, Y0, Y0 + 0.08, z - 0.25, z)                       # diềm mái
    return z + rise


def sign_board(mb, dt, tex, x0, x1, y, z0, z1, frame='alu'):
    mb.box(frame, x0 - 0.04, x1 + 0.04, y - 0.18, y, z0 - 0.04, z1 + 0.04, skip='-y')
    mb.quad_uv(tex, [(x0, y - 0.181, z0), (x1, y - 0.181, z0), (x1, y - 0.181, z1), (x0, y - 0.181, z1)], 'fit')


def house_plate(dt, num, x, y, z):
    dt.quad_uv(plate_tex(num), [(x - 0.12, y - 0.012, z), (x + 0.12, y - 0.012, z), (x + 0.12, y - 0.012, z + 0.15), (x - 0.12, y - 0.012, z + 0.15)], 'fit')
    dt.box('alu', x - 0.13, x + 0.13, y - 0.01, y, z - 0.01, z + 0.16)


def awning(dt, x0, x1, y, z, depth, color, slope=0.35):
    """mái bạt che nắng sọc / mái tôn hiên nhà"""
    key = f'tole#{color}'
    p = [(x0, y, z), (x1, y, z), (x1, y - depth, z - slope), (x0, y - depth, z - slope)]
    dt.quad_uv(key, p[::-1]); dt.quad_uv(key, p)
    for xx in (x0 + 0.05, x1 - 0.05):
        dt.box('iron', xx - 0.015, xx + 0.015, y - depth, y, z - slope - 0.02, z - slope + 0.01)


def clothesline(dt, x0, x1, y, z, rng):
    dt.cyl('cable', y, z, x0, x1, 0.006, 4, axis='x', caps=False)
    x = x0 + 0.15
    while x < x1 - 0.3:
        w = rng.uniform(0.25, 0.5); h = rng.uniform(0.35, 0.8)
        b_ = rng.integers(40, 220, 3); col = '%02x%02x%02x' % tuple(int(v * 0.6 + b_.mean() * 0.4) for v in b_)
        key = f'paint_white#{col}'
        dt.face(key, [(x, y, z - h), (x + w, y, z - h), (x + w, y, z), (x, y, z)], [(0, 0)] * 4)
        dt.face(key, [(x, y, z), (x + w, y, z), (x + w, y, z - h), (x, y, z - h)], [(0, 0)] * 4)
        x += w + rng.uniform(0.05, 0.2)


# ====================================================================== nhà ống (tổng quát, nhiều kiểu)
def tube_house(S):
    """S: thông số căn. Trả về (main, detail, info)"""
    rng = np.random.default_rng(S['seed'])
    mb, dt = MB(), MB()
    W, D = S['W'], S['D']; x0, x1 = -W / 2, W / 2
    wall = S['wall']                       # ví dụ 'plaster#e8c87a'
    side = S.get('side', 'plaster_grey#d8d4cc')
    g_h = S.get('ground_h', 3.9); f_h = S.get('floor_h', 3.4)
    nf = S['floors']                       # tổng số tầng (kể cả tầng trệt)
    proj = S.get('proj', 0.0)              # tầng đua ra phố từ tầng 2
    t = 0.22
    zf = [0.0, g_h] + [g_h + f_h * k for k in range(1, nf)]
    top = zf[nf]
    # ---- khối tường bên + sau (tường chung, lộ phần trên)
    mb.box(side, x0 - 0.1, x0, 0, D, 0, top + 0.4)
    mb.box(side, x1, x1 + 0.1, 0, D, 0, top + 0.4)
    mb.box(side, x0, x1, D - 0.1, D, 0, top + 0.4)
    # ---- tầng trệt
    gt = S['ground']
    gm = S.get('ground_mat', wall)
    pier = 0.3 if W > 3.6 else 0.22
    o = (x0 + pier, x1 - pier, 0.0, g_h - 0.6)
    wall_with_openings(mb, gm, x0, x1, 0, g_h, 0, t, [o])
    mb.box('concrete2', x0, x1, -0.05, 0.4, -0.1, 0.12)                           # bậc thềm
    if gt in ('shutter', 'shop'):
        up = S.get('shutter_up', 0.75)
        zc = o[3] - 0.0
        mb.box('shutter#c9c7c0', o[0], o[1], 0.02, 0.06, o[3] - (o[3] - o[2]) * (1 - up), o[3])
        mb.box('alu', o[0] - 0.05, o[1] + 0.05, -0.12, 0.08, o[3], o[3] + 0.32)      # hộp cuốn
        # trong cửa hàng: kệ hàng
        mb.box('shop_inside', o[0], o[1], 3.0, 3.05, 0, o[3])
        mb.box('ceramic', o[0], o[1], 0.2, 3.0, 0.0, 0.02)
        mb.box('paint_white', o[0], o[1], 0.2, 3.0, o[3] - 0.02, o[3])
        for xs in (o[0], o[1] - 0.02): mb.box('paint_white', xs, xs + 0.02, 0.2, 3.0, 0, o[3])
        mb.box('light', o[0] + 0.4, o[1] - 0.4, 1.2, 1.4, o[3] - 0.05, o[3] - 0.02)
        if gt == 'shop':   # quầy + thùng hàng
            mb.box('wood_slat', o[0] + 0.3, o[0] + 1.6, 0.8, 1.3, 0, 0.95)
            for k in range(int(rng.integers(3, 7))):
                bx = o[1] - 0.6 - k * 0.45
                c = '%02x%02x%02x' % tuple(int(v) for v in rng.integers(60, 230, 3))
                dt.box(f'paint_white#{c}', bx - 0.2, bx + 0.2, 0.4 + rng.uniform(0, 0.3), 0.8 + rng.uniform(0, 0.3), 0, rng.uniform(0.25, 0.6))
    elif gt == 'glass':
        window(mb, dt, o[0], o[1], o[2], o[3], 0, 'alu_dark' if False else 'dark', mullion=max(2, int(W / 1.2)), transom=True, sill=False)
    elif gt == 'wooddoor':
        n = max(3, int((o[1] - o[0]) / 0.7))
        for k in range(n):
            a = o[0] + (o[1] - o[0]) * k / n; b = o[0] + (o[1] - o[0]) * (k + 1) / n
            mb.box('wood_door', a + 0.01, b - 0.01, 0.12, 0.17, 0, o[3] - 0.5)
        mb.box('wood_door', o[0], o[1], 0.12, 0.17, o[3] - 0.5, o[3])
        mb.box('interior', o[0], o[1], 1.0, 1.02, 0, o[3])
    elif gt == 'gate':
        mb.quad_uv('a_gate', [(o[0], 0.05, 0), (o[1], 0.05, 0), (o[1], 0.05, o[3]), (o[0], 0.05, o[3])])
        mb.box('shop_inside', o[0], o[1], 2.5, 2.55, 0, o[3])
        mb.box('ceramic', o[0], o[1], 0.1, 2.5, 0.0, 0.02)
    elif gt == 'garage':
        mb.box('shutter#8a8d90', o[0], o[1] - 1.0, 0.02, 0.06, o[2], o[3])
        window(mb, dt, o[1] - 0.95, o[1], 0, o[3], 0, 'dark', mullion=1, sill=False)
    # lanh tô trên cửa tầng trệt + biển hiệu
    if S.get('sign'):
        sign_board(mb, dt, S['sign'], x0 + 0.15, x1 - 0.15, -0.02, g_h - 0.55, g_h - 0.02)
    if S.get('vsign'):    # biển dọc
        sx = x1 - 0.2
        dt.box('alu', sx - 0.04, sx + 0.04, -0.75, -0.05, g_h + 0.2, g_h + f_h * 2 - 0.4, skip='')
        dt.quad_uv(S['vsign'], [(sx - 0.05, -0.75, g_h + 0.2), (sx - 0.05, -0.05, g_h + 0.2), (sx - 0.05, -0.05, g_h + f_h * 2 - 0.4), (sx - 0.05, -0.75, g_h + f_h * 2 - 0.4)], 'fit')
        dt.quad_uv(S['vsign'], [(sx + 0.05, -0.05, g_h + 0.2), (sx + 0.05, -0.75, g_h + 0.2), (sx + 0.05, -0.75, g_h + f_h * 2 - 0.4), (sx + 0.05, -0.05, g_h + f_h * 2 - 0.4)], 'fit')
    if S.get('awning'):
        awning(dt, x0, x1, -0.02 if not proj else -proj, g_h - 0.15, S.get('awning_d', 1.4), S['awning'])
    house_plate(dt, S.get('num', 1), x1 - pier / 2 - 0.02 if pier > 0.25 else x0 + 0.2, -0.005, 2.3)
    # ---- các tầng trên
    ups = S['upper']        # danh sách kiểu mặt tiền theo tầng (lặp tầng cuối)
    yF = -proj
    if proj:
        mb.box('concrete2', x0, x1, yF, t, g_h - 0.25, g_h)      # đáy tầng đua
    for f in range(1, nf):
        z0, z1 = zf[f], zf[f + 1]
        kind = ups[min(f - 1, len(ups) - 1)]
        fm = S.get('floor_mat', {}).get(f, wall)
        mb.box('stucco' if 'stucco' not in wall else 'concrete2', x0, x1, yF - 0.06, yF + 0.02, z0 - 0.02, z0 + 0.16)     # gờ sàn
        if kind in ('balcony', 'balcony_deep', 'loggia', 'balcony_arch'):
            dw = min(W - 0.9, 1.8 if W < 4.2 else 2.4)
            cx = x0 + pier + 0.25 + dw / 2 if S.get('door_left') else 0.0
            dx0, dx1 = cx - dw / 2, cx + dw / 2
            yy = yF + (1.2 if kind == 'loggia' else 0.0)
            ops = [(dx0, dx1, z0 + 0.15, z0 + 2.55)]
            wx = None
            if W - dw > 1.9:    # thêm cửa sổ nhỏ bên cạnh
                wx = (dx1 + 0.35, x1 - 0.3) if cx <= 0 else (x0 + 0.3, dx0 - 0.35)
                ops.append((wx[0], wx[1], z0 + 1.0, z0 + 2.4))
            if kind == 'balcony_arch':
                wall_with_openings(mb, fm, x0, x1, z0, z0 + 2.4, yy, t, [(dx0, dx1, z0 + 0.15, z0 + 2.4)] + ops[1:])
                arch_window(mb, dt, fm, dx0, dx1, z0 + 0.15, z0 + 2.4, yy, t, shutter=S.get('shutter'))
                top_arch = z0 + 2.4 + (dx1 - dx0) / 2 + 0.25
                if top_arch < z1: mb.box(fm, x0, x1, yy, yy + t, top_arch, z1)
                if top_arch < z1: mb.box(fm, x0, dx0, yy, yy + t, z0 + 2.4, top_arch); mb.box(fm, dx1, x1, yy, yy + t, z0 + 2.4, top_arch)
            else:
                wall_with_openings(mb, fm, x0, x1, z0, z1, yy, t, ops)
                window(mb, dt, dx0, dx1, z0 + 0.15, z0 + 2.55, yy, S.get('frame', 'alu'), shutter=S.get('shutter'), sill=False, mullion=2, transom=True)
            if wx: window(mb, dt, wx[0], wx[1], z0 + 1.0, z0 + 2.4, yy, S.get('frame', 'alu'), shutter=S.get('shutter'), grille=S.get('grille', False), mullion=1 if wx[1] - wx[0] < 0.9 else 2)
            if kind == 'loggia':
                mb.box(fm, x0, x1, yF, yy, z0 - 0.02, z0 + 0.02)                    # sàn lô gia
                mb.box(fm, x0, x1, yF, yy, z1 - 0.3, z1)                            # dầm trên
                railing(mb, dt, S.get('rail', 'glass'), x0 + 0.05, x1 - 0.05, yF + 0.04, z0)
                if S.get('plants'): plant(dt, x1 - 0.45, yF + 0.5, z0, 1.1, rng)
            else:
                dep = S.get('bal_d', 0.9) * (1.4 if kind == 'balcony_deep' else 1.0)
                bx0, bx1 = (x0 + 0.05, x1 - 0.05) if S.get('bal_full', True) else (dx0 - 0.3, dx1 + 0.3)
                balcony(mb, dt, bx0, bx1, yy, z0, dep, S.get('rail', 'ornate'))
                if S.get('plants') and rng.random() < 0.8: plant(dt, bx1 - 0.35, yy - dep + 0.35, z0, 1.0, rng)
                if S.get('plants') and rng.random() < 0.5: plant(dt, bx0 + 0.35, yy - dep + 0.35, z0, 0.8, rng)
                if S.get('roof_bal'):       # mái tôn che ban công
                    awning(dt, bx0, bx1, yy, z1 - 0.2, dep + 0.15, S['roof_bal'], 0.25)
        elif kind in ('windows', 'windows_grille', 'bay'):
            n = 2 if W >= 3.8 else 1
            ww = (W - 0.6 * (n + 1)) / n
            ops = [(x0 + 0.6 + k * (ww + 0.6), x0 + 0.6 + k * (ww + 0.6) + ww, z0 + 0.95, z0 + 2.5) for k in range(n)]
            if kind == 'bay':      # hộp kính nhô ra (bow window)
                ops = [(x0 + 0.35, x1 - 0.35, z0 + 0.6, z0 + 2.6)]
                wall_with_openings(mb, fm, x0, x1, z0, z1, yF, t, ops)
                bx0, bx1, bd = ops[0][0], ops[0][1], 0.55
                mb.box('alu_dark', bx0 - 0.05, bx1 + 0.05, yF - bd - 0.05, yF, z0 + 0.45, z0 + 0.6)
                mb.box('alu_dark', bx0 - 0.05, bx1 + 0.05, yF - bd - 0.05, yF, z0 + 2.6, z0 + 2.75)
                mb.quad_uv('glass_blue', [(bx0, yF - bd, z0 + 0.6), (bx1, yF - bd, z0 + 0.6), (bx1, yF - bd, z0 + 2.6), (bx0, yF - bd, z0 + 2.6)])
                for xs in (bx0, bx1): mb.quad_uv('glass_blue', [(xs, yF, z0 + 0.6), (xs, yF - bd, z0 + 0.6), (xs, yF - bd, z0 + 2.6), (xs, yF, z0 + 2.6)])
                for k in range(1, 4): xm = bx0 + (bx1 - bx0) * k / 4; dt.box('alu_dark', xm - 0.03, xm + 0.03, yF - bd - 0.02, yF - bd + 0.02, z0 + 0.6, z0 + 2.6)
                mb.box('interior', bx0, bx1, yF + 0.6, yF + 0.62, z0 + 0.6, z0 + 2.6)
            else:
                wall_with_openings(mb, fm, x0, x1, z0, z1, yF, t, ops)
                for o_ in ops:
                    window(mb, dt, o_[0], o_[1], o_[2], o_[3], yF, S.get('frame', 'alu'), shutter=S.get('shutter'), grille=kind == 'windows_grille' or S.get('grille', False))
                if S.get('plants'): plant(dt, ops[0][0] + 0.3, yF - 0.25, z0 + 0.95, 0.7, rng)
        elif kind == 'cage':        # ban công bọc chuồng cọp
            dw = W - 0.7
            wall_with_openings(mb, fm, x0, x1, z0, z1, yF, t, [(-dw / 2, dw / 2, z0 + 0.15, z0 + 2.5)])
            window(mb, dt, -dw / 2, dw / 2, z0 + 0.15, z0 + 2.5, yF, 'alu', sill=False, mullion=3)
            dep = 0.9
            mb.box('concrete2', x0 + 0.05, x1 - 0.05, yF - dep, yF, z0 - 0.14, z0)
            for p in ([(x0 + 0.05, yF - dep, z0), (x1 - 0.05, yF - dep, z0), (x1 - 0.05, yF - dep, z1 - 0.3), (x0 + 0.05, yF - dep, z1 - 0.3)],
                      [(x0 + 0.05, yF, z0), (x0 + 0.05, yF - dep, z0), (x0 + 0.05, yF - dep, z1 - 0.3), (x0 + 0.05, yF, z1 - 0.3)],
                      [(x1 - 0.05, yF - dep, z0), (x1 - 0.05, yF, z0), (x1 - 0.05, yF, z1 - 0.3), (x1 - 0.05, yF - dep, z1 - 0.3)]):
                mb.quad_uv('a_cage', p)
            awning(dt, x0, x1, yF, z1 - 0.25, dep + 0.1, '9aa0a6', 0.15)
            if S.get('plants'): plant(dt, x1 - 0.4, yF - 0.45, z0, 0.9, rng)
        # cục nóng điều hoà
        if S.get('ac', 0.6) > rng.random():
            side_ = -1 if rng.random() < 0.5 else 1
            aircon(dt, side_ * (W / 2 - 0.55), yF, z0 + (0.25 if kind in ('windows', 'windows_grille', 'bay') else 2.65))
    # ---- mái
    roof = S['roof']
    yb0 = yF
    mb.box('concrete', x0, x1, yb0, D, top - 0.05, top + 0.12)          # sàn mái
    if roof in ('terrace', 'terrace_shed', 'terrace_garden'):
        # tường lan can mái + lan can
        mb.box(wall, x0, x1, yb0, yb0 + 0.2, top, top + 0.5)
        railing(mb, dt, S.get('roof_rail', 'bars'), x0 + 0.05, x1 - 0.05, yb0 + 0.1, top + 0.5, 0.6)
        mb.box(wall, x0 - 0.02, x0 + 0.18, yb0, D, top, top + 0.5); mb.box(wall, x1 - 0.18, x1 + 0.02, yb0, D, top, top + 0.5)
        # tum cầu thang
        mb.box(wall, x0, x1, D - 3.2, D - 0.1, top, top + 2.7)
        window(mb, dt, x0 + 0.5, min(x1 - 0.5, x0 + 1.4), top + 0.1, top + 2.2, D - 3.2 - 0.0, 'alu', mullion=1, sill=False)
        mb.box('concrete', x0 - 0.2, x1 + 0.2, D - 3.5, D, top + 2.7, top + 2.85)
        water_tank(dt, 0, D - 1.5, top + 2.85, horizontal=rng.random() < 0.6)
        if rng.random() < 0.6: solar_heater(dt, 0, D - 4.6, top + 0.12)
        if roof == 'terrace_shed':      # mái tôn che sân thượng
            for xs in (x0 + 0.1, x1 - 0.1):
                for ys in (yb0 + 0.5, D - 3.4): dt.box('iron', xs - 0.03, xs + 0.03, ys - 0.03, ys + 0.03, top, top + 2.5)
            p = [(x0 - 0.1, yb0 + 0.3, top + 2.3), (x1 + 0.1, yb0 + 0.3, top + 2.3), (x1 + 0.1, D - 3.3, top + 2.65), (x0 - 0.1, D - 3.3, top + 2.65)]
            mb.quad_uv(f"tole#{S.get('shed', 'b7bcc0')}", p); mb.quad_uv(f"tole#{S.get('shed', 'b7bcc0')}", p[::-1])
        if roof == 'terrace_garden':    # giàn hoa giấy + chậu cây
            for xs in (x0 + 0.15, x1 - 0.15): dt.box('iron', xs - 0.03, xs + 0.03, yb0 + 0.3, yb0 + 0.36, top, top + 2.3)
            dt.quad_uv('a_leaves', [(x0, yb0 + 0.33, top + 2.3), (x1, yb0 + 0.33, top + 2.3), (x1, yb0 + 2.5, top + 2.35), (x0, yb0 + 2.5, top + 2.35)])
            dt.quad_uv('a_leaves', [(x0, yb0 + 0.25, top + 0.8), (x1, yb0 + 0.25, top + 0.8), (x1, yb0 + 0.25, top + 2.3), (x0, yb0 + 0.25, top + 2.3)])
            for k in range(3): plant(dt, x0 + 0.5 + k * (W - 1) / 2, yb0 + 0.7, top + 0.12, 1.3, rng)
    elif roof == 'thai':
        mb.box(wall, x0, x1, yb0, yb0 + 0.2, top, top + 0.3)
        hip_roof(mb, 'roof_red', x0 + 0.1, x1 - 0.1, yb0 + 0.6, min(D - 0.5, yb0 + 7.5), top + 0.3, W * 0.45)
        water_tank(dt, 0, D - 1.5, top + 0.12, horizontal=False)
    elif roof == 'mansard':
        # tầng áp mái dốc kiểu Pháp + cửa sổ mái
        z = top
        p = [(x0, yb0, z), (x1, yb0, z), (x1, yb0 + 0.9, z + 2.6), (x0, yb0 + 0.9, z + 2.6)]
        mb.face('roof_tile#7a5a52', p, [(0, 0), (W / 1.4, 0), (W / 1.4, 2.0), (0, 2.0)])
        mb.box('concrete', x0, x1, yb0 + 0.9, D, z + 2.6, z + 2.75)
        mb.box(wall, x0, x1, D - 0.2, D, z, z + 2.6)
        cx = 0; dw = 1.0
        mb.box(wall, cx - dw / 2 - 0.12, cx + dw / 2 + 0.12, yb0 + 0.1, yb0 + 0.9, z + 0.4, z + 2.2)
        window(mb, dt, cx - dw / 2, cx + dw / 2, z + 0.55, z + 1.95, yb0 + 0.0, 'wood', shutter=S.get('shutter'), sill=False)
        gable_roof(mb, 'roof_tile#7a5a52', cx - dw / 2 - 0.2, cx + dw / 2 + 0.2, yb0 - 0.05, yb0 + 0.9, z + 2.2, 0.0, 0.05) if False else None
        mb.box('stucco', x0 - 0.1, x1 + 0.1, yb0 - 0.25, yb0 + 0.05, z - 0.3, z)                # phào chỉ
    elif roof == 'tile_street':      # mái ngói dốc ra phố (phố cổ)
        gable_roof(mb, 'roof_tile', x0, x1, yb0, min(D, yb0 + 6.5), top, 2.0, 0.6)
    # phào / gờ trang trí đỉnh mặt tiền
    if S.get('cornice'):
        mb.box('stucco', x0 - 0.05, x1 + 0.05, yF - 0.2, yF + 0.05, top - 0.35, top - 0.05)
        mb.box('stucco', x0 - 0.02, x1 + 0.02, yF - 0.12, yF + 0.02, top - 0.6, top - 0.35)
    if S.get('pilasters'):
        for xs in (x0 + 0.02, x1 - 0.22):
            mb.box('stucco', xs, xs + 0.2, yF - 0.08, yF, g_h, top - 0.35)
    if S.get('clad'):           # ốp đá / gạch men / lam gỗ một mảng mặt tiền
        c0, c1, mat = S['clad']
        mb.box(mat, x0 + 0.02, x0 + (x1 - x0) * 0.28, yF - 0.06, yF, zf[c0], zf[c1] if c1 <= nf else top)
    return mb, dt, dict(W=W, D=D, H=round(top + 3, 1), floors=nf)


# ====================================================================== nhà phố cổ
def old_quarter(S):
    rng = np.random.default_rng(S['seed'])
    mb, dt = MB(), MB()
    W, D = S['W'], S['D']; x0, x1 = -W / 2, W / 2
    wall = S['wall']; t = 0.3
    g_h = 3.5; f_h = 3.3
    nf = S['floors']
    top = g_h + f_h * (nf - 1)
    side = 'plaster_old#c9b48c'
    mb.box(side, x0 - 0.15, x0, 0, D, 0, top + 1.2); mb.box(side, x1, x1 + 0.15, 0, D, 0, top + 1.2)
    mb.box(side, x0, x1, D - 0.15, D, 0, top + 1.2)
    # tầng trệt: cửa gỗ ván ô nhiều cánh, một phần mở bán hàng
    o = (x0 + 0.35, x1 - 0.35, 0.0, 2.9)
    wall_with_openings(mb, wall, x0, x1, 0, g_h, 0, t, [o])
    n = max(4, int((o[1] - o[0]) / 0.6))
    openk = set(rng.choice(n, size=max(1, n // 2), replace=False).tolist()) if S.get('open') else set()
    for k in range(n):
        a = o[0] + (o[1] - o[0]) * k / n; b = o[0] + (o[1] - o[0]) * (k + 1) / n
        if k in openk: continue
        mb.box('wood_door', a + 0.01, b - 0.01, 0.15, 0.2, 0, 2.5)
    mb.box('wood_door', o[0], o[1], 0.15, 0.2, 2.5, 2.9)
    mb.box('shop_inside' if S.get('open') else 'interior', o[0], o[1], 3.5, 3.55, 0, 2.9)
    mb.box('concrete', o[0], o[1], 0.2, 3.5, 0, 0.03)
    mb.box('concrete2', x0, x1, -0.3, 0.3, -0.1, 0.18)
    # mái hiên ngói nhỏ trên cửa
    p = [(x0, 0, g_h - 0.25), (x1, 0, g_h - 0.25), (x1, -0.9, g_h - 0.6), (x0, -0.9, g_h - 0.6)]
    mb.face('roof_tile', p, [(0, 0), (W / 1.4, 0), (W / 1.4, 0.7), (0, 0.7)]); mb.face('concrete2', p[::-1], [(0, 0)] * 4)
    for xs in (x0 + 0.1, x1 - 0.1): dt.box('wood_door', xs - 0.04, xs + 0.04, -0.85, 0, g_h - 0.62, g_h - 0.55)
    if S.get('sign'): sign_board(mb, dt, S['sign'], x0 + 0.3, x1 - 0.3, -0.9, g_h - 0.6 - 0.65, g_h - 0.62, 'iron')
    house_plate(dt, S.get('num', 1), x1 - 0.18, -0.005, 2.35)
    # tầng trên: cửa sổ cao chớp gỗ, ban công sắt nhỏ, phào chỉ
    for f in range(1, nf):
        z0 = g_h + f_h * (f - 1); z1 = z0 + f_h
        nwin = 2 if W > 3.8 else 1
        ww = 0.95
        xs = [0.0] if nwin == 1 else [-W / 4, W / 4]
        ops = [(c - ww / 2, c + ww / 2, z0 + 0.25, z0 + 2.65) for c in xs]
        wall_with_openings(mb, wall, x0, x1, z0, z1, 0, t, ops)
        for o_ in ops:
            window(mb, dt, o_[0], o_[1], o_[2], o_[3], 0, 'wood', shutter=S.get('shutter', 'louvre#3f7d5a'), sill=False, transom=True)
            mb.box('stucco', o_[0] - 0.12, o_[1] + 0.12, -0.12, 0.0, o_[3], o_[3] + 0.2)      # mày cửa
            if S.get('balc', True):
                balcony(mb, dt, o_[0] - 0.2, o_[1] + 0.2, 0, z0 + 0.25, 0.45, 'ornate', 'stucco')
        mb.box('stucco', x0 - 0.05, x1 + 0.05, -0.15, 0.0, z0 - 0.15, z0 + 0.05)
        if S.get('plants'): plant(dt, x0 + 0.4, -0.25, z0 + 0.25, 0.8, rng)
        if rng.random() < 0.6: aircon(dt, x1 - 0.55, 0, z0 + 2.75)
    # mặt tiền tường hoa (1920s): thân tường trên mái, gờ chỉ, chữ năm
    if S.get('parapet'):
        mb.box(wall, x0, x1, 0, t, top, top + 1.1)
        mb.box('stucco', x0 - 0.06, x1 + 0.06, -0.12, 0.05, top - 0.05, top + 0.15)
        mb.box('stucco', x0 - 0.06, x1 + 0.06, -0.12, 0.05, top + 1.05, top + 1.2)
        for k in range(4):
            cx = x0 + 0.5 + k * (W - 1.0) / 3
            dt.box('stucco', cx - 0.08, cx + 0.08, -0.08, 0.0, top + 0.25, top + 0.95)
        gable_roof(mb, 'roof_tile', x0, x1, 0.6, min(D, 7.0), top, 1.8, 0.3)
    else:
        gable_roof(mb, 'roof_tile', x0, x1, 0, min(D, 6.5), top, 1.9, 0.7)
    # sân trong (giếng trời) phía sau + mái thứ hai
    mb.box('concrete', x0, x1, 7.5, D, top - 3.3, top - 3.15)
    gable_roof(mb, 'roof_tile', x0, x1, 10.0, D, top - 0.2, 1.6, 0.3)
    return mb, dt, dict(W=W, D=D, H=round(top + 2.5, 1), floors=nf)


# ====================================================================== nhà tập thể cũ (5 tầng, 6 căn mỗi tầng)
def tap_the(S):
    rng = np.random.default_rng(S['seed'])
    mb, dt = MB(), MB()
    units = S['units']; uw = 6.0; W = units * uw + 2 * 3.0; D = 10.0
    x0, x1 = -W / 2, W / 2
    nf = S['floors']; f_h = 3.0; g = 0.6        # nền cao 0,6 m
    top = g + nf * f_h
    wall = 'plaster_old#d9c79a'
    # thân nhà
    mb.box(wall, x0, x1, 0.25, D, 0, top + 0.2, skip='-y')
    mb.box('concrete', x0 - 0.2, x1 + 0.2, -0.2, D + 0.2, top + 0.2, top + 0.4)
    # hai lồng cầu thang gạch thông gió
    stairs = [x0 + 1.5, x1 - 1.5]
    for sx in stairs:
        mb.box(wall, sx - 1.5, sx - 1.3, -0.5, 0.25, 0, top + 0.2); mb.box(wall, sx + 1.3, sx + 1.5, -0.5, 0.25, 0, top + 0.2)
        for f in range(nf + 1):
            z = g + f * f_h
            mb.box('concrete2', sx - 1.3, sx + 1.3, -0.5, 0.25, z - 0.12, z)
        mb.quad_uv('a_breeze', [(sx - 1.3, -0.5, g + 0.9), (sx + 1.3, -0.5, g + 0.9), (sx + 1.3, -0.5, top), (sx - 1.3, -0.5, top)])
        mb.box('plaster_grey#9a948a', sx - 1.3, sx + 1.3, 0.24, 0.25, 0, top)
        for f in range(nf):   # bản thang chéo sau gạch thông gió
            z = g + f * f_h
            mb.prism('concrete2', [(sx - 1.2, z), (sx + 1.2, z + f_h / 2), (sx + 1.2, z + f_h / 2 - 0.18), (sx - 1.2, z - 0.18)], -0.2, 0.2)
        mb.box('concrete2', sx - 1.3, sx + 1.3, -1.5, -0.5, 0, 0.15 + g * 0.5)      # bậc lên
    # các căn: mỗi tầng mỗi căn một mặt tiền (cửa sổ + cửa ban công), cơi nới khác nhau
    for f in range(nf):
        z0 = g + f * f_h; z1 = z0 + f_h
        for u in range(units):
            ux0 = x0 + 3.0 + u * uw; ux1 = ux0 + uw
            ops = [(ux0 + 0.7, ux0 + 1.9, z0 + 0.9, z0 + 2.3), (ux0 + 3.0, ux0 + 4.0, z0 + 0.1, z0 + 2.3), (ux0 + 4.4, ux0 + 5.4, z0 + 0.9, z0 + 2.3)]
            wall_with_openings(mb, wall, ux0, ux1, z0, z1, 0.0, 0.25, ops)
            frame = 'wood' if rng.random() < 0.5 else 'alu'
            for o_ in ops[::2]: window(mb, dt, *o_, 0.0, frame, shutter='louvre#55705e' if frame == 'wood' and rng.random() < 0.6 else None, grille=rng.random() < 0.5)
            window(mb, dt, *ops[1], 0.0, frame, sill=False, mullion=1)
            mod = rng.random()
            if f == 0 and mod < 0.45:       # tầng 1 thành ki-ốt bán hàng
                mb.box('shutter#9da3a8', ux0 + 0.4, ux1 - 0.4, -2.5, -2.45, 0, 2.6)
                mb.box(wall, ux0 + 0.2, ux0 + 0.4, -2.5, 0, 0, 2.9); mb.box(wall, ux1 - 0.4, ux1 - 0.2, -2.5, 0, 0, 2.9)
                p = [(ux0, 0, 3.0), (ux1, 0, 3.0), (ux1, -2.7, 2.7), (ux0, -2.7, 2.7)]
                mb.quad_uv('tole#8f9aa0', p); mb.quad_uv('tole#8f9aa0', p[::-1])
                continue
            if mod < 0.55:                  # chuồng cọp lồng sắt
                dep = rng.uniform(0.8, 1.4)
                mb.box('concrete2', ux0 + 0.2, ux1 - 0.2, -dep, 0, z0 - 0.1, z0 + 0.02)
                for p in ([(ux0 + 0.2, -dep, z0), (ux1 - 0.2, -dep, z0), (ux1 - 0.2, -dep, z1 - 0.2), (ux0 + 0.2, -dep, z1 - 0.2)],
                          [(ux0 + 0.2, 0, z0), (ux0 + 0.2, -dep, z0), (ux0 + 0.2, -dep, z1 - 0.2), (ux0 + 0.2, 0, z1 - 0.2)],
                          [(ux1 - 0.2, -dep, z0), (ux1 - 0.2, 0, z0), (ux1 - 0.2, 0, z1 - 0.2), (ux1 - 0.2, -dep, z1 - 0.2)]):
                    mb.quad_uv('a_cage', p)
                p = [(ux0 + 0.1, 0, z1 - 0.1), (ux1 - 0.1, 0, z1 - 0.1), (ux1 - 0.1, -dep - 0.15, z1 - 0.3), (ux0 + 0.1, -dep - 0.15, z1 - 0.3)]
                mb.quad_uv('tole#a7aeb3', p); mb.quad_uv('tole#a7aeb3', p[::-1])
                if rng.random() < 0.7: plant(dt, ux0 + 0.6, -dep + 0.3, z0, 0.8, rng)
                if rng.random() < 0.4:      # một phần xây kín bằng tường gạch
                    mb.box('brick_patch', ux0 + 0.2, ux0 + 2.4, -dep, -dep + 0.12, z0, z0 + 1.0)
            elif mod < 0.8:                 # ban công cũ lan can sắt
                balcony(mb, dt, ux0 + 2.6, ux0 + 4.4, 0, z0 + 0.1, 0.8, 'bars')
            if rng.random() < 0.55: clothesline(dt, ux0 + 0.3, ux1 - 0.3, -0.75 if mod < 0.55 else -0.6, z0 + 2.3, rng)
            if rng.random() < 0.55: aircon(dt, ux0 + 0.75 + rng.uniform(0, 4.2), -1.4 if mod < 0.55 else 0.0, z0 + 2.4)
            if f == nf - 1 or rng.random() < 0.12:
                house_plate(dt, 100 * (f + 1) + u + 1, ux0 + 2.4, -0.01, z0 + 2.4)
    # chân nhà, rêu, ống thoát nước, mái tôn cơi nới trên sân thượng, bồn nước
    mb.box('concrete', x0, x1, -0.2, 0.25, 0, g)
    for xs in np.linspace(x0 + 3.2, x1 - 3.2, units + 1):
        dt.cyl('rust', xs, -0.12, 0, top + 0.3, 0.05, 8, caps=False)
    for k in range(units):
        if rng.random() < 0.5:
            cx = x0 + 3.0 + k * uw + 3.0
            water_tank(dt, cx, 5.0, top + 0.4, horizontal=rng.random() < 0.5)
        if rng.random() < 0.35:
            cx = x0 + 3.0 + k * uw
            p = [(cx + 0.5, 1.0, top + 2.6), (cx + 5.5, 1.0, top + 2.6), (cx + 5.5, 6.0, top + 2.9), (cx + 0.5, 6.0, top + 2.9)]
            mb.quad_uv('tole#c25b3c', p); mb.quad_uv('tole#c25b3c', p[::-1])
            for xs in (cx + 0.5, cx + 5.5):
                for ys in (1.0, 6.0): dt.box('iron', xs - 0.03, xs + 0.03, ys - 0.03, ys + 0.03, top + 0.4, top + 2.7)
    # hành lang phía sau (lan can + sàn)
    for f in range(1, nf):
        z0 = g + f * f_h
        mb.box('concrete2', x0 + 3, x1 - 3, D, D + 1.4, z0 - 0.12, z0)
        railing(mb, dt, 'bars', x0 + 3, x1 - 3, D + 1.36, z0, 1.0)
    return mb, dt, dict(W=W, D=D + 1.4, H=round(top + 3, 1), floors=nf)


# ====================================================================== biệt thự Pháp
def facade_side(L, wall, levels, fh, centers, win_w, win_h, sill_h, kind='wood', shutter=None, trim=None,
                keystone=False, bands=None, t=0.3, mullion=2, grille=False, transom=True):
    """một mặt tường đứng tự do (dài L, mặt ngoài quay -Y tại y=0) với cửa sổ ở các tâm 'centers' mỗi tầng;
    trả về (mb, dt) để xoay vào đúng mặt nhà bằng merge_rot"""
    mb, dt = MB(), MB()
    for z0 in levels:
        z1 = z0 + fh
        ops = [(c - win_w / 2, c + win_w / 2, z0 + sill_h, z0 + sill_h + win_h) for c in centers]
        wall_with_openings(mb, wall, -L / 2, L / 2, z0, z1, 0, t, ops)
        for o in ops:
            window(mb, dt, *o, 0, kind, shutter=shutter, sill=True, transom=transom, mullion=mullion, grille=grille)
            if trim:     # khung chỉ đắp quanh cửa sổ + mày cửa
                mb.box(trim, o[0] - 0.14, o[0], -0.06, 0, o[2], o[3] + 0.04, skip='+y')
                mb.box(trim, o[1], o[1] + 0.14, -0.06, 0, o[2], o[3] + 0.04, skip='+y')
                mb.box(trim, o[0] - 0.2, o[1] + 0.2, -0.1, 0, o[3] + 0.04, o[3] + 0.24, skip='+y')
                if keystone: dt.box(trim, (o[0] + o[1]) / 2 - 0.1, (o[0] + o[1]) / 2 + 0.1, -0.14, 0, o[3] - 0.02, o[3] + 0.34, skip='+y')
        if bands:
            mb.box(bands, -L / 2 - 0.04, L / 2 + 0.04, -0.12, 0, z0 - 0.06, z0 + 0.12, skip='+y')
    return mb, dt


def body_sides(mb, dt, hw, ys, hd, side_fn):
    """dựng 4 mặt quanh thân nhà x∈[-hw,hw], y∈[ys,ys+hd]: side_fn(L, which) → (mb, dt); which: front/right/back/left"""
    for which, ang, tx, ty, L in (('front', 0, 0, ys, 2 * hw), ('right', math.pi / 2, hw, ys + hd / 2, hd - 0.6),
                                  ('back', math.pi, 0, ys + hd, 2 * hw), ('left', -math.pi / 2, -hw, ys + hd / 2, hd - 0.6)):
        r = side_fn(L, which)
        if r is None: continue
        a, b = r
        merge_rot(mb, a, ang, tx, ty); merge_rot(dt, b, ang, tx, ty)


def fence(mb, dt, W, D, style, gate_w=3.4, rng=None):
    """hàng rào biệt thự: trụ xây có mũ, tường thấp, hoa sắt / song sắt; cổng sắt giữa; hai bên + tường sau"""
    hx = W / 2
    post = 'stucco#efe6d2'
    low = 0.6 if style == 'ornate' else 0.9
    xs = [-hx, -gate_w / 2 - 0.25, gate_w / 2 + 0.25, hx]
    # mặt trước
    for a, b in ((-hx, -gate_w / 2 - 0.25), (gate_w / 2 + 0.25, hx)):
        mb.box(post, a, b, 0, 0.25, 0, low)
        mb.box('concrete2', a, b, -0.03, 0.28, low, low + 0.06)
        tex = 'a_iron_ornate' if style == 'ornate' else 'a_iron_bars'
        mb.quad_uv(tex, [(a, 0.12, low + 0.06), (b, 0.12, low + 0.06), (b, 0.12, 1.85), (a, 0.12, 1.85)])
        mb.box('iron', a, b, 0.09, 0.15, 1.82, 1.87)
        n = max(1, int((b - a) / 2.6))
        for k in range(1, n):
            xm = a + (b - a) * k / n
            mb.box(post, xm - 0.18, xm + 0.18, -0.05, 0.3, 0, 2.0)
    for x in xs:
        w = 0.25 if abs(x) == hx else 0.3
        mb.box(post, x - w, x + w, -0.08, 0.34, 0, 2.15)
        mb.box('concrete2', x - w - 0.05, x + w + 0.05, -0.13, 0.39, 2.15, 2.27)
        if abs(x) != hx: dt.cyl('stucco#efe6d2', x, 0.13, 2.27, 2.5, 0.18, 8, r1=0.05)      # đầu trụ
    # cổng: hai cánh sắt khép
    gt = 'a_iron_ornate' if style == 'ornate' else 'a_gate'
    for a, b in ((-gate_w / 2, 0), (0, gate_w / 2)):
        mb.quad_uv(gt, [(a + 0.02, 0.1, 0.05), (b - 0.02, 0.1, 0.05), (b - 0.02, 0.1, 2.0), (a + 0.02, 0.1, 2.0)])
        mb.box('iron', a + 0.02, b - 0.02, 0.07, 0.13, 1.97, 2.03); mb.box('iron', a + 0.02, b - 0.02, 0.07, 0.13, 0.05, 0.1)
    # hai bên + sau
    for x in (-hx, hx):
        mb.box(post, x - 0.12, x + 0.12, 0.3, D, 0, low)
        mb.quad_uv('a_iron_bars', [(x, 0.3, low), (x, D, low), (x, D, 1.8), (x, 0.3, 1.8)])
    mb.box('plaster_old#d8d0bc', -hx, hx, D - 0.2, D, 0, 2.2)


def garden(mb, dt, W, D, path_to, path_w, rng, ys, hw, hd):
    """bãi cỏ, lối đi lát, cây bụi, chậu cây quanh nhà"""
    hx = W / 2
    mb.quad_uv('grass', [(-hx + 0.25, 0.3, 0.035), (hx - 0.25, 0.3, 0.035), (hx - 0.25, D - 0.2, 0.035), (-hx + 0.25, D - 0.2, 0.035)])
    mb.box('concrete2', -path_w / 2, path_w / 2, 0.25, path_to, 0, 0.07)
    mb.box('concrete2', -hx + 0.3, -hw - 0.1, ys + hd - 2.5, ys + hd - 0.5, 0, 0.06)       # sân lát bên hông (chỗ để xe)
    for k in range(int(rng.integers(5, 9))):
        x = rng.uniform(-hx + 0.8, hx - 0.8); y = rng.uniform(0.9, ys - 1.0)
        if abs(x) < path_w / 2 + 0.6: continue
        plant(dt, x, y, 0.04, rng.uniform(1.0, 1.6), rng)
    for x in (-path_w / 2 - 0.4, path_w / 2 + 0.4):
        plant(dt, x, path_to - 0.4, 0.07, 0.9, rng)


def villa_classic(S):
    """biệt thự Pháp thời thuộc địa: đối xứng, khối giữa nhô ra có cửa vòm + ban công con tiện + trán tường tam giác,
    cửa sổ cao chớp lá sách, chỉ đắp, đá chân tường, mái ngói dốc 4 mái có cửa sổ mái và ống khói"""
    rng = np.random.default_rng(S['seed'])
    mb, dt = MB(), MB()
    W, D = S['W'], S['D']
    hw, hd, ys = S['hw'], S['hd'], S['ys']
    wall = S['wall']; trim = 'stucco#f4efe4'; shut = S.get('shutter', 'louvre#3d7a56')
    g0, fh, nf = 0.9, 3.9, S.get('floors', 2)
    levels = [g0 + fh * k for k in range(nf)]
    top = g0 + fh * nf
    aw, ad = 4.4, 1.4
    # chân tường đá (nền tôn cao)
    mb.box('granite#a8a399', -hw - 0.08, hw + 0.08, ys - 0.08, ys + hd + 0.08, 0, g0)
    mb.box('granite#a8a399', -aw / 2 - 0.1, aw / 2 + 0.1, ys - ad - 0.1, ys, 0, g0)
    for k in range(4):     # bậc tam cấp
        mb.box('granite#b8b3a9', -1.3 - k * 0.1, 1.3 + k * 0.1, ys - ad - 0.4 - k * 0.32, ys - ad, 0, g0 - k * 0.22)
    side_c = S.get('front_c', [-4.6, -3.0, 3.0, 4.6])
    def side(L, which):
        if which == 'front': cs = side_c
        elif which == 'back': cs = [-4.4, -1.6, 1.6, 4.4]
        else: cs = [-L / 3.2, 0, L / 3.2]
        return facade_side(L, wall, levels, fh, cs, 1.1, 2.5, 0.5, 'wood', shut, trim, keystone=True, bands=trim)
    body_sides(mb, dt, hw, ys, hd, side)
    # khối giữa nhô ra (avant-corps)
    yf = ys - ad
    zs = g0 + 2.3
    wall_with_openings(mb, wall, -aw / 2, aw / 2, g0, top, yf, 0.3,
                       [(-0.85, 0.85, g0, zs + 0.85 + 0.25), (-0.75, 0.75, levels[-1] + 0.15, levels[-1] + 2.75)])
    arch_window(mb, dt, wall, -0.85, 0.85, g0, zs, yf, 0.3)
    window(mb, dt, -0.75, 0.75, levels[-1] + 0.15, levels[-1] + 2.75, yf, 'wood', shutter=shut, sill=False, transom=True)
    balcony(mb, dt, -1.5, 1.5, yf, levels[-1] + 0.1, 0.75, 'baluster', 'stucco')
    for x in (-aw / 2, aw / 2 - 0.3):
        mb.box(wall, x, x + 0.3, yf, ys, g0, top)                       # hai má khối giữa
        mb.box(trim, x - 0.04, x + 0.34, yf - 0.1, yf, g0, top)         # trụ áp
    for z in levels[1:]: mb.box(trim, -aw / 2 - 0.05, aw / 2 + 0.05, yf - 0.14, yf, z - 0.06, z + 0.12)
    mb.box(trim, -aw / 2 - 0.15, aw / 2 + 0.15, yf - 0.25, ys + 0.1, top - 0.1, top + 0.25)      # phào đỉnh
    mb.prism(trim, [(-aw / 2 - 0.15, top + 0.25), (aw / 2 + 0.15, top + 0.25), (0, top + 1.55)], yf - 0.2, ys + 0.6)   # trán tường
    mb.prism(wall, [(-aw / 2 + 0.25, top + 0.4), (aw / 2 - 0.25, top + 0.4), (0, top + 1.3)], yf - 0.26, yf - 0.2)
    dt.cyl('glass', 0, top + 0.78, yf - 0.3, yf - 0.24, 0.28, 12, axis='y')                       # ô tròn trên trán tường
    # phào chính quanh thân
    mb.box(trim, -hw - 0.18, hw + 0.18, ys - 0.18, ys + hd + 0.18, top - 0.05, top + 0.22)
    # mái ngói đỏ 4 dốc + cửa sổ mái + ống khói
    rise = S.get('rise', 3.4)
    hip_roof(mb, S.get('roof', 'roof_red#c4876d'), -hw, hw, ys, ys + hd, top + 0.22, rise, 0.65)
    Y0 = ys - 0.65; run = hw + 0.65
    for c in (-3.4, 3.4):
        yd = ys + 0.5; zb = top + 0.22 + rise * (yd - Y0) / run - 0.1
        wall_with_openings(mb, wall, c - 0.7, c + 0.7, zb - 0.6, zb + 1.5, yd, 0.15, [(c - 0.42, c + 0.42, zb + 0.05, zb + 1.2)])
        window(mb, dt, c - 0.42, c + 0.42, zb + 0.05, zb + 1.2, yd, 'wood', sill=False, mullion=2)
        for x in (c - 0.7, c + 0.55): mb.box(wall, x, x + 0.15, yd, yd + 2.0, zb - 0.6, zb + 1.5)
        hip_roof(mb, S.get('roof', 'roof_red#c4876d'), c - 0.7, c + 0.7, yd, yd + 2.0, zb + 1.5, 0.55, 0.15)
    for x in (-hw + 1.4, hw - 1.4):
        mb.box('brick', x - 0.35, x + 0.35, ys + hd * 0.55, ys + hd * 0.55 + 0.7, top, top + rise + 0.9)
        mb.box('concrete2', x - 0.45, x + 0.45, ys + hd * 0.55 - 0.1, ys + hd * 0.55 + 0.8, top + rise + 0.9, top + rise + 1.0)
    # hàng rào, vườn
    fence(mb, dt, W, D, 'ornate', rng=rng)
    garden(mb, dt, W, D, yf - 1.6, 1.6, rng, ys, hw, hd)
    house_plate(dt, S['num'], 2.05, -0.09, 1.6)
    # giàn hoa giấy trên cổng
    dt.quad_uv('a_leaves', [(-2.2, 0.0, 2.3), (2.2, 0.0, 2.3), (2.2, 1.2, 2.5), (-2.2, 1.2, 2.5)])
    dt.quad_uv('a_leaves', [(-2.2, -0.05, 1.5), (-1.4, -0.05, 1.5), (-1.4, -0.05, 2.35), (-2.2, -0.05, 2.35)], 'fit')
    for x in (-hw - 0.05, hw + 0.05): dt.cyl('rust', x, ys + 0.2, 0.9, top, 0.05, 6, caps=False)   # ống thoát nước mưa
    if S.get('ac'):
        aircon(dt, hw - 1.0, ys + hd, levels[-1] + 0.4); 
    return mb, dt, dict(W=W, D=D, H=round(top + rise + 1, 1), floors=nf, body=[-hw - 0.1, hw + 0.1, ys - ad - 0.1, ys + hd + 0.1],
                        fence=[[-W / 2, 0.1, -1.7, 0.1], [1.7, 0.1, W / 2, 0.1], [-W / 2, 0.1, -W / 2, D], [W / 2, 0.1, W / 2, D], [-W / 2, D, W / 2, D]],
                        roofY=top + 0.2)


def villa_deco(S):
    """biệt thự Art Deco thập niên 1930: khối hộp mái bằng, góc tròn có dải kính ngang, gờ chỉ ngang,
    tháp cầu thang bậc cấp có cửa tròn, mái đua mỏng trên cột tròn ở lối vào"""
    rng = np.random.default_rng(S['seed'])
    mb, dt = MB(), MB()
    W, D = S['W'], S['D']
    hw, hd, ys = S['hw'], S['hd'], S['ys']
    wall = S['wall']; band = S.get('band', 'stucco#9aa7ad')
    g0, fh, nf = 0.6, 3.6, 2
    levels = [g0 + fh * k for k in range(nf)]
    top = g0 + fh * nf
    R = 1.9; cxr, cyr = hw - R, ys + R          # góc tròn phía trước bên phải
    mb.box('granite#8f8b84', -hw - 0.06, hw + 0.06, ys - 0.06, ys + hd + 0.06, 0, g0, skip='+z')
    def side(L, which):
        if which == 'front':
            a, b = facade_side(2 * hw, wall, levels, fh, [-3.6], 2.2, 1.4, 0.9, 'dark', None, None, bands=band, mullion=3, transom=False)
            return a, b
        if which == 'right':
            return facade_side(L, wall, levels, fh, [-1.0, 2.6], 2.0, 1.4, 0.9, 'dark', None, None, bands=band, mullion=3, transom=False)
        if which == 'back':
            return facade_side(L, wall, levels, fh, [-3.0, 0.4, 3.4], 1.4, 1.4, 0.9, 'dark', None, None, bands=band, mullion=2, transom=False)
        return facade_side(L, wall, levels, fh, [-2.2, 2.0], 1.6, 1.4, 0.9, 'dark', None, None, bands=band, mullion=2, transom=False)
    # mặt tiền dựng riêng phần trái (góc phải là khối tròn)
    fa, fb = MB(), MB()
    Lf = 2 * hw - R
    xo = -hw + Lf / 2
    for z0 in levels:
        ops = [(-3.6 - 1.1 - xo, -3.6 + 1.1 - xo, z0 + 0.9, z0 + 2.3)]
        if z0 == levels[0]: ops.append((-0.75 - xo, 0.75 - xo, z0, z0 + 2.5))       # cửa chính
        else: ops.append((-0.6 - xo, 0.6 - xo, z0 + 0.3, z0 + 3.2))                  # cửa sổ cầu thang cao
        wall_with_openings(fa, wall, -Lf / 2, Lf / 2, z0, z0 + fh, 0, 0.3, ops)
        window(fa, fb, *ops[0], 0, 'dark', sill=True, mullion=3)
        window(fa, fb, *ops[1], 0, 'dark', sill=False, mullion=1 if z0 == levels[0] else 3, transom=z0 == levels[0])
        for zz in (z0 + 0.85, z0 + 2.4): fa.box(band, -Lf / 2 - 0.04, Lf / 2, -0.1, 0, zz - 0.07, zz + 0.07, skip='+y')
    merge_rot(mb, fa, 0, xo, ys); merge_rot(dt, fb, 0, xo, ys)
    def side2(L, which):
        if which == 'front': return None
        if which == 'right':     # mặt phải ngắn đi phần góc tròn
            a, b = facade_side(hd - R - 0.3, wall, levels, fh, [0.6], 1.8, 1.4, 0.9, 'dark', None, None, bands=band, mullion=3, transom=False)
            c = MB(); d = MB(); merge_rot(c, a, 0, (R - 0.3) / 2, 0); merge_rot(d, b, 0, (R - 0.3) / 2, 0)
            return c, d
        return side(L, which)
    body_sides(mb, dt, hw, ys, hd, side2)
    # góc tròn: tường đặc + dải kính ngang mỗi tầng + gờ vòng
    for z0 in levels:
        mb.cyl(wall, cxr, cyr, z0, z0 + 0.9, R, 20, caps=False)
        mb.cyl('glass_blue', cxr, cyr, z0 + 0.9, z0 + 2.3, R - 0.1, 20, caps=False)
        for k in range(10):
            a = 2 * math.pi * k / 20 - math.pi / 2
            dt.box('alu_dark', cxr + math.cos(a) * (R - 0.08) - 0.03, cxr + math.cos(a) * (R - 0.08) + 0.03,
                   cyr + math.sin(a) * (R - 0.08) - 0.03, cyr + math.sin(a) * (R - 0.08) + 0.03, z0 + 0.9, z0 + 2.3)
        mb.cyl(wall, cxr, cyr, z0 + 2.3, z0 + fh, R, 20, caps=False)
        for zz in (z0 + 0.85, z0 + 2.4): mb.cyl(band, cxr, cyr, zz - 0.07, zz + 0.07, R + 0.08, 20)
    mb.cyl(wall, cxr, cyr, top, top + 0.9, R, 20, caps=False)
    mb.cyl('concrete2', cxr, cyr, top + 0.9, top + 1.0, R + 0.12, 20)
    # mái bằng + tường chắn mái có gờ
    mb.box('concrete', -hw, hw, ys, ys + hd, top - 0.1, top + 0.05, skip='-z')
    for (a, b, c, d) in ((-hw, cxr, ys, ys + 0.25), (hw - 0.25, hw, cyr, ys + hd), (-hw, hw, ys + hd - 0.25, ys + hd), (-hw, -hw + 0.25, ys, ys + hd)):
        mb.box(wall, a, b, c, d, top, top + 0.9)
    mb.box(band, -hw - 0.06, cxr, ys - 0.1, ys + 0.02, top + 0.35, top + 0.5)
    mb.box('concrete2', -hw - 0.1, cxr, ys - 0.12, ys + 0.3, top + 0.9, top + 1.0)
    # tháp cầu thang bậc cấp trên lối vào, ô cửa tròn, ba gân đứng
    mb.box(wall, -1.6, 1.6, ys, ys + 2.8, top, top + 2.6)
    mb.box(wall, -1.1, 1.1, ys, ys + 2.4, top + 2.6, top + 3.4)
    mb.box('concrete2', -1.7, 1.7, ys - 0.1, ys + 2.9, top + 2.6, top + 2.7)
    mb.box('concrete2', -1.2, 1.2, ys - 0.1, ys + 2.5, top + 3.4, top + 3.5)
    mb.cyl(band, 0, top + 1.5, ys - 0.06, ys + 0.02, 0.62, 16, axis='y')
    mb.cyl('glass', 0, top + 1.5, ys - 0.08, ys - 0.06, 0.48, 16, axis='y')
    for x in (-1.25, 1.25):
        dt.box(band, x - 0.08, x + 0.08, ys - 0.14, ys, top - 2.8, top + 2.5)
    # mái đua mỏng trên hai cột tròn
    mb.box('concrete2', -1.9, 1.9, ys - 1.8, ys, g0 + 2.75, g0 + 2.9)
    mb.box(band, -1.9, 1.9, ys - 1.86, ys - 1.8, g0 + 2.7, g0 + 2.95)
    for x in (-1.65, 1.65): mb.cyl('stucco#f2ede2', x, ys - 1.6, g0, g0 + 2.75, 0.13, 10)
    for k in range(3): mb.box('granite#b8b3a9', -1.5 - k * 0.1, 1.5 + k * 0.1, ys - 1.8 - k * 0.3, ys, 0, g0 - k * 0.2)
    # hàng rào tường đặc + song sắt, cổng trượt, vườn
    fence(mb, dt, W, D, 'bars', gate_w=3.6, rng=rng)
    garden(mb, dt, W, D, ys - 1.8, 2.2, rng, ys, hw, hd)
    house_plate(dt, S['num'], 2.15, -0.09, 1.6)
    aircon(dt, -hw + 1.2, ys + hd, levels[0] + 2.6); aircon(dt, 1.5, ys + hd, levels[1] + 2.6)
    for x in (-hw - 0.05,): dt.cyl('alu', x, ys + 0.3, g0, top + 0.9, 0.05, 6, caps=False)
    return mb, dt, dict(W=W, D=D, H=round(top + 4.5, 1), floors=nf, body=[-hw - 0.1, hw + 0.1, ys - 0.1, ys + hd + 0.1],
                        fence=[[-W / 2, 0.1, -1.8, 0.1], [1.8, 0.1, W / 2, 0.1], [-W / 2, 0.1, -W / 2, D], [W / 2, 0.1, W / 2, D], [-W / 2, D, W / 2, D]],
                        roofY=top + 0.05)


# ====================================================================== chung cư
def apartment(S):
    """chung cư: 'tower' = cao tầng hiện đại (khối đế thương mại kính, tháp có lô gia kính, lam đứng, khung vương miện);
    'mini' = chung cư mini Hà Nội (tầng trệt để xe có cột, ban công inox phơi đồ, cục nóng, bồn nước, mái tôn)"""
    rng = np.random.default_rng(S['seed'])
    mb, dt = MB(), MB()
    W, D = S['W'], S['D']; hw = W / 2
    style = S['style']; wall = S['wall']
    if style == 'tower':
        pod_h, pod_n = 4.5, 2
        zt = pod_h * pod_n
        fh, nf = 3.2, S['floors']
        top = zt + fh * nf
        inset = 1.0
        tw = hw - 1.0                     # tháp hẹp hơn khối đế 1 m mỗi bên
        # ---- khối đế: mặt kính chia khoang + cột ốp đá
        def podium(L, which):
            a, b = MB(), MB()
            nb = max(1, int(L / 6))
            ops = []
            for k in range(nb):
                x0 = -L / 2 + L * k / nb + 0.45; x1 = -L / 2 + L * (k + 1) / nb - 0.45
                for z0 in (0.0, pod_h):
                    if which in ('front', 'right') or (k % 2 == 0):
                        ops.append((x0, x1, z0 + (0.0 if z0 == 0 and which == 'front' else 0.4), z0 + pod_h - 0.5))
            wall_with_openings(a, 'granite#6f6c68', -L / 2, L / 2, 0, zt, 0, 0.4, ops)
            for o in ops: window(a, b, *o, 0, 'dark', sill=False, mullion=max(2, int((o[1] - o[0]) / 1.3)), transom=o[2] == 0)
            a.box('alu_dark', -L / 2 - 0.05, L / 2 + 0.05, -0.15, 0.0, zt - 0.5, zt, skip='+y')
            return a, b
        body_sides(mb, dt, hw, 0, D, podium)
        mb.box('concrete', -hw, hw, 0, D, zt - 0.1, zt + 0.05, skip='-z')
        mb.box('alu_dark', -4, 4, -2.6, 0, 3.7, 3.9)                                           # mái đón sảnh
        for x in (-3.8, 3.8): dt.cyl('alu_dark', x, -2.4, 0, 3.7, 0.1, 8, caps=False)
        sign_board(mb, dt, S['sign'], -4.4, 4.4, 0.6, zt + 0.15, zt + 2.35)
        mb.box('alu_dark', -4.0, -3.9, 0.45, 0.6, zt, zt + 0.15); mb.box('alu_dark', 3.9, 4.0, 0.45, 0.6, zt, zt + 0.15)
        if S.get('shop_sign'): sign_board(mb, dt, S['shop_sign'], -12.5, -6.5, -0.02, 2.95, 4.0)
        # ---- tháp: mỗi căn 6 m: lô gia kính (sâu 1,4 m, lan can kính) + cửa sổ phòng ngủ
        unit = 6.0
        def tower(L, which):
            a, b = MB(), MB()
            nu = max(1, round(L / unit))
            levels = [zt + fh * k for k in range(nf)]
            ops = []
            for z0 in levels:
                for k in range(nu):
                    u0 = -L / 2 + L * k / nu
                    uw = L / nu
                    if which in ('front', 'back'):
                        ops.append((u0 + 0.35, u0 + uw * 0.62, z0 + 0.05, z0 + fh - 0.4))           # lô gia
                        ops.append((u0 + uw * 0.7, u0 + uw - 0.45, z0 + 0.9, z0 + fh - 0.55))       # phòng ngủ
                    else:
                        ops.append((u0 + 0.6, u0 + uw - 0.6, z0 + 0.9, z0 + fh - 0.55))
            wall_with_openings(a, wall, -L / 2, L / 2, zt, top, 0, inset if which in ('front', 'back') else 0.3, ops)
            for o in ops:
                if o[2] - zt - round((o[2] - zt) / fh) * fh < 0.1 and which in ('front', 'back'):     # lô gia
                    window(a, b, o[0], o[1], o[2], o[3], inset - 0.12, 'dark', sill=False, mullion=3)
                    railing(a, b, 'glass', o[0] + 0.02, o[1] - 0.02, 0.06, o[2])
                    if rng.random() < 0.55: aircon(b, o[1] - 0.5, inset - 0.02, o[2])
                    if rng.random() < 0.3: plant(b, o[0] + 0.35, inset - 0.4, o[2], 0.9, rng)
                else:
                    window(a, b, *o, 0, 'alu', sill=True, mullion=2)
            # lam đứng giữa các căn
            for k in range(nu + 1):
                x = -L / 2 + L * k / nu
                x = min(max(x, -L / 2 + 0.15), L / 2 - 0.15)
                a.box('alu#f4f4f2', x - 0.15, x + 0.15, -0.55, 0.0, zt, top + 1.2, skip='+y')
            return a, b
        def tower_sides(L, which):
            return tower(L, which)
        tD = D - 2.0
        body_sides(mb, dt, tw, 1.0, tD, tower_sides)
        # dải ốp tối màu ở hai góc tháp
        for x in (-tw, tw - 1.2):
            mb.box('stucco#55595e', x, x + 1.2, 0.94, 1.0, zt, top + 1.2, skip='+y')
        # mái: tường chắn, phòng kỹ thuật thang máy, bồn nước, khung vương miện
        mb.box('concrete', -tw, tw, 1.0, 1.0 + tD, top - 0.1, top + 0.05, skip='-z')
        for (a, b, c, d) in ((-tw, tw, 1.0, 1.3), (-tw, tw, 1.0 + tD - 0.3, 1.0 + tD), (-tw, -tw + 0.3, 1.0, 1.0 + tD), (tw - 0.3, tw, 1.0, 1.0 + tD)):
            mb.box(wall, a, b, c, d, top, top + 1.2)
        mb.box(wall, -3.5, 3.5, 5, 11, top, top + 4.0)
        mb.box('concrete', -3.7, 3.7, 4.8, 11.2, top + 4.0, top + 4.2)
        for x in (-6.5, 6.5): water_tank(dt, x, 9.0, top + 0.05, horizontal=False)
        for x in np.linspace(-tw + 0.2, tw - 0.2, 7):
            mb.box('alu#f4f4f2', x - 0.12, x + 0.12, 0.7, 1.0, top + 1.2, top + 5.2)
        mb.box('alu#f4f4f2', -tw, tw, 0.6, 1.0, top + 5.0, top + 5.4)
        return mb, dt, dict(W=W, D=D, H=round(top + 5.4, 1), floors=nf + pod_n, body=[-hw - 0.05, hw + 0.05, 0, D], roofY=zt + 0.05)
    # ---- chung cư mini
    g_h, fh, nf = 3.4, 3.1, S['floors']
    top = g_h + fh * nf
    # tầng trệt: cột + trần, cửa xếp, chỗ để xe; tường sau và hai bên đặc
    for x in (-hw, -0.15, hw - 0.3):
        mb.box('ceramic#d9d4ca', x, x + 0.3, 0, 0.3, 0, g_h)
    mb.box('ceramic#d9d4ca', -hw, hw, 0.0, 0.3, g_h - 0.55, g_h)
    mb.quad_uv('a_gate', [(-hw + 0.3, 0.15, 0), (-0.15, 0.15, 0), (-0.15, 0.15, g_h - 0.55), (-hw + 0.3, 0.15, g_h - 0.55)])
    mb.box('shutter#a7acb0', 0.15, hw - 0.3, 0.1, 0.14, g_h - 1.1, g_h - 0.55)            # cửa cuốn kéo lên gần hết
    mb.box('concrete2', -hw, hw, 0.3, D, 0, 0.06)
    mb.box('plaster_grey#cfcac1', -hw, -hw + 0.2, 0.3, D, 0, g_h); mb.box('plaster_grey#cfcac1', hw - 0.2, hw, 0.3, D, 0, g_h)
    mb.box('plaster_grey#cfcac1', -hw, hw, D - 0.2, D, 0, g_h)
    mb.box('paint_white', -hw, hw, 0.3, D, g_h - 0.3, g_h - 0.25)
    mb.box('light', -1, 1, 4, 4.3, g_h - 0.32, g_h - 0.3)
    mb.box('wood_door', -hw + 1.0, -hw + 2.2, D - 3.5, D - 3.45, 0, 2.2)                       # cửa cầu thang
    sign_board(mb, dt, S['sign'], -hw + 0.4, hw - 0.4, -0.02, g_h - 0.5 - 1.1, g_h - 0.55 - 0.02)
    house_plate(dt, S['num'], hw - 0.15, -0.01, 2.1)
    levels = [g_h + fh * k for k in range(nf)]
    unit = W / 2
    def mini(L, which):
        a, b = MB(), MB()
        ops = []
        if which == 'front':
            for z0 in levels:
                for k in range(2):
                    u0 = -L / 2 + unit * k
                    ops.append((u0 + 0.5, u0 + 2.5, z0 + 0.05, z0 + 2.4))      # cửa ra ban công
                    ops.append((u0 + 3.0, u0 + unit - 0.45, z0 + 0.95, z0 + 2.25))
        else:
            n = max(1, int(L / 3.4))
            for z0 in levels:
                for k in range(n): c = -L / 2 + L * (k + 0.5) / n; ops.append((c - 0.6, c + 0.6, z0 + 1.0, z0 + 2.2))
        wall_with_openings(a, wall, -L / 2, L / 2, g_h, top, 0, 0.22, ops)
        for o in ops:
            door = o[2] - g_h - round((o[2] - g_h) / fh) * fh < 0.1
            window(a, b, *o, 0, 'alu', sill=not door, mullion=2, grille=(not door) and rng.random() < 0.5)
            if door:
                balcony(a, b, o[0] - 0.3, o[1] + 0.3, 0, o[2], 0.85, 'inox')
                if rng.random() < 0.65: clothesline(b, o[0] - 0.2, o[1] + 0.2, -0.55, o[2] + 2.1, rng)
                if rng.random() < 0.5: plant(b, o[1] + 0.05, -0.5, o[2], 0.8, rng)
            elif rng.random() < 0.5: aircon(b, o[1] + 0.5, 0, o[2] + 1.2)
        for z0 in levels: a.box('stucco#e9e4d8', -L / 2 - 0.03, L / 2 + 0.03, -0.1, 0, z0 - 0.08, z0 + 0.08, skip='+y')
        if which == 'front':   # dải ốp gạch men đứng giữa mặt tiền
            a.box('ceramic#c96f4a', -0.3, 0.3, -0.06, 0, g_h, top + 0.6, skip='+y')
        return a, b
    body_sides(mb, dt, hw, 0, D, mini)
    mb.box('concrete', -hw, hw, 0, D, top - 0.1, top + 0.05, skip='-z')
    mb.box(wall, -hw, hw, 0, 0.2, top, top + 0.6)
    railing(mb, dt, 'bars', -hw + 0.1, hw - 0.1, 0.1, top + 0.6, 0.55)
    for x in (-hw, hw - 0.2): mb.box(wall, x, x + 0.2, 0, D, top, top + 0.6)
    mb.box(wall, -hw, hw, D - 4.0, D, top, top + 2.8)
    mb.box('concrete', -hw - 0.2, hw + 0.2, D - 4.3, D, top + 2.8, top + 2.95)
    water_tank(dt, -2.0, D - 2, top + 2.95, horizontal=True); water_tank(dt, 2.2, D - 2, top + 2.95, horizontal=False)
    solar_heater(dt, -2.5, D - 6, top + 0.05); solar_heater(dt, 1.5, D - 6.5, top + 0.05)
    p = [(-hw - 0.1, 0.4, top + 2.4), (hw + 0.1, 0.4, top + 2.4), (hw + 0.1, D - 4.2, top + 2.8), (-hw - 0.1, D - 4.2, top + 2.8)]
    mb.quad_uv('tole#3a6ea5', p); mb.quad_uv('tole#3a6ea5', p[::-1])
    for x in (-hw + 0.1, hw - 0.1):
        for y in (0.5, D - 4.3): dt.box('iron', x - 0.03, x + 0.03, y - 0.03, y + 0.03, top, top + 2.5)
    if S.get('vsign'):
        x = hw + 0.06
        dt.quad_uv(S['vsign'], [(x, 0.4, g_h + 0.4), (x, 1.4, g_h + 0.4), (x, 1.4, g_h + 4.4), (x, 0.4, g_h + 4.4)], 'fit')
    return mb, dt, dict(W=W, D=D, H=round(top + 4, 1), floors=nf + 1, body=[-hw - 0.05, hw + 0.05, 0, D], roofY=top + 0.05)


# ====================================================================== xuất
def export(id_, fn, S, info_extra):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    mb, dt, info = fn(S)
    a = mb.build('main'); b = dt.build('detail')
    for ob in (a, b):
        for p in ob.data.polygons: p.use_smooth = False
    tri = sum(len(p.vertices) - 2 for o in (a, b) for p in o.data.polygons)
    bpy.ops.object.select_all(action='SELECT')
    path = os.path.join(OUT, id_ + '.gltf')
    kw = dict(filepath=path, export_format='GLTF_SEPARATE', export_texture_dir='tex', use_selection=True,
              export_animations=False, export_skins=False, export_morph=False, export_yup=True, export_apply=False,
              export_image_format='AUTO', export_materials='EXPORT', export_normals=True, export_texcoords=True,
              export_extras=False, export_lights=False, export_cameras=False)
    bpy.ops.export_scene.gltf(**kw)
    info.update(info_extra); info['tris'] = tri
    log(id_, info)
    return info


# ====================================================================== danh mục căn
CAT = []
def add(id_, fn, S, **meta): CAT.append((id_, fn, S, meta))


def catalog():
    S = sign_tex
    # ---- 10 nhà ống mặt phố
    add('tube01', tube_house, dict(seed=1, W=4.2, D=16, floors=4, wall='plaster#f1d48a', ground='shop', sign=S(['TẠP HOÁ MINH HƯƠNG', 'Bánh kẹo · Nước giải khát · Đồ dùng gia đình'], (200, 30, 30), (255, 240, 120)),
                                    upper=['balcony', 'balcony', 'windows'], rail='ornate', shutter='louvre#3d7a56', roof='thai', plants=True, num=12, frame='wood'),
        name='Nhà ống 4 tầng, mái Thái, ban công sắt hoa, cửa chớp xanh', zone='nha_ong')
    add('tube02', tube_house, dict(seed=2, W=5.0, D=18, floors=5, wall='stucco#e9e7e2', ground='glass', ground_mat='granite',
                                    sign=S(['NHA KHOA SMILE', 'Răng sứ · Niềng răng · Tẩy trắng'], (245, 245, 245), (20, 90, 170), sub_fg=(60, 60, 60)),
                                    upper=['loggia', 'bay', 'loggia', 'bay'], rail='glass', roof='terrace_garden', clad=(1, 5, 'granite'), num=14, plants=True),
        name='Nhà ống 5 tầng hiện đại: ốp đá granite, lô gia kính, hộp kính nhô, sân thượng giàn hoa giấy', zone='nha_ong')
    add('tube03', tube_house, dict(seed=3, W=3.6, D=12, floors=3, wall='plaster_old#c8d6b0', ground='gate', upper=['windows_grille', 'balcony'],
                                    rail='bars', shutter='louvre#2f6b5a', frame='wood', roof='terrace_shed', shed='9da5a8', num=16, ac=0.9),
        name='Nhà ống 3 tầng thập niên 90: cửa xếp sắt, song sắt cửa sổ, mái tôn sân thượng', zone='nha_ong')
    add('tube04', tube_house, dict(seed=4, W=3.4, D=15, floors=6, proj=1.1, wall='plaster#f3efe6', ground='glass',
                                    sign=S(['ĐIỆN THOẠI - SIM THẺ', 'Sửa chữa · Phụ kiện · Trả góp 0%'], (250, 200, 30), (180, 20, 20), sub_fg=(30, 30, 30)),
                                    upper=['balcony', 'balcony', 'balcony', 'balcony', 'windows'], rail='inox', bal_d=0.6, roof='terrace', num=18, ac=0.8, door_left=True),
        name='Nhà ống 6 tầng hẹp 3,4 m, tầng đua 1,1 m, lan can inox', zone='nha_ong')
    add('tube05', tube_house, dict(seed=5, W=4.8, D=16, floors=4, wall='stucco#f2e3b3', ground='wooddoor', upper=['balcony_arch', 'balcony_arch'],
                                    rail='baluster', shutter='louvre#6e8c4a', roof='mansard', cornice=True, pilasters=True, num=20, plants=True),
        name='Nhà ống tân cổ điển kiểu Pháp: cửa vòm, lan can con tiện, mái mansard, phào chỉ', zone='nha_ong')
    add('tube06', tube_house, dict(seed=6, W=4.0, D=17, floors=7, wall='plaster#dfe9f0', ground='glass', proj=0.8,
                                    vsign=S(['KHÁCH SẠN HOA SEN'], (20, 60, 120), (255, 255, 255), w=256, h=1024),
                                    sign=S(['HOA SEN HOTEL', 'Phòng nghỉ theo giờ · Theo ngày'], (20, 60, 120), (255, 255, 255)),
                                    upper=['balcony'], rail='ornate', bal_d=0.7, roof='terrace', num=22, ac=0.95, frame='alu'),
        name='Khách sạn mini 7 tầng: ban công từng tầng, biển dọc, nhiều cục nóng', zone='nha_ong')
    add('tube07', tube_house, dict(seed=7, W=4.5, D=14, floors=5, wall='brick', side='plaster_grey#cfc8be', ground='shutter', shutter_up=0.15,
                                    upper=['windows', 'balcony_deep', 'windows', 'balcony'], rail='bars', frame='woodbrown', roof='terrace_garden', plants=True, num=24),
        name='Nhà ống 5 tầng ốp gạch thẻ đỏ, cửa sổ gỗ, giàn hoa giấy sân thượng', zone='nha_ong')
    add('tube08', tube_house, dict(seed=8, W=5.2, D=16, floors=3, wall='plaster#f6f1e7', ground='garage', ground_mat='ceramic',
                                    upper=['balcony_deep', 'balcony'], rail='glass', roof='thai', bal_full=True, plants=True, num=26),
        name='Nhà ống 3 tầng có gara cửa cuốn, ốp gạch men, ban công kính, mái Thái', zone='nha_ong')
    add('tube09', tube_house, dict(seed=9, W=4.0, D=13, floors=4, wall='plaster_old#eccb6c', ground='shop', awning='3a7bd5', awning_d=1.6,
                                    sign=S(['CƠM BÌNH DÂN', 'Cơm văn phòng · Phở · Bún'], (250, 250, 240), (200, 20, 20), sub_fg=(20, 20, 20)),
                                    upper=['cage', 'cage', 'windows_grille'], roof='terrace_shed', shed='c86040', num=28, plants=True),
        name='Nhà ống 4 tầng sơn vàng cũ, quán cơm, mái bạt, ban công chuồng cọp', zone='nha_ong')
    add('tube10', tube_house, dict(seed=10, W=5.0, D=18, floors=6, wall='stucco#e6e3dc', ground='glass', ground_mat='granite',
                                    sign=S(['CÀ PHÊ GÓC PHỐ'], (30, 30, 30), (230, 190, 110)),
                                    upper=['loggia', 'loggia', 'loggia', 'loggia', 'loggia'], rail='glass', clad=(1, 6, 'wood_slat'), roof='terrace_garden', plants=True, num=30),
        name='Nhà ống 6 tầng hiện đại: lam gỗ, lô gia kính từng tầng, quán cà phê tầng 1', zone='nha_ong')
    # ---- phố cổ
    add('oldq01', old_quarter, dict(seed=11, W=4.0, D=20, floors=2, wall='plaster_old#e3c473', open=True, num=45, plants=True,
                                     sign=S(['HÀNG BẠC', 'Vàng bạc · Mỹ nghệ'], (110, 20, 20), (240, 200, 90))),
        name='Nhà phố cổ 2 tầng: mái ngói âm dương, cửa gỗ ván ô, mái hiên ngói, tường vàng cũ', zone='pho_co')
    add('oldq02', old_quarter, dict(seed=12, W=4.6, D=22, floors=3, wall='plaster_old#dcc9a4', open=True, parapet=True, num=47,
                                     shutter='louvre#4d6b7a', sign=S(['THUỐC BẮC', 'Gia truyền · Cân thuốc theo đơn'], (20, 20, 20), (230, 190, 80))),
        name='Nhà phố cổ 3 tầng kiểu 1920: tường hoa có gờ chỉ, cửa sổ cao chớp gỗ, mái ngói', zone='pho_co')
    # ---- cửa hàng mặt phố
    add('shop01', tube_house, dict(seed=13, W=6.0, D=15, floors=3, wall='plaster#f4f4f2', ground='shop', ground_mat='ceramic', awning='d8402a', awning_d=2.0,
                                    sign=S(['SIÊU THỊ MINI 24H', 'Thực phẩm · Hoá mỹ phẩm · Đồ uống'], (0, 130, 70), (255, 255, 255)),
                                    upper=['windows', 'balcony'], rail='inox', roof='terrace_shed', shed='9da5a8', num=32, ac=0.9),
        name='Cửa hàng mặt phố 6 m: siêu thị mini, mái bạt đỏ, kệ hàng nhìn từ ngoài', zone='thuong_mai')
    # ---- tập thể
    add('tapthe01', tap_the, dict(seed=14, units=5, floors=5), name='Nhà tập thể cũ 5 tầng: chuồng cọp, dây phơi, gạch thông gió cầu thang, ki-ốt tầng 1, mái tôn cơi nới', zone='tap_the')
    # ---- nhà trong ngõ (6 căn, nhỏ, nhiều kiểu)
    add('ngo01', tube_house, dict(seed=21, W=3.4, D=10, floors=3, wall='plaster#f0d9c8', ground='gate', upper=['balcony', 'windows'], rail='bars', roof='terrace_shed', num=3, plants=True), name='Nhà ngõ 3 tầng, cửa xếp', zone='ngo')
    add('ngo02', tube_house, dict(seed=22, W=3.8, D=11, floors=4, wall='plaster#d6e4cf', ground='garage', upper=['cage', 'balcony', 'windows'], rail='ornate', roof='terrace', num=5), name='Nhà ngõ 4 tầng, chuồng cọp', zone='ngo')
    add('ngo03', tube_house, dict(seed=23, W=3.2, D=9, floors=2, wall='plaster_old#e8d9a8', ground='wooddoor', upper=['windows_grille'], frame='wood', shutter='louvre#2f6b5a', roof='thai', num=7), name='Nhà ngõ 2 tầng cũ, cửa gỗ, mái Thái', zone='ngo')
    add('ngo04', tube_house, dict(seed=24, W=4.0, D=12, floors=5, wall='plaster#f2f0ea', ground='glass', upper=['balcony'], rail='glass', roof='terrace_garden', plants=True, num=9), name='Nhà ngõ 5 tầng mới xây, lan can kính', zone='ngo')
    add('ngo05', tube_house, dict(seed=25, W=3.6, D=10, floors=3, wall='plaster_grey#c9cfd4', ground='gate', upper=['windows', 'cage'], roof='terrace_shed', shed='b25a3c', num=11, ac=0.9), name='Nhà ngõ 3 tầng xám, mái tôn đỏ', zone='ngo')
    add('ngo06', tube_house, dict(seed=26, W=4.2, D=11, floors=4, wall='plaster#f5e1a4', ground='shutter', shutter_up=0.9,
                                   sign=S(['SỬA XE MÁY', 'Vá săm · Thay dầu'], (30, 80, 160), (255, 255, 255)), upper=['balcony', 'balcony', 'windows'], rail='ornate', roof='terrace', num=13), name='Nhà ngõ 4 tầng, tiệm sửa xe', zone='ngo')
    # ---- biệt thự Pháp (2 kiểu kiến trúc khác nhau)
    add('villa01', villa_classic, dict(seed=31, W=17.0, D=21.0, hw=6.2, hd=10.5, ys=5.5, wall='stucco#e5be5e', num=36, ac=True),
        name='Biệt thự Pháp thuộc địa 2 tầng: khối giữa nhô, cửa vòm, ban công con tiện, trán tường tam giác, chớp xanh, mái ngói đỏ 4 dốc, cửa sổ mái, ống khói, hàng rào hoa sắt, vườn', zone='biet_thu')
    add('villa02', villa_deco, dict(seed=32, W=15.0, D=19.0, hw=5.4, hd=10.0, ys=5.0, wall='stucco#ece2cc', num=38),
        name='Biệt thự Art Deco 1930: mái bằng, góc tròn dải kính ngang, gờ chỉ ngang, tháp cầu thang có cửa tròn, mái đua trên cột tròn', zone='biet_thu')
    # ---- chung cư
    add('cc01', apartment, dict(seed=41, style='tower', W=26.0, D=16.0, floors=16, wall='stucco#ecebe6',
                                sign=S(['AN PHÚ RESIDENCE'], (30, 34, 40), (225, 200, 140)),
                                shop_sign=S(['NHÀ THUỐC 24H', 'Dược phẩm · Thiết bị y tế'], (0, 120, 90), (255, 255, 255))),
        name='Chung cư cao tầng hiện đại 18 tầng: khối đế thương mại kính, tháp có lô gia kính, lam đứng, khung vương miện mái', zone='chung_cu')
    add('cc02', apartment, dict(seed=42, style='mini', W=10.0, D=18.0, floors=8, wall='plaster#f1ead8', num=52,
                                sign=S(['CHUNG CƯ MINI AN BÌNH', 'Cho thuê căn hộ · Để xe tầng 1'], (245, 245, 240), (190, 30, 30), sub_fg=(40, 40, 40)),
                                vsign=S(['CHO THUÊ'], (200, 30, 30), (255, 255, 255), w=256, h=1024)),
        name='Chung cư mini 9 tầng: tầng trệt để xe, ban công inox phơi đồ, cục nóng, bồn nước, mái tôn sân thượng', zone='chung_cu')


make_textures()
catalog()
finish_atlases()
INFO = {}
only = os.environ.get('ONLY')
for id_, fn, S_, meta in CAT:
    if only and id_ not in only.split(','): continue
    INFO[id_] = export(id_, fn, S_, meta)
# vật liệu: ghi kiểu (alpha / kính) để trò chơi chỉnh
json.dump(INFO, open(os.path.join(OUT, 'houses.json' if not only else 'houses_part.json'), 'w'), ensure_ascii=False, indent=1)
log('XONG', len(INFO), 'căn')
