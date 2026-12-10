// Thư viện 200 người Hà Nội: nạp GLB từng người khi cần, vật liệu PBR dùng chung, hoạt ảnh dùng chung (chuyển xương).
// Mỗi người: lod0 (gần) + lod1 (xa), xương 78 khúc, màu riêng nằm trong màu đỉnh → ảnh dùng chung cho mọi người.
import * as THREE from 'three';
import { GLTFLoader } from '../../lib/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../../lib/addons/libs/meshopt_decoder.module.js';
import { clone as skClone } from '../../lib/addons/utils/SkeletonUtils.js';

let BASE = '';
const url = (p) => (globalThis.ASSET_URLS && globalThis.ASSET_URLS[p]) || BASE + p;
// clip ngồi: toạ độ dọc của gốc là tuyệt đối (mông chạm ghế/yên cao cố định)
// clip chạy một lần rồi giữ khung cuối (đấm, đá, trúng đòn, ngã)
export const ONCE = new Set(['punch', 'kick', 'hit', 'down']);
export const SEATED = new Set(['sit_stool', 'sit_drink', 'sit_eat', 'sit_chair', 'ride', 'ride_pass', 'bike_phone', 'bike_rest']);
export const SEAT_H = { sit_stool: 0.27, sit_drink: 0.27, sit_eat: 0.27, sit_chair: 0.45, ride: 0.80, ride_pass: 0.86, bike_phone: 0.80, bike_rest: 0.80 };

export class PeopleLibrary {
  constructor(renderer, { low = false, base = '' } = {}) {
    BASE = base;
    this.renderer = renderer;
    this.low = low;
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.texLoader = new THREE.TextureLoader();
    this.tex = new Map();
    this.mats = new Map();
    this.templates = new Map();
    this.byId = new Map();
    this.anim = {};
  }

  async init() {
    const r = await fetch(url('data/people.json'));
    this.index = await r.json();
    for (const p of this.index.people) this.byId.set(p.id, p);
    const [m, f] = await Promise.all(['m', 'f'].map((g) => this.loader.loadAsync(url(`models/people/people_anims_${g}.glb`))));
    this.anim.M = this._animSource(m);
    this.anim.F = this._animSource(f);
    return this;
  }

  _animSource(gltf) {
    const rest = new Map();
    gltf.scene.traverse((o) => { if (o.isBone) rest.set(o.name, { q: o.quaternion.clone(), p: o.position.clone() }); });
    const root = rest.get('root');
    return { clips: gltf.animations, rest, hip: root ? root.p.y : 0.9 };
  }

  texture(name, { srgb = true, repeat = 1 } = {}) {
    const key = name + '|' + repeat;
    if (this.tex.has(key)) return this.tex.get(key);
    const t = this.texLoader.load(url('textures/people/' + name));
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.low ? 1 : 4;
    if (repeat !== 1) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
    t.flipY = false;     // UV kiểu glTF
    this.tex.set(key, t);
    return t;
  }

  material(name, gender) {
    const key = name;
    if (this.mats.has(key)) return this.mats.get(key);
    const T = (n, o) => this.texture(n, o);
    const lo = this.low;
    const base = { vertexColors: true };
    let m;
    if (name.startsWith('skin_')) {
      const g = name.includes('female') ? 'f' : 'm';
      m = new THREE.MeshStandardMaterial({ ...base, map: T(name + '_c.jpg'), roughness: 1, metalness: 0,
        normalMap: lo ? null : T(`skin_n_${g}.jpg`, { srgb: false }), roughnessMap: T(`skin_orm_${g}.jpg`, { srgb: false }) });
      m.normalScale.set(0.45, 0.45);
    } else if (name === 'eyes') {
      m = new THREE.MeshStandardMaterial({ map: T('eyes.jpg'), roughness: 0.25 });
    } else if (name.startsWith('brow_')) {
      m = new THREE.MeshStandardMaterial({ ...base, map: T(name + '.webp'), alphaTest: 0.3, transparent: false, roughness: 0.8, side: THREE.DoubleSide });
    } else if (name.startsWith('hair_')) {
      m = new THREE.MeshStandardMaterial({ ...base, map: T(name + '.webp'), alphaTest: 0.42, alphaToCoverage: !lo, roughness: 0.48, side: THREE.DoubleSide });
    } else if (name.startsWith('cloth_')) {
      m = new THREE.MeshStandardMaterial({ ...base, map: T(name + '.jpg', { repeat: 16 }), roughness: name === 'cloth_knit' ? 0.75 : 0.88,
        normalMap: lo ? null : T('cloth_n.jpg', { srgb: false, repeat: 16 }), side: THREE.DoubleSide });
      m.normalScale.set(0.6, 0.6);
    } else if (name.startsWith('shoe_')) {
      const k = name.slice(5);
      m = new THREE.MeshStandardMaterial({ ...base, map: T(name + '.jpg'), roughness: 0.6,
        normalMap: lo || !['shoes01', 'shoes04'].includes(k) ? null : T(`shoe_${k}_n.jpg`, { srgb: false }) });
    } else if (name === 'acc_straw') {
      m = new THREE.MeshStandardMaterial({ ...base, map: T('acc_straw.jpg'), roughness: 0.85, side: THREE.DoubleSide });
    } else if (name === 'acc_leather') {
      m = new THREE.MeshStandardMaterial({ ...base, map: T('acc_leather.jpg', { repeat: 2 }), roughness: 0.55 });
    } else if (name === 'acc_fabric') {
      m = new THREE.MeshStandardMaterial({ ...base, map: T('cloth_plain.jpg', { repeat: 8 }), roughness: 0.9, side: THREE.DoubleSide });
    } else if (name === 'acc_glass') {
      m = new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.06, metalness: 0.3 });
    } else if (name === 'acc_rubber') {
      m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.85 });
    } else {     // acc_plastic và mặc định
      m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.38, metalness: 0.0 });
    }
    m.name = name;
    this.mats.set(key, m);
    return m;
  }

  // ---- mẫu của một người (nạp một lần, dùng cho nhiều bản sao)
  template(id) {
    if (this.templates.has(id)) return this.templates.get(id);
    const info = this.byId.get(id);
    const pr = this.loader.loadAsync(url(`models/people/${id}.glb`)).then((g) => {
      const scene = g.scene;
      const rest = new Map();
      scene.traverse((o) => {
        if (o.isBone) rest.set(o.name, { q: o.quaternion.clone(), p: o.position.clone() });
        if (o.isMesh) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          const nm = mats.map((x) => this.material(x.name, info.gender));
          o.material = Array.isArray(o.material) ? nm : nm[0];
          o.castShadow = true; o.receiveShadow = false;
          o.frustumCulled = false;
        }
      });
      const src = this.anim[info.gender];
      const clips = new Map();
      const hipT = rest.get('root') ? rest.get('root').p.y : src.hip;
      const k = hipT / src.hip;
      for (const c of src.clips) clips.set(c.name, retarget(c, src, rest, k, SEATED.has(c.name)));
      return { info, scene, clips, hip: hipT };
    });
    this.templates.set(id, pr);
    return pr;
  }

  // clip của thư viện chuyển sang một mô hình khác cùng bộ xương MakeHuman (vd. nhân vật chính)
  // rest: Map tên xương -> { q, p } tư thế nghỉ của mô hình đích (chụp lúc vừa nạp, trước khi chạy hoạt ảnh)
  clipFor(rest, name, gender = 'M') {
    const src = this.anim[gender];
    const c = src && src.clips.find((x) => x.name === name);
    if (!c) return null;
    if (!rest.has('root')) return null;
    return retarget(c, src, rest, rest.get('root').p.y / src.hip, SEATED.has(name));
  }

  async spawn(id) {
    const T = await this.template(id);
    return new PersonBody(T);
  }
}

// Chuyển hoạt ảnh: phép quay lệch so với tư thế nghỉ, tính trong khung xương của chính xương đó.
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qi = new THREE.Quaternion();
function retarget(clip, src, rest, k, seated) {
  const tracks = [];
  for (const tr of clip.tracks) {
    const dot = tr.name.lastIndexOf('.');
    const bone = tr.name.slice(0, dot), prop = tr.name.slice(dot + 1);
    const S = src.rest.get(bone), T = rest.get(bone);
    if (!S || !T) continue;
    if (prop === 'quaternion') {
      const v = new Float32Array(tr.values.length);
      _qi.copy(S.q).invert();
      for (let i = 0; i < v.length; i += 4) {
        _qa.fromArray(tr.values, i);
        _qb.copy(T.q).multiply(_qi).multiply(_qa);     // q_t = rest_t · rest_s⁻¹ · q_s
        _qb.toArray(v, i);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(tr.name, tr.times, v));
    } else if (prop === 'position') {
      if (bone !== 'root') continue;
      const v = new Float32Array(tr.values.length);
      for (let i = 0; i < v.length; i += 3) {
        v[i] = T.p.x + (tr.values[i] - S.p.x) * k;
        v[i + 1] = seated ? tr.values[i + 1] : T.p.y + (tr.values[i + 1] - S.p.y) * k;
        v[i + 2] = T.p.z + (tr.values[i + 2] - S.p.z) * k;
      }
      tracks.push(new THREE.VectorKeyframeTrack(tr.name, tr.times, v));
    }
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

// Hai nút lưới của GLB: lod0 (nhiều đỉnh) và lod1 (ít đỉnh). Trình nén bỏ tên nút nên phân theo số đỉnh.
function splitLOD(root) {
  const groups = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.parent && o.parent.isGroup && !o.parent.isBone && o.parent.children.every((c) => c.isMesh) ? o.parent : o;
    if (!groups.has(g)) groups.set(g, { list: [], n: 0 });
    const e = groups.get(g); e.list.push(o); e.n += o.geometry.attributes.position.count;
  });
  const arr = [...groups.values()].sort((a, b) => b.n - a.n);
  return [arr[0] ? arr[0].list : [], arr.slice(1).flatMap((e) => e.list)];
}

// Một người trong cảnh: bản sao lưới + xương riêng, bộ trộn hoạt ảnh riêng, chuyển LOD theo khoảng cách.
export class PersonBody {
  constructor(T) {
    this.T = T;
    this.info = T.info;
    this.root = skClone(T.scene);
    this.root.name = 'person_' + T.info.id;
    [this.meshes0, this.meshes1] = splitLOD(this.root);
    for (const m of this.meshes1) m.castShadow = false;      // bóng chỉ vẽ cho người ở gần (đỡ tốn trên điện thoại)
    this.lod = -1;
    this.setLOD(0);
    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = new Map();
    this.current = null;
    this.acc = 0;
  }

  action(name) {
    let a = this.actions.get(name);
    if (!a) {
      const c = this.T.clips.get(name);
      if (!c) return null;
      a = this.mixer.clipAction(c);
      this.actions.set(name, a);
    }
    return a;
  }

  play(name, fade = 0.25, speed = 1) {
    const a = this.action(name);
    if (!a) return;
    a.timeScale = speed;
    if (this.current === a) return;
    if (ONCE.has(name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    a.reset().setEffectiveWeight(1).play();
    if (this.current) a.crossFadeFrom(this.current, fade, false);
    this.current = a; this.currentName = name;
    // vào clip ở pha ngẫu nhiên để đám đông không đồng bộ
    if (fade > 0 && name !== 'walk' && name !== 'run' && !ONCE.has(name)) a.time = Math.random() * a.getClip().duration;
  }

  setLOD(l) {
    if (l === this.lod) return;
    this.lod = l;
    for (const m of this.meshes0) m.visible = l === 0;
    for (const m of this.meshes1) m.visible = l === 1;
    this.root.visible = l < 2;
  }

  // dist: khoảng cách tới máy quay; xa thì cập nhật xương thưa hơn; seen = false (ngoài khung nhìn) thì ẩn, không tính xương
  update(dt, dist, seen = true) {
    if (!seen) { this.root.visible = false; this.lod = -1; this.acc += dt; return; }
    this.setLOD(dist < 22 ? 0 : dist < 110 ? 1 : 2);
    if (this.lod === 2) return;
    const step = dist < 30 ? 0 : dist < 60 ? 1 / 20 : 1 / 10;
    this.acc += dt;
    if (this.acc >= step) { this.mixer.update(this.acc); this.acc = 0; }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.root.removeFromParent();
  }
}
