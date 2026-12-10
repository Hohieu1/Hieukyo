// Ghép mọi hệ thống: renderer, thành phố, trời, nhân vật, camera, giao diện, lưu / tải.
// Mô phỏng chạy bước cố định SIM_HZ; hình vẽ theo khung hình của trình duyệt.
import * as THREE from 'three';
import { SIM_HZ, QUALITY, TIME } from './config.js';
import { EventBus } from './core/events.js';
import { Input } from './core/input.js';
import { writeSave, readSave, readSettings, writeSettings } from './core/save.js';
import { Collision } from './world/collision.js';
import { makeTextures } from './world/textures.js';
import { EnvAssets } from './world/envAssets.js';
import { EffectComposer } from '../lib/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../lib/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../lib/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../lib/addons/postprocessing/OutputPass.js';
import { City } from './world/city.js';
import { Sky } from './world/sky.js';
import { loadHero } from './player/character.js';
import { Outfit } from './player/outfit.js';
import { Shops } from './world/shops.js';
import { ShopUI } from './ui/shopPanel.js';
import { Controller } from './player/controller.js';
import { Stats } from './player/stats.js';
import { FollowCam } from './camera/followCam.js';
import { Hud } from './ui/hud.js';
import { Touch } from './ui/touch.js';
import { Maps } from './ui/maps.js';
import { Driving } from './player/driving.js';
import { Police } from './world/police.js';
import { Population } from './traffic/population.js';
import { StreetAudio } from './core/audio.js';
import { Voices } from './core/voice.js';
import { SampleBlock, SAMPLE_EXCL } from './world/sampleBlock.js';

// điểm xuất phát mặc định: bờ đông Hồ Gươm (gần phố Đinh Tiên Hoàng)
const SPAWN = { x: 150, z: -40 };
// câu nhân vật chính quát khi ẩu đả
const HERO_FIGHT = ['Lại đây!', 'Thích thì nhích!', 'Đánh đi xem nào!', 'Còn muốn nữa không?', 'Ai bảo gây sự!', 'Biến đi cho nhanh!'];
const HERO_HIT = ['Á! Mày dám à?', 'Được lắm!', 'Hự… mày chết rồi!', 'Đau đấy nhé!'];

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.bus = new EventBus();
    this.settings = { quality: matchMedia('(pointer: coarse)').matches ? 'low' : 'high', sens: 1, invertY: false, ...readSettings() };
    this.q = QUALITY[this.settings.quality] || QUALITY.low;
    this.paused = true;
    this.started = false;
  }

  async init(progress) {
    const q = this.q;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, q.pixelRatio));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.2, 2200);
    this.audio = new StreetAudio();
    this.voice = new Voices(this.audio);
    this.audio.vol = this.settings.vol ?? 0.8;
    this.resize();
    addEventListener('resize', () => this.resize());

    progress(0.03, 'Tạo vân bề mặt…');
    await tick();
    this.textures = makeTextures(7, this.settings.quality === 'low');
    // vân PBR, trời HDRI, mô hình cây / đồ vật thật; lỗi thì quay về vân canvas cũ
    try {
      this.assets = await new EnvAssets(r, this.settings.quality === 'low').load((p) => progress(0.03 + p * 0.3, 'Tải vân PBR, bầu trời, cây và đồ vật…'));
    } catch (e) { console.warn('không tải được tài nguyên đồ hoạ, dùng vân dự phòng', e); this.assets = null; }
    this.col = new Collision();
    this.city = new City(this.scene, this.col, this.textures, { radius: 1, keep: 2, assets: this.assets, quality: this.settings.quality });
    this.city.excl = SAMPLE_EXCL;      // khu phố mẫu dựng tay thay cho nhà bản đồ ở đây
    progress(0.34, 'Đọc bản đồ Hà Nội…');
    this.index = await this.city.load();
    this.sky = new Sky(this.scene, r, q, this.assets);
    this.makePost();
    progress(0.36, 'Tải nhân vật…');
    this.hero = await loadHero(globalThis.HERO_URL || new URL('../models/hero.glb', import.meta.url).href, (p) => progress(0.36 + p * 0.26, 'Tải nhân vật…'));
    this.scene.add(this.hero.object);
    this.stats = new Stats(this.bus);
    this.ctrl = new Controller(this.hero, this.col, this.stats, this.bus);
    this.input = new Input(this.canvas);
    this.cam = new FollowCam(this.camera, this.col);
    this.hud = new Hud();
    this.touch = new Touch(this.input, this.canvas);
    this.maps = new Maps(this.index, new URL('../data/hanoi/' + this.index.map.file, import.meta.url).href);
    this.applySettings();
    this.bindEvents();
    this.bindMenu();
    this.ctrl.place(SPAWN.x, 0, SPAWN.z, 0);
    // dân cư + giao thông (thư viện 200 người, xe máy, ô tô, xe buýt); lỗi thì chơi tiếp không có NPC
    try {
      progress(0.6, 'Tải người dân và xe cộ…');
      this.pop = await new Population({
        scene: this.scene, renderer: r, city: this.city, col: this.col, low: this.settings.quality === 'low',
        say: (t) => this.hud.toast(t, 3.5), base: globalThis.PEOPLE_BASE ?? new URL('../', import.meta.url).href,
      }).init();
      await this.pop.prepare(SPAWN.x, SPAWN.z);
      // nhân vật chính đi bằng dáng đi mềm (gót chạm, tay đung đưa trễ pha, hông xoay) của thư viện người dân
      // + dáng lái xe máy, dáng trúng đòn
      for (const n of ['walk', 'ride', 'hit']) { const c = this.pop.lib.clipFor(this.hero.rest, n, 'M'); if (c) this.hero.adopt(c); }
      // NPC đánh trúng người chơi
      this.pop.ctx.hitPlayer = (e) => this.onHitPlayer(e);
      // tiếng chửi / kêu la / đòn trúng
      this.pop.ctx.onSay = (P, t, mood) => { if (mood === 'angry' || mood === 'panic' || mood === 'afraid') this.voice.say(t, this.who(P), mood); };
      this.pop.ctx.onSfx = (what, P, kind, guarded) => this.onFightSfx(what, P, kind, guarded);
    } catch (e) { console.warn('không nạp được dân cư / giao thông', e); this.pop = null; }
    // khu phố mẫu: nhà ống, phố cổ, tập thể, cửa hàng, ngõ (mô hình Blender)
    try {
      progress(0.61, 'Dựng khu phố mẫu…');
      THREE.Cache.enabled = true;
      this.block = await new SampleBlock({ scene: this.scene, col: this.col, assets: this.assets, low: this.settings.quality === 'low', base: new URL('../', import.meta.url).href }).load();
      THREE.Cache.enabled = false; THREE.Cache.clear();
    } catch (e) { console.warn('không dựng được khu phố mẫu', e); this.block = null; }
    // cửa hàng chơi được ở khu phố mẫu (quán ăn, cà phê, tạp hoá, thời trang, sửa xe, ngân hàng, cây xăng)
    this.outfit = new Outfit(this.hero);
    this.ui = new ShopUI(this);
    if (this.block) try {
      this.shops = new Shops({ scene: this.scene, col: this.col, block: this.block, pop: this.pop, bus: this.bus }).build();
      this.shops.placeBikes();
    } catch (e) { console.warn('không dựng được cửa hàng', e); this.shops = null; }
    // lái xe / cướp xe; địa điểm cửa hàng lên bản đồ
    this.drive = new Driving(this);
    this.police = this.pop ? new Police(this) : null;
    if (this.shops) this.maps.pois = this.shops.list.map((v) => ({ x: v.ix, z: v.iz, type: v.type, name: v.name, get open() { return !!v.open; } }));
    progress(0.62, 'Dựng phố quanh Hồ Gươm…');
    // nạp trước ô nơi xuất phát
    await this.waitChunks(SPAWN.x, SPAWN.z, (p) => progress(0.62 + p * 0.36, 'Dựng phố quanh Hồ Gươm…'));
    // biên dịch trước shader để lần vẽ đầu không khựng
    r.compile(this.scene, this.camera);
    progress(1, 'Sẵn sàng');
    this.last = performance.now();
    this.acc = 0;
    r.setAnimationLoop(() => this.frame());
  }

  // chờ các ô quanh (x,z) dựng xong
  async waitChunks(x, z, prog) {
    const t0 = performance.now();
    for (;;) {
      this.city.update(x, z, 0);
      const [ci, cj] = this.city.chunkOf(x, z);
      let need = 0, done = 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const k = (ci + di) + '_' + (cj + dj);
        if (!this.city.has.has(k)) continue;
        need++;
        const c = this.city.chunks.get(k);
        if (c && (c.state === 'ready' || c.state === 'error')) done++;
      }
      prog(need ? done / need : 1);
      if (done >= need || performance.now() - t0 > 60000) return;
      await new Promise((res) => setTimeout(res, 30));
    }
  }

  start(fromSave) {
    let pos = null;
    if (fromSave) pos = this.load();
    if (!pos) {
      const [x, z] = this.city.findFree(SPAWN.x, SPAWN.z);
      this.ctrl.place(x, 0, z, -Math.PI / 2);
      this.cam.yaw = Math.PI / 2;            // nhìn về phía Hồ Gươm (tây)
      // xe máy của bạn đỗ ngay cạnh chỗ xuất phát (xăng còn ít — ghé cây xăng trên bản đồ)
      if (this.drive && !this.drive.mine) {
        const [mx, mz] = this.city.findFree(x, z + 2.2);
        this.drive.load({ name: 'moto_wave', x: mx, z: mz, yaw: -Math.PI / 2, fuel: 1.6, hp: 100 });
      }
      this.sky.hour = TIME.startHour;
    }
    this.cam.first = true;
    this.started = true;
    this.paused = false;
    this.hud.show(true);
    this.touch.show(this.input.lastDevice === 'touch' || matchMedia('(pointer: coarse)').matches);
    this.hud.toast('Phố Hà Nội — khám phá tự do', 3);
  }

  // hậu kỳ (chất lượng cao): khử răng cưa MSAA, bloom cho đèn / biển hiệu / mặt trời, tone mapping ACES
  makePost() {
    this.composer = null;
    if (this.settings.quality !== 'high') return;
    const r = this.renderer, size = r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true });
    const c = this.composer = new EffectComposer(r, rt);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.3, 0.55, 0.92);
    c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 72 : 62;
    this.camera.updateProjectionMatrix();
  }

  bindEvents() {
    this.bus.on('crime', (e) => {
      this.police?.crime(e);
      if (e.kind === 'dam_nguoi' && (this.lastRunT ?? -9) < performance.now() / 1000 - 4) { this.lastRunT = performance.now() / 1000; this.hud.toast('Đâm vào người đi đường!', 1.8); }
    });
    this.bus.on('respawn', () => {
      this.stats.revive();
      if (this.police?.wanted) this.hud.toast('Bất tỉnh — lệnh truy nã được xoá', 3);
      this.police?.reset();
      const [x, z] = this.city.findFree(this.ctrl.pos.x, this.ctrl.pos.z);
      this.ctrl.place(x, 0, z);
      this.hud.toast('Bạn được đưa đi cấp cứu và hồi phục', 3);
    });
    this.bus.on('hurt', ({ amount, why }) => { if (why === 'fight' && performance.now() - (this.lastFightT || 0) > 2500) { this.lastFightT = performance.now(); this.hud.toast('Bị đánh trả! −' + Math.round(amount) + ' máu', 1.4); } if (why === 'fall' && amount > 5) this.hud.toast('Ngã đau! −' + Math.round(amount) + ' máu', 1.6); });
    // đòn đánh của người chơi: NPC trúng đòn / người xung quanh phản ứng
    this.bus.on('strike', (e) => {
      if (this.police?.strike(e)) return;
      const P = this.pop?.peds.life.strike(e);
      // đánh người ngã ra đất: có người báo công an
      if (P && P.mode === 'down') this.bus.emit('crime', { kind: 'danh_nguoi', x: P.x, z: P.z });
      else if (P && this.police?.nearCop(P.x, P.z, 30)) this.bus.emit('crime', { kind: 'danh_nguoi', x: P.x, z: P.z });
    });
    this.bus.on('died', () => this.hud.toast('Bất tỉnh…', 3));
    this.bus.on('hungry', () => this.hud.toast('Bạn đang đói — ghé quán phở / quán cơm ở phố Trần Nguyên Hãn', 4));
    this.bus.on('skill', ({ name, level }) => this.hud.toast(`Kỹ năng ${name} tăng lên ${level}`, 2.5));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.started) { this.save(true); this.openMenu(); } });
  }

  who(P) { return { id: P.body?.id || 'p', male: this.pop?.cast.info(P.body?.id)?.gender !== 'F', x: P.x, z: P.z }; }

  // nhân vật chính "nói" (bong bóng trên đầu + giọng)
  heroSay(list, mood = 'angry') {
    const now = performance.now();
    if (now - (this.heroSayT || 0) < 3500) return;
    this.heroSayT = now;
    const t = list[Math.floor(Math.random() * list.length)];
    const c = this.ctrl.pos;
    this.heroP ||= { body: { root: this.hero.object, info: { height: 1.78 } }, mode: 'hero', get x() { return c.x; }, get y() { return c.y; }, get z() { return c.z; } };
    this.pop?.peds.life.bub.show(this.heroP, t, 2.4, mood);
    this.voice.say(t, { id: 'hero', male: true, x: c.x, z: c.z }, mood);
  }

  onFightSfx(what, P, kind, guarded) {
    const v = this.voice;
    if (what === 'hit') {
      v.punch(P.x, P.z, kind === 'car' ? 'kick' : kind);
      if (!guarded) v.grunt(this.who(P), true);
      // người chơi trúng đòn người đang ẩu đả: thỉnh thoảng quát lại
      if (kind !== 'car' && (P.mode === 'fight' || P.next === 'fight') && Math.random() < 0.35) this.heroSay(HERO_FIGHT);
    } else if (what === 'swing' && Math.random() < 0.35) v.grunt(this.who(P), false);
  }

  // NPC đánh trúng người chơi
  onHitPlayer({ amount, x, z, kind }) {
    if (this.drive?.busy || !this.stats.alive) return;
    this.voice.punch(this.ctrl.pos.x, this.ctrl.pos.z, kind);
    this.voice.grunt({ id: 'hero', male: true, x: this.ctrl.pos.x, z: this.ctrl.pos.z }, true);
    if (Math.random() < 0.25) setTimeout(() => this.heroSay(HERO_HIT), 450);
    this.stats.hurt(amount, 'fight');
    this.ctrl.hitFrom(x, z);
    this.hitsTaken = (this.hitsTaken || 0) + 1;
  }

  bindMenu() {
    const $ = (id) => document.getElementById(id);
    this.menu = $('menu');
    $('mResume').onclick = () => this.closeMenu();
    $('mSave').onclick = () => { this.hud.toast(this.save() ? 'Đã lưu' : 'Không lưu được', 2); this.closeMenu(); };
    $('mLoad').onclick = () => { const ok = this.load(); this.hud.toast(ok ? 'Đã tải bản lưu' : 'Chưa có bản lưu', 2); this.closeMenu(); };
    $('oQuality').value = this.settings.quality;
    $('oSens').value = this.settings.sens;
    $('oInvert').checked = !!this.settings.invertY;
    $('oQuality').onchange = (e) => { this.settings.quality = e.target.value; this.applySettings(true); };
    $('oSens').oninput = (e) => { this.settings.sens = +e.target.value; this.applySettings(); };
    $('oInvert').onchange = (e) => { this.settings.invertY = e.target.checked; this.applySettings(); };
    $('oVol').value = this.settings.vol ?? 0.8;
    $('oVol').oninput = (e) => { this.settings.vol = +e.target.value; this.applySettings(); };
    $('oVoice').value = this.settings.voice || 'auto';
    $('oVoice').onchange = (e) => { this.settings.voice = e.target.value; this.applySettings(); };
    $('oHour').oninput = (e) => { this.sky.hour = +e.target.value; };
  }

  applySettings(qualityChanged) {
    const s = this.settings;
    writeSettings(s);
    this.input.mouseSens = 0.0025 * s.sens;
    if (this.audio) { this.audio.vol = s.vol ?? 0.8; this.audio.setMuted(this.audio.vol <= 0); }
    if (this.voice) this.voice.mode = s.voice || 'auto';
    this.input.padSens = 2.6 * s.sens;
    this.touch.sens = 0.0055 * s.sens;
    this.input.invertY = !!s.invertY;
    if (qualityChanged) {
      const q = this.q = QUALITY[s.quality];
      this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.pixelRatio));
      const sh = this.sky.sun.shadow;
      sh.mapSize.set(q.shadow, q.shadow); sh.map?.dispose(); sh.map = null;
      const R = q.shadowRange; Object.assign(sh.camera, { left: -R, right: R, top: R, bottom: -R }); sh.camera.updateProjectionMatrix();
      this.scene.fog.far = q.fogFar;
      if (s.quality === 'high' && !this.composer) this.makePost();
      if (s.quality !== 'high') this.composer = null;
      this.resize();
    }
  }

  openMenu() {
    if (!this.started) return;
    this.paused = true; this.menu.hidden = false; this.input.unlock();
    document.getElementById('oHour').value = this.sky.hour.toFixed(1);
  }
  closeMenu() { this.menu.hidden = true; this.paused = false; this.input.clearPresses(); this.last = performance.now(); }

  save(silent) {
    return writeSave({ player: this.ctrl.toJSON(), stats: this.stats.toJSON(), shop: this.ui?.toJSON(), car: this.drive?.toJSON(), hour: this.sky.hour, cam: { yaw: this.cam.yaw, dist: this.cam.goalDist } });
  }

  load() {
    const d = readSave();
    if (!d) return null;
    this.stats.load(d.stats);
    this.ui?.load(d.shop);
    if (d.car && !this.drive?.mine) this.drive?.load(d.car);
    this.ctrl.place(d.player.x, d.player.y, d.player.z, d.player.yaw || 0);
    if (Number.isFinite(d.hour)) this.sky.hour = d.hour;
    if (d.cam) { this.cam.yaw = d.cam.yaw || 0; this.cam.goalDist = d.cam.dist || 4.2; }
    this.cam.first = true;
    return d.player;
  }

  // dòng phím tắt góc dưới phải (máy tính)
  keysHelp(driving) {
    const t = driving
      ? '<kbd>W</kbd>ga <kbd>S</kbd>phanh/lùi <kbd>A</kbd><kbd>D</kbd>lái <kbd>Shift</kbd>tăng tốc <kbd>Space</kbd>phanh tay<br><kbd>H</kbd>còi <kbd>L</kbd>đèn <kbd>Z</kbd><kbd>C</kbd>xi-nhan <kbd>F</kbd>xuống xe <kbd>M</kbd>bản đồ'
      : '<kbd>J</kbd>/chuột trái: đấm <kbd>K</kbd>/chuột phải: đá <kbd>Space</kbd>nhảy<br><kbd>E</kbd>ngồi / vào quán <kbd>F</kbd>lên xe / cướp xe <kbd>M</kbd>bản đồ';
    if (this.keysT === t) return;
    this.keysT = t;
    document.getElementById('keys').innerHTML = t;
    document.body.classList.toggle('driving', !!driving);
  }

  frame() {
    const now = performance.now();
    let dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const inp = this.input;
    inp.poll(dt);
    if (this.started) {
      if (inp.consume('menu')) { if (this.ui?.isOpen) this.ui.close(); else if (this.maps.isOpen) this.maps.close(); else if (this.menu.hidden) this.openMenu(); else this.closeMenu(); }
      if (inp.consume('map') && !this.paused) { if (this.maps.isOpen) this.maps.close(); else { this.maps.open(this.ctrl.pos.x, this.ctrl.pos.z); inp.unlock(); } }
    }
    const running = this.started && !this.paused && !this.maps.isOpen && !this.ui?.isOpen;
    if (running) {
      if (inp.consume('view')) this.cam.toggleView();
      if (inp.consume('zoomIn')) this.cam.zoom(1);
      if (inp.consume('zoomOut')) this.cam.zoom(-1);
      const look = inp.takeLook();
      // cửa hàng: đứng trước cửa bấm E; đang ngồi ăn bấm E gọi tính tiền
      let hint = this.ui.update(dt);
      const D = this.drive;
      // xe: F lên xe / cướp xe / xuống xe
      if (D) {
        if (D.active && !this.stats.alive) { D.car.v = 0; D.exit(); }
        if (inp.consume('vehicle')) { if (D.active) D.exit(); else if (D.target && this.ctrl.state === 'move') D.use(D.target); }
        D.controls(inp);
      }
      if (this.shops) {
        const prevH = this.shopsHour ?? this.sky.hour;
        if (this.sky.hour < prevH - 12) this.ui.newDay();
        this.shopsHour = this.sky.hour;
        this.shops.update(dt, { hour: this.sky.hour, px: this.ctrl.pos.x, pz: this.ctrl.pos.z, night: this.sky.night, reach: this.drive?.active ? 4.5 : 2.6 });
        const nr = this.shops.near;
        if (this.ctrl.state === 'seat') { if (this.ui.meal && inp.consume('interact')) this.ui.open(this.ui.meal.v); }
        else if (nr && (this.ctrl.state === 'move' || (D?.active && Math.abs(D.car.v) < 1 && (nr.kind === 'pump' || nr.v.type === 'repair' || nr.v.type === 'gas')))) {
          hint ||= this.shops.hint(nr.v, nr.kind);
          if (inp.consume('interact')) { this.ui.open(nr.v, nr.kind); }
        }
      }
      if (!hint && D?.target && !D.busy) hint = D.hint(D.target);
      if (!hint && D?.active && Math.abs(D.car.v) < 0.5) hint = '<kbd>F</kbd>Xuống xe';
      this.hud.hint(hint);
      this.touch.setVehicle?.(D?.active ? 'Xuống xe' : D?.target ? (D.target.mine ? 'Lên xe' : 'Cướp xe') : '');
      this.keysHelp(D?.active);
      if (this.touch.setAction) this.touch.setAction(this.shops?.near && this.ctrl.state === 'move' ? 'Vào' : this.ctrl.state === 'seat' ? 'Tính tiền' : 'Ngồi');
      // ô chưa dựng xong dưới chân: giữ yên để không rơi xuyên / đi xuyên nhà
      const ready = this.city.ready(this.ctrl.pos.x, this.ctrl.pos.z);
      const step = 1 / SIM_HZ;
      this.acc += dt;
      let n = 0;
      while (this.acc >= step && n < 6) {
        if (ready && !D?.busy) this.ctrl.update(step, inp, this.cam.yaw);
        this.acc -= step; n++;
      }
      if (n >= 6) this.acc = 0;
      if (D && ready) D.update(dt, inp);
      if (this.cam.fp && this.ctrl.state === 'move' && this.ctrl.speed < 0.2) this.ctrl.yaw = this.cam.facingYaw, this.ctrl.apply();
      if (this.pop) {
        // người chơi là vật cản cho xe AI: đi bộ (vòng tròn) / đang lái (thân xe); xe của bạn đang đỗ cũng vậy
        const plo = D?.active ? [] : [{ x: this.ctrl.pos.x, z: this.ctrl.pos.z, r: 0.45, v: 0, pl: true }];
        D?.obstacles(plo);
        this.police?.obstacles(plo);
        this.pop.peds.life.player.inCar = !!D?.busy;
        this.pop.peds.life.player.dead = !this.stats.alive;
        this.pop.update(dt, { px: this.ctrl.pos.x, pz: this.ctrl.pos.z, hour: this.sky.hour, camera: this.camera, pspeed: D?.busy ? 0 : this.ctrl.speed, player: plo });
        // không đi xuyên qua xe
        if (!D?.busy) {
          const bx = this.ctrl.pos.x, bz = this.ctrl.pos.z;
          this.pop.traffic.pushOut(this.ctrl.pos, 0.35);
          this.police?.pushOut(this.ctrl.pos);
          if (bx !== this.ctrl.pos.x || bz !== this.ctrl.pos.z) this.ctrl.apply();
        }
        this.police?.update(dt);
        // âm thanh phố: còi do AI giao thông bấm + nền máy xe, tiếng người
        const T = this.pop.traffic;
        this.audio.update(dt, { camera: this.camera, vehicles: D?.car ? [...T.list, D.car] : T.list, peds: this.pop.peds.list });
        for (const h of T.horns) this.audio.horn(h.x, h.z, h.kind, h.beeps, h.long);
        T.horns.length = 0;
      }
      this.hero.update(dt);
      this.sky.update(dt, this.ctrl.pos);
      this.city.setNight(this.sky.night);
      this.cam.update(dt, look, this.ctrl, this.hero);
      this.hudT = (this.hudT || 0) + dt;
      if (this.hudT > 0.25) {
        this.hudT = 0;
        this.streetName = this.city.streetAt(this.ctrl.pos.x, this.ctrl.pos.z);
        this.areaName = this.city.placeAt(this.ctrl.pos.x, this.ctrl.pos.z);
      }
      this.hud.update(dt, { stats: this.stats, time: this.sky.timeText, street: this.streetName, area: this.areaName });
      this.maps.car = D?.mine ? { x: D.mine.x, z: D.mine.z } : null;
      const way = this.maps.way;
      if (way && Math.hypot(way.x - this.ctrl.pos.x, way.z - this.ctrl.pos.z) < 7) { this.hud.toast('Đã đến: ' + (way.name || 'điểm đánh dấu'), 2.5); this.maps.way = null; }
      this.maps.drawMini(this.ctrl.pos.x, this.ctrl.pos.z, this.cam.yaw, D?.active ? D.car.yaw : this.ctrl.yaw);
      this.autoT = (this.autoT || 0) + dt;
      if (this.autoT > 60) { this.autoT = 0; this.save(true); }
    } else {
      inp.takeLook();
      if (!this.started) this.sky.update(0, this.ctrl.pos);
    }
    this.city.update(this.ctrl.pos.x, this.ctrl.pos.z, running ? dt : 0);
    this.block?.update(this.ctrl.pos.x, this.ctrl.pos.z);
    if (this.composer) {
      this.bloom.strength = 0.22 + this.sky.night * 0.55;
      this.composer.render(dt);
    } else this.renderer.render(this.scene, this.camera);
    this.fps = this.fps ? this.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05 : 60;
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0));
