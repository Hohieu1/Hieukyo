// Thú hoang: hươu, lợn rừng (săn được), sói (xuất hiện ban đêm), dê trong chuồng.
import { Animal } from './character.js';
import { FOW } from './fow.js';

export class Wildlife {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.spawnT = 0;
    this.wolfNight = -1;
  }
  get world() { return this.game.world; }

  spawn(kind, x, z, o = {}) {
    const a = new Animal(kind);
    const e = { kind, x, z, heading: Math.random() * 6.28, alive: true, dead: false, a, target: null, wait: Math.random() * 3, pen: o.pen || null, hunted: 0, hp: kind === 'wolf' ? 2 : 1 };
    a.root.position.set(x, this.world.h(x, z), z);
    this.game.scene.add(a.root);
    this.list.push(e);
    return e;
  }
  remove(e) { e.alive = false; this.game.scene.remove(e.a.root); this.list.splice(this.list.indexOf(e), 1); }
  kill(e) { e.dead = true; e.alive = false; e.a.anim = 'dead'; e.deadT = 0; }

  randomSpot(minD, maxD) {
    const w = this.world, nav = this.game.nav;
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * 6.28, r = minD + Math.random() * (maxD - minD);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (nav.walkable(x, z) && w.h(x, z) > 0.6 && w.h(x, z) < 14) return { x, z };
    }
    return null;
  }
  populate() {
    for (let i = 0; i < 16; i++) { const p = this.randomSpot(38, 115); if (p) this.herd('deer', p, 2 + Math.floor(Math.random() * 2)); }
    for (let i = 0; i < 8; i++) { const p = this.randomSpot(40, 115); if (p) this.spawn('boar', p.x, p.z); }
  }
  herd(kind, p, n) { for (let i = 0; i < n; i++) this.spawn(kind, p.x + (Math.random() - 0.5) * 5, p.z + (Math.random() - 0.5) * 5); }
  count(kind) { let n = 0; for (const e of this.list) if (e.kind === kind && e.alive) n++; return n; }

  findPrey(x, z, R) {
    let best = null, bd = R * R;
    for (const e of this.list) {
      if (!e.alive || e.pen || e.hunted || (e.kind !== 'deer' && e.kind !== 'boar')) continue;
      if (!FOW.explored(e.x, e.z)) continue;
      const d = (e.x - x) ** 2 + (e.z - z) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  update(dt) {
    const g = this.game, w = this.world, nav = g.nav;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 25;
      if (this.count('deer') < 30) { const p = this.randomSpot(55, 118); if (p) this.herd('deer', p, 2); }
      if (this.count('boar') < 10) { const p = this.randomSpot(55, 118); if (p) this.spawn('boar', p.x, p.z); }
    }
    // sói ban đêm
    const night = g.env.isNight;
    if (night && this.wolfNight !== g.env.day && g.env.hour > 21 && g.env.day >= 3 && g.villagers.length >= 4) {
      this.wolfNight = g.env.day;
      if (Math.random() < 0.35) {
        const p = this.randomSpot(45, 60);
        if (p) { const n = 2; for (let i = 0; i < n; i++) this.spawn('wolf', p.x + i, p.z + i).wolf = true; g.audio?.event('wolf'); g.ui?.toast('Bầy sói đang lảng vảng gần làng! Thợ săn sẽ xua đuổi chúng.', 'bad'); g.stats.wolves++; }
      }
    }
    const vill = g.villagers;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (e.dead) { e.deadT += dt; e.a.update(dt, 0); if (e.deadT > 90) this.remove(e); continue; }
      let speed = 0;
      // bỏ chạy khi người tới gần (trừ sói & dê)
      if (e.kind === 'wolf') speed = this.wolfAI(e, dt, night);
      else if (e.pen) speed = this.penAI(e, dt);
      else {
        let flee = null;
        for (const v of vill) { const d = (v.pos.x - e.x) ** 2 + (v.pos.z - e.z) ** 2; if (d < (e.hunted ? 16 : 30)) { flee = v; break; } }
        if (flee && !e.flee) { const a = Math.atan2(e.x - flee.pos.x, e.z - flee.pos.z); e.target = { x: e.x + Math.sin(a) * 9, z: e.z + Math.cos(a) * 9 }; e.flee = 2; }
        if (e.flee) e.flee -= dt;
        if (e.flee <= 0) e.flee = 0;
        if (!e.target) {
          e.wait -= dt;
          e.a.anim = e.wait % 4 < 2 ? 'graze' : 'idle';
          if (e.wait <= 0) { e.wait = 3 + Math.random() * 6; const a = Math.random() * 6.28, r = 4 + Math.random() * 8; e.target = { x: e.x + Math.cos(a) * r, z: e.z + Math.sin(a) * r }; }
        }
        if (e.target) speed = e.flee ? 5.5 : 1.3;
      }
      if (e.target && speed > 0) {
        const dx = e.target.x - e.x, dz = e.target.z - e.z, d = Math.hypot(dx, dz);
        if (d < 0.3) { e.target = null; }
        else {
          const nx = e.x + (dx / d) * speed * dt, nz = e.z + (dz / d) * speed * dt;
          if (nav.walkable(nx, nz) && w.h(nx, nz) > 0.2 && (e.kind === 'wolf' || Math.hypot(nx, nz) > 24 || e.pen)) { e.x = nx; e.z = nz; e.heading = Math.atan2(dx, dz); }
          else e.target = null;
          e.a.anim = speed > 3 ? 'run' : 'walk';
        }
      }
      e.a.root.position.set(e.x, w.h(e.x, e.z), e.z);
      e.a.root.rotation.y = e.heading;
      e.a.root.visible = FOW.explored(e.x, e.z);
      e.a.update(dt, speed);
    }
  }

  wolfAI(e, dt, night) {
    const g = this.game;
    if (!night || (e.bites || 0) >= 2) { // trời sáng hoặc đã no: bỏ đi
      if (!e.leaving) { const a = Math.atan2(e.x, e.z); e.target = { x: Math.sin(a) * 120, z: Math.cos(a) * 120 }; e.leaving = true; }
      if (Math.hypot(e.x, e.z) > 75 || !night) { if (!night || Math.hypot(e.x, e.z) > 75) { this.remove(e); return 0; } }
      return 5;
    }
    e.cool = (e.cool || 0) - dt;
    const c = g.campfire();
    const fireR = 11 + (c.level || 0) * 2;
    // tìm người gần nhất đang ở ngoài, xa lửa trại (sói sợ lửa)
    let tv = null, bd = 1600;
    for (const v of g.villagers) {
      if (!v.char.root.visible || Math.hypot(v.pos.x - c.x, v.pos.z - c.z) < fireR) continue;
      const d = (v.pos.x - e.x) ** 2 + (v.pos.z - e.z) ** 2; if (d < bd) { bd = d; tv = v; }
    }
    if (tv) {
      e.target = { x: tv.pos.x, z: tv.pos.z };
      if (bd < 2.5 && e.cool <= 0) {
        e.cool = 8; e.bites = (e.bites || 0) + 1;
        tv.health -= 22; tv.bitten = true;
        g.ui?.toast(`${tv.name} bị sói tấn công!`, 'bad');
        if (g.res.meat > 0) g.res.meat = Math.max(0, g.res.meat - 3);
        // người bị cắn chạy về lửa trại
        tv.clear(); tv.asleep = false; tv.status = 'Chạy về lửa trại!';
        tv.goto(c.x + (Math.random() - 0.5) * 4, c.z + (Math.random() - 0.5) * 4, { run: true });
      }
      return 4.2;
    }
    // lảng vảng ngoài vòng lửa
    if (!e.target || Math.hypot(e.target.x - c.x, e.target.z - c.z) < fireR) { const a = Math.random() * 6.28, r = fireR + 6 + Math.random() * 10; e.target = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r }; }
    return 2.5;
  }
  penAI(e, dt) {
    const p = e.pen;
    if (!e.target) {
      e.wait -= dt; e.a.anim = 'graze';
      if (e.wait <= 0) { e.wait = 2 + Math.random() * 5; e.target = { x: p.x + (Math.random() - 0.5) * 5, z: p.z + (Math.random() - 0.5) * 5 }; }
      return 0;
    }
    return 1;
  }
  wolves() { return this.list.filter((e) => e.kind === 'wolf' && e.alive); }

  serialize() { return this.list.filter((e) => e.alive && !e.pen && e.kind !== 'wolf').map((e) => [e.kind, +e.x.toFixed(1), +e.z.toFixed(1)]); }
  load(arr) { for (const [k, x, z] of arr) this.spawn(k, x, z); }
  clearAll() { for (const e of [...this.list]) this.remove(e); }
}
