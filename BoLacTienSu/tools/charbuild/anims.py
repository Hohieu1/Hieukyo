"""Hoạt ảnh trên khung xương mặc định MakeHuman (163 xương, có xương mặt).
Thân: đứng thở, đi, chạy, chặt cây, nhặt đồ, làm việc (hái/đào), đánh (giáo/rìu), mang vác.
Mặt: dùng 'pose unit' CC0 của MakeHuman (face-poseunits.bvh: từng nhóm cơ mặt) phối thành biểu cảm riêng:
mắt chớp, nói, cười, giận, gắng sức, hét — xuất thành clip riêng chỉ chứa xương mặt để chồng lên clip thân.

Quy ước: mỗi xương nhận một phép quay Q tính trong trục khung xương lúc nghỉ (X = bên trái nhân vật, -Y = phía trước, Z = lên);
quay cục bộ Blender L = Rest⁻¹ · Q · Rest. Con nối tiếp cha tự nhiên (giống MakeHuman / BVH)."""
import os, math, re
import numpy as np
import bpy
from mathutils import Quaternion, Vector, Matrix, Euler

FPS = 30
FWD = Vector((0, -1, 0)); BACK = Vector((0, 1, 0)); UP = Vector((0, 0, 1)); DOWN = Vector((0, 0, -1))
LEFT = Vector((1, 0, 0)); RIGHT = Vector((-1, 0, 0))
D2R = math.pi / 180


class Elbow:
    """Góc gập khuỷu: giải sau khi biết hướng cánh tay trên (tư thế gốc có cẳng tay chĩa ra trước)."""
    def __init__(self, deg, toward): self.deg = deg; self.toward = Vector(toward)


def resolve_arms(R, P):
    for s in 'LR':
        e = P.get(f'lowerarm01.{s}')
        if not isinstance(e, Elbow): continue
        acc = Quaternion()
        for b in (f'clavicle.{s}', f'shoulder01.{s}', f'upperarm01.{s}', f'upperarm02.{s}'):
            q = P.get(b, Quaternion()); acc = acc @ q
        up = P.get(f'upperarm01.{s}', Quaternion()) @ R.dir[f'upperarm01.{s}']
        up = (P.get(f'clavicle.{s}', Quaternion()) @ P.get(f'shoulder01.{s}', Quaternion())) @ up
        ax = up.cross(e.toward)
        fore = Quaternion(ax.normalized(), e.deg * D2R) @ up if ax.length > 1e-6 else up
        P[f'lowerarm01.{s}'] = R.dir[f'lowerarm01.{s}'].rotation_difference(acc.inverted() @ fore)
        acc2 = acc @ P[f'lowerarm01.{s}']
        wq = P.get(f'wrist.{s}', Quaternion())
        P[f'wrist.{s}'] = R.dir[f'wrist.{s}'].rotation_difference(acc2.inverted() @ fore) @ wq if False else \
            (wq @ R.dir[f'wrist.{s}'].rotation_difference((acc2 @ P[f'lowerarm02.{s}'] if f'lowerarm02.{s}' in P else acc2).inverted() @ fore))
    return P


class Rig:
    def __init__(self, arm):
        self.arm = arm
        self.rest = {b.name: b.matrix_local.to_quaternion() for b in arm.data.bones}
        self.dir = {b.name: (b.tail_local - b.head_local).normalized() for b in arm.data.bones}
        self.xax = {b.name: (b.matrix_local.to_3x3() @ Vector((1, 0, 0))).normalized() for b in arm.data.bones}
        self.zax = {b.name: (b.matrix_local.to_3x3() @ Vector((0, 0, 1))).normalized() for b in arm.data.bones}
        self.head_desc = set()
        for b in arm.data.bones:
            p = b.parent
            while p:
                if p.name == 'head': self.head_desc.add(b.name); break
                p = p.parent
        self.body = [b.name for b in arm.data.bones if b.name not in self.head_desc]
        # tỉ lệ chiều cao so với người nam mẫu: mọi toạ độ đích (tay, hông) nhân với S
        self.S = arm.data.bones['upperarm01.L'].head_local.z / 1.386
        self.face = sorted(self.head_desc)

    # ---- phép quay trong trục khung xương lúc nghỉ
    def bend(self, b, deg, toward):
        if b.startswith('lowerarm01.'): return Elbow(deg, toward)
        d = self.dir[b]
        ax = d.cross(Vector(toward))
        if ax.length < 1e-6: return Quaternion()
        return Quaternion(ax.normalized(), deg * D2R)

    # ---- động học thuận / ngược
    def fk(self, P, root, bone):
        """Vị trí đầu xương và phép quay tích luỹ của xương (khung xương, đã tạo dáng)."""
        chain = []
        b = self.arm.data.bones[bone]
        while b: chain.append(b); b = b.parent
        chain.reverse()
        pos = chain[0].head_local + Vector(root or (0, 0, 0)); acc = P.get(chain[0].name, Quaternion())
        for prev, b in zip(chain, chain[1:]):
            pos = pos + acc @ (b.head_local - prev.head_local)
            acc = acc @ P.get(b.name, Quaternion())
        return pos, acc

    def sc(self, v):
        return None if v is None else Vector(v) * self.S

    def ik_arm(self, P, root, s, target, pole=None, raw=False):
        """IK hai đoạn: đặt cổ tay vào target (khung xương), khuỷu hướng về pole.
        target, root theo kích thước người nam mẫu (tự nhân S); raw=True: target đã là toạ độ thật."""
        B = self.arm.data.bones
        root = self.sc(root)
        if not raw: target = Vector(target) * self.S
        ua, la, wr = f'upperarm01.{s}', f'lowerarm01.{s}', f'wrist.{s}'
        P.pop(ua, None); P.pop(f'upperarm02.{s}', None); P.pop(la, None); P.pop(f'lowerarm02.{s}', None)
        S, accp = self.fk(P, root, ua)
        accp = accp  # gồm cả ua (đang là đơn vị)
        lu = (B[la].head_local - B[ua].head_local).length
        lf = (B[wr].head_local - B[la].head_local).length
        T = Vector(target); d = T - S; dist = min(d.length, (lu + lf) * 0.999)
        dn = d.normalized()
        sg = 1 if s == 'L' else -1
        pole = Vector(pole or (sg * 0.6, 0.35, -1.0)).normalized()
        # góc ở vai theo định lý cos
        cosA = max(-1, min(1, (lu * lu + dist * dist - lf * lf) / (2 * lu * dist)))
        A = math.acos(cosA)
        side = (pole - dn * pole.dot(dn))
        if side.length < 1e-6: side = Vector((0, 0, -1)) - dn * dn.z
        side.normalize()
        E = S + (dn * math.cos(A) + side * math.sin(A)) * lu
        W = S + dn * dist
        rest_u = B[la].head_local - B[ua].head_local
        qu = rest_u.rotation_difference(accp.inverted() @ (E - S))
        P[ua] = qu
        acc2 = accp @ qu
        rest_f = B[wr].head_local - B[la].head_local
        P[la] = rest_f.rotation_difference(acc2.inverted() @ (W - E))
        acc3 = acc2 @ P[la]
        P[wr] = P.get(wr, Quaternion()) @ self.dir[wr].rotation_difference(acc3.inverted() @ (W - E).normalized())
        return W

    def twist(self, b, deg):
        return Quaternion(self.dir[b], deg * D2R)

    def about(self, axis, deg):
        return Quaternion(Vector(axis).normalized(), deg * D2R)

    def aim(self, b, target):
        """Quay xương từ hướng nghỉ tới hướng target."""
        return self.dir[b].rotation_difference(Vector(target).normalized())

    def curl(self, b, deg):
        """Gập quanh trục X cục bộ (trục bản lề chính của MakeHuman)."""
        return Quaternion(self.xax[b], deg * D2R)


def side(s, l, r):
    return l if s == 'L' else r


def bump(p, c, w):
    """Gò nhẵn theo pha (radian, tuần hoàn) tâm c, bề rộng w."""
    d = math.atan2(math.sin(p - c), math.cos(p - c))
    return math.exp(-(d / w) ** 2)


def ease(t):
    t = min(max(t, 0), 1)
    return t * t * (3 - 2 * t)


def lerp(a, b, t): return a + (b - a) * t


def seg(t, keys):
    """Nội suy mượt qua danh sách (thời điểm, giá trị) với t ∈ [0,1]."""
    for i in range(len(keys) - 1):
        t0, v0 = keys[i]; t1, v1 = keys[i + 1]
        if t0 <= t <= t1:
            u = ease((t - t0) / (t1 - t0 + 1e-9))
            if isinstance(v0, (tuple, list)): return tuple(lerp(a, b, u) for a, b in zip(v0, v1))
            return lerp(v0, v1, u)
    return keys[-1][1]


# ------------------------------------------------------------------ tư thế cơ bản
def base_pose(R, P, arm_out=11, elbow=14, relax=1.0):
    """Tay buông xuống tự nhiên (mô hình gốc là tư thế chữ A), ngón tay cong nhẹ."""
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        tgt = Vector((sg * math.sin(arm_out * D2R), -0.06, -math.cos(arm_out * D2R)))
        P[f'upperarm01.{s}'] = R.aim(f'upperarm01.{s}', tgt)
        P[f'clavicle.{s}'] = R.bend(f'clavicle.{s}', 4, DOWN)
        P[f'lowerarm01.{s}'] = R.bend(f'lowerarm01.{s}', elbow, FWD)
        P[f'wrist.{s}'] = R.bend(f'wrist.{s}', 6, Vector((-sg, -0.3, 0)))
        fingers(R, P, s, 18 * relax, 10 * relax)
    return P


def fingers(R, P, s, curl, thumb, spread=0):
    for f in range(2, 6):
        for k, m in ((1, 1.0), (2, 1.15), (3, 0.9)):
            P[f'finger{f}-{k}.{s}'] = R.curl(f'finger{f}-{k}.{s}', curl * m * (1 + 0.08 * (f - 2)))
    for k in (1, 2, 3):
        P[f'finger1-{k}.{s}'] = R.curl(f'finger1-{k}.{s}', thumb * (0.6 if k == 1 else 1))


def grip(R, P, s, amount=1.0):
    fingers(R, P, s, 62 * amount, 30 * amount)


# ------------------------------------------------------------------ ghi khoá hình
def write_action(R, name, nframes, fn, loop=True, bones=None):
    arm = R.arm
    act = bpy.data.actions.new(name)
    arm.animation_data_create(); arm.animation_data.action = act
    bones = bones or R.body
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    last = nframes if loop else nframes - 1
    prev = {}
    for f in range(0, last + 1):
        t = (f % nframes) / nframes if loop else f / (nframes - 1)
        P, root = fn(t)
        resolve_arms(R, P)
        for b in bones:
            pb = arm.pose.bones[b]
            q = P.get(b, Quaternion())
            rq = R.rest[b]
            L = rq.inverted() @ q @ rq
            if b in prev and prev[b].dot(L) < 0: L.negate()      # tránh lật dấu quaternion
            prev[b] = L.copy()
            pb.rotation_quaternion = L
            pb.keyframe_insert('rotation_quaternion', frame=f + 1)
        if 'root' in bones:
            pb = arm.pose.bones['root']
            pb.location = R.rest['root'].inverted() @ (Vector(root or (0, 0, 0)) * R.S)
            pb.keyframe_insert('location', frame=f + 1)
    act.use_fake_user = True
    arm.animation_data.action = None
    return act


# ------------------------------------------------------------------ đi bộ
def walk_pose(R, t, run=False):
    if not run:
        return soft_walk_pose(R, t)
    p = 2 * math.pi * t
    P = base_pose(R, {}, arm_out=12, elbow=80)
    A = 40          # biên độ đùi
    for s in 'LR':
        ph = p if s == 'L' else p + math.pi
        th = A * math.sin(ph) + 8
        P[f'upperleg01.{s}'] = R.bend(f'upperleg01.{s}', th, FWD)
        kn = 18 + 95 * bump(ph, -0.35, 1.0) + 22 * bump(ph, math.pi - 0.2, 0.55)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', kn, BACK)
        ft = -12 * bump(ph, math.pi / 2, 0.5) + 28 * bump(ph, 3 * math.pi / 2 + 0.25, 0.45)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', ft, DOWN)
        P[f'toe1-1.{s}'] = R.curl(f'toe1-1.{s}', -18 * bump(ph, 3 * math.pi / 2 + 0.3, 0.4))
        sw = -40 * math.sin(ph)
        sg = 1 if s == 'L' else -1
        tgt = Vector((sg * math.sin(12 * D2R), -0.06, -1)).normalized()
        P[f'upperarm01.{s}'] = R.about(LEFT, -sw) @ R.aim(f'upperarm01.{s}', tgt)
        el = 78 + 22 * max(0, -math.sin(ph))
        P[f'lowerarm01.{s}'] = R.bend(f'lowerarm01.{s}', el, FWD)
        fingers(R, P, s, 45, 25)
    lean = 11
    P['spine05'] = R.bend('spine05', lean * 0.5, FWD)
    P['spine03'] = R.about(UP, 8 * math.sin(p)) @ R.bend('spine03', lean * 0.5, FWD)
    P['spine01'] = R.about(UP, 6 * math.sin(p))
    P['root'] = R.about(UP, -9 * math.sin(p)) @ R.about(BACK, 3 * math.sin(2 * p + 0.3))
    P['neck01'] = R.about(UP, -4 * math.sin(p)) @ R.bend('neck01', -lean * 0.6, FWD)
    P['head'] = R.bend('head', 2 * math.sin(2 * p), FWD)
    bob = 0.035 * math.cos(2 * p) - 0.045
    return P, (0.012 * math.sin(p), 0, bob)


def soft_walk_pose(R, t, A=25, arm=24, pace=1.0):
    """Đi bộ mềm: gót chạm đất rồi lăn bàn chân, gối chùng nhẹ khi đỡ người, hông xoay + hạ bên chân nhấc,
    ngực xoay ngược hông, đầu giữ thẳng hướng nhìn, tay đung đưa trễ pha so với vai, khuỷu chùng thêm khi đưa tay ra trước."""
    p = 2 * math.pi * t
    P = base_pose(R, {}, arm_out=7, elbow=16, relax=1.1)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        ph = p if s == 'L' else p + math.pi
        th = A * math.sin(ph) + 3
        P[f'upperleg01.{s}'] = R.about(BACK, sg * 1.5 * math.sin(2 * p + 0.3)) @ R.bend(f'upperleg01.{s}', th, FWD)
        # gối: chùng 14° khi tiếp đất (đỡ người), gập 58° lúc nhấc chân bước qua
        kn = 4 + 58 * bump(ph, -0.3, 0.72) + 14 * bump(ph, math.pi / 2 + 0.45, 0.42) + 6 * bump(ph, math.pi - 0.1, 0.6)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', kn, BACK)
        # cổ chân: gót chạm (mũi hếch), lăn bàn, đẩy mũi khi rời đất, nhấc mũi khi đưa chân
        ft = (-11 * bump(ph, math.pi / 2 - 0.05, 0.38) + 5 * bump(ph, math.pi * 0.85, 0.4)
              + 21 * bump(ph, 3 * math.pi / 2 + 0.3, 0.42) - 7 * bump(ph, 0.25, 0.5))
        P[f'foot.{s}'] = R.bend(f'foot.{s}', ft, DOWN)
        P[f'toe1-1.{s}'] = R.curl(f'toe1-1.{s}', -22 * bump(ph, 3 * math.pi / 2 + 0.2, 0.38))
        # tay: đung đưa ngược chân, trễ ~0,35 rad (con lắc), ra trước nhiều hơn ra sau
        q = ph - 0.35
        sw = -arm * math.sin(q) - 3
        tgt = Vector((sg * math.sin(8 * D2R), -0.04, -1)).normalized()
        P[f'upperarm01.{s}'] = R.about(LEFT, -sw) @ R.aim(f'upperarm01.{s}', tgt)
        fwd = max(0, -math.sin(q - 0.25))
        P[f'lowerarm01.{s}'] = R.bend(f'lowerarm01.{s}', 16 + 26 * fwd ** 1.3, FWD)
        P[f'wrist.{s}'] = R.bend(f'wrist.{s}', 6 + 8 * math.sin(q - 0.6), Vector((-sg, -0.3, 0)))
        P[f'clavicle.{s}'] = R.bend(f'clavicle.{s}', 4 + 1.5 * math.cos(2 * p), DOWN)
    # thân: hông xoay theo chân, ngực xoay ngược, đầu bù lại để mắt nhìn thẳng
    P['root'] = R.about(UP, -7 * math.sin(p)) @ R.about(BACK, 3.2 * math.sin(2 * p + 0.35))
    P['spine05'] = R.about(BACK, -1.6 * math.sin(2 * p + 0.35)) @ R.bend('spine05', 2, FWD)
    P['spine04'] = R.about(UP, 2.5 * math.sin(p)) @ R.about(BACK, -1.2 * math.sin(2 * p + 0.5))
    P['spine03'] = R.about(UP, 3.5 * math.sin(p - 0.1)) @ R.bend('spine03', 1.5 + 0.8 * math.cos(2 * p), FWD)
    P['spine01'] = R.about(UP, 3 * math.sin(p - 0.15))
    P['neck01'] = R.about(UP, -1.5 * math.sin(p)) @ R.about(BACK, -1.0 * math.sin(2 * p + 0.6)) @ R.bend('neck01', -2.5, FWD)
    P['head'] = R.about(UP, -0.5 * math.sin(p)) @ R.bend('head', 1.2 * math.cos(2 * p + 0.9), FWD)
    bob = 0.017 * math.cos(2 * p - 0.25) - 0.013
    sway = 0.021 * math.sin(p - 0.2)
    return P, (sway, 0, bob)


# ------------------------------------------------------------------ đứng thở
def idle_pose(R, t):
    p = 2 * math.pi * t
    P = base_pose(R, {}, arm_out=10 + 1.2 * math.sin(p * 2), elbow=13 + 2 * math.sin(p * 2 + 1))
    br = math.sin(p * 4)          # 4 nhịp thở / chu kỳ
    P['spine02'] = R.bend('spine02', -1.2 * br, FWD)
    P['spine01'] = R.bend('spine01', -0.8 * br, FWD)
    for s in 'LR':
        P[f'clavicle.{s}'] = R.bend(f'clavicle.{s}', 4 - 1.5 * br, DOWN)
    # dồn trọng tâm sang một bên chân
    w = math.sin(p)
    P['root'] = R.about(BACK, 2.2 * w)
    P['spine04'] = R.about(BACK, -1.6 * w)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        P[f'upperleg01.{s}'] = R.about(BACK, -2.2 * w) @ R.bend(f'upperleg01.{s}', 1.5 + 2 * max(0, -sg * w), FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 3 + 6 * max(0, -sg * w), BACK)
    P['neck01'] = R.about(UP, 7 * math.sin(p + 0.8)) @ R.bend('neck01', 2, FWD)
    P['head'] = R.about(UP, 4 * math.sin(p * 2 + 0.3)) @ R.bend('head', 1.5 * math.sin(p * 3), FWD)
    return P, (0.018 * w, 0, -0.004 - 0.002 * br)


# ------------------------------------------------------------------ chặt cây (rìu hai tay, chém chéo từ vai phải)
def chop_pose(R, t):
    P = base_pose(R, {})
    k = [(0, 0.0), (0.42, 1.0), (0.56, -1.0), (0.7, -1.0), (1.0, 0.0)]
    a = seg(t, k)
    up = max(a, 0); dn = max(-a, 0)
    twist = 22 * up - 12 * dn
    P['root'] = R.about(UP, twist * 0.35)
    P['spine05'] = R.bend('spine05', -4 * up + 12 * dn, FWD)
    P['spine03'] = R.about(UP, twist * 0.4) @ R.bend('spine03', -8 * up + 20 * dn, FWD)
    P['spine01'] = R.about(UP, twist * 0.3) @ R.bend('spine01', -5 * up + 10 * dn, FWD)
    P['neck01'] = R.about(UP, -twist * 0.5) @ R.bend('neck01', 4 * up - 12 * dn, FWD)
    P['head'] = R.bend('head', 8 * dn, FWD)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        P[f'upperleg01.{s}'] = R.about(BACK, sg * 7) @ R.bend(f'upperleg01.{s}', 12 + 10 * dn, FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 18 + 16 * dn, BACK)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', -6 - 6 * dn, DOWN)
    root = (0, 0, -0.03 - 0.03 * dn)
    # đường đi của tay phải (gần lưỡi rìu): trước ngực → trên vai phải → vung qua đỉnh → bổ xuống trước mặt
    hand = seg(t, [(0, (-0.08, -0.36, 1.12)), (0.42, (-0.24, 0.02, 1.72)), (0.49, (-0.13, -0.42, 1.55)),
                   (0.56, (-0.02, -0.56, 0.86)), (0.7, (-0.02, -0.55, 0.84)), (1.0, (-0.08, -0.36, 1.12))])
    hR = Vector(hand)
    chest = Vector((0.02, -0.05, 1.2))
    hL = hR + (chest - hR).normalized() * 0.11 + Vector((0.03, 0, 0))
    R.ik_arm(P, root, 'R', hR, pole=(-0.8, 0.4, -0.6))
    R.ik_arm(P, root, 'L', hL, pole=(0.8, 0.4, -0.6))
    grip(R, P, 'R'); grip(R, P, 'L')
    return P, root


# ------------------------------------------------------------------ nhặt đồ (cúi xuống, nhặt, đứng dậy)
def pickup_pose(R, t):
    P = base_pose(R, {})
    d = seg(t, [(0, 0), (0.38, 1), (0.6, 1), (1, 0)])
    g = seg(t, [(0, 0), (0.35, 0), (0.48, 1), (1, 1)])     # nắm tay
    P['spine05'] = R.bend('spine05', 28 * d, FWD)
    P['spine03'] = R.bend('spine03', 26 * d, FWD) @ R.about(UP, -6 * d)
    P['spine01'] = R.bend('spine01', 12 * d, FWD)
    P['neck01'] = R.bend('neck01', -14 * d, FWD)
    for s in 'LR':
        P[f'upperleg01.{s}'] = R.bend(f'upperleg01.{s}', 62 * d, FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 92 * d, BACK)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', -28 * d, DOWN)
    # tay phải với xuống đất
    root = (0, -0.06 * d, -0.36 * d)
    rest_hand = Vector((-0.2, -0.06, 0.88))
    R.ik_arm(P, root, 'R', rest_hand.lerp(Vector((-0.12, -0.3, 0.07)), d))
    grip(R, P, 'R', g)
    P['upperarm01.L'] = R.aim('upperarm01.L', Vector((0.3, -0.4 * d, -1)).normalized())
    P['lowerarm01.L'] = R.bend('lowerarm01.L', 30 * d + 14, FWD)
    return P, root


# ------------------------------------------------------------------ làm việc: cúi hái, hai tay luân phiên
def work_pose(R, t):
    p = 2 * math.pi * t
    P = base_pose(R, {})
    P['spine05'] = R.bend('spine05', 18, FWD)
    P['spine03'] = R.bend('spine03', 20, FWD) @ R.about(UP, 6 * math.sin(p))
    P['spine01'] = R.bend('spine01', 8, FWD)
    P['neck01'] = R.bend('neck01', -10, FWD)
    P['head'] = R.bend('head', 8, FWD)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        ph = p if s == 'L' else p + math.pi
        P[f'upperleg01.{s}'] = R.about(BACK, sg * 6) @ R.bend(f'upperleg01.{s}', 34, FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 44, BACK)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', -14, DOWN)
    root = (0, 0.03, -0.14)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        ph = p if s == 'L' else p + math.pi
        reach = 0.5 + 0.5 * math.sin(ph)
        R.ik_arm(P, root, s, (sg * 0.13, -0.42 - 0.08 * reach, 0.2 + 0.28 * (1 - reach)), pole=(sg * 0.9, 0.2, -0.3))
        grip(R, P, s, 0.3 + 0.6 * (1 - reach))
    return P, root


# ------------------------------------------------------------------ đánh: tư thế thủ, đâm giáo bằng tay phải, bước tới
def fight_pose(R, t):
    P = base_pose(R, {})
    a = seg(t, [(0, 0), (0.3, -0.35), (0.45, 1), (0.62, 1), (1, 0)])   # -: lùi lấy đà, 1: đâm
    f = max(a, 0); b = max(-a, 0)
    P['root'] = R.about(UP, -18 * b + 16 * f)
    P['spine05'] = R.bend('spine05', 6 + 8 * f, FWD)
    P['spine03'] = R.about(UP, -12 * b + 18 * f) @ R.bend('spine03', 6 + 8 * f, FWD)
    P['spine01'] = R.about(UP, -8 * b + 10 * f)
    P['neck01'] = R.about(UP, 22 * b - 30 * f) @ R.bend('neck01', -6, FWD)
    # chân trái trước, chân phải sau
    P['upperleg01.L'] = R.bend('upperleg01.L', 26 + 14 * f, FWD) @ R.about(BACK, 5)
    P['lowerleg01.L'] = R.bend('lowerleg01.L', 30 + 12 * f, BACK)
    P['upperleg01.R'] = R.bend('upperleg01.R', -16 - 10 * f, FWD) @ R.about(BACK, -5)
    P['lowerleg01.R'] = R.bend('lowerleg01.R', 22, BACK)
    P['foot.R'] = R.bend('foot.R', 14 + 8 * f, DOWN)
    # tay phải: rút về hông rồi đâm thẳng trước; tay trái che trước ngực
    root = (0.0, 0.03 * b - 0.05 * f, -0.07 - 0.03 * f)
    gR, gL = Vector((-0.16, -0.18, 1.0)), Vector((0.02, -0.46, 1.12))
    bR, bL = Vector((-0.22, 0.12, 1.02)), Vector((-0.02, -0.24, 1.1))
    tR, tL = Vector((-0.06, -0.58, 1.18)), Vector((0.0, -0.88, 1.24))
    hR = gR.lerp(bR, b) if b > 0 else gR.lerp(tR, f)
    hL = gL.lerp(bL, b) if b > 0 else gL.lerp(tL, f)
    R.ik_arm(P, root, 'R', hR, pole=(-0.9, 0.5, -0.4))
    R.ik_arm(P, root, 'L', hL, pole=(0.9, 0.2, -0.6))
    grip(R, P, 'R'); grip(R, P, 'L')
    return P, root


# ------------------------------------------------------------------ mang vác trên vai
def carry_pose(R, t):
    P, root = walk_pose(R, t)
    R.ik_arm(P, root, 'R', (-0.17, -0.03, 1.56), pole=(-0.6, -0.2, -1))
    grip(R, P, 'R', 0.8)
    P['spine03'] = R.about(BACK, 4) @ P.get('spine03', Quaternion())
    return P, root


# ------------------------------------------------------------------ các hoạt ảnh sinh hoạt cho game
def _sit_legs(R, P):
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        P[f'upperleg01.{s}'] = R.about(BACK, sg * 9) @ R.bend(f'upperleg01.{s}', 122, FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 84, BACK)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', 30, DOWN)
    P['spine05'] = R.bend('spine05', -6, FWD)
    P['spine03'] = R.bend('spine03', 14, FWD)
    P['spine01'] = R.bend('spine01', 8, FWD)
    return (0, 0.04, -0.845)


def sit_pose(R, t):
    """Ngồi bệt bên lửa trại, gối co, hai tay gác lên gối."""
    p = 2 * math.pi * t
    P = base_pose(R, {})
    root = _sit_legs(R, P)
    br = math.sin(p * 4)
    P['spine02'] = R.bend('spine02', -1.2 * br, FWD)
    P['neck01'] = R.about(UP, 16 * math.sin(p + 0.6)) @ R.bend('neck01', -6, FWD)
    P['head'] = R.bend('head', 3 * math.sin(p * 2), FWD)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        knee, _ = R.fk(P, R.sc(root), f'lowerleg01.{s}')
        R.ik_arm(P, root, s, knee + Vector((-sg * 0.03, -0.07, 0.03)) * R.S + Vector((0, 0, 0.01 * br * R.S)), pole=(sg * 0.9, 0.2, -0.4), raw=True)
        fingers(R, P, s, 30, 15)
    return P, root


def eat_pose(R, t):
    """Ngồi ăn: tay trái giữ thức ăn trước ngực, tay phải đưa lên miệng, nhai."""
    P = base_pose(R, {})
    root = _sit_legs(R, P)
    k = seg(t, [(0, 0), (0.3, 1), (0.58, 1), (0.85, 0), (1, 0)])
    P['neck01'] = R.bend('neck01', -4 + 8 * k, FWD)
    P['head'] = R.bend('head', 6 * k, FWD)
    head, acc = R.fk(P, R.sc(root), 'head')
    mouth = head + acc @ (Vector((0.0, -0.1, -0.03)) * R.S)
    bowl = Vector((0.02, -0.36, 0.42))
    R.ik_arm(P, root, 'L', bowl, pole=(0.9, 0.2, -0.5))
    hand = (bowl * R.S + Vector((-0.06, 0.02, 0.04)) * R.S).lerp(mouth + Vector((-0.02, -0.05, -0.04)) * R.S, k)
    R.ik_arm(P, root, 'R', hand, pole=(-0.9, 0.1, -0.6), raw=True)
    grip(R, P, 'L', 0.55); grip(R, P, 'R', 0.75)
    return P, root


def sleep_pose(R, t):
    """Ngủ nằm nghiêng bên phải, co người, thở chậm."""
    p = 2 * math.pi * t
    P = base_pose(R, {})
    br = math.sin(p * 2)
    P['root'] = R.about(FWD, 90)
    P['spine05'] = R.bend('spine05', 10, FWD)
    P['spine03'] = R.bend('spine03', 12 + 1.5 * br, FWD)
    P['spine01'] = R.bend('spine01', 6, FWD)
    P['neck01'] = R.bend('neck01', 14, FWD) @ R.about(LEFT, 0)
    P['head'] = R.bend('head', 8, FWD)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        P[f'upperleg01.{s}'] = R.bend(f'upperleg01.{s}', 55 + (8 if s == 'L' else 0), FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 75, BACK)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', 20, DOWN)
        P[f'upperarm01.{s}'] = R.aim(f'upperarm01.{s}', Vector((sg * 0.15, -0.9, -0.3)).normalized())
        P[f'lowerarm01.{s}'] = R.bend(f'lowerarm01.{s}', 95, UP)
        fingers(R, P, s, 35, 20)
    return P, (0.0, 0.0, -0.76)


def dead_pose(R, t):
    """Ngã ngửa ra sau rồi nằm bất động (không lặp)."""
    k = ease(min(1, t / 0.7)) ** 1.4
    kn = math.sin(min(1, t / 0.5) * math.pi) * (1 - k)
    P = base_pose(R, {})
    P['root'] = R.about(LEFT, -88 * k)
    P['spine03'] = R.bend('spine03', -6 * k, FWD)
    P['neck01'] = R.about(UP, 28 * k) @ R.bend('neck01', -10 * k, FWD)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        P[f'upperleg01.{s}'] = R.about(BACK, sg * 10 * k) @ R.bend(f'upperleg01.{s}', 35 * kn - 9 * k, FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 70 * kn + (10 if s == 'L' else 3) * k, BACK)
        P[f'upperarm01.{s}'] = R.aim(f'upperarm01.{s}', Vector((sg * (0.2 + 0.75 * k), -0.25 * kn, -1 + 0.8 * k)).normalized())
        P[f'lowerarm01.{s}'] = R.bend(f'lowerarm01.{s}', 25 + 20 * k * (1 if s == 'L' else 0.3), FWD)
        fingers(R, P, s, 25 + 15 * k, 15)
    return P, (0, 0.05 * k, -0.855 * k - 0.15 * kn)


def dance_pose(R, t):
    """Nhảy quanh lửa: dậm chân luân phiên, hai tay giơ cao vung theo nhịp."""
    p = 2 * math.pi * t
    P = base_pose(R, {})
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        ph = p if s == 'L' else p + math.pi
        lift = max(0, math.sin(ph))
        P[f'upperleg01.{s}'] = R.about(BACK, sg * 6) @ R.bend(f'upperleg01.{s}', 10 + 50 * lift, FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 14 + 75 * lift, BACK)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', 12 * lift, DOWN)
        pump = math.sin(ph * 2)
        P[f'upperarm01.{s}'] = R.aim(f'upperarm01.{s}', Vector((sg * (0.55 + 0.15 * pump), -0.25, 0.75 + 0.15 * pump)).normalized())
        P[f'lowerarm01.{s}'] = R.bend(f'lowerarm01.{s}', 40 + 25 * pump, UP)
        fingers(R, P, s, 20, 10)
    P['spine05'] = R.bend('spine05', 8, FWD)
    P['spine03'] = R.about(UP, 12 * math.sin(p)) @ R.about(BACK, 6 * math.sin(p))
    P['neck01'] = R.bend('neck01', 8 * math.sin(2 * p), FWD)
    return P, (0.02 * math.sin(p), 0, -0.05 - 0.05 * abs(math.cos(p)))


def talk_pose(R, t):
    """Đứng nói chuyện: tay phải khoa tay, gật đầu, đổi chân."""
    p = 2 * math.pi * t
    P, root = idle_pose(R, t)
    g = math.sin(p * 2); g2 = math.sin(p * 3 + 1)
    P['upperarm01.R'] = R.aim('upperarm01.R', Vector((-0.3 - 0.1 * g2, -0.45 - 0.15 * g, -0.82)).normalized())
    P['lowerarm01.R'] = R.bend('lowerarm01.R', 75 + 20 * g, FWD)
    P['wrist.R'] = R.bend('wrist.R', 15 * g2, Vector((0, 0, 1)))
    fingers(R, P, 'R', 12 + 10 * g, 8)
    P['upperarm01.L'] = R.aim('upperarm01.L', Vector((0.25, -0.2 - 0.1 * g2, -0.9)).normalized())
    P['lowerarm01.L'] = R.bend('lowerarm01.L', 30 + 15 * max(0, g2), FWD)
    P['neck01'] = R.about(UP, 10 * math.sin(p)) @ R.bend('neck01', 5 * math.sin(p * 4), FWD)
    P['head'] = R.bend('head', 4 * math.sin(p * 4 + 0.5), FWD)
    return P, root


def strike_pose(R, t):
    """Đánh gậy/rìu một tay từ trên xuống, tay trái che (hoặc giữ khiên)."""
    P = base_pose(R, {})
    a = seg(t, [(0, 0), (0.38, 1), (0.52, -1), (0.66, -1), (1, 0)])
    up = max(a, 0); dn = max(-a, 0)
    P['root'] = R.about(UP, 14 * up - 16 * dn)
    P['spine05'] = R.bend('spine05', 4 + 10 * dn, FWD)
    P['spine03'] = R.about(UP, 16 * up - 20 * dn) @ R.bend('spine03', -6 * up + 18 * dn, FWD)
    P['spine01'] = R.about(UP, 8 * up - 10 * dn)
    P['neck01'] = R.about(UP, -18 * up + 22 * dn) @ R.bend('neck01', -4, FWD)
    P['upperleg01.L'] = R.bend('upperleg01.L', 24 + 10 * dn, FWD) @ R.about(BACK, 5)
    P['lowerleg01.L'] = R.bend('lowerleg01.L', 26 + 10 * dn, BACK)
    P['upperleg01.R'] = R.bend('upperleg01.R', -14 - 6 * dn, FWD) @ R.about(BACK, -5)
    P['lowerleg01.R'] = R.bend('lowerleg01.R', 20, BACK)
    P['foot.R'] = R.bend('foot.R', 12, DOWN)
    root = (0.0, -0.04 * dn, -0.06 - 0.03 * dn)
    hR = seg(t, [(0, (-0.2, -0.3, 1.22)), (0.38, (-0.22, 0.06, 1.82)), (0.45, (-0.14, -0.36, 1.66)),
                 (0.52, (-0.06, -0.62, 1.0)), (0.66, (-0.06, -0.6, 0.98)), (1.0, (-0.2, -0.3, 1.22))])
    R.ik_arm(P, root, 'R', hR, pole=(-0.9, 0.5, -0.4))
    R.ik_arm(P, root, 'L', (0.14, -0.36 + 0.06 * up, 1.28), pole=(0.9, 0.1, -0.7))
    grip(R, P, 'R'); fingers(R, P, 'L', 50, 25)
    return P, root


def hammer_pose(R, t):
    """Ngồi xổm đóng cọc / dựng nhà: tay phải nện búa, tay trái giữ."""
    P = base_pose(R, {})
    P['spine05'] = R.bend('spine05', 20, FWD)
    P['spine03'] = R.bend('spine03', 18, FWD)
    P['neck01'] = R.bend('neck01', -8, FWD)
    P['head'] = R.bend('head', 12, FWD)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        P[f'upperleg01.{s}'] = R.about(BACK, sg * 10) @ R.bend(f'upperleg01.{s}', 80 if s == 'L' else 60, FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 100 if s == 'L' else 120, BACK)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', -20, DOWN)
    root = (0, 0.06, -0.42)
    k = seg(t, [(0, 0), (0.55, 1), (0.72, 0), (1, 0)])
    R.ik_arm(P, root, 'R', (-0.12, -0.46 + 0.04 * k, 0.32 + 0.32 * k), pole=(-0.9, 0.3, -0.3))
    R.ik_arm(P, root, 'L', (0.06, -0.48, 0.3), pole=(0.9, 0.2, -0.4))
    grip(R, P, 'R'); grip(R, P, 'L', 0.7)
    return P, root


# ------------------------------------------------------------------ mặt
# ------------------------------------------------------------------ nhảy (không lặp): khuỵu gối lấy đà → bật lên → co chân trên không
def jump_pose(R, t):
    P = base_pose(R, {})
    c = seg(t, [(0, 0), (0.22, 1), (0.34, -0.6), (0.5, 0.35), (1, 0.25)])   # 1: khuỵu, âm: duỗi bật
    k = max(c, 0); ext = max(-c, 0)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        lead = 1 if s == 'L' else 0.6                      # chân trái co cao hơn khi bay
        th = 38 * k + (12 * lead if t > 0.4 else 0)
        P[f'upperleg01.{s}'] = R.bend(f'upperleg01.{s}', th, FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 70 * k + (30 * lead if t > 0.4 else 0), BACK)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', -18 * k + 30 * ext + (14 if t > 0.4 else 0), DOWN)
        # tay: vung ra sau khi khuỵu, hất lên khi bật
        sw = -35 * k + 60 * ext + (25 if t > 0.4 else 0)
        tgt = Vector((sg * 0.25, -0.05, -1)).normalized()
        P[f'upperarm01.{s}'] = R.about(LEFT, -sw) @ R.aim(f'upperarm01.{s}', tgt)
        P[f'lowerarm01.{s}'] = R.bend(f'lowerarm01.{s}', 25 + 20 * ext, FWD)
    P['spine05'] = R.bend('spine05', 14 * k - 4 * ext, FWD)
    P['spine03'] = R.bend('spine03', 10 * k - 3 * ext, FWD)
    P['neck01'] = R.bend('neck01', -10 * k, FWD)
    root = (0, -0.03 * k, -0.16 * k + 0.02 * ext)
    return P, root


# ------------------------------------------------------------------ rơi / lơ lửng (lặp): tay dang giữ thăng bằng, chân đạp nhẹ
def fall_pose(R, t):
    p = 2 * math.pi * t
    P = base_pose(R, {})
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        ph = p if s == 'L' else p + math.pi
        P[f'upperleg01.{s}'] = R.bend(f'upperleg01.{s}', 18 + 10 * math.sin(ph), FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 30 + 12 * math.sin(ph + 0.8), BACK)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', 12, DOWN)
        tgt = Vector((sg * math.sin(55 * D2R), -0.15, -math.cos(55 * D2R))).normalized()
        P[f'upperarm01.{s}'] = R.about(LEFT, 8 * math.sin(ph)) @ R.aim(f'upperarm01.{s}', tgt)
        P[f'lowerarm01.{s}'] = R.bend(f'lowerarm01.{s}', 22, FWD)
        fingers(R, P, s, 10, 5, 10)
    P['spine05'] = R.bend('spine05', -4, FWD)
    P['neck01'] = R.bend('neck01', 6, FWD)
    return P, (0, 0, 0)


# ------------------------------------------------------------------ thủ thế tay không (lặp): hai nắm đấm che cằm, nhún nhẹ
GUARD_L, GUARD_R = Vector((0.12, -0.3, 1.43)), Vector((-0.1, -0.24, 1.4))
def _boxer_legs(R, P, d=0.0):
    P['upperleg01.L'] = R.bend('upperleg01.L', 18, FWD) @ R.about(BACK, 6)
    P['lowerleg01.L'] = R.bend('lowerleg01.L', 22 + 10 * d, BACK)
    P['upperleg01.R'] = R.bend('upperleg01.R', -10, FWD) @ R.about(BACK, -6)
    P['lowerleg01.R'] = R.bend('lowerleg01.R', 20 + 10 * d, BACK)
    P['foot.R'] = R.bend('foot.R', 10, DOWN)


def guard_pose(R, t):
    p = 2 * math.pi * t
    P = base_pose(R, {})
    d = 0.5 + 0.5 * math.sin(2 * p)
    _boxer_legs(R, P, d)
    P['root'] = R.about(UP, 18)
    P['spine03'] = R.about(UP, -10) @ R.bend('spine03', 8, FWD)
    P['neck01'] = R.about(UP, -14) @ R.bend('neck01', -6, FWD)
    root = (0, 0, -0.05 - 0.02 * d)
    R.ik_arm(P, root, 'L', GUARD_L + Vector((0, 0, 0.01 * d)), pole=(0.9, 0.3, -0.6))
    R.ik_arm(P, root, 'R', GUARD_R + Vector((0, 0, 0.01 * d)), pole=(-0.9, 0.3, -0.6))
    grip(R, P, 'L'); grip(R, P, 'R')
    return P, root


# ------------------------------------------------------------------ đấm (không lặp): tay trái thọc nhanh rồi tay phải đấm thẳng
def punch_pose(R, t):
    P = base_pose(R, {})
    jab = seg(t, [(0, 0), (0.14, 1), (0.3, 0), (1, 0)])
    cross = seg(t, [(0, 0), (0.3, 0), (0.48, 1), (0.66, 1), (1, 0)])
    _boxer_legs(R, P, 0.5)
    P['root'] = R.about(UP, 18 - 30 * cross + 6 * jab)
    P['spine03'] = R.about(UP, -10 - 18 * cross + 8 * jab) @ R.bend('spine03', 8 + 6 * cross, FWD)
    P['neck01'] = R.about(UP, -14 + 36 * cross - 8 * jab) @ R.bend('neck01', -6, FWD)
    root = (0, -0.06 * cross - 0.03 * jab, -0.06)
    R.ik_arm(P, root, 'L', GUARD_L.lerp(Vector((0.04, -0.72, 1.44)), jab), pole=(0.9, 0.2, -0.6))
    R.ik_arm(P, root, 'R', GUARD_R.lerp(Vector((0.0, -0.74, 1.42)), cross), pole=(-0.9, 0.3, -0.5))
    grip(R, P, 'L'); grip(R, P, 'R')
    return P, root


# ------------------------------------------------------------------ đá (không lặp): đá vòng chân phải
def kick_pose(R, t):
    P = base_pose(R, {})
    k = seg(t, [(0, 0), (0.3, 0.55), (0.5, 1), (0.64, 1), (1, 0)])
    P['upperleg01.L'] = R.bend('upperleg01.L', 8, FWD) @ R.about(BACK, 4)
    P['lowerleg01.L'] = R.bend('lowerleg01.L', 18, BACK)
    P['upperleg01.R'] = R.about(UP, -30 * k) @ R.bend('upperleg01.R', 85 * k, FWD) @ R.about(BACK, -25 * k)
    P['lowerleg01.R'] = R.bend('lowerleg01.R', 70 * (1 - k) * min(1, k * 3) + 10, BACK)
    P['foot.R'] = R.bend('foot.R', 25 * k, DOWN)
    P['root'] = R.about(UP, 30 * k) @ R.about(BACK, 12 * k)
    P['spine03'] = R.about(BACK, -10 * k) @ R.bend('spine03', -6 * k, FWD)
    root = (0.04 * k, 0, -0.04)
    R.ik_arm(P, root, 'L', GUARD_L.lerp(Vector((0.3, -0.1, 1.2)), k), pole=(0.9, 0.3, -0.6))
    R.ik_arm(P, root, 'R', GUARD_R.lerp(Vector((-0.35, 0.05, 1.15)), k), pole=(-0.9, 0.3, -0.6))
    grip(R, P, 'L'); grip(R, P, 'R')
    return P, root


def load_face_units():
    mhd = os.environ['MH_DATA']
    import json
    names = json.load(open(os.path.join(mhd, 'poseunits', 'face-poseunits.json')))['framemapping']
    lines = open(os.path.join(mhd, 'poseunits', 'face-poseunits.bvh')).read().split('\n')
    joints, chans, stack = [], [], []
    i = 0
    while not lines[i].strip().startswith('MOTION'):
        l = lines[i].strip()
        m = re.match(r'(ROOT|JOINT)\s+(\S+)', l)
        if m: joints.append(m.group(2))
        if l.startswith('CHANNELS'):
            chans.append(l.split()[2:])
        if l.startswith('End Site'):
            joints.append(None); chans.append([])
            # End Site có OFFSET nhưng không CHANNELS
        i += 1
    # ghép tên với kênh (End Site không có kênh)
    real = [j for j in joints if j]
    chs = [c for c in chans if c]
    i += 3
    frames = []
    for k in range(len(names)):
        vals = [float(x) for x in lines[i + k].split()]
        frames.append(vals)
    units = {}
    for k, nm in enumerate(names):
        vals = frames[k]; pos = 0; rot = {}
        for j, c in zip(real, chs):
            v = vals[pos:pos + len(c)]; pos += len(c)
            ang = {}
            for cn, x in zip(c, v):
                if cn.endswith('rotation'): ang[cn[0]] = x * D2R
            if ang and any(abs(x) > 1e-5 for x in ang.values()):
                # BVH: R = Rx·Ry·Rz, trục BVH trùng trục Blender ở đây (Z lên)
                q = Euler((ang['X'], ang['Y'], ang['Z']), 'ZYX').to_quaternion()
                rot[j] = q
        units[nm] = rot
    return units


def blend_units(units, weights):
    """Cộng các nhóm cơ theo trọng số (cộng vector quay)."""
    acc = {}
    for nm, w in weights.items():
        for b, q in units.get(nm, {}).items():
            ax, ang = q.to_axis_angle()
            acc[b] = acc.get(b, Vector()) + ax * ang * w
    return {b: Quaternion(v.normalized(), v.length) if v.length > 1e-8 else Quaternion() for b, v in acc.items()}


EXPR = {
    'neutral': {},
    'blink': {'LeftUpperLidClosed': 1.0, 'RightUpperLidClosed': 1.0, 'LeftLowerLidUp': 0.35, 'RightLowerLidUp': 0.35},
    'smile': {'MouthLeftPullUp': 0.75, 'MouthRightPullUp': 0.75, 'LeftCheekUp': 0.55, 'RightCheekUp': 0.55, 'LeftLowerLidUp': 0.3,
              'RightLowerLidUp': 0.3, 'JawDrop': 0.08, 'UpperLipUp': 0.15, 'LeftOuterBrowUp': 0.15, 'RightOuterBrowUp': 0.15},
    'angry': {'LeftBrowDown': 0.95, 'RightBrowDown': 0.95, 'NoseWrinkler': 0.45, 'UpperLipUp': 0.35, 'MouthLeftPlatysma': 0.3,
              'MouthRightPlatysma': 0.3, 'LeftCheekUp': 0.3, 'RightCheekUp': 0.3, 'lowerLipDown': 0.15, 'LeftLowerLidUp': 0.35, 'RightLowerLidUp': 0.35},
    'effort': {'LeftBrowDown': 0.7, 'RightBrowDown': 0.7, 'LeftUpperLidClosed': 0.4, 'RightUpperLidClosed': 0.4, 'LeftLowerLidUp': 0.7,
               'RightLowerLidUp': 0.7, 'MouthLeftPullSide': 0.55, 'MouthRightPullSide': 0.55, 'UpperLipUp': 0.35, 'NasolabialDeepener': 0.7,
               'LeftCheekUp': 0.6, 'RightCheekUp': 0.6, 'NoseWrinkler': 0.3, 'lowerLipDown': 0.3},
    'shout': {'JawDrop': 0.75, 'LeftBrowDown': 0.85, 'RightBrowDown': 0.85, 'UpperLipUp': 0.6, 'NoseWrinkler': 0.35, 'MouthLeftPullSide': 0.4,
              'MouthRightPullSide': 0.4, 'lowerLipDown': 0.5, 'LeftLowerLidUp': 0.4, 'RightLowerLidUp': 0.4},
    'talkA': {'JawDrop': 0.32, 'lowerLipDown': 0.25, 'UpperLipUp': 0.12},
    'talkO': {'JawDrop': 0.22, 'LipsKiss': 0.45},
    'talkE': {'JawDrop': 0.14, 'MouthLeftPullSide': 0.35, 'MouthRightPullSide': 0.35, 'UpperLipUp': 0.1},
    'talkM': {'lowerLipUp': 0.35, 'UpperLipBackward': 0.15},
    'lookL': {'LeftEyeturnLeft': 0.6, 'RightEyeturnLeft': 0.6}, 'lookR': {'LeftEyeturnRight': 0.6, 'RightEyeturnRight': 0.6},
    'lookD': {'LeftEyeDown': 0.4, 'RightEyeDown': 0.4},
}


def face_action(R, units, name, seconds, keys, blinks=()):
    """keys: [(t, {expr: weight})] — t theo giây; blinks: thời điểm chớp mắt."""
    n = int(seconds * FPS)
    def fn(t):
        tt = t * seconds
        mix = {}
        for i in range(len(keys)):
            t0, e0 = keys[i]; t1, e1 = keys[(i + 1) % len(keys)]
            if i == len(keys) - 1: t1 = seconds + keys[0][0]
            if t0 <= tt < t1 or (i == len(keys) - 1 and tt >= t0):
                u = ease((tt - t0) / max(1e-6, t1 - t0))
                for ex, w in e0.items(): mix[ex] = mix.get(ex, 0) + w * (1 - u)
                for ex, w in e1.items(): mix[ex] = mix.get(ex, 0) + w * u
                break
        wts = {}
        for ex, w in mix.items():
            for unit, uw in EXPR[ex].items(): wts[unit] = wts.get(unit, 0) + uw * w
        bl = 0
        for b in blinks:
            d = tt - b
            if -0.06 < d < 0.16: bl = max(bl, 1 - abs(d - 0.03) / 0.13)
        if bl > 0:
            for unit, uw in EXPR['blink'].items(): wts[unit] = max(wts.get(unit, 0), uw * min(1, bl * 1.2))
        return blend_units(units, wts), None
    return write_action(R, name, n, fn, loop=True, bones=R.face)


def build_actions(arm, skel):
    R = Rig(arm)
    bpy.context.view_layer.objects.active = arm
    write_action(R, 'idle', 120, lambda t: idle_pose(R, t))
    write_action(R, 'walk', 32, lambda t: walk_pose(R, t))
    write_action(R, 'run', 20, lambda t: walk_pose(R, t, run=True))
    if os.environ.get('CB_SET') == 'city':
        # bộ hoạt ảnh cho game thành phố
        write_action(R, 'jump', 24, lambda t: jump_pose(R, t), loop=False)
        write_action(R, 'fall', 40, lambda t: fall_pose(R, t))
        write_action(R, 'guard', 40, lambda t: guard_pose(R, t))
        write_action(R, 'punch', 24, lambda t: punch_pose(R, t), loop=False)
        write_action(R, 'kick', 26, lambda t: kick_pose(R, t), loop=False)
        write_action(R, 'pickup', 48, lambda t: pickup_pose(R, t))
        write_action(R, 'sit', 150, lambda t: sit_pose(R, t))
        write_action(R, 'dead', 36, lambda t: dead_pose(R, t), loop=False)
        write_action(R, 'dance', 40, lambda t: dance_pose(R, t))
        write_action(R, 'talk', 90, lambda t: talk_pose(R, t))
        _face(R)
        arm.animation_data.action = bpy.data.actions['idle']
        return R
    write_action(R, 'chop', 40, lambda t: chop_pose(R, t))
    write_action(R, 'pickup', 48, lambda t: pickup_pose(R, t))
    write_action(R, 'work', 40, lambda t: work_pose(R, t))
    write_action(R, 'fight', 30, lambda t: fight_pose(R, t))
    write_action(R, 'carry', 32, lambda t: carry_pose(R, t))
    write_action(R, 'sit', 150, lambda t: sit_pose(R, t))
    write_action(R, 'eat', 60, lambda t: eat_pose(R, t))
    write_action(R, 'sleep', 120, lambda t: sleep_pose(R, t))
    write_action(R, 'dead', 36, lambda t: dead_pose(R, t), loop=False)
    write_action(R, 'dance', 40, lambda t: dance_pose(R, t))
    write_action(R, 'talk', 90, lambda t: talk_pose(R, t))
    write_action(R, 'strike', 28, lambda t: strike_pose(R, t))
    write_action(R, 'hammer', 24, lambda t: hammer_pose(R, t))
    _face(R)
    # tư thế nghỉ hiển thị trong Blender
    arm.animation_data.action = bpy.data.actions['idle']
    return R


def _face(R):
    U = load_face_units()
    face_action(R, U, 'face_idle', 6, [(0, {'neutral': 1}), (2.0, {'lookL': 0.5}), (2.6, {'neutral': 1}), (4.2, {'lookR': 0.4, 'lookD': 0.3}), (4.8, {'neutral': 1})], blinks=(1.1, 3.4, 5.5))
    face_action(R, U, 'face_talk', 2.4, [(0, {'talkM': 1}), (0.25, {'talkA': 1}), (0.5, {'talkE': 1}), (0.72, {'talkO': 1}), (0.95, {'talkA': 0.7}),
                                          (1.2, {'talkM': 1}), (1.45, {'talkE': 1, 'smile': 0.2}), (1.7, {'talkA': 1}), (2.0, {'talkO': 0.8})], blinks=(0.6, 2.0))
    face_action(R, U, 'face_smile', 4, [(0, {'smile': 1}), (2, {'smile': 0.8, 'lookL': 0.3}), (3, {'smile': 1})], blinks=(1.4, 3.5))
    face_action(R, U, 'face_angry', 3, [(0, {'angry': 1}), (1.5, {'angry': 0.85, 'lookR': 0.2})], blinks=(2.2,))
    face_action(R, U, 'face_effort', 40 / FPS, [(0, {'effort': 0.6}), (0.5, {'effort': 1.0, 'shout': 0.3}), (0.75, {'effort': 0.8})])
    face_action(R, U, 'face_shout', 1.0, [(0, {'angry': 0.8}), (0.45, {'shout': 1.0}), (0.65, {'shout': 1.0}), (0.9, {'angry': 0.8})])
    face_action(R, U, 'face_sleep', 2.0, [(0, {'blink': 1.0}), (1.0, {'blink': 1.0, 'talkM': 0.2})])
