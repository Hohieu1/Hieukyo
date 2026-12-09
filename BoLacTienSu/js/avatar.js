// Hoá thân: người chơi trở thành một con khủng long / cá sấu / thằn lằn bay hoang dã.
// Góc nhìn thứ nhất hoặc thứ ba, thanh máu – đói – thể lực, ăn cỏ / ăn xác / bắt cá, bay, bơi lặn,
// và 5 kỹ năng tấn công riêng cho từng nhóm loài.
import * as THREE from 'three';
import { DINOS } from './dinodata.js';
import { DINO_SPEC as SPEC, setLevel, MAX_LV, ADULT_LV } from './dinos.js';
import { WORLD, HALF } from './config.js';

const ang = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const _v = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Vector3();

// ---------------- Bộ kỹ năng theo nhóm ----------------
// mỗi kỹ năng: tên, hồi chiêu (giây), thể lực tốn, mô tả, hàm thực hiện
const SK = {
  bite: (n = 'Cắn') => ({ id: 'bite', name: n, cd: 0, cost: 4, desc: 'Đòn cơ bản theo nhịp cắn của loài.', fn: (A, e) => A.basic(e, 1) }),
};
const KITS = {
  shake: [SK.bite('Cắn'),
    { id: 'tear', name: 'Ngoạm xé', cd: 6, cost: 18, desc: 'Ngoạm chặt rồi lắc đầu xé thịt: sát thương ×2.4, con nhỏ bị nhấc bổng.', fn: (A, e) => A.melee(e, 2.4, { fx: 'shake', range: 1.1 }) },
    { id: 'stalk', name: 'Rình mồi', cd: 14, cost: 10, desc: 'Hạ thấp người, bước rón rén 12 giây: con mồi không phát hiện, đòn kế tiếp chí mạng ×3.', fn: (A, e) => A.stealth(e, 12) },
    { id: 'roar', name: 'Gầm uy hiếp', cd: 12, cost: 15, desc: 'Gầm vang: con nhỏ hơn bỏ chạy, con ngang cỡ khựng lại 2 giây.', fn: (A, e) => A.roar(e, 2) },
    { id: 'rush', name: 'Lao vồ', cd: 9, cost: 25, desc: 'Lao thẳng về phía trước rồi cắn mạnh ×1.9 con đầu tiên gặp.', fn: (A, e) => A.dash(e, 2.2, 1.9, { fx: 'shake' }) },
    { id: 'crush', name: 'Nghiền xương', cd: 18, cost: 30, ult: 1, desc: 'Cú ngoạm toàn lực ×4, choáng 1.5 giây và chảy máu.', fn: (A, e) => A.melee(e, 4, { fx: 'shake', stun: 1.5, bleed: 5, range: 1.2 }) }],
  pounce: [SK.bite('Cắn'),
    { id: 'leap', name: 'Vồ', cd: 5, cost: 16, desc: 'Bật nhảy vồ tới con mồi cách xa đến 10 m, ×1.8 và quật ngã 1 giây.', fn: (A, e) => A.leap(e, 10, 1.8, 1) },
    { id: 'claw', name: 'Vuốt liềm', cd: 7, cost: 14, desc: 'Móng liềm rạch sâu: chảy máu mất máu dần trong 6 giây.', fn: (A, e) => A.melee(e, 0.8, { bleed: 6 }) },
    { id: 'pack', name: 'Gọi bầy', cd: 35, cost: 10, desc: 'Rít gọi bầy: đồng loại quanh 70 m chạy tới đánh cùng bạn 30 giây.', fn: (A, e) => A.callPack(e) },
    { id: 'stalk', name: 'Rình mồi', cd: 14, cost: 10, desc: 'Nép mình 10 giây: con mồi không phát hiện, đòn kế tiếp chí mạng ×3.', fn: (A, e) => A.stealth(e, 10) },
    { id: 'frenzy', name: 'Xé liên hoàn', cd: 16, cost: 28, ult: 1, desc: '4 nhát cắn xé liên tiếp ×0.9, nhát cuối gây chảy máu.', fn: (A, e) => A.combo(e, 4, 0.28, 0.9, { bleed: 6, fx: 'pounce' }) }],
  charge: [SK.bite('Húc'),
    { id: 'charge', name: 'Xung phong', cd: 8, cost: 25, desc: 'Cúi đầu lao 12 m, húc tung mọi thứ trên đường ×1.6.', fn: (A, e) => A.dash(e, 3, 1.6, { fx: 'charge', pierce: true, knock: 2.2 }) },
    { id: 'toss', name: 'Hất sừng', cd: 6, cost: 16, desc: 'Hất sừng ×1.5, đối thủ văng lên và choáng 1.5 giây.', fn: (A, e) => A.melee(e, 1.5, { fx: 'charge', stun: 1.5, knock: 1.6 }) },
    { id: 'herd', name: 'Rống gọi đàn', cd: 25, cost: 10, desc: 'Cả đàn cùng loài quanh 70 m xông vào kẻ thù của bạn.', fn: (A, e) => A.callPack(e) },
    { id: 'stomp', name: 'Giậm đất', cd: 10, cost: 20, desc: 'Giậm mạnh làm rung đất: choáng mọi con quanh mình 1.5 giây.', fn: (A, e) => A.aoe(e, 0.6, { fx: 'charge', R: 1.4, stun: 1.5 }) },
    { id: 'stampede', name: 'Đại xung phong', cd: 18, cost: 35, ult: 1, desc: 'Lao rất xa, húc xuyên mọi thứ ×2.2 và choáng 1.5 giây.', fn: (A, e) => A.dash(e, 5, 2.2, { fx: 'charge', pierce: true, knock: 3, stun: 1.5 }) }],
  whip: [SK.bite('Quật đuôi'),
    { id: 'club', name: 'Đòn chí mạng', cd: 8, cost: 22, desc: 'Dồn sức vào chuỳ / gai đuôi: ×2.6 và choáng 1 giây.', fn: (A, e) => A.melee(e, 2.6, { fx: 'whip', stun: 1, range: 1.2 }) },
    { id: 'spin', name: 'Xoay vòng', cd: 9, cost: 22, desc: 'Xoay một vòng quật đuôi trúng tất cả xung quanh ×1.2.', fn: (A, e) => A.aoe(e, 1.2, { fx: 'whip', R: 1.4, knock: 2 }) },
    { id: 'guard', name: 'Thủ thế', cd: 15, cost: 12, desc: 'Co mình sau lớp giáp 5 giây: chỉ nhận 30% sát thương.', fn: (A, e) => A.guard(e, 5) },
    { id: 'stomp', name: 'Giậm đất', cd: 10, cost: 20, desc: 'Giậm mạnh: choáng mọi con quanh mình 1.5 giây.', fn: (A, e) => A.aoe(e, 0.6, { fx: 'charge', R: 1.4, stun: 1.5 }) },
    { id: 'quake', name: 'Địa chấn', cd: 20, cost: 35, ult: 1, desc: 'Nện đuôi xuống đất: mọi con quanh mình ×1.6, choáng 2.5 giây.', fn: (A, e) => A.aoe(e, 1.6, { fx: 'whip', R: 2.2, stun: 2.5, knock: 2.5 }) }],
  kick: [SK.bite('Đá'),
    { id: 'shove', name: 'Húc đẩy', cd: 5, cost: 14, desc: 'Húc đẩy ×1.5, hất văng xa.', fn: (A, e) => A.melee(e, 1.5, { fx: 'charge', knock: 2.4 }) },
    { id: 'alarm', name: 'Hú báo động', cd: 20, cost: 8, desc: 'Đàn cùng loài tới giúp, bạn chạy nhanh hơn 30% trong 8 giây.', fn: (A, e) => { A.callPack(e); A.buff(e, 'haste', 8); } },
    { id: 'sprint', name: 'Chạy nước rút', cd: 15, cost: 0, desc: '6 giây chạy nhanh gấp rưỡi, không tốn thể lực.', fn: (A, e) => A.buff(e, 'sprint', 6) },
    { id: 'tail', name: 'Quẫy đuôi', cd: 8, cost: 16, desc: 'Quẫy đuôi trúng mọi thứ xung quanh ×0.9, hất văng.', fn: (A, e) => A.aoe(e, 0.9, { fx: 'whip', R: 1.2, knock: 1.8 }) },
    { id: 'kicks', name: 'Đá liên hoàn', cd: 14, cost: 26, ult: 1, desc: '3 cú đá ×1.2 liên tiếp, cú cuối hất văng.', fn: (A, e) => A.combo(e, 3, 0.32, 1.2, { knock: 3, fx: 'kick' }) }],
  slash: [SK.bite('Cào'),
    { id: 'claw', name: 'Vuốt liềm', cd: 7, cost: 14, desc: 'Vuốt dài 1 m rạch sâu: chảy máu 6 giây.', fn: (A, e) => A.melee(e, 1, { fx: 'slash', bleed: 6 }) },
    { id: 'cross', name: 'Cào chéo', cd: 6, cost: 18, desc: 'Hai vuốt cào chéo ×2.2.', fn: (A, e) => A.melee(e, 2.2, { fx: 'slash' }) },
    { id: 'rear', name: 'Dựng người doạ', cd: 12, cost: 12, desc: 'Đứng thẳng dang vuốt: con nhỏ hơn bỏ chạy, con ngang cỡ khựng lại.', fn: (A, e) => A.roar(e, 1.5) },
    { id: 'sweep', name: 'Quét vuốt', cd: 9, cost: 20, desc: 'Quét vuốt một vòng ×1.0 trúng mọi thứ xung quanh.', fn: (A, e) => A.aoe(e, 1.0, { fx: 'slash', R: 1.2, knock: 1.4 }) },
    { id: 'storm', name: 'Bão vuốt', cd: 18, cost: 32, ult: 1, desc: 'Xoay 3 vòng cào mọi thứ xung quanh ×0.9, gây chảy máu.', fn: (A, e) => A.combo(e, 3, 0.4, 0.9, { bleed: 4, fx: 'slash', R: 1.3 }, true) }],
  peck: [SK.bite('Mổ'),
    { id: 'fly', name: 'Cất cánh', cd: 1, cost: 0, desc: 'Cất cánh / hạ cánh. Khi bay: Q lên cao, Z xuống thấp.', fn: (A, e) => A.toggleFly(e) },
    { id: 'dive', name: 'Bổ nhào', cd: 6, cost: 16, desc: 'Đang bay: bổ nhào từ trên cao xuống mục tiêu ×2.2.', fn: (A, e) => A.dive(e) },
    { id: 'grab', name: 'Quắp mồi', cd: 10, cost: 15, desc: 'Quắp con mồi nhỏ mang lên trời rồi thả rơi; bay trên mặt nước thì bắt cá.', fn: (A, e) => A.grab(e) },
    { id: 'gust', name: 'Vỗ cánh', cd: 8, cost: 14, desc: 'Vỗ cánh tung bụi: choáng 1 giây, hất lùi mọi thứ trước mặt.', fn: (A, e) => A.aoe(e, 0.4, { fx: 'peck', R: 1.6, stun: 1, knock: 2, front: true }) },
    { id: 'meteor', name: 'Bổ nhào chí mạng', cd: 16, cost: 28, ult: 1, desc: 'Đang bay cao: lao thẳng xuống mục tiêu ×3.5, choáng 1.5 giây.', fn: (A, e) => A.dive(e, 3.5, 1.5) }],
  croc: [SK.bite('Đớp'),
    { id: 'roll', name: 'Lăn tử thần', cd: 10, cost: 24, desc: 'Ngoạm chặt rồi lăn tròn xé xác: ×3.2 trong 2 giây, đối thủ bị ghì chặt.', fn: (A, e) => A.deathRoll(e) },
    { id: 'ambush', name: 'Phục kích', cd: 8, cost: 18, desc: 'Phóng lên từ mặt nước đớp ×2.5 và choáng 1.5 giây (mạnh nhất khi đang lặn).', fn: (A, e) => A.ambush(e) },
    { id: 'dive', name: 'Lặn', cd: 2, cost: 0, desc: 'Lặn sát mặt nước: chỉ hở mắt, con mồi không thấy, bơi nhanh hơn.', fn: (A, e) => A.submerge(e) },
    { id: 'tail', name: 'Quật đuôi', cd: 8, cost: 16, desc: 'Quật đuôi trúng mọi thứ xung quanh ×1.1.', fn: (A, e) => A.aoe(e, 1.1, { fx: 'whip', R: 1.1, knock: 2 }) },
    { id: 'jaws', name: 'Hàm thép', cd: 18, cost: 30, ult: 1, desc: 'Đớp toàn lực ×3, ghì chặt choáng 2.5 giây và chảy máu.', fn: (A, e) => A.melee(e, 3, { stun: 2.5, bleed: 6 }) }],
};
export function kitOf(sp) {
  const S = SPEC[sp];
  if (S.aquatic) return KITS.croc;
  return KITS[S.move] || KITS.kick;
}
// cấp cần để mở từng ô: đòn thường, 5 chiêu đặc biệt (chiêu cuối là chiêu tối thượng)
const UNLOCK = [1, 1, 3, 8, 15, 25];
const xpNeed = (lv) => Math.round(25 * lv ** 1.45);
// tự lớn theo thời gian thực (khi còn no): cỡ 7 phút một cấp nếu chỉ ăn và sống sót; đi săn thì lên nhanh hơn nhiều
const IDLE_LV_SEC = 420;
const stageOf = (e) => (e.lv < 8 ? 'Con non' : e.lv < 20 ? 'Thiếu niên' : e.lv < ADULT_LV ? 'Sắp trưởng thành' : e.lv < 80 ? 'Trưởng thành' : 'Lão luyện');
const HPX = 10;   // máu hiển thị = máu thật × 10 cho dễ đọc
const PROF_KEY = 'bolac3d.avlv';
const GROUP_NAME = { predator: 'Thú săn', herb: 'Ăn cỏ', flyer: 'Thằn lằn bay', croc: 'Cá sấu' };

export class Avatar {
  constructor(game) {
    this.g = game;
    this.obj = null;
    this.view = 3;              // 1: góc nhìn thứ nhất, 3: góc nhìn thứ ba
    this.yaw = 0; this.pitch = -0.18; this.zoom = 1;
    this.joy = { x: 0, y: 0, id: null };
    this.runOn = false;
    this.cds = [0, 0, 0, 0, 0, 0];
    this.queue = -1;
    this.swap = false;
    try { this.prof = JSON.parse(localStorage.getItem(PROF_KEY)) || {}; } catch (e) { this.prof = {}; }
    try { this.swap = localStorage.getItem(PROF_KEY + '.sw2') !== '0'; } catch (e) { /* */ }
    this.hud = null;
    this.camPos = new THREE.Vector3();
  }
  get on() { return !!this.obj; }
  profOf(sp) { return (this.prof[sp] ||= { lv: 1, xp: 0 }); }
  saveProf() { try { localStorage.setItem(PROF_KEY, JSON.stringify(this.prof)); } catch (e) { /* */ } }
  unlocked(i) { return (this.obj?.lv || 1) >= UNLOCK[i]; }
  // kinh nghiệm: hạ con càng mạnh so với mình càng nhiều
  gainXp(v, fixed, quiet) {
    const e = this.obj, g = this.g;
    if (!e || e.dead) return;
    let n = fixed;
    if (n === undefined) {
      const D = g.dinos, lt = D.effL(v), la = D.effL(e);
      const pw = (x, l) => l ** 1.5 * (1 + 0.06 * ((x.lv || 1) - 1));
      n = (6 + lt * 5 * (1 + 0.1 * ((v.lv || 1) - 1))) * Math.max(0.15, Math.min(2.5, Math.sqrt(pw(v, lt) / pw(e, la))));
    }
    n = Math.max(1, Math.round(n));
    const P = this.profOf(e.sp);
    if (P.lv >= MAX_LV) return;
    P.xp += n;
    if (!quiet) g.floatText({ x: e.x, z: e.z }, `+${n} KN`, '#b6f');
    while (P.lv < MAX_LV && P.xp >= xpNeed(P.lv)) {
      P.xp -= xpNeed(P.lv); P.lv++;
      setLevel(e, P.lv + P.xp / xpNeed(P.lv)); e.hp = e.maxHp; e.food = Math.min(100, e.food + 20); e.stam = 100;
      this.banner(`LÊN CẤP ${P.lv}!${[8, 20, ADULT_LV, 80].includes(P.lv) ? ' · ' + stageOf(e) : ''}`, 'lvup');
      const nu = UNLOCK.indexOf(P.lv);
      if (nu > 0) g.ui.toast(`Mở khoá chiêu mới: ${this.kit[nu].name}!`, 'good');
      g.dinos.call(e, 'angry', 1);
      g.audio?.event('good');
      this.hud?.remove(); this.makeHud();
    }
    if (!quiet) this.saveProf();
  }
  // lớn dần: cỡ người theo cấp + phần kinh nghiệm đã tích (không nhảy bậc)
  grow(e, dt) {
    const P = this.profOf(e.sp);
    if (e.food > 25 && P.lv < MAX_LV) {
      this.pxp = (this.pxp || 0) + dt * xpNeed(P.lv) / IDLE_LV_SEC;
      if (this.pxp >= 1) { const n = Math.floor(this.pxp); this.pxp -= n; this.gainXp(null, n, true); this.saveT = (this.saveT || 0) + n; }
    }
    this.growT = (this.growT || 0) - dt;
    if (this.growT <= 0) {
      this.growT = 0.5;
      const L = P.lv + (P.lv >= MAX_LV ? 0 : P.xp / xpNeed(P.lv));
      if (Math.abs(L - (e.lvF || 0)) > 0.005) { e.lvF = L; setLevel(e, L); }
      if (this.saveT > 20) { this.saveT = 0; this.saveProf(); }
    }
  }
  setStalk(on) {
    const e = this.obj;
    this.stalk = !!on;
    if (e && !on && !e.sub) e.stealthT = 0;
    this.hud?.querySelector('#avStalk')?.classList.toggle('ok', this.stalk);
    if (e && on) { this.runOn = false; this.hud?.querySelector('#avRun')?.classList.remove('ok'); this.g.floatText({ x: e.x, z: e.z }, 'Rình mồi… (đòn đầu chí mạng)', '#9fd'); }
  }
  // trúng đòn / bị trúng đòn: số sát thương bay lên, màn hình loé đỏ khi bị cắn
  onStrike(a, t, dmg) {
    const g = this.g, n = Math.max(1, Math.round(dmg * HPX));
    if (t.avatar) {
      g.floatText({ x: t.x, z: t.z }, `-${n}`, '#ff5050');
      const h = this.hud?.querySelector('.avHurt');
      if (h) { h.style.transition = 'none'; h.style.opacity = Math.min(1, 0.35 + dmg / t.maxHp * 3); requestAnimationFrame(() => { h.style.transition = 'opacity .6s'; h.style.opacity = 0; }); }
      t.lastFoe = a;
    } else g.floatText({ x: t.x, z: t.z }, `${n}`, '#fff');
  }
  alert(e, n) {
    const t = this.g.simT;
    if (this.alertT && t - this.alertT < 8) return;
    this.alertT = t;
    this.banner(`⚠ ${DINOS[e.sp].name} cấp ${e.lv || 1}${n ? ` và ${n} con nữa` : ''} đang săn bạn!`, 'warn');
  }
  banner(text, cls) {
    const b = this.hud?.querySelector('#avWarn');
    if (!b) return;
    b.textContent = text; b.className = cls + ' show';
    clearTimeout(this.bannerT); this.bannerT = setTimeout(() => { b.className = cls; }, 2600);
  }

  // ---------------- Vào / ra ----------------
  enter(e) {
    const g = this.g;
    if (!e || !e.isDino || e.dead) return;
    if (e.tame || e.foe) return g.ui.toast('Chỉ hoá thân được thành con vật hoang dã.', 'bad');
    if (g.fp?.on) g.fp.exit(true);
    if (this.obj) this.leave(true);
    this.obj = e; e.avatar = true; e.ctrl = true;
    e.target = null; e.angryAt = null; e.prey = null; e.rest = 0; e.flee = 0; e.angry = null;
    e.food ??= 70; e.water ??= 80; e.stam = 100; e.perch = null;
    this.kit = kitOf(e.sp);
    this.cds = [0, 0, 0, 0, 0, 0];
    const P = this.profOf(e.sp);
    const full = e.hp >= e.maxHp - 0.01;
    e.hero = 2.5;   // con người chơi điều khiển dai sức hơn con hoang dã
    e.grows = true; e.juv = 0;
    e.lvF = P.lv + P.xp / xpNeed(P.lv);
    setLevel(e, e.lvF); if (full) e.hp = e.maxHp;
    this.stalk = false;
    e.graceT = 8;
    this.stats = { t0: g.simT, kills: 0, ate: 0 };
    this.yaw = e.heading; this.pitch = -0.18; this.view = 3; this.zoom = 1;
    this.saved = { near: g.camera.near, fov: g.camera.fov, dist: g.rig.dist };
    g.camera.near = 0.15; g.camera.fov = 64; g.camera.updateProjectionMatrix();
    g.rig.fp = this; g.rig._fpInit = false;
    g.select(null); g.ui.closeSheet();
    document.body.classList.add('fpv', 'avatar');
    this.makeHud();
    const S = SPEC[e.sp];
    g.ui.toast(`Bạn đã hoá thân thành ${DINOS[e.sp].name}! ${S.kind === 'herb' ? 'Gặm cỏ, tránh thú săn, bảo vệ đàn.' : S.fly ? 'Bay lượn, bắt cá, bổ nhào xuống con mồi.' : S.aquatic ? 'Rình dưới nước, phục kích con mồi ra uống nước.' : 'Săn mồi, ăn xác, tranh lãnh thổ.'}`, 'good');
  }
  leave(quiet) {
    const g = this.g, e = this.obj;
    if (!e) return;
    this.fpBody(e, false); g.world.forest.occlude = false;
    e.avatar = false; e.ctrl = false; e.hideBody = false; e.stealthT = 0; e.sub = false;
    e.hero = 1; e.grows = false; e.cover = 0; e.perch = null; e.drinking = false; setLevel(e, e.lv || 1);
    this.stalk = false;
    if (e.air && !SPEC[e.sp].fly) e.air = false;
    this.obj = null;
    g.rig.fp = null;
    g.camera.near = this.saved.near; g.camera.fov = this.saved.fov; g.camera.updateProjectionMatrix();
    g.rig.focus(e.x, e.z, 30); g.rig.target.x = e.x; g.rig.target.z = e.z; g.rig.dist = 30;
    this.hud?.remove(); this.hud = null;
    document.getElementById('avDead')?.remove();
    document.body.classList.remove('fpv', 'avatar');
    if (!quiet) g.ui.toast('Đã trở về làng.');
  }
  // chọn loài từ menu: sinh một con ở nơi hợp với loài, gần camera
  // at: hồi sinh tại điểm bắt đầu của lần vào game gần nhất
  start(sp, at) {
    const g = this.g, D = g.dinos, S = SPEC[sp];
    const ok = (x, z) => S.aquatic ? D.waterSpot(x, z) : D.okSpot(sp, x, z);
    // thế giới mở: xuất hiện ở vùng có khủng long ngang cấp mình (càng xa trung tâm cấp càng cao)
    const lv = this.prof[sp]?.lv || 1, ring = g.wild ? Math.min(640, 70 + 6.2 * (lv - 1)) : 0;
    const t = g.wild ? { x: 0, z: 0 } : g.rig.target;
    let p = null;
    // điểm cũ bị chiếm (cây mọc, nước...) thì tìm chỗ trống sát bên
    if (at) for (let i = 0; i < 60 && !p; i++) { const a = i * 2.4, r = i * 0.6, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r; if (ok(x, z)) p = { x, z }; }
    for (let i = 0; i < 300 && !p; i++) {
      const a = Math.random() * 6.28, r = g.wild ? Math.max(20, ring + (Math.random() - 0.5) * 40 - i * 0.8) : 40 + i * 1.2, x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r;
      if (S.aquatic ? D.waterSpot(x, z) : D.okSpot(sp, x, z) && g.world.forestDensity(x, z) < (i < 200 ? 0.2 : 0.5)) p = { x, z };
    }
    if (!p) return g.ui.toast('Không tìm được chỗ hợp cho loài này gần đây — thử di chuyển bản đồ.', 'bad');
    if (!at) { this.spawnPt = { sp, x: p.x, z: p.z }; try { localStorage.setItem(PROF_KEY + '.spawn', JSON.stringify(this.spawnPt)); } catch (er) { /* */ } }
    const e = D.spawn(sp, p.x, p.z, { home: { x: p.x, z: p.z } });
    e.air = false; e.alt = 0;
    this.enter(e);
    if (at) { e.graceT = 10; g.ui.toast('Đã hồi sinh tại điểm bắt đầu.', 'good'); }
  }
  picker() {
    const g = this.g, must = g.wild && !this.obj;
    const groups = { predator: [], herb: [], flyer: [], croc: [] };
    for (const id of Object.keys(SPEC)) { const S = SPEC[id]; (S.aquatic ? groups.croc : groups[S.kind]).push(id); }
    let h = '<p class="note">Chọn một loài để hoá thân. Bạn điều khiển con vật giữa thế giới hoang dã: đi săn hoặc gặm cỏ, đánh nhau với các loài khác, góc nhìn thứ nhất hoặc thứ ba, mỗi loài 5 kỹ năng. Làng của bạn vẫn sống bình thường.</p>';
    for (const [k, ids] of Object.entries(groups)) {
      if (!ids.length) continue;
      ids.sort((a, b) => SPEC[a].L - SPEC[b].L);
      h += `<div class="sec">${GROUP_NAME[k]}</div><div class="row" style="flex-wrap:wrap;gap:6px">`;
      for (const id of ids) h += `<button class="btn" data-av="${id}">${DINOS[id].name}<small style="display:block;opacity:.7">${SPEC[id].L} m · cấp ${this.prof[id]?.lv || 1}</small></button>`;
      h += '</div>';
    }
    if (g.wild) h = h.replace(/^<p class="note">.*?<\/p>/, '<p class="note">Chọn loài bạn muốn sống. Mỗi loài có 5 chiêu riêng và 100 cấp riêng: nở ra là con non rồi lớn dần; xuất hiện ở vùng có khủng long ngang cấp.</p>');
    g.ui.modal(g.wild ? 'Chọn khủng long' : 'Hoá thân thành khủng long', `<div style="max-height:60vh;overflow:auto">${h}</div>`, must ? [] : [{ label: 'Đóng' }], (body) => {
      body.querySelectorAll('[data-av]').forEach((b) => { b.onclick = () => { if (this.g.wild) this.g.fullscreen(true); document.getElementById('modal').hidden = true; this.start(b.dataset.av); }; });
    });
  }

  // ---------------- Giao diện ----------------
  makeHud() {
    const e = this.obj, S = SPEC[e.sp], g = this.g;
    const h = document.createElement('div');
    h.id = 'avHud';
    h.classList.toggle('swap', this.swap);
    // ô đòn thường to ở góc, 5 chiêu đặc biệt xếp hình cung quanh nó
    const pos = (i) => { if (!i) return '--x:10px;--y:10px'; const a = (100 - (i - 1) * 27.5) * Math.PI / 180, R = 140; return `--x:${Math.round(56 + Math.cos(a) * R - 31)}px;--y:${Math.round(56 + Math.sin(a) * R - 31)}px`; };
    const skills = this.kit.map((k, i) => {
      const lock = !this.unlocked(i);
      return `<button class="btn sk${i ? ' sp' : ' big'}${k.ult ? ' ult' : ''}${lock ? ' lock' : ''}" data-i="${i}" style="${pos(i)}" title="${k.name}: ${k.desc}">${i ? `<b>${i}</b>` : ''}<span>${lock ? '🔒 Cấp ' + UNLOCK[i] : k.name}</span><i></i></button>`;
    }).join('');
    h.innerHTML = `<div class="avHurt"></div><div id="avPlates"></div>
      <div class="avPanel"><div class="avHead"><b id="avName"></b><span class="lv" id="avLv"></span></div><div class="stage" id="avStage"></div>
        <div class="bar hp"><i></i><span></span></div><div class="bar stam"><i></i><span></span></div>
        <div class="bar food"><i></i><span></span></div><div class="bar water"><i></i><span></span></div><div class="bar xp"><i></i><span></span></div><div id="avState"></div></div>
      <div class="avTR">${g.canFull ? '<button class="btn" id="avFull" title="Toàn màn hình">⛶</button>' : ''}<button class="btn" id="avView"></button><button class="btn" id="avSwap">⇄ Đổi tay</button>${this.g.wild ? '<button class="btn" id="avPickB">Đổi loài</button><button class="btn" id="avMenu">☰</button>' : '<button class="btn bad" id="avExit">Về làng ✕</button>'}</div>
      <div id="avWarn"></div>
      <div class="avMap" id="avMap"><canvas id="avMapC" width="240" height="240"></canvas><span id="avMapT"></span></div>
      <div class="fpCross"></div>
      <div class="avPad" id="avPad"><div class="fpJoy" id="avJoy"><i id="avKnob"></i></div></div>
      <div class="avSkills">${skills}</div>
      <div class="avSide"><button class="btn" id="avEat">Ăn / Uống <small>(F)</small></button>${S.fly ? '<button class="btn" id="avPerch">Đậu cây <small>(E)</small></button>' : ''}<button class="btn" id="avRun">Chạy</button><button class="btn" id="avStalk">Rình <small>(C)</small></button><button class="btn zm" id="avZin" title="Phóng to">＋</button><button class="btn zm" id="avZout" title="Thu nhỏ">－</button></div>${S.fly ? '<div class="avFly"><button class="btn" id="avUp">▲<small>Lên</small></button><button class="btn" id="avDown">▼<small>Xuống</small></button></div>' : ''}
      <div class="fpHelp" id="avHelp">${g.mobile ? 'Chạm vùng bên kia để di chuyển · Kéo màn hình: xoay nhìn · Chụm / mở 2 ngón hoặc nút ＋－: thu phóng' : `WASD: đi · Shift: chạy · Space: đánh · 1–5: chiêu đặc biệt · F: ăn / uống · C: rình mồi${S.fly ? ' · E: đậu cây' : ''} · V: góc nhìn · Kéo: xoay · Lăn chuột hoặc + / −: thu phóng${S.fly ? ' · Q/Z: lên/xuống' : ''}`}</div>`;
    document.getElementById('hud').appendChild(h);
    this.hud = h;
    const $ = (id) => h.querySelector('#' + id);
    if (g.wild) { $('avPickB').onclick = () => this.picker(); $('avMenu').onclick = () => this.menu(); } else $('avExit').onclick = () => this.leave();
    $('avView').onclick = () => this.toggleView();
    if ($('avFull')) {
      const upd = () => { $('avFull').textContent = g.isFull ? '⤢' : '⛶'; };
      $('avFull').onclick = () => { g.fullscreen(!g.isFull); setTimeout(upd, 300); };
      document.onfullscreenchange = document.onwebkitfullscreenchange = upd; upd();
    }
    $('avSwap').onclick = () => { this.swap = !this.swap; h.classList.toggle('swap', this.swap); try { localStorage.setItem(PROF_KEY + '.sw2', this.swap ? '1' : '0'); } catch (er) { /* */ } };
    $('avEat').onclick = () => this.eat();
    if (S.fly) $('avPerch').onclick = () => this.perchToggle();
    // bản đồ nhỏ: chạm để đổi tầm nhìn gần / xa / cả đảo
    $('avMapC').onpointerdown = (ev) => { ev.stopPropagation(); this.mapZ = ((this.mapZ || 0) + 1) % 3; this.mapT = 0; };
    $('avZin').onpointerdown = (ev) => { ev.stopPropagation(); this.setZoom(this.zoom / 1.3); };
    $('avZout').onpointerdown = (ev) => { ev.stopPropagation(); this.setZoom(this.zoom * 1.3); };
    $('avRun').onclick = () => { this.runOn = !this.runOn; $('avRun').classList.toggle('ok', this.runOn); if (this.runOn && this.stalk) this.setStalk(false); };
    $('avStalk').onclick = () => this.setStalk(!this.stalk);
    $('avStalk').classList.toggle('ok', !!this.stalk);
    $('avRun').classList.toggle('ok', this.runOn);
    if (S.fly) {
      const hold = (el, v) => { el.onpointerdown = (ev) => { ev.stopPropagation(); this.climb = v; }; el.onpointerup = el.onpointerleave = el.onpointercancel = () => { this.climb = 0; }; };
      hold($('avUp'), 1); hold($('avDown'), -1);
    }
    h.querySelectorAll('.sk').forEach((b) => { b.onpointerdown = (ev) => { ev.stopPropagation(); const i = +b.dataset.i; if (!this.unlocked(i)) return g.floatText({ x: this.obj.x, z: this.obj.z }, `Cần cấp ${UNLOCK[i]}`, '#ccc'); this.queue = i; }; });
    // cần điều khiển nổi: chạm chỗ nào trong vùng di chuyển thì cần hiện ra ở đó
    const pad = $('avPad'), joy = $('avJoy'), knob = $('avKnob');
    let c0 = null;
    const setJoy = (ev) => {
      const R = joy.offsetWidth / 2;
      let x = (ev.clientX - c0.x) / R, y = (ev.clientY - c0.y) / R;
      const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
      this.joy.x = x; this.joy.y = y; knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
    };
    pad.onpointerdown = (ev) => {
      if (this.joy.id !== null) return;
      ev.stopPropagation(); pad.setPointerCapture(ev.pointerId); this.joy.id = ev.pointerId;
      const r = pad.getBoundingClientRect();
      c0 = { x: ev.clientX, y: ev.clientY };
      joy.style.left = (ev.clientX - r.left - joy.offsetWidth / 2) + 'px'; joy.style.top = (ev.clientY - r.top - joy.offsetHeight / 2) + 'px';
      joy.style.right = joy.style.bottom = 'auto'; joy.classList.add('on');
      setJoy(ev);
    };
    pad.onpointermove = (ev) => { if (this.joy.id === ev.pointerId) setJoy(ev); };
    pad.onpointerup = pad.onpointercancel = (ev) => {
      if (this.joy.id !== ev.pointerId) return;
      this.joy = { x: 0, y: 0, id: null }; knob.style.transform = ''; joy.classList.remove('on'); joy.style.left = joy.style.top = joy.style.right = joy.style.bottom = '';
    };
    this.plates = [];
    this.refreshHud();
  }
  refreshHud() {
    const h = this.hud, e = this.obj;
    if (!h || !e) return;
    const $ = (s) => h.querySelector(s);
    const P = this.profOf(e.sp), need = xpNeed(P.lv);
    $('#avName').textContent = DINOS[e.sp].name;
    $('#avLv').textContent = `Cấp ${P.lv}`;
    $('#avStage').textContent = `${stageOf(e)} · dài ${(this.L(e)).toFixed(1)} m`;
    $('#avState').textContent = [e.stunT > 0 ? 'Choáng!' : '', e.stealthT > 0 && !e.sub ? 'Đang rình' : '', e.cover > 0.4 ? 'Đang ẩn nấp' : '', e.sub ? 'Đang lặn' : '', e.guardT > 0 ? 'Thủ thế' : '', e.bleed ? 'Chảy máu' : '', e.food < 15 ? 'Đói lả!' : '', e.water < 15 ? 'Khát khô!' : '', e.perch ? 'Đang đậu trên cây' : '', e.drinking ? 'Đang uống nước' : ''].filter(Boolean).join(' · ');
    $('#avView').textContent = (this.view === 1 ? 'Góc nhìn 3' : 'Góc nhìn 1') + (this.g.mobile ? '' : ' (V)');
    const bar = (c, v, max, txt) => { $(`.bar.${c} i`).style.width = Math.max(0, Math.min(100, v / max * 100)) + '%'; $(`.bar.${c} span`).textContent = txt; };
    bar('hp', e.hp, e.maxHp, `Máu ${Math.ceil(e.hp * HPX)} / ${Math.round(e.maxHp * HPX)}`);
    bar('stam', e.stam, 100, `Thể lực ${Math.round(e.stam)}`);
    bar('food', e.food, 100, `No ${Math.round(e.food)}`);
    bar('water', e.water, 100, `Nước ${Math.round(e.water)}`);
    h.querySelector('.bar.water').classList.toggle('low', e.water < 20);
    bar('xp', P.lv >= MAX_LV ? 1 : P.xp, P.lv >= MAX_LV ? 1 : need, P.lv >= MAX_LV ? 'Cấp tối đa' : `KN ${P.xp} / ${need}`);
    h.querySelector('.bar.hp').classList.toggle('low', e.hp < e.maxHp * 0.3);
    h.querySelectorAll('.sk').forEach((b, i) => {
      const k = this.kit[i], left = this.cds[i];
      const cd = k.cd || SPEC[e.sp].cd;
      b.querySelector('i').style.background = left > 0 ? `conic-gradient(#000a ${left / cd * 360}deg, transparent 0)` : 'transparent';
      b.classList.toggle('dim', left > 0 || e.stam < k.cost || !this.unlocked(i));
    });
  }
  // bảng tên + cấp + máu trên đầu các con quanh mình
  // ảnh nền bản đồ (một lần): nước, cát, cỏ, rừng, núi
  mapBase() {
    if (this._mapBase) return this._mapBase;
    const w = this.g.world, M = WORLD / 4, GW = w.G + 1, step = 2, c = document.createElement('canvas');
    c.width = c.height = M;
    const x = c.getContext('2d'), img = x.createImageData(M, M);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const h = w.hgrid[Math.min(GW - 1, j * step) * GW + Math.min(GW - 1, i * step)], k = (j * M + i) * 4;
      let col;
      if (h < -2.5) col = [34, 84, 132]; else if (h < 0.05) col = [58, 130, 178]; else if (h < 0.8) col = [205, 190, 135]; else if (h > 24) col = [236, 238, 240]; else if (h > 11) col = [128, 120, 110];
      else { const f = w.forestDensity(i * 4 - HALF, j * 4 - HALF); col = [96 - f * 56, 152 - f * 50, 62 - f * 24]; }
      img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    return (this._mapBase = c);
  }
  drawMap() {
    const g = this.g, e = this.obj, cv = this.hud?.querySelector('#avMapC');
    if (!cv || !e) return;
    const ctx = cv.getContext('2d'), W = cv.width, base = this.mapBase(), M = base.width;
    const view = [180, 480, WORLD][this.mapZ || 0];            // bề rộng vùng nhìn (m)
    const cx = (this.mapZ || 0) === 2 ? 0 : e.x, cz = (this.mapZ || 0) === 2 ? 0 : e.z, sc = W / view;
    ctx.save();
    ctx.clearRect(0, 0, W, W);
    ctx.beginPath(); ctx.arc(W / 2, W / 2, W / 2 - 2, 0, 7); ctx.clip();
    ctx.fillStyle = '#1d3a52'; ctx.fillRect(0, 0, W, W);
    const k = M / WORLD;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(base, (cx - view / 2 + HALF) * k, (cz - view / 2 + HALF) * k, view * k, view * k, 0, 0, W, W);
    const PX = (x) => W / 2 + (x - cx) * sc, PZ = (z) => W / 2 + (z - cz) * sc;
    const myL = g.dinos.effL(e), dot = (this.mapZ || 0) === 2 ? 2.2 : 3.4;
    for (const x of g.dinos.list) {
      if (x === e || !x.alive || x.dead) continue;
      const px = PX(x.x), pz = PZ(x.z);
      if (px < 0 || pz < 0 || px > W || pz > W) continue;
      const S = SPEC[x.sp], danger = x.angryAt === e || (S.kind === 'predator' && g.dinos.effL(x) > myL * 0.7);
      ctx.fillStyle = x.angryAt === e ? '#ff3b2a' : danger ? '#ff9a4a' : x.sp === e.sp ? '#9fe0ff' : S.fly ? '#d7c6ff' : '#f2e6a0';
      ctx.beginPath(); ctx.arc(px, pz, dot * (x.juv ? 0.7 : 1), 0, 7); ctx.fill();
    }
    for (const n of g.dinos.nests) if (n.eggs >= 1) { const px = PX(n.x), pz = PZ(n.z); if (px > 0 && pz > 0 && px < W && pz < W) { ctx.fillStyle = '#fff3cf'; ctx.fillRect(px - 2, pz - 2, 4, 4); } }
    if (this.spawnPt) { const px = PX(this.spawnPt.x), pz = PZ(this.spawnPt.z); ctx.strokeStyle = '#7dff9a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, pz, 5, 0, 7); ctx.stroke(); }
    // mình: mũi tên theo hướng mặt
    const px = PX(e.x), pz = PZ(e.z), a = e.heading;
    ctx.translate(px, pz); ctx.rotate(-a + Math.PI);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#ffe2a8aa'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(W / 2, W / 2, W / 2 - 2, 0, 7); ctx.stroke();
    ctx.fillStyle = '#ffe2a8'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('B', W / 2, 22);
    const env = g.env, hh = Math.floor(env.hour), mm = Math.floor((env.hour - hh) * 6) * 10;
    const t = this.hud.querySelector('#avMapT'), txt = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · Ngày ${env.day}`;
    if (t.textContent !== txt) t.textContent = txt;
  }
  drawPlates() {
    this.mapT = (this.mapT || 0) - 1;
    if (this.mapT <= 0) { this.mapT = 8; this.drawMap(); }
    const g = this.g, e = this.obj, box = this.hud?.querySelector('#avPlates');
    if (!box || !e) return;
    const cam = g.camera, W = innerWidth, H = innerHeight, list = [];
    for (const x of g.dinos.list) {
      if (x === e || !x.alive || x.dead || !x.root.visible) continue;
      const d = Math.hypot(x.x - e.x, x.z - e.z);
      if (d < 45 + x.r * 2) list.push([d, x]);
    }
    list.sort((a, b) => a[0] - b[0]);
    const n = Math.min(8, list.length);
    while (this.plates.length < n) { const p = document.createElement('div'); p.className = 'plate'; p.innerHTML = '<b></b><i><u></u></i>'; box.appendChild(p); this.plates.push(p); }
    for (let k = 0; k < this.plates.length; k++) {
      const p = this.plates[k];
      if (k >= n) { p.style.display = 'none'; continue; }
      const x = list[k][1], d = DINOS[x.sp];
      _v.set(x.pos.x, x.pos.y + d.hip * d.scale * (x.sz || 1) * (d.plan === 'quad' ? 1.9 : 2.3) + 0.6 + (x.alt || 0) * 0, x.pos.z).project(cam);
      if (_v.z > 1 || Math.abs(_v.x) > 1.1 || Math.abs(_v.y) > 1.1) { p.style.display = 'none'; continue; }
      p.style.display = '';
      p.style.transform = `translate(${(_v.x * 0.5 + 0.5) * W}px, ${(-_v.y * 0.5 + 0.5) * H}px) translate(-50%, -100%)`;
      const hostile = x.angryAt === e, ally = x.allyT > 0 && x.ally === e;
      p.className = 'plate' + (hostile ? ' foe' : ally ? ' ally' : '');
      const txt = `${hostile ? '⚔ ' : ''}${x.juv ? 'Con non ' : `Cấp ${x.lv || 1} `}${DINOS[x.sp].name}${x.sex === 'f' ? ' ♀' : x.sex === 'm' ? ' ♂' : ''}${x.mate ? ' 💕' : ''}${x.love?.stage === 'nest' ? ' 🥚' : ''}`;
      const b = p.firstChild; if (b.textContent !== txt) b.textContent = txt;
      p.querySelector('u').style.width = Math.max(0, x.hp / x.maxHp * 100) + '%';
    }
  }
  // menu tạm dừng (thế giới mở)
  menu() {
    const g = this.g, a = g.audio;
    g.paused = true;
    const q = g.settings.quality;
    g.ui.modal('Tạm dừng', `<p class="note">Cấp các loài đã chơi: ${Object.entries(this.prof).filter(([, v]) => v.lv > 1 || v.xp > 0).map(([k, v]) => `${DINOS[k]?.name || k} cấp ${v.lv}`).join(', ') || 'chưa có'}.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" id="mQ">Đồ hoạ: ${q === 'low' ? 'Nhẹ' : 'Đẹp'}</button><button class="btn" id="mS">Âm thanh: ${g.settings.sfx > 0 ? 'Bật' : 'Tắt'}</button><button class="btn" id="mH">Cách chơi</button></div>`,
      [{ label: 'Chơi tiếp', cls: 'ok', fn: () => { g.paused = false; } }], (body) => {
        body.querySelector('#mQ').onclick = () => { g.setQuality(g.settings.quality === 'low' ? 'high' : 'low'); document.getElementById('modal').hidden = true; g.paused = false; };
        body.querySelector('#mS').onclick = () => { const on = g.settings.sfx > 0; a?.setVolume('sfx', on ? 0 : 0.8); a?.setVolume('music', on ? 0 : 0.6); g.saveSettings(); document.getElementById('modal').hidden = true; g.paused = false; };
        body.querySelector('#mH').onclick = () => { g.paused = false; g.wildHelp(); };
      });
  }
  toggleView() { this.view = this.view === 1 ? 3 : 1; if (this.view === 1) this.pitch = Math.min(this.pitch, -0.45); this.g.rig._fpInit = false; this.refreshHud(); }
  wheel(dy) { this.setZoom(this.zoom * Math.pow(1.0015, dy)); }
  setZoom(z) {
    if (this.view === 1) { if (z > 1.1) this.toggleView(); return; }   // đang góc nhìn 1 mà kéo ra thì về góc 3
    this.zoom = THREE.MathUtils.clamp(z, 0.4, 2.6);
  }
  drag(dx, dy) {
    this.yaw -= dx * 0.005;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.004, this.view === 1 ? -1.1 : -0.6, this.view === 1 ? 0.7 : 0.3);
  }
  input() {
    const k = this.g.rig.keys;
    let x = this.joy.x, f = -this.joy.y;
    if (k.has('w') || k.has('arrowup')) f += 1;
    if (k.has('s') || k.has('arrowdown')) f -= 1;
    if (k.has('a') || k.has('arrowleft')) x -= 1;
    if (k.has('d') || k.has('arrowright')) x += 1;
    if (k.has(' ') || k.has('j')) this.queue = 0;
    for (let i = 1; i <= 5; i++) if (k.has(String(i))) { k.delete(String(i)); if (this.unlocked(i)) this.queue = i; else this.g.floatText({ x: this.obj.x, z: this.obj.z }, `Cần cấp ${UNLOCK[i]}`, '#ccc'); }
    if (k.has('f')) { k.delete('f'); this.eat(); }
    if (k.has('v')) { k.delete('v'); this.toggleView(); }
    if (k.has('c')) { k.delete('c'); this.setStalk(!this.stalk); }
    for (const [kk, f] of [['=', 1 / 1.3], ['+', 1 / 1.3], ['-', 1.3]]) if (k.has(kk)) { k.delete(kk); this.setZoom(this.zoom * f); }
    if (k.has('e')) { k.delete('e'); if (SPEC[this.obj.sp].fly) this.perchToggle(); }
    if (k.has('shift') && this.stalk) this.setStalk(false);
    let climb = this.climb || 0;
    if (k.has('q')) climb = 1; if (k.has('z')) climb = -1;
    const m = Math.hypot(x, f);
    if (m > 1) { x /= m; f /= m; }
    const sprint = this.runOn || k.has('shift');
    return { x, f, m: Math.min(1, m), climb, sprint, run: !this.stalk && (sprint || Math.hypot(this.joy.x, this.joy.y) > 0.92) };
  }

  // ---------------- Điều khiển (gọi từ Dinos.update) ----------------
  drive(e, dt, S) {
    const g = this.g, w = g.world;
    const st = this.stats;
    // đói, thể lực, hồi máu
    e.food = Math.max(0, e.food - dt * (0.12 + S.L * 0.004));
    if (e.food <= 0) { e.hp -= dt * 0.4; if (e.hp <= 0) { g.dinos.kill(e); return 0; } }
    // khát: khoảng 2,5 ngày phải ra sông hồ uống một lần (cá sấu ở dưới nước thì tự đủ nước)
    if (S.aquatic && w.h(e.x, e.z) < 0.05) e.water = Math.min(100, e.water + dt * 8);
    else e.water = Math.max(0, e.water - dt * 100 / (240 * 2.5));
    if (e.water <= 0) { e.hp -= dt * e.maxHp * 0.004; if (e.hp <= 0) { g.dinos.kill(e); return 0; } }
    if (!this.act) e.drinking = false;
    else if (e.food > 45 && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + dt * e.maxHp * 0.006);
    for (let i = 0; i < 6; i++) this.cds[i] = Math.max(0, this.cds[i] - dt);
    for (const k of ['stealthT', 'guardT', 'hasteT', 'sprintT', 'graceT']) if (e[k] > 0) e[k] = Math.max(0, e[k] - dt);
    if (this.stalk) e.stealthT = Math.max(e.stealthT || 0, 0.3);
    // chỗ nấp: cỏ cao, bụi, tảng đá, rừng rậm; con càng to càng khó giấu mình
    this.coverT = (this.coverT || 0) - dt;
    if (this.coverT <= 0) { this.coverT = 0.25; e.cover = e.air ? 0 : this.g.world.cover(e.x, e.z) * Math.min(1, 4 / Math.max(1, this.L(e))); }
    this.grow(e, dt);
    this.hudT = (this.hudT || 0) - dt; if (this.hudT <= 0) { this.hudT = 0.15; this.refreshHud(); }
    const inp = this.input();
    // hành động đang chạy (ăn, lăn tử thần, vồ, lao...)
    if (this.act) { const sp = this.act(e, dt, inp); if (sp !== undefined) return sp; this.act = null; }
    if (e.attackT > 0) { e.attackT -= dt; e.anim = e.atkAnim || 'attack'; this.queue = -1; return 0; }
    if (this.queue >= 0) { const i = this.queue; this.queue = -1; this.use(i); if (e.attackT > 0 || this.act) return 0; }
    const water = w.h(e.x, e.z) < 0.05;
    const inWater = S.aquatic && water;
    if (!inWater && e.sub) { e.sub = false; e.stealthT = 0; }
    // đậu trên ngọn cây: thú săn dưới đất không với tới; đi / bấm Lên là bay đi
    if (e.perch) {
      const t = e.perch;
      if (!t.alive || inp.m > 0.3 || inp.climb > 0) { this.perchToggle(); }
      else { e.x = t.x; e.z = t.z; e.alt = this.treeTop(t); e.air = true; e.anim = 'idle'; e.bank = 0; e.stam = Math.min(100, e.stam + dt * 12); return 0; }
    }
    // bay: bấm Lên (Q) khi đang đứng đất là cất cánh luôn
    if (S.fly && !e.air && inp.climb > 0 && !this.act) this.toggleFly(e);
    if (S.fly) {
      if (e.air) {
        e.alt = THREE.MathUtils.clamp(e.alt + inp.climb * dt * 6 - (inp.m < 0.05 && inp.climb === 0 ? 0 : 0), 0, 45);
        if (e.alt <= 0.05 && inp.climb < 0) { e.air = false; e.alt = 0; }
        e.stam = Math.min(100, e.stam + dt * 6);
      }
    }
    if (inp.m < 0.08) {
      e.stam = Math.min(100, e.stam + dt * 14);
      e.anim = e.air ? 'glide' : 'idle';
      if (e.air) { e.heading += 0; return this.fly(e, dt, S, 0.25); }
      return 0;
    }
    // hướng đi theo hướng nhìn
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const dx = s * inp.f - c * inp.x, dz = c * inp.f + s * inp.x, dm = Math.hypot(dx, dz) || 1;
    const want = Math.atan2(dx, dz);
    const turn = Math.min(1, dt * 7 / Math.sqrt(Math.max(1, S.L * 0.35)));
    e.heading += ang(want - e.heading) * turn;
    // hết sức thì phải nghỉ lấy lại 25 thể lực mới chạy tiếp được (không bị giật chạy / đi liên tục)
    if (e.stam <= 1) this.winded = true; else if (e.stam > 25) this.winded = false;
    let running = inp.run && (!this.winded || e.sprintT > 0);
    let sp;
    if (e.air) sp = S.run * (running ? 1.25 : 0.8);
    else if (inWater) sp = (running ? 4.6 : 2.4) * (e.sub ? 1.2 : 1);
    else sp = (running ? S.run * (inp.sprint ? 1 : 0.82) : S.walk * 1.3);
    if (e.hasteT > 0) sp *= 1.3;
    if (e.sprintT > 0) sp *= 1.5;
    sp *= 1 + 0.006 * ((e.lv || 1) - 1);
    if (!e.air && !inWater) sp *= 0.55 + 0.45 * (e.growth ?? 1);   // con non chân ngắn, chạy chậm
    if (e.hp < e.maxHp * 0.3) sp *= 0.8;
    if (e.stealthT > 0 && !inWater) { sp = Math.min(sp, S.walk * (this.stalk ? 0.8 : 1.2)); running = false; }
    sp *= Math.max(0.35, inp.m);
    // đẩy cần hết cỡ: chạy bền (~45 giây); bấm Chạy / Shift: chạy nước rút (~17 giây)
    if (running && !(e.sprintT > 0)) e.stam = Math.max(0, e.stam - dt * (e.air ? 2.5 : inp.sprint ? 6 : 2.2));
    else e.stam = Math.min(100, e.stam + dt * (inp.m > 0.1 ? 10 : 16));
    if (e.air) return this.fly(e, dt, S, sp / S.run, dx / dm, dz / dm, sp);
    const fwd = Math.max(0.25, Math.cos(Math.min(1.4, Math.abs(ang(want - e.heading))))) * (!S.aquatic && w.h(e.x, e.z) < 0.1 ? 0.6 : 1);
    const stp = sp * dt * fwd;
    const nx = e.x + Math.sin(e.heading) * stp, nz = e.z + Math.cos(e.heading) * stp;
    const wade = -0.25 - Math.min(1.2, this.L(e) * 0.08);   // lội được chỗ nước nông, con to lội sâu hơn
    const ok = (x, z) => S.aquatic ? (g.nav.walkable(x, z) || w.h(x, z) < 0.05) && w.h(x, z) > -40 : (g.nav.walkable(x, z) || w.h(x, z) < 0.1) && w.h(x, z) > wade;
    if (ok(nx, nz)) { e.x = nx; e.z = nz; }
    else if (ok(nx, e.z)) e.x = nx;
    else if (ok(e.x, nz)) e.z = nz;
    e.anim = inWater ? 'walk' : running ? 'run' : 'walk';
    return sp;
  }
  fly(e, dt, S, k, dx, dz, sp) {
    e.air = true;
    if (dx !== undefined) { e.x += dx * sp * dt; e.z += dz * sp * dt; e.bank = ang(Math.atan2(dx, dz) - e.heading) * 0.8; }
    else { const v = S.run * k; e.x += Math.sin(e.heading) * v * dt; e.z += Math.cos(e.heading) * v * dt; e.bank = 0; }
    // không bay thấp hơn mặt đất
    e.anim = e.alt > 1 && (sp || 0) > S.run * 0.9 ? 'fly' : 'glide';
    return sp || S.run * k;
  }

  // ---------------- Kỹ năng ----------------
  use(i) {
    const e = this.obj, g = this.g, k = this.kit[i], S = SPEC[e.sp];
    if (!k || !this.unlocked(i)) return;
    const cd = k.cd || S.cd;
    if (this.cds[i] > 0) return;
    if (e.stam < k.cost) { g.floatText({ x: e.x, z: e.z }, 'Hết sức!', '#aaa'); return; }
    if (k.fn(this, e) === false) return;
    e.stam -= k.cost; this.cds[i] = cd;
  }
  L(e) { return this.g.dinos.effL(e); }
  reach(e) { return SPEC[e.sp].reach + 1.2; }
  // mọi mục tiêu có thể đánh: khủng long khác, giặc, thú hoang
  targets(e, R, front) {
    const g = this.g, out = [], fx = Math.sin(e.heading), fz = Math.cos(e.heading);
    const add = (o, x, z, r, kind) => {
      const dx = x - e.x, dz = z - e.z, d0 = Math.hypot(dx, dz), d = d0 - r;
      if (d > R) return;
      const dot = d0 > 0.01 ? (dx * fx + dz * fz) / d0 : 1;
      if (front && dot < 0.25 && d > 0.8) return;
      out.push({ o, kind, d, s: d - dot * 2 });
    };
    for (const x of g.dinos.list) if (x !== e && x.alive && !x.dead && !x.tame) add(x, x.x, x.z, x.r * 0.8, 'dino');
    for (const x of g.enemies.list) if (x.alive && x.state !== 'dead') add(x, x.x, x.z, 0.3, 'enemy');
    for (const x of g.wildlife.list) if (x.alive && !x.dead && !x.pen) add(x, x.x, x.z, 0.4, 'beast');
    out.sort((a, b) => a.s - b.s);
    return out;
  }
  // mục tiêu trước mặt; hơi xa một chút thì tự bước tới cho trúng
  front(e, extra = 0) {
    const R = this.reach(e) + extra, t = this.targets(e, R + 2.5, true)[0];
    if (!t) return null;
    if (t.d > R) {
      const g = this.g, st = Math.min(2.5, t.d - R * 0.8), a = Math.atan2(t.o.x - e.x, t.o.z - e.z);
      const nx = e.x + Math.sin(a) * st, nz = e.z + Math.cos(a) * st;
      if (g.nav.walkable(nx, nz) || (SPEC[e.sp].aquatic && g.world.h(nx, nz) < 0.05) || e.air) { e.x = nx; e.z = nz; } else return null;
      e.heading = a;
    }
    return t;
  }
  // gây sát thương lên một mục tiêu
  hit(e, t, mul, o = {}) {
    const g = this.g, D = g.dinos, S = SPEC[e.sp];
    const crit = e.stealthT > 0 ? 3 : 1;
    if (crit > 1) { e.stealthT = 0; if (this.stalk) this.setStalk(false); g.floatText({ x: t.o.x, z: t.o.z }, 'Chí mạng!', '#ff6a3a'); }
    if (t.kind === 'dino') {
      const x = t.o;
      e.lastFoe = x;
      e.dmgMul = mul * crit;
      const killed = D.strike(e, x);
      e.dmgMul = 1;
      if (o.fx) { e.fx = { type: o.fx, t: 0, dur: o.fx === 'whip' ? 1 : 0.8, side: Math.random() < 0.5 ? -1 : 1 }; e.atkAnim = 'attack'; }
      if (killed) { this.stats.kills++; g.floatText({ x: x.x, z: x.z }, `Hạ ${DINOS[x.sp].name}!`, '#ffd27a'); return; }
      if (o.stun) x.stunT = Math.max(x.stunT || 0, o.stun * Math.min(1.5, this.L(e) / this.L(x)));
      if (o.bleed) x.bleed = { dps: D.biteDmg(e, x) * 0.25, t: o.bleed, by: e };
      if (o.knock && x.kb) { x.kb.x *= o.knock; x.kb.z *= o.knock; }
      if (o.fear && this.L(e) > this.L(x) * 0.75) { const a = Math.atan2(x.x - e.x, x.z - e.z); x.target = { x: x.x + Math.sin(a) * 30, z: x.z + Math.cos(a) * 30 }; x.flee = 5; x.angryAt = null; }
    } else if (t.kind === 'enemy') {
      const was = t.o.alive && t.o.state !== 'dead';
      g.enemies.hitEnemy(t.o, S.dmg * 0.55 * mul * crit, null);
      if (was && (!t.o.alive || t.o.state === 'dead')) { this.stats.kills++; this.gainXp(null, 12); }
      e.anim = 'attack'; e.attackT = Math.max(0.45, S.cd * 0.7);
    } else {
      const b = t.o;
      b.hp -= Math.max(1, Math.round(D.effL(e) * mul * crit / 2));
      if (b.hp <= 0) { g.wildlife.kill(b); this.stats.kills++; this.gainXp(null, { deer: 6, boar: 8, rabbit: 2, tiger: 18, leopard: 14, wolf: 10 }[b.kind] || 4); this.feed(e, b.kind === 'deer' ? 22 : b.kind === 'rabbit' ? 6 : 16, `Ăn ${b.kind === 'deer' ? 'hươu' : b.kind === 'boar' ? 'lợn rừng' : b.kind === 'rabbit' ? 'thỏ' : 'thú'}`); }
      else b.hurtT = 6;
      e.anim = 'attack'; e.attackT = Math.max(0.45, S.cd * 0.7);
    }
  }
  basic(e, mul) {
    const t = this.front(e);
    const S = SPEC[e.sp];
    if (!t) { this.g.dinos.moveFx(e, e); e.attackT = Math.max(0.4, S.cd * 0.6); return; }
    this.hit(e, t, mul);
  }
  melee(e, mul, o = {}) {
    const t = this.front(e, (o.range || 1) * 0.6);
    if (!t) { this.whiff(e, o.fx); return; }
    this.hit(e, t, mul, o);
  }
  // đánh hụt: vẫn ra đòn, chạy hoạt ảnh (không cần có mồi)
  whiff(e, fx) {
    const S = SPEC[e.sp];
    if (fx) { e.fx = { type: fx === 'peck' ? 'peck' : fx, t: 0, dur: fx === 'whip' ? 1 : 0.8, side: Math.random() < 0.5 ? -1 : 1 }; e.atkAnim = 'attack'; }
    else this.g.dinos.moveFx(e, e);
    e.anim = 'attack'; e.restart = true; e.attackT = Math.max(0.45, S.cd * 0.7);
  }
  aoe(e, mul, o = {}) {
    const R = this.reach(e) * (o.R || 1.2);
    const ts = this.targets(e, R, !!o.front);
    if (o.fx) { e.fx = { type: o.fx === 'peck' ? 'peck' : o.fx, t: 0, dur: 1, side: 1 }; e.atkAnim = 'attack'; e.anim = 'attack'; e.attackT = 0.8; e.restart = true; }
    for (const t of ts.slice(0, 8)) this.hit(e, t, mul, { ...o, fx: null });
    // bụi tung quanh chân
    const D = this.g.dinos;
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28, r = R * 0.6; D.spray.emit(e.x + Math.cos(a) * r, this.g.world.h(e.x, e.z) + 0.2, e.z + Math.sin(a) * r, Math.cos(a) * 3, 0.6, Math.sin(a) * 3, 0.25 + this.L(e) * 0.03, 0x9a8462, 1.6, 0, 3); }
  }
  roar(e, stunT) {
    const g = this.g, l = this.L(e);
    g.dinos.call(e, 'angry', 1);
    e.anim = 'roar'; e.attackT = 1.4; e.atkAnim = 'roar';
    let n = 0;
    for (const t of this.targets(e, 22 + l * 2)) {
      if (t.kind !== 'dino') continue;
      const x = t.o, lx = this.L(x);
      if (lx < l * 0.75) { const a = Math.atan2(x.x - e.x, x.z - e.z); x.target = { x: x.x + Math.sin(a) * 30, z: x.z + Math.cos(a) * 30 }; x.flee = 5; x.angryAt = null; x.prey = null; n++; }
      else if (lx < l * 1.3) { x.stunT = stunT; n++; }
    }
    g.floatText({ x: e.x, z: e.z }, n ? `${n} con khiếp sợ!` : 'GẦM!', '#ffd27a');
  }
  dash(e, dist, mul, o = {}) {
    const l = this.L(e), total = dist * Math.max(3, l * 0.9), S = SPEC[e.sp];
    let gone = 0; const hitSet = new Set();
    e.fx = { type: o.fx || 'charge', t: 0, dur: 0.9, side: 1 }; e.anim = 'run';
    this.act = (ee, dt) => {
      const v = S.run * 2.2, st = Math.min(v * dt, total - gone);
      const nx = ee.x + Math.sin(ee.heading) * st, nz = ee.z + Math.cos(ee.heading) * st;
      if (!this.g.nav.walkable(nx, nz) && !(S.aquatic && this.g.world.h(nx, nz) < 0.05)) return;
      ee.x = nx; ee.z = nz; gone += st;
      const t = this.front(ee);
      if (t && !hitSet.has(t.o)) {
        hitSet.add(t.o); this.hit(ee, t, mul, { knock: o.knock || 1.5, stun: o.stun });
        if (!o.pierce) { ee.attackT = 0.5; return; }
      }
      if (gone >= total) return;
      ee.anim = 'run';
      return v;
    };
  }
  leap(e, R, mul, stun) {
    const t = this.targets(e, R, true)[0];
    if (!t) {   // không có mồi: vẫn vồ tới trước, ai đứng chỗ đáp thì trúng
      const d = Math.min(R * 0.6, Math.max(4, this.L(e) * 1.2)), sx = e.x, sz = e.z;
      e.fx = { type: 'pounce', t: 0, dur: 0.75, side: 1 }; e.atkAnim = 'pounce'; e.anim = 'pounce'; e.restart = true;
      let tt = 0;
      this.act = (ee, dt) => {
        tt += dt; const k = Math.min(1, tt / 0.45);
        const nx = sx + Math.sin(ee.heading) * d * k, nz = sz + Math.cos(ee.heading) * d * k;
        if (this.g.nav.walkable(nx, nz) || SPEC[ee.sp].aquatic || ee.air) { ee.x = nx; ee.z = nz; }
        ee.anim = 'pounce';
        if (k >= 1) { const h = this.targets(ee, this.reach(ee), true)[0]; if (h) this.hit(ee, h, mul, { stun }); ee.attackT = 0.4; return; }
        return 0.01;
      };
      return;
    }
    const tx = t.o.x, tz = t.o.z;
    e.heading = Math.atan2(tx - e.x, tz - e.z);
    e.fx = { type: 'pounce', t: 0, dur: 0.75, side: 1 }; e.atkAnim = 'pounce'; e.anim = 'pounce'; e.restart = true;
    let tt = 0; const sx = e.x, sz = e.z, d = Math.max(0, Math.hypot(tx - sx, tz - sz) - (t.o.r || 0.5) * 0.6 - 0.5);
    this.act = (ee, dt) => {
      tt += dt; const k = Math.min(1, tt / 0.45);
      ee.x = sx + Math.sin(ee.heading) * d * k; ee.z = sz + Math.cos(ee.heading) * d * k;
      ee.anim = 'pounce';
      if (k >= 1) { this.hit(ee, t, mul, { stun }); ee.attackT = 0.4; return; }
      return 0.01;
    };
  }
  stealth(e, t) { e.stealthT = t; this.g.floatText({ x: e.x, z: e.z }, 'Rình mồi…', '#9fd'); this.refreshHud(); }
  guard(e, t) { e.guardT = t; e.anim = 'idle'; this.g.floatText({ x: e.x, z: e.z }, 'Thủ thế!', '#9fd'); }
  buff(e, k, t) { e[k + 'T'] = t; this.g.floatText({ x: e.x, z: e.z }, k === 'sprint' ? 'Nước rút!' : 'Nhanh hơn!', '#9fd'); }
  callPack(e) {
    const g = this.g, foe = this.front(e, 25)?.o || this.targets(e, 30)[0]?.o;
    g.dinos.call(e, 'angry', 1);
    let n = 0;
    for (const x of g.dinos.list) {
      if (x === e || !x.alive || x.dead || x.tame || x.foe || x.sp !== e.sp || Math.hypot(x.x - e.x, x.z - e.z) > 70) continue;
      x.ally = e; x.allyT = 30; x.flee = 0; n++;
      if (foe && foe.isDino) x.angryAt = foe;
    }
    g.floatText({ x: e.x, z: e.z }, n ? `${n} đồng loại tới giúp!` : 'Không có đồng loại gần đây', n ? '#ffd27a' : '#ccc');
  }
  // độ cao ngọn cây (theo kiểu cây và cỡ cây)
  treeTop(t) { return [5.6, 5.6, 9.8, 6.0][t.kind] * t.s * (t.grow ?? 1) * 0.92; }
  perchToggle() {
    const e = this.obj, g = this.g;
    if (!e || !SPEC[e.sp].fly) return;
    if (e.perch) { e.perch = null; e.air = true; e.alt += 1.5; g.floatText({ x: e.x, z: e.z }, 'Rời cành', '#9fd'); return; }
    let best = null, bd = 9 + (e.air ? e.alt * 0.6 : 0);
    g.world.treeHash.query(e.x, e.z, bd, (t) => { if (!t.alive) return; const d = Math.hypot(t.x - e.x, t.z - e.z); if (d < bd) { bd = d; best = t; } });
    if (!best) return g.floatText({ x: e.x, z: e.z }, 'Không có cây gần đây', '#ccc');
    this.act = null; e.perch = best; e.air = true; e.x = best.x; e.z = best.z; e.alt = this.treeTop(best);
    if (this.stalk) this.setStalk(false);
    g.floatText({ x: e.x, z: e.z }, 'Đậu trên cây — an toàn', '#9fd');
  }
  toggleFly(e) {
    if (e.air) { e.air = false; e.alt = 0; this.g.floatText({ x: e.x, z: e.z }, 'Hạ cánh', '#9fd'); return; }
    if (e.stam < 15) return false;
    e.air = true; e.alt = 2.5; e.stam -= 10;
    this.g.floatText({ x: e.x, z: e.z }, 'Cất cánh!', '#9fd');
  }
  // nhiều đòn liên tiếp (aoe: mỗi đòn đánh quanh mình)
  combo(e, n, gap, mul, o = {}, aoe = false) {
    if (!aoe) this.front(e, 0.4);   // có mồi gần thì bước tới; không có vẫn tung đòn
    let tt = 0, k = 0;
    this.act = (ee, dt) => {
      tt += dt;
      if (tt >= k * gap) {
        k++;
        const last = k === n, oo = last ? o : { fx: o.fx, R: o.R };
        if (aoe) this.aoe(ee, mul, { ...oo, quiet: k > 1 });
        else { const t = this.front(ee, 0.4); if (t) this.hit(ee, t, mul, oo); }
        ee.restart = true; ee.anim = 'attack';
        if (last) { ee.attackT = 0.35; return; }
      }
      ee.anim = 'attack';
      return 0.01;
    };
  }
  dive(e, mul = 2.2, stun = 0.8) {
    if (!e.air || e.alt < 3) { this.g.floatText({ x: e.x, z: e.z }, 'Phải bay cao mới bổ nhào được', '#ccc'); return false; }
    const t = this.targets(e, 18 + e.alt, true)[0];
    const sx = e.x, sz = e.z, sa = e.alt; let tt = 0;
    // không có mồi: bổ nhào xuống điểm trước mặt
    const gx = t ? t.o.x : e.x + Math.sin(e.heading) * (6 + e.alt), gz = t ? t.o.z : e.z + Math.cos(e.heading) * (6 + e.alt);
    e.heading = Math.atan2(gx - e.x, gz - e.z);
    this.act = (ee, dt) => {
      tt += dt; const k = Math.min(1, tt / 0.7);
      ee.x = sx + ((t ? t.o.x : gx) - sx) * k; ee.z = sz + ((t ? t.o.z : gz) - sz) * k; ee.alt = sa * (1 - k) + 1.2 * k; ee.anim = 'glide';
      if (k >= 1) { const h = t || this.targets(ee, this.reach(ee) + 1, false)[0]; if (h) this.hit(ee, h, mul, { stun }); ee.alt = 3; ee.attackT = 0.3; return; }
      return 0.01;
    };
  }
  grab(e) {
    const g = this.g, w = g.world, l = this.L(e);
    // trên mặt nước: bắt cá
    if (e.air && w.h(e.x, e.z) < 0.05) {
      const s = g.fauna.findSchool(e.x, e.z, 12);
      e.alt = Math.max(1, e.alt - 3);
      if (s || Math.random() < 0.5) { if (s) g.fauna.catchFish(s, 2); this.feed(e, 14, 'Bắt được cá'); } else g.floatText({ x: e.x, z: e.z }, 'Hụt cá', '#ccc');
      return;
    }
    const t = this.targets(e, this.reach(e) + 3 + e.alt, true).find((x) => (x.kind === 'beast' && x.o.kind !== 'tiger') || (x.kind === 'dino' && this.L(x.o) < l * 1.6));
    if (!t) {   // không có mồi vừa sức: vẫn sà xuống quắp hụt rồi bay lên
      let tt = 0; e.air = true; e.alt = Math.max(e.alt, 1.5);
      this.act = (ee, dt) => {
        tt += dt;
        ee.alt = tt < 0.4 ? Math.max(1.2, ee.alt - dt * 8) : Math.min(8, ee.alt + dt * 6);
        ee.x += Math.sin(ee.heading) * 6 * dt; ee.z += Math.cos(ee.heading) * 6 * dt;
        ee.anim = tt < 0.4 ? 'attack' : 'fly';
        if (tt > 0.9) return;
        return 6;
      };
      return;
    }
    // quắp lên, bay cao rồi thả
    const o = t.o; let tt = 0;
    e.air = true; e.alt = Math.max(e.alt, 1.5);
    this.act = (ee, dt) => {
      tt += dt;
      ee.alt = Math.min(14, ee.alt + dt * 7);
      if (o.isDino) { o.x = ee.x; o.z = ee.z; o.alt = Math.max(0, ee.alt - 1.2); o.stunT = 0.5; }
      else { o.x = ee.x; o.z = ee.z; }
      ee.anim = 'fly';
      ee.x += Math.sin(ee.heading) * 4 * dt; ee.z += Math.cos(ee.heading) * 4 * dt;
      if (tt > 1.8) {
        if (o.isDino) { o.fall = true; o.alt = Math.max(0, ee.alt - 1.2); o.air = false; this.hit(ee, { o, kind: 'dino' }, 2.5); if (o.alive) { o.alt = 0; o.stunT = 1.5; } }
        else this.hit(ee, { o, kind: 'beast' }, 4);
        return;
      }
      return 4;
    };
  }
  submerge(e) {
    const w = this.g.world;
    if (w.h(e.x, e.z) >= 0.05) { this.g.floatText({ x: e.x, z: e.z }, 'Phải ở dưới nước', '#ccc'); return false; }
    e.sub = !e.sub; e.stealthT = e.sub ? 9999 : 0;
    this.g.floatText({ x: e.x, z: e.z }, e.sub ? 'Lặn xuống…' : 'Nổi lên', '#9fd');
  }
  ambush(e) {
    const mul = e.sub ? 2.5 : 1.6;
    e.sub = false;
    return this.leap(e, this.reach(e) + 6, mul, 1.5);
  }
  deathRoll(e) {
    const t = this.front(e, 0.5);   // không có mồi vẫn lăn
    let tt = 0, ticks = 0;
    const o = t?.o;
    this.act = (ee, dt) => {
      tt += dt;
      ee.fx = { type: 'roll', t: tt, dur: 2.2, side: 1 };
      if (o?.isDino) { o.stunT = 0.4; o.fx = { type: 'roll', t: tt, dur: 2.2, side: 1 }; }
      if (o && tt > ticks * 0.5 + 0.2 && ticks < 4) { ticks++; this.hit(ee, t, 0.8, {}); ee.attackT = 0; if (o.dead || !o.alive) return; }
      if (tt > 2.2) { ee.fx = null; return; }
      ee.anim = 'attack';
      return 0.01;
    };
  }

  // ---------------- Ăn ----------------
  feed(e, n, msg) {
    e.food = Math.min(100, e.food + n); this.stats.ate += n;
    if (e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * n / 300);
    this.g.floatText({ x: e.x, z: e.z }, `${msg} +${Math.round(n)}`, '#9f9');
  }
  // chỗ nước ngay trước mặt / dưới chân
  waterFront(e) {
    const w = this.g.world, R = this.reach(e) + 2;
    for (const k of [0, 0.5, 1]) for (const a of [0, -0.6, 0.6]) { const x = e.x + Math.sin(e.heading + a) * R * k, z = e.z + Math.cos(e.heading + a) * R * k; if (w.h(x, z) < 0.05) return { x, z }; }
    return null;
  }
  drink() {
    const e = this.obj, g = this.g;
    const wp = this.waterFront(e);
    if (!wp) return false;
    if (e.water >= 99) { g.floatText({ x: e.x, z: e.z }, 'Không khát', '#ccc'); return true; }
    e.heading = Math.atan2(wp.x - e.x, wp.z - e.z);
    let tt = 0;
    e.anim = 'eat';
    this.act = (ee, dt, inp) => {
      if (inp.m > 0.3 || this.queue >= 0) { ee.drinking = false; return; }
      tt += dt; ee.anim = 'eat'; ee.drinking = true;
      ee.water = Math.min(100, ee.water + 14 * dt);
      if (ee.water >= 100 || tt > 10) { ee.drinking = false; return; }
      return 0;
    };
    g.floatText({ x: e.x, z: e.z }, 'Uống nước', '#7ac8ff');
    return true;
  }
  eat() {
    const e = this.obj, g = this.g, S = SPEC[e.sp], w = g.world;
    if (!e || this.act) return;
    if (e.perch) return g.floatText({ x: e.x, z: e.z }, 'Đang đậu trên cây', '#ccc');
    // đứng sát mép nước: khát hơn đói thì uống trước
    if (this.waterFront(e) && (e.water < 99 && (e.water <= e.food || e.food >= 99))) { this.drink(); return; }
    if (e.food >= 99) return g.floatText({ x: e.x, z: e.z }, 'No rồi', '#ccc');
    const meat = S.kind !== 'herb';
    let src = null, kind = '';
    // trứng trong tổ: thú săn, loài ăn tạp, ăn trứng đều ăn được
    if (meat || ['tạp', 'trứng'].includes(DINOS[e.sp].diet)) {
      const R = this.reach(e) + 2.5;
      const n = g.dinos.nests.find((x) => x.eggs >= 1 && x.sp !== e.sp && Math.hypot(x.x - e.x, x.z - e.z) < R + x.r);
      if (n) {
        const mo = n.brood?.mother;
        n.eggs = Math.floor(n.eggs) - 1; g.dinos.nestVisual(n);
        if (n.eggs <= 0) n.brood = null;
        e.anim = 'eat'; e.attackT = 0.8;
        this.feed(e, 10 + SPEC[n.sp].L, 'Ăn trứng'); this.gainXp(null, 3 + Math.round(SPEC[n.sp].L));
        if (mo && mo.alive && !mo.dead) { mo.love = null; g.dinos.aggroAv(mo, e, []); }
        return;
      }
    }
    if (meat) {
      // xác con vật gần miệng
      let bd = this.reach(e) + 3;
      for (const x of g.dinos.list) if (x.dead && x.carcass !== false && x !== e) { const d = Math.hypot(x.x - e.x, x.z - e.z) - x.r; if (d < bd) { bd = d; src = x; } }
      if (src) kind = 'carcass';
      else if ((S.fly || S.aquatic || DINOS[e.sp].diet === 'cá') && w.h(e.x + Math.sin(e.heading) * this.reach(e), e.z + Math.cos(e.heading) * this.reach(e)) < 0.05) kind = 'fish';
      if (!kind && e.water < 99 && this.drink()) return;
      if (!kind) return g.floatText({ x: e.x, z: e.z }, S.fly ? 'Bay ra mặt nước bắt cá hoặc săn mồi nhỏ' : 'Không có xác để ăn — đi săn đi!', '#ccc');
    } else kind = 'grass';
    let tt = 0;
    e.anim = 'eat';
    this.act = (ee, dt, inp) => {
      if (inp.m > 0.3 || this.queue >= 0) return;   // đi / đánh thì thôi ăn
      tt += dt; ee.anim = 'eat';
      const rate = kind === 'carcass' ? 9 : kind === 'fish' ? 5 : 6;
      if (kind === 'carcass' && src) { src.deadT += dt * 0.6; if (!this.g.dinos.list.includes(src)) return; }
      ee.food = Math.min(100, ee.food + rate * dt); this.stats.ate += rate * dt;
      if (ee.hp < ee.maxHp) ee.hp = Math.min(ee.maxHp, ee.hp + ee.maxHp * 0.01 * dt);
      if (kind === 'fish' && Math.random() < dt * 0.4) this.g.floatText({ x: ee.x, z: ee.z }, 'Đớp được cá!', '#9f9');
      if (ee.food >= 100 || tt > 12) return;
      return 0;
    };
    g.floatText({ x: e.x, z: e.z }, kind === 'carcass' ? 'Xé xác ăn' : kind === 'fish' ? 'Bắt cá' : 'Gặm cỏ', '#9f9');
  }

  // ---------------- Chết ----------------
  died() {
    const e = this.obj, g = this.g, st = this.stats;
    if (document.getElementById('avDead')) return;
    const min = Math.round((g.simT - st.t0) / 60 * 10) / 10;
    const P = this.profOf(e.sp), lost = Math.round(P.xp * 0.3);
    P.xp -= lost; this.saveProf();
    const box = document.createElement('div');
    box.id = 'avDead';
    box.innerHTML = `<div><h2>${DINOS[e.sp].name} đã gục ngã</h2><p>Sống được ${min} phút · hạ ${st.kills} con · ăn ${Math.round(st.ate)} phần</p><p>Cấp ${P.lv} · mất ${lost} kinh nghiệm</p>
      <div class="row"><button class="btn ok" id="avAgain">${this.g.wild ? 'Hồi sinh tại điểm bắt đầu' : 'Hoá thân lại'}</button><button class="btn" id="avPick">Chọn loài khác</button>${this.g.wild ? '' : '<button class="btn bad" id="avHome">Về làng</button>'}</div></div>`;
    document.getElementById('hud').appendChild(box);
    const sp = e.sp;
    // hồi sinh tại điểm bắt đầu của lần vào game gần nhất (tự hồi sinh sau 8 giây)
    const pt = this.spawnPt?.sp === sp ? this.spawnPt : null;
    const again = () => { clearInterval(this.deadTimer); if (!document.getElementById('avDead')) return; this.leave(true); this.start(sp, pt); };
    box.querySelector('#avAgain').onclick = again;
    if (this.g.wild) {
      let n = 8; const b = box.querySelector('#avAgain'), lab = b.textContent;
      b.textContent = `${lab} (${n})`;
      clearInterval(this.deadTimer);
      this.deadTimer = setInterval(() => { if (!document.getElementById('avDead')) return clearInterval(this.deadTimer); if (this.g.paused) return; n--; b.textContent = `${lab} (${n})`; if (n <= 0) again(); }, 1000);
    }
    box.querySelector('#avPick').onclick = () => { clearInterval(this.deadTimer); this.leave(true); this.picker(); };
    box.querySelector('#avHome')?.addEventListener('click', () => this.leave());
  }

  // ---------------- Camera ----------------
  // chiều dài đầu ước theo kiểu thân
  headLen(e) {
    const S = SPEC[e.sp], d = DINOS[e.sp], l = this.L(e);
    if (S.sauro) return l * 0.04;
    if (S.aquatic) return l * 0.1;
    if (S.fly) return Math.max(0.25, (d.length || l) * 0.4);
    return l * (d.plan === 'quad' ? 0.14 : 0.12);
  }
  // góc nhìn 1: vật liệu chỉ vẽ mặt ngoài (từ trong sọ nhìn ra không thấy mặt trong), ẩn nhãn cầu sát mắt
  fpBody(e, on) {
    const r = e.rig;
    if (!r || r._fp === on) return;
    r._fp = on;
    r.object.traverse((o) => {
      if (!o.isMesh) return;
      if (on) { o._mat0 ||= o.material; o.material = o._matFp ||= (Array.isArray(o.material) ? o.material.map((m) => { const c = m.clone(); c.side = THREE.FrontSide; return c; }) : Object.assign(o.material.clone(), { side: THREE.FrontSide })); }
      else if (o._mat0) o.material = o._mat0;
      if (o.name === 'Eyes') o.visible = !on;
    });
    this.g.camera.near = on ? Math.max(0.02, this.headLen(e) * 0.06) : 0.15; this.g.camera.updateProjectionMatrix();
  }
  updateCamera(rig, dt) {
    const e = this.obj, g = this.g;
    if (!e) return;
    if (!g.dinos.list.includes(e)) { this.leave(true); return; }
    if (e.dead) this.died();
    const S = SPEC[e.sp], d = DINOS[e.sp], l = this.L(e);
    const hip = d.hip * d.scale;
    const p = e.pos;
    const cam = rig.camera;
    this.fpBody(e, this.view === 1);
    g.world.forest.occlude = this.view !== 1;
    if (this.view === 1) {
      e.hideBody = false;
      // mắt nằm trong hộp sọ: nhìn ra thấy mõm, hàm răng (khi cắn) và tay / vuốt phía trước
      const hd = e.rig?.object.getObjectByName('head');
      let ok = false;
      if (hd) {
        hd.updateWorldMatrix(true, false);
        _t.setFromMatrixPosition(hd.matrixWorld);
        _q.setFromMatrixColumn(hd.matrixWorld, 1).normalize();       // trục xương đầu: từ gáy ra mõm
        const hl = this.headLen(e);
        _v.copy(_t).addScaledVector(_q, hl * (this.fpF ?? -0.05)); _v.y += hl * (this.fpU ?? 0.8);
        ok = isFinite(_v.x);
      }
      if (!ok) {
        const fwd = S.aquatic ? l * 0.42 : S.fly ? 0.3 : d.plan === 'quad' ? l * (S.sauro ? 0.45 : 0.36) : l * 0.3;
        const up = S.aquatic ? hip * 0.9 + 0.15 : S.sauro ? hip * 2.6 : hip * (d.plan === 'quad' ? 1.2 : 1.45) + 0.2;
        _v.set(p.x + Math.sin(e.heading) * fwd, p.y + up, p.z + Math.cos(e.heading) * fwd);
      }
      const gy = Math.max(g.world.h(_v.x, _v.z), -0.2) + 0.12;
      if (_v.y < gy) _v.y = gy;
      // đầu lắc theo bước chạy: camera đi theo nhưng êm hơn một chút
      cam.position.lerp(_v, rig._fpInit ? Math.min(1, dt * 22) : 1);
      const cp = Math.cos(this.pitch);
      cam.lookAt(cam.position.x + Math.sin(this.yaw) * cp, cam.position.y + Math.sin(this.pitch), cam.position.z + Math.cos(this.yaw) * cp);
    } else {
      e.hideBody = false;
      // camera kiểu GTA: bám sau lưng, thấp ngang tầm vai, luôn nhìn vào nhân vật; thu xa thì lùi ra sau chứ không bay lên cao
      const pc = THREE.MathUtils.clamp(this.pitch, -0.6, 0.3);
      // rừng rậm phía sau: kéo camera lại gần (như GTA khi đứng sát tường)
      const fd = e.air ? 0 : g.world.forestDensity(p.x - Math.sin(this.yaw) * 8, p.z - Math.cos(this.yaw) * 8);
      this.fdS = (this.fdS ?? fd) + (fd - (this.fdS ?? fd)) * Math.min(1, dt * 2);
      let D = (4 + l * 1.15 + (S.fly ? 4 : 0)) * this.zoom * (1 - 0.45 * Math.min(1, Math.max(0, this.fdS - 0.2) * 2.5) * Math.min(1, this.zoom));
      const H = hip * 1.3 + 1.2 + l * 0.18, cp = Math.cos(pc);
      _t.set(p.x, p.y + hip * 1.1 + 0.4 + l * 0.05, p.z);   // điểm xoay: ngang lưng nhân vật
      const ox = -Math.sin(this.yaw) * cp, oy = -Math.sin(pc), oz = -Math.cos(this.yaw) * cp, lift = H * 0.35;
      // đồi / dốc chắn giữa camera và nhân vật: kéo camera lại gần
      for (let k = 2; k <= 10; k++) {
        const f = k / 10, x = _t.x + ox * D * f, z = _t.z + oz * D * f, y = _t.y + lift * f + oy * D * f;
        if (Math.max(g.world.h(x, z), -0.2) + 0.5 > y) { D *= Math.max(0.25, f - 0.12); break; }
      }
      _v.set(_t.x + ox * D, _t.y + lift + oy * D, _t.z + oz * D);
      const gy = Math.max(g.world.h(_v.x, _v.z), -0.2) + 0.6;
      if (_v.y < gy) _v.y = gy;
      cam.position.lerp(_v, rig._fpInit ? Math.min(1, dt * 8) : 1);
      cam.lookAt(_t.x, p.y + hip * 0.95 + l * 0.06, _t.z);
    }
    rig._fpInit = true;
    this.drawPlates();
    rig.target.set(p.x, p.y, p.z); rig.goal.set(p.x, p.y, p.z);
    rig.dist = 30;
  }
}
