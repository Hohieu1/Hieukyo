"""Hoạt ảnh khủng long bốn chân: đứng, đi, chạy, tấn công (húc sừng / quật đuôi / dậm chân), ăn (gặm cỏ / vươn cao),
gầm, bị thương, ngủ, gục ngã. Dùng chung quy ước và IK hai đoạn của danims."""
import math
from mathutils import Vector
import danims as D
from danims import pitch, yaw, roll, seg, wave, tail_wave, body, neck, write_action, Q

HIND = ('thigh', 'shin', 'meta', 'toe', 'sickle')
FRONT = ('upperarm', 'forearm', 'hand', 'fingers', 'none')


class QRig(D.Rig):
    def __init__(self, arm):
        super().__init__(arm)
        B = arm.data.bones
        self.fball = {s: B[f'hand.{s}'].tail_local.copy() for s in 'LR'}
        self.attack = arm.get('attack', 'horns'); self.eat = arm.get('eat_style', 'graze')
        self.chest_z = B['chest'].tail_local.z

    def hind(self, P, root, s, b, tilt=0.0, toe=0.0):
        sg = 1 if s == 'L' else -1
        self.leg(P, root, s, b, meta_tilt=tilt, toe_pitch=toe, pole=(0.1 * sg, -1, 0.0), names=HIND)

    def front(self, P, root, s, b, tilt=0.0, toe=0.0):
        sg = 1 if s == 'L' else -1
        self.leg(P, root, s, b, meta_tilt=tilt, toe_pitch=toe, pole=(0.1 * sg, 1, 0.0), names=FRONT)

    def stand(self, P, root, dh=None, df=None):
        for s in 'LR':
            self.hind(P, root, s, self.ball[s] + (dh or {}).get(s, Vector()))
            self.front(P, root, s, self.fball[s] + (df or {}).get(s, Vector()))


def idle(R, t):
    P = {}
    br = wave(t, 3)
    look = seg(t, [(0, 0), (0.25, 0), (0.35, 14), (0.55, 14), (0.65, -10), (0.85, -10), (1, 0)])
    body(P, hip_pitch=0.4 * br, sp=(0.3 * br, 0.3 * br, -0.5 * br))
    neck(P, pitches=(-1 - br, 0, 1), yaws=(look * 0.3, look * 0.3, look * 0.3), head_p=1 + br, head_y=look * 0.2, jaw=1 + 1.5 * max(0, wave(t, 3, 0.1)))
    tail_wave(P, R, t, amp_yaw=7, amp_pitch=2, n=1, lag=0.06)
    root = Vector((0, 0, (-0.004 + 0.003 * br) * R.S))
    R.stand(P, root)
    return P, root, None


def gait(R, t, run=False):
    P = {}
    heavy = R.arm.get('heavy', 0)
    LL = 1.10 * R.S
    sl = (0.85 if run else 0.55) * LL
    duty = 0.45 if run else 0.68
    lift = (0.18 if run else 0.1) * LL
    ph = {'LH': 0.0, 'RH': 0.5, 'LF': 0.0 if run else 0.25, 'RF': 0.5 if run else 0.75}
    if run: ph['LF'], ph['RF'] = 0.5, 0.0          # nước kiệu: chéo đôi
    feet = {}
    for k, p0 in ph.items():
        p = (t + p0) % 1
        if p < duty:
            u = p / duty; y = -sl / 2 + sl * u; z = 0.0; tilt = 6 - 22 * u ** 1.5; toe = 0.0
        else:
            u = (p - duty) / (1 - duty)
            y = sl / 2 - sl * D.smooth(u); z = lift * math.sin(math.pi * u) ** 1.2
            tilt = -16 + 22 * u + 30 * math.sin(math.pi * u); toe = 20 * math.sin(math.pi * u)
        feet[k] = (y, z, tilt * 0.6, toe)
    bob = (0.03 if run else 0.012) * LL
    rz = -bob * math.cos(4 * math.pi * t) - (0.03 if run else 0.006) * LL
    body(P, hip_pitch=(2 if run else 0.5) * wave(t, 2, 0.1), hip_yaw=2 * wave(t, 1), hip_roll=2.5 * wave(t, 1, 0.25),
         sp=(-0.8 * wave(t, 2), -0.6 * wave(t, 2), -1 * wave(t, 2)), chest=-1.5 * wave(t, 1, 0.5) * 0)
    neck(P, pitches=(1.5 * wave(t, 2, 0.2), 1, 0), yaws=(-2 * wave(t, 1), -1.5 * wave(t, 1), -1 * wave(t, 1)), head_p=-1.5 * wave(t, 2, 0.2),
         jaw=(6 + 3 * wave(t, 2)) if run else 1)
    tail_wave(P, R, t, amp_yaw=10 if not run else 7, amp_pitch=3, n=1, lag=0.07)
    root = Vector((0.01 * LL * wave(t, 1), 0, rz))
    for s in 'LR':
        y, z, tl, to = feet[s + 'H']
        R.hind(P, root, s, R.ball[s] + Vector((0, y, z)), tl, to)
        y, z, tl, to = feet[s + 'F']
        R.front(P, root, s, R.fball[s] + Vector((0, y, z)), tl * 0.5, to)
    return P, root, None


def walk(R, t): return gait(R, t, False)
def run(R, t): return gait(R, t, True)


def attack(R, t):
    P = {}
    st = R.attack
    if st == 'tail':
        # xoay hông, quật đuôi sang hai bên
        sw = seg(t, [(0, 0), (0.25, -1), (0.45, 1), (0.6, 0.8), (1, 0)])
        body(P, hip_yaw=8 * sw, hip_roll=-3 * sw, sp=(-2 * sw, -1, 0))
        neck(P, pitches=(4, 2, 2), yaws=(-6 * sw, -4 * sw, -2 * sw), head_p=4, jaw=3 + 10 * abs(sw))
        tail_wave(P, R, t, amp_yaw=6, base_yaw=55 * sw, base_pitch=-8 * abs(sw))
        root = Vector((0, 0, -0.02 * R.S * abs(sw)))
    elif st == 'bite':
        # cá sấu: há rộng mõm, lao tới đớp, lắc đầu xé mồi
        op = seg(t, [(0, 0), (0.3, 1), (0.42, 1), (0.48, 0), (1, 0)])
        lunge = seg(t, [(0, 0), (0.3, -0.3), (0.42, -0.3), (0.5, 1), (0.7, 0.7), (1, 0)])
        shake = math.sin(t * math.pi * 6) * seg(t, [(0, 0), (0.5, 0), (0.6, 1), (0.9, 1), (1, 0)])
        body(P, hip_yaw=4 * shake, sp=(0, -2 * op, -3 * op))
        neck(P, pitches=(-4 * op, -5 * op, -4 * op), yaws=(8 * shake, 8 * shake, 6 * shake), head_p=-10 * op, jaw=2 + 38 * op)
        tail_wave(P, R, t, amp_yaw=10, base_yaw=-20 * shake)
        root = Vector((0, -0.15 * R.S * lunge, 0))
    elif st == 'stomp':
        up = seg(t, [(0, 0), (0.3, 1), (0.45, 1), (0.55, 0), (1, 0)])
        body(P, hip_pitch=-6 * up, sp=(-2 * up, -2 * up, -2 * up))
        neck(P, pitches=(-6 * up, -4 * up, 3 * up), yaws=(6 * up, 6 * up, 4 * up), head_p=4 * up, jaw=2 + 18 * up)
        tail_wave(P, R, t, amp_yaw=10, base_yaw=-30 * up, base_pitch=6 * up)
        root = Vector((0, 0.05 * R.S * up, 0))
        R.stand(P, root, df={'L': Vector((0, -0.1 * R.S * up, 0.45 * R.S * up))})
        return P, root, None
    else:
        # hạ đầu chĩa sừng, lùi lấy đà rồi húc mạnh lên
        down = seg(t, [(0, 0), (0.3, 1), (0.45, 1), (0.55, -0.6), (0.7, -0.4), (1, 0)])
        lunge = seg(t, [(0, 0), (0.3, -0.5), (0.45, -0.5), (0.55, 1), (0.75, 0.6), (1, 0)])
        body(P, hip_pitch=5 * max(down, 0), sp=(2 * down, 2 * down, 3 * down))
        neck(P, pitches=(10 * down, 8 * down, 4 * down), head_p=14 * down, jaw=2 + 6 * max(0, -down))
        tail_wave(P, R, t, amp_yaw=6, base_pitch=-10 * max(down, 0))
        root = Vector((0, -0.12 * R.S * lunge, -0.04 * R.S * max(down, 0)))
    R.stand(P, root)
    return P, root, None


def eat(R, t):
    P = {}
    chew = max(0, wave(t, 4))
    if R.eat == 'browse':
        up = seg(t, [(0, 0), (0.15, 1), (0.85, 1), (1, 0)])
        pull = seg(t, [(0, 0), (0.45, 0), (0.55, 1), (0.65, 0), (1, 0)])
        neck(P, pitches=(-6 * up, -8 * up, -6 * up + 4 * pull), yaws=(6 * up, 6 * up, 4 * up), head_p=-10 * up + 10 * pull, jaw=2 + 14 * chew * up)
        body(P, hip_pitch=-1 * up)
    else:
        down = seg(t, [(0, 0), (0.12, 1), (0.9, 1), (1, 0)])
        yank = seg(t, [(0, 0), (0.45, 0), (0.55, 1), (0.66, 0), (1, 0)])
        neck(P, pitches=(26 * down - 6 * yank, 22 * down - 4 * yank, 14 * down), yaws=(0, 3 * yank, 6 * yank), head_p=22 * down - 8 * yank,
             jaw=2 + 12 * chew * down)
        body(P, hip_pitch=-2 * down, sp=(1 * down, 2 * down, 4 * down))
    tail_wave(P, R, t, amp_yaw=6, amp_pitch=2)
    root = Vector((0, 0, 0))
    R.stand(P, root)
    return P, root, None


def roar(R, t):
    P = {}
    up = seg(t, [(0, 0), (0.18, 1), (0.85, 1), (1, 0)])
    jaw = seg(t, [(0, 2), (0.2, 3), (0.3, 34), (0.8, 32), (0.92, 3), (1, 2)])
    shake = 1.2 * wave(t, 16) * seg(t, [(0, 0), (0.3, 1), (0.8, 1), (0.9, 0)])
    body(P, hip_pitch=-2 * up, sp=(-1 * up, -1 * up, -2 * up))
    neck(P, pitches=(-8 * up, -6 * up, -3 * up), head_p=-10 * up + shake, head_r=shake, jaw=jaw)
    tail_wave(P, R, t, amp_yaw=8, amp_pitch=3, base_pitch=6 * up)
    root = Vector((0, 0.02 * R.S * up, 0))
    R.stand(P, root)
    return P, root, None


def hurt(R, t):
    P = {}
    h = seg(t, [(0, 0), (0.15, 1), (0.5, 0.4), (1, 0)])
    body(P, hip_pitch=-3 * h, hip_roll=4 * h, sp=(-2 * h, -2 * h, -2 * h))
    neck(P, pitches=(-6 * h, -5 * h, -3 * h), yaws=(8 * h, 8 * h, 4 * h), head_p=-8 * h, jaw=2 + 20 * h, head_r=8 * h)
    tail_wave(P, R, t, amp_yaw=4, base_pitch=10 * h, base_yaw=-15 * h)
    root = Vector((0, 0.05 * R.S * h, -0.03 * R.S * h))
    R.stand(P, root)
    return P, root, None


def sleep(R, t):
    """Nằm sấp, chân gập dưới thân, cổ và đầu hạ sát đất."""
    P = {}
    br = wave(t, 2)
    drop = R.hz - 1.3 * R.D - 0.05 * R.S
    body(P, hip_pitch=0.5 * br, sp=(0.5, 0.4 * br, 0.5 + 0.5 * br), hip_roll=3)
    neck(P, pitches=(14, 10, 6), yaws=(12, 14, 10), head_p=10, head_y=6, jaw=1)
    for i, b in enumerate(R.tails):
        P[b] = yaw(7 + 0.4 * br) @ pitch(3 if i < 3 else 0.5)
    root = Vector((0, 0, -drop + 0.004 * br * R.S))
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        b = R.ball[s]
        R.leg(P, root, s, Vector((b.x * 1.35, b.y - 0.35 * R.S, 0.04 * R.S)), meta_tilt=70, pole=(0.6 * sg, -1, 0.3), names=HIND)
        b = R.fball[s]
        R.leg(P, root, s, Vector((b.x * 1.3, b.y - 0.1 * R.S, 0.04 * R.S)), meta_tilt=-40, pole=(0.5 * sg, 1, 0.3), names=FRONT)
    return P, root, None


def dead(R, t):
    P = {}
    f = seg(t, [(0, 0), (0.55, 1), (0.66, 0.95), (0.75, 1), (1, 1)])
    body(P, hip_pitch=2 * f, sp=(1 * f, 1 * f, 2 * f))
    neck(P, pitches=(8 * f, 10 * f, 6 * f), yaws=(-8 * f, -10 * f, -6 * f), head_p=6 * f, jaw=2 + 16 * f)
    for i, b in enumerate(R.tails):
        P[b] = yaw(-2 * f) @ pitch(-1 * f if i < 4 else 0.5 * f)
    rot = roll(-84 * f)
    root = Vector((R.hz * 0.92 * f, 0, R.W * 0.9 * f))
    for s, k in (('L', 1.0), ('R', 0.6)):
        sg = 1 if s == 'L' else -1
        P[f'thigh.{s}'] = pitch(-20 * f * k) @ Q((0, 1, 0), 10 * f * sg)
        P[f'shin.{s}'] = pitch(25 * f * k)
        P[f'meta.{s}'] = pitch(-15 * f * k)
        P[f'upperarm.{s}'] = pitch(20 * f * k) @ Q((0, 1, 0), 10 * f * sg)
        P[f'forearm.{s}'] = pitch(-25 * f * k)
        P[f'hand.{s}'] = pitch(15 * f * k)
    if f < 1e-3:
        R.stand(P, Vector((0, 0, 0)))
    return P, root, rot


CLIPS = [('idle', 120, idle, True), ('walk', 36, walk, True), ('run', 20, run, True), ('attack', 30, attack, True),
         ('eat', 90, eat, True), ('roar', 60, roar, True), ('hurt', 18, hurt, True), ('sleep', 120, sleep, True), ('dead', 40, dead, False)]

SHOTS = {
    'stand': (None, 1, 'q34'), 'face': (None, 1, 'head'), 'side': (None, 1, 'side'),
    'walk': ('walk', 10, 'side'), 'run': ('run', 6, 'side'), 'attack': ('attack', 14, 'q34'),
    'eat': ('eat', 40, 'q34'), 'sleep': ('sleep', 1, 'q34'), 'dead': ('dead', 40, 'q34'),
}


def build_actions(arm):
    R = QRig(arm)
    return [write_action(R, n, k, lambda t, fn=fn: fn(R, t), loop) for n, k, fn, loop in CLIPS]
