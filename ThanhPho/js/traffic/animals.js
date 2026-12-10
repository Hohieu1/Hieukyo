// Động vật đường phố: chó ta, mèo mướp, chim bồ câu (GLB tự dựng: tools/assets/animals.py, có xương + hoạt ảnh).
// Chó lang thang trên vỉa hè (đi, đánh hơi, ngồi, nằm), tránh người chơi chạy sát; mèo ngồi / nằm sát nhà, giật mình thì chạy;
// bồ câu thành đàn mổ thóc trên vỉa hè, người tới gần thì cả đàn vỗ cánh bay lên; thỉnh thoảng có đàn chim bay ngang trời.
// Chỉ sinh quanh người chơi; xa / ngoài khung nhìn thì ẩn và không tính xương.
import * as THREE from 'three';
import { GLTFLoader } from '../../lib/addons/loaders/GLTFLoader.js';
import { clone as skClone } from '../../lib/addons/utils/SkeletonUtils.js';
import { pointAt } from './roadnet.js';

const url = (p) => (globalThis.ASSET_URLS && globalThis.ASSET_URLS[p]) || new URL('../../' + p, import.meta.url).href;
const _p = { x: 0, z: 0, dx: 0, dz: 1 };

// biến thể màu lông (nhân với màu đỉnh của mẫu)
const TINT = {
  dog: [null, null, [0.32, 0.27, 0.24], [1.0, 0.82, 0.62], [0.6, 0.5, 0.42]],     // vàng, đen, đỏ, vện
  cat: [null, null, [0.78, 0.82, 0.9], [1.0, 0.72, 0.42]],                        // mướp, xám, mướp vàng
  pigeon: [null, null, [0.85, 0.82, 0.8], [0.7, 0.62, 0.58]],
};

export class Animals {
  constructor(ctx, peds) {
    this.ctx = ctx;
    this.peds = peds;
    this.list = [];
    this.flocks = [];
    this.group = new THREE.Group(); this.group.name = 'dong_vat';
    ctx.scene.add(this.group);
    this.tpl = {};
    this.mats = new Map();
    this.skyT = 12;
    this.stats = { dogs: 0, cats: 0, pigeons: 0, flushed: 0, skyFlocks: 0 };
  }

  async init() {
    const L = new GLTFLoader();
    this.meta = await (await fetch(url('models/animals/animals.json'))).json();
    await Promise.all(['dog', 'cat', 'pigeon'].map(async (k) => {
      const g = await L.loadAsync(url(`models/animals/${k}.glb`));
      g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = k !== 'pigeon'; o.receiveShadow = false; o.frustumCulled = false; } });
      this.tpl[k] = { scene: g.scene, clips: new Map(g.animations.map((a) => [a.name, a])) };
    }));
    this.ready = true;
    return this;
  }

  make(kind) {
    const T = this.tpl[kind], rng = this.ctx.rng;
    const obj = skClone(T.scene);
    const tint = TINT[kind][Math.floor(rng() * TINT[kind].length)];
    if (tint) {
      obj.traverse((o) => {
        if (!o.isMesh || !/^(fur|feather)/.test(o.material.name)) return;
        const key = o.material.uuid + tint.join();
        if (!this.mats.has(key)) { const m = o.material.clone(); m.color.setRGB(...tint); this.mats.set(key, m); }
        o.material = this.mats.get(key);
      });
    }
    const s = kind === 'pigeon' ? 0.9 + rng() * 0.2 : kind === 'dog' ? 0.85 + rng() * 0.3 : 0.9 + rng() * 0.2;
    obj.scale.setScalar(s);
    this.group.add(obj);
    const mixer = new THREE.AnimationMixer(obj);
    const A = { kind, obj, mixer, actions: new Map(), cur: null, x: 0, z: 0, y: 0, yaw: rng() * 6.28, state: 'idle', timer: 1 + rng() * 3, acc: 0, s };
    return A;
  }

  play(A, name, fade = 0.3) {
    if (A.cur === name) return;
    let a = A.actions.get(name);
    if (!a) { const c = this.tpl[A.kind].clips.get(name); if (!c) return; a = A.mixer.clipAction(c); A.actions.set(name, a); }
    a.reset().play();
    const prev = A.cur && A.actions.get(A.cur);
    if (prev) a.crossFadeFrom(prev, fade, false);
    else a.time = Math.random() * a.getClip().duration;
    A.cur = name;
  }

  speed(A, clip) { return (this.meta[A.kind].speed[clip] || 0) * A.s; }

  // điểm trên vỉa hè quanh (px,pz) trong vành [r0, r1]; out > 0: lùi vào phía nhà
  spot(px, pz, r0, r1, out = 0) {
    const ws = this.peds.nearWalks(px, pz, r0, r1);
    for (let k = 0; k < 6 && ws.length; k++) {
      const W = ws[Math.floor(this.ctx.rng() * ws.length)];
      pointAt(W, 1 + this.ctx.rng() * (W.len - 2), _p);
      const b = this.peds.sidewalkNear(_p.x, _p.z, 3);
      if (!b) continue;
      const x = b.x + b.ox * out, z = b.z + b.oz * out;
      if (out && !this.peds.free(x, z)) continue;
      return { x, z, b };
    }
    return null;
  }

  // điểm đi tới gần chỗ hiện tại, vẫn trên vỉa hè
  wanderTarget(A, far = 10) {
    const r = this.ctx.rng;
    const b = this.peds.sidewalkNear(A.x + (r() - 0.5) * far * 2, A.z + (r() - 0.5) * far * 2, far);
    if (!b) return null;
    const out = A.kind === 'cat' ? 1.0 : (r() - 0.3) * 1.2;
    const x = b.x + b.ox * out, z = b.z + b.oz * out;
    return this.peds.free(x, z) ? { x, z } : { x: b.x, z: b.z };
  }

  spawn(kind, px, pz, near) {
    const at = this.spot(px, pz, near ? 8 : 40, near ? 45 : 95, kind === 'cat' ? 1.1 : 0.4);
    if (!at) return;
    const A = this.make(kind);
    A.x = at.x; A.z = at.z; A.y = this.peds.groundY(A.x, A.z);
    if (kind === 'cat') { A.state = this.ctx.rng() < 0.5 ? 'sit' : 'lie'; A.timer = 10 + this.ctx.rng() * 30; A.yaw = Math.atan2(-at.b.ox, -at.b.oz) + (this.ctx.rng() - 0.5); }
    this.list.push(A);
    this.stats[kind + 's']++;
  }

  spawnFlock(px, pz, near) {
    const at = this.spot(px, pz, near ? 10 : 35, near ? 50 : 90, 0.6);
    if (!at) return;
    const n = (this.ctx.low ? 4 : 6) + Math.floor(this.ctx.rng() * (this.ctx.low ? 3 : 6));
    const F = { x: at.x, z: at.z, birds: [], state: 'ground', t: 0 };
    for (let i = 0; i < n; i++) {
      const A = this.make('pigeon');
      const a = this.ctx.rng() * 6.28, r = 0.3 + this.ctx.rng() * 2.2;
      A.x = at.x + Math.cos(a) * r; A.z = at.z + Math.sin(a) * r; A.y = this.peds.groundY(A.x, A.z); A.flock = F;
      A.state = this.ctx.rng() < 0.6 ? 'peck' : 'idle'; A.timer = this.ctx.rng() * 3;
      F.birds.push(A); this.list.push(A);
    }
    this.flocks.push(F);
    this.stats.pigeons += n;
  }

  // đàn chim bay ngang trời
  spawnSky(px, pz) {
    const r = this.ctx.rng, a = r() * 6.28, n = 5 + Math.floor(r() * 6);
    const dx = Math.cos(a), dz = Math.sin(a);
    const F = { x: px - dx * 120, z: pz - dz * 120, birds: [], state: 'sky', t: 0, sky: true };
    const h = 22 + r() * 18;
    for (let i = 0; i < n; i++) {
      const A = this.make('pigeon');
      A.x = F.x + (r() - 0.5) * 8 - dx * i * 1.2; A.z = F.z + (r() - 0.5) * 8 - dz * i * 1.2; A.y = h + (r() - 0.5) * 4;
      A.vx = dx * 9; A.vz = dz * 9; A.vy = 0; A.state = 'fly'; A.flock = F; A.yaw = Math.atan2(dx, dz); A.air = true;
      F.birds.push(A); this.list.push(A);
    }
    this.flocks.push(F);
    this.stats.skyFlocks++;
  }

  remove(A) { A.dead = true; A.mixer.stopAllAction(); A.obj.removeFromParent(); }

  update(dt, { px, pz, hour, vis, camX, camZ, vehicles = [] }) {
    if (!this.ready) return;
    const r = this.ctx.rng, low = this.ctx.low;
    const day = hour > 5.5 && hour < 19;
    const count = (k) => this.list.filter((A) => A.kind === k && !A.dead).length;
    const first = !this.started; this.started = true;
    if (count('dog') < (low ? 2 : 4)) this.spawn('dog', px, pz, first);
    if (count('cat') < (low ? 1 : 3)) this.spawn('cat', px, pz, first);
    if (day && this.flocks.filter((F) => !F.sky && F.state === 'ground').length < (low ? 1 : 3)) this.spawnFlock(px, pz, first);
    this.skyT -= dt;
    if (day && this.skyT <= 0) { this.skyT = 25 + r() * 35; this.spawnSky(px, pz); }

    // đàn bồ câu: người chơi / xe máy sát cạnh thì cả đàn bay
    for (const F of this.flocks) {
      F.t += dt;
      if (F.state === 'ground') {
        let scare = Math.hypot(F.x - px, F.z - pz) < 4.5;
        if (!scare) for (const V of vehicles) if (Math.abs(V.x - F.x) < 3 && Math.abs(V.z - F.z) < 3) { scare = true; break; }
        if (scare) {
          F.state = 'flee'; F.t = 0; this.stats.flushed++;
          for (const A of F.birds) {
            let ax = A.x - px, az = A.z - pz; const L = Math.hypot(ax, az) || 1; ax /= L; az /= L;
            const j = (r() - 0.5) * 1.2, c = Math.cos(j), s = Math.sin(j);
            A.vx = (ax * c - az * s) * (5 + r() * 2); A.vz = (ax * s + az * c) * (5 + r() * 2); A.vy = 2.6 + r() * 1.2;
            A.air = true; A.state = 'fly'; A.delay = r() * 0.35;
          }
        }
      }
    }

    for (let i = this.list.length - 1; i >= 0; i--) {
      const A = this.list[i];
      if (A.dead) { this.list.splice(i, 1); continue; }
      const d = Math.hypot(A.x - px, A.z - pz);
      const tooFar = A.flock?.sky ? A.flock.t > 30 : d > (A.air ? 160 : 120);
      if (tooFar) { this.remove(A); this.list.splice(i, 1); continue; }
      this.step(A, dt, px, pz);
      // hình
      const dc = Math.hypot(A.x - camX, A.z - camZ);
      const seen = dc < (A.air ? 150 : A.kind === 'pigeon' ? 55 : 85) && vis(A.x, A.z, A.air ? 3 : 1.5);
      A.obj.visible = seen;
      if (!seen) continue;
      if (!A.air) A.y += (this.peds.groundY(A.x, A.z) - A.y) * Math.min(1, dt * 10);
      A.obj.position.set(A.x, A.y, A.z);
      let dy = A.yaw - A.obj.rotation.y; dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
      A.obj.rotation.y += dy * Math.min(1, dt * (A.kind === 'pigeon' ? 10 : 5));
      A.acc += dt;
      const step = dc < 20 ? 0 : dc < 45 ? 1 / 20 : 1 / 10;
      if (A.acc >= step) { A.mixer.update(A.acc); A.acc = 0; }
    }
    this.flocks = this.flocks.filter((F) => F.birds.some((A) => !A.dead));
  }

  moveTo(A, dt, clip) {
    const dx = A.target.x - A.x, dz = A.target.z - A.z, L = Math.hypot(dx, dz);
    if (L < 0.25) { A.target = null; return true; }
    const v = this.speed(A, clip);
    const st = Math.min(L, v * dt);
    A.x += dx / L * st; A.z += dz / L * st;
    A.yaw = Math.atan2(dx, dz);
    this.play(A, clip);
    return false;
  }

  step(A, dt, px, pz) {
    const r = this.ctx.rng;
    A.timer -= dt;
    if (A.kind === 'pigeon') return this.stepBird(A, dt, px, pz);
    const dp = Math.hypot(A.x - px, A.z - pz);
    // người chơi sát cạnh: mèo chạy, chó tránh ra (thỉnh thoảng đi theo ngửi)
    if (dp < (A.kind === 'cat' ? 3.5 : 2.2) && A.state !== 'flee') {
      const ax = (A.x - px) / (dp || 1), az = (A.z - pz) / (dp || 1);
      const b = this.peds.sidewalkNear(A.x + ax * 7, A.z + az * 7, 8);
      A.target = b ? { x: b.x + b.ox * 0.8, z: b.z + b.oz * 0.8 } : { x: A.x + ax * 6, z: A.z + az * 6 };
      A.state = 'flee'; A.timer = 4;
    }
    switch (A.state) {
      case 'flee':
        if (!A.target || this.moveTo(A, dt, 'run') || A.timer <= 0) { A.state = A.kind === 'cat' ? 'sit' : 'idle'; A.timer = 3 + r() * 5; A.target = null; }
        break;
      case 'walk': case 'sniff':
        if (!A.target || this.moveTo(A, dt, A.state) || A.timer <= 0) { A.state = 'idle'; A.timer = 1.5 + r() * 4; }
        break;
      case 'idle': case 'sit': case 'lie':
        this.play(A, A.state, 0.5);
        if (A.timer <= 0) {
          const q = r();
          if (A.kind === 'dog') {
            if (q < 0.45) { A.state = 'walk'; A.target = this.wanderTarget(A, 12); A.timer = 14; }
            else if (q < 0.65) { A.state = 'sniff'; A.target = this.wanderTarget(A, 4); A.timer = 10; }
            else if (q < 0.82) { A.state = 'sit'; A.timer = 5 + r() * 10; }
            else { A.state = 'lie'; A.timer = 10 + r() * 25; }
          } else {
            if (q < 0.3) { A.state = 'walk'; A.target = this.wanderTarget(A, 6); A.timer = 12; }
            else if (q < 0.65) { A.state = 'sit'; A.timer = 8 + r() * 15; }
            else { A.state = 'lie'; A.timer = 15 + r() * 30; }
          }
        }
        break;
    }
  }

  stepBird(A, dt, px, pz) {
    const r = this.ctx.rng, F = A.flock;
    if (A.air) {
      if (A.delay > 0) { A.delay -= dt; this.play(A, 'idle'); return; }
      A.x += A.vx * dt; A.z += A.vz * dt; A.y += A.vy * dt;
      if (!F.sky) {
        // cất cánh: bay lên dốc rồi lượn đi
        A.vy = Math.max(0.4, A.vy - dt * 0.6);
        const sp = Math.hypot(A.vx, A.vz); if (sp < 9) { A.vx *= 1 + dt * 0.4; A.vz *= 1 + dt * 0.4; }
        if (F.t > 6 && A.y > 12) { this.remove(A); return; }
      } else {
        A.vy = Math.sin(F.t * 0.7 + A.x) * 0.3;
      }
      A.yaw = Math.atan2(A.vx, A.vz);
      // đập cánh xen lượn
      const glide = F.sky ? Math.sin(F.t * 0.9 + A.z * 0.1) > 0.3 : F.t > 2.2 && Math.sin(F.t * 2 + A.x) > 0.5;
      this.play(A, glide ? 'glide' : 'fly', 0.2);
      return;
    }
    // dưới đất: mổ, đứng, đi lăng xăng quanh đàn
    if (A.target) { if (this.moveTo(A, dt, 'walk')) A.timer = 0.5 + r() * 2; return; }
    this.play(A, A.state, 0.2);
    if (A.timer <= 0) {
      const q = r();
      if (q < 0.35) {
        const a = r() * 6.28, rr = 0.3 + r() * 2.4;
        A.target = { x: F.x + Math.cos(a) * rr, z: F.z + Math.sin(a) * rr };
      } else { A.state = q < 0.75 ? 'peck' : 'idle'; A.timer = 1 + r() * 3; if (A.state === 'idle') A.yaw += (r() - 0.5) * 2; }
    }
  }

  report() {
    const c = (k) => this.list.filter((A) => A.kind === k && !A.dead && !A.air).length;
    return { dogs: c('dog'), cats: c('cat'), pigeonsGround: c('pigeon'), birdsAir: this.list.filter((A) => A.air && !A.dead).length, ...this.stats };
  }
}
