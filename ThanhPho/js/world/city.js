// Thành phố Hà Nội dựng từ dữ liệu OpenStreetMap: nạp / gỡ các ô 1 km quanh người chơi.
// Mỗi ô: nhà (gộp theo loại mặt tiền → ít lệnh vẽ, vân PBR), mái + lan can, lòng đường thấp hơn vỉa hè có bó vỉa,
// rãnh nước, vạch kẻ, lối đi, cầu, nước, cỏ, đường ray, dây điện; cộng với va chạm và tên đường cho HUD.
// Đồ vật (cây thật, cột đèn, cột điện, ban công, điều hoà, biển hiệu, bồn nước, xe máy, ô tô, ghế quán…)
// được vẽ bằng InstancedMesh dùng chung, chỉ trong bán kính quanh người chơi (cây có 2 mức chi tiết).
import * as THREE from 'three';
import { inPoly } from './collision.js';
import { build, maskAt, SIDE } from './chunkBuild.js';
import { makeProps } from './props.js';

export const FACADE_KEYS = ['glass', 'office', 'apartment', 'tube', 'shop', 'villa'];
const DATA = new URL('../../data/hanoi/', import.meta.url);
export { SIDE };

// đồ vật: bán kính hiện (m), số tối đa, va chạm
const DECOR_CFG = {
  lamp: { R: 170, box: 0.16, h: 5 },
  pole: { R: 170, box: 0.16, h: 8 },
  hydrant: { R: 70, box: 0.18, h: 0.8 },
  trash: { R: 70, box: 0.3, h: 0.9 },
  ubox: { R: 80, box: 0.3, h: 1.1 },
  manhole: { R: 70 },
  aircon: { R: 110 },
  balcony: { R: 120 },
  sign: { R: 170 },
  tank: { R: 170 },
  moto: { R: 90 },
  chair: { R: 55 },
  stool: { R: 55 },
  crate: { R: 55 },
  potplant: { R: 60 },
  car: { R: 160, car: true },
};
const TREE_NEAR = 65, TREE_FAR = 280;

export class City {
  constructor(scene, collision, textures, { radius = 1, keep = 2, assets = null, quality = 'high' } = {}) {
    this.scene = scene;
    this.col = collision;
    this.tex = textures;
    this.assets = assets;
    this.quality = quality;
    this.radius = radius;          // nạp các ô trong bán kính này (theo ô)
    this.keep = keep;              // gỡ ô xa hơn bán kính này
    this.chunks = new Map();       // "i_j" → {state, group, names, ...}
    this.index = null;
    this.reqId = 0;
    this.pending = new Map();
    this.queue = [];               // kết quả worker chờ dựng lưới (mỗi khung hình dựng tối đa 1 ô)
    this.time = 0;
    this.excl = null;              // vùng loại trừ (khu phố mẫu): đa giác [x0,z0,x1,z1,…]
    try {
      this.worker = new Worker(new URL('./chunkWorker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => this.onResult(e.data);
      this.worker.onerror = () => this.dropWorker();
    } catch { this.dropWorker(); }
    this.night = 0;
    if (assets) this.makeMaterials(); else this.makeBasicMaterials();
    this.props = makeProps(scene, assets, quality);
    this.lampLights = [];
    for (let k = 0; k < (quality === 'high' ? 3 : 2); k++) {
      const L = new THREE.PointLight(0xffc887, 0, 26, 1.6);
      scene.add(L); this.lampLights.push(L);
    }
    // mặt đất ở toạ độ người chơi: lòng đường 0, vỉa hè SIDE
    collision.baseFn = (x, z) => this.groundLevel(x, z);
    this.placeAt0 = null;
    this.dirty = true;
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
    if (this.worker) { this.worker.postMessage({ id, i: p.i, j: p.j, url: p.url, excl: this.excl }); return; }
    fetch(p.url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((d) => new Promise((res) => setTimeout(() => res(build(d, p.i, p.j, this.excl)), 0)))
      .then((out) => this.onResult({ id, ok: true, out }))
      .catch((e) => this.onResult({ id, ok: false, error: String(e) }));
  }

  onResult(data) {
    const p = this.pending.get(data.id);
    if (!p) return;
    if (!data.ok && this.worker) {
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

  // ---------------------------------------------------------------- vật liệu PBR
  makeMaterials() {
    const A = this.assets;
    const pbr = (k, size, extra = {}) => {
      const g = A.ground[k];
      const c = (t) => { const x = t.clone(); x.needsUpdate = true; x.repeat.set(1 / size, 1 / size); return x; };
      return new THREE.MeshStandardMaterial({ map: c(g.d), normalMap: c(g.n), roughnessMap: c(g.m), metalnessMap: c(g.m), aoMap: c(g.m), aoMapIntensity: 0.7, roughness: 1, metalness: 1, ...extra });
    };
    // mặt tiền: kênh R của bản đồ nhám/kim loại đánh dấu vùng tường được nhuộm màu riêng từng nhà
    const tintPatch = (m) => {
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `
          #if defined( USE_COLOR ) && defined( USE_METALNESSMAP )
            float tintM = texture2D( metalnessMap, vMetalnessMapUv ).r;
            diffuseColor.rgb *= mix( vec3( 1.0 ), vColor, tintM );
          #elif defined( USE_COLOR )
            diffuseColor.rgb *= vColor;
          #endif`);
      };
      m.customProgramCacheKey = () => 'tint';
    };
    this.facMats = FACADE_KEYS.map((k) => {
      const f = A.facade[k];
      for (const t of [f.d, f.n, f.m, f.e]) t.repeat.set(1 / f.tileW, 1 / f.tileH);
      const m = new THREE.MeshStandardMaterial({
        map: f.d, normalMap: f.n, roughnessMap: f.m, metalnessMap: f.m, roughness: 1, metalness: 1,
        emissiveMap: f.e, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true,
      });
      tintPatch(m);
      return m;
    });
    this.roofMat = pbr('roof', 3, { vertexColors: true, aoMap: null });
    this.trimMat = pbr('plaster', 2.4, { vertexColors: true, aoMap: null });
    this.curbMat = pbr('curb', 1.2, { color: 0xd8d4cc });
    this.gutterMat = pbr('curb', 1.0, { color: 0x6b6862, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -8 });
    this.markMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -0.75, polygonOffsetUnits: -12 });
    // khoét vỉa hè: chỉ ghi stencil = 1 ở vùng lòng đường / nước
    this.holeMat = new THREE.MeshBasicMaterial({
      colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1,
      stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp,
    });
    const onSide = { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.KeepStencilOp };
    // lớp mặt đất chồng nhau: lệch độ sâu cố định, hệ số theo độ dốc nhỏ (hệ số lớn che mất bàn chân khi nhìn xiên)
    const lay = (n) => ({ polygonOffset: true, polygonOffsetFactor: -0.25 * n, polygonOffsetUnits: -n * 4 });
    const wn = this.tex.ground.water.map.clone(); wn.needsUpdate = true; wn.repeat.set(1 / 14, 1 / 14);
    this.groundMats = {
      base: pbr('paving', 2.2, { ...onSide }),
      grass: pbr('grass', 3, { ...onSide, ...lay(1) }),
      wood: pbr('grass', 3, { color: 0xa8c09a, ...onSide, ...lay(1) }),
      path: pbr('paving', 2.6, { color: 0xe8ddd0, ...onSide, ...lay(2) }),
      water: new THREE.MeshStandardMaterial({ color: 0x24403f, roughness: 0.06, metalness: 0.25, normalMap: wn, normalScale: new THREE.Vector2(0.3, 0.3) }),
      road: pbr('asphalt', 5.5),
      bridge: pbr('asphalt', 5.5, { color: 0xd8d8d8, ...lay(2) }),
      rail: new THREE.MeshStandardMaterial({ color: 0x5a524c, roughness: 0.8, side: THREE.DoubleSide, ...lay(3) }),
      hole: this.holeMat,
    };
    this.waterNormal = wn;
    this.wireMat = new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.85 });
    this.baseGeo = new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2);
    const uv = this.baseGeo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 1000, uv.getY(k) * 1000);
  }

  // dự phòng: vân canvas cũ (khi không tải được ảnh)
  makeBasicMaterials() {
    const T = this.tex;
    this.facMats = FACADE_KEYS.map((k) => {
      const f = T.facade[k];
      const map = f.map.clone(); map.needsUpdate = true; map.repeat.set(1 / f.tileW, 1 / f.tileH);
      const em = f.emissiveMap.clone(); em.needsUpdate = true; em.repeat.copy(map.repeat);
      return new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0, roughness: f.rough, metalness: f.metal, vertexColors: true });
    });
    const g = (k) => { const t = T.ground[k].map.clone(); t.needsUpdate = true; t.repeat.set(1 / T.ground[k].size, 1 / T.ground[k].size); return t; };
    // lớp mặt đất chồng nhau: lệch độ sâu cố định, hệ số theo độ dốc nhỏ (hệ số lớn che mất bàn chân khi nhìn xiên)
    const lay = (n) => ({ polygonOffset: true, polygonOffsetFactor: -0.25 * n, polygonOffsetUnits: -n * 4 });
    this.roofMat = new THREE.MeshStandardMaterial({ map: g('roof'), roughness: 0.95, vertexColors: true });
    this.trimMat = this.roofMat;
    this.curbMat = new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: 0.9 });
    this.gutterMat = new THREE.MeshStandardMaterial({ color: 0x555350, roughness: 0.7, ...lay(2) });
    this.markMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, ...lay(3) });
    this.holeMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp });
    const onSide = { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc };
    this.groundMats = {
      base: new THREE.MeshStandardMaterial({ map: g('sidewalk'), roughness: 0.95, ...onSide }),
      grass: new THREE.MeshStandardMaterial({ map: g('grass'), roughness: 1, ...onSide, ...lay(1) }),
      wood: new THREE.MeshStandardMaterial({ map: g('grass'), color: 0x9fb894, roughness: 1, ...onSide, ...lay(1) }),
      water: new THREE.MeshStandardMaterial({ color: 0x3f6f78, roughness: 0.12, metalness: 0.1, normalMap: g('water'), normalScale: new THREE.Vector2(0.35, 0.35) }),
      path: new THREE.MeshStandardMaterial({ map: g('plaza'), roughness: 0.9, ...onSide, ...lay(2) }),
      road: new THREE.MeshStandardMaterial({ map: g('asphalt'), roughness: 0.85 }),
      bridge: new THREE.MeshStandardMaterial({ map: g('asphalt'), color: 0xcfcfcf, roughness: 0.85, ...lay(2) }),
      rail: new THREE.MeshStandardMaterial({ color: 0x5a524c, roughness: 0.8, side: THREE.DoubleSide, ...lay(3) }),
      hole: this.holeMat,
    };
    this.waterNormal = this.groundMats.water.normalMap;
    this.wireMat = new THREE.LineBasicMaterial({ color: 0x1a1a1a });
    this.baseGeo = new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2);
    const uv = this.baseGeo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 1000, uv.getY(k) * 1000);
  }

  chunkOf(x, z) { return [Math.floor(x / 1000), Math.floor(z / 1000)]; }

  // độ cao mặt đất (không tính nhà): lòng đường / mặt nước 0, vỉa hè SIDE
  groundLevel(x, z) {
    const i = Math.floor(x / 1000), j = Math.floor(z / 1000);
    const c = this.chunks.get(i + '_' + j);
    if (!c || !c.road) return SIDE;
    const lx = x - i * 1000, lz = z - j * 1000;
    return maskAt(c.road, lx, lz) || maskAt(c.waterMask, lx, lz) ? 0 : SIDE;
  }

  // gọi mỗi khung hình
  update(px, pz, dt) {
    if (!this.index) return;
    this.time += dt;
    const [ci, cj] = this.chunkOf(px, pz);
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
    if (this.queue.length) {
      this.queue.sort((a, b) => this.dist(a.key, px, pz) - this.dist(b.key, px, pz));
      const { key, out } = this.queue.shift();
      const c = this.chunks.get(key);
      if (c) this.mount(c, key, out);
    }
    for (const [k, c] of this.chunks) {
      if (Math.abs(c.i - ci) > this.keep || Math.abs(c.j - cj) > this.keep) this.unmount(k, c);
    }
    if (this.dirty || !this.placeAt0 || Math.hypot(px - this.placeAt0[0], pz - this.placeAt0[1]) > 18) this.placeDecor(px, pz);
    if (this.waterNormal) this.waterNormal.offset.x += dt * 0.004, this.waterNormal.offset.y += dt * 0.002;
    this.props.update(dt, this.night);
  }

  // đặt lại mọi đồ vật instanced quanh người chơi
  placeDecor(px, pz) {
    this.placeAt0 = [px, pz]; this.dirty = false;
    const P = this.props, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    P.begin();
    const lamps = [];
    const near = (c, R) => Math.abs((c.i + 0.5) * 1000 - px) < 500 + R && Math.abs((c.j + 0.5) * 1000 - pz) < 500 + R;
    for (const c of this.chunks.values()) {
      if (c.state !== 'ready') continue;
      // cây: mức chi tiết theo khoảng cách
      const tr = c.trees;
      if (tr && near(c, TREE_FAR)) {
        for (let k = 0; k < tr.length; k += 3) {
          const x = tr[k], z = tr[k + 1], d2 = (x - px) ** 2 + (z - pz) ** 2;
          if (d2 > TREE_FAR * TREE_FAR) continue;
          const r = tr[k + 2], kind = r < 0.45 ? 'tree_a' : r < 0.8 ? 'tree_b' : 'tree_c', sc = 0.85 + ((r * 7.31) % 1) * 0.35;
          q.setFromAxisAngle(up, r * 40); s.set(sc, sc * (0.92 + ((r * 3.7) % 1) * 0.2), sc); p.set(x, this.groundLevel(x, z), z);
          P.push(kind, m4.compose(p, q, s), d2 < TREE_NEAR * TREE_NEAR ? 0 : 1, d2);
        }
      }
      const D = c.decor;
      if (!D) continue;
      for (const kind in D) {
        const cfg = DECOR_CFG[kind];
        if (!cfg || !near(c, cfg.R)) continue;
        const a = D[kind], R2 = cfg.R * cfg.R;
        for (let k = 0; k < a.length; k += 5) {
          const x = a[k], z = a[k + 2], d2 = (x - px) ** 2 + (z - pz) ** 2;
          if (d2 > R2) continue;
          q.setFromAxisAngle(up, a[k + 3]); p.set(x, a[k + 1], z); s.set(1, 1, 1);
          P.push(kind, m4.compose(p, q, s), a[k + 4], d2);
          if (kind === 'lamp') lamps.push([d2, x, z]);
        }
      }
    }
    P.end();
    // đèn đường thật gần nhất (chỉ sáng ban đêm)
    lamps.sort((a, b) => a[0] - b[0]);
    this.lampLights.forEach((L, k) => { const l = lamps[k]; if (l) L.position.set(l[1], SIDE + P.lampHead, l[2]); L.userData.ok = !!l; });
    this.setNight(this.night);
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

  // dây điện võng giữa các cột (3 sợi mỗi nhịp)
  wireMesh(w) {
    if (!w || !w.length) return null;
    const pos = [], SEG = 8, H = [7.4, 7.0, 6.6];
    for (let k = 0; k < w.length; k += 4) {
      const ax = w[k], az = w[k + 1], bx = w[k + 2], bz = w[k + 3], l = Math.hypot(bx - ax, bz - az);
      if (l < 1) continue;
      const sag = 0.25 + l * 0.012;
      for (const [hi, h] of H.entries()) {
        const off = (hi - 1) * 0.35, nx = -(bz - az) / l * off, nz = (bx - ax) / l * off;
        for (let s = 0; s < SEG; s++) {
          const t0 = s / SEG, t1 = (s + 1) / SEG;
          const y0 = SIDE + h - sag * 4 * t0 * (1 - t0), y1 = SIDE + h - sag * 4 * t1 * (1 - t1);
          pos.push(ax + (bx - ax) * t0 + nx, y0, az + (bz - az) * t0 + nz, ax + (bx - ax) * t1 + nx, y1, az + (bz - az) * t1 + nz);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeBoundingSphere();
    const m = new THREE.LineSegments(g, this.wireMat);
    m.matrixAutoUpdate = false;
    return m;
  }

  mount(c, key, out) {
    const grp = new THREE.Group();
    grp.name = 'o_' + key;
    const base = new THREE.Mesh(this.baseGeo, this.groundMats.base);
    base.position.set(c.i * 1000 + 500, SIDE, c.j * 1000 + 500);
    base.receiveShadow = true;
    base.renderOrder = -2;
    base.updateMatrix(); base.matrixAutoUpdate = false;
    grp.add(base);
    for (const [k, o] of Object.entries(out.layers)) {
      const m = this.mesh(o, this.groundMats[k]);
      if (!m) continue;
      if (k === 'hole') { m.renderOrder = -3; m.frustumCulled = false; } else m.receiveShadow = true;
      if (k === 'grass' || k === 'wood' || k === 'path') m.renderOrder = -2;
      grp.add(m);
    }
    out.fac.forEach((o, t) => {
      const m = this.mesh(o, this.facMats[t], true);
      if (m) { m.castShadow = true; m.receiveShadow = true; grp.add(m); }
    });
    const add = (o, mat, color, cast) => { const m = this.mesh(o, mat, color); if (m) { m.receiveShadow = true; m.castShadow = !!cast; grp.add(m); } };
    add(out.roof, this.roofMat, true);
    add(out.trim, this.trimMat, true, true);
    add(out.curb, this.curbMat);
    add(out.gutter, this.gutterMat);
    add(out.mark, this.markMat, true);
    const wm = this.wireMesh(out.wires);
    if (wm) grp.add(wm);
    this.scene.add(grp);
    // va chạm
    const C = this.col, w = out.col.walls;
    C.beginGroup(key);
    for (let k = 0; k < w.length; k += 6) C.wall(w[k], w[k + 1], w[k + 2], w[k + 3], w[k + 4], w[k + 5], key, 'b');
    const wa = out.col.water;
    for (let k = 0; k < wa.length; k += 4) C.wall(wa[k], wa[k + 1], wa[k + 2], wa[k + 3], -6, 60, key, 'water');
    out.col.roofs.forEach((pts, k) => C.floor(pts, out.col.roofY[k], key, 'roof'));
    const tr = out.trees, n = tr.length / 3;
    for (let k = 0; k < n; k++) { const x = tr[k * 3], z = tr[k * 3 + 1]; C.box(x - 0.25, 0, z - 0.25, x + 0.25, 4, z + 0.25, key, 'tree').noStand = true; }
    const D = out.decor || {};
    for (const kind in D) {
      const cfg = DECOR_CFG[kind], a = D[kind];
      if (!cfg) continue;
      if (cfg.box) for (let k = 0; k < a.length; k += 5) { const r = cfg.box, x = a[k], z = a[k + 2]; C.box(x - r, 0, z - r, x + r, SIDE + cfg.h, z + r, key, 'tree').noStand = true; }
      if (cfg.car) for (let k = 0; k < a.length; k += 5) {
        const x = a[k], z = a[k + 2], yw = a[k + 3], fx = Math.sin(yw), fz = Math.cos(yw), sx = fz, sz = -fx, L = 2.2, Wd = 0.88;
        const pt = (u, v) => [x + fx * u + sx * v, z + fz * u + sz * v];
        const cs = [pt(L, Wd), pt(L, -Wd), pt(-L, -Wd), pt(-L, Wd)];
        for (let e = 0; e < 4; e++) { const A = cs[e], B = cs[(e + 1) % 4]; C.wall(A[0], A[1], B[0], B[1], 0, 1.45, key, 'car'); }
      }
    }
    Object.assign(c, {
      state: 'ready', group: grp, trees: tr, names: out.names, nameList: out.nameList, roofs: out.col.roofs, roofY: out.col.roofY,
      water: out.layers.water, count: out.count, decor: out.decor, road: out.road, waterMask: out.water,
    });
    this.dirty = true;
  }

  unmount(k, c) {
    if (c.group) {
      this.scene.remove(c.group);
      c.group.traverse((o) => { if (o.geometry && o.geometry !== this.baseGeo) o.geometry.dispose(); });
    }
    this.col.removeGroup(k);
    this.chunks.delete(k);
    this.dirty = true;
  }

  // đèn cửa sổ / biển hiệu / đèn đường ban đêm: 0 ngày → 1 đêm
  setNight(v) {
    this.night = v;
    for (const m of this.facMats) m.emissiveIntensity = v * 1.25;
    const on = v > 0.35 ? Math.min(1, (v - 0.35) / 0.4) : 0;
    for (const L of this.lampLights) L.intensity = L.userData.ok ? on * 38 : 0;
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
    if (c?.waterMask) return !!maskAt(c.waterMask, x - i * 1000, z - j * 1000);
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
