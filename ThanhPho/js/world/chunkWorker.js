// Worker: tải một ô bản đồ 1 km (JSON đề-xi-mét) và dựng sẵn hình học thành mảng số để luồng chính chỉ việc tạo lưới.
// Không đụng tới DOM / WebGL. Toạ độ ra là mét thế giới (x đông, z nam, y lên).
import { ShapeUtils } from '../../lib/three.core.min.js';

const CHUNK = 1000;
// loại mặt tiền — thứ tự khớp với FACADE_KEYS ở city.js
const GLASS = 0, OFFICE = 1, APART = 2, TUBE = 3, SHOP = 4, VILLA = 5;
const NF = 6;
const SHOP_H = 4.2;

// màu tường phố Hà Nội: vàng ochre, kem, hồng nhạt, xanh xám, trắng, xanh cốm
const TINTS = [[0.93, 0.79, 0.45], [0.95, 0.9, 0.8], [0.92, 0.79, 0.76], [0.8, 0.85, 0.87], [0.97, 0.96, 0.93], [0.83, 0.87, 0.76], [0.96, 0.86, 0.62]];

function hash(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

class Buf {
  constructor(color = true) { this.p = []; this.n = []; this.uv = []; this.c = color ? [] : null; }
  v(x, y, z, nx, ny, nz, u, w, col) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, w);
    if (this.c) this.c.push(col[0], col[1], col[2]);
  }
  out() {
    if (!this.p.length) return null;
    return { p: new Float32Array(this.p), n: new Float32Array(this.n), uv: new Float32Array(this.uv), c: this.c ? new Float32Array(this.c) : null };
  }
}

function area(r) {
  let a = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1];
  return a / 2;
}

// đa giác phẳng (có lỗ) ở độ cao y; uv = toạ độ mét (vân tự lặp theo repeat)
function flat(buf, rings, y, ox, oz, col) {
  const pts = rings.map((r) => { const a = []; for (let i = 0; i < r.length; i += 2) a.push({ x: ox + r[i] / 10, y: oz + r[i + 1] / 10 }); return a; });
  const outer = pts[0], holes = pts.slice(1).filter((h) => h.length >= 3);
  if (outer.length < 3) return;
  let tris;
  try { tris = ShapeUtils.triangulateShape(outer, holes); } catch { return; }
  const all = outer.concat(...holes);
  for (const [a, b, c] of tris) {
    let A = all[a], B = all[b], C = all[c];
    // mặt quay lên trên
    if ((B.y - A.y) * (C.x - A.x) - (B.x - A.x) * (C.y - A.y) < 0) [B, C] = [C, B];
    buf.v(A.x, y, A.y, 0, 1, 0, A.x, A.y, col);
    buf.v(B.x, y, B.y, 0, 1, 0, B.x, B.y, col);
    buf.v(C.x, y, C.y, 0, 1, 0, C.x, C.y, col);
  }
}

// dải tường của một vòng từ y0 tới y1; vOff để vân khớp tầng khi ghép hai loại mặt tiền
function walls(buf, P, y0, y1, col, sign) {
  let u = 0;
  const n = P.length / 2;
  for (let k = 0; k < n; k++) {
    const ax = P[k * 2], az = P[k * 2 + 1], bx = P[((k + 1) % n) * 2], bz = P[((k + 1) % n) * 2 + 1];
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    if (l < 0.05) continue;
    const nx = dz / l * sign, nz = -dx / l * sign;
    const u0 = u, u1 = u + l; u = u1;
    if (sign > 0) {
      buf.v(ax, y0, az, nx, 0, nz, u0, y0, col); buf.v(bx, y1, bz, nx, 0, nz, u1, y1, col); buf.v(bx, y0, bz, nx, 0, nz, u1, y0, col);
      buf.v(ax, y0, az, nx, 0, nz, u0, y0, col); buf.v(ax, y1, az, nx, 0, nz, u0, y1, col); buf.v(bx, y1, bz, nx, 0, nz, u1, y1, col);
    } else {
      buf.v(ax, y0, az, nx, 0, nz, u0, y0, col); buf.v(bx, y0, bz, nx, 0, nz, u1, y0, col); buf.v(bx, y1, bz, nx, 0, nz, u1, y1, col);
      buf.v(ax, y0, az, nx, 0, nz, u0, y0, col); buf.v(bx, y1, bz, nx, 0, nz, u1, y1, col); buf.v(ax, y1, az, nx, 0, nz, u0, y1, col);
    }
  }
}

function build(d, ci, cj) {
  const ox = ci * CHUNK, oz = cj * CHUNK;
  const fac = Array.from({ length: NF }, () => new Buf());
  const roof = new Buf();
  const colW = [], roofs = [], roofY = [];
  const W = [1, 1, 1];
  for (let bi = 0; bi < d.b.length; bi++) {
    const b = d.b[bi];
    const h = b[0], mh = b[1];
    const P = [];
    for (let i = 2; i < b.length; i += 2) P.push(ox + b[i] / 10, oz + b[i + 1] / 10);
    if (P.length < 6) continue;
    const A = area(P);
    const sign = A > 0 ? 1 : -1;
    const fa = Math.abs(A);
    const r = hash(Math.round(P[0] * 10), Math.round(P[1] * 10));
    const r2 = hash(bi, ci * 977 + cj);
    let type;
    if (h >= 45) type = r < 0.7 ? GLASS : OFFICE;
    else if (h >= 20) type = r < 0.55 ? APART : r < 0.85 ? OFFICE : GLASS;
    else if (fa < 260) type = TUBE;
    else if (h >= 12) type = r < 0.7 ? APART : OFFICE;
    else type = r < 0.45 ? VILLA : TUBE;
    const tint = (type === GLASS || type === OFFICE) ? W : TINTS[Math.floor(r2 * TINTS.length)];
    const shop = (type === TUBE || (type === APART && h < 30)) && mh < 1 && r2 < 0.62 && h > SHOP_H + 1;
    if (shop) {
      walls(fac[SHOP], P, mh, SHOP_H, W, sign);
      walls(fac[type], P, SHOP_H, h, tint, sign);
    } else walls(fac[type], P, mh, h, tint, sign);
    // mái
    const g = 0.55 + r2 * 0.35;
    const rc = type === TUBE ? [g * 0.95, g * 0.88, g * 0.82] : [g, g, g * 0.98];
    const loc = []; for (let i = 0; i < P.length; i += 2) loc.push(Math.round((P[i] - ox) * 10), Math.round((P[i + 1] - oz) * 10));
    flat(roof, [loc], h, ox, oz, rc);
    // va chạm: cạnh tường + sàn mái
    const n = P.length / 2;
    for (let k = 0; k < n; k++) colW.push(P[k * 2], P[k * 2 + 1], P[((k + 1) % n) * 2], P[((k + 1) % n) * 2 + 1], mh, h);
    roofs.push(new Float32Array(P)); roofY.push(h);
  }

  // mặt đất
  const layers = {};
  const L = (key, list, y, col = W, multi = false) => {
    const buf = new Buf(false);
    for (const item of list) {
      if (multi) flat(buf, item.slice(1), y, ox, oz, col);
      else flat(buf, item, y, ox, oz, col);
    }
    layers[key] = buf.out();
  };
  L('grass', d.g.filter((g) => g[0] === 0), 0.02, W, true);
  L('wood', d.g.filter((g) => g[0] === 1), 0.02, W, true);
  L('path', d.p, 0.035);
  L('road', d.r, 0.05);
  L('bridge', d.k, 0.065);
  L('water', d.w, 0.03);

  // đường ray: dải 2,6 m
  const rail = new Buf(false);
  for (const t of d.t) {
    for (let i = 0; i + 3 < t.length; i += 2) {
      const ax = ox + t[i] / 10, az = oz + t[i + 1] / 10, bx = ox + t[i + 2] / 10, bz = oz + t[i + 3] / 10;
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 0.1) continue;
      const px = -dz / l * 1.3, pz = dx / l * 1.3, y = 0.08;
      rail.v(ax - px, y, az - pz, 0, 1, 0, 0, 0, W); rail.v(bx + px, y, bz + pz, 0, 1, 0, 1, l, W); rail.v(bx - px, y, bz - pz, 0, 1, 0, 0, l, W);
      rail.v(ax - px, y, az - pz, 0, 1, 0, 0, 0, W); rail.v(ax + px, y, az + pz, 0, 1, 0, 1, 0, W); rail.v(bx + px, y, bz + pz, 0, 1, 0, 1, l, W);
    }
  }
  // fix hướng mặt dải ray (tam giác có thể quay xuống tuỳ chiều): dùng vật liệu hai mặt bên luồng chính
  layers.rail = rail.out();

  // bờ nước: cạnh mọi vòng nước (đã trừ cầu) → tường không lội qua được
  const colWater = [];
  for (const poly of d.w) for (const r of poly) {
    const n = r.length / 2;
    for (let k = 0; k < n; k++) colWater.push(ox + r[k * 2] / 10, oz + r[k * 2 + 1] / 10, ox + r[((k + 1) % n) * 2] / 10, oz + r[((k + 1) % n) * 2 + 1] / 10);
  }

  // cây ven đường
  const trees = new Float32Array(d.tr.length / 2 * 3);
  for (let i = 0, k = 0; i < d.tr.length; i += 2, k += 3) {
    trees[k] = ox + d.tr[i] / 10; trees[k + 1] = oz + d.tr[i + 1] / 10; trees[k + 2] = hash(d.tr[i], d.tr[i + 1]);
  }

  // tên đường: đường gấp khúc toạ độ thế giới
  const names = d.n.map((s) => {
    const a = new Float32Array(s.length - 1);
    for (let i = 1; i < s.length; i += 2) { a[i - 1] = ox + s[i] / 10; a[i] = oz + s[i + 1] / 10; }
    return [s[0], a];
  });

  // mặt nước / đường / nhà để tìm chỗ đứng an toàn
  return {
    fac: fac.map((f) => f.out()), roof: roof.out(), layers,
    col: { walls: new Float32Array(colW), water: new Float32Array(colWater), roofs, roofY, trees },
    trees, names, nameList: d.names, count: d.b.length,
  };
}

self.onmessage = async (e) => {
  const { id, url, i, j } = e.data;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const d = await res.json();
    const out = build(d, i, j);
    const tr = [];
    const add = (o) => { if (o) { tr.push(o.p.buffer, o.n.buffer, o.uv.buffer); if (o.c) tr.push(o.c.buffer); } };
    out.fac.forEach(add); add(out.roof); Object.values(out.layers).forEach(add);
    tr.push(out.col.walls.buffer, out.col.water.buffer, out.trees.buffer);
    self.postMessage({ id, ok: true, out }, tr);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
