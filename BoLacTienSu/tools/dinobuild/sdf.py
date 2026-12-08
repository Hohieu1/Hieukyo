"""Hình khối hữu cơ bằng trường khoảng cách (SDF) + lưới hoá surface nets.

Cơ thể được mô tả bằng các "ống" elip có bán kính thay đổi dọc theo đường trục và các khối elip,
hoà vào nhau bằng phép hợp mềm (smooth union) nên ra một bề mặt liền một khối, không có mối ghép.
Mỗi phần mang theo trọng số xương dọc trục để tự tính skinning cho lưới."""
import numpy as np

# ------------------------------------------------------------------ phép hợp mềm
def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def _ell_dist(q, r):
    """Khoảng cách gần đúng tới elip/elipxoit (Inigo Quilez): q toạ độ cục bộ (..., n), r bán kính (..., n)."""
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


class Prim:
    op = 'add'      # add | sub | hard (hợp cứng, không hoà)
    k = 0.0
    weight_sigma = None

    def bbox(self): raise NotImplementedError
    def dist(self, P): raise NotImplementedError
    def weights(self, P): return {self.bone: np.ones(len(P))}


class Tube(Prim):
    """Ống elip dọc theo đường gấp khúc pts; rx: bán kính ngang (trục x), rz: bán kính theo hướng 'lên' của mặt cắt.
    bones: tên xương tại từng điểm (trọng số nội suy dọc trục). up: hướng tham chiếu cho mặt cắt."""
    def __init__(self, name, pts, rx, rz, bones, k=0.0, op='add', side=(1, 0, 0), end_round=1.0):
        self.name = name
        self.pts = np.asarray(pts, np.float64)
        self.rx = np.asarray(rx, np.float64); self.rz = np.asarray(rz, np.float64)
        self.bones = bones if isinstance(bones, (list, tuple)) else [bones] * len(self.pts)
        self.k = k; self.op = op; self.side = np.asarray(side, np.float64); self.end_round = end_round
        n = len(self.pts)
        assert len(self.rx) == n and len(self.rz) == n and len(self.bones) == n, name

    def bbox(self):
        r = np.maximum(self.rx, self.rz).max() + self.k + 0.02
        return self.pts.min(0) - r, self.pts.max(0) + r

    def _seg(self, P):
        """Trả về (khoảng cách, chỉ số đoạn, t) gần nhất cho mỗi điểm."""
        best = np.full(len(P), np.inf); bi = np.zeros(len(P), int); bt = np.zeros(len(P))
        n = len(self.pts)
        for i in range(n - 1):
            a, b = self.pts[i], self.pts[i + 1]
            ab = b - a; L = np.linalg.norm(ab); T = ab / L
            S = self.side - T * np.dot(self.side, T)
            if np.linalg.norm(S) < 1e-6: S = np.array([0, 1.0, 0]) - T * T[1]
            S /= np.linalg.norm(S); U = np.cross(T, S)
            ap = P - a
            tt = ap @ T / L
            t = np.clip(tt, 0, 1)
            rx = self.rx[i] + (self.rx[i + 1] - self.rx[i]) * t
            rz = self.rz[i] + (self.rz[i + 1] - self.rz[i]) * t
            u = ap @ S; v = ap @ U
            w = (tt - t) * L                      # vượt đầu/cuối đoạn
            # mỗi đoạn bo tròn hai đầu theo bán kính mặt cắt; các đoạn kề nhau chồng lên nhau nên nối liền
            ra = np.minimum(rx, rz)
            if i == 0: ra = np.where(tt < 0, ra * self.end_round, ra)
            if i == n - 2: ra = np.where(tt > 1, ra * self.end_round, ra)
            q = np.stack([u, v, w], -1)
            r = np.stack([rx, rz, ra], -1)
            d = _ell_dist(q, r)
            m = d < best
            best = np.where(m, d, best); bi = np.where(m, i, bi); bt = np.where(m, t, bt)
        return best, bi, bt

    def dist(self, P):
        return self._seg(P)[0]

    def weights(self, P):
        if getattr(self, 'chain', None):
            return chain_weights(P, self.chain, self.chain_sigma)
        _, i, t = self._seg(P)
        out = {}
        for j, b in enumerate(self.bones):
            w = np.where(i == j, 1 - t, 0) + np.where(i == j - 1, t, 0)
            out[b] = out.get(b, 0) + w
        return out


class Ell(Prim):
    """Khối elip xoay tuỳ ý (R: ma trận 3x3, cột là trục cục bộ)."""
    def __init__(self, name, c, r, bone, k=0.0, op='add', R=None):
        self.name = name; self.c = np.asarray(c, np.float64); self.r = np.asarray(r, np.float64)
        self.bone = bone; self.k = k; self.op = op
        self.R = np.eye(3) if R is None else np.asarray(R, np.float64)

    def bbox(self):
        r = self.r.max() + self.k + 0.02
        return self.c - r, self.c + r

    def dist(self, P):
        q = (P - self.c) @ self.R
        return _ell_dist(q, self.r)


def rot(yaw=0.0, pitch=0.0, roll=0.0):
    """Ma trận quay (độ): roll quanh y, pitch quanh x, yaw quanh z."""
    a, b, c = np.radians([yaw, pitch, roll])
    Rz = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
    Rx = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]])
    Ry = np.array([[np.cos(c), 0, np.sin(c)], [0, 1, 0], [-np.sin(c), 0, np.cos(c)]])
    return Rz @ Rx @ Ry


def mirror(p):
    """Bản đối xứng trái/phải của một phần (x → -x, đổi .L/.R)."""
    import copy
    q = copy.deepcopy(p)
    sw = lambda b: b.replace('.L', '.#').replace('.R', '.L').replace('.#', '.R')
    q.name = sw(p.name)
    if isinstance(q, Tube):
        q.pts = q.pts * [-1, 1, 1]; q.bones = [sw(b) for b in q.bones]
        q.side = q.side * [-1, 1, 1] * -1      # giữ hướng mặt cắt nhất quán
    else:
        q.c = q.c * [-1, 1, 1]; q.bone = sw(q.bone)
        M = np.diag([-1.0, 1, 1]); q.R = M @ q.R @ M
    return q


# ------------------------------------------------------------------ trường và lưới
class Field:
    def __init__(self, prims, h=0.006, pad=0.03):
        self.prims = prims; self.h = h
        lo = np.min([p.bbox()[0] for p in prims if p.op != 'sub'], 0) - pad
        hi = np.max([p.bbox()[1] for p in prims if p.op != 'sub'], 0) + pad
        self.lo = lo
        self.n = np.ceil((hi - lo) / h).astype(int) + 1

    def evaluate(self, log=print):
        nx, ny, nz = self.n; h = self.h
        F = np.full((nx, ny, nz), 1e3, np.float32)
        for p in self.prims:
            a, b = p.bbox()
            i0 = np.clip(np.floor((a - self.lo) / h).astype(int), 0, self.n - 1)
            i1 = np.clip(np.ceil((b - self.lo) / h).astype(int) + 1, 1, self.n)
            sl = tuple(slice(i0[d], i1[d]) for d in range(3))
            gx, gy, gz = [self.lo[d] + h * np.arange(i0[d], i1[d]) for d in range(3)]
            G = np.stack(np.meshgrid(gx, gy, gz, indexing='ij'), -1)
            sh = G.shape[:3]
            d = p.dist(G.reshape(-1, 3)).reshape(sh).astype(np.float32)
            cur = F[sl]
            if p.op == 'add': F[sl] = smin(cur, d, p.k)
            elif p.op == 'hard': F[sl] = np.minimum(cur, d)
            elif p.op == 'sub': F[sl] = smax(cur, -d, p.k)
            log(f'  {p.name:14s} {sh}')
        self.F = F
        return F

    def mesh(self):
        """Naive surface nets: một đỉnh mỗi ô cắt mặt, một tứ giác mỗi cạnh lưới cắt mặt."""
        F = self.F; nx, ny, nz = F.shape
        inside = F < 0
        S = np.zeros((nx - 1, ny - 1, nz - 1, 3)); C = np.zeros((nx - 1, ny - 1, nz - 1))
        # điểm cắt trên các cạnh theo 3 trục, cộng dồn vào 4 ô kề cạnh
        for ax in range(3):
            a = [slice(None)] * 3; b = [slice(None)] * 3
            a[ax] = slice(0, -1); b[ax] = slice(1, None)
            fa, fb = F[tuple(a)], F[tuple(b)]
            cross = (fa < 0) != (fb < 0)
            t = np.where(cross, fa / np.where(cross, fa - fb, 1), 0)
            idx = np.argwhere(cross)
            tv = t[cross]
            pos = idx.astype(np.float64); pos[:, ax] += tv
            # mỗi cạnh theo trục ax thuộc 4 ô: dịch -1/0 theo hai trục còn lại
            o1, o2 = [d for d in range(3) if d != ax]
            for d1 in (0, -1):
                for d2 in (0, -1):
                    c = idx.copy(); c[:, o1] += d1; c[:, o2] += d2
                    ok = (c >= 0).all(1) & (c[:, 0] < nx - 1) & (c[:, 1] < ny - 1) & (c[:, 2] < nz - 1)
                    cc = c[ok]
                    np.add.at(S, (cc[:, 0], cc[:, 1], cc[:, 2]), pos[ok])
                    np.add.at(C, (cc[:, 0], cc[:, 1], cc[:, 2]), 1)
        active = C > 0
        vid = -np.ones(C.shape, int)
        vid[active] = np.arange(active.sum())
        verts = S[active] / C[active][:, None] * self.h + self.lo
        quads = []
        for ax in range(3):
            a = [slice(None)] * 3; b = [slice(None)] * 3
            a[ax] = slice(0, -1); b[ax] = slice(1, None)
            ia, ib = inside[tuple(a)], inside[tuple(b)]
            cross = ia != ib
            idx = np.argwhere(cross)
            flip = ia[cross]
            o1, o2 = [d for d in range(3) if d != ax]
            ok = (idx[:, o1] >= 1) & (idx[:, o2] >= 1) & (idx[:, o1] < F.shape[o1] - 1) & (idx[:, o2] < F.shape[o2] - 1)
            idx = idx[ok]; flip = flip[ok]
            def cell(d1, d2):
                c = idx.copy(); c[:, o1] += d1; c[:, o2] += d2
                return vid[c[:, 0], c[:, 1], c[:, 2]]
            q = np.stack([cell(-1, -1), cell(0, -1), cell(0, 0), cell(-1, 0)], 1)
            # hướng pháp tuyến ra ngoài; trục y đảo chiều quay so với x, z
            f = flip if ax != 1 else ~flip
            q[f] = q[f][:, ::-1]
            quads.append(q)
        quads = np.concatenate(quads)
        quads = quads[(quads >= 0).all(1)][:, ::-1].copy()
        return verts, quads


def skin_weights(prims, P, sigma=0.012, keep=4):
    """Trọng số xương cho các đỉnh P: mỗi phần góp trọng số theo độ gần mặt của nó (mềm), giữ `keep` xương lớn nhất."""
    adds = [p for p in prims if p.op != 'sub']
    D = np.stack([p.dist(P) for p in adds], 1)
    dmin = D.min(1, keepdims=True)
    sig = np.array([p.weight_sigma or sigma for p in adds])
    A = np.exp(-(D - dmin) / sig)
    A /= A.sum(1, keepdims=True)
    W = {}
    for j, p in enumerate(adds):
        for b, w in p.weights(P).items():
            W[b] = W.get(b, 0) + A[:, j] * w
    names = list(W)
    M = np.stack([W[n] for n in names], 1)
    if keep and M.shape[1] > keep:
        thr = -np.sort(-M, 1)[:, keep - 1:keep]
        M = np.where(M >= thr, M, 0)
    M /= np.maximum(M.sum(1, keepdims=True), 1e-9)
    return names, M


def chain_weights(P, segs, sigma=0.05):
    """Trọng số theo khoảng cách tới các đoạn xương [(tên, đầu, đuôi)], hoà mềm (dùng cho thân, cổ, đuôi)."""
    D = []
    for _, a, b in segs:
        a = np.asarray(a, float); b = np.asarray(b, float); ab = b - a
        t = np.clip((P - a) @ ab / (ab @ ab), 0, 1)
        D.append(np.linalg.norm(P - (a + t[:, None] * ab), axis=1))
    D = np.stack(D, 1)
    A = np.exp(-(D - D.min(1, keepdims=True)) / sigma)
    A /= A.sum(1, keepdims=True)
    return {n: A[:, j] for j, (n, _, _) in enumerate(segs)}
