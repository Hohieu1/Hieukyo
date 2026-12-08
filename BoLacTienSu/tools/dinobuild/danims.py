"""Hoạt ảnh khủng long đi hai chân (raptor): đứng, đi, chạy, cắn, vồ, ăn, gầm, ngủ, chết, bị thương.
Quy ước: P[xương] = phép quay theo trục khung xương lúc nghỉ, cộng dồn cha → con (giống bộ dựng người).
Mặt hướng -y; trái = +x. Bàn chân đặt bằng IK hai đoạn (đùi, ống chân) + cổ chân nhắm tới bàn chân."""
import bpy, math
from mathutils import Vector, Quaternion

D2R = math.pi / 180
FPS = 30


def Q(axis, deg):
    return Quaternion(Vector(axis).normalized(), deg * D2R)


def pitch(deg): return Q((1, 0, 0), deg)     # + : mõm chúi xuống / cúi
def yaw(deg): return Q((0, 0, 1), deg)       # + : quay sang trái (+x)
def roll(deg): return Q((0, 1, 0), deg)


def smooth(t): t = max(0.0, min(1.0, t)); return t * t * (3 - 2 * t)


def seg(t, keys):
    """Nội suy mượt giữa các mốc [(t, giá trị)]."""
    if t <= keys[0][0]: return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            u = smooth((t - t0) / max(t1 - t0, 1e-6))
            return v0 + (v1 - v0) * u
    return keys[-1][1]


def wave(t, n=1, ph=0.0): return math.sin(2 * math.pi * (n * t + ph))


_R = None   # khung xương đang dựng (cho neck(), SV())


def SV(v):
    """Véc-tơ dời theo cỡ con vật (số liệu gốc là của raptor)."""
    return Vector(v) * _R.S


class Rig:
    def __init__(self, arm):
        global _R
        _R = self
        self.arm = arm
        B = arm.data.bones
        self.rest = {b.name: b.matrix_local.to_quaternion() for b in B}
        self.dir = {b.name: (b.tail_local - b.head_local).normalized() for b in B}
        self.tails = sorted(b.name for b in B if b.name.startswith('tail'))
        self.necks = sorted(b.name for b in B if b.name.startswith('neck'))
        self.bones = [b.name for b in B]
        self.ball = {s: B[f'meta.{s}'].tail_local.copy() for s in 'LR' if f'meta.{s}' in B}
        L = lambda n: (B[n].tail_local - B[n].head_local).length
        # tỉ lệ so với raptor (tổng chân 1,10)
        self.S = (L('thigh.L') + L('shin.L') + L('meta.L')) / 1.10 if 'thigh.L' in B else 1.0
        self.hz = B['hips'].head_local.z
        self.W = arm.get('W', 0.17); self.D = arm.get('D', 0.2)

    def fk(self, P, root_loc, bone, root_rot=None):
        chain = []
        b = self.arm.data.bones[bone]
        while b: chain.append(b); b = b.parent
        chain.reverse()
        rr = root_rot or Quaternion()
        pos = chain[0].head_local + Vector(root_loc or (0, 0, 0))
        acc = rr @ P.get(chain[0].name, Quaternion())
        for prev, b in zip(chain, chain[1:]):
            pos = pos + acc @ (b.head_local - prev.head_local)
            acc = acc @ P.get(b.name, Quaternion())
        return pos, acc

    def parent_acc(self, P, root_loc, bone):
        par = self.arm.data.bones[bone].parent
        pos, acc = self.fk(P, root_loc, par.name)
        return acc

    def leg(self, P, root, s, ball, meta_tilt=0.0, toe_pitch=0.0, pole=None, names=None):
        """Đặt khớp đốt bàn (ball) vào toạ độ khung xương; meta_tilt: độ nghiêng đốt bàn ra sau (độ, + là gót nhấc cao);
        toe_pitch: gập ngón (độ, + là ngón chúc xuống)."""
        B = self.arm.data.bones
        th, sh, me, to, sk = [f'{n}.{s}' for n in (names or ('thigh', 'shin', 'meta', 'toe', 'sickle'))]
        for b in (th, sh, me, to, sk): P.pop(b, None)
        ball = Vector(ball)
        rest_meta = B[me].head_local - B[me].tail_local          # từ khớp bàn lên cổ chân
        ankle = ball + Q((1, 0, 0), -meta_tilt) @ rest_meta
        H, accp = self.fk(P, root, th)
        lu = (B[sh].head_local - B[th].head_local).length
        lf = (B[me].head_local - B[sh].head_local).length
        d = ankle - H; dist = min(d.length, (lu + lf) * 0.998); dn = d.normalized()
        sg = 1 if s == 'L' else -1
        pole = Vector(pole or (0.12 * sg, -1.0, 0.1)).normalized()
        cosA = max(-1, min(1, (lu * lu + dist * dist - lf * lf) / (2 * lu * dist)))
        A = math.acos(cosA)
        side = pole - dn * pole.dot(dn)
        if side.length < 1e-6: side = Vector((0, -1, 0))
        side.normalize()
        K = H + (dn * math.cos(A) + side * math.sin(A)) * lu
        W = H + dn * dist
        P[th] = (B[sh].head_local - B[th].head_local).rotation_difference(accp.inverted() @ (K - H))
        acc2 = accp @ P[th]
        P[sh] = (B[me].head_local - B[sh].head_local).rotation_difference(acc2.inverted() @ (W - K))
        acc3 = acc2 @ P[sh]
        ball2 = W + (ball - ankle)
        P[me] = (B[me].tail_local - B[me].head_local).rotation_difference(acc3.inverted() @ (ball2 - W))
        acc4 = acc3 @ P[me]
        # ngón chính: nằm theo hướng nghỉ, gập theo toe_pitch (trong khung thế giới)
        want = Q((1, 0, 0), toe_pitch) @ self.dir[to]
        P[to] = self.dir[to].rotation_difference(acc4.inverted() @ want)
        # ngón móng liềm luôn giữ dựng như lúc nghỉ
        if sk in B: P[sk] = self.dir[sk].rotation_difference(acc4.inverted() @ self.dir[sk])
        return W

    def arm_pose(self, P, s, up=0.0, fold=0.0, splay=0.0):
        sg = 1 if s == 'L' else -1
        P[f'upperarm.{s}'] = yaw(splay * sg) @ pitch(-up)
        P[f'forearm.{s}'] = pitch(fold)
        P[f'hand.{s}'] = pitch(fold * 0.6)


def write_action(R, name, nframes, fn, loop=True):
    arm = R.arm
    act = bpy.data.actions.new(name)
    arm.animation_data_create(); arm.animation_data.action = act
    for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
    last = nframes if loop else nframes - 1
    prev = {}
    for f in range(0, last + 1):
        t = (f % nframes) / nframes if loop else f / max(nframes - 1, 1)
        P, root, rrot = fn(t)
        for b in R.bones:
            pb = arm.pose.bones[b]
            q = (rrot or Quaternion()) if b == 'root' else P.get(b, Quaternion())
            rq = R.rest[b]
            L = rq.inverted() @ q @ rq
            if b in prev and prev[b].dot(L) < 0: L.negate()
            prev[b] = L.copy()
            pb.rotation_quaternion = L
            pb.keyframe_insert('rotation_quaternion', frame=f + 1)
        pb = arm.pose.bones['root']
        pb.location = R.rest['root'].inverted() @ Vector(root or (0, 0, 0))
        pb.keyframe_insert('location', frame=f + 1)
    act.use_fake_user = True
    arm.animation_data.action = None
    return act


# ------------------------------------------------------------------ các tư thế


def tail_wave(P, R, t, amp_yaw=0.0, amp_pitch=0.0, n=1, lag=0.08, base_pitch=0.0, base_yaw=0.0):
    """Đuôi: base_* là tổng độ cong cả đuôi (chia đều cho các đốt); amp_* là biên độ lắc ở chóp (độ)."""
    nb = len(R.tails)
    for i, b in enumerate(R.tails):
        k = (i + 1) / nb
        y = base_yaw / nb + amp_yaw * 0.25 * k * wave(t, n, -lag * i)
        p = base_pitch / nb + amp_pitch * 0.25 * k * wave(t, n, -lag * i + 0.25)
        P[b] = yaw(y) @ pitch(p)


def body(P, hip_pitch=0.0, hip_yaw=0.0, hip_roll=0.0, sp=(0, 0, 0), chest=0.0):
    P['hips'] = yaw(hip_yaw) @ pitch(hip_pitch) @ roll(hip_roll)
    P['spine01'] = pitch(sp[0]); P['spine02'] = pitch(sp[1]); P['chest'] = pitch(sp[2] + chest)


def neck(P, pitches=(0, 0, 0), yaws=(0, 0, 0), head_p=0.0, head_y=0.0, jaw=0.0, head_r=0.0):
    n = len(_R.necks)
    for i, b in enumerate(_R.necks):
        f = i / max(n - 1, 1) * 2
        k = 3 / n
        p = (pitches[0] + (pitches[1] - pitches[0]) * min(f, 1) + (pitches[2] - pitches[1]) * max(f - 1, 0)) * k
        y = (yaws[0] + (yaws[1] - yaws[0]) * min(f, 1) + (yaws[2] - yaws[1]) * max(f - 1, 0)) * k
        P[b] = yaw(y) @ pitch(p)
    P['head'] = yaw(head_y) @ pitch(head_p) @ roll(head_r)
    P['jaw'] = pitch(jaw)         # mở hàm: hàm dưới quay xuống


def idle(R, t):
    P = {}
    br = wave(t, 3)                                  # thở
    look = seg(t, [(0, 0), (0.2, 0), (0.32, 18), (0.55, 18), (0.67, -12), (0.85, -12), (1, 0)])
    tilt = seg(t, [(0, 0), (0.32, 6), (0.55, 6), (0.67, -4), (0.85, -4), (1, 0)])
    body(P, hip_pitch=0.6 * br, sp=(0.5 * br, 0.5 * br, -0.8 * br))
    neck(P, pitches=(-2 - br, 1, 2), yaws=(look * 0.25, look * 0.3, look * 0.25), head_p=2 + 1.5 * br, head_y=look * 0.2, head_r=tilt,
         jaw=2 + 2 * max(0, wave(t, 3, 0.1)))
    tail_wave(P, R, t, amp_yaw=10, amp_pitch=3, n=1, lag=0.06)
    for s in 'LR': R.arm_pose(P, s, up=2 * br, fold=4)
    root = SV((0, 0, -0.006 + 0.004 * br))
    for s in 'LR': R.leg(P, root, s, R.ball[s])
    return P, root, None


def gait(R, t, run=False):
    P = {}
    sl = (1.16 if run else 0.9) * R.S         # sải chân
    duty = 0.36 if run else 0.62              # tỉ lệ chạm đất
    lift = (0.22 if run else 0.13) * R.S
    lean = 9 if run else 2
    bob = (0.05 if run else 0.022)
    # mỗi chân lệch nửa chu kỳ
    feet = {}
    for s, ph in (('L', 0.0), ('R', 0.5)):
        p = (t + ph) % 1
        if p < duty:   # chạm đất: bàn chân lùi dần
            u = p / duty
            y = -sl / 2 + sl * u
            z = 0.0
            tilt = 12 - 42 * u ** 1.5          # đạp đất: đốt bàn dựng dần lên, gót nhấc
            toe = 0.0
        else:          # nhấc chân lên, đưa về trước
            u = (p - duty) / (1 - duty)
            y = sl / 2 - sl * smooth(u)
            z = lift * math.sin(math.pi * u) ** 1.2
            tilt = -30 + 42 * u + 55 * math.sin(math.pi * u)   # vung chân: cổ chân gập về sau
            toe = 40 * math.sin(math.pi * u)
        feet[s] = (y, z, tilt, toe)
    ph2 = 2 * t
    rz = (-bob * math.cos(2 * math.pi * ph2) - (0.08 if run else 0.015)) * R.S
    sway = (0.015 if not run else 0.01) * wave(t, 1) * R.S
    body(P, hip_pitch=lean + 1.5 * wave(t, 2, 0.1), hip_yaw=3 * wave(t, 1), hip_roll=(2.5 if not run else 1.5) * wave(t, 1, 0.25),
         sp=(-0.8 * wave(t, 2), -0.6 * wave(t, 2), -1.5 * wave(t, 2)), chest=-lean * 0.4)
    # cổ, đầu giữ thăng bằng (bù lại nhịp nhún và chúi người)
    hp = -lean * 0.8 + 2.5 * wave(t, 2, 0.15)
    neck(P, pitches=(-lean * 0.5 + (6 if run else 0), -1, -2), yaws=(-2.5 * wave(t, 1), -1.5 * wave(t, 1), -1 * wave(t, 1)),
         head_p=hp, head_y=-1.5 * wave(t, 1), jaw=(10 + 4 * wave(t, 2)) if run else 2)
    tail_wave(P, R, t, amp_yaw=16 if not run else 9, amp_pitch=5, n=1, lag=0.07, base_pitch=(-lean * 1.5))
    for s in 'LR':
        R.arm_pose(P, s, up=(10 if run else 3) + 3 * wave(t, 2), fold=(18 if run else 6))
    root = SV((sway, 0, rz))
    for s in 'LR':
        y, z, tilt, toe = feet[s]
        b = R.ball[s] + SV((0, y, z))
        R.leg(P, root, s, b, meta_tilt=tilt, toe_pitch=toe)
    return P, root, None


def walk(R, t): return gait(R, t, False)
def run(R, t): return gait(R, t, True)


def bite(R, t):
    P = {}
    back = seg(t, [(0, 0), (0.28, 1), (0.42, -1), (0.6, -0.8), (1, 0)])        # +: rụt lại, -: lao tới
    jaw = seg(t, [(0, 3), (0.28, 42), (0.42, 46), (0.47, 1), (0.62, 1), (0.75, 12), (1, 3)])
    body(P, hip_pitch=-3 * back + 4, sp=(2 * -back, 2 * -back, 3 * -back))
    neck(P, pitches=(-10 * back, -8 * back, -6 * back + 4), yaws=(0, 0, 0), head_p=-14 * back + 4, jaw=jaw,
         head_r=3 * seg(t, [(0.42, 0), (0.5, 1), (0.6, -1), (0.7, 0)]))
    tail_wave(P, R, t, amp_yaw=6, amp_pitch=6, base_pitch=10 * back)
    for s in 'LR': R.arm_pose(P, s, up=-12 * back + 6, fold=10 - 12 * back, splay=6 * max(0, -back))
    root = SV((0, 0.1 * back, -0.05 - 0.04 * max(0, -back)))
    for s in 'LR': R.leg(P, root, s, R.ball[s] + SV((0, -0.06 if s == 'L' else 0.06, 0)))
    return P, root, None


def pounce(R, t):
    """Thu người rồi bật lên đá móng liềm về trước (tại chỗ)."""
    P = {}
    crouch = seg(t, [(0, 0), (0.25, 1), (0.34, 0), (1, 0)])
    air = seg(t, [(0, 0), (0.3, 0), (0.42, 1), (0.62, 1), (0.74, 0), (1, 0)])
    land = seg(t, [(0, 0), (0.7, 0), (0.78, 1), (1, 0)])
    rz = -0.16 * crouch + 0.32 * air - 0.12 * land
    body(P, hip_pitch=10 * crouch - 5 * air + 6 * land, sp=(-1 * air, -1 * air, -2 * air))
    neck(P, pitches=(-6 * crouch + 8 * air, 2, 4 * air), head_p=-8 * crouch + 6 * air, jaw=6 + 36 * air)
    tail_wave(P, R, t, amp_yaw=5, amp_pitch=0, base_pitch=-6 * air + 10 * crouch)
    for s in 'LR': R.arm_pose(P, s, up=30 * air, fold=-25 * air + 15, splay=25 * air)
    root = SV((0, 0, rz))
    for s in 'LR':
        # bàn chân kéo lên trước khi trên không, móng liềm hướng tới con mồi
        b = R.ball[s] + SV((0, -0.42 * air - 0.05 * crouch, 0.42 * air))
        R.leg(P, root, s, b, meta_tilt=10 * crouch - 70 * air, toe_pitch=-30 * air)
    return P, root, None


def eat(R, t):
    P = {}
    down = seg(t, [(0, 0.85), (1, 0.85)])
    yank = seg(t, [(0, 0), (0.45, 0), (0.55, 1), (0.66, 0), (0.85, 0.6), (0.92, 0), (1, 0)])
    chew = max(0, wave(t, 4))
    body(P, hip_pitch=14 * down, sp=(6 * down, 5 * down, 4 * down))
    neck(P, pitches=(22 * down - 10 * yank, 18 * down - 8 * yank, 12 * down), yaws=(0, 4 * yank, 8 * yank),
         head_p=18 * down - 12 * yank, head_r=12 * yank, jaw=4 + 18 * chew * (1 - yank) + 10 * yank)
    tail_wave(P, R, t, amp_yaw=8, amp_pitch=2, base_pitch=-14 * down)
    for s in 'LR': R.arm_pose(P, s, up=-6, fold=4)
    root = SV((0, 0.04, -0.07 * down))
    for s in 'LR': R.leg(P, root, s, R.ball[s] + SV((0, 0.0 if s == 'L' else 0.12, 0)), meta_tilt=6 if s == 'L' else 14)
    return P, root, None


def roar(R, t):
    P = {}
    up = seg(t, [(0, 0), (0.18, 1), (0.85, 1), (1, 0)])
    jaw = seg(t, [(0, 3), (0.2, 4), (0.3, 52), (0.8, 50), (0.92, 4), (1, 3)])
    shake = 1.5 * wave(t, 18) * seg(t, [(0, 0), (0.3, 1), (0.8, 1), (0.9, 0)])
    body(P, hip_pitch=-4 * up, sp=(-2 * up, -2 * up, -3 * up))
    neck(P, pitches=(-9 * up, -6 * up, -2 * up), head_p=-4 * up + shake, head_r=shake, jaw=jaw + shake)
    tail_wave(P, R, t, amp_yaw=10, amp_pitch=3, base_pitch=12 * up)
    for s in 'LR': R.arm_pose(P, s, up=26 * up, fold=-10 * up + 6, splay=20 * up)
    root = SV((0, 0.05 * up, -0.03 * up))
    for s in 'LR': R.leg(P, root, s, R.ball[s] + SV((0, 0.08 if s == 'L' else -0.1, 0)), meta_tilt=4)
    return P, root, None


def sleep(R, t):
    """Nằm bụng sát đất, chân gập dưới thân, cổ cong sang bên, đầu tựa đất."""
    P = {}
    br = wave(t, 2)
    body(P, hip_pitch=-2 + 0.6 * br, sp=(1, 0.5 * br, 1 + 0.6 * br), hip_roll=4)
    neck(P, pitches=(16, 14, 6), yaws=(20, 24, 18), head_p=12, head_y=10, head_r=-8, jaw=1)
    for i, b in enumerate(R.tails):
        P[b] = yaw(9 + 0.5 * br) @ pitch(2.5 if i < 3 else 0.5)
    for s in 'LR': R.arm_pose(P, s, up=-20, fold=30)
    root = Vector((0, 0.06 * R.S, -(R.hz - 0.17 * R.S * R.D / 0.2 - 0.09 * R.S) + 0.004 * br * R.S))
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        b = R.ball[s]
        R.leg(P, root, s, Vector((b.x * 1.19, b.y - 0.26 * R.S, 0.03 * R.S)), meta_tilt=82, toe_pitch=-4, pole=(0.5 * sg, -1, 0.2))
    return P, root, None


def dead(R, t):
    """Ngã nghiêng sang phải rồi nằm im (không lặp)."""
    P = {}
    f = seg(t, [(0, 0), (0.55, 1), (0.66, 0.95), (0.75, 1), (1, 1)])
    body(P, hip_pitch=4 * f, sp=(2 * f, 2 * f, 3 * f))
    neck(P, pitches=(10 * f, 12 * f, 8 * f), yaws=(-10 * f, -12 * f, -8 * f), head_p=8 * f, jaw=4 + 26 * f, head_r=0)
    for i, b in enumerate(R.tails):
        P[b] = yaw(-3 * f) @ pitch(-2 * f if i < 4 else 1 * f)
    for s in 'LR': R.arm_pose(P, s, up=-10 * f, fold=40 * f)
    rot = roll(-86 * f)
    # nhấc thân để nằm nghiêng trên mặt đất (bán kính thân ~0,17 m)
    root = Vector((R.hz * f, 0, R.W * f))
    # chân duỗi thả lỏng (động học thuận)
    for s, k in (('L', 1.0), ('R', 0.6)):
        sg = 1 if s == 'L' else -1
        P[f'thigh.{s}'] = pitch(-25 * f * k) @ Q((0, 1, 0), 8 * f * sg)
        P[f'shin.{s}'] = pitch(35 * f * k)
        P[f'meta.{s}'] = pitch(-30 * f * k)
        P[f'toe.{s}'] = pitch(25 * f)
        if f'sickle.{s}' in R.bones: P[f'sickle.{s}'] = pitch(10 * f)
    if f < 1e-3:
        for s in 'LR': R.leg(P, Vector((0, 0, 0)), s, R.ball[s])
    return P, root, rot


def hurt(R, t):
    P = {}
    h = seg(t, [(0, 0), (0.15, 1), (0.5, 0.4), (1, 0)])
    body(P, hip_pitch=-5 * h, hip_roll=4 * h, sp=(-3 * h, -3 * h, -2 * h))
    neck(P, pitches=(-10 * h, -8 * h, -4 * h), yaws=(8 * h, 8 * h, 4 * h), head_p=-12 * h, jaw=4 + 30 * h, head_r=10 * h)
    tail_wave(P, R, t, amp_yaw=4, base_pitch=20 * h, base_yaw=-20 * h)
    for s in 'LR': R.arm_pose(P, s, up=18 * h, fold=-8 * h + 4, splay=12 * h)
    root = SV((0, 0.08 * h, -0.03 * h))
    for s in 'LR': R.leg(P, root, s, R.ball[s])
    return P, root, None


CLIPS = [  # tên, số khung, hàm, lặp
    ('idle', 120, idle, True), ('walk', 30, walk, True), ('run', 17, run, True),
    ('bite', 30, bite, True), ('pounce', 36, pounce, True), ('eat', 90, eat, True),
    ('roar', 60, roar, True), ('sleep', 120, sleep, True), ('dead', 40, dead, False), ('hurt', 18, hurt, True),
]


SHOTS = {
    'stand': (None, 1, 'q34'), 'face': (None, 1, 'head'), 'side': (None, 1, 'side'),
    'walk': ('walk', 8, 'side'), 'run': ('run', 5, 'side'), 'bite': ('bite', 12, 'q34'),
    'roar': ('roar', 30, 'head'), 'eat': ('eat', 40, 'q34'), 'sleep': ('sleep', 1, 'q34'), 'dead': ('dead', 40, 'q34'),
}


def build_actions(arm):
    R = Rig(arm)
    out = []
    for name, n, fn, loop in CLIPS:
        out.append(write_action(R, name, n, lambda t, fn=fn: fn(R, t), loop))
    return out
