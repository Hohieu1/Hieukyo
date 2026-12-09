// 20 bộ lạc ăn thịt người: trại rải khắp bản đồ, kéo quân đột kích làng vào chạng vạng,
// đánh nhau với chiến binh / thợ săn, cướp kho rồi rút. Người chơi có thể cử chiến binh đi phá trại.
import { Character, randomLook } from './character.js';
import { FOW } from './fow.js';
import { WEAPONS, ARMORS, RES } from './data.js';

const DIRS = ['bắc', 'đông bắc', 'đông', 'đông nam', 'nam', 'tây nam', 'tây', 'tây bắc'];
const OUTFIT = ['#2a1a14', '#3a2218', '#4a2a1a'];
const WEAPON_OF = ['bone', 'bone', 'bone', 'w1', 'w2', 'w3'];

export class Enemies {
  constructor(game) {
    this.game = game;
    this.camps = game.world.pois.filter((p) => p.type === 'enemy').map((p) => ({ poi: p, name: p.name, strength: p.strength, max: 3 + p.strength * 2, warriors: 3 + p.strength * 2, destroyed: false }));
    this.list = [];
    this.pending = null;
    this.raid = null;
    this.alarm = false;
    this.tickT = 0;
    this.clashT = 0;
    this.raidDay = 0;
  }
  campOf(poi) { return this.camps.find((c) => c.poi === poi); }

  // ---------- Tạo chiến binh địch ----------
  spawn(camp, x, z, state) {
    const seed = Math.floor(Math.random() * 1e9), look = randomLook(seed, false);
    look.war = camp.poi.paint === '#1c1a1a' ? '#e8e0cc' : camp.poi.paint;
    look.skin = ['#8a5a3a', '#6e4a30', '#a8714a'][seed % 3];
    look.bulk = 1.05 + (seed % 7) * 0.02; look.height = 1.0 + (seed % 5) * 0.02;
    const ch = new Character(look, 1, { outfit: OUTFIT });
    ch.setTool(WEAPON_OF[camp.strength] || 'bone');
    if (camp.strength >= 4) ch.setShield(2);
    this.game.scene.add(ch.root);
    const s = camp.strength;
    const e = { camp, char: ch, x, z, hp: 24 + s * 9, maxHp: 24 + s * 9, atk: 3.5 + s * 2.7, state, alive: true, cool: 0, path: null, pathI: 0, heading: 0, target: null, home: { x, z }, deadT: 0, retargetT: 0, guard: state === 'guard' };
    this.list.push(e);
    return e;
  }
  remove(e) { if (e.captive) this.freeCaptive(e); e.alive = false; this.game.scene.remove(e.char.root); const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1); }
  clearAll() { for (const e of [...this.list]) this.remove(e); this.raid = null; this.pending = null; this.alarm = false; }
  reset() {
    this.clearAll();
    for (const c of this.camps) { c.warriors = c.max; c.destroyed = false; c.active = false; this.game.world.setCampDestroyed(c.poi, false); }
    this.raidDay = 0;
  }

  // ---------- Đột kích ----------
  scheduleRaids() {
    const g = this.game, env = g.env;
    if (this.raidDay === env.day) return;
    this.raidDay = env.day;
    if (env.day < 6 || g.villagers.length < 6 || this.raid || this.pending) return;
    const alive = this.camps.filter((c) => !c.destroyed && c.warriors >= 2);
    if (!alive.length) return;
    const chance = Math.min(0.42, 0.2 + (env.day - 6) * 0.015);
    if (Math.random() > chance) return;
    const cf = g.campfire();
    // trại gần hay ra tay hơn
    let tot = 0; const w = alive.map((c) => { const v = 1 / Math.max(120, Math.hypot(c.poi.x - cf.x, c.poi.z - cf.z)) ** 1.5; tot += v; return v; });
    let r = Math.random() * tot, camp = alive[0];
    for (let i = 0; i < alive.length; i++) { r -= w[i]; if (r <= 0) { camp = alive[i]; break; } }
    this.pending = { camp, hour: 17.2 + Math.random() * 2 };
  }
  startRaid(camp) {
    const g = this.game, cf = g.campfire(), nav = g.nav;
    // không kéo quân quá đông so với làng nhỏ
    const size = Math.min(camp.warriors, (g.quality.low ? 7 : 10), 2 + Math.floor(camp.strength * 0.8) + Math.floor((g.env.day - 6) / 8), Math.max(2, 1 + Math.floor(g.villagers.length / 3)));
    if (size < 1) return;
    const base = Math.atan2(camp.poi.x - cf.x, camp.poi.z - cf.z);
    let start = null, path = null;
    for (const da of [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3]) {
      const a = base + da, d = g.territory() + 55;
      const p = nav.nearestWalkable(cf.x + Math.sin(a) * d, cf.z + Math.cos(a) * d, 14);
      if (!p) continue;
      const pa = nav.findPath(p.x, p.z, cf.x + Math.sin(a) * 4, cf.z + Math.cos(a) * 4);
      if (pa) { start = p; path = pa; break; }
    }
    if (!start) return;
    camp.warriors -= size;
    const party = [];
    for (let i = 0; i < size; i++) {
      const e = this.spawn(camp, start.x + (Math.random() - 0.5) * 4, start.z + (Math.random() - 0.5) * 4, 'march');
      e.path = path; e.pathI = 0; e.off = { x: (Math.random() - 0.5) * 3, z: (Math.random() - 0.5) * 3 }; e.home = { x: start.x, z: start.z };
      party.push(e);
    }
    this.raid = { camp, size, party, lost: 0, start, looted: false };
    const dinos = g.dinos.raidDinos(camp, start);
    const dir = DIRS[Math.round(((Math.atan2(camp.poi.x - cf.x, -(camp.poi.z - cf.z)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
    g.audio?.event('warhorn');
    const dn = dinos.length ? ` cùng ${dinos.length > 1 && dinos.every((d) => d.sp === dinos[0].sp) ? dinos.length + ' con ' : ''}${[...new Set(dinos.map((d) => g.dinos.label(d).split(' của ')[0]))].join(' và ')} chiến` : '';
    g.ui?.alert(`${camp.name} kéo ${size} chiến binh${dn} tới đột kích từ phía ${dir}! Dân sẽ trốn vào nhà, chiến binh và thợ săn ra nghênh chiến.`);
    FOW.reveal(start.x, start.z, 10);
    // chiến binh kéo ra chặn đường giặc ở rìa làng
    const ga = Math.atan2(start.x - cf.x, start.z - cf.z), gr = g.territory() + 8;
    let i = 0;
    for (const v of g.villagers) {
      if (v.isChild || v.job !== 'warrior' || v.mission || v.ctrl || v.health < 40) continue;
      if (v.party) { v.party.hunters = Math.max(0, (v.party.hunters || 1) - 1); v.party = null; }
      const a = ga + (i++ - 1.5) * 0.12, p = nav.nearestWalkable(cf.x + Math.sin(a) * gr, cf.z + Math.cos(a) * gr, 8) || cf;
      v.clear(); v.asleep = false; v.char.root.visible = true; v.fighting = null; v.updateLook();
      v.status = 'Ra chặn đường giặc';
      v.goto(p.x, p.z, { run: true }).anim('idle', 40, { face: start, tool: 'w' + g.gear.weapon });
    }
    g.stats.raids = (g.stats.raids || 0) + 1;
  }
  endRaid(won) {
    const g = this.game, r = this.raid;
    if (!r) return;
    this.raid = null;
    if (won) {
      g.stats.raidsRepelled = (g.stats.raidsRepelled || 0) + 1;
      g.ui?.toast(`Đã đánh đuổi ${r.camp.name}! (${r.lost}/${r.size} kẻ địch bị hạ)`, 'good');
      if (r.lost) g.addRes('hide', r.lost * 2, null, true);
    }
  }

  // ---------- Mỗi bước mô phỏng ----------
  update(dt) {
    const g = this.game, env = g.env, cf = g.campfire();
    this.scheduleRaids();
    if (this.pending && env.hour > this.pending.hour && env.hour < 22) { const c = this.pending.camp; this.pending = null; if (!c.destroyed) this.startRaid(c); }
    // bình minh: kẻ đột kích còn sống rút về
    if (this.raid && env.hour > 5.5 && env.hour < 7) for (const e of this.raid.party) if (e.alive && e.state !== 'dead') e.state = 'flee';
    // canh trại: bật khi có chiến binh làng đi đánh tới gần, hoặc camera ở gần
    this.campT = (this.campT || 0) - dt;
    if (this.campT <= 0) { this.campT = 1; this.campTick(); }
    const terr = g.territory();
    let alarm = false;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      this.step(e, dt, cf, terr);
      if (this.isThreat(e, cf, terr)) alarm = true;
    }
    if (alarm && !this.alarm) { for (const v of g.villagers) if (!this.isFighter(v) && v.char.root.visible && !v.mission && Math.hypot(v.pos.x - cf.x, v.pos.z - cf.z) < terr + 40) v.clear(); }
    this.alarm = alarm;
    if (!alarm && !this.list.some((e) => this.isThreat(e, cf, terr))) for (const v of g.villagers) if (v.militia) { v.militia = false; v.updateLook(); }
    // mất quá nửa quân thì cả toán núng thế rút chạy
    if (this.raid && !this.raid.broken && this.raid.lost * 2 >= this.raid.size) {
      this.raid.broken = true;
      for (const e of this.raid.party) if (e.alive && e.state !== 'dead') { e.state = 'flee'; e.target = null; }
      g.ui?.toast(`${this.raid.camp.name} núng thế, bỏ chạy!`, 'good');
    }
    if (this.raid && this.raid.party.every((e) => !e.alive || e.state === 'dead' || e.gone)) this.endRaid(this.raid.lost > 0 || !this.raid.looted);
    this.tickT -= dt;
    if (this.tickT <= 0) { this.tickT = 0.4; this.assignDefenders(cf, terr); }
    this.clashT -= dt;
  }
  isFighter(v) { return !v.isChild && (v.job === 'warrior' || v.militia || (v.job === 'hunt' && v.health > 40)); }
  // kẻ đột kích đang đe doạ làng: vào gần lửa trại, hoặc đang đánh người ở rìa làng
  isThreat(e, cf, terr) {
    if (e.captive && e.alive && e.state !== 'dead') return true;   // đang kéo người đi: phải đuổi theo
    if (!e.alive || e.state === 'dead' || e.state === 'flee' || e.guard) return false;
    // giặc của trận đột kích: báo động ngay từ lúc chúng xuất hiện để kịp chặn
    if (this.raid && this.raid.party.includes(e)) return true;
    const d = Math.hypot(e.x - cf.x, e.z - cf.z);
    // giặc đang đánh dân ở đâu trong vùng làm việc của làng cũng tính là đe doạ
    return d < terr + 22 || (e.state === 'fight' && e.target && d < terr + 170);
  }

  step(e, dt, cf, terr) {
    const g = this.game, w = g.world, ch = e.char;
    const camD = Math.hypot(e.x - g.rig.target.x, e.z - g.rig.target.z);
    const vis = camD < 40 + g.rig.dist * 2.2 && FOW.explored(e.x, e.z);
    ch.root.visible = vis;
    if (e.state === 'dead') {
      e.deadT += dt; ch.anim = 'dead';
      if (vis) ch.update(dt, 0);
      if (e.deadT > 45) this.remove(e);
      return;
    }
    e.cool -= dt;
    let speed = 0, tx = null, tz = null;
    const raidStateOK = e.state === 'march' || e.state === 'fight';
    // bị thương nặng thì bỏ chạy
    if (!e.guard && raidStateOK && e.hp < e.maxHp * 0.25) e.state = 'flee';
    if (e.state === 'guard' || e.state === 'fight' || e.state === 'march') {
      // tìm người để đánh
      e.retargetT -= dt;
      const lost = (t) => (t.isDino ? !t.alive || t.dead : !g.villagers.includes(t) || !t.char.root.visible);
      if (e.retargetT <= 0 || (e.target && lost(e.target))) {
        e.retargetT = 0.8;
        const sense = e.guard ? 22 : e.state === 'march' ? 14 : 26;
        let best = null, bd = sense;
        for (const v of g.villagers) {
          if (!v.char.root.visible || v.captive || v.mount) continue;
          const d = Math.hypot(v.pos.x - e.x, v.pos.z - e.z) - (this.isFighter(v) ? 3 : 0);
          if (d < bd) { bd = d; best = v; }
        }
        // khủng long đã thuần lao vào thì đánh nó
        for (const p of g.dinos.list) {
          if (!p.tame || !p.alive || p.dead) continue;
          const d = Math.hypot(p.x - e.x, p.z - e.z) - (p.angryAt === e ? 6 : 0);
          if (d < bd) { bd = d; best = p; }
        }
        if (e.guard && best && Math.hypot(best.pos.x - e.camp.poi.x, best.pos.z - e.camp.poi.z) > 40) best = null;
        e.target = best;
        if (best && e.state === 'march') e.state = 'fight';
      }
    }
    const T = e.target;
    if (T && (e.state === 'fight' || e.state === 'guard')) {
      const d = Math.hypot(T.pos.x - e.x, T.pos.z - e.z) - (T.isDino ? T.r : 0);
      if (d < 1.6) {
        ch.anim = 'strike';
        e.heading = Math.atan2(T.pos.x - e.x, T.pos.z - e.z);
        if (e.cool <= 0) { e.cool = 1.5; this.hitVillager(T, e); }
        e.idleT = 0;
      } else { tx = T.pos.x; tz = T.pos.z; speed = 3.6; }
    } else if (e.state === 'march') {
      const p = e.path[e.pathI];
      if (p) { tx = p.x + e.off.x * 0.5; tz = p.z + e.off.z * 0.5; speed = 2.9; if (Math.hypot(tx - e.x, tz - e.z) < 1.2) e.pathI++; }
      else e.state = 'loot';
    } else if (e.state === 'fight') {
      // không còn ai: tiến vào kho (kẹt quá lâu thì cướp luôn rồi rút)
      e.idleT = (e.idleT || 0) + dt;
      if (Math.hypot(cf.x - e.x, cf.z - e.z) > 8 && e.idleT < 25) { tx = cf.x; tz = cf.z; speed = 3.2; } else { e.state = 'loot'; e.idleT = 0; }
    } else if (e.state === 'loot') {
      this.loot(e);
      e.state = 'flee';
    } else if (e.state === 'flee') {
      const h = e.home;
      // chạy về phía trại mình; ra khỏi xa làng mới coi như thoát
      const cp = e.camp.poi, dc = Math.hypot(cp.x - e.x, cp.z - e.z);
      tx = dc > 4 ? cp.x : h.x; tz = dc > 4 ? cp.z : h.z; speed = e.captive ? 2.6 : 3.3;
      if (dc < 6 || Math.hypot(e.x - cf.x, e.z - cf.z) > terr + 120) {
        if (e.captive) { const v = e.captive; e.captive = null; v.captive = null; if (g.villagers.includes(v)) g.killVillager(v, `bị ${e.camp.name} bắt đi mất`); }
        e.gone = true; e.camp.warriors = Math.min(e.camp.max, e.camp.warriors + 1);
        return this.remove(e);
      }
    } else if (e.state === 'guard') {
      // đứng quanh lửa trại của bộ lạc, ban đêm nhảy múa
      const c = e.camp.poi, hx = e.post.x, hz = e.post.z;
      if (Math.hypot(hx - e.x, hz - e.z) > 1) { tx = hx; tz = hz; speed = 2.4; }
      else { ch.anim = g.env.isNight && e.post.dance ? 'dance' : 'idle'; e.heading = Math.atan2(c.x - e.x, c.z - e.z); }
    }
    if (tx != null && speed > 0) {
      const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
      if (d > 0.05) {
        const st = Math.min(d, speed * dt), nx = e.x + (dx / d) * st, nz = e.z + (dz / d) * st;
        if (g.nav.walkable(nx, nz) || e.state === 'march' || e.state === 'flee') { e.x = nx; e.z = nz; }
        else {
          // vòng qua vật cản
          const a = Math.atan2(dx, dz) + (e.side || (e.side = Math.random() < 0.5 ? 1 : -1)) * 1.2;
          const sx = e.x + Math.sin(a) * st, sz = e.z + Math.cos(a) * st;
          if (g.nav.walkable(sx, sz)) { e.x = sx; e.z = sz; } else e.side = -e.side;
        }
        e.heading = Math.atan2(dx, dz);
        ch.anim = speed > 3.5 ? 'run' : 'walk';
      }
    }
    const y = Math.max(w.h(e.x, e.z), -0.35);
    ch.root.position.set(e.x, y, e.z);
    ch.root.rotation.y = e.heading;
    if (vis) ch.update(dt, speed);
  }

  hitVillager(v, e) {
    const g = this.game;
    const def = ARMORS[g.gear.armor].def * (v.job === 'warrior' ? 1 : 0.5);
    const dmg = e.atk * (0.75 + Math.random() * 0.5) * (1 - def);
    if (v.mount) return this.hitPet(v.mount, e);
    if (v.isDino) return this.hitPet(v, e);
    if (v.captive) return;
    v.health -= dmg; v.bitten = 'raid'; v.killer = e.camp.name;
    this.clash(e.x, e.z);
    // dân thường gục xuống: bị trói mang đi (đuổi theo hạ tên đó thì cứu được)
    if (v.health <= 0 && !e.captive && !e.guard) return this.capture(v, e);
    // dân thường bị đánh: chạy về nhà; người cầm vũ khí: đánh trả
    if (this.isFighter(v)) { if (!v.fighting) this.engage(v, e); }
    else if (!v.fleeing) { v.clear(); v.fleeing = true; v.asleep = false; v.status = 'Chạy trốn!'; const c = g.campfire(); const home = g.buildings.get(v.home); const p = home ? home.door() : { x: c.x, z: c.z }; v.goto(p.x, p.z, { run: true }).do((vv) => { vv.fleeing = false; }); }
  }
  capture(v, e) {
    const g = this.game;
    v.clear(); v.health = 20; v.captive = e; v.fleeing = false; v.asleep = false; v.char.root.visible = true;
    if (v.carry) { v.carry = null; v.updateLook(); }
    v.status = `Bị ${e.camp.name} bắt!`;
    e.captive = v; e.state = 'flee'; e.target = null;
    g.ui?.toast(`${e.camp.name} bắt ${v.name}! Đuổi theo hạ tên giặc đó để cứu người.`, 'bad');
    g.audio?.event('death');
  }
  freeCaptive(e) {
    const v = e.captive, g = this.game;
    if (!v) return;
    e.captive = null; v.captive = null;
    if (!g.villagers.includes(v)) return;
    v.status = 'Được cứu về!'; v.char.root.visible = true;
    g.ui?.toast(`Đã cứu được ${v.name} khỏi tay ${e.camp.name}!`, 'good');
  }
  hitPet(p, e) {
    const g = this.game;
    // giáo đá khó xuyên da con to
    const L = p.size || 4;
    p.hp -= Math.max(0.5, e.atk * 0.25 * Math.min(1, Math.max(0.45, 4 / L)));
    p.angryAt = e;
    this.clash(e.x, e.z);
    if (p.hp <= 0) { g.dinos.kill(p); g.ui?.toast(`${g.dinos.label(p)} đã ngã xuống khi chiến đấu với ${e.camp.name}.`, 'bad'); e.target = null; }
  }
  hitEnemy(e, atk, v) {
    const g = this.game;
    if (!e.alive || e.state === 'dead') return;
    e.hp -= atk * (0.8 + Math.random() * 0.4);
    this.clash(e.x, e.z);
    if (e.state === 'march' || (e.guard && !e.target)) { e.target = v; if (e.state === 'march') e.state = 'fight'; }
    if (e.hp <= 0) {
      e.state = 'dead'; e.deadT = 0; e.hp = 0;
      this.freeCaptive(e);
      g.stats.raidersKilled = (g.stats.raidersKilled || 0) + 1;
      if (this.raid && this.raid.party.includes(e)) this.raid.lost++;
      if (e.guard) {
        e.camp.warriors = Math.max(0, e.camp.warriors - 1);
        if (e.camp.warriors <= 0) this.destroyCamp(e.camp);
      }
      g.audio?.event('enemydie');
    }
  }
  clash(x, z) {
    if (this.clashT > 0) return;
    const t = this.game.rig.target;
    if (Math.hypot(x - t.x, z - t.z) > 70) return;
    this.clashT = 0.18;
    this.game.audio?.work('clash', x, z);
  }
  loot(e) {
    const g = this.game, r = this.raid;
    const took = {};
    for (const k of ['meat', 'fish', 'grain', 'berry', 'hide', 'tools', 'gold', 'gem', 'copper', 'iron']) {
      const n = Math.min(Math.floor(g.res[k] * (RES[k].food ? 0.07 : 0.05)), RES[k].food ? 14 : 5);
      if (n > 0) { g.res[k] -= n; took[k] = n; }
    }
    if (r && !r.looted) {
      r.looted = true;
      const s = Object.entries(took).map(([k, n]) => `${n} ${RES[k].name.toLowerCase()}`).join(', ');
      g.ui?.toast(`${e.camp.name} đã cướp kho${s ? ': ' + s : ''}!`, 'bad');
    }
  }

  // ---------- Dân làng chiến đấu ----------
  assignDefenders(cf, terr) {
    const g = this.game;
    const foes = this.list.filter((e) => this.isThreat(e, cf, terr) || (!e.guard && e.alive && e.state === 'march' && Math.hypot(e.x - cf.x, e.z - cf.z) < terr + 30));
    if (!foes.length) return;
    // thiếu chiến binh: đàn ông đàn bà khoẻ mạnh cầm gậy ra giữ làng
    // người cầm vũ khí ở đủ gần (gần làng, hoặc gần chỗ đang có giặc) mới tính
    const nearFoe = (v) => Math.hypot(v.pos.x - cf.x, v.pos.z - cf.z) < terr + 60 || !v.char.root.visible || foes.some((e) => Math.hypot(e.x - v.pos.x, e.z - v.pos.z) < 110);
    const busy = (v) => v.fighting && v.fighting.alive && (!v.fighting.isDino || v.fighting.foe);
    const ready = g.villagers.filter((v) => this.isFighter(v) && !v.mission && !v.ctrl && v.health >= 30 && nearFoe(v)).length;
    let need = Math.ceil(foes.length * 1.5) - ready;
    if (need > 0) {
      const cands = g.villagers.filter((v) => !v.isChild && !this.isFighter(v) && !v.mission && v.job !== 'scout' && v.health > 55 && Math.hypot(v.pos.x - cf.x, v.pos.z - cf.z) < terr + 45)
        .sort((a, b) => b.health - a.health);
      let n = 0;
      for (const v of cands) { if (need-- <= 0) break; v.militia = true; v.fleeing = false; v.clear(); n++; }
      if (n && this.raid && !this.raid.militia) { this.raid.militia = true; g.ui?.toast(`Không đủ chiến binh — ${n} người khoẻ mạnh cầm gậy ra giữ làng!`, 'bad'); }
    }
    const count = new Map();
    let sent = 0;
    for (const v of g.villagers) if (busy(v)) count.set(v.fighting, (count.get(v.fighting) || 0) + 1);
    for (const v of g.villagers) {
      if (!this.isFighter(v) || busy(v) || v.mission || v.ctrl || v.health < 30) continue;
      if (!nearFoe(v)) continue;
      // ưu tiên kẻ địch đang có ít người đánh nhất, rồi gần nhất
      let best = null, bs = 1e9;
      for (const e of foes) { const s = (count.get(e) || 0) * 30 + Math.hypot(e.x - v.pos.x, e.z - v.pos.z); if (s < bs) { bs = s; best = e; } }
      if (best) {
        // đang đi săn khủng long thì bỏ con mồi, quay về giữ làng
        if (v.party) { v.party.hunters = Math.max(0, (v.party.hunters || 1) - 1); v.party = null; }
        count.set(best, (count.get(best) || 0) + 1); this.engage(v, best); sent++;
      }
    }
    if (sent && this.raid && !this.raid.told) { this.raid.told = true; g.ui?.toast(`${sent} người cầm vũ khí ra nghênh chiến!`, 'good'); }
  }
  weaponTool() { const w = this.game.gear.weapon; return 'w' + w; }
  engage(v, e) {
    const g = this.game;
    v.clear(); v.asleep = false; v.char.root.visible = true;
    v.fighting = e;
    v.status = `Chiến đấu với ${e.camp.name}`;
    v.updateLook();
    const tool = this.weaponTool(), atk = WEAPONS[g.gear.weapon].atk * (v.job === 'warrior' ? 1.5 : 1);
    const step = (vv) => {
      if (!e.alive || e.state === 'dead' || e.state === 'flee' && !e.captive && Math.hypot(e.x - vv.pos.x, e.z - vv.pos.z) > 12 || !g.villagers.includes(vv)) { vv.fighting = null; return false; }
      if (vv.health < 18) { vv.fighting = null; vv.status = 'Bị thương — rút về'; const c = g.campfire(); vv.actions.unshift({ t: 'goto', x: c.x + 2, z: c.z + 2, run: true }); return; }
      const d = Math.hypot(e.x - vv.pos.x, e.z - vv.pos.z);
      if (d > 140) { vv.fighting = null; return false; }
      if (d > 2.3) {
        // giặc đang chạy: nhắm đón đầu một chút
        const run = e.state === 'flee' || e.state === 'march', lead = run ? Math.min(2.5, d * 0.3) : 0;
        const a = Math.atan2(vv.pos.x - e.x, vv.pos.z - e.z), ex = e.x + Math.sin(e.heading) * lead, ez = e.z + Math.cos(e.heading) * lead;
        vv.actions.unshift({ t: 'goto', x: ex + Math.sin(a) * 1.0, z: ez + Math.cos(a) * 1.0, run: true, chase: d < 8 ? 0.4 : 1.0 }, { t: 'do', fn: step });
        return;
      }
      vv.actions.unshift({ t: 'anim', name: 'strike', time: 0.6, face: e, tool }, {
        t: 'do', fn: (w) => { if (Math.hypot(e.x - w.pos.x, e.z - w.pos.z) < 3.2) this.hitEnemy(e, atk, w); },
      }, { t: 'do', fn: step });
    };
    v.do(step);
  }

  // ---------- Tấn công trại địch ----------
  attackCamp(camp) {
    const g = this.game;
    if (camp.destroyed) return g.ui.toast('Trại này đã bị phá huỷ', 'bad');
    const h = g.env.hour;
    if (h >= 17.5 || h < 5) return g.ui.toast('Trời sắp tối — rừng đêm đầy thú săn, chiến binh không chịu xuất quân. Sáng mai (sau 5 giờ) hãy ra lệnh.', 'bad');
    const army = g.villagers.filter((v) => !v.isChild && v.job === 'warrior' && v.health > 55);
    if (!army.length) return g.ui.toast('Chưa có chiến binh khoẻ mạnh — xây Doanh trại và giao người làm chiến binh', 'bad');
    // khủng long đã thuần, đủ lớn: chiến binh cưỡi đi đánh (con to nhất cho người khoẻ nhất)
    const mounts = g.dinos.mounts();
    army.sort((a, b) => b.health - a.health);
    let rode = 0;
    army.forEach((v, i) => {
      v.stopTask(); v.clear(); v.asleep = false; v.char.root.visible = true; v.fighting = null;
      v.mission = camp; v.status = 'Hành quân tới ' + camp.name;
      v.updateLook();
      if (mounts[i]) { g.dinos.mount(v, mounts[i], camp); rode++; }
    });
    g.ui.toast(`${army.length} chiến binh lên đường tấn công ${camp.name}!${rode ? ` ${rode} người cưỡi khủng long đi trước.` : g.dinos.list.some((e) => e.tame) ? '' : ' (Có khủng long đã thuần thì chiến binh sẽ cưỡi đi đánh.)'}`, 'good');
    g.audio?.event('warhorn');
  }
  // gọi từ Villager.think khi đang có nhiệm vụ
  planMission(v) {
    const g = this.game, camp = v.mission, c = camp.poi;
    if (camp.destroyed || v.health < 30 || v.hunger < 12 || v.thirst < 12) {
      if (!camp.destroyed) g.ui?.toast(`${v.name} ${v.health < 30 ? 'bị thương' : 'đói khát'} — rút quân về làng`, 'bad');
      v.mission = null; v.status = camp.destroyed ? 'Khải hoàn về làng' : 'Rút quân về làng';
      const cf = g.campfire(); v.goto(cf.x + (Math.random() - 0.5) * 6, cf.z + (Math.random() - 0.5) * 6);
      return;
    }
    const d = Math.hypot(c.x - v.pos.x, c.z - v.pos.z);
    if (d > 16) {
      const a = Math.atan2(v.pos.x - c.x, v.pos.z - c.z) + (Math.random() - 0.5) * 0.6;
      v.status = 'Hành quân tới ' + camp.name;
      v.goto(c.x + Math.sin(a) * 12, c.z + Math.cos(a) * 12, { run: d < 60 });
      return;
    }
    const foe = this.list.filter((e) => e.camp === camp && e.alive && e.state !== 'dead').sort((a, b) => Math.hypot(a.x - v.pos.x, a.z - v.pos.z) - Math.hypot(b.x - v.pos.x, b.z - v.pos.z))[0];
    if (foe) return this.engage(v, foe);
    // trại không còn ai canh mà vẫn còn quân: bọn chúng ra nghênh chiến
    if (camp.warriors > 0) { this.activateCamp(camp, true); v.anim('idle', 1); return; }
    this.destroyCamp(camp);
  }
  activateCamp(camp, all) {
    const c = camp.poi;
    const have = this.list.filter((e) => e.camp === camp && e.guard && e.state !== 'dead').length;
    const want = Math.min(camp.warriors, all ? 10 : 3);
    for (let i = have; i < want; i++) {
      const a = (i / Math.max(1, want)) * 6.28 + Math.random() * 0.3, r = 2.4 + Math.random() * 3;
      const e = this.spawn(camp, c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 'guard');
      e.post = { x: e.x, z: e.z, dance: i % 2 === 0 };
    }
    camp.active = true;
    this.game.dinos.campDinos(camp, true);
  }
  // trời tối mà quân chưa tới trại: cả đoàn quay về làng (đã sát trại thì đánh nốt)
  recallTick() {
    const g = this.game, h = g.env.hour;
    if (!(h >= 19 || h < 5)) return;
    const done = new Set();
    for (const v of g.villagers) {
      const camp = v.mission || (v.mount && !v.mount.retreat ? v.mount.mission : null);
      if (!camp || done.has(camp)) continue;
      const near = (x, z) => Math.hypot(x - camp.poi.x, z - camp.poi.z) < 60;
      const units = g.villagers.filter((u) => u.mission === camp || (u.mount?.mission === camp && !u.mount.retreat));
      if (units.some((u) => near(u.pos.x, u.pos.z))) continue;
      done.add(camp);
      for (const u of units) {
        if (u.mount) { u.mount.retreat = true; u.mission = null; u.status = `Trời tối — cưỡi ${g.dinos.label(u.mount)} về làng`; continue; }
        u.mission = null; u.clear(); u.fighting = null;
        u.status = 'Trời tối — rút quân về làng';
        const cf = g.campfire(); u.goto(cf.x + (Math.random() - 0.5) * 6, cf.z + (Math.random() - 0.5) * 6, { run: true });
      }
      g.ui.toast(`Trời tối, đoàn quân đánh ${camp.name} chưa tới nơi nên quay về làng. Sáng mai hãy ra lệnh lại.`, 'bad');
    }
  }
  campTick() {
    this.recallTick();
    const g = this.game, t = g.rig.target;
    for (const camp of this.camps) {
      if (camp.destroyed) continue;
      const c = camp.poi;
      const attackers = g.villagers.some((v) => v.mission === camp && Math.hypot(v.pos.x - c.x, v.pos.z - c.z) < 50);
      const near = c.discovered && Math.hypot(c.x - t.x, c.z - t.z) < 110;
      if (attackers) this.activateCamp(camp, true);
      else if (near) this.activateCamp(camp, false);
      else if (camp.active) {
        // camera đi xa, không có trận đánh: cất lính gác đi (giữ nguyên quân số)
        for (const e of [...this.list]) if (e.camp === camp && e.guard && e.state !== 'dead') this.remove(e);
        this.game.dinos.campDinos(camp, false);
        camp.active = false;
      }
    }
  }
  destroyCamp(camp) {
    const g = this.game;
    if (camp.destroyed) return;
    camp.destroyed = true; camp.warriors = 0;
    g.dinos.adoptCamp(camp);
    g.world.setCampDestroyed(camp.poi, true);
    camp.poi.visited = true;
    g.stats.campsDestroyed = (g.stats.campsDestroyed || 0) + 1;
    const s = camp.strength;
    const loot = { gold: 6 + s * 5, gem: 1 + s, copper: 6 * s, meat: 20 + 8 * s, hide: 10 + 5 * s, flint: 12 };
    if (s >= 3) loot.iron = 8 * s;
    for (const [k, n] of Object.entries(loot)) g.addRes(k, n, null, true);
    // giải cứu người bị bắt
    const freed = s >= 2 ? Math.floor(s / 2) + 1 : 1;
    for (let i = 0; i < freed; i++) g.spawnVillager({ x: camp.poi.x + i, z: camp.poi.z + 2, female: i % 2 === 1, age: 3 + Math.random() * 3 });
    for (const v of g.villagers) if (v.mission === camp) { v.mission = null; v.fighting = null; v.clear(); }
    g.audio?.event('era');
    const got = Object.entries(loot).map(([k, n]) => `${RES[k].icon}<b>+${n}</b> ${RES[k].name}`).join(' · ');
    g.ui.modal('Chiến thắng!', `<p>Các chiến binh đã phá tan trại của <b>${camp.name}</b>. Bọn chúng sẽ không bao giờ đột kích nữa.</p><p>Giải cứu được <b>${freed}</b> người bị bắt — họ xin gia nhập bộ lạc của bạn.</p><div class="cost">${got}</div>`, [{ label: 'Khải hoàn!', cls: 'ok' }]);
  }

  // ---------- Lưu ----------
  serialize() { return { c: this.camps.map((c) => [c.warriors, c.destroyed ? 1 : 0, c.dinoCount ?? null, c.dinoSp || null]), d: this.raidDay }; }
  load(s) {
    this.clearAll();
    (s?.c || []).forEach(([w, d, dc, ds], i) => { const c = this.camps[i]; if (!c) return; c.warriors = w; c.destroyed = !!d; c.dinoCount = dc ?? undefined; c.dinoSp = ds || undefined; this.game.world.setCampDestroyed(c.poi, c.destroyed); });
    this.raidDay = s?.d || 0;
  }
  // mỗi ngày mới: trại hồi quân
  newDay() { for (const c of this.camps) if (!c.destroyed && c.warriors < c.max) c.warriors++; }
}
