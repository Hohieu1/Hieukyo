// Mẫu xe (GLB dựng bằng tools/assets/vehicles2.py): nạp một lần, nhân bản dùng chung lưới + vật liệu.
// Màu sơn theo từng xe (vật liệu 'paint*' nhân bản theo bảng màu, dùng chung giữa các xe cùng màu),
// bánh xe quay quanh trục, cửa xe buýt trượt mở, biển LED tuyến vẽ bằng canvas.
// Nhận diện màu sắc hư cấu: không dùng logo / tên thương hiệu thật.
import * as THREE from 'three';
import { GLTFLoader } from '../../lib/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../../lib/addons/libs/meshopt_decoder.module.js';

const url = (p) => (globalThis.ASSET_URLS && globalThis.ASSET_URLS[p]) || new URL('../../' + p, import.meta.url).href;

export const MOTOS = ['moto_wave', 'moto_sirius', 'moto_exciter', 'moto_vision', 'moto_airblade', 'moto_lead', 'moto_escooter'];
export const CARS = ['car_taxi', 'car_family', 'car_ride', 'truck'];

const PALETTE = {
  moto: [0x111214, 0xe9e9e6, 0xa3141a, 0x1d2c5a, 0x9aa0a6, 0x3d3f42, 0x6b4a2e, 0xd9cfbd, 0x7a0f14, 0x2f5d3a],
  car_taxi: [0xf3f3f0, 0x1d7a4c, 0xe4e6e8],               // taxi hư cấu: trắng / xanh lá
  car_family: [0xf2f2f0, 0xb8bcc0, 0x151618, 0x5a5e63, 0x6e1219, 0x1f3f78, 0x8a7a63],
  car_ride: [0xf2f2f0, 0xc5c9cd, 0x26292d, 0x8b1a1f],
  truck: [0xf4f4f2, 0x2a4f8f, 0xd8701f],
  bus: [0xf2c21b],                                          // xe buýt thành phố: thân vàng, dải đỏ (hư cấu, không logo)
};

export class VehicleModels {
  constructor() {
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.tpl = new Map();
    this.paint = new Map();
  }

  async init() {
    this.meta = await (await fetch(url('models/vehicles/vehicles.json'))).json();
    return this;
  }

  load(name) {
    if (this.tpl.has(name)) return this.tpl.get(name);
    const p = this.loader.loadAsync(url(`models/vehicles/${name}.glb`)).then((g) => {
      const scene = g.scene;
      scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
      return { name, scene, meta: this.meta[name] || {} };
    });
    this.tpl.set(name, p);
    return p;
  }

  paintMat(src, hex) {
    const k = src.uuid + '|' + hex;
    let m = this.paint.get(k);
    if (!m) { m = src.clone(); m.color.setHex(hex); this.paint.set(k, m); }
    return m;
  }

  // một chiếc xe: Object3D + bánh + cửa
  async make(name, rng = Math.random, opts = {}) {
    const T = await this.load(name);
    const root = T.scene.clone(true);
    const pal = PALETTE[name] || PALETTE.moto;
    const hex = opts.color ?? pal[Math.floor(rng() * pal.length)];
    const wheels = [], doors = [];
    let led = null;
    root.traverse((o) => {
      const top = (re) => re.test(o.name) && !(o.parent && re.test(o.parent.name));
      if (top(/^wheel/)) wheels.push(o);
      if (top(/^door_/)) doors.push({ o, x: o.position.x, z: o.position.z, k: +(o.name.match(/_(\d)/) || [0, 0])[1] });
      if (!o.isMesh) return;
      const swap = (m) => {
        if (/paint/.test(m.name) && !/trim/.test(m.name)) return this.paintMat(m, hex);
        if (/led_sign/.test(m.name) && opts.ledText) {
          if (!led) led = makeLED(m, opts.ledText);
          if (!Array.isArray(o.material)) ledUV(o.geometry);
          return led;
        }
        return m;
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
    return { root, wheels, doors, meta: T.meta, name, color: hex };
  }
}

// UV phẳng cho các tấm LED (mỗi hướng mặt một khung 0..1, chữ đọc xuôi khi nhìn từ ngoài vào)
function ledUV(g) {
  if (g.userData.ledUV) return;
  g.userData.ledUV = true;
  const P = g.attributes.position, N = g.attributes.normal, n = P.count;
  const uv = new Float32Array(n * 2), cls = new Int8Array(n), box = {};
  for (let i = 0; i < n; i++) {
    const nx = N.getX(i), nz = N.getZ(i);
    const c = nz > 0.5 ? 0 : nz < -0.5 ? 1 : nx < -0.5 ? 2 : nx > 0.5 ? 3 : 4;
    cls[i] = c;
    const u = [P.getX(i), -P.getX(i), P.getZ(i), -P.getZ(i), P.getX(i)][c], v = P.getY(i);
    uv[2 * i] = u; uv[2 * i + 1] = v;
    const b = box[c] || (box[c] = [1e9, -1e9, 1e9, -1e9]);
    b[0] = Math.min(b[0], u); b[1] = Math.max(b[1], u); b[2] = Math.min(b[2], v); b[3] = Math.max(b[3], v);
  }
  for (let i = 0; i < n; i++) {
    const b = box[cls[i]];
    uv[2 * i] = (uv[2 * i] - b[0]) / (b[1] - b[0] || 1);
    uv[2 * i + 1] = (uv[2 * i + 1] - b[2]) / (b[3] - b[2] || 1);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// biển LED tuyến: chữ hổ phách trên nền đen
function makeLED(src, text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#050302'; g.fillRect(0, 0, 512, 64);
  g.fillStyle = '#ffb21a';
  g.font = 'bold 44px system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillText(text, 256, 34, 440);
  // lưới điểm LED
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let x = 0; x < 512; x += 4) g.fillRect(x, 0, 1, 64);
  for (let y = 0; y < 64; y += 4) g.fillRect(0, y, 512, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.6, roughness: 0.4 });
  m.name = 'led_sign_route';
  return m;
}
