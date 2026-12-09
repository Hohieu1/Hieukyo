"""Bộ sinh khủng long theo tham số: dáng hai chân (biped), bốn chân (quad), thằn lằn bay (ptero).

Hệ toạ độ Blender: z lên, mặt hướng -y, trái = +x, mặt đất z = 0. Mỗi loài được dựng ở "cỡ dựng"
(chiều cao hông ~1, cánh thằn lằn bay ~3,4); kích thước thật = species['length'] / chiều dài cỡ dựng (xem meta()).
Giao diện giống raptor.py: skeleton(), prims(), eyes(), teeth(), claws(), horns(), skin_colors(), SHOTS."""
import math
import numpy as np
from sdf import Tube, Ell, rot


def A(*v): return np.array(v, float)
def unit(v): v = np.asarray(v, float); return v / np.linalg.norm(v)
def lerp(a, b, t): return a + (b - a) * t
def hexlin(h):
    """màu sRGB '#rrggbb' → tuyến tính."""
    c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def bez(p0, p1, p2, n):
    """n điểm cách đều theo độ dài cung trên đường cong bậc hai."""
    t = np.linspace(0, 1, 400)[:, None]
    P = (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    want = np.linspace(0, s[-1], n)
    return np.stack([np.interp(want, s, P[:, d]) for d in range(3)], 1)


# hồ sơ hộp sọ theo loại đầu: u (tỉ lệ dài sọ), v (tâm, theo chiều cao h), rz (theo h), rx (theo bề ngang w);
# hàm dưới: u, rz, rx (tâm tự tính để luôn có khe miệng). eye: vị trí mắt; beak: điểm bắt đầu mỏ sừng
HEADS = {
    'theropod': dict(u=[-0.04, 0.10, 0.27, 0.45, 0.63, 0.81, 0.97], v=[0.25, 0.39, 0.38, 0.28, 0.19, 0.12, 0.08],
                     rz=[1.0, 1.02, 0.93, 0.8, 0.69, 0.57, 0.39], rx=[0.91, 1.0, 0.8, 0.61, 0.49, 0.39, 0.26],
                     ju=[0.06, 0.25, 0.45, 0.63, 0.81, 0.95], jrz=[0.56, 0.49, 0.4, 0.33, 0.28, 0.2],
                     jrx=[0.83, 0.68, 0.54, 0.43, 0.34, 0.23], eye=0.26, beak=None),
    'croc': dict(u=[-0.04, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.97], v=[0.25, 0.38, 0.28, 0.1, 0.02, -0.02, -0.02, -0.05],
                 rz=[1.0, 1.0, 0.75, 0.5, 0.42, 0.4, 0.42, 0.36], rx=[0.9, 1.0, 0.7, 0.42, 0.33, 0.31, 0.38, 0.27],
                 ju=[0.06, 0.25, 0.45, 0.65, 0.82, 0.95], jrz=[0.5, 0.4, 0.28, 0.24, 0.24, 0.2],
                 jrx=[0.8, 0.6, 0.36, 0.3, 0.33, 0.24], eye=0.2, beak=None),
    # cá sấu mõm rộng (Deinosuchus): mõm dẹt bè, mắt nhô trên đỉnh đầu
    'gator': dict(u=[-0.04, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.97], v=[0.12, 0.2, 0.1, 0.02, -0.01, -0.03, -0.03, -0.05],
                  rz=[1.0, 0.85, 0.55, 0.42, 0.36, 0.33, 0.32, 0.26], rx=[0.95, 1.0, 0.9, 0.8, 0.74, 0.68, 0.64, 0.5],
                  ju=[0.06, 0.25, 0.45, 0.65, 0.82, 0.95], jrz=[0.45, 0.32, 0.24, 0.2, 0.19, 0.16],
                  jrx=[0.85, 0.82, 0.74, 0.68, 0.62, 0.48], eye=0.16, beak=None),
    'beak': dict(u=[-0.04, 0.12, 0.3, 0.5, 0.7, 0.88, 1.0], v=[0.25, 0.35, 0.25, 0.1, 0.0, -0.08, -0.15],
                 rz=[0.95, 1.0, 0.75, 0.5, 0.38, 0.27, 0.15], rx=[0.95, 1.0, 0.7, 0.45, 0.35, 0.26, 0.12],
                 ju=[0.06, 0.25, 0.45, 0.65, 0.84, 0.97], jrz=[0.45, 0.38, 0.3, 0.24, 0.18, 0.1],
                 jrx=[0.8, 0.6, 0.42, 0.33, 0.24, 0.1], eye=0.24, beak=0.62),
    'parrot': dict(u=[-0.04, 0.12, 0.3, 0.5, 0.7, 0.85, 0.97], v=[0.2, 0.28, 0.25, 0.15, 0.0, -0.25, -0.5],
                   rz=[1.0, 1.05, 1.0, 0.9, 0.75, 0.55, 0.28], rx=[0.95, 1.0, 0.85, 0.65, 0.48, 0.33, 0.15],
                   ju=[0.06, 0.22, 0.4, 0.56, 0.7, 0.82], jrz=[0.5, 0.48, 0.42, 0.36, 0.3, 0.18],
                   jrx=[0.8, 0.7, 0.55, 0.42, 0.3, 0.14], eye=0.3, beak=0.66),
    'ornitho': dict(u=[-0.04, 0.12, 0.3, 0.5, 0.7, 0.86, 0.98], v=[0.25, 0.35, 0.3, 0.15, 0.0, -0.12, -0.2],
                    rz=[1.0, 1.0, 0.85, 0.68, 0.55, 0.45, 0.32], rx=[0.92, 1.0, 0.8, 0.6, 0.5, 0.45, 0.35],
                    ju=[0.06, 0.25, 0.45, 0.65, 0.82, 0.94], jrz=[0.5, 0.45, 0.37, 0.3, 0.25, 0.17],
                    jrx=[0.8, 0.68, 0.55, 0.45, 0.4, 0.3], eye=0.27, beak=0.8),
    'duck': dict(u=[-0.04, 0.12, 0.3, 0.5, 0.7, 0.85, 0.98], v=[0.25, 0.33, 0.2, 0.0, -0.12, -0.18, -0.2],
                 rz=[1.0, 1.0, 0.75, 0.5, 0.4, 0.36, 0.3], rx=[0.92, 1.0, 0.75, 0.62, 0.66, 0.75, 0.72],
                 ju=[0.06, 0.25, 0.45, 0.65, 0.82, 0.95], jrz=[0.5, 0.45, 0.35, 0.3, 0.26, 0.2],
                 jrx=[0.8, 0.66, 0.55, 0.55, 0.62, 0.6], eye=0.25, beak=0.78),
    'sauro': dict(u=[-0.04, 0.12, 0.3, 0.5, 0.7, 0.88, 0.98], v=[0.15, 0.3, 0.4, 0.3, 0.1, -0.05, -0.12],
                  rz=[0.9, 1.0, 1.0, 0.9, 0.7, 0.55, 0.4], rx=[0.85, 1.0, 0.95, 0.85, 0.75, 0.7, 0.6],
                  ju=[0.06, 0.25, 0.45, 0.65, 0.82, 0.95], jrz=[0.45, 0.42, 0.38, 0.33, 0.3, 0.25],
                  jrx=[0.8, 0.78, 0.72, 0.66, 0.6, 0.52], eye=0.3, beak=None),
    'ptero': dict(u=[-0.04, 0.1, 0.25, 0.45, 0.65, 0.85, 1.0], v=[0.2, 0.25, 0.15, 0.0, -0.1, -0.18, -0.22],
                  rz=[1.0, 0.95, 0.6, 0.42, 0.3, 0.18, 0.06], rx=[0.95, 1.0, 0.6, 0.38, 0.27, 0.16, 0.05],
                  ju=[0.06, 0.25, 0.45, 0.65, 0.84, 0.98], jrz=[0.4, 0.33, 0.26, 0.2, 0.13, 0.05],
                  jrx=[0.8, 0.55, 0.35, 0.25, 0.16, 0.05], eye=0.16, beak=0.35),
}


class Dino:
    def __init__(self, sp):
        self.sp = sp
        self.g = lambda k, d=None: sp.get(k, d)
        self.B = {}; self.P = []; self.H = []; self.T = []; self.C = []; self.E = []
        self.accents = []           # (prim, khoá màu)
        self.st = {}                # trạm thân theo đoạn: 'tail', 'torso', 'neck' → list (tâm, rx, rz, xương)
        self.plan = sp['plan']
        self.axis()
        self.vox = self.g('vox') or max(0.006, self.extent / 520)
        self.head()
        self.trunk()
        if self.plan == 'biped':
            self.legs_biped(); self.arms_biped()
        elif self.plan == 'quad':
            self.legs_quad(); self.legs_front()
        else:
            self.limbs_ptero()
        for f in self.g('features', []):
            name, kw = (f, {}) if isinstance(f, str) else (f[0], f[1])
            getattr(self, 'f_' + name)(**kw)

    # ------------------------------------------------------------------ tiện ích
    def bone(self, n, h, t, p=None, deform=True):
        self.B[n] = dict(head=tuple(map(float, h)), tail=tuple(map(float, t)), parent=p, deform=deform)

    def add(self, p, accent=None):
        self.P.append(p)
        if accent: self.accents.append((p, accent))
        return p

    def hp(self, u, v, w=0.0):          # điểm trong khung đầu
        return self.N + self.f * u + self.up * v + A(1, 0, 0) * w

    def hv(self, du, dv, dw=0.0):
        return unit(self.f * du + self.up * dv + A(1, 0, 0) * dw)

    def sk(self, u):
        """(tâm v, rz, rx) của sọ tại u (tuyệt đối)."""
        S = self.S
        return tuple(float(np.interp(u, S['u'], S[k])) for k in ('v', 'rz', 'rx'))

    def jw(self, u):
        J = self.J
        return tuple(float(np.interp(u, J['u'], J[k])) for k in ('v', 'rz', 'rx'))

    def path(self, kind, f):
        """Nội suy (tâm, rx, rz, xương, tiếp tuyến) dọc một đoạn thân. tail: 0 gốc → 1 chóp; torso: 0 hông → 1 ngực; neck: 0 gốc → 1 đầu."""
        S = self.st[kind]
        C = np.array([s[0] for s in S]); n = len(S)
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]); L /= L[-1]
        c = np.array([np.interp(f, L, C[:, d]) for d in range(3)])
        rx = np.interp(f, L, [s[1] for s in S]); rz = np.interp(f, L, [s[2] for s in S])
        i = int(np.clip(np.searchsorted(L, f), 1, n - 1))
        T = unit(C[i] - C[i - 1])
        b = S[i if f - L[i - 1] > L[i] - f else i - 1][3]
        return c, rx, rz, b, T

    def surf(self, kind, f, theta, out=0.0):
        """Điểm trên mặt thân: theta 0 = sống lưng, 90 = sườn trái (+x), 180 = bụng."""
        c, rx, rz, b, T = self.path(kind, f)
        S = A(1, 0, 0); U = unit(np.cross(T, S))
        if U[2] < 0: U = -U
        th = math.radians(theta)
        nrm = unit(S * math.sin(th) / rx + U * math.cos(th) / rz)
        p = c + S * rx * math.sin(th) + U * rz * math.cos(th)
        return p + nrm * out, nrm, b, U, T

    # ------------------------------------------------------------------ trục: hông, thân, cổ, đuôi
    def axis(self):
        g = self.g
        self.hz = hz = g('hip', 1.0)
        Lb = self.Lb = g('torso', 0.63)
        tp = math.radians(g('torso_pitch', 4))
        self.W = g('width', 0.17); self.D = g('depth', 0.2)
        Hp = A(0, 0, hz)
        fw = A(0, -math.cos(tp), math.sin(tp))
        self.sp_at = lambda f: Hp + fw * Lb * f
        s = self.sp_at
        self.bone('root', (0, 0, 0), (0, -0.25 * hz, 0), None, False)
        self.bone('hips', s(-0.1), s(0.25), 'root')
        self.bone('spine01', s(0.25), s(0.54), 'hips')
        self.bone('spine02', s(0.54), s(0.82), 'spine01')
        self.bone('chest', s(0.82), s(1.0), 'spine02')
        # cổ
        C = s(1.0); Ln = g('neck', 0.35); a0 = math.radians(g('neck_a0', 40)); a1 = math.radians(g('neck_a1', 48))
        d0 = A(0, -math.cos(a0), math.sin(a0)); d1 = A(0, -math.cos(a1), math.sin(a1))
        nn = g('neck_n', 3)
        NP = bez(C, C + d0 * Ln * 0.5, C + d0 * Ln * 0.5 + d1 * Ln * 0.5, nn + 1)
        self.necks = [f'neck{i + 1:02d}' for i in range(nn)]
        prev = 'chest'
        for i, n in enumerate(self.necks):
            self.bone(n, NP[i], NP[i + 1], prev); prev = n
        self.NP = NP
        self.N = NP[-1]
        # đầu
        hp_ = math.radians(g('head_pitch', 6.5))
        self.f = A(0, -math.cos(hp_), -math.sin(hp_)); self.up = A(0, -math.sin(hp_), math.cos(hp_))
        self.Lh = g('head', 0.45); self.hh = g('head_h', 0.09); self.hw = g('head_w', 0.082)
        self.bone('head', self.N, self.N + self.f * self.Lh * 0.98, self.necks[-1])
        # đuôi
        Lt = g('tail', 1.9); drop = g('tail_drop', 0.06); rise = g('tail_rise', 0.0)
        Tb = s(-0.1)
        TP = bez(Tb, Tb + A(0, Lt * 0.5, Lt * rise), Tb + A(0, Lt, -Lt * drop), 11)
        self.tails = [f'tail{i + 1:02d}' for i in range(10)]
        prev = 'hips'
        for i, n in enumerate(self.tails):
            self.bone(n, TP[i], TP[i + 1], prev); prev = n
        self.TP = TP
        ext_y = (TP[:, 1].max() - min(self.N[1] + self.f[1] * self.Lh, self.N[1]))
        ext_z = max(self.N[2] + self.hh * 2, hz + self.D)
        self.extent = max(ext_y, ext_z, g('span', 0))

    # ------------------------------------------------------------------ đầu
    def head(self):
        g = self.g
        H = HEADS[g('head_type', 'theropod')]
        L, h, w = self.Lh, self.hh, self.hw
        sm = g('snout', 1.0)               # >1: mõm cao/to hơn (nhân rz phía trước)
        u = np.array(H['u']) * L
        taper = np.clip((np.array(H['u']) - 0.3) / 0.7, 0, 1)
        rzm = 1 + (sm - 1) * taper
        self.S = dict(u=u, v=np.array(H['v']) * h, rz=np.array(H['rz']) * h * rzm, rx=np.array(H['rx']) * w * (1 + (g('snout_w', 1.0) - 1) * taper))
        # hàm dưới bám dưới sọ, chừa khe miệng ≥ 2,3 ô lưới
        ju = np.array(H['ju']) * L
        gap = max(g('gap', 0.167 if H['beak'] is None else 0.09) * h, 2.3 * self.vox)
        jrz = np.array(H['jrz']) * h * g('jaw_h', 1.0); jrx = np.array(H['jrx']) * w
        sv = np.interp(ju, self.S['u'], self.S['v']); srz = np.interp(ju, self.S['u'], self.S['rz'])
        jv = sv - srz - gap - jrz
        self.J = dict(u=ju, v=jv, rz=jrz, rx=jrx)
        self.beak = H['beak']; self.eye_u = H['eye'] * L
        S = self.S
        self.add(Tube('skull', [self.hp(a, b) for a, b in zip(S['u'], S['v'])], S['rx'], S['rz'], 'head', k=0.5 * h))
        self.add(Tube('jaw', [self.hp(a, b) for a, b in zip(ju, jv)], jrx, jrz, 'jaw', op='hard'))
        self.bone('jaw', self.hp(ju[0], jv[0] + jrz[0] * 0.5), self.hp(ju[-1], jv[-1]), 'head')
        ue = self.eye_u
        ve, rze, rxe = self.sk(ue)
        er = g('eye', 0.22) * h
        for x in (1, -1):
            self.add(Ell(f'cheek{x}', self.hp(0.1 * L, ve - 0.1 * h, 0.67 * w * x), (0.46 * w, 0.12 * L, 0.44 * h), 'head', k=0.28 * h))
            vj, rzj, rxj = self.jw(ju[0] + 0.02 * L)
            self.add(Ell(f'jawmuscle{x}', self.hp(ju[0] + 0.02 * L, vj + 0.4 * rzj, 0.68 * w * x), (0.39 * w, 0.1 * L, 0.33 * h), 'jaw', k=0.2 * h))
            if g('brow', g('head_type', 'theropod') in ('theropod', 'croc', 'gator')):
                self.add(Ell(f'brow{x}', self.hp(ue, ve + rze * 0.8, rxe * 0.72 * x), (max(0.16 * w, 1.5 * self.vox), 0.12 * L, max(0.07 * h, 1.5 * self.vox)), 'head', k=0.2 * h,
                             R=self._headR(6) @ rot(yaw=-6 * x)))
            # hốc mắt, lỗ mũi
            self.add(Ell(f'orbit{x}', self.hp(ue, ve + rze * 0.35, rxe * 1.03 * x), (er * 1.1, er * 1.25, er * 1.05), 'head', k=0.08 * h, op='sub'))
            un = S['u'][-1] - 0.06 * L
            vn, rzn, rxn = self.sk(un)
            self.add(Ell(f'nostril{x}', self.hp(un, vn + rzn * 0.55, rxn * 0.45 * x), (0.08 * h, 0.03 * L, 0.06 * h), 'head', k=0.04 * h, op='sub'))
            self.E.append(dict(side=x, c=tuple(self.hp(ue, ve + rze * 0.35, (rxe * 1.03 - er * 0.8) * x)), r=er))
        if g('teeth', True):
            ts = g('tooth', 1.0)
            for x in (1, -1):
                n = g('teeth_n', 15)
                for y in np.linspace(0.27 * L, S['u'][-1] - 0.02 * L, n):
                    v, rz, rx = self.sk(y)
                    fr = (y / L - 0.27) / 0.7
                    Lt = (0.13 + 0.13 * math.sin(np.clip(fr, 0, 1) * math.pi * 0.85)) * h * ts
                    self.T.append(dict(base=self.hp(y, v - rz * 0.86, rx * 0.72 * x), dir=self.hv(0.18, -1, 0.05 * x), L=Lt,
                                       r=(0.047 + 0.022 * fr) * h * ts, bone='head'))
                for y in np.linspace(0.3 * L, ju[-1] - 0.02 * L, n - 2):
                    v, rz, rx = self.jw(y)
                    fr = (y / L - 0.3) / 0.65
                    Lt = (0.11 + 0.1 * math.sin(np.clip(fr, 0, 1) * math.pi * 0.85)) * h * ts
                    self.T.append(dict(base=self.hp(y, v + rz * 0.82, rx * 0.7 * x), dir=self.hv(0.15, 1, 0.05 * x), L=Lt,
                                       r=(0.042 + 0.018 * fr) * h * ts, bone='jaw'))

    # ------------------------------------------------------------------ ống thân liền: đuôi → thân → cổ
    def trunk(self):
        g = self.g; W, D = self.W, self.D
        pts, rx, rz, bones = [], [], [], []
        # đuôi
        t0x = g('tail_rx', 0.8 * W); t0z = g('tail_rz', 0.72 * D); tip = g('tail_tip', 0.06 * W)
        TP = self.TP
        segL = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(TP, axis=0), axis=1))]); segL /= segL[-1]
        tl = []
        pw = g('tail_pow', 1.15)
        for s_ in [1.0, 0.92, 0.82, 0.71, 0.59, 0.47, 0.34, 0.2, 0.08]:
            c = np.array([np.interp(s_, segL, TP[:, d]) for d in range(3)])
            k = (1 - s_) ** pw
            bi = min(9, int(s_ * 10))
            tl.append((c, tip + (t0x - tip) * k, tip * 1.15 + (t0z - tip * 1.15) * k, self.tails[bi]))
        self.st['tail'] = tl[::-1]
        for c, a, b, n in tl: pts.append(c); rx.append(a); rz.append(b); bones.append(n)
        # thân: lưng gần thẳng, bụng sâu
        bel = g('belly', 1.0)
        fr = [-0.06, 0.25, 0.57, 0.83, 0.98]
        rW = g('torso_rx', [0.78, 1.0, 0.965, 0.83, 0.65]); rD = g('torso_rz', [0.76, 1.0, 0.97, 0.78, 0.6])
        off = [-0.18, -0.33, -0.38, -0.33, -0.3]
        tb = ['hips', 'spine01', 'spine02', 'chest', 'chest']
        to = []
        for f, a, b, o, n in zip(fr, rW, rD, off, tb):
            c = self.sp_at(f) + A(0, 0, o * D * bel)
            to.append((c, a * W, b * D, n))
            pts.append(c); rx.append(a * W); rz.append(b * D); bones.append(n)
        self.st['torso'] = to
        # cổ
        r0 = g('neck_r0', 0.52 * W); r1 = g('neck_r1', 0.42 * W); nz = g('neck_rz', 1.1)
        NP = self.NP; nn = len(self.necks)
        Ls = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(NP, axis=0), axis=1))]); Ls /= Ls[-1]
        ne = [(self.st['torso'][-1][0], self.st['torso'][-1][1], self.st['torso'][-1][2], 'chest')]
        for f in ([0.15, 0.45, 0.75, 1.0] if nn <= 3 else list(np.linspace(0.1, 1.0, nn + 2))):
            c = np.array([np.interp(f, Ls, NP[:, d]) for d in range(3)])
            r = r0 + (r1 - r0) * f
            bi = min(nn - 1, int(f * nn))
            b = self.necks[bi] if f < 0.999 else 'head'
            ne.append((c, r, r * nz, b))
            pts.append(c); rx.append(r); rz.append(r * nz); bones.append(b)
        self.st['neck'] = ne
        tr = self.add(Tube('trunk', pts, rx, rz, bones))
        names = ['hips', 'spine01', 'spine02', 'chest'] + self.necks + self.tails
        tr.chain = [(n, self.B[n]['head'], self.B[n]['tail']) for n in names]
        tr.chain_sigma = g('chain_sigma', 0.035 * self.hz)

    # ------------------------------------------------------------------ chân hai chân (khủng long chân thú, chân chim)
    def _leg_chain(self, hj, lens, angs, xs):
        """Từ khớp hông hj: các đoạn dài lens, góc so với phương đứng (độ, + = về trước), độ lệch ngang xs."""
        pts = [np.asarray(hj, float)]
        for L, a, dx in zip(lens, angs, xs):
            r = math.radians(a)
            p = pts[-1] + A(0, -math.sin(r) * L, -math.cos(r) * L)
            p[0] = pts[0][0] + dx
            pts.append(p)
        return pts

    def legs_biped(self):
        g = self.g
        c = g('crouch', 1.0); gi = g('leg_girth', 1.0)
        rel = np.array(g('leg_rel', [0.43, 0.475, 0.195]))
        angs = [32 * c, -36 * c, 31 * c]
        hx = g('hip_x', 0.79 * self.W)
        hj = A(hx, 0.03 * self.hz, self.hz - 0.02 * self.hz)
        ballz_rel = 0.11
        zs = sum(r * math.cos(math.radians(a)) for r, a in zip(rel, angs))
        s = (hj[2]) / (zs + ballz_rel * rel[0])
        lens = rel * s; Ls = lens[0]
        self.ball_z = ballz_rel * Ls
        toeL = g('toe', 0.4) * Ls
        for x in (1, -1):
            sd = 'L' if x > 0 else 'R'
            H, K, An, Bl = self._leg_chain(hj * A(x, 1, 1), lens, angs, [0, 0.05 * Ls * x + hx * x, 0.04 * Ls * x + hx * x, 0.033 * Ls * x + hx * x])
            K[0] = (hx + 0.05 * Ls) * x; An[0] = (hx + 0.04 * Ls) * x; Bl[0] = (hx + 0.033 * Ls) * x
            self.bone(f'thigh.{sd}', H, K, 'hips'); self.bone(f'shin.{sd}', K, An, f'thigh.{sd}')
            self.bone(f'meta.{sd}', An, Bl, f'shin.{sd}')
            tt = Bl + A(0.005 * x, -toeL, -self.ball_z * 0.55)
            self.bone(f'toe.{sd}', Bl, tt, f'meta.{sd}')
            sick = g('sickle', False)
            sk0 = Bl + A(-0.047 * Ls * x, 0.012 * Ls, 0.016 * Ls)
            sk1 = sk0 + (A(-0.035 * Ls * x, -0.16 * Ls, 0.063 * Ls) if sick else A(-0.06 * Ls * x, -0.2 * Ls, -0.03 * Ls))
            self.bone(f'sickle.{sd}', sk0, sk1, f'meta.{sd}')
            self.add(Tube(f'thigh.{sd}', [H + A(-0.015 * x, 0.02, 0.005), lerp(H, K, 0.45) + A(0.01 * x, 0, 0), K],
                          np.array([0.28, 0.23, 0.13]) * Ls * gi, np.array([0.35, 0.28, 0.15]) * Ls * gi,
                          [f'thigh.{sd}', f'thigh.{sd}', f'shin.{sd}'], k=0.21 * Ls * gi))
            self.add(Tube(f'shin.{sd}', [K, lerp(K, An, 0.5), An], np.array([0.125, 0.093, 0.063]) * Ls * gi,
                          np.array([0.149, 0.105, 0.07]) * Ls * gi, [f'shin.{sd}', f'shin.{sd}', f'meta.{sd}'], k=0.093 * Ls))
            sa = math.degrees(math.atan2(An[1] - K[1], K[2] - An[2]))
            self.add(Ell(f'calf.{sd}', lerp(K, An, 0.36) + A(0, 0.035 * Ls, 0), np.array([0.098, 0.116, 0.256]) * Ls * gi, f'shin.{sd}',
                         k=0.08 * Ls, R=rot(pitch=sa)))
            self.add(Tube(f'meta.{sd}', [An, lerp(An, Bl, 0.5), Bl], np.array([0.056, 0.049, 0.051]) * Ls * g('foot_girth', gi),
                          np.array([0.063, 0.051, 0.051]) * Ls * g('foot_girth', gi), [f'meta.{sd}', f'meta.{sd}', f'toe.{sd}'], k=0.047 * Ls))
            self.add(Ell(f'pad.{sd}', Bl + A(0, -0.035 * Ls, -0.046 * Ls), np.array([0.084, 0.098, 0.051]) * Ls * g('foot_girth', gi), f'toe.{sd}', k=0.042 * Ls))
            tr = np.array([0.04, 0.03, 0.021]) * Ls * g('foot_girth', gi)
            tz = Bl[2] - 0.03 * Ls
            def toe(nm, sp, ln, bone):
                a = Bl + A(sp * 0.2 * x, -0.02 * Ls, -0.03 * Ls)
                b = Bl + A(sp * 0.6 * x, -ln * 0.55, -self.ball_z * 0.45)
                cc = Bl + A(sp * x, -ln, -self.ball_z * 0.6)
                self.add(Tube(f'{nm}.{sd}', [a, b, cc], tr, tr * 0.95, bone, k=0.028 * Ls))
                return cc, unit(cc - b)
            p3, d3 = toe('toe3', 0.005 * Ls, toeL, f'toe.{sd}')
            p4, d4 = toe('toe4', 0.12 * Ls, toeL * 0.8, f'toe.{sd}')
            cs = g('claw', 1.0)
            self.C.append(dict(base=p3, dir=d3 + A(0, 0, -0.25), L=0.116 * Ls * cs, r=0.019 * Ls * cs, curve=0.5, bone=f'toe.{sd}'))
            self.C.append(dict(base=p4, dir=d4 + A(0, 0, -0.3), L=0.098 * Ls * cs, r=0.016 * Ls * cs, curve=0.5, bone=f'toe.{sd}'))
            if sick:
                a = sk0; b = lerp(sk0, sk1, 0.5); cc = sk1
                self.add(Tube(f'toe2.{sd}', [a, b, cc], tr * 0.95, tr, f'sickle.{sd}', k=0.028 * Ls))
                self.C.append(dict(base=cc, dir=(0, -0.55, 1.0), L=0.28 * Ls * cs, r=0.026 * Ls * cs, curve=1.4, bone=f'sickle.{sd}', sickle=True))
            else:
                p2, d2 = toe('toe2', -0.1 * Ls, toeL * 0.75, f'sickle.{sd}')
                self.C.append(dict(base=p2, dir=d2 + A(0, 0, -0.3), L=0.09 * Ls * cs, r=0.016 * Ls * cs, curve=0.5, bone=f'sickle.{sd}'))
        self.Ls = Ls

    def arms_biped(self):
        g = self.g
        a = g('arm', 1.0) * self.Lb / 0.63; gi = g('arm_girth', 1.0)
        nf = g('fingers', 3)
        s = self.sp_at(0.93)
        for x in (1, -1):
            sd = 'L' if x > 0 else 'R'
            S0 = A(0.74 * self.W * x, s[1], s[2] - 0.27 * self.D)
            E = S0 + A(0.047 * x, 0.08, -0.19) * a
            Wr = E + A(-0.004 * x, -0.185, -0.04) * a
            Hd = Wr + A(-0.008 * x, -0.095, -0.085) * a
            self.bone(f'upperarm.{sd}', S0, E, 'chest'); self.bone(f'forearm.{sd}', E, Wr, f'upperarm.{sd}')
            self.bone(f'hand.{sd}', Wr, Hd, f'forearm.{sd}')
            self.add(Ell(f'shoulder.{sd}', S0 + A(-0.025 * x, 0.01, 0), np.array([0.05, 0.065, 0.06]) * a * gi, f'upperarm.{sd}', k=0.045 * a))
            self.add(Tube(f'upperarm.{sd}', [S0, lerp(S0, E, 0.5), E], np.array([0.036, 0.03, 0.024]) * a * gi, np.array([0.042, 0.033, 0.025]) * a * gi,
                          [f'upperarm.{sd}', f'upperarm.{sd}', f'forearm.{sd}'], k=0.03 * a))
            self.add(Tube(f'forearm.{sd}', [E, lerp(E, Wr, 0.5), Wr], np.array([0.023, 0.02, 0.016]) * a * gi, np.array([0.026, 0.021, 0.015]) * a * gi,
                          [f'forearm.{sd}', f'forearm.{sd}', f'hand.{sd}'], k=0.02 * a))
            spec = [(0.012, 0.0, 0.1), (0.0, -0.012, 0.115), (-0.012, -0.02, 0.085)][:nf]
            if nf == 2: spec = [(0.008, 0.0, 0.1), (-0.008, -0.012, 0.11)]
            fl = g('finger_len', 1.0); cs = g('hand_claw', 1.0)
            for j, (dx, dz, L) in enumerate(spec):
                L = L * fl
                b = Wr + A((dx - 0.004) * x, -0.06, -0.045 + dz * 0.5) * a
                c = b + A(dx * 0.3 * x, -L * 0.45, -L * 0.6 + dz) * a
                self.add(Tube(f'finger{j}.{sd}', [Wr, b, c], np.array([0.012, 0.008, 0.005]) * a * gi, np.array([0.012, 0.008, 0.005]) * a * gi, f'hand.{sd}', k=0.01 * a))
                d = unit(c - b)
                self.C.append(dict(base=tuple(c), dir=tuple(d), L=0.045 * a * cs, r=0.0055 * a * min(cs, 1.6), curve=0.9, bone=f'hand.{sd}'))
            if g('thumb_spike'):
                self.H.append(dict(base=Wr + A(-0.01 * x, -0.03, -0.02) * a, dir=(-0.3 * x, -0.6, 0.6), L=0.06 * a, r=0.012 * a, curve=0.2, bone=f'hand.{sd}'))

    # ------------------------------------------------------------------ bốn chân
    def legs_quad(self):
        g = self.g
        c = g('crouch', 1.0); gi = g('leg_girth', 1.5)
        rel = np.array(g('leg_rel', [0.42, 0.36, 0.16]))
        angs = [g('thigh_a', 12) * c, g('shin_a', -16) * c, g('meta_a', 18) * c]
        hx = g('hip_x', 0.8 * self.W)
        hj = A(hx, 0.02 * self.hz, self.hz - 0.04 * self.hz)
        bz = g('ball_z', 0.12)
        zs = sum(r * math.cos(math.radians(a)) for r, a in zip(rel, angs))
        s = hj[2] / (zs + bz * rel[0]); lens = rel * s; Ls = lens[0]
        self.ball_z = bz * Ls; self.Ls = Ls
        for x in (1, -1):
            sd = 'L' if x > 0 else 'R'
            H, K, An, Bl = self._leg_chain(hj * A(x, 1, 1), lens, angs, [0, 0, 0, 0])
            for p, dx in ((K, 0.04), (An, 0.035), (Bl, 0.03)): p[0] = (hx + dx * Ls) * x
            self.bone(f'thigh.{sd}', H, K, 'hips'); self.bone(f'shin.{sd}', K, An, f'thigh.{sd}')
            self.bone(f'meta.{sd}', An, Bl, f'shin.{sd}')
            self.bone(f'toe.{sd}', Bl, Bl + A(0, -0.25 * Ls, -self.ball_z * 0.5), f'meta.{sd}')
            self._limb_mesh(sd, x, H, K, An, Bl, Ls, gi, ('thigh', 'shin', 'meta', 'toe'), g('toes_h', 3), big=True)

    def legs_front(self):
        g = self.g
        c = g('crouch', 1.0); gi = g('arm_girth', g('leg_girth', 1.5) * 0.9)
        rel = np.array(g('front_rel', [0.45, 0.38, 0.14]))
        angs = [g('upper_a', -18) * c, g('fore_a', 12) * c, g('hand_a', 6) * c]
        s0 = self.sp_at(g('shoulder_f', 0.86))
        hx = g('shoulder_x', 0.78 * self.W)
        sj = A(hx, s0[1], s0[2] - g('shoulder_drop', 0.32) * self.D)
        bz = g('ball_z', 0.12)
        zs = sum(r * math.cos(math.radians(a)) for r, a in zip(rel, angs))
        s = sj[2] / (zs + bz * rel[0]); lens = rel * s; Ls = lens[0]
        self.Lf = Ls
        for x in (1, -1):
            sd = 'L' if x > 0 else 'R'
            H, K, An, Bl = self._leg_chain(sj * A(x, 1, 1), lens, angs, [0, 0, 0, 0])
            for p, dx in ((K, 0.03), (An, 0.03), (Bl, 0.03)): p[0] = (hx + dx * Ls) * x
            self.bone(f'upperarm.{sd}', H, K, 'chest'); self.bone(f'forearm.{sd}', K, An, f'upperarm.{sd}')
            self.bone(f'hand.{sd}', An, Bl, f'forearm.{sd}')
            self.bone(f'fingers.{sd}', Bl, Bl + A(0, -0.2 * Ls, -bz * Ls * 0.5), f'hand.{sd}')
            self.add(Ell(f'shoulder.{sd}', H + A(-0.08 * Ls * x, 0, 0.05 * Ls), np.array([0.3, 0.38, 0.36]) * Ls * gi, f'upperarm.{sd}', k=0.25 * Ls))
            self._limb_mesh(sd, x, H, K, An, Bl, Ls, gi, ('upperarm', 'forearm', 'hand', 'fingers'), g('toes_f', 3), big=False)

    def _limb_mesh(self, sd, x, H, K, An, Bl, Ls, gi, names, ntoes, big):
        g = self.g
        a, b, c_, d = [f'{n}.{sd}' for n in names]
        up = 1.0 if big else 0.85
        self.add(Tube(a, [H + A(-0.02 * Ls * x, 0.03 * Ls, 0.02 * Ls), lerp(H, K, 0.45), K], np.array([0.33, 0.27, 0.16]) * Ls * gi * up,
                      np.array([0.42, 0.33, 0.18]) * Ls * gi * up, [a, a, b], k=0.24 * Ls * gi))
        self.add(Tube(b, [K, lerp(K, An, 0.5), An], np.array([0.17, 0.14, 0.11]) * Ls * gi, np.array([0.19, 0.15, 0.115]) * Ls * gi,
                      [b, b, c_], k=0.12 * Ls))
        if big:
            sa = math.degrees(math.atan2(An[1] - K[1], K[2] - An[2]))
            self.add(Ell(f'calf.{sd}', lerp(K, An, 0.35) + A(0, 0.05 * Ls, 0), np.array([0.15, 0.17, 0.3]) * Ls * gi, b, k=0.1 * Ls, R=rot(pitch=sa)))
        fg = g('foot_girth', 1.0)
        self.add(Tube(c_, [An, lerp(An, Bl, 0.5), Bl], np.array([0.11, 0.1, 0.1]) * Ls * gi * fg, np.array([0.11, 0.1, 0.1]) * Ls * gi * fg,
                      [c_, c_, d], k=0.09 * Ls))
        # bàn chân như đệm: nở rộng sát đất
        pad = A(0.2, 0.22, 0.1) * Ls * gi * fg * g('pad', 1.0)
        self.add(Ell(f'pad.{sd}', Bl + A(0, -0.04 * Ls, -self.ball_z * 0.45), pad, d, k=0.08 * Ls))
        spread = np.linspace(-1, 1, ntoes) if ntoes > 1 else [0]
        for j, sp in enumerate(spread):
            ln = (0.2 - 0.05 * abs(sp)) * Ls * g('toe', 1.0)
            p0 = Bl + A(sp * 0.1 * Ls * x, -0.04 * Ls, -self.ball_z * 0.4)
            p1 = p0 + A(sp * 0.1 * Ls * x, -ln, -self.ball_z * 0.35)
            r = 0.06 * Ls * gi * fg
            self.add(Tube(f'digit{j}.{sd}{"h" if big else "f"}', [p0, lerp(p0, p1, 0.5), p1], [r, r * 0.9, r * 0.75], [r * 0.8, r * 0.7, r * 0.55], d, k=0.05 * Ls))
            self.C.append(dict(base=p1 - A(0, -0.01 * Ls, 0), dir=unit(p1 - p0) + A(0, 0, -0.35), L=0.07 * Ls * g('claw', 1.0),
                               r=0.05 * Ls * gi * fg, curve=0.15, bone=d, flat=0.45))

    # ------------------------------------------------------------------ thằn lằn bay: cánh màng, chân nhỏ
    def limbs_ptero(self):
        g = self.g
        sj = self.sp_at(0.95) + A(0, 0, -0.1 * self.D)
        span = g('span', 3.4); a = span / 3.4
        rel = np.array(g('wing_rel', [0.22, 0.3, 0.26, 0.46, 0.4])) * a
        sweep = g('sweep', 6)
        self.wing = {}
        for x in (1, -1):
            sd = 'L' if x > 0 else 'R'
            P = [A(0.6 * self.W * x, sj[1], sj[2])]
            dirs = [(1, 0.08, 0.04), (1, -0.1, 0.0), (1, -0.03, 0.0), (1, 0.12, 0.0), (1, 0.3, -0.02)]
            for L, d in zip(rel, dirs):
                d = unit(A(d[0] * x, d[1] + math.radians(sweep) * 0.5, d[2]))
                P.append(P[-1] + d * L)
            names = ['upperarm', 'forearm', 'hand', 'wing01', 'wing02']
            par = 'chest'
            for i, n in enumerate(names):
                self.bone(f'{n}.{sd}', P[i], P[i + 1], par); par = f'{n}.{sd}'
            rr = np.array([0.05, 0.035, 0.025, 0.018, 0.01]) * a * g('arm_girth', 1.0)
            for i, n in enumerate(names):
                r0, r1 = rr[i], (rr[i + 1] if i + 1 < len(rr) else rr[i] * 0.4)
                r0 = max(r0, 1.6 * self.vox); r1 = max(r1, 1.4 * self.vox)
                self.add(Tube(f'{n}.{sd}', [P[i], lerp(P[i], P[i + 1], 0.5), P[i + 1]], [r0, (r0 + r1) / 2, r1], [r0, (r0 + r1) / 2, r1],
                              f'{n}.{sd}', k=0.02 * a, side=(0, 1, 0)))
            self.add(Ell(f'shoulder.{sd}', P[0] + A(0.02 * x, 0, 0.01), np.array([0.07, 0.07, 0.06]) * a, f'upperarm.{sd}', k=0.04 * a))
            # ba ngón tay nhỏ có móng ở cổ tay
            for j in range(3):
                b0 = P[3]; d = unit(A(0.3 * x, -1, -0.3 + 0.2 * j))
                b1 = b0 + d * 0.05 * a
                self.add(Tube(f'pfinger{j}.{sd}', [b0, b1], [0.008 * a, 0.006 * a], [0.008 * a, 0.006 * a], f'hand.{sd}', k=0.006 * a))
                self.C.append(dict(base=b1, dir=d, L=0.025 * a, r=0.005 * a, curve=0.9, bone=f'hand.{sd}'))
            self.wing[sd] = P
        # chân sau nhỏ
        rel = np.array([0.2, 0.25, 0.09]) * a
        hx = 0.6 * self.W
        hj = A(hx, 0.02, self.hz - 0.02)
        angs = [25, -30, 20]
        zs = sum(r * math.cos(math.radians(an)) for r, an in zip(rel, angs))
        s = hj[2] / (zs + 0.08 * rel[0]); lens = rel * s; Ls = lens[0]
        self.ball_z = 0.08 * Ls; self.Ls = Ls
        for x in (1, -1):
            sd = 'L' if x > 0 else 'R'
            H, K, An, Bl = self._leg_chain(hj * A(x, 1, 1), lens, angs, [0, 0, 0, 0])
            for p in (K, An, Bl): p[0] = hx * x
            self.bone(f'thigh.{sd}', H, K, 'hips'); self.bone(f'shin.{sd}', K, An, f'thigh.{sd}')
            self.bone(f'meta.{sd}', An, Bl, f'shin.{sd}')
            self.bone(f'toe.{sd}', Bl, Bl + A(0, -0.25 * Ls, -self.ball_z * 0.5), f'meta.{sd}')
            gi = 1.0
            self.add(Tube(f'thigh.{sd}', [H, lerp(H, K, 0.5), K], np.array([0.25, 0.2, 0.13]) * Ls, np.array([0.28, 0.22, 0.14]) * Ls, [f'thigh.{sd}'] * 2 + [f'shin.{sd}'], k=0.12 * Ls))
            self.add(Tube(f'shin.{sd}', [K, lerp(K, An, 0.5), An], np.array([0.11, 0.08, 0.06]) * Ls, np.array([0.11, 0.08, 0.06]) * Ls, [f'shin.{sd}'] * 2 + [f'meta.{sd}'], k=0.05 * Ls))
            self.add(Tube(f'meta.{sd}', [An, Bl], np.array([0.06, 0.06]) * Ls, np.array([0.06, 0.06]) * Ls, [f'meta.{sd}', f'toe.{sd}'], k=0.04 * Ls))
            for j, sp in enumerate((-1, 0, 1)):
                p0 = Bl + A(sp * 0.04 * Ls * x, -0.02 * Ls, -0.03 * Ls); p1 = p0 + A(sp * 0.08 * Ls * x, -0.25 * Ls, -0.04 * Ls)
                self.add(Tube(f'ptoe{j}.{sd}', [p0, p1], [0.04 * Ls, 0.03 * Ls], [0.035 * Ls, 0.025 * Ls], f'toe.{sd}', k=0.02 * Ls))
                self.C.append(dict(base=p1, dir=unit(p1 - p0) + A(0, 0, -0.3), L=0.08 * Ls, r=0.016 * Ls, curve=0.6, bone=f'toe.{sd}'))
        self.membrane_spec = dict(span=span)

    def membrane(self, n_s=40, n_t=14):
        """Màng cánh: lưới phẳng từ sườn tới đầu ngón cánh. Trả về V, F, UV, trọng số (tên, ma trận)."""
        from sdf import chain_weights
        V, F, UV, side = [], [], [], []
        for x in (1, -1):
            sd = 'L' if x > 0 else 'R'
            P = self.wing[sd]
            seglen = np.linalg.norm(np.diff(P, axis=0), axis=1); cum = np.concatenate([[0], np.cumsum(seglen)]) / seglen.sum()
            body0 = A(0.55 * self.W * x, P[0][1] + 0.02, P[0][2])
            knee = np.array(self.B[f'shin.{sd}']['head'])
            base = len(V)
            for i in range(n_s + 1):
                s = i / n_s
                lead = np.array([np.interp(s, cum, P[:, d] if isinstance(P, np.ndarray) else np.array(P)[:, d]) for d in range(3)])
                if s < 1e-6: lead = body0
                # mép sau: từ đầu gối cong ra đầu cánh
                trail0 = knee + A(0.05 * x, 0.02, 0.02)
                tr = lerp(trail0, np.array(P[-1]), s ** 0.9)
                tr = tr + A(0, 0.12 * math.sin(math.pi * min(1, s * 1.05)) * (1 - s) ** 0.3 * self.membrane_spec['span'] / 3.4, 0)
                tr[2] = lerp(trail0[2], P[-1][2], s ** 0.6)
                for j in range(n_t + 1):
                    t = j / n_t
                    p = lerp(lead, tr, t)
                    V.append(p); UV.append((s * 0.5 + (0.5 if x < 0 else 0), t)); side.append(x)
            for i in range(n_s):
                for j in range(n_t):
                    a = base + i * (n_t + 1) + j
                    q = (a, a + 1, a + n_t + 2, a + n_t + 1)
                    F.append(q if x > 0 else q[::-1])
        V = np.array(V)
        segs = []
        for sd in 'LR':
            for n in ('upperarm', 'forearm', 'hand', 'wing01', 'wing02', 'thigh', 'shin'):
                b = self.B[f'{n}.{sd}']; segs.append((f'{n}.{sd}', b['head'], b['tail']))
        segs.append(('chest', self.B['chest']['head'], self.B['chest']['tail']))
        segs.append(('spine01', self.B['spine01']['head'], self.B['spine01']['tail']))
        W = chain_weights(V, segs, sigma=0.06 * self.membrane_spec['span'] / 3.4)
        names = list(W); M = np.stack([W[n] for n in names], 1)
        thr = -np.sort(-M, 1)[:, 3:4]; M = np.where(M >= thr, M, 0); M /= M.sum(1, keepdims=True)
        return V, F, np.array(UV), names, M

    # ------------------------------------------------------------------ đặc điểm riêng
    def top(self, u):
        v, rz, rx = self.sk(u); return v + rz

    def f_horn_nose(self, L=0.5, r=0.14, u=0.82, lean=0.25, curve=0.3):
        h = self.hh; v, rz, rx = self.sk(u * self.Lh)
        base = self.hp(u * self.Lh, v + rz * 0.85)
        self.add(Ell('nosehornboss', base, (r * h * 1.1, r * h * 1.6, r * h * 0.9), 'head', k=0.2 * h, R=rot(pitch=0)))
        self.H.append(dict(base=base, dir=self.hv(lean, 1), L=L * h, r=r * h, curve=curve, bend=self.hv(-1, 0), bone='head'))

    def f_horn_brow(self, L=1.2, r=0.16, spread=0.3, lean=0.55, curve=0.4, u=None):
        h = self.hh; ue = (u or self.eye_u / self.Lh + 0.02) * self.Lh; v, rz, rx = self.sk(ue)
        for x in (1, -1):
            base = self.hp(ue, v + rz * 0.85, rx * 0.5 * x)
            self.add(Ell(f'browboss{x}', base, (r * h, r * h * 1.2, r * h * 0.8), 'head', k=0.2 * h))
            self.H.append(dict(base=base, dir=self.hv(lean, 1, spread * x), L=L * h, r=r * h, curve=curve, bend=self.hv(1, -0.3), bone='head'))

    def f_carno_horns(self, L=0.45, r=0.2):
        h = self.hh; ue = self.eye_u + 0.02 * self.Lh; v, rz, rx = self.sk(ue)
        for x in (1, -1):
            base = self.hp(ue, v + rz * 0.8, rx * 0.6 * x)
            self.add(Ell(f'cboss{x}', base, (r * h * 1.2, r * h * 1.4, r * h), 'head', k=0.2 * h))
            self.H.append(dict(base=base, dir=self.hv(0.0, 0.5, 1.0 * x), L=L * h, r=r * h, curve=0.3, bend=self.hv(0, 1, 0), bone='head'))

    def f_lacrimal(self, s=0.25):
        h = self.hh; ue = self.eye_u - 0.04 * self.Lh; v, rz, rx = self.sk(ue)
        for x in (1, -1):
            self.add(Ell(f'lacr{x}', self.hp(ue - 0.02 * self.Lh, v + rz * 0.95, rx * 0.55 * x), (0.12 * h, 0.18 * h, s * h), 'head', k=0.06 * h), accent='accent')

    def f_nasal_blade(self, L=0.4):
        h = self.hh; u = 0.72 * self.Lh; v, rz, rx = self.sk(u)
        self.add(Ell('nblade', self.hp(u, v + rz + 0.12 * h), (max(0.07 * h, 1.4 * self.vox), 0.14 * self.Lh, L * h * 0.6), 'head', k=0.08 * h,
                     R=self._headR()), accent='accent')

    def _headR(self, pitch_extra=0.0):
        """Ma trận cục bộ: trục x ngang, y theo f, z theo up."""
        ang = math.degrees(math.atan2(-self.f[2], -self.f[1])) + pitch_extra
        return rot(pitch=ang)

    def f_frill(self, size=1.6, tilt=55, thick=0.12, spikes=0, spike_L=1.2, edge=True, u=-0.05):
        h = self.hh; L = self.Lh
        sz = size * h
        g_ = unit(self.up * math.cos(math.radians(tilt)) - self.f * math.sin(math.radians(tilt)))
        xh = A(1, 0, 0); n = unit(np.cross(g_, xh))
        c = self.hp(u * L, self.sk(0)[0] + self.sk(0)[1] * 0.2) + g_ * sz * 0.62
        R = np.stack([xh, n, g_], 1)
        t = max(thick * h, 2.6 * self.vox)
        self.add(Ell('frill', c, (sz * 1.0, t, sz * 0.85), 'head', k=0.25 * h, R=R), accent='frill')
        self.add(Ell('frillrim', c, (sz * 1.0, t * 1.35, sz * 0.85), 'head', k=0.1 * h, R=R))
        # gai mép diềm
        for k in range(13):
            th = math.radians(-15 + 210 * k / 12)
            rim = c + xh * sz * 0.98 * math.cos(th) + g_ * sz * 0.83 * math.sin(th)
            out = unit(xh * math.cos(th) / 1.0 + g_ * math.sin(th) / 0.85)
            big = spikes and 50 < math.degrees(th) < 130 + 0 * k
            if spikes and abs(math.degrees(th) - 90) < 75 and k % 2 == 0:
                self.H.append(dict(base=rim - out * 0.05 * h, dir=out + g_ * 0.3, L=spike_L * h * (0.7 + 0.3 * math.sin(th)), r=0.13 * h, curve=0.2, bend=-n, bone='head'))
            elif edge:
                self.H.append(dict(base=rim - out * 0.04 * h, dir=out, L=0.16 * h, r=0.09 * h, curve=0.0, bone='head'))

    def f_crest_dilo(self, height=0.6, length=0.55, gap=0.32):
        h = self.hh; L = self.Lh
        for x in (1, -1):
            u = 0.52 * L; v, rz, rx = self.sk(u)
            self.add(Ell(f'dcrest{x}', self.hp(u, v + rz + 0.18 * height * h, rx * gap * x), (max(0.05 * h, 1.3 * self.vox), length * L * 0.5, height * h),
                         'head', k=0.07 * h, R=self._headR(-4)), accent='accent')

    def f_crest_tube(self, length=1.3, r=0.28):
        h = self.hh; L = self.Lh
        v, rz, rx = self.sk(0.55 * L)
        pts = [self.hp(0.6 * L, v + rz * 0.5), self.hp(0.3 * L, self.top(0.3 * L) + 0.3 * h), self.hp(-0.15 * L, self.top(0.0) + 0.55 * h),
               self.hp(-0.15 * L - length * L * 0.55, self.top(0.0) + 0.7 * h), self.hp(-0.15 * L - length * L, self.top(0.0) + 0.75 * h)]
        rr = np.array([0.8, 1.0, 1.0, 0.95, 0.8]) * r * h
        self.add(Tube('ctube', pts, rr * 0.8, rr, 'head', k=0.12 * h), accent='accent')

    def f_crest_helmet(self, size=1.0, fwd=0.0):
        h = self.hh; L = self.Lh
        u = (0.32 + fwd) * L
        self.add(Ell('helmet', self.hp(u, self.top(u) + 0.35 * h * size), (0.42 * self.hw, 0.36 * L * size, 0.75 * h * size), 'head', k=0.18 * h,
                     R=self._headR(-15)), accent='accent')

    def f_hatchet(self, size=1.0):
        h = self.hh; L = self.Lh; u = 0.35 * L
        self.add(Ell('hatch', self.hp(u, self.top(u) + 0.5 * h * size), (0.3 * self.hw, 0.3 * L * size, 0.6 * h * size), 'head', k=0.15 * h, R=self._headR(25)), accent='accent')
        self.add(Ell('hatchspur', self.hp(-0.05 * L, self.top(0) + 0.5 * h * size), (0.22 * self.hw, 0.28 * L * size, 0.16 * h), 'head', k=0.1 * h, R=self._headR(-40)), accent='accent')

    def f_dome(self, size=1.0, knobs=True):
        h = self.hh; L = self.Lh; u = 0.16 * L
        c = self.hp(u, self.top(u) - 0.1 * h)
        self.add(Ell('dome', c, (0.95 * self.hw * size, 0.36 * L * size, 0.72 * h * size), 'head', k=0.2 * h), accent='dome')
        if knobs:
            for k in range(9):
                a = math.radians(-60 + 120 * k / 8)
                p = c + A(math.sin(a) * 0.9 * self.hw * size, 0, 0) - self.f * 0.32 * L * size * abs(math.cos(a)) * 0.8 - self.up * 0.1 * h
                self.H.append(dict(base=p, dir=unit(A(math.sin(a), 0, 0) - self.f * 0.8 + self.up * 0.2), L=0.22 * h, r=0.08 * h, curve=0.0, bone='head'))
            for x in (1, -1):
                self.H.append(dict(base=self.hp(0.8 * L, self.top(0.8 * L), 0.2 * self.hw * x), dir=self.hv(0.5, 1, 0.3 * x), L=0.14 * h, r=0.06 * h, curve=0.0, bone='head'))

    def f_casque(self, size=1.0):
        h = self.hh; L = self.Lh; u = 0.5 * L
        self.add(Ell('casque', self.hp(u, self.top(u) + 0.45 * h * size), (0.28 * self.hw, 0.3 * L, 0.6 * h * size), 'head', k=0.14 * h, R=self._headR(-10)), accent='accent')

    def f_nasal_dome(self, size=1.0):
        h = self.hh; L = self.Lh; u = 0.42 * L
        self.add(Ell('ndome', self.hp(u, self.top(u) + 0.2 * h * size), (0.7 * self.hw, 0.28 * L, 0.55 * h * size), 'head', k=0.2 * h))

    def f_ptero_crest(self, length=1.2, height=0.5, angle=12, front=False):
        h = self.hh; L = self.Lh
        us = [0.3 * L, 0.05 * L, -0.3 * length * L, -0.65 * length * L, -length * L]
        tz = math.tan(math.radians(angle))
        vs = [self.top(0.3 * L) - 0.2 * h] + [self.top(0) - 0.15 * h + (0.05 * L - u) * tz + height * h * k for u, k in zip(us[1:], (0.3, 0.5, 0.45, 0.2))]
        rz = np.array([0.4, 0.75, 0.85, 0.6, 0.15]) * height * h
        rx = np.maximum(np.array([0.5, 0.35, 0.2, 0.15, 0.1]) * self.hw, 1.6 * self.vox)
        self.add(Tube('pcrest', [self.hp(u, v) for u, v in zip(us, vs)], rx, rz, 'head', k=0.15 * h), accent='accent')
        if front:
            self.add(Ell('pcrestf', self.hp(0.45 * L, self.top(0.45 * L) + 0.3 * h), (max(0.05 * h, 1.4 * self.vox), 0.3 * L, 0.5 * h), 'head', k=0.08 * h, R=self._headR(0)), accent='accent')

    def _spine_path(self, f):
        """f: 0 = chóp đuôi ... dọc thân ... 1 = đầu cổ. Trả về (kind, local f)."""
        if f < 0.5: return 'tail', 1 - f / 0.5
        if f < 0.8: return 'torso', (f - 0.5) / 0.3
        return 'neck', (f - 0.8) / 0.2

    def f_sail(self, height=0.9, a=0.52, b=0.86, thick=0.05):
        """Buồm lưng (Spinosaurus): dải mỏng nổi từ sống lưng, cao nhất giữa lưng."""
        n = 22
        for k in range(n):
            f = a + (b - a) * (k + 0.5) / n
            kind, lf = self._spine_path(f)
            p, nrm, bone, U, T = self.surf(kind, lf, 0)
            q = (k + 0.5) / n
            prof = (math.sin(math.pi * q) ** 0.45) * (1 - 0.18 * math.sin(math.pi * q * 2) ** 2)
            hgt = height * self.hz * prof * 0.5
            self.add(Ell(f'sail{k}', p + U * hgt * 0.7, (max(thick * self.W, 1.8 * self.vox), (b - a) * self.extent * 0.6 / n * 2.6, hgt + 0.02),
                         bone, k=0.03 * self.hz, R=np.stack([A(1, 0, 0), T, U], 1)), accent='sail')

    def f_plates(self, n=17, size=0.42, a=0.3, b=0.9):
        """Hai hàng phiến xương so le dọc lưng (Stegosaurus)."""
        for k in range(n):
            f = a + (b - a) * k / (n - 1)
            kind, lf = self._spine_path(f)
            x = 1 if k % 2 == 0 else -1
            p, nrm, bone, U, T = self.surf(kind, lf, 14 * x)
            prof = math.sin(math.pi * (0.15 + 0.85 * (f - a) / (b - a))) ** 0.8
            hgt = size * self.hz * (0.35 + 0.65 * prof)
            Uo = unit(U + A(0.18 * x, 0, 0))
            R = np.stack([np.cross(T, Uo), T, Uo], 1)
            self.add(Ell(f'plate{k}', p + Uo * hgt * 0.5, (max(0.05 * self.W, 2.0 * self.vox), hgt * 0.42, hgt * 0.62), bone, k=0.02 * self.hz, R=R), accent='plate')

    def f_thagomizer(self, L=0.5, r=0.045):
        for f, th, ln in ((0.72, 60, 1.0), (0.84, 60, 0.85)):
            for x in (1, -1):
                p, nrm, bone, U, T = self.surf('tail', f, th * x)
                d = unit(nrm * 0.8 + T * 0.55 + U * 0.25)
                self.H.append(dict(base=p - nrm * 0.01, dir=d, L=L * self.hz * ln, r=r * self.hz, curve=0.15, bend=T, bone=bone))

    def f_spikes(self, where='shoulder', L=0.35, r=0.05, n=5, th=95, a=0.0, b=0.4, kind='torso'):
        """Gai nhọn hai bên sườn/vai/đuôi."""
        for k in range(n):
            f = a + (b - a) * (k / max(n - 1, 1))
            for x in (1, -1):
                p, nrm, bone, U, T = self.surf(kind, f, th * x)
                d = unit(nrm + T * 0.25 + U * 0.15)
                self.H.append(dict(base=p - nrm * 0.01, dir=d, L=L * self.hz, r=r * self.hz, curve=0.2, bend=T, bone=bone))

    def f_osteoderms(self, rows=(0, 25, 50, 75, 100), a=0.1, b=0.97, n=16, r=0.045, kinds=('tail', 'torso', 'neck')):
        """Giáp gù trên lưng (Ankylosaur, Nodosaur)."""
        for kind in kinds:
            rng = (0.0, 0.55) if kind == 'tail' else ((a, b) if kind == 'torso' else (0.0, 0.8))
            m = n if kind == 'torso' else n // 2
            for k in range(m):
                f = rng[0] + (rng[1] - rng[0]) * (k + 0.5) / m
                for th in rows:
                    for x in ((1, -1) if th else (1,)):
                        tt = th + (6 if k % 2 else -6) * (1 if th else 0)
                        p, nrm, bone, U, T = self.surf(kind, f, tt * x)
                        rr = r * self.hz * (0.6 if kind != 'torso' else 1.0)
                        R = np.stack([np.cross(T, nrm), T, nrm], 1)
                        self.add(Ell(f'os{kind}{k}_{th}_{x}', p, (rr, rr * 1.2, rr * 0.7), bone, k=0.015 * self.hz, R=R), accent='armor')

    def f_club(self, size=1.0):
        p, nrm, bone, U, T = self.surf('tail', 0.96, 0)
        r = 0.18 * self.hz * size
        self.add(Ell('club', self.TP[-1] + T * r * 0.2, (r * 1.15, r * 0.95, r * 0.55), 'tail10', k=0.04 * self.hz, R=np.stack([A(1, 0, 0), T, U], 1)), accent='armor')
        for x in (1, -1):
            self.add(Ell(f'clubk{x}', self.TP[-1] + A(r * 0.85 * x, 0, 0), (r * 0.6, r * 0.75, r * 0.45), 'tail10', k=0.05 * self.hz), accent='armor')

    def f_neck_spines(self, L=0.5):
        for k, f in enumerate(np.linspace(0.1, 0.85, 8)):
            for x in (1, -1):
                p, nrm, bone, U, T = self.surf('neck', f, 10 * x)
                self.H.append(dict(base=p, dir=unit(U + A(0.15 * x, 0, 0) - T * 0.3), L=L * self.hz * (1 - 0.4 * f), r=0.025 * self.hz, curve=0.3, bend=-T, bone=bone))

    def f_tail_vane(self, size=0.12):
        p, nrm, bone, U, T = self.surf('tail', 0.95, 0)
        self.add(Ell('vane', self.TP[-1] - T * size * 0.4, (max(0.01, 1.4 * self.vox), size * 0.8, size * 0.6), 'tail10', k=0.01, R=np.stack([A(1, 0, 0), T, U], 1)), accent='accent')

    def f_hump(self, size=0.2):
        p, nrm, bone, U, T = self.surf('torso', 0.35, 0)
        self.add(Ell('hump', p, (self.W * 0.6, self.Lb * 0.35, size * self.hz), bone, k=0.08 * self.hz))

    # ------------------------------------------------------------------ giao diện cho build.py
    def skeleton(self): return self.B
    def prims(self): return [p for p in self.P if p.op != 'sub'] + [p for p in self.P if p.op == 'sub']
    def eyes(self): return self.E
    def teeth(self): return self.T
    def claws(self): return self.C
    def horns(self): return self.H

    def skin_colors(self, V, N, vnoise, sstep):
        g = self.g; col_ = g('color', {})
        belly = hexlin(col_.get('belly', '#aa9a7c')); flank = hexlin(col_.get('flank', '#6f5a3c')); back = hexlin(col_.get('back', '#3e3729'))
        accent = hexlin(col_.get('accent', '#8a3a1a')); beakc = hexlin(col_.get('beak', '#2e2a26'))
        x, y, z = V[:, 0], V[:, 1], V[:, 2]; ax = np.abs(x); nz = N[:, 2]
        t1 = sstep(nz, -0.55, -0.05)[:, None]; t2 = sstep(nz, 0.1, 0.65)[:, None]
        col = belly * (1 - t1) + flank * t1
        col = col * (1 - t2) + back * t2
        n1 = vnoise(V, 6 / self.hz, 1)
        dorsal = sstep(nz, -0.15, 0.45)
        pat = g('pattern', 'stripes'); ps = g('pattern_s', 0.6); pf = g('pattern_f', 3.1) / self.hz
        if pat == 'stripes':
            m = sstep(np.sin(2 * np.pi * (y * pf + 0.22 * n1)), 0.25, 0.7) * dorsal
            col = col * (1 - ps * m[:, None])
        elif pat == 'spots':
            sp = vnoise(V, pf * 1.6, 7)
            m = sstep(sp, 0.25, 0.45) * sstep(nz, -0.3, 0.2)
            col = col * (1 - ps * m[:, None])
        elif pat == 'bands':
            m = sstep(np.sin(2 * np.pi * (y * pf + 0.1 * n1)), 0.4, 0.75) * (y > 0.1 * self.hz)
            col = col * (1 - ps * m[:, None])
        elif pat == 'saddle':
            m = sstep(np.sin(2 * np.pi * (y * pf * 0.5 + 0.3 * n1)), 0.1, 0.6) * sstep(nz, 0.0, 0.6)
            col = col * (1 - ps * m[:, None])
        elif pat == 'light_spots':
            sp = vnoise(V, pf * 1.8, 9)
            m = sstep(sp, 0.35, 0.5) * sstep(nz, -0.2, 0.4)
            col = col + (belly - col) * (ps * m[:, None])
        mo = vnoise(V, 22 / self.hz, 2) * 0.5 + vnoise(V, 3 / self.hz, 3) * 0.5
        col = col * (1 + 0.18 * mo)[:, None]
        low = 1 - sstep(z, 0.12 * self.hz, 0.3 * self.hz)
        if self.plan == 'ptero': low = low * 0
        col = col * (1 - low[:, None] * 0.5) + flank * 0.4 * low[:, None] * 0.5
        # vùng đầu (khung đầu)
        Q = V - self.N
        hu = Q @ self.f; hv = Q @ self.up
        L = self.Lh
        head = (hu > -0.08 * L) & (hu < L * 1.1) & (np.linalg.norm(Q, axis=1) < L * 1.6)
        sv = np.interp(hu, self.S['u'], self.S['v']); srz = np.interp(hu, self.S['u'], self.S['rz']); srx = np.interp(hu, self.S['u'], self.S['rx'])
        jv = np.interp(hu, self.J['u'], self.J['v']); jrz = np.interp(hu, self.J['u'], self.J['rz']); jrx = np.interp(hu, self.J['u'], self.J['rx'])
        if g('brow_accent', g('head_type', 'theropod') in ('theropod', 'croc', 'gator')):
            br = head * sstep(hv - sv, 0.0, 0.4 * self.hh) * (1 - sstep(np.abs(hu - self.eye_u), 0.1 * L, 0.25 * L)) * sstep(ax, 0.2 * self.hw, 0.5 * self.hw)
            col = col * (1 - br[:, None] * 0.7) + accent * br[:, None] * 0.7
        nH = N @ self.up
        # mỏ sừng
        smooth = np.zeros(len(V))
        if self.beak is not None:
            bk = head * sstep(hu, self.beak * L - 0.03 * L, self.beak * L + 0.03 * L) * ((hv > jv - jrz * 1.3))
            col = col * (1 - bk[:, None]) + beakc * bk[:, None]
            smooth = np.maximum(smooth, bk)
        # khoang miệng
        up_under = sv - srz; jaw_top = jv + jrz
        inm = head & (hu > 0.15 * L) & (hv > jaw_top - 2 * self.vox) & (hv < up_under + 2 * self.vox)
        palate = inm & (nH < -0.25) & (ax < srx * 0.8)
        floor = inm & (nH > 0.25) & (ax < jrx * 0.8)
        wet = (palate | floor).astype(float)
        col = col * (1 - wet[:, None]) + np.array([0.32, 0.07, 0.065]) * wet[:, None]
        # đặc điểm có màu nhấn
        for p, key in self.accents:
            d = p.dist(V)
            m = 1 - sstep(d, 0.5 * self.vox, 3.5 * self.vox)
            c = hexlin(col_.get(key, col_.get('accent', '#8a3a1a')))
            if key in ('armor', 'dome'):
                c = c * (1 + 0.25 * vnoise(V, 30 / self.hz, 11))[:, None]
            if key in ('frill', 'sail', 'plate', 'accent'):
                # vân loang trên diềm/buồm
                c = c * (1 + 0.35 * vnoise(V, 9 / self.hz, 13))[:, None] if np.ndim(c) == 1 else c
            col = col * (1 - m[:, None]) + c * m[:, None]
        scl = np.clip(np.maximum(sstep(nz, 0.55, 0.85) * (z > 0.8 * self.hz), low), 0, 1)
        scl = np.maximum(scl, head * sstep(nH, 0.5, 0.8))
        scl = scl * (1 - smooth)
        return np.clip(col, 0, 1), scl, np.maximum(wet, smooth * 0.6)

    # ------------------------------------------------------------------ máy ảnh & thông tin
    def views(self):
        B = np.array([b['head'] for b in self.B.values()] + [b['tail'] for b in self.B.values()])
        lo, hi = B.min(0), B.max(0)
        c = (lo + hi) / 2; ext = max(hi[1] - lo[1], hi[2] * 1.5, (hi[0] - lo[0]))
        k = ext / 3.1
        hc = self.hp(self.Lh * 0.45, 0)
        return {
            'side': (tuple(c + A(4.6 * k, -0.2 * k, 0) * 1.0 + A(0, 0, 0.25 * k)), tuple(A(0, c[1], hi[2] * 0.5)), 45, (900, 560)),
            'q34': (tuple(A(2.4 * k, c[1] - 3.0 * k, 1.6 * k)), tuple(A(0, c[1], hi[2] * 0.5)), 40, (900, 600)),
            'head': (tuple(hc + A(0.75, -0.7, 0.2) * self.Lh * 2.2), tuple(hc), 55, (700, 600)),
            'front': (tuple(A(0, lo[1] - 2.6 * k, hi[2] * 0.7)), tuple(A(0, c[1], hi[2] * 0.5)), 50, (700, 700)),
            'sheet': (tuple(A(5.2 * k, c[1] - 0.9 * k, 1.3 * k)), tuple(A(0, c[1], hi[2] * 0.45)), 40, (420, 270)),
        }

    def length(self):
        B = np.array([b['head'] for b in self.B.values()] + [b['tail'] for b in self.B.values()])
        tip = self.hp(self.S['u'][-1], self.S['v'][-1])
        return float(max(B[:, 1].max(), self.TP[-1][1]) - min(B[:, 1].min(), tip[1]))
