// Dân làng: nhu cầu (đói, khát, mệt), công việc tự động, ngủ đêm, lớn lên, sinh sản, nhận lệnh trực tiếp.
import * as THREE from 'three';
import { Character, randomLook } from './character.js';
import { DAY_LENGTH } from './environment.js';
import { JOBS, FOODS, TOOL_BONUS, randomName } from './data.js';
import { FOW } from './fow.js';
import { ANIMAL_NAMES } from './wildlife.js';
const BITE_DEATH = { wolf: 'chết vì vết thương do sói cắn', tiger: 'bị hổ vồ chết', leopard: 'chết vì bị báo tấn công', snake: 'chết vì nọc rắn độc', dino: 'bị khủng long giết' };

let NEXT_ID = 1;
export function setNextVillagerId(n) { NEXT_ID = Math.max(NEXT_ID, n); }
const ADULT_DAYS = 2;

export class Villager {
  constructor(game, d = {}) {
    this.game = game;
    this.id = d.id || NEXT_ID++;
    setNextVillagerId(this.id + 1);
    this.female = d.female ?? Math.random() < 0.5;
    this.name = d.name || randomName(this.female);
    this.seed = d.seed ?? Math.floor(Math.random() * 1e9);
    this.age = d.age ?? 4 + Math.random() * 3;     // tính theo ngày game
    this.lifespan = d.lifespan ?? 26 + Math.random() * 8;
    this.poison = d.poison || 0;
    this.task = d.task || null;
    this.hunger = d.hunger ?? 80; this.thirst = d.thirst ?? 80; this.energy = d.energy ?? 90; this.health = d.health ?? 100;
    this.job = d.job || 'idle';
    this.workplace = d.workplace ?? null;
    this.home = d.home ?? null;
    this.carry = d.carry || null;
    this.pos = new THREE.Vector3(d.x ?? 0, 0, d.z ?? 0);
    this.heading = d.heading ?? Math.random() * 6.28;
    this.look = randomLook(this.seed, this.female);
    this.char = new Character(this.look, game.era, { kind: this.kindOf() });
    this.char.onHit = (a) => this.game.audio?.work(a, this.pos.x, this.pos.z);
    this.char.root.userData.villager = this;
    game.scene.add(this.char.root);
    this.actions = []; this.cur = null; this.order = null;
    this.status = 'Đang nghỉ';
    this.speed = 2.6;
    this.revealT = Math.random();
    this.thinkCooldown = Math.random() * 0.5;
    this.asleep = false;
    this.updateLook();
    this.place();
  }
  kindOf() { return this.isChild ? (this.female ? 'girl' : 'boy') : this.female ? 'woman' : this.job === 'warrior' ? 'warrior' : 'man'; }
  get isChild() { return this.age < ADULT_DAYS; }
  get years() { return Math.floor(this.age < ADULT_DAYS ? (this.age / ADULT_DAYS) * 15 : 15 + (this.age - ADULT_DAYS) * 2.2); }
  get jobName() { return this.isChild ? 'Trẻ em' : JOBS[this.job]?.name || this.job; }

  updateLook() {
    const g = this.game;
    this.char.setKind(this.kindOf());
    this.char.setEra(g.era);
    this.char.setChildScale(this.isChild ? 0.55 + 0.45 * (this.age / ADULT_DAYS) : 1);
    let tool = this.isChild ? 'none' : (this.cur?.tool || JOBS[this.job]?.tool || 'none');
    const wt = 'w' + (g.gear?.weapon || 0);
    if (tool === 'weapon' || (this.fighting && !this.isChild) || (this.job === 'hunt' && tool === 'spear' && g.gear?.weapon)) tool = wt;
    this.char.setTool(tool);
    this.char.setShield(!this.isChild && (this.job === 'warrior' || this.mission) ? g.gear?.armor || 0 : 0);
    this.char.setCarry(this.carry?.type || null);
  }
  place() {
    const w = this.game.world;
    this.pos.y = Math.max(w.h(this.pos.x, this.pos.z), -0.35);
    this.char.root.position.copy(this.pos);
    this.char.root.rotation.y = this.heading;
  }

  // ---------------- Hàng đợi hành động ----------------
  clear() {
    if (this.cur?.release) this.cur.release();
    for (const a of this.actions) if (a.release) a.release();
    this.actions = []; this.cur = null; this.path = null;
    this.releaseReservation();
  }
  releaseReservation() { if (this.reserved) { this.reserved.res = Math.max(0, (this.reserved.res || 1) - 1); this.reserved = null; } }
  reserve(node) { this.releaseReservation(); node.res = (node.res || 0) + 1; this.reserved = node; }
  goto(x, z, o = {}) { this.actions.push({ t: 'goto', x, z, ...o }); return this; }
  anim(name, time, o = {}) { this.actions.push({ t: 'anim', name, time, ...o }); return this; }
  do(fn) { this.actions.push({ t: 'do', fn }); return this; }

  update(dt) {
    const g = this.game;
    // nhu cầu
    const D = DAY_LENGTH;
    if (!this.asleep) this.energy -= dt * 100 / (D * 1.0);
    this.hunger -= dt * 100 / (D * 1.0);
    this.thirst -= dt * 100 / (D * 0.85);
    this.hunger = Math.max(0, this.hunger); this.thirst = Math.max(0, this.thirst); this.energy = Math.max(0, Math.min(100, this.energy));
    if (this.hunger <= 0 || this.thirst <= 0) this.health -= dt * 100 / (D * 1.2);
    else if (this.hunger > 30 && this.thirst > 30) this.health = Math.min(100, this.health + dt * 100 / D);
    const prevChild = this.isChild;
    this.age += dt / D;
    if (prevChild !== this.isChild) { this.updateLook(); g.onGrownUp(this); }
    else if (this.isChild) this.char.setChildScale(0.55 + 0.45 * (this.age / ADULT_DAYS));
    if (this.poison > 0) { const p = Math.min(this.poison, dt * 0.8); this.poison -= p; this.health -= p; }
    if (this.health <= 0) return g.killVillager(this, this.bitten === 'raid' ? `tử trận khi chống ${this.killer || 'bộ lạc ăn thịt người'}` : this.bitten === 'dino' ? `bị ${this.killer || 'khủng long'} giết` : this.bitten && this.hunger > 0 && this.thirst > 0 ? BITE_DEATH[this.bitten] || BITE_DEATH.wolf : this.hunger <= 0 ? 'chết đói' : 'chết khát');
    if (this.age > this.lifespan) return g.killVillager(this, 'qua đời vì tuổi già');

    // bị giặc trói kéo đi
    if (this.captive) {
      const e = this.captive;
      this.pos.x = e.x - Math.sin(e.heading) * 0.9; this.pos.z = e.z - Math.cos(e.heading) * 0.9; this.heading = e.heading;
      this.place(); this.moving = true; this.char.anim = 'walk';
      this.char.update(dt, 2.6);
      return;
    }
    // mở sương mù quanh người
    this.revealT -= dt;
    if (this.revealT <= 0 && !this.asleep) { this.revealT = 0.5; FOW.reveal(this.pos.x, this.pos.z, this.job === 'scout' ? 16 : 10); }

    // hành động hiện tại
    // đang cưỡi khủng long: ngồi trên lưng, theo con vật
    if (this.mount) {
      const e = this.mount;
      if (!e.alive || e.dead) { this.mount = null; this.mission = null; }
      else {
        this.pos.set(e.x, g.dinos.seatY(e), e.z); this.heading = e.heading;
        this.char.root.position.set(e.x, this.pos.y - 0.5 * this.char.root.scale.y, e.z);
        this.char.root.rotation.y = e.heading;
        this.char.anim = 'sit'; this.moving = false;
        this.char.update(dt, 0);
        return;
      }
    }
    if (this.ctrl) { g.fp.driveVillager(this, dt); this.char.update(dt, this.moving ? this.fpSpeed : 0); return; }
    if (!this.cur) {
      if (this.actions.length) this.start(this.actions.shift());
      else {
        this.thinkCooldown -= dt;
        if (this.thinkCooldown <= 0) { this.thinkCooldown = 0.3 + Math.random() * 0.3; this.think(); }
        this.char.anim = 'idle';
      }
    }
    if (this.cur) this.step(dt);
    this.char.update(dt, this.moving ? this.speed : 0);
  }

  start(a) {
    this.cur = a;
    this.moving = false;
    if (a.t === 'goto') {
      // đuổi theo mục tiêu gần, đường thẳng không vướng: chạy thẳng, khỏi tìm đường
      if (a.chase && this.lineClear(a.x, a.z)) { this.path = [{ x: a.x, z: a.z }]; this.pathI = 0; return; }
      const p = this.game.nav.findPath(this.pos.x, this.pos.z, a.x, a.z);
      if (!p) return this.fail('Không tìm được đường');
      this.path = p; this.pathI = 0;
    } else if (a.t === 'anim') {
      a.left = a.time;
      if (a.face) this.faceTo(a.face.x, a.face.z);
      if (a.tool) this.char.setTool(a.tool);
    }
  }
  lineClear(x, z) {
    const nav = this.game.nav, dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    if (d > 40) return false;
    for (let s = 1; s < d; s += 1) if (!nav.walkable(this.pos.x + (dx / d) * s, this.pos.z + (dz / d) * s)) return false;
    return true;
  }
  fail(msg) {
    this.lastFail = msg;
    this.clear();
    if (this.mission) { this.game.ui?.toast(`${this.name} không tìm được đường tới ${this.mission.name} — quay về`, 'bad'); this.mission = null; }
    if (this.order) { this.order = null; this.game.ui?.toast(`${this.name}: ${msg}`, 'bad'); }
  }
  faceTo(x, z) { this.heading = Math.atan2(x - this.pos.x, z - this.pos.z); this.char.root.rotation.y = this.heading; }

  step(dt) {
    const a = this.cur;
    if (a.t === 'do') {
      this.cur = null;
      const r = a.fn(this);
      if (r === false) this.clear();
      return;
    }
    if (a.t === 'anim') {
      this.char.anim = a.name;
      a.left -= dt;
      const stop = a.tick ? a.tick(dt, this) : false;
      if (a.left <= 0 || stop) this.cur = null;
      return;
    }
    if (a.t === 'goto') {
      const w = this.game.world;
      const p = this.path[this.pathI];
      if (!p) { this.cur = null; this.moving = false; return; }
      // đuổi theo mục tiêu đang chạy: đi một đoạn ngắn rồi tính lại
      if (a.chase) { a.ct = (a.ct || 0) + dt; if (a.ct > a.chase) { this.cur = null; this.moving = false; return; } }
      const dx = p.x - this.pos.x, dz = p.z - this.pos.z, d = Math.hypot(dx, dz);
      const inWater = w.h(this.pos.x, this.pos.z) < 0.1;
      const sp = (a.run ? 4.2 : this.speed) * (inWater ? 0.55 : 1) * (this.isChild ? 0.8 : 1) * (this.carry ? 0.9 : 1);
      const stepLen = sp * dt;
      if (d <= stepLen) {
        this.pos.x = p.x; this.pos.z = p.z; this.pathI++;
        if (this.pathI >= this.path.length) { this.cur = null; this.moving = false; this.char.anim = 'idle'; }
      } else {
        this.pos.x += (dx / d) * stepLen; this.pos.z += (dz / d) * stepLen;
        const want = Math.atan2(dx, dz);
        let diff = want - this.heading; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
        this.heading += diff * Math.min(1, dt * 10);
      }
      this.moving = true;
      this.char.anim = a.run ? 'run' : 'walk';
      if (a.reveal) { this.revealT -= dt; }
      this.place();
    }
  }

  // ---------------- Bộ não: tự quyết định việc tiếp theo ----------------
  think() {
    const g = this.game;
    this.asleep = false;
    this.char.root.visible = true;
    if (this.order) { this.order = null; this.status = 'Hoàn thành lệnh'; }
    const night = g.env.isNight;
    this.fighting = null; this.fleeing = false; this.party = null; this.eggSp = null; this.homeward = false;
    // đi đánh trại địch
    if (this.mission && g.enemies) return g.enemies.planMission(this);
    // làng bị đột kích: dân thường trốn vào nhà
    if (g.enemies?.alarm && (!g.enemies.isFighter(this) || this.health < 30)) return this.planHide();
    if (g.enemies?.alarm && this.militia) { this.status = 'Cầm gậy giữ làng'; const c = g.campfire(); return this.goto(c.x + (Math.random() - 0.5) * 6, c.z + (Math.random() - 0.5) * 6, { run: true }).anim('idle', 2, { tool: 'w0' }); }
    // đang mang đồ → đem về kho trước
    if (this.carry && !this.isChild) return this.planDeposit();
    if (night && this.thirst < 60 && g.res.water >= 1) return this.planDrink();
    if (night && this.hunger < 60 && g.foodTotal() >= 1) return this.planEat();
    if (night && !this.isChild && !(this.job === 'hunt' && g.wolvesActive()) && !(g.enemies?.alarm && g.enemies.isFighter(this)) && !(this.job === 'warrior' && this.planNightWatch())) return this.planSleep();
    if (night && this.isChild) return this.planSleep();
    if (this.thirst < 40) { if (g.res.water >= 1) return this.planDrink(); if (this.planDrinkWild() !== false) return; }
    if (this.hunger < 40) { if (g.foodTotal() >= 1) return this.planEat(); if (this.planForage() !== false) return; }
    if (this.energy < 12) return this.planRest();
    if (this.isChild) return this.planPlay();
    if (this.job === 'scout') return this.planScout();
    if (this.task) return this.planTask();
    if (this.job === 'builder' || this.job === 'idle') { if (this.planBuild()) return; }
    else { const site = g.nearestConstruction(this.pos.x, this.pos.z); if (site && g.simT - (site.lastWork || 0) > 20 && Math.random() < 0.35 && this.planBuild()) return; }
    const plan = {
      wood: () => this.planHarvest('tree'), berry: () => this.planHarvest('bush'), stone: () => this.planHarvest('rock'),
      water: () => this.planWater(), hunt: () => this.planHunt(), farm: () => this.planFarm(), herd: () => this.planHerd(), craft: () => this.planCraft(),
      fish: () => this.planFish(), warrior: () => this.planWarrior(),
    }[this.job];
    if (plan && this.workBuilding()) { if (plan() !== false) return; }
    else if (plan && !this.workBuilding()) { this.job = 'idle'; this.workplace = null; this.updateLook(); }
    // không có việc: giúp xây hoặc la cà quanh lửa trại
    if (this.planBuild()) return;
    this.planIdle();
  }
  workBuilding() { return this.game.buildings.get(this.workplace); }
  toolMult() { const g = this.game; return g.res.tools > 0 ? TOOL_BONUS[g.era] : 1; }

  planDeposit() {
    const s = this.game.nearestStorage(this.pos.x, this.pos.z);
    if (!s) { this.carry = null; this.updateLook(); return; }
    this.status = 'Mang ' + this.game.resName(this.carry.type) + ' về kho';
    this.goto(s.x, s.z).do((v) => { v.game.deposit(v); });
  }
  // trốn vào nhà khi có kẻ địch trong làng
  planHide() {
    const g = this.game;
    let home = g.buildings.get(this.home);
    if (!home || home.state === 'construct') home = g.buildings.list.filter((b) => b.type === 'hut' && b.state !== 'construct').sort((a, b) => Math.hypot(a.x - this.pos.x, a.z - this.pos.z) - Math.hypot(b.x - this.pos.x, b.z - this.pos.z))[0];
    if (this.carry) { this.carry = null; this.updateLook(); }
    if (!home) {
      const c = g.campfire();
      this.status = 'Nấp quanh lửa trại';
      return this.goto(c.x + (Math.random() - 0.5) * 3, c.z + (Math.random() - 0.5) * 3, { run: true }).anim('sit', 4, { tool: 'none' });
    }
    const door = home.door();
    this.status = 'Chạy trốn vào nhà!';
    this.goto(door.x, door.z, { run: true }).do((v) => {
      v.asleep = true; v.char.root.visible = false; v.status = 'Trốn trong nhà';
      v.anim('sleep', 9999, { tick: () => !g.enemies.alarm }).do((vv) => { vv.asleep = false; vv.char.root.visible = true; });
    });
  }
  planEat() {
    const s = this.game.nearestStorage(this.pos.x, this.pos.z);
    if (!s) return;
    this.status = 'Đi ăn';
    this.goto(s.x, s.z).do((v) => {
      const f = v.game.takeFood();
      if (!f) return false;
      v.status = 'Đang ăn';
      v.anim('eat', 3, { tool: 'none', face: v.game.campfire() }).do((vv) => { vv.hunger = Math.min(100, vv.hunger + (f === 'meat' ? 60 : 50)); vv.updateLook(); });
    });
  }
  planDrink() {
    const s = this.game.nearestStorage(this.pos.x, this.pos.z);
    if (!s) return;
    this.status = 'Đi uống nước';
    this.goto(s.x, s.z).do((v) => {
      if (v.game.res.water < 1) return false;
      v.game.res.water = Math.max(0, v.game.res.water - 2);
      v.anim('drink', 2, { tool: 'jug' }).do((vv) => { vv.thirst = Math.min(100, vv.thirst + 55); vv.updateLook(); });
    });
  }
  planSleep() {
    const g = this.game;
    let home = g.buildings.get(this.home);
    if (!home || home.state === 'construct') { g.assignHome(this); home = g.buildings.get(this.home); }
    if (home && home.state !== 'construct') {
      const door = home.door();
      this.status = 'Về nhà ngủ';
      this.goto(door.x, door.z).do((v) => {
        v.asleep = true; v.char.root.visible = false; v.status = 'Đang ngủ trong nhà';
        v.anim('sleep', 9999, { tick: (dt, vv) => { vv.energy = Math.min(100, vv.energy + dt * 100 / (DAY_LENGTH * 0.25)); return !vv.game.env.isNight; } })
          .do((vv) => { vv.asleep = false; vv.char.root.visible = true; });
      });
    } else {
      const c = g.campfire();
      const a = Math.random() * 6.28, r = 4 + Math.random() * 3;
      this.status = 'Ngủ ngoài trời (thiếu nhà)';
      this.goto(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r).do((v) => {
        v.asleep = true;
        v.anim('sleep', 9999, { tool: 'none', tick: (dt, vv) => { vv.energy = Math.min(100, vv.energy + dt * 100 / (DAY_LENGTH * 0.4)); return !vv.game.env.isNight; } })
          .do((vv) => { vv.asleep = false; vv.updateLook(); });
      });
    }
  }
  // kho cạn nước: tự ra sông hồ uống
  planDrinkWild() {
    const sp = this.game.nearestShore(this.pos.x, this.pos.z, 90);
    if (!sp) return false;
    this.status = 'Ra sông uống nước';
    this.goto(sp.x, sp.z).anim('drink', 2.5, { tool: 'none' }).do((v) => { v.thirst = Math.min(100, v.thirst + 55); v.updateLook(); });
  }
  // kho cạn thức ăn: tự đi hái quả ăn
  planForage() {
    const g = this.game, b = g.findNode('bush', this.pos.x, this.pos.z, 'stone', this);
    if (!b || Math.hypot(b.x - this.pos.x, b.z - this.pos.z) > 70) return false;
    this.reserve(b);
    this.status = 'Đói — đi hái quả ăn';
    const a = Math.atan2(this.pos.x - b.x, this.pos.z - b.z);
    this.goto(b.x + Math.sin(a) * 1.1, b.z + Math.cos(a) * 1.1).anim('gather', 3, { face: b, tool: 'none' }).do((v) => {
      v.releaseReservation();
      const n = g.harvestNode('bush', b, 2);
      if (n <= 0) return false;
      v.hunger = Math.min(100, v.hunger + 25 * n); v.updateLook();
    });
  }
  planRest() {
    const c = this.game.campfire(), a = Math.random() * 6.28;
    this.status = 'Nghỉ mệt';
    this.goto(c.x + Math.cos(a) * 3, c.z + Math.sin(a) * 3).anim('sit', 8, { tool: 'none', face: c, tick: (dt, v) => { v.energy = Math.min(100, v.energy + dt * 6); return false; } }).do((v) => v.updateLook());
  }
  planPlay() {
    const g = this.game, home = g.buildings.get(this.home) || g.campfire();
    const a = Math.random() * 6.28, r = 3 + Math.random() * 4;
    this.status = 'Đang chơi đùa';
    this.goto(home.x + Math.cos(a) * r, home.z + Math.sin(a) * r).anim(Math.random() < 0.5 ? 'dance' : 'idle', 2 + Math.random() * 3);
  }
  planIdle() {
    const g = this.game, c = g.campfire();
    const h = g.env.hour;
    const a = Math.random() * 6.28, r = 3.5 + Math.random() * 6;
    this.status = this.job === 'idle' ? 'Rảnh rỗi' : 'Không có việc phù hợp';
    if (h > 17.5 && Math.random() < 0.6) {
      this.status = 'Quây quần bên lửa trại';
      return this.goto(c.x + Math.cos(a) * 3.2, c.z + Math.sin(a) * 3.2).anim(Math.random() < 0.3 ? 'dance' : 'sit', 6, { tool: 'none', face: c }).do((v) => v.updateLook());
    }
    this.goto(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r).anim(Math.random() < 0.3 ? 'talk' : 'idle', 2 + Math.random() * 3);
  }
  planBuild() {
    const g = this.game;
    const site = g.nearestConstruction(this.pos.x, this.pos.z);
    if (!site) return false;
    const p = site.workPoint(this.pos.x, this.pos.z);
    this.status = 'Xây ' + site.name;
    this.goto(p.x, p.z).anim('build', 8, { tool: 'hammer', face: site, tick: (dt) => { site.lastWork = g.simT; return site.addWork(dt * this.toolMult()); } }).do((v) => v.updateLook());
    return true;
  }
  planHarvest(kind, center = null, forceMode = null) {
    const g = this.game, b = center || this.workBuilding();
    let mode = 'stone';
    if (kind === 'rock') mode = forceMode || b.mode || 'stone';
    // quay lại đúng cây / tảng đá đang làm dở cho tới khi hết
    const last = this.lastNode;
    const node = last && last.kind === kind && last.n.alive && last.n.amount >= 1 && (last.n.res || 0) < (kind === 'rock' ? 2 : 1) && (kind !== 'rock' || last.n.type === mode) ? last.n : g.findNode(kind, b.x, b.z, mode, this);
    if (!node) {
      this.status = kind === 'rock' && mode !== 'stone' ? `Chưa tìm thấy mỏ ${g.resName(mode)} (khám phá thêm)` : center ? 'Hết quanh đây — chờ cây mọc lại / ra lệnh chỗ khác' : 'Hết tài nguyên gần trại';
      return false;
    }
    this.reserve(node);
    const ang = Math.atan2(this.pos.x - node.x, this.pos.z - node.z);
    const off = kind === 'rock' ? 0.8 + node.s * 0.8 : kind === 'tree' ? 0.9 : 1.1;
    const tx = node.x + Math.sin(ang) * off, tz = node.z + Math.cos(ang) * off;
    const type = kind === 'tree' ? 'wood' : kind === 'bush' ? 'berry' : node.type;
    const anim = kind === 'tree' ? 'chop' : kind === 'bush' ? 'gather' : 'mine';
    const base = kind === 'tree' ? 13 : kind === 'bush' ? 4 : 11;
    this.lastNode = { kind, n: node };
    this.status = { tree: 'Đi chặt cây', bush: 'Đi hái quả', rock: 'Đi đào ' + g.resName(type).toLowerCase() }[kind];
    this.goto(tx, tz).do((v) => {
      if (!node.alive || node.amount <= 0) { v.releaseReservation(); return false; }
      v.status = { tree: 'Đang chặt cây', bush: 'Đang hái quả', rock: 'Đang đào ' + g.resName(type).toLowerCase() }[kind];
    }).anim(anim, base / this.toolMult(), { face: node, tool: { tree: 'axe', bush: 'basket', rock: 'pick' }[kind] })
      .do((v) => {
        v.releaseReservation();
        const n = g.harvestNode(kind, node, kind === 'rock' ? { stone: 14 + g.era * 3, flint: 9, copper: 8, iron: 8, gold: 5 }[type] || 6 : kind === 'tree' ? 16 + g.era * 3 : 9 + g.era * 2);
        if (kind === 'tree' && !node.alive) { v.status = 'Cây đã đổ!'; v.lastNode = null; }
        if (n <= 0) return false;
        v.carry = { type, amount: n }; v.updateLook();
      });
  }
  planWater() {
    const g = this.game, b = this.workBuilding();
    const sp = g.nearestShore(b.x, b.z);
    if (!sp) { this.status = 'Không có nguồn nước gần chòi'; return false; }
    this.status = 'Đi lấy nước';
    this.goto(sp.x, sp.z).anim('fetch', 2.5 / this.toolMult(), { face: { x: sp.x + (sp.x - b.x), z: sp.z + (sp.z - b.z) }, tool: 'jug' })
      .do((v) => { v.carry = { type: 'water', amount: 9 + g.era * 2 }; v.updateLook(); });
  }
  planHunt() {
    const g = this.game, b = this.workBuilding();
    // thỉnh thoảng săn khủng long ăn cỏ nhỏ (vũ khí tốt thì dám săn con to hơn)
    if (Math.random() < 0.35 && g.dinos) { const d = g.dinos.findPrey(b.x, b.z, 80, 2.5 + g.gear.weapon); if (d) return g.dinos.sendHunter(this, d); }
    const prey = g.wildlife.findPrey(b.x, b.z, 70);
    if (!prey) { this.status = 'Không thấy thú săn (khám phá thêm)'; return false; }
    prey.hunted = this.id;
    this.status = 'Đi săn ' + ANIMAL_NAMES[prey.kind];
    let tries = 0, best = Infinity, stall = 0;
    const approach = (v) => {
      if (!prey.alive || prey.dead) { prey.hunted = 0; return false; }
      const d = Math.hypot(prey.x - v.pos.x, prey.z - v.pos.z);
      // đuổi đến khi lại gần được; chỉ bỏ khi con thú chạy mãi không đuổi kịp
      if (d < best - 1) { best = d; stall = 0; } else stall++;
      if (d > 7 && tries++ < 30 && stall < 6 && d < 120) {
        const ang = Math.atan2(v.pos.x - prey.x, v.pos.z - prey.z);
        v.actions.unshift({ t: 'goto', x: prey.x + Math.sin(ang) * 5, z: prey.z + Math.cos(ang) * 5, run: tries > 1 }, { t: 'do', fn: approach });
        return;
      }
      if (d > 10) { prey.hunted = 0; v.status = 'Con thú chạy mất'; return false; }
      v.status = 'Phóng giáo!';
      v.actions.unshift({ t: 'anim', name: 'hunt', time: 1.1 / Math.min(1.5, v.toolMult()) / g.weaponMult(), face: prey }, {
        t: 'do', fn: (vv) => {
          if (!prey.alive) return false;
          g.wildlife.kill(prey);
          g.addRes('hide', prey.kind === 'rabbit' ? 1 : 2 + Math.floor(g.gear.weapon / 3), null);
          vv.actions.unshift({ t: 'goto', x: prey.x, z: prey.z }, { t: 'anim', name: 'gather', time: 3, face: prey }, {
            t: 'do', fn: (w) => { g.wildlife.remove(prey); w.carry = { type: 'meat', amount: prey.kind === 'deer' ? 9 + g.era * 2 : prey.kind === 'rabbit' ? 3 + g.era : 7 + g.era * 2 }; w.updateLook(); },
          });
        },
      });
    };
    this.do(approach);
  }
  // ngư dân: ra bờ nước gần đàn cá, đâm cá bằng giáo
  planFish() {
    const g = this.game, b = this.workBuilding();
    if (b.state === 'construct') return false;
    const s = g.fauna.findSchool(b.x, b.z, 75);
    if (!s) { this.status = 'Không thấy đàn cá gần chòi (khám phá thêm hoặc xây gần sông hồ)'; return false; }
    this.reserve(s);
    const sp = s.shore;
    this.status = 'Đi đâm cá';
    this.goto(sp.x, sp.z).do((v) => { v.status = 'Đang rình đâm cá'; })
      .anim('hunt', 3.6 / this.toolMult() / g.weaponMult(), { face: s, tool: 'spear' })
      .do((v) => {
        v.releaseReservation();
        const n = g.fauna.catchFish(s, 5 + g.era + Math.floor(g.gear.weapon / 2));
        if (n <= 0) return false;
        v.carry = { type: 'fish', amount: n }; v.updateLook();
      });
  }
  // chiến binh gác đêm: khi có tin địch kéo tới thì cả đội thức trắng; bình thường thay phiên nửa đêm đầu / nửa đêm sau
  planNightWatch() {
    const g = this.game, en = g.enemies;
    if (this.health < 30 || this.energy < 15 || this.mission) return false;
    const danger = en && (en.raid || en.pending);
    const ws = g.villagers.filter((v) => v.job === 'warrior');
    const firstHalf = g.env.hour > 12, idx = ws.indexOf(this);
    if (!danger && (idx % 2 === 0) !== firstHalf) return false;
    const c = g.campfire(), a = idx / Math.max(1, ws.length) * 6.28 + Math.random() * 0.5, r = 4 + Math.random() * g.territory() * 0.35;
    this.status = danger ? 'Thức canh — có tin địch!' : 'Canh gác đêm';
    this.goto(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r).anim('idle', 8 + Math.random() * 6, { face: { x: c.x + Math.cos(a) * 99, z: c.z + Math.sin(a) * 99 }, tool: 'w' + g.gear.weapon })
      .do((v) => { v.energy = Math.max(0, v.energy - 1); });
    return true;
  }
  // chiến binh: tuần tra quanh làng, luyện võ ở doanh trại
  planWarrior() {
    const g = this.game, b = this.workBuilding();
    if (b.state === 'construct') return false;
    if (Math.random() < 0.55) {
      const p = b.workPoint(this.pos.x, this.pos.z);
      this.status = 'Luyện võ ở doanh trại';
      return this.goto(p.x, p.z).anim('strike', 4 + Math.random() * 3, { face: b, tool: 'w' + g.gear.weapon });
    }
    const c = g.campfire(), a = Math.random() * 6.28, r = g.territory() * (0.6 + Math.random() * 0.35);
    this.status = 'Tuần tra quanh làng';
    this.goto(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r).anim('idle', 2 + Math.random() * 3, { face: { x: c.x + Math.cos(a) * 99, z: c.z + Math.sin(a) * 99 } });
  }
  planFarm() {
    const g = this.game, b = this.workBuilding();
    if (b.state === 'construct') return false;
    const px = b.x + (Math.random() - 0.5) * 5, pz = b.z + (Math.random() - 0.5) * 5;
    this.status = b.growth >= 1 ? 'Thu hoạch lúa' : 'Chăm sóc ruộng';
    if (b.growth >= 1) {
      return this.goto(px, pz).anim('gather', 3, { tool: 'hoe' }).do((v) => {
        if (b.growth < 1) return false;
        b.growth = 0; v.carry = { type: 'grain', amount: Math.round((10 + g.era * 3) * (g.bonus.farm || 1)) }; v.updateLook();
      });
    }
    this.goto(px, pz).anim('farm', 6, { tool: 'hoe', tick: (dt) => { b.growth = Math.min(1, b.growth + dt * 0.022 * this.toolMult() * (g.bonus.farm || 1) * (g.env.weather === 'rain' ? 1.5 : 1)); return b.growth >= 1; } });
  }
  planHerd() {
    const g = this.game, b = this.workBuilding();
    if (b.state === 'construct') return false;
    const px = b.x + (Math.random() - 0.5) * 4, pz = b.z + (Math.random() - 0.5) * 4;
    this.status = 'Chăn dê';
    this.goto(px, pz).anim('farm', 6, { tool: 'none', tick: (dt) => { b.growth = Math.min(1, b.growth + dt * 0.02 * this.toolMult()); return false; } })
      .do((v) => { if (b.growth >= 1) { b.growth = 0; v.carry = { type: 'meat', amount: 6 + g.era * 2 }; v.updateLook(); } });
  }
  planCraft() {
    const g = this.game, b = this.workBuilding();
    if (b.state === 'construct') return false;
    const need = g.toolRecipe();
    if (!g.has(need)) { this.status = 'Thiếu nguyên liệu làm công cụ'; return false; }
    if (g.res.tools >= g.cap('tools')) { this.status = 'Kho công cụ đã đầy'; return false; }
    this.status = 'Đang làm công cụ';
    const p = b.workPoint(this.pos.x, this.pos.z);
    this.goto(p.x, p.z).do((v) => { if (!g.pay(need)) return false; }).anim('build', 10, { tool: 'hammer', face: b })
      .do((v) => { g.addRes('tools', 1 + (g.era >= 2 ? 1 : 0), v.pos); });
  }
  planScout() {
    const g = this.game;
    const t = this.scoutTarget;
    if (!t) { this.job = this.prevJob || 'idle'; this.updateLook(); return this.planIdle(); }
    this.status = 'Đi trinh sát';
    this.scoutTarget = null;
    this.goto(t.x, t.z, { run: false }).do((v) => {
      FOW.reveal(v.pos.x, v.pos.z, 18);
      if (t.poi) g.explore.visit(t.poi, v);
      else { g.ui?.toast(`${v.name} đã trinh sát xong một vùng mới`, 'good'); v.job = v.prevJob || 'idle'; v.updateLook(); }
    });
  }

  // lệnh trực tiếp từ người chơi
  commandMove(x, z) {
    this.stopTask(); this.clear(); this.asleep = false; this.char.root.visible = true;
    this.order = 'move'; this.status = 'Đi theo lệnh';
    this.goto(x, z, { run: true }).anim('idle', 4);
  }
  // Ra lệnh thu hoạch: thành việc làm thường xuyên — chặt / đào / hái mãi, hết chỗ này sang chỗ gần nhất,
  // chỉ dừng khi người chơi giao việc khác. Vẫn ăn, uống, ngủ đêm rồi sáng ra làm tiếp.
  commandHarvest(kind, node) {
    this.clear(); this.asleep = false; this.char.root.visible = true;
    this.task = { kind, mode: kind === 'rock' ? node.type : 'stone', x: node.x, z: node.z };
    this.lastNode = { kind, n: node };
    this.planTask();
  }
  stopTask() { if (this.task) { this.task = null; this.lastNode = null; } }
  planTask() {
    const t = this.task;
    // tâm tìm kiếm đi theo chỗ đang làm, để làm lan dần sang các cây bên cạnh
    if (this.lastNode?.n) { t.x = this.lastNode.n.x; t.z = this.lastNode.n.z; }
    if (this.planHarvest(t.kind, { x: t.x, z: t.z }, t.mode) === false &&
        this.planHarvest(t.kind, { x: this.pos.x, z: this.pos.z }, t.mode) === false) this.anim('idle', 6, { tool: 'none' });
  }


  serialize() {
    return { id: this.id, name: this.name, female: this.female, seed: this.seed, age: this.age, lifespan: this.lifespan, hunger: this.hunger, thirst: this.thirst, energy: this.energy, health: this.health,
      job: this.job === 'scout' ? (this.prevJob || 'idle') : this.job, poison: this.poison || 0, task: this.task || null, workplace: this.workplace, home: this.home, carry: this.carry, x: this.pos.x, z: this.pos.z, heading: this.heading };
  }
  dispose() { this.clear(); this.game.scene.remove(this.char.root); }
}

export { FOODS };
