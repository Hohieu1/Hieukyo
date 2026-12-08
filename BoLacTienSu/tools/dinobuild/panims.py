"""Hoạt ảnh thằn lằn bay: bay vỗ cánh, lượn, và trên mặt đất (cánh gập, chống bốn chân): đứng, đi, ăn, kêu, bị thương, ngủ, chết.
Tư thế nghỉ của khung xương là cánh dang thẳng; trên đất dùng phép 'ngắm' hướng từng đốt cánh."""
import math
from mathutils import Vector
import danims as D
from danims import pitch, yaw, roll, seg, wave, tail_wave, body, neck, write_action, Q

WING = ('upperarm', 'forearm', 'hand', 'wing01', 'wing02')
# hướng các đốt cánh khi gập (bên trái; bên phải lật x)
FOLD = {'upperarm': (0.5, 0.6, 0.3), 'forearm': (0.18, -0.4, -0.9), 'hand': (0.06, -0.12, -1.0),
        'wing01': (0.1, 0.45, 0.88), 'wing02': (0.02, 0.97, 0.22)}


class PRig(D.Rig):
    def __init__(self, arm):
        super().__init__(arm)
        B = arm.data.bones
        self.span = (B['wing02.L'].tail_local - B['upperarm.R'].head_local).length

    def aim(self, P, root, bone, want, rr=None):
        par = self.arm.data.bones[bone].parent.name
        _, acc = self.fk(P, root, par, rr)
        P[bone] = self.dir[bone].rotation_difference(acc.inverted() @ Vector(want).normalized())

    def tip(self, P, root, bone, rr=None):
        pos, acc = self.fk(P, root, bone, rr)
        b = self.arm.data.bones[bone]
        return pos + acc @ (b.tail_local - b.head_local)

    def fold(self, P, root, mod=None, rr=None):
        for s in 'LR':
            sg = 1 if s == 'L' else -1
            for n in WING:
                d = Vector(FOLD[n]); d.x *= sg
                if mod and n in mod: d = mod[n](d, s)
                self.aim(P, root, f'{n}.{s}', d, rr)


def ground(R, P, t, hip_p=-24, neck_p=(14, 6, 2), neck_y=(0, 0, 0), head_p=8, jaw=1, head_y=0.0, head_r=0.0, mod=None, feet=None, lift=0.0):
    """Tư thế chống bốn chân trên đất: thân ngửa lên, cánh gập, chân sau chạm đất."""
    body(P, hip_pitch=hip_p, sp=(0, 0, 0))
    neck(P, pitches=neck_p, yaws=neck_y, head_p=head_p, head_y=head_y, head_r=head_r, jaw=jaw)
    tail_wave(P, R, t, amp_yaw=4, amp_pitch=2)
    R.fold(P, Vector(), mod)
    zmin = min(R.tip(P, Vector(), f'hand.{s}').z for s in 'LR')
    root = Vector((0, 0, -zmin + 0.012 * R.span / 3.4 + lift))
    for s in 'LR':
        b = R.ball[s] + (feet[s] if feet else Vector())
        R.leg(P, root, s, b, meta_tilt=10)
    return root


def idle(R, t):
    P = {}
    br = wave(t, 3)
    look = seg(t, [(0, 0), (0.25, 0), (0.35, 20), (0.55, 20), (0.65, -15), (0.85, -15), (1, 0)])
    root = ground(R, P, t, hip_p=-24 + br, neck_p=(14 - br, 6, 2), neck_y=(look * 0.3, look * 0.3, look * 0.3), head_p=8 + br, head_y=look * 0.3,
                  jaw=1 + 2 * max(0, wave(t, 3, 0.2)))
    return P, root, None


def walk(R, t):
    P = {}
    sl = 0.16 * R.span / 3.4
    feet = {}
    for s, ph in (('L', 0.0), ('R', 0.5)):
        p = (t + ph) % 1
        if p < 0.6:
            u = p / 0.6; feet[s] = Vector((0, -sl / 2 + sl * u, 0))
        else:
            u = (p - 0.6) / 0.4; feet[s] = Vector((0, sl / 2 - sl * D.smooth(u), 0.05 * sl * 4 * math.sin(math.pi * u)))
    def mod(d, s):
        ph = 0.25 if s == 'L' else 0.75
        a = 18 * wave(t, 1, ph)
        return Q((1, 0, 0), a) @ d
    root = ground(R, P, t, hip_p=-22 + 2 * wave(t, 2), neck_p=(12 + 2 * wave(t, 2), 6, 2), neck_y=(4 * wave(t, 1), 2 * wave(t, 1), 0),
                  head_p=6, mod={'forearm': mod, 'hand': mod}, feet=feet, lift=0.01 * R.span / 3.4 * max(0, wave(t, 2)))
    return P, root, None


def fly_pose(R, P, t, flap, sweep=0.0, bank=0.0):
    body(P, hip_pitch=10, hip_roll=bank)
    neck(P, pitches=(28, 10, 0), yaws=(0, 0, 0), head_p=-40 + 2 * wave(t, 1, 0.3), jaw=1)
    tail_wave(P, R, t, amp_yaw=3, amp_pitch=4, base_pitch=-6)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        a, fa, wa = flap
        P[f'upperarm.{s}'] = roll(-a * sg) @ yaw(sweep * sg)
        P[f'forearm.{s}'] = roll(-fa * sg) @ yaw(max(0, -a) * 0.35 * sg)
        P[f'hand.{s}'] = Q((1, 0, 0), 0)
        P[f'wing01.{s}'] = roll(-wa * sg) @ yaw(max(0, -a) * 0.5 * sg)
        P[f'wing02.{s}'] = roll(-wa * 0.5 * sg)
        # chân duỗi ra sau
        P[f'thigh.{s}'] = pitch(70); P[f'shin.{s}'] = pitch(15); P[f'meta.{s}'] = pitch(10); P[f'toe.{s}'] = pitch(10)


def fly(R, t):
    P = {}
    c = math.cos(2 * math.pi * t)
    fly_pose(R, P, t, (30 * c + 4, 10 * math.cos(2 * math.pi * t - 0.7), 14 * math.cos(2 * math.pi * t - 1.1)))
    root = Vector((0, 0, -0.04 * R.span / 3.4 * c))
    return P, root, None


def glide(R, t):
    P = {}
    s = wave(t, 1)
    fly_pose(R, P, t, (5 + 2 * s, 2, 3 + 2 * wave(t, 1, 0.2)), sweep=-4, bank=6 * s)
    return P, Vector((0, 0, 0.01 * s)), None


def eat(R, t):
    P = {}
    peck = seg(t, [(0, 0), (0.2, 1), (0.3, 1), (0.4, 0.3), (0.55, 1), (0.65, 1), (0.8, 0), (1, 0)])
    jaw = 2 + 24 * seg(t, [(0, 0), (0.18, 1), (0.28, 0), (0.5, 1), (0.62, 0), (1, 0)])
    root = ground(R, P, t, hip_p=-14 + 6 * peck, neck_p=(14 + 28 * peck, 6 + 22 * peck, 2 + 14 * peck), head_p=8 + 18 * peck, jaw=jaw)
    return P, root, None


def roar(R, t):
    P = {}
    up = seg(t, [(0, 0), (0.2, 1), (0.8, 1), (1, 0)])
    def mod(d, s):
        sg = 1 if s == 'L' else -1
        return Q((0, 1, 0), -40 * up * sg) @ d
    root = ground(R, P, t, hip_p=-30 * (1 + 0.2 * up), neck_p=(4 - 8 * up, 0, -2), head_p=-6 - 10 * up, jaw=2 + 36 * up,
                  head_r=4 * wave(t, 10) * up, mod={'upperarm': mod})
    return P, root, None


def hurt(R, t):
    P = {}
    h = seg(t, [(0, 0), (0.15, 1), (0.5, 0.4), (1, 0)])
    def mod(d, s):
        sg = 1 if s == 'L' else -1
        return Q((0, 1, 0), -25 * h * sg) @ d
    root = ground(R, P, t, hip_p=-24 - 8 * h, neck_p=(14 - 14 * h, 6 - 6 * h, 2), neck_y=(8 * h, 8 * h, 4 * h), head_p=8 - 10 * h, jaw=2 + 24 * h,
                  head_r=10 * h, mod={'upperarm': mod})
    return P, root, None


def sleep(R, t):
    P = {}
    br = wave(t, 2)
    root = ground(R, P, t, hip_p=-14 + 0.5 * br, neck_p=(34, 26, 14), neck_y=(14, 16, 10), head_p=18, head_y=10, jaw=1)
    root.z -= 0.05 * R.span / 3.4
    return P, root, None


def dead(R, t):
    P = {}
    f = seg(t, [(0, 0), (0.55, 1), (0.66, 0.95), (0.75, 1), (1, 1)])
    def mod(d, s):
        sg = 1 if s == 'L' else -1
        return (Q((0, 1, 0), -50 * f * sg) @ d) if s == 'L' else d
    root = ground(R, P, t, hip_p=-24 * (1 - f), neck_p=(14 + 10 * f, 6 + 10 * f, 2 + 6 * f), neck_y=(-10 * f, -12 * f, -8 * f), head_p=8 + 6 * f, jaw=2 + 20 * f,
                  mod={'upperarm': mod})
    rot = roll(-80 * f)
    root = root * (1 - f) + Vector((R.hz * 0.85 * f, 0, R.W * f))
    return P, root, rot


CLIPS = [('idle', 120, idle, True), ('walk', 30, walk, True), ('fly', 24, fly, True), ('glide', 90, glide, True), ('eat', 60, eat, True),
         ('roar', 60, roar, True), ('hurt', 18, hurt, True), ('sleep', 120, sleep, True), ('dead', 40, dead, False)]

SHOTS = {
    'stand': ('idle', 1, 'q34'), 'face': (None, 1, 'head'), 'side': ('idle', 1, 'side'),
    'walk': ('walk', 8, 'side'), 'fly': ('fly', 1, 'q34'), 'flyup': ('fly', 13, 'front'), 'glide': ('glide', 1, 'q34'),
    'eat': ('eat', 20, 'q34'), 'roar': ('roar', 30, 'q34'), 'sleep': ('sleep', 1, 'q34'), 'dead': ('dead', 40, 'q34'),
}


def build_actions(arm):
    R = PRig(arm)
    return [write_action(R, n, k, lambda t, fn=fn: fn(R, t), loop) for n, k, fn, loop in CLIPS]
