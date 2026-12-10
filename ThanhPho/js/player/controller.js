// Điều khiển nhân vật: đi / chạy / chạy nhanh theo hướng camera, nhảy, rơi (mất máu khi rơi cao), leo mép tường thấp,
// đấm, đá, ngồi. Va chạm với tường nhà thật, bờ nước, thân cây; đứng được trên mái nhà.
import * as THREE from 'three';
import { PLAYER as P, STATS, GRAVITY } from '../config.js';

// chiều cao mặt ghế ứng với clip 'sit' của nhân vật chính (gốc nhân vật ở mặt đất)
const SIT_H = 0.45;
const TAU = Math.PI * 2;
const wrap = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;

export class Controller {
  constructor(hero, collision, stats, bus) {
    this.hero = hero;
    this.col = collision;
    this.stats = stats;
    this.bus = bus;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;                 // hướng mặt nhân vật (0 = nhìn về +z)
    this.grounded = true;
    this.groundY = 0;
    this.airTime = 0;
    this.peakY = 0;
    this.state = 'move';          // move | attack | climb | sit | dead
    this.stateT = 0;
    this.attack = null;
    this.climb = null;
    this.speed = 0;
    this.sprinting = false;
    this.deadT = 0;
    this.lastWall = null;
  }

  place(x, y, z, yaw = this.yaw) {
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.yaw = yaw;
    this.grounded = true; this.airTime = 0; this.peakY = y; this.state = 'move';
    this.hero.object.position.copy(this.pos); this.hero.object.rotation.y = yaw;
  }

  // camYaw: góc camera (camera ở phía sau theo hướng (sin,cos)·d) → hướng "tiến" là (−sin, −cos)
  update(dt, input, camYaw) {
    const H = this.hero, S = this.stats;
    this.stateT += dt;
    if (this.state === 'dead') {
      this.deadT += dt;
      H.play('dead');
      this.gravity(dt);
      if (this.deadT > 4) this.bus.emit('respawn');
      return;
    }
    if (!S.alive) { this.state = 'dead'; this.deadT = 0; H.play('dead', { fade: 0.15 }); return; }

    // hướng đi trên mặt đất theo camera
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    const mx = input.move.x, my = input.move.y;
    let dx = fx * my + rx * mx, dz = fz * my + rz * mx;
    const mag = Math.min(1, Math.hypot(dx, dz));
    if (mag > 1e-3) { const l = Math.hypot(dx, dz); dx /= l; dz /= l; }

    if (this.state === 'climb') { this.updateClimb(dt); return; }

    // ngồi ghế quán (ăn / uống): giữ đúng chỗ ghế; đẩy cần / nhảy để đứng dậy
    if (this.state === 'seat') {
      const st = this.seat;
      H.play('sit', { fade: 0.4 });
      this.pos.set(st.x, st.y, st.z); this.yaw = st.yaw; this.vel.set(0, 0, 0); this.speed = 0;
      if (this.stateT > 0.6 && (mag > 0.3 || input.consume('jump'))) {
        this.state = 'move';
        // bước ra khỏi ghế về phía sau lưng cho khỏi kẹt bàn
        this.pos.set(st.x - Math.sin(st.yaw) * 0.45, st.gy, st.z - Math.cos(st.yaw) * 0.45);
      }
      this.apply();
      return;
    }

    if (this.state === 'sit') {
      H.play('sit', { fade: 0.4 });
      if (mag > 0.3 || input.consume('interact') || input.consume('jump')) this.state = 'move';
      this.gravity(dt);
      return;
    }

    // ---- tấn công
    if (this.state === 'move' && this.grounded) {
      if (input.consume('punch') && S.spend(STATS.punchCost)) this.startAttack('punch');
      else if (input.consume('kick') && S.spend(STATS.kickCost)) this.startAttack('kick');
      else if (input.consume('interact') && mag < 0.1) { this.state = 'sit'; this.stateT = 0; this.vel.set(0, 0, 0); return; }
    }
    // trúng đòn của NPC: khựng lại, lùi nửa bước
    if (this.state === 'stagger') {
      this.vel.x *= Math.max(0, 1 - dt * 6); this.vel.z *= Math.max(0, 1 - dt * 6);
      this.move(dt); this.gravity(dt); this.apply();
      if (this.stateT > 0.42) this.state = 'move';
      return;
    }
    if (this.state === 'attack') {
      const a = this.attack;
      const p = H.progress();
      if (!a.hit && p >= a.at) { a.hit = true; this.bus.emit('strike', { kind: a.kind, x: this.pos.x + Math.sin(this.yaw) * 0.9, z: this.pos.z + Math.cos(this.yaw) * 0.9, power: (a.kind === 'kick' ? 18 : 11) * S.strength }); S.train('strength', 0.15); }
      if (H.onceDone === a.kind || this.stateT > a.max) this.state = 'move';
      // vẫn xoay được về hướng đẩy cần
      if (mag > 0.2) this.yaw += wrap(Math.atan2(dx, dz) - this.yaw) * Math.min(1, dt * 6);
      this.vel.x *= Math.max(0, 1 - dt * 10); this.vel.z *= Math.max(0, 1 - dt * 10);
      this.move(dt);
      this.gravity(dt);
      this.apply();
      return;
    }

    // ---- tốc độ mục tiêu: đẩy nhẹ = đi bộ, đẩy hết = chạy (không tốn sức), giữ nút chạy nhanh = chạy nhanh (tốn sức)
    const wantSprint = input.sprint && mag > 0.5 && S.canSprint();
    let target = 0;
    if (mag > 0.05) target = mag < 0.6 ? P.walk * (0.5 + mag) : wantSprint ? P.sprint : P.run * Math.min(1, mag * 1.05);
    this.sprinting = wantSprint && this.grounded;

    const acc = this.grounded ? P.accel : P.airAccel;
    const tvx = dx * target, tvz = dz * target;
    const k = Math.min(1, acc * dt / Math.max(1, Math.hypot(tvx - this.vel.x, tvz - this.vel.z)));
    this.vel.x += (tvx - this.vel.x) * (this.grounded ? Math.min(1, acc * dt * 0.85) : k);
    this.vel.z += (tvz - this.vel.z) * (this.grounded ? Math.min(1, acc * dt * 0.85) : k);
    if (mag > 0.05) this.yaw += wrap(Math.atan2(dx, dz) - this.yaw) * Math.min(1, P.turnRate * dt);

    // ---- nhảy / leo
    if (input.consume('jump') && this.grounded) {
      const ledge = this.findLedge(P.climbMax);
      if (ledge) this.startClimb(ledge);
      else if (S.spend(STATS.jumpCost)) {
        this.vel.y = P.jumpSpeed; this.grounded = false; this.airTime = 0; this.peakY = this.pos.y;
        H.play('jump', { fade: 0.08, restart: true });
      }
    }
    if (this.state === 'climb') return;

    const x0 = this.pos.x, z0 = this.pos.z;
    this.move(dt);
    this.gravity(dt);
    // đang rơi mà chạm mép tường trong tầm tay → bám và leo lên
    if (!this.grounded && this.vel.y < 1 && this.lastWall && mag > 0.3) {
      const ledge = this.findLedge(1.9, true);
      if (ledge) { this.startClimb(ledge); return; }
    }
    const moved = Math.hypot(this.pos.x - x0, this.pos.z - z0);
    this.speed = moved / dt;
    S.update(dt, { sprinting: this.sprinting && moved > 0.01, moving: moved > 0.01, meters: moved });

    // ---- hoạt ảnh
    if (!this.grounded) {
      if (this.vel.y < -2 && this.airTime > 0.35) H.play('fall', { fade: 0.25 });
      else if (H.bodyName !== 'jump') H.play('fall', { fade: 0.25 });
    } else if (this.speed < 0.25) H.play('idle', { fade: 0.25 });
    else if (this.speed < 2.6) { H.play('walk', { fade: 0.2 }); H.stride(this.speed); }
    else { H.play('run', { fade: 0.2 }); H.stride(this.speed); }
    this.apply();
  }

  startAttack(kind) {
    this.state = 'attack'; this.stateT = 0;
    this.attack = { kind, at: kind === 'kick' ? 0.42 : 0.38, hit: false, max: kind === 'kick' ? 1.2 : 1.0 };
    this.hero.play(kind, { fade: 0.08, restart: true, speed: 1.15 });
  }

  // tìm mép leo được phía trước: trả về {x,y,z} chỗ đặt chân phía trên
  findLedge(maxUp, fromAir = false) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    for (const d of [0.55, 0.85]) {
      const px = this.pos.x + fx * d, pz = this.pos.z + fz * d;
      const g = this.col.groundAt(px, pz, P.radius, this.pos.y + maxUp, -100);
      const up = g.y - this.pos.y;
      if (up < (fromAir ? 0.3 : P.climbMin) || up > maxUp || !g.box) continue;
      // phía trên mép phải trống đủ cao để đứng
      const r = this.col.pushOut(px, pz, P.radius * 0.8, g.y + 0.05, g.y + P.height);
      if (Math.hypot(r.x - px, r.z - pz) > 0.25) continue;
      // giữa người và mép phải có vật chắn thật (tường), tránh leo vào khoảng không
      return { x: r.x, y: g.y, z: r.z, up };
    }
    return null;
  }

  startClimb(l) {
    this.state = 'climb'; this.stateT = 0;
    this.climb = { from: this.pos.clone(), to: new THREE.Vector3(l.x, l.y, l.z), t: P.climbTime * (0.6 + l.up / P.climbMax * 0.5) };
    this.vel.set(0, 0, 0);
    this.hero.play('jump', { fade: 0.1, restart: true, speed: 1.4 });
  }

  updateClimb(dt) {
    const c = this.climb, t = Math.min(1, this.stateT / c.t);
    // lên trước, tiến sau
    const ty = Math.min(1, t / 0.65), th = Math.max(0, (t - 0.45) / 0.55);
    this.pos.y = c.from.y + (c.to.y - c.from.y) * (1 - (1 - ty) ** 2);
    this.pos.x = c.from.x + (c.to.x - c.from.x) * th;
    this.pos.z = c.from.z + (c.to.z - c.from.z) * th;
    if (t >= 1) {
      this.pos.copy(c.to); this.grounded = true; this.groundY = c.to.y; this.peakY = c.to.y; this.airTime = 0; this.state = 'move';
      this.hero.play('idle', { fade: 0.2 });
    }
    this.apply();
  }

  move(dt) {
    let x = this.pos.x + this.vel.x * dt, z = this.pos.z + this.vel.z * dt;
    // chân được phép "bước" qua bậc thấp: chỉ vật cao hơn mặt chân + bậc mới chắn
    const r = this.col.pushOut(x, z, P.radius, this.pos.y + P.stepHeight, this.pos.y + P.height);
    this.lastWall = r.hit;
    if (r.hit) {
      // trượt dọc tường: bỏ thành phần vận tốc đâm vào tường
      const vn = this.vel.x * r.nx + this.vel.z * r.nz;
      if (vn < 0) { this.vel.x -= r.nx * vn; this.vel.z -= r.nz * vn; }
    }
    this.pos.x = r.x; this.pos.z = r.z;
  }

  gravity(dt) {
    const g = this.col.groundAt(this.pos.x, this.pos.z, P.radius, this.pos.y + P.stepHeight, 0);
    if (this.grounded) {
      if (g.y < this.pos.y - 0.22) {       // bậc thấp (bó vỉa) thì bước xuống luôn
        // hẫng chân: rơi
        this.grounded = false; this.airTime = 0; this.peakY = this.pos.y; this.vel.y = 0;
      } else { this.pos.y = g.y; this.vel.y = 0; this.groundY = g.y; return; }
    }
    this.airTime += dt;
    this.vel.y -= GRAVITY * dt;
    this.pos.y += this.vel.y * dt;
    this.peakY = Math.max(this.peakY, this.pos.y);
    if (this.pos.y <= g.y) {
      this.pos.y = g.y; this.groundY = g.y;
      const fall = this.peakY - g.y;
      this.grounded = true; this.vel.y = 0;
      if (fall > P.fallDamageFrom) this.stats.hurt((fall - P.fallDamageFrom) * 11, 'fall');
      if (this.state === 'move' && fall > 1) this.bus.emit('land', { fall });
    }
  }

  // bị NPC đánh trúng từ (x, z)
  hitFrom(x, z) {
    if (this.state !== 'move' && this.state !== 'attack' && this.state !== 'stagger') return false;
    const dx = this.pos.x - x, dz = this.pos.z - z, d = Math.hypot(dx, dz) || 1;
    this.state = 'stagger'; this.stateT = 0;
    this.vel.set(dx / d * 1.6, this.vel.y, dz / d * 1.6);
    this.yaw = Math.atan2(-dx, -dz);
    this.hero.play('hit', { fade: 0.06, restart: true });
    return true;
  }

  // ngồi xuống ghế cao seatH (m) ở (x, z), mặt quay theo yaw
  seatAt(x, z, yaw, seatH = 0.27, kind = 'eat') {
    const gy = this.pos.y;
    this.seat = { x, z, yaw, gy, y: gy + seatH - SIT_H, kind };
    this.state = 'seat'; this.stateT = 0; this.vel.set(0, 0, 0);
    this.pos.set(x, this.seat.y, z); this.yaw = yaw; this.apply();
  }

  apply() {
    this.hero.object.position.copy(this.pos);
    this.hero.object.rotation.y = this.yaw;
  }

  toJSON() { return { x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw }; }
}
