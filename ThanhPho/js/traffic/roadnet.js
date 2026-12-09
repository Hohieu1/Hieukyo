// Mạng lưới đường cho AI: nạp g_<i>_<j>.json (do tools/hanoi/build_roads.py tạo) quanh người chơi.
// Cạnh = đoạn đường giữa hai nút giao; vỉa hè = đoạn đi bộ hai bên mỗi cạnh; nối = rẽ góc phố hoặc vạch sang đường.
const DATA = new URL('../../data/hanoi/', import.meta.url);
const url = (p) => (globalThis.ASSET_URLS && globalThis.ASSET_URLS['data/hanoi/' + p]) || new URL(p, DATA).href;

// tốc độ mong muốn (m/s) theo hạng đường: lớn → ngõ
export const RANK_SPEED = [15, 12.5, 11, 9.5, 7, 5, 4];

function poly(arr, from) {
  const n = (arr.length - from) >> 1;
  const px = new Float32Array(n), pz = new Float32Array(n), cum = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    px[k] = arr[from + 2 * k]; pz[k] = arr[from + 2 * k + 1];
    if (k) cum[k] = cum[k - 1] + Math.hypot(px[k] - px[k - 1], pz[k] - pz[k - 1]);
  }
  return { px, pz, cum, len: cum[n - 1] };
}

// điểm tại độ dài s trên đường gấp khúc → out {x, z, dx, dz}
export function pointAt(p, s, out) {
  const { px, pz, cum } = p, n = px.length;
  if (s <= 0) s = 0; else if (s >= p.len) s = p.len;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const L = cum[hi] - cum[lo] || 1, t = (s - cum[lo]) / L;
  const dx = (px[hi] - px[lo]) / L, dz = (pz[hi] - pz[lo]) / L;
  out.x = px[lo] + (px[hi] - px[lo]) * t; out.z = pz[lo] + (pz[hi] - pz[lo]) * t;
  out.dx = dx; out.dz = dz;
  return out;
}

export class RoadNet {
  constructor() {
    this.nodes = new Map();
    this.edges = new Map();
    this.lights = new Map();
    this.walks = new Map();
    this.stops = [];
    this.pois = [];
    this.loaded = new Map();     // "i_j" → 'loading' | 'ok' | 'none'
    this.version = 0;            // tăng mỗi lần nạp thêm ô
  }

  update(x, z, R = 1) {
    const ci = Math.floor(x / 1000), cj = Math.floor(z / 1000);
    const ps = [];
    for (let di = -R; di <= R; di++) for (let dj = -R; dj <= R; dj++) {
      const k = (ci + di) + '_' + (cj + dj);
      if (!this.loaded.has(k)) ps.push(this.load(ci + di, cj + dj));
    }
    return Promise.all(ps);
  }

  async load(i, j) {
    const k = i + '_' + j;
    this.loaded.set(k, 'loading');
    let d;
    try {
      const r = await fetch(url(`g_${i}_${j}.json`));
      if (!r.ok) { this.loaded.set(k, 'none'); return; }
      d = await r.json();
    } catch { this.loaded.set(k, 'none'); return; }
    for (const id in d.nodes) {
      const n = d.nodes[id];
      if (!this.nodes.has(+id)) this.nodes.set(+id, { id: +id, x: n[0], z: n[1], deg: n[2], edges: [] });
    }
    for (const e of d.edges) {
      const id = e[0];
      if (this.edges.has(id)) continue;
      const p = poly(e, 8);
      const E = { id, a: e[1], b: e[2], rank: e[3], one: e[4], w: e[5], la: e[6] || null, lb: e[7] || null, ...p, stops: [], cross: [] };
      this.edges.set(id, E);
      this.nodes.get(E.a)?.edges.push(id);
      if (E.b !== E.a) this.nodes.get(E.b)?.edges.push(id);
    }
    for (const l of d.lights) if (!this.lights.has(l[0])) this.lights.set(l[0], { id: l[0], x: l[1], z: l[2], off: (l[0] * 7.3) % 34 });
    for (const s of d.stops) {
      const st = { edge: s[0], s: s[1], side: s[2], x: s[3], z: s[4], name: s[5] || 'Điểm dừng xe buýt', waiting: [] };
      this.stops.push(st);
    }
    for (const w of d.walks) {
      if (this.walks.has(w[0])) continue;
      this.walks.set(w[0], { id: w[0], edge: w[1], side: w[2], ...poly(w, 3), links: [[], []] });
    }
    for (const l of d.links) {
      // [w1, đầu1, w2, đầu2, kiểu, cạnh]
      this.pendingLinks = this.pendingLinks || [];
      this.pendingLinks.push(l);
    }
    for (const p of d.pois) this.pois.push({ type: p[0], x: p[1], z: p[2], name: p[3] });
    this.loaded.set(k, 'ok');
    this.resolve();
    this.version++;
  }

  // gắn điểm dừng / nối vỉa hè khi cả hai phía đã nạp
  resolve() {
    for (const st of this.stops) {
      if (st.bound) continue;
      const e = this.edges.get(st.edge);
      if (e) { e.stops.push(st); st.bound = true; }
    }
    if (!this.pendingLinks) return;
    const keep = [];
    for (const l of this.pendingLinks) {
      const A = this.walks.get(l[0]), B = this.walks.get(l[2]);
      if (!A || !B) { keep.push(l); continue; }
      const via = l.length > 6 ? [l[6], l[7]] : null;
      const link = { to: B, end: l[3], type: l[4], edge: l[5], via };
      A.links[l[1]].push(link);
      B.links[l[3]].push({ to: A, end: l[1], type: l[4], edge: l[5], via });
      if (l[4] === 1) {
        // vạch sang đường: điểm giữa + nút gần nhất (để hỏi đèn)
        const ax = A.px[l[1] ? A.px.length - 1 : 0], az = A.pz[l[1] ? A.pz.length - 1 : 0];
        const bx = B.px[l[3] ? B.px.length - 1 : 0], bz = B.pz[l[3] ? B.pz.length - 1 : 0];
        const e = this.edges.get(l[5]);
        let node = null, light = null;
        if (e) {
          const na = this.nodes.get(e.a), nb = this.nodes.get(e.b);
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;
          const da = na ? Math.hypot(na.x - mx, na.z - mz) : 1e9, db = nb ? Math.hypot(nb.x - mx, nb.z - mz) : 1e9;
          node = da < db ? e.a : e.b; light = da < db ? e.la : e.lb;
          const c = { ax, az, bx, bz, edge: e, node, light, nearA: da < db };
          link.cross = c; B.links[l[3]][B.links[l[3]].length - 1].cross = c;
          e.cross.push(c);
        }
      }
    }
    this.pendingLinks = keep;
  }

  // các cạnh xe được phép đi vào từ nút n (hướng +1: a→b, −1: b→a)
  exits(n, maxRank = 6) {
    const N = this.nodes.get(n);
    const out = [];
    if (!N) return out;
    for (const id of N.edges) {
      const e = this.edges.get(id);
      if (!e || e.rank > maxRank) continue;
      if (e.a === n) out.push([e, 1]);
      if (e.b === n && !e.one) out.push([e, -1]);
    }
    return out;
  }

  // đường ngắn nhất (Dijkstra) từ nút `from` tới khi đi vào cạnh `target` theo hướng `tdir`; trả về [[cạnh, hướng]...]
  route(from, target, tdir, maxRank = 3, limit = 4000) {
    const start = tdir > 0 ? target.a : target.b;
    const dist = new Map([[from, 0]]), prev = new Map(), open = [[0, from]];
    let n = 0;
    while (open.length && n++ < limit) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;
      const [d, u] = open.splice(bi, 1)[0];
      if (d > (dist.get(u) ?? Infinity)) continue;
      if (u === start) {
        const path = [[target, tdir]];
        let v = u;
        while (prev.has(v)) { const [e, dir, p] = prev.get(v); path.unshift([e, dir]); v = p; }
        return path;
      }
      for (const [e, dir] of this.exits(u, maxRank)) {
        const w = dir > 0 ? e.b : e.a, nd = d + e.len;
        if (nd < (dist.get(w) ?? Infinity)) { dist.set(w, nd); prev.set(w, [e, dir, u]); open.push([nd, w]); }
      }
    }
    return null;
  }

  // khoảng lùi vạch dừng trước nút n: nửa bề rộng đường cắt ngang lớn nhất + 1,5 m
  stopBack(n, self) {
    const N = this.nodes.get(n);
    if (!N || N.deg < 3) return 0;
    let w = 0;
    for (const id of N.edges) { if (id === self) continue; const e = this.edges.get(id); if (e && e.w > w) w = e.w; }
    return w / 2 + 1.5;
  }
}
