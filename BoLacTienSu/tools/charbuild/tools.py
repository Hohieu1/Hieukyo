"""Công cụ cầm tay: rìu đá và giáo đá (cán gỗ, đầu đá ghè, buộc dây da), gắn vào xương cổ tay phải.
Vị trí cầm lấy từ chính hoạt ảnh (IK hai tay) để cán đi qua lòng bàn tay."""
import os, math
import numpy as np
import bpy
from mathutils import Vector, Matrix
import skin as SK
import clothes as CL

PH = os.environ.get('PH_TEX')


def palm(arm, s):
    pb = arm.pose.bones
    pts = [pb[f'finger2-2.{s}'].head, pb[f'finger5-2.{s}'].head, pb[f'wrist.{s}'].tail, pb[f'finger3-1.{s}'].head]
    return sum(pts, Vector()) / len(pts)


def _tube_r(name, p0, p1, r0, r1, seg=10, n=18, wobble=0.0, seed=0):
    rng = np.random.default_rng(seed)
    h = (p1 - p0); L = h.length; h.normalize()
    a = h.cross(Vector((0, 0, 1)))
    if a.length < 1e-3: a = h.cross(Vector((1, 0, 0)))
    a.normalize(); b = h.cross(a)
    vs, fs, uv = [], [], []
    for k in range(n + 1):
        t = k / n
        c = p0 + h * L * t + a * wobble * math.sin(t * 3.1 + seed) + b * wobble * 0.6 * math.sin(t * 5 + seed)
        r = r0 + (r1 - r0) * t
        r *= 1 + 0.04 * rng.standard_normal()
        for q in range(seg):
            th = q / seg * 2 * math.pi
            vs.append(tuple(c + (a * math.cos(th) + b * math.sin(th)) * r))
            uv.append((q / seg * 0.3, t * L * 2.5))
    for k in range(n):
        for q in range(seg):
            a0 = k * seg + q; a1 = k * seg + (q + 1) % seg
            fs.append((a0, a1, a1 + seg, a0 + seg))
    fs.append(tuple(range(seg - 1, -1, -1))); fs.append(tuple(range(n * seg, n * seg + seg)))
    uv2 = uv
    return CL.mesh_from(name, vs, fs, None)


def _knapped(name, c, ax_len, ax_w, ax_t, L, W, T, seed=0, tip=1.0):
    """Đá ghè: hình hạt dài, dẹt, mặt có các vết ghè (lõm theo mảng)."""
    import bmesh
    rng = np.random.default_rng(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    scars = [(Vector(rng.standard_normal(3)).normalized(), 0.25 + 0.2 * rng.random()) for _ in range(26)]
    for v in bm.verts:
        p = v.co.copy()
        u = p.x                                  # dọc chiều dài
        width = (1 - abs(u) ** (1.6 if u > 0 else 2.4)) ** (0.55 * tip + 0.2)
        y = p.y * width; z = p.z * width * 0.8
        dent = 0
        for n, rad in scars:
            d = (p - n).length
            if d < rad: dent += (1 - d / rad) ** 2 * 0.09
        s = 1 - dent
        q = c + ax_len * (u * L) * s + ax_w * (y * W) * s + ax_t * (z * T) * s
        v.co = q
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    me.polygons.foreach_set('use_smooth', [False] * len(me.polygons))
    return ob


def _lash(name, center, axis, r, turns=7, width=0.035, seed=0):
    axis = axis.normalized()
    a = axis.cross(Vector((0, 0, 1)))
    if a.length < 1e-3: a = axis.cross(Vector((1, 0, 0)))
    a.normalize(); b = axis.cross(a)
    pts = []
    n = turns * 14
    for k in range(n + 1):
        t = k / n
        th = t * turns * 2 * math.pi
        cc = center + axis * (t - 0.5) * width + (a * math.cos(th) + b * math.sin(th)) * r
        # dây vắt chéo qua đầu rìu
        pts.append(tuple(cc))
    return CL._tube(name, pts, 0.0024, seg=5)


def _parent_to_bone(ob, arm, bone):
    pb = arm.pose.bones[bone]
    tail = Matrix.Translation((0, arm.data.bones[bone].length, 0))
    ob.parent = arm; ob.parent_type = 'BONE'; ob.parent_bone = bone
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_basis = (arm.matrix_world @ pb.matrix @ tail).inverted()


def _join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join(); objs[0].name = name
    return objs[0]


def build_tools(arm):
    sc = bpy.context.scene
    wood = CL.pbr_set('wood', 'bark_willow', tint=(1.05, 0.9, 0.72), size=512, sat=0.7)
    rock = CL.pbr_set('flint', 'rock_06', tint=(0.75, 0.72, 0.7), size=512, sat=0.6)
    out = {}
    # ---------- rìu: tư thế lúc bổ xuống (khung 25 của 'chop')
    arm.animation_data.action = bpy.data.actions['chop']
    sc.frame_set(21); pr0 = palm(arm, 'R')
    sc.frame_set(25); bpy.context.view_layer.update()
    pR, pL = palm(arm, 'R'), palm(arm, 'L')
    h = (pR - pL).normalized()
    m = (pR - pr0); bdir = (m - h * m.dot(h)).normalized()
    c = h.cross(bdir).normalized()
    handle = _tube_r('AxeHandle', pL - h * 0.12, pR + h * 0.2, 0.0175, 0.0155, wobble=0.004, seed=2)
    SK.make_pbr(handle, 'Wood', wood[0], wood[1], wood[2])
    CL._cyl_uv(handle, 0.2)
    hc = pR + h * 0.135
    head = _knapped('AxeHead', hc + bdir * 0.045, bdir, h, c, 0.085, 0.045, 0.024, seed=4, tip=0.6)
    _uv_box(head)
    SK.make_pbr(head, 'Flint', rock[0], rock[1], rock[2], normal_strength=1.5)
    lash = _lash('AxeLash', hc, h, 0.021, turns=6, width=0.05)
    lash2 = _lash('AxeLash2', hc + bdir * 0.005, bdir, 0.03, turns=3, width=0.02)
    l = _join([lash, lash2], 'AxeLash')
    SK.make_pbr(l, 'Rawhide', (0.33, 0.24, 0.15), rough=0.7)
    axe = _join([handle, head, l], 'Axe')
    _parent_to_bone(axe, arm, 'wrist.R')
    out['Axe'] = axe
    # ---------- giáo: tư thế lúc đâm (khung 15 của 'fight')
    arm.animation_data.action = bpy.data.actions['fight']
    sc.frame_set(15); bpy.context.view_layer.update()
    pR, pL = palm(arm, 'R'), palm(arm, 'L')
    h = Vector((0.03, -1.0, 0.1)).normalized()
    shaft = _tube_r('SpearShaft', pR - h * 0.65, pR + h * 1.25, 0.015, 0.012, n=30, wobble=0.006, seed=5)
    CL._cyl_uv(shaft, 0.2)
    SK.make_pbr(shaft, 'Wood', wood[0], wood[1], wood[2])
    up = Vector((0, 0, 1)); side = h.cross(up).normalized(); flat = h.cross(side)
    tip = _knapped('SpearTip', pR + h * 1.32, h, side, flat, 0.1, 0.032, 0.011, seed=7, tip=1.2)
    _uv_box(tip)
    SK.make_pbr(tip, 'Flint', rock[0], rock[1], rock[2], normal_strength=1.5)
    sl = _lash('SpearLash', pR + h * 1.23, h, 0.0165, turns=8, width=0.06)
    SK.make_pbr(sl, 'Rawhide', (0.33, 0.24, 0.15), rough=0.7)
    spear = _join([shaft, tip, sl], 'Spear')
    _parent_to_bone(spear, arm, 'wrist.R')
    out['Spear'] = spear
    # điểm cầm cho game: GripSpear (dọc cán giáo), các điểm khác bên dưới
    up = Vector((0, 0, 1)); side = h.cross(up).normalized(); z = side.cross(h).normalized()
    _empty('GripSpear', _frame(pR, side, h, z), arm, 'wrist.R')
    # ---------- điểm cầm dụng cụ một tay (rìu, cuốc, búa, gậy): theo cán rìu lúc chặt
    arm.animation_data.action = bpy.data.actions['chop']
    sc.frame_set(25); bpy.context.view_layer.update()
    pR, pL = palm(arm, 'R'), palm(arm, 'L')
    h = (pR - pL).normalized()
    _empty('GripAxe', _frame(pR, h.cross(bdir).normalized(), h, bdir), arm, 'wrist.R')
    # ---------- khiên ở cẳng tay trái, mặt khiên hướng ra ngoài
    arm.animation_data.action = bpy.data.actions['idle']; sc.frame_set(1); bpy.context.view_layer.update()
    pb = arm.pose.bones
    e = arm.matrix_world @ pb['lowerarm01.L'].head; w = arm.matrix_world @ pb['wrist.L'].head
    y = (w - e).normalized(); zz = Vector((1, 0, 0)); zz = (zz - y * zz.dot(y)).normalized()
    _empty('ShieldL', _frame((e + w) / 2 + zz * 0.05, y.cross(zz), y, zz), arm, 'lowerarm02.L')
    # ---------- đồ mang vác trên vai phải (khúc gỗ dọc theo hướng đi)
    arm.animation_data.action = bpy.data.actions['carry']; sc.frame_set(1); bpy.context.view_layer.update()
    c = palm(arm, 'R') + Vector((0.0, 0.0, 0.07))
    _empty('CarryPt', _frame(c, Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((-1, 0, 0))), arm, 'clavicle.R')
    arm.animation_data.action = bpy.data.actions['idle']; sc.frame_set(1)
    return out


def _frame(o, x, y, z):
    m = Matrix((tuple(x) + (0,), tuple(y) + (0,), tuple(z) + (0,), (0, 0, 0, 1))).transposed()
    m.translation = o
    return m


def _empty(name, M, arm, bone):
    """Nút rỗng gắn vào xương, đặt đúng vị trí/hướng thế giới M ở khung hiện tại."""
    ob = bpy.data.objects.new(name, None); ob.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(ob)
    pb = arm.pose.bones[bone]
    tail = Matrix.Translation((0, arm.data.bones[bone].length, 0))
    ob.parent = arm; ob.parent_type = 'BONE'; ob.parent_bone = bone
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_basis = (arm.matrix_world @ pb.matrix @ tail).inverted() @ M
    return ob


def _uv_box(ob, s=0.06):
    uvl = ob.data.uv_layers.new(name='UVMap'); me = ob.data
    for p in me.polygons:
        n = p.normal
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if abs(n.z) > max(abs(n.x), abs(n.y)): uv = (co.x / s, co.y / s)
            elif abs(n.x) > abs(n.y): uv = (co.y / s, co.z / s)
            else: uv = (co.x / s, co.z / s)
            uvl.data[li].uv = uv
