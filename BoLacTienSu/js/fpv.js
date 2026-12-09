// Góc nhìn thứ nhất: nhìn qua mắt một người dân, hoặc cưỡi khủng long đã thuần.
// Có hai chế độ: "xem" (nhân vật tự làm việc, ta chỉ nhìn) và "tự điều khiển"
// (cần gạt / WASD để đi, nút Đánh / phím Space để đánh, Chạy / Shift để chạy).
import * as THREE from 'three';
import { DINOS } from './dinodata.js';
import { WEAPONS } from './data.js';

const GAME_SCALE = 1;
const ang = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export class FirstPerson {
  constructor(game) {
    this.g = game;
    this.obj = null;
    this.ctrl = false;
    this.yaw = 0; this.pitch = -0.06; this.look = 0; this.lookT = 0;
    this.joy = { x: 0, y: 0, id: null };
    this.runOn = false; this.hitReq = false; this.atkT = 0;
    this.eye = new THREE.Vector3();
    this.hud = null;
  }
  get on() { return !!this.obj; }
  isDino(o = this.obj) { return !!o?.isDino; }

  enter(o) {
    const g = this.g;
    if (!o || (o.isDino && !o.tame)) return;
    if (this.obj) this.exit(true);
    this.obj = o;
    this.ctrl = false;
    this.yaw = o.heading || 0; this.look = 0; this.pitch = -0.06;
    this.saved = { dist: g.rig.goalDist, near: g.camera.near, fov: g.camera.fov };
    g.camera.near = 0.12; g.camera.fov = 62; g.camera.updateProjectionMatrix();
    g.rig.fp = this;
    if (!o.isDino) o.char.body.visible = false;
    g.selected = null;
    g.ui.closeSheet();
    this.makeHud();
    document.body.classList.add('fpv');
    g.ui.toast(o.isDino ? `Đang cưỡi ${g.dinos.label(o)}. Bấm "Tự điều khiển" để cầm cương.` : `Đang nhìn qua mắt ${o.name}. Bấm "Tự điều khiển" để tự đi lại, đánh nhau.`);
  }
  exit(quiet) {
    const g = this.g, o = this.obj;
    if (!o) return;
    this.setCtrl(false, true);
    if (!o.isDino && o.char) o.char.body.visible = true;
    this.obj = null;
    g.rig.fp = null;
    g.camera.near = this.saved.near; g.camera.fov = this.saved.fov; g.camera.updateProjectionMatrix();
    const p = o.pos || o;
    g.rig.focus(p.x, p.z, 24); g.rig.target.x = p.x; g.rig.target.z = p.z; g.rig.dist = 24;
    g.rig.goalYaw = g.rig.yaw = this.yaw + Math.PI;
    this.hud?.remove(); this.hud = null;
    document.body.classList.remove('fpv');
    if (!quiet) g.ui.toast('Đã trở về góc nhìn từ trên cao');
  }
  setCtrl(on, quiet) {
    const o = this.obj, g = this.g;
    if (!o) return;
    this.ctrl = on;
    o.ctrl = on;
    if (on) {
      this.yaw = this.yaw + this.look; this.look = 0;
      if (o.isDino) { o.target = null; o.air = false; o.alt = 0; o.angryAt = null; }
      else { o.clear(); o.asleep = false; o.char.root.visible = true; o.fighting = null; o.party = null; o.status = 'Do bạn điều khiển'; o.char.setTool('w' + g.gear.weapon); }
    } else if (!o.isDino && !quiet) { o.status = 'Rảnh rỗi'; o.updateLook(); }
    if (!on && !o.isDino) o.updateLook?.();
    this.refreshHud();
  }

  // ---------- Giao diện ----------
  makeHud() {
    const h = document.createElement('div');
    h.id = 'fpHud';
    h.innerHTML = `<div class="fpTop"><b id="fpName"></b><span class="grow"></span>
        <button class="btn" id="fpCtrl"></button><button class="btn bad" id="fpExit">Thoát ✕</button></div>
      <div class="fpCross"></div>
      <div class="fpJoy" id="fpJoy"><i id="fpKnob"></i></div>
      <div class="fpBtns"><button class="btn" id="fpRoar">Gầm</button><button class="btn" id="fpRun">Chạy</button><button class="btn bad big" id="fpHit">Đánh</button></div>
      <div class="fpHelp" id="fpHelp"></div>`;
    document.getElementById('hud').appendChild(h);
    this.hud = h;
    const $ = (id) => h.querySelector('#' + id);
    $('fpExit').onclick = () => this.exit();
    $('fpCtrl').onclick = () => this.setCtrl(!this.ctrl);
    $('fpRoar').onclick = () => this.roar();
    $('fpRun').onclick = () => { this.runOn = !this.runOn; this.refreshHud(); };
    $('fpHit').onpointerdown = (e) => { e.stopPropagation(); this.hitReq = true; };
    const joy = $('fpJoy'), knob = $('fpKnob');
    const setJoy = (e) => {
      const r = joy.getBoundingClientRect(), R = r.width / 2;
      let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
      const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
      this.joy.x = x; this.joy.y = y;
      knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
    };
    joy.onpointerdown = (e) => { e.stopPropagation(); joy.setPointerCapture(e.pointerId); this.joy.id = e.pointerId; setJoy(e); };
    joy.onpointermove = (e) => { if (this.joy.id === e.pointerId) setJoy(e); };
    joy.onpointerup = joy.onpointercancel = (e) => { if (this.joy.id !== e.pointerId) return; this.joy = { x: 0, y: 0, id: null }; knob.style.transform = ''; };
    this.refreshHud();
  }
  refreshHud() {
    const h = this.hud, o = this.obj;
    if (!h || !o) return;
    const $ = (id) => h.querySelector('#' + id);
    $('fpName').textContent = o.isDino ? `Cưỡi ${this.g.dinos.label(o)}` : o.name;
    $('fpCtrl').textContent = this.ctrl ? 'Để tự làm' : 'Tự điều khiển';
    $('fpCtrl').classList.toggle('ok', !this.ctrl);
    $('fpRun').classList.toggle('ok', this.runOn);
    $('fpRoar').style.display = o.isDino ? '' : 'none';
    h.classList.toggle('ctrl', this.ctrl);
    $('fpHelp').textContent = this.ctrl
      ? (this.g.mobile ? 'Cần gạt trái: đi · Kéo màn hình: nhìn quanh' : `WASD: đi · Shift: chạy · Space: đánh${o.isDino ? ' · R: gầm' : ''} · Kéo chuột: nhìn quanh`)
      : 'Kéo màn hình để nhìn quanh';
  }

  // cưỡi khủng long: gầm vang, con ăn cỏ nhỏ hơn quanh đó hoảng chạy
  roar() {
    const e = this.obj, g = this.g;
    if (!e?.isDino || (this.roarCd && g.simT - this.roarCd < 2.5)) return;
    this.roarCd = g.simT;
    g.dinos.call(e, 'angry', 1);
    e.roarT = 1.6;
    const L = e.size * (0.3 + 0.7 * Math.min(1, e.age));
    for (const x of g.dinos.list) {
      if (x === e || x.tame || !x.alive || x.foe || Math.hypot(x.x - e.x, x.z - e.z) > 20 + L * 2) continue;
      if (x.size < L * 0.9 && !x.raider) { const a = Math.atan2(x.x - e.x, x.z - e.z); x.target = { x: x.x + Math.sin(a) * 25, z: x.z + Math.cos(a) * 25 }; x.flee = 4; x.angry = null; }
    }
  }
  // ---------- Nhìn ----------
  drag(dx, dy) {
    if (this.ctrl) this.yaw -= dx * 0.005; else { this.look -= dx * 0.005; this.lookT = 3; }
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.004, -1.2, 0.9);
  }
  input() {
    const k = this.g.rig.keys;
    let x = this.joy.x, f = -this.joy.y;
    if (k.has('w') || k.has('arrowup')) f += 1;
    if (k.has('s') || k.has('arrowdown')) f -= 1;
    if (k.has('a') || k.has('arrowleft')) x -= 1;
    if (k.has('d') || k.has('arrowright')) x += 1;
    if (k.has(' ')) this.hitReq = true;
    if (k.has('r') && this.obj?.isDino) { k.delete('r'); this.roar(); }
    const m = Math.hypot(x, f);
    if (m > 1) { x /= m; f /= m; }
    return { x, f, m: Math.min(1, m), run: this.runOn || k.has('shift') || Math.hypot(this.joy.x, this.joy.y) > 0.92 };
  }
  // hướng đi trên mặt đất theo hướng nhìn: tiến = (sin yaw, cos yaw), phải = (-cos yaw, sin yaw)
  moveDir(inp) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return { x: s * inp.f - c * inp.x, z: c * inp.f + s * inp.x };
  }

  // ---------- Điều khiển người dân (gọi từ Villager.update) ----------
  driveVillager(v, dt) {
    const g = this.g, nav = g.nav, w = g.world;
    const inp = this.input();
    v.moving = false;
    if (this.atkT > 0) { this.atkT -= dt; v.char.anim = 'strike'; this.hitReq = false; return; }
    if (this.hitReq) { this.hitReq = false; this.atkT = 0.7; v.char.anim = 'strike'; this.villagerStrike(v); return; }
    if (inp.m < 0.08) { v.char.anim = 'idle'; return; }
    const d = this.moveDir(inp), m = Math.hypot(d.x, d.z) || 1;
    const inWater = w.h(v.pos.x, v.pos.z) < 0.1;
    const sp = (inp.run ? 4.6 : 2.2) * inp.m * (inWater ? 0.55 : 1) * (v.isChild ? 0.8 : 1);
    const st = sp * dt, nx = v.pos.x + (d.x / m) * st, nz = v.pos.z + (d.z / m) * st;
    if (nav.walkable(nx, nz)) { v.pos.x = nx; v.pos.z = nz; }
    else if (nav.walkable(nx, v.pos.z)) v.pos.x = nx;
    else if (nav.walkable(v.pos.x, nz)) v.pos.z = nz;
    v.heading += ang(Math.atan2(d.x, d.z) - v.heading) * Math.min(1, dt * 12);
    v.moving = true; v.fpSpeed = sp;
    v.char.anim = inp.run ? 'run' : 'walk';
    v.place();
  }
  // đòn đánh: trúng kẻ địch / khủng long / thú dữ ở phía trước
  villagerStrike(v) {
    const g = this.g, atk = WEAPONS[g.gear.weapon].atk;
    v.heading = this.yaw; v.char.root.rotation.y = this.yaw;
    const t = this.frontTarget(v.pos.x, v.pos.z, 2.8);
    if (!t) return;
    g.floatText({ x: t.o.x, z: t.o.z }, 'Trúng!', '#ffb070');
    if (t.kind === 'enemy') g.enemies.hitEnemy(t.o, atk, v);
    else if (t.kind === 'dino') {
      const e = t.o;
      e.hp -= 1 + Math.floor(atk / 12);
      if (e.hp > 0) g.dinos.hurtSound(e);
      e.angry = v; e.angryT = 12;
      if (e.hp <= 0) g.dinos.kill(e, 'village');
    } else if (t.kind === 'beast') {
      t.o.hp -= 1;
      if (t.o.hp <= 0) { g.wildlife.kill(t.o); g.addRes('meat', 6, v); g.ui.toast('Hạ được một con thú dữ! +6 thịt', 'good'); } else t.o.hurtT = 6;
    }
  }
  frontTarget(x, z, R, extra = 0) {
    const g = this.g, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let best = null, bs = 1e9;
    const consider = (o, ox, oz, r, kind) => {
      const dx = ox - x, dz = oz - z, d = Math.hypot(dx, dz) - r;
      if (d > R) return;
      const dot = (dx * fx + dz * fz) / Math.max(0.01, Math.hypot(dx, dz));
      if (dot < 0.2 && d > 0.6) return;
      const s = d - dot;
      if (s < bs) { bs = s; best = { o, kind }; }
    };
    for (const e of g.enemies.list) if (e.alive && e.state !== 'dead') consider(e, e.x, e.z, 0.3, 'enemy');
    for (const e of g.dinos.list) if (e.alive && !e.tame && e !== this.obj) consider(e, e.x, e.z, e.r + extra, 'dino');
    for (const b of g.wildlife.threats(x, z, R + 3)) if (b.hp > 0) consider(b, b.x, b.z, 0.4, 'beast');
    return best;
  }

  // ---------- Cưỡi khủng long (gọi từ Dinos.update) ----------
  driveDino(e, dt, S) {
    const g = this.g;
    const inp = this.input();
    if (e.attackT > 0) { e.attackT -= dt; e.anim = 'attack'; this.hitReq = false; return 0; }
    if (this.hitReq) {
      this.hitReq = false;
      e.anim = 'attack'; e.attackT = Math.max(0.45, S.cd * 0.85);
      const myL = S.L * (0.3 + 0.7 * e.age);
      const t = this.frontTarget(e.x, e.z, S.reach * (0.3 + 0.7 * e.age) + 1.2, 0.5);
      if (t) g.floatText({ x: t.o.x, z: t.o.z }, 'Trúng!', '#ffb070');
      if (t?.kind === 'enemy') g.enemies.hitEnemy(t.o, myL * 4, null);
      else if (t) { e.cool = 0; g.dinos.petFight(e, t.o, 0.001, myL); e.attackT = Math.max(0.45, S.cd * 0.85); }
      e.target = null;
      return 0;
    }
    if (inp.m < 0.08) { e.target = null; e.anim = 'idle'; return 0; }
    const d = this.moveDir(inp), m = Math.hypot(d.x, d.z) || 1;
    e.target = { x: e.x + (d.x / m) * 6, z: e.z + (d.z / m) * 6 };
    e.anim = inp.run ? 'run' : 'walk';
    return (inp.run ? S.run : S.walk) * Math.max(0.35, inp.m);
  }

  // ---------- Camera (gọi từ CameraRig.update) ----------
  updateCamera(rig, dt) {
    const o = this.obj, g = this.g;
    if (!o || (o.isDino ? !o.alive || !g.dinos.list.includes(o) : !g.villagers.includes(o))) { this.exit(true); return; }
    if (!this.ctrl) {
      // đi theo hướng nhân vật, nhìn lệch một lúc rồi tự quay về
      this.yaw += ang(o.heading - this.yaw) * Math.min(1, dt * 4);
      this.lookT -= dt;
      if (this.lookT <= 0) this.look *= Math.pow(0.2, dt);
    }
    if (!o.isDino) o.char.body.visible = false;
    const p = o.pos, h = this.yaw + this.look;
    let up;
    if (o.isDino) {
      const d = DINOS[o.sp], grow = 0.3 + 0.7 * Math.min(1, o.age);
      up = d.hip * d.scale * GAME_SCALE * grow * 1.35 + 0.6;
    } else up = o.isChild ? 1.0 : (o.asleep ? 0.5 : 1.58);
    const fwd = o.isDino ? 0.2 : 0.18;
    this.eye.set(p.x + Math.sin(h) * fwd, p.y + up, p.z + Math.cos(h) * fwd);
    const ground = g.world.h(this.eye.x, this.eye.z) + 0.3;
    if (this.eye.y < ground) this.eye.y = ground;
    const c = rig.camera;
    c.position.lerp(this.eye, rig._fpInit ? Math.min(1, dt * 18) : 1);
    rig._fpInit = true;
    const cp = Math.cos(this.pitch);
    c.lookAt(c.position.x + Math.sin(h) * cp, c.position.y + Math.sin(this.pitch), c.position.z + Math.cos(h) * cp);
    // giữ điểm nhìn của rig ở nhân vật để sương mù / chi tiết / âm thanh theo đúng chỗ
    rig.target.set(p.x, p.y, p.z); rig.goal.set(p.x, p.y, p.z);
    rig.dist = 30;
  }
}
