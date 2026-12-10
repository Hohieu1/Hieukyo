"""Động vật đường phố Hà Nội (Blender, tự dựng): chó ta, mèo mướp, chim bồ câu.

Thân dựng bằng Skin modifier trên khung đỉnh theo tỉ lệ thật (chó ~45 cm vai, mèo ~25 cm, bồ câu ~32 cm dài)
→ Subdivision cho mặt cong liền → chi tiết riêng (tai, mắt, mũi, mỏ, cánh lông, đuôi xoè) gộp vào.
Màu lông theo vùng (bụng nhạt, sọc mướp, cổ bồ câu ánh xanh tím…) là màu đỉnh; vân lông / lông vũ là ảnh PBR lát gạch
(albedo, normal, roughness) sinh thủ tục. Xương + trọng số tự động (heat), hoạt ảnh vòng lặp tại chỗ (trò chơi di chuyển gốc).

Quy ước: đầu con vật hướng -Y (Blender) = +Z (glTF); gốc ở mặt đất.
python animals.py -- <thư mục ra> [<thư mục ảnh tạm>]"""
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector, Quaternion, Matrix
from PIL import Image, ImageFilter

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else '/tmp/animals'
TMP = argv[1] if len(argv) > 1 else os.path.join(OUT, '_tex')
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
FPS = 30
rng = np.random.default_rng(7)


def log(*a): print('[animals]', *a, flush=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS


# ------------------------------------------------------------------ vân PBR lát gạch (sinh thủ tục)
def tile_noise(n, scale, seed):
    r = np.random.default_rng(seed)
    f = np.fft.fft2(r.standard_normal((n, n)))
    ky, kx = np.meshgrid(np.fft.fftfreq(n), np.fft.fftfreq(n), indexing='ij')
    return f, kx, ky


def streaks(n, seed, along=40.0, across=3.0):
    """nhiễu kéo dài theo một hướng (sợi lông) — lát gạch được vì lọc trong miền tần số"""
    f, kx, ky = tile_noise(n, 1, seed)
    g = np.exp(-((kx * n / across) ** 2 + (ky * n / along) ** 2))
    h = np.real(np.fft.ifft2(f * g))
    return (h - h.mean()) / (h.std() + 1e-9)


def save_pbr(name, kind):
    n = 512
    if kind == 'fur':
        h = 0.6 * streaks(n, 1, 22, 3.5) + 0.4 * streaks(n, 2, 9, 7)
        alb = np.clip(0.93 + 0.055 * h, 0, 1)
        rough = np.clip(0.8 + 0.06 * h, 0, 1)
        strength = 1.1
    else:   # lông vũ: vảy lông xếp lớp + sợi mảnh
        y, x = np.mgrid[0:n, 0:n] / n
        sc = 0.5 - 0.5 * np.cos(2 * np.pi * ((y * 10 + 0.5 * (np.floor(x * 10) % 2)) % 1))
        h = 0.6 * sc + 0.4 * streaks(n, 3, 3, 60)
        alb = np.clip(0.88 + 0.1 * (h - h.mean()), 0, 1)
        rough = np.clip(0.62 + 0.1 * h, 0, 1)
        strength = 1.4
    gy, gx = np.gradient(h)
    nx, ny, nz = -gx * strength, -gy * strength, np.ones_like(h)
    L = np.sqrt(nx * nx + ny * ny + nz * nz)
    nrm = np.stack([nx / L, ny / L, nz / L], -1) * 0.5 + 0.5
    paths = {}
    for k, arr in (('albedo', np.stack([alb] * 3, -1)), ('normal', nrm), ('rough', np.stack([rough] * 3, -1))):
        p = os.path.join(TMP, f'{name}_{k}.png')
        Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8)).save(p)
        paths[k] = p
    return paths


def make_material(name, tex, tile=6.0, base_rough=1.0, spec=0.3, sheen=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    va = nt.nodes.new('ShaderNodeVertexColor'); va.layer_name = 'Col'
    uvm = nt.nodes.new('ShaderNodeMapping'); uvm.inputs['Scale'].default_value = (tile, tile, 1)
    tc = nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['UV'], uvm.inputs['Vector'])
    ta = nt.nodes.new('ShaderNodeTexImage'); ta.image = bpy.data.images.load(tex['albedo'])
    mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
    nt.links.new(uvm.outputs['Vector'], ta.inputs['Vector'])
    nt.links.new(ta.outputs['Color'], mul.inputs[6]); nt.links.new(va.outputs['Color'], mul.inputs[7])
    nt.links.new(mul.outputs[2], bs.inputs['Base Color'])
    tr = nt.nodes.new('ShaderNodeTexImage'); tr.image = bpy.data.images.load(tex['rough']); tr.image.colorspace_settings.name = 'Non-Color'
    nt.links.new(uvm.outputs['Vector'], tr.inputs['Vector'])
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tr.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Red'], bs.inputs['Roughness'])
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = bpy.data.images.load(tex['normal']); tn.image.colorspace_settings.name = 'Non-Color'
    nt.links.new(uvm.outputs['Vector'], tn.inputs['Vector'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    return m


def plain_material(name, color, rough=0.4, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    bs = m.node_tree.nodes['Principled BSDF']
    va = m.node_tree.nodes.new('ShaderNodeVertexColor'); va.layer_name = 'Col'
    m.node_tree.links.new(va.outputs['Color'], bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = rough; bs.inputs['Metallic'].default_value = metal
    return m


# ------------------------------------------------------------------ dựng hình
def skin_body(name, pts, edges, radii, subdiv=2):
    me = bpy.data.meshes.new(name)
    me.from_pydata([Vector(p) for p in pts], edges, [])
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    sk = ob.modifiers.new('Skin', 'SKIN'); sk.use_smooth_shade = True; sk.branch_smoothing = 0.6
    for i, r in enumerate(radii):
        sv = me.skin_vertices[0].data[i]
        sv.radius = r if isinstance(r, (tuple, list)) else (r, r)
        sv.use_root = (i == 0)
    sd = ob.modifiers.new('Sub', 'SUBSURF'); sd.levels = subdiv; sd.render_levels = subdiv
    apply_all(ob)
    return ob


def apply_all(ob):
    bpy.context.view_layer.objects.active = ob
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def prim(kind, name, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), **kw):
    if kind == 'sphere': bpy.ops.mesh.primitive_uv_sphere_add(segments=kw.get('seg', 16), ring_count=kw.get('rings', 10), radius=kw.get('r', 1))
    elif kind == 'cone': bpy.ops.mesh.primitive_cone_add(vertices=kw.get('seg', 10), radius1=kw.get('r1', 1), radius2=kw.get('r2', 0), depth=kw.get('d', 1))
    elif kind == 'cyl': bpy.ops.mesh.primitive_cylinder_add(vertices=kw.get('seg', 10), radius=kw.get('r', 1), depth=kw.get('d', 1))
    ob = bpy.context.active_object; ob.name = name
    ob.location = loc; ob.scale = scale; ob.rotation_euler = rot
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.shade_smooth()
    return ob


def poly_sheet(name, outline, thick, subdiv=1):
    """tấm mỏng có độ dày (cánh, đuôi xoè, tai) từ đường viền phẳng"""
    me = bpy.data.meshes.new(name)
    me.from_pydata([Vector(p) for p in outline], [], [list(range(len(outline)))])
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    so = ob.modifiers.new('Sol', 'SOLIDIFY'); so.thickness = thick; so.offset = 0
    if subdiv:
        sd = ob.modifiers.new('Sub', 'SUBSURF'); sd.levels = subdiv
    apply_all(ob)
    for p in ob.data.polygons: p.use_smooth = True
    return ob


def paint(ob, fn):
    me = ob.data
    ca = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
    for i, v in enumerate(me.vertices):
        c = fn(v.co, v.normal)
        ca.data[i].color = (*c, 1.0)


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.active_object; ob.name = name; ob.data.name = name
    return ob


def assign(ob, mat):
    ob.data.materials.clear(); ob.data.materials.append(mat)


def uv_project(ob):
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.01)
    bpy.ops.object.mode_set(mode='OBJECT')


def armature(name, bones):
    """bones: [(tên, đầu, đuôi, cha)]"""
    ad = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, ad); bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for n, h, t, p in bones:
        eb = ad.edit_bones.new(n); eb.head = h; eb.tail = t
        d = Vector(t) - Vector(h)
        eb.align_roll((0, 0, 1) if abs(d.normalized().z) < 0.7 else (0, -1, 0))
        if p: eb.parent = ad.edit_bones[p]
        eb.use_deform = n != 'root'
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def bind(ob, arm):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True); arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    # đỉnh không nhận trọng số (heat thất bại cục bộ): gán xương gần nhất
    groups = {g.index: g.name for g in ob.vertex_groups}
    B = [(b.name, b.head_local, b.tail_local) for b in arm.data.bones if b.use_deform]
    empty = [v for v in ob.data.vertices if not any(g.weight > 1e-3 for g in v.groups)]
    for v in empty:
        best = min(B, key=lambda b: seg_dist(v.co, b[1], b[2]))
        vg = ob.vertex_groups.get(best[0]) or ob.vertex_groups.new(name=best[0])
        vg.add([v.index], 1.0, 'REPLACE')
    log(name_of(ob), 'đỉnh', len(ob.data.vertices), 'không trọng số (đã gán gần nhất):', len(empty))


def name_of(o): return o.name


def seg_dist(p, a, b):
    ab = b - a; t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (a + ab * t - p).length


# ------------------------------------------------------------------ hoạt ảnh
def RX(a): return Quaternion((1, 0, 0), a)      # dương: xương hướng trước chúc xuống, xương chân đá ra sau
def RY(a): return Quaternion((0, 1, 0), a)
def RZ(a): return Quaternion((0, 0, 1), a)


def write_action(arm, name, nframes, fn, loop=True):
    act = bpy.data.actions.new(name)
    arm.animation_data_create(); arm.animation_data.action = act
    rest = {b.name: b.matrix_local.to_quaternion() for b in arm.data.bones}
    for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
    prev = {}
    last = nframes if loop else nframes - 1
    for f in range(last + 1):
        t = (f % nframes) / nframes if loop else f / max(nframes - 1, 1)
        P, root = fn(t)
        for pb in arm.pose.bones:
            q = P.get(pb.name, Quaternion()); rq = rest[pb.name]
            L = rq.inverted() @ q @ rq
            if pb.name in prev and prev[pb.name].dot(L) < 0: L.negate()
            prev[pb.name] = L.copy()
            pb.rotation_quaternion = L
            pb.keyframe_insert('rotation_quaternion', frame=f + 1)
        pb = arm.pose.bones['root']
        pb.location = rest['root'].inverted() @ Vector(root or (0, 0, 0))
        pb.keyframe_insert('location', frame=f + 1)
    act.use_fake_user = True
    arm.animation_data.action = None
    return act


S = lambda t, ph=0.0: math.sin(2 * math.pi * (t + ph))
C = lambda t, ph=0.0: math.cos(2 * math.pi * (t + ph))


def quad_gait(P, t, phases, amp, lift, legs_f, legs_h):
    """dáng đi 4 chân: mỗi chân một pha; vung đùi + gập khuỷu khi nhấc chân"""
    for (s, ph) in phases.items():
        side, end = s
        sw = S(t, ph)                                   # -1..1: trước → sau
        up = max(0.0, C(t, ph))                         # đang nhấc (vung về trước)
        if end == 'f':
            a, b, c = legs_f
            P[f'{a}.{side}'] = RX(sw * amp)
            P[f'{b}.{side}'] = RX(-up * lift)
            P[f'{c}.{side}'] = RX(up * lift * 0.9)
        else:
            a, b, c, d = legs_h
            P[f'{a}.{side}'] = RX(sw * amp)
            P[f'{b}.{side}'] = RX(up * lift * 0.8)
            P[f'{c}.{side}'] = RX(-up * lift * 0.9)
            P[f'{d}.{side}'] = RX(up * lift * 0.5)


# ------------------------------------------------------------------ chó ta / mèo mướp (bốn chân)
def fk(B, P, root):
    """ma trận tư thế của từng xương (xoay quanh đầu xương, trục chung của khung xương)"""
    M = {}
    for n, h, t, p in B:
        q = P.get(n, Quaternion())
        loc = Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-Vector(h))
        M[n] = (M[p] if p else Matrix.Translation(root)) @ loc
    return M


def two_bone(S, T, l1, l2, prefer):
    """IK hai đoạn trong mặt phẳng dọc thân; prefer(K1, K2) chọn hướng gập khớp"""
    d = T - S
    dist = max(abs(l1 - l2) + 1e-4, min(l1 + l2 - 1e-4, d.length))
    dn = d.normalized()
    A = math.acos(max(-1, min(1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))))
    K1 = S + (Quaternion((1, 0, 0), A) @ dn) * l1
    K2 = S + (Quaternion((1, 0, 0), -A) @ dn) * l1
    return prefer(K1, K2)


def quadruped(kind):
    reset()
    dog = kind == 'dog'
    k = 1.0 if dog else 0.56
    def V(x, y, z): return (x * k, y * k, z * k)
    if dog:
        spine = [V(0, 0.30, 0.525), V(0, 0.22, 0.52), V(0, 0.15, 0.51), V(0, 0.02, 0.50), V(0, -0.12, 0.50), V(0, -0.22, 0.54)]
        sr = [(0.065, 0.07), (0.095, 0.10), (0.11, 0.115), (0.105, 0.11), (0.122, 0.14), (0.10, 0.12)]
        neck = [V(0, -0.29, 0.60), V(0, -0.34, 0.66)]; nr = [(0.085, 0.09), (0.075, 0.08)]
        head = [V(0, -0.39, 0.70), V(0, -0.45, 0.70), V(0, -0.51, 0.68), V(0, -0.555, 0.672)]
        hr = [(0.08, 0.076), (0.062, 0.058), (0.043, 0.04), (0.03, 0.028)]
        tail = [V(0, 0.35, 0.58), V(0, 0.38, 0.66), V(0, 0.35, 0.73), V(0, 0.30, 0.75)]
        tr = [0.04, 0.032, 0.026, 0.018]
        flr = [0.068, 0.048, 0.028, 0.032]; hlr = [0.085, 0.056, 0.032, 0.028, 0.032]
    else:
        spine = [V(0, 0.32, 0.50), V(0, 0.24, 0.50), V(0, 0.16, 0.49), V(0, 0.02, 0.47), V(0, -0.12, 0.47), V(0, -0.21, 0.51)]
        sr = [(0.06, 0.065), (0.095, 0.1), (0.11, 0.115), (0.105, 0.11), (0.11, 0.125), (0.09, 0.105)]
        neck = [V(0, -0.27, 0.57), V(0, -0.31, 0.62)]; nr = [(0.07, 0.075), (0.072, 0.075)]
        head = [V(0, -0.37, 0.67), V(0, -0.43, 0.675), V(0, -0.47, 0.66), V(0, -0.495, 0.652)]
        hr = [(0.095, 0.088), (0.075, 0.07), (0.05, 0.042), (0.03, 0.026)]
        tail = [V(0, 0.40, 0.47), V(0, 0.52, 0.44), V(0, 0.64, 0.48), V(0, 0.73, 0.59), V(0, 0.76, 0.71)]
        tr = [0.045, 0.034, 0.031, 0.028, 0.022]
        flr = [0.055, 0.04, 0.024, 0.028]; hlr = [0.07, 0.048, 0.028, 0.024, 0.028]
    x = 0.07
    LZ = 1.0 if dog else 0.84            # mèo chân ngắn hơn so với thân
    fl = [V(x, -0.16, 0.47 * LZ), V(x, -0.13, 0.30 * LZ), V(x, -0.14, 0.08 * LZ), V(x, -0.175, 0.025)]
    hl = [V(x, 0.17, 0.46 * LZ), V(x, 0.10, 0.30 * LZ), V(x, 0.21, 0.13 * LZ), V(x, 0.20, 0.035), V(x, 0.165, 0.025)]
    if not dog:
        dz = -0.075 * k
        spine = [(a, b, c + dz) for a, b, c in spine]; neck = [(a, b, c + dz) for a, b, c in neck]
        head = [(a, b, c + dz) for a, b, c in head]; tail = [(a, b, c + dz) for a, b, c in tail]
    pts, rad, edges = [], [], []
    def chain(P_, R_, start=None):
        idx = []
        for p, r in zip(P_, R_):
            pts.append(p); rr = r if isinstance(r, tuple) else (r, r); rad.append((rr[0] * k, rr[1] * k)); idx.append(len(pts) - 1)
        if start is not None: edges.append((start, idx[0]))
        edges.extend(zip(idx[:-1], idx[1:]))
        return idx
    sp = chain(spine, sr)
    nk = chain(neck, nr, sp[-1])
    hd = chain(head, hr, nk[-1])
    tl = chain(tail, tr, sp[0])
    for sgn in (1, -1):
        m = lambda L: [(p[0] * sgn, p[1], p[2]) for p in L]
        chain(m(fl), flr, sp[4])
        chain(m(hl), hlr, sp[2])
    body = skin_body('Body', pts, edges, rad)

    if dog:
        def coat(co, n):
            belly = max(0.0, -n.z) * 0.75 + max(0.0, 0.40 * k - co.z) * 1.2
            muzzle = 1.0 if co.y < -0.49 * k else 0.0
            base = np.array([0.55, 0.35, 0.16]); back = np.array([0.36, 0.22, 0.10]); light = np.array([0.82, 0.68, 0.48])
            c = base + (back - base) * max(0.0, n.z) * 0.8
            c = c + (light - c) * min(1.0, belly + muzzle * 0.55)
            if co.z < 0.09 * k: c = c * 0.7 + light * 0.3                    # "tất" nhạt ở bàn chân
            return tuple(np.clip(c, 0, 1))
    else:
        def coat(co, n):
            base = np.array([0.58, 0.46, 0.32]); dark = np.array([0.12, 0.09, 0.06]); light = np.array([0.84, 0.78, 0.68])
            ph = co.y / (0.05 * k) + 0.7 * math.sin(co.z / (0.06 * k))
            st = 0.5 + 0.5 * math.sin(ph * math.pi)
            if abs(co.x) > 0.045 * k and co.z < 0.30 * k: st = 0.5 + 0.5 * math.sin(co.z / (0.035 * k) * math.pi)
            if co.y > 0.36 * k: st = 0.5 + 0.5 * math.sin((co.y + co.z) / (0.04 * k) * math.pi)
            if co.y < -0.34 * k:                                              # trán chữ M
                st = 0.5 + 0.5 * math.sin(co.x / (0.012 * k) * math.pi) if co.z > 0.605 * k else 0.0
            c = base + (dark - base) * (st ** 1.6) * 0.92
            belly = max(0.0, -n.z) * 0.85
            if co.y < -0.45 * k: belly = max(belly, 0.75)
            c = c + (light - c) * min(1.0, belly)
            return tuple(np.clip(c, 0, 1))
    paint(body, coat)

    parts = [body]
    cy, cz = head[0][1], head[0][2]
    for sgn in (1, -1):
        w, h = (0.075 * k, 0.1 * k) if dog else (0.075 * k, 0.08 * k)
        ear = poly_sheet('Ear', [(-w / 2, 0, 0), (-w * 0.25, 0.01 * k, h * 0.55), (sgn * w * 0.1, 0, h), (w * 0.25, 0.01 * k, h * 0.55), (w / 2, 0, 0)], 0.01 * k, 0)
        ear.location = (sgn * (0.04 if dog else 0.045) * k, cy + 0.015 * k, cz + (0.045 if dog else 0.06) * k)
        ear.rotation_euler = (math.radians(-15 if dog else -5), 0, math.radians(-sgn * 14))
        bpy.context.view_layer.objects.active = ear; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        paint(ear, lambda co, n: ((0.40, 0.25, 0.12) if dog else (0.32, 0.25, 0.18)) if n.y > 0 else ((0.66, 0.46, 0.36) if dog else (0.80, 0.58, 0.52)))
        er = (0.013 if dog else 0.02) * k
        eye = prim('sphere', 'Eye', (sgn * (0.034 if dog else 0.037) * k, (-0.435 if dog else -0.448) * k, (0.715 if dog else 0.69 - 0.075) * k), r=er, seg=12, rings=8)
        paint(eye, lambda co, n: (0.06, 0.04, 0.02) if dog else (0.62, 0.66, 0.15))
        parts += [ear, eye]
    nose = prim('sphere', 'Nose', (0, head[-1][1] - 0.02 * k, head[-1][2] + 0.006 * k), (1.0, 0.75, 0.7), r=(0.024 if dog else 0.014) * k, seg=12, rings=8)
    paint(nose, lambda co, n: (0.04, 0.035, 0.035) if dog else (0.78, 0.46, 0.46))
    parts.append(nose)

    fur = make_material('fur_' + kind, save_pbr('fur_' + kind, 'fur'), tile=14.0)
    glossy = plain_material('eye_' + kind, (0, 0, 0), rough=0.08)
    for p in parts: assign(p, glossy if p.name.startswith(('Eye', 'Nose')) else fur)
    for p in parts:
        if not p.name.startswith(('Eye', 'Nose')): uv_project(p)
    ob = join(parts, kind)

    B = [('root', (0, 0, 0), (0, 0, 0.1 * k), None),
         ('hips', spine[2], spine[0], 'root'), ('spine', spine[2], spine[4], 'root'),
         ('chest', spine[4], spine[5], 'spine'), ('neck', spine[5], neck[1], 'chest'), ('head', neck[1], head[-1], 'neck')]
    tp, tch = 'hips', [spine[0]] + tail
    for i in range(len(tch) - 1):
        B.append((f'tail{i + 1}', tch[i], tch[i + 1], tp)); tp = f'tail{i + 1}'
    for s, sg in (('L', 1), ('R', -1)):
        m = lambda p: (p[0] * sg, p[1], p[2])
        B += [(f'upperarm.{s}', m(fl[0]), m(fl[1]), 'chest'), (f'forearm.{s}', m(fl[1]), m(fl[2]), f'upperarm.{s}'),
              (f'fpaw.{s}', m(fl[2]), m(fl[3]), f'forearm.{s}'),
              (f'thigh.{s}', m(hl[0]), m(hl[1]), 'hips'), (f'shin.{s}', m(hl[1]), m(hl[2]), f'thigh.{s}'),
              (f'meta.{s}', m(hl[2]), m(hl[3]), f'shin.{s}'), (f'hpaw.{s}', m(hl[3]), m(hl[4]), f'meta.{s}')]
    arm = armature(kind + '_rig', B)
    bind(ob, arm)
    nt = len(tch) - 1
    H = {n: Vector(h) for n, h, t, p in B}; T_ = {n: Vector(t) for n, h, t, p in B}
    PAR = {n: p for n, h, t, p in B}

    def leg_front(P, root, s, tip, paw_dir=None):
        M = fk(B, P, root)
        u, f, w = f'upperarm.{s}', f'forearm.{s}', f'fpaw.{s}'
        S = M['chest'] @ H[u]
        pv = T_[w] - H[w]
        pd = (paw_dir.normalized() * pv.length) if paw_dir is not None else pv
        Wt = tip - pd
        l1, l2 = (H[f] - H[u]).length, (H[w] - H[f]).length
        K = two_bone(S, Wt, l1, l2, lambda a, b: a if a.y > b.y else b)        # khuỷu chân trước gập ra sau
        d2 = (Wt - K).normalized()
        R0 = M['chest'].to_3x3()
        q1 = (H[f] - H[u]).rotation_difference(R0.inverted() @ (K - S)); R1 = R0 @ q1.to_matrix()
        q2 = (H[w] - H[f]).rotation_difference(R1.inverted() @ d2); R2 = R1 @ q2.to_matrix()
        q3 = pv.rotation_difference(R2.inverted() @ pd)
        P[u], P[f], P[w] = q1, q2, q3

    def leg_hind(P, root, s, base, meta_dir=None, paw_dir=None):
        M = fk(B, P, root)
        th, sh, me, pw = f'thigh.{s}', f'shin.{s}', f'meta.{s}', f'hpaw.{s}'
        S = M['hips'] @ H[th]
        mv = H[pw] - H[me]; md = (meta_dir.normalized() * mv.length) if meta_dir is not None else mv
        pv = T_[pw] - H[pw]; pd = (paw_dir.normalized() * pv.length) if paw_dir is not None else pv
        A = base - md
        l1, l2 = (H[sh] - H[th]).length, (H[me] - H[sh]).length
        K = two_bone(S, A, l1, l2, lambda a, b: a if a.y < b.y else b)        # gối chân sau hướng ra trước
        R0 = M['hips'].to_3x3()
        q1 = (H[sh] - H[th]).rotation_difference(R0.inverted() @ (K - S)); R1 = R0 @ q1.to_matrix()
        q2 = (H[me] - H[sh]).rotation_difference(R1.inverted() @ (A - K)); R2 = R1 @ q2.to_matrix()
        q3 = mv.rotation_difference(R2.inverted() @ md); R3 = R2 @ q3.to_matrix()
        q4 = pv.rotation_difference(R3.inverted() @ pd)
        P[th], P[sh], P[me], P[pw] = q1, q2, q3, q4

    def tip0(s): sg = 1 if s == 'L' else -1; return Vector((fl[3][0] * sg, fl[3][1], fl[3][2]))
    def base0(s): sg = 1 if s == 'L' else -1; return Vector((hl[3][0] * sg, hl[3][1], hl[3][2]))

    def tail_pose(P, t, wag, lift=0.0, f=1):
        for i in range(nt):
            P[f'tail{i + 1}'] = RZ(wag * S(t * f, i * 0.08)) @ RX(-lift if i == 0 else 0)

    def stand(P, root, t):
        for s in 'LR':
            leg_front(P, root, s, tip0(s)); leg_hind(P, root, s, base0(s))

    def idle(t):
        P = {'chest': RX(0.012 * S(t * 2)), 'neck': RX(-0.04 * S(t, 0.4)), 'head': RZ(0.3 * S(t, 0.1) * (1 if dog else 0.6))}
        tail_pose(P, t, 0.45 if dog else 0.12, 0, 4 if dog else 1)
        root = Vector((0, 0, 0.003 * k * S(t * 2)))
        stand(P, root, t)
        return P, root

    SPEED = {'walk': (0.95 if dog else 0.55), 'run': (2.3 if dog else 1.5), 'sniff': (0.45 if dog else 0.3)}
    DUR = {'walk': (0.8 if dog else 0.9), 'run': (0.42 if dog else 0.42), 'sniff': 1.4}

    def gait(t, mode):
        v, D = SPEED[mode], DUR[mode]
        duty = 0.42 if mode == 'run' else 0.62
        stride = v * D * duty
        lift = (0.07 if mode == 'run' else 0.045) * k / (1 if dog else 0.56) * (0.8 if not dog else 1)
        trot = mode == 'run'
        ph = {('L', 'h'): 0.0, ('L', 'f'): 0.5 if trot else 0.25, ('R', 'h'): 0.5, ('R', 'f'): 0.0 if trot else 0.75}
        P = {}
        P['spine'] = RZ(0.05 * S(t)) @ RX((0.03 if trot else 0.0) * S(t * 2)); P['chest'] = RZ(-0.05 * S(t))
        P['neck'] = RX(0.04 * S(t * 2) + (0.7 if mode == 'sniff' else 0.0))
        P['head'] = RX(0.3 + 0.1 * S(t * 4) if mode == 'sniff' else 0.0) @ RZ(0.15 * S(t * 0.5) if mode == 'sniff' else 0)
        tail_pose(P, t, (0.3 if dog else 0.08), 0.0, 2 if dog else 1)
        root = Vector((0, 0, ((0.012 if trot else 0.006) * k) * abs(S(t * 2))))
        for (s, end), p0 in ph.items():
            u = (t + p0) % 1
            if u < duty:
                dy = -stride / 2 + stride * (u / duty); dz = 0.0
            else:
                w = (u - duty) / (1 - duty); sm = w * w * (3 - 2 * w)
                dy = stride / 2 - stride * sm; dz = lift * math.sin(math.pi * w)
            off = Vector((0, dy, dz))
            if end == 'f': leg_front(P, root, s, tip0(s) + off, Vector((0, -1, -0.6)) if dz > 0.01 * k else None)
            else: leg_hind(P, root, s, base0(s) + off)
        return P, root

    def sit(t):
        P = {'spine': RX(-0.8), 'neck': RX(0.45), 'head': RX(0.3) @ RZ(0.15 * S(t, 0.2))}
        root = Vector((0, 0.03 * k, -0.31 * k))
        for i in range(nt): P[f'tail{i + 1}'] = RX(0.7 if i == 0 else 0.05) @ RZ((0.25 if dog else 0.06) * S(t * (3 if dog else 1), i * 0.1))
        for s in 'LR':
            leg_front(P, root, s, tip0(s) + Vector((0, -0.02 * k, 0)))
            sg = 1 if s == 'L' else -1
            leg_hind(P, root, s, Vector((hl[3][0] * sg * 1.25, hl[0][1] - 0.05 * k, 0.03 * k)), Vector((0, -1, 0.05)), Vector((0, -1, -0.1)))
        return P, root

    def lie(t):
        P = {'neck': RX(0.18), 'head': RX(0.12) @ RZ(0.1 * S(t)), 'chest': RX(0.01 * S(t * 3))}
        root = Vector((0, 0, -0.29 * k))
        for i in range(nt): P[f'tail{i + 1}'] = RX(0.55 if i == 0 else 0.05) @ RZ(0.3)
        for s in 'LR':
            sg = 1 if s == 'L' else -1
            leg_front(P, root, s, Vector((fl[3][0] * sg, fl[0][1] - 0.36 * k, 0.02 * k)), Vector((0, -1, -0.15)))
            leg_hind(P, root, s, Vector((hl[3][0] * sg * 1.6, hl[0][1] - 0.08 * k, 0.03 * k)), Vector((0, -1, 0.05)), Vector((0, -1, -0.1)))
        return P, root

    write_action(arm, 'idle', 90, idle)
    write_action(arm, 'walk', round(DUR['walk'] * FPS), lambda t: gait(t, 'walk'))
    write_action(arm, 'run', round(DUR['run'] * FPS), lambda t: gait(t, 'run'))
    write_action(arm, 'sit', 90, sit)
    write_action(arm, 'lie', 120, lie)
    if dog: write_action(arm, 'sniff', round(DUR['sniff'] * FPS), lambda t: gait(t, 'sniff'))
    return ob, arm, SPEED


# ------------------------------------------------------------------ chim bồ câu
LOW = 0.06


def pigeon():
    reset()
    body_pts = [(x, y, z - LOW) for x, y, z in [(0, 0.10, 0.165), (0, 0.05, 0.165), (0, -0.01, 0.16), (0, -0.055, 0.175), (0, -0.075, 0.215),
                (0, -0.085, 0.255), (0, -0.095, 0.275), (0, -0.112, 0.27), (0, -0.124, 0.266), (0, -0.136, 0.262)]]
    br = [(0.03, 0.025), (0.05, 0.045), (0.06, 0.055), (0.055, 0.058), (0.033, 0.035), (0.024, 0.024), (0.023, 0.024),
          (0.009, 0.008), (0.005, 0.005), (0.002, 0.002)]
    edges = list(zip(range(9), range(1, 10)))
    pts, rad = list(body_pts), list(br)
    # chân (đùi ẩn trong thân, cẳng đỏ hồng)
    for sgn in (1, -1):
        base = len(pts)
        pts += [(sgn * 0.02, 0.01, 0.13 - LOW), (sgn * 0.022, 0.008, 0.036), (sgn * 0.022, -0.002, 0.008), (sgn * 0.022, -0.035, 0.004)]
        rad += [(0.016, 0.016), (0.0045, 0.0045), (0.004, 0.004), (0.003, 0.003)]
        edges += [(2, base), (base, base + 1), (base + 1, base + 2), (base + 2, base + 3)]
    body = skin_body('Body', pts, edges, rad)

    def plum(co, n):
        grey = np.array([0.55, 0.57, 0.62]); dark = np.array([0.28, 0.30, 0.36]); head = np.array([0.36, 0.38, 0.46])
        if co.z < 0.135 - LOW: return (0.78, 0.30, 0.32)                          # chân đỏ hồng
        if co.y < -0.108: return (0.20, 0.18, 0.18) if co.y < -0.118 else (0.90, 0.88, 0.85)   # mỏ đen, gốc mỏ trắng
        if co.z > 0.2 - LOW and co.y < -0.05:
            # cổ ánh xanh lục – tím (đổi theo hướng pháp tuyến)
            irid = 0.5 + 0.5 * math.sin(n.x * 3 + n.y * 2)
            c = np.array([0.25, 0.48, 0.38]) * irid + np.array([0.46, 0.30, 0.52]) * (1 - irid)
            if co.z > 0.245 - LOW: c = head
            return tuple(c)
        c = grey + (dark - grey) * max(0.0, (co.y - 0.07) / 0.04)            # đuôi sẫm
        return tuple(np.clip(c, 0, 1))
    paint(body, plum)
    parts = [body]
    # đuôi xoè
    tail = poly_sheet('Tail', [(-0.02, 0.08, 0), (0.02, 0.08, 0), (0.042, 0.2, 0), (0, 0.208, 0), (-0.042, 0.2, 0)], 0.006, 1)
    tail.location = (0, 0, 0.16 - LOW); tail.rotation_euler = (math.radians(-6), 0, 0)
    bpy.context.view_layer.objects.active = tail; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    paint(tail, lambda co, n: (0.12, 0.12, 0.15) if co.y > 0.175 else (0.45, 0.47, 0.53))
    parts.append(tail)
    # cánh (tư thế nghỉ: dang ngang; hoạt ảnh gập vào thân)
    for sgn in (1, -1):
        o = [(0.035, -0.035, 0), (0.17, -0.03, 0), (0.30, 0.0, 0), (0.34, 0.04, 0), (0.25, 0.07, 0), (0.15, 0.06, 0), (0.035, 0.045, 0)]
        w = poly_sheet('Wing', [(sgn * x, y, z) for x, y, z in (o if sgn > 0 else o[::-1])], 0.008, 2)
        w.location = (0, 0, 0.19 - LOW)
        bpy.context.view_layer.objects.active = w; bpy.ops.object.transform_apply(location=True)
        def wcol(co, n, sgn=sgn):
            ax = abs(co.x)
            c = np.array([0.56, 0.58, 0.63])
            if ax > 0.24: c = np.array([0.18, 0.18, 0.22])                     # đầu cánh sẫm
            elif 0.05 < co.y < 0.068 and ax < 0.18 or 0.025 < co.y < 0.04 and ax < 0.16: c = np.array([0.15, 0.15, 0.17])   # 2 vạch đen
            if n.z < -0.5: c = c * 0.9 + 0.08
            return tuple(np.clip(c, 0, 1))
        paint(w, wcol)
        parts.append(w)
    for sgn in (1, -1):
        e = prim('sphere', 'Eye', (sgn * 0.016, -0.1, 0.275 - LOW), r=0.0055, seg=10, rings=6)
        paint(e, lambda co, n: (0.85, 0.35, 0.05)); parts.append(e)
    feat = make_material('feather_pigeon', save_pbr('feather', 'feather'), tile=9.0)
    glossy = plain_material('eye_pigeon', (0, 0, 0), rough=0.1)
    for p in parts: assign(p, glossy if p.name.startswith('Eye') else feat)
    for p in parts:
        if not p.name.startswith('Eye'): uv_project(p)
    ob = join(parts, 'pigeon')
    L_ = LOW
    B = [('root', (0, 0, 0), (0, 0, 0.05), None), ('body', (0, 0.06, 0.165 - L_), (0, -0.05, 0.172 - L_), 'root'),
         ('neck', (0, -0.05, 0.172 - L_), (0, -0.085, 0.25 - L_), 'body'), ('head', (0, -0.085, 0.25 - L_), (0, -0.136, 0.262 - L_), 'neck'),
         ('tail', (0, 0.08, 0.16 - L_), (0, 0.2, 0.15 - L_), 'body')]
    for s, sg in (('L', 1), ('R', -1)):
        B += [(f'wing.{s}', (sg * 0.035, 0.0, 0.19 - L_), (sg * 0.17, 0.0, 0.19 - L_), 'body'), (f'wingtip.{s}', (sg * 0.17, 0.0, 0.19 - L_), (sg * 0.33, 0.04, 0.19 - L_), f'wing.{s}'),
              (f'leg.{s}', (sg * 0.02, 0.01, 0.13 - L_), (sg * 0.022, -0.002, 0.008), 'body'), (f'toe.{s}', (sg * 0.022, -0.002, 0.008), (sg * 0.022, -0.035, 0.004), f'leg.{s}')]
    arm = armature('pigeon_rig', B)
    bind(ob, arm)

    def fold(P, amt=1.0):
        # gập cánh: quét ra sau sát thân, đầu cánh chéo lên đuôi
        for s, sg in (('L', 1), ('R', -1)):
            P[f'wing.{s}'] = RZ(sg * 1.45 * amt) @ RY(sg * 0.25 * amt)
            P[f'wingtip.{s}'] = RZ(sg * 1.2 * amt)

    def idle(t):
        P = {}; fold(P)
        P['head'] = RZ(0.35 * S(t, 0.1)) @ RX(0.05 * S(t * 2))
        P['body'] = RX(0.01 * S(t * 2))
        return P, (0, 0, 0)

    def walk(t):
        P = {}; fold(P)
        # gật đầu đặc trưng: đầu giữ yên rồi giật về trước
        bob = (t * 2) % 1
        fwd = 0.35 if bob < 0.5 else 0.35 - 0.7 * (bob - 0.5) * 2
        P['neck'] = RX(-fwd * 0.6); P['head'] = RX(fwd * 0.6)
        for s, ph in (('L', 0), ('R', 0.5)):
            P[f'leg.{s}'] = RX(0.45 * S(t, ph)); P[f'toe.{s}'] = RX(-0.3 * max(0, C(t, ph)))
        P['body'] = RY(0.06 * S(t))
        return P, (0, 0, 0.004 * abs(S(t)))

    def peck(t):
        P = {}; fold(P)
        d = max(0.0, S(t * 2)) ** 0.5
        P['body'] = RX(0.35 * d); P['neck'] = RX(0.9 * d); P['head'] = RX(0.4 * d)
        P['tail'] = RX(-0.4 * d)
        return P, (0, 0, 0)

    def fly(t):
        P = {}
        for s, sg in (('L', 1), ('R', -1)):
            fl = S(t)
            P[f'wing.{s}'] = RY(-sg * 0.75 * fl) @ RZ(sg * 0.1 * C(t))
            P[f'wingtip.{s}'] = RY(-sg * 0.45 * S(t, -0.1))
            P[f'leg.{s}'] = RX(1.2)
        P['tail'] = RX(-0.1)
        P['body'] = RX(-0.05 * S(t))
        return P, (0, 0, 0.015 * S(t, 0.25))

    def glide(t):
        P = {}
        for s, sg in (('L', 1), ('R', -1)):
            P[f'wing.{s}'] = RY(-sg * 0.12) @ RX(0.02 * S(t)); P[f'leg.{s}'] = RX(1.2)
        return P, (0, 0, 0)

    write_action(arm, 'idle', 90, idle)
    write_action(arm, 'walk', 24, walk)
    write_action(arm, 'peck', 40, peck)
    write_action(arm, 'fly', 9, fly)
    write_action(arm, 'glide', 60, glide)
    return ob, arm, {'walk': 0.35, 'run': 0.9, 'fly': 7.0}


def export(path, ob):
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects:
        if o.type in ('MESH', 'ARMATURE'): o.select_set(True)
    kw = dict(filepath=path, export_format='GLB', use_selection=True,
              export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
              export_frame_step=1, export_def_bones=False, export_optimize_animation_size=True,
              export_image_format='JPEG', export_jpeg_quality=86, export_image_quality=86,
              export_skins=True, export_morph=False, export_apply=False, export_yup=True,
              export_extras=False, export_lights=False, export_cameras=False)
    try: bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    except TypeError: bpy.ops.export_scene.gltf(**kw)
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    log('EXPORTED', path, os.path.getsize(path) // 1024, 'KB', tris, 'tam giác')
    return tris


META = {}
only = os.environ.get('ONLY', 'dog,cat,pigeon').split(',')
for kind in only:
    ob, arm, speed = pigeon() if kind == 'pigeon' else quadruped(kind)
    # giảm đa giác về mức trò chơi
    target = {'dog': 7000, 'cat': 5000, 'pigeon': 2600}[kind]
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if n > target:
        bpy.context.view_layer.objects.active = ob
        m = ob.modifiers.new('Dec', 'DECIMATE'); m.ratio = target / n
        bpy.ops.object.modifier_move_to_index(modifier='Dec', index=0)
        bpy.ops.object.modifier_apply(modifier='Dec')
    tris = export(os.path.join(OUT, f'{kind}.glb'), ob)
    META[kind] = dict(tris=tris, clips=sorted(a.name for a in bpy.data.actions), speed=speed)
json.dump(META, open(os.path.join(OUT, 'animals.json' if len(only) == 3 else f'animals_{"_".join(only)}.json'), 'w'), ensure_ascii=False, indent=1)
log('XONG', META)
