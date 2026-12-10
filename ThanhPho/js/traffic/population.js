// Dân cư và giao thông: ghép thư viện 200 người, mẫu xe, mạng đường, đèn tín hiệu, AI xe và AI người đi bộ.
// Chỉ sinh NPC quanh người chơi; xa thì gỡ, bộ xương cập nhật thưa / ẩn theo khoảng cách (LOD).
import * as THREE from 'three';
import { PeopleLibrary } from '../people/library.js';
import { VehicleModels } from './vehicles.js';
import { RoadNet } from './roadnet.js';
import { SignalHeads } from './signals.js';
import { Traffic } from './traffic.js';
import { Pedestrians } from './pedestrians.js';
import { Animals } from './animals.js';
import { Cast } from './cast.js';
import { helmet, phoneMount } from './streetprops.js';
import { MOTOS } from './vehicles.js';

const HELMET_COLORS = [0xe6e6e6, 0x1b1c1f, 0xb3171d, 0x2353a3, 0xd9b21a, 0x8b8f94, 0xf0c2c8];

export class Population {
  constructor({ scene, renderer, city, col, low = false, say = null, base = '' }) {
    this.scene = scene; this.renderer = renderer; this.city = city; this.col = col; this.low = low; this.say = say; this.base = base;
    this.rng = Math.random;
    this.frustum = new THREE.Frustum();
    this.m4 = new THREE.Matrix4();
    this.v3 = new THREE.Vector3();
    this.sphere = new THREE.Sphere();
    this.ready = false;
    this.netT = 0;
  }

  async init(progress = () => {}) {
    this.lib = new PeopleLibrary(this.renderer, { low: this.low, base: this.base });
    await this.lib.init();
    progress(0.4);
    this.vm = await new VehicleModels().init();
    this.net = new RoadNet();
    this.cast = new Cast(this.lib, this.rng, { cap: this.low ? 36 : 56 });
    const ctx = this.ctx = {
      scene: this.scene, net: this.net, vm: this.vm, cast: this.cast, city: this.city, col: this.col, rng: this.rng, low: this.low,
      say: this.say, helmetize: (b) => this.helmetize(b), addMount: (V) => this.addMount(V),
      onBusStop: (V, st) => this.peds.busArrived(V, st),
    };
    this.signals = new SignalHeads(this.scene, this.net);
    this.traffic = ctx.traffic = new Traffic(ctx);
    this.peds = new Pedestrians(ctx);
    // chó, mèo, chim bồ câu
    this.animals = new Animals(ctx, this.peds);
    try { await this.animals.init(); } catch (err) { console.warn('động vật', err); }
    // nạp trước các mẫu xe (dùng chung)
    await Promise.all([...MOTOS, 'car_family', 'car_taxi', 'car_ride', 'truck', 'bus'].map((n) => this.vm.load(n)));
    progress(1);
    return this;
  }

  // nạp mạng đường quanh điểm xuất phát
  async prepare(x, z) {
    await this.net.update(x, z, 1);
    this.ready = true;
  }

  // mũ bảo hiểm cho người lái / người ngồi sau chưa đội mũ (luật giao thông)
  helmetize(b) {
    const info = this.cast.info(b.id);
    if (!info || info.acc.some((a) => a === 'helmet' || a === 'non_coi')) return;
    let head = null;
    b.root.traverse((o) => { if (o.isBone && o.name === 'head') head = o; });
    if (!head) return;
    const h = helmet(HELMET_COLORS[Math.floor(this.rng() * HELMET_COLORS.length)]);
    const s = (info.height || 1.65) / 1.68;
    h.position.set(0, 0.105 * s, 0.006);
    h.scale.setScalar(s * 1.02);
    head.add(h);
  }

  addMount(V) {
    const pm = phoneMount();
    const bar = V.meta.bar || [0, 1.05, -0.44];
    pm.position.set(0.1, bar[1] - 0.02, -bar[2] + 0.02);
    V.obj.add(pm);
  }

  update(dt, { px, pz, hour, camera, pspeed = 0, player = null }) {
    if (!this.ready) return;
    this.netT -= dt;
    if (this.netT <= 0) { this.netT = 1; this.net.update(px, pz, 1); }
    camera.updateMatrixWorld();
    this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m4);
    const view = (x, z) => this.frustum.containsPoint(this.v3.set(x, 1.2, z));
    const vis = (x, z, r) => this.frustum.intersectsSphere(this.sphere.set(this.v3.set(x, 1, z), r));
    const camX = camera.position.x, camZ = camera.position.z;
    this.signals.update(this.traffic.t, px, pz, this.net.version);
    const obstacles = this.peds.obstacles(player || [{ x: px, z: pz, r: 0.45, v: 0, pl: true }]);
    this.traffic.update(dt, { px, pz, hour, view, vis, obstacles, camX, camZ });
    this.peds.update(dt, { px, pz, hour, view, vis, camX, camZ, vehicles: this.traffic.list, pspeed });
    this.animals.update(dt, { px, pz, hour, vis, camX, camZ, vehicles: this.traffic.list });
  }

  // số liệu thật đang chạy (cho báo cáo / kiểm thử)
  report() {
    const T = this.traffic, P = this.peds;
    const live = T.list.filter((V) => !V.loading);
    const by = {};
    for (const V of live) by[V.kind] = (by[V.kind] || 0) + 1;
    const models = {};
    for (const V of live) models[V.name] = (models[V.name] || 0) + 1;
    const pc = P.count();
    const riders = live.reduce((n, V) => n + V.riders.length, 0);
    by.busy = +(T.busy || 0).toFixed(2); by.lite = live.filter((V) => V.lite).length; by.kits = T.crowd.kits.length;
    const roles = {};
    for (const V of live) if (V.role) roles[V.role + '_chay'] = (roles[V.role + '_chay'] || 0) + 1;
    for (const S of P.spots) if (S.type === 'driver' && S.driver) roles[S.role + '_cho'] = (roles[S.role + '_cho'] || 0) + 1;
    const spots = {};
    for (const S of P.spots) spots[S.type] = (spots[S.type] || 0) + 1;
    return {
      vehicles: live.length, by, models, riders, walkers: pc.walk, activity: pc.act, waitingDrivers: pc.drivers,
      npcs: pc.walk + pc.act + pc.drivers + riders, roles, spots, lights: this.signals.heads.length,
      distinctPeople: this.cast.seen.size, peopleLoaded: this.cast.loaded.size, stats: { ...T.stats, ...P.stats },
      edges: this.net.edges.size, walks: this.net.walks.size, animals: this.animals.report(), life: this.peds.life.report(),
    };
  }
}
