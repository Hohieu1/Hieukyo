// Đồ vật cho các cửa hàng chơi được (dựng thủ tục bằng three.js, gộp lưới theo vật liệu):
// quầy phở / tủ kính cơm, bàn thấp có bát đũa, quầy cà phê phin, giá treo quần áo + ma-nơ-canh, đồ nghề sửa xe,
// cây ATM, cây xăng (mái che, trụ bơm, cửa hàng, bảng giá), biển hiệu chữ (phát sáng buổi tối), cửa cuốn khi đóng cửa.
// Hệ toạ độ địa phương của một cửa hàng: x dọc mặt tiền, z = 0 ở mặt tiền và tăng ra phía lòng đường, y từ mặt vỉa hè.
// Tên và nhận diện đều hư cấu (không dùng thương hiệu thật).
import * as THREE from 'three';
import { mergeGeometries } from '../../lib/addons/utils/BufferGeometryUtils.js';

const M = {};
const std = (color, roughness = 0.6, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
function mats() {
  if (M.ok) return M;
  M.ok = true;
  M.steel = std(0xc9ccd0, 0.28, { metalness: 0.85 });
  M.alu = std(0xa9adb2, 0.4, { metalness: 0.6 });
  M.dark = std(0x1d1f22, 0.55);
  M.black = std(0x0b0c0e, 0.4);
  M.wood = std(0x8a5a33, 0.75);
  M.woodL = std(0xb98a55, 0.7);
  M.white = std(0xeeeeea, 0.5);
  M.cream = std(0xf1ead8, 0.7);
  M.redP = std(0xc8262b, 0.55);
  M.blueP = std(0x1f5fb8, 0.55);
  M.bowl = std(0xf4f2ea, 0.25);
  M.broth = std(0xc98a3c, 0.2);
  M.green = std(0x3f8f3a, 0.6);
  M.rice = std(0xf6f3ea, 0.8);
  M.meat = std(0x8a3b22, 0.6);
  M.egg = std(0xe6b33a, 0.5);
  M.glass = std(0xa8c4cc, 0.05, { metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false });
  M.rubber = std(0x161616, 0.85);
  M.concrete = std(0xb5b2aa, 0.9);
  M.curb = std(0xd8d4c8, 0.8);
  M.teal = std(0x0f7d7a, 0.45, { metalness: 0.2 });
  M.yellow = std(0xf2c230, 0.45);
  M.screen = std(0x0a1a2a, 0.2, { emissive: 0x3a8fd0, emissiveIntensity: 0.9 });
  M.light = std(0xffffff, 0.3, { emissive: 0xfff3d6, emissiveIntensity: 0.0 });
  M.shutter = std(0x9a9ea3, 0.5, { metalness: 0.55 });
  M.orange = std(0xd9622b, 0.6);
  M.coffee = std(0x3b2414, 0.3);
  return M;
}

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
const cyl = (r0, r1, h, x, y, z, n = 14) => new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y + h / 2, z);

// nhiều cặp [vật liệu, [hình]] → nhóm vài lưới
export function build(parts, shadow = true) {
  const g = new THREE.Group();
  const by = new Map();
  for (const [mat, geos] of parts) { if (!by.has(mat)) by.set(mat, []); by.get(mat).push(...geos); }
  for (const [mat, geos] of by) {
    if (!geos.length) continue;
    const m = new THREE.Mesh(mergeGeometries(geos.map((x) => x.index ? x.toNonIndexed() : x)), mat);
    m.castShadow = shadow; m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

// ------------------------------------------------------------------ biển chữ
// lines: [{ t, size (tỉ lệ chiều cao), color, bold }] ; trả về vật liệu có map + emissiveMap (sáng khi tối trời)
export function signMat({ w = 1024, h = 256, bg = '#c8262b', fg = '#fff', lines = [], border = null, stripe = null }) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (stripe) { g.fillStyle = stripe; g.fillRect(0, h * 0.86, w, h * 0.14); }
  if (border) { g.strokeStyle = border; g.lineWidth = h * 0.04; g.strokeRect(h * 0.04, h * 0.04, w - h * 0.08, h - h * 0.08); }
  const total = lines.reduce((a, l) => a + (l.size || 0.4), 0);
  let y = (h - total * h * 0.95) / 2;
  for (const l of lines) {
    const sz = (l.size || 0.4) * h;
    g.fillStyle = l.color || fg;
    g.font = `${l.bold === false ? '600' : '800'} ${Math.floor(sz * 0.82)}px system-ui, "Segoe UI", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(l.t, w / 2, y + sz * 0.5, w - h * 0.2);
    y += sz * 0.95;
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.0 });
}

// biển hộp đèn gắn trên mặt tiền (cao 0,62 m), che biển có sẵn của nhà
export function facadeSign(W, mat, y = 2.62) {
  mats();
  const g = build([[M.dark, [box(W, 0.66, 0.1, 0, y - 0.02, 0.05)]]]);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.06, 0.6), mat);
  face.position.set(0, y + 0.31, 0.105);
  g.add(face);
  return g;
}

// biển chữ A đứng trên vỉa hè (thực đơn / giá)
export function aFrame(mat) {
  mats();
  const g = build([[M.wood, [box(0.04, 0.95, 0.04, -0.3, 0, 0.18), box(0.04, 0.95, 0.04, 0.3, 0, 0.18), box(0.04, 0.95, 0.04, -0.3, 0, -0.18), box(0.04, 0.95, 0.04, 0.3, 0, -0.18)]]]);
  for (const s of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.8), mat);
    p.position.set(0, 0.52, 0.1 * s); p.rotation.set(-0.19 * s, s > 0 ? 0 : Math.PI, 0);
    g.add(p);
  }
  return g;
}

// cửa cuốn (hiện khi đóng cửa)
export function shutter(W, H = 2.55) {
  mats();
  const geos = [box(W - 0.2, H, 0.04, 0, 0, 0.03)];
  for (let k = 0; k < 18; k++) geos.push(box(W - 0.2, 0.015, 0.05, 0, 0.1 + k * (H - 0.2) / 17, 0.04));
  geos.push(box(W - 0.1, 0.32, 0.36, 0, H, 0.18));
  return build([[M.shutter, geos]]);
}

// ------------------------------------------------------------------ quán ăn
// bàn inox thấp + bát phở / đĩa cơm + ống đũa + lọ gia vị
export function eatTable(kind = 'pho') {
  mats();
  const top = 0.42;
  const legs = [[-0.32, -0.2], [0.32, -0.2], [-0.32, 0.2], [0.32, 0.2]].map(([x, z]) => box(0.03, top, 0.03, x, 0, z));
  const parts = [[M.steel, [box(0.74, 0.025, 0.5, 0, top, 0), ...legs]]];
  const bowls = [], soup = [], food = [], greens = [];
  const pos = [[-0.2, -0.1], [0.2, 0.1]];
  for (const [x, z] of pos) {
    if (kind === 'pho') {
      bowls.push(new THREE.CylinderGeometry(0.09, 0.05, 0.07, 16, 1, true).translate(x, top + 0.06, z), cyl(0.05, 0.05, 0.01, x, top + 0.025, z));
      soup.push(cyl(0.085, 0.085, 0.004, x, top + 0.085, z, 16));
      greens.push(box(0.05, 0.01, 0.03, x + 0.02, top + 0.09, z - 0.02), box(0.03, 0.01, 0.05, x - 0.03, top + 0.09, z + 0.02));
    } else if (kind === 'com') {
      bowls.push(cyl(0.12, 0.1, 0.02, x, top + 0.025, z, 16));
      food.push(new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1).translate(x - 0.03, top + 0.045, z));
      soup.push(box(0.08, 0.02, 0.05, x + 0.05, top + 0.045, z + 0.02));
      greens.push(box(0.05, 0.015, 0.04, x + 0.04, top + 0.045, z - 0.05));
    } else {     // cà phê: cốc thuỷ tinh + phin
      bowls.push(cyl(0.035, 0.03, 0.1, x, top + 0.025, z, 12));
      soup.push(cyl(0.032, 0.028, 0.06, x, top + 0.03, z, 12));
      food.push(cyl(0.035, 0.03, 0.04, x, top + 0.125, z, 12));
    }
  }
  parts.push([kind === 'cafe' ? M.glass : M.bowl, bowls]);
  parts.push([kind === 'cafe' ? M.coffee : kind === 'com' ? M.meat : M.broth, soup]);
  parts.push([kind === 'cafe' ? M.steel : M.rice, food]);
  parts.push([M.green, greens]);
  // ống đũa, lọ tương ớt, lọ dấm
  parts.push([M.woodL, [cyl(0.035, 0.035, 0.12, 0.25, top + 0.025, -0.15, 10)]]);
  parts.push([M.redP, [cyl(0.025, 0.025, 0.1, 0.18, top + 0.025, -0.17, 8)]]);
  return build(parts);
}

// ghế nhựa thấp (0,27 m) — cùng kích thước ghế trà đá
export function lowStool(mat) {
  mats();
  const gs = [cyl(0.16, 0.15, 0.03, 0, 0.24, 0, 16)];
  for (const [x, z] of [[-0.11, -0.11], [0.11, -0.11], [-0.11, 0.11], [0.11, 0.11]]) gs.push(box(0.05, 0.24, 0.05, x, 0, z));
  return build([[mat || M.redP, gs]]);
}

// quầy phở: tủ inox, nồi nước dùng to, rổ bánh phở, thớt + thịt bò
export function phoCounter() {
  mats();
  return build([
    [M.steel, [box(1.25, 0.82, 0.62, 0, 0, 0), cyl(0.27, 0.27, 0.5, -0.3, 0.82, 0, 20), cyl(0.28, 0.28, 0.03, -0.3, 1.32, 0, 20)]],
    [M.glass, [box(0.6, 0.38, 0.5, 0.3, 0.82, 0)]],
    [M.rice, [box(0.5, 0.08, 0.36, 0.3, 0.86, 0)]],
    [M.woodL, [box(0.36, 0.04, 0.25, 0.32, 1.2, 0.02)]],
    [M.meat, [box(0.18, 0.03, 0.12, 0.3, 1.24, 0.02)]],
    [M.black, [cyl(0.05, 0.05, 0.05, -0.3, 1.35, 0, 8)]],
  ]);
}

// tủ kính cơm bình dân: các khay món
export function comCounter() {
  mats();
  const trays = [];
  const cols = [M.meat, M.egg, M.green, M.orange, M.meat, M.green];
  const parts = [[M.steel, [box(1.4, 0.8, 0.6, 0, 0, 0), box(1.44, 0.03, 0.64, 0, 1.26, 0)]], [M.glass, [box(1.4, 0.44, 0.58, 0, 0.82, 0)]]];
  for (let k = 0; k < 6; k++) {
    const x = -0.48 + (k % 3) * 0.48, z = k < 3 ? -0.12 : 0.13;
    trays.push(box(0.4, 0.04, 0.22, x, 0.82, z));
    parts.push([cols[k], [box(0.34, 0.035, 0.17, x, 0.85, z)]]);
  }
  parts.push([M.steel, trays]);
  parts.push([M.rice, [cyl(0.2, 0.18, 0.32, 0.95, 0, 0.0, 16)]]);
  return build(parts);
}

// quầy cà phê: bàn gỗ, ấm, hàng cốc, phin
export function cafeCounter() {
  mats();
  const cups = [];
  for (let k = 0; k < 6; k++) cups.push(cyl(0.035, 0.03, 0.1, -0.4 + k * 0.12, 0.86, 0.15, 10));
  return build([
    [M.wood, [box(1.2, 0.84, 0.55, 0, 0, 0)]],
    [M.woodL, [box(1.24, 0.03, 0.6, 0, 0.84, 0)]],
    [M.glass, cups],
    [M.steel, [cyl(0.09, 0.11, 0.2, 0.42, 0.87, -0.05, 14), ...[0, 1, 2].map((k) => cyl(0.035, 0.03, 0.05, -0.3 + k * 0.12, 0.87, -0.12, 10))]],
    [M.redP, [box(0.3, 0.2, 0.25, 0.42, 0.87, 0.15)]],
  ]);
}

// ------------------------------------------------------------------ thời trang
const SHIRT_COL = [0xe8e4da, 0x1d2c5a, 0xb81d1d, 0x2d6b3a, 0x111214, 0xd9b26a, 0x6b8fb5, 0x8a1a5a];
function shirtGeo(x, y, z, sc = 1) {
  // áo treo: thân + hai tay ngắn
  return [box(0.36 * sc, 0.5 * sc, 0.04, x, y - 0.5 * sc, z), box(0.13 * sc, 0.16 * sc, 0.04, x - 0.22 * sc, y - 0.2 * sc, z).rotateZ(0), box(0.13 * sc, 0.16 * sc, 0.04, x + 0.22 * sc, y - 0.2 * sc, z)];
}
export function clothesRack(seed = 0, len = 1.3) {
  mats();
  const parts = [[M.steel, [box(0.03, 1.55, 0.03, -len / 2, 0, 0), box(0.03, 1.55, 0.03, len / 2, 0, 0), new THREE.CylinderGeometry(0.015, 0.015, len, 8).rotateZ(Math.PI / 2).translate(0, 1.52, 0),
    box(0.03, 0.03, 0.45, -len / 2, 0.03, 0), box(0.03, 0.03, 0.45, len / 2, 0.03, 0)]]];
  const n = Math.floor(len / 0.16);
  for (let k = 0; k < n; k++) {
    const c = SHIRT_COL[(k + seed) % SHIRT_COL.length];
    const mat = M['sh' + c] || (M['sh' + c] = std(c, 0.85));
    parts.push([mat, shirtGeo(-len / 2 + 0.12 + k * (len - 0.24) / Math.max(1, n - 1), 1.48, 0.0 + (k % 2) * 0.01, 0.95)]);
  }
  return build(parts);
}
export function mannequin(color = 0xb81d1d) {
  mats();
  const shirt = M['sh' + color] || (M['sh' + color] = std(color, 0.85));
  return build([
    [M.white, [new THREE.SphereGeometry(0.1, 14, 10).scale(0.85, 1.1, 0.95).translate(0, 1.62, 0), cyl(0.045, 0.05, 0.12, 0, 1.44, 0, 10)]],
    [shirt, [cyl(0.15, 0.19, 0.55, 0, 0.92, 0, 14).scale(1.25, 1, 0.75), cyl(0.2, 0.15, 0.08, 0, 1.43, 0, 14).scale(1.25, 1, 0.75)]],
    [M.dark, [cyl(0.16, 0.13, 0.35, 0, 0.6, 0, 14).scale(1.2, 1, 0.75), cyl(0.015, 0.015, 0.58, 0, 0.02, 0, 8), cyl(0.18, 0.18, 0.02, 0, 0, 0, 16)]],
  ]);
}

// ------------------------------------------------------------------ sửa xe
export function repairKit() {
  mats();
  const tyres = [];
  for (let k = 0; k < 4; k++) tyres.push(new THREE.TorusGeometry(0.25, 0.07, 8, 18).rotateX(Math.PI / 2).translate(0, 0.07 + k * 0.14, 0));
  return build([
    [M.rubber, [...tyres, new THREE.TorusGeometry(0.24, 0.06, 8, 18).translate(0.75, 0.3, -0.25)]],
    // máy nén khí: bình đỏ + mô-tơ
    [M.redP, [new THREE.CylinderGeometry(0.17, 0.17, 0.6, 14).rotateZ(Math.PI / 2).translate(0.7, 0.25, 0.35)]],
    [M.dark, [box(0.22, 0.18, 0.2, 0.62, 0.42, 0.35), box(0.04, 0.08, 0.6, 0.35, 0.0, 0.35), box(0.04, 0.08, 0.04, 1.0, 0.0, 0.35)]],
    // hộp đồ nghề + can dầu
    [M.blueP, [box(0.45, 0.22, 0.25, -0.65, 0, 0.3)]],
    [M.steel, [box(0.47, 0.02, 0.27, -0.65, 0.22, 0.3)]],
    [M.yellow, [box(0.18, 0.25, 0.12, -0.6, 0, -0.2), box(0.18, 0.25, 0.12, -0.38, 0, -0.2)]],
    [M.black, [cyl(0.02, 0.02, 0.05, -0.6, 0.25, -0.2, 8), cyl(0.02, 0.02, 0.05, -0.38, 0.25, -0.2, 8)]],
  ]);
}

// ------------------------------------------------------------------ ngân hàng: cây ATM + khung cửa kính
export function atm(mat) {
  mats();
  const g = build([
    [M.alu, [box(0.78, 1.75, 0.62, 0, 0, 0)]],
    [M.dark, [box(0.6, 0.42, 0.04, 0, 1.0, 0.31), box(0.34, 0.04, 0.2, 0, 0.92, 0.36)]],
    [M.screen, [box(0.42, 0.3, 0.02, 0, 1.08, 0.33)]],
    [M.black, [box(0.24, 0.03, 0.02, 0.12, 0.78, 0.32), box(0.16, 0.02, 0.02, -0.15, 0.82, 0.32)]],
  ]);
  const head = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.22), mat);
  head.position.set(0, 1.6, 0.312); g.add(head);
  return g;
}
export function glassFront(W, H = 2.5) {
  mats();
  return build([
    [M.glass, [box(W - 0.3, H - 0.1, 0.02, 0, 0.05, 0.02)]],
    [M.alu, [box(0.06, H, 0.06, -(W - 0.3) / 2, 0, 0.02), box(0.06, H, 0.06, (W - 0.3) / 2, 0, 0.02), box(0.06, H, 0.06, 0, 0, 0.02), box(W - 0.24, 0.06, 0.06, 0, H - 0.04, 0.02), box(W - 0.24, 0.06, 0.06, 0, 0, 0.02)]],
  ], false);
}

// ------------------------------------------------------------------ cây xăng (lô 15 m, mặt tiền ở z = 0, lô kéo vào z âm)
export function gasStation(W, D, mats_) {
  mats();
  const { brand, price, shop } = mats_;
  const g = new THREE.Group();
  const roofY = 4.6, cz = -6.2, cw = 10, cd = 6.4;
  const pumpX = [-2.4, 2.4];
  const pillars = [];
  for (const x of [-cw / 2 + 0.6, cw / 2 - 0.6]) for (const z of [cz - cd / 2 + 0.8, cz + cd / 2 - 0.8]) pillars.push(box(0.36, roofY, 0.36, x, 0, z));
  const lights = [];
  for (const x of [-3, 0, 3]) for (const z of [cz - 1.6, cz + 1.6]) lights.push(box(0.9, 0.04, 0.3, x, roofY - 0.03, z));
  const islands = [], pumps = [], hoses = [];
  for (const x of pumpX) {
    islands.push(box(0.9, 0.18, 3.4, x, 0, cz));
    for (const dz of [-0.75, 0.75]) {
      pumps.push(box(0.55, 1.55, 0.42, x, 0.18, cz + dz));
      hoses.push(new THREE.TorusGeometry(0.22, 0.02, 6, 12, Math.PI).rotateY(Math.PI / 2).translate(x + 0.3, 0.95, cz + dz));
    }
  }
  const body = build([
    [M.concrete, [box(W - 0.4, 0.05, D - 0.6, 0, 0, -(D - 0.6) / 2)]],
    [M.white, [box(cw, 0.12, cd, 0, roofY, cz), ...pillars]],
    [M.teal, [box(cw + 0.1, 0.55, cd + 0.1, 0, roofY + 0.12, cz)]],
    [M.light, lights],
    [M.curb, islands],
    [M.white, pumps],
    [M.teal, pumps.map((p) => p.clone().scale(1.02, 0.18, 1.02).translate(0, 0.08, 0))],
    [M.black, hoses],
    // cửa hàng tiện lợi phía sau lô
    [M.cream, [box(6.2, 3.1, 3.4, -2.6, 0, -D + 2.4)]],
    [M.teal, [box(6.4, 0.35, 3.6, -2.6, 3.1, -D + 2.4)]],
    [M.glass, [box(4.2, 2.2, 0.05, -2.9, 0.2, -D + 4.12)]],
    [M.alu, [box(0.06, 2.3, 0.08, -5.0, 0.15, -D + 4.13), box(0.06, 2.3, 0.08, -0.8, 0.15, -D + 4.13), box(4.3, 0.06, 0.08, -2.9, 2.4, -D + 4.13)]],
    // trụ bảng giá ở góc lô sát vỉa hè
    [M.steel, [box(0.25, 3.6, 0.25, W / 2 - 1.2, 0, -0.9)]],
    [M.teal, [box(1.5, 2.1, 0.22, W / 2 - 1.2, 3.0, -0.9)]],
  ]);
  g.add(body);
  // mặt biển: tên trên mái che (hai phía), bảng giá, biển cửa hàng
  for (const s of [1, -1]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.48), brand);
    f.position.set(0, roofY + 0.4, cz + s * (cd / 2 + 0.06)); f.rotation.y = s > 0 ? 0 : Math.PI; g.add(f);
  }
  const pb = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.0), price);
  pb.position.set(W / 2 - 1.2, 4.05, -0.9 + 0.115); g.add(pb);
  const pb2 = pb.clone(); pb2.position.z = -0.9 - 0.115; pb2.rotation.y = Math.PI; g.add(pb2);
  const ss = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 0.3), shop);
  ss.position.set(-2.6, 3.27, -D + 4.21); g.add(ss);
  // màn hình số trên trụ bơm
  for (const x of pumpX) for (const dz of [-0.75, 0.75]) for (const s of [1, -1]) {
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.22), M.screen);
    scr.position.set(x + s * 0.28, 1.35, cz + dz); scr.rotation.y = s * Math.PI / 2; g.add(scr);
  }
  g.userData.layout = { roofY, cz, cw, cd, pumpX, shop: { x: -2.6, z: -D + 2.4, w: 6.2, d: 3.4 }, pylon: { x: W / 2 - 1.2, z: -0.9 } };
  return g;
}

// đèn trong cửa hàng / mái cây xăng: sáng khi tối trời
export function setNight(n) {
  if (!M.ok) return;
  M.light.emissiveIntensity = 0.2 + n * 1.6;
  M.screen.emissiveIntensity = 0.6 + n * 0.8;
}
export { M as VMATS };
