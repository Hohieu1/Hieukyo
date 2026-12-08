"""Trang phục tiền sử dựng theo hình thể nhân vật:
váy da thú quấn hông (nếp gấp, mép cắt so le), tấm lông thú vắt vai, thắt lưng da có nút buộc và túi,
xà cạp da quấn chân có dây buộc, bao cổ tay, vòng cổ răng thú.
Mọi thứ bám theo lưới gốc MakeHuman (helper-skirt, helper-tights) nên tự khớp với dáng người, rồi gắn xương."""
import os, math
import numpy as np
import bpy, bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
import skin as SK

PH = os.environ.get('PH_TEX')
WORK = os.environ.get('CB_WORK', '/tmp/cb')
RNG = np.random.default_rng(42)


# ------------------------------------------------------------------ chất liệu
def pbr_set(name, src, tint=(1, 1, 1), size=1024, rough_mul=1.0, rough_add=0.0, sat=1.0):
    """Ảnh Poly Haven (CC0) → màu (nhuộm), pháp tuyến, ORM (AO, nhám)."""
    pd = os.path.join(WORK, 'tex'); os.makedirs(pd, exist_ok=True)
    d = SK.load_img(os.path.join(PH, f'{src}_diff.jpg'), size)[..., :3]
    lum = d.mean(-1, keepdims=True)
    d = lum + (d - lum) * sat
    d = np.clip(d * np.array(tint), 0, 1)
    ao = SK.load_img(os.path.join(PH, f'{src}_ao.jpg'), size)[..., 0] if os.path.exists(os.path.join(PH, f'{src}_ao.jpg')) else np.ones(d.shape[:2])
    d *= (0.6 + 0.4 * ao)[..., None]
    n = SK.load_img(os.path.join(PH, f'{src}_nor.jpg'), size)[..., :3]
    r = SK.load_img(os.path.join(PH, f'{src}_rough.jpg'), size)
    r = r[..., 0] if r.ndim == 3 else r
    r = np.clip(r * rough_mul + rough_add, 0.05, 1)
    orm = np.stack([ao, r, np.zeros_like(r)], -1)
    return (SK.save_img(d, os.path.join(pd, f'{name}_c.jpg'), 88), SK.save_img(n, os.path.join(pd, f'{name}_n.jpg'), 90),
            SK.save_img(orm, os.path.join(pd, f'{name}_orm.jpg'), 88))


def mat_vcol(mat):
    """Nhân màu theo đỉnh (mòn mép, bẩn) — glTF COLOR_0."""
    nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']
    src = bsdf.inputs['Base Color'].links[0].from_socket if bsdf.inputs['Base Color'].links else None
    if src is None: return
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
    mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
    nt.links.new(src, mul.inputs[6]); nt.links.new(a.outputs['Color'], mul.inputs[7])
    nt.links.new(mul.outputs[2], bsdf.inputs['Base Color'])


# ------------------------------------------------------------------ tiện ích lưới
def mesh_from(name, verts_b, faces, uvs=None, cols=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts_b], [], [tuple(int(i) for i in f) for f in faces])
    if uvs is not None:
        uvl = me.uv_layers.new(name='UVMap')
        lu = np.array([uvs[li] for p in me.polygons for li in p.vertices], np.float32)
        uvl.data.foreach_set('uv', lu.ravel())
    if cols is not None:
        ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        lc = np.array([cols[li] for p in me.polygons for li in p.vertices], np.float32)
        ca.data.foreach_set('color', np.concatenate([lc, np.ones((len(lc), 1))], 1).ravel())
    me.validate()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def solidify(ob, t, offset=-1):
    m = ob.modifiers.new('S', 'SOLIDIFY'); m.thickness = t; m.offset = offset; m.use_even_offset = False; m.use_quality_normals = True
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier='S')


def weights_nearest(ob, ref_pts_b, ref_W, k=6, power=2.0):
    kd = KDTree(len(ref_pts_b))
    for i, p in enumerate(ref_pts_b): kd.insert(Vector(p), i)
    kd.balance()
    out = np.zeros((len(ob.data.vertices), ref_W.shape[1]), np.float32)
    for vi, v in enumerate(ob.data.vertices):
        hits = kd.find_n(v.co, k)
        ws = np.array([1.0 / (max(d, 1e-4) ** power) for _, _, d in hits])
        ws /= ws.sum()
        for (co, idx, d), w in zip(hits, ws): out[vi] += ref_W[idx] * w
    return out


def bvh_of(points_b, faces):
    return BVHTree.FromPolygons([Vector(p) for p in points_b], [tuple(f) for f in faces])


def radial_hit(bvh, center, ang, z, far=0.6):
    """Bán kính bề mặt theo góc ang (0 = phía trước -Y) ở độ cao z, bắn tia từ trục ra ngoài."""
    d = Vector((math.sin(ang), -math.cos(ang), 0))
    o = Vector((center[0], center[1], z))
    # bắn từ ngoài vào để lấy lớp ngoài cùng
    hit = bvh.ray_cast(o + d * far, -d, far)
    if hit[0] is None: return None
    return (hit[0] - o).length


# ------------------------------------------------------------------ dựng
def build_clothes(coords, faces, groups, base_vt, W, bone_names, arm, objs, skel, to_b, make_mesh, attach, outfit=None):
    O = outfit or dict(kilt=0.38, pelt='sash', wraps=True, cuffs=True, necklace='teeth5')
    cb = to_b(coords)
    body_b = cb[:13380]
    Wb = W[:13380]

    def gfaces(name):
        return [f[0] for f, g in zip(faces, groups) if g == name]

    skirt_f = gfaces('helper-skirt'); tights_f = gfaces('helper-tights')
    skirt_bvh = bvh_of(cb, skirt_f)
    body_bvh = bvh_of(cb, [f[0] for f, g in zip(faces, groups) if g == 'body'])
    sk_idx = sorted({i for f in skirt_f for i in f})
    import mh as MH
    def J(b, end='head'): return to_b(MH.joint_pos(skel, coords, skel['bones'][b][end]))
    pelvis = J('pelvis.L'); hipL = J('upperleg01.L'); kneeL = J('lowerleg01.L'); spine = J('spine05')
    root = J('root')
    center = np.array([0.0, (hipL[1] + J('upperleg01.R')[1]) / 2 - 0.005])
    waist_z = J('spine04')[2] + 0.01
    S = J('upperarm01.L')[2] / 1.386          # tỉ lệ so với người nam mẫu (trẻ em nhỏ hơn)
    hem_z = kneeL[2] + (hipL[2] - kneeL[2]) * O['kilt']
    tex_leather = pbr_set('hidedark' if O.get('kilt_dark') else 'hide', 'brown_leather', tint=(0.62, 0.5, 0.42) if O.get('kilt_dark') else (1.05, 0.88, 0.7), sat=0.8, rough_mul=1.0, rough_add=0.08)
    tex_dark = pbr_set('strap', 'fabric_leather_02', tint=(0.62, 0.47, 0.36), sat=0.8, rough_add=0.05)
    tex_fur = pbr_set('fur', 'curly_teddy_natural', tint=(0.5, 0.39, 0.29), sat=0.75, rough_add=0.1)
    tex_wrap = pbr_set('wrap', 'fabric_leather_02', tint=(0.85, 0.66, 0.5), sat=0.8, rough_add=0.1)
    made = {}

    # ---------- 1) váy da thú quấn hông
    NA, NZ = 96, 22
    flaps = 9
    phase = RNG.random(4) * 6.28
    verts, uv, col, rows = [], [], [], []
    ref_r = {}
    for j in range(NZ + 1):
        for i in range(NA):
            a = i / NA * 2 * math.pi
            ref_r[(i, j)] = None
    # hem theo góc: các vạt so le, khe xẻ bên trái
    def hem_off(a):
        f = (a * flaps / (2 * math.pi)) % 1.0
        tri = 1 - abs(f - 0.5) * 2               # 0 ở mép vạt, 1 giữa vạt
        tri = tri ** 0.7
        slit = math.exp(-((math.atan2(math.sin(a - math.pi / 2), math.cos(a - math.pi / 2))) / 0.18) ** 2)
        n = 0.5 * math.sin(3 * a + phase[0]) + 0.3 * math.sin(7 * a + phase[1])
        return -0.045 * (1 - tri) - 0.012 * n + 0.07 * slit
    A0, SPAN = math.pi / 2 - 0.12, 2 * math.pi + 0.34   # bắt đầu ở hông trái, quấn quanh, chồng mép 0.34 rad
    prev_r = {}
    for j in range(NZ + 1):
        t = j / NZ
        for i in range(NA + 1):
            u = i / NA
            a = A0 + SPAN * u
            zb = waist_z + 0.015
            ze = hem_z + hem_off(a)
            z = zb + (ze - zb) * t
            r = radial_hit(skirt_bvh, center, a, z, 0.3) or radial_hit(body_bvh, center, a, z, 0.3) or 0.16
            r = max(r, prev_r.get(i, 0))           # vải rủ thẳng xuống, không bó vào giữa hai chân
            prev_r[i] = r
            # nếp gấp: rủ xuống càng sâu ở dưới, nếp nhỏ dồn dưới thắt lưng
            fold = (0.55 * math.sin(11 * a + phase[2]) + 0.3 * math.sin(19 * a + phase[3] + t * 2) + 0.15 * math.sin(31 * a)) * (0.004 + 0.016 * t ** 1.3)
            gather = 0.0035 * math.sin(36 * a) * (1 - t) ** 3
            rr = r + 0.006 + 0.01 * t + fold + gather + (0.006 if u > 0.94 else 0.0) * (1 + t)
            x = center[0] + math.sin(a) * rr; y = center[1] - math.cos(a) * rr
            verts.append((x, y, z))
            circ = 2 * math.pi * 0.17
            uv.append((u * circ / 0.35, -(z - waist_z) / 0.35))
            wear = 1 - 0.35 * max(0, t - 0.75) / 0.25 - 0.08 * RNG.random()
            col.append((wear, wear * 0.97, wear * 0.94))
    fcs = []
    R = NA + 1
    for j in range(NZ):
        for i in range(NA):
            a0 = j * R + i; a1 = a0 + 1
            fcs.append((a0, a1, a1 + R, a0 + R))
    kilt = mesh_from('Kilt', verts, fcs, uv, col)
    solidify(kilt, 0.0035)
    Wk = weights_nearest(kilt, cb[sk_idx], W[sk_idx], k=8, power=1.5)
    # phần trên váy bám chặt hông/xương chậu
    attach(kilt, arm, Wk, bone_names)
    m = SK.make_pbr(kilt, 'Hide', tex_leather[0], tex_leather[1], tex_leather[2], normal_strength=1.0, double=True)
    mat_vcol(m)
    made['Kilt'] = kilt

    # ---------- 2) thắt lưng da + nút buộc + đuôi dây + túi
    bz0, bz1 = waist_z - 0.012, waist_z + 0.03
    NB = 120
    ka = -0.55
    bv, buv, bfc = [], [], []
    for j, z in enumerate((bz0, (bz0 + bz1) / 2, bz1)):
        for i in range(NB + 1):
            a = ka + i / NB * 2 * math.pi
            r = max(radial_hit(skirt_bvh, center, a, z, 0.3) or 0, radial_hit(body_bvh, center, a, z, 0.3) or 0.15)
            rr = r + 0.014 + 0.003 * math.sin(a * 5) + (0.002 if j == 1 else 0)
            bv.append((center[0] + math.sin(a) * rr, center[1] - math.cos(a) * rr, z))
            buv.append((i / NB * 3.0, j * 0.08))
    for j in range(2):
        for i in range(NB):
            a0 = j * (NB + 1) + i; a1 = a0 + 1
            bfc.append((a0, a1, a1 + NB + 1, a0 + NB + 1))
    belt = mesh_from('Belt', bv, bfc, buv)
    solidify(belt, 0.004)
    # nút buộc + 2 đuôi dây rủ ở hông phải phía trước
    kr = (radial_hit(skirt_bvh, center, ka, (bz0 + bz1) / 2) or 0.16) + 0.024
    kc = np.array([center[0] + math.sin(ka) * kr, center[1] - math.cos(ka) * kr, (bz0 + bz1) / 2])
    knot = _blob('Knot', kc, (0.022, 0.016, 0.02), 0.25, seed=5)
    tails = [_strap('Tail1', kc + np.array([0.004, -0.004, -0.005]), np.array([-0.01, -0.012, -1.0]), 0.2, 0.017, 0.003, seed=1),
             _strap('Tail2', kc + np.array([-0.012, 0.0, -0.006]), np.array([0.025, -0.02, -1.0]), 0.16, 0.015, 0.003, seed=2)]
    # túi da treo bên phải
    pa = 1.75
    pr = (radial_hit(skirt_bvh, center, pa, bz0 - 0.06) or 0.17) + 0.03
    pc = np.array([center[0] + math.sin(pa) * pr, center[1] - math.cos(pa) * pr, bz0 - 0.065])
    pouch = _blob('Pouch', pc, (0.032, 0.05, 0.06), 0.35, seed=9, sag=True)
    flap = _blob('PouchTie', pc + np.array([0, 0, 0.048]), (0.026, 0.04, 0.012), 0.3, seed=11)
    parts = [belt, knot] + tails + [pouch, flap]
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = belt
    bpy.ops.object.join()
    Wbelt = weights_nearest(belt, cb[sk_idx], W[sk_idx], k=8, power=1.5)
    attach(belt, arm, Wbelt, bone_names)
    SK.make_pbr(belt, 'Strap', tex_dark[0], tex_dark[1], tex_dark[2], normal_strength=1.0, double=True)
    made['Belt'] = belt

    bfq = [f[0] for f, g in zip(faces, groups) if g == 'body']
    tf = np.array([f if len(f) == 4 else f + [f[-1]] for f in bfq])
    tc = cb[tf].mean(1)       # tâm mặt (Blender)
    shL = J('shoulder01.L'); shR = J('shoulder01.R'); chest = J('spine02')
    if O.get('pelt') == 'sash':
        _pelt_sash(made, tf, tc, cb, body_b, Wb, J, shL, center, waist_z, arm, bone_names, attach, tex_fur)
    elif O.get('pelt') == 'mantle':
        _pelt_mantle(made, tf, tc, cb, body_b, Wb, W, J, S, arm, bone_names, attach, tex_fur)
    if O.get('chest'):
        _chest_wrap(made, tf, tc, cb, body_b, Wb, W, J, S, arm, bone_names, attach, tex_leather)
    if O.get('wraps'):
        _leg_wraps(made, tf, tc, cb, body_b, Wb, J, S, body_bvh, arm, bone_names, attach, tex_wrap)
    if O.get('cuffs'):
        _cuffs(made, tf, tc, cb, body_b, Wb, J, arm, bone_names, attach, tex_dark)
    _necklace(made, body_bvh, body_b, Wb, J, S, arm, bone_names, attach, O.get('necklace', 'teeth5'))
    if O.get('headband'):
        _headband(made, objs, body_b, Wb, J, S, arm, bone_names, attach, tex_dark, O['headband'])
    objs.update(made)
    return made


def _pelt_sash(made, tf, tc, cb, body_b, Wb, J, shL, center, waist_z, arm, bone_names, attach, tex_fur):
    """Tấm lông thú vắt vai trái, chéo ngực xuống hông phải."""
    chest = J('spine02')
    p0 = shL + np.array([0.0, 0.0, 0.05]); p1 = np.array([center[0] - 0.1 * np.sign(shL[0]) * -1, chest[1], waist_z + 0.02])
    p1[0] = -abs(shL[0]) * 0.55 * np.sign(shL[0])
    p1[1] = p0[1]
    axis = (p1 - p0); axis[1] = 0; L = np.linalg.norm(axis); axis /= L
    rel = tc - p0; rel[:, 1] = 0        # dải chéo đi qua cả trước ngực và sau lưng
    tproj = rel @ axis
    dist = np.linalg.norm(rel - np.outer(tproj, axis), axis=1)
    # mép răng cưa tự nhiên
    ang = np.arctan2(rel[:, 1], rel[:, 0])
    width = 0.12 + 0.02 * np.sin(tproj * 37 + 1.3) + 0.012 * np.sin(ang * 9) - 0.03 * np.clip(tproj / L, 0, 1)
    sel = (tproj > -0.09) & (tproj < L + 0.05) & (dist < width) & (tc[:, 2] > waist_z - 0.02)
    # vai trái: chụp cả bả vai
    cap = (np.linalg.norm(tc - shL, axis=1) < 0.11) & (tc[:, 2] > shL[2] - 0.08)
    sel |= cap
    sel &= (tc[:, 2] < J('neck01')[2] + 0.01)
    pelt_faces = tf[sel]
    used = np.unique(pelt_faces)
    remap = {int(o): n for n, o in enumerate(used)}
    pv = cb[used].copy()
    pf = [_uniq([remap[int(i)] for i in f]) for f in pelt_faces]
    pelt = mesh_from('Pelt', pv, pf)
    # đẩy ra ngoài theo pháp tuyến (ra khỏi váy/da)
    nrm = np.array([v.normal for v in pelt.data.vertices])
    off = 0.008 + 0.003 * RNG.random(len(pv))
    pelt.data.vertices.foreach_set('co', (pv + nrm * off[:, None]).astype(np.float32).ravel())
    _planar_uv(pelt, scale=0.28)
    # màu theo đỉnh: viền sẫm hơn
    solidify(pelt, 0.006)
    Wp = weights_nearest(pelt, body_b, Wb, k=6)
    attach(pelt, arm, Wp, bone_names)
    m = SK.make_pbr(pelt, 'Fur', tex_fur[0], tex_fur[1], tex_fur[2], normal_strength=1.4, double=True)
    made['Pelt'] = pelt
    made['PeltFuzz'] = _fur_shells(pelt, arm, Wp, bone_names, attach, tex_fur[0])



def _leg_wraps(made, tf, tc, cb, body_b, Wb, J, S, body_bvh, arm, bone_names, attach, tex_wrap):
    """Xà cạp da quấn cẳng chân + dây buộc xoắn."""
    ankle = J('foot.L')
    shin_top = ankle[2] + 0.17 * S
    sel = tc[:, 2] < shin_top
    wf = tf[sel]
    used = np.unique(wf); remap = {int(o): n for n, o in enumerate(used)}
    wv = cb[used].copy()
    wrap = mesh_from('Wraps', wv, [_uniq([remap[int(i)] for i in f]) for f in wf])
    nrm = np.array([v.normal for v in wrap.data.vertices])
    lift = np.clip((wv[:, 2] - 0.0) / 0.03, 0, 1)
    band = np.abs(np.sin(wv[:, 2] * 190 + wv[:, 0] * 40)) ** 0.5
    wrap.data.vertices.foreach_set('co', (wv + nrm * (0.003 + 0.003 * band)[:, None]).astype(np.float32).ravel())
    _cyl_uv(wrap, scale=0.22)
    solidify(wrap, 0.003)
    Ww = weights_nearest(wrap, body_b, Wb, k=6)
    attach(wrap, arm, Ww, bone_names)
    SK.make_pbr(wrap, 'Wrap', tex_wrap[0], tex_wrap[1], tex_wrap[2], normal_strength=1.2, double=True)
    made['Wraps'] = wrap
    # dây buộc xoắn quanh cẳng chân
    cords = []
    for side in ('L', 'R'):
        a0 = J('foot.' + side); top = a0[2] + 0.16 * S
        pts = []
        for k in range(90):
            t = k / 89; z = a0[2] + 0.015 + (top - a0[2] - 0.015) * t
            ang2 = t * 2 * math.pi * 3.2
            r = radial_hit(body_bvh, (a0[0], a0[1]), ang2, z, 0.085) or 0.045
            pts.append((a0[0] + math.sin(ang2) * (r + 0.009), a0[1] - math.cos(ang2) * (r + 0.009), z))
        cords.append(_tube('Cord' + side, pts, 0.0022))
    bpy.ops.object.select_all(action='DESELECT')
    for o in cords: o.select_set(True)
    bpy.context.view_layer.objects.active = cords[0]; bpy.ops.object.join()
    Wc = weights_nearest(cords[0], body_b, Wb, k=6)
    attach(cords[0], arm, Wc, bone_names)
    SK.make_pbr(cords[0], 'Cord', (0.16, 0.11, 0.07), rough=0.8)
    made['Cords'] = cords[0]



def _cuffs(made, tf, tc, cb, body_b, Wb, J, arm, bone_names, attach, tex_dark):
    """Bao cổ tay da."""
    cuffs = []
    for side in ('L', 'R'):
        w = J('wrist.' + side); e = J('lowerarm01.' + side)
        ax2 = (w - e); ax2 /= np.linalg.norm(ax2)
        rel = tc - w
        tp = rel @ ax2
        d2 = np.linalg.norm(rel - np.outer(tp, ax2), axis=1)
        s2 = (tp > -0.075) & (tp < -0.005) & (d2 < 0.06)
        cuffs.append(tf[s2])
    cf = np.concatenate(cuffs)
    if len(cf):
        used = np.unique(cf); remap = {int(o): n for n, o in enumerate(used)}
        cv = cb[used].copy()
        cuff = mesh_from('Cuffs', cv, [_uniq([remap[int(i)] for i in f]) for f in cf])
        nrm = np.array([v.normal for v in cuff.data.vertices])
        cuff.data.vertices.foreach_set('co', (cv + nrm * 0.006).astype(np.float32).ravel())
        _planar_uv(cuff, 0.15)
        solidify(cuff, 0.003)
        Wcf = weights_nearest(cuff, body_b, Wb, k=6)
        attach(cuff, arm, Wcf, bone_names)
        SK.make_pbr(cuff, 'Cuff', tex_dark[0], tex_dark[1], tex_dark[2], double=True)
        made['Cuffs'] = cuff



def _necklace(made, body_bvh, body_b, Wb, J, S, arm, bone_names, attach, kind):
    """Vòng cổ dây da: răng thú (5/9), xương (bones), hạt (beads) hoặc một chiếc nanh (tooth1)."""
    nk = J('neck01'); nz = nk[2] + 0.01
    pts = []
    for k in range(80):
        a = k / 80 * 2 * math.pi
        r = radial_hit(body_bvh, (nk[0], nk[1]), a, nz - 0.03 * max(0, math.cos(a)) ** 2, 0.12) or 0.06
        pts.append((nk[0] + math.sin(a) * (r + 0.006), nk[1] - math.cos(a) * (r + 0.006), nz - 0.035 * max(0, math.cos(a)) ** 2))
    pts.append(pts[0])
    neck = _tube('Necklace', pts, 0.0024)
    teeth = []
    n, spread, L0, col = {'teeth5': (5, 0.5, 0.034, None), 'teeth9': (9, 0.85, 0.042, None), 'bones': (11, 1.0, 0.05, None),
                          'beads': (13, 1.1, 0.0, None), 'tooth1': (1, 0.0, 0.03, None)}[kind]
    for q, a in enumerate(np.linspace(-spread, spread, n)):
        p = np.array(pts[int((a / (2 * math.pi)) % 1 * 80)])
        if kind == 'beads':
            teeth.append(_blob(f'Tooth{q}', p + np.array([0, -0.003, -0.006]), (0.0065 * S, 0.0055 * S, 0.0065 * S), 0.1, seed=q))
        else:
            L = (L0 - 0.008 * abs(a) * 2) * S * (1.35 if kind == 'bones' and q % 2 == 0 else 1.0)
            teeth.append(_tooth(f'Tooth{q}', p + np.array([0, -0.004, -0.004]), L, a))
    bpy.ops.object.select_all(action='DESELECT')
    for o in teeth: o.select_set(True)
    bpy.context.view_layer.objects.active = teeth[0]; bpy.ops.object.join()
    Wn = weights_nearest(neck, body_b, Wb, k=10)
    attach(neck, arm, Wn, bone_names)
    SK.make_pbr(neck, 'Thong', (0.12, 0.08, 0.05), rough=0.75)
    Wt = weights_nearest(teeth[0], body_b, Wb, k=12)
    attach(teeth[0], arm, Wt, bone_names)
    SK.make_pbr(teeth[0], 'Bone', (0.55, 0.32, 0.22) if kind == 'beads' else (0.78, 0.72, 0.6), rough=0.45)
    made['Necklace'] = neck; made['Teeth2'] = teeth[0]


def _arm_weight(W, tf, bone_names, prefixes):
    cols = [i for i, b in enumerate(bone_names) if b.startswith(prefixes)]
    return W[tf][:, :, cols].sum(-1).mean(1)


def _skin_piece(name, tf, sel, cb, body_b, Wb, arm, bone_names, attach, off, uv, thick, smooth=None):
    """Lấy một vùng mặt của lưới thân, đẩy ra ngoài theo pháp tuyến, làm dày, gắn xương.
    smooth=(mặt thân, số lần, khe hở): làm phẳng như tấm da căng (không ôm sát khe), rồi đẩy ra ngoài da."""
    pf_all = tf[sel]
    used = np.unique(pf_all); remap = {int(o): n for n, o in enumerate(used)}
    pv = cb[used].copy()
    ob = mesh_from(name, pv, [_uniq([remap[int(i)] for i in f]) for f in pf_all])
    nrm = np.array([v.normal for v in ob.data.vertices])
    o = off(pv) if callable(off) else off
    ob.data.vertices.foreach_set('co', (pv + nrm * np.asarray(o).reshape(-1, 1)).astype(np.float32).ravel())
    if smooth:
        faces_all, it, gap = smooth
        bm = bmesh.new(); bm.from_mesh(ob.data)
        for _ in range(it):
            bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=0.6, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.to_mesh(ob.data); bm.free()
        tree = BVHTree.FromPolygons([tuple(p) for p in body_b], [tuple(_uniq(list(f))) for f in faces_all])
        for v in ob.data.vertices:
            loc, nrm, _, _ = tree.find_nearest(v.co)
            if loc is None: continue
            d = (v.co - loc).dot(nrm)
            if d < gap: v.co = v.co + nrm * (gap - d)
        ob.data.update()
    uv(ob)
    solidify(ob, thick)
    Wx = weights_nearest(ob, body_b, Wb, k=6)
    attach(ob, arm, Wx, bone_names)
    return ob, Wx


def _pelt_mantle(made, tf, tc, cb, body_b, Wb, W, J, S, arm, bone_names, attach, tex_fur):
    """Áo choàng lông thú phủ hai vai, sau lưng dài hơn trước ngực, mép lởm chởm."""
    shL, shR = J('shoulder01.L'), J('shoulder01.R'); nk = J('neck01'); sp = J('spine02')
    armw = _arm_weight(W, tf, bone_names, ('upperarm', 'lowerarm', 'wrist', 'finger'))
    ang = np.arctan2(tc[:, 0], tc[:, 1] - sp[1])
    jag = 0.028 * S * np.sin(ang * 11 + 0.7) + 0.016 * S * np.sin(ang * 23 + 2.1)
    back = tc[:, 1] > sp[1] + 0.02 * S
    zt = (shL[2] + shR[2]) / 2
    lo = np.where(back, zt - 0.3 * S, zt - 0.11 * S) + jag
    near_sh = np.minimum(np.linalg.norm(tc - shL, axis=1), np.linalg.norm(tc - shR, axis=1)) < 0.12 * S
    sel = (tc[:, 2] > lo) & (tc[:, 2] < nk[2] + 0.03 * S) & ((armw < 0.3) | near_sh)
    pelt, Wp = _skin_piece('Pelt', tf, sel, cb, body_b, Wb, arm, bone_names, attach,
                           lambda pv: 0.011 + 0.004 * RNG.random(len(pv)), lambda ob: _planar_uv(ob, 0.3), 0.007)
    SK.make_pbr(pelt, 'Fur', tex_fur[0], tex_fur[1], tex_fur[2], normal_strength=1.4, double=True)
    made['Pelt'] = pelt
    made['PeltFuzz'] = _fur_shells(pelt, arm, Wp, bone_names, attach, tex_fur[0], layers=6, length=0.018)


def _chest_wrap(made, tf, tc, cb, body_b, Wb, W, J, S, arm, bone_names, attach, tex):
    """Dải da thú quấn ngực (nữ, bé gái)."""
    sp2 = J('spine02'); ua = J('upperarm01.L')
    armw = _arm_weight(W, tf, bone_names, ('upperarm', 'lowerarm', 'shoulder01'))
    ang = np.arctan2(tc[:, 0], tc[:, 1] - sp2[1])
    z_lo = sp2[2] - 0.035 * S + 0.01 * S * np.sin(ang * 9 + 1.0)
    z_hi = ua[2] - 0.03 * S
    sel = (tc[:, 2] > z_lo) & (tc[:, 2] < z_hi) & (armw < 0.3)
    wrap, _ = _skin_piece('Chest', tf, sel, cb, body_b, Wb, arm, bone_names, attach, 0.004, lambda ob: _cyl_uv(ob, 0.25), 0.004,
                          smooth=(tf, 14, 0.009 * S))
    m = SK.make_pbr(wrap, 'ChestHide', tex[0], tex[1], tex[2], normal_strength=1.0, double=True)
    made['Chest'] = wrap


def _taper(name, pts, r0, r1, seg=8):
    """Ống thuôn dọc theo đường cong (sừng, cán)."""
    vs, fs = [], []
    pts = [np.array(p, float) for p in pts]; n = len(pts)
    for k, p in enumerate(pts):
        tdir = pts[min(k + 1, n - 1)] - pts[max(k - 1, 0)]; tdir /= np.linalg.norm(tdir) + 1e-9
        a = np.cross(tdir, [0, 0, 1.0])
        if np.linalg.norm(a) < 1e-3: a = np.cross(tdir, [1.0, 0, 0])
        a /= np.linalg.norm(a); b = np.cross(tdir, a)
        r = r0 + (r1 - r0) * (k / (n - 1)) ** 0.9
        for q in range(seg):
            th = q / seg * 2 * math.pi
            vs.append(tuple(p + (a * math.cos(th) + b * math.sin(th)) * r))
    for k in range(n - 1):
        for q in range(seg):
            a0 = k * seg + q; a1 = k * seg + (q + 1) % seg
            fs.append((a0, a1, a1 + seg, a0 + seg))
    fs.append(tuple(range(seg - 1, -1, -1)))
    return mesh_from(name, vs, fs)


def _feather(name, base, d, length, width, seed=0):
    """Lông vũ: sống lông + phiến lông thuôn hai bên, hơi cong."""
    rng = np.random.default_rng(seed)
    d = d / np.linalg.norm(d)
    side = np.cross(d, [0, 1.0, 0]); side /= np.linalg.norm(side) + 1e-9
    bend = np.cross(side, d)
    vs, fs = [], []
    nn = 14
    for k in range(nn + 1):
        t = k / nn
        c = base + d * length * t + bend * 0.12 * length * t * t
        w = width * (math.sin(math.pi * min(1, t * 1.15)) ** 0.7) * (0.25 if t < 0.12 else 1) * (1 + 0.1 * rng.standard_normal())
        notch = 0.6 if abs(t - 0.55 - 0.1 * seed % 0.3) < 0.04 else 1.0
        vs += [tuple(c - side * w * notch), tuple(c), tuple(c + side * w)]
    for k in range(nn):
        a = 3 * k
        fs += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
    ob = mesh_from(name, vs, fs)
    solidify(ob, 0.0012)
    return ob


def _headband(made, objs, body_b, Wb, J, S, arm, bone_names, attach, tex_dark, kind):
    """Băng đầu da, ôm ngoài tóc; gắn lông vũ (chiến binh) hoặc sừng xương (bộ lạc ăn thịt người)."""
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    body_t = BVHTree.FromObject(objs['Body'], dg)
    hair_t = BVHTree.FromObject(objs['Hair'], dg) if 'Hair' in objs else None
    hd = J('head'); eye = J('eye.L')
    c0 = np.array([0.0, hd[1] + 0.012 * S, eye[2] + 0.045 * S])
    pts = []
    for k in range(64):
        a = k / 64 * 2 * math.pi
        d = Vector((math.sin(a), -math.cos(a), 0))
        cz = Vector((c0[0], c0[1], c0[2] + 0.025 * S * (1 - math.cos(a)) / 2))
        hit = body_t.ray_cast(cz + d * 0.3, -d, 0.3)
        rb = (hit[0] - cz).length if hit[0] is not None else 0.08 * S
        rh = rb
        if hair_t is not None:
            hh = hair_t.ray_cast(cz + d * 0.3, -d, 0.3)
            if hh[0] is not None: rh = (hh[0] - cz).length
        # băng da thắt chặt: ép tóc xuống sát đầu, tóc phồng ra hai bên mép băng
        r = max(rb + 0.009 * S, min(rh - 0.002 * S, rb + 0.016 * S))
        pts.append(tuple(cz + d * r))
    if 'Hair' in objs:
        _cinch_hair(objs['Hair'], c0, np.array(pts), S)
    pts.append(pts[0])
    parts = [_tube('Headband', pts, 0.0075 * S, seg=7)]
    SK.make_pbr(parts[0], 'Band', tex_dark[0], tex_dark[1], tex_dark[2], double=True)
    back = np.array(pts[32]); P = np.array(pts)
    if kind == 'feathers':
        cols = [(0.82, 0.78, 0.7), (0.45, 0.16, 0.08), (0.8, 0.76, 0.68)]
        for q, (dx, tilt) in enumerate(((-0.025, -0.35), (0.0, 0.0), (0.025, 0.35))):
            d = np.array([math.sin(tilt) * 0.5, 0.55, 1.0])
            f = _feather(f'Feather{q}', back + np.array([dx * S, 0.004, 0.005]), d, (0.2 - 0.03 * abs(q - 1)) * S, 0.018 * S, seed=q)
            SK.make_pbr(f, f'Feather{q}', cols[q], rough=0.6, double=True)
            parts.append(f)
    elif kind == 'horns':
        for sgn, idx in ((1, 16), (-1, 48)):
            b0 = np.array(pts[idx])
            out = np.array([sgn * 1.0, 0.1, 0.0]); up = np.array([0, 0, 1.0])
            hp = []
            for k in range(12):
                t = k / 11
                dirv = out * (1 - t) * 0.8 + up * (0.3 + t)
                hp.append(b0 + (out * 0.06 * t + up * 0.17 * t * t + up * 0.04 * t) * S)
            h = _taper(f'Horn{sgn}', hp, 0.017 * S, 0.002 * S)
            SK.make_pbr(h, 'HornBone', (0.8, 0.75, 0.64), rough=0.5)
            parts.append(h)
        # mảnh xương sọ nhỏ giữa trán
        fr = np.array(pts[0])
        sk = _blob('BoneCharm', fr + np.array([0, -0.006 * S, 0.0]), (0.016 * S, 0.008 * S, 0.02 * S), 0.3, seed=4)
        SK.make_pbr(sk, 'HornBone2', (0.8, 0.75, 0.64), rough=0.5)
        parts.append(sk)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join()
    band = parts[0]; band.name = 'Headband'
    Wh = weights_nearest(band, body_b, Wb, k=14)
    attach(band, arm, Wh, bone_names)
    made['Headband'] = band


def _cinch_hair(hair, c0, ring, S):
    """Kéo các sợi tóc nằm ngoài vòng băng vào trong, mềm dần theo khoảng cách tới mép băng."""
    mw = hair.matrix_world; inv = mw.inverted()
    ang = np.arctan2(ring[:, 0] - c0[0], -(ring[:, 1] - c0[1]))
    rad = np.hypot(ring[:, 0] - c0[0], ring[:, 1] - c0[1]); zr = ring[:, 2]
    order = np.argsort(ang); ang, rad, zr = ang[order], rad[order], zr[order]
    me = hair.data
    for v in me.vertices:
        w = mw @ v.co
        dx, dy = w.x - c0[0], w.y - c0[1]
        a = math.atan2(dx, -dy)
        r_ring = np.interp(a, ang, rad, period=2 * math.pi); z_ring = np.interp(a, ang, zr, period=2 * math.pi)
        dz = abs(w.z - z_ring)
        if dz > 0.03 * S: continue
        r = math.hypot(dx, dy); lim = r_ring - 0.004 * S
        if r <= lim: continue
        f = 1.0 - dz / (0.03 * S)
        f = f * f * (3 - 2 * f)
        nr = r + (lim - r) * f
        w.x = c0[0] + dx / r * nr; w.y = c0[1] + dy / r * nr
        v.co = inv @ w
    me.update()


def _uniq(f):
    out = []
    for i in f:
        if i not in out: out.append(i)
    return out


# ------------------------------------------------------------------ phụ kiện
def _planar_uv(ob, scale):
    uvl = ob.data.uv_layers.new(name='UVMap')
    me = ob.data
    for p in me.polygons:
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uvl.data[li].uv = (co.x / scale + co.y / scale * 0.3, co.z / scale)


def _cyl_uv(ob, scale):
    uvl = ob.data.uv_layers.new(name='UVMap')
    me = ob.data
    for p in me.polygons:
        cs = [me.vertices[me.loops[li].vertex_index].co for li in p.loop_indices]
        cx = sum(c.x for c in cs) / len(cs)
        side = 1 if cx > 0 else -1
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            a = math.atan2(co.x - side * 0.09, -co.y)
            uvl.data[li].uv = (a * 0.05 / scale, co.z / scale)


def _blob(name, c, r, rough, seed=0, sag=False):
    rng = np.random.default_rng(seed)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co
        n = 1 + rough * 0.25 * (math.sin(x * 7 + seed) * math.sin(y * 5 + seed * 2) + 0.6 * math.sin(z * 9 + seed))
        n += 0.05 * rng.standard_normal()
        if sag and z < 0: n *= 1 + 0.25 * (-z)
        v.co = Vector((x * r[0] * n + c[0], y * r[1] * n + c[1], z * r[2] * n + c[2]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    _planar_uv(ob, 0.08)
    return ob


def _strap(name, p0, d, length, w, t, seed=0):
    rng = np.random.default_rng(seed)
    d = d / np.linalg.norm(d)
    side = np.cross(d, np.array([0, 1.0, 0])); side /= np.linalg.norm(side)
    nn = 10
    vs, fs, uv = [], [], []
    for k in range(nn + 1):
        s = k / nn
        p = p0 + d * length * s + side * 0.006 * math.sin(s * 4 + seed) + np.array([0, -0.01 * s * s, 0])
        ww = w * (1 - 0.35 * s) * (1 + 0.15 * rng.standard_normal())
        vs += [tuple(p - side * ww / 2), tuple(p + side * ww / 2)]
        uv += [(0, s * 2), (0.2, s * 2)]
    for k in range(nn):
        fs.append((2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2))
    ob = mesh_from(name, vs, fs, uv)
    solidify(ob, t)
    return ob


def _tube(name, pts, r, seg=6):
    vs, fs, uv = [], [], []
    pts = [np.array(p) for p in pts]
    n = len(pts)
    for k, p in enumerate(pts):
        tdir = pts[min(k + 1, n - 1)] - pts[max(k - 1, 0)]; tdir /= np.linalg.norm(tdir) + 1e-9
        a = np.cross(tdir, [0, 0, 1.0])
        if np.linalg.norm(a) < 1e-3: a = np.cross(tdir, [1.0, 0, 0])
        a /= np.linalg.norm(a); b = np.cross(tdir, a)
        for s in range(seg):
            th = s / seg * 2 * math.pi
            vs.append(tuple(p + (a * math.cos(th) + b * math.sin(th)) * r))
            uv.append((s / seg, k * 0.1))
    for k in range(n - 1):
        for s in range(seg):
            a0 = k * seg + s; a1 = k * seg + (s + 1) % seg
            fs.append((a0, a1, a1 + seg, a0 + seg))
    return mesh_from(name, vs, fs, uv)


def _tooth(name, p, length, tilt):
    """Răng nanh thú: hình nón cong có tiết diện dẹt."""
    vs, fs = [], []
    nseg, ring = 8, 7
    for k in range(nseg + 1):
        s = k / nseg
        rad = 0.0065 * (1 - s) ** 0.8 + 0.0004
        c = p + np.array([math.sin(tilt) * 0.01 * s, -0.012 * s * s, -length * s])
        for q in range(ring):
            th = q / ring * 2 * math.pi
            vs.append(tuple(c + np.array([math.cos(th) * rad * 0.75, math.sin(th) * rad, 0])))
    for k in range(nseg):
        for q in range(ring):
            a0 = k * ring + q; a1 = k * ring + (q + 1) % ring
            fs.append((a0, a1, a1 + ring, a0 + ring))
    # nắp trên có lỗ xâu dây
    fs.append(tuple(range(ring - 1, -1, -1)))
    return mesh_from(name, vs, fs)


def _fur_shells(base, arm, Wv, bone_names, attach, color_tex, layers=5, length=0.012):
    """Lông thú dày ở mặt ngoài tấm da: vài lớp vỏ có alpha sợi."""
    S = 1024
    rng = np.random.default_rng(17)
    hgt = np.zeros((S, S), np.float32)
    n = int(S * S * 0.22)
    ys = rng.integers(0, S, n); xs = rng.integers(0, S, n); hv = rng.random(n) ** 0.5
    for dy, dx, f in ((0, 0, 1.0), (1, 0, 0.85), (2, 0, 0.6), (0, 1, 0.8)):
        np.maximum.at(hgt, ((ys + dy) % S, (xs + dx) % S), (hv * f).astype(np.float32))
    base_col = SK.load_img(color_tex, S)[..., :3] * 1.1
    img = np.concatenate([np.clip(base_col * (0.8 + 0.4 * hgt[..., None]), 0, 1), hgt[..., None]], -1)
    p = SK.save_img(img, os.path.join(WORK, 'tex', 'fur_shell.png'))
    me0 = base.data
    co0 = np.array([v.co for v in me0.vertices]); nrm = np.array([v.normal for v in me0.vertices])
    out = []
    for k in range(layers):
        t = (k + 1) / layers
        ob = base.copy(); ob.data = me0.copy(); ob.name = f'Fuzz{k}'
        bpy.context.scene.collection.objects.link(ob)
        ob.data.vertices.foreach_set('co', (co0 + nrm * length * t + np.array([0, 0, -0.004]) * t * t).astype(np.float32).ravel())
        SK.make_pbr(ob, f'FurL{k}', p, rough=0.85, alpha='tex', blend='CLIP', double=True, cutoff=0.1 + 0.75 * t)
        out.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for o in out: o.select_set(True)
    bpy.context.view_layer.objects.active = out[0]
    bpy.ops.object.join(); out[0].name = 'PeltFuzz'
    return out[0]
