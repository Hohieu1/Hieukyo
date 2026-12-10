// Dựng hình học một ô (dùng trong Worker, hoặc luồng chính nếu Worker bị chặn): một ô bản đồ 1 km (JSON đề-xi-mét) và dựng sẵn hình học thành mảng số để luồng chính chỉ việc tạo lưới.
// Không đụng tới DOM / WebGL. Toạ độ ra là mét thế giới (x đông, z nam, y lên).
//
// Mặt đất có hai mức: lòng đường y = 0, vỉa hè (mọi chỗ không phải đường / nước) y = SIDE.
// Ô cũng sinh: bó vỉa + rãnh thoát nước theo mép đường, kè đá bờ hồ, vạch kẻ đường theo bề rộng thật,
// lan can mái, và danh sách vị trí đồ vật (cột đèn, cột điện + dây, ban công, điều hoà, biển hiệu, bồn nước,
// xe máy đỗ, ghế quán vỉa hè, thùng rác, tủ điện, trụ cứu hoả, nắp cống, ô tô đỗ) để luồng chính vẽ instanced.
import { ShapeUtils, Vector2 } from '../../lib/three.core.min.js';

const CHUNK = 1000;
export const SIDE = 0.15;              // độ cao vỉa hè so với lòng đường
const MR = 0.5, MN = CHUNK / MR;        // lưới mặt nạ đường: ô 0,5 m
// loại mặt tiền — thứ tự khớp với FACADE_KEYS ở city.js
const GLASS = 0, OFFICE = 1, APART = 2, TUBE = 3, SHOP = 4, VILLA = 5;
const NF = 6;
const SHOP_H = 4.2;
const FLOOR = { [TUBE]: 3.4, [APART]: 3.0, [VILLA]: 3.6, [OFFICE]: 3.6, [GLASS]: 3.6 };

// màu tường phố Hà Nội: vàng ochre, kem, hồng nhạt, xanh xám, trắng, xanh cốm
const TINTS = [[0.95, 0.8, 0.46], [0.96, 0.91, 0.8], [0.93, 0.8, 0.77], [0.8, 0.86, 0.88], [0.98, 0.97, 0.94], [0.84, 0.88, 0.76], [0.97, 0.87, 0.62], [0.9, 0.9, 0.9]];

// đồ vật: mỗi loại là mảng [x, y, z, góc quay, tham số] (5 số / vật)
export const DECOR = ['lamp', 'pole', 'hydrant', 'trash', 'ubox', 'manhole', 'aircon', 'balcony', 'sign', 'tank', 'moto', 'chair', 'stool', 'crate', 'potplant', 'car', 'tree'];

function hash(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

class Buf {
  constructor(color = true) { this.p = []; this.n = []; this.uv = []; this.c = color ? [] : null; }
  v(x, y, z, nx, ny, nz, u, w, col) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, w);
    if (this.c) this.c.push(col[0], col[1], col[2]);
  }
  // tứ giác a-b-c-d (ngược chiều kim đồng hồ nhìn từ phía pháp tuyến)
  quad(a, b, c, d, n, uv, col) {
    const V = (p, t) => this.v(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1], col);
    V(a, uv[0]); V(b, uv[1]); V(c, uv[2]); V(a, uv[0]); V(c, uv[2]); V(d, uv[3]);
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
  const pts = rings.map((r) => { const a = []; for (let i = 0; i < r.length; i += 2) a.push(new Vector2(ox + r[i] / 10, oz + r[i + 1] / 10)); return a; });
  const outer = pts[0], holes = pts.slice(1).filter((h) => h.length >= 3);
  if (outer.length < 3) return;
  let tris;
  try { tris = ShapeUtils.triangulateShape(outer, holes); } catch { return; }
  const all = outer.concat(...holes);
  for (const [a, b, c] of tris) {
    let A = all[a], B = all[b], C = all[c];
    if ((B.y - A.y) * (C.x - A.x) - (B.x - A.x) * (C.y - A.y) < 0) [B, C] = [C, B];
    buf.v(A.x, y, A.y, 0, 1, 0, A.x, A.y, col);
    buf.v(B.x, y, B.y, 0, 1, 0, B.x, B.y, col);
    buf.v(C.x, y, C.y, 0, 1, 0, C.x, C.y, col);
  }
}

// dải tường của một vòng từ y0 tới y1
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

// lan can mái: mặt ngoài, mặt trên, mặt trong (lùi 0,2 m)
function parapet(buf, P, y, hgt, col, sign) {
  const n = P.length / 2, t = 0.2;
  let u = 0;
  for (let k = 0; k < n; k++) {
    const ax = P[k * 2], az = P[k * 2 + 1], bx = P[((k + 1) % n) * 2], bz = P[((k + 1) % n) * 2 + 1];
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    if (l < 0.05) continue;
    const nx = dz / l * sign, nz = -dx / l * sign;        // hướng ra ngoài
    const ix = -nx * t, iz = -nz * t;
    const y1 = y + hgt, u0 = u, u1 = u + l; u = u1;
    // ngoài
    buf.quad([ax, y, az], [bx, y, bz], [bx, y1, bz], [ax, y1, az], [nx, 0, nz], sign > 0 ? [[u0, y], [u1, y], [u1, y1], [u0, y1]] : [[u0, y], [u1, y], [u1, y1], [u0, y1]], col);
    // trên
    buf.quad([ax, y1, az], [bx, y1, bz], [bx + ix, y1, bz + iz], [ax + ix, y1, az + iz], [0, 1, 0], [[u0, 0], [u1, 0], [u1, t], [u0, t]], col);
    // trong
    buf.quad([bx + ix, y, bz + iz], [ax + ix, y, az + iz], [ax + ix, y1, az + iz], [bx + ix, y1, bz + iz], [-nx, 0, -nz], [[u1, y], [u0, y], [u0, y1], [u1, y1]], col);
  }
}

// ---- mặt nạ đường / nước: bitset ô 0,5 m, tô theo quy tắc chẵn-lẻ từng đa giác
function raster(polys) {
  const bits = new Uint8Array(MN * MN / 8);
  const rows = new Array(MN);
  for (const rings of polys) {
    for (let r = 0; r < MN; r++) rows[r] = null;
    let rmin = MN, rmax = -1;
    for (const ring of rings) {
      const n = ring.length / 2;
      for (let k = 0; k < n; k++) {
        const ax = ring[k * 2] / 10, az = ring[k * 2 + 1] / 10, bx = ring[((k + 1) % n) * 2] / 10, bz = ring[((k + 1) % n) * 2 + 1] / 10;
        if (az === bz) continue;
        const z0 = Math.min(az, bz), z1 = Math.max(az, bz);
        const r0 = Math.max(0, Math.ceil(z0 / MR - 0.5)), r1 = Math.min(MN - 1, Math.floor(z1 / MR - 0.5 - 1e-9));
        for (let r = r0; r <= r1; r++) {
          const zc = (r + 0.5) * MR;
          (rows[r] || (rows[r] = [])).push(ax + (zc - az) * (bx - ax) / (bz - az));
        }
        if (r0 < rmin) rmin = r0; if (r1 > rmax) rmax = r1;
      }
    }
    for (let r = rmin; r <= rmax; r++) {
      const xs = rows[r];
      if (!xs) continue;
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil(xs[k] / MR - 0.5)), c1 = Math.min(MN - 1, Math.floor(xs[k + 1] / MR - 0.5));
        for (let c = c0; c <= c1; c++) { const b = r * MN + c; bits[b >> 3] ^= 1 << (b & 7); }
      }
    }
  }
  return bits;
}
export function maskAt(bits, lx, lz) {
  const c = Math.floor(lx / MR), r = Math.floor(lz / MR);
  if (c < 0 || r < 0 || c >= MN || r >= MN) return 0;
  const b = r * MN + c;
  return (bits[b >> 3] >> (b & 7)) & 1;
}

// lưới tra nhà: ô 25 m → danh sách chỉ số nhà
class BGrid {
  constructor() { this.cells = new Map(); this.polys = []; }
  add(P) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < P.length; i += 2) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z0 = Math.min(z0, P[i + 1]); z1 = Math.max(z1, P[i + 1]); }
    const id = this.polys.push({ P, x0, z0, x1, z1 }) - 1;
    for (let i = Math.floor(x0 / 25); i <= Math.floor(x1 / 25); i++) for (let j = Math.floor(z0 / 25); j <= Math.floor(z1 / 25); j++) {
      const k = i * 100003 + j; let a = this.cells.get(k); if (!a) this.cells.set(k, a = []); a.push(id);
    }
  }
  inside(x, z, pad = 0) {
    const a = this.cells.get(Math.floor(x / 25) * 100003 + Math.floor(z / 25));
    if (!a) return false;
    for (const id of a) {
      const b = this.polys[id];
      if (x < b.x0 - pad || x > b.x1 + pad || z < b.z0 - pad || z > b.z1 + pad) continue;
      if (inPolyF(b.P, x, z)) return true;
    }
    return false;
  }
}
function inPolyF(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
    const xi = P[i], zi = P[i + 1], xj = P[j], zj = P[j + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// điểm (x,z) nằm trong một vùng loại trừ (khu phố mẫu dựng tay: bỏ nhà / cây / đồ vật bản đồ ở đó)
function inExcl(excl, x, z) {
  if (!excl) return false;
  for (const P of excl) {
    let c = false;
    for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
      if ((P[i + 1] > z) !== (P[j + 1] > z) && x < (P[j] - P[i]) * (z - P[i + 1]) / (P[j + 1] - P[i + 1]) + P[i]) c = !c;
    }
    if (c) return true;
  }
  return false;
}

export function build(d, ci, cj, excl = null) {
  const ox = ci * CHUNK, oz = cj * CHUNK;
  const R = rng(ci * 7919 + cj * 104729 + 17);
  const fac = Array.from({ length: NF }, () => new Buf());
  const roof = new Buf(), trim = new Buf();
  const colW = [], roofs = [], roofY = [];
  const W = [1, 1, 1];
  const dec = Object.fromEntries(DECOR.map((k) => [k, []]));
  // vật nằm ngoài ô thì bỏ (mặt nạ đường của ô không phủ tới đó; ô bên cạnh tự đặt)
  const put = (k, x, y, z, yaw, p = 0) => { if (inExcl(excl, x, z)) return; if (x - ox >= 0 && x - ox < CHUNK && z - oz >= 0 && z - oz < CHUNK) dec[k].push(x, y, z, yaw, p); };

  // ---- mặt nạ lòng đường + nước
  const road = raster(d.r.concat(d.k));
  const water = raster(d.w);
  const isRoad = (x, z) => maskAt(road, x - ox, z - oz);
  const isWater = (x, z) => maskAt(water, x - ox, z - oz);

  // ---- nhà
  const grid = new BGrid();
  const blds = [];
  for (let bi = 0; bi < d.b.length; bi++) {
    const b = d.b[bi];
    const P = [];
    for (let i = 2; i < b.length; i += 2) P.push(ox + b[i] / 10, oz + b[i + 1] / 10);
    if (P.length < 6) continue;
    let cx = 0, cz = 0; for (let i = 0; i < P.length; i += 2) { cx += P[i]; cz += P[i + 1]; }
    if (inExcl(excl, cx / (P.length / 2), cz / (P.length / 2))) continue;
    grid.add(P);
    blds.push([bi, b[0], b[1], P]);
  }
  for (const [bi, h0, mh, P] of blds) {
    const A = area(P);
    const sign = A > 0 ? 1 : -1;
    const fa = Math.abs(A);
    const r = hash(Math.round(P[0] * 10), Math.round(P[1] * 10));
    // bản đồ không ghi chiều cao (mặc định 5 m): ước lượng số tầng theo diện tích như nhà phố Hà Nội thật
    let h = h0;
    if (h0 === 5 && mh === 0) {
      const f = hash(Math.round(P[1] * 10), Math.round(P[0] * 10));
      if (fa < 140) h = (3 + Math.floor(f * f * 4)) * 3.4 + 0.5;            // nhà ống 3–6 tầng
      else if (fa < 450) h = (2 + Math.floor(f * 4)) * 3.4 + 0.5;            // 2–5 tầng
      else if (fa < 2500) h = (2 + Math.floor(f * 3)) * 3.4 + 0.6;
      else h = 6 + f * 4;                                                   // nhà xưởng, chợ
    }
    const r2 = hash(bi, ci * 977 + cj);
    let type;
    if (h >= 45) type = r < 0.7 ? GLASS : OFFICE;
    else if (h >= 20) type = r < 0.55 ? APART : r < 0.85 ? OFFICE : GLASS;
    else if (fa < 260) type = TUBE;
    else if (h >= 12) type = r < 0.7 ? APART : OFFICE;
    else type = r < 0.45 ? VILLA : TUBE;
    const tint = (type === GLASS || type === OFFICE) ? W : TINTS[Math.floor(r2 * TINTS.length)];
    const base = mh > 0 ? mh : 0;                         // chân tường chôn dưới vỉa hè
    const shop = (type === TUBE || (type === APART && h < 30)) && mh < 1 && r2 < 0.62 && h > SHOP_H + 1;
    if (shop) {
      walls(fac[SHOP], P, base, SHOP_H, W, sign);
      walls(fac[type], P, SHOP_H, h, tint, sign);
    } else walls(fac[type], P, base, h, tint, sign);
    // mái + lan can (nhà thấp tầng / chung cư có mái bằng)
    const g = 0.75 + r2 * 0.25;
    const rc = [g, g * 0.98, g * 0.95];
    const loc = []; for (let i = 0; i < P.length; i += 2) loc.push(Math.round((P[i] - ox) * 10), Math.round((P[i + 1] - oz) * 10));
    flat(roof, [loc], h, ox, oz, rc);
    if (type !== GLASS && h < 80) parapet(trim, P, h, type === OFFICE ? 1.1 : 0.9, tint, sign);
    // va chạm: cạnh tường + sàn mái
    const n = P.length / 2;
    for (let k = 0; k < n; k++) colW.push(P[k * 2], P[k * 2 + 1], P[((k + 1) % n) * 2], P[((k + 1) % n) * 2 + 1], mh, h);
    roofs.push(new Float32Array(P)); roofY.push(h);

    // ---- chi tiết mặt tiền trên các cạnh lộ ra ngoài (không áp vào nhà bên cạnh)
    const fl = FLOOR[type] || 3.4;
    for (let k = 0; k < n; k++) {
      const ax = P[k * 2], az = P[k * 2 + 1], bx = P[((k + 1) % n) * 2], bz = P[((k + 1) % n) * 2 + 1];
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
      if (l < 2.6) continue;
      const nx = dz / l * sign, nz = -dx / l * sign;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (grid.inside(mx + nx * 1.5, mz + nz * 1.5) || isWater(mx + nx * 1.5, mz + nz * 1.5)) continue;
      const yaw = Math.atan2(nx, nz);                    // trục +z của mô hình quay ra ngoài
      const front = isRoad(mx + nx * 4, mz + nz * 4) || isRoad(mx + nx * 7, mz + nz * 7);
      const er = hash(bi * 31 + k, ci * 131 + cj);
      // biển hiệu + xe máy đỗ + quán vỉa hè trước cửa hàng
      if (shop && l <= 14) {
        const w = Math.min(l - 0.4, 5.5);
        put('sign', mx + nx * 0.12, 3.42, mz + nz * 0.12, yaw, Math.floor(er * 64) + w / 100);
        if (front) {
          const nb = 1 + Math.floor(R() * Math.min(6, l / 1.1));
          for (let m = 0; m < nb; m++) {
            const t = (m + 0.5) / nb - 0.5, dd = 1.6 + R() * 0.5;
            const px = mx + dx / l * t * (l - 1) + nx * dd, pz = mz + dz / l * t * (l - 1) + nz * dd;
            if (!isRoad(px, pz) && !isRoad(px + nx * 1.1, pz + nz * 1.1) && !grid.inside(px, pz)) put('moto', px, SIDE, pz, yaw + Math.PI + (R() - 0.5) * 0.3, Math.floor(R() * 8));
          }
          if (er < 0.22) {     // quán trà đá / cà phê vỉa hè: ghế nhựa thấp, két làm bàn
            for (let m = 0; m < 6; m++) {
              const t = (R() - 0.5) * (l - 1), dd = 0.8 + R() * 1.1;
              const px = mx + dx / l * t + nx * dd, pz = mz + dz / l * t + nz * dd;
              if (isRoad(px, pz) || grid.inside(px, pz)) continue;
              put(m === 0 ? 'crate' : (er < 0.12 ? 'stool' : 'chair'), px, SIDE, pz, R() * 6.28, 0);
            }
          } else if (er > 0.85) put('potplant', mx + dx / l * (l / 2 - 0.6) + nx * 0.5, SIDE, mz + dz / l * (l / 2 - 0.6) + nz * 0.5, R() * 6.28, 0);
        }
      }
      // ban công + điều hoà các tầng trên
      if (type === TUBE || type === APART || type === VILLA) {
        const f0 = shop ? 1 : 1;
        for (let f = f0; (f + 1) * fl <= h + 0.2 && f < 12; f++) {
          const y = Math.max(base, 0) + f * fl - (shop ? 0 : 0);
          const fy = shop ? SHOP_H + (f - 1) * fl : y;
          if (fy + 1 > h) break;
          const fr = hash(bi * 17 + k * 5 + f, cj);
          if (type !== APART && l <= 12 && fr < 0.75) put('balcony', mx + nx * 0.02, fy, mz + nz * 0.02, yaw, Math.min(l - 0.5, 3.6));
          if (fr > 0.45) {
            const t = (fr - 0.45) / 0.55 - 0.5;
            put('aircon', mx + dx / l * t * (l - 1.2) + nx * 0.2, fy + 2.0, mz + dz / l * t * (l - 1.2) + nz * 0.2, yaw, 0);
          }
        }
      }
    }
    // bồn nước inox trên mái nhà ống
    if (type === TUBE && h < 30) {
      let cx = 0, cz = 0; for (let i = 0; i < P.length; i += 2) { cx += P[i]; cz += P[i + 1]; }
      cx /= n; cz /= n;
      if (inPolyF(P, cx, cz) && r2 > 0.15) put('tank', cx, h, cz, r * 6.28, 0);
    }
  }

  // ---- mặt đất
  const layers = {};
  const L = (key, list, y, col = W, multi = false) => {
    const buf = new Buf(false);
    for (const item of list) {
      if (multi) flat(buf, item.slice(1), y, ox, oz, col);
      else flat(buf, item, y, ox, oz, col);
    }
    layers[key] = buf.out();
  };
  L('grass', d.g.filter((g) => g[0] === 0), SIDE + 0.012, W, true);
  L('wood', d.g.filter((g) => g[0] === 1), SIDE + 0.012, W, true);
  L('path', d.p, SIDE + 0.006);
  L('road', d.r, 0);
  L('bridge', d.k, 0.02);
  L('water', d.w, 0.02);
  // mặt nạ khoét vỉa hè (vẽ ở độ cao vỉa hè, chỉ ghi stencil)
  L('hole', d.r.concat(d.k, d.w), SIDE);

  // đường ray: dải 2,6 m trên mặt vỉa hè
  const rail = new Buf(false);
  for (const t of d.t) {
    for (let i = 0; i + 3 < t.length; i += 2) {
      const ax = ox + t[i] / 10, az = oz + t[i + 1] / 10, bx = ox + t[i + 2] / 10, bz = oz + t[i + 3] / 10;
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 0.1) continue;
      const px = -dz / l * 1.3, pz = dx / l * 1.3, y = SIDE + 0.03;
      rail.v(ax - px, y, az - pz, 0, 1, 0, 0, 0, W); rail.v(bx + px, y, bz + pz, 0, 1, 0, 1, l, W); rail.v(bx - px, y, bz - pz, 0, 1, 0, 0, l, W);
      rail.v(ax - px, y, az - pz, 0, 1, 0, 0, 0, W); rail.v(ax + px, y, az + pz, 0, 1, 0, 1, 0, W); rail.v(bx + px, y, bz + pz, 0, 1, 0, 1, l, W);
    }
  }
  layers.rail = rail.out();

  // ---- bó vỉa + rãnh nước theo mép đường; kè đá theo bờ nước
  const curb = new Buf(false), gutter = new Buf(false);
  const onEdge = (x, z) => x - ox < 0.05 || x - ox > CHUNK - 0.05 || z - oz < 0.05 || z - oz > CHUNK - 0.05;
  const edges = (polys, mask, lowY, top, gut, furn) => {
    let acc = 0, nextLamp = 8 + R() * 10, nextPole = 15 + R() * 10, lastPole = null;
    for (const poly of polys) for (const ring of poly) {
      const n = ring.length / 2;
      for (let k = 0; k < n; k++) {
        const ax = ox + ring[k * 2] / 10, az = oz + ring[k * 2 + 1] / 10, bx = ox + ring[((k + 1) % n) * 2] / 10, bz = oz + ring[((k + 1) % n) * 2 + 1] / 10;
        const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
        if (l < 0.05 || (onEdge(ax, az) && onEdge(bx, bz))) continue;
        let nx = -dz / l, nz = dx / l;                    // pháp tuyến trái
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        if (!maskAt(mask, mx + nx * 0.4 - ox, mz + nz * 0.4 - oz)) { nx = -nx; nz = -nz; }   // (nx,nz) hướng vào lòng đường / mặt nước
        // mặt đứng bó vỉa
        const yTop = SIDE + 0.012;
        curb.quad([ax, lowY, az], [bx, lowY, bz], [bx, yTop, bz], [ax, yTop, az], [nx, 0, nz], [[0, 0], [l, 0], [l, yTop - lowY], [0, yTop - lowY]], null);
        // mặt trên bó vỉa (đá viền)
        const t = top;
        curb.quad([ax, yTop, az], [bx, yTop, bz], [bx - nx * t, yTop, bz - nz * t], [ax - nx * t, yTop, az - nz * t], [0, 1, 0], [[0, 0], [l, 0], [l, t], [0, t]], null);
        if (gut) gutter.quad([ax + nx * gut, lowY + 0.004, az + nz * gut], [bx + nx * gut, lowY + 0.004, bz + nz * gut], [bx, lowY + 0.004, bz], [ax, lowY + 0.004, az], [0, 1, 0], [[0, 0], [l, 0], [l, gut], [0, gut]], null);
        if (!furn) continue;
        // cột đèn / cột điện dọc vỉa hè
        for (let s = 0; s < l; s += 1) {
          acc += 1;
          const px = ax + dx / l * s, pz = az + dz / l * s;
          if (acc >= nextLamp) {
            const qx = px - nx * 0.75, qz = pz - nz * 0.75;
            if (!grid.inside(qx, qz, 0.5) && !maskAt(road, qx - ox, qz - oz) && !maskAt(water, qx - ox, qz - oz)) {
              put('lamp', qx, SIDE, qz, Math.atan2(nx, nz), 0);
              nextLamp = acc + 26 + R() * 8;
              if (R() < 0.12) put('hydrant', qx + dx / l * 2, SIDE, qz + dz / l * 2, Math.atan2(nx, nz), 0);
              else if (R() < 0.18) put('trash', qx - dx / l * 1.6, SIDE, qz - dz / l * 1.6, Math.atan2(nx, nz), 0);
            } else nextLamp = acc + 3;
          }
          if (acc >= nextPole) {
            const qx = px - nx * 0.45, qz = pz - nz * 0.45;
            if (!grid.inside(qx, qz, 0.4) && !maskAt(road, qx - ox, qz - oz) && !maskAt(water, qx - ox, qz - oz)) {
              put('pole', qx, SIDE, qz, Math.atan2(dx, dz), 0);
              if (lastPole && Math.hypot(lastPole[0] - qx, lastPole[1] - qz) < 60) wires.push(lastPole[0], lastPole[1], qx, qz);
              lastPole = [qx, qz];
              if (R() < 0.15) put('ubox', qx - nx * 0.6 + dx / l * 0.8, SIDE, qz - nz * 0.6 + dz / l * 0.8, Math.atan2(nx, nz), 0);
              nextPole = acc + 34 + R() * 10;
            } else nextPole = acc + 3;
          }
        }
        lastPole = l > 40 ? null : lastPole;
      }
      lastPole = null;
    }
  };
  const wires = [];
  edges(d.r, road, 0, 0.22, 0.4, true);
  edges(d.w, water, 0.0, 0.35, 0, false);

  // ---- vạch kẻ đường + nắp cống + ô tô đỗ theo tim đường có tên (bề rộng đo bằng mặt nạ)
  const mark = new Buf(true);
  const WHITE = [0.92, 0.92, 0.9], YEL = [0.95, 0.72, 0.15];
  const probe = (x, z, nx, nz) => { let w = 0; while (w < 22 && isRoad(x + nx * (w + 0.5), z + nz * (w + 0.5))) w += 0.5; return w; };
  const line = (x0, z0, x1, z1, off, nx, nz, wdt, col) => {
    const ax = x0 + nx * off, az = z0 + nz * off, bx = x1 + nx * off, bz = z1 + nz * off, h = wdt / 2, y = 0.006;
    mark.quad([ax - nx * h, y, az - nz * h], [ax + nx * h, y, az + nz * h], [bx + nx * h, y, bz + nz * h], [bx - nx * h, y, bz - nz * h], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
  };
  for (const s of d.n) {
    let phase = R() * 6, sinceHole = R() * 30, sinceCar = R() * 20;
    for (let i = 1; i + 3 < s.length; i += 2) {
      const ax = ox + s[i] / 10, az = oz + s[i + 1] / 10, bx = ox + s[i + 2] / 10, bz = oz + s[i + 3] / 10;
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
      if (l < 0.5) continue;
      const tx = dx / l, tz = dz / l, nx = -tz, nz = tx;
      const STEP = 3;
      for (let s0 = 0; s0 < l; s0 += STEP) {
        const s1 = Math.min(l, s0 + STEP), sm = (s0 + s1) / 2;
        const px = ax + tx * sm, pz = az + tz * sm;
        const x0 = ax + tx * s0, z0 = az + tz * s0, x1 = ax + tx * s1, z1 = az + tz * s1;
        phase += s1 - s0; sinceHole += s1 - s0; sinceCar += s1 - s0;
        if (!isRoad(px, pz)) continue;
        const wl = probe(px, pz, nx, nz), wr = probe(px, pz, -nx, -nz), Wd = wl + wr;
        if (wl > 18 || wr > 18 || Wd < 6.5) continue;      // ngã tư / quảng trường / ngõ hẹp: không kẻ
        if (Wd >= 13) {
          line(x0, z0, x1, z1, 0.12, nx, nz, 0.12, YEL); line(x0, z0, x1, z1, -0.12, nx, nz, 0.12, YEL);
          if (phase % 9 < 3) { line(x0, z0, x1, z1, wl / 2, nx, nz, 0.12, WHITE); line(x0, z0, x1, z1, -wr / 2, nx, nz, 0.12, WHITE); }
        } else if (phase % 6 < 3) line(x0, z0, x1, z1, 0, nx, nz, 0.14, WHITE);
        if (Wd >= 9) { line(x0, z0, x1, z1, wl - 0.55, nx, nz, 0.15, WHITE); line(x0, z0, x1, z1, -(wr - 0.55), nx, nz, 0.15, WHITE); }
        if (sinceHole > 45) { sinceHole = R() * 10; put('manhole', px + nx * Math.min(wl, wr) * 0.4, 0, pz + nz * Math.min(wl, wr) * 0.4, R() * 6.28, 0); }
        // ô tô đỗ sát lề (phố đủ rộng)
        if (Wd >= 8.5 && sinceCar > 14 && R() < 0.35) {
          sinceCar = 0;
          const side = R() < 0.5 ? 1 : -1, off = side > 0 ? wl - 1.25 : -(wr - 1.25);
          const cx = px + nx * off, cz = pz + nz * off;
          if (isRoad(cx + nx * side * 1.0, cz + nz * side * 1.0) && isRoad(cx - tx * 2.3, cz - tz * 2.3) && isRoad(cx + tx * 2.3, cz + tz * 2.3)) put('car', cx, 0, cz, Math.atan2(tx, tz) + (side > 0 ? 0 : Math.PI), Math.floor(R() * 6));
        }
      }
    }
  }

  // bờ nước: cạnh mọi vòng nước (đã trừ cầu) → tường không lội qua được
  const colWater = [];
  for (const poly of d.w) for (const r of poly) {
    const n = r.length / 2;
    for (let k = 0; k < n; k++) colWater.push(ox + r[k * 2] / 10, oz + r[k * 2 + 1] / 10, ox + r[((k + 1) % n) * 2] / 10, oz + r[((k + 1) % n) * 2 + 1] / 10);
  }

  // cây ven đường (từ dữ liệu bản đồ): đứng trên vỉa hè
  // cây nào rơi vào lòng đường / nước / nhà thì dời lên vỉa hè gần nhất (cách mép đường ≥ 0,9 m), không có chỗ thì bỏ
  const blocked = (x, z) => grid.inside(x, z, 0.6) || isWater(x, z) ||
    isRoad(x, z) || isRoad(x + 0.9, z) || isRoad(x - 0.9, z) || isRoad(x, z + 0.9) || isRoad(x, z - 0.9);
  const tl = [];
  for (let i = 0; i < d.tr.length; i += 2) {
    let x = ox + d.tr[i] / 10, z = oz + d.tr[i + 1] / 10;
    if (x - ox < 0 || x - ox >= CHUNK || z - oz < 0 || z - oz >= CHUNK) continue;   // thuộc ô bên cạnh
    if (inExcl(excl, x, z)) continue;
    if (blocked(x, z)) {
      let found = false;
      for (let r = 0.5; r <= 6 && !found; r += 0.5) {
        for (let a = 0; a < 16; a++) {
          const px = x + Math.cos(a / 16 * Math.PI * 2) * r, pz = z + Math.sin(a / 16 * Math.PI * 2) * r;
          if (px - ox < 0 || px - ox >= CHUNK || pz - oz < 0 || pz - oz >= CHUNK) continue;
          if (!blocked(px, pz)) { x = px; z = pz; found = true; break; }
        }
      }
      if (!found) continue;
    }
    tl.push(x, z, hash(d.tr[i], d.tr[i + 1]));
  }
  const trees = new Float32Array(tl);

  // tên đường: đường gấp khúc toạ độ thế giới
  const names = d.n.map((s) => {
    const a = new Float32Array(s.length - 1);
    for (let i = 1; i < s.length; i += 2) { a[i - 1] = ox + s[i] / 10; a[i] = oz + s[i + 1] / 10; }
    return [s[0], a];
  });

  const decor = {};
  for (const k of DECOR) if (dec[k].length) decor[k] = new Float32Array(dec[k]);
  return {
    fac: fac.map((f) => f.out()), roof: roof.out(), trim: trim.out(), curb: curb.out(), gutter: gutter.out(), mark: mark.out(), layers,
    col: { walls: new Float32Array(colW), water: new Float32Array(colWater), roofs, roofY, trees },
    trees, names, nameList: d.names, count: d.b.length, decor, wires: new Float32Array(wires), road, water,
  };
}

export function transferList(out) {
  const tr = [];
  const add = (o) => { if (o) { tr.push(o.p.buffer, o.n.buffer, o.uv.buffer); if (o.c) tr.push(o.c.buffer); } };
  out.fac.forEach(add); add(out.roof); add(out.trim); add(out.curb); add(out.gutter); add(out.mark); Object.values(out.layers).forEach(add);
  tr.push(out.col.walls.buffer, out.col.water.buffer, out.trees.buffer, out.wires.buffer, out.road.buffer, out.water.buffer);
  for (const a of Object.values(out.decor)) tr.push(a.buffer);
  return tr;
}
