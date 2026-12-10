// Mô hình nhân vật chính (GLB dựng từ MakeHuman CC0, mặc đồ hiện đại) + trộn hoạt ảnh thân / mặt.
import * as THREE from 'three';
import { GLTFLoader } from '../../lib/addons/loaders/GLTFLoader.js';

// tốc độ tự nhiên của clip (m/s) để bước chân khớp tốc độ di chuyển
const CLIP_SPEED = { walk: 1.37, run: 3.5 };
const ONCE = new Set(['jump', 'punch', 'kick', 'pickup', 'dead', 'hit']);
const FACE = { hit: 'face_effort', ride: 'face_smile', punch: 'face_angry', kick: 'face_angry', guard: 'face_angry', dead: 'face_sleep', dance: 'face_smile', talk: 'face_talk', run: 'face_effort' };

export async function loadHero(url, onProgress) {
  const gltf = await new GLTFLoader().loadAsync(url, (e) => e.total && onProgress?.(e.loaded / e.total));
  return new Hero(gltf);
}

export class Hero {
  constructor(gltf) {
    this.object = new THREE.Group();
    this.model = gltf.scene;
    this.object.add(this.model);
    // đế giày thấp hơn gốc ~2 cm: nâng nhẹ để không bị mặt đường / gạch lát che (trông như lún chân)
    this.model.position.y = 0.03;
    this.clips = {};
    this.rest = new Map();     // tư thế nghỉ của xương (để nhận clip từ thư viện người dân)
    this.model.traverse((o) => { if (o.isBone) this.rest.set(o.name, { q: o.quaternion.clone(), p: o.position.clone() }); });
    for (const c of gltf.animations) this.clips[c.name] = c;
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = /Body|Outfit|Hair|Shoes/.test(o.name);
      o.receiveShadow = true;
      if (o.isSkinnedMesh) o.frustumCulled = false;
      const m = o.material;
      if (!m || Array.isArray(m)) return;
      if (m.name === 'Hair') { m.transparent = false; m.alphaTest = 0.3; m.side = THREE.DoubleSide; }
      else if (m.name === 'Eyebrows' || m.name === 'Eyelashes') { m.transparent = true; m.depthWrite = false; }
      else if (m.name === 'Cornea') { m.transparent = true; m.opacity = 0.12; m.depthWrite = false; }
      else if (m.alphaTest > 0) m.side = THREE.DoubleSide;
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    this.body = null; this.bodyName = '';
    this.face = null; this.faceName = '';
    this.onceDone = null;
    this.mixer.addEventListener('finished', (e) => { if (e.action === this.body) this.onceDone = this.bodyName; });
  }

  has(name) { return !!this.clips[name]; }

  // thay một clip thân bằng bản khác (vd. dáng đi mềm của thư viện người dân)
  adopt(clip) {
    const old = this.actions[clip.name];
    if (old) { old.stop(); this.mixer.uncacheAction(old.getClip()); delete this.actions[clip.name]; if (this.bodyName === clip.name) { this.body = null; this.bodyName = ''; } }
    this.clips[clip.name] = clip;
  }

  action(name) {
    let a = this.actions[name];
    if (!a && this.clips[name]) {
      a = this.actions[name] = this.mixer.clipAction(this.clips[name]);
      if (ONCE.has(name)) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    }
    return a;
  }

  // chuyển clip thân; restart = chơi lại từ đầu dù đang cùng clip
  play(name, { fade = 0.2, restart = false, speed = 1 } = {}) {
    if (!this.clips[name]) name = 'idle';
    if (name !== this.bodyName || restart) {
      const next = this.action(name);
      next.reset().setEffectiveWeight(1).fadeIn(this.body && this.body !== next ? fade : 0).play();
      if (this.body && this.body !== next) this.body.fadeOut(fade);
      this.body = next; this.bodyName = name; this.onceDone = null;
    }
    this.body.timeScale = speed;
    const f = FACE[name] || 'face_idle';
    if (f !== this.faceName && this.clips[f]) {
      const a = this.action(f);
      a.reset().fadeIn(0.3).play();
      if (this.face) this.face.fadeOut(0.3);
      this.face = a; this.faceName = f;
    }
  }

  // tốc độ bước theo tốc độ đi thật
  stride(speed) {
    const s = CLIP_SPEED[this.bodyName];
    if (s && this.body) this.body.timeScale = THREE.MathUtils.clamp(speed / s, 0.5, 2.2);
  }

  progress() { return this.body ? this.body.time / this.body.getClip().duration : 0; }

  update(dt) { this.mixer.update(dt); }
}
