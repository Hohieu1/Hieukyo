// Thú hoang trên bản đồ lớn: hươu, lợn rừng, thỏ (săn được), rắn độc, sói, báo, hổ (thú dữ), dê trong chuồng.
// Thêm các sự kiện ngẫu nhiên mỗi ngày: thú dữ lảng vảng quanh làng, rắn bò vào làng, đàn thỏ, đàn hươu di cư…
import { Animal } from './character.js';
import { FOW } from './fow.js';
import { WORLD, HALF } from './config.js';

export const ANIMAL_NAMES = { deer: 'hươu', boar: 'lợn rừng', rabbit: 'thỏ', goat: 'dê', wolf: 'sói', tiger: 'hổ', leopard: 'báo', snake: 'rắn' };
export const PREY = ['deer', 'boar', 'rabbit'];
export const PREDATORS = ['wolf', 'tiger', 'leopard'];
// hp: số nhát giáo; dmg: sát thương mỗi lần tấn công; speed: tốc độ chạy
const SPEC = {
  deer: { hp: 1, walk: 1.3, run: 5.5, fear: 30 },
  boar: { hp: 1, walk: 1.1, run: 4.6, fear: 22 },
  rabbit: { hp: 1, walk: 1.0, run: 6.2, fear: 36 },
  goat: { hp: 1, walk: 1, run: 1 },
  snake: { hp: 1, walk: 0.5, run: 1.2 },
  wolf: { hp: 2, walk: 2.5, run: 4.4, dmg: 22, sense: 40, bites: 2 },
  leopard: { hp: 2, walk: 2.2, run: 6.0, dmg: 30, sense: 30, bites: 2 },
  tiger: { hp: 3, walk: 2.0, run: 5.4, dmg: 42, sense: 34, bites: 2 },
};
// số lượng mong muốn trên toàn bản đồ
const TARGET = { deer: 200, boar: 56, rabbit: 120, snake: 60, tiger: 6, leopard: 10, wolf: 21 };

export class Wildlife {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.spawnT = 0;
    this.wolfNight = -1;
    this.eventDay = -1;
    this.pending = [];
  }
  get world() { return this.game.world; }

  spawn(kind, x, z, o = {}) {
    const a = new Animal(kind);
    const e = { kind, x, z, heading: Math.random() * 6.28, alive: true, dead: false, a, target: null, wait: Math.random() * 3, pen: o.pen || null, hunted: 0, hp: SPEC[kind].hp, acc: 0, home: { x, z } };
    a.root.position.set(x, this.world.h(x, z), z);
    a.root.visible = false;
    this.game.scene.add(a.root);
    this.list.push(e);
    return e;
  }
  remove(e) { e.alive = false; this.game.scene.remove(e.a.root); const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1); }
  kill(e) { e.dead = true; e.alive = false; e.a.anim = 'dead'; e.deadT = 0; }

  // điểm ngẫu nhiên thích hợp cho từng loài
  ok(kind, x, z) {
    const w = this.world, nav = this.game.nav;
    if (!nav.walkable(x, z)) return false;
    const y = w.h(x, z);
    if (y < 0.6 || y > 16) return false;
    const fd = w.forestDensity(x, z);
    if (kind === 'rabbit') return fd < 0.35;
    if (kind === 'tiger') return fd > 0.3;
    if (kind === 'leopard') return fd > 0.15 || w.slope(x, z) > 0.3;
    if (kind === 'snake') return fd > 0.2 || w.slope(x, z) > 0.35;
    return true;
  }
  randomSpot(kind, minD, maxD = WORLD, far = 0) {
    const t = this.game.rig?.target;
    for (let k = 0; k < 60; k++) {
      const x = (Math.random() - 0.5) * (WORLD - 40), z = (Math.random() - 0.5) * (WORLD - 40), d = Math.hypot(x, z);
      if (d < minD || d > maxD) continue;
      if (far && t && Math.hypot(x - t.x, z - t.z) < far) continue;
      if (this.ok(kind, x, z)) return { x, z };
    }
    return null;
  }
  ringSpot(kind, cx, cz, r0, r1) {
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * 6.28, r = r0 + Math.random() * (r1 - r0);
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (this.ok(kind, x, z)) return { x, z };
    }
    return null;
  }
  minD(kind) { return { tiger: 220, leopard: 160, wolf: 180, snake: 45, rabbit: 34, deer: 38, boar: 40 }[kind] || 40; }
  group(kind) { return { deer: 2 + Math.floor(Math.random() * 3), rabbit: 2 + Math.floor(Math.random() * 2), wolf: 3 }[kind] || 1; }
  populate() {
    for (const kind of Object.keys(TARGET)) {
      let n = 0;
      while (n < TARGET[kind]) {
        const p = this.randomSpot(kind, this.minD(kind));
        if (!p) break;
        const c = this.group(kind);
        this.herd(kind, p, c); n += c;
      }
    }
  }
  herd(kind, p, n, o = {}) { const out = []; for (let i = 0; i < n; i++) out.push(this.spawn(kind, p.x + (Math.random() - 0.5) * 5, p.z + (Math.random() - 0.5) * 5, o)); return out; }
  count(kind) { let n = 0; for (const e of this.list) if (e.kind === kind && e.alive) n++; return n; }

  findPrey(x, z, R) {
    let best = null, bd = R * R;
    for (const e of this.list) {
      if (!e.alive || e.pen || e.hunted || !PREY.includes(e.kind)) continue;
      const d = (e.x - x) ** 2 + (e.z - z) ** 2;
      if (d >= bd || !FOW.explored(e.x, e.z)) continue;
      bd = d; best = e;
    }
    return best;
  }

  // ---------------- Sự kiện ngẫu nhiên mỗi ngày ----------------
  dailyEvents() {
    const g = this.game, day = g.env.day, c = g.campfire(), ui = g.ui;
    if (!g.villagers.length) return;
    const roll = Math.random();
    if (day >= 5 && roll < 0.12) this.pending.push({ kind: 'tiger', hour: 19 + Math.random() * 3 });
    else if (day >= 4 && roll < 0.26) this.pending.push({ kind: 'leopard', hour: 18 + Math.random() * 4 });
    else if (day >= 2 && roll < 0.42) {
      const p = this.ringSpot('snake', c.x, c.z, 16, Math.max(20, g.territory() - 4)) || this.ringSpot('deer', c.x, c.z, 16, 30);
      if (p) { const s = this.spawn('snake', p.x, p.z); s.intruder = true; ui?.toast('Có rắn độc bò vào làng! Thợ săn sẽ tìm diệt — dân đi qua cẩn thận.', 'bad'); g.audio?.event('snake'); }
    } else if (roll < 0.62) {
      const p = this.ringSpot('rabbit', c.x, c.z, 34, 60);
      if (p) { this.herd('rabbit', p, 5); ui?.toast('Một đàn thỏ rừng kéo đến gần làng — thợ săn có thêm mồi dễ bắt.', 'good'); }
    } else if (roll < 0.74) {
      const p = this.ringSpot('deer', c.x, c.z, 45, 70);
      if (p) { this.herd('deer', p, 6); ui?.toast('Đàn hươu di cư đi ngang qua vùng đất của bộ lạc!', 'good'); }
    }
  }
  raid(kind) {
    const g = this.game, c = g.campfire();
    const p = this.ringSpot(kind, c.x, c.z, 50, 70) || this.ringSpot('deer', c.x, c.z, 50, 70);
    if (!p) return;
    const e = this.spawn(kind, p.x, p.z); e.raider = true;
    g.audio?.event(kind === 'tiger' ? 'tiger' : 'leopard');
    g.ui?.toast(kind === 'tiger' ? 'Tiếng hổ gầm trong rừng! Một con hổ đang rình quanh làng — dân nên ở gần lửa trại.' : 'Một con báo đang lảng vảng gần làng! Thợ săn hãy cảnh giác.', 'bad');
    g.stats.wolves++;
  }

  update(dt) {
    const g = this.game, w = this.world, nav = g.nav, env = g.env;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 20;
      // bổ sung thú ở xa camera (không hiện ra trước mắt người chơi)
      for (const kind of Object.keys(TARGET)) {
        if (this.count(kind) >= TARGET[kind]) continue;
        const p = this.randomSpot(kind, this.minD(kind), WORLD, 160);
        if (p) this.herd(kind, p, this.group(kind));
        break;
      }
    }
    const night = env.isNight;
    // sự kiện ngẫu nhiên lúc sáng sớm
    if (this.eventDay !== env.day && env.hour > 7) { this.eventDay = env.day; if (env.day > 1) this.dailyEvents(); }
    for (let i = this.pending.length - 1; i >= 0; i--) if (env.hour > this.pending[i].hour || env.hour < 4) { this.raid(this.pending[i].kind); this.pending.splice(i, 1); }
    // bầy sói ban đêm
    if (night && this.wolfNight !== env.day && env.hour > 21 && env.day >= 3 && g.villagers.length >= 4) {
      this.wolfNight = env.day;
      if (Math.random() < 0.35) {
        const c = g.campfire(), p = this.ringSpot('wolf', c.x, c.z, 45, 60);
        if (p) { for (let k = 0; k < 2; k++) this.spawn('wolf', p.x + k, p.z + k).raider = true; g.audio?.event('wolf'); g.ui?.toast('Bầy sói đang lảng vảng gần làng! Thợ săn sẽ xua đuổi chúng.', 'bad'); g.stats.wolves++; }
      }
    }
    const vill = g.villagers, tg = g.rig.target, viewR = 40 + g.rig.dist * 2.2;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      const camD = Math.hypot(e.x - tg.x, e.z - tg.z);
      const vis = camD < viewR && FOW.explored(e.x, e.z);
      e.a.root.visible = vis;
      if (e.dead) { e.deadT += dt; if (vis) e.a.update(dt, 0); if (e.deadT > 90) this.remove(e); continue; }
      // thú ở xa camera và xa làng: cập nhật thưa (tiết kiệm CPU)
      let edt = dt;
      if (!vis && !e.raider && !e.intruder && !e.pen && Math.hypot(e.x, e.z) > 120) {
        e.acc += dt;
        if (e.acc < 0.5) continue;
        edt = e.acc;
      }
      e.acc = 0;
      let speed = 0;
      if (PREDATORS.includes(e.kind)) speed = this.predatorAI(e, edt, night);
      else if (e.kind === 'snake') speed = this.snakeAI(e, edt);
      else if (e.pen) speed = this.penAI(e, edt);
      else {
        const S = SPEC[e.kind];
        let flee = null;
        if (camD < 200 || Math.hypot(e.x, e.z) < 200) for (const v of vill) { const d = (v.pos.x - e.x) ** 2 + (v.pos.z - e.z) ** 2; if (d < (e.hunted ? 16 : S.fear)) { flee = v; break; } }
        if (flee && !e.flee) { const a = Math.atan2(e.x - flee.pos.x, e.z - flee.pos.z); e.target = { x: e.x + Math.sin(a) * 9, z: e.z + Math.cos(a) * 9 }; e.flee = 2; }
        if (e.flee) e.flee -= edt;
        if (e.flee <= 0) e.flee = 0;
        if (!e.target) {
          e.wait -= edt;
          e.a.anim = e.wait % 4 < 2 ? 'graze' : 'idle';
          if (e.wait <= 0) {
            e.wait = 3 + Math.random() * 6;
            const a = Math.random() * 6.28, r = 4 + Math.random() * 8;
            // không đi lang thang quá xa chỗ ở
            const hx = e.home.x - e.x, hz = e.home.z - e.z, far = Math.hypot(hx, hz) > 60;
            e.target = far ? { x: e.x + hx * 0.2, z: e.z + hz * 0.2 } : { x: e.x + Math.cos(a) * r, z: e.z + Math.sin(a) * r };
          }
        }
        if (e.target) speed = e.flee ? S.run : S.walk;
      }
      if (e.target && speed > 0) this.move(e, speed, edt);
      e.a.root.position.set(e.x, w.h(e.x, e.z), e.z);
      e.a.root.rotation.y = e.heading;
      if (vis) e.a.update(edt, speed);
    }
  }
  move(e, speed, dt) {
    const w = this.world, nav = this.game.nav;
    const dx = e.target.x - e.x, dz = e.target.z - e.z, d = Math.hypot(dx, dz);
    if (d < 0.3) { e.target = null; return; }
    const st = Math.min(d, speed * dt);
    const nx = e.x + (dx / d) * st, nz = e.z + (dz / d) * st;
    const village = Math.hypot(nx, nz) > 24 || e.pen || PREDATORS.includes(e.kind) || e.kind === 'snake';
    if (nav.walkable(nx, nz) && w.h(nx, nz) > 0.2 && village) { e.x = nx; e.z = nz; e.heading = Math.atan2(dx, dz); }
    else e.target = null;
    if (e.a.anim !== 'attack') e.a.anim = speed > 3 ? 'run' : 'walk';
  }

  // Thú dữ: sói, báo, hổ. Ban ngày phần lớn lảng tránh người; ban đêm săn người ở xa lửa trại.
  predatorAI(e, dt, night) {
    const g = this.game, S = SPEC[e.kind], c = g.campfire();
    const fireR = 11 + (c.level || 0) * 2 + (e.kind === 'tiger' ? 2 : 0);
    e.cool = (e.cool || 0) - dt;
    e.a.anim = 'walk';
    const tired = (e.bites || 0) >= S.bites;
    // kẻ đột nhập: trời sáng hoặc đã no thì bỏ đi rồi biến mất
    // hổ, báo đi săn từ lúc chạng vạng; kẻ đột nhập chỉ rút lui khi trời sáng
    const dark = night || g.env.hour > 18 || g.env.hour < 5.5;
    if (e.raider && (!dark || tired)) {
      e.leaving = (e.leaving || 0) + dt;
      // bị vật cản chặn thì chọn hướng khác, vẫn đi ra xa làng
      if (!e.target) { const a = Math.atan2(e.x - c.x, e.z - c.z) + (Math.random() - 0.5) * 2; e.target = { x: e.x + Math.sin(a) * 25, z: e.z + Math.cos(a) * 25 }; }
      if (Math.hypot(e.x - c.x, e.z - c.z) > 90 || e.leaving > 80) { this.remove(e); return 0; }
      return S.run;
    }
    // hổ/báo bị thương bỏ chạy
    if (e.hurtT > 0) { e.hurtT -= dt; return S.run; }
    const hunting = night || e.raider || (e.kind !== 'wolf' && g.env.hour > 17.5);
    if (hunting && !tired) {
      let tv = null, bd = S.sense * S.sense;
      for (const v of g.villagers) {
        if (!v.char.root.visible || Math.hypot(v.pos.x - c.x, v.pos.z - c.z) < fireR) continue;
        const d = (v.pos.x - e.x) ** 2 + (v.pos.z - e.z) ** 2; if (d < bd) { bd = d; tv = v; }
      }
      if (tv) {
        e.target = { x: tv.pos.x, z: tv.pos.z };
        if (bd < 4 && e.cool <= 0) {
          e.cool = 8; e.bites = (e.bites || 0) + 1;
          e.a.anim = 'attack';
          tv.health -= S.dmg; tv.bitten = e.kind;
          g.ui?.toast(`${tv.name} bị ${ANIMAL_NAMES[e.kind]} tấn công!`, 'bad');
          g.audio?.event(e.kind === 'tiger' ? 'tiger' : e.kind === 'leopard' ? 'leopard' : 'bite');
          if (e.kind === 'wolf' && g.res.meat > 0) g.res.meat = Math.max(0, g.res.meat - 3);
          tv.clear(); tv.asleep = false; tv.status = 'Chạy về lửa trại!';
          tv.goto(c.x + (Math.random() - 0.5) * 4, c.z + (Math.random() - 0.5) * 4, { run: true });
        } else if (bd < 9) e.a.anim = 'attack';
        return S.run;
      }
      // săn hươu, thỏ gần đó
      if (!e.raider) {
        e.preyT = (e.preyT || 0) - dt;
        if (e.prey && (!e.prey.alive || Math.hypot(e.prey.x - e.x, e.prey.z - e.z) > 40)) e.prey = null;
        if (!e.prey && e.preyT <= 0) {
          e.preyT = 6;
          for (const p of this.list) if (p.alive && (p.kind === 'deer' || p.kind === 'rabbit' || p.kind === 'boar') && !p.pen && Math.hypot(p.x - e.x, p.z - e.z) < 30) { e.prey = p; break; }
        }
        if (e.prey) {
          e.target = { x: e.prey.x, z: e.prey.z };
          const pr = e.prey;
          if (!pr.flee) { const a = Math.atan2(pr.x - e.x, pr.z - e.z); pr.target = { x: pr.x + Math.sin(a) * 10, z: pr.z + Math.cos(a) * 10 }; pr.flee = 2.5; }
          if (Math.hypot(pr.x - e.x, pr.z - e.z) < 1.6) { this.kill(pr); e.prey = null; e.rest = 40; e.a.anim = 'attack'; }
          return S.run * 0.9;
        }
      }
    }
    // ăn no thì nằm nghỉ
    if (e.rest > 0) { e.rest -= dt; e.a.anim = 'idle'; return 0; }
    // lảng vảng quanh lãnh địa (kẻ đột nhập: quanh làng, ngoài vòng lửa)
    if (e.raider) {
      if (!e.target || Math.hypot(e.target.x - c.x, e.target.z - c.z) < fireR) { const a = Math.random() * 6.28, r = fireR + 6 + Math.random() * 12; e.target = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r }; }
      return S.walk;
    }
    // ban ngày tránh xa con người
    for (const v of g.villagers) if ((v.pos.x - e.x) ** 2 + (v.pos.z - e.z) ** 2 < 220) { const a = Math.atan2(e.x - v.pos.x, e.z - v.pos.z); e.target = { x: e.x + Math.sin(a) * 14, z: e.z + Math.cos(a) * 14 }; return S.run * 0.8; }
    if (!e.target) {
      e.wait -= dt;
      e.a.anim = 'idle';
      if (e.wait <= 0) {
        e.wait = 4 + Math.random() * 8;
        const hx = e.home.x - e.x, hz = e.home.z - e.z;
        if (Math.hypot(hx, hz) > 90) e.target = { x: e.x + hx * 0.3, z: e.z + hz * 0.3 };
        else { const a = Math.random() * 6.28, r = 8 + Math.random() * 16; e.target = { x: e.x + Math.cos(a) * r, z: e.z + Math.sin(a) * r }; }
      }
      return 0;
    }
    return S.walk;
  }
  // Rắn: nằm im, thỉnh thoảng trườn; cắn người đi qua quá gần
  snakeAI(e, dt) {
    const g = this.game;
    e.cool = (e.cool || 0) - dt;
    e.a.anim = 'idle';
    for (const v of g.villagers) {
      if (!v.char.root.visible) continue;
      const d = Math.hypot(v.pos.x - e.x, v.pos.z - e.z);
      if (d < 1.4 && e.cool <= 0) {
        // phần lớn người đi qua kịp nhận ra và tránh; rắn chỉ thỉnh thoảng mới cắn
        if (Math.random() > 0.3) { e.cool = 12; const a = Math.atan2(e.x - v.pos.x, e.z - v.pos.z); e.target = { x: e.x + Math.sin(a) * 5, z: e.z + Math.cos(a) * 5 }; return SPEC.snake.run; }
        e.cool = 90;
        e.a.anim = 'attack';
        v.health -= 22; v.poison = (v.poison || 0) + 30; v.bitten = 'snake';
        g.ui?.toast(`${v.name} bị rắn độc cắn!`, 'bad');
        g.audio?.event('snake');
        // rắn trườn đi chỗ khác sau khi cắn
        // người bị cắn có khi đập chết được con rắn
        if (Math.random() < 0.35) { this.kill(e); g.ui?.toast(`${v.name} đã đập chết con rắn.`); return 0; }
        const a = Math.random() * 6.28; e.target = { x: e.x + Math.cos(a) * 12, z: e.z + Math.sin(a) * 12 };
        return SPEC.snake.run;
      }
      if (d < 3) { e.a.anim = 'attack'; e.heading = Math.atan2(v.pos.x - e.x, v.pos.z - e.z); }
    }
    if (!e.target) {
      e.wait -= dt;
      if (e.wait <= 0) { e.wait = 8 + Math.random() * 20; const a = Math.random() * 6.28; e.target = { x: e.x + Math.cos(a) * 3, z: e.z + Math.sin(a) * 3 }; }
      return 0;
    }
    return SPEC.snake.walk;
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
  wolves() { return this.list.filter((e) => e.kind === 'wolf' && e.alive && e.raider); }
  // thú dữ đang ở gần làng (để thợ săn bảo vệ)
  threats(cx, cz, R) { return this.list.filter((e) => e.alive && (PREDATORS.includes(e.kind) || (e.kind === 'snake' && e.intruder)) && Math.hypot(e.x - cx, e.z - cz) < R); }

  serialize() { return this.list.filter((e) => e.alive && !e.pen && !e.raider && !e.intruder).map((e) => [e.kind, +e.x.toFixed(1), +e.z.toFixed(1)]); }
  load(arr) { for (const [k, x, z] of arr) if (SPEC[k]) this.spawn(k, x, z); }
  clearAll() { for (const e of [...this.list]) this.remove(e); this.pending = []; }
}
