// Cây cối kiểu thật: thân có vỏ cây, cành, tán lá bằng nhiều "tấm lá" có hình lá vẽ thủ tục (alpha test).
// Gần camera: cây chi tiết (có bóng đổ). Xa camera: "ảnh giả" (impostor) chụp từ chính cây chi tiết lúc tải game,
// dán lên vài tấm phẳng giao nhau — rất nhẹ nên vẽ được hàng chục nghìn cây.
import * as THREE from 'three';
import { patchFOW } from './fow.js';
import { mulberry32 } from './noise.js';
import { WORLD, HALF, CHUNK } from './config.js';

// ---------------- Kết cấu lá & vỏ cây vẽ bằng canvas ----------------
const AT = 1024;
const REG = { leaf: [0, 0, 512, 512], needle: [512, 0, 512, 512], jungle: [0, 512, 512, 512], bark: [512, 512, 256, 512], birch: [768, 512, 256, 512] };
const uvr = (name) => { const [x, y, w, h] = REG[name]; return { u0: x / AT, u1: (x + w) / AT, v0: y / AT, v1: (y + h) / AT }; };

function drawLeafCluster(ctx, [ox, oy, w], r, opts) {
  const cx = ox + w / 2, cy = oy + w / 2, R = w * 0.46;
  // cành nhỏ
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2;
    ctx.strokeStyle = `hsl(28,30%,${18 + r() * 10}%)`; ctx.lineWidth = 2 + r() * 3;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + Math.cos(a + 0.4) * R * 0.4, cy + Math.sin(a + 0.4) * R * 0.4, cx + Math.cos(a) * R * 0.85, cy + Math.sin(a) * R * 0.85); ctx.stroke();
  }
  const n = opts.count;
  for (let i = 0; i < n; i++) {
    const t = i / n;                                        // vẽ lá tối trước, sáng sau (lá ngoài)
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.6) * R * (1 - opts.len / w * 0.5);
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    const L = opts.len * (0.75 + r() * 0.5), W = L * opts.wid;
    const rot = a + (r() - 0.5) * 1.4;
    const light = opts.l0 + t * opts.dl + (r() - 0.5) * 6;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.fillStyle = `hsl(${opts.hue + (r() - 0.5) * 14},${opts.sat + (r() - 0.5) * 10}%,${light}%)`;
    ctx.beginPath(); ctx.moveTo(-L * 0.5, 0);
    ctx.quadraticCurveTo(-L * 0.1, -W, L * 0.5, 0); ctx.quadraticCurveTo(-L * 0.1, W, -L * 0.5, 0); ctx.fill();
    ctx.strokeStyle = `hsla(${opts.hue},40%,${light - 12}%,0.7)`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-L * 0.5, 0); ctx.lineTo(L * 0.42, 0); ctx.stroke();
    if (r() < 0.35) { ctx.fillStyle = `hsla(${opts.hue - 10},40%,${light + 14}%,0.5)`; ctx.beginPath(); ctx.ellipse(-L * 0.05, -W * 0.3, L * 0.22, W * 0.25, 0, 0, 7); ctx.fill(); }
    ctx.restore();
  }
}
function drawNeedles(ctx, [ox, oy, w, h], r) {
  const y0 = oy + h / 2;
  ctx.lineCap = 'round';
  // nhiều cành con xếp lớp như cành thông thật
  for (let layer = 0; layer < 3; layer++) {
    const yOff = (layer - 1) * h * 0.12;
    const pts = [];
    for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push([ox + 6 + t * (w - 20), y0 + yOff * (1 - t) + Math.sin(t * 3 + layer) * 6]); }
    for (let i = 0; i < pts.length - 1; i++) {
      const t = i / pts.length, [x, y] = pts[i], [x2, y2] = pts[i + 1];
      const len = (h * 0.34) * (1 - t * 0.7) * (layer === 1 ? 1 : 0.7);
      for (let k = 0; k < 14; k++) {
        const s = k / 14, px = x + (x2 - x) * s, py = y + (y2 - y) * s;
        for (const side of [-1, 1]) {
          const ang = side * (0.75 + r() * 0.35), l = len * (0.6 + r() * 0.5);
          ctx.strokeStyle = `hsl(${135 + r() * 20},${32 + r() * 15}%,${14 + r() * 16 + layer * 4}%)`; ctx.lineWidth = 1.5 + r() * 1.5;
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(ang) * l * 0.55, py + Math.sin(ang) * l); ctx.stroke();
        }
      }
      ctx.strokeStyle = '#4a3424'; ctx.lineWidth = 3.5 * (1 - t) + 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
    }
  }
}
function drawBark(ctx, [ox, oy, w, h], r, birch) {
  ctx.fillStyle = birch ? '#e6e1d6' : '#5e4530'; ctx.fillRect(ox, oy, w, h);
  if (birch) {
    for (let i = 0; i < 160; i++) {
      const x = ox + r() * w, y = oy + r() * h, L = 6 + r() * 26;
      ctx.fillStyle = `rgba(30,26,22,${0.4 + r() * 0.5})`; ctx.fillRect(x, y, L, 1.5 + r() * 3);
    }
    for (let i = 0; i < 30; i++) { ctx.fillStyle = `rgba(60,55,50,${0.2 + r() * 0.3})`; ctx.beginPath(); ctx.ellipse(ox + r() * w, oy + r() * h, 4 + r() * 10, 3 + r() * 6, 0, 0, 7); ctx.fill(); }
    return;
  }
  // vết nứt dọc
  for (let i = 0; i < 70; i++) {
    let x = ox + r() * w; const dark = r();
    ctx.strokeStyle = dark < 0.6 ? `rgba(25,16,10,${0.5 + r() * 0.4})` : `rgba(150,120,90,${0.25 + r() * 0.3})`;
    ctx.lineWidth = dark < 0.6 ? 1.5 + r() * 3.5 : 1 + r() * 2;
    ctx.beginPath(); ctx.moveTo(x, oy);
    for (let y = oy; y < oy + h; y += 16) { x += (r() - 0.5) * 6; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(80,100,50,${r() * 0.25})`; ctx.fillRect(ox + r() * w, oy + h * (0.6 + r() * 0.4), 6 + r() * 12, 4 + r() * 10); } // rêu chân cây
}

function makeAtlas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = AT;
  const ctx = cv.getContext('2d');
  const r = mulberry32(99);
  drawLeafCluster(ctx, REG.leaf, r, { count: 190, len: 46, wid: 0.42, hue: 100, sat: 48, l0: 20, dl: 22 });
  drawNeedles(ctx, REG.needle, r);
  drawLeafCluster(ctx, REG.jungle, r, { count: 90, len: 96, wid: 0.3, hue: 118, sat: 52, l0: 16, dl: 20 });
  drawBark(ctx, REG.bark, r, false);
  drawBark(ctx, REG.birch, r, true);
  // bỏ hiệu ứng nhân alpha của canvas: điểm trong suốt lấy màu lá trung bình để mipmap không bị viền đen
  const img = ctx.getImageData(0, 0, AT, AT), d = img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 52; d[i + 1] = 78; d[i + 2] = 34; d[i + 3] = 0; }
  const tex = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), AT, AT, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ---------------- Dựng hình cây ----------------
class GB {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  v(x, y, z, nx, ny, nz, u, w, r, g, b) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, w); this.c.push(r, g, b); return this.p.length / 3 - 1; }
  // ống (thân / cành) đi qua các điểm, bán kính giảm dần
  tube(pts, radii, sides, reg, col = [1, 1, 1], ao = 3) {
    const R = uvr(reg), base = this.p.length / 3;
    const T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let L = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i) L += pts[i].distanceTo(pts[i - 1]);
      T.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
      A.crossVectors(T, Math.abs(T.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize(); B.crossVectors(T, A).normalize();
      const k = Math.min(1, 0.55 + 0.45 * (pts[i].y / ao));
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2, cx = Math.cos(a), sx = Math.sin(a);
        const nx = A.x * cx + B.x * sx, ny = A.y * cx + B.y * sx, nz = A.z * cx + B.z * sx;
        this.v(pts[i].x + nx * radii[i], pts[i].y + ny * radii[i], pts[i].z + nz * radii[i], nx, ny, nz,
          R.u0 + (R.u1 - R.u0) * (s / sides), R.v0 + (R.v1 - R.v0) * Math.min(1, L / 7), col[0] * k, col[1] * k, col[2] * k);
      }
    }
    const W = sides + 1;
    for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < sides; s++) {
      const a = base + i * W + s, b = a + W;
      this.i.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // tấm lá: tâm c, trục dài U (nửa), trục rộng V (nửa), pháp tuyến "phồng" từ tâm tán lá
  card(c, U, V, reg, crown, col, from0 = false) {
    const R = uvr(reg), base = this.p.length / 3;
    const corners = from0 ? [[0, -1], [1, -1], [1, 1], [0, 1]] : [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const nrm = new THREE.Vector3();
    for (const [a, b] of corners) {
      const x = c.x + U.x * a + V.x * b, y = c.y + U.y * a + V.y * b, z = c.z + U.z * a + V.z * b;
      nrm.set(x - crown.x, (y - crown.y) * 1.3, z - crown.z).normalize().multiplyScalar(0.75); nrm.y += 0.45; nrm.normalize();
      // tối dần vào trong và xuống dưới tán (giả bóng râm trong tán)
      const inner = Math.min(1, Math.hypot(x - crown.x, (y - crown.y) * 1.2, z - crown.z) / crown.r);
      const k = 0.55 + 0.45 * inner * (0.75 + 0.25 * Math.min(1, Math.max(0, (y - crown.y) / crown.r + 0.6)));
      const uu = from0 ? a : (a + 1) / 2;
      this.v(x, y, z, nrm.x, nrm.y, nrm.z, R.u0 + (R.u1 - R.u0) * uu, R.v0 + (R.v1 - R.v0) * (b + 1) / 2, col[0] * k, col[1] * k, col[2] * k);
    }
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  // cụm lá: vài tấm xoay ngẫu nhiên quanh một điểm
  cluster(p, size, n, reg, crown, col, r) {
    for (let k = 0; k < n; k++) {
      const nrm = new THREE.Vector3(r() - 0.5, 0.6 + r() * 0.8, r() - 0.5);
      if (k === 1) nrm.set(r() - 0.5, 0.15, r() - 0.5);
      nrm.normalize();
      const U = new THREE.Vector3().crossVectors(nrm, new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize()).normalize();
      const V = new THREE.Vector3().crossVectors(nrm, U).normalize();
      const s = size * (0.8 + r() * 0.4);
      this.card(p, U.multiplyScalar(s), V.multiplyScalar(s), reg, crown, col);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// đường cong thân cây có độ nghiêng nhẹ
function trunkPts(h, n, lean, r) {
  const pts = [], ax = (r() - 0.5) * lean, az = (r() - 0.5) * lean;
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push(V3(ax * t * t * h + Math.sin(t * 5) * 0.04, t * h, az * t * t * h + Math.cos(t * 4) * 0.04)); }
  return pts;
}
function branch(gb, start, dir, len, r0, r1, sides, reg, segs = 2, droop = 0) {
  const pts = [], radii = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push(V3(start.x + dir.x * len * t, start.y + dir.y * len * t - droop * t * t, start.z + dir.z * len * t));
    radii.push(r0 + (r1 - r0) * t);
  }
  gb.tube(pts, radii, sides, reg);
  return pts[pts.length - 1];
}

// 4 loài: 0 thông, 1 sồi lá rộng, 2 cây gỗ lớn rừng nhiệt đới, 3 cây thân trắng (bạch dương)
export const TREE_KINDS = ['Cây thông', 'Cây sồi', 'Cây gỗ lớn', 'Cây thân trắng'];
function buildTree(kind, low) {
  const r = mulberry32(700 + kind), gb = new GB();
  const q = low ? 0.6 : 1;
  if (kind === 0) {
    const H = 10.5, pts = trunkPts(H, 6, 0.04, r);
    gb.tube(pts, pts.map((p, i) => 0.34 * (1 - i / 6) + 0.04), 6, 'bark');
    const crown = { x: 0, y: 5.6, z: 0, r: 3.4 };
    const whorls = Math.round(10 * q);
    for (let w = 0; w < whorls; w++) {
      const t = w / whorls, y = 2.3 + t * (H - 2.6), R = 3.4 * Math.pow(1 - t, 0.85) + 0.55;
      const n = Math.max(4, Math.round((7 - t * 3) * (low ? 0.8 : 1)));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + w * 0.9 + r() * 0.4;
        const d = V3(Math.cos(a), -0.28 - t * 0.1 + r() * 0.1, Math.sin(a)).normalize();
        const U = d.clone().multiplyScalar(R), side = V3(-Math.sin(a), 0, Math.cos(a));
        const tilt = (k % 2 ? 0.45 : -0.35);
        const V = side.clone().multiplyScalar(Math.cos(tilt)).add(V3(0, Math.sin(tilt), 0)).normalize().multiplyScalar(R * 0.42);
        gb.card(V3(0, y, 0).addScaledVector(d, 0.1), U, V, 'needle', crown, [1, 1, 1], true);
      }
    }
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI; const U = V3(0, 0.9, 0), V = V3(Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6); gb.card(V3(0, H - 0.4, 0), U, V, 'needle', crown, [1, 1, 1]); }
    return gb.build();
  }
  if (kind === 1) {
    const pts = trunkPts(3.4, 4, 0.18, r);
    gb.tube(pts, [0.46, 0.38, 0.33, 0.29, 0.26], 6, 'bark');
    const top = pts[4], crown = { x: top.x, y: 5.6, z: top.z, r: 3.2 };
    const ends = [];
    const nb = 5;
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * Math.PI * 2 + r() * 0.5, up = 0.55 + r() * 0.5;
      const s = V3(top.x * 0.8, 2.6 + r() * 0.8, top.z * 0.8);
      const e = branch(gb, s, V3(Math.cos(a), up, Math.sin(a)).normalize(), 2.2 + r() * 0.9, 0.2, 0.07, 4, 'bark', 2);
      ends.push(e);
      if (!low) branch(gb, e, V3(Math.cos(a + 0.6), 0.5, Math.sin(a + 0.6)).normalize(), 1.2, 0.07, 0.03, 4, 'bark', 1);
    }
    gb.tube([top, V3(top.x, 4.8, top.z)], [0.26, 0.12], 6, 'bark');
    const nc = Math.round(24 * q);
    for (let k = 0; k < nc; k++) {
      let p;
      if (k < ends.length) p = ends[k].clone().add(V3(0, 0.5, 0));
      else { const a = r() * 6.28, d = Math.sqrt(r()) * 2.9, y = 5.6 + (r() - 0.45) * 3.4; p = V3(crown.x + Math.cos(a) * d * (1 - Math.abs(y - 5.6) / 5), y, crown.z + Math.sin(a) * d * (1 - Math.abs(y - 5.6) / 5)); }
      gb.cluster(p, 1.25 + r() * 0.5, 3, 'leaf', crown, [1, 1, 1], r);
    }
    return gb.build();
  }
  if (kind === 2) {
    const H = 9, pts = trunkPts(H, 6, 0.08, r);
    gb.tube(pts, pts.map((p, i) => (i === 0 ? 0.62 : 0.36 * (1 - i / 7) + 0.12)), 6, 'bark');
    const top = pts[6], crown = { x: top.x, y: H + 0.8, z: top.z, r: 3.6 };
    const ends = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + r() * 0.5;
      const s = V3(top.x, H - 1.6 + r() * 1.2, top.z);
      ends.push(branch(gb, s, V3(Math.cos(a), 0.45, Math.sin(a)).normalize(), 2.6 + r(), 0.16, 0.05, 4, 'bark', 2, 0.2));
    }
    // rễ bạnh
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.3; branch(gb, V3(0, 1.1, 0), V3(Math.cos(a), -0.45, Math.sin(a)).normalize(), 1.4, 0.2, 0.05, 4, 'bark', 1); }
    const nc = Math.round(20 * q);
    for (let k = 0; k < nc; k++) {
      let p;
      if (k < ends.length) p = ends[k].clone().add(V3(0, 0.3, 0));
      else { const a = r() * 6.28, d = Math.sqrt(r()) * 3.6; p = V3(crown.x + Math.cos(a) * d, crown.y + (r() - 0.5) * 1.4 - d * 0.1, crown.z + Math.sin(a) * d); }
      gb.cluster(p, 1.5 + r() * 0.6, 3, 'jungle', crown, [1, 1, 1], r);
    }
    return gb.build();
  }
  // bạch dương
  const H = 8.4, pts = trunkPts(H, 6, 0.12, r);
  gb.tube(pts, pts.map((p, i) => 0.24 * (1 - i / 7) + 0.05), 6, 'birch');
  const crown = { x: pts[4].x, y: 6.0, z: pts[4].z, r: 2.2 };
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + r(), s = pts[2 + (k % 3)].clone();
    branch(gb, s, V3(Math.cos(a), 0.9, Math.sin(a)).normalize(), 1.8 + r() * 0.6, 0.07, 0.025, 4, 'birch', 1);
  }
  const nc = Math.round(18 * q);
  for (let k = 0; k < nc; k++) {
    const y = 3.8 + r() * 4.8, w = Math.sin(((y - 3.8) / 4.8) * Math.PI) * 1.9 + 0.3, a = r() * 6.28, d = Math.sqrt(r()) * w;
    gb.cluster(V3(crown.x + Math.cos(a) * d, y, crown.z + Math.sin(a) * d), 1.0 + r() * 0.35, 3, 'leaf', crown, [1.08, 1.12, 0.82], r);
  }
  return gb.build();
}

// Vật liệu lá: không lật pháp tuyến ở mặt sau tấm lá (để tán cây sáng đều như khối lá thật)
export function foliageMat(atlas) {
  const m = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
  patchFOW(m, true);
  const f = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    f(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  m.customProgramCacheKey = () => 'fow-sway-foliage';
  return m;
}
// Bụi cây: vài cụm lá thấp
export function buildBush(low, far) {
  const r = mulberry32(4242), gb = new GB();
  const crown = { x: 0, y: 0.55, z: 0, r: 1.0 };
  const n = far ? 1 : low ? 4 : 7;
  for (let k = 0; k < n; k++) {
    const a = r() * 6.28, d = far ? 0 : Math.sqrt(r()) * 0.6;
    gb.cluster(V3(Math.cos(a) * d, far ? 0.6 : 0.35 + r() * 0.5, Math.sin(a) * d), far ? 0.85 : 0.5 + r() * 0.2, far ? 2 : 3, 'leaf', crown, [0.95, 1, 0.9], r);
  }
  return gb.build();
}

// ---------------- Quản lý cây ----------------
const NCH = WORLD / CHUNK;
export class Forest {
  constructor(scene, renderer, low) {
    this.scene = scene; this.low = low;
    this.atlas = makeAtlas();
    this.geos = [0, 1, 2, 3].map((k) => buildTree(k, low));
    this.mat = foliageMat(this.atlas);
    this.bakeImpostors(renderer);
    this.cap = low ? 900 : 2200;
    this.hi = this.geos.map((g) => {
      const m = new THREE.InstancedMesh(g, this.mat, this.cap);
      m.count = 0; m.castShadow = true; m.receiveShadow = !low; m.frustumCulled = false;
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3);
      scene.add(m);
      return m;
    });
    this.chunks = [];
    this.near = new Set();
    this.last = { x: 1e9, z: 1e9, R: 0 };
  }

  // Chụp từng loài cây từ bên cạnh và từ trên xuống vào một kết cấu (impostor)
  bakeImpostors(renderer) {
    const W = this.low ? 1024 : 2048, Hh = W / 2, cell = W / 4;
    const rt = new THREE.WebGLRenderTarget(W, Hh, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight('#ffffff', 1.6));
    const dl = new THREE.DirectionalLight('#ffffff', 1.5); dl.position.set(0.5, 1, 0.8); scene.add(dl);
    const mat = new THREE.MeshLambertMaterial({ map: this.atlas, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(this.geos[0], mat); scene.add(mesh);
    const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha(), prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(rt);
    renderer.setClearColor('#34502a', 0);
    renderer.clear();
    this.imp = [];
    for (let k = 0; k < 4; k++) {
      mesh.geometry = this.geos[k];
      const bb = this.geos[k].boundingBox;
      const rad = Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z);
      const size = Math.max(rad * 2, bb.max.y) * 1.03;
      // nhìn ngang
      const cam = new THREE.OrthographicCamera(-size / 2, size / 2, size, 0, 0.1, 100);
      cam.position.set(0, 0, 40); cam.lookAt(0, 0, 0);
      rt.viewport.set(k * cell, cell, cell, cell); rt.scissor.copy(rt.viewport); rt.scissorTest = true;
      renderer.setRenderTarget(rt); renderer.render(scene, cam);
      // nhìn từ trên
      const top = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0.1, 100);
      top.position.set(0, 60, 0); top.up.set(0, 0, -1); top.lookAt(0, 0, 0);
      rt.viewport.set(k * cell, 0, cell, cell); rt.scissor.copy(rt.viewport);
      renderer.setRenderTarget(rt); renderer.render(scene, top);
      // độ cao tán lá (để đặt tấm nhìn từ trên)
      const cy = [5.6, 5.6, 9.8, 6.0][k];
      this.imp.push({ size, topY: cy / size });
    }
    rt.scissorTest = false;
    renderer.setRenderTarget(prevRT); renderer.setClearColor(prevClear, prevA);
    renderer.shadowMap.autoUpdate = prevShadow;
    mat.dispose();
    this.impTex = rt.texture;
    // 3 tấm đứng giao nhau (2 mặt) + 1 tấm ngang; uv chuẩn hoá, shader chọn ô theo loài
    const pos = [], nor = [], uv = [], top = [], idx = [];
    const quad = (pts, uvs, isTop) => { const b = pos.length / 3; pts.forEach((p, i) => { pos.push(...p); nor.push(0, 1, 0); uv.push(...uvs[i]); top.push(isTop); }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI, cx = Math.cos(a) * 0.5, cz = Math.sin(a) * 0.5;
      quad([[-cx, 0, -cz], [cx, 0, cz], [cx, 1, cz], [-cx, 1, -cz]], [[0, 0], [1, 0], [1, 1], [0, 1]], 0);
      quad([[cx, 0, cz], [-cx, 0, -cz], [-cx, 1, -cz], [cx, 1, cz]], [[1, 0], [0, 0], [0, 1], [1, 1]], 0);
    }
    quad([[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]], [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    lg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    lg.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 1));
    lg.setIndex(idx);
    this.loGeo = lg;
    const lm = new THREE.MeshLambertMaterial({ map: this.impTex, alphaTest: 0.4 });
    patchFOW(lm, true);
    const fowCompile = lm.onBeforeCompile;
    lm.onBeforeCompile = (sh, r) => {
      fowCompile(sh, r);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aLo; attribute float aTop;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((aLo.x + uv.x) * 0.25, (aTop > 0.5 ? 0.0 : 0.5) + uv.y * 0.5);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (aTop > 0.5) transformed.y = aLo.y;');
    };
    lm.customProgramCacheKey = () => 'fow-sway-impostor';
    this.loMat = lm;
  }

  // Xếp cây vào các vùng (chunk) sau khi rải xong
  build(trees) {
    const lists = Array.from({ length: NCH * NCH }, () => []);
    for (const t of trees) { const c = this.chunkOf(t.x, t.z); t.ch = c; t.ci = lists[c].length; t.hi = -1; lists[c].push(t); }
    const col = new THREE.Color();
    this.chunks = lists.map((list, c) => {
      if (!list.length) return null;
      const m = new THREE.InstancedMesh(this.loGeo, this.loMat, list.length);
      const lo = new Float32Array(list.length * 2);
      list.forEach((t, i) => { lo[i * 2] = t.kind; lo[i * 2 + 1] = this.imp[t.kind].topY; });
      m.geometry = this.loGeo.clone();
      m.geometry.setAttribute('aLo', new THREE.InstancedBufferAttribute(lo, 2));
      list.forEach((t, i) => { col.setRGB(t.tint[0], t.tint[1], t.tint[2]); m.setColorAt(i, col); });
      m.castShadow = false; m.receiveShadow = false;
      const cx = (c % NCH) * CHUNK - HALF + CHUNK / 2, cz = Math.floor(c / NCH) * CHUNK - HALF + CHUNK / 2;
      this.scene.add(m);
      return { mesh: m, list, cx, cz };
    });
    for (const t of trees) this.setLo(t);
    for (const ch of this.chunks) if (ch) { ch.mesh.instanceMatrix.needsUpdate = true; ch.mesh.computeBoundingSphere(); }
  }
  chunkOf(x, z) {
    const i = Math.min(NCH - 1, Math.max(0, Math.floor((x + HALF) / CHUNK))), j = Math.min(NCH - 1, Math.max(0, Math.floor((z + HALF) / CHUNK)));
    return j * NCH + i;
  }
  matrix(t, s, M) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot);
    return M.compose(new THREE.Vector3(t.x, t.y - 0.15, t.z), q, new THREE.Vector3(s * t.sx, s, s * t.sx));
  }
  setLo(t) {
    const ch = this.chunks[t.ch];
    const s = t.alive && t.hi < 0 ? t.s * t.grow * this.imp[t.kind].size : 0;
    ch.mesh.setMatrixAt(t.ci, this.matrix(t, s, _M));
    ch.mesh.instanceMatrix.needsUpdate = true;
  }
  setHi(t) {
    const m = this.hi[t.kind];
    m.setMatrixAt(t.hi, this.matrix(t, t.alive && !t.occ ? t.s * t.grow : 0, _M));
    m.instanceMatrix.needsUpdate = true;
  }
  update(t) { if (t.hi >= 0) this.setHi(t); else this.setLo(t); }

  // Mỗi khung hình: chọn cây gần camera để vẽ chi tiết, ẩn vùng xa ngoài sương
  frame(target, camPos, dist, fogFar, query) {
    // bán kính vùng cây chi tiết: nhìn gần thì rộng hơn, nhìn xa thì cây nhỏ nên dùng ảnh giả
    const R = this.low ? Math.max(22, 34 - dist * 0.1) : Math.max(32, 50 - dist * 0.14);
    const L = this.last;
    if (Math.hypot(target.x - L.x, target.z - L.z) > R * 0.12 || Math.abs(R - L.R) > R * 0.1) {
      L.x = target.x; L.z = target.z; L.R = R;
      const cand = [];
      query(target.x, target.z, R, (t) => cand.push(t));
      cand.sort((a, b) => ((a.x - target.x) ** 2 + (a.z - target.z) ** 2) - ((b.x - target.x) ** 2 + (b.z - target.z) ** 2));
      const counts = [0, 0, 0, 0], next = new Set();
      for (const t of cand) if (counts[t.kind] < this.cap) { counts[t.kind]++; next.add(t); }
      for (const t of this.near) if (!next.has(t)) { t.hi = -1; t.occ = false; this.setLo(t); }
      counts.fill(0);
      const col = new THREE.Color();
      for (const t of next) {
        const was = t.hi;
        t.hi = counts[t.kind]++;
        if (was < 0) this.setLo(t);
        this.setHi(t);
        col.setRGB(t.tint[0], t.tint[1], t.tint[2]); this.hi[t.kind].setColorAt(t.hi, col);
      }
      this.hi.forEach((m, k) => { m.count = counts[k]; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
      this.near = next;
    }
    // cây chắn giữa camera và nhân vật (hoặc camera chui vào tán lá): tạm ẩn cho khỏi che tầm nhìn
    if (this.occlude) {
      // đoạn thẳng từ camera tới nhân vật (3 chiều); cây nào có tán chạm đoạn này thì ẩn
      const ax = camPos.x, ay = camPos.y, az = camPos.z, bx = target.x - ax, by = target.y + 1 - ay, bz = target.z - az, bl = bx * bx + by * by + bz * bz || 1;
      for (const t of this.near) {
        const sc = t.s * t.grow, rad = CROWN[t.kind] * sc + 1.2, top = TOPY[t.kind] * sc;
        // camera nằm trong / sát tán lá cây này
        let occ = ay < t.y + top + 1 && (t.x - ax) ** 2 + (t.z - az) ** 2 < (rad + 2) ** 2;
        for (let f = 0.2; f <= 1.001 && !occ; f += 0.2) {
          const py = t.y + top * f, u = Math.max(0, Math.min(1, ((t.x - ax) * bx + (py - ay) * by + (t.z - az) * bz) / bl));
          const dx = ax + bx * u - t.x, dy = (ay + by * u - py) * 1.6, dz = az + bz * u - t.z;
          occ = dx * dx + dy * dy + dz * dz < rad * rad;
        }
        if (occ !== !!t.occ) { t.occ = occ; this.setHi(t); }
      }
    } else for (const t of this.near) if (t.occ) { t.occ = false; this.setHi(t); }
    const maxD = fogFar + CHUNK * 0.75;
    for (const ch of this.chunks) if (ch) ch.mesh.visible = Math.hypot(ch.cx - camPos.x, ch.cz - camPos.z) < maxD;
  }
}
const _M = new THREE.Matrix4();
// bán kính tán và chiều cao ngọn (đo từ mô hình) theo loài cây
const CROWN = [4.3, 5, 5.8, 3.3], TOPY = [11, 9, 12.8, 9.7];
