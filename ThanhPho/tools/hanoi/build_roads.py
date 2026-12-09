"""Mạng lưới giao thông cho AI xe cộ và người đi bộ, dựng từ cùng dữ liệu OpenStreetMap (ô vector z14) với build_map.py.

Chạy:  python build_roads.py <thư_mục_ô_z14> <thư_mục_dữ_liệu_hanoi>
       (thư mục dữ liệu phải có sẵn c_<i>_<j>.json do build_map.py tạo: dùng nhà và mặt đường để kiểm tra vỉa hè)

Đầu ra:  g_<i>_<j>.json mỗi ô 1 km, toạ độ mét toàn cục (x đông, z nam), làm tròn 0,1 m:
  nodes  {id: [x, z, bậc]}                       nút giao / điểm cuối (gồm cả nút của ô bên cạnh mà cạnh dùng tới)
  edges  [[id, a, b, hạng, một_chiều, rộng, đèn_a, đèn_b, x0,z0,x1,z1,...]]
         hạng 0 đường lớn … 6 ngõ / đường phục vụ; một_chiều 1 = chỉ đi a→b; đèn_* = [mã đèn, pha] hoặc 0
  lights [[mã, x, z]]                            cụm nút giao có đèn tín hiệu (pha 0 / 1 đổi nhau)
  stops  [[cạnh, s, bên, x, z, tên]]             điểm dừng xe buýt bám vào cạnh (s mét từ a, bên +1 phải / −1 trái theo a→b)
  walks  [[id, cạnh, bên, x0,z0,...]]            đoạn vỉa hè hai bên đường (đã bỏ chỗ vướng nhà / lòng đường khác / nước)
  links  [[w1, đầu1, w2, đầu2, kiểu, cạnh, (x, z)]] nối đầu đoạn vỉa hè: kiểu 0 rẽ góc phố (có thể qua điểm góc x,z), 1 sang đường
  pois   [[loại, x, z, tên]]                      quán cà phê, quán ăn, bánh mì, tạp hoá, chỗ gửi xe… cho hoạt động của người đi bộ
"""
import sys, os, json, math, glob, time
from collections import defaultdict
import mapbox_vector_tile as MVT
from shapely.geometry import shape, box, Polygon, LineString, MultiLineString, Point
from shapely.ops import transform
from shapely import STRtree, union_all, prepare
import shapely

T0 = time.time()
SRC, OUT = sys.argv[1], sys.argv[2]
Z = 14
ORIGIN = (21.0288, 105.8524)
EARTH = 40075016.686
MPU = EARTH * math.cos(math.radians(ORIGIN[0]))
RANK = {'motorway': 0, 'trunk': 0, 'primary': 1, 'secondary': 2, 'tertiary': 3, 'busway': 3, 'minor': 4, 'service': 5, 'track': 6}
ROAD_W = {'motorway': 22, 'trunk': 18, 'primary': 15, 'secondary': 12, 'tertiary': 9, 'minor': 6.5, 'service': 4.5, 'track': 3.5, 'busway': 7}
POI = {('cafe', None): 'cafe', ('restaurant', None): 'food', ('fast_food', None): 'banhmi', ('bakery', None): 'banhmi',
       ('shop', 'convenience'): 'shop', ('shop', 'kiosk'): 'shop', ('grocery', None): 'shop', ('clothing_store', None): 'shop',
       ('pharmacy', None): 'shop', ('parking', None): 'parking', ('ice_cream', None): 'cafe', ('beer', None): 'food', ('bar', None): 'food'}


def merc(lat, lon):
    x = (lon + 180) / 360
    r = math.radians(lat)
    return x, (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2


OX, OY = merc(*ORIGIN)


def tile_to_local(tx, ty, ext):
    def f(px, py, z=None):
        return ((tx + px / ext) / 2 ** Z - OX) * MPU, ((ty + py / ext) / 2 ** Z - OY) * MPU
    return f


# ---------------------------------------------------------------- 1. đọc đường xe chạy, điểm dừng xe buýt, cửa hàng
lines, stops_raw, pois = [], [], []
for fp in sorted(glob.glob(os.path.join(SRC, '*.pbf'))):
    tx, ty = map(int, os.path.basename(fp)[:-4].split('_'))
    d = MVT.decode(open(fp, 'rb').read(), default_options={'y_coord_down': True})
    f = tile_to_local(tx, ty, 4096)
    clip = transform(f, box(0, 0, 4096, 4096))
    for ft in d.get('transportation', {}).get('features', []):
        p = ft['properties']
        c = p.get('class', '')
        if c not in RANK or p.get('brunnel') == 'tunnel': continue
        if p.get('access') in ('no', 'private') and c == 'service': continue
        g = transform(f, shape(ft['geometry'])).intersection(clip)
        if g.is_empty: continue
        ow = int(p.get('oneway', 0) or 0)
        w = ROAD_W[c] * (0.6 if p.get('ramp') else 1)
        for ls in (g.geoms if hasattr(g, 'geoms') else [g]):
            if isinstance(ls, LineString) and ls.length > 0.3:
                lines.append((ls, RANK[c], ow, w))
    for ft in d.get('poi', {}).get('features', []):
        p = ft['properties']
        g = shape(ft['geometry'])
        if g.geom_type != 'Point': continue
        x, z = f(g.x, g.y)
        if not (0 <= g.x < 4096 and 0 <= g.y < 4096): continue
        nm = p.get('name:vi') or p.get('name') or ''
        if p.get('class') == 'bus' and p.get('subclass') == 'bus_stop':
            stops_raw.append((x, z, nm))
            continue
        k = POI.get((p.get('class'), p.get('subclass'))) or POI.get((p.get('class'), None))
        if k: pois.append((k, round(x, 1), round(z, 1), nm))
print('đọc', len(lines), 'đoạn đường,', len(stops_raw), 'điểm dừng,', len(pois), 'cửa hàng', round(time.time() - T0), 's')

# ---------------------------------------------------------------- 2. cắt nút ở mọi chỗ giao, gán lại thuộc tính
Q = 10.0  # làm tròn 0,1 m


def key(x, z): return (round(x * Q), round(z * Q))


src = [l[0] for l in lines]
tree = STRtree(src)
merged = union_all([shapely.set_precision(l, 0.05) for l in src])
segs = list(merged.geoms) if hasattr(merged, 'geoms') else [merged]
print('cắt nút:', len(segs), 'đoạn', round(time.time() - T0), 's')

nodes = {}            # key → id
npos = []
adj = defaultdict(list)
E = []                # [a, b, rank, oneway(+1 a→b), width, pts]


def nid(x, z):
    k = key(x, z)
    if k not in nodes:
        nodes[k] = len(npos)
        npos.append((k[0] / Q, k[1] / Q))
    return nodes[k]


for s in segs:
    cs = list(s.coords)
    if len(cs) < 2: continue
    m = s.interpolate(0.5, normalized=True)
    best = None
    for i in tree.query(m.buffer(0.3)):
        L = src[i]
        dd = L.distance(m)
        if dd > 0.3: continue
        sc = (lines[i][1], dd)
        if best is None or sc < best[0]: best = (sc, i)
    if best is None:
        i = tree.nearest(m)
    else:
        i = best[1]
    L, rk, ow, w = lines[i]
    one = 0
    if ow:
        t = L.project(m)
        p0 = L.interpolate(max(0, t - 0.2)); p1 = L.interpolate(min(L.length, t + 0.2))
        d1 = (p1.x - p0.x, p1.y - p0.y)
        d2 = (cs[-1][0] - cs[0][0], cs[-1][1] - cs[0][1])
        # hướng của đoạn so với hướng vẽ của đường gốc
        sm = s.project(m)
        q0 = s.interpolate(max(0, sm - 0.2)); q1 = s.interpolate(min(s.length, sm + 0.2))
        d2 = (q1.x - q0.x, q1.y - q0.y)
        same = d1[0] * d2[0] + d1[1] * d2[1] >= 0
        one = 1 if same == (ow > 0) else -1
    a, b = nid(*cs[0]), nid(*cs[-1])
    if a == b and len(cs) < 4: continue
    if one < 0:
        cs = cs[::-1]; a, b = b, a; one = 1
    e = len(E)
    E.append([a, b, rk, one, w, cs])
    adj[a].append(e); adj[b].append(e)

# gộp chuỗi nút bậc 2 cùng thuộc tính
dead = set()
for n in range(len(npos)):
    es = [e for e in adj[n] if e not in dead]
    if len(es) != 2 or es[0] == es[1]: continue
    e1, e2 = E[es[0]], E[es[1]]
    if e1[2] != e2[2] or e1[3] != e2[3] or abs(e1[4] - e2[4]) > 0.01: continue
    # đặt e1 kết thúc ở n, e2 bắt đầu ở n
    if e1[1] != n:
        if e1[3]: continue
        e1[0], e1[1] = e1[1], e1[0]; e1[5] = e1[5][::-1]
    if e2[0] != n:
        if e2[3]: continue
        e2[0], e2[1] = e2[1], e2[0]; e2[5] = e2[5][::-1]
    if e1[0] == e2[1]: continue                        # vòng kín
    e1[1] = e2[1]; e1[5] = e1[5] + e2[5][1:]
    dead.add(es[1])
    adj[e2[1]] = [es[0] if x == es[1] else x for x in adj[e2[1]]]
    adj[n] = []
E2, remap = [], {}
for i, e in enumerate(E):
    if i in dead: continue
    ls = LineString(e[5]).simplify(0.4)
    if ls.length < 0.5: continue
    remap[i] = len(E2)
    e[5] = list(ls.coords)
    E2.append(e)
E = E2
adj = defaultdict(list)
for i, e in enumerate(E):
    adj[e[0]].append(i); adj[e[1]].append(i)
print('đồ thị:', len(E), 'cạnh,', len(adj), 'nút', round(time.time() - T0), 's')

# ---------------------------------------------------------------- 3. đèn tín hiệu: cụm nút giao của đường lớn
junc = [n for n in adj if len(adj[n]) >= 3]
par = {n: n for n in junc}


def find(n):
    while par[n] != n:
        par[n] = par[par[n]]; n = par[n]
    return n


jset = set(junc)
for i, e in enumerate(E):
    a, b = e[0], e[1]
    if a in jset and b in jset and LineString(e[5]).length < 28 and e[2] <= 3:
        par[find(a)] = find(b)
clusters = defaultdict(list)
for n in junc: clusters[find(n)].append(n)


def out_angle(e, n):
    cs = E[e][5]
    if E[e][0] == n: p0, p1 = cs[0], cs[min(len(cs) - 1, 1)]
    else: p0, p1 = cs[-1], cs[max(0, len(cs) - 2)]
    ls = LineString(cs if E[e][0] == n else cs[::-1])
    q = ls.interpolate(min(12, ls.length))
    return math.atan2(q.y - p0[1], q.x - p0[0])


lights = []
light_of = {}     # (edge, node) → [light id, phase]
for root, ns in clusters.items():
    S = set(ns)
    ext = []      # cạnh đi ra khỏi cụm
    for n in ns:
        for e in adj[n]:
            o = E[e][1] if E[e][0] == n else E[e][0]
            if o in S and LineString(E[e][5]).length < 28: continue
            ext.append((e, n))
    major = [(e, n) for e, n in ext if E[e][2] <= 3]
    if len(major) < 3 or len(ext) < 3: continue
    angs = [(E[e][2], out_angle(e, n), e, n) for e, n in ext]
    ref = min(angs)[1]
    axis = set()
    for rk, an, e, n in angs:
        dd = abs(((an - ref) + math.pi / 2) % math.pi - math.pi / 2)
        ph = 0 if dd < math.pi / 4 else 1
        axis.add(ph)
        light_of[(e, n)] = ph
    if len(axis) < 2:
        for e, n in ext: light_of.pop((e, n), None)
        continue
    lid = len(lights)
    cx = sum(npos[n][0] for n in ns) / len(ns); cz = sum(npos[n][1] for n in ns) / len(ns)
    lights.append([lid, round(cx, 1), round(cz, 1)])
    for e, n in ext: light_of[(e, n)] = [lid, light_of[(e, n)]]
    # cạnh nối trong cụm không dừng đèn
print('đèn tín hiệu:', len(lights), 'nút giao', round(time.time() - T0), 's')

# ---------------------------------------------------------------- 4. điểm dừng xe buýt bám vào đường lớn gần nhất
eg = [LineString(e[5]) for e in E]
etree = STRtree(eg)
stops = []
for x, z, nm in stops_raw:
    p = Point(x, z)
    best = None
    for i in etree.query(p.buffer(30)):
        if E[i][2] > 4: continue
        dd = eg[i].distance(p)
        if dd < 30 and (best is None or (E[i][2] > 3, dd) < best[0]): best = ((E[i][2] > 3, dd), i)
    if best is None: continue
    i = best[1]
    L = eg[i]
    s = L.project(p)
    if s < 12 or s > L.length - 12: s = min(max(s, 12), L.length - 12)
    if L.length < 30: continue
    q0 = L.interpolate(max(0, s - 1)); q1 = L.interpolate(min(L.length, s + 1))
    dx, dz = q1.x - q0.x, q1.y - q0.y
    side = 1 if (-dz) * (x - q0.x) + dx * (z - q0.y) > 0 else -1
    if E[i][3] and side < 0: side = 1        # đường một chiều: xe chạy bên phải
    q = L.interpolate(s)
    stops.append([i, round(s, 1), side, round(q.x, 1), round(q.y, 1), nm])
print('điểm dừng xe buýt bám đường:', len(stops))

# ---------------------------------------------------------------- 5. vỉa hè: hai bên mỗi cạnh, bỏ chỗ vướng
# mỗi ô 1 km vẽ một ảnh mặt nạ 0,5 m/điểm: nhà (nới 0,4 m), lòng đường, mặt nước → điểm nào trúng mặt nạ là vướng
CH = 1000.0
RES = 0.5
NPX = int(CH / RES)
from PIL import Image, ImageDraw
import numpy as np
masks = {}


def mask(i, j):
    k = (i, j)
    if k in masks: return masks[k]
    if len(masks) > 24: masks.pop(next(iter(masks)))
    fp = os.path.join(OUT, f'c_{i}_{j}.json')
    if not os.path.exists(fp):
        masks[k] = None; return None
    d = json.load(open(fp))
    im = Image.new('L', (NPX, NPX), 0)
    dr = ImageDraw.Draw(im)
    px = lambda c: [(c[k] / 10 / RES, c[k + 1] / 10 / RES) for k in range(0, len(c), 2)]
    for key_ in ('r', 'w', 'k'):
        for poly in d.get(key_, []):
            if len(poly[0]) >= 6: dr.polygon(px(poly[0]), fill=1)
            for h in poly[1:]:
                if len(h) >= 6: dr.polygon(px(h), fill=0)
    for b in d['b']:
        c = px(b[2:])
        if len(c) >= 3: dr.polygon(c, fill=1, outline=1, width=2)
    m = np.asarray(im, dtype=bool)
    masks[k] = m
    return m


def blocked(x, z):
    i, j = math.floor(x / CH), math.floor(z / CH)
    m = mask(i, j)
    if m is None: return True
    u = int((x - i * CH) / RES); v = int((z - j * CH) / RES)
    if u < 0 or v < 0 or u >= NPX or v >= NPX: return True
    return bool(m[v, u])


def seg_ok(x0, z0, x1, z1):
    n = max(2, int(math.hypot(x1 - x0, z1 - z0) / 0.4) + 1)
    return not any(blocked(x0 + (x1 - x0) * t / (n - 1), z0 + (z1 - z0) * t / (n - 1)) for t in range(n))


walks = []         # [id, edge, side, pts]
STEP = 3.0
order = sorted(range(len(E)), key=lambda ei: (math.floor(E[ei][5][0][0] / CH), math.floor(E[ei][5][0][1] / CH)))
for ei in order:
    e = E[ei]
    if e[2] > 5: continue
    L = eg[ei]
    if L.length < 8: continue
    off = e[4] / 2 + 1.5
    for side in (1, -1):
        # bên phải theo hướng a→b (x đông, z nam): offset_curve dương là bên trái trong hệ x-y → bên phải ở đây
        oc = L.offset_curve(off * side, quad_segs=2, join_style='mitre', mitre_limit=2.0)
        if oc.is_empty: continue
        for part in (oc.geoms if hasattr(oc, 'geoms') else [oc]):
            n = max(2, int(part.length / STEP) + 1)
            pts = [part.interpolate(k / (n - 1), normalized=True) for k in range(n)]
            run = []

            def flush():
                if len(run) >= 3:
                    walks.append([len(walks), ei, side, [c for p in run for c in (round(p.x, 1), round(p.y, 1))]])
            for p in pts:
                ok = not blocked(p.x, p.y)
                if ok and (not run or seg_ok(run[-1].x, run[-1].y, p.x, p.y)):
                    run.append(p)
                else:
                    flush(); run = [p] if ok else []
            flush()
print('đoạn vỉa hè:', len(walks), round(time.time() - T0), 's')

# nối đầu đoạn: rẽ góc phố (không qua lòng đường), sang đường (qua đúng một cạnh, ở đầu cạnh gần nút giao)
ends = []          # (x, z, walk id, 0 đầu / 1 cuối)
for w in walks:
    p = w[3]
    ends.append((p[0], p[1], w[0], 0)); ends.append((p[-2], p[-1], w[0], 1))
etree2 = STRtree([Point(x, z) for x, z, _, _ in ends])
links = []
seen = set()


def tangent_out(w, en):
    p = w[3]
    if en == 0: dx, dz = p[0] - p[2], p[1] - p[3]
    else: dx, dz = p[-2] - p[-4], p[-1] - p[-3]
    l = math.hypot(dx, dz) or 1
    return dx / l, dz / l


for k, (x, z, wi, en) in enumerate(ends):
    w = walks[wi]
    for k2 in etree2.query(Point(x, z).buffer(26)):
        if k2 == k: continue
        x2, z2, wj, en2 = ends[k2]
        if wj == wi: continue
        pair = (min(k, k2), max(k, k2))
        if pair in seen: continue
        dd = math.hypot(x2 - x, z2 - z)
        w2 = walks[wj]
        if w2[1] == w[1] and w2[2] != w[2]:
            # hai bên của cùng một cạnh, cùng phía đầu cạnh → vạch sang đường
            Lx = eg[w[1]]
            s1, s2 = Lx.project(Point(x, z)), Lx.project(Point(x2, z2))
            if abs(s1 - s2) > 4 or min(s1, Lx.length - s1) > 30 or dd > E[w[1]][4] + 6: continue
            seen.add(pair); links.append([wi, en, wj, en2, 1, w[1]])
        elif dd < 14 and seg_ok(x, z, x2, z2):
            seen.add(pair); links.append([wi, en, wj, en2, 0, -1])
        elif dd < 32:
            # rẽ góc phố: đi qua điểm góc (giao của hai hướng kéo dài của vỉa hè)
            ax, az = tangent_out(w, en); bx, bz = tangent_out(w2, en2)
            den = ax * bz - az * bx
            if abs(den) < 0.2: continue
            t = ((x2 - x) * bz - (z2 - z) * bx) / den
            u = ((x2 - x) * az - (z2 - z) * ax) / den
            if not (0 < t < 22 and 0 < u < 22): continue
            cx, cz = x + ax * t, z + az * t
            if seg_ok(x, z, cx, cz) and seg_ok(cx, cz, x2, z2):
                seen.add(pair); links.append([wi, en, wj, en2, 0, -1, round(cx, 1), round(cz, 1)])
print('nối vỉa hè:', len(links), round(time.time() - T0), 's')

# ---------------------------------------------------------------- 6. ghi theo ô 1 km (cạnh thuộc ô chứa điểm giữa)
per = defaultdict(lambda: {'nodes': {}, 'edges': [], 'lights': [], 'stops': [], 'walks': [], 'links': [], 'pois': []})


def cell(x, z): return (math.floor(x / CH), math.floor(z / CH))


for ei, e in enumerate(E):
    L = eg[ei]
    m = L.interpolate(0.5, normalized=True)
    c = per[cell(m.x, m.y)]
    for n in (e[0], e[1]):
        c['nodes'][n] = [round(npos[n][0], 1), round(npos[n][1], 1), len(adj[n])]
    la = light_of.get((ei, e[0]), 0); lb = light_of.get((ei, e[1]), 0)
    c['edges'].append([ei, e[0], e[1], e[2], e[3], round(e[4], 1), la, lb] + [round(v, 1) for p in e[5] for v in p])
for l in lights: per[cell(l[1], l[2])]['lights'].append(l)
for s in stops: per[cell(s[3], s[4])]['stops'].append(s)
wcell = {}
for w in walks:
    c = cell(w[3][0], w[3][1]); wcell[w[0]] = c
    per[c]['walks'].append([w[0], w[1], w[2]] + w[3])
for l in links: per[wcell[l[0]]]['links'].append(l)
for p in pois: per[cell(p[1], p[2])]['pois'].append(list(p))
total = 0
for (i, j), c in per.items():
    s = json.dumps(c, default=int, ensure_ascii=False, separators=(',', ':'))
    total += len(s)
    open(os.path.join(OUT, f'g_{i}_{j}.json'), 'w').write(s)
print('ghi', len(per), 'ô,', round(total / 1e6, 1), 'MB,', round(time.time() - T0), 's')
