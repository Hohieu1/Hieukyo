"""Chuyển dữ liệu OpenStreetMap (ô vector OpenMapTiles mức 14, nguồn tiles.openfreemap.org) của nội thành Hà Nội
thành bản đồ game chia ô 1 km.

Chạy:  python build_map.py <thư_mục_ô_z14> <thư_mục_ra>
       (ô z14 tải từ https://tiles.openfreemap.org/planet/<phiên bản>/14/{x}/{y}.pbf)

Đầu ra:
  index.json          khung bản đồ, danh sách ô, tên khu vực (phường / khu phố), điểm xuất phát
  c_<i>_<j>.json      một ô 1 km × 1 km, toạ độ là đề-xi-mét tính từ góc tây bắc của ô:
                       b  toà nhà      [cao, đáy, x0,z0,x1,z1,...]               (vòng ngoài, ngược kim đồng hồ)
                       r  mặt đường    [[vòng ngoài], [lỗ]...]                     (hợp các đường xe chạy, đã nới bề rộng theo loại)
                       p  lối đi bộ    [[vòng], ...]
                       k  mặt cầu      [[vòng], ...]
                       w  mặt nước     [[vòng ngoài], [lỗ]...]  (trừ phần có cầu đi qua)
                       g  cây cỏ       [loại, [vòng], ...]       loại: 0 cỏ / công viên, 1 rừng cây
                       t  đường ray    [x0,z0,x1,z1,...]
                       n  tên đường    [chỉ số tên, x0,z0,...]   + names: danh sách tên
                       tr cây ven đường [x,z,...]
  map.png             ảnh bản đồ tổng (minimap / bản đồ lớn), 1 điểm ảnh = MAP_RES mét

Dữ liệu bản đồ © những người đóng góp OpenStreetMap, giấy phép ODbL (ghi nguồn trong game).
"""
import sys, os, json, math, glob
import mapbox_vector_tile as MVT
from shapely.geometry import shape, box, Polygon, MultiPolygon, LineString, MultiLineString, Point
from shapely.ops import unary_union, transform
from shapely import affinity, clip_by_rect, STRtree
from shapely.prepared import prep
import time
T0 = time.time()
from PIL import Image, ImageDraw

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

Z = 14
ORIGIN = (21.0288, 105.8524)          # tâm Hồ Gươm
CHUNK = 1000.0
MAP_RES = 4.0                         # mét / điểm ảnh của ảnh bản đồ tổng
EARTH = 40075016.686
LAT0 = math.radians(ORIGIN[0])
MPU = EARTH * math.cos(LAT0)          # mét trên một đơn vị Mercator chuẩn hoá (quanh vĩ độ Hà Nội)


def merc(lat, lon):
    x = (lon + 180) / 360
    r = math.radians(lat)
    y = (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2
    return x, y


OX, OY = merc(*ORIGIN)

# bề rộng mặt đường (m) theo loại đường OpenMapTiles
ROAD_W = {'motorway': 22, 'trunk': 18, 'primary': 15, 'secondary': 12, 'tertiary': 9, 'minor': 6.5, 'service': 4.5,
          'track': 3.5, 'raceway': 8, 'busway': 7, 'bus_guideway': 7}
PATH_W = {'path': 2.4, 'pedestrian': 6}
GREEN = {'grass': 0, 'park': 0, 'garden': 0, 'pitch': 0, 'playground': 0, 'recreation_ground': 0, 'village_green': 0, 'cemetery': 0,
         'wood': 1, 'forest': 1, 'scrub': 1}


def tile_to_local(tx, ty, ext):
    """hàm đổi toạ độ điểm ảnh trong ô vector sang mét cục bộ (x đông, z nam)."""
    def f(px, py, z=None):
        X = (tx + px / ext) / 2 ** Z
        Y = (ty + py / ext) / 2 ** Z
        return (X - OX) * MPU, (Y - OY) * MPU
    return f


# ---------------------------------------------------------------- đọc mọi ô
build, roads, paths, bridges, water, green, rails, names, places = [], [], [], [], [], [], [], [], []
files = sorted(glob.glob(os.path.join(SRC, '*.pbf')))
for fp in files:
    tx, ty = map(int, os.path.basename(fp)[:-4].split('_'))
    d = MVT.decode(open(fp, 'rb').read(), default_options={'y_coord_down': True})
    ext = 4096
    f = tile_to_local(tx, ty, ext)
    clip = transform(f, box(0, 0, ext, ext))          # mỗi đối tượng chỉ lấy phần trong ô của nó (bỏ vùng đệm trùng)

    def geoms(layer):
        for ft in d.get(layer, {}).get('features', []):
            g = shape(ft['geometry'])
            if g.is_empty: continue
            g = transform(f, g)
            if not g.is_valid: g = g.buffer(0)
            g = g.intersection(clip)
            if g.is_empty: continue
            yield g, ft['properties']

    for g, p in geoms('building'):
        h = float(p.get('render_height', 6) or 6); mh = float(p.get('render_min_height', 0) or 0)
        if p.get('hide_3d'): continue
        for poly in (g.geoms if hasattr(g, 'geoms') else [g]):
            if isinstance(poly, Polygon) and poly.area > 4: build.append((poly, max(3.0, h), mh))
    for g, p in geoms('transportation'):
        c, br = p.get('class', ''), p.get('brunnel')
        if br == 'tunnel' or c.endswith('_construction'): continue
        if c in ('rail', 'transit'):
            rails.append(g); continue
        if c in ROAD_W:
            w = ROAD_W[c] * (0.6 if p.get('ramp') else 1)
            (bridges if br == 'bridge' else roads).append(g.buffer(w / 2, cap_style='flat' if br == 'bridge' else 'round', quad_segs=3))
            if br == 'bridge': roads.append(g.buffer(w / 2, quad_segs=3))
        elif c in PATH_W or c == 'bridge':
            w = PATH_W.get(p.get('subclass', c), PATH_W.get(c, 3))
            paths.append(g.buffer(w / 2, quad_segs=2))
            if br == 'bridge': bridges.append(g.buffer(w / 2, cap_style='flat', quad_segs=2))
    for g, p in geoms('transportation_name'):
        n = p.get('name:vi') or p.get('name')
        if n and isinstance(g, (LineString, MultiLineString)): names.append((n, g))
    for g, p in geoms('water'):
        if p.get('class') == 'swimming_pool': continue
        water.append(g)
    for layer in ('landcover', 'landuse', 'park'):
        for g, p in geoms(layer):
            k = GREEN.get(p.get('subclass')) if layer == 'landcover' else None
            if k is None: k = GREEN.get(p.get('class'))
            if layer == 'park': k = 0
            if k is None or g.geom_type not in ('Polygon', 'MultiPolygon'): continue
            green.append((g, k))
    for ft in d.get('place', {}).get('features', []):
        p = ft['properties']
        if p.get('class') in ('suburb', 'quarter', 'neighbourhood', 'city_block', 'village', 'hamlet', 'town') and (p.get('name:vi') or p.get('name')):
            x, y = ft['geometry']['coordinates']
            if 0 <= x <= ext and 0 <= y <= ext:
                lx, lz = f(x, y)
                places.append([p.get('name:vi') or p.get('name'), p['class'], round(lx), round(lz), p.get('rank', 10)])
    print('đã đọc', os.path.basename(fp), len(build), len(roads))

print('hợp nhất…')
ROADS = unary_union(roads).simplify(0.3)
PATHS = unary_union(paths).difference(ROADS).simplify(0.3)
BRIDGES = unary_union(bridges).buffer(1.0).simplify(0.3)
WATER = unary_union(water).simplify(0.5)
WATER_WALK = WATER.difference(BRIDGES)

xs = [p.bounds[0] for p, _, _ in build] + [p.bounds[2] for p, _, _ in build]
zs = [p.bounds[1] for p, _, _ in build] + [p.bounds[3] for p, _, _ in build]
allb = unary_union([ROADS, WATER]).bounds
minx, minz, maxx, maxz = min(min(xs), allb[0]), min(min(zs), allb[1]), max(max(xs), allb[2]), max(max(zs), allb[3])
I0, J0 = math.floor(minx / CHUNK), math.floor(minz / CHUNK)
I1, J1 = math.floor(maxx / CHUNK), math.floor(maxz / CHUNK)
print('khung', minx, minz, maxx, maxz, 'ô', I0, J0, I1, J1)


def ring(coords, ox, oz, ccw=True):
    pts = list(coords)[:-1]
    # chiều vòng: diện tích có dấu
    a = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
    if (a > 0) != ccw: pts.reverse()
    out = []
    for x, z in pts: out += [round((x - ox) * 10), round((z - oz) * 10)]
    return out


def polys(g):
    if g.is_empty: return []
    if isinstance(g, Polygon): return [g]
    return [q for p in getattr(g, 'geoms', []) for q in polys(p)]


def poly_out(p, ox, oz):
    return [ring(p.exterior.coords, ox, oz, True)] + [ring(h.coords, ox, oz, False) for h in p.interiors if Polygon(h).area > 2]


# chỉ mục không gian thô cho toà nhà theo ô
from collections import defaultdict
bucket = defaultdict(list)
for poly, h, mh in build:
    c = poly.representative_point()
    bucket[(math.floor(c.x / CHUNK), math.floor(c.y / CHUNK))].append((poly, h, mh))
green_u = defaultdict(list)
for g, k in green: green_u[k].append(g)
GREEN_U = {k: unary_union(v).difference(ROADS).simplify(0.5) for k, v in green_u.items()}
RAILS = unary_union(rails)
name_tree = STRtree([g for _, g in names])
print('hợp nhất xong', round(time.time() - T0), 's')

chunks = []
for i in range(I0, I1 + 1):
    for j in range(J0, J1 + 1):
        ox, oz = i * CHUNK, j * CHUNK
        B = box(ox, oz, ox + CHUNK, oz + CHUNK)
        out = {'b': [], 'r': [], 'p': [], 'k': [], 'w': [], 'g': [], 't': [], 'n': [], 'names': [], 'tr': []}
        for poly, h, mh in bucket.get((i, j), []):
            sp = poly.simplify(0.25)
            if sp.is_empty or not isinstance(sp, Polygon): continue
            out['b'].append([round(h, 1), round(mh, 1)] + ring(sp.exterior.coords, ox, oz, True))
        clipped = {key: clip_by_rect(G, ox, oz, ox + CHUNK, oz + CHUNK) for key, G in (('r', ROADS), ('p', PATHS), ('k', BRIDGES), ('w', WATER_WALK), ('ww', WATER))}
        for key in ('r', 'p', 'k', 'w'):
            G = clipped[key]
            if not G.is_valid: G = G.buffer(0)
            for p in polys(G):
                if p.area > 1: out[key].append(poly_out(p, ox, oz))
        for k, G in GREEN_U.items():
            Gc = clip_by_rect(G, ox, oz, ox + CHUNK, oz + CHUNK)
            if not Gc.is_valid: Gc = Gc.buffer(0)
            for p in polys(Gc):
                if p.area > 6: out['g'].append([k] + poly_out(p, ox, oz))
        rl = RAILS.intersection(B)
        for ln in (getattr(rl, 'geoms', [rl]) if not rl.is_empty else []):
            if isinstance(ln, LineString) and ln.length > 1:
                out['t'].append([v for x, z in ln.coords for v in (round((x - ox) * 10), round((z - oz) * 10))])
        nm = {}
        for k in name_tree.query(B):
            n, g = names[k]
            gi = g.intersection(B)
            for ln in (getattr(gi, 'geoms', [gi]) if not gi.is_empty else []):
                if not isinstance(ln, LineString) or ln.length < 5: continue
                if n not in nm: nm[n] = len(out['names']); out['names'].append(n)
                ln = ln.simplify(1.0)
                out['n'].append([nm[n]] + [v for x, z in ln.coords for v in (round((x - ox) * 10), round((z - oz) * 10))])
        # cây ven đường: mép đường lớn, cách nhau ~14 m, không đè nhà / nước / lòng đường
        rc = clipped['r'] if clipped['r'].is_valid else clipped['r'].buffer(0)
        blk = prep(unary_union([p for p, _, _ in bucket.get((i, j), [])] + [clipped['ww'], rc]).buffer(1.2, quad_segs=2))
        rp = [p for p in polys(rc)]
        edge = MultiPolygon(rp).boundary if rp else None
        trees = []
        for ln in (getattr(edge, 'geoms', [edge]) if edge is not None and not edge.is_empty else []):
            L = ln.length; s = 7.0
            while s < L:
                a = ln.interpolate(s); b2 = ln.interpolate(min(L, s + 0.5))
                dx, dz = b2.x - a.x, b2.y - a.y; l = math.hypot(dx, dz) or 1
                for sg in (1, -1):
                    q = Point(a.x - dz / l * 2.2 * sg, a.y + dx / l * 2.2 * sg)
                    if not blk.contains(q):
                        trees += [round((q.x - ox) * 10), round((q.y - oz) * 10)]; break
                s += 14
        out['tr'] = trees
        if not any(out[k] for k in ('b', 'r', 'w', 'g')): continue
        name = f'c_{i}_{j}.json'
        json.dump(out, open(os.path.join(OUT, name), 'w'), separators=(',', ':'), ensure_ascii=False)
        chunks.append([i, j, len(out['b'])])
        print(round(time.time() - T0), 's ô', i, j, 'nhà', len(out['b']), 'cây', len(trees) // 2, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB')

# ---------------------------------------------------------------- ảnh bản đồ tổng
W, H = int((maxx - minx) / MAP_RES), int((maxz - minz) / MAP_RES)
img = Image.new('RGB', (W, H), (226, 221, 210))
dr = ImageDraw.Draw(img)
P = lambda coords: [((x - minx) / MAP_RES, (z - minz) / MAP_RES) for x, z in coords]
def fillg(G, col, hole=(226, 221, 210)):
    for p in polys(G):
        dr.polygon(P(p.exterior.coords), fill=col)
        for h in p.interiors: dr.polygon(P(h.coords), fill=hole)
for k, G in GREEN_U.items(): fillg(G, (178, 208, 150) if k == 0 else (150, 190, 128))
fillg(WATER, (120, 170, 214))
fillg(PATHS, (240, 236, 228))
fillg(ROADS, (255, 255, 255))
for poly, h, mh in build: dr.polygon(P(poly.exterior.coords), fill=(196, 188, 176) if h < 20 else (170, 162, 154))
for ln in getattr(RAILS, 'geoms', [RAILS]):
    if isinstance(ln, LineString): dr.line(P(ln.coords), fill=(120, 110, 110), width=2)
img.save(os.path.join(OUT, 'map.png'), optimize=True)

places.sort(key=lambda p: p[4])
seen = set(); pl = []
for p in places:
    if p[0] in seen: continue
    seen.add(p[0]); pl.append(p[:4])
index = {
    'origin': ORIGIN, 'chunk': CHUNK, 'bounds': [round(minx), round(minz), round(maxx), round(maxz)],
    'map': {'file': 'map.png', 'res': MAP_RES, 'x0': round(minx, 2), 'z0': round(minz, 2), 'w': W, 'h': H},
    'chunks': chunks, 'places': pl,
    'attribution': '© Những người đóng góp OpenStreetMap (ODbL) · OpenMapTiles · OpenFreeMap',
}
json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print('xong', len(chunks), 'ô;', len(build), 'toà nhà; ảnh', W, H)
