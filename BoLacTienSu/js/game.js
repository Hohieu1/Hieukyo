// Điều phối toàn bộ game: thế giới, kinh tế, dân cư, công trình, khám phá, lưu/tải.
import * as THREE from 'three';
import { World } from './world.js';
import { Environment, DAY_LENGTH } from './environment.js';
import { CameraRig } from './camera.js';
import { FOW } from './fow.js';
import { Nav } from './nav.js';
import { BuildingManager } from './buildings.js';
import { Villager, setNextVillagerId } from './villagers.js';
import { Wildlife } from './wildlife.js';
import { Explore } from './explore.js';
import { Quests } from './quests.js';
import { UI } from './ui.js';
import { RES, RES_KEYS, FOODS, BUILDINGS, ERAS, JOBS } from './data.js';
import { Character } from './character.js';
import { loadHumans } from './humans.js';
import { glowMat } from './models.js';
import { ANIMAL_NAMES } from './wildlife.js';
import { GameAudio } from './audio.js';
import { Fauna } from './fauna.js';
import { Enemies } from './enemies.js';
import { Dinos } from './dinos.js';
import { FirstPerson } from './fpv.js';
import { Avatar } from './avatar.js';
import { WEAPONS, ARMORS } from './data.js';

const SAVE_KEY = 'bolac3d.save.v2';      // v2: bản đồ lớn — bản lưu v1 (bản đồ nhỏ) không dùng được nữa
const OLD_SAVE_KEY = 'bolac3d.save.v1';
const SETTINGS_KEY = 'bolac3d.settings.v1';
const START_RES = { wood: 120, stone: 60, berry: 70, meat: 40, grain: 0, water: 80, tools: 5, copper: 0, iron: 0, gem: 0, fish: 20, hide: 10, flint: 10, gold: 0, bone: 0 };

const FAR = { x: 1e6, z: 1e6, level: 0, pos: { x: 1e6, z: 1e6 } };
const _frus = new THREE.Frustum(), _m4 = new THREE.Matrix4();

export class Game {
  constructor(canvas, setLoad) { this.canvas = canvas; this.setLoad = setLoad || (() => {}); }

  async init() {
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(innerWidth, innerHeight) < 900);
    this.mobile = mobile;
    let st = {}; try { st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch (e) { /* bỏ qua */ }
    this.settings = { quality: st.quality || (mobile ? 'low' : 'high'), music: st.music ?? 0.6, sfx: st.sfx ?? 0.8 };
    this.audio = new GameAudio(this);
    const low = this.settings.quality === 'low';
    this.quality = { low, shadows: true, shadowSize: low ? 1024 : 2048 };
    Character.lowShadows = low;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !low, powerPreference: 'high-performance' });
    this.applyQuality();
    r.shadowMap.enabled = true; r.shadowMap.type = low ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.5, 900);
    this.world = new World(this.scene, 1337, low, r);
    await this.world.build((p, t) => this.setLoad(0.12 + p * 0.68, t));
    // thế giới mở chỉ có khủng long: không cần tải mô hình người
    this.wild = true;
    this.setLoad(0.82, 'Đang tạo bầu trời…'); await tick();
    this.env = new Environment(this.scene, r, this.quality);
    this.rig = new CameraRig(this.camera, this.canvas, this.world);
    this.setLoad(0.86, 'Đang vẽ lối đi…'); await tick();
    this.nav = new Nav(this.world);
    this.buildings = new BuildingManager(this);
    this.wildlife = new Wildlife(this);
    this.fauna = new Fauna(this);
    this.enemies = new Enemies(this);
    this.dinos = new Dinos(this);
    this.fp = new FirstPerson(this);
    this.avatar = new Avatar(this);
    this.gear = { weapon: 0, armor: 0 };
    this.explore = new Explore(this);
    this.quests = new Quests(this);
    this.villagers = [];
    this.res = { ...START_RES };
    this.era = 0;
    this.speed = 1;
    this.paused = true;
    this.bonus = {};
    this.stats = this.freshStats();
    this.floats = [];
    this.ui = new UI(this);
    this.fireLight = new THREE.PointLight('#ff9a40', 0, 30, 1.6);
    this.scene.add(this.fireLight);
    this.selRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.9, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.9, depthWrite: false }));
    this.selRing.renderOrder = 6; this.selRing.visible = false; this.scene.add(this.selRing);
    this.rig.onTap = (x, y) => this.onTap(x, y);
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.started) this.save(true); });
    addEventListener('pagehide', () => { if (this.started) this.save(true); });
    this.setLoad(0.9, 'Khủng long đang thức giấc…'); await tick();
    this.clock = new THREE.Clock();
    this.saveT = 45;
    this.birthT = 15; this.uiT = 0; this.simT = 0;
    // khung cảnh ở menu chính
    FOW.reveal(0, 0, 30);
    r.setAnimationLoop(() => this.frame());
  }
  applyQuality() {
    const low = this.settings.quality === 'low';
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, low ? 1.25 : 2));
    this.renderer.setSize(innerWidth, innerHeight);
    if (this.env) { this.env.sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048); this.env.sun.shadow.map?.dispose(); this.env.sun.shadow.map = null; }
  }
  setQuality(q) { this.settings.quality = q; this.saveSettings(); this.applyQuality(); }
  saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* */ } }
  resize() { this.renderer.setSize(innerWidth, innerHeight); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); }
  freshStats() { return { harvest: Object.fromEntries(RES_KEYS.map((k) => [k, 0])), births: 0, deaths: 0, discovered: 0, visited: 0, tribesMet: 0, trades: 0, wolves: 0, bigKills: 0, raids: 0, raidsRepelled: 0, raidersKilled: 0, campsDestroyed: 0 }; }

  showStart() {
    if (this.wild) {
      document.body.classList.add('wild');
      document.getElementById('start').hidden = false;
      document.getElementById('btnContinue').hidden = true;
      document.getElementById('btnNew').onclick = () => { this.fullscreen(true); document.getElementById('start').hidden = true; this.startWild(); };
      document.getElementById('btnHelp').onclick = () => this.wildHelp();
      this.rig.focus(0, 6, 60); this.rig.goalYaw += 0.001;
      return;
    }
    const has = this.hasSave();
    try { this.oldSave = !has && !!localStorage.getItem(OLD_SAVE_KEY); } catch (e) { /* */ }
    document.getElementById('start').hidden = false;
    document.getElementById('btnContinue').hidden = !has;
    document.getElementById('btnContinue').onclick = () => { document.getElementById('start').hidden = true; if (!this.load()) this.newGame(); };
    document.getElementById('btnNew').onclick = () => {
      if (has) return this.ui.confirm('Chơi mới?', 'Tiến trình đã lưu sẽ bị ghi đè khi lưu lần tới.', () => { document.getElementById('start').hidden = true; this.newGame(); });
      document.getElementById('start').hidden = true; this.newGame();
    };
    document.getElementById('btnHelp').onclick = () => this.ui.help();
    this.rig.focus(0, 6, 60); this.rig.goalYaw += 0.001;
  }

  // ---------------- Bắt đầu / dọn dẹp ----------------
  reset() {
    this.fp?.exit(true);
    this.avatar?.leave(true);
    for (const v of this.villagers) v.dispose();
    this.villagers = [];
    this.buildings.clearAll();
    this.wildlife.clearAll();
    this.dinos.clearAll();
    this.enemies.reset();
    this.fauna.load([]);
    this.gear = { weapon: 0, armor: 0 };
    // khôi phục tài nguyên tự nhiên
    const w = this.world;
    // chỉ đặt lại những gì đã bị thay đổi (bản đồ có hàng chục nghìn cây)
    for (const t of w.trees) { t.res = 0; if (t.gone) continue; if (!t.alive || t.amount !== 60 || t.grow !== 1) { t.alive = true; t.amount = 60; t.grow = 1; w.setTreeMatrix(t); } }
    for (const b of w.bushes) { b.res = 0; if (b.gone) continue; if (!b.alive || b.amount !== b.max) { b.alive = true; b.amount = b.max; w.setBushMatrix(b); } }
    for (const k of w.rocks) { k.res = 0; if (k.gone) continue; if (!k.alive || k.amount !== k.max) { k.alive = true; k.amount = k.max; w.setRockMatrix(k); } }
    w.regrowQueue = [];
    for (const p of w.pois) { p.discovered = false; p.visited = false; }
    FOW.reset();
    this.res = { ...START_RES };
    this.era = 0; this.bonus = {}; this.stats = this.freshStats();
    this.explore = new Explore(this);
    this.quests = new Quests(this);
    this.env.time = 0.3; this.env.day = 1; this.env.setWeather('clear');
    this.selected = null;
    this.ui.closeSheet();
    this.ui.cancelPlace();
  }
  newGame() {
    this.reset();
    this.buildings.add({ type: 'campfire', x: 0, z: 0, state: 'done', progress: 1 });
    const people = [{ female: false, age: 9 }, { female: true, age: 7 }, { female: false, age: 4.5 }, { female: true, age: 4 }, { female: false, age: 1.2 }];
    people.forEach((p, i) => { const a = (i / people.length) * Math.PI * 2; this.spawnVillager({ ...p, x: Math.cos(a) * 4, z: Math.sin(a) * 4 + 0.5 }); });
    FOW.reveal(0, 0, 34);
    this.wildlife.populate();
    this.dinos.populate();
    this.started = true; this.paused = false;
    this.rig.focus(0, 4, 38);
    this.ui.show();
    this.ui.toast('Chào mừng tù trưởng! Mở tab Nhiệm vụ để xem việc cần làm.', 'good');
    setTimeout(() => this.ui.openTab('quests'), 600);
    if (this.oldSave) {
      this.oldSave = false;
      try { localStorage.removeItem(OLD_SAVE_KEY); } catch (e) { /* */ }
      setTimeout(() => this.ui.modal('Thế giới mới', '<p>Bản đồ giờ rộng gấp 20 lần, có biển, nhiều sông hồ, dãy núi, rừng rậm và thú dữ. Vì địa hình thay đổi hoàn toàn nên bản lưu cũ không dùng được — bộ lạc của bạn bắt đầu lại trên vùng đất mới.</p>', [{ label: 'Lên đường!', cls: 'ok' }]), 900);
    }
    this.save(true);
  }

  // thế giới mở: không làng, không người — chọn một loài rồi sống giữa thế giới khủng long
  // toàn màn hình (chỉ gọi từ một cú bấm); trình duyệt / khung xem không cho thì thôi
  get canFull() { const d = document; return !!(d.fullscreenEnabled || d.webkitFullscreenEnabled); }
  get isFull() { const d = document; return !!(d.fullscreenElement || d.webkitFullscreenElement); }
  fullscreen(on) {
    const d = document, el = d.documentElement;
    try {
      if (on && !this.isFull) {
        const r = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen?.();
        Promise.resolve(r).then(() => { try { screen.orientation?.lock?.('landscape')?.catch(() => {}); } catch (e) { /* */ } }).catch(() => {});
      } else if (!on && this.isFull) {
        const r = d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.();
        Promise.resolve(r).catch(() => {});
      }
    } catch (e) { /* bị từ chối */ }
  }
  startWild() {
    this.reset();
    FOW.revealAll();
    this.wildlife.populate();
    this.dinos.populate();
    this.started = true; this.paused = false;
    this.ui.show();
    this.avatar.picker(true);
  }
  wildHelp() {
    this.ui.modal('Cách chơi', `
      <p><b>Thế giới mở khủng long:</b> chọn một loài — khủng long săn mồi, ăn cỏ, thằn lằn bay hay cá sấu — rồi sống sót giữa vùng đất hoang 1,8 × 1,8 km có rừng, núi, sông hồ và biển.</p>
      <p><b>Di chuyển:</b> chạm vùng bên phải màn hình để hiện cần điều khiển (đẩy hết cỡ là chạy). Kéo màn hình để xoay nhìn. Máy tính: WASD, Shift chạy, kéo / lăn chuột.</p>
      <p><b>Đánh:</b> nút Đánh to và 5 chiêu đặc biệt bên trái (Space, 1–5). Chiêu tối thượng mở ở cấp 10.</p>
      <p><b>100 cấp, lớn dần:</b> bạn nở ra là con non bé xíu, lớn dần theo cấp và trưởng thành ở cấp 40. Chỉ cần còn no là kinh nghiệm tự tăng theo thời gian thực; đi săn, hạ con khác thì lên cấp nhanh hơn nhiều. Càng xa trung tâm bản đồ, khủng long càng cấp cao. Mỗi loài lên cấp riêng và được lưu lại.</p>
      <p><b>Đàn và bầy:</b> loài ăn cỏ đi thành đàn 4–5 con; thú săn và cá sấu đi bầy 2–3 con, có con đi lẻ. Con to không sợ con bé: khi bạn còn là con non, khủng long lớn sẽ đuổi đánh hoặc săn bạn.</p>
      <p><b>Sinh sản:</b> khủng long hoang dã kết đôi (♂ ♀ 💕), tới mùa thì tìm nhau rồi con cái đắp tổ đẻ trứng và đứng canh (🥚). Trứng nở ra con non đi theo mẹ, lớn dần thành con trưởng thành. Thú săn có thể ăn trộm trứng (nút Ăn cạnh tổ), nhưng coi chừng con mẹ!</p>
      <p><b>Rình mồi (nút Rình / phím C):</b> đi chậm, nép mình để con mồi khó phát hiện; đòn đầu tiên chí mạng ×3.</p>
      <p><b>Sinh tồn:</b> giữ thanh No và Thể lực. Thú ăn cỏ ăn cỏ (F), thú săn ăn xác con mồi, cá sấu và thằn lằn bay bắt cá. Bầy thú săn sẽ vây đánh bạn — xem chữ ⚠ để né đòn nặng.</p>
      <p><b>Góc nhìn:</b> V hoặc nút Góc nhìn để đổi góc nhìn thứ nhất (thấy mõm, hàm) và thứ ba.</p>`, [{ label: 'Vào chơi', cls: 'ok' }]);
  }

  // ---------------- Tài nguyên ----------------
  campfire() { if (this.wild) return FAR; return this.buildings.list.find((b) => b.type === 'campfire') || { x: 0, z: 0, level: 0 }; }
  territory() { const c = this.campfire(); let t = BUILDINGS.campfire.territory[c.level || 0]; if (this.buildings.count('totem')) t += 8; return t; }
  cap(k) {
    let c = BUILDINGS.campfire.cap[this.campfire().level || 0];
    for (const b of this.buildings.list) if (b.type === 'storage' && (b.done || b.level > 0)) c += BUILDINGS.storage.cap[b.done ? b.level : b.level - 1];
    if (k === 'gem') return Math.max(30, Math.floor(c / 4));
    if (k === 'tools') return Math.floor(c / 2);
    return c;
  }
  resName(k) { return RES[k]?.name || k; }
  has(cost) { for (const [k, n] of Object.entries(cost)) if ((this.res[k] || 0) < n) return false; return true; }
  pay(cost) { if (!this.has(cost)) return false; for (const [k, n] of Object.entries(cost)) this.res[k] -= n; return true; }
  addRes(k, n, pos, overCap) {
    const before = this.res[k];
    const cap = this.cap(k);
    this.res[k] = overCap ? Math.max(before, Math.min(before + n, Math.max(cap, before + n))) : Math.min(cap, before + n);
    const got = this.res[k] - before;
    if (got > 0) this.stats.harvest[k] += got;
    if (pos && !overCap) this.audio.work('drop', pos.x, pos.z);
    if (pos) this.floatText(pos, `+${got} ${RES[k].name}`, got < n ? '#ff9a7a' : '#fff');
    if (got < n && !overCap && (!this.capWarnT || this.capWarnT < performance.now())) { this.capWarnT = performance.now() + 20000; this.ui.toast(`Kho ${RES[k].name.toLowerCase()} đã đầy — xây/ nâng cấp Kho chứa`, 'bad'); }
    return got;
  }
  foodTotal() { return FOODS.reduce((s, k) => s + this.res[k], 0); }
  takeFood() {
    const k = [...FOODS].sort((a, b) => this.res[b] - this.res[a])[0];
    if (this.res[k] < 1) return null;
    this.res[k] = Math.max(0, this.res[k] - 2);
    return k;
  }
  weaponMult() { return 1 + (this.gear?.weapon || 0) * 0.1; }
  // rèn vũ khí / giáp mới cho cả bộ lạc ở Lò rèn
  forgeCheck(kind) {
    const list = kind === 'weapon' ? WEAPONS : ARMORS, next = list[this.gear[kind] + 1];
    if (!next) return 'Đã rèn được loại tốt nhất';
    const f = this.buildings.list.find((b) => b.type === 'forge');
    if (!f || (!f.done && f.level === 0)) return 'Cần xây xong Lò rèn vũ khí';
    const lv = f.done ? f.level : f.level - 1;
    if (lv < next.forge) return `Cần nâng Lò rèn lên cấp ${next.forge + 1}`;
    if (this.era < next.era) return `Cần ${ERAS[next.era].name}`;
    if (!this.has(next.cost)) return 'Chưa đủ nguyên liệu';
    return null;
  }
  forgeUpgrade(kind) {
    const bad = this.forgeCheck(kind);
    if (bad) return this.ui.toast(bad, 'bad');
    const list = kind === 'weapon' ? WEAPONS : ARMORS, next = list[this.gear[kind] + 1];
    this.pay(next.cost);
    this.gear[kind]++;
    this.audio.event('forge');
    const f = this.buildings.list.find((b) => b.type === 'forge');
    if (f) this.floatText(f, next.name + '!', '#ffd27a');
    this.ui.toast(`Lò rèn đã làm xong ${next.name} cho cả bộ lạc!`, 'good');
    for (const v of this.villagers) v.updateLook();
    this.ui.refreshSheet();
  }
  toolRecipe() { return [{ wood: 3, stone: 2 }, { wood: 3, stone: 2 }, { wood: 2, stone: 1, copper: 1 }, { wood: 2, stone: 1, iron: 1 }][this.era]; }
  deposit(v) {
    if (!v.carry) return;
    const mult = this.bonus.work || 1;
    this.addRes(v.carry.type, Math.round(v.carry.amount * mult), v.pos);
    v.carry = null; v.updateLook();
  }
  nearestStorage(x, z) {
    let best = null, bd = 1e9;
    for (const b of this.buildings.list) {
      if (!(b.type === 'campfire' || (b.type === 'storage' && (b.done || b.level > 0)))) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) return null;
    const a = Math.atan2(x - best.x, z - best.z) + (Math.random() - 0.5) * 0.6, r = best.type === 'campfire' ? 2.0 : best.r + 0.6;
    return { x: best.x + Math.sin(a) * r, z: best.z + Math.cos(a) * r, b: best };
  }
  nearestConstruction(x, z) {
    let best = null, bd = 1e9;
    for (const b of this.buildings.list) {
      if (b.done) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  nearestFishSpot(x, z, R) { let ok = false; this.fauna.hash.query(x, z, R, (s) => { if (s.shore && Math.hypot(s.x - x, s.z - z) < R) ok = true; }); return ok; }
  nearestShore(x, z, maxD = 70) {
    let best = null, bd = maxD;
    this.world.shoreHash.query(x, z, maxD, (p) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd && FOW.explored(p.x, p.z)) { bd = d; best = p; } });
    return best;
  }
  findNode(kind, x, z, mode, v) {
    const w = this.world, hash = kind === 'tree' ? w.treeHash : kind === 'bush' ? w.bushHash : w.rockHash;
    const maxRes = kind === 'rock' ? 2 : 1, R = kind === 'rock' && mode !== 'stone' ? 90 : 48;
    let best = null, bd = R * R;
    hash.query(x, z, R, (n) => {
      if (!n.alive || n.amount < (kind === 'bush' ? 2 : 1) || (n.res || 0) >= maxRes) return;
      if (kind === 'tree' && n.grow < 1) return;
      if (kind === 'rock' && n.type !== mode) return;
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d >= bd || !FOW.explored(n.x, n.z)) return;
      bd = d; best = n;
    });
    return best;
  }
  harvestNode(kind, n, want) {
    const w = this.world;
    if (!n.alive) return 0;
    const take = Math.min(want, Math.floor(n.amount));
    if (take <= 0) return 0;
    n.amount -= take;
    if (kind === 'tree') { if (n.amount <= 0) { n.alive = false; w.setTreeMatrix(n); w.scheduleRegrow(n, 200 + Math.random() * 150); } }
    else if (kind === 'bush') w.setBushMatrix(n);
    else { if (n.amount <= 0) n.alive = false; w.setRockMatrix(n); }
    return take;
  }

  // ---------------- Dân cư ----------------
  spawnVillager(d) {
    const v = new Villager(this, d);
    this.villagers.push(v);
    this.assignHome(v);
    return v;
  }
  killVillager(v, why) {
    this.villagers.splice(this.villagers.indexOf(v), 1);
    v.dispose();
    this.stats.deaths++;
    this.audio.event('death');
    this.ui.toast(`${v.name} đã ${why}.`, 'bad');
    if (this.selected === v) this.select(null);
  }
  housingCap() { return this.buildings.list.reduce((s, b) => s + b.housing(), 0); }
  assignHome(v) {
    const homes = this.buildings.list.filter((b) => b.type === 'hut' && b.housing() > 0);
    if (v.home && homes.some((h) => h.id === v.home && this.villagers.filter((x) => x.home === h.id).length <= h.housing())) return;
    v.home = null;
    for (const h of homes) {
      const n = this.villagers.filter((x) => x.home === h.id).length;
      if (n < h.housing()) { v.home = h.id; return; }
    }
  }
  countJob(job) { return this.villagers.filter((v) => v.job === job || (job !== 'scout' && v.job === 'scout' && v.prevJob === job)).length; }
  workers(b) { return this.villagers.filter((v) => v.workplace === b.id); }
  addWorker(b) {
    if (!b.def.job) return;
    if (this.workers(b).length >= b.slots()) return this.ui.toast('Đã đủ chỗ làm — nâng cấp để thêm', 'bad');
    const free = this.villagers.filter((v) => !v.isChild && (v.job === 'idle' || v.job === 'builder'));
    if (!free.length) return this.ui.toast('Không còn ai rảnh. Hãy rút bớt người ở công việc khác.', 'bad');
    free.sort((a, c) => Math.hypot(a.pos.x - b.x, a.pos.z - b.z) - Math.hypot(c.pos.x - b.x, c.pos.z - b.z));
    this.setJob(free[0], b.def.job, b);
  }
  removeWorker(b) {
    const w = this.workers(b);
    if (!w.length) return;
    this.setJob(w[w.length - 1], 'idle', null);
  }
  setJob(v, job, b) {
    if (v.isChild) return;
    v.stopTask(); v.clear();
    v.job = job; v.workplace = b ? b.id : null;
    v.asleep = false; v.char.root.visible = true;
    v.updateLook();
    this.ui.refreshSheet();
  }
  onGrownUp(v) { this.ui.toast(`${v.name} đã trưởng thành và có thể làm việc`, 'good'); }
  birthTick() {
    const pop = this.villagers.length, cap = this.housingCap();
    if (pop >= cap) return;
    if (this.foodTotal() < pop * 2.5 || this.res.water < pop * 1.5) return;
    const moms = this.villagers.filter((v) => v.female && !v.isChild && v.age < 20 && v.home), dads = this.villagers.filter((v) => !v.female && !v.isChild);
    if (!moms.length || !dads.length) return;
    const chance = 0.22 * (this.bonus.birth || 1) * (this.buildings.count('totem') ? 1.4 : 1);
    if (Math.random() > chance) return;
    const m = moms[Math.floor(Math.random() * moms.length)];
    const c = this.spawnVillager({ x: m.pos.x + 0.6, z: m.pos.z, age: 0.02 });
    c.home = m.home;
    this.stats.births++;
    this.audio.event('birth');
    this.ui.toast(`Một em bé chào đời: ${c.name}! (mẹ: ${m.name})`, 'good');
    this.floatText(c.pos, 'Em bé chào đời!', '#ffd27a');
  }
  wolvesActive() { const c = this.campfire(); return this.wildlife.threats(c.x, c.z, this.territory() + 30).some((e) => e.kind !== 'snake'); }

  // ---------------- Thời kỳ ----------------
  eraCheck() {
    const next = ERAS[this.era + 1];
    if (!next) return null;
    const miss = [];
    if (this.villagers.length < next.req.pop) miss.push(`Cần ${next.req.pop} dân (có ${this.villagers.length})`);
    for (const [t, n] of Object.entries(next.req.build || {})) if (this.buildings.count(t) < n) miss.push(`Cần ${n} ${BUILDINGS[t].name}`);
    for (const [k, n] of Object.entries(next.cost)) if (this.res[k] < n) miss.push(`Cần ${n} ${RES[k].name} (có ${Math.floor(this.res[k])})`);
    return miss;
  }
  advanceEra() {
    const miss = this.eraCheck();
    if (!miss || miss.length) return false;
    this.pay(ERAS[this.era + 1].cost);
    this.era++;
    this.audio.event('era');
    for (const v of this.villagers) v.updateLook();
    this.ui.modal(ERAS[this.era].name, `<p>Bộ lạc của bạn đã bước vào <b>${ERAS[this.era].name}</b>!</p><p>${ERAS[this.era].desc}</p>`, [{ label: 'Tiến lên!', cls: 'ok' }]);
    this.floatText(this.campfire(), ERAS[this.era].name + '!', '#ffd27a');
    return true;
  }

  // ---------------- Công trình ----------------
  buildCost(type, level = 0) { return BUILDINGS[type].cost[level]; }
  canBuildType(type) {
    const d = BUILDINGS[type];
    if (d.era[0] > this.era) return `Cần ${ERAS[d.era[0]].name}`;
    if (d.unique && this.buildings.list.some((b) => b.type === type)) return 'Chỉ được xây 1';
    return null;
  }
  placeBuilding(type, x, z, rot) {
    const bad = this.buildings.check(type, x, z) || this.canBuildType(type);
    if (bad) { this.ui.toast(bad, 'bad'); return null; }
    if (!this.pay(this.buildCost(type))) { this.ui.toast('Không đủ tài nguyên', 'bad'); return null; }
    const b = this.buildings.add({ type, x, z, rot });
    this.audio.event('place');
    this.ui.toast(`Bắt đầu xây ${b.name}. Dân rảnh rỗi sẽ đến xây.`);
    return b;
  }
  upgradeBuilding(b) {
    if (b.level >= b.maxLevel) return;
    const lv = b.level + 1;
    if (BUILDINGS[b.type].era[lv] > this.era) return this.ui.toast(`Cần ${ERAS[BUILDINGS[b.type].era[lv]].name}`, 'bad');
    if (!b.done) return;
    if (!this.pay(this.buildCost(b.type, lv))) return this.ui.toast('Không đủ tài nguyên', 'bad');
    b.startUpgrade();
    this.ui.toast(`Đang nâng cấp ${b.name} lên cấp ${lv + 1}`);
    this.ui.refreshSheet();
  }
  demolish(b) {
    if (b.type === 'campfire') return;
    for (const v of this.workers(b)) this.setJob(v, 'idle', null);
    for (const v of this.villagers) if (v.home === b.id) v.home = null;
    if (b.goats) for (const g of b.goats) this.wildlife.remove(g);
    // hoàn lại một nửa chi phí cấp hiện tại
    const c = this.buildCost(b.type, b.level);
    for (const [k, n] of Object.entries(c)) this.res[k] = Math.min(this.cap(k), this.res[k] + Math.floor(n / 2));
    this.buildings.remove(b);
    for (const v of this.villagers) this.assignHome(v);
    this.select(null);
  }
  onBuildingDone(b, upgrade) {
    this.audio.event('built');
    this.ui.toast(`${b.name} ${upgrade ? 'đã nâng lên cấp ' + (b.level + 1) : 'đã xây xong'}!`, 'good');
    this.floatText(b, upgrade ? 'Nâng cấp xong!' : 'Xây xong!', '#9fe07a');
    if (b.type === 'hut') for (const v of this.villagers) this.assignHome(v);
    if (b.type === 'tower') FOW.reveal(b.x, b.z, BUILDINGS.tower.reveal[b.level]);
    if (b.type === 'pen') this.stockPen(b);
    if (b.type === 'campfire') this.ui.toast(`Lãnh thổ mở rộng tới bán kính ${this.territory()}`, 'good');
    // tự động giao việc cho người rảnh nếu công trình mới có chỗ làm
    if (!upgrade && b.def.job) for (let i = 0; i < Math.min(b.slots(), 1); i++) {
      const free = this.villagers.filter((v) => !v.isChild && v.job === 'idle');
      if (free.length) { this.addWorker(b); this.ui.toast(`${this.workers(b).slice(-1)[0]?.name || 'Một người'} trở thành ${JOBS[b.def.job].name}`); }
    }
    this.ui.refreshSheet();
  }
  stockPen(b) {
    b.goats = b.goats || [];
    const want = 3 + b.level * 2;
    while (b.goats.length < want) b.goats.push(this.wildlife.spawn('goat', b.x + (Math.random() - 0.5) * 4, b.z + (Math.random() - 0.5) * 4, { pen: b }));
  }

  // ---------------- Chọn & ra lệnh ----------------
  onTap(cx, cy) {
    if (this.wild) return;
    if (this.ui.placing) { const p = this.rig.groundPoint(cx, cy, 0.5); if (p) this.ui.movePlacement(p.x, p.z); return; }
    const ray = this.rig.raycaster(cx, cy);
    const gp = this.world.raycast(ray.ray) || this.rig.groundPoint(cx, cy);
    if (this.ui.ordering && this.selected instanceof Villager) return this.orderAt(cx, cy, gp);
    // dân làng: tìm theo khoảng cách trên màn hình
    let best = null, bd = this.mobile ? 34 : 26;
    const v3 = new THREE.Vector3();
    for (const v of this.villagers) {
      if (!v.char.root.visible) continue;
      v3.set(v.pos.x, v.pos.y + 0.9, v.pos.z).project(this.camera);
      const sx = (v3.x + 1) / 2 * innerWidth, sy = (1 - v3.y) / 2 * innerHeight, d = Math.hypot(sx - cx, sy - cy);
      if (d < bd) { bd = d; best = v; }
    }
    if (best) return this.select(best);
    const dn = this.dinos.pick(cx, cy, this.camera, this.mobile ? 34 : 26);
    if (dn) return this.select(dn);
    const bh = ray.intersectObjects(this.buildings.list.map((b) => b.group), true)[0];
    if (bh) { let o = bh.object; while (o && !o.userData.building) o = o.parent; if (o) return this.select(o.userData.building); }
    if (gp) {
      for (const p of this.world.pois) if (p.discovered && Math.hypot(p.x - gp.x, p.z - gp.z) < 7) return this.selectPOI(p);
      const nest = this.dinos.nestAt(gp);
      if (nest) return this.select(nest);
      for (const b of this.buildings.list) if (Math.hypot(b.x - gp.x, b.z - gp.z) < b.r + 0.5) return this.select(b);
      if (!FOW.explored(gp.x, gp.z)) return this.ui.fogTap(gp);
      const node = this.nodeAt(gp);
      if (node) return this.ui.nodeInfo(node);
    }
    this.select(null);
  }
  nodeAt(p) {
    const w = this.world; let best = null, bd = 2.2;
    for (const [kind, hash] of [['tree', w.treeHash], ['bush', w.bushHash], ['rock', w.rockHash]]) hash.query(p.x, p.z, 4, (n) => {
      if (!n.alive) return;
      const d = Math.hypot(n.x - p.x, n.z - p.z) - (kind === 'rock' ? n.s * 0.6 : 0);
      if (d < bd) { bd = d; best = { kind, n }; }
    });
    return best;
  }
  orderAt(cx, cy, gp) {
    const v = this.selected;
    if (!gp) return;
    const b = this.buildings.list.find((b) => Math.hypot(b.x - gp.x, b.z - gp.z) < b.r + 0.5);
    if (b && !b.done) { v.stopTask(); v.clear(); v.order = 'build'; v.planBuild(); this.ui.toast(`${v.name} đi giúp xây ${b.name}`); return; }
    const poi = this.world.pois.find((p) => p.discovered && Math.hypot(p.x - gp.x, p.z - gp.z) < 7);
    if (poi) { this.explore.sendScout(poi.x, poi.z, poi, v); return; }
    if (!FOW.explored(gp.x, gp.z)) { this.explore.sendScout(gp.x, gp.z, null, v); return; }
    const node = this.nodeAt(gp);
    if (node) { v.commandHarvest(node.kind, node.n); this.ui.toast(`${v.name}: ${v.status}`); return; }
    v.commandMove(gp.x, gp.z);
    this.floatText({ x: gp.x, z: gp.z }, 'Đến đây', '#ffd27a');
  }
  select(o) {
    this.selected = o;
    this.ui.ordering = false;
    if (!o) { this.ui.closeSheet(); return; }
    this.ui.openSelection(o);
  }
  selectPOI(p) { this.selected = null; this.ui.openPOI(p); }

  // ---------------- Vòng lặp ----------------
  frame() {
    let rdt = Math.min(0.05, this.clock.getDelta());
    const dt = this.paused || !this.started ? 0 : rdt * this.speed;
    this.rig.update(rdt);
    this.camera.updateMatrixWorld();
    _frus.setFromProjectionMatrix(_m4.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    Character.view = { cam: this.camera.position, frustum: _frus };
    const sub = Math.max(1, Math.ceil(dt / 0.05));
    for (let i = 0; i < sub; i++) this.sim(dt / sub);
    if (!this.started) this.env.update(rdt * 0.3, this.rig.target, this.rig.dist);
    this.world.update(this.started ? dt : rdt, this.env.light);
    this.world.frame(this.camera, this.rig.target, this.rig.dist, this.scene.fog.far);
    this.fauna.frame(rdt, this.rig.target, this.rig.dist);
    FOW.time.value += rdt;
    FOW.flush();
    const wu = this.world.waterUniforms, fog = this.scene.fog;
    wu.uSunDir.value.copy(this.env.sun.position).sub(this.env.sun.target.position).normalize();
    wu.uLight.value = this.env.light; wu.uSky.value.copy(fog.color);
    wu.fogColor.value.copy(fog.color); wu.fogNear.value = fog.near; wu.fogFar.value = fog.far;
    if (Math.abs(this.camera.far - (fog.far + 40)) > 5) { this.camera.far = fog.far + 40; this.camera.updateProjectionMatrix(); }
    // ánh lửa trại ban đêm
    const c = this.campfire();
    const glow = this.env.night;
    this.fireLight.position.set(c.x, (this.world.h(c.x, c.z) || 1) + 2.2, c.z);
    this.fireLight.intensity = (8 + Math.sin(performance.now() * 0.013) * 1.5) * (0.25 + glow) * (1 + (c.level || 0) * 0.3);
    this.fireLight.distance = 26 + (c.level || 0) * 6;
    glowMat.opacity = Math.min(0.9, glow * 1.2);
    this.buildings.update(dt, performance.now() / 1000, glow > 0.5);
    // vòng chọn
    const s = this.selected;
    if (s) {
      const p = s.pos || s, r = s.r ? s.r * 1.3 : 1;
      this.selRing.visible = !(s.pos && !s.char.root.visible);
      this.selRing.position.set(p.x, (s.pos ? s.pos.y : this.world.h(p.x, p.z)) + 0.08, p.z);
      this.selRing.scale.setScalar(r * (1 + Math.sin(performance.now() * 0.006) * 0.06));
    } else this.selRing.visible = false;
    this.updateFloats(rdt);
    this.audio.update(rdt);
    this.uiT -= rdt;
    if (this.uiT <= 0 && this.started) { this.uiT = 0.25; this.ui.update(); }
    this.renderer.render(this.scene, this.camera);
  }
  sim(dt) {
    if (dt <= 0) return;
    this.simT += dt;
    this.env.update(dt, this.rig.target, this.rig.dist);
    if (this.wild) {
      this.wildlife.update(dt);
      this.dinos.update(dt);
      this.fauna.update(dt);
      return;
    }
    for (let i = this.villagers.length - 1; i >= 0; i--) { const v = this.villagers[i]; if (v) v.update(dt); }
    this.defendTick();
    this.wildlife.update(dt);
    this.dinos.update(dt);
    this.fauna.update(dt);
    this.enemies.update(dt);
    this.explore.update();
    this.quests.update(dt);
    // bụi quả mọc lại
    this.bushT = (this.bushT || 0) - dt;
    if (this.bushT <= 0) {
      this.bushT = 4;
      for (const b of this.world.bushes) if (b.alive && b.amount < b.max) { const was = b.amount; b.amount = Math.min(b.max, b.amount + 7 * 0.12); if (Math.floor(was) !== Math.floor(b.amount)) this.world.setBushMatrix(b); }
    }
    // ruộng tự lớn chậm, chuồng
    for (const b of this.buildings.list) if (b.type === 'farm' && b.done) b.growth = Math.min(1, b.growth + dt * 0.002 * (this.env.weather === 'rain' ? 2 : 1));
    this.birthT -= dt;
    if (this.birthT <= 0) { this.birthT = 20; this.birthTick(); }
    // hao mòn công cụ mỗi ngày
    if (this.lastDay !== this.env.day) {
      if (this.lastDay) {
        const w = this.villagers.filter((v) => v.job !== 'idle' && !v.isChild).length;
        this.res.tools = Math.max(0, this.res.tools - Math.ceil(w / 8));
        this.audio.event('dawn');
        this.enemies.newDay();
        this.ui.toast(`Bình minh ngày ${this.env.day}. ${this.env.weatherName}.`);
        if (this.foodTotal() < this.villagers.length * 2) this.ui.toast('Kho lương thực sắp cạn! Giao thêm người hái lượm / săn bắt.', 'bad');
        if (this.res.water < this.villagers.length * 2) this.ui.toast('Nước sắp cạn! Giao thêm người gánh nước.', 'bad');
      }
      this.lastDay = this.env.day;
    }
    this.saveT -= dt / this.speed;
    if (this.saveT <= 0) { this.saveT = 45; this.save(true); }
  }
  // thợ săn bảo vệ làng khỏi sói, báo, hổ và rắn độc bò vào làng
  defendTick() {
    this.defT = (this.defT || 0) - 1;
    if (this.defT > 0) return;
    this.defT = 10;
    const c = this.campfire();
    const threats = this.wildlife.threats(c.x, c.z, this.territory() + 30);
    if (!threats.length) return;
    for (const v of this.villagers) {
      if (v.job !== 'hunt' || v.isChild || v.health < 35 || v.party || v.order || v.mission || v.mount || v.ctrl) continue;
      if (v.defending && this.simT - v.defending < 20) continue;
      const w = threats.reduce((a, b) => (Math.hypot(a.x - v.pos.x, a.z - v.pos.z) < Math.hypot(b.x - v.pos.x, b.z - v.pos.z) ? a : b));
      if (Math.hypot(w.x - v.pos.x, w.z - v.pos.z) > 60) continue;
      const nm = ANIMAL_NAMES[w.kind];
      v.clear(); v.asleep = false; v.char.root.visible = true; v.defending = this.simT;
      v.status = w.kind === 'snake' ? 'Đi diệt rắn độc' : `Xua đuổi ${nm}!`;
      v.goto(w.x, w.z, { run: true }).do((vv) => {
        vv.defending = false;
        if (!w.alive) return;
        if (Math.hypot(w.x - vv.pos.x, w.z - vv.pos.z) > 8) return;
        vv.anim('hunt', 1, { face: w, tool: 'spear' }).do(() => {
          if (!w.alive) return;
          w.hp -= 1 + Math.floor(WEAPONS[this.gear.weapon].atk / 16);
          if (w.hp <= 0) {
            this.wildlife.kill(w);
            if (w.kind === 'tiger' || w.kind === 'leopard') { this.stats.bigKills = (this.stats.bigKills || 0) + 1; this.addRes('meat', w.kind === 'tiger' ? 14 : 9, vv.pos); if (w.kind === 'tiger') this.addRes('gem', 1, null, true); }
            else if (w.kind === 'wolf') this.addRes('meat', 4, vv.pos);
            this.ui.toast(`${vv.name} đã hạ ${w.kind === 'snake' ? 'con rắn độc' : 'một con ' + nm}!`, 'good');
          } else {
            // bị thương thì bỏ chạy khỏi làng
            const a = Math.atan2(w.x - c.x, w.z - c.z); w.target = { x: w.x + Math.sin(a) * 30, z: w.z + Math.cos(a) * 30 };
            if (w.kind !== 'snake') { w.hurtT = 6; if (w.raider) w.bites = 9; }
          }
        });
      });
    }
  }
  explorePct() { return FOW.percent(); }

  // ---------------- Chữ nổi ----------------
  floatText(pos, text, color = '#fff') {
    const el = document.createElement('div');
    el.className = 'float'; el.textContent = text; el.style.color = color;
    document.body.appendChild(el);
    const y = (pos.y ?? this.world.h(pos.x, pos.z)) + 2.2;
    this.floats.push({ el, p: new THREE.Vector3(pos.x, y, pos.z), t: 0 });
    if (this.floats.length > 8) { const f = this.floats.shift(); f.el.remove(); }
  }
  updateFloats(dt) {
    const v = new THREE.Vector3();
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.t += dt;
      if (f.t > 1.6) { f.el.remove(); this.floats.splice(i, 1); continue; }
      v.copy(f.p); v.y += f.t * 1.2; v.project(this.camera);
      const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight;
      f.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
      f.el.style.opacity = v.z > 1 ? 0 : String(1 - Math.max(0, f.t - 1) / 0.6);
    }
  }

  // ---------------- Lưu / tải ----------------
  serialize() {
    const w = this.world;
    // chỉ lưu những cây / bụi / đá đã thay đổi: [chỉ số, giá trị]
    const nodes = (list, changed, f) => { const out = []; list.forEach((n, i) => { if (changed(n)) out.push(i, f(n)); }); return out; };
    return {
      v: 2, savedAt: Date.now(), era: this.era, res: this.res, bonus: this.bonus, stats: this.stats, speed: this.speed,
      env: this.env.serialize(), fow: FOW.serialize(),
      buildings: this.buildings.serialize(), villagers: this.villagers.map((v) => v.serialize()),
      trees: nodes(w.trees, (t) => !t.gone && (!t.alive || t.grow < 1 || t.amount !== 60), (t) => (t.alive ? (t.grow < 1 ? +t.grow.toFixed(2) : t.amount) : -1)),
      bushes: nodes(w.bushes, (b) => !b.gone && (!b.alive || Math.floor(b.amount) !== b.max), (b) => (b.alive ? Math.floor(b.amount) : -1)),
      rocks: nodes(w.rocks, (k) => !k.gone && (!k.alive || k.amount !== k.max), (k) => (k.alive ? k.amount : -1)),
      wild: this.wildlife.serialize(), explore: this.explore.serialize(), quests: this.quests.serialize(),
      gear: this.gear, foes: this.enemies.serialize(), fish: this.fauna.serialize(), dinos: this.dinos.serialize(),
      cam: { x: this.rig.goal.x, z: this.rig.goal.z, yaw: this.rig.goalYaw, dist: this.rig.goalDist },
    };
  }
  save(silent) {
    if (!this.started || this.wild) return false;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.serialize()));
      if (!silent) this.ui.toast('Đã lưu tiến trình', 'good');
      return true;
    } catch (e) { if (!silent) this.ui.toast('Không lưu được (trình duyệt chặn bộ nhớ)', 'bad'); return false; }
  }
  hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
  exportSave() { return btoa(unescape(encodeURIComponent(JSON.stringify(this.serialize())))); }
  importSave(code) {
    try { const s = JSON.parse(decodeURIComponent(escape(atob(code.trim())))); if (s.v !== 2) return false; this.applySave(s); return true; } catch (e) { return false; }
  }
  load() {
    let s;
    try { s = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return false; }
    if (!s || s.v !== 2) return false;
    try { this.applySave(s); return true; } catch (e) { console.error(e); this.ui.toast('Bản lưu bị lỗi, bắt đầu game mới', 'bad'); return false; }
  }
  applySave(s) {
    this.reset();
    const w = this.world;
    this.era = s.era; Object.assign(this.res, s.res); this.bonus = s.bonus || {};
    this.gear = Object.assign({ weapon: 0, armor: 0 }, s.gear || {});
    const fresh = this.freshStats();
    this.stats = Object.assign(fresh, s.stats || {});
    this.stats.harvest = Object.assign(this.freshStats().harvest, (s.stats || {}).harvest || {});
    this.speed = s.speed || 1;
    this.env.load(s.env);
    this.lastDay = this.env.day;
    FOW.load(s.fow);
    const each = (arr, fn) => { for (let i = 0; i + 1 < arr.length; i += 2) fn(arr[i + 1], arr[i]); };
    each(s.trees, (a, i) => { const t = w.trees[i]; if (!t || t.gone) return; if (a < 0) { t.alive = false; t.amount = 0; w.scheduleRegrow(t, 120 + Math.random() * 200); } else if (a < 1) { t.grow = a; t.amount = Math.round(60 * a); w.scheduleRegrow(t, 0); } else t.amount = a; w.setTreeMatrix(t); });
    each(s.bushes, (a, i) => { const b = w.bushes[i]; if (!b || b.gone) return; if (a < 0) b.alive = false; else b.amount = a; w.setBushMatrix(b); });
    each(s.rocks, (a, i) => { const k = w.rocks[i]; if (!k || k.gone) return; if (a < 0) k.alive = false; else k.amount = a; w.setRockMatrix(k); });
    for (const d of s.buildings) { const b = this.buildings.add(d); if (b.type === 'pen' && b.done) this.stockPen(b); }
    let maxId = 0;
    for (const d of s.villagers) { this.spawnVillager(d); maxId = Math.max(maxId, d.id); }
    setNextVillagerId(maxId + 1);
    for (const v of this.villagers) this.assignHome(v);
    this.wildlife.load(s.wild || []);
    this.enemies.load(s.foes);
    this.fauna.load(s.fish);
    this.dinos.load(s.dinos);
    if (this.wildlife.list.length < 10) this.wildlife.populate();
    this.explore.load(s.explore || {});
    this.quests.load(s.quests);
    this.started = true; this.paused = false;
    if (s.cam) { this.rig.focus(s.cam.x, s.cam.z, s.cam.dist); this.rig.goalYaw = s.cam.yaw; }
    this.ui.show();
    this.ui.toast(`Chào mừng trở lại! Ngày ${this.env.day} — ${ERAS[this.era].name}`, 'good');
  }
}
