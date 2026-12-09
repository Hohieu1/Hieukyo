// Thành phố Hà Nội dựng từ dữ liệu OpenStreetMap: nạp / gỡ các ô 1 km quanh người chơi.
// Mỗi ô: nhà (gộp theo loại mặt tiền → ít lệnh vẽ), mái, mặt đường, lối đi, cầu, nước, cỏ, đường ray, cây ven đường,
// cộng với va chạm (tường nhà, sàn mái, bờ nước, thân cây) và tên đường cho HUD.
import * as THREE from 'three';
import { inPoly } from './collision.js';
import { build } from './chunkBuild.js';

export const FACADE_KEYS = ['glass', 'office', 'apartment', 'tube', 'shop', 'villa'];
const DATA = new URL('../../data/hanoi/', import.meta.url);

export class City {
  constructor(scene, collision, textures, { radius = 1, keep = 2 } = {}) {
    this.scene = scene;
    this.col = collision;
    this.tex = textures;
    this.radius = radius;          // nạp các ô trong bán kính này (theo ô)
    this.keep = keep;              // gỡ ô xa hơn bán kính này
    this.chunks = new Map();       // "i_j" → {state, group, names, ...}
    this.index = null;
    this.reqId = 0;
    this.pending = new Map();
    this.queue = [];               // kết quả worker chờ dựng lưới (mỗi khung hình dựng tối đa 1 ô)
    try {
      this.worker = new Worker(new URL('./chunkWorker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => this.onResult(e.data);
      this.worker.onerror = () => this.dropWorker();
    } catch { this.dropWorker(); }
    this.night = 0;
    this.makeMaterials();
    this.makeTree();
  }

  // trình duyệt chặn Worker: dựng trên luồng chính (chậm hơn chút khi sang ô mới)
  dropWorker() {
    if (this.noWorker) return;
    this.noWorker = true;
    this.worker?.terminate();
    this.worker = null;
    for (const [id, p] of this.pending) this.request(id, p);
  }

  request(id, p) {
    if (this.worker) { this.worker.postMessage({ id, i: p.i, j: p.j, url: p.url }); return; }
    fetch(p.url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((d) => new Promise((res) => setTimeout(() => res(build(d, p.i, p.j)), 0)))
      .then((out) => this.onResult({ id, ok: true, out }))
      .catch((e) => this.onResult({ id, ok: false, error: String(e) }));
  }

  onResult(data) {
    const p = this.pending.get(data.id);
    if (!p) return;
    if (!data.ok && this.worker) {
      // Worker không tải / dựng được (ví dụ bị chính sách trang chặn): chuyển sang luồng chính rồi thử lại
      console.warn('worker lỗi, dựng trên luồng chính:', data.error);
      this.dropWorker();
      return;
    }
    this.pending.delete(data.id);
    if (data.ok) this.queue.push({ key: p.key, out: data.out });
    else { console.warn('ô lỗi', p.key, data.error); const c = this.chunks.get(p.key); if (c) c.state = 'error'; }
  }

  async load() {
    const r = await fetch(new URL('index.json', DATA));
    this.index = await r.json();
    this.has = new Set(this.index.chunks.map(([i, j]) => i + '_' + j));
    return this.index;
  }

  makeMaterials() {
    const T = this.tex;
    this.facMats = FACADE_KEYS.map((k) => {
      const f = T.facade[k];
      const map = f.map.clone(); map.needsUpdate = true; map.repeat.set(1 / f.tileW, 1 / f.tileH);
      const em = f.emissiveMap.clone(); em.needsUpdate = true; em.repeat.copy(map.repeat);
      return new THREE.MeshStandardMaterial({
        map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0,
        roughness: f.rough, metalness: f.metal, vertexColors: true,
      });
    });
    const g = (k, extra = {}) => {
      const t = T.ground[k].map.clone(); t.needsUpdate = true; t.repeat.set(1 / T.ground[k].size, 1 / T.ground[k].size);
      return t;
    };
    const lay = (n) => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n * 4 });
    this.roofMat = new THREE.MeshStandardMaterial({ map: g('roof'), roughness: 0.95, vertexColors: true });
    this.groundMats = {
      base: new THREE.MeshStandardMaterial({ map: g('sidewalk'), roughness: 0.95 }),
      grass: new THREE.MeshStandardMaterial({ map: g('grass'), roughness: 1, ...lay(1) }),
      wood: new THREE.MeshStandardMaterial({ map: g('grass'), color: 0x9fb894, roughness: 1, ...lay(1) }),
      water: new THREE.MeshStandardMaterial({ color: 0x3f6f78, roughness: 0.12, metalness: 0.1, normalMap: g('water'), normalScale: new THREE.Vector2(0.35, 0.35), ...lay(2) }),
      path: new THREE.MeshStandardMaterial({ map: g('plaza'), roughness: 0.9, ...lay(3) }),
      road: new THREE.MeshStandardMaterial({ map: g('asphalt'), roughness: 0.85, ...lay(4) }),
      bridge: new THREE.MeshStandardMaterial({ map: g('asphalt'), color: 0xcfcfcf, roughness: 0.85, ...lay(5) }),
      rail: new THREE.MeshStandardMaterial({ color: 0x5a524c, roughness: 0.8, side: THREE.DoubleSide, ...lay(6) }),
    };
    this.waterNormal = this.groundMats.water.normalMap;
    this.baseGeo = new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2);
    const uv = this.baseGeo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 1000, uv.getY(k) * 1000);
  }

  // cây ven đường: thân + 2 tán (hình khối thấp đa giác), tô màu đỉnh, vẽ theo kiểu instanced
  makeTree() {
    const parts = [];
    const add = (geo, col, y) => {
      geo.translate(0, y, 0);
      const c = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < c.length; i += 3) { c[i] = col[0]; c[i + 1] = col[1]; c[i + 2] = col[2]; }
      geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
      parts.push(geo.index ? geo.toNonIndexed() : geo);
    };
    add(new THREE.CylinderGeometry(0.14, 0.22, 3.2, 5, 1, true), [0.36, 0.27, 0.2], 1.6);
    add(new THREE.IcosahedronGeometry(2.1, 0).scale(1, 0.8, 1), [0.27, 0.45, 0.2], 4.3);
    add(new THREE.IcosahedronGeometry(1.5, 0).scale(1, 0.85, 1).rotateY(0.6), [0.33, 0.52, 0.24], 5.4);
    const n = parts.reduce((s, g) => s + g.attributes.position.count, 0);
    const geo = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) {
      const a = new Float32Array(n * 3); let o = 0;
      for (const g of parts) { a.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      geo.setAttribute(name, new THREE.BufferAttribute(a, 3));
    }
    this.treeGeo = geo;
    this.treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    // một lưới instanced chung: chỉ vẽ cây trong bán kính TREE_R quanh người chơi
    this.treeMax = 2600;
    this.treeMesh = new THREE.InstancedMesh(geo, this.treeMat, this.treeMax);
    this.treeMesh.count = 0;
    this.treeMesh.castShadow = true;
    this.treeMesh.frustumCulled = false;
    this.scene.add(this.treeMesh);
    this.treeAt = null;
    this.treeDirty = true;
  }

  chunkOf(x, z) { return [Math.floor(x / 1000), Math.floor(z / 1000)]; }

  // gọi mỗi khung hình
  update(px, pz, dt) {
    if (!this.index) return;
    const [ci, cj] = this.chunkOf(px, pz);
    // yêu cầu nạp: gần trước
    const want = [];
    for (let di = -this.radius; di <= this.radius; di++) for (let dj = -this.radius; dj <= this.radius; dj++) {
      const k = (ci + di) + '_' + (cj + dj);
      if (!this.has.has(k) || this.chunks.has(k)) continue;
      const cx = (ci + di + 0.5) * 1000, cz = (cj + dj + 0.5) * 1000;
      want.push([Math.hypot(cx - px, cz - pz), ci + di, cj + dj, k]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, k] of want) {
      if (this.pending.size >= 2) break;
      const id = ++this.reqId;
      const p = { key: k, i, j, url: new URL(`c_${i}_${j}.json`, DATA).href };
      this.pending.set(id, p);
      this.chunks.set(k, { state: 'loading', i, j });
      this.request(id, p);
    }
    // dựng lưới cho 1 ô / khung hình (ô gần người chơi trước)
    if (this.queue.length) {
      this.queue.sort((a, b) => this.dist(a.key, px, pz) - this.dist(b.key, px, pz));
      const { key, out } = this.queue.shift();
      const c = this.chunks.get(key);
      if (c) this.mount(c, key, out);
    }
    // gỡ ô xa
    for (const [k, c] of this.chunks) {
      if (Math.abs(c.i - ci) > this.keep || Math.abs(c.j - cj) > this.keep) this.unmount(k, c);
    }
    if (this.treeDirty || !this.treeAt || Math.hypot(px - this.treeAt[0], pz - this.treeAt[1]) > 25) this.placeTrees(px, pz);
    if (this.waterNormal) this.waterNormal.offset.x += dt * 0.004, this.waterNormal.offset.y += dt * 0.002;
  }

  placeTrees(px, pz, R = 240) {
    this.treeAt = [px, pz]; this.treeDirty = false;
    const im = this.treeMesh, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    const R2 = R * R;
    for (const c of this.chunks.values()) {
      const tr = c.trees;
      if (!tr || Math.abs((c.i + 0.5) * 1000 - px) > 500 + R || Math.abs((c.j + 0.5) * 1000 - pz) > 500 + R) continue;
      for (let k = 0; k < tr.length && n < this.treeMax; k += 3) {
        const x = tr[k], z = tr[k + 1];
        if ((x - px) ** 2 + (z - pz) ** 2 > R2) continue;
        const r = tr[k + 2], sc = 0.8 + r * 0.5;
        q.setFromAxisAngle(up, r * 40); s.set(sc, sc * (0.9 + r * 0.3), sc); p.set(x, 0, z);
        im.setMatrixAt(n++, m4.compose(p, q, s));
      }
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
  }

  dist(k, px, pz) { const [i, j] = k.split('_').map(Number); return Math.hypot((i + 0.5) * 1000 - px, (j + 0.5) * 1000 - pz); }

  ready(x, z) { const [i, j] = this.chunkOf(x, z); const c = this.chunks.get(i + '_' + j); return !this.has?.has(i + '_' + j) || c?.state === 'ready'; }

  mesh(o, mat, color = false) {
    if (!o) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(o.p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(o.n, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(o.uv, 2));
    if (color && o.c) g.setAttribute('color', new THREE.BufferAttribute(o.c, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.matrixAutoUpdate = false;
    return m;
  }

  mount(c, key, out) {
    const grp = new THREE.Group();
    grp.name = 'o_' + key;
    const base = new THREE.Mesh(this.baseGeo, this.groundMats.base);
    base.position.set(c.i * 1000 + 500, 0, c.j * 1000 + 500);
    // nền vỉa hè dùng chung một lưới: uv 0–1000 m, ô vân 4 m chia hết 1000 nên các ô nối liền mạch
    base.receiveShadow = true;
    base.updateMatrix(); base.matrixAutoUpdate = false;
    grp.add(base);
    for (const [k, o] of Object.entries(out.layers)) {
      const m = this.mesh(o, this.groundMats[k]);
      if (m) { m.receiveShadow = true; grp.add(m); }
    }
    out.fac.forEach((o, t) => {
      const m = this.mesh(o, this.facMats[t], true);
      if (m) { m.castShadow = true; m.receiveShadow = true; grp.add(m); }
    });
    const roof = this.mesh(out.roof, this.roofMat, true);
    if (roof) { roof.receiveShadow = true; grp.add(roof); }
    const tr = out.trees, n = tr.length / 3;
    this.scene.add(grp);
    // va chạm
    const C = this.col, w = out.col.walls;
    C.beginGroup(key);
    for (let k = 0; k < w.length; k += 6) C.wall(w[k], w[k + 1], w[k + 2], w[k + 3], w[k + 4], w[k + 5], key, 'b');
    const wa = out.col.water;
    for (let k = 0; k < wa.length; k += 4) C.wall(wa[k], wa[k + 1], wa[k + 2], wa[k + 3], -6, 60, key, 'water');
    out.col.roofs.forEach((pts, k) => C.floor(pts, out.col.roofY[k], key, 'roof'));
    for (let k = 0; k < n; k++) { const x = tr[k * 3], z = tr[k * 3 + 1]; C.box(x - 0.22, 0, z - 0.22, x + 0.22, 3.2, z + 0.22, key, 'tree').noStand = true; }
    this.treeDirty = true;
    Object.assign(c, { state: 'ready', group: grp, trees: tr, names: out.names, nameList: out.nameList, roofs: out.col.roofs, roofY: out.col.roofY, water: out.layers.water, count: out.count });
  }

  unmount(k, c) {
    if (c.group) {
      this.scene.remove(c.group);
      c.group.traverse((o) => { if (o.geometry && o.geometry !== this.baseGeo) o.geometry.dispose(); });
    }
    this.col.removeGroup(k);
    this.chunks.delete(k);
    this.treeDirty = true;
  }

  // đèn cửa sổ ban đêm: 0 ngày → 1 đêm
  setNight(v) {
    this.night = v;
    for (const m of this.facMats) m.emissiveIntensity = v * 1.15;
  }

  // tên đường gần nhất trong bán kính r (m)
  streetAt(x, z, r = 22) {
    const [i, j] = this.chunkOf(x, z);
    let best = r * r, name = null;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const c = this.chunks.get((i + di) + '_' + (j + dj));
      if (!c || c.state !== 'ready') continue;
      for (const [ni, a] of c.names) {
        for (let k = 0; k + 3 < a.length; k += 2) {
          const ax = a[k], az = a[k + 1], dx = a[k + 2] - ax, dz = a[k + 3] - az, l2 = dx * dx + dz * dz || 1;
          if (Math.abs(ax - x) > 300 && Math.abs(a[k + 2] - x) > 300) continue;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
          const ex = ax + dx * t - x, ez = az + dz * t - z, d2 = ex * ex + ez * ez;
          if (d2 < best) { best = d2; name = c.nameList[ni]; }
        }
      }
    }
    return name;
  }

  // khu vực (phường / khu phố) gần nhất
  placeAt(x, z) {
    if (!this.index) return null;
    let best = Infinity, name = null;
    for (const [n, , px, pz] of this.index.places) {
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < best) { best = d; name = n; }
    }
    return name;
  }

  // điểm có đứng được không (không trong nhà, không dưới nước)
  isFree(x, z) {
    let ok = true;
    this.col.query(x - 0.5, z - 0.5, x + 0.5, z + 0.5, (o) => { if (o.kind === 2 && inPoly(o.pts, x, z)) ok = false; });
    if (!ok) return false;
    const r = this.col.pushOut(x, z, 0.5, 0.1, 1.7);
    return Math.hypot(r.x - x, r.z - z) < 1e-3 && !this.inWater(x, z);
  }

  inWater(x, z) {
    const [i, j] = this.chunkOf(x, z);
    const c = this.chunks.get(i + '_' + j);
    const w = c?.water;
    if (!w) return false;
    // nước đã tam giác hoá: kiểm tra từng tam giác (chỉ dùng khi tìm chỗ xuất hiện)
    const p = w.p;
    for (let k = 0; k < p.length; k += 9) {
      const ax = p[k], az = p[k + 2], bx = p[k + 3], bz = p[k + 5], cx = p[k + 6], cz = p[k + 8];
      const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz), d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz), d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
      const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(neg && pos)) return true;
    }
    return false;
  }

  // tìm chỗ đứng gần (x,z) theo vòng xoắn
  findFree(x, z) {
    for (let r = 0; r < 200; r += 2) {
      const n = Math.max(1, Math.round(r * 1.5));
      for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (this.isFree(px, pz)) return [px, pz];
      }
    }
    return [x, z];
  }
}
