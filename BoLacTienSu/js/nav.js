// Lưới dẫn đường + tìm đường A* cho dân làng và thú.
import { WORLD, HALF } from './config.js';
const N = WORLD;

class Heap {
  constructor(score) { this.a = []; this.s = score; }
  push(x) { const a = this.a; a.push(x); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (this.s[a[p]] <= this.s[a[i]]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < a.length && this.s[a[l]] < this.s[a[m]]) m = l; if (r < a.length && this.s[a[r]] < this.s[a[m]]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
  }
  get size() { return this.a.length; }
}

export class Nav {
  constructor(world) {
    this.world = world;
    this.cost = new Float32Array(N * N);   // 0 = không đi được (lưới 1×1 trên toàn bản đồ lớn)
    this.block = new Uint8Array(N * N);    // chặn bởi công trình
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i - HALF + 0.5, z = j - HALF + 0.5;
      const h = world.h(x, z), s = world.slope(x, z);
      let c = 1;
      if (h < -0.6 || s > 1.25 || !world.inBounds(x, z, 4)) c = 0;
      else if (h < 0.1) c = 3.5;       // lội nước nông
      else if (s > 0.7) c = 2;
      this.cost[j * N + i] = c;
    }
    this.g = new Float32Array(N * N);
    this.f = new Float32Array(N * N);
    this.from = new Int32Array(N * N);
    this.stamp = new Uint32Array(N * N);
    this.closed = new Uint32Array(N * N);
    this.cur = 1;
  }
  idx(x, z) { return (Math.floor(z + HALF)) * N + Math.floor(x + HALF); }
  walkable(x, z) {
    const i = Math.floor(x + HALF), j = Math.floor(z + HALF);
    if (i < 0 || j < 0 || i >= N || j >= N) return false;
    const k = j * N + i;
    return this.cost[k] > 0 && !this.block[k];
  }
  setBlock(x, z, r, v) {
    for (let j = Math.floor(z - r + HALF); j <= Math.ceil(z + r + HALF); j++)
      for (let i = Math.floor(x - r + HALF); i <= Math.ceil(x + r + HALF); i++) {
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const cx = i - HALF + 0.5, cz = j - HALF + 0.5;
        if (Math.abs(cx - x) <= r - 0.3 && Math.abs(cz - z) <= r - 0.3) this.block[j * N + i] = v;
      }
  }
  // ô đi được gần nhất
  nearestWalkable(x, z, maxR = 12) {
    if (this.walkable(x, z)) return { x, z };
    for (let r = 1; r <= maxR; r++) {
      let best = null, bd = 1e9;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const px = x + dx, pz = z + dz;
        if (this.walkable(px, pz)) { const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = { x: Math.floor(px + HALF) - HALF + 0.5, z: Math.floor(pz + HALF) - HALF + 0.5 }; } }
      }
      if (best) return best;
    }
    return null;
  }
  // nhìn thẳng được (để làm mượt đường)
  los(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d * 2);
    for (let k = 1; k < n; k++) {
      const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const i = Math.floor(x + HALF), j = Math.floor(z + HALF), c = this.cost[j * N + i];
      if (!(c === 1) || this.block[j * N + i]) return false;
    }
    return true;
  }
  findPath(sx, sz, tx, tz, maxIter = 0) {
    const s = this.nearestWalkable(sx, sz, 6), t = this.nearestWalkable(tx, tz, 14);
    if (!s || !t) return null;
    const si = this.idx(s.x, s.z), ti = this.idx(t.x, t.z);
    if (si === ti) return [{ x: t.x, z: t.z }];
    const cur = ++this.cur;
    const g = this.g, f = this.f, from = this.from, st = this.stamp, cl = this.closed, cost = this.cost, bl = this.block;
    const tI = ti % N, tJ = (ti / N) | 0;
    // đường xa: cho phép tìm nhiều ô hơn và ưu tiên hướng đích mạnh hơn (nhanh, đường vẫn hợp lý)
    const far = Math.hypot(t.x - s.x, t.z - s.z);
    if (!maxIter) maxIter = Math.min(400000, 40000 + far * 900);
    const W = far > 120 ? 1.35 : 1.05;
    const hfn = (k) => { const dx = Math.abs((k % N) - tI), dz = Math.abs(((k / N) | 0) - tJ); return (dx + dz) + (1.4142 - 2) * Math.min(dx, dz); };
    const heap = new Heap(f);
    st[si] = cur; g[si] = 0; f[si] = hfn(si); from[si] = -1; heap.push(si);
    let found = false, it = 0;
    const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
    while (heap.size && it++ < maxIter) {
      const k = heap.pop();
      if (cl[k] === cur) continue;
      cl[k] = cur;
      if (k === ti) { found = true; break; }
      const ki = k % N, kj = (k / N) | 0;
      for (const [dx, dz, dc] of DIRS) {
        const ni = ki + dx, nj = kj + dz;
        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const nk = nj * N + ni;
        const c = cost[nk];
        if (c === 0 || (bl[nk] && nk !== ti) || cl[nk] === cur) continue;
        if (dx && dz && (cost[kj * N + ni] === 0 || cost[nj * N + ki] === 0 || bl[kj * N + ni] || bl[nj * N + ki])) continue;
        const ng = g[k] + dc * c;
        if (st[nk] !== cur || ng < g[nk]) { st[nk] = cur; g[nk] = ng; f[nk] = ng + hfn(nk) * W; from[nk] = k; heap.push(nk); }
      }
    }
    if (!found) return null;
    const raw = [];
    for (let k = ti; k !== -1; k = from[k]) raw.push({ x: (k % N) - HALF + 0.5, z: ((k / N) | 0) - HALF + 0.5 });
    raw.reverse();
    raw[raw.length - 1] = { x: t.x, z: t.z };
    // làm mượt: bỏ các điểm trung gian thấy được nhau
    const out = [];
    let a = { x: sx, z: sz };
    let i = 0;
    while (i < raw.length) {
      let j = raw.length - 1;
      while (j > i && !this.los(a.x, a.z, raw[j].x, raw[j].z)) j--;
      out.push(raw[j]); a = raw[j]; i = j + 1;
    }
    return out;
  }
}
