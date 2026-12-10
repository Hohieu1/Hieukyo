// Xe máy "nền" cho phố đông: mỗi bộ (kit) = một mẫu xe + màu + người lái (+ người ngồi sau) thật trong thư viện 200 người,
// tư thế lái được ép (bake) từ lưới có xương thành lưới tĩnh ở mức chi tiết thấp, rồi vẽ hàng loạt bằng InstancedMesh.
// Xe nền vẫn chạy bằng cùng AI (làn, đèn, giữ khoảng cách); khi tới gần máy quay thì đổi sang xe đầy đủ với ĐÚNG người đó
// (bánh quay, hoạt ảnh người lái), đi xa thì trở lại xe nền — nhờ vậy phố đông kín xe mà điện thoại vẫn chạy được.
import * as THREE from 'three';
import { mergeGeometries } from '../../lib/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _v = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// đưa hình về cùng bộ thuộc tính (position, normal, uv), không chỉ mục, để gộp được
function norm(g) {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', g.attributes.position);
  if (!g.attributes.normal) g.computeVertexNormals();
  out.setAttribute('normal', g.attributes.normal);
  out.setAttribute('uv', g.attributes.uv || new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (g.attributes.color) out.setAttribute('color', g.attributes.color);      // da/áo người dùng màu đỉnh
  return out;
}

// hình của một lưới có xương ở tư thế hiện tại, trong hệ toạ độ thế giới
function bakeSkinned(mesh) {
  const src = mesh.geometry, P = src.attributes.position, n = P.count;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    _v.fromBufferAttribute(P, i);
    mesh.applyBoneTransform(i, _v);
    _v.applyMatrix4(mesh.matrixWorld);
    pos[3 * i] = _v.x; pos[3 * i + 1] = _v.y; pos[3 * i + 2] = _v.z;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (src.attributes.uv) g.setAttribute('uv', src.attributes.uv);
  if (src.attributes.color) g.setAttribute('color', src.attributes.color);
  if (src.index) g.setIndex(src.index);
  g.computeVertexNormals();
  return g;
}

export class Crowd {
  constructor(traffic, { kits = 10, cap = 140 } = {}) {
    this.T = traffic;
    this.nKits = kits;
    this.cap = cap;
    this.kits = [];
    this.group = new THREE.Group();
    this.group.name = 'xe_nen';
    traffic.ctx.scene.add(this.group);
    this.building = false;
  }

  // dựng dần các bộ (mỗi lần một bộ, không chặn khung hình)
  async grow(models) {
    if (this.building || this.kits.length >= this.nKits) return;
    this.building = true;
    try { const k = await this.makeKit(models[this.kits.length % models.length]); if (k) this.kits.push(k); }
    catch (err) { console.warn('xe nền', err); this.nKits = this.kits.length; }
    this.building = false;
  }

  async makeKit(name) {
    const { vm, rng, cast } = this.T.ctx;
    const made = await vm.make(name, rng);
    const fake = { obj: made.root, meta: made.meta, riders: [], dead: false };
    await this.T.mountRiders(fake, null, rng() < 0.3, null, true);
    if (!fake.riders.length) return null;
    const root = new THREE.Group();
    root.add(made.root);
    for (const b of fake.riders) { b.setLOD(1); b.mixer.update(0.001); }
    root.updateMatrixWorld(true);
    const skip = new Set(fake.riders.flatMap((b) => b.meshes0));
    const byMat = new Map();
    root.traverse((o) => {
      if (!o.isMesh || skip.has(o)) return;
      if (Array.isArray(o.material)) return;          // (không có ở các mẫu xe/người hiện tại)
      const g = o.isSkinnedMesh ? bakeSkinned(o) : o.geometry.clone().applyMatrix4(o.matrixWorld);
      const k = o.material.uuid;
      if (!byMat.has(k)) byMat.set(k, { mat: o.material, list: [] });
      byMat.get(k).list.push(norm(g));
    });
    const kit = {
      name, color: made.color, did: fake.riders[0].id, pid: fake.riders[1] ? fake.riders[1].id : null,
      meshes: [], free: [], used: 0, size: Math.ceil(this.cap / this.nKits) + 6,
    };
    for (let i = kit.size - 1; i >= 0; i--) kit.free.push(i);
    for (const { mat, list } of byMat.values()) {
      const geo = mergeGeometries(list);
      if (!geo) continue;
      const im = new THREE.InstancedMesh(geo, mat, kit.size);
      im.frustumCulled = false;
      im.castShadow = false; im.receiveShadow = false;
      for (let i = 0; i < kit.size; i++) im.setMatrixAt(i, ZERO);
      im.count = kit.size;
      this.group.add(im);
      kit.meshes.push(im);
    }
    // giữ chỗ trong Cast để người này không cùng lúc đi bộ ngay cạnh; trả lại xương/lưới đã nạp
    for (const b of fake.riders) cast.release(b);
    return kit;
  }

  // chọn bộ còn chỗ
  take() {
    const ks = this.kits.filter((k) => k.free.length);
    if (!ks.length) return null;
    const k = ks[Math.floor(this.T.ctx.rng() * ks.length)];
    return { kit: k, slot: k.free.pop() };
  }

  release(V) {
    if (!V.lite) return;
    this.hide(V);
    V.lite.kit.free.push(V.lite.slot);
    V.lite = null;
  }

  hide(V) {
    for (const im of V.lite.kit.meshes) { im.setMatrixAt(V.lite.slot, ZERO); im.instanceMatrix.needsUpdate = true; }
  }

  draw(V, show) {
    if (!show) { if (V.lite.shown) { this.hide(V); V.lite.shown = false; } return; }
    _e.set(0, V.yaw, V.lean); _q.setFromEuler(_e); _p.set(V.x, 0, V.z);
    _m.compose(_p, _q, _s);
    for (const im of V.lite.kit.meshes) { im.setMatrixAt(V.lite.slot, _m); im.instanceMatrix.needsUpdate = true; }
    V.lite.shown = true;
  }

  count() { return this.kits.reduce((n, k) => n + k.size - k.free.length, 0); }
}
