// Trang phục nhân vật chính mua ở cửa hàng thời trang:
//  - đổi màu áo khoác / áo trong / quần ngay trên ảnh vải (giữ nếp vải, đường may: nhân độ sáng gốc với màu mới)
//  - phụ kiện gắn vào xương đầu: mũ lưỡi trai, kính râm, mũ bảo hiểm 3/4
import * as THREE from 'three';

// danh mục: id → { name, slot, price, color? }
export const CATALOG = [
  { id: 'jk_den', slot: 'jacket', name: 'Áo khoác đen (đang mặc)', price: 0, color: null },
  { id: 'jk_reu', slot: 'jacket', name: 'Áo khoác xanh rêu', price: 420000, color: '#667a48' },
  { id: 'jk_bo', slot: 'jacket', name: 'Áo khoác da bò', price: 650000, color: '#94592f' },
  { id: 'jk_xam', slot: 'jacket', name: 'Áo khoác xám nhạt', price: 380000, color: '#b4b6b8' },
  { id: 'jk_navy', slot: 'jacket', name: 'Áo khoác xanh than', price: 450000, color: '#3a4d7c' },
  { id: 'jk_do', slot: 'jacket', name: 'Áo khoác đỏ đô', price: 480000, color: '#93272f' },
  { id: 'sh_soc', slot: 'shirt', name: 'Áo phông sọc đỏ (đang mặc)', price: 0, color: null },
  { id: 'sh_trang', slot: 'shirt', name: 'Áo phông trắng', price: 120000, color: '#ecebe6' },
  { id: 'sh_den', slot: 'shirt', name: 'Áo phông đen', price: 120000, color: '#1c1c1e' },
  { id: 'sh_vang', slot: 'shirt', name: 'Áo phông vàng nghệ', price: 150000, color: '#d9a426' },
  { id: 'pt_jean', slot: 'pants', name: 'Quần jean xanh (đang mặc)', price: 0, color: null },
  { id: 'pt_kaki', slot: 'pants', name: 'Quần kaki be', price: 320000, color: '#b9a27a' },
  { id: 'pt_den', slot: 'pants', name: 'Quần âu đen', price: 350000, color: '#202124' },
  { id: 'pt_xam', slot: 'pants', name: 'Quần jean xám', price: 340000, color: '#6c6f74' },
  { id: 'ac_none', slot: 'acc', name: 'Không đội mũ / kính', price: 0 },
  { id: 'ac_cap', slot: 'acc', name: 'Mũ lưỡi trai', price: 90000 },
  { id: 'ac_kinh', slot: 'acc', name: 'Kính râm', price: 150000 },
  { id: 'ac_helmet', slot: 'acc', name: 'Mũ bảo hiểm 3/4', price: 180000 },
];
export const DEFAULT_WEAR = { jacket: 'jk_den', shirt: 'sh_soc', pants: 'pt_jean', acc: 'ac_none' };
export const byId = new Map(CATALOG.map((c) => [c.id, c]));

export class Outfit {
  constructor(hero) {
    this.hero = hero;
    hero.model.traverse((o) => { if (o.isMesh && o.material?.name === 'Outfit') this.mat = o.material; if (o.isBone && o.name === 'head') this.head = o; });
    this.wear = { ...DEFAULT_WEAR };
    this.acc = null;
  }

  // phân vùng ảnh vải một lần: 0 nền, 1 áo khoác, 2 áo trong (sọc), 3 quần jean
  prepare() {
    if (this.ready || !this.mat?.map?.image) return !!this.ready;
    const img = this.mat.map.image;
    const W = img.width, H = img.height;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const src = g.getImageData(0, 0, W, H);
    const d = src.data, n = W * H;
    const red = new Uint8Array(n), cls = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2];
      if (r > gg + 45 && r > b + 30) red[i] = 1;
      if (Math.max(r, gg, b) < 16) cls[i] = 0;
      else if (b > r + 22 && b > gg + 6) cls[i] = 3;
      else cls[i] = 1;
    }
    // sọc đen xen sọc đỏ: nới vùng đỏ ra 7 px để lấy trọn áo sọc
    const R = Math.round(7 * W / 1024);
    const near = new Uint8Array(n);
    for (let y = 0; y < H; y++) { let last = -1e9; for (let x = 0; x < W; x++) { if (red[y * W + x]) last = x; if (x - last <= R) near[y * W + x] = 1; } last = 1e9; for (let x = W - 1; x >= 0; x--) { if (red[y * W + x]) last = x; if (last - x <= R) near[y * W + x] = 1; } }
    const near2 = new Uint8Array(n);
    for (let x = 0; x < W; x++) { let last = -1e9; for (let y = 0; y < H; y++) { if (near[y * W + x]) last = y; if (y - last <= R) near2[y * W + x] = 1; } last = 1e9; for (let y = H - 1; y >= 0; y--) { if (near[y * W + x]) last = y; if (last - y <= R) near2[y * W + x] = 1; } }
    for (let i = 0; i < n; i++) if (near2[i] && cls[i] !== 0 && cls[i] !== 3) cls[i] = 2;
    // độ sáng trung bình mỗi vùng (để giữ nếp vải khi đổi màu)
    const sum = [0, 0, 0, 0], cnt = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) { const L = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]; sum[cls[i]] += L; cnt[cls[i]]++; }
    this.mean = sum.map((s, k) => s / Math.max(1, cnt[k]));
    this.src = src; this.cls = cls; this.canvas = c; this.ctx = g;
    this.tex = new THREE.CanvasTexture(c);
    const t0 = this.mat.map;
    Object.assign(this.tex, { flipY: t0.flipY, colorSpace: t0.colorSpace, wrapS: t0.wrapS, wrapT: t0.wrapT, anisotropy: t0.anisotropy });
    this.orig = t0;
    this.ready = true;
    return true;
  }

  // wear: { jacket, shirt, pants, acc } (id trong CATALOG)
  apply(wear) {
    this.wear = { ...DEFAULT_WEAR, ...wear };
    const cols = [null, byId.get(this.wear.jacket)?.color, byId.get(this.wear.shirt)?.color, byId.get(this.wear.pants)?.color];
    if (cols.some(Boolean) && this.prepare()) {
      const out = this.ctx.createImageData(this.src.width, this.src.height);
      const s = this.src.data, o = out.data, cls = this.cls;
      const rgb = cols.map((h) => h && new THREE.Color(h).convertSRGBToLinear());
      for (let i = 0, n = cls.length; i < n; i++) {
        const k = cls[i], j = i * 4;
        const C = rgb[k];
        if (!C) { o[j] = s[j]; o[j + 1] = s[j + 1]; o[j + 2] = s[j + 2]; o[j + 3] = 255; continue; }
        // độ sáng tương đối so với trung bình vùng → nếp gấp, đường may vẫn còn
        const L = (0.3 * s[j] + 0.59 * s[j + 1] + 0.11 * s[j + 2]) / (this.mean[k] || 1);
        const f = Math.min(1.8, Math.max(0.15, L));
        o[j] = lin2srgb(C.r * f); o[j + 1] = lin2srgb(C.g * f); o[j + 2] = lin2srgb(C.b * f); o[j + 3] = 255;
      }
      this.ctx.putImageData(out, 0, 0);
      this.tex.needsUpdate = true;
      this.mat.map = this.tex;
    } else if (this.orig) this.mat.map = this.orig;
    this.mat.needsUpdate = true;
    this.setAcc(this.wear.acc);
  }

  setAcc(id) {
    if (this.acc) { this.acc.removeFromParent(); this.acc = null; }
    if (!this.head || !id || id === 'ac_none') return;
    const o = id === 'ac_cap' ? cap() : id === 'ac_kinh' ? sunglasses() : id === 'ac_helmet' ? helmet34() : null;
    if (!o) return;
    this.head.add(o);
    this.acc = o;
  }
}

const lin2srgb = (v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.min(1, v), 1 / 2.4) - 0.055));

// toạ độ trong khung xương đầu (MakeHuman: y lên, z ra trước mặt), đơn vị mét
function cap() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x1d2c5a, roughness: 0.8 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.118, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1.0, 0.92, 1.1), m);
  dome.position.set(0, 0.078, 0.004);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.008, 18, 1, false, -Math.PI / 2, Math.PI).scale(1.1, 1, 1.05), m);
  brim.position.set(0, 0.083, 0.108); brim.rotation.x = 0.1;
  g.add(dome, brim);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function sunglasses() {
  const g = new THREE.Group();
  const lens = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.05, metalness: 0.6 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 });
  for (const s of [1, -1]) {
    const L = new THREE.Mesh(new THREE.CircleGeometry(0.023, 16).scale(1.25, 0.9, 1), lens);
    L.position.set(s * 0.033, 0.03, 0.104);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.005, 0.11), frame);
    arm.position.set(s * 0.07, 0.033, 0.05);
    g.add(L, arm);
  }
  const br = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.004, 0.004), frame);
  br.position.set(0, 0.036, 0.105); g.add(br);
  return g;
}
function helmet34() {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.3 });
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(1, 0.95, 1.12), shell);
  h.position.set(0, 0.07, -0.012);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.136, 20, 8, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.42, Math.PI * 0.14).scale(1, 0.95, 1.12),
    new THREE.MeshStandardMaterial({ color: 0x6d8796, roughness: 0.05, transparent: true, opacity: 0.45, depthWrite: false }));
  visor.position.set(0, 0.07, -0.012);
  g.add(h, visor);
  h.castShadow = true;
  return g;
}
