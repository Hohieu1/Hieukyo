// Khu phố mẫu dựng tay bằng Blender (tools/assets/houses.py): bờ bắc phố Trần Nguyên Hãn, sát nơi xuất phát.
// 10 nhà ống, 2 nhà phố cổ, 1 siêu thị mini mặt phố, 1 nhà tập thể cũ, 1 ngõ nhỏ có 6 nhà, cột + dây điện,
// biển tên ngõ, xe máy đỗ, ghế nhựa, chậu cây, cây xanh. Bản đồ OSM trong vùng này bị gỡ (City.excl).
//
// Hiệu năng (iPhone): mọi căn dùng chung vật liệu theo tên (màu sơn riêng từng căn nằm trong màu đỉnh),
// hình gộp theo vật liệu → khối nhà ~35 lệnh vẽ cho cả khu; chi tiết nhỏ (lan can, điều hoà, cây, biển số…)
// gộp theo 4 cụm, chỉ hiện khi người chơi ở gần cụm đó (LOD).
import * as THREE from 'three';
import { GLTFLoader } from '../../lib/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from '../../lib/addons/utils/BufferGeometryUtils.js';
import { SIDE } from './chunkBuild.js';

// tim đường (đi từ ngã tư phía tây sang đông) và mặt tiền cách tim đường F mét về phía bắc
const A = [147, -1], B = [316, -17];
const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
const T = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];      // dọc phố
const N = [T[1], -T[0]];                               // vuông góc, hướng bắc (vào trong khối nhà)
const F = 10.4;                                        // nửa lòng đường 6 m + vỉa hè 4,4 m
const P = (s, q) => [A[0] + T[0] * s + N[0] * q, A[1] + T[1] * s + N[1] * q];
const yawTo = (dx, dz) => Math.atan2(dx, dz);          // xoay để trục +Z của mô hình chỉ về (dx,dz)

const ALLEY_W = 3.6;
// dãy mặt phố, từ tây sang đông (bề rộng lấy từ houses.json); null = miệng ngõ; số = khoảng trống
// { lot, W }: lô đất trống cho công trình dựng riêng (cây xăng ở góc ngã tư phía đông, js/world/shops.js)
const ROW = ['shop01', 'tube01', 'tube02', 'tube03', 'tube04', 'tube05', null, 'tube06', 'tube07', 'tube08', 'tube09', 'tube10', 'oldq01', 'oldq02', 5, 'tapthe01', 2, 'villa01', 1, { lot: 'gas', W: 15 }];
// nhà có cửa hàng chơi được (js/world/shops.js tự bày bàn ghế, quầy, biển): không đặt xe máy / ghế ngẫu nhiên trước cửa
export const VENUE_HOUSES = new Set(['shop01', 'tube02', 'tube04', 'tube07', 'tube08', 'tube09', 'tube10']);
// hình học phố cho các module khác: điểm (s dọc phố, q từ tim đường vào trong khối nhà) → (x, z)
export const STREET = { A, T, N, F, P, yawTo };
// công trình phía sau dãy mặt phố (vẫn quay mặt ra phố): chung cư cao tầng sau nhà tập thể, chung cư mini sau dãy nhà ống
const BACK = [['cc01', 'tapthe01', F + 26], ['cc02', 66, F + 25]];
const S0 = 12;                                         // bắt đầu cách ngã tư 12 m
const NGO_W = ['ngo01', 'ngo03', 'ngo05'], NGO_E = ['ngo02', 'ngo04', 'ngo06'];

// vùng loại trừ bản đồ OSM: từ mặt tiền vào sâu 62 m
export const SAMPLE_EXCL = [[...P(S0 - 4, F - 0.3), ...P(S0 + 146, F - 0.3), ...P(S0 + 146, F + 62), ...P(S0 - 4, F + 62)]];

export class SampleBlock {
  constructor({ scene, col, assets, low, base }) {
    this.scene = scene; this.col = col; this.assets = assets; this.low = low;
    this.base = base;
    this.group = new THREE.Group(); this.group.name = 'sampleBlock';
    this.clusters = [];
    this.mats = new Map();
    this.info = null;
  }

  url(p) { return new URL(p, this.base).href; }

  async load() {
    const info = this.info = await (await fetch(this.url('models/houses/houses.json'))).json();
    // ---- bố trí
    const place = [];   // {id, x, z, yaw, s}
    let s = S0;
    for (const id of ROW) {
      if (id === null) { this.alleyS = s + ALLEY_W / 2; s += ALLEY_W + 0.2; continue; }
      if (typeof id === 'number') { s += id; continue; }
      if (id.lot) { const [x, z] = P(s + id.W / 2, F); (this.lots ||= []).push({ id: id.lot, x, z, yaw: yawTo(-N[0], -N[1]), s: s + id.W / 2, q: F, W: id.W }); s += id.W + 0.2; continue; }
      const W = info[id].W;
      const q = id === 'tapthe01' ? F + 7 : F;           // tập thể lùi vào, có sân trước
      const [x, z] = P(s + W / 2, q);
      place.push({ id, x, z, yaw: yawTo(-N[0], -N[1]), s: s + W / 2, q, W, D: info[id].D });
      s += W + 0.2;
    }
    this.end = s;
    if (s > 160) console.warn('khu phố mẫu tràn tới ngã tư', s);
    for (const [id, at, q] of BACK) {
      const sc = typeof at === 'number' ? at : place.find((p) => p.id === at).s;
      const [x, z] = P(sc, q);
      place.push({ id, x, z, yaw: yawTo(-N[0], -N[1]), s: sc, q, W: info[id].W, D: info[id].D, back: true });
    }
    // nhà trong ngõ: hai bên ngõ, mặt nhà quay vào ngõ, bắt đầu sau lưng dãy mặt phố
    for (const [list, side] of [[NGO_W, -1], [NGO_E, 1]]) {
      let q = F + 19.5;
      for (const id of list) {
        const W = info[id].W;
        const [x, z] = P(this.alleyS + side * ALLEY_W / 2, q + W / 2);
        place.push({ id, x, z, yaw: yawTo(-side * T[0], -side * T[1]), s: this.alleyS + side * ALLEY_W / 2, q: q + W / 2, W, D: info[id].D, ngo: side });
        q += W + 0.25;
      }
      this.alleyEnd = Math.max(this.alleyEnd || 0, q + 2);
    }
    this.place = place;

    // ---- tải mô hình (song song), gộp hình theo vật liệu
    const loader = new GLTFLoader();
    const ids = [...new Set(place.map((p) => p.id))];
    const scenes = {};
    await Promise.all(ids.map((id) => loader.loadAsync(this.url(`models/houses/${id}.gltf`)).then((g) => { scenes[id] = g.scene; })));
    const nC = 4, cl = Array.from({ length: nC }, () => ({ main: new Map(), detail: new Map(), cx: 0, cz: 0, n: 0 }));
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), One = new THREE.Vector3(1, 1, 1);
    for (const p of place) {
      const root = scenes[p.id];
      root.updateMatrixWorld(true);
      M.compose(V.set(p.x, SIDE, p.z), Q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, p.yaw), One);
      const ci = Math.min(nC - 1, Math.max(0, Math.floor((p.s - S0) / ((this.end - S0) / nC))));
      const C = cl[ci]; C.cx += p.x; C.cz += p.z; C.n++;
      root.traverse((o) => {
        if (!o.isMesh) return;
        let layer = 'main';
        for (let a = o; a; a = a.parent) if (/detail/.test(a.name)) { layer = 'detail'; break; }
        const [baseName, hex] = o.material.name.split('#');
        const g = this.prep(o.geometry, hex);
        g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(M, o.matrixWorld));
        if (!this.mats.has(baseName)) this.mats.set(baseName, this.material(o.material, baseName));
        const bucket = layer === 'main' ? cl[0].main : C.detail;     // thân nhà: gộp cả khu (ít lệnh vẽ nhất)
        if (!bucket.has(baseName)) bucket.set(baseName, []);
        bucket.get(baseName).push(g);
      });
      this.collide(p);
    }
    for (const C of cl) {
      C.cx /= Math.max(1, C.n); C.cz /= Math.max(1, C.n);
      C.objs = {};
      for (const layer of ['main', 'detail']) {
        const grp = new THREE.Group();
        for (const [name, list] of C[layer]) {
          const geo = mergeGeometries(list, false);
          for (const g of list) g.dispose();
          if (!geo) continue;
          const mesh = new THREE.Mesh(geo, this.mats.get(name));
          mesh.castShadow = !this.low && layer === 'main' && !/^(glass|interior|light|a_leaves)/.test(name);
          mesh.receiveShadow = !this.low;
          mesh.matrixAutoUpdate = false;
          grp.add(mesh);
        }
        grp.matrixAutoUpdate = false;
        C.objs[layer] = grp;
        this.group.add(grp);
      }
      C.main = C.detail = null;
      this.clusters.push(C);
    }
    // vân thừa của các bản sao vật liệu (mỗi tệp gltf tự tạo vật liệu riêng) → giải phóng
    for (const id of ids) scenes[id].traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (!this.isKept(o.material)) disposeMat(o.material, this.mats); } });

    this.props();
    this.scene.add(this.group);
    return this;
  }

  isKept(m) { for (const k of this.mats.values()) if (k === m) return true; return false; }

  // chuẩn hoá thuộc tính (vị trí, pháp tuyến, uv, màu đỉnh = màu sơn của căn) để gộp được
  prep(src, hex) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.attributes.position.clone());
    g.setAttribute('normal', src.attributes.normal.clone());
    const n = src.attributes.position.count;
    g.setAttribute('uv', src.attributes.uv ? src.attributes.uv.clone() : new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const c = new THREE.Color(hex ? '#' + hex : '#ffffff');
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (src.index) g.setIndex(src.index.clone());
    return g.index ? g : g.toNonIndexed();
  }

  material(m, name) {
    m.name = name;
    m.vertexColors = true;
    m.color?.set(0xffffff);
    m.side = THREE.DoubleSide;
    m.envMapIntensity = 0.8;
    if (name.startsWith('a_')) { m.alphaTest = 0.5; m.transparent = false; m.alphaToCoverage = !this.low; }
    if (name === 'glass' || name === 'glass_blue') { m.color.set(name === 'glass' ? 0x2a3338 : 0x2a4048); m.metalness = 0.25; m.roughness = 0.08; m.envMapIntensity = 0.55; m.vertexColors = false; }
    if (name === 'glass_rail') { m.transparent = true; m.opacity = 0.35; m.depthWrite = false; }
    if (name === 'light') { m.emissive = new THREE.Color(0xfff2d0); m.emissiveIntensity = 0.8; }
    if (this.low) { m.normalMap = null; m.roughnessMap = null; m.metalnessMap = null; }
    for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k]) { m[k].anisotropy = this.low ? 1 : 4; }
    m.needsUpdate = true;
    return m;
  }

  // va chạm: tường bao thân nhà (houses.json 'body' nếu có, không thì cả nền), hàng rào, sàn mái đứng được
  local(p, bx, by) {      // toạ độ Blender của mô hình (x ngang, y sâu vào trong) → thế giới
    const ux = Math.cos(p.yaw), uz = -Math.sin(p.yaw), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    return [p.x + ux * bx - fx * by, p.z + uz * bx - fz * by];
  }

  collide(p) {
    const I = this.info[p.id];
    const [x0, x1, y0, y1] = I.body || [-p.W / 2 - 0.1, p.W / 2 + 0.1, 0, p.D];
    const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([a, b]) => this.local(p, a, b));
    const H = I.roofY ?? I.H - 2.6;
    for (let k = 0; k < 4; k++) this.col.wall(c[k][0], c[k][1], c[(k + 1) % 4][0], c[(k + 1) % 4][1], SIDE - 0.5, I.H, 'sample');
    this.col.floor(c.flat(), H, 'sample');
    for (const [a, b, e, f] of I.fence || []) {
      const A_ = this.local(p, a, b), B_ = this.local(p, e, f);
      this.col.wall(A_[0], A_[1], B_[0], B_[1], SIDE - 0.5, SIDE + 2.0, 'sample');
    }
  }

  // ---- đồ vật: nền bê tông ngõ, cột điện bê tông + dây, biển tên ngõ, xe máy, ghế nhựa, chậu cây, cây xanh
  props() {
    const A_ = this.assets?.models || {};
    const parts = new Map();          // "cụm|vật liệu" → [hình]; đồ nhỏ thuộc cụm gần nhất (ẩn khi ở xa)
    const R = mulberry(77);
    const tinted = new Map();
    const MOTO_COL = [0xb81d1d, 0x1f1f1f, 0xe8e6e0, 0x1d4fa3, 0x7a7d80, 0xc9a227, 0x2d6b3a, 0x8a1a5a];
    const SMALL = new Set(['moto', 'chair', 'stool', 'crate', 'potplant', 'trash']);
    const nearest = (x, z) => { let b = 0, bd = 1e9; this.clusters.forEach((C, i) => { const d = Math.hypot(C.cx - x, C.cz - z); if (d < bd) { bd = d; b = i; } }); return b; };
    const add = (k, x, z, yaw, sc = 1, y = SIDE) => {
      const m = A_[k]; if (!m) return;
      const ci = SMALL.has(k) ? nearest(x, z) : -1;
      const M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw), new THREE.Vector3(sc, sc, sc));
      for (const p of m) {
        if (p.lod) continue;
        let mat = p.mat;
        if (k === 'moto' && /body|paint/i.test(mat.name)) {     // sơn xe mỗi chiếc một màu
          const c = MOTO_COL[Math.floor(R() * MOTO_COL.length)];
          const ck = mat.uuid + c;
          if (!tinted.has(ck)) { const m2 = mat.clone(); m2.color.setHex(c); tinted.set(ck, m2); }
          mat = tinted.get(ck);
        }
        const key = ci + '|' + mat.uuid;
        if (!parts.has(key)) parts.set(key, { ci, mat, list: [] });
        parts.get(key).list.push(p.geo.clone().applyMatrix4(M));
      }
    };
    const al = this.alleyS;
    const alleyYaw = yawTo(N[0], N[1]);
    // nền ngõ bê tông (hơi cao hơn vỉa hè) + rãnh thoát nước
    const cm = this.mats.get('concrete2') || this.mats.get('concrete');
    const conc = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, map: cm?.map || null, normalMap: this.low ? null : cm?.normalMap || null });
    const len = this.alleyEnd - F + 0.5;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(ALLEY_W, 0.06, len), conc);
    this.fixUv(slab.geometry, ALLEY_W, len);
    const [sx, sz] = P(al, F - 0.3 + len / 2);
    slab.position.set(sx, SIDE + 0.03, sz); slab.rotation.y = alleyYaw; slab.receiveShadow = true;
    this.group.add(slab);
    const yard = new THREE.Mesh(new THREE.BoxGeometry(36, 0.05, 7), conc);       // sân trước nhà tập thể
    this.fixUv(yard.geometry, 36, 7);
    const tt = this.place.find((p) => p.id === 'tapthe01');
    const [yx, yz] = P(tt.s, F + 3.5); yard.position.set(yx, SIDE + 0.02, yz); yard.rotation.y = alleyYaw; yard.receiveShadow = true;
    this.group.add(yard);
    // cột điện bê tông: miệng ngõ + dọc ngõ; dây chằng chịt giữa các cột và kéo vào từng nhà
    const poles = [];
    const pole = (s, q) => { const [x, z] = P(s, q); add('pole', x, z, alleyYaw); poles.push([x, z]); return [x, z]; };
    const p0 = pole(al - ALLEY_W / 2 + 0.3, F - 0.6);
    const p1 = pole(al + ALLEY_W / 2 - 0.35, F + 16);
    const p2 = pole(al - ALLEY_W / 2 + 0.35, F + 30);
    const p3 = pole(al + ALLEY_W / 2 - 0.35, this.alleyEnd - 2);
    const pS = [pole(S0 + 30 + 34, F - 0.6), pole(S0 + 85, F - 0.6)];
    const wires = [];
    const wire = (a, b, ya, yb, sag) => wires.push([a, b, ya, yb, sag]);
    const chain = [p0, p1, p2, p3];
    for (let k = 0; k + 1 < chain.length; k++) for (let w = 0; w < 4; w++) wire(chain[k], chain[k + 1], 6.2 + w * 0.25, 6.2 + w * 0.22, 0.5 + w * 0.15);
    for (let w = 0; w < 5; w++) { wire(p0, pS[0], 6.4 + w * 0.2, 6.3 + w * 0.2, 0.7 + R() * 0.4); wire(pS[0], pS[1], 6.4 + w * 0.2, 6.4 + w * 0.2, 0.8 + R() * 0.4); }
    // dây vào nhà: từ cột gần nhất tới mép mặt tiền tầng 2
    for (const p of this.place) {
      if (p.id === 'tapthe01' || p.back) continue;
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      const hx = p.x + fx * 0.05 + Math.cos(p.yaw) * (p.W / 2 - 0.3), hz = p.z + fz * 0.05 - Math.sin(p.yaw) * (p.W / 2 - 0.3);
      let best = null, bd = 1e9;
      for (const q of poles) { const d = Math.hypot(q[0] - hx, q[1] - hz); if (d < bd) { bd = d; best = q; } }
      if (best && bd < 45) for (let w = 0; w < 2; w++) wire(best, [hx, hz], 6.0 + w * 0.3, 4.6 + w * 0.15, 0.3 + bd * 0.01);
    }
    this.group.add(this.wireMesh(wires));
    // tường hồi hai bên ngõ: cục nóng điều hoà, ống nước
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const [x, z] = P(al + side * (ALLEY_W / 2), F + 2.5 + k * 3.6 + R() * 1.5);
        add('aircon', x - side * T[0] * 0.02, z - side * T[1] * 0.02, yawTo(-side * T[0], -side * T[1]), 1, 3.2 + Math.floor(R() * 3) * 3.4);
      }
    }
    // biển tên ngõ (xanh dương, chữ trắng) gắn trên cột miệng ngõ
    this.group.add(this.streetSign(p0[0], p0[1], 3.2, yawTo(-N[0], -N[1]), 'NGÕ 18', 'PHỐ TRẦN NGUYÊN HÃN'));
    // xe máy đỗ: vỉa hè trước nhà (đầu xe quay ra đường) + trong ngõ (dựng sát tường)
    for (const p of this.place) {
      if (p.ngo) {
        const n = Math.floor(R() * 3);
        for (let k = 0; k < n; k++) {
          const [x, z] = P(al + p.ngo * (ALLEY_W / 2 - 0.55), p.q - p.W / 2 + 0.6 + k * 0.9);
          add('moto', x, z, alleyYaw + Math.PI / 2 * p.ngo + (R() - 0.5) * 0.3, 1, SIDE + 0.06);
        }
        if (R() < 0.6) { const [x, z] = P(al + p.ngo * (ALLEY_W / 2 - 0.35), p.q + p.W / 2 - 0.4); add('potplant', x, z, R() * 6); }
        continue;
      }
      if (p.id === 'tapthe01' || p.back || p.id.startsWith('villa') || VENUE_HOUSES.has(p.id)) continue;
      const n = Math.floor(R() * Math.min(4, p.W / 1.2));
      for (let k = 0; k < n; k++) {
        const s = p.s - p.W / 2 + (k + 0.5) * p.W / n;
        const [x, z] = P(s, F - 2.1 - R() * 0.3);
        add('moto', x, z, yawTo(-N[0], -N[1]) + Math.PI + (R() - 0.5) * 0.35);
      }
    }
    // quán cơm (tube09), cà phê (tube10)…: bàn ghế do js/world/shops.js bày (có khách ngồi, có giờ mở cửa)
    // chậu cây trước nhà, thùng rác, cây xanh ở sân tập thể và hai đầu khu
    for (const id of ['tube01', 'tube05', 'oldq01']) { const p = this.place.find((h) => h.id === id); const [x, z] = P(p.s + p.W / 2 - 0.45, F - 0.4); add('potplant', x, z, R() * 6); }
    { const [x, z] = P(al + ALLEY_W / 2 + 0.4, F - 0.8); add('trash', x, z, alleyYaw); }
    for (const p of this.place) {
      if (p.id.startsWith('villa')) {
        for (const [bx, by] of [[-p.W / 2 + 2.0, 2.6], [p.W / 2 - 2.2, 3.0], [-p.W / 2 + 1.8, p.D - 3]]) {
          const [x, z] = this.local(p, bx, by);
          add(['tree_a', 'tree_b', 'tree_c'][Math.floor(R() * 3)], x, z, R() * 6.28, 0.8 + R() * 0.3);
          this.col.wall(x - 0.25, z, x + 0.25, z, SIDE, 3, 'sample');
        }
        const [mx, mz] = this.local(p, -p.W / 2 + 1.2, p.D - 9.5); add('moto', mx, mz, p.yaw + Math.PI / 2, 1, SIDE + 0.06);
      }
      if (p.id === 'cc02') for (let k = 0; k < 7; k++) {
        const [x, z] = this.local(p, -3.8 + (k % 4) * 2.4, 1.6 + Math.floor(k / 4) * 3.2);
        add('moto', x, z, p.yaw + Math.PI + (R() - 0.5) * 0.3, 1, SIDE + 0.06);
      }
      if (p.id === 'cc01') for (const bx of [-11, -6, 6, 11]) { const [x, z] = this.local(p, bx, -3); add('potplant', x, z, R() * 6, 1.3); }
    }
    const trees = [[tt.s - 14, F + 2.5], [tt.s - 3, F + 2.2], [tt.s + 10, F + 2.6], [S0 - 2, F + 3], [al, this.alleyEnd + 2]];
    for (const [s, q] of trees) { const [x, z] = P(s, q); add(['tree_a', 'tree_b', 'tree_c'][Math.floor(R() * 3)], x, z, R() * 6.28, 0.9 + R() * 0.3); this.col.wall(x - 0.25, z, x + 0.25, z, SIDE, 3, 'sample'); }
    for (const { ci, mat, list } of parts.values()) {
      const geo = mergeGeometries(list.map((g) => g.index ? g.toNonIndexed() : g), false);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !this.low; mesh.receiveShadow = !this.low;
      (ci >= 0 ? this.clusters[ci].objs.detail : this.group).add(mesh);
    }
  }

  fixUv(g, w, l) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 3, uv.getY(i) * l / 3); }

  // dây điện võng (dải mỏng hai mặt chéo nhau, đọc được cả ở xa)
  wireMesh(wires) {
    const pos = [];
    const seg = 10, r = 0.014;
    for (const [a, b, ya, yb, sag] of wires) {
      for (let k = 0; k < seg; k++) {
        const t0 = k / seg, t1 = (k + 1) / seg;
        const y = (t) => ya + (yb - ya) * t - sag * 4 * t * (1 - t);
        const p0 = [a[0] + (b[0] - a[0]) * t0, y(t0), a[1] + (b[1] - a[1]) * t0], p1 = [a[0] + (b[0] - a[0]) * t1, y(t1), a[1] + (b[1] - a[1]) * t1];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
        const sx = -dz / l * r, sz = dx / l * r;
        // dải đứng + dải ngang
        pos.push(p0[0], p0[1] - r, p0[2], p1[0], p1[1] - r, p1[2], p1[0], p1[1] + r, p1[2], p0[0], p0[1] - r, p0[2], p1[0], p1[1] + r, p1[2], p0[0], p0[1] + r, p0[2]);
        pos.push(p0[0] - sx, p0[1], p0[2] - sz, p1[0] - sx, p1[1], p1[2] - sz, p1[0] + sx, p1[1], p1[2] + sz, p0[0] - sx, p0[1], p0[2] - sz, p1[0] + sx, p1[1], p1[2] + sz, p0[0] + sx, p0[1], p0[2] + sz);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.7, side: THREE.DoubleSide }));
    return m;
  }

  streetSign(x, z, y, yaw, t1, t2) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 192;
    const g = c.getContext('2d');
    g.fillStyle = '#1d4fa0'; g.fillRect(0, 0, 512, 192);
    g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(10, 10, 492, 172);
    g.fillStyle = '#fff'; g.textAlign = 'center';
    g.font = 'bold 84px sans-serif'; g.fillText(t1, 256, 100);
    g.font = 'bold 36px sans-serif'; g.fillText(t2, 256, 160);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.28, 0.02), [0, 0, 0, 0, 1, 1].map((k) => k ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 }) : new THREE.MeshStandardMaterial({ color: 0x1d4fa0 })));
    m.position.set(x + Math.sin(yaw) * 0.18, y, z + Math.cos(yaw) * 0.18); m.rotation.y = yaw;
    return m;
  }

  // LOD: chi tiết nhỏ của cụm chỉ hiện khi ở gần
  update(px, pz) {
    const near = this.low ? 45 : 75;
    for (const C of this.clusters) {
      const d = Math.hypot(C.cx - px, C.cz - pz);
      C.objs.detail.visible = d < near;
    }
  }

  report() {
    let draws = 0, tris = 0;
    this.group.traverse((o) => { if (o.isMesh && o.visible && o.parent.visible) { draws++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
    return { houses: this.place.length, draws, tris: Math.round(tris), mats: this.mats.size };
  }
}

function disposeMat(m, keep) {
  const used = new Set();
  for (const k of keep.values()) for (const t of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (k[t]) used.add(k[t]);
  for (const t of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[t] && !used.has(m[t])) m[t].dispose();
  m.dispose();
}

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
