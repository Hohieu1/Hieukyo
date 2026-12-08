"""Dựng khủng long: SDF → lưới liền → làm mượt/giảm lưới → xương + trọng số → da PBR → mắt, răng, móng → hoạt ảnh → GLB.
Chạy:  DINO=raptor python build.py out.glb [game.glb]     (python có bpy)
Biến môi trường: DINO_WORK (thư mục tạm), DINO_STAGE=clay (chỉ dựng hình + ảnh đất sét để soi)."""
import bpy, bmesh, os, sys, math, time, importlib
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sdf

NAME = os.environ.get('DINO', 'raptor')
import species, body as _body
if NAME in species.SPECIES:
    SPEC = _body.Dino(species.SPECIES[NAME])
    PLAN = SPEC.plan
else:
    SPEC = importlib.import_module(NAME)
    PLAN = 'biped'
ANIM = {'biped': 'danims', 'quad': 'qanims', 'ptero': 'panims'}[PLAN]
WORK = os.environ.get('DINO_WORK', '/tmp/dinobuild/' + NAME)
os.makedirs(WORK, exist_ok=True)
args = [a for a in sys.argv[1:] if not a.startswith('-')]
OUT = args[0] if args else os.path.join(WORK, NAME + '.glb')
GAME_OUT = args[1] if len(args) > 1 else None
STAGE = os.environ.get('DINO_STAGE', 'all')
VOXEL = float(os.environ.get('DINO_VOXEL', getattr(SPEC, 'vox', 0.006)))
T0 = time.time()


def log(*a): print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mesh(name, verts, faces, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate(); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    if smooth:
        me.shade_smooth() if hasattr(me, 'shade_smooth') else [setattr(p, 'use_smooth', True) for p in me.polygons]
    return ob


def apply_mod(ob, kind, **kw):
    bpy.context.view_layer.objects.active = ob
    m = ob.modifiers.new(kind, kind)
    for k, v in kw.items(): setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)


# ------------------------------------------------------------------ hình khối
def build_body(prims):
    F = sdf.Field(prims, h=VOXEL)
    log('lưới trường', F.n, int(np.prod(F.n)) // 10 ** 6, 'triệu ô')
    F.evaluate(log=lambda s: None)
    V, Q = F.mesh()
    log('surface nets', len(V), 'đỉnh', len(Q), 'mặt')
    ob = make_mesh('Body', V, Q)
    # làm mượt bậc thang của lưới ô, rồi giảm lưới giữ dáng
    apply_mod(ob, 'SMOOTH', factor=0.6, iterations=6)
    apply_mod(ob, 'DECIMATE', ratio=float(os.environ.get('DINO_RATIO', '0.55')), use_collapse_triangulate=True)
    log('Body', len(ob.data.vertices), 'đỉnh', len(ob.data.polygons), 'mặt')
    return ob


# ------------------------------------------------------------------ ảnh đất sét
def clay_render(objs, out, views):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 32; sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.55, 0.6, 0.68, 1); bg.inputs[1].default_value = 0.7
    s = bpy.data.lights.new('Sun', 'SUN'); s.energy = 3.0; s.angle = math.radians(5)
    so = bpy.data.objects.new('Sun', s); sc.collection.objects.link(so); so.rotation_euler = (math.radians(50), 0, math.radians(-35))
    me = bpy.data.meshes.new('ground'); me.from_pydata([(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('ground', me); sc.collection.objects.link(g)
    gm = bpy.data.materials.new('g'); gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.28, 0.22, 1); me.materials.append(gm)
    for ob in objs:
        if not ob.data.materials:
            m = bpy.data.materials.new('clay'); m.use_nodes = True
            m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.62, 0.58, 0.52, 1)
            m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.55
            ob.data.materials.append(m)
    paths = []
    for v, (loc, tgt, lens, res) in views.items():
        cd = bpy.data.cameras.new(v); cd.lens = lens
        c = bpy.data.objects.new(v, cd); sc.collection.objects.link(c); c.location = loc
        c.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.camera = c; sc.render.resolution_x, sc.render.resolution_y = res
        p = out.replace('.png', f'_{v}.png'); sc.render.filepath = p
        bpy.ops.render.render(write_still=True); paths.append(p)
    log('RENDERED', paths)
    return paths


VIEWS = {
    'side': ((4.6, -0.2, 1.0), (0, 0.05, 0.75), 45, (900, 560)),
    'q34': ((2.4, -3.0, 1.6), (0, -0.1, 0.8), 40, (900, 600)),
    'head': ((0.75, -1.75, 1.5), (0, -1.06, 1.3), 55, (700, 600)),
    'front': ((0.0, -3.2, 1.2), (0, -0.4, 0.9), 50, (700, 700)),
    'sheet': ((5.2, -0.9, 1.3), (0, -0.05, 0.75), 40, (420, 270)),
}
if hasattr(SPEC, 'views'): VIEWS = SPEC.views()


# ------------------------------------------------------------------ chi tiết rời: mắt, răng, móng
def spike(base, d, L, r, bend=(0, 0, -1), curve=0.5, flat=0.6, n=8, rings=6, tip_r=0.0):
    """Gai cong thuôn (răng, móng): mặt cắt elip, cong về phía bend."""
    base = np.asarray(base, float); d = np.asarray(d, float); d /= np.linalg.norm(d)
    bv = np.asarray(bend, float); a1 = bv - d * (bv @ d)
    if np.linalg.norm(a1) < 1e-6: a1 = np.cross(d, [1, 0, 0])
    a1 /= np.linalg.norm(a1); a2 = np.cross(d, a1)
    V, F = [], []
    for k in range(rings):
        t = k / rings
        c = base + d * L * t + a1 * curve * L * t * t * 0.35
        rr = r * (1 - t) ** 0.85 + tip_r
        for j in range(n):
            ang = 2 * math.pi * j / n
            V.append(c + a1 * math.cos(ang) * rr + a2 * math.sin(ang) * rr * flat)
    V.append(base + d * L + a1 * curve * L * 0.35)
    tip = len(V) - 1
    for k in range(rings - 1):
        for j in range(n):
            a, b = k * n + j, k * n + (j + 1) % n
            F.append((a, b, b + n, a + n))
    for j in range(n):
        F.append(((rings - 1) * n + j, (rings - 1) * n + (j + 1) % n, tip))
    F.append(tuple(range(n - 1, -1, -1)))
    return np.array(V), F


def join_parts(name, parts):
    V, F, bones = [], [], []
    off = 0
    for v, f, b in parts:
        V.extend(v); F.extend([tuple(i + off for i in ff) for ff in f]); bones.extend([b] * len(v)); off += len(v)
    ob = make_mesh(name, V, F)
    return ob, bones


def eye_texture(path, size=512):
    yy, xx = np.mgrid[0:size, 0:size] / (size - 1) * 2 - 1
    r = np.hypot(xx, yy); a = np.arctan2(yy, xx)
    rng = np.random.default_rng(5)
    fib = sum(np.sin(a * f + rng.uniform(0, 6)) * w for f, w in ((23, 0.5), (41, 0.3), (67, 0.2)))
    iris = np.stack([0.78 + 0.08 * fib, 0.5 + 0.08 * fib, 0.1 + 0.03 * fib], -1)
    iris *= (0.75 + 0.35 * np.clip(1 - r, 0, 1))[..., None]          # sáng gần đồng tử
    ring = np.clip((r - 0.72) / 0.2, 0, 1)[..., None]                 # viền sẫm
    col = iris * (1 - ring) + np.array([0.12, 0.06, 0.02]) * ring
    pupil = np.abs(xx) < 0.13 * np.sqrt(np.clip(1 - (yy / 0.82) ** 2, 0, 1))
    col[pupil] = (0.01, 0.01, 0.01)
    col[r > 0.98] = (0.08, 0.05, 0.03)
    from PIL import Image
    Image.fromarray((np.clip(col, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(path)
    return path


def build_details(spec):
    objs = {}
    # mắt
    parts = []
    for e in spec.eyes():
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=e['r'], location=e['c'])
        o = bpy.context.active_object
        V = np.array([v.co[:] for v in o.data.vertices]) + np.array(e['c']); F = [tuple(p.vertices) for p in o.data.polygons]
        bpy.data.objects.remove(o, do_unlink=True)
        parts.append((V, F, 'head'))
    eyes, eb = join_parts('Eyes', parts)
    uv = eyes.data.uv_layers.new(name='UVMap')
    E = spec.eyes()
    for poly in eyes.data.polygons:
        for li in poly.loop_indices:
            v = eyes.data.vertices[eyes.data.loops[li].vertex_index].co
            e = E[0] if v.x > 0 else E[1]
            uv.data[li].uv = (0.5 + (e['c'][1] - v.y) / (2 * e['r']) * (1 if v.x > 0 else -1), 0.5 + (v.z - e['c'][2]) / (2 * e['r']))
    objs['Eyes'] = (eyes, eb)
    # răng
    parts = []
    for t in spec.teeth():
        v, f = spike(t['base'], t['dir'], t['L'], t['r'], bend=(0, 1, 0), curve=0.6, flat=0.55, n=6, rings=4)
        parts.append((v, f, t['bone']))
    if parts:
        teeth, tb = join_parts('Teeth', parts)
        objs['Teeth'] = (teeth, tb)
    # móng
    parts = []
    for c in spec.claws():
        bend = (0, -1, -0.5) if c.get('sickle') else (0, 0, -1)
        v, f = spike(c['base'], c['dir'], c['L'], c['r'], bend=bend, curve=c['curve'], flat=c.get('flat', 0.62), n=8, rings=6)
        parts.append((v, f, c['bone']))
    claws, cb = join_parts('Claws', parts)
    objs['Claws'] = (claws, cb)
    # sừng, gai (chất sừng)
    parts = []
    for h in (spec.horns() if hasattr(spec, 'horns') else []):
        v, f = spike(h['base'], h['dir'], h['L'], h['r'], bend=h.get('bend', (0, 0, -1)), curve=h.get('curve', 0.3), flat=h.get('flat', 0.85), n=10, rings=7)
        parts.append((v, f, h['bone']))
    if parts:
        horns, hb = join_parts('Horns', parts)
        objs['Horns'] = (horns, hb)
    return objs


# ------------------------------------------------------------------ khung xương
def build_rig(B, name='Rig'):
    ad = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, ad); bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for n, b in B.items():
        eb = ad.edit_bones.new(n)
        eb.head = b['head']; eb.tail = b['tail']
        d = Vector(b['tail']) - Vector(b['head'])
        eb.align_roll((0, 0, 1) if abs(d.normalized().z) < 0.7 else (0, -1, 0))
        eb.use_deform = b['deform']
    for n, b in B.items():
        if b['parent']:
            eb = ad.edit_bones[n]; eb.parent = ad.edit_bones[b['parent']]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    arm['W'] = float(getattr(SPEC, 'W', 0.17)); arm['D'] = float(getattr(SPEC, 'D', 0.2))
    if hasattr(SPEC, 'sp'):
        for k in ('attack', 'eat_style'):
            if k in SPEC.sp: arm[k] = SPEC.sp[k]
    return arm


def bind(ob, arm, names, M):
    for j, n in enumerate(names):
        vg = ob.vertex_groups.new(name=n)
        idx = np.nonzero(M[:, j] > 1e-3)[0]
        for i in idx: vg.add([int(i)], float(M[i, j]), 'REPLACE')
    m = ob.modifiers.new('Armature', 'ARMATURE'); m.object = arm
    ob.parent = arm


def bind_rigid(ob, arm, bones):
    for b in sorted(set(bones)):
        vg = ob.vertex_groups.new(name=b)
        vg.add([i for i, x in enumerate(bones) if x == b], 1.0, 'REPLACE')
    m = ob.modifiers.new('Armature', 'ARMATURE'); m.object = arm
    ob.parent = arm


# ------------------------------------------------------------------ da
def vnoise(P, scale, seed=0):
    """Nhiễu giá trị 3D (nội suy tam tuyến) cho mảng điểm."""
    rng = np.random.default_rng(seed)
    perm = rng.integers(0, 2 ** 31 - 1, 4096)
    q = P * scale; i = np.floor(q).astype(np.int64); f = q - i
    f = f * f * (3 - 2 * f)
    def h(dx, dy, dz):
        k = (i[:, 0] + dx) * 73856093 ^ (i[:, 1] + dy) * 19349663 ^ (i[:, 2] + dz) * 83492791
        return (perm[np.abs(k) % 4096] % 10000) / 10000.0
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + w * h(dx, dy, dz)
    return out * 2 - 1


def sstep(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def node(nt, kind, **kw):
    n = nt.nodes.new(kind)
    for k, v in kw.items():
        if k in n.inputs and not isinstance(v, bpy.types.NodeSocket): n.inputs[k].default_value = v
        else: setattr(n, k, v)
    return n


def bake_skin(body, spec, size=2048):
    me = body.data
    V = np.array([v.co[:] for v in me.vertices]); N = np.array([v.normal[:] for v in me.vertices])
    col, scl, wet = spec.skin_colors(V, N, vnoise, sstep)
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.concatenate([col, np.ones((len(V), 1))], 1).astype(np.float32).ravel())
    b = me.color_attributes.new('Mask', 'FLOAT_COLOR', 'POINT')
    b.data.foreach_set('color', np.stack([scl, wet, np.zeros(len(V)), np.ones(len(V))], 1).astype(np.float32).ravel())
    # UV
    bpy.context.view_layer.objects.active = body; body.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003)
    bpy.ops.object.mode_set(mode='OBJECT')
    # vật liệu thủ tục (vảy theo toạ độ vật thể)
    m = bpy.data.materials.new('SkinProc'); m.use_nodes = True; nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tc = node(nt, 'ShaderNodeTexCoord')
    ac = node(nt, 'ShaderNodeAttribute', attribute_name='Col')
    am = node(nt, 'ShaderNodeAttribute', attribute_name='Mask')
    sp = node(nt, 'ShaderNodeSeparateColor'); nt.links.new(am.outputs['Color'], sp.inputs[0])
    def vor(scale, feat):
        v = node(nt, 'ShaderNodeTexVoronoi', feature=feat); v.inputs['Scale'].default_value = scale
        v.inputs['Randomness'].default_value = 0.85
        nt.links.new(tc.outputs['Object'], v.inputs['Vector']); return v
    def mrange(x, a, b, c=0.0, d=1.0):
        r = node(nt, 'ShaderNodeMapRange'); r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b
        r.inputs['To Min'].default_value = c; r.inputs['To Max'].default_value = d
        nt.links.new(x, r.inputs['Value']); return r.outputs['Result']
    def mix(a, b, f):
        n = node(nt, 'ShaderNodeMix', data_type='FLOAT')
        nt.links.new(f, n.inputs['Factor']) if isinstance(f, bpy.types.NodeSocket) else setattr(n.inputs['Factor'], 'default_value', f)
        nt.links.new(a, n.inputs['A']) if isinstance(a, bpy.types.NodeSocket) else setattr(n.inputs['A'], 'default_value', a)
        nt.links.new(b, n.inputs['B']) if isinstance(b, bpy.types.NodeSocket) else setattr(n.inputs['B'], 'default_value', b)
        return n.outputs['Result']
    def math_(op, a, b=None):
        n = node(nt, 'ShaderNodeMath', operation=op)
        for k, x in enumerate((a, b)):
            if x is None: continue
            nt.links.new(x, n.inputs[k]) if isinstance(x, bpy.types.NodeSocket) else setattr(n.inputs[k], 'default_value', x)
        return n.outputs[0]
    small_e = vor(150, 'DISTANCE_TO_EDGE'); big_e = vor(70, 'DISTANCE_TO_EDGE')
    small_c = vor(150, 'F1'); big_c = vor(70, 'F1')
    h_small = math_('POWER', mrange(small_e.outputs['Distance'], 0.0, 0.32), 0.55)
    h_big = math_('POWER', mrange(big_e.outputs['Distance'], 0.0, 0.26), 0.55)
    hs = mix(h_small, h_big, sp.outputs['Red'])
    cs = node(nt, 'ShaderNodeSeparateColor'); nt.links.new(small_c.outputs['Color'], cs.inputs[0])
    cb = node(nt, 'ShaderNodeSeparateColor'); nt.links.new(big_c.outputs['Color'], cb.inputs[0])
    cell = mix(cs.outputs['Red'], cb.outputs['Red'], sp.outputs['Red'])
    nz = node(nt, 'ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 9; nz.inputs['Detail'].default_value = 6
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    wr = mrange(nz.outputs['Fac'], 0.35, 0.65)
    height = mix(hs, wr, 0.22)
    bump = node(nt, 'ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.6; bump.inputs['Distance'].default_value = 0.003
    nt.links.new(height, bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    # màu: rãnh giữa vảy sẫm, mỗi vảy lệch sáng tối một chút
    shade = math_('ADD', math_('MULTIPLY', hs, 0.28), 0.72)
    shade = math_('ADD', shade, math_('MULTIPLY', math_('SUBTRACT', cell, 0.5), 0.16))
    shade = mix(shade, 1.0, sp.outputs['Green'])                         # miệng ướt không có vảy
    mc = node(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); mc.inputs['Factor'].default_value = 1
    nt.links.new(ac.outputs['Color'], mc.inputs[6])
    cc = node(nt, 'ShaderNodeCombineColor'); [nt.links.new(shade, cc.inputs[k]) for k in range(3)]
    nt.links.new(cc.outputs[0], mc.inputs[7])
    nt.links.new(mc.outputs[2], bsdf.inputs['Base Color'])
    rough = math_('SUBTRACT', 0.68, math_('MULTIPLY', hs, 0.14))
    rough = mix(rough, 0.28, sp.outputs['Green'])
    nt.links.new(rough, bsdf.inputs['Roughness'])
    me.materials.clear(); me.materials.append(m)
    # nướng ra ảnh
    tex = os.path.join(WORK, 'tex'); os.makedirs(tex, exist_ok=True)
    def bake(kind, name, sz, nonc, **kw):
        img = bpy.data.images.new(name, sz, sz, float_buffer=True)
        if nonc: img.colorspace_settings.name = 'Non-Color'
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img; nt.nodes.active = tn
        sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
        sc.cycles.samples = kw.pop('samples', 1)
        bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active = body
        bpy.ops.object.bake(type=kind, margin=12, **kw)
        a = np.array(img.pixels[:], np.float32).reshape(sz, sz, 4)
        nt.nodes.remove(tn)
        log('bake', kind, name)
        return a
    colA = bake('DIFFUSE', 'skin_color', size, False, pass_filter={'COLOR'})
    rouA = bake('ROUGHNESS', 'skin_rough', size // 2, True)
    nrmA = bake('NORMAL', 'skin_normal', size, True, normal_space='TANGENT')
    aoA = bake('AO', 'skin_ao', size // 2, True, samples=48)
    from PIL import Image
    def save(a, path, mode='RGB'):
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)[::-1], mode).save(path, quality=92)
        return path
    ao_full = np.array(Image.fromarray((aoA[..., 0] * 255).astype(np.uint8)).resize((size, size), Image.BILINEAR), np.float32) / 255
    ao_full = 0.55 + 0.45 * ao_full
    # ảnh màu: Blender trả về tuyến tính → sRGB, nhân thêm hốc tối
    c = np.clip(colA[..., :3], 0, 1) * ao_full[..., None]
    c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)
    pc = save(c, os.path.join(tex, 'skin_color.jpg'))
    pn = save(nrmA[..., :3], os.path.join(tex, 'skin_normal.jpg'))
    orm = np.stack([aoA[..., 0], rouA[..., 0], np.zeros_like(rouA[..., 0])], -1)
    po = save(orm, os.path.join(tex, 'skin_orm.jpg'))
    # vật liệu cuối dùng ảnh
    me.materials.clear()
    f = bpy.data.materials.new('Skin'); f.use_nodes = True; nt = f.node_tree; bs = nt.nodes['Principled BSDF']
    t1 = nt.nodes.new('ShaderNodeTexImage'); t1.image = bpy.data.images.load(pc); nt.links.new(t1.outputs['Color'], bs.inputs['Base Color'])
    t2 = nt.nodes.new('ShaderNodeTexImage'); t2.image = bpy.data.images.load(po); t2.image.colorspace_settings.name = 'Non-Color'
    sp2 = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t2.outputs['Color'], sp2.inputs[0])
    nt.links.new(sp2.outputs['Green'], bs.inputs['Roughness'])
    t3 = nt.nodes.new('ShaderNodeTexImage'); t3.image = bpy.data.images.load(pn); t3.image.colorspace_settings.name = 'Non-Color'
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t3.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    bs.inputs['Specular IOR Level'].default_value = 0.45
    me.materials.append(f)
    for a_ in list(me.color_attributes): me.color_attributes.remove(a_)
    return f


def simple_mat(ob, name, color, rough, tex=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(tex); nt.links.new(t.outputs['Color'], bs.inputs['Base Color'])
    else:
        bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Roughness'].default_value = rough
    ob.data.materials.clear(); ob.data.materials.append(m)


# ------------------------------------------------------------------ xuất
def export(path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects:
        if o.type in ('MESH', 'ARMATURE'): o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True,
        export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
        export_frame_step=1, export_def_bones=False, export_optimize_animation_size=True,
        export_image_format='JPEG', export_jpeg_quality=88, export_image_quality=88,
        export_skins=True, export_morph=False, export_apply=False, export_yup=True,
        export_extras=False, export_lights=False, export_cameras=False)
    log('EXPORTED', path, os.path.getsize(path) // 1024, 'KB')


def game_lod(objs):
    for name, r in (('Body', 0.3), ('Teeth', 0.6), ('Claws', 0.6), ('Eyes', 0.5), ('Horns', 0.6)):
        o = objs.get(name)
        if not o: continue
        bpy.context.view_layer.objects.active = o
        m = o.modifiers.new('Dec', 'DECIMATE'); m.ratio = r; m.use_collapse_triangulate = True
        bpy.ops.object.modifier_move_to_index(modifier='Dec', index=0)
        bpy.ops.object.modifier_apply(modifier='Dec')
        log('LOD', name, len(o.data.polygons))


def pose_renders(arm, objs, shots):
    sc = bpy.context.scene
    for name, (act, fr, view) in shots.items():
        arm.animation_data_create(); arm.animation_data.action = bpy.data.actions[act] if act else None
        if not act:
            from mathutils import Quaternion, Vector as _V
            for pb in arm.pose.bones: pb.rotation_quaternion = Quaternion(); pb.location = _V()
        sc.frame_set(fr)
        clay_render([], os.path.join(WORK, f'pose_{name}.png'), {view: VIEWS[view]})
        # dọn camera/đèn để lần sau không chồng
        for o in list(sc.objects):
            if o.type in ('CAMERA', 'LIGHT') or o.name.startswith('ground'): bpy.data.objects.remove(o, do_unlink=True)
    arm.animation_data.action = None


def anim_sheet(arm, clips, out, frames=6):
    from PIL import Image
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
    rows = []
    for c in clips:
        act = bpy.data.actions[c]; n = int(act.frame_range[1])
        arm.animation_data_create(); arm.animation_data.action = act
        row = []
        for k in range(frames):
            fr = 1 + int(k * (n - 1) / frames)
            sc.frame_set(fr)
            p = clay_render([], os.path.join(WORK, '_f.png'), {'sheet': VIEWS['sheet']})[0]
            row.append(Image.open(p).convert('RGB'))
            for o in list(sc.objects):
                if o.type in ('CAMERA', 'LIGHT') or o.name.startswith('ground'): bpy.data.objects.remove(o, do_unlink=True)
        rows.append(row)
    w, h = rows[0][0].size
    sheet = Image.new('RGB', (w * frames, h * len(rows)))
    for i, row in enumerate(rows):
        for j, im in enumerate(row): sheet.paste(im, (j * w, i * h))
    sheet.save(out); log('SHEET', out)


def membrane_texture(path, col, size=512):
    """Màng cánh: màu nền, các sợi gân chạy dọc sải cánh, mép sau sẫm hơn."""
    from PIL import Image
    v, u = np.mgrid[0:size, 0:size] / (size - 1)          # u: dọc sải (0..1 mỗi nửa), v: từ mép trước → mép sau
    s = (u * 2) % 1.0
    base = np.array(col)[None, None, :] * np.ones((size, size, 1))
    fib = 0.5 + 0.5 * np.sin(2 * np.pi * (v * 34 + 3 * s ** 1.5))
    base *= (0.88 + 0.12 * fib)[..., None]
    base *= (1 - 0.35 * np.clip((v - 0.75) / 0.25, 0, 1))[..., None]
    base *= (1 - 0.25 * np.clip((0.12 - v) / 0.12, 0, 1))[..., None]
    rng = np.random.default_rng(3)
    blot = sum(np.sin(2 * np.pi * (u * a + v * b + rng.uniform())) for a, b in ((3, 5), (7, 2), (11, 13))) / 3
    base *= (1 + 0.08 * blot)[..., None]
    c = np.clip(base, 0, 1); c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)
    Image.fromarray((c * 255).astype(np.uint8)).save(path, quality=90)
    return path


def build_membrane(arm):
    V, F, UV, names, M = SPEC.membrane()
    ob = make_mesh('Wing', V, F)
    uv = ob.data.uv_layers.new(name='UVMap')
    for poly in ob.data.polygons:
        for li in poly.loop_indices:
            uv.data[li].uv = tuple(UV[ob.data.loops[li].vertex_index])
    apply_mod(ob, 'SOLIDIFY', thickness=0.006 * SPEC.membrane_spec['span'] / 3.4, offset=0.0)
    # trọng số cho đỉnh mới của solidify: chép theo đỉnh gần nhất
    Vn = np.array([v.co[:] for v in ob.data.vertices])
    from mathutils.kdtree import KDTree
    kd = KDTree(len(V))
    for i, p in enumerate(V): kd.insert(p, i)
    kd.balance()
    idx = np.array([kd.find(p)[1] for p in Vn])
    bind(ob, arm, names, M[idx])
    from body import hexlin
    col = hexlin(SPEC.sp['color'].get('membrane', '#7a5a44'))
    png = membrane_texture(os.path.join(WORK, 'tex', 'membrane.jpg'), col)
    simple_mat(ob, 'Membrane', None, 0.62, tex=png)
    ob.data.materials[0].use_backface_culling = False
    return ob


def write_meta(path):
    import json
    sp = SPEC.sp
    Lb = SPEC.length()
    acts = {a.name: round((a.frame_range[1] - a.frame_range[0]) / 30, 3) for a in bpy.data.actions}
    meta = dict(id=NAME, name=sp['name'], family=sp['family'], diet=sp['diet'], plan=PLAN, length=sp['length'],
                scale=round(sp['length'] / Lb, 4) if PLAN != 'ptero' else round(sp.get('span_m', 3.4) / sp.get('span', 3.4), 4),
                build_length=round(Lb, 3), hip=round(SPEC.hz, 3), clips=acts)
    json.dump(meta, open(path, 'w'), ensure_ascii=False, indent=1)
    log('META', meta)


if __name__ == '__main__':
    anim_mod = importlib.import_module(ANIM) if STAGE != 'clay' else None
    if STAGE == 'anim':
        bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, NAME + '.blend'))
        for a in list(bpy.data.actions): bpy.data.actions.remove(a)
        arm = bpy.data.objects['Rig']
        anim_mod.build_actions(arm)
        clips = os.environ.get('DINO_CLIPS', ','.join(a.name for a in bpy.data.actions)).split(',')
        anim_sheet(arm, clips, os.path.join(WORK, 'sheet.png'))
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, NAME + '.blend'))
        sys.exit(0)
    reset()
    P = SPEC.prims()
    body = build_body(P)
    if STAGE == 'clay':
        det = build_details(SPEC)
        clay_render([body] + [o for o, _ in det.values()], os.path.join(WORK, 'clay.png'),
                    {k: VIEWS[k] for k in os.environ.get('DINO_VIEWS', 'side,q34,head,front').split(',')})
        sys.exit(0)
    B = SPEC.skeleton()
    det = build_details(SPEC)
    arm = build_rig(B)
    Vb = np.array([v.co[:] for v in body.data.vertices])
    names, M = sdf.skin_weights(P, Vb, sigma=0.012 * VOXEL / 0.006)
    log('trọng số', len(names), 'xương')
    bake_skin(body, SPEC, size=int(os.environ.get('DINO_TEX', '2048')))
    bind(body, arm, names, M)
    eye_png = eye_texture(os.path.join(WORK, 'tex', 'eye.png'))
    simple_mat(det['Eyes'][0], 'Eye', None, 0.12, tex=eye_png)
    if 'Teeth' in det: simple_mat(det['Teeth'][0], 'Tooth', (0.78, 0.72, 0.58), 0.38)
    simple_mat(det['Claws'][0], 'Claw', (0.07, 0.06, 0.05), 0.32)
    if 'Horns' in det:
        from body import hexlin
        simple_mat(det['Horns'][0], 'Horn', tuple(hexlin(SPEC.sp['color'].get('horn', '#4a4236'))), 0.42)
    for n, (o, bones) in det.items(): bind_rigid(o, arm, bones)
    objs = {'Body': body, **{n: o for n, (o, _) in det.items()}}
    if PLAN == 'ptero':
        objs['Wing'] = build_membrane(arm)
    anim_mod.build_actions(arm)
    log('hoạt ảnh', len(bpy.data.actions))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, NAME + '.blend'))
    if hasattr(SPEC, 'sp'): write_meta(os.path.join(WORK, NAME + '.json'))
    if os.environ.get('DINO_FULL', '1') == '1':
        export(OUT)
    if os.environ.get('DINO_RENDER', '1') == '1':
        shots = getattr(SPEC, 'SHOTS', None) or anim_mod.SHOTS
        if os.environ.get('DINO_SHOTS'): shots = {k: v for k, v in shots.items() if k in os.environ['DINO_SHOTS'].split(',')}
        pose_renders(arm, objs, shots)
    if GAME_OUT:
        game_lod(objs)
        export(GAME_OUT)
