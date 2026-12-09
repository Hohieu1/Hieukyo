"""Sinh bộ vân PBR mặt tiền nhà Hà Nội từ vân tường thật (Poly Haven, CC0).

python3 facades.py <thư mục tex Poly Haven> <thư mục ra textures/facade>

Mỗi kiểu nhà ra 4 ảnh lặp (tileW × tileH mét, khớp city.js):
  <k>_d.jpg  màu nền (AO đã nhân vào)
  <k>_n.jpg  pháp tuyến kiểu OpenGL (cửa sổ lõm, khung/bậu nổi, vân trát tường)
  <k>_m.jpg  R = vùng nhuộm màu tường, G = độ nhám, B = kim loại
  <k>_e.jpg  đèn cửa sổ ban đêm
"""
import sys, os, json, math
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)


def load(name, kind, size=None):
    im = Image.open(f'{SRC}/{name}/{name}_{kind}_1k.jpg').convert('RGB')
    if size:
        im = im.resize(size, Image.LANCZOS)
    return np.asarray(im, np.float32) / 255


class Tile:
    def __init__(self, key, W, H, px, py, seed):
        self.key, self.W, self.H = key, W, H
        self.px, self.py = px, py
        self.kx, self.ky = px / W, py / H
        self.rng = np.random.default_rng(seed)
        self.D = np.zeros((py, px, 3), np.float32)
        self.Hh = np.zeros((py, px), np.float32)
        self.R = np.full((py, px), 0.85, np.float32)
        self.M = np.zeros((py, px), np.float32)
        self.T = np.zeros((py, px), np.float32)
        self.E = np.zeros((py, px, 3), np.float32)
        self.AO = np.ones((py, px), np.float32)
        self.N0 = np.zeros((py, px, 3), np.float32); self.N0[..., 2] = 1

    # toạ độ mét (gốc trái dưới) -> lát cắt ảnh
    def sl(self, x0, y0, x1, y1):
        c0, c1 = int(round(x0 * self.kx)), int(round(x1 * self.kx))
        r0, r1 = int(round((self.H - y1) * self.ky)), int(round((self.H - y0) * self.ky))
        return slice(max(0, r0), min(self.py, r1)), slice(max(0, c0), min(self.px, c1))

    def wall(self, tex, metres=2.5, tint=1.0, rough=None, lum=0.82, sat=0.25):
        """Phủ vân tường thật, lặp theo kích thước thật `metres` của ảnh gốc."""
        tw, th = int(metres * self.kx), int(metres * self.ky)
        d = load(tex, 'diff', (tw, th))
        n = load(tex, 'nor_gl', (tw, th))
        a = load(tex, 'arm', (tw, th))
        rep = lambda x: np.tile(x, (math.ceil(self.py / x.shape[0]), math.ceil(self.px / x.shape[1]), 1))[: self.py, : self.px]
        d, n, a = rep(d), rep(n), rep(a)
        if tint:
            g = d.mean(2, keepdims=True)
            d = g + (d - g) * sat                  # giảm bão hoà để nhuộm theo màu tường
            d = d / max(1e-3, d.mean()) * lum
        self.D[:] = d
        self.N0[:] = n * 2 - 1
        self.AO[:] = a[..., 0]
        self.R[:] = a[..., 1] if rough is None else rough
        self.T[:] = tint

    def rect(self, x0, y0, x1, y1, col=None, h=None, rough=None, metal=None, tint=None, mul=None, emis=None, add_h=None):
        s = self.sl(x0, y0, x1, y1)
        if col is not None: self.D[s] = col
        if mul is not None: self.D[s] *= mul
        if h is not None: self.Hh[s] = h
        if add_h is not None: self.Hh[s] += add_h
        if rough is not None: self.R[s] = rough
        if metal is not None: self.M[s] = metal
        if tint is not None: self.T[s] = tint
        if emis is not None: self.E[s] = emis
        if col is not None or h is not None:
            self.N0[s] = (0, 0, 1)

    def frame(self, x0, y0, x1, y1, t, col, h=0.03, rough=0.5, metal=0.0):
        for a in ((x0, y0, x1, y0 + t), (x0, y1 - t, x1, y1), (x0, y0, x0 + t, y1), (x1 - t, y0, x1, y1)):
            self.rect(*a, col=col, h=h, rough=rough, metal=metal, tint=0)

    def glass(self, x0, y0, x1, y1, lit_p=0.45, depth=-0.12, tint_rgb=(0.09, 0.11, 0.12), metal=0.7, rough=0.06, curtain=True):
        s = self.sl(x0, y0, x1, y1)
        hh, ww = self.D[s].shape[:2]
        if hh < 2 or ww < 2: return
        yy = np.linspace(1, 0, hh)[:, None]
        xx = np.linspace(0, 1, ww)[None, :]
        base = np.array(tint_rgb, np.float32)
        # phản chiếu trời (sáng phía trên), nội thất mờ phía dưới
        refl = 0.55 + 0.45 * yy + 0.08 * np.sin(xx * 6 + yy * 3)
        self.D[s] = base * refl[..., None]
        if curtain and self.rng.random() < 0.55:
            cw = self.rng.uniform(0.15, 0.45)
            side = self.rng.random() < 0.5
            cm = (xx < cw) if side else (xx > 1 - cw)
            cc = np.array(self.rng.choice([(0.75, 0.7, 0.6), (0.6, 0.62, 0.66), (0.7, 0.55, 0.45), (0.85, 0.83, 0.78)]), np.float32)
            self.D[s] = np.where(cm[..., None] & np.ones((hh, 1, 1), bool), cc * 0.35, self.D[s])
        self.Hh[s] = depth
        self.R[s] = rough
        self.M[s] = metal
        self.T[s] = 0
        self.N0[s] = (0, 0, 1)
        if self.rng.random() < lit_p:
            warm = self.rng.random() < 0.7
            k = self.rng.uniform(0.55, 1.0)
            c = np.array((1.0, 0.78, 0.48) if warm else (0.78, 0.88, 1.0), np.float32) * k
            grad = (0.75 + 0.25 * yy)[..., None] * np.ones((1, ww, 1))
            e = c * grad
            if self.rng.random() < 0.4:   # rèm kéo một phần
                cut = self.rng.uniform(0.25, 0.7)
                e = e * np.where(xx < cut, 0.25, 1.0)[..., None]
            self.E[s] = e

    def louvres(self, x0, y0, x1, y1, col, slat=0.06):
        """Cánh cửa chớp (lá sách) kiểu Pháp."""
        self.rect(x0, y0, x1, y1, col=col, h=0.04, rough=0.6, tint=0)
        y = y0 + 0.08
        while y < y1 - 0.08:
            self.rect(x0 + 0.05, y, x1 - 0.05, y + slat * 0.45, mul=0.62, add_h=-0.015)
            y += slat
        self.frame(x0, y0, x1, y1, 0.05, np.array(col) * 0.85, h=0.05, rough=0.6)

    def grille(self, x0, y0, x1, y1, col=(0.18, 0.18, 0.18), step=0.11, bar=0.018):
        """Song sắt / khung bảo vệ cửa sổ."""
        x = x0
        while x <= x1:
            self.rect(x, y0, x + bar, y1, col=col, h=0.08, rough=0.45, metal=0.6, tint=0)
            x += step
        for yy in (y0, (y0 + y1) / 2, y1 - bar):
            self.rect(x0, yy, x1, yy + bar, col=col, h=0.08, rough=0.45, metal=0.6, tint=0)

    def streaks(self, n=40, strength=0.22):
        """Vệt ố nước mưa chảy dọc tường (chỉ làm tối màu, không đổi vùng nhuộm)."""
        img = np.zeros((self.py, self.px), np.float32)
        for _ in range(n):
            x = int(self.rng.uniform(0, self.px))
            y0 = int(self.rng.uniform(0, self.py))
            ln = int(self.rng.uniform(0.1, 0.6) * self.py)
            w = int(self.rng.uniform(2, 10))
            a = self.rng.uniform(0.3, 1.0)
            ys = np.arange(y0, min(self.py, y0 + ln))
            if not len(ys): continue
            fade = np.linspace(1, 0, len(ys))[:, None] * a
            img[ys[0]:ys[-1] + 1, max(0, x - w):x + w] = np.maximum(img[ys[0]:ys[-1] + 1, max(0, x - w):x + w], fade)
        im = Image.fromarray((img * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9))
        img = np.asarray(im, np.float32) / 255
        wallm = (self.T > 0.5)
        self.D *= (1 - strength * img * wallm)[..., None]
        self.R = np.where(wallm, np.minimum(1, self.R + img * 0.05), self.R)

    def save(self, normal_k=6.0):
        # AO từ chênh độ cao: chỗ lõm tối hơn ở mép
        hb = np.asarray(Image.fromarray(((self.Hh + 0.5) * 255).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5)), np.float32) / 255 - 0.5
        cav = np.clip((self.Hh - hb) * 6, -0.35, 0.2)
        ao = self.AO * (1 + cav)
        d = np.clip(self.D * ao[..., None], 0, 1)
        # pháp tuyến từ bản đồ độ cao (lọc nhẹ để mép vát)
        hs = np.asarray(Image.fromarray(((self.Hh + 0.5) * 255).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255
        gx = np.gradient(hs, axis=1) * self.kx * normal_k / 20
        gy = np.gradient(hs, axis=0) * self.ky * normal_k / 20
        n1 = np.stack([-gx, gy, np.ones_like(gx)], -1)
        n1 /= np.linalg.norm(n1, axis=-1, keepdims=True)
        n0 = self.N0
        n = np.stack([n0[..., 0] + n1[..., 0], n0[..., 1] + n1[..., 1], n0[..., 2] * n1[..., 2]], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        m = np.stack([self.T, self.R, self.M], -1)
        sv = lambda a, nm, q=86: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/{self.key}_{nm}.jpg', quality=q, optimize=True)
        sv(d, 'd')
        sv(n * 0.5 + 0.5, 'n', 88)
        sv(m, 'm', 90)
        sv(self.E, 'e', 80)
        return {'tileW': self.W, 'tileH': self.H}


C_WHITE = (0.86, 0.86, 0.84)
C_ALU = (0.72, 0.74, 0.76)
C_WOOD = (0.32, 0.2, 0.12)
C_GREEN = (0.22, 0.4, 0.3)
C_DARK = (0.12, 0.12, 0.13)


def tube():
    """Nhà ống: 2 gian × 2 tầng (9 × 6,8 m). Cửa đi ban công, cửa sổ chớp, song sắt."""
    t = Tile('tube', 9.0, 6.8, 1024, 768, 3)
    t.wall('painted_plaster_wall', 2.2)
    for f in range(2):
        y0 = f * 3.4
        t.rect(0, y0, 9, y0 + 0.2, h=0.07, mul=0.72, tint=0.6, rough=0.9)          # gờ sàn
        for b in range(2):
            x0 = b * 4.5
            style = (f + b) % 2 if f == 0 else (b + 1) % 2
            if style == 0:
                # cửa đi ra ban công, có ô kính trên
                cx, w = x0 + 2.25, 1.7
                fx0, fx1, fy0, fy1 = cx - w / 2, cx + w / 2, y0 + 0.25, y0 + 2.75
                t.rect(fx0 - 0.12, fy0, fx1 + 0.12, fy1 + 0.12, h=-0.06, mul=0.8, tint=0.4)   # ô tường lõm
                t.glass(fx0, fy0, cx - 0.02, fy1 - 0.45, lit_p=0.5)
                t.glass(cx + 0.02, fy0, fx1, fy1 - 0.45, lit_p=0.3)
                t.glass(fx0, fy1 - 0.4, fx1, fy1, lit_p=0.0, curtain=False)
                col = C_WOOD if t.rng.random() < 0.5 else C_ALU
                t.frame(fx0, fy0, cx, fy1 - 0.43, 0.07, col)
                t.frame(cx, fy0, fx1, fy1 - 0.43, 0.07, col)
                t.frame(fx0, fy1 - 0.45, fx1, fy1, 0.06, col)
                t.rect(fx0 - 0.2, fy1 + 0.12, fx1 + 0.2, fy1 + 0.26, h=0.09, mul=0.85, tint=0.8)  # mày cửa
            else:
                # hai cửa sổ có cánh chớp xanh mở hai bên + song sắt
                for cx in (x0 + 1.2, x0 + 3.3):
                    w, wy0, wy1 = 0.9, y0 + 1.0, y0 + 2.45
                    t.glass(cx - w / 2, wy0, cx + w / 2, wy1, lit_p=0.45)
                    t.frame(cx - w / 2, wy0, cx + w / 2, wy1, 0.06, C_WHITE)
                    t.rect(cx - w / 2, wy0 + 0.06, cx + w / 2, wy0 + 0.1, col=C_WHITE, h=0.02, tint=0)
                    t.grille(cx - w / 2 + 0.04, wy0 + 0.05, cx + w / 2 - 0.04, wy1 - 0.05)
                    t.louvres(cx - w / 2 - 0.47, wy0, cx - w / 2 - 0.02, wy1, C_GREEN)
                    t.louvres(cx + w / 2 + 0.02, wy0, cx + w / 2 + 0.47, wy1, C_GREEN)
                    t.rect(cx - w / 2 - 0.1, wy0 - 0.12, cx + w / 2 + 0.1, wy0, h=0.1, mul=0.9, tint=0.8)   # bậu
    t.streaks(60, 0.28)
    return t.save()


def apartment():
    """Chung cư: 2 gian × 2 tầng (7 × 6 m), cửa sổ nhôm kính, khung sắt bảo vệ (chuồng cọp)."""
    t = Tile('apartment', 7.0, 6.0, 1024, 878, 5)
    t.wall('plastered_wall_02', 2.6)
    for f in range(2):
        y0 = f * 3.0
        t.rect(0, y0, 7, y0 + 0.25, h=0.06, mul=0.8, tint=0.7)
        for b in range(2):
            x0 = b * 3.5
            w, wy0, wy1 = 1.6, y0 + 0.9, y0 + 2.4
            cx = x0 + 1.75
            t.glass(cx - w / 2, wy0, cx + w / 2, wy1, lit_p=0.5, tint_rgb=(0.08, 0.1, 0.11))
            t.frame(cx - w / 2, wy0, cx + w / 2, wy1, 0.05, C_ALU, metal=0.6, rough=0.35)
            t.rect(cx - 0.02, wy0, cx + 0.02, wy1, col=C_ALU, h=0.03, metal=0.6, rough=0.35, tint=0)
            if (f + b) % 2 == 0 or t.rng.random() < 0.3:
                # khung sắt nhô ra (chuồng cọp)
                t.grille(cx - w / 2 - 0.2, wy0 - 0.1, cx + w / 2 + 0.2, wy1 + 0.1, col=(0.22, 0.24, 0.24), step=0.13)
            t.rect(cx - w / 2 - 0.08, wy0 - 0.1, cx + w / 2 + 0.08, wy0, h=0.08, mul=0.9, tint=0.8)
    t.streaks(70, 0.3)
    return t.save()


def office():
    """Văn phòng: bê tông + dải cửa sổ ngang (8 × 7,2 m)."""
    t = Tile('office', 8.0, 7.2, 1024, 922, 7)
    t.wall('brushed_concrete', 3.0, tint=0.0, lum=0.78)
    g = t.D.mean(2, keepdims=True); t.D[:] = (g + (t.D - g) * 0.3) / max(1e-3, g.mean()) * 0.72 * np.array((1.0, 0.97, 0.92))
    for f in range(2):
        y0 = f * 3.6
        wy0, wy1 = y0 + 1.0, y0 + 3.2
        t.rect(0, wy0 - 0.05, 8, wy1 + 0.05, h=-0.1, mul=0.7)
        for k in range(4):
            x0 = k * 2.0
            t.glass(x0 + 0.06, wy0, x0 + 1.94, wy1, lit_p=0.55, tint_rgb=(0.1, 0.14, 0.17), metal=0.8, rough=0.05, curtain=False)
            t.rect(x0, wy0, x0 + 0.06, wy1, col=(0.3, 0.32, 0.34), h=0.0, metal=0.7, rough=0.3, tint=0)
        t.rect(0, wy0 + 1.35, 8, wy0 + 1.39, col=(0.3, 0.32, 0.34), h=-0.02, metal=0.7, rough=0.3, tint=0)
    t.streaks(30, 0.18)
    return t.save()


def glass():
    """Tường kính cao ốc (6 × 7,2 m): ô kính 1,5 m, dải sàn kính mờ."""
    t = Tile('glass', 6.0, 7.2, 768, 922, 9)
    t.D[:] = (0.1, 0.13, 0.15); t.R[:] = 0.08; t.M[:] = 0.9; t.T[:] = 0
    for f in range(2):
        y0 = f * 3.6
        t.rect(0, y0, 6, y0 + 0.85, col=(0.07, 0.09, 0.1), rough=0.25, metal=0.85, h=0.0)
        for k in range(4):
            x0 = k * 1.5
            tone = t.rng.uniform(0.85, 1.15)
            t.glass(x0 + 0.03, y0 + 0.9, x0 + 1.47, y0 + 3.57, lit_p=0.4, depth=-0.02, tint_rgb=(0.1 * tone, 0.15 * tone, 0.18 * tone), metal=0.92, rough=0.04, curtain=False)
        for k in range(5):
            t.rect(k * 1.5 - 0.03, y0, k * 1.5 + 0.03, y0 + 3.6, col=C_ALU, h=0.06, metal=0.9, rough=0.3, tint=0)
        t.rect(0, y0 + 0.85, 6, y0 + 0.9, col=C_ALU, h=0.06, metal=0.9, rough=0.3, tint=0)
    return t.save(normal_k=3)


def shop():
    """Tầng trệt cửa hàng (6 × 4,2 m): cửa cuốn kéo lên một phần, mặt kính, dải biển hiệu."""
    t = Tile('shop', 6.0, 4.2, 1024, 717, 11)
    t.wall('grey_plaster_02', 2.4, tint=0.5)
    sh = load('painted_metal_shutter', 'diff', (int(1.4 * t.kx), int(1.4 * t.ky)))
    # gian 1: cửa cuốn kéo lên lộ lòng cửa hàng sáng đèn
    x0, x1 = 0.25, 2.85
    t.rect(x0, 0, x1, 3.2, h=-0.25, col=(0.2, 0.17, 0.14), rough=0.8, tint=0)
    # lòng cửa hàng: kệ hàng nhiều màu, đèn trần
    t.rect(x0, 0.0, x1, 2.6, col=(0.3, 0.27, 0.23), h=-0.25, rough=0.8, tint=0, emis=(0.55, 0.47, 0.34))
    for sy in np.arange(0.15, 2.3, 0.42):
        t.rect(x0 + 0.1, sy, x1 - 0.1, sy + 0.04, col=(0.55, 0.52, 0.48), h=-0.2, emis=(0.6, 0.55, 0.45))
        x = x0 + 0.12
        while x < x1 - 0.2:
            w = t.rng.uniform(0.06, 0.2); hgt = t.rng.uniform(0.12, 0.33)
            c = np.array(t.rng.choice([(0.8, 0.2, 0.15), (0.9, 0.75, 0.2), (0.2, 0.45, 0.8), (0.95, 0.95, 0.9), (0.3, 0.6, 0.3), (0.9, 0.5, 0.2)]), np.float32) * t.rng.uniform(0.6, 1.0)
            t.rect(x, sy + 0.04, x + w, sy + 0.04 + hgt, col=tuple(c), h=-0.18, emis=tuple(c * 0.9 + 0.1))
            x += w + t.rng.uniform(0.0, 0.04)
    t.rect(x0 + 0.2, 2.45, x1 - 0.2, 2.5, col=(1, 1, 0.95), emis=(2.0, 1.9, 1.7))
    sv = t.sl(x0, 2.6, x1, 3.2)
    t.D[sv] = np.tile(sh, (3, 3, 1))[: t.D[sv].shape[0], : t.D[sv].shape[1]]
    t.M[sv] = 0.4; t.R[sv] = 0.5; t.Hh[sv] = -0.2
    t.frame(x0, 0, x1, 3.2, 0.08, (0.4, 0.4, 0.42), metal=0.6, rough=0.4)
    # gian 2: mặt kính khung nhôm
    x0, x1 = 3.15, 5.75
    t.glass(x0, 0.0, x1, 3.0, lit_p=0.8, tint_rgb=(0.12, 0.13, 0.13), metal=0.55, rough=0.06)
    for x in (x0, (x0 + x1) / 2, x1 - 0.06):
        t.rect(x, 0, x + 0.06, 3.0, col=(0.2, 0.2, 0.22), h=0.03, metal=0.7, rough=0.35, tint=0)
    t.frame(x0, 0, x1, 3.0, 0.06, (0.2, 0.2, 0.22), metal=0.7, rough=0.35)
    t.rect(x0, 2.3, x1, 2.35, col=(0.2, 0.2, 0.22), h=0.03, metal=0.7, rough=0.35, tint=0)
    # dải biển hiệu (biển 3D đặt riêng) + gờ
    t.rect(0, 3.35, 6, 4.2, mul=0.92, tint=0.5)
    t.rect(0, 3.2, 6, 3.35, h=0.12, mul=0.75, tint=0.3)
    t.streaks(25, 0.25)
    return t.save()


def villa():
    """Biệt thự kiểu Pháp (5 × 3,6 m): tường vàng, cửa sổ cao có cánh chớp xanh, phào chỉ."""
    t = Tile('villa', 5.0, 3.6, 1024, 737, 13)
    t.wall('white_stucco', 2.0)
    t.rect(0, 0, 5, 0.3, h=0.06, mul=0.82, tint=0.8)
    t.rect(0, 3.3, 5, 3.6, h=0.1, mul=0.9, tint=0.9)
    t.rect(0, 3.22, 5, 3.3, h=0.05, mul=0.7, tint=0.7)
    cx, w, wy0, wy1 = 2.5, 1.15, 0.75, 2.85
    t.rect(cx - w / 2 - 0.14, wy0 - 0.06, cx + w / 2 + 0.14, wy1 + 0.14, h=0.05, mul=0.96, tint=0.85)    # viền chỉ
    t.glass(cx - w / 2, wy0, cx + w / 2, wy1, lit_p=0.45)
    t.frame(cx - w / 2, wy0, cx + w / 2, wy1, 0.06, C_WHITE)
    t.rect(cx - 0.03, wy0, cx + 0.03, wy1, col=C_WHITE, h=0.03, tint=0)
    for y in (wy0 + 0.7, wy0 + 1.4):
        t.rect(cx - w / 2, y, cx + w / 2, y + 0.035, col=C_WHITE, h=0.03, tint=0)
    t.louvres(cx - w / 2 - 0.6, wy0, cx - w / 2 - 0.03, wy1, C_GREEN)
    t.louvres(cx + w / 2 + 0.03, wy0, cx + w / 2 + 0.6, wy1, C_GREEN)
    t.rect(cx - w / 2 - 0.3, wy1 + 0.14, cx + w / 2 + 0.3, wy1 + 0.3, h=0.12, mul=0.88, tint=0.85)  # mày cửa
    t.rect(cx - w / 2 - 0.15, wy0 - 0.15, cx + w / 2 + 0.15, wy0 - 0.02, h=0.12, mul=0.9, tint=0.85)
    t.streaks(30, 0.3)
    return t.save()


meta = {}
for f in (tube, apartment, office, glass, shop, villa):
    meta[f.__name__] = f()
    print(f.__name__, meta[f.__name__])
json.dump(meta, open(f'{OUT}/facades.json', 'w'))
