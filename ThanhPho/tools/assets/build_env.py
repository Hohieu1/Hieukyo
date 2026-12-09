"""Xử lý mô hình Poly Haven (CC0) thành GLB nhẹ cho iPhone.

Chạy bằng Python có module bpy (Blender 4.x/5.x):
    python build_env.py -- <thư mục Poly Haven có models/> <thư mục thẻ lá> <thư mục ra>

- Cây: thân + cành thật (giảm đa giác), tán lá dựng lại bằng thẻ cành lá alpha
  đặt đúng vị trí cụm lá gốc (k-means), pháp tuyến hướng ra ngoài tán.
  Mỗi cây có 2 mức chi tiết: lod0 (gần) và lod1 (xa).
- Đồ vật đường phố: bỏ bản cũ/gỉ trùng lặp, gộp mảnh, giảm đa giác, đặt gốc ở chân.
- Ảnh vân bề mặt thu về 512 px, xuất WebP.
"""
import bpy, bmesh, sys, os, random, math
import numpy as np
from mathutils import Vector, Matrix

SRC, CARDS, OUT = sys.argv[-3:]
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(11)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def imp(name):
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/models/{name}/{name}_1k.gltf')
    return [o for o in bpy.data.objects if o.type == 'MESH']


def tris(objs):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)


def bake(objs):
    """Bỏ cha, áp dụng biến đổi để toạ độ nằm trong mesh."""
    for o in bpy.data.objects:
        o.select_set(False)
    for o in objs:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def join(objs, name):
    for o in bpy.data.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    return o


def decimate(o, target):
    n = tris([o])
    if n <= target:
        return
    m = o.modifiers.new('dec', 'DECIMATE')
    m.ratio = target / n
    m.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='dec')


def drop(objs):
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)


def ground(objs, center=True):
    """Đưa gốc về chân vật (z=0), giữa theo x,y."""
    pts = np.array([list(o.matrix_world @ v.co) for o in objs for v in o.data.vertices])
    mn, mx = pts.min(0), pts.max(0)
    off = Vector((-(mn[0] + mx[0]) / 2 if center else 0, -(mn[1] + mx[1]) / 2 if center else 0, -mn[2]))
    for o in objs:
        o.data.transform(Matrix.Translation(off))
    return mx - mn


def shrink_images(maxs=512):
    for img in bpy.data.images:
        if img.size[0] > maxs or img.size[1] > maxs:
            w, h = img.size
            k = maxs / max(w, h)
            img.scale(max(1, int(w * k)), max(1, int(h * k)))


def export(objs, path, fmt='WEBP'):
    for o in bpy.data.objects:
        o.select_set(o in objs)
    bpy.context.view_layer.objects.active = objs[0]
    shrink_images()
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB',
                              export_image_format=fmt, export_image_quality=82,
                              export_yup=True, export_apply=True, export_texcoords=True,
                              export_normals=True, export_materials='EXPORT',
                              export_animations=False, export_extras=False)
    print('->', os.path.basename(path), tris(objs), 'tam giác', os.path.getsize(path) // 1024, 'KB')


# ---------------------------------------------------------------- cây
def leaf_positions(o):
    """Tâm của từng mảnh lá rời (union-find trên đỉnh)."""
    me = o.data
    nv = len(me.vertices)
    par = np.arange(nv)

    def find(a):
        r = a
        while par[r] != r:
            r = par[r]
        while par[a] != r:
            par[a], a = r, par[a]
        return r
    for e in me.edges:
        a, b = find(e.vertices[0]), find(e.vertices[1])
        if a != b:
            par[a] = b
    roots = np.array([find(i) for i in range(nv)])
    co = np.zeros(nv * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    _, lab = np.unique(roots, return_inverse=True)
    k = lab.max() + 1
    cnt = np.bincount(lab, minlength=k)
    cen = np.stack([np.bincount(lab, co[:, i], k) for i in range(3)], 1) / cnt[:, None]
    return cen


def kmeans(p, k, it=12):
    c = p[rng.choice(len(p), k, replace=False)]
    for _ in range(it):
        d = ((p[:, None, :] - c[None, :, :]) ** 2).sum(-1) if len(p) * k < 4e7 else None
        if d is None:
            lab = np.concatenate([((p[i:i + 4000, None] - c[None]) ** 2).sum(-1).argmin(1) for i in range(0, len(p), 4000)])
        else:
            lab = d.argmin(1)
        for j in range(k):
            m = lab == j
            if m.any():
                c[j] = p[m].mean(0)
    rad = np.array([np.sqrt(((p[lab == j] - c[j]) ** 2).sum(1).mean()) if (lab == j).any() else 0 for j in range(k)])
    return c, rad, np.bincount(lab, minlength=k)


def card_material(name, png):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(png)
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.62
    bsdf.inputs['Metallic'].default_value = 0.0
    mat.blend_method = 'CLIP' if hasattr(mat, 'blend_method') else None
    try:
        mat.surface_render_method = 'DITHERED'
    except Exception:
        pass
    mat.alpha_threshold = 0.45 if hasattr(mat, 'alpha_threshold') else None
    mat.use_backface_culling = False
    return mat


def crown(name, cen, rad, axis_xy, crown_c, mat, per=2, scale=2.3, min_size=0.5):
    """Thẻ cành lá cắt chéo nhau tại tâm mỗi cụm; pháp tuyến hướng ra ngoài tán."""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    nrm = []
    for c, r in zip(cen, rad):
        c = Vector(c)
        size = max(min_size, r * scale)
        out = c - Vector((axis_xy[0], axis_xy[1], c.z - 0.25 * size))
        out = out.normalized() if out.length > 1e-3 else Vector((0, 0, 1))
        up = (out + Vector((0, 0, 0.6))).normalized()      # cành vươn ra và lên
        base = c - up * size * 0.45
        spin = random.uniform(0, math.pi)
        for q in range(per):
            a = spin + q * math.pi / per
            side = Vector((math.cos(a), math.sin(a), 0))
            side = (side - up * side.dot(up))
            side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
            w = side * size * 0.5
            vs = [bm.verts.new(base - w), bm.verts.new(base + w), bm.verts.new(base + w + up * size), bm.verts.new(base - w + up * size)]
            f = bm.faces.new(vs)
            for l, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
                l[uvl].uv = uv
            for v in vs:
                n = (v.co - Vector(crown_c))
                n.z *= 0.6
                nrm.append(n.normalized())
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    # pháp tuyến tuỳ biến theo vòng (mỗi mặt 4 vòng, thứ tự trùng thứ tự đỉnh tạo)
    loops = []
    for p in me.polygons:
        for li in p.loop_indices:
            loops.append(nrm[me.loops[li].vertex_index])
    try:
        me.normals_split_custom_set(loops)
    except Exception as e:
        print('normals', e)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ---------------------------------------------------------------- cây phố tự sinh
# Thân/cành: ống thon nhiều đoạn, vỏ PBR thật (vỏ cây island_tree_02 của Poly Haven).
# Tán: thẻ cành lá (ảnh lá thật) đặt dọc cành cấp cuối, pháp tuyến hướng ra ngoài tán.
TREES = {
    # dáng xà cừ / sấu: thân thẳng cao, tán vòm rộng
    'tree_a': dict(h=7.2, r=0.32, kids=[8, 5, 4], start=[0.5, 0.25, 0.3], ang=[52, 46, 40], lr=[0.62, 0.55, 0.6],
                   up=[0.0, 0.25, 0.18], segs=[9, 6, 4], sides=[10, 7, 5], card=1.45, per=7, card_png='leafcard_a.png', seed=4),
    # dáng bàng: cành toả ngang thành tầng
    'tree_b': dict(h=4.2, r=0.24, kids=[9, 5, 3], start=[0.35, 0.3, 0.3], ang=[78, 40, 38], lr=[0.75, 0.5, 0.6],
                   up=[0.0, 0.08, 0.15], segs=[8, 6, 4], sides=[9, 6, 5], card=1.35, per=6, card_png='leafcard_b.png', seed=9),
    # cây non vỉa hè
    'tree_c': dict(h=3.4, r=0.12, kids=[6, 4, 0], start=[0.45, 0.3, 0.3], ang=[40, 42, 40], lr=[0.55, 0.55, 0.6],
                   up=[0.0, 0.35, 0.2], segs=[7, 5, 3], sides=[7, 5, 4], card=1.1, per=7, card_png='leafcard_b.png', seed=2),
}


def rot(v, axis, ang):
    return Matrix.Rotation(ang, 3, axis) @ v


def skeleton(P):
    rnd = random.Random(P['seed'])
    branches = []   # (pts, rads, level)

    def grow(p, d, length, radius, lv):
        n = P['segs'][lv]
        pts, rads = [p.copy()], [radius]
        for i in range(1, n + 1):
            t = i / n
            wob = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.4, 0.4))) * (0.10 if lv == 0 else 0.22)
            d = (d + wob + Vector((0, 0, P['up'][lv])) * (1 / n) * 3).normalized()
            if lv > 0 and d.z < -0.25:
                d.z = -0.25; d.normalize()
            p = p + d * (length / n)
            pts.append(p.copy())
            rads.append(radius * (1 - 0.72 * t) if lv < 2 else radius * (1 - 0.85 * t))
        branches.append((pts, rads, lv))
        if lv + 1 >= len(P['kids']) or P['kids'][lv] == 0:
            return
        k = P['kids'][lv]
        base_az = rnd.uniform(0, math.tau)
        for j in range(k):
            t = P['start'][lv] + (1 - P['start'][lv]) * ((j + rnd.uniform(0.1, 0.9)) / k)
            f = t * n
            i0 = min(n - 1, int(f))
            q = pts[i0].lerp(pts[i0 + 1], f - i0)
            rr = rads[i0] + (rads[i0 + 1] - rads[i0]) * (f - i0)
            pd = (pts[i0 + 1] - pts[i0]).normalized()
            side = pd.cross(Vector((0, 0, 1)) if abs(pd.z) < 0.95 else Vector((1, 0, 0))).normalized()
            side = rot(side, pd, base_az + j * 2.39996 + rnd.uniform(-0.3, 0.3))
            a = math.radians(P['ang'][lv] + rnd.uniform(-10, 10))
            cd = (pd * math.cos(a) + side * math.sin(a)).normalized()
            L = length * P['lr'][lv] * (1.15 - 0.45 * t if lv == 0 else 1.0 - 0.4 * t) * rnd.uniform(0.85, 1.15)
            grow(q - pd * rr * 0.5, cd, L, max(0.025, rr * 0.62), lv + 1)

    grow(Vector((0, 0, -0.15)), Vector((0, 0, 1)), P['h'], P['r'], 0)
    return branches


def tubes(name, branches, sides_by_lv, mat, maxlv=9, flare=True):
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    for pts, rads, lv in branches:
        if lv > maxlv:
            continue
        S = max(3, sides_by_lv[min(lv, len(sides_by_lv) - 1)])
        rings, prev_n = [], None
        circ = max(1, round(2 * math.pi * rads[0] / 0.45))
        acc = 0.0
        for i, (p, r) in enumerate(zip(pts, rads)):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            if prev_n is None:
                prev_n = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.95 else Vector((1, 0, 0))).normalized()
            prev_n = (prev_n - d * prev_n.dot(d)).normalized()   # khung vận chuyển song song
            b = d.cross(prev_n)
            if i:
                acc += (p - pts[i - 1]).length
            rr = r * (1 + (0.55 * max(0, 1 - p.z / 0.6) if (flare and lv == 0) else 0))   # bạnh gốc
            ring = []
            for k in range(S):
                a = k / S * math.tau
                bump = 1 + 0.06 * math.sin(a * 3 + i) if lv == 0 else 1
                ring.append(bm.verts.new(p + (prev_n * math.cos(a) + b * math.sin(a)) * rr * bump))
            rings.append((ring, acc))
        for (r0, v0), (r1, v1) in zip(rings, rings[1:]):
            for k in range(S):
                k1 = (k + 1) % S
                f = bm.faces.new((r0[k], r0[k1], r1[k1], r1[k]))
                u0, u1 = k / S * circ, (k + 1) / S * circ
                for l, uv in zip(f.loops, ((u0, v0 / 0.9), (u1, v0 / 0.9), (u1, v1 / 0.9), (u0, v1 / 0.9))):
                    l[uvl].uv = uv
        # bịt đầu cành
        last = rings[-1][0]
        if len(last) > 2:
            bm.faces.new(last)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def bark_material():
    mat = bpy.data.materials.new('bark')
    mat.use_nodes = True
    nt = mat.node_tree
    b = nt.nodes['Principled BSDF']
    base = f'{SRC}/models/island_tree_02/textures/island_tree_02_'
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(base + 'diff_1k.jpg')
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    a = nt.nodes.new('ShaderNodeTexImage'); a.image = bpy.data.images.load(base + 'arm_1k.jpg'); a.image.colorspace_settings.name = 'Non-Color'
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(a.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(base + 'nor_gl_1k.jpg'); n.image.colorspace_settings.name = 'Non-Color'
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(n.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return mat


def leaf_cards(name, branches, P, mat, lv_min, per, size, rnd):
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    spots = []
    for pts, rads, lv in branches:
        if lv < lv_min:
            continue
        n = per if lv == lv_min else max(2, per // 2)
        for j in range(n):
            t = 0.25 + 0.75 * (j + rnd.uniform(0, 1)) / n
            f = t * (len(pts) - 1)
            i0 = min(len(pts) - 2, int(f))
            spots.append((pts[i0].lerp(pts[i0 + 1], f - i0), (pts[i0 + 1] - pts[i0]).normalized()))
    cen = sum((s[0] for s in spots), Vector()) / max(1, len(spots))
    nrm = []
    for p, d in spots:
        out = p - Vector((0, 0, p.z)) * 0 - Vector((0, 0, 0))
        out = Vector((p.x - 0, p.y - 0, (p.z - cen.z) * 0.8 + 0.6))
        out = out.normalized() if out.length > 1e-3 else Vector((0, 0, 1))
        up = (d * 0.55 + out * 0.45 + Vector((0, 0, 0.25))).normalized()
        s = size * rnd.uniform(0.8, 1.2)
        base = p - up * s * 0.15
        spin = rnd.uniform(0, math.pi)
        for q in range(2):
            a = spin + q * math.pi / 2
            side = Vector((math.cos(a), math.sin(a), rnd.uniform(-0.3, 0.3)))
            side = (side - up * side.dot(up))
            side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
            w = side * s * 0.5
            vs = [bm.verts.new(base - w), bm.verts.new(base + w), bm.verts.new(base + w + up * s), bm.verts.new(base - w + up * s)]
            f = bm.faces.new(vs)
            for l, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
                l[uvl].uv = uv
            for v in vs:
                nn = v.co - cen
                nn.z = nn.z * 0.7 + 0.35 * nn.length
                nrm.append(nn.normalized())
        # thẻ thứ ba gần nằm ngang: tán vẫn kín khi nhìn từ trên cao xuống
        a = rnd.uniform(0, math.pi)
        u1 = Vector((math.cos(a), math.sin(a), rnd.uniform(-0.25, 0.25))).normalized() * s * 0.5
        u2 = Vector((-math.sin(a), math.cos(a), rnd.uniform(-0.25, 0.25))).normalized() * s * 0.5
        c0 = p + up * s * 0.45
        vs = [bm.verts.new(c0 - u1 - u2), bm.verts.new(c0 + u1 - u2), bm.verts.new(c0 + u1 + u2), bm.verts.new(c0 - u1 + u2)]
        f = bm.faces.new(vs)
        for l, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            l[uvl].uv = uv
        for v in vs:
            nn = v.co - cen
            nn.z = nn.z * 0.7 + 0.35 * nn.length
            nrm.append(nn.normalized())
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    loops = [nrm[me.loops[li].vertex_index] for p in me.polygons for li in p.loop_indices]
    me.normals_split_custom_set(loops)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def tree(key):
    reset()
    P = TREES[key]
    rnd = random.Random(P['seed'] * 7)
    br = skeleton(P)
    bark = bark_material()
    card = card_material(key + '_card', f"{CARDS}/{P['card_png']}")
    last = len(P['kids']) - 1 if P['kids'][-1] else len(P['kids']) - 2
    last = max(l for _, _, l in br)
    w0 = tubes('lod0_wood', br, P['sides'], bark)
    l0 = leaf_cards('lod0_leaves', br, P, card, max(1, last), P['per'], P['card'], rnd)
    w1 = tubes('lod1_wood', br, [6, 4, 3], bark, maxlv=1)
    l1 = leaf_cards('lod1_leaves', [b for b in br if b[2] == max(1, last - 1)], P, card, max(1, last - 1), 4, P['card'] * 2.1, rnd)
    export([w0, l0, w1, l1], f'{OUT}/{key}.glb')
    print('  lod0', tris([w0, l0]), 'lod1', tris([w1, l1]))


# ---------------------------------------------------------------- đồ vật
def strip_alpha():
    for m in bpy.data.materials:
        if m.node_tree:
            for l in list(m.node_tree.links):
                if l.to_socket.name == 'Alpha':
                    m.node_tree.links.remove(l)


def prop(src, out, keep, target, height=None, center=True, opaque=False):
    reset()
    objs = imp(src)
    if opaque:
        strip_alpha()
    bake(objs)
    ks = [o for o in objs if keep(o.name)]
    drop([o for o in objs if o not in ks])
    o = join(ks, out)
    if height:
        k = height / ground([o])[2]
        o.data.transform(Matrix.Scale(k, 4))
    ground([o], center)
    decimate(o, target)
    export([o], f'{OUT}/{out}.glb', 'JPEG' if opaque else 'WEBP')


def pole():
    """Cột điện bê tông/gỗ có xà, sứ cách điện, máy biến áp (bộ dựng sẵn preset_01)."""
    reset()
    objs = imp('modular_electricity_poles')
    bake(objs)
    ks = [o for o in objs if o.name.startswith('preset_01_') and 'bolt' not in o.name and 'nail' not in o.name]
    drop([o for o in objs if o not in ks])
    o = join(ks, 'pole')
    s = 8.5 / ground([o])[2]     # cột điện phố Hà Nội cao ~8–9 m
    o.data.transform(Matrix.Scale(s, 4))
    ground([o])
    decimate(o, 5000)
    export([o], f'{OUT}/pole.glb')


if __name__ == '__main__':
    only = os.environ.get('ONLY', '')
    jobs = {
        'tree_a': lambda: tree('tree_a'),
        'tree_b': lambda: tree('tree_b'),
        'tree_c': lambda: tree('tree_c'),
        'lamp': lambda: prop('street_lamp_01', 'lamp', lambda n: True, 3500, height=5.2),
        'pole': pole,
        'hydrant': lambda: prop('fire_hydrant', 'hydrant', lambda n: 'aged' not in n and 'chain' not in n, 1800),
        'trash': lambda: prop('metal_trash_can', 'trash', lambda n: 'rust' not in n and 'lid' not in n, 1400),
        'aircon': lambda: prop('exterior_aircon_unit', 'aircon', lambda n: 'rust' not in n, 900, opaque=True),
        'chair': lambda: prop('plastic_monobloc_chair_01', 'chair', lambda n: True, 900, height=0.78),
        'stool': lambda: prop('painted_wooden_stool', 'stool', lambda n: True, 700, height=0.42),
        'crate': lambda: prop('plastic_crate_01', 'crate', lambda n: True, 800),
        'potplant': lambda: prop('potted_plant_02', 'potplant', lambda n: 'dirt' not in n, 2400, height=0.9),
        'ubox': lambda: prop('utility_box_01', 'ubox', lambda n: True, 900),
        'manhole': lambda: prop('water_manhole_cover', 'manhole', lambda n: True, 500),
        'shutter': lambda: prop('rollershutter_door', 'shutter', lambda n: 'graffiti' not in n, 600),
    }
    for k, f in jobs.items():
        if not only or k in only.split(','):
            f()
