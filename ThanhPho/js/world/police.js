// Công an tuần tra (hư cấu, không dùng phù hiệu thật): sao truy nã, người dân báo tin, xe tuần tra đuổi theo
// mạng đường thật (đường ngắn nhất), áp sát thì xuống xe chạy bộ bắt; người chơi chống cự thì bị đánh dùi cui;
// bắt được thì nộp phạt, tịch thu xe cướp, đưa về đồn. Ra khỏi tầm nhìn đủ lâu thì cắt đuôi.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const wrap = (a) => a - Math.round(a / TAU) * TAU;
const UNITS = [[0, 0], [1, 0], [2, 0], [2, 1], [3, 2], [4, 2]];   // [xe máy, ô tô] theo số sao
const SPEC = {
  moto: { vmax: 19, acc: 6, brake: 11, wb: 1.25, steer: 0.6, len: 1.95, hw: 0.4, crew: 1, model: 'moto_exciter' },
  car: { vmax: 24, acc: 4.6, brake: 12, wb: 2.7, steer: 0.58, len: 4.6, hw: 0.92, crew: 2, model: 'car_family' },
};
const LINES = {
  chase: ['Đứng lại! Công an đây!', 'Dừng lại ngay!', 'Đứng yên đó!', 'Chạy đâu cho thoát!'],
  stopCar: ['Dừng xe! Dừng xe ngay!', 'Tấp vào lề!', 'Xuống xe!'],
  arrest: ['Giơ tay lên!', 'Nằm xuống! Úp mặt xuống!', 'Anh đã bị bắt!'],
  hit: ['Chống người thi hành công vụ à?!', 'Còn dám đánh à!', 'Khống chế nó!'],
  lost: ['Mất dấu rồi…', 'Nó chạy đâu rồi?'],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export class Police {
  constructor(g) {
    this.g = g;
    this.wanted = 0;
    this.units = [];
    this.officers = [];
    this.reports = [];            // báo tin đang chờ: { t, stars, why }
    this.seen = false; this.evade = 0; this.last = null; this.spawnT = 0;
    this.stats = { reports: 0, spawned: 0, arrests: 0, escapes: 0, dismounts: 0, batons: 0, officerHits: 0, officerDowns: 0, maxStars: 0, path: 0 };
    this.group = new THREE.Group(); g.scene.add(this.group);
    this.uniform = null;
    this.el = document.getElementById('wanted');
    this.siren = null;
    this.t = 0;
  }

  // ------------------------------------------------------------------ truy nã
  // tội phạm: cướp xe ★★, đâm người ★, đánh người ngã ★ (tối đa ★★), ăn quỵt ★, đánh công an +★
  crime(e) {
    const seenByCop = this.nearCop(e.x ?? this.g.ctrl.pos.x, e.z ?? this.g.ctrl.pos.z, 45);
    const map = { cuop_xe: [2, 5], dam_nguoi: [1, 3], danh_nguoi: [1, 2], an_quyt: [1, 1], danh_cong_an: [1, 5] };
    const m = map[e.kind]; if (!m) return;
    if (seenByCop || e.kind === 'danh_cong_an') this.raise(m[0], m[1], e.kind, true);
    else this.reports.push({ t: 3 + Math.random() * 3, add: m[0], cap: m[1], why: e.kind });
  }

  raise(add, cap, why, direct) {
    const before = this.wanted;
    const target = Math.min(5, Math.max(this.wanted, Math.min(cap, this.wanted + add)));
    if (target <= before) { if (this.wanted) { this.seenNow(); } return; }
    this.wanted = target;
    this.stats.maxStars = Math.max(this.stats.maxStars, target);
    this.seenNow();
    const W = { cuop_xe: 'cướp xe', dam_nguoi: 'đâm người', danh_nguoi: 'đánh người', an_quyt: 'ăn quỵt', danh_cong_an: 'đánh công an' };
    this.g.hud.toast(direct ? `Công an đã thấy bạn ${W[why] || ''}! Truy nã ${'★'.repeat(target)}` : `Có người báo công an vụ ${W[why] || ''}! Truy nã ${'★'.repeat(target)}`, 3);
    if (!before) this.spawnT = 0.5;
  }

  seenNow() { const p = this.g.ctrl.pos; this.last = { x: p.x, z: p.z }; this.evade = 0; this.seen = true; }

  clear(why) {
    this.wanted = 0; this.reports.length = 0; this.evade = 0; this.last = null;
    for (const U of this.units) U.leave = true;
    for (const O of this.officers) if (O.mode !== 'down') O.mode = 'return';
    if (why === 'escape') { this.stats.escapes++; this.g.hud.toast('Đã cắt đuôi công an!', 3); }
  }

  nearCop(x, z, r) {
    for (const U of this.units) if (!U.leave && Math.hypot(U.x - x, U.z - z) < r) return true;
    for (const O of this.officers) if (O.mode !== 'down' && Math.hypot(O.x - x, O.z - z) < r) return true;
    return false;
  }

  // ------------------------------------------------------------------ dựng xe + người
  uniformMat() {
    if (this.uniform) return this.uniform;
    const lib = this.g.pop.lib;
    const m = new THREE.MeshStandardMaterial({ color: 0x55613a, roughness: 0.85, map: lib.texture('cloth_plain.jpg', { repeat: 16 }), side: THREE.DoubleSide });
    m.name = 'uniform';
    return (this.uniform = m);
  }

  dress(b, helmetOn) {
    const U = this.uniformMat();
    b.root.traverse((o) => {
      if (!o.isMesh) return;
      const swap = (m) => (m && /^cloth_/.test(m.name) ? U : m);
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
    let head = null; b.root.traverse((o) => { if (o.isBone && o.name === 'head') head = o; });
    if (!head) return;
    const s = (b.info?.height || this.g.pop.cast.info(b.id)?.height || 1.7) / 1.68;
    const g = new THREE.Group();
    if (helmetOn) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.128, 16, 9, 0, TAU, 0, Math.PI * 0.55).scale(1, 0.95, 1.12), new THREE.MeshStandardMaterial({ color: 0x4d5a33, roughness: 0.4 }));
      g.add(h);
    } else {
      // mũ kê-pi hư cấu: đỉnh xanh ô liu, viền đỏ, lưỡi trai đen
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.112, 0.07, 18), new THREE.MeshStandardMaterial({ color: 0x55613a, roughness: 0.7 }));
      crown.position.y = 0.035; crown.scale.z = 1.1;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.114, 0.03, 18), new THREE.MeshStandardMaterial({ color: 0xa3201b, roughness: 0.6 }));
      band.position.y = -0.005; band.scale.z = 1.1;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.008, 14, 1, false, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.3 }));
      brim.position.set(0, -0.016, 0.1); brim.scale.set(1.3, 1, 1);
      g.add(crown, band, brim);
      g.position.y = 0.02;
    }
    g.position.add(new THREE.Vector3(0, 0.105 * s, 0.006)); g.scale.setScalar(s * 1.02);
    head.add(g);
  }

  lightbar(kind) {
    const g = new THREE.Group();
    const red = new THREE.MeshBasicMaterial({ color: 0xff2020 }), blue = new THREE.MeshBasicMaterial({ color: 0x2050ff });
    const w = kind === 'car' ? 0.55 : 0.12;
    const a = new THREE.Mesh(new THREE.BoxGeometry(w, kind === 'car' ? 0.09 : 0.07, kind === 'car' ? 0.2 : 0.07), red);
    const b = new THREE.Mesh(a.geometry, blue);
    a.position.x = w / 2 + 0.01; b.position.x = -w / 2 - 0.01;
    g.add(a, b);
    g.userData = { red, blue };
    return g;
  }

  // biển chữ "TUẦN TRA" (hư cấu) dán hai bên / sau xe
  plate(w, h) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const c = cv.getContext('2d');
    c.fillStyle = '#1d4fa8'; c.fillRect(0, 0, 256, 64);
    c.fillStyle = '#fff'; c.font = 'bold 40px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('TUẦN TRA', 128, 34);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
  }

  async spawn(kind) {
    const g = this.g, P = this.spawnPoint();
    if (!P) return;
    const S = SPEC[kind];
    const U = { kind, S, x: P.x, z: P.z, y: 0, yaw: P.yaw, v: 6, steer: 0, lean: 0, len: S.len, hw: S.hw, crew: [], state: 'drive', loading: true, path: null, pathT: 0, stuck: 0, rev: 0, t: 0 };
    this.units.push(U); this.stats.spawned++;
    const made = await g.pop.vm.make(S.model, Math.random, { color: 0xffffff });
    U.obj = made.root; U.wheels = made.wheels; U.meta = made.meta; U.len = made.meta.length || S.len;
    U.obj.rotation.order = 'YXZ';
    const lb = U.bar = this.lightbar(kind);
    if (kind === 'car') {
      lb.position.set(0, 1.52, -0.25);
      for (const sd of [1, -1]) { const p = this.plate(1.3, 0.3); p.position.set(sd * (S.hw + 0.005), 0.72, 0); p.rotation.y = sd * Math.PI / 2; U.obj.add(p); }
    } else {
      lb.position.set(0, 1.18, -0.78);
      const p = this.plate(0.36, 0.09); p.position.set(0, 0.86, -0.98); p.rotation.y = Math.PI; U.obj.add(p);
    }
    U.obj.add(lb);
    this.group.add(U.obj);
    // tổ công tác
    for (let i = 0; i < S.crew; i++) {
      const id = g.pop.cast.pick({ gender: 'M', cat: ['nguoi_lon', 'thanh_nien', 'trung_nien', 'van_phong'], notDesc: /soóc|short|ba lỗ|cộc tay|ngắn tay|lửng|mũ|nón/ })
        || g.pop.cast.pick({ gender: 'M', cat: ['nguoi_lon', 'thanh_nien', 'trung_nien', 'van_phong'] });
      if (!id) continue;
      const b = await g.pop.cast.body(id);
      if (U.dead) { g.pop.cast.release(b); return; }
      b.info = g.pop.cast.info(id);
      this.dress(b, kind === 'moto');
      const O = { body: b, unit: U, x: U.x, z: U.z, y: 0, yaw: 0, hp: 100, mode: 'ride', atkCd: 0, atkT: 0, t: 0, seat: i };
      if (kind === 'moto') {
        const seat = U.meta.seat || [0, 0.8, 0.25];
        b.root.position.set(0, seat[1] - 0.8, -seat[2]); b.play('ride', 0);
        U.obj.add(b.root);
      }
      U.crew.push(O);
    }
    U.loading = false;
    if (U.leave) this.despawn(U);
  }

  // điểm trên đường cách 70–115 m, ưu tiên sau lưng camera (không hiện ra trước mắt)
  spawnPoint() {
    const g = this.g, p = g.ctrl.pos, net = g.pop.net, cam = g.camera;
    const fx = -Math.sin(g.cam.yaw), fz = -Math.cos(g.cam.yaw);
    const out = [];
    for (const e of net.edges.values()) {
      if (e.rank > 5) continue;
      for (let k = 0; k < e.px.length - 1; k++) {
        const x = (e.px[k] + e.px[k + 1]) / 2, z = (e.pz[k] + e.pz[k + 1]) / 2, d = Math.hypot(x - p.x, z - p.z);
        if (d < 65 || d > 120) continue;
        const back = ((x - p.x) * fx + (z - p.z) * fz) / d;
        out.push({ x, z, yaw: Math.atan2(p.x - x, p.z - z), w: back < 0.2 ? 3 : 1 });
      }
    }
    if (!out.length) return null;
    let s = Math.random() * out.reduce((a, o) => a + o.w, 0);
    for (const o of out) { s -= o.w; if (s <= 0) return o; }
    return out[0];
  }

  despawn(U) {
    U.dead = true;
    for (const O of U.crew) this.releaseOfficer(O);
    U.crew = [];
    U.obj?.removeFromParent();
    this.units = this.units.filter((q) => q !== U);
  }

  releaseOfficer(O) {
    this.officers = this.officers.filter((q) => q !== O);
    this.g.pop.cast.release(O.body);
  }

  vehicles() { return this.units.filter((U) => !U.loading && U.obj).map((U) => { U.hx = Math.sin(U.yaw); U.hz = Math.cos(U.yaw); return U; }); }

  // ------------------------------------------------------------------ đường ngắn nhất trên mạng đường (bỏ qua một chiều)
  nearestNode(x, z) {
    let best = null, bd = 1e9;
    for (const n of this.g.pop.net.nodes.values()) { if (!n.edges.length) continue; const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
    return best;
  }

  route(U, tx, tz) {
    const net = this.g.pop.net;
    const A = this.nearestNode(U.x, U.z), B = this.nearestNode(tx, tz);
    if (!A || !B || A === B) return [[tx, tz]];
    const dist = new Map([[A.id, 0]]), prev = new Map(), open = [[Math.hypot(A.x - B.x, A.z - B.z), A.id]];
    let it = 0;
    while (open.length && it++ < 2500) {
      let bi = 0; for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;
      const [, u] = open.splice(bi, 1)[0];
      if (u === B.id) break;
      const N = net.nodes.get(u), du = dist.get(u);
      for (const id of N.edges) {
        const e = net.edges.get(id); if (!e) continue;
        const w = e.a === u ? e.b : e.a, W = net.nodes.get(w); if (!W) continue;
        const nd = du + e.len;
        if (nd < (dist.get(w) ?? Infinity)) { dist.set(w, nd); prev.set(w, [u, e]); open.push([nd + Math.hypot(W.x - B.x, W.z - B.z), w]); }
      }
    }
    if (!prev.has(B.id)) return [[tx, tz]];
    const segs = [];
    let v = B.id;
    while (prev.has(v)) { const [u, e] = prev.get(v); segs.unshift([e, e.a === u ? 1 : -1]); v = u; }
    const pts = [];
    for (const [e, d] of segs) {
      const n = e.px.length;
      for (let k = 1; k < n; k++) { const i = d > 0 ? k : n - 1 - k; pts.push([e.px[i], e.pz[i]]); }
    }
    pts.push([tx, tz]);
    this.stats.path++;
    return pts;
  }

  los(x, z, y, px, pz, py) {
    const dx = px - x, dz = pz - z, dy = py - y, d = Math.hypot(dx, dz, dy);
    if (d < 1) return true;
    const t = this.g.col.raycast(x, y, z, dx / d, dy / d, dz / d, d, (o) => o.data !== 'tree' && o.data !== 'water');
    return t >= d - 0.5;
  }

  // ------------------------------------------------------------------ mỗi khung
  update(dt) {
    const g = this.g;
    if (!g.pop) return;
    this.t += dt;
    const D = g.drive, pc = g.ctrl.pos;
    const pl = D?.active ? { x: D.car.x, z: D.car.z, v: Math.abs(D.car.v), car: D.car } : { x: pc.x, z: pc.z, v: g.ctrl.speed, car: null };
    // báo tin của người dân tới chậm vài giây
    for (const r of this.reports) { r.t -= dt; if (r.t <= 0) { this.stats.reports++; this.raise(r.add, r.cap, r.why, false); } }
    this.reports = this.reports.filter((r) => r.t > 0);
    // có công an nào nhìn thấy người chơi không
    this.seen = false;
    if (this.wanted) {
      const range = 50 + this.wanted * 12;
      for (const U of this.units) if (!U.loading && !U.leave && Math.hypot(U.x - pl.x, U.z - pl.z) < range && this.los(U.x, U.z, 1.3, pl.x, pl.z, 1.3)) { this.seen = true; break; }
      if (!this.seen) for (const O of this.officers) if (O.mode !== 'down' && Math.hypot(O.x - pl.x, O.z - pl.z) < range * 0.7 && this.los(O.x, O.z, 1.6, pl.x, pl.z, 1.3)) { this.seen = true; break; }
      if (this.seen) this.seenNow();
      else {
        this.evade += dt;
        if (this.evade > 10 + this.wanted * 4) this.clear('escape');
      }
      // điều thêm xe theo số sao
      const [nm, nc] = UNITS[this.wanted];
      const live = this.units.filter((U) => !U.leave);
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = 3;
        const mk = live.filter((U) => U.kind === 'moto').length, kc = live.filter((U) => U.kind === 'car').length;
        if (mk < nm) this.spawn('moto'); else if (kc < nc) this.spawn('car');
      }
    }
    // xe
    for (const U of [...this.units]) {
      if (U.dead || U.loading || !U.obj) continue;
      U.t += dt;
      const d = Math.hypot(U.x - pc.x, U.z - pc.z);
      if (U.leave && (d > 110 || U.t > 60)) { this.despawn(U); continue; }
      if (U.state === 'drive') this.drive(U, dt, pl);
      else if (U.state === 'parked') { U.v = 0; if (U.crew.every((O) => O.mode === 'aboard') ) this.remount(U); }
      this.place(U, dt);
    }
    for (const O of [...this.officers]) if (!O.body.released) this.foot(O, dt, pl); // bắt giữ giữa vòng lặp có thể đã giải phóng
    this.sirenUpdate(dt);
    this.drawHUD();
  }

  drive(U, dt, pl) {
    const g = this.g, S = U.S, col = g.col;
    // mục tiêu: người chơi (thấy) / chỗ thấy lần cuối + lục tìm (không thấy) / đi khỏi (hết truy nã)
    let tx, tz;
    if (U.leave) { tx = U.x + Math.sin(U.yaw) * 50; tz = U.z + Math.cos(U.yaw) * 50; }
    else if (this.seen || !this.last) { tx = pl.x; tz = pl.z; }
    else {
      U.search ||= { x: this.last.x, z: this.last.z, t: 0 };
      U.search.t -= dt;
      if (U.search.t <= 0 || Math.hypot(U.search.x - U.x, U.search.z - U.z) < 8) { const a = Math.random() * TAU, r = 15 + Math.random() * 30; U.search = { x: this.last.x + Math.cos(a) * r, z: this.last.z + Math.sin(a) * r, t: 8 }; }
      tx = U.search.x; tz = U.search.z;
    }
    if (this.seen) U.search = null;
    const dd = Math.hypot(tx - U.x, tz - U.z);
    // đường đi: thẳng nếu gần và không vướng, không thì theo mạng đường
    U.pathT -= dt;
    const direct = dd < 28 && this.los(U.x, U.z, 0.9, tx, tz, 0.9);
    if (!direct && !U.leave && (U.pathT <= 0 || !U.path?.length)) { U.path = this.route(U, tx, tz); U.pathT = 2.5; }
    let wx = tx, wz = tz;
    if (!direct && !U.leave && U.path?.length) {
      while (U.path.length > 1 && Math.hypot(U.path[0][0] - U.x, U.path[0][1] - U.z) < 7) U.path.shift();
      [wx, wz] = U.path[0];
    }
    // tới gần người chơi: dừng, xuống xe
    const near = Math.hypot(pl.x - U.x, pl.z - U.z);
    const stopR = U.kind === 'car' ? 9 : 7;
    let want = S.vmax;
    if (!U.leave && this.wanted && near < stopR + 8) want = Math.max(0, (near - stopR) * 1.6 + (pl.car ? Math.min(pl.v, 12) : 0));
    if (!U.leave && this.wanted && near < stopR && (!pl.car || pl.v < 3)) { this.dismount(U); return; }
    let diff = wrap(Math.atan2(wx - U.x, wz - U.z) - U.yaw);
    if (U.rev > 0) { U.rev -= dt; diff = -diff; want = -4; }
    if (Math.abs(diff) > 1.2 && U.rev <= 0) want = Math.min(want, 6);
    const goal = Math.max(-S.steer, Math.min(S.steer, (U.rev > 0 ? -1 : 1) * diff * 1.6));
    U.steer += (goal - U.steer) * Math.min(1, dt * 6);
    if (U.v < want) U.v = Math.min(want, U.v + S.acc * dt); else U.v = Math.max(want, U.v - S.brake * dt);
    const yr = U.v / S.wb * Math.tan(U.steer);
    U.yaw = wrap(U.yaw + yr * dt);
    if (U.kind === 'moto') U.lean += (Math.max(-0.4, Math.min(0.4, -yr * U.v * 0.06)) - U.lean) * Math.min(1, dt * 5);
    const hx = Math.sin(U.yaw), hz = Math.cos(U.yaw);
    const x0 = U.x, z0 = U.z;
    U.x += hx * U.v * dt; U.z += hz * U.v * dt;
    // va tường / xe khác / người
    const circ = U.kind === 'moto' ? [[0.55, 0.3], [-0.5, 0.3]] : [[U.len / 2 - U.hw, U.hw], [0, U.hw], [-(U.len / 2 - U.hw), U.hw]];
    for (const [a, r] of circ) {
      const cx = U.x + hx * a, cz = U.z + hz * a, q = col.pushOut(cx, cz, r, 0.3, 1.3);
      U.x += q.x - cx; U.z += q.z - cz;
    }
    const others = [...(g.pop.traffic.list), ...this.units.filter((q) => q !== U && q.obj), ...(g.drive?.car ? [g.drive.car] : []), ...(g.drive?.mine ? [g.drive.mine] : [])];
    for (const O of others) {
      if (O.loading || !O.obj) continue;
      if ((O.x - U.x) ** 2 + (O.z - U.z) ** 2 > 64) continue;
      for (const [a, r] of circ) {
        const p = { x: U.x + hx * a, z: U.z + hz * a }, x1 = p.x, z1 = p.z;
        boxPush(p, O, r);
        if (p.x !== x1 || p.z !== z1) { U.x += p.x - x1; U.z += p.z - z1; U.v *= 0.9; if (O.state === 'drive') O.v = Math.min(O.v, 0.5); break; }
      }
    }
    const peds = g.pop.peds;
    for (const P of peds.list) {
      if (P.loading || P.dead || P.mode === 'down') continue;
      const dx = P.x - U.x, dz = P.z - U.z, dpp = Math.hypot(dx, dz);
      if (dpp < U.len / 2 + 0.4 && dpp > 1e-3) { P.x = U.x + dx / dpp * (U.len / 2 + 0.45); P.z = U.z + dz / dpp * (U.len / 2 + 0.45); }
    }
    // kẹt: lùi ra rồi đi tiếp; kẹt lâu và xa thì đổi chỗ xuất hiện
    const moved = Math.hypot(U.x - x0, U.z - z0);
    if (want > 2 && moved < 0.6 * dt) U.stuck += dt; else U.stuck = Math.max(0, U.stuck - dt);
    if (U.stuck > 1.2 && U.rev <= 0) { U.rev = 1.2; U.stuck = 0; U.unstick = (U.unstick || 0) + 1; }
    if (U.unstick > 4 && near > 45) { const P = this.spawnPoint(); if (P) Object.assign(U, { x: P.x, z: P.z, yaw: P.yaw, unstick: 0, path: null }); }
    const gy = col.groundAt(U.x, U.z, 0.3, U.y + 0.35, 0).y;
    U.y += (gy - U.y) * Math.min(1, dt * 12);
    // hô loa
    if (!U.leave && near < 25 && this.seen && (U.sayT = (U.sayT ?? 2) - dt) <= 0) { U.sayT = 5 + Math.random() * 3; this.speak(U.crew[0], pl.car ? LINES.stopCar : LINES.chase, U); }
  }

  place(U, dt) {
    const o = U.obj;
    o.position.set(U.x, U.y, U.z);
    o.rotation.set(0, U.yaw, U.kind === 'moto' ? U.lean : 0);
    for (const w of U.wheels || []) w.rotation.x += U.v * dt / (U.meta?.r || 0.32);
    // đèn xoay đỏ / xanh
    const ph = (this.t * 4) % 2 < 1, L = U.bar.userData;
    const on = !U.leave || U.state === 'drive';
    L.red.color.setHex(on && ph ? 0xff2020 : 0x401010); L.blue.color.setHex(on && !ph ? 0x3060ff : 0x101840);
    for (const O of U.crew) if (O.mode === 'ride') O.body.update(dt, 10, true);
  }

  dismount(U) {
    U.state = 'parked'; U.v = 0; this.stats.dismounts++;
    const c = Math.cos(U.yaw), s = Math.sin(U.yaw);
    U.crew.forEach((O, i) => {
      const side = i % 2 ? -1 : 1, lx = (U.hw + 0.6) * side;
      O.x = U.x + lx * c; O.z = U.z - lx * s; O.y = U.y; O.yaw = U.yaw;
      O.body.root.removeFromParent(); O.body.root.position.set(O.x, O.y, O.z); O.body.root.rotation.set(0, O.yaw, 0);
      this.group.add(O.body.root);
      O.mode = this.wanted ? 'chase' : 'return';
      O.body.play('run', 0.2);
      this.officers.push(O);
    });
    this.speak(U.crew[0], LINES.arrest);
  }

  remount(U) {
    for (const O of U.crew) {
      this.officers = this.officers.filter((q) => q !== O);
      if (U.kind === 'moto') { const seat = U.meta.seat || [0, 0.8, 0.25]; O.body.root.position.set(0, seat[1] - 0.8, -seat[2]); O.body.root.rotation.set(0, 0, 0); U.obj.add(O.body.root); O.body.play('ride', 0.2); }
      else O.body.root.removeFromParent();
      O.mode = 'ride';
    }
    U.state = 'drive'; U.path = null;
  }

  // ------------------------------------------------------------------ công an chạy bộ
  foot(O, dt, pl) {
    const g = this.g, col = g.col, pc = g.ctrl.pos, b = O.body;
    const dx = pc.x - O.x, dz = pc.z - O.z, d = Math.hypot(dx, dz);
    O.t += dt;
    const moveTo = (tx, tz, v) => {
      const ex = tx - O.x, ez = tz - O.z, e = Math.hypot(ex, ez) || 1;
      O.x += ex / e * v * dt; O.z += ez / e * v * dt; O.yaw = Math.atan2(ex, ez);
      const q = col.pushOut(O.x, O.z, 0.28, O.y + 0.2, O.y + 1.5); O.x = q.x; O.z = q.z;
      boxPushAll(O, this.units, 0.3);
    };
    if (O.mode === 'down') {
      O.downT -= dt;
      if (O.downT <= 0) { O.hp = 70; O.mode = this.wanted ? 'chase' : 'return'; b.play('run', 0.3); }
    } else if (O.mode === 'return' || (O.mode === 'chase' && (!this.wanted || (pl.car && pl.v > 5)))) {
      // về xe (hết truy nã / người chơi phóng xe đi)
      O.mode = 'return';
      if (this.wanted && !(pl.car && pl.v > 5) && d < 25) O.mode = 'chase';
      const U = O.unit, ud = Math.hypot(U.x - O.x, U.z - O.z);
      if (ud < U.hw + 1.1) { O.mode = 'aboard'; b.root.visible = U.kind === 'moto'; b.play('idle', 0.2); }
      else { moveTo(U.x, U.z, 3.6); b.play('run', 0.2); }
    } else if (O.mode === 'chase') {
      if (pl.car) {
        // người chơi ngồi trên xe đứng yên: lôi ra
        if (d < pl.car.hw + 1.4 && pl.v < 3) { this.speak(O, LINES.stopCar); g.drive.car.v = 0; g.drive.exit(true); g.hud.toast('Công an lôi bạn ra khỏi xe!', 2); }
        else { moveTo(pl.x, pl.z, 4.4); b.play('run', 0.2); }
      } else if (d > 1.15) {
        moveTo(pc.x, pc.z, d > 3 ? 4.3 : 1.8); b.play(d > 3 ? 'run' : 'walk', 0.2, d > 3 ? 1 : 1.2);
        O.near = 0;
      } else {
        // áp sát: ít sao thì khoá tay nếu người chơi không chạy; nhiều sao / chống cự thì dùi cui
        O.yaw = Math.atan2(dx, dz);
        O.near = (O.near || 0) + dt;
        const calm = g.ctrl.speed < 1.2 && g.ctrl.state !== 'attack';
        if ((this.wanted <= 2 && calm && O.near > 1.1) || g.stats.health < 30 + (this.wanted <= 2 ? 10 : 0) && O.near > 0.6) { this.arrest(); return; }
        O.atkCd -= dt;
        if (O.atkT > 0) {
          const t0 = O.atkT; O.atkT -= dt;
          if (t0 > 0.3 && O.atkT <= 0.3 && d < 1.3) { this.stats.batons++; g.onHitPlayer?.({ amount: 5 + this.wanted * 1.6, x: O.x, z: O.z, kind: 'punch' }); }
          if (O.atkT <= 0) b.play('guard', 0.15);
        } else if (O.atkCd <= 0 && (this.wanted >= 3 || O.resisted)) {
          b.play('punch', 0.08); O.atkT = 0.6; O.atkCd = 1.1 + Math.random() * 0.6;
          if (Math.random() < 0.3) this.speak(O, LINES.arrest);
        } else if (O.atkT <= 0) b.play('guard', 0.2);
      }
    } else if (O.mode === 'hit') {
      O.hitT -= dt; if (O.hitT <= 0) { O.mode = 'chase'; b.play('guard', 0.2); }
    }
    if (O.mode === 'aboard') { b.root.visible = false; return; }
    const gy = g.pop.peds.groundY ? g.pop.peds.groundY(O.x, O.z) : 0.15;
    O.y += (gy - O.y) * Math.min(1, dt * 12);
    b.root.position.set(O.x, O.y + 0.02, O.z);
    let dy = O.yaw - b.root.rotation.y; dy -= Math.round(dy / TAU) * TAU;
    b.root.rotation.y += dy * Math.min(1, dt * 10);
    b.update(dt, Math.hypot(O.x - g.camera.position.x, O.z - g.camera.position.z), true);
  }

  // người chơi đánh trúng công an
  strike({ x, z, power = 11, kind }) {
    let best = null, bd = 1.2;
    for (const O of this.officers) { if (O.mode === 'down' || O.mode === 'aboard') continue; const d = Math.hypot(O.x - x, O.z - z); if (d < bd) { bd = d; best = O; } }
    if (!best) return false;
    const O = best;
    O.hp -= power * 2; O.resisted = true; this.stats.officerHits++;
    this.g.voice?.punch(O.x, O.z, kind);
    this.g.voice?.grunt({ id: O.body.id, male: true, x: O.x, z: O.z }, true);
    for (const Q of this.officers) Q.resisted = true;
    if (O.hp <= 0) { O.mode = 'down'; O.downT = 12; O.body.play('down', 0.08); this.stats.officerDowns++; }
    else { O.mode = 'hit'; O.hitT = 0.45; O.body.play('hit', 0.06); if (Math.random() < 0.5) this.speak(O, LINES.hit); }
    this.crime({ kind: 'danh_cong_an', x, z });
    return true;
  }

  speak(O, list, U) {
    if (!O) return;
    // một lúc chỉ một người hô (tránh bong bóng chồng nhau)
    const now = performance.now();
    if (now < (this.sayUntil || 0)) return;
    this.sayUntil = now + 2600;
    const t = pick(list);
    const g = this.g, at = O.mode === 'ride' && U ? U : O;
    const P = O.mode === 'ride' && U ? { body: { root: U.obj, info: { height: 1.5 } }, get x() { return U.x; }, get y() { return U.y; }, get z() { return U.z; }, mode: 'x' } : O;
    g.pop.peds.life.bub.show(P, t, 2.4, 'angry');
    g.voice?.say(t, { id: O.body.id, male: true, x: at.x, z: at.z }, 'angry');
  }

  // ------------------------------------------------------------------ bị bắt
  arrest() {
    const g = this.g, S = g.stats, stars = this.wanted;
    this.stats.arrests++;
    const fine = 300000 * stars;
    let paid = Math.min(S.money, fine); S.money -= paid;
    const fromBank = Math.min(S.bank, fine - paid); S.bank -= fromBank; paid += fromBank;
    const D = g.drive;
    let car = '';
    if (D?.active) { D.car.v = 0; D.exit(true); }
    if (D?.mine?.stolen) { D.mine.obj.removeFromParent(); D.mine = null; car = ' Xe cướp bị tịch thu.'; }
    for (const U of [...this.units]) this.despawn(U);
    this.officers.length = 0;
    this.wanted = 0; this.reports.length = 0; this.last = null;
    // đưa về đồn (hư cấu) gần chỗ xuất phát
    const [x, z] = g.city.findFree(this.station.x, this.station.z);
    g.ctrl.place(x, 0.05, z, this.station.yaw);
    g.cam.first = true;
    const el = document.getElementById('busted');
    if (el) {
      el.querySelector('p').textContent = `Nộp phạt ${paid.toLocaleString('vi-VN')} ₫.${car} Bạn được thả ở trụ sở công an phường.`;
      el.hidden = false; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
      clearTimeout(this.bustT); this.bustT = setTimeout(() => { el.hidden = true; }, 4200);
    }
    g.bus.emit('arrested', { stars, paid });
  }

  get station() { return this._st || { x: 140, z: -44, yaw: 0 }; }
  set station(s) { this._st = s; }

  // ------------------------------------------------------------------ còi hụ
  sirenUpdate() {
    const A = this.g.audio, c = A?.ctx;
    if (!c || c.state !== 'running') return;
    if (!this.siren) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 700;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.45;
      const lg = c.createGain(); lg.gain.value = 330;
      lfo.connect(lg).connect(o.frequency);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
      const g = c.createGain(); g.gain.value = 0;
      o.connect(lp).connect(g).connect(A.master);
      o.start(); lfo.start();
      this.siren = { o, lfo, g };
    }
    const L = A.L;
    let k = 0;
    if (L) for (const U of this.units) if (!U.loading && (!U.leave || U.state === 'drive')) k = Math.max(k, 1 / (1 + Math.hypot(U.x - L.x, U.z - L.z) / 12));
    const t = c.currentTime;
    this.siren.g.gain.setTargetAtTime(A.muted ? 0 : Math.min(0.14, k * 0.16) * A.vol, t, 0.3);
    this.siren.lfo.frequency.setTargetAtTime(this.wanted >= 3 ? 1.6 : 0.45, t, 0.5);
  }

  // ------------------------------------------------------------------ HUD sao + bản đồ
  drawHUD() {
    if (!this.el) return;
    const w = this.wanted;
    const key = w + '|' + (w && !this.seen ? 1 : 0);
    if (key !== this.hudKey) {
      this.hudKey = key;
      this.el.innerHTML = w ? [1, 2, 3, 4, 5].map((i) => `<i class="${i <= w ? 'on' : ''}">★</i>`).join('') : '';
      this.el.classList.toggle('flash', !!w && !this.seen);
    }
    this.g.maps.police = this.units.filter((U) => !U.loading).map((U) => ({ x: U.x, z: U.z })).concat(this.officers.filter((O) => O.mode !== 'aboard').map((O) => ({ x: O.x, z: O.z, foot: true })));
    this.g.maps.search = w && !this.seen && this.last ? { x: this.last.x, z: this.last.z, r: 40, left: Math.max(0, 10 + w * 4 - this.evade) } : null;
  }

  pushOut(pos) { boxPushAll(pos, this.units, 0.35); }

  obstacles(out) {
    for (const U of this.units) if (!U.loading && U.obj) out.push({ x: U.x, z: U.z, hx: Math.sin(U.yaw), hz: Math.cos(U.yaw), hw: U.hw, len: U.len, v: Math.max(0, U.v) });
    return out;
  }

  reset() { for (const U of [...this.units]) this.despawn(U); this.officers.length = 0; this.wanted = 0; this.reports.length = 0; this.last = null; }

  report() {
    return { wanted: this.wanted, seen: this.seen, evade: +this.evade.toFixed(1), units: this.units.map((U) => `${U.kind}:${U.state}${U.leave ? '/leave' : ''}:${Math.round(Math.hypot(U.x - this.g.ctrl.pos.x, U.z - this.g.ctrl.pos.z))}m:${Math.round(U.v * 3.6)}kmh`), officers: this.officers.map((O) => O.mode), stats: this.stats };
  }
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
function boxPushAll(pos, units, r) { for (const U of units) if (!U.loading && U.obj && (U.x - pos.x) ** 2 + (U.z - pos.z) ** 2 < 36) boxPush(pos, { x: U.x, z: U.z, yaw: U.yaw, len: U.len, hw: U.hw }, r); }
