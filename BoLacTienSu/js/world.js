// Thế giới rộng 1152×1152: địa hình nhiều vùng (đồng bằng, rừng, dãy núi tuyết), 5 con sông, nhiều hồ, biển phía nam,
// thác nước, rừng cây kiểu thật, đá, bụi quả, cỏ, hang động, di tích, các bộ lạc khác.
// Mọi thứ chia theo vùng (chunk) để chỉ vẽ phần ở gần camera — chạy được trên điện thoại.
import * as THREE from 'three';
import { makeNoise2D, mulberry32, clamp, lerp, smoothstep } from './noise.js';
import { patchFOW, FOW } from './fow.js';
import { mergeParts, P } from './geo.js';
import { WORLD, HALF, CS, CHUNK } from './config.js';
import { Forest, buildBush, foliageMat } from './trees.js';
import { HOSTILE_TRIBES, HOSTILE_PAINT } from './data.js';

export { WORLD, HALF };
export const WATER_Y = 0;
export const WATERFALL = { x: 40, z: -67 };
const NCH = WORLD / CHUNK;

// ---------------- Địa lý: sông, hồ, biển ----------------
function distToSeg(px, pz, s) {
  const dx = s.bx - s.ax, dz = s.bz - s.az;
  const t = clamp(((px - s.ax) * dx + (pz - s.az) * dz) / (dx * dx + dz * dz), 0, 1);
  const x = s.ax + dx * t - px, z = s.az + dz * t - pz;
  return Math.sqrt(x * x + z * z);
}
function meander(start, end, step, amp, r) {
  const pts = [start.slice()];
  let [x, z] = start;
  const ph = r() * 10, ph2 = r() * 10;
  for (let i = 0; i < 200; i++) {
    const dx = end[0] - x, dz = end[1] - z, d = Math.hypot(dx, dz);
    if (d < step * 1.2) break;
    const a = Math.atan2(dz, dx) + (Math.sin(i * 0.55 + ph) * 0.6 + Math.sin(i * 1.3 + ph2) * 0.3) * amp;
    x += Math.cos(a) * step; z += Math.sin(a) * step;
    pts.push([x, z]);
  }
  pts.push(end.slice());
  return pts;
}
export function makeGeography(seed) {
  const r = mulberry32(seed + 11);
  const lakes = [
    { x: 40, z: -52, r: 15 }, { x: 330, z: -330, r: 24 }, { x: -380, z: -180, r: 28 },
    { x: 190, z: 200, r: 18 }, { x: -210, z: 300, r: 20 }, { x: 430, z: 120, r: 16 }, { x: -60, z: -330, r: 14 },
  ];
  const orig = [[40, -40], [35, -22], [31, -2], [34, 18], [27, 40], [12, 60], [-4, 82], [-12, 104], [-14, 132]];
  const r0 = orig.concat(meander([-14, 132], [-70, 540], 24, 0.9, r).slice(1));
  const r1 = meander([330, -306], [250, 540], 24, 0.9, r);
  const r2 = meander([-380, -152], [-320, 540], 24, 0.9, r);
  const r3 = meander([520, -80], r1[Math.floor(r1.length * 0.45)], 24, 0.8, r);
  const r4 = meander([-140, -540], [-372, -206], 24, 0.8, r);
  const r5 = meander([-60, -316], [-150, -120], 22, 0.7, r);  // từ hồ nhỏ phía bắc chảy về tây nam
  const rivers = [r0, r1, r2, r3, r4, r5];
  // bản đồ mở rộng: sông cũ chảy tiếp ra biển mới, thêm hồ và sông ở vùng xa (vùng cũ giữ nguyên)
  if (HALF > 600) {
    for (const rv of [r0, r1, r2]) { const e = rv[rv.length - 1]; rv.push(...meander(e, [e[0] * 1.15, HALF + 30], 24, 0.8, r).slice(1)); }
    lakes.push({ x: -700, z: -560, r: 30 }, { x: 690, z: -630, r: 26 }, { x: -740, z: 430, r: 24 }, { x: 740, z: 360, r: 28 }, { x: 110, z: -720, r: 22 }, { x: 560, z: 40, r: 20 }, { x: -620, z: -40, r: 22 });
    // thêm hồ khắp nơi: chỗ uống nước cho muông thú, nhà của cá sấu
    lakes.push(...[[-375, -471, 18], [-81, -500, 18], [132, -281, 19], [-505, 302, 17], [-279, 8, 23], [97, 439, 17], [-250, -239, 24], [-212, -598, 23],
      [52, 152, 21], [-407, 455, 16], [391, 318, 16], [445, -183, 23], [-471, -335, 16], [601, -174, 23]].map(([x, z, r]) => ({ x, z, r })));
    rivers.push(meander([-676, -545], [-404, -196], 24, 0.8, r), meander([668, -616], [352, -342], 24, 0.8, r), meander([106, -698], [-48, -340], 22, 0.8, r),
      meander([740, 388], [720, HALF + 30], 24, 0.8, r), meander([-740, 454], [-700, HALF + 30], 24, 0.8, r), meander([-598, -40], [-404, -170], 22, 0.7, r));
  }
  const segs = [];
  for (const rv of rivers) for (let i = 0; i < rv.length - 1; i++) {
    const s = { ax: rv[i][0], az: rv[i][1], bx: rv[i + 1][0], bz: rv[i + 1][1] };
    s.x0 = Math.min(s.ax, s.bx) - 14; s.x1 = Math.max(s.ax, s.bx) + 14; s.z0 = Math.min(s.az, s.bz) - 14; s.z1 = Math.max(s.az, s.bz) + 14;
    segs.push(s);
  }
  // lưới tra cứu đoạn sông theo ô 64 đơn vị
  const GC = 64, GN = WORLD / GC, grid = Array.from({ length: GN * GN }, () => []);
  for (const s of segs) {
    for (let j = Math.max(0, Math.floor((s.z0 + HALF) / GC)); j <= Math.min(GN - 1, Math.floor((s.z1 + HALF) / GC)); j++)
      for (let i = Math.max(0, Math.floor((s.x0 + HALF) / GC)); i <= Math.min(GN - 1, Math.floor((s.x1 + HALF) / GC)); i++) grid[j * GN + i].push(s);
  }
  // chỗ lội qua sông: cách nhau ~85 đơn vị dọc mỗi sông
  const fords = [[32.5, 8], [5, 70]];
  rivers.forEach((rv, ri) => {
    let acc = ri === 0 ? -40 : 30;
    for (let i = (ri === 0 ? orig.length - 1 : 0); i < rv.length - 1; i++) {
      const L = Math.hypot(rv[i + 1][0] - rv[i][0], rv[i + 1][1] - rv[i][1]);
      acc += L;
      if (acc > 85 && rv[i + 1][1] < 400 + (HALF - 576) * 0.75) { fords.push([rv[i + 1][0], rv[i + 1][1]]); acc = 0; }
    }
  });
  const N = makeNoise2D(seed + 3);
  return {
    lakes, rivers, fords,
    riverDist(x, z) {
      const i = Math.floor((x + HALF) / GC), j = Math.floor((z + HALF) / GC);
      if (i < 0 || j < 0 || i >= GN || j >= GN) return 1e9;
      let d = 1e9;
      for (const s of grid[j * GN + i]) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) d = Math.min(d, distToSeg(x, z, s));
      return d;
    },
    coast(x) { return 430 + (HALF - 576) * 0.75 + N.fbm(x * 0.004 + 9.3, 0.5, 3) * 70; },
  };
}

export function createHeightFn(seed, geo) {
  const N = makeNoise2D(seed);
  const N2 = makeNoise2D(seed + 77);
  const N3 = makeNoise2D(seed + 151);
  function h(x, z) {
    const n = N.fbm(x * 0.014, z * 0.014, 4);
    let y = 2.2 + n * 5.5;
    const d0 = Math.hypot(x, z);
    const dr = geo.riverDist(x, z);
    let lakeK = 1;
    for (const L of geo.lakes) { const dl = Math.hypot(x - L.x, z - L.z); if (dl < L.r + 70) lakeK = Math.min(lakeK, smoothstep(L.r + 5, L.r + 70, dl)); }
    const coast = geo.coast(x), sea = smoothstep(coast - 30, coast + 22, z);
    // núi quanh làng khởi đầu (giữ nguyên địa hình cũ)
    const local = 1 - smoothstep(150, 230, Math.max(Math.abs(x), Math.abs(z)));
    let mt = 0;
    if (local > 0) mt = Math.max(smoothstep(-52, -92, z), smoothstep(-58, -100, x) * 0.9, smoothstep(80, 112, x) * 0.6) * local;
    // các dãy núi lớn ở vùng xa, chừa thung lũng cho sông hồ
    const M = N3.fbm(x * 0.0022 + 3.1, z * 0.0022 - 7.7, 4);
    const mm = smoothstep(0.04, 0.3, M) * smoothstep(170, 260, d0) * smoothstep(12, 70, dr) * lakeK * (1 - sea);
    const big = Math.max(mt, mm);
    if (big > 0) y += big * (8 + N2.ridged(x * 0.025, z * 0.025, 4) * (26 + 16 * mm));
    // đồi nhỏ
    y += Math.max(0, N2.fbm(x * 0.04 + 50, z * 0.04, 3)) * 5;
    // vùng làng bằng phẳng
    y = lerp(1.3 + n * 0.5, y, smoothstep(16, 42, d0));
    // rìa bản đồ: núi cao (bắc, đông, tây), biển (nam)
    y += smoothstep(HALF - 70, HALF - 12, Math.max(Math.abs(x), -z)) * 34 * (1 - sea);
    y = lerp(y, -6 + N.noise(x * 0.02, z * 0.02) * 1.5, sea);
    // hồ
    for (const L of geo.lakes) { const dl = Math.hypot(x - L.x, z - L.z); if (dl < L.r + 11) y = lerp(-3.2, y, smoothstep(L.r - 6, L.r + 9, dl)); }
    // sông
    if (dr < 12) {
      let bed = -2.0 - N.noise(x * 0.1, z * 0.1) * 0.4;
      for (const f of geo.fords) { const df = Math.hypot(x - f[0], z - f[1]); if (df < 11) bed = lerp(-0.2, bed, smoothstep(6.5, 11, df)); }
      y = lerp(bed, y, smoothstep(3.2, 10, dr));
    }
    return y;
  }
  return h;
}

// Bảng băm theo ô để tìm nhanh cây / đá / bụi / bờ nước gần một điểm
class SpatialHash {
  constructor(cell) { this.cell = cell; this.n = Math.ceil(WORLD / cell); this.b = new Map(); }
  key(x, z) { return clamp(Math.floor((z + HALF) / this.cell), 0, this.n - 1) * this.n + clamp(Math.floor((x + HALF) / this.cell), 0, this.n - 1); }
  add(o) { const k = this.key(o.x, o.z); let a = this.b.get(k); if (!a) this.b.set(k, (a = [])); a.push(o); }
  query(x, z, r, fn) {
    const c = this.cell, n = this.n;
    const i0 = clamp(Math.floor((x - r + HALF) / c), 0, n - 1), i1 = clamp(Math.floor((x + r + HALF) / c), 0, n - 1);
    const j0 = clamp(Math.floor((z - r + HALF) / c), 0, n - 1), j1 = clamp(Math.floor((z + r + HALF) / c), 0, n - 1);
    const r2 = r * r;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const a = this.b.get(j * n + i);
      if (a) for (const o of a) if ((o.x - x) ** 2 + (o.z - z) ** 2 <= r2) fn(o);
    }
  }
}

// Nhiều InstancedMesh, mỗi vùng một cái (để camera chỉ vẽ vùng gần)
class Chunked {
  constructor(scene, geo, mat, items, o = {}) {
    const lists = Array.from({ length: NCH * NCH }, () => []);
    for (const it of items) { const c = chunkOf(it.x, it.z); it.ch = c; it.ci = lists[c].length; lists[c].push(it); }
    this.maxD = o.maxD || 300; this.shadow = !!o.shadow; this.geo = geo; this.far = o.far; this.lodD = o.lodD || 0;
    this.chunks = lists.map((list, c) => {
      if (!list.length) return null;
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      m.castShadow = !!o.shadow; m.receiveShadow = !!o.receive;
      scene.add(m);
      return { mesh: m, list, cx: (c % NCH) * CHUNK - HALF + CHUNK / 2, cz: Math.floor(c / NCH) * CHUNK - HALF + CHUNK / 2 };
    });
  }
  set(it, M) { const ch = this.chunks[it.ch]; ch.mesh.setMatrixAt(it.ci, M); ch.mesh.instanceMatrix.needsUpdate = true; }
  color(it, c) { this.chunks[it.ch].mesh.setColorAt(it.ci, c); }
  finish() { for (const ch of this.chunks) if (ch) { ch.mesh.computeBoundingSphere(); if (ch.mesh.instanceColor) ch.mesh.instanceColor.needsUpdate = true; } }
  // ẩn vùng xa; chỉ vùng gần tâm nhìn mới đổ bóng
  frame(cam, fogFar, tg) {
    const d = Math.min(this.maxD, fogFar) + CHUNK * 0.75;
    for (const ch of this.chunks) if (ch) {
      const dc = Math.hypot(ch.cx - cam.x, ch.cz - cam.z);
      ch.mesh.visible = dc < d;
      if (this.far) { const g = dc > this.lodD + CHUNK * 0.71 ? this.far : this.geo; if (ch.mesh.geometry !== g) ch.mesh.geometry = g; }   // vùng xa dùng bản ít tam giác
      if (this.shadow) ch.mesh.castShadow = Math.hypot(ch.cx - tg.x, ch.cz - tg.z) < CHUNK * 0.71 + 50; }
  }
}
function chunkOf(x, z) {
  const i = clamp(Math.floor((x + HALF) / CHUNK), 0, NCH - 1), j = clamp(Math.floor((z + HALF) / CHUNK), 0, NCH - 1);
  return j * NCH + i;
}

const _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _V = new THREE.Vector3(), _S = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);

export class World {
  constructor(scene, seed = 1337, low = false, renderer = null) {
    this.scene = scene; this.low = low; this.seed = seed; this.renderer = renderer;
    this.rand = mulberry32(seed);
    this.geo = makeGeography(seed);
    this.heightFn = createHeightFn(seed, this.geo);
    this.noise = makeNoise2D(seed + 5);
    this.moist = makeNoise2D(seed + 31);
    this.G = WORLD / CS;
    this.trees = []; this.rocks = []; this.bushes = [];
    this.pois = [];
    this.time = 0;
    this.grassChunks = new Map();
  }
  // Dựng thế giới từng bước (để thanh tải game chạy được)
  async build(progress = () => {}) {
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const W = this.G + 1;
    this.hgrid = new Float32Array(W * W);
    for (let j = 0; j < W; j++) {
      for (let i = 0; i < W; i++) this.hgrid[j * W + i] = this.heightFn(i * CS - HALF, j * CS - HALF);
      if (j % 96 === 0) { progress(j / W * 0.3, 'Đang dựng núi non, sông suối…'); await tick(); }
    }
    progress(0.32, 'Đang phủ đất đá, cỏ cây…'); await tick();
    this.buildTerrain();
    progress(0.45, 'Đang đổ nước sông hồ, biển…'); await tick();
    this.buildWater();
    this.buildWaterfall();
    progress(0.5, 'Đang trồng rừng…'); await tick();
    this.forest = new Forest(this.scene, this.renderer, this.low);
    await this.scatter(progress, tick);
    progress(0.78, 'Đang tìm hang động, di tích…'); await tick();
    this.buildPOIs();
  }

  // Độ cao nội suy song tuyến
  h(x, z) {
    const G = this.G, gx = clamp((x + HALF) / CS, 0, G - 0.001), gz = clamp((z + HALF) / CS, 0, G - 0.001);
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, W = G + 1, g = this.hgrid;
    const a = g[j * W + i], b = g[j * W + i + 1], c = g[(j + 1) * W + i], d = g[(j + 1) * W + i + 1];
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
  }
  slope(x, z) {
    const e = 1;
    return Math.hypot(this.h(x + e, z) - this.h(x - e, z), this.h(x, z + e) - this.h(x, z - e)) / (2 * e);
  }
  inBounds(x, z, m = 6) { return Math.abs(x) < HALF - m && Math.abs(z) < HALF - m; }
  // Tìm điểm chạm đất của tia (đi từng bước rồi chia đôi)
  raycast(ray, maxD = 900) {
    const o = ray.origin, d = ray.direction;
    let prev = 0, t = 0, step = 1.5;
    for (let k = 0; k < 800 && t < maxD; k++) {
      t += step;
      const x = o.x + d.x * t, z = o.z + d.z * t, y = o.y + d.y * t;
      if (Math.abs(x) > HALF || Math.abs(z) > HALF) { if (d.y >= 0) return null; continue; }
      if (y <= Math.max(this.h(x, z), WATER_Y - 0.2)) {
        let a = prev, b = t;
        for (let s = 0; s < 10; s++) { const m = (a + b) / 2; const yy = o.y + d.y * m, xx = o.x + d.x * m, zz = o.z + d.z * m; if (yy <= Math.max(this.h(xx, zz), WATER_Y - 0.2)) b = m; else a = m; }
        return new THREE.Vector3(o.x + d.x * b, o.y + d.y * b, o.z + d.z * b);
      }
      prev = t; step = Math.min(4, 1.5 + t * 0.01);
    }
    return null;
  }

  // ---------------- Địa hình theo vùng, 2 mức chi tiết ----------------
  forestDensity(x, z) {
    const n = this.noise.fbm(x * 0.022 + 100, z * 0.022 - 40, 4);
    const m = this.moist.fbm(x * 0.003, z * 0.003, 3);      // vùng ẩm: rừng rậm; vùng khô: đồng cỏ thưa cây
    const d0 = Math.hypot(x, z);
    return clamp(n + 0.12 + m * 0.45, 0, 1) * smoothstep(22, 34, d0);
  }
  buildTerrain() {
    const W = this.G + 1, n = W * W, g = this.hgrid;
    const col = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    const c = new THREE.Color();
    const grass = new THREE.Color('#5d9a3a'), grass2 = new THREE.Color('#87b04a'), dry = new THREE.Color('#a8a554'), forest = new THREE.Color('#3b6e2a');
    const sand = new THREE.Color('#d4c08a'), mud = new THREE.Color('#7a6446'), rock = new THREE.Color('#857d72'), rock2 = new THREE.Color('#5f5a55'), snow = new THREE.Color('#f2f4f7');
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i, x = i * CS - HALF, z = j * CS - HALF, y = g[k];
      const hl = g[j * W + Math.max(0, i - 1)], hr = g[j * W + Math.min(W - 1, i + 1)], hd = g[Math.max(0, j - 1) * W + i], hu = g[Math.min(W - 1, j + 1) * W + i];
      const sx = (hr - hl) / (2 * CS), sz = (hu - hd) / (2 * CS), s = Math.hypot(sx, sz);
      _V.set(-sx, 1, -sz).normalize(); nor[k * 3] = _V.x; nor[k * 3 + 1] = _V.y; nor[k * 3 + 2] = _V.z;
      const nn = this.noise.fbm(x * 0.08, z * 0.08, 3);
      const fd = this.forestDensity(x, z), m = this.moist.fbm(x * 0.003, z * 0.003, 3);
      c.copy(grass).lerp(grass2, clamp(0.5 + nn * 1.2, 0, 1));
      c.lerp(dry, clamp(-m * 1.6, 0, 0.6));
      c.lerp(forest, clamp(fd * 2.2, 0, 0.85));
      if (Math.hypot(x, z) < 20) c.lerp(mud, 0.18 + clamp(nn, 0, 0.3));
      if (y < 0.9) c.lerp(sand, smoothstep(0.9, 0.2, y));
      if (y < -0.4) c.lerp(mud, smoothstep(-0.4, -1.6, y));
      const rk = Math.max(smoothstep(0.55, 1.0, s), smoothstep(11, 16, y));
      if (rk > 0) c.lerp(rk > 0.5 && nn > 0 ? rock2 : rock, rk);
      if (y > 25) c.lerp(snow, smoothstep(25, 30, y + nn * 3) * (1 - smoothstep(1.0, 1.6, s)));
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    // kết cấu chi tiết lặp lại (hạt đất, cỏ nhỏ) để mặt đất nhìn gần không bị phẳng lì
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const ctx = cv.getContext('2d'), r = mulberry32(5);
    ctx.fillStyle = '#e6e6e6'; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const v = 170 + r() * 85; ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3); }
    for (let i = 0; i < 500; i++) { const v = 200 + r() * 55; ctx.strokeStyle = `rgba(${v},${v + 10},${v - 30},0.6)`; ctx.lineWidth = 1; const x = r() * 256, y = r() * 256; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 5); ctx.stroke(); }
    const det = new THREE.CanvasTexture(cv);
    det.wrapS = det.wrapT = THREE.RepeatWrapping; det.colorSpace = THREE.SRGBColorSpace; det.anisotropy = 4;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: det });
    patchFOW(mat);
    this.terrainMat = mat;
    this.terrain = new THREE.Group(); this.terrain.name = 'terrain';
    this.tchunks = [];
    const per = CHUNK / CS;
    // chỉ số tam giác cho 2 mức chi tiết (dùng chung cho mọi vùng) + váy che khe nối giữa các vùng
    const mkIndex = (step) => {
      const idx = [], V = per + 1, rowV = (a, b) => b * V + a;
      for (let b = 0; b < per; b += step) for (let a = 0; a < per; a += step) {
        const p0 = rowV(a, b), p1 = rowV(a + step, b), p2 = rowV(a, b + step), p3 = rowV(a + step, b + step);
        idx.push(p0, p2, p1, p1, p2, p3);
      }
      // váy: các đỉnh biên lặp lại bên dưới, đánh số sau lưới chính
      const ring = this.ringIdx(per);
      for (let s = 0; s < ring.length; s += step) {
        const a = ring[s], b = ring[(s + step) % ring.length], sa = V * V + s, sb = V * V + ((s + step) % ring.length);
        idx.push(a, sa, b, b, sa, sb, a, b, sa, b, sb, sa);
      }
      return new THREE.BufferAttribute(new Uint16Array(idx), 1);
    };
    this.tIdx = [mkIndex(1), mkIndex(2)];
    for (let cj = 0; cj < NCH; cj++) for (let ci = 0; ci < NCH; ci++) {
      const V = per + 1, ring = this.ringIdx(per), nv = V * V + ring.length;
      const pos = new Float32Array(nv * 3), cn = new Float32Array(nv * 3), cc = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
      const put = (o, gi, gj, drop) => {
        const k = gj * W + gi, x = gi * CS - HALF, z = gj * CS - HALF;
        pos[o * 3] = x; pos[o * 3 + 1] = g[k] - drop; pos[o * 3 + 2] = z;
        for (let q = 0; q < 3; q++) { cn[o * 3 + q] = nor[k * 3 + q]; cc[o * 3 + q] = col[k * 3 + q]; }
        uv[o * 2] = x / 7; uv[o * 2 + 1] = z / 7;
      };
      for (let b = 0; b < V; b++) for (let a = 0; a < V; a++) put(b * V + a, ci * per + a, cj * per + b, 0);
      ring.forEach((ri, s) => put(V * V + s, ci * per + (ri % V), cj * per + Math.floor(ri / V), 4));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(cn, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(cc, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(this.tIdx[0]);
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true; m.matrixAutoUpdate = false;
      this.terrain.add(m);
      this.tchunks.push({ mesh: m, cx: ci * CHUNK - HALF + CHUNK / 2, cz: cj * CHUNK - HALF + CHUNK / 2, lod: 0 });
    }
    this.scene.add(this.terrain);
  }
  ringIdx(per) {
    if (this._ring) return this._ring;
    const V = per + 1, r = [];
    for (let a = 0; a < per; a++) r.push(a);
    for (let b = 0; b < per; b++) r.push(b * V + per);
    for (let a = per; a > 0; a--) r.push(per * V + a);
    for (let b = per; b > 0; b--) r.push(b * V);
    return (this._ring = r);
  }

  buildWater() {
    const W = this.G + 1, data = new Uint8Array(W * W);
    for (let k = 0; k < W * W; k++) data[k] = clamp(Math.round((-this.hgrid[k] / 4) * 255), 0, 255);
    const depthTex = new THREE.DataTexture(data, W, W, THREE.RedFormat, THREE.UnsignedByteType);
    depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter; depthTex.needsUpdate = true;
    this.waterUniforms = {
      uTime: { value: 0 }, uDepth: { value: depthTex }, uFow: FOW.uniform,
      uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3) }, uLight: { value: 1 },
      uSky: { value: new THREE.Color('#9ccbe8') },
      fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms, transparent: true, depthWrite: false,
      vertexShader: `
        uniform float uTime; varying vec2 vUv; varying vec3 vW; varying float vFogD;
        void main(){
          vec3 p = position;
          vec4 w = modelMatrix*vec4(p,1.0);
          w.y += sin(w.x*0.35+uTime*1.3)*0.05 + cos(w.z*0.3+uTime*1.1)*0.05;
          vW = w.xyz; vUv = w.xz/${WORLD.toFixed(1)}+0.5;
          vec4 mv = viewMatrix*w; vFogD = -mv.z; gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: `
        uniform float uTime, uLight; uniform sampler2D uDepth, uFow; uniform vec3 uSunDir, uSky, fogColor; uniform float fogNear, fogFar;
        varying vec2 vUv; varying vec3 vW; varying float vFogD;
        float hsh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y);}
        void main(){
          float d = texture2D(uDepth, vUv).r;
          vec2 q = vW.xz*0.45;
          float w1 = vn(q+vec2(uTime*0.4,uTime*0.25)), w2 = vn(q*1.7-vec2(uTime*0.3,uTime*0.5));
          vec3 n = normalize(vec3((w1-0.5)*0.5,1.0,(w2-0.5)*0.5));
          vec3 shallow = vec3(0.24,0.62,0.62), deep = vec3(0.04,0.2,0.36);
          vec3 col = mix(shallow, deep, smoothstep(0.02,0.9,d));
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0-max(dot(V,n),0.0),3.0);
          col = mix(col, uSky, fres*0.55);
          vec3 H = normalize(V+normalize(uSunDir));
          col += pow(max(dot(n,H),0.0),120.0)*vec3(1.0,0.95,0.8)*1.4*uLight;
          float foam = smoothstep(0.07,0.0,d) * step(0.45, vn(vW.xz*1.6+uTime*0.6));
          col = mix(col, vec3(0.95), foam*0.7);
          col *= mix(0.25, 1.0, uLight);
          float a = mix(0.55, 0.92, smoothstep(0.0,0.4,d));
          float ex = texture2D(uFow, vUv).r;
          col = mix(vec3(0.78,0.8,0.83)*mix(0.3,1.0,uLight), col, smoothstep(0.15,0.85,ex));
          float fg = smoothstep(fogNear, fogFar, vFogD);
          gl_FragColor = vec4(mix(col, fogColor, fg), a);
        }`,
    });
    // lưới nước theo vùng (chỉ vùng có nước), dùng chung một material
    this.waterChunks = [];
    const wg = new THREE.PlaneGeometry(CHUNK, CHUNK, 24, 24); wg.rotateX(-Math.PI / 2);
    for (let cj = 0; cj < NCH; cj++) for (let ci = 0; ci < NCH; ci++) {
      const x0 = ci * CHUNK - HALF, z0 = cj * CHUNK - HALF;
      let wet = false;
      for (let z = z0; z <= z0 + CHUNK && !wet; z += 4) for (let x = x0; x <= x0 + CHUNK; x += 4) if (this.h(x, z) < 0.05) { wet = true; break; }
      if (!wet) continue;
      const m = new THREE.Mesh(wg, mat);
      m.position.set(x0 + CHUNK / 2, WATER_Y, z0 + CHUNK / 2);
      m.renderOrder = 2;
      this.scene.add(m);
      this.waterChunks.push({ mesh: m, cx: m.position.x, cz: m.position.z });
    }
    this.waterMat = mat;
    // Các điểm ven bờ để lấy nước
    this.shorePoints = [];
    this.shoreHash = new SpatialHash(32);
    for (let z = -HALF + 8; z <= HALF - 8; z += 2) for (let x = -HALF + 8; x <= HALF - 8; x += 2) {
      const y = this.h(x, z);
      if (y > 0.05 && y < 1.1 && this.slope(x, z) < 0.65) {
        let wet = false;
        for (const [dx, dz] of [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) if (this.h(x + dx, z + dz) < -0.3) wet = true;
        if (wet) { const p = { x, z }; this.shorePoints.push(p); this.shoreHash.add(p); }
      }
    }
  }

  buildWaterfall() {
    const top = new THREE.Vector3(WATERFALL.x, 0, WATERFALL.z);
    let ty = 0;
    for (let k = 0; k < 20; k++) ty = Math.max(ty, this.h(top.x, top.z - k * 0.5));
    top.y = Math.min(ty, 16);
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push(new THREE.Vector3(top.x, lerp(top.y + 0.3, -0.2, t), top.z + 1.2 + Math.pow(t, 0.7) * 6.5));
    }
    const width = 5.5, geo = new THREE.BufferGeometry();
    const v = [], uv = [], idx = [];
    pts.forEach((p, i) => {
      const w = width * (1 + i / 40);
      v.push(p.x - w / 2, p.y, p.z, p.x + w / 2, p.y, p.z);
      uv.push(0, i / 16, 1, i / 16);
      if (i < 16) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    });
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.fallUniforms = { uTime: { value: 0 }, uLight: { value: 1 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.fallUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `uniform float uTime,uLight; varying vec2 vUv;
        float hsh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
        float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y);}
        void main(){
          float s = vn(vec2(vUv.x*14.0, vUv.y*6.0 - uTime*3.5)) * 0.6 + vn(vec2(vUv.x*30.0, vUv.y*12.0 - uTime*5.0))*0.4;
          vec3 c = mix(vec3(0.45,0.72,0.82), vec3(0.97), smoothstep(0.35,0.8,s));
          float edge = smoothstep(0.0,0.12,vUv.x)*smoothstep(1.0,0.88,vUv.x);
          gl_FragColor = vec4(c*mix(0.3,1.0,uLight), (0.55+0.4*s)*edge);
        }`,
    });
    const fall = new THREE.Mesh(geo, mat);
    fall.renderOrder = 3;
    this.scene.add(fall);
    this.waterfallMesh = fall;
    const n = 90, mp = new Float32Array(n * 3);
    this.mistSeeds = new Float32Array(n);
    for (let i = 0; i < n; i++) this.mistSeeds[i] = Math.random();
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    this.mist = new THREE.Points(mg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.9, transparent: true, opacity: 0.55, depthWrite: false }));
    this.mist.frustumCulled = false;
    this.mistBase = pts[16].clone();
    this.scene.add(this.mist);
  }

  update(dt, light) {
    this.time += dt;
    this.waterUniforms.uTime.value = this.time;
    this.fallUniforms.uTime.value = this.time;
    this.fallUniforms.uLight.value = light;
    if (this.mist.visible) {
      const p = this.mist.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const s = this.mistSeeds[i], t = (this.time * 0.6 + s) % 1;
        const a = s * 40;
        p.setXYZ(i, this.mistBase.x + Math.cos(a) * (1 + t * 3), t * 2.5, this.mistBase.z + Math.sin(a) * (0.6 + t * 2) - 0.5);
      }
      p.needsUpdate = true;
      this.mist.material.opacity = 0.5 * light + 0.1;
    }
    if (this.regrowQueue && this.regrowQueue.length) this.updateRegrow(dt);
  }

  // Mỗi khung hình: ẩn vùng xa, đổi mức chi tiết địa hình, chọn cây chi tiết gần camera, cỏ quanh camera
  frame(camera, target, dist, fogFar) {
    const cp = camera.position;
    const reach = fogFar + CHUNK * 0.75;
    for (const t of this.tchunks) {
      const d = Math.hypot(t.cx - cp.x, t.cz - cp.z);
      t.mesh.visible = d < reach;
      const lod = d > (this.low ? 220 : 300) ? 1 : 0;
      if (lod !== t.lod) { t.lod = lod; t.mesh.geometry.setIndex(this.tIdx[lod]); }
    }
    for (const w of this.waterChunks) w.mesh.visible = Math.hypot(w.cx - cp.x, w.cz - cp.z) < reach;
    this.forest.frame(target, cp, dist, fogFar, (x, z, r, fn) => this.treeHash.query(x, z, r, fn));
    this.rockC.frame(cp, fogFar, target); this.bushC.frame(cp, fogFar, target); this.berryC.frame(cp, fogFar, target);
    this.updateGrass(target);
  }

  // ---------- Rừng, đá, bụi quả, cỏ ----------
  async scatter(progress, tick) {
    const R = this.rand;
    const treeSpots = [], rockSpots = [], bushSpots = [];
    const area = (WORLD - 16) ** 2 / (240 * 240);    // so với bản đồ cũ
    const nT = Math.round(9000 * area * (this.low ? 0.75 : 1));
    for (let k = 0; k < nT; k++) {
      const x = (R() - 0.5) * (WORLD - 16), z = (R() - 0.5) * (WORLD - 16);
      const y = this.h(x, z);
      if (y < 0.7 || y > 22) continue;
      const s = this.slope(x, z);
      if (s > 0.75) continue;
      const fd = this.forestDensity(x, z);
      if (Math.hypot(x - WATERFALL.x, z - WATERFALL.z) < 9) continue;
      if (fd > 0.08 && R() < fd * 1.6) treeSpots.push([x, z, y, fd]);
      else if (R() < 0.05 && Math.hypot(x, z) > 24) treeSpots.push([x, z, y, 0.05]);
      if (k % 40000 === 0) { progress(0.5 + (k / nT) * 0.15, 'Đang trồng rừng…'); await tick(); }
    }
    for (let k = 0; k < 1400 * area; k++) {
      const x = (R() - 0.5) * (WORLD - 16), z = (R() - 0.5) * (WORLD - 16);
      const y = this.h(x, z), s = this.slope(x, z);
      if (y < 0.5 || Math.hypot(x, z) < 21) continue;
      const mountain = y > 9 || s > 0.5;
      if (R() < (mountain ? 0.5 : 0.07)) rockSpots.push([x, z, y]);
      // tảng đá lớn rải trên đồng cỏ, ven rừng: chỗ nấp rình mồi
      else if (!mountain && y < 14 && R() < 0.1) rockSpots.push([x, z, y, undefined, 1]);
    }
    for (let k = 0; k < 2200 * area; k++) {
      const x = (R() - 0.5) * (WORLD - 20), z = (R() - 0.5) * (WORLD - 20);
      const y = this.h(x, z), fd = this.forestDensity(x, z);
      if (y < 0.8 || y > 14 || this.slope(x, z) > 0.5 || Math.hypot(x, z) < 19) continue;
      if (fd > 0.02 && fd < 0.4 && R() < 0.45) bushSpots.push([x, z, y]);
      else if (R() < 0.08) bushSpots.push([x, z, y]);   // bụi lẻ giữa đồng cỏ
    }
    // Mỏ khoáng sản: đồng và sắt ở chân núi (5 mỏ gần làng như cũ + nhiều mỏ ở vùng xa)
    const ore = (cx, cz, n, type) => {
      for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2, r = R() * 6;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = this.h(x, z);
        if (y < 0.5) continue;
        rockSpots.push([x, z, y, type]);
      }
    };
    // đá lửa: vài bãi gần làng để rèn giáo đá sớm, thêm nhiều bãi trên đồi khắp nơi
    const nearSpot = (r0, r1, y0, y1) => {
      for (let k = 0; k < 400; k++) {
        const a = R() * 6.28, r = r0 + R() * (r1 - r0), x = Math.cos(a) * r, z = Math.sin(a) * r, y = this.h(x, z);
        if (y > y0 && y < y1 && this.slope(x, z) < 0.6) return [x, z];
      }
      return null;
    };
    for (const [a, b] of [[30, 60], [45, 80], [60, 110]]) { const p = nearSpot(a, b, 0.8, 12); if (p) ore(p[0], p[1], 5, 'flint'); }
    { const p = nearSpot(70, 120, 4, 20); if (p) ore(p[0], p[1], 4, 'gold'); }
    const extra = [];
    for (let k = 0; k < 6000 && extra.length < 34; k++) {
      const x = (R() - 0.5) * (WORLD - 80), z = (R() - 0.5) * (WORLD - 80);
      if (Math.hypot(x, z) < 120) continue;
      const y = this.h(x, z), s = this.slope(x, z), gold = extra.length % 3 === 0;
      if (gold ? (y < 9 || y > 22 || s < 0.3) : (y < 1 || y > 10 || s > 0.6)) continue;
      if (extra.some((d) => Math.hypot(d[0] - x, d[1] - z) < 60)) continue;
      extra.push([x, z]);
      ore(x, z, gold ? 4 + Math.floor(R() * 3) : 5 + Math.floor(R() * 4), gold ? 'gold' : 'flint');
    }
    ore(-62, -58, 7, 'copper'); ore(72, -40, 6, 'copper'); ore(-30, 88, 5, 'copper');
    ore(-88, 10, 7, 'iron'); ore(88, 62, 6, 'iron');
    const deposits = [];
    for (let k = 0; k < 4000 && deposits.length < 28; k++) {
      const x = (R() - 0.5) * (WORLD - 80), z = (R() - 0.5) * (WORLD - 80);
      if (Math.hypot(x, z) < 160) continue;
      const y = this.h(x, z), s = this.slope(x, z);
      if (y < 5 || y > 16 || s < 0.25 || s > 0.85) continue;
      if (deposits.some((d) => Math.hypot(d[0] - x, d[1] - z) < 70)) continue;
      deposits.push([x, z]);
      ore(x, z, 5 + Math.floor(R() * 4), deposits.length % 2 ? 'copper' : 'iron');
    }
    progress(0.66, 'Đang trồng rừng…'); await tick();
    this.treeHash = new SpatialHash(16); this.bushHash = new SpatialHash(16); this.rockHash = new SpatialHash(16);
    this.buildTrees(treeSpots);
    progress(0.72, 'Đang rải đá, bụi quả…'); await tick();
    this.buildRocks(rockSpots);
    this.buildBushes(bushSpots);
    this.grassGeo = this.makeGrassGeo();
    this.grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    patchFOW(this.grassMat, true);
  }

  buildTrees(spots) {
    const R = this.rand;
    spots.forEach(([x, z, y, fd]) => {
      const m = this.moist.fbm(x * 0.003, z * 0.003, 3);
      let k;
      if (y > 12) k = R() < 0.8 ? 0 : 3;
      else if (y > 7) k = R() < 0.45 ? 0 : R() < 0.5 ? 3 : 1;
      else if (fd > 0.35 && m > 0.05 && R() < 0.6) k = 2;
      else k = R() < 0.25 ? 0 : R() < 0.15 ? 3 : 1;
      const v = 0.86 + R() * 0.26;
      const t = { id: this.trees.length, kind: k, x, z, y, s: (0.7 + R() * 0.55) * (k === 2 ? 2.3 : 1.9), sx: 0.9 + R() * 0.2, rot: R() * Math.PI * 2, amount: 60, alive: true, grow: 1,
        tint: [v * (0.9 + R() * 0.2), v * (0.95 + R() * 0.1), v * (0.85 + R() * 0.2)] };
      this.trees.push(t); this.treeHash.add(t);
    });
    this.forest.build(this.trees);
  }
  setTreeMatrix(t) { this.forest.update(t); }

  buildRocks(spots) {
    const R = this.rand;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const f = 1 + this.noise.noise(x * 2.3 + 9, z * 2.3 + y) * 0.35;
      p.setXYZ(i, x * f, y * f * 0.75, z * f);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ flatShading: true });
    patchFOW(mat);
    spots.forEach(([x, z, y, type, big], i) => {
      const r = { id: i, x, z, y, s: type ? 0.8 + R() * 0.4 : big ? 1.8 + R() * 1.8 : 0.5 + R() * 1.1, big: !!big, rot: R() * 6.28, type: type || 'stone', alive: true };
      r.amount = r.max = r.type === 'stone' ? Math.round(45 + r.s * 30) : r.type === 'gold' ? 50 : 70;
      this.rocks.push(r); this.rockHash.add(r);
    });
    this.rockC = new Chunked(this.scene, geo, mat, this.rocks, { shadow: true, receive: true, maxD: 300 });
    const c = new THREE.Color();
    for (const r of this.rocks) {
      if (r.type === 'copper') c.set('#3f8f6e').lerp(new THREE.Color('#c07a3a'), R() * 0.5);
      else if (r.type === 'iron') c.set('#6e3b2e').lerp(new THREE.Color('#3a3333'), R() * 0.5);
      else if (r.type === 'flint') c.set('#2e3038').lerp(new THREE.Color('#4a4e60'), R() * 0.6);
      else if (r.type === 'gold') c.set('#c9a227').lerp(new THREE.Color('#ffe066'), R() * 0.5);
      else c.setHSL(0.08, 0.06 + R() * 0.06, 0.4 + R() * 0.15);
      this.rockC.color(r, c);
      this.setRockMatrix(r);
    }
    this.rockC.finish();
  }
  setRockMatrix(r) {
    _Q.setFromAxisAngle(_Y, r.rot);
    const s = r.alive ? r.s * (0.45 + 0.55 * Math.min(1, r.amount / 70)) : 0;
    _M.compose(_V.set(r.x, r.y + s * 0.2, r.z), _Q, _S.set(s, s, s));
    this.rockC.set(r, _M);
  }

  buildBushes(spots) {
    const R = this.rand;
    const bushGeo = buildBush(this.low);
    const berryParts = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, r = 0.55 + (i % 3) * 0.1;
      berryParts.push(P.ico(0.11, 0, '#c42a4a', [Math.cos(a) * r, 0.45 + (i % 2) * 0.3, Math.sin(a) * r * 0.9], 0.15));
    }
    const berryGeo = mergeParts(berryParts), berryFar = mergeParts(berryParts.filter((_, i) => i % 3 === 0));
    const mR = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#300010' });
    patchFOW(mR);
    spots.forEach(([x, z, y], i) => { const b = { id: i, x, z, y, s: 0.8 + R() * 0.5, rot: R() * 6.28, amount: 35, max: 35, alive: true }; this.bushes.push(b); this.bushHash.add(b); });
    this.bushC = new Chunked(this.scene, bushGeo, foliageMat(this.forest.atlas), this.bushes, { shadow: !this.low, maxD: this.low ? 170 : 230, far: buildBush(this.low, true), lodD: this.low ? 25 : 45 });
    // dùng bản sao dữ liệu vùng cho quả (cùng chỉ số với bụi)
    const proxies = this.bushes.map((b) => ({ x: b.x, z: b.z }));
    this.berryC = new Chunked(this.scene, berryGeo, mR, proxies, { maxD: this.low ? 60 : 110, far: berryFar, lodD: 0 });
    this.bushes.forEach((b, i) => { b.berry = proxies[i]; this.setBushMatrix(b); });
    const c = new THREE.Color();
    for (const b of this.bushes) { const v = 0.85 + R() * 0.3; this.bushC.color(b, c.setRGB(v, v * (0.95 + R() * 0.1), v * 0.9)); }
    this.bushC.finish(); this.berryC.finish();
  }
  setBushMatrix(b) {
    _Q.setFromAxisAngle(_Y, b.rot);
    const s = b.alive ? b.s : 0;
    _M.compose(_V.set(b.x, b.y, b.z), _Q, _S.set(s, s, s));
    this.bushC.set(b, _M);
    const bs = b.alive && b.amount >= 2 ? s * (0.6 + 0.4 * b.amount / b.max) : 0;
    _M.compose(_V.set(b.x, b.y, b.z), _Q, _S.set(bs, bs, bs));
    this.berryC.set(b.berry, _M);
  }

  makeGrassGeo() {
    const parts = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI;
      parts.push(P.blade(0.12, 0.7 + (i % 2) * 0.25, '#ffffff', [Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1], a, (i - 2) * 0.18));
    }
    return mergeParts(parts);
  }
  // Cỏ chỉ sinh ra quanh camera (vùng 64×64), xa thì xoá
  updateGrass(target) {
    const GC = 64, R = 120;
    const i0 = Math.floor((target.x - R + HALF) / GC), i1 = Math.floor((target.x + R + HALF) / GC);
    const j0 = Math.floor((target.z - R + HALF) / GC), j1 = Math.floor((target.z + R + HALF) / GC);
    let made = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (i < 0 || j < 0 || i >= WORLD / GC || j >= WORLD / GC) continue;
      const key = j * 100 + i;
      if (this.grassChunks.has(key) || made >= 1) continue;
      const cx = i * GC - HALF + GC / 2, cz = j * GC - HALF + GC / 2;
      if (Math.hypot(cx - target.x, cz - target.z) > R) continue;
      this.grassChunks.set(key, this.makeGrassChunk(i, j, GC)); made++;
    }
    for (const [key, m] of this.grassChunks) {
      const cx = (key % 100) * GC - HALF + GC / 2, cz = Math.floor(key / 100) * GC - HALF + GC / 2;
      if (Math.hypot(cx - target.x, cz - target.z) > R + 90) { if (m) { this.scene.remove(m); m.dispose(); } this.grassChunks.delete(key); }
    }
  }
  // 0..1: độ dày cỏ cao ở một điểm
  tallGrass(x, z) {
    const y = this.h(x, z);
    if (y < 0.7 || y > 12) return 0;
    return Math.max(0, Math.min(1, (this.moist.fbm(x * 0.012 + 40, z * 0.012 - 13, 2) - 0.05) * 3.5));
  }
  // 0..1: chỗ nấp quanh một điểm (cỏ cao, bụi, tảng đá, rừng rậm) để rình mồi
  cover(x, z) {
    let c = Math.max(this.tallGrass(x, z) * 0.8, Math.min(0.7, this.forestDensity(x, z) * 1.2));
    this.bushHash.query(x, z, 3, (b) => { if (b.alive && Math.hypot(b.x - x, b.z - z) < 2.2 * b.s + 0.8) c = Math.max(c, 0.75); });
    this.rockHash.query(x, z, 6, (k) => { if (k.alive && Math.hypot(k.x - x, k.z - z) < k.s * 1.4 + 1) c = Math.max(c, k.s > 1.5 ? 0.85 : 0.5); });
    return c;
  }
  makeGrassChunk(i, j, GC) {
    const R = mulberry32(i * 7919 + j * 104729 + 17), spots = [];
    const n = this.low ? 520 : 1100;
    for (let k = 0; k < n; k++) {
      const x = i * GC - HALF + R() * GC, z = j * GC - HALF + R() * GC;
      const y = this.h(x, z);
      if (y < 0.7 || y > 12 || this.slope(x, z) > 0.6 || Math.hypot(x, z) < 9) continue;
      spots.push([x, z, y]);
    }
    if (!spots.length) return null;
    const mesh = new THREE.InstancedMesh(this.grassGeo, this.grassMat, spots.length);
    const c = new THREE.Color();
    spots.forEach(([x, z, y], k) => {
      _Q.setFromAxisAngle(_Y, R() * 6.28);
      // bãi cỏ cao (cao tới ngực khủng long nhỏ): chỗ rình mồi
      const tall = this.tallGrass(x, z);
      const s = (0.4 + R() * 0.45) * (1 + tall * 1.6);
      _M.compose(_V.set(x, y - 0.05, z), _Q, _S.set(s, s * (0.7 + R() * 0.5) * (1 + tall * 0.8), s));
      mesh.setMatrixAt(k, _M);
      const flower = R() < 0.08;
      c.setHSL(flower ? [0.0, 0.13, 0.75, 0.6][Math.floor(R() * 4)] : 0.2 + R() * 0.08 - Math.max(0, -this.moist.fbm(x * 0.003, z * 0.003, 3)) * 0.1, flower ? 0.7 : 0.45, flower ? 0.6 : 0.4 + R() * 0.15);
      mesh.setColorAt(k, c);
    });
    mesh.computeBoundingSphere();
    this.scene.add(mesh);
    return mesh;
  }

  // Xoá cây/đá/bụi trong vùng xây dựng
  // forever: dọn vĩnh viễn (quanh địa danh) — chơi mới cũng không mọc lại
  clearArea(x, z, r, forever = false) {
    this.treeHash.query(x, z, r + 0.8, (t) => { if (forever) t.gone = true; if (t.alive) { t.alive = false; t.amount = 0; this.setTreeMatrix(t); } });
    this.bushHash.query(x, z, r + 0.5, (b) => { if (forever) b.gone = true; if (b.alive) { b.alive = false; this.setBushMatrix(b); } });
    this.rockHash.query(x, z, r + 0.5, (k) => { if (k.alive && k.type === 'stone') { if (forever) k.gone = true; k.alive = false; this.setRockMatrix(k); } });
  }

  // Cây mọc lại sau khi bị chặt
  scheduleRegrow(t, delay) { (this.regrowQueue ||= []).push({ t, wait: delay }); }
  updateRegrow(dt) {
    for (let i = this.regrowQueue.length - 1; i >= 0; i--) {
      const q = this.regrowQueue[i];
      q.wait -= dt;
      if (q.wait > 0) continue;
      const t = q.t;
      if (!t.alive) { t.alive = true; t.grow = 0.15; t.amount = 0; }
      t.grow = Math.min(1, t.grow + dt * 0.01);
      t.amount = Math.round(60 * t.grow);
      this.setTreeMatrix(t);
      if (t.grow >= 1) this.regrowQueue.splice(i, 1);
    }
  }

  // ---------- Điểm khám phá: hang động, di tích, bộ lạc khác ----------
  buildPOIs() {
    const defs = [
      { type: 'cave', name: 'Hang Gấu Đá', x: -48, z: -66 },
      { type: 'cave', name: 'Hang Pha Lê', x: 74, z: -72 },
      { type: 'cave', name: 'Hang Tổ Tiên', x: -90, z: 46 },
      { type: 'ruin', name: 'Vòng Đá Cổ', x: -22, z: 62 },
      { type: 'ruin', name: 'Đền Mặt Trời', x: 92, z: 22 },
      { type: 'tribe', name: 'Bộ lạc Sói Xám', x: -72, z: -14, tribe: 0 },
      { type: 'tribe', name: 'Bộ lạc Cá Bạc', x: 58, z: 92, tribe: 1 },
      // vùng xa
      { type: 'cave', name: 'Hang Rồng Ngủ', x: -300, z: -420 },
      { type: 'cave', name: 'Hang Suối Ngầm', x: 380, z: -150 },
      { type: 'cave', name: 'Hang Dơi', x: -470, z: 120 },
      { type: 'cave', name: 'Hang Băng', x: 150, z: -470 },
      { type: 'cave', name: 'Hang Biển', x: -150, z: 380 },
      { type: 'ruin', name: 'Thành Đá Khổng Lồ', x: -260, z: 60 },
      { type: 'ruin', name: 'Bàn Thờ Mặt Trăng', x: 240, z: -220 },
      { type: 'ruin', name: 'Tượng Đá Cổ', x: 60, z: 290 },
      { type: 'ruin', name: 'Lăng Mộ Vua Săn', x: -420, z: -380 },
      { type: 'ruin', name: 'Cột Đá Ven Biển', x: 360, z: 360 },
      { type: 'tribe', name: 'Bộ lạc Hổ Vằn', x: -300, z: 230, tribe: 2 },
      { type: 'tribe', name: 'Bộ lạc Núi Đỏ', x: 300, z: -40, tribe: 3 },
    ];
    for (const d of defs) {
      let best = null;
      for (let r = 0; r < 40 && !best; r += 2) for (let a = 0; a < 6.28 && !best; a += 0.4) {
        const x = d.x + Math.cos(a) * r, z = d.z + Math.sin(a) * r, y = this.h(x, z);
        if (y > 1 && y < 20 && this.slope(x, z) < (d.type === 'cave' ? 1.5 : 0.35)) best = { x, z };
      }
      if (best) { d.x = best.x; d.z = best.z; }
      d.y = this.h(d.x, d.z);
      d.discovered = false; d.visited = false; d.id = this.pois.length;
      d.group = d.type === 'cave' ? this.makeCave(d) : d.type === 'ruin' ? this.makeRuin(d) : this.makeCamp(d);
      d.group.position.set(d.x, d.y, d.z);
      d.group.visible = false;
      this.clearArea(d.x, d.z, d.type === 'tribe' ? 8 : 4, true);
      this.scene.add(d.group);
      this.pois.push(d);
    }
    // 20 trại của các bộ lạc ăn thịt người, rải khắp vùng xa (thêm vào cuối để chỉ số địa danh cũ không đổi)
    const R = mulberry32(4242), camps = [];
    for (let k = 0; k < 20000 && camps.length < HOSTILE_TRIBES.length; k++) {
      const x = (R() - 0.5) * (WORLD - 90), z = (R() - 0.5) * (WORLD - 90), dist = Math.hypot(x, z);
      if (dist < 150 + camps.length * 4) continue;
      const y = this.h(x, z);
      if (y < 1.2 || y > 12 || this.slope(x, z) > 0.3) continue;
      if (this.pois.some((p) => Math.hypot(p.x - x, p.z - z) < 70) || camps.some((p) => Math.hypot(p.x - x, p.z - z) < 85)) continue;
      camps.push({ x, z, dist });
    }
    camps.sort((a, b) => a.dist - b.dist);
    camps.forEach((c, i) => {
      const strength = Math.min(5, 1 + Math.floor((c.dist - 150) / 85));
      const d = { type: 'enemy', name: HOSTILE_TRIBES[i], x: c.x, z: c.z, y: this.h(c.x, c.z), hostile: i, strength, paint: HOSTILE_PAINT[i % HOSTILE_PAINT.length] };
      d.discovered = false; d.visited = false; d.id = this.pois.length;
      d.group = this.makeEnemyCamp(d);
      d.group.position.set(d.x, d.y, d.z);
      d.group.visible = false;
      this.clearArea(d.x, d.z, 17, true);
      this.scene.add(d.group);
      this.pois.push(d);
    });
  }
  // trại bộ lạc ăn thịt người: lều da tối màu, hàng rào cọc nhọn, cột đầu lâu, cờ đỏ, đống lửa
  makeEnemyCamp(d) {
    const g = new THREE.Group(), R = mulberry32(77 + d.hostile);
    const live = [], ruin = [];
    const n = 3 + Math.min(3, d.strength);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + R(), r = 4.2 + R() * 1.2;
      live.push(P.cone(1.5 + R() * 0.4, 2.6 + R() * 0.6, 6, i % 2 ? '#3a2a22' : '#5a3a28', [Math.cos(a) * r, 1.3, Math.sin(a) * r], 0.2));
      live.push(P.cyl(0.04, 0.04, 1.0, 4, '#e8e0cc', [Math.cos(a) * r + 0.2, 2.9, Math.sin(a) * r], 0, [0, 0, 0.4]));
      ruin.push(P.cyl(1.2, 1.4, 0.15, 7, '#2a2420', [Math.cos(a) * r, 0.08, Math.sin(a) * r], 0.3));
    }
    // hàng rào cọc nhọn
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2;
      if (Math.abs(a - 1.6) < 0.25) continue;
      const r = 8 + R() * 0.3, h = 1.6 + R() * 0.6;
      const col = i % 5 ? '#4a3524' : '#3a2a1c';
      live.push(P.cyl(0.07, 0.12, h, 5, col, [Math.cos(a) * r, h / 2, Math.sin(a) * r], 0.15, [Math.sin(a) * 0.15, 0, -Math.cos(a) * 0.15]));
      live.push(P.cone(0.07, 0.3, 5, col, [Math.cos(a) * r, h + 0.15, Math.sin(a) * r], 0.1));
      if (i % 3 === 0) ruin.push(P.cyl(0.07, 0.1, 0.5, 5, '#2a2018', [Math.cos(a) * r, 0.25, Math.sin(a) * r], 0.2, [0.6, a, 0]));
    }
    // cột đầu lâu
    for (const [x, z] of [[2.2, 1.0], [-1.8, -2.0], [0.4, -3.2]]) {
      live.push(P.cyl(0.1, 0.13, 3.0, 5, '#3a2a1c', [x, 1.5, z], 0.1));
      for (let k = 0; k < 3; k++) {
        const y = 1.6 + k * 0.55;
        live.push(P.sphere(0.2, 8, '#ece4d0', [x, y, z + 0.12], 0.05, [1, 1.1, 1]));
        live.push(P.sphere(0.05, 5, '#100c0a', [x + 0.07, y + 0.03, z + 0.3], 0), P.sphere(0.05, 5, '#100c0a', [x - 0.07, y + 0.03, z + 0.3], 0));
        live.push(P.box(0.12, 0.04, 0.03, '#100c0a', [x, y - 0.1, z + 0.31], 0));
      }
      live.push(P.box(0.9, 0.6, 0.04, d.paint, [x + 0.48, 3.0, z], 0.1));
    }
    // đống xương, lửa
    for (let k = 0; k < 8; k++) live.push(P.cyl(0.03, 0.04, 0.6, 4, '#e8e0cc', [-3 + R() * 0.8, 0.08, 2.6 + R() * 0.8], 0.1, [Math.PI / 2, R() * 3, 0]));
    live.push(P.cyl(1.0, 1.1, 0.25, 9, '#3a3430', [0, 0.12, 0], 0.15));
    live.push(P.cone(0.55, 1.1, 6, '#ff6a1e', [0, 0.7, 0], 0.15));
    for (let k = 0; k < 4; k++) { const a = k * 1.57; live.push(P.cyl(0.04, 0.05, 1.6, 4, '#2a2018', [Math.cos(a) * 0.4, 1.1, Math.sin(a) * 0.4], 0.1, [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35])); }
    live.push(P.ico(0.4, 0, '#2a2622', [0, 1.85, 0], 0.1, [1, 0.7, 1]));
    ruin.push(P.cyl(1.0, 1.1, 0.2, 9, '#1a1614', [0, 0.1, 0], 0.15));
    for (let k = 0; k < 4; k++) ruin.push(P.sphere(0.2, 6, '#ece4d0', [-2 + k * 1.3, 0.15, 3 - k], 0.1));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const m = new THREE.Mesh(mergeParts(live), mat); m.castShadow = m.receiveShadow = true;
    const r = new THREE.Mesh(mergeParts(ruin), mat); r.visible = false; r.receiveShadow = true;
    g.add(m, r); g.userData.live = m; g.userData.ruin = r;
    return g;
  }
  setCampDestroyed(d, on) { d.group.userData.live.visible = !on; d.group.userData.ruin.visible = on; }
  makeCave(d) {
    const g = new THREE.Group();
    g.rotation.y = Math.atan2(-d.x, -d.z);
    const arch = mergeParts([
      P.ico(2.6, 1, '#6d665d', [-2.2, 1.2, 0], 0.25, [1, 1.3, 1.2]),
      P.ico(2.6, 1, '#77706a', [2.2, 1.3, 0], 0.25, [1, 1.3, 1.2]),
      P.ico(3.0, 1, '#625b54', [0, 3.6, -0.3], 0.25, [1.6, 0.8, 1.3]),
      P.ico(1.0, 0, '#8a8178', [3.4, 0.3, 1.8], 0.2),
      P.ico(0.7, 0, '#8a8178', [-3.2, 0.2, 2.0], 0.2),
    ]);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const m = new THREE.Mesh(arch, mat); m.castShadow = m.receiveShadow = true;
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.7, 16, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#0b0806' }));
    mouth.position.set(0, 0.05, 1.0); mouth.scale.set(1, 1.35, 1);
    g.add(m, mouth);
    return g;
  }
  makeRuin(d) {
    const g = new THREE.Group();
    const parts = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, r = 5;
      if (i === 3) { parts.push(P.box(1.0, 0.6, 2.2, '#8b877e', [Math.cos(a) * r, 0.3, Math.sin(a) * r], 0.12, [0.3, a, 0])); continue; }
      parts.push(P.box(0.9, 3 + (i % 3) * 0.5, 0.6, '#9a958b', [Math.cos(a) * r, 1.5, Math.sin(a) * r], 0.12, [0, -a, (i % 2) * 0.06]));
      if (i % 3 === 0) parts.push(P.box(2.8, 0.55, 0.7, '#8f8a80', [Math.cos(a + 0.33) * r, 3.4, Math.sin(a + 0.33) * r], 0.12, [0, -a - 1.57, 0]));
    }
    parts.push(P.cyl(1.2, 1.4, 0.7, 10, '#7f7a72', [0, 0.35, 0], 0.1));
    parts.push(P.box(0.4, 0.05, 0.4, '#d9b24a', [0, 0.73, 0], 0.05));
    const m = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return g;
  }
  makeCamp(d) {
    const g = new THREE.Group();
    const col = ['#6e6a75', '#5b8aa0', '#c07a2a', '#a04838'][d.tribe];
    const parts = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4, r = 5;
      parts.push(P.cone(1.7, 3.2, 7, i % 2 ? col : '#a88a63', [Math.cos(a) * r, 1.6, Math.sin(a) * r], 0.15));
      parts.push(P.cyl(0.05, 0.05, 1.2, 4, '#5a4030', [Math.cos(a) * r, 3.4, Math.sin(a) * r], 0));
    }
    parts.push(P.cyl(0.9, 1.0, 0.3, 10, '#6b6660', [0, 0.15, 0], 0.15));
    parts.push(P.cone(0.5, 0.9, 6, '#ff9a2e', [0, 0.6, 0], 0.1));
    parts.push(P.box(0.25, 3.5, 0.25, '#5a4030', [2, 1.75, 1.5], 0));
    parts.push(P.box(1.2, 0.8, 0.05, col, [2.6, 3.0, 1.5], 0.05));
    const m = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return g;
  }
}
