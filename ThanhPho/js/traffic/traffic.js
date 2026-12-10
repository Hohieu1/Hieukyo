// AI giao thông: xe máy, ô tô, taxi, xe công nghệ, xe tải, xe buýt chạy theo mạng lưới đường thật.
// - Chạy bên phải theo hướng đi (Việt Nam), xe máy sát lề / len lỏi, ô tô giữa làn; đường một chiều trải đều mặt đường.
// - Giữ khoảng cách theo mô hình IDM (tăng / giảm tốc mượt), nhìn phía trước theo hình hộp: xe khác, người đi bộ, người chơi.
// - Dừng đèn đỏ ở vạch dừng (lùi khỏi nút giao), qua nút giao bằng đường cong rẽ, không đi lên vỉa hè.
// - Xe buýt ghé điểm dừng bên phải, mở cửa, khách lên / xuống (do PedSystem xử lý người).
// - Mật độ theo giờ trong ngày; chỉ tạo xe quanh người chơi, xe xa thì cập nhật thưa / gỡ bỏ.
import * as THREE from 'three';
import { Crowd } from './crowd.js';
import { pointAt, RANK_SPEED } from './roadnet.js';
import { lightState } from './signals.js';
import { MOTOS } from './vehicles.js';

const _p = {}, _q = {};
const TAU = Math.PI * 2;

// mật độ theo giờ (0–1), cao điểm sáng 7–9 h, chiều 17–19 h
export function density(h) {
  const P = [0.12, 0.08, 0.06, 0.06, 0.1, 0.25, 0.55, 0.95, 1, 0.8, 0.7, 0.72, 0.7, 0.65, 0.68, 0.72, 0.8, 0.98, 1, 0.85, 0.7, 0.55, 0.4, 0.22];
  const i = Math.floor(h) % 24, t = h - Math.floor(h);
  return P[i] * (1 - t) + P[(i + 1) % 24] * t;
}

const KIND = {
  moto: { len: 1.9, hw: 0.38, amax: 2.6, b: 4.5, s0: 0.9, T: 0.7, vf: 0.82, maxRank: 5 },
  car: { len: 4.5, hw: 0.92, amax: 2.0, b: 4, s0: 2.0, T: 1.1, vf: 1, maxRank: 4 },
  truck: { len: 5.4, hw: 1.0, amax: 1.4, b: 3.5, s0: 2.4, T: 1.3, vf: 0.85, maxRank: 3 },
  bus: { len: 10.5, hw: 1.25, amax: 1.1, b: 3, s0: 2.6, T: 1.4, vf: 0.75, maxRank: 3 },
};
const ROUTES = ['09  Bờ Hồ – Cầu Giấy', '18  Long Biên – Kim Mã', '36  Bờ Hồ – Linh Đàm', '14  Bờ Hồ – Cổ Nhuế', '31  Hoàng Mai – Bách Khoa'];

// chọn cạnh đường theo trọng số (đường to, dài có nhiều xe hơn)
function pickW(arr, rng) {
  let t = 0;
  for (const c of arr) t += c.wt || 1;
  let r = rng() * t;
  for (const c of arr) { r -= c.wt || 1; if (r <= 0) return c; }
  return arr[arr.length - 1];
}

export class Traffic {
  constructor(ctx) {
    this.ctx = ctx;           // { scene, net, vm, lib, cast, rng }
    this.list = [];
    this.t = 0;
    this.nextId = 1;
    this.cand = []; this.candAt = { x: 1e9, z: 1e9, v: -1 };
    this.busCount = 0;
    this.horns = [];           // còi chờ bộ âm thanh phát
    this.stats = { spawned: 0, despawned: 0 };
    this.spawning = 0;
    this.crowd = new Crowd(this, ctx.low ? { kits: 6, cap: 90 } : { kits: 12, cap: 220 });
  }

  // ---- chọn chỗ sinh xe: cạnh đường trong vành [r0, r1] quanh người chơi
  candidates(px, pz) {
    const net = this.ctx.net;
    if (Math.hypot(px - this.candAt.x, pz - this.candAt.z) < 40 && this.candAt.v === net.version) return this.cand;
    const out = [];
    for (const e of net.edges.values()) {
      if (e.rank > 5 || e.len < 14) continue;
      const m = (e.px.length >> 1);
      const d = Math.hypot(e.px[m] - px, e.pz[m] - pz);
      if (d < 260) out.push({ e, d, wt: e.len * Math.max(3, e.w) * (e.rank <= 2 ? 1.6 : e.rank === 3 ? 1.25 : 1) });
    }
    // độ đông của khu: tổng mặt đường (dài × rộng, đường lớn nặng hơn) trong 200 m quanh người chơi
    let area = 0;
    for (const c of out) if (c.d < 200) area += c.wt;
    this.area = area; this.busy = area / 30000;
    this.cand = out; this.candAt = { x: px, z: pz, v: net.version };
    return out;
  }

  laneFor(V, e) {
    const half = e.w / 2, r = V.laneR;
    if (V.kind === 'bus') return e.one ? half - 1.6 : Math.max(1.4, half - 1.6);
    if (e.one) {
      if (V.kind === 'moto') return half - 0.7 - r * Math.max(0.5, e.w * 0.55);
      const lanes = Math.max(1, Math.floor((e.w - 1) / 3.2));
      const k = Math.floor(r * lanes);
      return -half + 0.5 + (e.w - 1) * (k + 0.5) / lanes;
    }
    if (V.kind === 'moto') return Math.max(0.7, half - 0.75 - r * Math.min(2.6, half * 0.55));
    return Math.min(Math.max(1.35, half * 0.45 + (r - 0.5) * 0.6), Math.max(1.35, half - 1.1));
  }

  async spawn(kind, { model, near = false, role = null, passenger = null, px, pz, view } = {}) {
    const { net, vm, rng } = this.ctx;
    const K = KIND[kind];
    const cand0 = this.candidates(px, pz);
    const cand = cand0.filter((c) => c.e.rank <= K.maxRank && (kind !== 'bus' || c.e.rank <= 3) &&
      (near ? c.d > 18 && c.d < 140 : c.d > 60 && c.d < (kind === 'moto' ? 200 : 240)));
    if (!cand.length) return null;
    // xe buýt: xuất hiện phía trước một điểm dừng gần người chơi (đúng chiều có điểm dừng bên phải)
    let busAt = null;
    if (kind === 'bus') {
      const st = net.stops.filter((q) => q.bound && Math.hypot(q.x - px, q.z - pz) < 320 && Math.hypot(q.x - px, q.z - pz) > 30)
        .map((q) => [q, net.edges.get(q.edge)]).filter(([q, e]) => e && e.rank <= 3 && !(e.one && q.side < 0));
      // ưu tiên điểm dừng đang có người chờ (có nhà chờ)
      const withSpot = st.filter(([q]) => q.spot);
      const pool = withSpot.length ? withSpot : st;
      if (pool.length) {
        const [q, e] = pool[Math.floor(rng() * pool.length)];
        const dir = q.side > 0 ? 1 : -1, sAlong = dir > 0 ? q.s : e.len - q.s;
        busAt = { e, dir, s: Math.max(4, sAlong - 70) };
      }
    }
    for (let tries = 0; tries < 8; tries++) {
      const c = busAt ? { e: busAt.e, d: 100 } : pickW(cand, rng);
      const e = c.e;
      const dir = busAt ? busAt.dir : e.one ? 1 : rng() < 0.5 ? 1 : -1;
      const s = busAt ? busAt.s : 6 + rng() * Math.max(0.1, e.len - 22);
      pointAt(e, dir > 0 ? s : e.len - s, _p);
      // tránh hiện ra ngay trước mắt (trừ lúc mới vào game)
      if (!near && !busAt && view && view(_p.x, _p.z) && Math.hypot(_p.x - px, _p.z - pz) < 110) continue;
      if (this.list.some((V) => Math.hypot(V.x - _p.x, V.z - _p.z) < (kind === 'moto' ? 4 : 9))) continue;
      const name = model || (kind === 'moto' ? MOTOS[Math.floor(rng() * MOTOS.length)] : kind === 'bus' ? 'bus' : kind === 'truck' ? 'truck' : ['car_family', 'car_family', 'car_taxi', 'car_ride'][Math.floor(rng() * 4)]);
      const ledText = kind === 'bus' ? ROUTES[Math.floor(rng() * ROUTES.length)] : null;
      const V = {
        id: this.nextId++, kind, name, K, e, dir, s, v: RANK_SPEED[e.rank] * K.vf * 0.6, laneR: rng(), lat: 0, latGoal: 0,
        x: _p.x, z: _p.z, yaw: 0, lean: 0, state: 'drive', stuck: 0, riders: [], role, route: ledText, visited: new Set(), dwell: 0, door: 0,
        jit: 0.85 + rng() * 0.3, loading: true,
      };
      V.lat = V.latGoal = this.laneFor(V, e);
      V.len = K.len; V.hw = K.hw;
      this.list.push(V);
      this.stats.spawned++;
      this.place(V);
      const made = await vm.make(name, rng, { ledText });
      if (V.dead) return null;
      Object.assign(V, { obj: made.root, wheels: made.wheels, doors: made.doors, meta: made.meta });
      V.len = made.meta.length || K.len;
      V.obj.rotation.order = 'YXZ';
      this.ctx.scene.add(V.obj);
      if (kind === 'moto' && (role === 'driver_green' || role === 'driver_yellow')) this.ctx.addMount?.(V);
      if (kind === 'moto') await this.mountRiders(V, role, passenger);
      V.loading = false;
      this.place(V);
      return V;
    }
    return null;
  }

  // xe xuất phát từ chỗ đỗ (tài xế vừa đón khách): đặt đúng cạnh / vị trí / người
  async spawnAt({ e, dir, s, model, role, driverId, passengerId, color }) {
    const { vm, rng } = this.ctx;
    const K = KIND.moto;
    const V = {
      id: this.nextId++, kind: 'moto', name: model, K, e, dir, s, v: 0, laneR: 0.1, lat: 0, latGoal: 0, x: 0, z: 0, yaw: 0, lean: 0,
      state: 'drive', stuck: 0, riders: [], role, visited: new Set(), dwell: 0, door: 0, jit: 1, loading: true, len: K.len, hw: K.hw,
    };
    V.lat = e.w / 2 - 0.6; V.latGoal = this.laneFor(V, e);
    this.list.push(V); this.stats.spawned++;
    this.place(V);
    V.yaw = Math.atan2(V.hx, V.hz);
    const made = await vm.make(model, rng, { color });
    if (V.dead) return null;
    Object.assign(V, { obj: made.root, wheels: made.wheels, doors: made.doors, meta: made.meta });
    V.obj.rotation.order = 'YXZ';
    if (role === 'driver_green' || role === 'driver_yellow') this.ctx.addMount?.(V);
    this.ctx.scene.add(V.obj);
    await this.mountRiders(V, role, passengerId || true, driverId);
    V.loading = false;
    return V;
  }

  // người lái + người ngồi sau (xe máy): lấy từ thư viện 200 người
  async mountRiders(V, role, passenger, driverId, exact = false) {
    const { cast } = this.ctx;
    const id = driverId || cast.pick(role ? { role } : { rider: true });
    if (!id) return;
    const seat = V.meta.seat || [0, 0.8, 0.25], seat2 = V.meta.seat2 || [0, 0.86, 0.5];
    const body = await cast.body(id);
    if (V.dead) { cast.release(body); return; }
    body.play('ride', 0);
    body.root.position.set(0, seat[1] - 0.8, -seat[2]);
    this.ctx.helmetize?.(body);
    V.obj.add(body.root);
    V.riders.push(body);
    if (passenger || (!role && !exact && this.ctx.rng() < 0.28)) {
      const pid = typeof passenger === 'string' ? passenger : cast.pick({ rider: true, not: id });
      if (!pid) return;
      const pb = await cast.body(pid);
      if (V.dead) { cast.release(pb); return; }
      pb.play('ride_pass', 0);
      this.ctx.helmetize?.(pb);
      pb.root.position.set(0, seat2[1] - 0.86, -seat2[2]);
      V.obj.add(pb.root);
      V.riders.push(pb);
    }
  }

  // xe máy nền: đặt ngay (không phải nạp gì), dùng một bộ đã ép sẵn
  spawnLite(px, pz, view, near) {
    const { rng } = this.ctx;
    const K = KIND.moto;
    const cand = this.candidates(px, pz).filter((c) => c.e.rank <= K.maxRank && (near ? c.d < 220 : c.d > 50 && c.d < 230));
    if (!cand.length) return false;
    for (let tries = 0; tries < 6; tries++) {
      const c = pickW(cand, rng), e = c.e;
      const dir = e.one ? 1 : rng() < 0.5 ? 1 : -1;
      const s = 4 + rng() * Math.max(0.1, e.len - 20);     // không sinh giữa vạch dừng và nút giao
      pointAt(e, dir > 0 ? s : e.len - s, _p);
      const d = Math.hypot(_p.x - px, _p.z - pz);
      if (!near && view && view(_p.x, _p.z) && d < 90) continue;
      if (d < 35) continue;
      if (this.list.some((V) => Math.abs(V.x - _p.x) < 3.2 && Math.abs(V.z - _p.z) < 3.2)) continue;
      const t = this.crowd.take();
      if (!t) return false;
      const V = {
        id: this.nextId++, kind: 'moto', name: t.kit.name, K, e, dir, s, v: RANK_SPEED[e.rank] * K.vf * 0.7, laneR: rng(), lat: 0, latGoal: 0,
        x: _p.x, z: _p.z, yaw: 0, lean: 0, state: 'drive', stuck: 0, riders: [], role: null, visited: new Set(), dwell: 0, door: 0,
        jit: 0.85 + rng() * 0.3, loading: false, len: K.len, hw: K.hw, wheels: [], doors: [], meta: {}, kit: t.kit, lite: t,
      };
      V.lat = V.latGoal = this.laneFor(V, e);
      this.list.push(V);
      this.place(V);
      V.yaw = Math.atan2(V.hx, V.hz);
      return true;
    }
    return false;
  }

  // xe nền tới gần: dựng xe đầy đủ với đúng mẫu, màu và người lái của bộ đó, rồi mới thay hình
  async upgrade(V) {
    V.upgrading = true;
    const { vm, rng } = this.ctx;
    const made = await vm.make(V.kit.name, rng, { color: V.kit.color });
    if (V.dead) { V.upgrading = false; return; }
    const obj = made.root;
    obj.rotation.order = 'YXZ';
    const tmp = { obj, meta: made.meta, riders: [], dead: false };
    await this.mountRiders(tmp, null, V.kit.pid || false, V.kit.did, true);
    if (V.dead) { for (const b of tmp.riders) this.ctx.cast.release(b); V.upgrading = false; return; }
    Object.assign(V, { obj, wheels: made.wheels, doors: made.doors, meta: made.meta, riders: tmp.riders });
    obj.position.set(V.x, 0, V.z); obj.rotation.set(0, V.yaw, V.lean);
    this.ctx.scene.add(obj);
    this.crowd.release(V);
    V.upgrading = false;
  }

  // xe đầy đủ (vốn là xe nền) đã đi xa: trả về dạng xe nền
  downgrade(V) {
    const k = V.kit;
    if (!k.free.length) return;
    if (V.obj) V.obj.removeFromParent();
    for (const b of V.riders) this.ctx.cast.release(b);
    Object.assign(V, { obj: null, riders: [], wheels: [], doors: [], lite: { kit: k, slot: k.free.pop() } });
  }

  remove(V) {
    V.dead = true;
    this.crowd.release(V);
    if (V.obj) V.obj.removeFromParent();
    for (const b of V.riders) this.ctx.cast.release(b);
    V.riders = [];
    if (V.kind === 'bus') this.busCount--;
    this.stats.despawned++;
  }

  // ---- vị trí trên làn: điểm trên tâm đường + lệch phải
  place(V) {
    if (V.state === 'turn') {
      const T = V.turn, u = Math.min(1, V.s / T.len), w = 1 - u;
      const x = w * w * T.x0 + 2 * w * u * T.x1 + u * u * T.x2, z = w * w * T.z0 + 2 * w * u * T.z1 + u * u * T.z2;
      const dx = 2 * w * (T.x1 - T.x0) + 2 * u * (T.x2 - T.x1), dz = 2 * w * (T.z1 - T.z0) + 2 * u * (T.z2 - T.z1);
      V.x = x; V.z = z; V.hx = dx; V.hz = dz;
    } else {
      const e = V.e;
      pointAt(e, V.dir > 0 ? V.s : e.len - V.s, _p);
      const dx = _p.dx * V.dir, dz = _p.dz * V.dir;
      V.x = _p.x - dz * V.lat; V.z = _p.z + dx * V.lat;
      V.hx = dx; V.hz = dz;
    }
  }

  // nút cuối của cạnh theo hướng đi
  endNode(V) { return V.dir > 0 ? V.e.b : V.e.a; }

  // xe buýt: lập lộ trình tới điểm dừng gần người chơi nhất chưa ghé (điểm dừng phải ở bên phải chiều đi)
  planBus(V) {
    const { net } = this.ctx;
    const n = this.endNode(V);
    const P = this.player || { x: V.x, z: V.z };
    const stops = net.stops.filter((st) => st.bound && !V.visited.has(st) && Math.hypot(st.x - P.x, st.z - P.z) < 320)
      .sort((a, b) => (b.spot ? 1 : 0) - (a.spot ? 1 : 0) || Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z));
    for (const st of stops.slice(0, 4)) {
      const e = net.edges.get(st.edge);
      if (!e || e.rank > 3) continue;
      const dir = st.side > 0 ? 1 : -1;
      if (e.one && dir < 0) continue;
      if (e === V.e && dir === V.dir) continue;
      const r = net.route(n, e, dir, 3);
      if (r) { V.plan = r; return; }
    }
    V.plan = null;
  }

  chooseNext(V) {
    const { net, rng } = this.ctx;
    const n = this.endNode(V);
    if (V.kind === 'bus') {
      if (!V.plan || !V.plan.length) this.planBus(V);
      if (V.plan && V.plan.length) {
        const [e, d] = V.plan[0];
        if ((d > 0 ? e.a : e.b) === n) { V.plan.shift(); return [e, d]; }
        V.plan = null;
      }
    }
    let ex = net.exits(n, V.K.maxRank).filter(([e]) => e.id !== V.e.id && e.len > 3);
    if (V.kind === 'bus') { const b = ex.filter(([e]) => e.rank <= 3); if (b.length) ex = b; }
    if (!ex.length) {
      // ngõ cụt / hết dữ liệu: quay đầu nếu đường hai chiều
      if (!V.e.one) return [V.e, -V.dir];
      return null;
    }
    let tot = 0;
    const W = ex.map(([e, d]) => {
      let w = 1 / (1 + Math.abs(e.rank - V.e.rank));
      if (e.rank <= 3) w *= 1.4;
      if (V.kind === 'bus' && e.stops.length) w *= 3;
      const N = net.nodes.get(d > 0 ? e.b : e.a);
      if (!N || !N.edges.length) w *= 0.05;
      tot += w; return w;
    });
    let r = rng() * tot;
    for (let k = 0; k < ex.length; k++) { r -= W[k]; if (r <= 0) return ex[k]; }
    return ex[ex.length - 1];
  }

  // bắt đầu đường cong qua nút giao sang cạnh kế tiếp
  startTurn(V, obs = null, dt = 1 / 30) {
    const nx = V.pend || this.chooseNext(V);
    if (!nx) return false;
    V.pend = nx;
    const [e2, d2] = nx;
    const net = this.ctx.net;
    const n = this.endNode(V);
    const back2 = Math.min(e2.len * 0.4, net.stopBack(n, e2.id));
    let lat2 = this.laneFor(V, e2);
    pointAt(e2, d2 > 0 ? back2 : e2.len - back2, _q);
    const dx2 = _q.dx * d2, dz2 = _q.dz * d2;
    // chỗ đáp xuống cạnh mới đang có xe đứng: xe máy tìm khe bên cạnh, không có khe thì chờ ở vạch (không đè lên hàng xe)
    if (obs && (V.turnWait || 0) < 8) {
      const half = e2.w / 2, lo = e2.one ? -half + V.hw + 0.2 : 0.4, hi = half - V.hw - 0.2;
      const tries = V.kind === 'moto' ? [0, -0.9, 0.9, -1.8, 1.8, -2.7] : [0];
      let ok = false;
      for (const dl of tries) {
        const la = lat2 + dl;
        if (dl && (la < lo || la > hi)) continue;
        const xx = _q.x - dz2 * la, zz = _q.z + dx2 * la;
        let free = true;
        for (const o of obs) {
          if (!o.V || o.V === V) continue;
          // xe khác đang rẽ vào cùng chỗ đáp (đã "giữ chỗ")
          const OT = o.V.state === 'turn' && o.V.turn;
          if (OT && OT.e === e2 && OT.dir === d2 && Math.abs(OT.lat - la) < V.hw + o.hw + 0.12) { free = false; break; }
          const rx = o.x - xx, rz = o.z - zz;
          if (rx * rx + rz * rz > 100) continue;
          const fd = Math.abs(rx * dx2 + rz * dz2), ld = Math.abs(-rx * dz2 + rz * dx2);
          if (fd < (V.len + o.len) / 2 + 0.4 && ld < V.hw + o.hw + 0.12 && o.v < 2) { free = false; break; }
        }
        if (free) { lat2 = la; ok = true; break; }
      }
      if (!ok) { V.turnWait = (V.turnWait || 0) + dt; return 'wait'; }
    }
    const x2 = _q.x - dz2 * lat2, z2 = _q.z + dx2 * lat2;
    V.turnWait = 0; V.pend = null;
    const x0 = V.x, z0 = V.z, dx0 = V.hx, dz0 = V.hz;
    const D = Math.hypot(x2 - x0, z2 - z0);
    if (e2.id === V.e.id) {
      // quay đầu: cung rộng
      const k = Math.max(3, D);
      V.turn = { x0, z0, x1: x0 + dx0 * k - dz0 * 0, z1: z0 + dz0 * k, x2, z2 };
    } else {
      // điểm điều khiển: giao của hai tia (nếu hợp lý), không thì trung điểm đẩy theo hướng
      const den = dx0 * dz2 - dz0 * dx2;
      let x1, z1;
      if (Math.abs(den) > 0.15) {
        const t = ((x2 - x0) * dz2 - (z2 - z0) * dx2) / den;
        if (t > 0 && t < D * 1.5) { x1 = x0 + dx0 * t; z1 = z0 + dz0 * t; }
      }
      if (x1 === undefined) { x1 = (x0 + x2) / 2 + dx0 * D * 0.25; z1 = (z0 + z2) / 2 + dz0 * D * 0.25; }
      V.turn = { x0, z0, x1, z1, x2, z2 };
    }
    const T = V.turn;
    // độ dài gần đúng của đường cong
    let L = 0, px = T.x0, pz = T.z0;
    for (let k = 1; k <= 8; k++) {
      const u = k / 8, w = 1 - u;
      const x = w * w * T.x0 + 2 * w * u * T.x1 + u * u * T.x2, z = w * w * T.z0 + 2 * w * u * T.z1 + u * u * T.z2;
      L += Math.hypot(x - px, z - pz); px = x; pz = z;
    }
    T.len = Math.max(0.5, L);
    T.e = e2; T.dir = d2; T.s = back2; T.lat = lat2;
    V.state = 'turn'; V.s = 0;
    return true;
  }

  // dịch ngang thêm d (m) có đụng xe / người bên cạnh không
  sideFree(V, d, obs) {
    const fx = V.hx, fz = V.hz, sg = Math.sign(d);
    for (const o of obs) {
      if (o.V === V || (V.ghost > 0 && o.V)) continue;
      const rx = o.x - V.x, rz = o.z - V.z;
      if (rx * rx + rz * rz > 64) continue;
      const fd = rx * fx + rz * fz, ld = -rx * fz + rz * fx;
      const ofx = o.hx || 0, ofz = o.hz || 0, al = Math.abs(ofx * fx + ofz * fz);
      const ohw = o.r != null ? o.r : o.hw * al + (o.len / 2) * (1 - al);
      const ohl = o.r != null ? o.r : (o.len / 2) * al + o.hw * (1 - al);
      if (Math.abs(fd) > V.len / 2 + ohl + 0.15) continue;
      if (ld * sg <= 0) continue;                                // ở phía bên kia
      if (Math.abs(ld - d) < V.hw + ohw + 0.08) return false;
    }
    return true;
  }

  // ---- khoảng trống phía trước (m) và tốc độ vật phía trước
  gapAhead(V, obs) {
    const fx = V.hx, fz = V.hz;
    let gap = 60, lv = 0, who = null;
    const look = 8 + V.v * 3;
    for (const o of obs) {
      if (o.V === V) continue;
      if (V.ghost > 0 && o.V) continue;          // đang gỡ kẹt: bỏ qua xe khác vài giây
      const rx = o.x - V.x, rz = o.z - V.z;
      const fd = rx * fx + rz * fz;
      if (fd <= 0 || fd > look) continue;
      const ld = -rx * fz + rz * fx;
      const ofx = o.hx || 0, ofz = o.hz || 0;
      const al = Math.abs(ofx * fx + ofz * fz);                 // 1 = cùng hướng
      const ohw = o.r != null ? o.r : o.hw * al + (o.len / 2) * (1 - al);
      const ohl = o.r != null ? o.r : (o.len / 2) * al + o.hw * (1 - al);
      if (Math.abs(ld) > V.hw + ohw + (V.kind === 'moto' ? 0.25 : 0.45)) continue;
      const g = fd - V.len / 2 - ohl;
      if (g < gap) { gap = g; lv = o.v ? o.v * (ofx * fx + ofz * fz) : 0; who = o; }
    }
    V.blk = who;
    return [gap, lv];
  }

  update(dt, { px, pz, hour, view, vis, obstacles, camX, camZ }) {
    this.t += dt;
    this.player = { x: px, z: pz };
    const { net, rng } = this.ctx;
    // ---- số lượng mong muốn
    const dens = density(hour);
    const low = this.ctx.low;
    // số xe theo giờ và theo khu (phố đông trung tâm kín xe, khu thưa đường ít xe)
    this.candidates(px, pz);
    const area = this.area || 15000, k = 0.3 + 0.7 * dens;
    const want = Math.round(Math.min(low ? 24 : 40, Math.max(8, area / (low ? 1100 : 700))) * k);
    // xe máy nền (vẽ hàng loạt): làm phố đông kín xe theo khu và theo giờ
    if (this.t > 1.5) this.crowd.grow(MOTOS);
    const wantLite = Math.round(Math.min(this.crowd.cap, area / (low ? 330 : 150)) * k);
    for (let n = 0; n < 6 && this.crowd.count() < wantLite; n++) if (!this.spawnLite(px, pz, view, this.t < 8)) break;
    const wantBus = dens > 0.2 && this.t > 4 ? 1 : 0;      // chờ nhà chờ xe buýt dựng xong
    const live = this.list.reduce((n, V) => n + (V.kit ? 0 : 1), 0);
    if (this.spawning < 6 && live < want) {
      this.spawning++;
      const first = this.t < 3;
      const r = rng();
      let kind = r < 0.76 ? 'moto' : r < 0.94 ? 'car' : 'truck';
      if (this.busCount < wantBus) { kind = 'bus'; this.busCount++; }
      let role = null;
      if (kind === 'moto') { const q = rng(); role = q < 0.12 ? 'driver_green' : q < 0.22 ? 'driver_yellow' : q < 0.27 ? 'xe_om' : null; }
      this.spawn(kind, { near: first, px, pz, view, role, passenger: role && rng() < 0.45 }).then((V) => { if (!V && kind === 'bus') this.busCount--; }).finally(() => this.spawning--);
    }
    // ---- vật cản: xe + người (đi bộ dưới lòng đường) + người chơi
    const obs = [];
    for (const V of this.list) if (!V.loading) obs.push({ V, x: V.x, z: V.z, hx: V.hx, hz: V.hz, hw: V.hw, len: V.len, v: V.v });
    for (const o of obstacles) obs.push(o);

    for (let i = this.list.length - 1; i >= 0; i--) {
      const V = this.list[i];
      const d = Math.hypot(V.x - px, V.z - pz);
      if (d > (V.kind === 'bus' ? 480 : V.kind === 'moto' ? 240 : 290) || (V.stuck > 30 && d > 45) || V.lost) { this.remove(V); this.list.splice(i, 1); continue; }
      if (V.loading) continue;
      this.drive(V, dt, obs, net, rng);
      // hình
      const o = V.obj;
      const yaw = Math.atan2(V.hx, V.hz);
      let dy = yaw - V.yaw; dy -= Math.round(dy / TAU) * TAU;
      V.yaw += dy * Math.min(1, dt * 10);
      if (V.kind === 'moto') {
        const yr = dy / Math.max(dt, 1e-3) * 0.1;
        V.lean += (Math.max(-0.35, Math.min(0.35, -yr * V.v * 0.05)) - V.lean) * Math.min(1, dt * 4);
      }
      const dc = Math.hypot(V.x - camX, V.z - camZ);
      if (V.lite) {
        this.crowd.draw(V, dc < 230 && vis(V.x, V.z, 2));
        if (dc < 50 && !V.upgrading) this.upgrade(V);
        continue;
      }
      if (V.kit && !V.role && dc > 90 && !V.upgrading) { this.downgrade(V); continue; }
      o.position.set(V.x, 0, V.z);
      o.rotation.set(0, V.yaw, V.lean);
      o.visible = dc < (V.kind === 'moto' ? 170 : 260) && vis(V.x, V.z, V.len / 2 + 1.5);
      if (o.visible && dc < 70) for (const w of V.wheels) w.rotation.x += V.v * dt / (V.meta.r || 0.32);
      if (V.doors.length) this.animDoors(V, dt);
      for (const b of V.riders) b.update(dt, dc, o.visible);
    }
  }

  drive(V, dt, obs, net, rng) {
    const K = V.K;
    const e = V.e;
    let v0 = (V.state === 'turn' ? Math.min(RANK_SPEED[e.rank], RANK_SPEED[V.turn.e.rank]) * 0.55 : RANK_SPEED[e.rank]) * K.vf * V.jit;
    let [gap, lv] = this.gapAhead(V, obs);
    // ---- đèn đỏ / vạch dừng
    if (V.state === 'drive') {
      const n = this.endNode(V);
      const back = Math.min(e.len * 0.4, net.stopBack(n, e.id));     // trùng điểm chuyển cạnh
      const toEnd = e.len - back - V.s;
      const L = V.dir > 0 ? e.lb : e.la;
      if (L) {
        const light = net.lights.get(L[0]);
        if (light) {
          const st = lightState(light, L[1], this.t);
          const stopD = toEnd - V.len / 2 - 0.5;
          const canStop = stopD > V.v * V.v / (2 * 5);
          // vàng: quyết định một lần (dừng nếu kịp phanh êm, không thì đi tiếp), không đổi ý giữa chừng
          if (st === 'y' && V.yDec == null) V.yDec = canStop ? 'stop' : 'go';
          if (st === 'g') V.yDec = null;
          if (((st === 'r' && V.yDec !== 'go') || (st === 'y' && V.yDec === 'stop')) && stopD > -1.5) { if (stopD < gap) { gap = Math.max(0, stopD); lv = 0; V.atRed = stopD < 25; } }
          else V.atRed = false;
          // vừa xanh: xe đầu hàng chưa đi thì xe sau bấm còi giục (thói quen phố Hà Nội)
          if (V.prevLight === 'r' && st === 'g' && stopD < 30 && this.ctx.rng() < 0.3) V.hornIn = 0.6 + this.ctx.rng() * 1.2;
          V.prevLight = st;
        }
      }
      // xe buýt: ghé điểm dừng ở bên phải
      if (V.kind === 'bus') this.busStop(V, e);
      if (V.stopAt != null) { const g = V.stopAt - V.s - V.len / 2 + K.s0 - 0.3; if (g < gap) { gap = Math.max(0, g); lv = 0; } }
      // xe máy: len sang bên khi bị chắn
      if (V.kind === 'moto' && gap < 6 && V.v < 4 && rng() < dt * 2) {
        const half = e.w / 2, tryLat = V.latGoal + (rng() < 0.5 ? -1.1 : 1.1);
        const lo = e.one ? -half + 0.6 : 0.5, hi = half - 0.5;
        if (tryLat > lo && tryLat < hi && this.sideFree(V, tryLat - V.lat, obs)) V.latGoal = tryLat;
      }
      // vật cản đứng yên (người chơi / người đứng dưới lòng đường) quá 2,5 s: lách sang bên có chỗ, rồi về làn
      const B = V.blk;
      if (B && B.r != null && V.stuck > 2.5 && !V.dodge) {
        const rx = B.x - V.x, rz = B.z - V.z, ld = -rx * V.hz + rz * V.hx;
        const need = V.hw + B.r + 0.5;
        const half = e.w / 2, lo = -half + V.hw + 0.3, hi = half - V.hw - 0.3;
        const left = V.lat + ld - need, right = V.lat + ld + need;     // hai vị trí lách
        const cand = [right, left].filter((x) => x >= lo && x <= hi).sort((a, b) => Math.abs(a - V.lat) - Math.abs(b - V.lat));
        if (cand.length) { V.latGoal = cand[0]; V.dodge = 6; }
      }
      if (V.dodge) { V.dodge -= dt; if (V.dodge <= 0) { V.dodge = 0; V.latGoal = this.laneFor(V, e); } }
      // dịch ngang: chậm khi xe gần đứng yên (không trượt ngang tại chỗ), và chỉ khi bên đó trống
      let step = (V.latGoal - V.lat) * Math.min(1, dt * (V.dodge ? 2.5 : 1.5));
      const lim = (0.12 + 0.3 * V.v) * dt;
      step = Math.max(-lim, Math.min(lim, step));
      if (Math.abs(step) > 1e-4) {
        if (this.sideFree(V, step, obs)) { V.lat += step; V.sideBlk = 0; }
        else if ((V.sideBlk = (V.sideBlk || 0) + dt) > 1.5 && !V.dodge) { V.latGoal = V.lat; V.sideBlk = 0; }
      }
    }
    // ---- gỡ kẹt giữa các xe: đối đầu thì cùng né phải; khoá nhau lâu thì xe số nhỏ hơn đi trước
    if (V.ghost > 0) V.ghost -= dt;
    const O = V.blk && V.blk.V;
    if (O && V.stuck > 3) {
      const opp = V.hx * O.hx + V.hz * O.hz < -0.5;
      if (opp && V.state === 'drive' && !V.dodge) { V.latGoal = Math.min(e.w / 2 - V.hw - 0.1, V.lat + 1.2); V.dodge = 5; }
      const mutual = O.blk && O.blk.V === V;
      if ((mutual && V.stuck > 8 && V.id < O.id) || V.stuck > 22) { V.ghost = 2.5; V.stuck = 0; }
    }
    // ---- IDM
    const v = V.v, dv = v - lv;
    const sStar = K.s0 + Math.max(0, v * K.T + v * dv / (2 * Math.sqrt(K.amax * K.b)));
    let a = K.amax * (1 - Math.pow(v / Math.max(0.5, v0), 4) - Math.pow(sStar / Math.max(0.05, gap), 2));
    a = Math.max(-9, Math.min(K.amax, a));
    V.v = Math.max(0, v + a * dt);
    if (gap < 0.05) V.v = 0;
    V.stuck = V.v < 0.3 && V.state !== 'dwell' ? V.stuck + dt : 0;
    this.hornLogic(V, dt, gap, rng);
    // kẹt lâu ở nút giao: nhích qua (tránh khoá chéo)
    if (V.stuck > 8 && V.state === 'turn') V.v = 1.2;
    if (V.state === 'dwell') { V.v = 0; V.dwell -= dt; if (V.dwell <= 0) { V.state = 'drive'; V.stopAt = null; } }
    V.s += V.v * dt;
    // ---- chuyển cạnh
    if (V.state === 'drive') {
      const n = this.endNode(V);
      const back = Math.min(e.len * 0.4, net.stopBack(n, e.id));
      if (V.s >= e.len - back) {
        this.place(V);
        const r = this.startTurn(V, obs, dt);
        if (r === 'wait') { V.s = e.len - back; V.v = 0; }        // chỗ ra bên kia nút còn kẹt: chờ ở vạch
        else if (!r) { V.lost = true; return; }
      }
    } else if (V.state === 'turn' && V.s >= V.turn.len) {
      const T = V.turn;
      V.e = T.e; V.dir = T.dir; V.s = T.s; V.lat = V.latGoal = T.lat; V.state = 'drive'; V.yDec = null;
      V.laneR = V.kind === 'moto' ? rng() : V.laneR;
      V.latGoal = this.laneFor(V, V.e);
    }
    this.place(V);
  }

  // còi: người chơi / người đi bộ chắn đường, xe trước đứng im khi đèn xanh, giục lúc đèn vừa xanh, len lách
  hornLogic(V, dt, gap, rng) {
    V.hornCd = (V.hornCd || 0) - dt;
    let want = 0;
    if (V.hornIn != null) { V.hornIn -= dt; if (V.hornIn <= 0) { V.hornIn = null; want = 2; } }
    const B = V.blk;
    if (B && V.hornCd <= 0 && gap < 6) {
      if (B.pl && (V.stuck > 0.8 || V.v > 2)) want = V.stuck > 4 ? 3 : 2;               // người chơi chắn
      else if (B.r != null && !B.pl && V.stuck > 1.5 && rng() < dt * 0.8) want = 1;     // người đi bộ dưới đường
      else if (B.V && !V.atRed && B.V.v < 0.3 && V.stuck > 3 && rng() < dt * 0.5) want = 2; // xe trước đứng im
    }
    if (!want && V.kind === 'moto' && V.v > 4 && gap < 8 && V.hornCd <= 0 && rng() < dt * 0.06) want = 1;  // xin vượt
    if (!want || V.hornCd > 0) return;
    V.hornCd = 2.5 + rng() * 3;
    this.stats.horns = (this.stats.horns || 0) + 1;
    this.horns.push({ x: V.x, z: V.z, kind: V.kind, beeps: V.kind === 'moto' ? Math.min(3, want + (rng() < 0.4 ? 1 : 0)) : Math.min(2, want), long: V.stuck > 6 });
    if (this.horns.length > 12) this.horns.shift();
  }

  // xe đang dừng đèn đỏ / xếp hàng ở mỗi nút có đèn (đo ùn nhẹ)
  queues() {
    let red = 0, queued = 0, moving = 0, maxQ = 0;
    const by = new Map();
    for (const V of this.list) {
      if (V.loading) continue;
      if (V.v > 0.5) { moving++; continue; }
      if (V.atRed) red++;
      if (V.state === 'drive' && (V.atRed || (V.blk && V.blk.V && V.blk.V.v < 0.5))) {
        queued++;
        const k = V.e.id + ':' + V.dir;
        const q = (by.get(k) || 0) + 1; by.set(k, q); maxQ = Math.max(maxQ, q);
      }
    }
    return { red, queued, moving, maxQ };
  }

  busStop(V, e) {
    if (V.stopAt != null || V.state !== 'drive') return;
    for (const st of e.stops) {
      if (V.visited.has(st)) continue;
      const right = (V.dir > 0 && st.side > 0) || (V.dir < 0 && st.side < 0);
      if (!right) continue;
      const sAlong = V.dir > 0 ? st.s : e.len - st.s;
      if (sAlong - V.s > 4 && sAlong - V.s < 70) {
        V.stopAt = sAlong + V.len / 2 - 1; V.stopInfo = st;
        V.latGoal = Math.max(1.4, e.w / 2 - 1.35);
        return;
      }
    }
  }

  // đến điểm dừng: dừng 12 s, mở cửa, báo cho người chờ
  animDoors(V, dt) {
    if (V.state === 'drive' && V.stopAt != null && V.v < 0.05 && V.stopAt - V.s - V.len / 2 < 1.5) {
      V.state = 'dwell'; V.dwell = 12; V.visited.add(V.stopInfo); V.plan = null;
      this.ctx.onBusStop?.(V, V.stopInfo);
    }
    const open = V.state === 'dwell' && V.dwell > 1.6 && V.dwell < 11.4;
    V.door += ((open ? 1 : 0) - V.door) * Math.min(1, dt * 3);
    for (const d of V.doors) {
      const sgn = d.k ? -1 : 1;
      d.o.position.x = d.x - 0.09 * Math.min(1, V.door * 3);
      d.o.position.z = d.z + sgn * 0.5 * V.door;
    }
  }

  // vị trí cửa xe buýt (toạ độ thế giới) để người lên / xuống
  doorWorld(V, which = 'door_m') {
    const m = V.meta.doors?.[which];
    if (!m) return { x: V.x, z: V.z };
    const lx = m[0] - 0.9, lz = -m[1];
    const c = Math.cos(V.yaw), s = Math.sin(V.yaw);
    return { x: V.x + lx * c + lz * s, z: V.z - lx * s + lz * c };
  }

  // đẩy người chơi ra khỏi thân xe (hộp xoay)
  pushOut(pos, r = 0.35) {
    for (const V of this.list) {
      if (V.loading) continue;
      const rx = pos.x - V.x, rz = pos.z - V.z;
      if (rx * rx + rz * rz > 64) continue;
      const fx = V.hx, fz = V.hz;
      const lf = rx * fx + rz * fz, ll = -rx * fz + rz * fx;
      const hl = V.len / 2 + r, hw = V.hw + r;
      if (Math.abs(lf) < hl && Math.abs(ll) < hw) {
        const pf = hl - Math.abs(lf), pl = hw - Math.abs(ll);
        if (pl < pf) { const d = Math.sign(ll || 1) * pl; pos.x += -fz * d; pos.z += fx * d; }
        else { const d = Math.sign(lf || 1) * pf; pos.x += fx * d; pos.z += fz * d; }
      }
    }
  }

  count(kind) { return this.list.filter((V) => !V.loading && (!kind || V.kind === kind)).length; }
}
