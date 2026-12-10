// Lái xe + cướp xe: lên xe của mình / lôi người lái khỏi xe đang chạy (F), lái kiểu arcade (ga, phanh, lùi, phanh tay),
// va chạm tường / xe / người, xăng, độ hỏng, đèn pha, xi-nhan, đèn phanh, còi; xuống xe thì xe đỗ lại thành "xe của bạn".
import * as THREE from 'three';

// thông số theo loại xe (m/s, m/s², m, lít, lít/km — tiêu hao xăng làm nhanh hơn thật cho dễ thấy trong game)
const SPEC = {
  moto: { vmax: 16.5, boost: 20, acc: 5.2, brake: 10, rev: 3, wb: 1.25, steer: 0.62, tank: 4.2, use: 0.38, cam: 5, dmg: 4.5 },
  car: { vmax: 23, boost: 27, acc: 4, brake: 11, rev: 5, wb: 2.7, steer: 0.58, tank: 42, use: 1.6, cam: 7.2, dmg: 2.6 },
  truck: { vmax: 17, boost: 19, acc: 2.6, brake: 8, rev: 3.5, wb: 3.3, steer: 0.52, tank: 80, use: 2.6, cam: 8.5, dmg: 1.8 },
};
// tên gọi chung (không dùng thương hiệu)
export const VNAME = {
  moto_wave: 'xe số', moto_sirius: 'xe số', moto_exciter: 'xe côn tay', moto_vision: 'xe tay ga', moto_airblade: 'xe tay ga',
  moto_lead: 'xe tay ga', moto_escooter: 'xe máy điện', car_family: 'ô tô gia đình', car_taxi: 'taxi', car_ride: 'ô tô công nghệ', truck: 'xe tải',
};
export const FUEL_PRICE = { ron95: 23450, e5: 22170 };
const TAU = Math.PI * 2;
const wrap = (a) => a - Math.round(a / TAU) * TAU;

export class Driving {
  constructor(game) {
    this.g = game;
    this.car = null;        // xe đang lái
    this.mine = null;       // xe của người chơi đang đỗ
    this.jack = null;       // đang lôi người lái ra
    this.target = null;     // xe trong tầm tay
    this.hb = 0;            // phanh tay (chạm màn hình: giữ 0,5 s mỗi lần bấm)
    this.stats = { jacks: 0, enters: 0, exits: 0, crashes: 0, pedHits: 0, carHits: 0, km: 0, refuels: 0, repairs: 0 };
    this.lights = false; this.sig = 0; this.sigT = 0;
    // đèn pha: luôn có trong cảnh (cường độ 0 khi tắt) để không phải dựng lại shader
    const L = this.head = new THREE.SpotLight(0xfff1d6, 0, 38, 0.5, 0.45, 1.2);
    L.castShadow = false;
    game.scene.add(L, L.target);
    // khói xe hỏng
    this.smoke = [];
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const c = cv.getContext('2d'), gr = c.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(90,90,90,.8)'); gr.addColorStop(1, 'rgba(90,90,90,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false; s.life = 0; game.scene.add(s); this.smoke.push(s);
    }
    this.el = document.getElementById('drive');
    this.gauge = document.getElementById('dGauge');
    this.gctx = this.gauge?.getContext('2d');
  }

  get active() { return !!this.car; }
  get busy() { return !!this.car || !!this.jack; }

  // ---------- xe trong tầm tay: xe của mình / xe AI (không lấy xe buýt)
  findTarget() {
    const p = this.g.ctrl.pos;
    let best = null, bd = 1.5;
    const T = this.g.pop?.traffic;
    if (this.mine) { const d = boxDist(p.x, p.z, this.mine); if (d < bd) { bd = d; best = { V: this.mine, mine: true }; } }
    if (T) for (const V of T.list) {
      if (V.loading || V.lite || !V.obj || V.dead || V.upgrading || V.kind === 'bus' || Math.abs(V.v) > 9) continue;
      const d = boxDist(p.x, p.z, V);
      if (d < bd - 0.2) { bd = d; best = { V, mine: false }; }
    }
    return best;
  }

  hint(t) {
    const n = VNAME[t.V.name] || (t.V.kind === 'moto' ? 'xe máy' : 'ô tô');
    if (t.mine) return `<kbd>F</kbd>Lên ${n} của bạn`;
    const who = t.V.riders?.length || t.V.kind !== 'moto' ? 'Cướp' : 'Lấy';
    return `<kbd>F</kbd>${who} ${n} <span style="opacity:.7">(${t.V.kind === 'moto' && t.V.riders.length ? 'lôi người lái xuống' : 'tài xế bị lôi ra'})</span>`;
  }

  // ---------- bắt đầu lên xe / cướp xe
  use(t) {
    const g = this.g, V = t.V, c = g.ctrl;
    if (t.mine) { this.enter(V); return; }
    // tách xe khỏi giao thông AI (giữ hình + người lái để lôi xuống)
    const T = g.pop.traffic, i = T.list.indexOf(V);
    if (i >= 0) T.list.splice(i, 1);
    V.v = Math.min(Math.abs(V.v), 3); V.state = 'player'; V.stolen = true;
    this.jack = { V, t: 0, done: false };
    c.yaw = Math.atan2(V.x - c.pos.x, V.z - c.pos.z); c.apply(); c.state = 'jack'; c.vel.set(0, 0, 0); c.speed = 0;
    g.hero.play('punch', { fade: 0.08, restart: true });
    this.stats.jacks++;
  }

  // người lái bị lôi xuống: thành người đi bộ ngã ra đường, rồi chạy / quay lại đánh
  async eject(V) {
    const g = this.g, peds = g.pop.peds, life = peds.life;
    const c = Math.cos(V.yaw), s = Math.sin(V.yaw);
    const side = (k) => { const lx = (V.hw + 0.7) * (k ? -1 : 1), lz = -0.3 * k; return [V.x + lx * c + lz * s, V.z - lx * s + lz * c]; };
    const bodies = V.riders.splice(0);
    let k = 0;
    for (const b of bodies) {
      const [x, z] = side(k++);
      const P = peds.adopt(b, x, z, V.yaw + Math.PI / 2);
      life.jacked(P, V.x, V.z);
    }
    // ô tô: tài xế ngồi trong xe (không hiện) → lôi ra ngoài
    if (V.kind !== 'moto') {
      const b = await peds.makeBody({ rider: true });
      if (b) { const [x, z] = side(0); const P = peds.adopt(b, x, z, V.yaw + Math.PI / 2); life.jacked(P, V.x, V.z); }
    }
    g.bus.emit('crime', { kind: 'cuop_xe', x: V.x, z: V.z, vehicle: V.name });
    g.hud.toast('Cướp xe! Người xung quanh đã nhìn thấy', 2.5);
  }

  enter(V) {
    const g = this.g, hero = g.hero, S = SPEC[V.kind] || SPEC.car;
    if (V === this.mine) this.mine = null;
    V.state = 'player'; V.mine = true;
    V.yaw = V.obj.rotation.y; V.y = V.obj.position.y || 0;
    V.v ??= 0; V.steer = 0; V.lean = V.lean || 0;
    V.fuel ??= S.tank * (0.35 + Math.random() * 0.5);
    V.hp ??= 70 + Math.random() * 30;
    V.y = V.y || 0;
    this.car = V; this.spec = S;
    // nhân vật ngồi lên xe: xe máy dùng dáng lái của thư viện người dân, ô tô ngồi ghế lái (bên trái)
    V.obj.add(hero.object);
    if (V.kind === 'moto') {
      const seat = V.meta.seat || [0, 0.8, 0.25];
      hero.object.position.set(0, seat[1] - 0.86, -seat[2]);
      hero.play(hero.has('ride') ? 'ride' : 'sit', { fade: 0.2 });
    } else {
      hero.object.position.set(0.4, V.kind === 'truck' ? 0.55 : 0.12, 0.05);
      hero.play('sit', { fade: 0.2 });
    }
    hero.object.rotation.set(0, 0, 0);
    this.camDist = g.cam.goalDist; g.cam.goalDist = S.cam; g.cam.maxDist = Math.max(11, S.cam + 3);
    g.ctrl.state = 'drive'; g.ctrl.vel.set(0, 0, 0);
    this.lights = g.sky.night > 0.35;
    this.attachLamps(V);
    this.el && (this.el.hidden = false);
    g.touch?.setDriving?.(true);
    this.stats.enters++;
    g.hud.toast(`Đang lái ${VNAME[V.name] || 'xe'} — W/S ga-phanh · A/D lái · F xuống xe`, 3);
  }

  exit(force = false) {
    const g = this.g, V = this.car, c = g.ctrl, col = g.col;
    if (!V) return;
    if (Math.abs(V.v) > 4 && !force) { g.hud.toast('Dừng xe lại đã rồi mới xuống', 1.5); return; }
    const cs = Math.cos(V.yaw), sn = Math.sin(V.yaw);
    let spot = null;
    for (const k of [1, -1]) {
      const lx = (V.hw + 0.55) * k;
      const x = V.x + lx * cs, z = V.z - lx * sn;
      const q = col.pushOut(x, z, 0.35, V.y + 0.2, V.y + 1.6);
      if (Math.hypot(q.x - x, q.z - z) < 0.15) { spot = q; break; }
      spot ||= q;
    }
    g.scene.add(g.hero.object);
    const gy = col.groundAt(spot.x, spot.z, 0.3, V.y + 0.6, 0).y;
    c.place(spot.x, gy, spot.z, V.yaw);
    V.v = 0; V.steer = 0; this.car = null; this.mine = V; this.sig = 0;
    this.setLamps(V, false, false, 0);
    g.cam.goalDist = this.camDist || 4.2; g.cam.maxDist = 11;
    this.el && (this.el.hidden = true);
    g.touch?.setDriving?.(false);
    this.head.intensity = 0;
    this.stats.exits++;
  }

  // đèn xi-nhan / đèn phanh / đèn pha (khối phát sáng gắn trên xe)
  attachLamps(V) {
    if (V.lamps) return;
    const mk = (col, r) => new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.15 }));
    const moto = V.kind === 'moto', hl = V.len / 2, hw = V.hw;
    const L = { sl: mk(0xffa21a, moto ? 0.04 : 0.07), sr: mk(0xffa21a, moto ? 0.04 : 0.07), rl: mk(0xffa21a, moto ? 0.035 : 0.07), rr: mk(0xffa21a, moto ? 0.035 : 0.07), br: mk(0xff2010, moto ? 0.05 : 0.09), hd: mk(0xfff6dd, moto ? 0.07 : 0.1) };
    if (moto) {
      L.sl.position.set(0.17, 1.0, hl - 0.25); L.sr.position.set(-0.17, 1.0, hl - 0.25);
      L.rl.position.set(0.13, 0.82, -hl + 0.12); L.rr.position.set(-0.13, 0.82, -hl + 0.12);
      L.br.position.set(0, 0.85, -hl + 0.1); L.hd.position.set(0, 1.0, hl - 0.2);
    } else {
      L.sl.position.set(hw - 0.12, 0.72, hl - 0.05); L.sr.position.set(-hw + 0.12, 0.72, hl - 0.05);
      L.rl.position.set(hw - 0.12, 0.85, -hl + 0.05); L.rr.position.set(-hw + 0.12, 0.85, -hl + 0.05);
      L.br.position.set(0, 0.95, -hl + 0.02); L.br.scale.set(4, 0.6, 0.5); L.hd.position.set(0, 0.7, hl); L.hd.scale.set(5, 0.6, 0.4);
    }
    for (const m of Object.values(L)) V.obj.add(m);
    V.lamps = L;
  }

  setLamps(V, brake, head, sig) {
    const L = V.lamps; if (!L) return;
    const on = (this.sigT % 0.7) < 0.38;
    L.sl.material.opacity = L.rl.material.opacity = sig < 0 && on ? 1 : 0.12;
    L.sr.material.opacity = L.rr.material.opacity = sig > 0 && on ? 1 : 0.12;
    L.br.material.opacity = brake ? 1 : head ? 0.45 : 0.12;
    L.hd.material.opacity = head ? 1 : 0.15;
  }

  // ---------- mỗi khung
  update(dt, inp) {
    const g = this.g;
    this.sigT += dt;
    if (this.jack) return this.updateJack(dt);
    if (!this.car) {
      // đi bộ: không đi xuyên xe của mình; tìm xe trong tầm tay
      if (this.mine) {
        const p = g.ctrl.pos, x0 = p.x, z0 = p.z;
        boxPush(p, this.mine, 0.35);
        if (x0 !== p.x || z0 !== p.z) g.ctrl.apply();
      }
      this.target = g.ctrl.state === 'move' ? this.findTarget() : null;
      this.cleanWrecks();
      return null;
    }
    // một khung có thể dài (máy yếu): chia nhỏ bước tính
    const n = Math.ceil(dt / 0.034);
    for (let k = 0; k < n; k++) this.step(dt / n, inp);
    this.post(dt);
    this.cleanWrecks();
    return null;
  }

  cleanWrecks() {
    if (!this.wrecks?.length) return;
    const p = this.g.ctrl.pos;
    this.wrecks = this.wrecks.filter((O) => { if (Math.hypot(O.x - p.x, O.z - p.z) < 160) return true; O.obj.removeFromParent(); return false; });
  }

  updateJack(dt) {
    const J = this.jack, V = J.V, g = this.g;
    J.t += dt;
    // xe chưa dừng hẳn: trôi chậm lại
    V.v = Math.max(0, V.v - 8 * dt);
    V.x += Math.sin(V.yaw) * V.v * dt; V.z += Math.cos(V.yaw) * V.v * dt;
    V.obj.position.x = V.x; V.obj.position.z = V.z;
    if (!J.done && J.t > 0.35) { J.done = true; this.eject(V); }
    if (J.t > 0.75) { this.jack = null; V.obj.rotation.z = 0; this.enter(V); }
  }

  step(dt, inp) {
    const g = this.g, V = this.car, S = this.spec, col = g.col;
    const thr = inp.move.y, st = inp.move.x;
    const dead = V.hp <= 0, dry = V.fuel <= 0;
    const vmax = (inp.sprint ? S.boost : S.vmax) * (V.hp < 35 ? 0.6 : 1);
    const hb = inp.keys?.has('Space') || this.hb > 0;
    let braking = false;
    if (thr > 0.05) {
      if (V.v < -0.3) { V.v = Math.min(0, V.v + S.brake * thr * dt); braking = true; }
      else if (!dead && !dry) V.v += S.acc * thr * dt * Math.max(0.12, 1 - V.v / vmax);
    } else if (thr < -0.05) {
      if (V.v > 0.3) { V.v = Math.max(0, V.v + S.brake * thr * dt); braking = true; }
      else if (!dead && !dry) V.v = Math.max(-S.rev, V.v + S.acc * 0.7 * thr * dt);
    }
    // lực cản lăn + gió
    const drag = (thr === 0 || dead || dry ? 1.1 : 0.25) + 0.012 * V.v * V.v;
    V.v -= Math.sign(V.v) * Math.min(Math.abs(V.v), drag * dt);
    if (V.v > vmax) V.v = Math.max(vmax, V.v - 4 * dt);
    if (hb) { V.v -= Math.sign(V.v) * Math.min(Math.abs(V.v), 7.5 * dt); braking = true; }
    this.braking = braking || (thr < -0.05 && V.v > 0.3);
    // lái: phím trái/phải tăng dần và tự trả lái mượt; góc lái nhỏ dần khi chạy nhanh
    const stK = st !== 0 && Math.sign(st) === Math.sign(this.stIn || 0) ? 5 : 9;
    this.stIn = (this.stIn || 0) + (st - (this.stIn || 0)) * Math.min(1, dt * stK);
    const goal = -this.stIn * S.steer / (1 + Math.abs(V.v) * 0.04);
    V.steer += (goal - V.steer) * Math.min(1, dt * 8);
    let yr = V.v / S.wb * Math.tan(V.steer);
    // giới hạn tốc độ quay theo gia tốc ngang (chạy nhanh không quay giật), phanh tay thì quay gắt hơn
    const yrMax = Math.max(V.kind === 'moto' ? 1.35 : 1.0, (V.kind === 'moto' ? 11 : 12) / Math.max(1, Math.abs(V.v))) * (hb && Math.abs(V.v) > 4 ? 1.6 : 1);
    yr = Math.max(-yrMax, Math.min(yrMax, yr * (hb && Math.abs(V.v) > 4 ? 1.5 : 1)));
    this.yr = yr;
    if (V.kind === 'moto') V.lean += (Math.max(-0.42, Math.min(0.42, -yr * V.v * 0.06)) - V.lean) * Math.min(1, dt * 5);
    const ox = V.x, oz = V.z;
    // chia nhỏ bước khi chạy nhanh để không xuyên qua xe / tường
    const n = Math.max(1, Math.ceil(Math.abs(V.v) * dt / 0.35));
    const T = g.pop?.traffic;
    const others = T ? (g.police ? T.list.concat(g.police.vehicles()) : T.list) : [];
    const near = others.filter((O) => !O.loading && O !== V && (O.x - V.x) ** 2 + (O.z - V.z) ** 2 < 400);
    for (let k = 0; k < n; k++) {
      V.yaw = wrap(V.yaw + yr * dt / n);
      const hx = Math.sin(V.yaw), hz = Math.cos(V.yaw);
      V.x += hx * V.v * dt / n; V.z += hz * V.v * dt / n;
      this.collideWalls(V, hx, hz);
      this.collideCars(V, near, T);
    }
    // xăng
    const m = Math.hypot(V.x - ox, V.z - oz);
    this.stats.km += m / 1000;
    if (!dead) V.fuel = Math.max(0, V.fuel - m / 1000 * S.use * (V.name === 'moto_escooter' ? 0.6 : 1) - (Math.abs(thr) > 0 ? 0.00002 : 0));
    if (dry && !this.warnedDry) { this.warnedDry = true; g.hud.toast(V.name === 'moto_escooter' ? 'Xe hết pin!' : 'Hết xăng! Dắt xe tới cây xăng hoặc đổ xăng', 3); }
    if (!dry) this.warnedDry = false;
    const hx = Math.sin(V.yaw), hz = Math.cos(V.yaw);
    const circ = this.circles(V);
    // người: tốc độ thấp thì đẩy ra, nhanh thì húc ngã
    const peds = g.pop?.peds;
    if (peds) for (const P of peds.list) {
      if (P.loading || P.dead || P.board || P.mode === 'down') continue;
      const rx = P.x - V.x, rz = P.z - V.z;
      if (rx * rx + rz * rz > 30) continue;
      for (const [a, r] of circ) {
        const cx = V.x + hx * a, cz = V.z + hz * a;
        const dx = P.x - cx, dz = P.z - cz, d = Math.hypot(dx, dz);
        if (d > r + 0.32) continue;
        const nx = d > 1e-3 ? dx / d : -hz, nz = d > 1e-3 ? dz / d : hx;
        const sp = Math.abs(V.v);
        if (sp > 1.6) {
          // văng theo hướng xe + sang ngang
          const kx = hx * Math.sign(V.v) * 0.7 + nx * 0.5, kz = hz * Math.sign(V.v) * 0.7 + nz * 0.5, kl = Math.hypot(kx, kz) || 1;
          peds.life.carHit(P, kx / kl, kz / kl, sp);
          this.stats.pedHits++;
          g.bus.emit('crime', { kind: 'dam_nguoi', x: P.x, z: P.z, speed: sp });
          g.audio?.thud?.(P.x, P.z, Math.min(3, sp / 4));
          V.v *= sp > 8 ? 0.85 : 0.6;
        } else { P.x = cx + nx * (r + 0.33); P.z = cz + nz * (r + 0.33); }
        break;
      }
    }
    // mặt đường / vỉa hè
    const gy = col.groundAt(V.x, V.z, 0.3, V.y + 0.35, 0).y;
    V.y += (gy - V.y) * Math.min(1, dt * 12);
    this.hb = Math.max(0, this.hb - dt);
  }

  // tường / cột / cây: các vòng tròn dọc thân xe
  collideWalls(V, hx, hz) {
    const col = this.g.col;
    let hitN = null, fx = 0, fz = 0;
    for (const [a, r] of this.circles(V)) {
      const cx = V.x + hx * a, cz = V.z + hz * a;
      const q = col.pushOut(cx, cz, r, V.y + 0.3, V.y + 1.3);
      const dx = q.x - cx, dz = q.z - cz;
      if (dx * dx + dz * dz > 1e-6) { if (Math.abs(dx) > Math.abs(fx)) fx = dx; if (Math.abs(dz) > Math.abs(fz)) fz = dz; hitN = [q.nx, q.nz]; }
    }
    if (!hitN) return;
    V.x += fx; V.z += fz;
    const vn = V.v * (hx * hitN[0] + hz * hitN[1]);
    this.impact(-vn, 'wall');
    if (-vn > 0.5) V.v *= 0.35 + 0.5 * (1 - Math.min(1, -vn / Math.max(1, Math.abs(V.v))));
  }

  // xe khác: hai hình hộp xoay (SAT) — đẩy xe mình ra hẳn, triệt tiêu phần vận tốc lao vào
  collideCars(V, list, T) {
    for (const O of list) {
      if (O.state === 'wreck' && !O.obj?.parent) continue;
      const m = obbMTV(V, O);
      if (!m) continue;
      V.x += m.x; V.z += m.z;
      const d = Math.hypot(m.x, m.z) || 1, nx = m.x / d, nz = m.z / d;
      const hx = Math.sin(V.yaw), hz = Math.cos(V.yaw);
      const ohx = O.hx ?? Math.sin(O.yaw || 0), ohz = O.hz ?? Math.cos(O.yaw || 0);
      const into = -(V.v * (hx * nx + hz * nz)) + (O.v || 0) * (ohx * nx + ohz * nz);
      O.v = Math.min(O.v || 0, 0.5);          // xe AI chạm xe mình thì đứng lại, không ủi tiếp
      if (into > 2 && (O.hitCd || 0) < this.sigT) {
        O.hitCd = this.sigT + 1.5;
        this.stats.carHits++;
        O.v *= 0.2;
        T?.horns.push({ x: O.x, z: O.z, kind: O.kind, beeps: 3, long: true });
        if (O.riders?.length && into > 6 && O.kind === 'moto') this.knockRiders(O);
      }
      this.impact(into, 'car');
      // đâm trực diện: mất gần hết tốc; quệt sườn: chỉ chậm lại
      const head = Math.abs(hx * nx + hz * nz);
      if (V.v * (hx * nx + hz * nz) < 0) V.v *= head > 0.6 ? 0.15 : 0.85;
    }
  }

  circles(V) {
    if (V.kind === 'moto') return [[0.55, 0.3], [-0.5, 0.3]];
    const r = V.hw, a = V.len / 2 - r;
    return [[a, r], [0, r], [-a, r]];
  }

  impact(rel, what) {
    if (rel < 2) return;
    const g = this.g, V = this.car, S = this.spec;
    const now = this.sigT;
    if (now - (this.lastHit || 0) < 0.25) return;
    this.lastHit = now;
    const dmg = (rel - 2) * S.dmg;
    V.hp = Math.max(0, V.hp - dmg);
    this.stats.crashes++;
    g.audio?.thud?.(V.x, V.z, Math.min(4, rel / 3));
    // đi xe máy đâm mạnh: người lái bị thương
    if (V.kind === 'moto' && rel > 7) g.stats.hurt((rel - 7) * 2.5, 'crash');
    else if (rel > 12) g.stats.hurt((rel - 12) * 1.5, 'crash');
    if (V.hp <= 0 && !this.warnedDead) { this.warnedDead = true; g.hud.toast('Xe hỏng nặng, không chạy được nữa! Mang ra tiệm sửa xe', 3); }
    else if (rel > 5) g.hud.toast(what === 'car' ? 'Đâm xe! −' + Math.round(dmg) + '% độ bền' : 'Va chạm! −' + Math.round(dmg) + '% độ bền', 1.2);
  }

  // xe máy AI bị đâm mạnh: người lái ngã xuống đường
  knockRiders(O) {
    const peds = this.g.pop.peds, T = this.g.pop.traffic;
    const c = Math.cos(O.yaw), s = Math.sin(O.yaw);
    let k = 0;
    for (const b of O.riders.splice(0)) {
      const lx = (0.9 + k * 0.5) * (k % 2 ? -1 : 1), x = O.x + lx * c, z = O.z - lx * s; k++;
      const P = peds.adopt(b, x, z, O.yaw);
      peds.life.carHit(P, s, c, 7);
    }
    // xe đổ nằm lại trên đường (dọn khi đi xa)
    const i = T.list.indexOf(O); if (i >= 0) T.list.splice(i, 1);
    O.v = 0; O.state = 'wreck';
    O.obj.rotation.set(0, O.yaw, 1.35); O.obj.position.y = 0.1;
    this.wrecks = this.wrecks || []; this.wrecks.push(O);
  }

  // sau bước vật lý: đặt hình, đèn, khói, camera
  post(dt) {
    const g = this.g, V = this.car, c = g.ctrl;
    const o = V.obj;
    o.position.set(V.x, V.y, V.z);
    o.rotation.set(0, V.yaw, V.kind === 'moto' ? V.lean : 0);
    V.hx = Math.sin(V.yaw); V.hz = Math.cos(V.yaw);
    for (const w of V.wheels || []) w.rotation.x += V.v * dt / (V.meta?.r || 0.32);
    // bánh trước bẻ lái
    const fw = V.wheels?.find((w) => /_f/.test(w.name));
    if (fw && V.kind === 'moto') fw.rotation.y = V.steer * 0.8;
    // nhân vật trên xe: cho camera / NPC biết người chơi ở đâu
    c.pos.set(V.x, V.y + (V.kind === 'moto' ? 0.05 : 0.15), V.z); c.yaw = V.v < -0.5 ? V.yaw : V.yaw; c.speed = Math.abs(V.v); c.grounded = true;
    const night = g.sky.night;
    this.setLamps(V, this.braking, this.lights, this.sig);
    const H = this.head;
    H.intensity = this.lights ? 60 * (0.3 + night) : 0;
    H.position.set(V.x + V.hx * (V.len / 2), V.y + 0.9, V.z + V.hz * (V.len / 2));
    H.target.position.set(V.x + V.hx * 14, V.y, V.z + V.hz * 14);
    // khói khi xe hỏng nặng
    this.smokeT = (this.smokeT || 0) - dt;
    if (V.hp < 35 && this.smokeT <= 0) {
      this.smokeT = V.hp <= 0 ? 0.12 : 0.3;
      const s = this.smoke.find((q) => q.life <= 0);
      if (s) { s.life = 1.6; s.visible = true; s.position.set(V.x + V.hx * (V.len / 2 - 0.3), V.y + 0.9, V.z + V.hz * (V.len / 2 - 0.3)); s.scale.setScalar(0.4); }
    }
    for (const s of this.smoke) {
      if (s.life <= 0) continue;
      s.life -= dt; s.position.y += dt * 0.9; s.scale.multiplyScalar(1 + dt * 0.9);
      s.material.opacity = Math.max(0, s.life / 1.6) * 0.7; if (s.life <= 0) s.visible = false;
    }
    this.drawHUD();
  }

  // vật cản cho AI giao thông (xe đang lái / xe đang đỗ)
  obstacles(out) {
    for (const V of [this.car, this.mine, this.jack?.V]) if (V) out.push({ V, x: V.x, z: V.z, hx: Math.sin(V.yaw), hz: Math.cos(V.yaw), hw: V.hw, len: V.len, v: Math.max(0, V.v || 0) });
    return out;
  }

  // ---------- phím chức năng khi lái
  controls(inp) {
    const g = this.g, V = this.car;
    if (!V) return;
    // khi lái: nút Đấm = còi, nút Đá = đèn (cho cảm ứng / tay cầm)
    const horn = inp.consume('horn'), punch = inp.consume('punch');
    if (horn || punch) { g.audio?.horn(V.x, V.z, V.kind, 2, false); this.honk(V); }
    const li = inp.consume('lights'), kick = inp.consume('kick');
    if (li || kick) { this.lights = !this.lights; g.hud.toast(this.lights ? 'Bật đèn pha' : 'Tắt đèn pha', 1); }
    if (inp.consume('sigL')) this.sig = this.sig < 0 ? 0 : -1;
    if (inp.consume('sigR')) this.sig = this.sig > 0 ? 0 : 1;
    if (inp.consume('jump')) this.hb = 0.5;
    // tự tắt xi-nhan sau khi rẽ xong
    if (this.sig && Math.abs(V.steer) > 0.25) this.sigTurn = true;
    if (this.sig && this.sigTurn && Math.abs(V.steer) < 0.05) { this.sig = 0; this.sigTurn = false; }
  }

  // bấm còi: người đi bộ phía trước giật mình tránh
  honk(V) {
    this.stats.horns = (this.stats.horns || 0) + 1;
    const peds = this.g.pop?.peds; if (!peds) return;
    for (const P of peds.list) {
      if (P.loading || P.dead || P.mode !== 'path' && P.mode !== 'walk') continue;
      const rx = P.x - V.x, rz = P.z - V.z, f = rx * Math.sin(V.yaw) + rz * Math.cos(V.yaw);
      if (f > 0 && f < 14 && Math.abs(-rx * Math.cos(V.yaw) + rz * Math.sin(V.yaw)) < 3) {
        P.x -= Math.cos(V.yaw) * 0.6 * Math.sign(-rx * Math.cos(V.yaw) + rz * Math.sin(V.yaw) || 1);
        if (Math.random() < 0.4) peds.life.say(P, ['Bấm còi gì mà ghê thế!', 'Từ từ!', 'Ơ kìa!'], 'afraid');
      }
    }
  }

  // ---------- bảng đồng hồ
  drawHUD() {
    const V = this.car, S = this.spec;
    if (!this.el || !V) return;
    const kmh = Math.abs(V.v) * 3.6;
    const c = this.gctx, W = this.gauge.width, R = W / 2;
    if (c) {
      c.clearRect(0, 0, W, W);
      c.save(); c.translate(R, R);
      const max = Math.ceil(S.boost * 3.6 / 20) * 20, a0 = Math.PI * 0.75, span = Math.PI * 1.5;
      c.lineWidth = W * 0.035; c.strokeStyle = '#ffffff22'; c.beginPath(); c.arc(0, 0, R * 0.86, a0, a0 + span); c.stroke();
      const f = Math.min(1, kmh / max);
      c.strokeStyle = kmh > S.vmax * 3.6 ? '#ff6a4d' : '#4fd1ff'; c.beginPath(); c.arc(0, 0, R * 0.86, a0, a0 + span * f); c.stroke();
      c.fillStyle = '#cfd8e3'; c.font = `${W * 0.07}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let v = 0; v <= max; v += 20) {
        const a = a0 + span * v / max;
        c.fillText(String(v), Math.cos(a) * R * 0.66, Math.sin(a) * R * 0.66);
        c.fillRect(Math.cos(a) * R * 0.78 - 1, Math.sin(a) * R * 0.78 - 1, 3, 3);
      }
      const a = a0 + span * f;
      c.strokeStyle = '#ff5a3c'; c.lineWidth = W * 0.022; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-Math.cos(a) * R * 0.1, -Math.sin(a) * R * 0.1); c.lineTo(Math.cos(a) * R * 0.8, Math.sin(a) * R * 0.8); c.stroke();
      c.fillStyle = '#fff'; c.font = `700 ${W * 0.2}px system-ui, sans-serif`; c.fillText(String(Math.round(kmh)), 0, R * 0.38);
      c.font = `${W * 0.07}px system-ui, sans-serif`; c.fillStyle = '#9fb0c2'; c.fillText('km/h', 0, R * 0.6);
      c.restore();
    }
    const gear = V.hp <= 0 ? 'HỎNG' : V.fuel <= 0 ? 'HẾT' : V.v < -0.3 ? 'R' : Math.abs(V.v) < 0.3 ? (this.hb > 0 ? 'P' : 'N') : 'D';
    const q = (id) => this.el.querySelector(id);
    const fuelPct = V.fuel / S.tank;
    q('#dGear').textContent = gear;
    q('#dName').textContent = this.vname(V) + (V.stolen ? ' (xe cướp)' : ' của bạn');
    q('#dFuel').style.width = (fuelPct * 100).toFixed(0) + '%';
    q('#dFuel').className = fuelPct < 0.15 ? 'low' : '';
    q('#dFuelT').textContent = V.name === 'moto_escooter' ? `Pin ${Math.round(fuelPct * 100)}%` : `Xăng ${V.fuel.toFixed(1)} / ${S.tank} L`;
    q('#dHp').style.width = Math.round(V.hp) + '%';
    q('#dHp').className = V.hp < 35 ? 'low' : '';
    q('#dHpT').textContent = `Độ bền ${Math.round(V.hp)}%`;
    const on = (this.sigT % 0.7) < 0.38;
    q('#dSigL').classList.toggle('on', this.sig < 0 && on);
    q('#dSigR').classList.toggle('on', this.sig > 0 && on);
    q('#dLight').classList.toggle('on', this.lights);
    q('#dHb').classList.toggle('on', this.hb > 0 || !!this.g.input.keys?.has('Space'));
    q('#dKm').textContent = `${this.stats.km.toFixed(2)} km`;
  }

  // ---------- đổ xăng / sửa xe (tiệm sửa xe, cây xăng gọi vào)
  vehicleNear(x, z, r = 9) {
    for (const V of [this.car, this.mine]) if (V && Math.hypot(V.x - x, V.z - z) < r) return V;
    return null;
  }
  specOf(V) { return SPEC[V.kind] || SPEC.car; }
  vname(V) { return VNAME[V.name] || (V.kind === 'moto' ? 'xe máy' : 'ô tô'); }

  toJSON() {
    const V = this.car || this.mine;
    if (!V) return null;
    return { name: V.name, x: V.x, z: V.z, yaw: V.yaw, fuel: V.fuel, hp: V.hp, color: V.color, stolen: !!V.stolen };
  }

  async load(d) {
    if (!d || !this.g.pop?.vm) return;
    const made = await this.g.pop.vm.make(d.name, Math.random, { color: d.color });
    const kind = d.name.startsWith('moto') ? 'moto' : d.name === 'truck' ? 'truck' : 'car';
    const K = { moto: [1.9, 0.38], car: [4.5, 0.92], truck: [5.4, 1.0] }[kind];
    const V = { name: d.name, kind, obj: made.root, wheels: made.wheels, meta: made.meta, len: made.meta.length || K[0], hw: K[1], x: d.x, z: d.z, y: 0, yaw: d.yaw, v: 0, fuel: d.fuel, hp: d.hp, color: made.color, riders: [], mine: true, stolen: !!d.stolen };
    V.obj.rotation.order = 'YXZ'; V.obj.position.set(V.x, 0, V.z); V.obj.rotation.y = V.yaw;
    this.g.scene.add(V.obj);
    if (this.mine) this.mine.obj.removeFromParent();
    this.mine = V;
  }
}

// khoảng cách từ điểm tới hộp xe (0 nếu ở trong)
function boxDist(x, z, V) {
  const hx = Math.sin(V.yaw), hz = Math.cos(V.yaw);
  const rx = x - V.x, rz = z - V.z;
  const lf = Math.abs(rx * hx + rz * hz) - V.len / 2, ll = Math.abs(-rx * hz + rz * hx) - V.hw;
  return Math.hypot(Math.max(0, lf), Math.max(0, ll));
}

// đẩy hình tròn (pos, r) ra khỏi hộp xoay của xe V
// độ lấn nhỏ nhất giữa hai hình hộp xoay A, B (mặt phẳng XZ); trả vectơ đẩy A ra khỏi B hoặc null
function obbMTV(A, B) {
  const af = [Math.sin(A.yaw), Math.cos(A.yaw)];
  let bfx = B.hx ?? Math.sin(B.yaw || 0), bfz = B.hz ?? Math.cos(B.yaw || 0);
  const bl = Math.hypot(bfx, bfz) || 1; bfx /= bl; bfz /= bl;
  const bf = [bfx, bfz];
  const axes = [af, [-af[1], af[0]], bf, [-bf[1], bf[0]]];
  const al = A.len / 2, aw = A.hw, bL = B.len / 2, bw = B.hw;
  const cx = B.x - A.x, cz = B.z - A.z;
  let best = 1e9, bx = 0, bz = 0;
  for (const [x, z] of axes) {
    const ra = al * Math.abs(af[0] * x + af[1] * z) + aw * Math.abs(-af[1] * x + af[0] * z);
    const rb = bL * Math.abs(bf[0] * x + bf[1] * z) + bw * Math.abs(-bf[1] * x + bf[0] * z);
    const d = cx * x + cz * z, o = ra + rb - Math.abs(d);
    if (o <= 0) return null;
    if (o < best) { best = o; const sg = d > 0 ? -1 : 1; bx = x * sg; bz = z * sg; }
  }
  return { x: bx * (best + 0.01), z: bz * (best + 0.01) };
}

function boxPush(pos, V, r) {
  let fx = V.hx ?? Math.sin(V.yaw), fz = V.hz ?? Math.cos(V.yaw);
  const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
  const rx = pos.x - V.x, rz = pos.z - V.z;
  const lf = rx * fx + rz * fz, ll = -rx * fz + rz * fx;
  const hl = V.len / 2 + r, hw = V.hw + r;
  if (Math.abs(lf) < hl && Math.abs(ll) < hw) {
    const pf = hl - Math.abs(lf), pl = hw - Math.abs(ll);
    if (pl < pf) { const d = Math.sign(ll || 1) * pl; pos.x += -fz * d; pos.z += fx * d; }
    else { const d = Math.sign(lf || 1) * pf; pos.x += fx * d; pos.z += fz * d; }
  }
}
