// Thế giới va chạm tĩnh, nạp / gỡ theo nhóm (mỗi ô bản đồ 1 km là một nhóm).
// Hai loại vật cản:
//   - đoạn tường (x0,z0)→(x1,z1) cao từ minY tới maxY: tường nhà theo đúng đường viền thật, bờ hồ / bờ sông
//   - hộp AABB: vật thể nhỏ (ghế, bồn hoa, bậc thềm) — đứng lên được
// Dùng cho: nhân vật (đẩy ra khỏi tường, tìm mặt đất, leo mép), camera (bắn tia tránh tường), tương tác.

const CELL = 8;

export class Collision {
  constructor() {
    this.grid = new Map();
    this.groups = new Map();      // nhóm → danh sách khoá ô đã dùng
    this.stamp = 0;
  }

  key(i, j) { return (i + 32768) * 65536 + (j + 32768); }

  _insert(o, x0, z0, x1, z1) {
    const i0 = Math.floor(Math.min(x0, x1) / CELL), i1 = Math.floor(Math.max(x0, x1) / CELL);
    const j0 = Math.floor(Math.min(z0, z1) / CELL), j1 = Math.floor(Math.max(z0, z1) / CELL);
    const keys = this.groups.get(o.group);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      // đoạn chéo: chỉ ghi vào ô mà đoạn thật sự đi qua
      if (o.kind === 1 && !segBox(o, i * CELL - 0.5, j * CELL - 0.5, (i + 1) * CELL + 0.5, (j + 1) * CELL + 0.5)) continue;
      const k = this.key(i, j);
      let c = this.grid.get(k);
      if (!c) { c = []; this.grid.set(k, c); }
      c.push(o);
      keys?.add(k);
    }
  }

  beginGroup(g) { if (!this.groups.has(g)) this.groups.set(g, new Set()); }
  removeGroup(g) {
    const keys = this.groups.get(g);
    if (!keys) return;
    for (const k of keys) {
      const c = this.grid.get(k);
      if (!c) continue;
      const r = c.filter((o) => o.group !== g);
      if (r.length) this.grid.set(k, r); else this.grid.delete(k);
    }
    this.groups.delete(g);
  }

  // hộp: đứng lên được (trừ khi noStand)
  box(minX, minY, minZ, maxX, maxY, maxZ, group = 'static', data = null) {
    this.beginGroup(group);
    const o = { kind: 0, minX, minY, minZ, maxX, maxY, maxZ, group, data, seen: 0 };
    this._insert(o, minX, minZ, maxX, maxZ);
    return o;
  }

  // đoạn tường
  wall(x0, z0, x1, z1, minY, maxY, group = 'static', data = null) {
    this.beginGroup(group);
    const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz;
    if (l2 < 1e-6) return null;
    const o = { kind: 1, x0, z0, x1, z1, dx, dz, l2, minY, maxY, group, data, seen: 0 };
    this._insert(o, x0, z0, x1, z1);
    return o;
  }

  // sàn đa giác (mái nhà): pts = [x0,z0,x1,z1,...] ở độ cao y — đứng lên được, không chắn ngang
  floor(pts, y, group = 'static', data = null) {
    this.beginGroup(group);
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i]);
      minZ = Math.min(minZ, pts[i + 1]); maxZ = Math.max(maxZ, pts[i + 1]);
    }
    const o = { kind: 2, pts, minX, minZ, maxX, maxZ, minY: y - 0.3, maxY: y, group, data, seen: 0 };
    this._insert(o, minX, minZ, maxX, maxZ);
    return o;
  }

  query(x0, z0, x1, z1, fn) {
    const s = ++this.stamp;
    const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = this.grid.get(this.key(i, j));
      if (!c) continue;
      for (const o of c) {
        if (o.seen === s) continue;
        o.seen = s;
        fn(o);
      }
    }
  }

  // độ cao mặt đất dưới chân: đỉnh hộp cao nhất không vượt quá maxY
  groundAt(x, z, r, maxY, baseY = 0) {
    // baseY = 0: mặt đất thật (vỉa hè cao hơn lòng đường) do thành phố cung cấp qua baseFn
    let g = baseY === 0 && this.baseFn ? this.baseFn(x, z) : baseY, hit = null;
    this.query(x - r, z - r, x + r, z + r, (b) => {
      if (b.kind === 1 || b.maxY > maxY || b.maxY <= g || b.noStand) return;
      if (b.kind === 2) {
        if (x < b.minX - r || x > b.maxX + r || z < b.minZ - r || z > b.maxZ + r) return;
        if (inPoly(b.pts, x, z) || nearPoly(b.pts, x, z, r * 0.6)) { g = b.maxY; hit = b; }
        return;
      }
      const cx = Math.max(b.minX, Math.min(x, b.maxX)), cz = Math.max(b.minZ, Math.min(z, b.maxZ));
      if ((cx - x) ** 2 + (cz - z) ** 2 <= r * r * 0.49) { g = b.maxY; hit = b; }
    });
    return { y: g, box: hit };
  }

  // đẩy hình tròn (x,z,r) ra khỏi mọi vật cản chắn đoạn cao [y0,y1]
  pushOut(x, z, r, y0, y1) {
    let nx = 0, nz = 0, hit = null;
    for (let it = 0; it < 4; it++) {
      let moved = false;
      this.query(x - r, z - r, x + r, z + r, (o) => {
        if (o.kind === 2 || o.maxY <= y0 || o.minY >= y1 || o.ghost) return;
        let cx, cz;
        if (o.kind === 0) {
          cx = Math.max(o.minX, Math.min(x, o.maxX)); cz = Math.max(o.minZ, Math.min(z, o.maxZ));
          if (cx === x && cz === z) {
            const l = x - o.minX, rr = o.maxX - x, t = z - o.minZ, bt = o.maxZ - z, m = Math.min(l, rr, t, bt);
            if (m === l) x = o.minX - r; else if (m === rr) x = o.maxX + r; else if (m === t) z = o.minZ - r; else z = o.maxZ + r;
            hit = o; moved = true; return;
          }
        } else {
          const t = Math.max(0, Math.min(1, ((x - o.x0) * o.dx + (z - o.z0) * o.dz) / o.l2));
          cx = o.x0 + o.dx * t; cz = o.z0 + o.dz * t;
        }
        let dx = x - cx, dz = z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) return;
        let d = Math.sqrt(d2);
        if (d < 1e-6) {
          // đúng trên đường tường: đẩy theo pháp tuyến bên phải của đoạn
          const l = Math.sqrt(o.l2); dx = o.dz / l; dz = -o.dx / l; d = 1;
          x = cx + dx * r; z = cz + dz * r;
        } else { x = cx + dx / d * r; z = cz + dz / d * r; dx /= d; dz /= d; }
        nx = dx; nz = dz; hit = o; moved = true;
      });
      if (!moved) break;
    }
    return { x, z, nx, nz, hit };
  }

  // tia (ox,oy,oz)+(dx,dy,dz)·t, t ≤ len → t chạm đầu tiên
  raycast(ox, oy, oz, dx, dy, dz, len, filter) {
    let best = len;
    const x1 = ox + dx * len, z1 = oz + dz * len;
    this.query(Math.min(ox, x1), Math.min(oz, z1), Math.max(ox, x1), Math.max(oz, z1), (o) => {
      if (o.kind === 2 || (filter && !filter(o))) return;
      if (o.kind === 1) {
        // giao tia với đoạn trên mặt phẳng ngang, rồi kiểm tra độ cao
        const den = dx * o.dz - dz * o.dx;
        if (Math.abs(den) < 1e-9) return;
        const qx = o.x0 - ox, qz = o.z0 - oz;
        const t = (qx * o.dz - qz * o.dx) / den, u = (qx * dz - qz * dx) / den;
        if (t < 0 || t >= best || u < 0 || u > 1) return;
        const y = oy + dy * t;
        if (y < o.minY || y > o.maxY) return;
        best = t;
        return;
      }
      let t0 = 0, t1 = best;
      for (const [p, d, mn, mx] of [[ox, dx, o.minX, o.maxX], [oy, dy, o.minY, o.maxY], [oz, dz, o.minZ, o.maxZ]]) {
        if (Math.abs(d) < 1e-9) { if (p < mn || p > mx) return; continue; }
        let a = (mn - p) / d, c = (mx - p) / d;
        if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, c);
        if (t0 > t1) return;
      }
      if (t0 < best) best = t0;
    });
    return best;
  }
}

// đoạn có cắt hình chữ nhật không (Liang–Barsky)
function segBox(o, x0, z0, x1, z1) {
  let t0 = 0, t1 = 1;
  for (const [p, d, mn, mx] of [[o.x0, o.dx, x0, x1], [o.z0, o.dz, z0, z1]]) {
    if (Math.abs(d) < 1e-12) { if (p < mn || p > mx) return false; continue; }
    let a = (mn - p) / d, c = (mx - p) / d;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    if (t0 > t1) return false;
  }
  return true;
}

export function inPoly(p, x, z) {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// điểm cách viền đa giác không quá r (để đứng sát mép mái không bị rơi)
function nearPoly(p, x, z, r) {
  const r2 = r * r;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ax = p[j], az = p[j + 1], dx = p[i] - ax, dz = p[i + 1] - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const ex = ax + dx * t - x, ez = az + dz * t - z;
    if (ex * ex + ez * ez <= r2) return true;
  }
  return false;
}
