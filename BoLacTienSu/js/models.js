// Mô hình 3D các công trình theo từng cấp.
import * as THREE from 'three';
import { mergeParts, P } from './geo.js';

export const buildMat = new THREE.MeshLambertMaterial({ vertexColors: true });
export const glowMat = new THREE.MeshBasicMaterial({ color: '#ffb050', transparent: true, opacity: 0.0 });
const flameMat = new THREE.MeshBasicMaterial({ color: '#ffa030', transparent: true, opacity: 0.92 });
const flameMat2 = new THREE.MeshBasicMaterial({ color: '#fff0a0', transparent: true, opacity: 0.85 });

const WOOD = '#7a5636', WOOD2 = '#5e4128', THATCH = '#c9a55a', THATCH2 = '#a8843e', HIDE = '#b08a5e', HIDE2 = '#8e6a44';
const STONE = '#9a958b', STONE2 = '#7f7a72', DIRT = '#7d6446', CLAY = '#b86a44';

function ring(n, r, fn) { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; fn(Math.cos(a) * r, Math.sin(a) * r, a, i); } }
function logPile(parts, x, z, n, len = 1.4, rot = 0) {
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / 3), k = i % 3;
    parts.push(P.cyl(0.16, 0.16, len, 7, i % 2 ? WOOD : '#8a6440', [x + Math.cos(rot) * 0 + (k - 1) * 0.34 * Math.sin(rot + Math.PI / 2), 0.17 + row * 0.3, z + (k - 1) * 0.34 * Math.cos(rot + Math.PI / 2)], 0.15, [Math.PI / 2, rot, 0]));
  }
}
function base(parts, r, col = DIRT) { parts.push(P.cyl(r * 1.08, r * 1.15, 0.24, 14, col, [0, 0.02, 0], 0.15)); }
function fence(parts, r, gapA = Math.PI / 2, square = true) {
  const n = 16;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    let x, z;
    if (square) {
      const side = Math.floor(t * 4), u = (t * 4) % 1 * 2 - 1;
      [x, z] = side === 0 ? [u * r, -r] : side === 1 ? [r, u * r] : side === 2 ? [-u * r, r] : [-r, -u * r];
      if (side === 2 && Math.abs(u) < 0.2) continue;
    } else { const a = t * Math.PI * 2; x = Math.cos(a) * r; z = Math.sin(a) * r; if (Math.abs(a - gapA) < 0.3) continue; }
    parts.push(P.cyl(0.07, 0.08, 1.1, 5, WOOD2, [x, 0.55, z], 0.15));
  }
  // thanh ngang
  if (square) for (const [x, z, ry, L] of [[0, -r, 0, 2 * r], [r, 0, Math.PI / 2, 2 * r], [-r, 0, Math.PI / 2, 2 * r], [-r * 0.6, r, 0, r * 0.8], [r * 0.6, r, 0, r * 0.8]])
    for (const y of [0.45, 0.85]) parts.push(P.box(L, 0.07, 0.07, WOOD, [x, y, z], 0.15, [0, ry, 0]));
}

const MODELS = {
  // trại ấp trứng: hàng rào tròn, ổ rơm có trứng, mái lá che nắng
  hatchery(l) {
    const p = [];
    base(p, 2.6, '#8a7048');
    fence(p, 2.5, Math.PI / 2, false);
    const nests = [[-1.1, -0.9], [1.1, -0.9], [0, 0.9], [-1.4, 1.0], [1.4, 1.0], [0, -1.8]].slice(0, 2 + l * 2);
    nests.forEach(([x, z], i) => {
      p.push(P.cyl(0.55, 0.4, 0.22, 9, i % 2 ? THATCH : THATCH2, [x, 0.2, z], 0.2));
      for (let k = 0; k < 3; k++) { const a = k * 2.1 + i; p.push(P.sphere(0.15, 8, k % 2 ? '#efe4c8' : '#d9cba8', [x + Math.cos(a) * 0.18, 0.42, z + Math.sin(a) * 0.18], 0.02, [1, 1.35, 1])); }
    });
    // mái che trên bốn cột
    for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) p.push(P.cyl(0.08, 0.1, 2.2, 5, WOOD2, [x, 1.1, z], 0.15));
    p.push(P.cone(2.7, 1.1, 8, THATCH, [0, 2.7, 0], 0.12, [0, Math.PI / 8, 0]));
    if (l >= 1) p.push(P.box(0.9, 0.5, 0.5, STONE, [2.0, 0.25, 0], 0.15), P.cyl(0.2, 0.25, 0.3, 7, '#c8483a', [2.0, 0.65, 0], 0.1));
    if (l >= 2) for (let i = 0; i < 6; i++) { const a = i * 1.05; p.push(P.cyl(0.05, 0.07, 1.2, 5, '#efe6d2', [Math.cos(a) * 2.75, 0.9, Math.sin(a) * 2.75], 0.1, [0.4 * Math.cos(a), 0, -0.4 * Math.sin(a)])); }
    return group(p);
  },
  campfire(l) {
    const p = [];
    p.push(P.cyl(3.0, 3.2, 0.12, 18, '#8a7050', [0, 0.02, 0], 0.15));
    ring(10, 0.95, (x, z) => p.push(P.ico(0.25, 0, STONE, [x, 0.15, z], 0.2)));
    ring(4, 0.45, (x, z, a) => p.push(P.cyl(0.08, 0.1, 1.0, 5, '#3a2a1e', [x * 0.5, 0.18, z * 0.5], 0.2, [Math.PI / 2 - 0.25, -a, 0])));
    // ghế gỗ quanh lửa
    ring(l >= 2 ? 5 : 3, 2.3, (x, z, a) => p.push(P.cyl(0.22, 0.22, 1.4, 7, WOOD, [x, 0.22, z], 0.15, [Math.PI / 2, -a + Math.PI / 2, 0])));
    if (l >= 1) ring(4, 3.4, (x, z) => { p.push(P.cyl(0.07, 0.09, 2.0, 5, WOOD2, [x, 1.0, z], 0.1)); p.push(P.cone(0.12, 0.25, 5, '#ffb43a', [x, 2.1, z], 0.1)); });
    if (l >= 2) ring(6, 4.3, (x, z, a) => p.push(P.box(0.7, 2.2 + (Math.sin(a * 3) + 1) * 0.3, 0.45, STONE, [x, 1.1, z], 0.12, [0, -a, 0])));
    if (l >= 3) { p.push(P.cyl(0.2, 0.25, 4.5, 8, '#6a4a30', [0, 2.25, -2.9], 0.1)); p.push(P.box(1.4, 0.9, 0.06, '#b5552f', [0.75, 3.9, -2.9], 0.1)); p.push(P.sphere(0.25, 8, '#c8913a', [0, 4.6, -2.9], 0.1)); }
    const g = group(p);
    const fl = new THREE.Group();
    const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.2, 7), flameMat); f1.position.y = 0.75;
    const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.8, 6), flameMat2); f2.position.y = 0.6;
    fl.add(f1, f2); fl.name = 'flame'; g.add(fl);
    return g;
  },
  hut(l) {
    const p = [];
    if (l === 0) {
      // lều da thú
      base(p, 1.6);
      p.push(P.cone(1.7, 2.8, 8, HIDE, [0, 1.5, 0], 0.22));
      p.push(P.cone(0.6, 0.9, 8, HIDE2, [0, 2.6, 0], 0.2));
      ring(5, 0.2, (x, z, a) => p.push(P.cyl(0.04, 0.05, 1.2, 4, WOOD2, [x, 3.2, z], 0.1, [Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3])));
      p.push(P.box(0.8, 1.2, 0.1, '#2a1a10', [0, 0.6, 1.15], 0, [-0.5, 0, 0]));
      p.push(P.box(0.9, 0.06, 0.6, '#d8c8a8', [1.4, 0.05, 1.0], 0.1));
    } else if (l === 1) {
      // nhà gỗ mái tranh
      base(p, 1.9);
      p.push(P.cyl(1.55, 1.6, 1.5, 10, '#9a7448', [0, 0.85, 0], 0.15));
      ring(10, 1.58, (x, z) => p.push(P.cyl(0.07, 0.07, 1.55, 4, WOOD2, [x, 0.85, z], 0.1)));
      p.push(P.cone(2.3, 1.9, 10, THATCH, [0, 2.5, 0], 0.18));
      p.push(P.cone(0.5, 0.5, 8, THATCH2, [0, 3.5, 0], 0.15));
      p.push(P.box(0.75, 1.15, 0.2, '#3a2616', [0, 0.65, 1.52], 0.05));
      p.push(P.box(0.5, 0.06, 0.06, WOOD2, [0, 1.25, 1.62], 0.1));
      p.push(P.cyl(0.25, 0.3, 0.5, 7, CLAY, [1.3, 0.3, 1.3], 0.1));
    } else {
      // nhà đá
      base(p, 2.1, '#8a8170');
      p.push(P.box(3.2, 1.7, 2.8, STONE, [0, 0.95, 0], 0.18));
      for (let i = 0; i < 6; i++) p.push(P.box(0.7, 0.35, 0.05, STONE2, [-1.2 + (i % 3) * 1.2, 0.5 + Math.floor(i / 3) * 0.7, 1.42], 0.1));
      p.push(P.cone(2.6, 1.8, 4, THATCH, [0, 2.65, 0], 0.18, [0, Math.PI / 4, 0], [1.05, 1, 0.95]));
      p.push(P.box(0.8, 1.25, 0.1, '#3a2616', [0, 0.72, 1.42], 0.05));
      p.push(P.box(0.4, 1.0, 0.4, STONE2, [1.0, 3.0, -0.6], 0.1));
      p.push(P.box(1.0, 0.1, 0.5, WOOD, [-1.0, 0.1, 1.8], 0.1));
    }
    const g = group(p);
    if (l >= 1) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.0), glowMat); w.position.set(0, 0.65, l === 1 ? 1.63 : 1.48); g.add(w); }
    return g;
  },
  storage(l) {
    const p = [];
    base(p, 2.2);
    if (l === 0) {
      ring(4, 1.6, (x, z) => p.push(P.cyl(0.08, 0.1, 2.0, 5, WOOD2, [x, 1.0, z], 0.1)));
      p.push(P.box(3.6, 0.15, 3.6, THATCH, [0, 2.05, 0], 0.2, [0.12, 0, 0]));
      logPile(p, -0.6, 0, 6, 1.5, 0);
      p.push(P.ico(0.4, 0, STONE, [0.9, 0.3, 0.6], 0.2), P.ico(0.35, 0, STONE2, [1.1, 0.3, -0.3], 0.2));
      p.push(P.cyl(0.35, 0.28, 0.5, 8, '#a8864f', [0.8, 0.25, -1.1], 0.2));
    } else if (l === 1) {
      p.push(P.box(3.8, 2.0, 3.0, '#8a6440', [0, 1.1, 0], 0.18));
      for (let i = 0; i < 7; i++) p.push(P.cyl(0.08, 0.08, 2.0, 4, WOOD2, [-1.8 + i * 0.6, 1.1, 1.52], 0.1));
      p.push(P.box(4.4, 0.18, 1.9, THATCH, [0, 2.5, 0.75], 0.2, [0.45, 0, 0]));
      p.push(P.box(4.4, 0.18, 1.9, THATCH2, [0, 2.5, -0.75], 0.2, [-0.45, 0, 0]));
      p.push(P.box(1.0, 1.4, 0.1, '#3a2616', [0, 0.8, 1.56], 0.05));
      for (let i = 0; i < 3; i++) p.push(P.cyl(0.3, 0.24, 0.5, 8, '#a8864f', [2.3, 0.25, -1 + i * 0.8], 0.2));
      logPile(p, -2.4, 0.4, 6, 1.3, Math.PI / 2);
    } else {
      p.push(P.cyl(1.9, 2.0, 2.4, 12, STONE, [0, 1.3, 0], 0.18));
      p.push(P.cone(2.5, 1.9, 12, THATCH, [0, 3.4, 0], 0.18));
      p.push(P.box(0.9, 1.5, 0.2, '#3a2616', [0, 0.85, 1.92], 0.05));
      p.push(P.box(1.6, 0.15, 1.0, WOOD, [0, 0.2, 2.5], 0.1));
      for (let i = 0; i < 4; i++) p.push(P.cyl(0.32, 0.26, 0.55, 8, CLAY, [-2.4, 0.28, -1.2 + i * 0.8], 0.15));
    }
    return group(p);
  },
  woodcamp(l) {
    const p = [];
    base(p, 1.7);
    p.push(P.cyl(0.45, 0.5, 0.55, 9, '#8a6440', [0.6, 0.3, 0.5], 0.15));
    p.push(P.cyl(0.03, 0.03, 0.5, 4, WOOD2, [0.6, 0.75, 0.5], 0.1, [0.5, 0, 0]));
    p.push(P.box(0.08, 0.15, 0.2, '#7d776e', [0.6, 0.95, 0.62], 0.1));
    logPile(p, -0.7, -0.3, l === 0 ? 4 : l === 1 ? 7 : 9, 1.7, 0);
    if (l >= 1) { ring(2, 1.3, (x, z) => p.push(P.cyl(0.07, 0.08, 1.8, 5, WOOD2, [x * 0.2 - 0.7, 0.9, z - 0.2], 0.1))); p.push(P.box(2.0, 0.1, 1.6, THATCH, [-0.7, 1.75, -0.3], 0.2, [0.2, 0, 0])); }
    if (l >= 2) p.push(P.box(1.4, 0.3, 0.5, '#5a5048', [1.0, 0.25, -0.9], 0.1));
    return group(p);
  },
  gatherer(l) {
    const p = [];
    base(p, 1.7);
    p.push(P.cone(1.4, 2.3, 7, l >= 1 ? THATCH : '#7a8a4a', [-0.3, 1.2, -0.3], 0.2));
    p.push(P.box(0.6, 1.0, 0.1, '#2a1a10', [-0.3, 0.5, 0.65], 0, [-0.4, 0, 0]));
    const nb = 2 + l * 2;
    for (let i = 0; i < nb; i++) {
      const x = 0.9 + (i % 2) * 0.55, z = -0.6 + Math.floor(i / 2) * 0.6;
      p.push(P.cyl(0.25, 0.19, 0.32, 8, '#a8864f', [x, 0.18, z], 0.2));
      p.push(P.sphere(0.2, 6, i % 3 ? '#c42a4a' : '#5a2a6a', [x, 0.33, z], 0.15, [1, 0.5, 1]));
    }
    return group(p);
  },
  water(l) {
    const p = [];
    base(p, 1.5, '#8a7a60');
    if (l === 0) {
      for (let i = 0; i < 4; i++) p.push(P.sphere(0.32, 8, CLAY, [-0.6 + (i % 2) * 0.7, 0.35, -0.3 + Math.floor(i / 2) * 0.7], 0.12));
      p.push(P.cyl(0.05, 0.05, 1.8, 4, WOOD2, [0.9, 0.9, 0], 0.1), P.box(0.06, 0.06, 1.5, WOOD, [0.9, 1.7, 0], 0.1));
    } else {
      p.push(P.cyl(1.0, 1.1, 0.8, 12, l === 1 ? '#8a6440' : STONE, [0, 0.45, 0], 0.15));
      p.push(P.cyl(0.85, 0.85, 0.05, 12, '#2a5a7a', [0, 0.82, 0], 0.05));
      ring(2, 1.0, (x, z) => p.push(P.cyl(0.07, 0.08, 2.2, 5, WOOD2, [x, 1.1, z], 0.1)));
      p.push(P.cyl(0.06, 0.06, 2.2, 5, WOOD, [0, 2.1, 0], 0.1, [0, 0, Math.PI / 2]));
      p.push(P.cone(1.4, 0.8, 4, THATCH, [0, 2.6, 0], 0.15, [0, Math.PI / 4, 0]));
      p.push(P.sphere(0.25, 7, CLAY, [1.3, 0.3, 0.8], 0.1), P.sphere(0.25, 7, CLAY, [1.4, 0.3, -0.2], 0.1));
    }
    return group(p);
  },
  quarry(l) {
    const p = [];
    base(p, 2.1, '#8a8170');
    for (let i = 0; i < 4 + l * 2; i++) p.push(P.ico(0.35 + (i % 3) * 0.12, 0, i % 2 ? STONE : STONE2, [-1.2 + (i % 4) * 0.7, 0.3 + Math.floor(i / 4) * 0.35, -0.8 + Math.floor(i / 4) * 0.3], 0.2));
    p.push(P.box(1.4, 0.2, 0.9, WOOD, [0.9, 0.5, 0.9], 0.1));
    ring(4, 0.55, (x, z) => p.push(P.cyl(0.05, 0.05, 0.45, 4, WOOD2, [0.9 + x, 0.22, 0.9 + z * 0.6], 0.1)));
    if (l >= 1) { p.push(P.cyl(0.08, 0.1, 3.2, 5, WOOD2, [1.4, 1.6, -1.2], 0.1, [0, 0, 0.12])); p.push(P.cyl(0.06, 0.06, 2.4, 5, WOOD, [0.6, 3.0, -1.2], 0.1, [0, 0, Math.PI / 2 - 0.3])); p.push(P.ico(0.3, 0, STONE, [-0.4, 2.2, -1.2], 0.1)); }
    if (l >= 2) p.push(P.box(1.0, 0.6, 1.0, '#3a3a3a', [-1.5, 0.3, 1.2], 0.15), P.cone(0.4, 0.4, 5, '#ff7a2a', [-1.5, 0.75, 1.2], 0.1));
    return group(p);
  },
  hunter(l) {
    const p = [];
    base(p, 1.9);
    p.push(P.cone(1.5, 2.6, 7, l >= 1 ? HIDE2 : HIDE, [-0.5, 1.3, -0.4], 0.22));
    p.push(P.box(0.7, 1.0, 0.1, '#2a1a10', [-0.5, 0.5, 0.6], 0, [-0.45, 0, 0]));
    // giá phơi da
    p.push(P.cyl(0.05, 0.05, 1.8, 4, WOOD2, [0.8, 0.9, -0.6], 0.1), P.cyl(0.05, 0.05, 1.8, 4, WOOD2, [1.8, 0.9, -0.6], 0.1), P.cyl(0.04, 0.04, 1.2, 4, WOOD, [1.3, 1.7, -0.6], 0.1, [0, 0, Math.PI / 2]));
    p.push(P.box(0.8, 1.0, 0.04, '#c8a070', [1.3, 1.15, -0.6], 0.25));
    // sừng hươu
    p.push(P.cyl(0.03, 0.03, 0.7, 4, '#e8dcc6', [1.2, 0.5, 0.8], 0.1, [0.4, 0, 0.5]), P.cyl(0.03, 0.03, 0.7, 4, '#e8dcc6', [1.4, 0.5, 0.8], 0.1, [0.4, 0, -0.5]));
    for (let i = 0; i < l + 1; i++) p.push(P.cyl(0.02, 0.02, 1.6, 4, WOOD2, [0.3 + i * 0.2, 0.8, 1.1], 0.1, [0.3, 0, 0.2]));
    if (l >= 2) p.push(P.sphere(0.4, 8, '#5a3a2e', [0.3, 0.25, 1.5], 0.2, [1.6, 0.6, 1]));
    return group(p);
  },
  farm(l) {
    const p = [];
    p.push(P.box(6.4, 0.16, 6.4, '#6a4e32', [0, 0.04, 0], 0.15));
    for (let i = 0; i < 6; i++) p.push(P.box(5.6, 0.14, 0.45, '#5a3e26', [0, 0.16, -2.4 + i * 0.96], 0.15));
    fence(p, 3.3);
    if (l >= 1) p.push(P.box(0.5, 1.4, 0.5, '#a8864f', [3.9, 0.7, -3.0], 0.15), P.cone(0.5, 0.5, 6, THATCH, [3.9, 1.65, -3.0], 0.1));
    if (l >= 2) p.push(P.box(2.4, 0.1, 0.4, '#3a6a8a', [-3.95, 0.12, 0], 0.05, [0, Math.PI / 2, 0]));
    // bù nhìn
    p.push(P.cyl(0.04, 0.04, 1.8, 4, WOOD2, [2.6, 0.9, 2.6], 0.1), P.box(1.0, 0.06, 0.06, WOOD2, [2.6, 1.4, 2.6], 0.1), P.sphere(0.18, 6, THATCH, [2.6, 1.85, 2.6], 0.2), P.box(0.4, 0.5, 0.2, '#8a3a2a', [2.6, 1.3, 2.6], 0.2));
    return group(p);
  },
  pen(l) {
    const p = [];
    p.push(P.cyl(3.4, 3.5, 0.1, 16, '#7a7040', [0, 0.02, 0], 0.2));
    fence(p, 3.2);
    p.push(P.box(1.6, 0.1, 1.2, THATCH, [-2.2, 1.3, -2.2], 0.2, [0.2, 0.6, 0]));
    ring(2, 0.6, (x, z) => p.push(P.cyl(0.05, 0.05, 1.3, 4, WOOD2, [-2.2 + x, 0.65, -2.2 + z], 0.1)));
    p.push(P.box(1.0, 0.3, 0.4, WOOD, [2.0, 0.2, -2.4], 0.1), P.box(0.9, 0.05, 0.3, '#c9b060', [2.0, 0.36, -2.4], 0.1));
    if (l >= 1) p.push(P.cyl(0.5, 0.5, 0.4, 8, THATCH2, [1.8, 0.2, 2.0], 0.2));
    return group(p);
  },
  workshop(l) {
    const p = [];
    base(p, 2.1, '#8a7050');
    ring(4, 1.75, (x, z, a) => p.push(P.cyl(0.09, 0.1, 2.2, 5, WOOD2, [x * 0.92, 1.1, z * 0.92], 0.1)));
    p.push(P.cone(2.7, 1.5, 4, l >= 2 ? '#8a5a3a' : THATCH, [0, 2.9, 0], 0.18, [0, Math.PI / 4, 0]));
    p.push(P.box(1.8, 0.12, 0.8, WOOD, [0, 0.9, 0], 0.1));
    p.push(P.box(0.1, 0.85, 0.7, WOOD2, [-0.8, 0.45, 0], 0.1), P.box(0.1, 0.85, 0.7, WOOD2, [0.8, 0.45, 0], 0.1));
    p.push(P.box(0.3, 0.06, 0.1, '#7d776e', [-0.3, 1.0, 0.1], 0.1), P.cyl(0.02, 0.02, 0.5, 4, WOOD, [0.3, 1.0, 0.0], 0.1, [0, 0, Math.PI / 2]));
    p.push(P.cyl(0.4, 0.45, 0.5, 8, '#8a6440', [1.3, 0.25, 1.1], 0.15));
    if (l >= 1) p.push(P.box(0.9, 0.7, 0.9, STONE2, [-1.2, 0.35, -1.1], 0.15), P.cone(0.3, 0.4, 5, '#ff7a2a', [-1.2, 0.85, -1.1], 0.1));
    if (l >= 2) p.push(P.box(0.5, 0.35, 0.3, '#4a4a4a', [1.2, 0.68, -1.0], 0.1));
    return group(p);
  },
  tower(l) {
    const p = [];
    const H = [5, 6.5, 8][l];
    p.push(P.cyl(1.4, 1.5, 0.2, 10, DIRT, [0, 0.02, 0], 0.15));
    ring(4, 0.9, (x, z) => p.push(P.cyl(0.11, 0.14, H, 5, l >= 2 ? STONE2 : WOOD2, [x, H / 2, z], 0.1, [-z * 0.04, 0, x * 0.04])));
    for (let y = 1.2; y < H - 0.5; y += 1.4) { p.push(P.box(1.9, 0.07, 0.07, WOOD, [0, y, 0.9], 0.1, [0, 0, 0.5])); p.push(P.box(0.07, 0.07, 1.9, WOOD, [0.9, y, 0], 0.1, [0.5, 0, 0])); }
    p.push(P.box(2.4, 0.18, 2.4, WOOD, [0, H, 0], 0.15));
    ring(8, 1.1, (x, z) => p.push(P.cyl(0.05, 0.05, 0.8, 4, WOOD2, [x, H + 0.4, z], 0.1)));
    p.push(P.cone(1.9, 1.4, 4, THATCH, [0, H + 1.8, 0], 0.18, [0, Math.PI / 4, 0]));
    ring(4, 1.0, (x, z) => p.push(P.cyl(0.05, 0.05, 1.3, 4, WOOD2, [x * 0.9, H + 0.9, z * 0.9], 0.1)));
    p.push(P.box(0.06, 0.6, 0.4, '#b5552f', [0, H + 2.9, 0.2], 0.1), P.cyl(0.03, 0.03, 0.9, 4, WOOD2, [0, H + 2.8, 0], 0.1));
    return group(p);
  },
  fishery(l) {
    const p = [];
    base(p, 1.7, '#8a7050');
    // chòi sàn gỗ mái lá
    ring(4, 1.2, (x, z) => p.push(P.cyl(0.08, 0.09, 2.2, 5, WOOD2, [x, 1.1, z], 0.1)));
    p.push(P.box(2.4, 0.1, 2.4, WOOD, [0, 0.5, 0], 0.12));
    p.push(P.cone(2.1, 1.3, 4, l >= 1 ? THATCH2 : THATCH, [0, 2.8, 0], 0.18, [0, Math.PI / 4, 0]));
    // giàn phơi cá
    p.push(P.cyl(0.05, 0.05, 1.6, 4, WOOD2, [1.9, 0.8, -1.2], 0.1), P.cyl(0.05, 0.05, 1.6, 4, WOOD2, [1.9, 0.8, 1.2], 0.1), P.cyl(0.03, 0.03, 2.4, 4, WOOD, [1.9, 1.55, 0], 0.1, [Math.PI / 2, 0, 0]));
    for (let i = 0; i < 5; i++) p.push(P.sphere(0.12, 6, '#9ab8c0', [1.9, 1.3, -0.9 + i * 0.45], 0.15, [0.4, 1.6, 0.6]));
    // giáo đâm cá, giỏ, lưới
    p.push(P.cyl(0.02, 0.02, 2.2, 4, WOOD2, [-1.5, 1.1, 0.9], 0.1, [0.25, 0, 0.1]), P.cone(0.04, 0.2, 4, '#7d776e', [-1.47, 2.2, 1.18], 0.1));
    p.push(P.cyl(0.25, 0.18, 0.35, 8, '#a8864f', [-1.2, 0.2, -1.3], 0.2));
    if (l >= 1) p.push(P.box(1.6, 0.04, 1.0, '#c8b890', [0, 1.4, -1.6], 0.2, [0.3, 0, 0]));
    if (l >= 2) { p.push(P.box(0.9, 0.15, 2.6, WOOD, [-2.6, 0.3, 0], 0.1, [0, 0, 0.08])); p.push(P.box(0.5, 0.25, 1.6, '#6b4a2f', [-2.6, 0.48, 0], 0.1)); }
    return group(p);
  },
  barracks(l) {
    const p = [];
    base(p, 2.3, '#8a7050');
    // nhà dài, hàng rào cọc nhọn, giá vũ khí, bia tập
    p.push(P.box(3.4, 1.6, 2.2, l >= 2 ? STONE2 : HIDE2, [0, 0.9, -0.4], 0.12));
    p.push(P.box(3.8, 0.12, 2.8, WOOD2, [0, 1.75, -0.4], 0.1));
    p.push(P.cone(2.5, 1.4, 4, l >= 1 ? '#7a4a30' : THATCH, [0, 2.5, -0.4], 0.15, [0, Math.PI / 4, 0], [1.1, 1, 0.75]));
    p.push(P.box(0.8, 1.2, 0.1, '#2a1e16', [0, 0.65, 0.72], 0.05));
    for (let i = 0; i < 4; i++) p.push(P.cyl(0.02, 0.02, 1.7, 4, WOOD2, [-1.6 + i * 0.25, 0.85, 1.4], 0.1, [0.15, 0, 0]), P.cone(0.04, 0.16, 4, l >= 2 ? '#c8913a' : '#7d776e', [-1.6 + i * 0.25, 1.75, 1.52], 0.1));
    p.push(P.box(1.2, 0.08, 0.08, WOOD, [-1.25, 1.1, 1.35], 0.1));
    p.push(P.cyl(0.35, 0.35, 0.08, 10, '#c9b38a', [1.6, 1.2, 1.5], 0.1, [Math.PI / 2, 0, 0]), P.cyl(0.18, 0.18, 0.09, 10, '#b5552f', [1.6, 1.2, 1.5], 0.1, [Math.PI / 2, 0, 0]), P.cyl(0.05, 0.05, 1.2, 4, WOOD2, [1.6, 0.6, 1.45], 0.1));
    for (let i = 0; i < 12; i++) { const a = Math.PI * 0.15 + (i / 11) * Math.PI * 0.7 + Math.PI; p.push(P.cyl(0.07, 0.09, 1.4, 5, WOOD2, [Math.cos(a) * 2.6, 0.7, Math.sin(a) * 2.6], 0.15), P.cone(0.07, 0.25, 5, WOOD2, [Math.cos(a) * 2.6, 1.52, Math.sin(a) * 2.6], 0.1)); }
    p.push(P.cyl(0.06, 0.06, 3.2, 4, WOOD2, [-2.0, 1.6, 0.9], 0.1), P.box(0.9, 0.55, 0.04, '#b5552f', [-1.55, 2.9, 0.9], 0.1));
    return group(p);
  },
  forge(l) {
    const p = [];
    base(p, 2.1, '#6e5a44');
    // lò nung đá, ống bễ, đe, vũ khí treo
    p.push(P.cyl(0.9, 1.1, 1.4, 9, l >= 1 ? '#6a5a50' : STONE, [-0.6, 0.7, -0.5], 0.15));
    p.push(P.cyl(0.35, 0.5, 1.0, 7, STONE2, [-0.6, 1.9, -0.5], 0.12));
    p.push(P.cyl(0.42, 0.42, 0.1, 9, '#ff6a1e', [-0.6, 1.4, -0.5], 0.1));
    p.push(P.box(0.5, 0.35, 0.3, '#1a1614', [-0.6, 0.6, 0.35], 0.05));
    p.push(P.box(0.7, 0.3, 0.5, '#8a6440', [0.9, 0.3, -1.1], 0.15), P.cone(0.25, 0.4, 4, '#6b4a2f', [1.3, 0.35, -1.1], 0.1, [0, 0, -Math.PI / 2]));
    p.push(P.cyl(0.25, 0.35, 0.6, 7, WOOD, [1.0, 0.3, 0.6], 0.1), P.box(0.7, 0.22, 0.3, l >= 2 ? '#5a5d62' : '#7d776e', [1.0, 0.72, 0.6], 0.08));
    ring(4, 1.75, (x, z) => p.push(P.cyl(0.08, 0.1, 2.4, 5, WOOD2, [x, 1.2, z], 0.1)));
    p.push(P.cone(2.5, 1.2, 4, l >= 1 ? '#7a4a30' : THATCH, [0, 3.0, 0], 0.15, [0, Math.PI / 4, 0]));
    p.push(P.box(1.8, 0.06, 0.06, WOOD, [0.2, 1.9, 1.24], 0.1));
    const hc = ['#2e3038', '#c8913a', '#c8ccd2'][l];
    for (let i = 0; i < 3; i++) p.push(P.box(0.06, 0.7, 0.02, hc, [-0.4 + i * 0.4, 1.5, 1.27], 0.05), P.box(0.18, 0.04, 0.04, '#4a2e1a', [-0.4 + i * 0.4, 1.85, 1.27], 0.05));
    p.push(P.ico(0.25, 0, '#2a2622', [-1.6, 0.2, 1.0], 0.2), P.ico(0.2, 0, '#2e3038', [-1.3, 0.15, 1.3], 0.2));
    if (l >= 2) p.push(P.ico(0.16, 0, '#ffd34a', [-1.0, 0.12, 1.4], 0.1));
    return group(p);
  },
  totem(l) {
    const p = [];
    p.push(P.cyl(1.3, 1.4, 0.3, 10, STONE, [0, 0.1, 0], 0.15));
    const cols = ['#b5552f', '#3f7f7a', '#d8a040', '#6a3a8a'];
    for (let i = 0; i < 4 + l; i++) {
      const y = 0.9 + i * 0.95;
      p.push(P.cyl(0.45, 0.5, 0.95, 8, i % 2 ? '#8a5a36' : '#7a4a2e', [0, y, 0], 0.12));
      p.push(P.box(0.5, 0.12, 0.1, '#1a1410', [0, y + 0.15, 0.45], 0.05));
      p.push(P.sphere(0.08, 6, '#f0e8d8', [0.14, y + 0.2, 0.46], 0), P.sphere(0.08, 6, '#f0e8d8', [-0.14, y + 0.2, 0.46], 0));
      p.push(P.box(0.3, 0.08, 0.06, cols[i % 4], [0, y - 0.18, 0.48], 0.05));
    }
    const top = 0.9 + (4 + l) * 0.95;
    p.push(P.box(2.8, 0.25, 0.4, cols[0], [0, top - 0.3, 0], 0.1), P.cone(0.35, 0.8, 6, cols[2], [0, top + 0.1, 0], 0.1));
    if (l >= 1) p.push(P.sphere(0.3, 8, '#8ad8ff', [0, top + 0.7, 0], 0.05));
    return group(p);
  },
};

function group(parts) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(mergeParts(parts, { ao: 1.2 }), buildMat);
  m.castShadow = true; m.receiveShadow = true;
  g.add(m);
  return g;
}

export function makeModel(type, level) { return MODELS[type](level); }

// Giàn giáo khi đang xây
export function makeScaffold(r) {
  const p = [];
  const h = 3.2;
  for (const [x, z] of [[-r, -r], [r, -r], [-r, r], [r, r]]) p.push(P.cyl(0.07, 0.07, h, 4, '#b8925e', [x * 0.95, h / 2, z * 0.95], 0.1));
  for (const y of [1.1, 2.2]) {
    p.push(P.box(r * 2, 0.06, 0.06, '#b8925e', [0, y, -r * 0.95], 0.1), P.box(r * 2, 0.06, 0.06, '#b8925e', [0, y, r * 0.95], 0.1));
    p.push(P.box(0.06, 0.06, r * 2, '#b8925e', [-r * 0.95, y, 0], 0.1), P.box(0.06, 0.06, r * 2, '#b8925e', [r * 0.95, y, 0], 0.1));
  }
  logPile(p, r * 0.7, r * 1.2, 3, 1.2, 0);
  const m = new THREE.Mesh(mergeParts(p), buildMat); m.castShadow = true;
  return m;
}

// Cây trồng trên ruộng (cập nhật theo độ lớn)
export function makeCrops() {
  const parts = [];
  for (let i = 0; i < 6; i++) for (let k = 0; k < 9; k++) {
    const x = -2.5 + k * 0.62, z = -2.4 + i * 0.96;
    parts.push(P.cyl(0.02, 0.03, 0.8, 3, '#7aa040', [x, 0.4, z], 0.2));
    parts.push(P.cyl(0.06, 0.04, 0.28, 5, '#d8b85a', [x, 0.86, z], 0.2));
  }
  const m = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.castShadow = true;
  return m;
}
