// Nhân vật người 3D chất lượng cao (GLB dựng từ MakeHuman CC0 bằng tools/charbuild):
// lưới người hoàn chỉnh, da PBR, quần áo da thú, khung xương 163 xương có xương mặt,
// hoạt ảnh thân + hoạt ảnh khuôn mặt chồng lên nhau.
import * as THREE from 'three';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from '../lib/addons/utils/SkeletonUtils.js';

export const KINDS = ['man', 'woman', 'boy', 'girl', 'warrior', 'cannibal'];
const MODELS = {};
export const HUMANS = { ready: false, failed: false };

// tên trạng thái của game → clip thân trong GLB
const BODY_CLIP = {
  idle: 'idle', walk: 'walk', run: 'run', chop: 'chop', mine: 'chop', farm: 'chop', build: 'hammer',
  gather: 'pickup', fetch: 'pickup', hunt: 'fight', strike: 'strike', dead: 'dead', eat: 'eat', drink: 'eat',
  sleep: 'sleep', sit: 'sit', dance: 'dance', talk: 'talk',
};
// biểu cảm đi kèm
const FACE_CLIP = {
  chop: 'face_effort', mine: 'face_effort', farm: 'face_effort', build: 'face_effort', strike: 'face_angry', hunt: 'face_angry',
  talk: 'face_talk', dance: 'face_smile', eat: 'face_talk', sleep: 'face_sleep', dead: 'face_sleep',
};
// thời điểm dụng cụ chạm (tỉ lệ trong clip) để phát tiếng
const HIT_AT = { chop: 0.56, hammer: 0.72, strike: 0.52, fight: 0.45, pickup: 0.48, eat: 0.3 };
// tốc độ tự nhiên của clip đi/chạy (m/giây) để bước chân khớp với di chuyển
const CLIP_SPEED = { walk: 1.37, run: 3.5, carry: 1.37 };
const SPEAR_TOOLS = new Set(['spear', 'w1', 'w3', 'w6']);
// vật liệu được tách riêng từng người để nhuộm (da, tóc, váy theo thời kỳ)
const PER_INSTANCE = new Set(['Skin', 'Hair', 'Hide', 'ChestHide']);
// ảnh giống hệt nhau giữa các biến thể (cùng nguồn, cùng màu nhuộm)
const SHARED_TEX = /^(hide|hidedark|strap|fur|wrap|wood|flint)_(c|n|orm)$|^eye_brown$/;
const SKIN_REF = new THREE.Color('#c98e5f'), HAIR_REF = new THREE.Color('#2a1b12');
const ERA_TINT = [null, null, new THREE.Color(1.25, 0.72, 0.58), new THREE.Color(0.78, 0.8, 0.88)];

export async function loadHumans(base = './models/', onProgress) {
  const loader = new GLTFLoader();
  const texCache = new Map();
  let done = 0;
  try {
    await Promise.all(KINDS.map(async (k) => {
      const gltf = await loader.loadAsync(globalThis.HUMAN_URLS?.[k] || `${base}${k}.glb`);
      prepare(k, gltf, texCache);
      onProgress?.(++done / KINDS.length);
    }));
    HUMANS.ready = true;
  } catch (e) {
    console.warn('Không tải được mô hình người, dùng hình đơn giản:', e);
    HUMANS.failed = true;
  }
  return HUMANS.ready;
}

function prepare(kind, gltf, texCache) {
  const scene = gltf.scene;
  let height = 0;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      // dùng chung ảnh giống nhau giữa các mô hình (da thú, dây, lông, gỗ, đá) để đỡ tốn bộ nhớ
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
        const t = m[key];
        if (!t || !SHARED_TEX.test(t.name)) continue;
        const prev = texCache.get(t.name);
        if (prev && prev !== t) { m[key] = prev; t.dispose(); } else texCache.set(t.name, t);
      }
      const n = m.name || '';
      if (n === 'Hair') { m.transparent = false; m.depthWrite = true; m.alphaTest = 0.3; m.side = THREE.DoubleSide; m.roughness = 0.62; }
      else if (n === 'Eyebrows') { m.transparent = true; m.depthWrite = false; }
      else if (n === 'Cornea') { m.transparent = true; m.opacity = 0.12; m.depthWrite = false; }
      else if (m.alphaTest > 0) m.side = THREE.DoubleSide;
    }
    const big = /^(Body|Kilt|Pelt|Chest|Hair)$/.test(o.name);
    o.castShadow = big; o.receiveShadow = o.name === 'Body' || o.name === 'Kilt';
    if (o.isSkinnedMesh) {
      o.geometry.computeBoundingBox();
      height = Math.max(height, o.geometry.boundingBox.max.y);
    }
  });
  const clips = {};
  for (const c of gltf.animations) clips[c.name] = c;
  MODELS[kind] = { scene, clips, height: height || 1.75 };
}

export function hasModel(kind) { return !!MODELS[kind]; }
export function modelHeight(kind) { return MODELS[kind]?.height || 1.75; }

// Bộ phận dựng hình cho một người: bản sao có khung xương riêng + bộ trộn hoạt ảnh
export class HumanRig {
  constructor(kind) {
    const M = MODELS[kind];
    this.kind = kind;
    this.object = skeletonClone(M.scene);
    this.clips = M.clips;
    this.mixer = new THREE.AnimationMixer(this.object);
    this.actions = {};
    this.mats = {};
    this.nodes = {};
    this.object.traverse((o) => {
      if (['GripAxe', 'GripSpear', 'ShieldL', 'CarryPt', 'Axe', 'Spear'].includes(o.name)) this.nodes[o.name] = o;
      if (!o.isMesh) return;
      // khung bao rộng cố định để không bị cắt khi tay chân vung ra
      if (o.isSkinnedMesh) o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4);
      if (Array.isArray(o.material)) return;
      if (PER_INSTANCE.has(o.material.name)) { o.material = o.material.clone(); (this.mats[o.material.name] ||= []).push(o.material); }
    });
    for (const n of ['Axe', 'Spear']) if (this.nodes[n]) this.nodes[n].visible = false;
    this.body = null; this.face = null; this.bodyName = ''; this.faceName = '';
    this.hitP = 0;
  }
  tint(look, era) {
    const k = (c, ref, lo, hi) => new THREE.Color(
      THREE.MathUtils.clamp(c.r / ref.r, lo, hi), THREE.MathUtils.clamp(c.g / ref.g, lo, hi), THREE.MathUtils.clamp(c.b / ref.b, lo, hi));
    if (look.skin && this.mats.Skin) { const t = k(new THREE.Color(look.skin), SKIN_REF, 0.72, 1.22); for (const m of this.mats.Skin) m.color.copy(t); }
    if (look.hair && this.mats.Hair) { const t = k(new THREE.Color(look.hair), HAIR_REF, 0.7, 2.6); for (const m of this.mats.Hair) m.color.copy(t); }
    const et = ERA_TINT[era] || new THREE.Color(1, 1, 1);
    for (const n of ['Hide', 'ChestHide']) for (const m of this.mats[n] || []) m.color.copy(et);
  }
  action(name) {
    let a = this.actions[name];
    if (!a && this.clips[name]) {
      a = this.actions[name] = this.mixer.clipAction(this.clips[name]);
      if (name === 'dead') { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    }
    return a;
  }
  play(bodyName, faceName, fade = 0.25) {
    if (bodyName !== this.bodyName) {
      const next = this.action(bodyName);
      if (next) {
        next.reset().setEffectiveWeight(1).fadeIn(this.body ? fade : 0).play();
        next.time = Math.random() * next.getClip().duration * (bodyName === 'dead' ? 0 : 1);
        if (this.body) this.body.fadeOut(fade);
        this.body = next; this.bodyName = bodyName; this.hitP = next.time / next.getClip().duration;
      }
    }
    if (faceName !== this.faceName) {
      const next = this.action(faceName);
      if (next) {
        next.reset().fadeIn(this.face ? 0.3 : 0).play();
        if (this.face) this.face.fadeOut(0.3);
        this.face = next; this.faceName = faceName;
      }
    }
  }
  // trả về true khi dụng cụ vừa chạm (để phát tiếng)
  update(dt) {
    this.mixer.update(dt);
    const a = this.body, at = HIT_AT[this.bodyName];
    if (!a || at == null) return false;
    const p = a.time / a.getClip().duration;
    const hit = (this.hitP < at && p >= at) || (p < this.hitP && (this.hitP < at || p >= at));
    this.hitP = p;
    return hit;
  }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.object); for (const l of Object.values(this.mats)) for (const m of l) m.dispose(); }
}

export function bodyClipFor(anim, { carrying, moving, tool }) {
  if (carrying && (anim === 'walk' || anim === 'run' || anim === 'idle')) return 'carry';
  if (anim === 'strike' && SPEAR_TOOLS.has(tool)) return 'fight';
  return BODY_CLIP[anim] || 'idle';
}
export function faceClipFor(anim) { return FACE_CLIP[anim] || 'face_idle'; }
export function clipSpeed(name) { return CLIP_SPEED[name]; }
export function isSpearTool(t) { return SPEAR_TOOLS.has(t); }
