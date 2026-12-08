"""Raptor (cỡ Utahraptor, dài ~3,1 m): hình khối, khung xương, chi tiết (mắt, răng, móng).
Hệ toạ độ Blender: z lên, mặt hướng -y (giống nhân vật người), mặt đất z = 0."""
import numpy as np
from sdf import Tube, Ell, mirror, rot

# ------------------------------------------------------------------ khung xương (đầu xương, đuôi xương, cha)
TAIL_Y = [0.06, 0.26, 0.46, 0.66, 0.86, 1.06, 1.26, 1.46, 1.64, 1.80, 1.93]
TAIL_Z = [0.985, 0.985, 0.975, 0.965, 0.95, 0.935, 0.92, 0.905, 0.89, 0.878, 0.87]


def skeleton():
    B = {}
    def b(n, h, t, p=None, deform=True): B[n] = dict(head=h, tail=t, parent=p, deform=deform)
    b('root', (0, 0, 0), (0, -0.25, 0), None, False)
    b('hips', (0, 0.06, 0.985), (0, -0.16, 0.99), 'root')
    b('spine01', (0, -0.16, 0.99), (0, -0.34, 1.0), 'hips')
    b('spine02', (0, -0.34, 1.0), (0, -0.52, 1.02), 'spine01')
    b('chest', (0, -0.52, 1.02), (0, -0.63, 1.07), 'spine02')
    b('neck01', (0, -0.63, 1.07), (0, -0.73, 1.16), 'chest')
    b('neck02', (0, -0.73, 1.16), (0, -0.81, 1.25), 'neck01')
    b('neck03', (0, -0.81, 1.25), (0, -0.87, 1.31), 'neck02')
    b('head', (0, -0.87, 1.31), (0, -1.31, 1.26), 'neck03')
    b('jaw', (0, -0.895, 1.235), (0, -1.29, 1.2), 'head')
    prev = 'hips'
    for i in range(10):
        n = f'tail{i + 1:02d}'
        b(n, (0, TAIL_Y[i], TAIL_Z[i]), (0, TAIL_Y[i + 1], TAIL_Z[i + 1]), prev); prev = n
    for s, x in (('L', 1), ('R', -1)):
        b(f'thigh.{s}', (0.135 * x, 0.03, 0.965), (0.185 * x, -0.2, 0.6), 'hips')
        b(f'shin.{s}', (0.185 * x, -0.2, 0.6), (0.175 * x, 0.08, 0.215), f'thigh.{s}')
        b(f'meta.{s}', (0.175 * x, 0.08, 0.215), (0.168 * x, -0.02, 0.048), f'shin.{s}')
        b(f'toe.{s}', (0.168 * x, -0.02, 0.048), (0.17 * x, -0.2, 0.022), f'meta.{s}')
        b(f'sickle.{s}', (0.148 * x, -0.015, 0.055), (0.132 * x, -0.085, 0.082), f'meta.{s}')
        b(f'upperarm.{s}', (0.125 * x, -0.57, 0.985), (0.172 * x, -0.49, 0.795), 'chest')
        b(f'forearm.{s}', (0.172 * x, -0.49, 0.795), (0.168 * x, -0.675, 0.755), f'upperarm.{s}')
        b(f'hand.{s}', (0.168 * x, -0.675, 0.755), (0.16 * x, -0.77, 0.67), f'forearm.{s}')
    return B


# ------------------------------------------------------------------ hình khối
def _trunk():
    # đuôi (từ chóp vào), thân, cổ: một ống liền
    ys = [1.95, 1.78, 1.58, 1.36, 1.12, 0.88, 0.64, 0.42, 0.22]
    zs = [0.868, 0.876, 0.89, 0.905, 0.925, 0.945, 0.962, 0.975, 0.98]
    rx = [0.010, 0.019, 0.03, 0.043, 0.057, 0.072, 0.09, 0.108, 0.124]
    rz = [0.012, 0.023, 0.036, 0.051, 0.067, 0.085, 0.105, 0.126, 0.145]
    bones = ['tail10', 'tail09', 'tail08', 'tail06', 'tail05', 'tail04', 'tail03', 'tail02', 'tail01']
    # thân: lưng thẳng, bụng sâu (tâm thấp hơn sống lưng)
    ys += [0.04, -0.16, -0.36, -0.52, -0.62]
    zs += [0.952, 0.922, 0.922, 0.952, 1.0]
    rx += [0.135, 0.172, 0.166, 0.142, 0.112]
    rz += [0.158, 0.207, 0.2, 0.162, 0.125]
    bones += ['hips', 'spine01', 'spine02', 'chest', 'chest']
    # cổ chữ S
    ys += [-0.69, -0.765, -0.83, -0.87]
    zs += [1.1, 1.185, 1.265, 1.318]
    rx += [0.088, 0.076, 0.07, 0.072]
    rz += [0.098, 0.082, 0.076, 0.08]
    bones += ['neck01', 'neck02', 'neck03', 'head']
    return Tube('trunk', [(0, y, z) for y, z in zip(ys, zs)], rx, rz, bones)


SKULL = dict(  # y, tâm z, rx, rz
    y=[-0.85, -0.915, -0.99, -1.07, -1.15, -1.23, -1.30],
    z=[1.335, 1.34, 1.33, 1.312, 1.295, 1.28, 1.268],
    rx=[0.075, 0.082, 0.066, 0.05, 0.04, 0.032, 0.021],
    rz=[0.09, 0.092, 0.084, 0.072, 0.062, 0.051, 0.035])
# hàm dưới: khe miệng ≥ 12 mm (2 ô lưới) để môi trên/dưới tách hẳn
JAW = dict(
    y=[-0.895, -0.98, -1.07, -1.15, -1.23, -1.29],
    z=[1.208, 1.19, 1.189, 1.187, 1.186, 1.196],
    rx=[0.068, 0.056, 0.044, 0.035, 0.028, 0.019],
    rz=[0.05, 0.044, 0.036, 0.03, 0.025, 0.018])


def _interp(spec, y, key):
    ys = spec['y'][::-1]; vs = spec[key][::-1]
    return float(np.interp(y, ys, vs))


def _head():
    P = []
    P.append(Tube('skull', [(0, y, z) for y, z in zip(SKULL['y'], SKULL['z'])], SKULL['rx'], SKULL['rz'], 'head', k=0.045))
    # má / cơ hàm phồng hai bên sau mắt
    for x in (1, -1):
        P.append(Ell(f'cheek{x}', (0.055 * x, -0.915, 1.30), (0.038, 0.055, 0.04), 'head', k=0.025))
        P.append(Ell(f'brow{x}', (0.052 * x, -0.99, 1.392), (0.013, 0.05, 0.009), 'head', k=0.014, R=rot(yaw=-6 * x, pitch=-6)))
        P.append(Ell(f'snoutridge{x}', (0.024 * x, -1.15, 1.348), (0.01, 0.11, 0.008), 'head', k=0.014, R=rot(pitch=10)))
    # hàm dưới hợp cứng (để có khe miệng thật), sau đó cơ góc hàm nối mềm
    P.append(Tube('jaw', [(0, y, z) for y, z in zip(JAW['y'], JAW['z'])], JAW['rx'], JAW['rz'], 'jaw', op='hard'))
    for x in (1, -1):
        P.append(Ell(f'jawmuscle{x}', (0.056 * x, -0.905, 1.252), (0.032, 0.045, 0.03), 'jaw', k=0.018))
    # khoét: hốc mắt, hõm trước hốc mắt, lỗ mũi
    for x in (1, -1):
        P.append(Ell(f'orbit{x}', (0.068 * x, -0.985, 1.36), (0.022, 0.025, 0.021), 'head', k=0.008, op='sub'))
        P.append(Ell(f'antorb{x}', (0.058 * x, -1.065, 1.31), (0.012, 0.036, 0.02), 'head', k=0.012, op='sub', R=rot(pitch=-8)))
        P.append(Ell(f'nostril{x}', (0.03 * x, -1.268, 1.29), (0.007, 0.012, 0.006), 'head', k=0.004, op='sub', R=rot(yaw=-20 * x)))
    return P


def _leg(x):
    s = 'L' if x > 0 else 'R'
    P = []
    P.append(Tube(f'thigh.{s}', [(0.12 * x, 0.05, 0.97), (0.16 * x, -0.06, 0.8), (0.185 * x, -0.2, 0.6)],
                  [0.12, 0.1, 0.056], [0.15, 0.12, 0.064], [f'thigh.{s}', f'thigh.{s}', f'shin.{s}'], k=0.09))
    P.append(Tube(f'shin.{s}', [(0.185 * x, -0.2, 0.6), (0.18 * x, -0.06, 0.4), (0.175 * x, 0.08, 0.215)],
                  [0.054, 0.04, 0.027], [0.064, 0.045, 0.03], [f'shin.{s}', f'shin.{s}', f'meta.{s}'], k=0.04))
    # cơ bắp chân phía sau ống chân (ống chân nghiêng ~36° ra sau)
    P.append(Ell(f'calf.{s}', (0.182 * x, -0.085, 0.46), (0.042, 0.05, 0.11), f'shin.{s}', k=0.035, R=rot(pitch=36)))
    P.append(Tube(f'meta.{s}', [(0.175 * x, 0.08, 0.215), (0.17 * x, 0.03, 0.13), (0.168 * x, -0.02, 0.048)],
                  [0.024, 0.021, 0.022], [0.027, 0.022, 0.022], [f'meta.{s}', f'meta.{s}', f'toe.{s}'], k=0.02))
    P.append(Ell(f'pad.{s}', (0.17 * x, -0.035, 0.028), (0.036, 0.042, 0.022), f'toe.{s}', k=0.018))
    # ngón III (giữa), IV (ngoài), II (móng liềm, nhấc lên)
    P.append(Tube(f'toe3.{s}', [(0.166 * x, -0.03, 0.035), (0.168 * x, -0.12, 0.025), (0.17 * x, -0.19, 0.019)],
                  [0.017, 0.013, 0.009], [0.016, 0.012, 0.009], f'toe.{s}', k=0.012))
    P.append(Tube(f'toe4.{s}', [(0.182 * x, -0.03, 0.034), (0.205 * x, -0.1, 0.022), (0.218 * x, -0.15, 0.017)],
                  [0.015, 0.011, 0.008], [0.014, 0.011, 0.008], f'toe.{s}', k=0.012))
    P.append(Tube(f'toe2.{s}', [(0.15 * x, -0.02, 0.05), (0.138 * x, -0.06, 0.07), (0.133 * x, -0.085, 0.08)],
                  [0.015, 0.012, 0.01], [0.016, 0.013, 0.01], f'sickle.{s}', k=0.012))
    return P


def _arm(x):
    s = 'L' if x > 0 else 'R'
    P = []
    P.append(Ell(f'shoulder.{s}', (0.1 * x, -0.56, 0.985), (0.05, 0.065, 0.06), f'upperarm.{s}', k=0.045))
    P.append(Tube(f'upperarm.{s}', [(0.125 * x, -0.57, 0.985), (0.152 * x, -0.53, 0.89), (0.172 * x, -0.49, 0.795)],
                  [0.036, 0.03, 0.024], [0.042, 0.033, 0.025], [f'upperarm.{s}', f'upperarm.{s}', f'forearm.{s}'], k=0.03))
    P.append(Tube(f'forearm.{s}', [(0.172 * x, -0.49, 0.795), (0.17 * x, -0.58, 0.775), (0.168 * x, -0.675, 0.755)],
                  [0.023, 0.02, 0.016], [0.026, 0.021, 0.015], [f'forearm.{s}', f'forearm.{s}', f'hand.{s}'], k=0.02))
    # ba ngón tay dài
    for j, (dx, dz, L) in enumerate(((0.012, 0.0, 0.1), (0.0, -0.012, 0.115), (-0.012, -0.02, 0.085))):
        a = np.array([0.168 * x, -0.675, 0.755])
        b = a + np.array([(dx - 0.004) * x, -0.06, -0.045 + dz * 0.5])
        c = b + np.array([dx * 0.3 * x, -L * 0.45, -L * 0.6 + dz])
        P.append(Tube(f'finger{j}.{s}', [a, b, c], [0.012, 0.008, 0.005], [0.012, 0.008, 0.005], f'hand.{s}', k=0.01))
    return P


def prims():
    B = skeleton()
    tr = _trunk()
    names = ['hips', 'spine01', 'spine02', 'chest', 'neck01', 'neck02', 'neck03'] + [f'tail{i:02d}' for i in range(1, 11)]
    tr.chain = [(n, B[n]['head'], B[n]['tail']) for n in names]
    tr.chain_sigma = 0.035
    P = [tr]
    for x in (1, -1):
        P += _leg(x)
    for x in (1, -1):
        P += _arm(x)
    P += _head()
    # sub phải đứng sau mọi phần add
    return [p for p in P if p.op != 'sub'] + [p for p in P if p.op == 'sub']


# ------------------------------------------------------------------ chi tiết rời
def eyes():
    return [dict(side=x, c=(0.058 * x, -0.985, 1.36), r=0.02) for x in (1, -1)]


def teeth():
    """Răng hàm trên và dưới mỗi bên: vị trí gốc, hướng, chiều dài, bán kính gốc, xương."""
    T = []
    for x in (1, -1):
        for i, y in enumerate(np.linspace(-1.285, -0.965, 15)):
            cz = _interp(SKULL, y, 'z'); rz = _interp(SKULL, y, 'rz'); rx = _interp(SKULL, y, 'rx')
            front = (y + 0.965) / -0.32       # 1 ở mõm, 0 ở góc miệng
            L = 0.012 + 0.012 * np.sin(np.clip(front, 0, 1) * np.pi * 0.85)
            base = np.array([rx * 0.72 * x, y, cz - rz * 0.86])
            T.append(dict(base=base, dir=np.array([0.05 * x, 0.18, -1.0]), L=L, r=0.0042 + 0.002 * front, bone='head'))
        for i, y in enumerate(np.linspace(-1.275, -0.99, 13)):
            cz = _interp(JAW, y, 'z'); rz = _interp(JAW, y, 'rz'); rx = _interp(JAW, y, 'rx')
            front = (y + 0.99) / -0.285
            L = 0.01 + 0.009 * np.sin(np.clip(front, 0, 1) * np.pi * 0.85)
            base = np.array([rx * 0.7 * x, y, cz + rz * 0.82])
            T.append(dict(base=base, dir=np.array([0.05 * x, 0.15, 1.0]), L=L, r=0.0038 + 0.0016 * front, bone='jaw'))
    return T


def claws():
    """Móng: gốc, hướng, chiều dài, bán kính, độ cong, xương."""
    C = []
    for x in (1, -1):
        s = 'L' if x > 0 else 'R'
        C.append(dict(base=(0.17 * x, -0.19, 0.02), dir=(0.02 * x, -1, -0.25), L=0.05, r=0.008, curve=0.5, bone=f'toe.{s}'))
        C.append(dict(base=(0.218 * x, -0.15, 0.018), dir=(0.25 * x, -1, -0.3), L=0.042, r=0.007, curve=0.5, bone=f'toe.{s}'))
        # móng liềm lớn dựng đứng
        C.append(dict(base=(0.133 * x, -0.085, 0.082), dir=(0, -0.55, 1.0), L=0.12, r=0.011, curve=1.4, bone=f'sickle.{s}', sickle=True))
        for j, (dx, dz, L) in enumerate(((0.012, 0.0, 0.1), (0.0, -0.012, 0.115), (-0.012, -0.02, 0.085))):
            a = np.array([0.168 * x, -0.675, 0.755]); b = a + np.array([(dx - 0.004) * x, -0.06, -0.045 + dz * 0.5])
            c = b + np.array([dx * 0.3 * x, -L * 0.45, -L * 0.6 + dz])
            d = (c - b) / np.linalg.norm(c - b)
            C.append(dict(base=tuple(c), dir=tuple(d), L=0.045, r=0.0055, curve=0.9, bone=f'hand.{s}'))
    return C


# ------------------------------------------------------------------ màu da (theo đỉnh, tuyến tính) + mặt nạ vảy lớn / miệng ướt
def skin_colors(V, N, vnoise, sstep):
    x, y, z = V[:, 0], V[:, 1], V[:, 2]; ax = np.abs(x); nz = N[:, 2]
    belly = np.array([0.40, 0.32, 0.20]); flank = np.array([0.15, 0.10, 0.05]); back = np.array([0.048, 0.038, 0.022])
    t1 = sstep(nz, -0.55, -0.05)[:, None]; t2 = sstep(nz, 0.1, 0.65)[:, None]
    col = belly * (1 - t1) + flank * t1
    col = col * (1 - t2) + back * t2
    # sọc ngang trên lưng, cổ sau và đuôi
    n1 = vnoise(V, 6, 1)
    dorsal = sstep(nz, -0.15, 0.45) * (y > -0.8) * (z > 0.55)
    stripe = sstep(np.sin(2 * np.pi * (y * 3.1 + 0.22 * n1)), 0.25, 0.7) * dorsal
    col = col * (1 - 0.65 * stripe[:, None])
    # đốm loang nhỏ + biến thiên rộng
    m = vnoise(V, 22, 2) * 0.5 + vnoise(V, 3, 3) * 0.5
    col = col * (1 + 0.18 * m)[:, None]
    # chân dưới, bàn chân: xám nâu, vảy lớn
    low = 1 - sstep(z, 0.18, 0.34)
    col = col * (1 - low[:, None] * 0.6) + np.array([0.07, 0.06, 0.05]) * low[:, None] * 0.6
    # đầu: mảng đỏ gỉ quanh gờ mày và sau mắt, sống mõm sẫm
    sk_c = np.interp(y, SKULL['y'][::-1], SKULL['z'][::-1])
    sk_rz = np.interp(y, SKULL['y'][::-1], SKULL['rz'][::-1]); sk_rx = np.interp(y, SKULL['y'][::-1], SKULL['rx'][::-1])
    head = (y < -0.86).astype(float)
    brow = head * sstep(z - sk_c, 0.0, 0.035) * (1 - sstep(np.abs(y + 0.97), 0.05, 0.11)) * sstep(ax, 0.02, 0.045)
    col = col * (1 - brow[:, None] * 0.75) + np.array([0.22, 0.055, 0.02]) * brow[:, None] * 0.75
    lips = head * (1 - sstep(np.abs(z - (sk_c - sk_rz)), 0.0, 0.012)) * (y < -0.9)
    col = col * (1 - lips[:, None] * 0.3) + np.array([0.2, 0.14, 0.09]) * lips[:, None] * 0.3
    # khoang miệng: vòm trên (pháp tuyến chúc xuống) và sàn hàm dưới (pháp tuyến hướng lên) nằm trong khe miệng
    jw_c = np.interp(y, JAW['y'][::-1], JAW['z'][::-1]); jw_rz = np.interp(y, JAW['y'][::-1], JAW['rz'][::-1])
    jw_rx = np.interp(y, JAW['y'][::-1], JAW['rx'][::-1])
    up_under = sk_c - sk_rz; jaw_top = jw_c + jw_rz
    inmouth = (y < -0.93) & (z > jaw_top - 0.012) & (z < up_under + 0.012)
    palate = inmouth & (nz < -0.25) & (ax < sk_rx * 0.78)
    floor = inmouth & (nz > 0.25) & (ax < jw_rx * 0.78)
    wet = (palate | floor).astype(float)
    mouth = np.array([0.32, 0.07, 0.065])
    col = col * (1 - wet[:, None]) + mouth * wet[:, None]
    # vảy lớn: sống lưng, mặt trên mõm, bàn chân
    scl = np.clip(np.maximum(sstep(nz, 0.55, 0.85) * (z > 0.8), low), 0, 1)
    scl = np.maximum(scl, head * sstep(nz, 0.5, 0.8))
    return np.clip(col, 0, 1), scl, wet


SHOTS = {  # tên ảnh: (hoạt ảnh, khung, góc máy)
    'stand': (None, 1, 'q34'), 'face': (None, 1, 'head'), 'side': (None, 1, 'side'),
    'walk': ('walk', 8, 'side'), 'run': ('run', 5, 'side'), 'pounce': ('pounce', 18, 'q34'),
    'roar': ('roar', 30, 'head'), 'eat': ('eat', 40, 'q34'), 'sleep': ('sleep', 1, 'q34'), 'dead': ('dead', 40, 'q34'),
}
