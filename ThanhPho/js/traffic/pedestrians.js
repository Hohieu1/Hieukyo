// AI người đi bộ + hoạt động đường phố + tài xế chờ khách.
// Người đi bộ: chỉ đi trên vỉa hè (đoạn đi bộ dựng từ bản đồ, đã tránh nhà / nước / lòng đường),
//   rẽ ở góc phố, sang đường ở vạch qua đường cạnh nút giao: có đèn thì chờ đèn đỏ cho xe, không đèn thì chờ khoảng trống;
//   tránh nhau (lệch sang phải / chậm lại), bị đẩy khỏi vật cản (cây, cột, xe đỗ) bằng hệ va chạm của thành phố.
// Hoạt động: ngồi quán trà đá, xếp hàng mua bánh mì, đứng xem hàng ở cửa tiệm, chờ xe buýt (lên / xuống xe).
// Tài xế: xe công nghệ áo xanh lá (giá đỡ điện thoại), xe công nghệ áo vàng-đen, xe ôm truyền thống — ba loại riêng,
//   chờ ở lề đường, nói chuyện / vẫy khách, đón khách rồi chạy vào dòng xe.
import * as THREE from 'three';
import { pointAt } from './roadnet.js';
import { lightState, lightLeft } from './signals.js';
import { density } from './traffic.js';
import { stool, teaTable, teaSign, iceBox, umbrella, handCup, banhMiCart, busShelter, phoneMount, zebra } from './streetprops.js';
import { SEAT_H } from '../people/library.js';
import { Life, ACT } from './life.js';

const _p = {};
const FOOT_LIFT = 0.035;
const DRIVER = {
  driver_green: { label: 'tài xế xe công nghệ (áo xanh lá)', clip: 'bike_phone', mount: true, models: ['moto_vision', 'moto_airblade', 'moto_wave', 'moto_lead'] },
  driver_yellow: { label: 'tài xế xe công nghệ (áo vàng-đen)', clip: 'bike_phone', mount: true, models: ['moto_vision', 'moto_airblade', 'moto_sirius'] },
  xe_om: { label: 'xe ôm', clip: 'bike_rest', mount: false, models: ['moto_wave', 'moto_sirius', 'moto_wave'] },
};
const LINES = {
  xe_om: ['Xe ôm không em? Đi đâu anh chở!', 'Đi đâu đấy? Lên xe anh chở đi, rẻ thôi!', 'Xe ôm đây, đi Bờ Hồ, Phố cổ không?'],
  driver_green: ['(đang xem ứng dụng đặt xe)', 'Chờ khách đặt cuốc thôi…'],
  driver_yellow: ['(đang xem ứng dụng đặt xe)', 'Có cuốc mới rồi!'],
};

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

export class Pedestrians {
  constructor(ctx) {
    this.ctx = ctx;           // { scene, net, vm, cast, city, col, rng, traffic, low, say }
    this.list = [];
    this.spots = [];
    this.zebras = new Map();
    this.t = 0;
    this.spawning = 0;
    this.spotAt = { x: 1e9, z: 1e9, v: -1 };
    this.stats = { boarded: 0, alighted: 0, crossed: 0, pickups: 0 };
    this.group = new THREE.Group();
    ctx.scene.add(this.group);
    this.hour = 9;
    this.life = new Life(this);
  }

  // ------------------------------------------------------------ tạo người
  async makeBody(f) {
    const id = this.ctx.cast.pick(f);
    if (!id) return null;
    return this.ctx.cast.body(id);
  }

  walkStyle(P) {
    const info = this.ctx.cast.info(P.body.id);
    const old = info.cat === 'cao_tuoi';
    P.speed = old ? 0.75 + this.ctx.rng() * 0.2 : 1.15 + this.ctx.rng() * 0.35;
    P.clip = old ? 'walk_old' : 'walk';
  }

  nearWalks(px, pz, r0, r1) {
    const out = [];
    for (const W of this.ctx.net.walks.values()) {
      const m = W.px.length >> 1;
      const d = Math.hypot(W.px[m] - px, W.pz[m] - pz);
      if (d > r0 && d < r1 && W.len > 6) out.push(W);
    }
    return out;
  }

  async spawnWalker(px, pz, view, near) {
    const { rng } = this.ctx;
    const ws = this.nearWalks(px, pz, near ? 6 : 55, near ? 75 : 120);
    if (!ws.length) return null;
    for (let tries = 0; tries < 6; tries++) {
      const W = ws[Math.floor(rng() * ws.length)];
      const s = rng() * W.len;
      pointAt(W, s, _p);
      if (!near && view(_p.x, _p.z) && Math.hypot(_p.x - px, _p.z - pz) < 100) continue;
      const P = { mode: 'walk', W, s, dirW: rng() < 0.5 ? 1 : -1, off: 0.2 + rng() * 0.5, adj: 0, x: _p.x, z: _p.z, y: 0.15, yaw: 0, v: 0, loading: true };
      this.list.push(P);
      // ai ra phố lúc này: theo lịch sinh hoạt của từng nhóm người
      const cat = this.life.pickCat(this.hour);
      const b = await this.makeBody({ cat });
      if (!b || P.dead) { if (b) this.ctx.cast.release(b); P.dead = true; return null; }
      P.body = b; this.walkStyle(P);
      this.life.assign(P, this.hour);
      b.play(P.clip, 0, P.speed / 1.3);
      this.group.add(b.root);
      P.loading = false;
      // đi cùng bạn bè / người nhà (1–2 người cùng lứa)
      if (rng() < (ACT[P.act]?.group || 0) && this.list.length < 40) {
        const n = rng() < 0.6 ? 1 : 2, mem = [];
        const same = P.cat === 'cao_tuoi' ? ['cao_tuoi', 'trung_nien'] : P.cat === 'hoc_sinh' ? ['hoc_sinh'] : [P.cat, 'thanh_nien', 'nguoi_lon', 'tu_do'];
        for (let k = 0; k < n; k++) {
          const Q = { mode: 'follow', x: P.x + (k ? -0.7 : 0.7), z: P.z, y: 0.15, yaw: 0, v: 0, loading: true, off: P.off, adj: 0 };
          this.list.push(Q);
          const bq = await this.makeBody({ cat: same, not: P.body.id });
          if (!bq || Q.dead || P.dead) { if (bq) this.ctx.cast.release(bq); Q.dead = true; continue; }
          Q.body = bq; this.walkStyle(Q); this.life.assign(Q, this.hour); Q.act = P.act;
          bq.play(Q.clip, 0, Q.speed / 1.3); this.group.add(bq.root);
          Q.loading = false; mem.push(Q);
        }
        if (mem.length && !P.dead) this.life.makeGroup(P, mem);
      }
      return P;
    }
    return null;
  }

  // nhận một thân người có sẵn (vd. người lái bị lôi khỏi xe) thành người đi bộ ở (x, z)
  adopt(body, x, z, yaw = 0) {
    body.root.removeFromParent();
    body.root.position.set(x, 0.05, z); body.root.rotation.set(0, yaw, 0); body.root.scale.setScalar(body.root.scale.x || 1);
    const P = { mode: 'down', x, z, y: 0.05, yaw, v: 0, off: 0.3, adj: 0, loading: false, body };
    this.walkStyle(P);
    this.life.assign(P, this.hour);
    this.group.add(body.root);
    this.list.push(P);
    return P;
  }

  removePed(P) {
    this.dropCup(P);
    P.dead = true;
    if (P.slot) P.slot.ped = null;
    if (P.body) this.ctx.cast.release(P.body);
  }

  // ------------------------------------------------------------ điểm hoạt động
  // điểm vỉa hè gần (x,z) nhất + hướng ra phía nhà (ngược phía lòng đường)
  sidewalkNear(x, z, R = 30) {
    let best = null;
    for (const W of this.ctx.net.walks.values()) {
      const dx0 = W.px[0] - x, dz0 = W.pz[0] - z;
      if (Math.abs(dx0) > R + W.len || Math.abs(dz0) > R + W.len) continue;
      for (let k = 0; k < W.px.length; k++) {
        const d = Math.hypot(W.px[k] - x, W.pz[k] - z);
        if (d < R && (!best || d < best.d)) best = { d, W, s: W.cum[k] };
      }
    }
    if (!best) return null;
    pointAt(best.W, Math.min(Math.max(best.s, 1.5), best.W.len - 1.5), _p);
    const e = this.ctx.net.edges.get(best.W.edge);
    // phía ngoài: theo bên của đoạn so với cạnh đường (bên phải cạnh = side +1)
    const sx = -_p.dz * best.W.side, sz = _p.dx * best.W.side;       // hướng từ lòng đường ra
    return { x: _p.x, z: _p.z, dx: _p.dx, dz: _p.dz, ox: sx, oz: sz, W: best.W, s: best.s, edge: e, d: best.d };
  }

  free(x, z) { return this.ctx.city.isFree(x, z); }

  // chỗ người Hà Nội hay mở quán trà đá: dưới gốc cây sát vỉa hè, hoặc đầu ngõ (ngõ nhỏ đổ ra phố lớn hơn)
  teaSites(px, pz, r0, r1) {
    const out = [], { city, net } = this.ctx;
    for (const c of city.chunks.values()) {
      if (c.state !== 'ready' || !c.trees) continue;
      if (Math.abs((c.i + 0.5) * 1000 - px) > 500 + r1 || Math.abs((c.j + 0.5) * 1000 - pz) > 500 + r1) continue;
      const tr = c.trees;
      for (let k = 0; k < tr.length; k += 3) {
        const d = Math.hypot(tr[k] - px, tr[k + 1] - pz);
        if (d > r0 && d < r1) out.push({ kind: 'tree', x: tr[k], z: tr[k + 1] });
      }
    }
    for (const N of net.nodes.values()) {
      if (N.edges.length < 2) continue;
      const d = Math.hypot(N.x - px, N.z - pz);
      if (d < r0 || d > r1) continue;
      const E = N.edges.map((id) => net.edges.get(id)).filter(Boolean);
      const top = Math.min(...E.map((e) => e.rank));
      for (const e of E) {
        if (e.rank < 4 || e.rank <= top || e.len < 12) continue;     // ngõ: đường nhỏ nối vào đường lớn hơn
        const n = e.px.length - 1, atA = e.a === N.id;
        const dx = atA ? e.px[1] - e.px[0] : e.px[n - 1] - e.px[n], dz = atA ? e.pz[1] - e.pz[0] : e.pz[n - 1] - e.pz[n];
        const L = Math.hypot(dx, dz) || 1;
        out.push({ kind: 'alley', x: N.x + dx / L * 5, z: N.z + dz / L * 5 });
      }
    }
    return out;
  }

  // đặt quán trà đá ở một chỗ (gốc cây / đầu ngõ); false nếu không đủ chỗ
  placeTea(site) {
    const b = this.sidewalkNear(site.x, site.z, site.kind === 'tree' ? 4 : 9);
    if (!b || (site.kind === 'tree' && b.d > 3.5)) return false;
    if (site.kind === 'alley') { this.makeSpot('trada', b, { shade: 'alley' }); return true; }
    // bàn kê sát gốc cây, phía có chỗ trống dọc vỉa hè
    const rx = site.x - b.x, rz = site.z - b.z, a = rx * b.dx + rz * b.dz, o = Math.max(0.3, Math.min(1.6, rx * b.ox + rz * b.oz));
    for (const sgn of [1, -1]) {
      const cx = b.x + b.dx * (a + sgn * 1.35) + b.ox * o, cz = b.z + b.dz * (a + sgn * 1.35) + b.oz * o;
      if (this.free(cx, cz) && this.free(cx + b.dx * sgn * 0.7, cz + b.dz * sgn * 0.7)) {
        this.makeSpot('trada', b, { shade: 'tree', at: [cx, cz], side: sgn, x: cx, z: cz });
        return true;
      }
    }
    return false;
  }

  makeSpot(type, base, extra = {}) {
    const { rng } = this.ctx;
    const S = { type, x: base.x, z: base.z, slots: [], props: [], base, ...extra };
    const along = [base.dx, base.dz], out = [base.ox, base.oz];
    const P = (a, o) => [base.x + along[0] * a + out[0] * o, base.z + along[1] * a + out[1] * o];
    const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
    const add = (o, x, z, yaw) => { o.position.set(x, this.groundY(x, z), z); o.rotation.y = yaw; this.group.add(o); S.props.push(o); };
    if (type === 'trada') {
      let cx, cz;
      if (extra.at) [cx, cz] = extra.at;
      else { [cx, cz] = P(0, 1.1); if (!this.free(cx, cz)) [cx, cz] = P(0, 0.3); }
      add(teaTable(), cx, cz, Math.atan2(base.dx, base.dz));
      // biển ở phía xa gốc cây
      const sd = extra.side || 1;
      const sg = teaSign(); const sx = cx + along[0] * 1.3 * sd + out[0] * 0.3, sz = cz + along[1] * 1.3 * sd + out[1] * 0.3;
      add(sg, sx, sz, Math.atan2(-base.ox, -base.oz));
      // dưới gốc cây đã có bóng mát; ở đầu ngõ / vỉa hè trống thì dựng ô che nắng
      if (extra.shade !== 'tree') add(umbrella(), cx + out[0] * 0.15, cz + out[1] * 0.15, 0);
      // thùng đá cạnh chỗ người bán
      const ix = cx + along[0] * 0.45 + out[0] * 0.95, iz = cz + along[1] * 0.45 + out[1] * 0.95;
      add(iceBox(), ix, iz, Math.atan2(cx - ix, cz - iz));
      const seats = [[-0.62, 0], [0.62, 0], [0, -0.55], [0.0, 0.55]];
      seats.forEach(([a, o], k) => {
        const x = cx + along[0] * a + out[0] * o, z = cz + along[1] * a + out[1] * o;
        add(stool(['R', 'B', 'G', 'R'][k]), x, z, 0);
        S.slots.push({ x, z, yaw: face(x, z, cx, cz), clip: k % 2 ? 'sit_drink' : 'sit_stool', seat: 0.27, vendor: k === 3 });
      });
    } else if (type === 'banhmi') {
      let [cx, cz] = P(0, 1.0);
      if (!this.free(cx, cz)) [cx, cz] = P(0, 0.4);
      add(banhMiCart(), cx, cz, Math.atan2(-base.ox, -base.oz));
      const [vx, vz] = [cx + out[0] * 0.75, cz + out[1] * 0.75];
      S.slots.push({ x: vx, z: vz, yaw: face(vx, vz, cx, cz), clip: 'talk', vendor: true });
      for (let k = 0; k < 3; k++) {
        const x = cx - out[0] * 0.8 + along[0] * (k * 0.75), z = cz - out[1] * 0.8 + along[1] * (k * 0.75);
        S.slots.push({ x, z, yaw: face(x, z, cx, cz), clip: ['idle', 'phone', 'look'][k], queue: k });
      }
    } else if (type === 'shop') {
      for (let k = 0; k < 2; k++) {
        const [x, z] = P(k * 1.1 - 0.5, 1.5);
        if (!this.free(x, z)) continue;
        S.slots.push({ x, z, yaw: Math.atan2(base.ox, base.oz), clip: k ? 'look' : 'idle' });
      }
    } else if (type === 'bus') {
      const st = extra.stop;
      const [cx, cz] = P(0, 0.9);
      add(busShelter(), cx, cz, Math.atan2(-base.ox, -base.oz));
      // ghế dài ở phía sau mái (toạ độ nhà chờ: z −0,45)
      for (let k = 0; k < 2; k++) {
        const a = -0.8 + k * 1.4;
        const x = cx + along[0] * a + out[0] * 0.45, z = cz + along[1] * a + out[1] * 0.45;
        S.slots.push({ x, z, yaw: Math.atan2(-base.ox, -base.oz), clip: 'sit_chair', seat: 0.45, wait: true });
      }
      for (let k = 0; k < 2; k++) {
        const [x, z] = P(1.6 + k * 0.9, 0.1);
        S.slots.push({ x, z, yaw: Math.atan2(-base.ox, -base.oz), clip: k ? 'phone' : 'idle', wait: true });
      }
      st.spot = S;
    }
    this.spots.push(S);
    return S;
  }

  // tài xế chờ khách: xe đỗ sát lề, người ngồi trên xe
  async makeDriverSpot(role, base) {
    const { vm, cast, rng } = this.ctx;
    const D = DRIVER[role];
    const S = { type: 'driver', role, base, x: base.x, z: base.z, slots: [], props: [], t: 0, next: 25 + rng() * 35, loading: true };
    this.spots.push(S);
    const model = D.models[Math.floor(rng() * D.models.length)];
    const made = await vm.make(model, rng);
    // xe đỗ giữa đường đi bộ và mép đường, đầu xe xuôi theo chiều xe chạy phía bên này
    const x = base.x - base.ox * 0.9, z = base.z - base.oz * 0.9;
    const side = base.W.side;           // vỉa hè bên phải cạnh → xe chạy theo hướng a→b
    const yaw = Math.atan2(base.dx * side, base.dz * side);
    const y = this.groundY(x, z);
    made.root.position.set(x, y, z);
    made.root.rotation.y = yaw;
    if (D.mount) {
      const pm = phoneMount();
      const bar = made.meta.bar || [0, 1.05, -0.44];
      pm.position.set(0.1, bar[1] - 0.02, -bar[2] + 0.02);
      made.root.add(pm);
    }
    if (S.dead) return;
    this.group.add(made.root);
    S.props.push(made.root);
    S.bike = made; S.model = model; S.yaw = yaw; S.bx = x; S.bz = z; S.by = y;
    const id = cast.pick({ role });
    const b = await cast.body(id);
    if (S.dead) { cast.release(b); return; }
    const seat = made.meta.seat || [0, 0.8, 0.25];
    b.root.position.set(0, seat[1] - SEAT_H.ride, -seat[2]);
    made.root.add(b.root);
    b.play(D.clip, 0);
    S.driver = b; S.loading = false;
    S.slots.push({ x, z, yaw, driver: true, ped: { body: b, mode: 'driver' } });
  }

  groundY(x, z) { return this.ctx.city.groundLevel(x, z); }

  removeSpot(S) {
    S.dead = true;
    for (const o of S.props) o.removeFromParent();
    if (S.driver) this.ctx.cast.release(S.driver);
    for (const sl of S.slots) { const Q = sl.ped; if (Q && Q.mode !== 'driver') { this.removePed(Q); Q.dead = true; } }
    if (S.stop) S.stop.spot = null;
  }

  // giữ các điểm hoạt động trong bán kính quanh người chơi
  refreshSpots(px, pz, first) {
    const { net, rng } = this.ctx;
    const R = 120;
    for (let i = this.spots.length - 1; i >= 0; i--) {
      const S = this.spots[i];
      if (S.fixed) continue;          // cửa hàng cố định (js/world/shops.js) không bị gỡ
      if (Math.hypot(S.x - px, S.z - pz) > (S.type === 'bus' ? 340 : R + 40)) { this.removeSpot(S); this.spots.splice(i, 1); }
    }
    const has = (x, z, r) => this.spots.some((S) => Math.hypot(S.x - x, S.z - z) < (S.fixed ? r + 6 : r));
    const nDyn = () => this.spots.filter((S) => !S.fixed).length;
    const maxSpots = this.ctx.low ? 7 : 11;
    // điểm dừng xe buýt gần nhất (tối đa 2)
    const stops = net.stops.filter((s) => s.bound && Math.hypot(s.x - px, s.z - pz) < 300).sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz));
    for (const st of stops.slice(0, 2)) {
      if (st.spot) continue;
      const b = this.sidewalkNear(st.x, st.z, 16);
      if (b && b.W.edge === st.edge) this.makeSpot('bus', b, { stop: st });
    }
    // quán từ dữ liệu bản đồ
    const pois = net.pois.filter((p) => Math.hypot(p.x - px, p.z - pz) < R);
    let sites = null;
    for (const p of pois) {
      if (nDyn() >= maxSpots) break;
      if (has(p.x, p.z, 18)) continue;
      const type = p.type === 'cafe' || p.type === 'food' ? 'trada' : p.type === 'banhmi' ? 'banhmi' : p.type === 'shop' ? 'shop' : null;
      if (!type) continue;
      if (type === 'trada') {
        // quán trên bản đồ: dọn ra gốc cây hay đầu ngõ gần đó nếu có
        const near = (sites ||= this.teaSites(px, pz, 0, R + 20)).filter((t) => Math.hypot(t.x - p.x, t.z - p.z) < 18 && !has(t.x, t.z, 14))
          .sort((u, v) => Math.hypot(u.x - p.x, u.z - p.z) - Math.hypot(v.x - p.x, v.z - p.z));
        if (near.slice(0, 4).some((t) => this.placeTea(t))) continue;
      }
      const b = this.sidewalkNear(p.x, p.z, 25);
      if (b && !has(b.x, b.z, 14)) this.makeSpot(type, b);
    }
    // thêm điểm trên vỉa hè gần (khu ít dữ liệu cửa hàng) + đủ 3 loại tài xế quanh người chơi
    const need = { driver_green: 1, driver_yellow: 1, xe_om: this.ctx.low ? 1 : 2 };
    for (const S of this.spots) if (S.type === 'driver') need[S.role]--;
    const ws = this.nearWalks(px, pz, first ? 8 : 30, first ? 70 : R);
    let guard = 0;
    while (guard++ < 40 && ws.length) {
      const role = Object.keys(need).find((k) => need[k] > 0);
      const kinds = this.spots.filter((S) => S.type !== 'driver' && !S.fixed).length;
      if (!role && (kinds >= 4 || nDyn() >= maxSpots)) break;
      const W = ws[Math.floor(rng() * ws.length)];
      const e = net.edges.get(W.edge);
      if (!e || W.len < 10) continue;
      pointAt(W, 3 + rng() * (W.len - 6), _p);
      if (has(_p.x, _p.z, 14)) continue;
      const b = this.sidewalkNear(_p.x, _p.z, 4);
      if (!b) continue;
      if (role) { if (e.rank > 4) continue; need[role]--; this.makeDriverSpot(role, b); }
      else {
        const type = ['trada', 'banhmi', 'shop', 'trada'][Math.floor(rng() * 4)];
        if (type !== 'trada') { this.makeSpot(type, b); continue; }
        // trà đá: chọn một gốc cây hoặc đầu ngõ quanh đó
        sites ||= this.teaSites(px, pz, 0, R + 20);
        const r0 = first ? 8 : 30, cand = sites.filter((t) => { const d = Math.hypot(t.x - px, t.z - pz); return d > r0 && d < (first ? 70 : R) && !has(t.x, t.z, 14); });
        for (let k = 0; k < 6 && cand.length; k++) if (this.placeTea(cand.splice(Math.floor(rng() * cand.length), 1)[0])) break;
      }
    }
  }

  // lấp chỗ trống ở điểm hoạt động bằng người mới (khi người chơi chưa nhìn tới) hoặc người đi ngang
  async fillSlot(S, sl, viewFn) {
    const P = { mode: 'act', slot: sl, spot: S, x: sl.x, z: sl.z, y: 0, yaw: sl.yaw, loading: true, off: 0.2 + this.ctx.rng() * 0.5, adj: 0, timer: sl.vendor ? 1e9 : 20 + this.ctx.rng() * 50 };
    sl.ped = P;
    this.list.push(P);
    const f = sl.vendor ? (sl.cat ? { cat: sl.cat } : { cat: 'ban_hang' }) : sl.seat === 0.27 ? { notCat: ['hoc_sinh'] } : {};
    const b = await this.makeBody(f);
    if (!b || P.dead || S.dead) { if (b) this.ctx.cast.release(b); P.dead = true; sl.ped = null; return; }
    P.body = b; this.walkStyle(P);
    this.group.add(b.root);
    this.enterSlot(P, sl);
    P.loading = false;
  }

  enterSlot(P, sl) {
    if (sl.spot) P.spot = sl.spot;
    P.paid = false;
    P.mode = 'act'; P.slot = sl; P.x = sl.x; P.z = sl.z; P.yaw = sl.yaw;
    P.body.play(sl.clip, 0.3);
    // ngồi uống trà: cầm cốc trà đá ở tay phải
    if (sl.clip === 'sit_drink') this.giveCup(P);
    if (P.timer == null || P.timer <= 0) P.timer = sl.vendor ? 1e9 : 20 + this.ctx.rng() * 50;
    if (sl.stay) P.timer = sl.stay[0] + this.ctx.rng() * sl.stay[1];
  }

  giveCup(P) {
    if (P.cup) return;
    const want = { wristR: 'w', 'wrist.R': 'w', 'finger3-2R': 'f', 'finger3-2.R': 'f', 'finger1-3R': 't', 'finger1-3.R': 't' };
    const B = {};
    P.body.root.traverse((o) => { if (o.isBone && want[o.name]) B[want[o.name]] = o; });
    if (!B.w || !B.f || !B.t) return;
    const c = handCup();
    P.body.root.add(c);
    P.cup = c; P.cupB = B;
  }

  // cốc nằm giữa ngón cái và ngón giữa đang nắm, luôn dựng đứng; nghiêng về phía miệng khi đưa lên uống
  placeCup(P) {
    const c = P.cup, B = P.cupB, root = P.body.root;
    if (!c.visible) return;
    const f = B.f.getWorldPosition(_v1), t = B.t.getWorldPosition(_v2), w = B.w.getWorldPosition(_v3);
    f.add(t).multiplyScalar(0.5).lerp(w, 0.15);
    root.worldToLocal(f);
    c.position.copy(f);
    const lift = Math.min(1, Math.max(0, (f.y - 0.55) / 0.35));   // 0 khi để trên đùi, 1 khi kề miệng
    c.rotation.set(-0.9 * lift, 0, 0);
  }

  dropCup(P) { if (P.cup) { P.cup.removeFromParent(); P.cup = null; } }

  // rời điểm hoạt động: đi tới vỉa hè gần nhất rồi đi tiếp
  // bị gián đoạn khi đang ngồi / đứng ở điểm hoạt động (ẩu đả, bị va)
  leaveSlotNow(P) {
    this.dropCup(P);
    if (P.slot) P.slot.ped = null;
    P.slot = null; P.join = null;
  }

  leaveSlot(P) {
    this.dropCup(P);
    // khách quán ăn / cà phê: ra quầy trả tiền rồi mới đi
    const S = P.slot && P.spot;
    if (S && S.pay && !P.paid && !P.slot.vendor && !S.closed) {
      P.paid = true;
      P.slot.ped = null; P.slot = null;
      P.mode = 'path'; P.path = [[S.pay.x, S.pay.z]]; P.after = null; P.payAt = S;
      P.body.play(P.clip, 0.3, P.speed / 1.3);
      return;
    }
    const b = this.sidewalkNear(P.x, P.z, 12);
    if (P.slot) P.slot.ped = null;
    P.slot = null;
    if (!b) { this.removePed(P); return; }
    P.mode = 'path'; P.path = [[b.x, b.z]]; P.after = { W: b.W, s: b.s, dirW: this.ctx.rng() < 0.5 ? 1 : -1 };
    P.body.play(P.clip, 0.3, P.speed / 1.3);
  }

  // ------------------------------------------------------------ xe buýt tới điểm dừng
  busArrived(V, st) {
    const S = st.spot;
    const door = this.ctx.traffic.doorWorld(V, 'door_m'), doorF = this.ctx.traffic.doorWorld(V, 'door_f');
    if (S) for (const sl of S.slots) {
      const P = sl.ped;
      if (!P || P.loading || !sl.wait) continue;
      sl.ped = null; P.slot = null;
      P.mode = 'path'; P.path = [[doorF.x, doorF.z]]; P.board = V;
      P.body.play(P.clip, 0.3, P.speed / 1.3);
    }
    // khách xuống xe ở cửa giữa
    const n = Math.floor(this.ctx.rng() * 3);
    for (let k = 0; k < n; k++) setTimeout(() => this.alight(door, st), 1800 + k * 1500);
  }

  async alight(door, st) {
    const b0 = this.sidewalkNear(door.x, door.z, 12);
    if (!b0) return;
    const P = { mode: 'path', busRider: true, x: door.x, z: door.z, y: 0, yaw: 0, path: [[b0.x, b0.z]], after: { W: b0.W, s: b0.s, dirW: this.ctx.rng() < 0.5 ? 1 : -1 }, loading: true };
    this.list.push(P);
    const b = await this.makeBody({});
    if (!b || P.dead) { if (b) this.ctx.cast.release(b); P.dead = true; return; }
    P.body = b; this.walkStyle(P);
    b.play(P.clip, 0, P.speed / 1.3);
    this.group.add(b.root);
    P.loading = false;
    this.stats.alighted++;
  }

  // ------------------------------------------------------------ tài xế đón khách
  pickup(S) {
    const { rng } = this.ctx;
    // khách: người đi bộ gần nhất trong 25 m
    let best = null, bd = 25;
    for (const P of this.list) {
      if (P.loading || P.dead || P.mode !== 'walk') continue;
      const d = Math.hypot(P.x - S.bx, P.z - S.bz);
      if (d < bd) { bd = d; best = P; }
    }
    if (!best) return false;
    best.mode = 'path';
    best.path = [[S.bx + S.base.ox * 0.85, S.bz + S.base.oz * 0.85]];      // đứng cạnh xe, phía vỉa hè
    best.toDriver = S;
    S.waiting = best;
    return true;
  }

  // khách tới xe: nói chuyện rồi lên xe, xe chạy vào dòng xe
  meetDriver(P, S) {
    P.mode = 'talk'; P.timer = 3.5; P.yaw = Math.atan2(S.bx - P.x, S.bz - P.z);
    P.body.play('talk', 0.3);
    S.driver.play('talk', 0.3);
    P.onDone = () => {
      const { traffic } = this.ctx;
      const e = S.base.edge;
      if (!e) { this.removePed(P); return; }
      // vị trí trên làn gần chỗ đỗ
      const s = Math.min(Math.max(S.base.W.side > 0 ? projectS(e, S.bx, S.bz) : e.len - projectS(e, S.bx, S.bz), 2), e.len - 2);
      const dir = e.one ? 1 : S.base.W.side > 0 ? 1 : -1;
      traffic.spawnAt({ e, dir, s, model: S.model, role: S.role, driverId: S.driver.id, passengerId: P.body.id, color: S.bike.color });
      this.removePed(P);
      this.stats.pickups++;
      // xe và tài xế rời điểm chờ; điểm trống sẽ có tài xế khác tới sau
      const idx = this.spots.indexOf(S);
      if (idx >= 0) { this.removeSpot(S); this.spots.splice(idx, 1); }
    };
  }

  // ------------------------------------------------------------ vạch sang đường quanh người chơi
  updateZebras(px, pz) {
    const keep = new Set();
    for (const e of this.ctx.net.edges.values()) {
      if (!e.cross.length) continue;
      for (const c of e.cross) {
        const mx = (c.ax + c.bx) / 2, mz = (c.az + c.bz) / 2;
        if (Math.abs(mx - px) > 140 || Math.abs(mz - pz) > 140) continue;
        keep.add(c);
        if (!this.zebras.has(c)) { const m = zebra(c.ax, c.az, c.bx, c.bz, 2.6); this.group.add(m); this.zebras.set(c, m); }
      }
    }
    for (const [c, m] of this.zebras) if (!keep.has(c)) { m.removeFromParent(); m.geometry.dispose(); this.zebras.delete(c); }
  }

  // ------------------------------------------------------------ cập nhật
  update(dt, { px, pz, hour, view, vis, camX, camZ, vehicles, pspeed = 0 }) {
    this.t += dt;
    this.hour = hour;
    Object.assign(this.life.player, { x: px, z: pz, speed: pspeed });
    const { rng, net } = this.ctx;
    const first = this.t < 4;
    // điểm hoạt động
    if (Math.hypot(px - this.spotAt.x, pz - this.spotAt.z) > 35 || ((this.spotAt.v !== net.version || this.t - (this.spotAt.t || 0) > 20) && this.t - (this.spotAt.t || 0) > 2)) {
      this.refreshSpots(px, pz, first);
      this.updateZebras(px, pz);
      this.spotAt = { x: px, z: pz, v: net.version, t: this.t };
    }
    // số người đi bộ mong muốn
    const dens = density(hour);
    const want = Math.round((this.ctx.low ? 12 : 22) * (0.3 + 0.7 * dens));
    const walkers = this.list.filter((P) => P.mode !== 'act' && !P.dead).length;
    if (this.spawning < 2 && walkers < want) {
      this.spawning++;
      this.spawnWalker(px, pz, view, first || walkers < want * 0.5 && this.t < 20).finally(() => this.spawning--);
    }
    // lấp chỗ ở điểm hoạt động (người bán luôn có; khách theo mật độ)
    for (const S of this.spots) {
      if (S.dead || S.loading) continue;
      for (const sl of S.slots) {
        if (sl.ped || sl.driver || sl.player || sl.keep) continue;
        if (S.closed || (S.fixed && !sl.vendor && !S.staffed)) continue;    // cửa hàng đóng / chưa có người bán
        const d = Math.hypot(sl.x - px, sl.z - pz);
        const fillP = sl.vendor ? 1 : (S.busy ?? 0.55) * (0.3 + 0.7 * dens);
        if (first || (!view(sl.x, sl.z) || d > 70)) {
          if (sl.tried && this.t - sl.tried < 8) continue;
          sl.tried = this.t;
          if (rng() < fillP || first) this.fillSlot(S, sl, view);
        }
      }
      if (S.type === 'driver' && S.driver) {
        S.t += dt;
        const dp = Math.hypot(S.bx - px, S.bz - pz);
        // người chơi lại gần: vẫy, mời đi xe
        if (dp < 6 && !S.greeted) {
          S.greeted = true;
          if (S.role === 'xe_om') S.driver.play('wave', 0.3);
          const L = LINES[S.role];
          this.ctx.say?.(`${S.role === 'xe_om' ? 'Xe ôm' : 'Tài xế'}: ${L[Math.floor(rng() * L.length)]}`);
        } else if (dp > 10 && S.greeted) { S.greeted = false; S.driver.play(DRIVER[S.role].clip, 0.4); }
        if (S.waiting && (S.waiting.dead || (S.waiting.toDriver !== S && S.waiting.mode !== 'talk'))) { S.waiting = null; S.next = S.t + 10; }
        if (!S.waiting && S.t > S.next && dp > 8) { if (!this.pickup(S)) S.next = S.t + 15; }
        S.driver.update(dt, Math.hypot(S.bx - camX, S.bz - camZ), vis(S.bx, S.bz, 1.5));
      }
    }
    // người
    for (let i = this.list.length - 1; i >= 0; i--) {
      const P = this.list[i];
      if (P.dead) { this.list.splice(i, 1); continue; }
      if (P.loading) continue;
      const d = Math.hypot(P.x - px, P.z - pz);
      if (d > (P.board || P.busRider || P.slot?.wait ? 340 : P.mode === 'act' ? 170 : 140)) { this.removePed(P); this.list.splice(i, 1); continue; }
      this.step(P, dt, vehicles);
      const o = P.body.root;
      let y = P.mode === 'act' && P.slot?.seat ? this.groundY(P.x, P.z) + (P.slot.seat - SEAT_H[P.slot.clip]) : this.groundY(P.x, P.z);
      P.y += (y - P.y) * Math.min(1, dt * 12);
      // đế giày thấp hơn gốc 2–3,5 cm khi bước: nâng lên để nằm trên lớp gạch / vạch kẻ (không trông như lún chân)
      o.position.set(P.x, P.y + (P.mode === 'act' && P.slot?.seat ? 0 : FOOT_LIFT), P.z);
      let dy = P.yaw - o.rotation.y; dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
      o.rotation.y += dy * Math.min(1, dt * 8);
      P.body.update(dt, Math.hypot(P.x - camX, P.z - camZ), vis(P.x, P.z, 1.2));
      if (P.cup) { P.cup.visible = P.body.root.visible && Math.hypot(P.x - camX, P.z - camZ) < 40; this.placeCup(P); }
    }
    this.life.bub.update(dt, camX, camZ);
  }

  // xin sang đường được chưa
  canCross(c) {
    const net = this.ctx.net;
    if (c.light) {
      const L = net.lights.get(c.light[0]);
      if (L) {
        const st = lightState(L, c.light[1], this.ctx.traffic.t);
        if (!(st === 'r' && lightLeft(L, c.light[1], this.ctx.traffic.t) > 6)) return false;
        // đèn cho người đi, vẫn nhìn: xe rẽ / vượt đèn đang lao tới thì chờ
        const mx = (c.ax + c.bx) / 2, mz = (c.az + c.bz) / 2;
        for (const V of this.ctx.traffic.list) {
          const d = Math.hypot(V.x - mx, V.z - mz);
          if (d < 10 && V.v > 2 && ((mx - V.x) * V.hx + (mz - V.z) * V.hz) > 0) return false;
        }
        return true;
      }
    }
    // không đèn: không xe nào trong 22 m quanh vạch đang chạy tới
    const mx = (c.ax + c.bx) / 2, mz = (c.az + c.bz) / 2;
    for (const V of this.ctx.traffic.list) {
      const d = Math.hypot(V.x - mx, V.z - mz);
      if (d < 7 || (d < 24 && V.v > 1.5 && ((mx - V.x) * V.hx + (mz - V.z) * V.hz) > 0)) return false;
    }
    return true;
  }

  step(P, dt, vehicles) {
    const { rng, col } = this.ctx;
    if (this.life.control(P, dt)) return;
    if (P.mode === 'act' || P.mode === 'talk') {
      P.timer -= dt;
      if (P.timer <= 0) {
        if (P.mode === 'talk') { P.mode = 'idle'; P.onDone?.(); return; }
        this.leaveSlot(P);
      }
      return;
    }
    if (P.mode === 'idle') return;
    if (P.mode === 'waitCross') {
      P.wt += dt;
      // nhìn trái – phải – trái trước khi bước xuống đường (xoay người theo chu kỳ 2,4 s)
      const ph = (P.wt % 2.4) / 2.4;
      const look = ph < 0.4 ? -0.75 : ph < 0.5 ? 0 : ph < 0.9 ? 0.75 : 0;
      let dy = P.baseYaw + look - P.yaw; dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
      P.yaw += dy * Math.min(1, dt * 5);
      if (P.wt > 1.3 && Math.abs(look) < 0.01 && this.canCross(P.link.cross)) {
        P.yaw = P.baseYaw;
        P.mode = 'path'; P.crossing = true;
        P.path = [[P.link.endX, P.link.endZ]]; P.after = P.link.after;
        P.body.play(P.clip, 0.3, P.speed * 1.15 / 1.3);
        P.speedMul = 1.15;
      } else if (P.wt > 45) { P.mode = 'walk'; P.dirW = -P.dirW; P.body.play(P.clip, 0.3, P.speed / 1.3); }
      return;
    }
    let tx, tz;
    if (P.mode === 'walk') {
      const W = P.W;
      // người vừa rời quán / xuống xe buýt chưa có độ lệch đi trên vỉa hè (tránh NaN vị trí)
      if (!(P.adj >= 0)) P.adj = 0;
      if (P.off == null) P.off = 0.2 + rng() * 0.5;
      // tránh người phía trước: lệch sang phải và chậm lại
      let slow = 1;
      for (const Q of this.list) {
        if (Q === P || Q.loading || Q.dead) continue;
        const rx = Q.x - P.x, rz = Q.z - P.z;
        if (Math.abs(rx) > 2 || Math.abs(rz) > 2) continue;
        const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
        const fd = rx * fx + rz * fz, ld = -rx * fz + rz * fx;
        if (fd > 0 && fd < 1.6 && Math.abs(ld) < 0.6) { P.adj = Math.min(0.9, P.adj + dt * 1.5); if (fd < 0.7) slow = 0.3; }
      }
      // người chơi đứng chắn phía trước: lách sang
      { const pl = this.life.player, rx = pl.x - P.x, rz = pl.z - P.z;
        if (Math.abs(rx) < 2 && Math.abs(rz) < 2) {
          const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), fd = rx * fx + rz * fz, ld = -rx * fz + rz * fx;
          if (fd > 0 && fd < 1.8 && Math.abs(ld) < 0.7) { P.adj = Math.min(1.1, P.adj + dt * 2); if (fd < 0.8) slow = 0.2; }
        } }
      P.adj = Math.max(0, P.adj - dt * 0.4);
      const v = P.speed * slow * (P.pace || 1);
      P.s += v * dt * P.dirW;
      const atEnd = P.dirW > 0 ? P.s >= W.len : P.s <= 0;
      if (atEnd) { this.chooseLink(P); return; }
      pointAt(W, P.s, _p);
      const off = (P.off + P.adj) * P.dirW;
      tx = _p.x - _p.dz * off; tz = _p.z + _p.dx * off;
      P.yaw = Math.atan2(_p.dx * P.dirW, _p.dz * P.dirW);
      // vật cản trên vỉa hè (cây, cột, bàn ghế quán, xe đỗ)
      const r = col.pushOut(tx, tz, 0.28, P.y + 0.2, P.y + 1.5);
      P.x = r.x; P.z = r.z;
      return;
    }
    if (P.mode === 'path') {
      const [gx, gz] = P.path[0];
      const dx = gx - P.x, dz = gz - P.z, d = Math.hypot(dx, dz);
      // đang qua đường: xe sát trước mặt thì dừng
      let v = P.speed * (P.speedMul || 1);
      if (P.crossing) for (const V of vehicles) {
        const rx = V.x - P.x, rz = V.z - P.z;
        if (rx * rx + rz * rz < 9 && (rx * dx + rz * dz) > 0) v = 0;
      }
      if (d < 0.15 || d < v * dt) {
        P.x = gx; P.z = gz; P.path.shift();
        if (!P.path.length) this.arrive(P);
        return;
      }
      P.x += dx / d * v * dt; P.z += dz / d * v * dt;
      P.yaw = Math.atan2(dx, dz);
      if (!P.crossing && !P.board && !P.toDriver) { const r = col.pushOut(P.x, P.z, 0.25, P.y + 0.2, P.y + 1.5); P.x = r.x; P.z = r.z; }
    }
  }

  arrive(P) {
    if (P.payAt) {
      const S = P.payAt; P.payAt = null;
      P.mode = 'talk'; P.timer = 2.4; P.yaw = S.pay.yaw; P.body.play('talk', 0.3);
      S.onPaid?.(P);
      P.onDone = () => { P.onDone = null; this.leaveSlot(P); };
      return;
    }
    if (P.join) { const sl = P.join; P.join = null; P.timer = 12 + this.ctx.rng() * 35; this.enterSlot(P, sl); return; }
    if (P.board) { this.stats.boarded++; this.removePed(P); return; }
    if (P.toDriver) { const S = P.toDriver; P.toDriver = null; if (S.dead || !S.driver) { P.mode = 'walk'; return; } this.meetDriver(P, S); return; }
    if (P.crossing) { P.crossing = false; P.speedMul = 1; this.stats.crossed++; P.body.play(P.clip, 0.3, P.speed / 1.3); }
    if (P.after) {
      const a = P.after; P.after = null;
      P.mode = 'walk'; P.W = a.W; P.s = a.s; P.dirW = a.dirW;
      P.body.play(P.clip, 0.3, P.speed / 1.3);
      // có điểm hoạt động trống gần: ghé vào
      this.maybeJoin(P);
      return;
    }
    P.mode = 'walk';
  }

  maybeJoin(P, force) {
    const { rng } = this.ctx;
    if (rng() > (force ?? ACT[P.act]?.join ?? 0.35)) return;
    if (P.grp && P.grp.leader !== P) return;
    for (const S of this.spots) {
      if (S.type === 'driver' || S.dead || S.closed || (S.fixed && !S.staffed)) continue;
      for (const sl of S.slots) {
        if (sl.ped || sl.vendor || sl.driver || sl.player || sl.keep) continue;
        if (Math.hypot(sl.x - P.x, sl.z - P.z) > 12) continue;
        sl.ped = P; P.slot = null; P.mode = 'path'; P.path = [[sl.x, sl.z]]; P.after = null; P.join = sl;
        return;
      }
    }
  }

  // cuối đoạn vỉa hè: rẽ góc phố, sang đường (chờ đèn), hoặc quay lại
  chooseLink(P) {
    const { rng } = this.ctx;
    const W = P.W, end = P.dirW > 0 ? 1 : 0;
    const links = W.links[end].filter((l) => l.to && this.ctx.net.walks.has(l.to.id));
    const ex = end ? W.px[W.px.length - 1] : W.px[0], ez = end ? W.pz[W.pz.length - 1] : W.pz[0];
    P.x = ex; P.z = ez;
    if (!links.length || rng() < 0.06) { P.dirW = -P.dirW; P.s = end ? W.len : 0; return; }
    const l = links[Math.floor(rng() * links.length)];
    const T = l.to;
    const tx = l.end ? T.px[T.px.length - 1] : T.px[0], tz = l.end ? T.pz[T.pz.length - 1] : T.pz[0];
    const after = { W: T, s: l.end ? T.len : 0, dirW: l.end ? -1 : 1 };
    if (l.type === 1 && l.cross) {
      P.mode = 'waitCross'; P.wt = 0; P.link = { cross: l.cross, endX: tx, endZ: tz, after };
      P.yaw = P.baseYaw = Math.atan2(tx - P.x, tz - P.z);
      P.body.play('look', 0.3);
      return;
    }
    P.mode = 'path';
    P.path = l.via ? [l.via, [tx, tz]] : [[tx, tz]];
    P.after = after;
  }

  // người đang ở lòng đường (để xe nhường)
  obstacles(out) {
    for (const P of this.list) {
      if (P.loading || P.dead) continue;
      if (P.crossing || P.board || ((P.mode === 'path' || P.mode === 'flee' || P.mode === 'follow' || P.mode === 'down' || P.mode === 'fight') && P.y < 0.1)) out.push({ x: P.x, z: P.z, r: 0.45, hx: Math.sin(P.yaw), hz: Math.cos(P.yaw), v: 0 });
    }
    return out;
  }

  count() {
    let walk = 0, act = 0, drivers = 0;
    for (const P of this.list) if (!P.loading && !P.dead) { if (P.mode === 'act') act++; else walk++; }
    for (const S of this.spots) if (S.driver) drivers++;
    return { walk, act, drivers };
  }
}

function projectS(e, x, z) {
  let best = 0, bd = 1e9;
  for (let k = 0; k < e.px.length - 1; k++) {
    const ax = e.px[k], az = e.pz[k], bx = e.px[k + 1], bz = e.pz[k + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < bd) { bd = d; best = e.cum[k] + Math.sqrt(l2) * t; }
  }
  return best;
}
