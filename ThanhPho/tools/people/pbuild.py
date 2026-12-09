"""Dựng người Hà Nội từ roster.json bằng Blender (bpy), xuất mỗi người một GLB có xương (không kèm ảnh, không kèm hoạt ảnh).

- Thân: lưới gốc MakeHuman CC0 + target macro (giới, tuổi, cơ, cân, cao, tỉ lệ) + target dáng + 20–40 target khuôn mặt riêng.
- Xương: khung mặc định MakeHuman bỏ xương mặt (dồn về 'head') và ngón chân phụ (dồn về 'toe1-1') → 78 xương, nhẹ cho điện thoại.
  Mọi người cùng tên xương nên hoạt ảnh dùng chung (people_anims.glb) gắn được cho ai cũng được.
- Quần áo: lớp vỏ dựng từ chính bề mặt cơ thể (theo vùng xương) nên vừa khít mọi dáng và cử động theo đúng xương;
  váy/tà áo dài dựng từ lưới phụ 'helper-skirt'. Giày MakeHuman, dép tông/quai hậu/dép lê, mũ, nón, khẩu trang, kính, túi dựng thủ tục.
- Màu từng người ghi vào màu đỉnh (COLOR_0); vật liệu chỉ mang tên (skin_*, hair_*, cloth_*, shoe_*, acc_*):
  trò chơi thay bằng vật liệu PBR dùng chung → mọi người chia sẻ ảnh, rất ít bộ nhớ.
- Hai mức chi tiết: 'lod0' (gần) và 'lod1' (xa).

Chạy:  CB_DIR=.../charbuild MH_DATA=... MH_ASSETS=... python pbuild.py roster.json outdir [ID,ID,...]"""
import os, sys, json, math, time
import numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.environ['CB_DIR'])
import mh

SCALE = 0.1
NB = 13380          # số đỉnh thân trong base.obj


def to_b(p):
    p = np.asarray(p)
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1) * SCALE


# ------------------------------------------------------------------ dữ liệu dùng chung (đọc một lần cho cả lô)
BASE = mh.read_obj(os.path.join(mh.MH, '3dobjs', 'base.obj'))
SKEL = mh.load_skeleton('default')
WRAW = mh.load_weights('default')
NAMES = list(SKEL['bones'].keys())


def _anc(n):
    out = []
    while n:
        out.append(n); n = SKEL['bones'][n].get('parent')
    return out


REMAP = {}
for _n in NAMES:
    if 'head' in _anc(_n)[1:]: REMAP[_n] = 'head'
    elif _n.startswith('toe') and not _n.startswith('toe1-1'): REMAP[_n] = 'toe1-1.' + _n[-1]
KEEP = [n for n in NAMES if n not in REMAP]
KI = {n: i for i, n in enumerate(KEEP)}


def dense_weights(nv):
    W = np.zeros((nv, len(KEEP)), np.float32)
    for b, (idx, wt) in WRAW.items():
        if b not in SKEL['bones']: continue
        W[idx, KI[REMAP.get(b, b)]] += wt
    return W


W_ALL = dense_weights(len(BASE[0]))
LOOSE = dict(tee=0.12, polo=0.1, shirt=0.18, blouse=0.22, baba=0.35, hoodie=0.3, jacket=0.3, sunjacket=0.35, tank=0.05,
             trousers=0.22, jeans=0.08, shorts=0.25, wide=0.45, aodai=0.0)
FAMILY = []
for n in KEEP:
    s = n[-1] if n[-2:] in ('.L', '.R') else ''
    if any(k in n for k in ('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal')): FAMILY.append('arm' + s)
    elif any(k in n for k in ('upperleg', 'lowerleg', 'foot', 'toe')): FAMILY.append('leg' + s)
    elif n == 'head': FAMILY.append('head')
    elif n.startswith('neck'): FAMILY.append('neck')
    elif n.startswith('shoulder'): FAMILY.append('shoulder')
    else: FAMILY.append('torso')
FAMILY = np.array(FAMILY)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mesh(name, verts, faces, uvs=None, face_uv_idx=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    if uvs is not None and face_uv_idx is not None:
        uvl = me.uv_layers.new(name='UVMap')
        loop_uv = []
        for f in face_uv_idx: loop_uv.extend(f)
        arr = np.array([uvs[i] if i >= 0 else (0, 0) for i in loop_uv], np.float32).ravel()
        uvl.data.foreach_set('uv', arr)
    me.validate(clean_customdata=False)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def set_color(ob, cols):
    """cols: (n_verts, 3) hoặc một màu → thuộc tính màu đỉnh 'Col'."""
    me = ob.data
    n = len(me.vertices)
    c = np.asarray(cols, np.float32)
    if c.ndim == 1: c = np.tile(c[None, :3], (n, 1))
    a = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.concatenate([c[:, :3], np.ones((n, 1), np.float32)], 1).ravel())
    me.color_attributes.active_color = a
    try: me.color_attributes.render_color_index = me.color_attributes.active_color_index
    except Exception: pass


MATS = {}
def mat(name, color=(0.8, 0.8, 0.8), rough=0.7, metal=0.0, alpha=False):
    if name in MATS and MATS[name].name in bpy.data.materials: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    vc = m.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
    mul = m.node_tree.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1; mul.inputs[6].default_value = (*color, 1)
    m.node_tree.links.new(vc.outputs['Color'], mul.inputs[7]); m.node_tree.links.new(mul.outputs[2], b.inputs['Base Color'])
    if alpha:
        m.blend_method = 'HASHED'
    MATS[name] = m
    return m


def assign(ob, m):
    ob.data.materials.clear(); ob.data.materials.append(m)


def attach(ob, arm, Wv, thresh=1e-3):
    Wv = np.array(Wv, np.float32)
    if Wv.shape[1] > 4:
        top = np.argsort(-Wv, axis=1)[:, :4]
        mask = np.zeros_like(Wv, bool); np.put_along_axis(mask, top, True, axis=1)
        Wv = np.where(mask, Wv, 0)
    Wv[Wv < thresh] = 0
    s = Wv.sum(1, keepdims=True); empty = s[:, 0] < 1e-6
    if empty.any(): Wv[empty, KI['spine03']] = 1; s = Wv.sum(1, keepdims=True)
    Wv /= s
    for bi, b in enumerate(KEEP):
        col = Wv[:, bi]; nz = np.nonzero(col)[0]
        if not len(nz): continue
        vg = ob.vertex_groups.new(name=b)
        for i in nz: vg.add([int(i)], float(col[i]), 'REPLACE')
    ob.parent = arm
    mod = ob.modifiers.new('Armature', 'ARMATURE'); mod.object = arm


def one_bone(nv, bone):
    W = np.zeros((nv, len(KEEP)), np.float32); W[:, KI[bone]] = 1; return W


def nearest_weights(pts, ref_pts, ref_W, k=6):
    kd = KDTree(len(ref_pts))
    for i, p in enumerate(ref_pts): kd.insert(Vector(p), i)
    kd.balance()
    out = np.zeros((len(pts), ref_W.shape[1]), np.float32)
    for vi, p in enumerate(pts):
        hits = kd.find_n(Vector(p), k)
        ws = np.array([1.0 / max(d, 1e-4) ** 2 for _, _, d in hits]); ws /= ws.sum()
        for (_, idx, _), w in zip(hits, ws): out[vi] += ref_W[idx] * w
    return out


def push_outside(verts, bvh, gap):
    out = verts.copy()
    for i, v in enumerate(verts):
        loc, nrm, _, _ = bvh.find_nearest(Vector(v))
        if loc is None: continue
        d = (Vector(v) - loc).dot(nrm)
        if d < gap: out[i] = np.array(Vector(v) + nrm * (gap - d))
    return out


def vertex_normals(verts, faces):
    n = np.zeros_like(verts)
    for f in faces:
        p = verts[f]
        fn = np.zeros(3)
        for i in range(len(f)): fn += np.cross(p[i], p[(i + 1) % len(f)])
        n[f] += fn
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)


def smooth_positions(verts, faces, fixed, it=3, k=0.5):
    nb = [set() for _ in range(len(verts))]
    for f in faces:
        for i in range(len(f)):
            a, b = f[i], f[(i + 1) % len(f)]; nb[a].add(b); nb[b].add(a)
    v = verts.copy()
    for _ in range(it):
        nv = v.copy()
        for i, s in enumerate(nb):
            if fixed[i] or not s: continue
            nv[i] = v[i] * (1 - k) + v[list(s)].mean(0) * k
        v = nv
    return v


def smooth_boundary(v, faces, it=8, k=0.5):
    """Làm thẳng viền (gấu, cổ, tay áo): trung bình theo hai đỉnh kề trên đường viền."""
    from collections import Counter, defaultdict
    e = Counter()
    for f in faces:
        for i in range(len(f)):
            a, b = f[i], f[(i + 1) % len(f)]; e[(min(a, b), max(a, b))] += 1
    nb = defaultdict(list)
    for (a, b), c in e.items():
        if c == 1: nb[a].append(b); nb[b].append(a)
    v = v.copy()
    idx = [i for i, l in nb.items() if len(l) == 2]
    for _ in range(it):
        nv = v.copy()
        for i in idx: nv[i] = v[i] * (1 - k) + (v[nb[i][0]] + v[nb[i][1]]) * 0.5 * k
        v = nv
    return v


def push_outside_near(verts, bvh, gap, maxd=0.035):
    out = verts.copy()
    for i, v in enumerate(verts):
        loc, nrm, _, dist = bvh.find_nearest(Vector(v), maxd)
        if loc is None: continue
        d = (Vector(v) - loc).dot(nrm)
        if d < gap: out[i] = np.array(Vector(v) + nrm * (gap - d))
    return out


def boundary_verts(faces, nv):
    from collections import Counter
    e = Counter()
    for f in faces:
        for i in range(len(f)):
            a, b = f[i], f[(i + 1) % len(f)]; e[(min(a, b), max(a, b))] += 1
    out = np.zeros(nv, bool)
    for (a, b), c in e.items():
        if c == 1: out[a] = out[b] = True
    return out


# ------------------------------------------------------------------ một người
class Person:
    def __init__(self, P):
        self.P = P
        base_v, base_vt, faces, groups = BASE
        tg = mh.macro_targets(**P['macro'], race={'asian': 1.0})
        tg += [tuple(x) for x in P['face']] + [tuple(x) for x in P['shape']]
        coords = mh.apply_targets(base_v, tg)
        coords[:, 1] -= coords[:NB, 1].min()
        if P.get('stature'):      # chiều cao thật (m) — co giãn đều, giữ tỉ lệ
            coords *= P['stature'] / (coords[:NB, 1].max() * SCALE)
        self.coords = coords
        self.cb = to_b(coords)
        self.vt, self.faces, self.groups = base_vt, faces, groups
        self.height = float(self.cb[:NB, 2].max())
        self.objs = []
        self.hidden = np.zeros(NB, bool)       # đỉnh thân bị che → xoá
        self.shell_bvh = []

    def J(self, b, end='head'):
        return to_b(mh.joint_pos(SKEL, self.coords, SKEL['bones'][b][end]))

    def JJ(self, j):
        return to_b(mh.joint_pos(SKEL, self.coords, j))

    # ---------------- khung xương
    def armature(self):
        sc = bpy.context.scene
        ad = bpy.data.armatures.new('Rig'); arm = bpy.data.objects.new(self.P['id'], ad)
        sc.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode='EDIT')
        ebs = {}
        for b in KEEP:
            d = SKEL['bones'][b]
            eb = ad.edit_bones.new(b)
            h = to_b(mh.joint_pos(SKEL, self.coords, d['head'])); t = to_b(mh.joint_pos(SKEL, self.coords, d['tail']))
            if np.linalg.norm(t - h) < 1e-4: t = h + np.array([0, 0, 0.01])
            eb.head = Vector(h); eb.tail = Vector(t)
            n = mh.bone_normal(SKEL, self.coords, d['rotation_plane']) if d.get('rotation_plane') else np.array([0, 1, 0.0])
            nb = to_b(n) / SCALE; yd = (t - h) / np.linalg.norm(t - h); z = np.cross(nb, yd)
            if np.linalg.norm(z) > 1e-6: eb.align_roll(Vector(z / np.linalg.norm(z)))
            ebs[b] = eb
        for b in KEEP:
            p = SKEL['bones'][b].get('parent')
            if p: ebs[b].parent = ebs[p]
            ebs[b].use_connect = False
        bpy.ops.object.mode_set(mode='OBJECT')
        self.arm = arm
        return arm

    # ---------------- thân + phân vùng
    def body(self):
        bf = [f for f, g in zip(self.faces, self.groups) if g == 'body']
        self.body_faces = [f[0] for f in bf]
        ob = make_mesh('Body', self.cb[:NB], self.body_faces, self.vt, [f[1] for f in bf])
        self.Wb = W_ALL[:NB]
        attach(ob, self.arm, self.Wb)
        stem = self.P['skin'].replace('_diffuse', '').replace('.png', '').replace('lightskinned_', '')
        assign(ob, mat('skin_' + stem + ('_s' if self.P.get('stubble') else ''), (1, 1, 1), 0.55))
        set_color(ob, np.array(self.P['tone']) / np.array([0.70, 0.52, 0.40]))
        self.body_ob = ob
        self.bv = self.cb[:NB]
        self.bn = vertex_normals(self.bv, self.body_faces)
        self.fam = FAMILY[np.argmax(self.Wb, 1)]
        self.bvh = BVHTree.FromPolygons([Vector(p) for p in self.bv], [tuple(f) for f in self.body_faces])
        # mốc
        J = self.J
        self.hipz = float(J('upperleg01.L')[2]); self.waistz = float(J('spine04')[2] + 0.01)
        self.neckz = float(J('neck01')[2]); self.chestz = float(J('spine02')[2])
        self.kneez = float(J('lowerleg01.L')[2]); self.anklez = float(J('foot.L')[2])
        self.cy = float(np.mean([J('upperleg01.L')[1], J('upperleg01.R')[1]]))
        self.eyeL = self.JJ('eye.L____head'); self.eyeR = self.JJ('eye.R____head')
        self.eyez = float((self.eyeL[2] + self.eyeR[2]) / 2)
        # tham số chi
        self.limb_t = np.full(NB, -1.0)
        for s in 'LR':
            A, B, C = J(f'upperarm01.{s}'), J(f'lowerarm01.{s}'), J(f'wrist.{s}')
            self._limb(self.fam == 'arm' + s, A, B, C)
            A, B, C = J(f'upperleg01.{s}'), J(f'lowerleg01.{s}'), J(f'foot.{s}')
            self._limb(self.fam == 'leg' + s, A, B, C)
        self.limb_axis = {}
        for s in 'LR':
            self.limb_axis['arm' + s] = (J(f'upperarm01.{s}'), J(f'lowerarm01.{s}'), J(f'wrist.{s}'))
            self.limb_axis['leg' + s] = (J(f'upperleg01.{s}'), J(f'lowerleg01.{s}'), J(f'foot.{s}'))

    def _limb(self, sel, A, B, C):
        idx = np.nonzero(sel)[0]
        P = self.bv[idx]
        def proj(P, a, b):
            d = b - a; L2 = d.dot(d)
            t = np.clip((P - a) @ d / L2, 0, 1)
            q = a + t[:, None] * d
            return t, np.linalg.norm(P - q, axis=1)
        t1, d1 = proj(P, A, B); t2, d2 = proj(P, B, C)
        t = np.where(d1 <= d2, t1, 1 + t2)
        # phần bàn tay/bàn chân sau khớp cuối
        dC = (P - C) @ ((C - B) / np.linalg.norm(C - B))
        t = np.where((t >= 1.999) & (dC > 0), 2 + dC / 0.1, t)
        self.limb_t[idx] = t

    def axis_point(self, fam, t):
        A, B, C = self.limb_axis[fam]
        t = np.clip(t, 0, 2)[:, None]
        return np.where(t <= 1, A + (B - A) * t, B + (C - B) * (t - 1))

    # ---------------- vùng phủ của một món đồ
    def coverage(self, G, margin=0.0):
        v, fam, t = self.bv, self.fam, self.limb_t
        z = v[:, 2]; cov = np.zeros(NB, bool)
        if G['k'] == 'top':
            hem = {'waist': self.waistz - 0.055, 'hip': self.hipz - 0.035, 'low': self.hipz - 0.13}[G['hem']] + margin * 0.5
            torso = np.isin(fam, ['torso', 'shoulder']) & (z > hem)
            if G['sleeve'] <= 0.05:   # không tay: khoét nách
                torso &= ~((fam == 'shoulder') & (np.abs(v[:, 0]) > 0.11))
            legs = np.char.startswith(fam.astype(str), 'leg') & (z > hem)
            arms = np.char.startswith(fam.astype(str), 'arm') & (t < G['sleeve'] - margin) & (G['sleeve'] > 0.05)
            cov = torso | legs | arms
            # cổ áo
            front = v[:, 1] < self.cy - 0.02
            fr = np.clip((self.cy + 0.03 - v[:, 1]) / 0.1, 0, 1); fr = fr * fr * (3 - 2 * fr)     # 0 sau gáy → 1 trước ngực
            nk = self.neckz
            cut = {'crew': nk - 0.02 - 0.035 * fr, 'v': nk - 0.02 - 0.035 * fr - fr * np.maximum(0, 0.12 - 1.5 * np.abs(v[:, 0])),
                   'collar': nk - 0.008 - 0.04 * fr, 'high': np.full(NB, nk + 0.045), 'hood': nk - 0.01 - 0.035 * fr}[G['neck']]
            if G['kind'] == 'tank': cut = nk - 0.055 - 0.03 * fr
            cov &= ~(np.isin(fam, ['torso', 'shoulder']) & (z > cut - margin * 0.5))
            if G['neck'] in ('collar', 'high', 'hood'):
                top_z = nk + (0.02 if G['neck'] != 'high' else 0.05)
                cov |= (fam == 'neck') & (z < top_z - margin * 0.5) & ~(front & (z > nk - 0.01) & (G['neck'] != 'high'))
        elif G['k'] == 'bottom':
            rise = self.waistz + 0.025
            torso = np.isin(fam, ['torso']) & (z < rise - margin * 0.5)
            legs = np.char.startswith(fam.astype(str), 'leg') & (t < G['leg'] - margin)
            cov = torso | legs
        return cov

    def shell(self, name, G, layer_off, matname, cols_fn=None):
        cov = self.coverage(G)
        idx = np.nonzero(cov)[0]
        remap = -np.ones(NB, np.int64); remap[idx] = np.arange(len(idx))
        fsel = [f for f in self.body_faces if all(cov[i] for i in f)]
        if not fsel: return None
        uv_faces = [ff[1] for ff, g in zip(self.faces, self.groups) if g == 'body' and all(cov[i] for i in ff[0])]
        faces = [[int(remap[i]) for i in f] for f in fsel]
        v = self.bv[idx].copy(); n = self.bn[idx]
        fam = self.fam[idx]; t = self.limb_t[idx]; z = v[:, 2]
        loose = max(G.get('loose', 0.0), LOOSE.get(G['kind'], 0.0))
        off = np.full(len(idx), layer_off)
        # rộng: chi → đẩy theo phương bán kính, càng xa càng rộng; thân → phần dưới ngực xoè nhẹ
        for f in ('armL', 'armR', 'legL', 'legR'):
            s = fam == f
            if not s.any(): continue
            ax = self.axis_point(f, t[s])
            rad = v[s] - ax; rad /= np.linalg.norm(rad, axis=1, keepdims=True) + 1e-9
            amt = loose * (0.085 if f.startswith('leg') else 0.045) * np.clip(t[s] / 2, 0, 1) ** 1.1 + loose * 0.006
            if G['k'] == 'top' and f.startswith('leg'): amt = np.full(s.sum(), loose * 0.06 + 0.012)
            v[s] += rad * amt[:, None]
        tor = np.isin(fam, ['torso', 'shoulder'])
        if loose > 0 and tor.any():
            h = np.clip((self.chestz - z[tor]) / 0.25, 0, 1)
            rad = v[tor].copy(); rad[:, 0] -= 0; rad[:, 1] -= self.cy; rad[:, 2] = 0
            rad /= np.linalg.norm(rad, axis=1, keepdims=True) + 1e-9
            v[tor] += rad * (loose * 0.06 * h + loose * 0.008)[:, None]
        # cổ áo đứng tách xa da hơn
        neck = fam == 'neck'
        off[neck] += 0.006
        v = v + n * off[:, None]
        bnd = boundary_verts(faces, len(v))
        v = smooth_positions(v, faces, bnd, it=8 if G['k'] == 'top' else 5, k=0.5)
        v = smooth_boundary(v, faces, it=10)
        v = push_outside(v, self.bvh, layer_off * 0.8)
        for pb in self.shell_bvh: v = push_outside_near(v, pb, 0.004)
        # mũ trùm (hạ xuống sau gáy): gồ lên ở lưng trên
        if G.get('neck') == 'hood':
            back = (v[:, 1] > self.cy + 0.02) & (z > self.neckz - 0.16) & (np.abs(v[:, 0]) < 0.13) & tor
            w = np.clip(1 - np.abs(v[back, 0]) / 0.13, 0, 1) * np.clip(1 - np.abs(z[back] - (self.neckz - 0.06)) / 0.1, 0, 1)
            v[back, 1] += 0.035 * w
        ob = make_mesh(name, v, faces, self.vt, uv_faces)
        self.shell_bvh.append(BVHTree.FromPolygons([Vector(p) for p in v], [tuple(f) for f in faces]))
        attach(ob, self.arm, self.Wb[idx])
        cols = np.tile(np.array(G['col'], np.float32), (len(v), 1))
        if cols_fn: cols = cols_fn(v, fam, t, cols)
        set_color(ob, cols)
        assign(ob, mat(matname, (1, 1, 1), 0.8))
        self.objs.append(ob)
        # đỉnh thân bị che hẳn (lùi khỏi mép một khoảng)
        self.hidden |= self.coverage(G, margin=0.09)
        return ob

    def accents(self, G):
        c2 = np.array(G['col2'] or G['col'], np.float32)
        acc = set(G.get('accent') or [])
        def fn(v, fam, t, cols):
            nrm = None
            z = v[:, 2]
            if 'sides' in acc:
                side = np.isin(fam, ['torso', 'shoulder']) & (np.abs(v[:, 0]) > 0.6 * np.maximum(0.12, np.abs(v[:, 0]).max() * 0.85))
                side |= np.char.startswith(fam.astype(str), 'arm') & (np.abs(v[:, 1] - self.cy) > 0) & (v[:, 2] < self.chestz - 0.02) & (np.abs(v[:, 0]) > 0)
                side &= ~(np.char.startswith(fam.astype(str), 'arm') & (t > 0.2))
                cols[side] = c2
            if 'yoke' in acc:
                cols[(z > self.chestz + 0.07) & np.isin(fam, ['torso', 'shoulder', 'neck'])] = c2
            if 'collar' in acc:
                cols[fam == 'neck'] = c2
            if 'cuffs' in acc:
                cols[np.char.startswith(fam.astype(str), 'arm') & (t > 1.8)] = c2
            if 'sleeves_low' in acc:
                cols[np.char.startswith(fam.astype(str), 'arm') & (t > 1.0)] = c2
            if G.get('placket'):
                front = (v[:, 1] < self.cy - 0.03) & np.isin(fam, ['torso', 'neck']) & (np.abs(v[:, 0]) < 0.007)
                cols[front] = cols[front] * 0.55
            # mép gấu đậm hơn chút (đường may)
            return cols
        return fn

    # ---------------- váy / tà áo dài
    def skirt(self, G, layer_off):
        sf = [f[0] for f, g in zip(self.faces, self.groups) if g == 'helper-skirt']
        uvf = [f[1] for f, g in zip(self.faces, self.groups) if g == 'helper-skirt']
        ids = sorted({i for f in sf for i in f}); rm = {o: n for n, o in enumerate(ids)}
        v = self.cb[ids].copy(); faces = [[rm[i] for i in f] for f in sf]
        top = v[:, 2].max(); bot0 = v[:, 2].min()
        target = self.hipz - 0.2 + (self.anklez + 0.07 - (self.hipz - 0.2)) * G['len']
        hz = self.hipz - 0.02
        below = v[:, 2] < hz
        k = (hz - target) / max(hz - bot0, 1e-3)
        v[below, 2] = hz - (hz - v[below, 2]) * k
        f = np.clip((hz - v[:, 2]) / max(hz - target, 1e-3), 0, 1)
        rad = v.copy(); rad[:, 1] -= self.cy; rad[:, 2] = 0
        rn = rad / (np.linalg.norm(rad, axis=1, keepdims=True) + 1e-9)
        # bán kính tối thiểu để không cắt chân + xoè
        v += rn * (G['flare'] * 0.13 * f ** 1.4 + 0.01 * f)[:, None]
        v = push_outside(v, self.bvh, layer_off + 0.004)
        if G.get('panels'):
            # tà áo dài: xẻ hai bên tới eo
            keep = []
            for fc in faces:
                c = v[fc].mean(0); a = abs(c[0]) / (np.hypot(c[0], c[1] - self.cy) + 1e-9)
                if not (a > 0.62 and c[2] < self.waistz + 0.02): keep.append(fc)
            used = sorted({i for fc in keep for i in fc}); rm2 = {o: n for n, o in enumerate(used)}
            faces = [[rm2[i] for i in fc] for fc in keep]
            v = v[used]; f = f[used]; ids = [ids[i] for i in used]
        ob = make_mesh('Skirt', v, faces)
        # trọng số: gần chân + pha dần sang hông khi xuống thấp
        Wn = nearest_weights(v, self.bv, self.Wb, k=8)
        Wr = one_bone(len(v), 'pelvis.L') * 0.5 + one_bone(len(v), 'pelvis.R') * 0.5
        mix = (0.55 * f)[:, None]
        attach(ob, self.arm, Wn * (1 - mix) + Wr * mix)
        set_color(ob, np.array(G['col'], np.float32))
        assign(ob, mat('cloth_' + G['pat'], (1, 1, 1), 0.8))
        cyl_uv(ob)
        self.objs.append(ob)
        return ob

    # ---------------- tài sản MakeHuman (tóc, lông mày, mắt, giày)
    def proxy(self, clo_path, name, matname, color, lift=None, hide=False):
        c = mh.Mhclo(clo_path)
        v, vt, faces, _ = mh.read_obj(c.obj_file)
        pos = to_b(c.fit(self.coords))
        if lift is not None: pos = push_outside(pos, self.bvh, lift)
        if name == 'Eyes':     # bỏ lớp giác mạc (vùng UV góc dưới phải) — chỉ giữ nhãn cầu
            keep = [i for i, f in enumerate(faces) if not (np.mean([vt[k][0] for k in f[1]]) > 0.8 and np.mean([vt[k][1] for k in f[1]]) < 0.2)]
            faces = [faces[i] for i in keep]
        ob = make_mesh(name, pos, [f[0] for f in faces], vt, [f[1] for f in faces])
        Wp = (W_ALL[c.refs[:, 0]] * c.w[:, 0, None] + W_ALL[c.refs[:, 1]] * c.w[:, 1, None] + W_ALL[c.refs[:, 2]] * c.w[:, 2, None])
        attach(ob, self.arm, Wp)
        set_color(ob, np.array(color, np.float32))
        assign(ob, mat(matname, (1, 1, 1), 0.6, alpha=matname.startswith(('hair', 'brow'))))
        if hide:
            d = np.array([i for i in c.delete if i < NB], np.int64)
            self.hidden[d] = True
        self.objs.append(ob)
        return ob, pos

    # ---------------- đồ thủ tục
    def head_cloud(self):
        hv = self.bv[(self.fam == 'head') & (self.bv[:, 2] > self.eyez - 0.02)]
        pts = [hv]
        if getattr(self, 'hair_pos', None) is not None:
            hp = self.hair_pos; pts.append(hp[hp[:, 2] > self.eyez - 0.02])
        return np.concatenate(pts)

    def dome(self, name, kind, color, color2=None):
        """Mũ bảo hiểm nửa đầu / mũ lưỡi trai / nón cối: vỏ elip ôm đầu+tóc."""
        hv = self.bv[(self.fam == 'head') & (self.bv[:, 2] > self.eyez - 0.02)]
        P = hv
        cx = 0.0; cy = float((hv[:, 1].min() + hv[:, 1].max()) / 2); cz = self.eyez + 0.01
        pad = {'helmet': 0.03, 'cap': 0.016, 'non_coi': 0.04}[kind]
        rx = float(np.abs(P[:, 0] - cx).max()) + pad; ry = float(np.abs(P[:, 1] - cy).max()) + pad
        rz = float(P[:, 2].max() - cz) + pad
        if kind == 'non_coi': rz += 0.02
        hob = bpy.data.objects.get('Hair')
        if hob is not None:     # tóc nằm gọn trong mũ
            k = 0.93
            for vtx in hob.data.vertices:
                x, y, z = vtx.co
                if z < cz - 0.02: continue
                e = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2
                if e > k * k:
                    sc = k / math.sqrt(e)
                    vtx.co = Vector((cx + (x - cx) * sc, cy + (y - cy) * sc, cz + (z - cz) * sc))
            hob.data.update()
        nu, nv = 24, 9
        verts, faces = [], []
        for j in range(nv + 1):
            for i in range(nu):
                ph = 2 * math.pi * i / nu
                back = 0.5 + 0.5 * math.cos(ph)       # ph=0 → phía sau (+Y)
                lim = {'helmet': 72 + 30 * back, 'cap': 64 + 24 * back, 'non_coi': 92}[kind]
                th = math.radians(lim) * j / nv
                x = cx + rx * math.sin(th) * math.sin(ph); y = cy + ry * math.sin(th) * math.cos(ph); z = cz + rz * math.cos(th)
                verts.append((x, y, z))
        for j in range(nv):
            for i in range(nu):
                a = j * nu + i; b = j * nu + (i + 1) % nu
                faces.append([a, b, b + nu, a + nu])
        cols = [color] * len(verts)
        if kind == 'non_coi':           # vành xoè
            base = nv * nu; r0 = len(verts)
            for i in range(nu):
                x, y, z = verts[base + i]
                d = np.array([x - cx, y - cy, 0]); d /= np.linalg.norm(d) + 1e-9
                verts.append((x + d[0] * 0.05, y + d[1] * 0.05, z - 0.025)); cols.append(color)
            for i in range(nu):
                faces.append([base + i, base + (i + 1) % nu, r0 + (i + 1) % nu, r0 + i])
        if kind in ('helmet', 'cap'):   # lưỡi trai phía trước (-Y)
            L = 0.075 if kind == 'cap' else 0.03
            base = nv * nu; r0 = len(verts); arc = [i for i in range(nu) if math.cos(2 * math.pi * i / nu) < -0.55]
            arc.sort(key=lambda i: math.sin(2 * math.pi * i / nu))
            for i in arc:
                x, y, z = verts[base + i]
                verts.append((x * 1.05, y - L, z - (0.012 if kind == 'cap' else 0.02))); cols.append(color2 or color)
            for k in range(len(arc) - 1):
                faces.append([base + arc[k], base + arc[k + 1], r0 + k + 1, r0 + k])
        if color2 is not None and kind == 'helmet':
            for j in range(nv - 2, nv + 1):
                for i in range(nu): cols[j * nu + i] = color2
        ob = make_mesh(name, np.array(verts), faces)
        sol = ob.modifiers.new('S', 'SOLIDIFY'); sol.thickness = 0.008 if kind == 'helmet' else 0.003; sol.offset = 1
        self._apply(ob, 'S')
        set_color(ob, np.array([cols[i % len(cols)] if i < len(cols) else cols[i - len(cols)] for i in range(len(ob.data.vertices))], np.float32))
        attach(ob, self.arm, one_bone(len(ob.data.vertices), 'head'))
        assign(ob, mat('acc_plastic' if kind == 'helmet' else 'acc_fabric', (1, 1, 1), 0.45 if kind == 'helmet' else 0.85))
        self.objs.append(ob)

    def non_la(self, color):
        P = self.head_cloud()
        hv = self.bv[(self.fam == 'head') & (self.bv[:, 2] > self.eyez - 0.02)]
        cy = float((hv[:, 1].min() + hv[:, 1].max()) / 2)
        top = float(P[:, 2].max())
        R0 = 0.235; apex = top + 0.115; base = top - 0.065
        nu = 32; verts = [(0, cy, apex)]; faces = []
        for j in range(1, 6):
            r = R0 * j / 5; z = apex - (apex - base) * j / 5
            for i in range(nu):
                a = 2 * math.pi * i / nu
                verts.append((r * math.sin(a), cy + r * math.cos(a), z))
        for i in range(nu): faces.append([0, 1 + i, 1 + (i + 1) % nu])
        for j in range(4):
            for i in range(nu):
                a = 1 + j * nu + i; b = 1 + j * nu + (i + 1) % nu
                faces.append([a, b, b + nu, a + nu])
        ob = make_mesh('NonLa', np.array(verts), faces)
        sol = ob.modifiers.new('S', 'SOLIDIFY'); sol.thickness = 0.004; sol.offset = 1
        self._apply(ob, 'S')
        # UV: toạ độ cực để vân nan lá chạy vòng
        me = ob.data; uvl = me.uv_layers.new(name='UVMap')
        for p in me.polygons:
            for li in p.loop_indices:
                co = me.vertices[me.loops[li].vertex_index].co
                r = math.hypot(co.x, co.y - cy) / R0; a = math.atan2(co.x, co.y - cy) / (2 * math.pi) + 0.5
                uvl.data[li].uv = (a * 8, r * 6)
        set_color(ob, np.array(color, np.float32))
        attach(ob, self.arm, one_bone(len(ob.data.vertices), 'head'))
        assign(ob, mat('acc_straw', (1, 1, 1), 0.8))
        self.objs.append(ob)

    def mask(self, color):
        v, n = self.bv, self.bn
        sel = (self.fam == 'head') & (n[:, 1] < -0.15) & (v[:, 2] < self.eyez - 0.032) & (v[:, 2] > self.eyez - 0.135) & (np.abs(v[:, 0]) < 0.068)
        idx = np.nonzero(sel)[0]; rm = -np.ones(NB, np.int64); rm[idx] = np.arange(len(idx))
        fs = [[int(rm[i]) for i in f] for f in self.body_faces if all(sel[i] for i in f)]
        if not fs: return
        p = v[idx] + n[idx] * 0.006
        bnd = boundary_verts(fs, len(p))
        p = smooth_boundary(p, fs, it=20)
        for _ in range(4):
            p = smooth_positions(p, fs, bnd, it=10, k=0.6)
            p = push_outside(p, self.bvh, 0.006)
        ob = make_mesh('Mask', p, fs)
        attach(ob, self.arm, one_bone(len(p), 'head'))
        set_color(ob, np.array(color, np.float32))
        assign(ob, mat('acc_fabric', (1, 1, 1), 0.85))
        self.objs.append(ob)

    def glasses(self, color, dark=False):
        verts, faces, cols = [], [], []
        def ring(c, rx, rz, tube=0.0018, seg=16):
            b = len(verts)
            for i in range(seg):
                a = 2 * math.pi * i / seg
                for k in range(4):
                    bk = 2 * math.pi * k / 4
                    r = 1 + tube * math.cos(bk) / max(rx, rz)
                    verts.append((c[0] + rx * math.cos(a) * r, c[1] + tube * math.sin(bk), c[2] + rz * math.sin(a) * r))
            for i in range(seg):
                for k in range(4):
                    a = b + i * 4 + k; bb = b + i * 4 + (k + 1) % 4; c_ = b + ((i + 1) % seg) * 4 + (k + 1) % 4; d = b + ((i + 1) % seg) * 4 + k
                    faces.append([a, bb, c_, d])
        def bar(p0, p1, r=0.0015):
            b = len(verts); d = np.array(p1) - np.array(p0); d /= np.linalg.norm(d)
            up = np.array([0, 0, 1.0]) if abs(d[2]) < 0.9 else np.array([1.0, 0, 0])
            s = np.cross(d, up); s /= np.linalg.norm(s); u = np.cross(s, d)
            for p in (p0, p1):
                for k in range(4):
                    a = 2 * math.pi * k / 4
                    verts.append(tuple(np.array(p) + (s * math.cos(a) + u * math.sin(a)) * r))
            for k in range(4):
                faces.append([b + k, b + (k + 1) % 4, b + 4 + (k + 1) % 4, b + 4 + k])
        ey = min(self.eyeL[1], self.eyeR[1]) - 0.024
        cL = (self.eyeL[0], ey, self.eyeL[2] - 0.002); cR = (self.eyeR[0], ey, self.eyeR[2] - 0.002)
        rx, rz = 0.022, 0.016
        ring(cL, rx, rz); ring(cR, rx, rz)
        bar((cL[0] - rx, ey, cL[2] + 0.004), (cR[0] + rx, ey, cR[2] + 0.004))
        hv = self.bv[(self.fam == 'head') & (np.abs(self.bv[:, 2] - self.eyez) < 0.02)]
        hw = float(np.abs(hv[:, 0]).max()) + 0.004
        for c, sg in ((cL, 1), (cR, -1)):
            bar((c[0] + sg * rx, ey, c[2] + 0.004), (sg * hw, ey + 0.012, c[2] + 0.006))
            bar((sg * hw, ey + 0.012, c[2] + 0.006), (sg * (hw - 0.004), self.eyeL[1] + 0.085, c[2] - 0.008))
        ob = make_mesh('Glasses', np.array(verts), faces)
        attach(ob, self.arm, one_bone(len(verts), 'head'))
        set_color(ob, np.array(color, np.float32))
        assign(ob, mat('acc_plastic', (1, 1, 1), 0.35))
        self.objs.append(ob)
        if dark:
            lv, lf = [], []
            for c in (cL, cR):
                b = len(lv); lv.append((c[0], c[1] - 0.001, c[2]))
                for i in range(16):
                    a = 2 * math.pi * i / 16; lv.append((c[0] + rx * math.cos(a), c[1] - 0.001, c[2] + rz * math.sin(a)))
                for i in range(16): lf.append([b, b + 1 + i, b + 1 + (i + 1) % 16])
            lo = make_mesh('Lens', np.array(lv), lf)
            attach(lo, self.arm, one_bone(len(lv), 'head'))
            set_color(lo, np.array([0.05, 0.05, 0.06], np.float32))
            assign(lo, mat('acc_glass', (1, 1, 1), 0.08))
            self.objs.append(lo)

    def box(self, name, center, size, color, matname, bone=None, bevel=0.015):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector(center)
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
        if bevel:
            m = ob.modifiers.new('B', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'NONE'
            self._apply(ob, 'B')
        nv = len(ob.data.vertices)
        if bone: Wv = one_bone(nv, bone)
        else: Wv = nearest_weights([tuple(v.co) for v in ob.data.vertices], self.bv, self.Wb, k=10)
        attach(ob, self.arm, Wv)
        set_color(ob, np.array(color, np.float32))
        assign(ob, mat(matname, (1, 1, 1), 0.7))
        self.objs.append(ob)
        return ob

    def strap(self, name, pts, color, w=0.035, t=0.004, matname='acc_fabric'):
        """Dải quai dẹt bám theo bề mặt cơ thể qua các điểm pts."""
        P = [np.array(p, float) for p in pts]
        dense = []
        for a, b in zip(P, P[1:]):
            for k in range(8): dense.append(a + (b - a) * k / 8)
        dense.append(P[-1])
        S = []
        for p in dense:
            loc, nrm, _, _ = self.bvh.find_nearest(Vector(p))
            q = np.array(loc + nrm * 0.008) if loc is not None and (Vector(p) - loc).length < 0.12 else p
            S.append((q, np.array(nrm) if loc is not None else np.array([0, -1.0, 0])))
        verts, faces = [], []
        for i, (q, nrm) in enumerate(S):
            d = S[min(i + 1, len(S) - 1)][0] - S[max(i - 1, 0)][0]; d /= np.linalg.norm(d) + 1e-9
            s = np.cross(d, nrm); s /= np.linalg.norm(s) + 1e-9
            for a, b in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
                verts.append(tuple(q + s * a * w / 2 + nrm * b * t))
        for i in range(len(S) - 1):
            for k in range(4):
                a = i * 4 + k; b = i * 4 + (k + 1) % 4
                faces.append([a, b, b + 4, a + 4])
        ob = make_mesh(name, np.array(verts), faces)
        attach(ob, self.arm, nearest_weights(verts, self.bv, self.Wb, k=8))
        set_color(ob, np.array(color, np.float32))
        assign(ob, mat(matname, (1, 1, 1), 0.8))
        self.objs.append(ob)

    def torso_back(self):
        v = self.bv; s = (self.fam == 'torso') & (v[:, 2] > self.waistz) & (v[:, 2] < self.neckz - 0.05)
        return float(v[s, 1].max())

    def torso_front(self, z):
        v = self.bv; s = (self.fam == 'torso') & (np.abs(v[:, 2] - z) < 0.02) & (np.abs(v[:, 0]) < 0.05)
        return float(v[s, 1].min()) if s.any() else self.cy - 0.12

    def backpack(self, color):
        yb = self.torso_back()
        cz = (self.chestz + self.waistz) / 2 + 0.03
        self.box('Backpack', (0, yb + 0.065, cz), (0.29, 0.12, 0.38), color, 'acc_fabric', bevel=0.03)
        for sg in (1, -1):
            sh = self.J('clavicle.L' if sg > 0 else 'clavicle.R', 'tail')
            self.strap('Strap', [(sg * 0.09, yb + 0.02, cz + 0.17), (sh[0] * 0.95, sh[1] + 0.02, sh[2] + 0.05),
                                 (sh[0] * 0.95, self.torso_front(self.chestz) - 0.01, self.chestz),
                                 (sg * 0.14, self.cy - 0.06, self.waistz + 0.04), (sg * 0.13, yb + 0.03, cz - 0.15)], np.array(color) * 0.6, w=0.04)

    def crossbag(self, color, side=-1, small=True):
        sh = self.J('clavicle.L' if side < 0 else 'clavicle.R', 'tail')
        hip = self.J('upperleg01.R' if side < 0 else 'upperleg01.L')
        hw = float(np.abs(self.bv[(self.fam == 'torso') & (np.abs(self.bv[:, 2] - self.hipz) < 0.02), 0]).max())
        bag = (-side * (hw + 0.035), self.cy - 0.02, self.hipz + 0.02)
        self.box('Bag', bag, (0.06, 0.2, 0.15) if small else (0.09, 0.28, 0.22), color, 'acc_leather', bevel=0.012)
        self.strap('BagStrap', [(sh[0], sh[1] + 0.03, sh[2] + 0.04), (sh[0] * 0.7, self.torso_front(self.chestz), self.chestz),
                                (0, self.torso_front(self.waistz + 0.06), self.waistz + 0.06), (bag[0] * 0.92, bag[1] - 0.02, bag[2] + 0.08)],
                   np.array(color) * 0.7, w=0.025)

    def handbag(self, color):
        sh = self.J('clavicle.L', 'tail')
        hw = float(np.abs(self.bv[(self.fam == 'torso') & (np.abs(self.bv[:, 2] - self.waistz) < 0.02), 0]).max())
        bag = (hw + 0.07, self.cy + 0.0, self.waistz - 0.02)
        self.box('Handbag', bag, (0.1, 0.26, 0.2), color, 'acc_leather', bevel=0.02)
        self.strap('HbStrap', [(sh[0] * 0.9, sh[1] - 0.03, sh[2] + 0.04), (bag[0] - 0.02, bag[1] - 0.08, bag[2] + 0.1)], np.array(color) * 0.8, w=0.02)
        self.strap('HbStrap2', [(sh[0] * 0.9, sh[1] + 0.03, sh[2] + 0.04), (bag[0] - 0.02, bag[1] + 0.08, bag[2] + 0.1)], np.array(color) * 0.8, w=0.02)

    def watch(self, color):
        c = self.J('wrist.L'); e = self.J('lowerarm01.L')
        d = (c - e) / np.linalg.norm(c - e)
        sel = (self.fam == 'armL') & (np.abs((self.bv - c) @ d + 0.03) < 0.012)
        r = float(np.linalg.norm((self.bv[sel] - c) - ((self.bv[sel] - c) @ d)[:, None] * d, axis=1).mean()) + 0.004 if sel.any() else 0.028
        p0 = c - d * 0.03
        up = np.array([0, 0, 1.0]); s = np.cross(d, up); s /= np.linalg.norm(s); u = np.cross(s, d)
        verts, faces = [], []
        for i in range(14):
            a = 2 * math.pi * i / 14
            for k in (-1, 1):
                verts.append(tuple(p0 + d * k * 0.009 + (s * math.cos(a) * r + u * math.sin(a) * r * 0.8)))
        for i in range(14):
            a = i * 2; b = ((i + 1) % 14) * 2
            faces.append([a, b, b + 1, a + 1])
        ob = make_mesh('Watch', np.array(verts), faces)
        sol = ob.modifiers.new('S', 'SOLIDIFY'); sol.thickness = 0.004; sol.offset = 1
        self._apply(ob, 'S')
        attach(ob, self.arm, one_bone(len(ob.data.vertices), 'lowerarm02.L' if 'lowerarm02.L' in KI else 'lowerarm01.L'))
        set_color(ob, np.array(color, np.float32))
        assign(ob, mat('acc_leather', (1, 1, 1), 0.5))
        self.objs.append(ob)

    def towel(self, color):
        sh = self.J('clavicle.R', 'tail')
        self.strap('Towel', [(sh[0] * 1.0, self.torso_front(self.chestz) - 0.005, self.chestz - 0.08), (sh[0], sh[1] - 0.02, sh[2] + 0.04),
                             (sh[0], sh[1] + 0.05, sh[2] + 0.03), (sh[0] * 1.0, self.torso_back() + 0.01, self.chestz - 0.1)],
                   color, w=0.12, t=0.006)

    def footwear(self, S):
        k = S['k']
        if k.startswith('shoes'):
            path = os.path.join(mh.ASSETS, f'clothes/{k}/{k}.mhclo')
            self.proxy(path, 'Shoes', 'shoe_' + k, S['col'], lift=0.002, hide=True)
            return
        for s in 'LR':
            sel = (self.fam == 'leg' + s) & (self.limb_t > 2.0)
            fv = self.bv[sel]
            if not len(fv): continue
            # đế theo bao lồi bàn chân
            ring = convex_hull(fv[:, :2])
            c = ring.mean(0)
            ring = c + (ring - c) * 1.06
            th = 0.014 if k != 'flipflop' else 0.011
            nr = len(ring)
            verts = [(x, y, -0.002) for x, y in ring] + [(x, y, th) for x, y in ring]
            faces = [list(range(nr))[::-1], list(range(nr, 2 * nr))]
            for i in range(nr):
                j = (i + 1) % nr; faces.append([i, j, nr + j, nr + i])
            ob = make_mesh('Sole', np.array(verts), faces, smooth=False)
            attach(ob, self.arm, one_bone(len(verts), f'foot.{s}'))
            set_color(ob, np.array(S['col'], np.float32) * (0.8 if k != 'slipper' else 1.0))
            assign(ob, mat('acc_rubber', (1, 1, 1), 0.9))
            self.objs.append(ob)
            ymin, ymax = fv[:, 1].min(), fv[:, 1].max(); L = ymax - ymin
            toe = fv[fv[:, 1] < ymin + 0.12 * L]
            mid = fv[np.abs(fv[:, 1] - (ymin + 0.42 * L)) < 0.01]
            fx = np.mean(fv[:, 0])
            if k == 'flipflop':
                tip = (fx + (0.015 if s == 'L' else -0.015) * 0, ymin + 0.06 * L + 0.012, th + 0.004)
                for sg in (-1, 1):
                    side = mid[np.argmax(sg * mid[:, 0])] if len(mid) else (fx + sg * 0.04, ymin + 0.42 * L, 0.02)
                    self.strap('Thong', [tip, (fx + sg * 0.012, ymin + 0.22 * L, 0.04), (side[0] + sg * 0.003, side[1], th + 0.004)],
                               np.array(S['col']), w=0.012, t=0.003, matname='acc_rubber')
                    self.objs[-1].vertex_groups.clear(); self._rebind(self.objs[-1], f'foot.{s}')
            elif k == 'sandal':
                for f_ in (0.3, 0.55):
                    sl = fv[np.abs(fv[:, 1] - (ymin + f_ * L)) < 0.012]
                    if not len(sl): continue
                    a = sl[np.argmin(sl[:, 0])]; b = sl[np.argmax(sl[:, 0])]; t_ = sl[np.argmax(sl[:, 2])]
                    self.strap('SandalStrap', [(a[0] - 0.003, a[1], th), (t_[0], t_[1], t_[2] + 0.004), (b[0] + 0.003, b[1], th)],
                               np.array(S['col']) * 0.9, w=0.018, t=0.004, matname='acc_leather')
                    self.objs[-1].vertex_groups.clear(); self._rebind(self.objs[-1], f'foot.{s}')
                hl = fv[fv[:, 1] > ymax - 0.03]
                if len(hl):
                    a = hl[np.argmin(hl[:, 0])]; b = hl[np.argmax(hl[:, 0])]
                    self.strap('HeelStrap', [(a[0] - 0.003, a[1] - 0.02, th + 0.02), (fx, ymax + 0.004, th + 0.03), (b[0] + 0.003, b[1] - 0.02, th + 0.02)],
                               np.array(S['col']) * 0.9, w=0.014, t=0.004, matname='acc_leather')
                    self.objs[-1].vertex_groups.clear(); self._rebind(self.objs[-1], f'foot.{s}')
            elif k == 'slipper':
                sl = fv[np.abs(fv[:, 1] - (ymin + 0.3 * L)) < 0.015]
                if len(sl):
                    a = sl[np.argmin(sl[:, 0])]; b = sl[np.argmax(sl[:, 0])]; t_ = sl[np.argmax(sl[:, 2])]
                    self.strap('SlipBand', [(a[0] - 0.004, a[1], th), (t_[0], t_[1], t_[2] + 0.005), (b[0] + 0.004, b[1], th)],
                               np.array(S['col']), w=0.06, t=0.004, matname='acc_rubber')
                    self.objs[-1].vertex_groups.clear(); self._rebind(self.objs[-1], f'foot.{s}')

    def _rebind(self, ob, bone):
        for m in list(ob.modifiers): ob.modifiers.remove(m)
        ob.parent = None
        attach(ob, self.arm, one_bone(len(ob.data.vertices), bone))

    def _apply(self, ob, mod):
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
        bpy.ops.object.modifier_apply(modifier=mod)

    # ---------------- dựng đầy đủ
    def build(self):
        P = self.P
        reset(); MATS.clear()
        self.armature(); self.body()
        # mắt, lông mày, tóc
        self.proxy(os.path.join(mh.MH, 'eyes/high-poly/high-poly.mhclo'), 'Eyes', 'eyes', (1, 1, 1))
        self.proxy(os.path.join(mh.ASSETS, f"eyebrows/{P['brows']}/{P['brows']}.mhclo"), 'Brows', 'brow_' + P['brows'],
                   np.array(P['hair_col']) * 0.9 + 0.02)
        self.hair_pos = None
        if P['hair']:
            _, self.hair_pos = self.proxy(os.path.join(mh.ASSETS, f"hair/{P['hair']}/{P['hair']}.mhclo"), 'Hair', 'hair_' + P['hair'],
                                          P['hair_col'], lift=0.004)
        # quần áo theo thứ tự lớp
        tucked = any(o['k'] == 'top' and o.get('tuck') for o in P['outfit'])
        order = lambda o: (0 if o['k'] == 'top' and o.get('layer', 0) == 0 and tucked else 1 if o['k'] == 'bottom' else
                           2 if o['k'] == 'top' and o.get('layer', 0) == 0 else 3)
        for o in sorted([o for o in P['outfit'] if o['k'] != 'skirt'], key=order):
            if o['k'] == 'bottom':
                self.shell('Bottom', o, 0.010 if tucked else 0.005, 'cloth_' + o['pat'])
            elif o['k'] == 'top':
                off = 0.005 if o.get('tuck') else (0.009 if o.get('layer', 0) == 0 else 0.018)
                if o['kind'] == 'aodai': off = 0.006
                self.shell('Top', o, off, 'cloth_' + o['pat'], self.accents(o))
        for o in P['outfit']:
            if o['k'] == 'skirt':
                self.skirt(o, 0.012)
        self.footwear(P['shoes'])
        for a in P['acc']:
            k = a['k']
            if k in ('helmet', 'cap', 'non_coi'): self.dome(k.title(), k, a['col'], a.get('col2'))
            elif k == 'non_la': self.non_la(a['col'])
            elif k == 'mask': self.mask(a['col'])
            elif k == 'glasses': self.glasses(a['col'])
            elif k == 'sunglasses': self.glasses(a['col'], dark=True)
            elif k == 'backpack': self.backpack(a['col'])
            elif k == 'crossbag': self.crossbag(a['col'])
            elif k == 'handbag': self.handbag(a['col'])
            elif k == 'watch': self.watch(a['col'])
            elif k == 'towel': self.towel(a['col'])
        # xoá phần thân bị che
        hide = np.nonzero(self.hidden)[0]
        if len(hide):
            bm = bmesh.new(); bm.from_mesh(self.body_ob.data); bm.verts.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.verts[i] for i in hide], context='VERTS')
            bm.to_mesh(self.body_ob.data); bm.free(); self.body_ob.data.update()

    def finish(self, out):
        """Giảm lưới, gộp thành lod0/lod1, xuất GLB."""
        ratios = {'Body': 0.3, 'Top': 0.26, 'Bottom': 0.26, 'Skirt': 0.4, 'Hair': 0.5, 'Shoes': 0.32, 'Mask': 0.5, 'Eyes': 0.15}
        meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
        for o in meshes:
            r = None if os.environ.get('NODEC') else ratios.get(o.name.split('.')[0])
            if not r: continue
            bpy.context.view_layer.objects.active = o
            m = o.modifiers.new('Dec', 'DECIMATE'); m.ratio = r; m.use_collapse_triangulate = True
            if o.name.split('.')[0] in ('Top', 'Bottom', 'Skirt', 'Mask', 'Body'):
                fb = boundary_verts([list(p.vertices) for p in o.data.polygons], len(o.data.vertices))
                if fb.any():
                    vg = o.vertex_groups.new(name='_edge')
                    vg.add([int(i) for i in np.nonzero(fb)[0]], 1.0, 'REPLACE')
                    m.vertex_group = '_edge'; m.invert_vertex_group = True; m.ratio = max(0.05, r * 0.92)
            bpy.ops.object.modifier_move_to_index(modifier='Dec', index=0)
            self._apply(o, 'Dec')
        for o in meshes:   # màu đỉnh: bảo đảm có ở mọi lưới
            if not o.data.color_attributes.get('Col'): set_color(o, np.ones(3))
        bpy.ops.object.select_all(action='DESELECT')
        for o in meshes: o.select_set(True)
        bpy.context.view_layer.objects.active = self.body_ob
        bpy.ops.object.join()
        lod0 = self.body_ob; lod0.name = 'lod0'; lod0.data.name = 'lod0'
        # lod1: bỏ mắt/lông mày, giảm mạnh
        lod1 = lod0.copy(); lod1.data = lod0.data.copy(); lod1.name = 'lod1'; lod1.data.name = 'lod1'
        bpy.context.scene.collection.objects.link(lod1)
        bm = bmesh.new(); bm.from_mesh(lod1.data)
        drop = {i for i, m in enumerate(lod1.data.materials) if m and (m.name.startswith('brow') or m.name == 'eyes' or m.name == 'acc_glass')}
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in drop], context='FACES')
        bm.to_mesh(lod1.data); bm.free()
        bpy.context.view_layer.objects.active = lod1
        m = lod1.modifiers.new('Dec', 'DECIMATE'); m.ratio = 0.3; m.use_collapse_triangulate = True
        bpy.ops.object.modifier_move_to_index(modifier='Dec', index=0)
        self._apply(lod1, 'Dec')
        # tam giác
        tri0 = sum(len(p.vertices) - 2 for p in lod0.data.polygons); tri1 = sum(len(p.vertices) - 2 for p in lod1.data.polygons)
        bpy.ops.object.select_all(action='DESELECT')
        for o in bpy.context.scene.objects: o.select_set(True)
        kw = dict(filepath=out, export_format='GLB', use_selection=True, export_animations=False, export_skins=True,
                  export_def_bones=False, export_morph=False, export_apply=False, export_yup=True, export_extras=False,
                  export_lights=False, export_cameras=False, export_image_format='NONE', export_materials='EXPORT',
                  export_normals=True, export_texcoords=True)
        try: bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE', export_all_vertex_colors=False)
        except TypeError: bpy.ops.export_scene.gltf(**kw)
        return dict(tris0=tri0, tris1=tri1, height=round(self.height, 3))


def convex_hull(pts):
    """Bao lồi 2D (chuỗi đơn điệu), ngược chiều kim đồng hồ."""
    P = sorted(map(tuple, np.round(pts, 5)))
    if len(P) < 3: return np.array(P)
    def cross(o, a, b): return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in P:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(P):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0: hi.pop()
        hi.append(p)
    return np.array(lo[:-1] + hi[:-1])


def cyl_uv(ob):
    me = ob.data
    uvl = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            a = math.atan2(co.x, co.y) / (2 * math.pi) + 0.5
            uvl.data[li].uv = (a * 0.6, co.z * 0.67)


if __name__ == '__main__':
    roster, outdir = sys.argv[1], sys.argv[2]
    only = sys.argv[3].split(',') if len(sys.argv) > 3 and sys.argv[3] else None
    os.makedirs(outdir, exist_ok=True)
    people = json.load(open(roster))
    for P in people:
        if only and P['id'] not in only: continue
        t0 = time.time()
        pr = Person(P); pr.build()
        meta = pr.finish(os.path.join(outdir, P['id'] + '.glb'))
        meta['id'] = P['id']; meta['secs'] = round(time.time() - t0, 1)
        meta['kb'] = os.path.getsize(os.path.join(outdir, P['id'] + '.glb')) // 1024
        json.dump(meta, open(os.path.join(outdir, P['id'] + '.json'), 'w'))
        print('BUILT', json.dumps(meta), flush=True)
