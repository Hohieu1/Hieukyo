"""Đọc dữ liệu MakeHuman (CC0): lưới gốc hm08, target hình thể, khung xương, trọng số, tài sản .mhclo.
Thuần numpy — không phụ thuộc Blender. Toạ độ giữ nguyên hệ MakeHuman (Y lên, đơn vị dm)."""
import json, os, re
import numpy as np

MH = os.environ.get('MH_DATA')        # .../makehuman/makehuman/data
ASSETS = os.environ.get('MH_ASSETS')  # .../assets (hair, skins, eyebrows ... tải từ kho tài sản 1.1)


def read_obj(path):
    v, vt, faces, groups, cur = [], [], [], [], None
    for line in open(path, encoding='utf-8', errors='replace'):
        if line.startswith('v '):
            v.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '):
            vt.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '):
            cur = line.split()[1] if len(line.split()) > 1 else None
        elif line.startswith('f '):
            fv, ft = [], []
            for t in line.split()[1:]:
                p = t.split('/')
                fv.append(int(p[0]) - 1)
                ft.append(int(p[1]) - 1 if len(p) > 1 and p[1] else -1)
            faces.append((fv, ft))
            groups.append(cur)
    return np.array(v, np.float64), np.array(vt, np.float64), faces, groups


_tcache = {}
def load_target(rel):
    path = os.path.join(MH, 'targets', rel)
    if path in _tcache: return _tcache[path]
    idx, d = [], []
    for line in open(path):
        if not line.strip() or line[0] == '#': continue
        p = line.split()
        idx.append(int(p[0])); d.append([float(p[1]), float(p[2]), float(p[3])])
    r = (np.array(idx, np.int64), np.array(d, np.float64))
    _tcache[path] = r
    return r


def _pair(val, lo, mid, hi):
    """Trọng số nội suy kiểu MakeHuman cho thanh trượt 0..1 (0.5 = trung bình)."""
    if val < 0.5: return {lo: 1 - val * 2, mid: val * 2}
    return {mid: 1 - (val - 0.5) * 2, hi: (val - 0.5) * 2}


def macro_targets(gender=1.0, age=0.5, muscle=0.5, weight=0.5, height=0.5, proportions=0.5, race=None):
    """Trả về danh sách (đường dẫn target, trọng số) như bộ điều chỉnh macro của MakeHuman.
    age: 0 = sơ sinh, 0.1875 = 11 tuổi, 0.5 = 25 tuổi, 1 = 90 tuổi."""
    race = race or {'asian': 1.0}
    g = {'female': 1 - gender, 'male': gender}
    if age < 0.1875: a = {'baby': 1 - age / 0.1875, 'child': age / 0.1875}
    elif age < 0.5: a = {'child': 1 - (age - 0.1875) / 0.3125, 'young': (age - 0.1875) / 0.3125}
    else: a = {'young': 1 - (age - 0.5) * 2, 'old': (age - 0.5) * 2}
    m = _pair(muscle, 'minmuscle', 'averagemuscle', 'maxmuscle')
    w = _pair(weight, 'minweight', 'averageweight', 'maxweight')
    out = []
    for gk, gw in g.items():
        for ak, aw in a.items():
            for rk, rw in race.items():
                if gw * aw * rw > 1e-4: out.append((f'macrodetails/{rk}-{gk}-{ak}.target', gw * aw * rw))
            for mk, mw in m.items():
                for wk, ww in w.items():
                    ww2 = gw * aw * mw * ww
                    if ww2 < 1e-4: continue
                    out.append((f'macrodetails/universal-{gk}-{ak}-{mk}-{wk}.target', ww2))
                    if height != 0.5:
                        hk = 'maxheight' if height > 0.5 else 'minheight'
                        out.append((f'macrodetails/height/{gk}-{ak}-{mk}-{wk}-{hk}.target', ww2 * abs(height - 0.5) * 2))
                    if proportions != 0.5:
                        pk = 'idealproportions' if proportions > 0.5 else 'uncommonproportions'
                        out.append((f'macrodetails/proportions/{gk}-{ak}-{mk}-{wk}-{pk}.target', ww2 * abs(proportions - 0.5) * 2))
    return out


def apply_targets(coords, targets):
    c = coords.copy()
    for rel, wt in targets:
        if not os.path.exists(os.path.join(MH, 'targets', rel)):
            print('  (thiếu target)', rel); continue
        idx, d = load_target(rel)
        if not len(idx): print('  (target rỗng)', rel); continue
        c[idx] += d * wt
    return c


def load_skeleton(name='default'):
    p = os.path.join(MH, 'rigs', name + '.mhskel')
    if not os.path.exists(p): p = os.path.join(ASSETS, 'rigs', name + '.mhskel')
    return json.load(open(p))


def joint_pos(skel, coords, jname):
    return coords[skel['joints'][jname]].mean(axis=0)


def bone_normal(skel, coords, plane):
    """Pháp tuyến mặt phẳng xoay của xương (giống skeleton.get_normal của MakeHuman)."""
    if isinstance(plane, list) and plane and isinstance(plane[0], list): plane = plane[0]
    if isinstance(plane, list):
        ns = [bone_normal(skel, coords, p) for p in plane]
        n = np.sum(ns, axis=0); return n / (np.linalg.norm(n) + 1e-9)
    j1, j2, j3 = skel['planes'][plane]
    p1, p2, p3 = (joint_pos(skel, coords, j) for j in (j1, j2, j3))
    pv = (p2 - p1) / (np.linalg.norm(p2 - p1) + 1e-9)
    yv = (p3 - p2) / (np.linalg.norm(p3 - p2) + 1e-9)
    n = np.cross(yv, pv)
    return n / (np.linalg.norm(n) + 1e-9)


def load_weights(name='default'):
    w = json.load(open(os.path.join(MH, 'rigs', name + '_weights.mhw')))['weights']
    return {b: (np.array([i for i, _ in l], np.int64), np.array([x for _, x in l], np.float64)) for b, l in w.items()}


class Mhclo:
    """Tài sản gắn lên người (tóc, lông mày, mắt, răng...). Mỗi đỉnh = tổ hợp 3 đỉnh người + độ lệch đã co giãn."""
    def __init__(self, path):
        self.dir = os.path.dirname(path)
        self.refs, self.w, self.off = [], [], []
        self.scale = {}
        self.delete = []
        self.material = None
        self.obj_file = None
        self.z_depth = 50
        mode = None
        for line in open(path, encoding='utf-8', errors='replace'):
            s = line.strip()
            if not s or s.startswith('#'): continue
            p = s.split()
            if mode == 'verts' and re.match(r'^-?\d', p[0]):
                if len(p) == 1:
                    self.refs.append([int(p[0])] * 3); self.w.append([1, 0, 0]); self.off.append([0, 0, 0])
                else:
                    self.refs.append([int(x) for x in p[0:3]]); self.w.append([float(x) for x in p[3:6]]); self.off.append([float(x) for x in p[6:9]])
                continue
            if mode == 'delete' and re.match(r'^\d', p[0]):
                # dạng "a-b", "a - b" hoặc số lẻ
                toks = re.findall(r'\d+\s*-\s*\d+|\d+', s)
                for t in toks:
                    if '-' in t: a, b = t.split('-'); self.delete.extend(range(int(a), int(b) + 1))
                    else: self.delete.append(int(t))
                continue
            k = p[0]
            if re.match(r'^-?\d', k): continue
            if k == 'verts': mode = 'verts'
            elif k == 'delete_verts': mode = 'delete'
            elif k in ('x_scale', 'y_scale', 'z_scale'): self.scale[k[0]] = (int(p[1]), int(p[2]), float(p[3]))
            elif k == 'material': self.material = os.path.join(self.dir, p[1])
            elif k == 'obj_file': self.obj_file = os.path.join(self.dir, p[1])
            elif k == 'z_depth': self.z_depth = int(p[1])
        self.refs = np.array(self.refs, np.int64); self.w = np.array(self.w); self.off = np.array(self.off)

    def fit(self, coords):
        s = []
        for ax, i in (('x', 0), ('y', 1), ('z', 2)):
            if ax in self.scale:
                a, b, den = self.scale[ax]; s.append(abs(coords[a, i] - coords[b, i]) / den)
            else: s.append(1.0)
        c = (coords[self.refs[:, 0]] * self.w[:, 0, None] + coords[self.refs[:, 1]] * self.w[:, 1, None] +
             coords[self.refs[:, 2]] * self.w[:, 2, None])
        return c + self.off * np.array(s)

    def map_weights(self, weights):
        """Trọng số xương cho đỉnh tài sản, nội suy từ 3 đỉnh tham chiếu trên người."""
        out = {}
        n = len(self.refs)
        for b, (idx, wt) in weights.items():
            dense = {}
            for i, x in zip(idx, wt): dense[i] = x
            acc = np.zeros(n)
            hit = False
            for k in range(3):
                col = np.array([dense.get(r, 0.0) for r in self.refs[:, k]])
                if col.any(): hit = True
                acc += col * self.w[:, k]
            if hit and acc.max() > 1e-4: out[b] = acc
        return out


def read_mhmat(path):
    m = {}
    for line in open(path, encoding='utf-8', errors='replace'):
        s = line.strip()
        if not s or s[0] == '#': continue
        p = s.split(None, 1)
        if len(p) == 2: m[p[0]] = p[1]
    return m
