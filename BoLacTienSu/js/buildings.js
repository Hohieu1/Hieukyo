// Công trình: đặt, xây dựng (giàn giáo + tiến độ), nâng cấp, phá bỏ, bóng mờ khi đặt.
import * as THREE from 'three';
import { BUILDINGS } from './data.js';
import { makeModel, makeScaffold, makeCrops, buildMat } from './models.js';
import { FOW } from './fow.js';

let NEXT = 1;

export class Building {
  constructor(mgr, d) {
    this.mgr = mgr;
    this.id = d.id || NEXT++;
    NEXT = Math.max(NEXT, this.id + 1);
    this.type = d.type;
    this.def = BUILDINGS[d.type];
    this.x = d.x; this.z = d.z; this.rot = d.rot || 0;
    this.level = d.level ?? 0;
    this.state = d.state || 'construct';     // construct | done | upgrade
    this.progress = d.progress ?? 0;
    this.growth = d.growth ?? 0;             // ruộng / chuồng
    this.mode = d.mode || 'stone';           // mỏ đá: stone | copper | iron
    this.slotsWanted = d.slotsWanted ?? 0;
    this.group = new THREE.Group();
    this.group.userData.building = this;
    mgr.game.scene.add(this.group);
    this.y = this.baseY();
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.rot;
    this.rebuild();
  }
  get name() { return this.def.name; }
  get r() { return this.def.r; }
  get maxLevel() { return this.def.cost.length - 1; }
  get done() { return this.state === 'done'; }
  get displayLevel() { return this.level + 1; }
  baseY() {
    const w = this.mgr.game.world; let s = 0, n = 0, mn = 1e9;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const h = w.h(this.x + i * this.r * 0.8, this.z + j * this.r * 0.8); s += h; n++; mn = Math.min(mn, h); }
    return Math.max(mn + 0.05, s / n - 0.15);
  }
  rebuild() {
    this.group.clear();
    this.model = makeModel(this.type, this.level);
    this.group.add(this.model);
    this.flame = this.model.getObjectByName('flame');
    if (this.state !== 'done') {
      this.scaffold = makeScaffold(this.r);
      this.group.add(this.scaffold);
    } else this.scaffold = null;
    if (this.type === 'farm') { this.crops = makeCrops(); this.group.add(this.crops); }
    this.updateProgressVisual();
  }
  updateProgressVisual() {
    if (this.state === 'done') { this.model.scale.set(1, 1, 1); this.model.position.y = 0; return; }
    const p = this.progress;
    this.model.scale.set(1, 0.08 + 0.92 * p, 1);
  }
  work() { return this.def.work[this.level]; }
  addWork(w) {
    if (this.state === 'done') return true;
    this.progress = Math.min(1, this.progress + w / this.work());
    this.updateProgressVisual();
    if (this.progress >= 1) { this.complete(); return true; }
    return false;
  }
  complete() {
    const wasUpgrade = this.state === 'upgrade';
    this.state = 'done'; this.progress = 1;
    this.rebuild();
    this.mgr.game.onBuildingDone(this, wasUpgrade);
  }
  startUpgrade() {
    this.level++;
    this.state = 'upgrade'; this.progress = 0;
    this.rebuild();
  }
  door() {
    const a = this.rot, d = this.r + 0.6;
    return { x: this.x + Math.sin(a) * d, z: this.z + Math.cos(a) * d };
  }
  workPoint(fx, fz) {
    const a = Math.atan2(fx - this.x, fz - this.z) + (Math.random() - 0.5) * 0.8, d = this.r + 0.5;
    return { x: this.x + Math.sin(a) * d, z: this.z + Math.cos(a) * d };
  }
  slots() { return this.def.slots ? this.def.slots[this.level] : 0; }
  housing() { return this.def.housing && this.state !== 'construct' ? this.def.housing[this.state === 'upgrade' ? this.level - 1 : this.level] : 0; }
  update(dt, t, night) {
    if (this.flame) {
      const s = 1 + Math.sin(t * 13 + this.id) * 0.12 + Math.sin(t * 7.3) * 0.08;
      this.flame.scale.set(1 + this.level * 0.15, s * (1 + this.level * 0.2), 1 + this.level * 0.15);
      this.flame.rotation.y = t * 2;
    }
    if (this.crops) {
      const g = this.state === 'done' ? this.growth : 0;
      this.crops.scale.set(1, 0.05 + g * 0.95, 1);
      this.crops.material.color.setRGB(0.6 + g * 0.5, 1.0, 0.5 - g * 0.1);
      this.crops.visible = this.state === 'done';
    }
  }
  serialize() { return { id: this.id, type: this.type, x: this.x, z: this.z, rot: this.rot, level: this.level, state: this.state, progress: this.progress, growth: this.growth, mode: this.mode, slotsWanted: this.slotsWanted }; }
  dispose() { this.mgr.game.scene.remove(this.group); }
}

export class BuildingManager {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.map = new Map();
    const ghostMat = this.ghostMat = new THREE.MeshLambertMaterial({ color: '#7fdc6a', transparent: true, opacity: 0.55, depthWrite: false });
    this.ghost = null;
    // vòng lãnh thổ
    const g = new THREE.RingGeometry(0.985, 1, 96); g.rotateX(-Math.PI / 2);
    this.territoryRing = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.6, depthWrite: false }));
    this.territoryRing.visible = false; this.territoryRing.renderOrder = 5;
    game.scene.add(this.territoryRing);
    const fg = new THREE.RingGeometry(0.8, 1, 32); fg.rotateX(-Math.PI / 2);
    this.footRing = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: '#7fdc6a', transparent: true, opacity: 0.8, depthWrite: false }));
    this.footRing.visible = false; this.footRing.renderOrder = 6;
    game.scene.add(this.footRing);
    this.ghostMat = ghostMat;
  }
  get(id) { return id == null ? null : this.map.get(id) || null; }
  add(d) {
    const b = new Building(this, d);
    this.list.push(b); this.map.set(b.id, b);
    this.game.nav.setBlock(b.x, b.z, b.r * 0.9, 1);
    this.game.world.clearArea(b.x, b.z, b.r + 0.4);
    return b;
  }
  remove(b) {
    this.game.nav.setBlock(b.x, b.z, b.r * 0.9, 0);
    b.dispose();
    this.list.splice(this.list.indexOf(b), 1); this.map.delete(b.id);
  }
  count(type, doneOnly = true) { return this.list.filter((b) => b.type === type && (!doneOnly || b.done || b.level > 0)).length; }
  ofType(type) { return this.list.filter((b) => b.type === type); }

  // ----- Đặt công trình -----
  check(type, x, z) {
    const g = this.game, w = g.world, def = BUILDINGS[type], r = def.r;
    if (!w.inBounds(x, z, 8)) return 'Quá sát mép bản đồ';
    const c = g.campfire();
    const terr = g.territory();
    if (!def.outside && Math.hypot(x - c.x, z - c.z) > terr - r) return 'Ngoài lãnh thổ bộ lạc — nâng cấp Lửa trại để mở rộng';
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (!FOW.explored(x + i * r, z + j * r)) return 'Vùng chưa được khám phá';
    let mn = 1e9, mx = -1e9;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const h = w.h(x + i * r / 2, z + j * r / 2); mn = Math.min(mn, h); mx = Math.max(mx, h); }
    if (mn < 0.35) return 'Không xây được trên nước';
    if (mx - mn > 1.6 + r * 0.15) return 'Đất quá dốc';
    for (const b of this.list) if (Math.max(Math.abs(b.x - x), Math.abs(b.z - z)) < b.r + r + 0.6) return 'Chồng lên công trình khác';
    for (const p of g.world.pois) if (Math.hypot(p.x - x, p.z - z) < r + 5) return 'Quá gần địa danh';
    if (type === 'water' && !g.nearestShore(x, z, 30)) return 'Cần xây gần sông hồ (trong 30 bước)';
    if (type === 'fishery' && !g.nearestFishSpot(x, z, 55)) return 'Cần xây gần sông hồ có đàn cá (trong 55 bước)';
    return null;
  }
  showGhost(type, x, z, rot) {
    if (!this.ghost || this.ghost.userData.type !== type) {
      if (this.ghost) this.game.scene.remove(this.ghost);
      this.ghost = makeModel(type, 0);
      this.ghost.traverse((o) => { if (o.isMesh) { o.material = this.ghostMat; o.castShadow = false; } });
      this.ghost.userData.type = type;
      this.game.scene.add(this.ghost);
    }
    const bad = this.check(type, x, z);
    this.ghostMat.color.set(bad ? '#ff6a4a' : '#7fdc6a');
    this.footRing.material.color.set(bad ? '#ff6a4a' : '#7fdc6a');
    this.ghost.visible = true;
    const y = Math.max(0.2, this.game.world.h(x, z));
    this.ghost.position.set(x, y, z); this.ghost.rotation.y = rot;
    this.footRing.visible = true; this.footRing.position.set(x, y + 0.15, z); this.footRing.scale.setScalar(BUILDINGS[type].r * 1.25);
    const c = this.game.campfire(), t = this.game.territory();
    this.territoryRing.visible = !BUILDINGS[type].outside;
    this.territoryRing.position.set(c.x, Math.max(0.4, this.game.world.h(c.x, c.z)) + 0.6, c.z); this.territoryRing.scale.setScalar(t);
    return bad;
  }
  hideGhost() { if (this.ghost) this.ghost.visible = false; this.footRing.visible = false; this.territoryRing.visible = false; }

  update(dt, t, night) {
    for (const b of this.list) b.update(dt, t, night);
  }
  serialize() { return this.list.map((b) => b.serialize()); }
  clearAll() { for (const b of [...this.list]) this.remove(b); NEXT = 1; }
}
export { buildMat };
