// Đồ vật đường phố vẽ bằng InstancedMesh dùng chung cho cả thành phố (chỉ quanh người chơi):
// - mô hình GLB thật (cây 2 mức chi tiết, cột đèn, cột điện, trụ cứu hoả, thùng rác, tủ điện, nắp cống,
//   điều hoà, ghế nhựa, ghế đẩu, két, chậu cây, xe máy, ô tô),
// - mô hình dựng bằng mã: ban công lan can sắt (4 cỡ rộng), biển hiệu hộp đèn (bảng chữ tiếng Việt), bồn nước inox.
import * as THREE from 'three';
import { mergeGeometries } from '../../lib/addons/utils/BufferGeometryUtils.js';
import { SIDE } from './chunkBuild.js';

const MAX = {
  lamp: 500, pole: 400, hydrant: 60, trash: 80, ubox: 60, manhole: 80, aircon: 1600, chair: 200, stool: 200,
  crate: 60, potplant: 60, moto: 700, car: 220, tank: 450, sign: 900,
};
const TREE_MAX = [450, 2600];
const BALC_W = [2.0, 2.6, 3.2, 3.8];
const SIGN_TEXT = [
  ['PHỞ BÒ GIA TRUYỀN', 'Phở tái · chín · nạm'], ['CÀ PHÊ', 'Cà phê trứng · nâu đá'], ['TẠP HOÁ', 'Bánh kẹo · nước giải khát'], ['BÁNH MÌ', 'Pa tê · xíu mại'],
  ['NHÀ THUỐC', 'Thuốc tân dược'], ['CẮT TÓC NAM', 'Gội đầu · cạo mặt'], ['SỬA XE MÁY', 'Thay dầu · vá săm'], ['BÚN CHẢ', 'Nem cua bể'],
  ['VĂN PHÒNG PHẨM', 'Photo · in màu'], ['ĐIỆN THOẠI', 'Sửa chữa · phụ kiện'], ['BIA HƠI', 'Đồ nhậu bình dân'], ['TRÀ CHANH', 'Hướng dương · nhân trần'],
  ['THỜI TRANG', 'Quần áo nam nữ'], ['GIÀY DÉP', 'Hàng Việt Nam'], ['VÀNG BẠC', 'Mua bán · cầm đồ'], ['MẮT KÍNH', 'Đo mắt miễn phí'],
  ['NHÀ NGHỈ', 'Phòng điều hoà'], ['KARAOKE', 'Phòng VIP'], ['CƠM BÌNH DÂN', 'Cơm văn phòng'], ['BÚN BÒ HUẾ', 'Bún riêu cua'],
  ['ĐIỆN NƯỚC', 'Thiết bị vệ sinh'], ['SƠN NƯỚC', 'Sơn · bột bả'], ['HOA TƯƠI', 'Điện hoa toàn quốc'], ['NHA KHOA', 'Răng hàm mặt'],
  ['CHÈ', 'Chè thập cẩm'], ['XÔI', 'Xôi xéo · xôi gà'], ['GẠO', 'Gạo tám thơm'], ['KHÓA', 'Làm chìa khoá'],
  ['BÁNH CUỐN', 'Thanh Trì'], ['NỘI THẤT', 'Bàn ghế gỗ'], ['ẢNH VIỆN', 'Chụp ảnh cưới'], ['MIẾN LƯƠN', 'Miến trộn'],
];
const SIGN_COLORS = [['#c8201e', '#ffe14a'], ['#0d4fa0', '#ffffff'], ['#ffd21f', '#c11717'], ['#f4f2ec', '#1b3d8f'], ['#127a3a', '#ffffff'], ['#5a1a6e', '#ffe9a0'], ['#e35d10', '#ffffff'], ['#1e1e1e', '#ffcc33']];

class Pool {
  constructor(scene, parts, max, { shadow = true, colors = null } = {}) {
    this.max = max; this.n = 0;
    this.meshes = parts.map((p) => {
      const m = new THREE.InstancedMesh(p.geo, p.mat, max);
      m.count = 0; m.castShadow = shadow; m.receiveShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (colors && p.tint) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3); }
      scene.add(m);
      return m;
    });
  }
  begin() { this.n = 0; }
  push(m4, color) {
    if (this.n >= this.max) return -1;
    for (const m of this.meshes) { m.setMatrixAt(this.n, m4); if (color && m.instanceColor) m.setColorAt(this.n, color); }
    return this.n++;
  }
  end() {
    for (const m of this.meshes) {
      m.count = this.n; m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      if (this.n) m.computeBoundingSphere(); else m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0);
    }
  }
}

function signAtlas(low) {
  const W = low ? 1024 : 2048, H = W / 2, cw = W / 4, ch = H / 8;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  SIGN_TEXT.forEach(([big, small], i) => {
    const x = (i % 4) * cw, y = (7 - Math.floor(i / 4)) * ch;     // hàng 0 ở đáy ảnh (uv.y = 0)
    const [bg, fg] = SIGN_COLORS[(i * 5) % SIGN_COLORS.length];
    const gr = g.createLinearGradient(x, y, x, y + ch);
    gr.addColorStop(0, bg); gr.addColorStop(1, shade(bg, -0.18));
    g.fillStyle = gr; g.fillRect(x, y, cw, ch);
    g.strokeStyle = fg; g.lineWidth = ch * 0.04; g.strokeRect(x + ch * 0.06, y + ch * 0.06, cw - ch * 0.12, ch - ch * 0.12);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = ch * 0.46;
    g.font = `900 ${fs}px "Arial Black", Arial, Helvetica, sans-serif`;
    while (g.measureText(big).width > cw * 0.9 && fs > 8) { fs -= 2; g.font = `900 ${fs}px "Arial Black", Arial, Helvetica, sans-serif`; }
    g.fillText(big, x + cw / 2, y + ch * 0.42);
    g.font = `600 ${ch * 0.17}px Arial, Helvetica, sans-serif`;
    g.fillText(small + '  ·  ĐT 09' + String(10000000 + ((i * 7919) % 89999999)).slice(0, 8).replace(/(\d{2})(\d{3})(\d{3})/, '$1 $2 $3'), x + cw / 2, y + ch * 0.8);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(v * (1 + k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

// lan can sắt hoa (vân alpha), 1 m × 1 m
function railTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.fillStyle = '#fff';
  g.lineWidth = 9; g.strokeRect(0, 4, S, 0); g.beginPath(); g.moveTo(0, 6); g.lineTo(S, 6); g.moveTo(0, S - 10); g.lineTo(S, S - 10); g.stroke();
  g.lineWidth = 5;
  for (let x = 12; x < S; x += 25.6) { g.beginPath(); g.moveTo(x, 6); g.lineTo(x, S - 10); g.stroke(); }
  g.lineWidth = 4;
  for (let x = 25; x < S; x += 51.2) { g.beginPath(); g.arc(x, S * 0.5, 12, 0, Math.PI * 2); g.stroke(); }
  g.beginPath(); g.moveTo(0, S * 0.3); g.lineTo(S, S * 0.3); g.moveTo(0, S * 0.7); g.lineTo(S, S * 0.7); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

function balconyParts(assets, w, mats) {
  const slab = new THREE.BoxGeometry(w, 0.14, 1.05).translate(0, -0.07, 0.525);
  // mặt lan can: trước + hai bên (uv theo mét để hoa văn không bị kéo giãn)
  const pos = [], uv = [], nor = [];
  const quad = (a, b, c, d, u0, u1, n) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1); for (let k = 0; k < 6; k++) nor.push(...n); };
  const h = 1.0, z = 1.0, x = w / 2 - 0.03;
  quad([-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z], 0, w, [0, 0, 1]);
  quad([x, 0, z], [x, 0, 0.02], [x, h, 0.02], [x, h, z], 0, 1, [1, 0, 0]);
  quad([-x, 0, 0.02], [-x, 0, z], [-x, h, z], [-x, h, 0.02], 0, 1, [-1, 0, 0]);
  const rail = new THREE.BufferGeometry();
  rail.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rail.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  rail.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // tay vịn tròn
  const tube = (len) => new THREE.CylinderGeometry(0.028, 0.028, len, 8, 1, false);
  const top = mergeGeometries([
    tube(w - 0.04).rotateZ(Math.PI / 2).translate(0, h, z),
    tube(z).rotateX(Math.PI / 2).translate(x, h, z / 2),
    tube(z).rotateX(Math.PI / 2).translate(-x, h, z / 2),
  ].map((g) => g.toNonIndexed()));
  return [
    { geo: slab, mat: mats.slab, tint: false },
    { geo: rail, mat: mats.rail },
    { geo: top, mat: mats.handrail },
  ];
}

function tankParts() {
  const body = new THREE.CylinderGeometry(0.55, 0.55, 1.6, 18, 1, true).rotateZ(Math.PI / 2);
  const capA = new THREE.SphereGeometry(0.55, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.32, 1, 1).rotateZ(-Math.PI / 2).translate(0.8, 0, 0);
  const capB = new THREE.SphereGeometry(0.55, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.32, 1, 1).rotateZ(Math.PI / 2).translate(-0.8, 0, 0);
  const lid = new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12).translate(0, 0.58, 0);
  const shell = mergeGeometries([body, capA, capB, lid].map((g) => g.toNonIndexed())).translate(0, 0.85, 0);
  const legs = [];
  for (const sx of [-0.55, 0.55]) {
    legs.push(new THREE.BoxGeometry(0.06, 0.32, 1.0).translate(sx, 0.2, 0));
    legs.push(new THREE.CylinderGeometry(0.58, 0.58, 0.06, 14, 1, true, Math.PI * 0.5, Math.PI).rotateZ(Math.PI / 2).translate(sx, 0.85, 0));
  }
  const stand = mergeGeometries(legs.map((g) => g.toNonIndexed()));
  // vân inox: các gân tròn
  const c = document.createElement('canvas'); c.width = 8; c.height = 128;
  const g = c.getContext('2d');
  for (let y = 0; y < 128; y++) { const v = 200 + 40 * Math.sin(y / 128 * Math.PI * 14) ** 8; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(0, y, 8, 1); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return [
    { geo: shell, mat: new THREE.MeshStandardMaterial({ color: 0xe8ecef, map: tex, metalness: 1, roughness: 0.22 }) },
    { geo: stand, mat: new THREE.MeshStandardMaterial({ color: 0x5b5f63, metalness: 0.7, roughness: 0.5 }) },
  ];
}

function signParts(atlas) {
  // hộp đèn biển hiệu 1 m × 1 m (co theo instance), mặt trước dùng bảng chữ
  const front = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0.11);
  const box = new THREE.BoxGeometry(1.02, 1.02, 0.1).translate(0, 0.5, 0.055);
  const mat = new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlas, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aSign;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_MAP
        vMapUv = vec2( ( mod( aSign, 4.0 ) + uv.x ) * 0.25, ( floor( aSign / 4.0 ) + uv.y ) * 0.125 );
      #endif
      #ifdef USE_EMISSIVEMAP
        vEmissiveMapUv = vMapUv;
      #endif`);
  };
  mat.customProgramCacheKey = () => 'sign';
  return [
    { geo: front, mat, sign: true },
    { geo: box, mat: new THREE.MeshStandardMaterial({ color: 0x2a2c2e, metalness: 0.6, roughness: 0.45 }) },
  ];
}

export function makeProps(scene, assets, quality) {
  const low = quality !== 'high';
  const pools = {};
  const shared = { time: { value: 0 } };
  const M = assets ? assets.models : {};
  // lá cây đung đưa nhẹ theo gió (pha theo vị trí từng cây)
  const sway = (mat) => {
    if (mat.userData.sway) return;
    mat.userData.sway = true;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = shared.time;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3( instanceMatrix[3][0], 0.0, instanceMatrix[3][2] );
          float k = max( 0.0, position.y - 2.0 ) * 0.022;
          float ph = uTime * 1.4 + ip.x * 0.37 + ip.z * 0.21;
          transformed.x += sin( ph ) * k + sin( ph * 2.7 + position.y ) * k * 0.35;
          transformed.z += cos( ph * 0.8 ) * k * 0.7;
        #endif`);
    };
    mat.customProgramCacheKey = () => 'sway';
  };
  for (const t of ['tree_a', 'tree_b', 'tree_c']) {
    const parts = M[t];
    if (!parts) continue;
    for (const lod of [0, 1]) {
      const ps = parts.filter((p) => p.lod === lod);
      ps.forEach((p) => { if (p.mat.userData.foliage) { sway(p.mat); p.mat.color.multiplyScalar(1.12); } });
      pools[t + ':' + lod] = new Pool(scene, ps, TREE_MAX[lod], { shadow: true });
    }
  }
  for (const k of Object.keys(MAX)) {
    if (k === 'tank' || k === 'sign' || !M[k]) continue;
    const tint = k === 'moto' || k === 'car';
    const parts = M[k].map((p) => ({ ...p, tint: tint && /body|paint/i.test(p.mat.name) }));
    pools[k] = new Pool(scene, parts, MAX[k] * (low ? 0.6 : 1) | 0, { shadow: k !== 'manhole', colors: tint });
  }
  pools.tank = new Pool(scene, tankParts(), MAX.tank * (low ? 0.6 : 1) | 0);
  const atlas = signAtlas(low);
  const sp = signParts(atlas);
  pools.sign = new Pool(scene, sp, MAX.sign * (low ? 0.6 : 1) | 0, { shadow: false });
  const signIdx = new THREE.InstancedBufferAttribute(new Float32Array(pools.sign.max), 1);
  pools.sign.meshes[0].geometry.setAttribute('aSign', signIdx);
  const signMat = sp[0].mat;
  // ban công
  const rt = railTexture();
  const plaster = assets?.ground?.plaster;
  const balcMats = {
    slab: new THREE.MeshStandardMaterial(plaster ? { map: plaster.d, normalMap: plaster.n, roughness: 0.9, color: 0xe6e0d4 } : { color: 0xddd6c8, roughness: 0.9 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x23282a, alphaMap: rt, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.45 }),
    handrail: new THREE.MeshStandardMaterial({ color: 0x23282a, metalness: 0.6, roughness: 0.4 }),
  };
  BALC_W.forEach((w, i) => { pools['balcony' + i] = new Pool(scene, balconyParts(assets, w, balcMats), (low ? 500 : 900) / (i < 2 ? 1 : 2) | 0, { shadow: !low }); });
  // bóng đèn đường (phát sáng ban đêm)
  let lampHead = 4.6;
  if (M.lamp) {
    const bb = new THREE.Box3();
    for (const p of M.lamp) { p.geo.computeBoundingBox(); bb.union(p.geo.boundingBox); }
    lampHead = bb.max.y - 0.48;
  }
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0x333333 });
  pools.bulb = new Pool(scene, [{ geo: new THREE.SphereGeometry(0.17, 12, 8).translate(0, lampHead, 0), mat: bulbMat }], MAX.lamp, { shadow: false });

  const tmp = new THREE.Matrix4(), sc = new THREE.Matrix4(), col = new THREE.Color();
  const MOTO_COL = [0xb81d1d, 0x1f1f1f, 0xe8e6e0, 0x1d4fa3, 0x7a7d80, 0xc9a227, 0x2d6b3a, 0x8a1a5a];
  const CAR_COL = [0xf2f2f0, 0x1c1c1e, 0x9aa0a6, 0x7b1e1e, 0x1f3e75, 0xc7c1b4];
  return {
    get lampHead() { return lampHead; },
    begin() { for (const k in pools) pools[k].begin(); },
    // kind: loại; m4: ma trận đặt; p: tham số (cây: mức chi tiết; biển: chỉ số + rộng/100; ban công: rộng; xe: màu)
    push(kind, m4, p = 0, d2 = 0) {
      if (kind.startsWith('tree')) { pools[kind + ':' + (p | 0)]?.push(m4); return; }
      if (kind === 'balcony') {
        let i = 0; while (i < BALC_W.length - 1 && BALC_W[i + 1] <= p + 0.15) i++;
        pools['balcony' + i].push(m4);
        return;
      }
      if (kind === 'sign') {
        const idx = Math.floor(p), w = Math.max(1.5, (p - idx) * 100), h = Math.min(1.0, Math.max(0.62, w / 4.2));
        tmp.copy(m4).multiply(sc.makeScale(w, h, 1));
        const n = pools.sign.push(tmp);
        if (n >= 0) signIdx.setX(n, idx % 32);
        return;
      }
      if (kind === 'manhole') { tmp.copy(m4); tmp.elements[13] -= 0.055; pools.manhole?.push(tmp); return; }
      if (kind === 'moto') { pools.moto?.push(m4, col.setHex(MOTO_COL[p % MOTO_COL.length])); return; }
      if (kind === 'car') { pools.car?.push(m4, col.setHex(CAR_COL[p % CAR_COL.length])); return; }
      pools[kind]?.push(m4);
      if (kind === 'lamp') pools.bulb.push(m4);
    },
    end() { for (const k in pools) pools[k].end(); signIdx.needsUpdate = true; },
    update(dt, night) {
      shared.time.value += dt;
      const on = night > 0.35 ? Math.min(1, (night - 0.35) / 0.4) : 0;
      bulbMat.color.setRGB(0.25 + on * 2.6, 0.25 + on * 2.0, 0.25 + on * 1.2);
      signMat.emissiveIntensity = on * 0.85;
    },
    pools,
  };
}
