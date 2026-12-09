"""Dựng phương tiện giao thông Hà Nội bằng Blender (mặt cong subdivision, không dùng khối hộp làm hình cuối).
python vehicles.py -- <thư mục ra models/env>   (ONLY=moto,car,bus để chọn)

Quy ước: đầu xe hướng -Y trong Blender = +Z trong glTF (khớp hướng quay trong game), gốc toạ độ ở mặt đất giữa xe.
Vật liệu thân xe tên chứa 'paint' để game nhuộm màu từng chiếc (instanceColor).
"""
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix

OUT = sys.argv[-1]
os.makedirs(OUT, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color, metal=0.0, rough=0.5, emit=None, clearcoat=False):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 2.0
    if clearcoat:
        b.inputs['Coat Weight'].default_value = 0.6
    return m


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def cage(name, pts_fn, m, level=2, smooth=True):
    """Lưới lồng từ danh sách tiết diện (vòng 4–8 điểm) dọc trục, làm mịn bằng Subdivision."""
    rings = pts_fn()
    bm = bmesh.new()
    vr = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(rings[0])
    for a, b in zip(vr, vr[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    bm.faces.new(list(reversed(vr[0])))
    bm.faces.new(vr[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    me.materials.append(m)
    if level:
        sd = ob.modifiers.new('sd', 'SUBSURF')
        sd.levels = level
        sd.render_levels = level
    for p in me.polygons:
        p.use_smooth = smooth
    return ob


def section(y, z0, z1, w, w_top=None, bulge=0.0, n=8):
    """Tiết diện bo tròn: hình thang (đáy rộng w, đỉnh w_top) cao từ z0 tới z1 tại toạ độ y."""
    wt = w if w_top is None else w_top
    pts = []
    for k in range(n):
        a = k / n * math.tau
        c, s = math.cos(a), math.sin(a)
        z = (z0 + z1) / 2 + s * (z1 - z0) / 2
        ww = (w + (wt - w) * (s * 0.5 + 0.5)) / 2
        x = c * ww * (1 + bulge * (1 - abs(s)))
        pts.append(Vector((x, y, z)))
    return pts


def prim(kind, m, **kw):
    getattr(bpy.ops.mesh, 'primitive_' + kind + '_add')(**kw)
    ob = bpy.context.active_object
    ob.data.materials.clear()
    ob.data.materials.append(m)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def tube(a, b, r, m, verts=10):
    a, b = Vector(a), Vector(b)
    d = b - a
    ob = prim('cylinder', m, vertices=verts, radius=r, depth=d.length, location=(a + b) / 2)
    ob.rotation_mode = 'QUATERNION'
    ob.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return ob


def wheel(y, r, tire_r, width, mats, x=0.0, spokes=0):
    t = prim('torus', mats['tire'], major_radius=r - tire_r, minor_radius=tire_r, major_segments=28, minor_segments=10, location=(x, y, r))
    t.rotation_euler = (0, math.pi / 2, 0)
    t.scale = (1, 1, width / (2 * tire_r))
    rim = prim('cylinder', mats['rim'], vertices=24, radius=(r - tire_r * 1.6), depth=width * 0.7, location=(x, y, r))
    rim.rotation_euler = (0, math.pi / 2, 0)
    hub = prim('cylinder', mats['chrome'], vertices=12, radius=0.04, depth=width * 1.1, location=(x, y, r))
    hub.rotation_euler = (0, math.pi / 2, 0)
    return [t, rim, hub]


def finish(objs, name, decimate_to=None):
    for o in bpy.data.objects:
        o.select_set(o in objs)
    bpy.context.view_layer.objects.active = objs[0]
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for md in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    ob = bpy.context.active_object
    ob.name = name
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if decimate_to and n > decimate_to:
        d = ob.modifiers.new('dec', 'DECIMATE'); d.ratio = decimate_to / n
        bpy.ops.object.modifier_apply(modifier='dec')
    bpy.ops.object.shade_auto_smooth(angle=math.radians(40))
    path = f'{OUT}/{name}.glb'
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_yup=True, export_apply=True,
                              export_materials='EXPORT', export_animations=False)
    print('->', name, sum(len(p.vertices) - 2 for p in ob.data.polygons), 'tam giác', os.path.getsize(path) // 1024, 'KB')


def common_mats():
    return {
        'paint': mat('body_paint', (0.8, 0.8, 0.8), 0.3, 0.28, clearcoat=True),
        'black': mat('plastic_black', (0.03, 0.03, 0.035), 0.0, 0.45),
        'tire': mat('tire', (0.025, 0.025, 0.025), 0.0, 0.85),
        'rim': mat('rim', (0.55, 0.56, 0.58), 0.9, 0.3),
        'chrome': mat('chrome', (0.9, 0.9, 0.92), 1.0, 0.12),
        'seat': mat('seat_leather', (0.05, 0.045, 0.04), 0.0, 0.55),
        'light': mat('headlight', (0.9, 0.9, 0.85), 0.0, 0.05, emit=(1.0, 0.95, 0.85)),
        'tail': mat('taillight', (0.6, 0.02, 0.02), 0.0, 0.15, emit=(0.8, 0.0, 0.0)),
        'glass': mat('glass_dark', (0.02, 0.03, 0.04), 0.6, 0.05),
        'plate': mat('plate', (0.92, 0.92, 0.9), 0.1, 0.4),
    }


# ------------------------------------------------------------------ xe tay ga
def scooter():
    reset()
    M = common_mats()
    objs = []
    # thân sau (dưới yên): bo tròn, thuôn về đuôi
    objs.append(cage('rear', lambda: [
        section(0.02, 0.28, 0.62, 0.30, 0.30),
        section(0.25, 0.30, 0.76, 0.36, 0.34, 0.1),
        section(0.55, 0.36, 0.80, 0.34, 0.30, 0.1),
        section(0.80, 0.50, 0.78, 0.20, 0.16),
    ], M['paint']))
    # sàn để chân
    objs.append(cage('floor', lambda: [
        section(-0.42, 0.22, 0.33, 0.30),
        section(-0.1, 0.22, 0.32, 0.34),
        section(0.08, 0.24, 0.40, 0.30),
    ], M['black'], level=1))
    # yếm trước (che chân) cong về phía trước
    objs.append(cage('shield', lambda: [
        section(-0.40, 0.28, 0.96, 0.40, 0.30, 0.15),
        section(-0.52, 0.30, 0.98, 0.44, 0.28, 0.25),
        section(-0.62, 0.42, 0.92, 0.30, 0.18, 0.2),
    ], M['paint']))
    # đầu xe (ốp tay lái)
    objs.append(cage('head', lambda: [
        section(-0.40, 0.98, 1.10, 0.30, 0.22),
        section(-0.52, 0.96, 1.12, 0.52, 0.40, 0.2),
        section(-0.62, 0.97, 1.06, 0.30, 0.20),
    ], M['paint']))
    # yên
    objs.append(cage('seat', lambda: [
        section(-0.02, 0.76, 0.86, 0.30, 0.26),
        section(0.30, 0.78, 0.90, 0.34, 0.30, 0.1),
        section(0.68, 0.80, 0.88, 0.24, 0.20),
    ], M['seat']))
    # chắn bùn trước
    objs.append(cage('fender', lambda: [
        section(-0.88, 0.42, 0.47, 0.14),
        section(-0.74, 0.50, 0.55, 0.16),
        section(-0.58, 0.46, 0.51, 0.15),
    ], M['paint'], level=1))
    # phuộc trước, tay lái, gương
    objs.append(tube((0, -0.73, 0.24), (0, -0.56, 0.98), 0.03, M['chrome']))
    for sx in (-1, 1):
        objs.append(tube((0.18 * sx, -0.52, 1.05), (0.36 * sx, -0.50, 1.04), 0.017, M['black']))
        objs.append(tube((0.30 * sx, -0.50, 1.04), (0.37 * sx, -0.50, 1.04), 0.022, M['black']))
        objs.append(tube((0.22 * sx, -0.50, 1.08), (0.27 * sx, -0.46, 1.28), 0.008, M['chrome']))
        mr = prim('uv_sphere', M['chrome'], segments=12, ring_count=8, radius=0.05, location=(0.28 * sx, -0.46, 1.3))
        mr.scale = (1.1, 0.35, 0.7)
        objs.append(mr)
    # đèn pha, đèn hậu, biển số, ống xả
    hl = prim('uv_sphere', M['light'], segments=16, ring_count=8, radius=0.07, location=(0, -0.66, 1.03))
    hl.scale = (1.4, 0.5, 0.7); objs.append(hl)
    tl = prim('uv_sphere', M['tail'], segments=12, ring_count=6, radius=0.05, location=(0, 0.82, 0.66))
    tl.scale = (1.6, 0.4, 0.6); objs.append(tl)
    pl = prim('cube', M['plate'], size=1, location=(0, 0.86, 0.5)); pl.scale = (0.19, 0.01, 0.14); objs.append(pl)
    objs.append(tube((0.17, 0.1, 0.24), (0.19, 0.72, 0.34), 0.045, M['chrome'], 14))
    # bánh xe (bánh nhỏ xe ga)
    objs += wheel(-0.73, 0.255, 0.055, 0.11, M)
    objs += wheel(0.58, 0.255, 0.06, 0.12, M)
    # chân chống giữa
    objs.append(tube((0.05, 0.05, 0.22), (0.05, 0.12, 0.0), 0.015, M['black']))
    finish(objs, 'moto', 9000)


# ------------------------------------------------------------------ ô tô con (sedan)
def rrect(y, z0, z1, w, wt=None, r=0.12, k=3):
    """Tiết diện chữ nhật bo góc (bề rộng đáy w, đỉnh wt) tại y."""
    wt = w if wt is None else wt
    pts = []
    corners = [(w / 2 - r, z0 + r, -90), (wt / 2 - r, z1 - r, 0), (-wt / 2 + r, z1 - r, 90), (-w / 2 + r, z0 + r, 180)]
    for cx, cz, a0 in corners:
        for i in range(k):
            a = math.radians(a0 + 90 * i / (k - 1))
            pts.append(Vector((cx + math.cos(a) * r, y, cz + math.sin(a) * r)))
    return pts


def apply_mods(o):
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)


def cut_arches(body, wheels_at, r):
    for (x, y) in wheels_at:
        bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=r, depth=0.6, location=(x, y, 0.32), rotation=(0, math.pi / 2, 0))
        c = bpy.context.active_object
        bo = body.modifiers.new('cut', 'BOOLEAN'); bo.operation = 'DIFFERENCE'; bo.object = c; bo.solver = 'EXACT'
        apply_mods(body)
        bpy.data.objects.remove(c, do_unlink=True)


def car():
    reset()
    M = common_mats()
    objs = []
    body = cage('body', lambda: [
        rrect(-2.24, 0.34, 0.64, 1.46, 1.40, 0.1),
        rrect(-2.16, 0.27, 0.74, 1.68, 1.60, 0.12),
        rrect(-1.90, 0.25, 0.82, 1.76, 1.68, 0.12),
        rrect(-1.20, 0.24, 0.88, 1.78, 1.70, 0.12),
        rrect(0.20, 0.24, 0.90, 1.78, 1.70, 0.12),
        rrect(1.40, 0.24, 0.92, 1.78, 1.70, 0.12),
        rrect(1.95, 0.27, 0.93, 1.74, 1.66, 0.12),
        rrect(2.20, 0.33, 0.88, 1.62, 1.52, 0.1),
        rrect(2.26, 0.40, 0.80, 1.50, 1.40, 0.08),
    ], M['paint'], level=1)
    apply_mods(body)
    cut_arches(body, [(sx * 0.8, y) for sx in (-1, 1) for y in (-1.38, 1.36)], 0.37)
    objs.append(body)
    objs.append(cage('cabin', lambda: [
        rrect(-1.05, 0.86, 0.93, 1.62, 1.58, 0.03),
        rrect(-0.40, 0.86, 1.42, 1.62, 1.22, 0.1),
        rrect(0.90, 0.86, 1.44, 1.62, 1.22, 0.1),
        rrect(1.55, 0.86, 1.05, 1.60, 1.46, 0.06),
        rrect(1.80, 0.86, 0.94, 1.58, 1.54, 0.03),
    ], M['glass'], level=1))
    objs.append(cage('roof', lambda: [
        rrect(-0.28, 1.40, 1.46, 1.22, 1.16, 0.03),
        rrect(0.86, 1.42, 1.48, 1.22, 1.16, 0.03),
    ], M['paint'], level=1))
    for sx in (-1, 1):
        hl = prim('uv_sphere', M['light'], segments=16, ring_count=8, radius=0.13, location=(0.56 * sx, -2.17, 0.68))
        hl.scale = (1.6, 0.3, 0.42); objs.append(hl)
        tl = prim('uv_sphere', M['tail'], segments=12, ring_count=6, radius=0.12, location=(0.6 * sx, 2.22, 0.78))
        tl.scale = (1.5, 0.25, 0.42); objs.append(tl)
        mr = prim('uv_sphere', M['paint'], segments=12, ring_count=8, radius=0.08, location=(0.93 * sx, -0.85, 0.98))
        mr.scale = (1.1, 0.6, 0.6); objs.append(mr)
        for y in (-1.38, 1.36):
            objs += wheel(y, 0.31, 0.085, 0.21, M, x=0.77 * sx)
            # vòm bánh đen
            ar = prim('torus', M['black'], major_radius=0.36, minor_radius=0.025, major_segments=24, minor_segments=6, location=(0.86 * sx, y, 0.32))
            ar.rotation_euler = (0, math.pi / 2, 0); objs.append(ar)
        # tay nắm cửa
        for y in (-0.35, 0.65):
            h = prim('cube', M['chrome'], size=1, location=(0.89 * sx, y, 0.82)); h.scale = (0.02, 0.14, 0.03); objs.append(h)
    gr = prim('cube', M['black'], size=1, location=(0, -2.22, 0.52)); gr.scale = (0.8, 0.04, 0.14); objs.append(gr)
    for y in (-2.27, 2.29):
        pl = prim('cube', M['plate'], size=1, location=(0, y, 0.46)); pl.scale = (0.52, 0.015, 0.11); objs.append(pl)
    finish(objs, 'car', 9000)


if __name__ == '__main__':
    only = os.environ.get('ONLY', 'moto,car').split(',')
    if 'moto' in only: scooter()
    if 'car' in only: car()
