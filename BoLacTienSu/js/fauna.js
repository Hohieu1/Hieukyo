// Cá dưới sông hồ, biển (có thể đánh bắt) và các đàn chim bay lượn, đáp xuống đất, đại bàng bay vòng trên cao.
import * as THREE from 'three';
import { mergeParts, P } from './geo.js';
import { mulberry32 } from './noise.js';
import { patchFOW, FOW } from './fow.js';
import { WORLD, HALF } from './config.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
const _Z = new THREE.Vector3(0, 0, 1), _X = new THREE.Vector3(1, 0, 0);

// lưới băm đơn giản cho đàn cá
class Hash {
  constructor(cell) { this.cell = cell; this.map = new Map(); }
  key(x, z) { return Math.floor(x / this.cell) * 100000 + Math.floor(z / this.cell); }
  add(o) { const k = this.key(o.x, o.z); let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(o); }
  query(x, z, r, fn) {
    const c = this.cell, x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c), z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const a = this.map.get(i * 100000 + j); if (a) for (const o of a) fn(o); }
  }
}

function fishGeo() {
  return mergeParts([
    P.sphere(0.16, 8, '#c8d8e0', [0, 0, 0], 0.08, [0.55, 0.7, 1.8]),
    P.sphere(0.12, 6, '#5a7a8a', [0, 0.04, -0.02], 0.08, [0.45, 0.5, 1.5]),
    P.cone(0.12, 0.2, 4, '#7a98a8', [0, 0, -0.36], 0.08, [-Math.PI / 2, 0, 0], [0.35, 1, 1.2]),
    P.cone(0.05, 0.12, 3, '#6a8898', [0, 0.12, 0.02], 0.08),
  ]);
}
function birdParts(big) {
  const c = big ? '#5a3e26' : '#4a4038', h = big ? '#f0ece0' : '#3a3028';
  const body = mergeParts([
    P.sphere(0.12, 7, c, [0, 0, 0], 0.08, [0.8, 0.75, 1.9]),
    P.sphere(0.08, 6, h, [0, 0.05, 0.22], 0.05),
    P.cone(0.025, 0.08, 4, big ? '#e8b030' : '#c8a040', [0, 0.04, 0.32], 0.05, [Math.PI / 2, 0, 0]),
    P.cone(0.08, 0.16, 4, c, [0, 0.0, -0.26], 0.08, [-Math.PI / 2, 0, 0], [1.3, 1, 0.3]),
  ]);
  // cánh: gốc tại thân, duỗi theo +x
  const wing = mergeParts([
    P.box(0.42, 0.02, 0.18, c, [0.23, 0, 0], 0.1),
    P.box(0.22, 0.018, 0.12, big ? '#2a1e14' : '#2a2420', [0.52, 0, -0.03], 0.1),
  ]);
  return { body, wing };
}

export class Fauna {
  constructor(game) {
    this.game = game;
    const w = this.world = game.world, low = w.low;
    this.low = low;
    // ---------- Cá ----------
    const R = mulberry32(9917);
    this.schools = []; this.hash = new Hash(32);
    const tryAdd = (x, z) => {
      if (w.h(x, z) > -0.8) return false;
      let r = 2.6;
      for (; r > 0.8; r -= 0.4) { let ok = true; for (let a = 0; a < 6.28; a += 0.8) if (w.h(x + Math.cos(a) * r, z + Math.sin(a) * r) > -0.35) { ok = false; break; } if (ok) break; }
      if (r <= 0.8) return false;
      if (this.schools.some((s) => Math.abs(s.x - x) < 14 && Math.abs(s.z - z) < 14)) return false;
      let shore = null, bd = 18;
      w.shoreHash.query(x, z, 18, (p) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; shore = p; } });
      const s = { id: this.schools.length, x, z, r, shore, n: 4 + Math.floor(R() * 5), max: 24, amount: 24, res: 0, ph: R() * 6.28, sp: (R() < 0.5 ? -1 : 1) * (0.25 + R() * 0.35), jumpT: R() * 6, tint: R() };
      this.schools.push(s); this.hash.add(s);
      return true;
    };
    for (let k = 0; k < 3000 && this.schools.filter((s) => s.shore).length < 10; k++) { const a = R() * 6.28, r = 20 + R() * 110; tryAdd(Math.cos(a) * r, Math.sin(a) * r); }
    for (let k = 0; k < 60000 && this.schools.length < 520; k++) tryAdd((R() - 0.5) * (WORLD - 20), (R() - 0.5) * (WORLD - 20));
    const fmat = new THREE.MeshLambertMaterial({ vertexColors: true });
    patchFOW(fmat);
    this.FISH_CAP = low ? 160 : 320;
    this.fishMesh = new THREE.InstancedMesh(fishGeo(), fmat, this.FISH_CAP);
    this.fishMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fishMesh.frustumCulled = false; this.fishMesh.count = 0;
    const col = new THREE.Color();
    for (let i = 0; i < this.FISH_CAP; i++) { col.setHSL(0.1 + (i % 7) * 0.02, 0.35 + (i % 3) * 0.1, 0.62 + (i % 4) * 0.06); if (i % 5 === 0) col.set('#e8a050'); if (i % 7 === 0) col.set('#e8e8e8'); this.fishMesh.setColorAt(i, col); }
    game.scene.add(this.fishMesh);
    // vòng sóng khi cá nhảy / khi đâm cá
    this.splashes = [];
    const sg = new THREE.RingGeometry(0.6, 0.8, 20); sg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: '#e8f4f8', transparent: true, opacity: 0, depthWrite: false }));
      m.renderOrder = 4; m.visible = false; game.scene.add(m); this.splashes.push({ m, t: 9 });
    }
    // ---------- Chim ----------
    const bp = birdParts(false), ep = birdParts(true);
    const bmat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    patchFOW(bmat);
    const nFlock = low ? 4 : 7;
    this.flocks = [];
    let total = 0;
    for (let i = 0; i < nFlock; i++) {
      const n = 6 + Math.floor(R() * 7);
      const f = { birds: [], c: new THREE.Vector3(), dir: R() * 6.28, turn: 0, alt: 16 + R() * 10, state: 'fly', t: 0, landT: 20 + R() * 40, speed: 7 + R() * 3, kind: i % 3 };
      for (let k = 0; k < n; k++) f.birds.push({ ox: (R() - 0.5) * 6, oy: (R() - 0.5) * 2, oz: (R() - 0.5) * 6, ph: R() * 6.28, gx: 0, gz: 0, gy: 0, hop: R() * 3 });
      total += n;
      this.flocks.push(f);
    }
    this.eagles = [];
    for (let i = 0; i < (low ? 1 : 2); i++) this.eagles.push({ cx: 0, cz: 0, r: 18 + R() * 14, a: R() * 6.28, alt: 38 + R() * 10, sp: 0.18 + R() * 0.1, set: false });
    this.BIRD_CAP = total;
    this.birdBody = new THREE.InstancedMesh(bp.body, bmat, total); this.birdWL = new THREE.InstancedMesh(bp.wing, bmat, total); this.birdWR = new THREE.InstancedMesh(bp.wing, bmat, total);
    const E = this.eagles.length;
    this.eBody = new THREE.InstancedMesh(ep.body, bmat, E); this.eWL = new THREE.InstancedMesh(ep.wing, bmat, E); this.eWR = new THREE.InstancedMesh(ep.wing, bmat, E);
    for (const m of [this.birdBody, this.birdWL, this.birdWR, this.eBody, this.eWL, this.eWR]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; game.scene.add(m); }
    this.t = 0;
    this.regrowT = 2;
  }

  // ---------- Đánh bắt cá ----------
  findSchool(x, z, R) {
    let best = null, bd = R;
    this.hash.query(x, z, R, (s) => {
      if (!s.shore || s.amount < 2 || s.res >= 2 || !FOW.explored(s.x, s.z)) return;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd) { bd = d; best = s; }
    });
    return best;
  }
  catchFish(s, want) { const n = Math.min(want, Math.floor(s.amount)); s.amount -= n; this.splash(s.x, s.z, 1.2); return n; }
  splash(x, z, size = 1) {
    const sp = this.splashes.find((p) => p.t >= 1) || this.splashes[0];
    sp.t = 0; sp.size = size; sp.m.position.set(x, 0.06, z); sp.m.visible = true;
  }
  update(dt) {
    this.regrowT -= dt;
    if (this.regrowT > 0) return;
    this.regrowT = 2;
    for (const s of this.schools) if (s.amount < s.max) s.amount = Math.min(s.max, s.amount + 2 * 0.06);
  }
  serialize() { const out = []; for (const s of this.schools) if (s.amount < s.max - 0.5) out.push(s.id, Math.round(s.amount)); return out; }
  load(a) { for (const s of this.schools) s.amount = s.max; for (let i = 0; i + 1 < (a || []).length; i += 2) { const s = this.schools[a[i]]; if (s) s.amount = a[i + 1]; } }

  // ---------- Hiển thị mỗi khung hình ----------
  frame(rdt, target, camDist) {
    this.t += rdt;
    const t = this.t, w = this.world;
    // cá quanh camera
    let n = 0;
    const R = Math.min(110, 50 + camDist * 0.6);
    this.hash.query(target.x, target.z, R, (s) => {
      if (n >= this.FISH_CAP || !FOW.explored(s.x, s.z)) return;
      const shown = Math.min(s.n, Math.ceil(s.amount / 4));
      s.jumpT -= rdt;
      let jumper = -1, jp = 0;
      if (s.jumpT < 0) { s.jumpT = 4 + Math.random() * 9; s.jumpI = Math.floor(Math.random() * Math.max(1, shown)); s.jumpS = 0; }
      if (s.jumpS != null && s.jumpS < 1) { s.jumpS += rdt / 0.9; jumper = s.jumpI; jp = s.jumpS; if (jp >= 1) { this.splash(s.x + Math.cos(s.ph) * s.r, s.z + Math.sin(s.ph) * s.r, 0.6); s.jumpS = null; } }
      for (let i = 0; i < shown && n < this.FISH_CAP; i++) {
        const a = s.ph + t * s.sp + (i / shown) * 6.28 + Math.sin(t * 0.7 + i) * 0.3;
        const rr = s.r * (0.55 + 0.45 * Math.sin(i * 1.7 + t * 0.3));
        const x = s.x + Math.cos(a) * rr, z = s.z + Math.sin(a) * rr;
        let y = -0.16 - (i % 3) * 0.08 + Math.sin(t * 2 + i) * 0.03, pitch = 0;
        if (i === jumper) { y = -0.2 + Math.sin(jp * Math.PI) * 1.1; pitch = (0.5 - jp) * 2.2; }
        const head = a + (s.sp > 0 ? Math.PI : 0);
        _e.set(pitch, head, Math.sin(t * 6 + i) * 0.15, 'YXZ'); _q.setFromEuler(_e);
        const sc = 1.1 + ((s.id + i) % 5) * 0.15;
        _m.compose(_p.set(x, y, z), _q, _s.set(sc, sc, sc));
        this.fishMesh.setMatrixAt(n++, _m);
      }
    });
    this.fishMesh.count = n;
    this.fishMesh.instanceMatrix.needsUpdate = true;
    for (const sp of this.splashes) {
      if (sp.t >= 1) { sp.m.visible = false; continue; }
      sp.t += rdt / 1.1;
      const k = 0.3 + sp.t * 1.6 * sp.size;
      sp.m.scale.set(k, 1, k); sp.m.material.opacity = (1 - sp.t) * 0.7;
    }
    this.birds(rdt, target);
  }
  birds(dt, target) {
    const w = this.world, g = this.game, t = this.t;
    let bi = 0;
    for (const f of this.flocks) {
      f.t += dt;
      // giữ đàn chim trong tầm quanh camera
      const dx = f.c.x - target.x, dz = f.c.z - target.z, far = Math.hypot(dx, dz);
      if (!f.init || far > 260) {
        const a = Math.random() * 6.28, r = f.init ? 170 : 30 + Math.random() * 110;
        f.c.set(target.x + Math.cos(a) * r, 0, target.z + Math.sin(a) * r);
        f.dir = Math.atan2(target.x - f.c.x, target.z - f.c.z) + (Math.random() - 0.5);
        f.state = 'fly'; f.init = true;
      }
      if (f.state === 'fly') {
        // bay lượn: đổi hướng từ từ, quay về phía camera khi đi quá xa
        f.turn += (Math.random() - 0.5) * dt * 0.8; f.turn *= 0.98;
        if (far > 150) { const want = Math.atan2(-dx, -dz); let d = want - f.dir; while (d > Math.PI) d -= 6.283; while (d < -Math.PI) d += 6.283; f.turn += d * dt * 0.4; }
        f.dir += f.turn * dt;
        f.c.x += Math.sin(f.dir) * f.speed * dt; f.c.z += Math.cos(f.dir) * f.speed * dt;
        f.c.x = Math.max(-HALF + 10, Math.min(HALF - 10, f.c.x)); f.c.z = Math.max(-HALF + 10, Math.min(HALF - 10, f.c.z));
        const gy = Math.max(w.h(f.c.x, f.c.z), 0);
        f.c.y += (gy + f.alt - f.c.y) * Math.min(1, dt * 0.8);
        f.landT -= dt;
        // thỉnh thoảng đáp xuống bãi cỏ gần đó
        if (f.landT < 0 && far < 120) {
          f.landT = 30 + Math.random() * 50;
          const lx = f.c.x + Math.sin(f.dir) * 25, lz = f.c.z + Math.cos(f.dir) * 25, ly = w.h(lx, lz);
          if (ly > 0.8 && ly < 14 && w.slope(lx, lz) < 0.4 && w.forestDensity(lx, lz) < 0.15) { f.state = 'land'; f.land = { x: lx, z: lz, y: ly }; f.t = 0; for (const b of f.birds) { b.gx = lx + b.ox * 0.8; b.gz = lz + b.oz * 0.8; b.gy = w.h(b.gx, b.gz); } }
        }
      } else if (f.state === 'land') {
        const L = f.land;
        f.c.x += (L.x - f.c.x) * Math.min(1, dt * 0.6); f.c.z += (L.z - f.c.z) * Math.min(1, dt * 0.6); f.c.y += (L.y + 0.3 - f.c.y) * Math.min(1, dt * 0.9);
        if (f.c.y - L.y < 1.2 && f.t > 2) f.state = 'ground', f.t = 0;
      } else if (f.state === 'ground') {
        // có người, thú lại gần hoặc đã lâu thì vụt bay lên
        let scare = f.t > 25 + (f.kind * 7);
        if (!scare) for (const v of g.villagers) if (v.char.root.visible && Math.hypot(v.pos.x - f.land.x, v.pos.z - f.land.z) < 9) { scare = true; break; }
        if (!scare && f.t > 1) for (const e of g.wildlife.list) if (Math.abs(e.x - f.land.x) < 7 && Math.abs(e.z - f.land.z) < 7 && e.kind !== 'snake') { scare = true; break; }
        if (scare) { f.state = 'fly'; f.t = 0; f.alt = 14 + Math.random() * 12; f.dir += Math.PI * (0.6 + Math.random() * 0.8); f.turn = 0; f.takeoff = 1.5; if (Math.hypot(f.land.x - target.x, f.land.z - target.z) < 60) g.audio?.event('flap'); }
      }
      if (f.takeoff > 0) f.takeoff -= dt;
      const vis = FOW.explored(f.c.x, f.c.z);
      for (const b of f.birds) {
        let x, y, z, head, flap, bank = 0;
        if (f.state === 'ground') {
          // nhảy lò cò, mổ thóc
          b.hop -= dt;
          if (b.hop < 0) { b.hop = 0.6 + Math.random() * 2.5; const a = Math.random() * 6.28; b.gx += Math.cos(a) * 0.4; b.gz += Math.sin(a) * 0.4; b.gy = w.h(b.gx, b.gz); b.hd = a; }
          x = b.gx; z = b.gz; y = b.gy + 0.1 + Math.max(0, Math.sin(b.hop * 9)) * 0.06 * (b.hop > 0.4 ? 0 : 1);
          head = b.hd || 0; flap = 1.35;
        } else {
          const k = f.state === 'land' ? Math.max(0.15, 1 - f.t * 0.4) : Math.min(1, 0.3 + f.t * 0.5);
          const sw = Math.sin(t * 0.6 + b.ph) * 1.5;
          x = f.c.x + (b.ox + sw) * k; z = f.c.z + (b.oz + Math.cos(t * 0.5 + b.ph) * 1.5) * k; y = f.c.y + b.oy * k + Math.sin(t * 1.3 + b.ph) * 0.4;
          head = f.dir + Math.sin(t + b.ph) * 0.15; bank = -f.turn * 0.6;
          const glide = f.takeoff > 0 ? 0 : Math.max(0, Math.sin(t * 0.4 + b.ph) - 0.6) * 2.5;
          flap = Math.sin(t * (f.takeoff > 0 ? 20 : 13) + b.ph * 3) * (glide > 0 ? 0.08 : 0.75) + (glide > 0 ? 0.1 : 0);
        }
        const sc = vis ? 1.5 : 0;
        _e.set(0, head, bank, 'YXZ'); _q.setFromEuler(_e);
        _m.compose(_p.set(x, y, z), _q, _s.set(sc, sc, sc)); this.birdBody.setMatrixAt(bi, _m);
        _q2.setFromAxisAngle(_Z, -flap); _q2.premultiply(_q); _m.compose(_p, _q2, _s); this.birdWL.setMatrixAt(bi, _m);
        _q2.setFromAxisAngle(_Z, Math.PI + flap); _q2.premultiply(_q); _m.compose(_p, _q2, _s); this.birdWR.setMatrixAt(bi, _m);
        bi++;
      }
    }
    for (const m of [this.birdBody, this.birdWL, this.birdWR]) m.instanceMatrix.needsUpdate = true;
    // đại bàng bay vòng trên cao
    this.eagles.forEach((e, i) => {
      if (!e.set || Math.hypot(e.cx - target.x, e.cz - target.z) > 200) { e.cx = target.x + (Math.random() - 0.5) * 120; e.cz = target.z + (Math.random() - 0.5) * 120; e.set = true; }
      e.a += e.sp * dt;
      e.cx += Math.sin(t * 0.05 + i) * dt * 1.5;
      const x = e.cx + Math.cos(e.a) * e.r, z = e.cz + Math.sin(e.a) * e.r, y = Math.max(w.h(x, z), 0) * 0.5 + e.alt + Math.sin(t * 0.3 + i) * 2;
      const head = Math.atan2(-Math.sin(e.a), Math.cos(e.a)) * 1 + 0, vis = FOW.explored(x, z) ? 1.7 : 0;
      _e.set(0, Math.atan2(-Math.sin(e.a) * e.r, Math.cos(e.a) * e.r) , 0.35, 'YXZ'); _q.setFromEuler(_e);
      _m.compose(_p.set(x, y, z), _q, _s.set(vis, vis, vis)); this.eBody.setMatrixAt(i, _m);
      const flap = Math.sin(t * 0.5 + i) > 0.85 ? Math.sin(t * 7) * 0.5 : 0.08;
      _q2.setFromAxisAngle(_Z, -flap); _q2.premultiply(_q); _m.compose(_p, _q2, _s); this.eWL.setMatrixAt(i, _m);
      _q2.setFromAxisAngle(_Z, Math.PI + flap); _q2.premultiply(_q); _m.compose(_p, _q2, _s); this.eWR.setMatrixAt(i, _m);
    });
    for (const m of [this.eBody, this.eWL, this.eWR]) m.instanceMatrix.needsUpdate = true;
  }
}
