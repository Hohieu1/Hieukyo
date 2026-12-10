// Đồ vật cho hoạt động đường phố, dựng thủ tục bằng three.js (gộp lưới theo vật liệu → ít lệnh vẽ):
// ghế nhựa thấp + bàn trà đá + ấm, xe bánh mì có tủ kính, nhà chờ xe buýt, giá đỡ điện thoại trên ghi-đông, vạch sang đường.
import * as THREE from 'three';
import { mergeGeometries } from '../../lib/addons/utils/BufferGeometryUtils.js';

const M = {};
function mats() {
  if (M.ok) return M;
  M.ok = true;
  M.plasticR = new THREE.MeshStandardMaterial({ color: 0xc8262b, roughness: 0.55 });
  M.plasticB = new THREE.MeshStandardMaterial({ color: 0x1f5fb8, roughness: 0.55 });
  M.plasticG = new THREE.MeshStandardMaterial({ color: 0x2c8a4a, roughness: 0.55 });
  M.wood = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.8 });
  M.metal = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.35, metalness: 0.8 });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x222326, roughness: 0.6 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0xa8c4cc, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, depthWrite: false });
  M.cream = new THREE.MeshStandardMaterial({ color: 0xf1ead8, roughness: 0.7 });
  M.bread = new THREE.MeshStandardMaterial({ color: 0xd99a4a, roughness: 0.7 });
  M.tea = new THREE.MeshStandardMaterial({ color: 0xb8762a, roughness: 0.2, transparent: true, opacity: 0.85 });
  M.roof = new THREE.MeshStandardMaterial({ color: 0x2f6db0, roughness: 0.5, metalness: 0.3 });
  M.zebra = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 });
  M.sign = signMat();
  M.signBM = textMat('BÁNH MÌ', '#c8262b', '#fff7e0', 512, 128);
  M.signTD = textMat('TRÀ ĐÁ', '#1f5fb8', '#fffbe8', 512, 128);
  return M;
}

function textMat(text, bg, fg, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.font = `bold ${Math.floor(h * 0.62)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 4, w - 20);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
}

// biển điểm dừng: chữ "XE BUÝT" trên nền xanh (biển báo đường bộ chung, không thương hiệu)
function signMat() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#1559b5'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#ffffff'; g.lineWidth = 10; g.strokeRect(10, 10, 236, 236);
  g.fillStyle = '#fff'; g.font = 'bold 54px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('XE', 128, 92); g.fillText('BUÝT', 128, 160);
  g.font = 'bold 30px system-ui, sans-serif'; g.fillText('BUS STOP', 128, 214);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 });
}

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r0, r1, h, x, y, z, n = 12) => new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y + h / 2, z);

function group(parts) {
  const g = new THREE.Group();
  for (const [mat, geos] of parts) {
    const m = new THREE.Mesh(mergeGeometries(geos.map((x) => x.index ? x.toNonIndexed() : x)), mat);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

// ghế nhựa thấp kiểu quán trà đá (cao 0,27 m)
const geoCache = {};
export function stool(color = 'R') {
  mats();
  const k = 'stool';
  if (!geoCache[k]) {
    const gs = [cyl(0.16, 0.15, 0.03, 0, 0.24, 0, 16)];
    for (const [x, z] of [[-0.11, -0.11], [0.11, -0.11], [-0.11, 0.11], [0.11, 0.11]]) gs.push(box(0.05, 0.24, 0.05, x, 0.12, z));
    gs.push(box(0.26, 0.03, 0.03, 0, 0.06, -0.12), box(0.26, 0.03, 0.03, 0, 0.06, 0.12));
    geoCache[k] = mergeGeometries(gs.map((x) => x.toNonIndexed()));
  }
  const m = new THREE.Mesh(geoCache[k], M['plastic' + color]);
  m.castShadow = true;
  return m;
}

// bàn thấp + ấm trà + cốc trà đá
export function teaTable() {
  mats();
  const cups = [];
  for (let k = 0; k < 4; k++) { const a = k * 1.6; cups.push(cyl(0.032, 0.026, 0.09, Math.cos(a) * 0.14, 0.43, Math.sin(a) * 0.12, 8)); }
  return group([
    [M.wood, [box(0.62, 0.03, 0.42, 0, 0.42, 0), box(0.04, 0.42, 0.04, -0.27, 0.21, -0.17), box(0.04, 0.42, 0.04, 0.27, 0.21, -0.17), box(0.04, 0.42, 0.04, -0.27, 0.21, 0.17), box(0.04, 0.42, 0.04, 0.27, 0.21, 0.17)]],
    [M.tea, cups],
    [M.metal, [cyl(0.09, 0.11, 0.18, 0.22, 0.43, 0.1, 14), cyl(0.02, 0.02, 0.06, 0.22, 0.61, 0.1, 8)]],
  ]);
}

// xe bánh mì: thân tủ kính, mái che, bánh xe, biển chữ
export function banhMiCart() {
  mats();
  const g = group([
    [M.cream, [box(1.2, 0.75, 0.6, 0, 0.55, 0), box(1.3, 0.04, 0.7, 0, 1.4, 0)]],
    [M.glass, [box(1.16, 0.42, 0.56, 0, 1.14, 0)]],
    [M.metal, [box(0.03, 0.5, 0.03, -0.62, 1.15, -0.32), box(0.03, 0.5, 0.03, 0.62, 1.15, -0.32), box(0.03, 0.5, 0.03, -0.62, 1.15, 0.32), box(0.03, 0.5, 0.03, 0.62, 1.15, 0.32), box(0.6, 0.03, 0.03, 0.9, 0.85, 0)]],
    [M.dark, [new THREE.CylinderGeometry(0.17, 0.17, 0.06, 16).rotateX(Math.PI / 2).translate(-0.4, 0.17, 0.33), new THREE.CylinderGeometry(0.17, 0.17, 0.06, 16).rotateX(Math.PI / 2).translate(0.4, 0.17, 0.33),
      new THREE.CylinderGeometry(0.17, 0.17, 0.06, 16).rotateX(Math.PI / 2).translate(-0.4, 0.17, -0.33), new THREE.CylinderGeometry(0.17, 0.17, 0.06, 16).rotateX(Math.PI / 2).translate(0.4, 0.17, -0.33)]],
    [M.bread, [0, 1, 2, 3, 4].map((k) => new THREE.CapsuleGeometry(0.035, 0.18, 3, 8).rotateZ(Math.PI / 2).translate(-0.4 + k * 0.2, 0.98, 0.05 * (k % 2)))],
  ]);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.27), M.signBM);
  sign.position.set(0, 0.62, 0.301); g.add(sign);
  return g;
}

// thùng đá (thùng giữ lạnh nhựa: thân đỏ, nắp trắng, quai) — đặt cạnh chỗ người bán
export function iceBox() {
  mats();
  if (!M.cooler) {
    M.cooler = new THREE.MeshStandardMaterial({ color: 0xc8262b, roughness: 0.45 });
    M.lid = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.4 });
    M.ice = new THREE.MeshStandardMaterial({ color: 0xdff2fa, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.85 });
  }
  const g = group([
    [M.cooler, [box(0.5, 0.32, 0.34, 0, 0.16, 0)]],
    [M.lid, [box(0.06, 0.03, 0.2, -0.265, 0.24, 0), box(0.06, 0.03, 0.2, 0.265, 0.24, 0)]],
  ]);
  // nắp hé mở (bản lề ở mép sau) để thấy đá bên trong
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.53, 0.05, 0.37).translate(0, 0.025, 0.185), M.lid);
  lid.position.set(0, 0.32, -0.185); lid.rotation.x = -0.55; lid.castShadow = true; g.add(lid);
  const ice = new THREE.Mesh(new THREE.DodecahedronGeometry(0.04, 0), M.ice);
  for (let k = 0; k < 7; k++) {
    const c = ice.clone(); c.position.set(-0.17 + (k % 4) * 0.11, 0.3, -0.06 + Math.floor(k / 4) * 0.11); c.rotation.set(k, k * 2, k * 3); g.add(c);
  }
  return g;
}

// ô che nắng to kiểu quán vỉa hè: cột + tán 8 múi sọc xanh-trắng
let umbGeo;
export function umbrella(R = 1.35) {
  mats();
  if (!umbGeo) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 8;
    const g2 = c.getContext('2d');
    for (let k = 0; k < 8; k++) { g2.fillStyle = k % 2 ? '#f4f1e6' : '#1f6fb8'; g2.fillRect(k * 32, 0, 32, 8); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    M.canvas = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, side: THREE.DoubleSide });
    umbGeo = new THREE.ConeGeometry(R, 0.45, 8, 1, true).translate(0, 2.2, 0);
  }
  const g = group([[M.metal, [cyl(0.022, 0.022, 2.42, 0, 0, 0, 8), cyl(0.22, 0.26, 0.06, 0, 0, 0, 12)]]]);
  const top = new THREE.Mesh(umbGeo, M.canvas); top.castShadow = true; g.add(top);
  return g;
}

// cốc trà đá cầm tay (gắn vào xương cổ tay phải)
let cupGeo;
export function handCup() {
  mats();
  if (!cupGeo) {
    cupGeo = {
      glass: new THREE.CylinderGeometry(0.03, 0.025, 0.085, 10, 1, true),
      tea: new THREE.CylinderGeometry(0.027, 0.023, 0.06, 10).translate(0, -0.012, 0),
    };
    M.cupGlass = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  }
  const g = new THREE.Group();
  const tea = new THREE.Mesh(cupGeo.tea, M.tea), glass = new THREE.Mesh(cupGeo.glass, M.cupGlass);
  glass.renderOrder = 2; tea.renderOrder = 1;
  g.add(tea, glass);
  g.name = 'hand_cup';
  return g;
}

// biển "TRÀ ĐÁ" dựng cạnh quán
export function teaSign() {
  mats();
  const g = group([[M.metal, [box(0.03, 0.8, 0.03, 0, 0.4, 0)]]]);
  const s = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.2), M.signTD); s.position.set(0, 0.78, 0.02); g.add(s);
  const s2 = s.clone(); s2.rotation.y = Math.PI; s2.position.z = -0.02; g.add(s2);
  return g;
}

// nhà chờ xe buýt: mái, vách kính sau, ghế dài, cột biển (dài 4 m, mặt trước hướng +Z = phía lòng đường)
export function busShelter() {
  mats();
  const g = group([
    [M.metal, [box(0.07, 2.4, 0.07, -1.9, 1.2, -0.7), box(0.07, 2.4, 0.07, 1.9, 1.2, -0.7), box(0.07, 2.3, 0.07, -1.9, 1.15, 0.5), box(0.07, 2.3, 0.07, 1.9, 1.15, 0.5),
      box(3.2, 0.04, 0.3, 0, 0.45, -0.45), box(0.05, 0.45, 0.05, -1.4, 0.22, -0.45), box(0.05, 0.45, 0.05, 1.4, 0.22, -0.45), cyl(0.04, 0.04, 2.7, 2.6, 0, 0.6, 8)]],
    [M.roof, [box(4.2, 0.08, 1.7, 0, 2.42, -0.1)]],
    [M.glass, [box(3.8, 1.9, 0.02, 0, 1.25, -0.74), box(0.02, 1.9, 1.1, -1.9, 1.25, -0.15)]],
  ]);
  const s = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), M.sign); s.position.set(2.6, 2.45, 0.625); g.add(s);
  const s2 = s.clone(); s2.rotation.y = Math.PI; s2.position.z = 0.575; g.add(s2);
  return g;
}

// giá đỡ điện thoại gắn ghi-đông (tài xế công nghệ): kẹp + điện thoại màn sáng
let phoneGeo;
export function phoneMount() {
  mats();
  if (!phoneGeo) {
    phoneGeo = {
      arm: mergeGeometries([box(0.015, 0.1, 0.015, 0, 0.05, 0), box(0.09, 0.15, 0.015, 0, 0.13, -0.01)].map((x) => x.toNonIndexed())),
      screen: new THREE.PlaneGeometry(0.075, 0.135).translate(0, 0.13, -0.018).rotateY(Math.PI),
    };
    M.screen = new THREE.MeshBasicMaterial({ color: 0x9fd8ff });
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(phoneGeo.arm, M.dark), new THREE.Mesh(phoneGeo.screen, M.screen));
  g.rotation.x = -0.35;
  return g;
}

// vạch sang đường (vằn) từ (ax,az) tới (bx,bz)
export function zebra(ax, az, bx, bz, width = 3) {
  mats();
  const L = Math.hypot(bx - ax, bz - az);
  const n = Math.max(2, Math.floor(L / 1.0));
  const gs = [];
  for (let k = 0; k < n; k++) gs.push(new THREE.PlaneGeometry(width, 0.5).rotateX(-Math.PI / 2).translate(0, 0, -L / 2 + (k + 0.5) * L / n));
  const m = new THREE.Mesh(mergeGeometries(gs), M.zebra);
  m.position.set((ax + bx) / 2, 0.02, (az + bz) / 2);
  m.rotation.y = Math.atan2(bx - ax, bz - az);
  m.receiveShadow = true;
  return m;
}

// mũ bảo hiểm gắn vào xương đầu cho người lái chưa đội mũ
let helmetGeo;
export function helmet(color = 0xd8d8d8) {
  if (!helmetGeo) helmetGeo = new THREE.SphereGeometry(0.128, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 0.95, 1.12);
  const m = new THREE.Mesh(helmetGeo, new THREE.MeshStandardMaterial({ color, roughness: 0.35 }));
  m.castShadow = true;
  return m;
}
