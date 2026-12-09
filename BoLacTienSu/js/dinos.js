// Khủng long thời tiền sử sống chung với thú hoang: 50 loài, mô hình GLB có xương và hoạt ảnh (tools/dinobuild).
// - Hoang dã: đàn ăn cỏ gặm cỏ, loài nhỏ bỏ chạy, loài lớn quay lại húc / quật đuôi; thú săn mồi rình người và săn con mồi;
//   thằn lằn bay lượn vòng trên trời rồi đáp xuống đất.
// - Săn: chọn một con → "Săn!" gọi thợ săn và chiến binh vây đánh; thợ săn tự săn loài nhỏ. Hạ được: thịt, da thú, xương.
// - Tổ trứng gần các đàn: cử người lấy trộm trứng (bố mẹ có thể nổi giận), đem về Trại ấp trứng.
// - Nở ra con non, lớn dần, được giao việc: săn cùng thợ săn, canh làng, chở gỗ đá, do thám (thằn lằn bay).
import * as THREE from 'three';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from '../lib/addons/utils/SkeletonUtils.js';
import { DINOS } from './dinodata.js';
import { FOW } from './fow.js';
import { WORLD } from './config.js';
import { WEAPONS, ARMORS } from './data.js';
import { mergeParts, P } from './geo.js';
import { DAY_LENGTH } from './environment.js';

export const GAME_SCALE = 1;   // 1 đơn vị = 1 mét: người cao ~1,75, khủng long đúng cỡ thật
export const DINO_IDS = Object.keys(DINOS);
const DAYLEN = () => DAY_LENGTH;

const FAMILY = {
  theropod: 'Khủng long chân thú', hadrosaur: 'Khủng long mỏ vịt', ornithopod: 'Khủng long chân chim', pachycephalosaur: 'Khủng long đầu dày',
  ceratopsian: 'Khủng long sừng', stegosaur: 'Khủng long phiến sừng', ankylosaur: 'Khủng long giáp', sauropod: 'Khủng long cổ dài', pterosaur: 'Thằn lằn bay', crocodylian: 'Cá sấu tiền sử',
};
const DIET = { 'thịt': 'Ăn thịt', 'cá': 'Ăn cá', 'cỏ': 'Ăn cỏ', 'trứng': 'Ăn trứng, hạt', 'tạp': 'Ăn tạp' };
export const ROLES = {
  hunt: { name: 'Săn cùng', desc: 'Đi theo thợ săn, vồ con mồi gần đó và đem thịt về.' },
  guard: { name: 'Canh làng', desc: 'Đứng gác quanh lửa trại, lao vào thú dữ và khủng long săn mồi dám đến gần.' },
  carry: { name: 'Chở hàng', desc: 'Kéo gỗ, đá từ trại đốn gỗ, mỏ đá về kho — con càng to chở càng nhiều.' },
  scout: { name: 'Do thám', desc: 'Bay ra vùng sương mù, mở rộng bản đồ.' },
  rest: { name: 'Nghỉ', desc: 'Quanh quẩn trong làng.' },
};
// tên clip thay thế khi loài không có đúng clip cần
const CLIP_ALT = {
  idle: ['idle'], walk: ['walk'], run: ['run', 'walk'], attack: ['bite', 'attack', 'roar'], pounce: ['pounce', 'bite', 'attack'], eat: ['eat', 'idle'],
  roar: ['roar', 'idle'], hurt: ['hurt', 'idle'], sleep: ['sleep', 'idle'], dead: ['dead'], fly: ['fly', 'walk'], glide: ['glide', 'fly'],
};

const LOOPS = new Set(['idle', 'walk', 'run', 'eat', 'sleep', 'fly', 'glide']);

// ---------------- Hạt hiệu ứng: máu bắn, bụi tung khi khủng long đánh nhau ----------------
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _sv = new THREE.Vector3(), _pv = new THREE.Vector3(), _col = new THREE.Color();
class Spray {
  constructor(scene, world, N = 500) {
    this.world = world; this.N = N; this.p = [];
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), N);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0;
    for (let i = 0; i < N; i++) this.mesh.setColorAt(i, _col.set(0xffffff));
    scene.add(this.mesh);
    // bụi: đám mây mềm, mờ dần
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
    this.tex = new THREE.CanvasTexture(cv);
    this.dust = []; this.free = [];
    for (let i = 0; i < 90; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false, opacity: 0 }));
      sp.visible = false; scene.add(sp); this.free.push(sp);
    }
  }
  emit(x, y, z, vx, vy, vz, size, color, life, grav = 9.8, grow = 0) {
    if (!grav) {
      const sp = this.free.pop() || this.dust.shift()?.sp;
      if (!sp) return;
      sp.material.color.setHex(color); sp.visible = true;
      this.dust.push({ sp, x, y, z, vx, vy, vz, size: size * 3, life, t: 0, grow });
      return;
    }
    if (this.p.length >= this.N) this.p.shift();
    this.p.push({ x, y, z, vx, vy, vz, size, color, life, t: 0, grav, grow, land: false });
  }
  update(dt) {
    const P = this.p, w = this.world;
    let n = 0;
    for (let i = P.length - 1; i >= 0; i--) {
      const o = P[i]; o.t += dt;
      if (o.t >= o.life) { P.splice(i, 1); continue; }
      if (!o.land) {
        o.vy -= o.grav * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
        const drag = Math.exp(-(o.grav ? 0.6 : 2.5) * dt); o.vx *= drag; o.vz *= drag; if (!o.grav) o.vy *= drag;
        const gy = Math.max(w.h(o.x, o.z), -0.4) + 0.02;
        if (o.y < gy) { o.y = gy; if (o.grav) { o.land = true; o.t = Math.max(o.t, o.life - 6); } else o.vy = Math.abs(o.vy) * 0.2; }
      }
    }
    for (const o of P) {
      if (n >= this.N) break;
      const k = o.t / o.life, sz = o.size * (1 + o.grow * k) * (o.land ? 1.25 : 1) * (o.grav ? 1 : 1 - k * 0.7);
      _sv.set(sz, o.land ? sz * 0.12 : sz, sz);
      _m4.compose(_pv.set(o.x, o.y, o.z), _q, _sv);
      this.mesh.setMatrixAt(n, _m4); this.mesh.setColorAt(n, _col.setHex(o.color)); n++;
    }
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const o = this.dust[i]; o.t += dt;
      if (o.t >= o.life) { o.sp.visible = false; this.free.push(o.sp); this.dust.splice(i, 1); continue; }
      const k = o.t / o.life, dr = Math.exp(-2.2 * dt);
      o.vx *= dr; o.vz *= dr; o.vy *= dr; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      o.sp.position.set(o.x, o.y, o.z); o.sp.scale.setScalar(o.size * (1 + o.grow * k));
      o.sp.material.opacity = 0.5 * (1 - k) * Math.min(1, o.t * 8);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.p.length = 0; this.mesh.count = 0; for (const o of this.dust) { o.sp.visible = false; this.free.push(o.sp); } this.dust.length = 0; }
}

// ---------------- Chỉ số từng loài, suy ra từ kích thước, họ, thức ăn ----------------
const SPEC = {};
for (const id of DINO_IDS) {
  const d = DINOS[id], L = d.length, fam = d.family;
  const fly = d.plan === 'ptero', sauro = fam === 'sauropod', armored = ['ankylosaur', 'stegosaur', 'ceratopsian'].includes(fam);
  const meat = d.diet === 'thịt' || d.diet === 'cá';
  const kind = fly ? 'flyer' : meat && L >= 2 ? 'predator' : 'herb';
  const temper = kind === 'predator' ? 'hunt' : kind === 'flyer' ? 'shy' : L < 5.5 && !armored ? 'shy' : 'defend';
  let walk = 1.5, run = 5;
  if (fam === 'theropod') [walk, run] = L < 4 ? [1.6, 5.4] : L < 8 ? [1.6, 5.5] : [1.6, 5.2];
  if (d.diet === 'tạp') run = 6;
  if (fam === 'ornithopod' || fam === 'pachycephalosaur') [walk, run] = L < 5 ? [1.5, 5.4] : [1.5, 5];
  if (fam === 'ceratopsian') [walk, run] = [1.3, 4.6];
  if (fam === 'stegosaur' || fam === 'ankylosaur') [walk, run] = [1.0, 2.8];
  if (sauro) [walk, run] = [1.7, 2.8];
  if (fly) [walk, run] = [0.9, 11];
  const aquatic = fam === 'crocodylian';
  if (aquatic) [walk, run] = [0.9, 3.4];
  // vũ khí cơ thể: hàm răng thú săn, vuốt raptor, sừng, chuỳ đuôi, đuôi roi cổ dài...
  const dromaeo = ['velociraptor', 'deinonychus', 'raptor', 'troodon'].includes(id);
  const W = fly ? 0.3 : kind === 'predator' ? (dromaeo ? 1.2 : d.diet === 'cá' ? 0.8 : 1) : id === 'therizinosaurus' ? 0.85 : d.diet === 'tạp' || d.diet === 'trứng' ? 0.35
    : fam === 'ceratopsian' ? 0.85 : fam === 'ankylosaur' || fam === 'stegosaur' ? 0.9 : fam === 'pachycephalosaur' ? 0.6 : sauro ? 0.45 : id === 'iguanodon' ? 0.45 : 0.3;
  const hp = Math.max(1, Math.round(Math.min(90, 1.25 * L ** 1.3 * (meat ? 1.1 : 0.9) * (armored ? 1.4 : 1) * (sauro ? 0.85 : 1))));
  SPEC[id] = {
    kind, temper, fly, sauro, L, walk, run, hp, aquatic,
    dmg: Math.round(Math.min(75, kind === 'predator' ? 6 + L * 4.6 : 6 + L * 2.4)),
    // chỉ số đánh nhau giữa các con khủng long: sức cắn/húc theo kích thước và vũ khí cơ thể
    W, atk: +(W * 0.32 * L ** 1.5).toFixed(2), cd: +((0.7 + 0.085 * L) * (kind === 'predator' ? 1 : 1.3)).toFixed(2),
    armor: fam === 'ankylosaur' ? 0.5 : fam === 'stegosaur' ? 0.7 : fam === 'ceratopsian' ? 0.8 : sauro ? 0.85 : 1,
    mass: Math.max(0.005, (sauro ? 0.012 * L ** 2.75 : (d.plan === 'quad' ? 0.008 : fly ? 0.0012 : 0.0045) * L ** 3)),
    pack: kind === 'predator' && L < 4.5,
    // đòn đặc trưng: raptor vồ, thú săn lớn ngoạm lắc, loài có sừng húc, loài có giáp / cổ dài quật đuôi...
    move: fly ? 'peck' : kind === 'predator' ? (dromaeo || L < 4.5 ? 'pounce' : 'shake') : id === 'therizinosaurus' ? 'slash'
      : fam === 'ceratopsian' || fam === 'pachycephalosaur' ? 'charge' : fam === 'ankylosaur' || fam === 'stegosaur' || sauro ? 'whip' : 'kick',
    sense: Math.min(34, 16 + L * 1.3),
    reach: 0.9 + L * (d.plan === 'quad' ? 0.36 : 0.3),
    meat: Math.round(Math.min(160, 4 + L * L * 0.35)), hide: Math.round(1 + L * 0.5), bone: Math.round(1 + L * 0.7),
    // ăn cỏ đi thành đàn; thú săn / cá sấu đi lẻ hoặc bầy 3–4 con (xem herd())
    herd: kind === 'herb' ? [4, 5] : kind === 'flyer' ? [1, 3] : [1, 1],
    weight: kind === 'herb' ? (sauro ? 1.4 : L < 5.5 ? 2.6 : 2) : kind === 'flyer' ? 1.2 : L < 4 ? 1.1 : L >= 9 ? 0.8 : 0.7,
    minD: aquatic ? 60 : kind === 'herb' ? (sauro ? 110 : L < 5.5 ? 70 : 95) : kind === 'flyer' ? 60 : L < 4 ? 150 : 180,
    roles: kind === 'predator' ? ['hunt', 'guard'] : fly ? ['scout', 'hunt'] : meat ? ['hunt'] : sauro || L < 5.5 ? ['carry'] : ['carry', 'guard'],
    incubate: 0.6 + L / 12, grow: 1 + L / 6,
    // tốc độ tự nhiên của bước chân trong clip (theo chiều cao hông thật)
    natWalk: (d.plan === 'quad' ? 1.25 : 1.6) * d.hip * d.scale, natRun: (d.plan === 'quad' ? 3.8 : 6.3) * d.hip * d.scale,
  };
}
export const DINO_SPEC = SPEC;
// cấp độ: khủng long càng xa làng càng già dặn (cấp cao, to hơn, khoẻ hơn); người chơi hoá thân lên cấp bằng cách săn
export const MAX_LV = 100;
// con người chơi nở ra bé xíu rồi lớn dần: trưởng thành ở cấp ADULT_LV, sau đó vẫn to thêm chút ít tới cấp 100
export const ADULT_LV = 40;
export const growthOf = (lv) => 0.3 + 0.7 * Math.min(1, Math.max(0, (lv - 1) / (ADULT_LV - 1)));
export const kOf = (e) => (e.tame ? 0.3 + 0.7 * Math.min(1, e.age) : 1) * (e.sz || 1);
// lv có thể lẻ (cấp + phần kinh nghiệm đã tích) để con vật lớn lên từ từ chứ không nhảy bậc
export function setLevel(e, lv) {
  const S = SPEC[e.sp], f = e.maxHp ? e.hp / e.maxHp : 1;
  const L = Math.max(1, Math.min(MAX_LV, lv || 1));
  e.lv = Math.floor(L);
  const g = e.grows ? growthOf(L) : 1;
  e.growth = g;
  e.sz = g * (e.juv || 1) * (1 + 0.003 * (L - 1));
  // con non bé nhưng lì đòn và cắn đau hơn so với cỡ người (để còn săn được mồi vừa sức)
  e.dmgK = 1 / Math.sqrt(g * (e.juv || 1));
  e.maxHp = Math.round(S.hp * (1 + 0.06 * (L - 1)) * (e.hero || 1) * (0.45 + 0.55 * g) * (e.juv ? 0.6 : 1) * 10) / 10;
  e.hp = Math.max(0, Math.min(e.maxHp, e.maxHp * f));
  e.r = Math.max(0.8 * Math.min(1, e.sz), S.L * 0.22 * GAME_SCALE * e.sz);
}
// cấp khủng long hoang dã theo khoảng cách tới trung tâm: giữa đảo cấp 1, ra tới bờ biển cấp ~100
export function wildLevel(x, z) {
  const d = Math.hypot(x, z), h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return Math.max(1, Math.min(MAX_LV, Math.floor(Math.max(0, d - 80) / 6.2) + Math.floor((h - Math.floor(h)) * 4)));
}
// chiêu đặc biệt của khủng long hoang dã khi săn người chơi: lao vồ (áp sát) và đòn nặng (có báo trước để né)
const BOT_SK = {
  pounce: { lunge: 'Vồ', heavy: 'Cắn xé' }, shake: { lunge: 'Lao vồ', heavy: 'Ngoạm xé' }, charge: { lunge: 'Xung phong', heavy: 'Hất sừng' },
  whip: { heavy: 'Quật đuôi chí mạng' }, kick: { lunge: 'Húc đẩy', heavy: 'Đá mạnh' }, slash: { lunge: 'Lao tới', heavy: 'Cào chéo' }, peck: { lunge: 'Mổ lao', heavy: 'Mổ mạnh' },
};
const DANGER = (e) => !e.tame && !e.dead && SPEC[e.sp].kind === 'predator';

// ---------------- Tải mô hình (lười: chỉ tải loài nào xuất hiện gần camera) ----------------
const MODELS = {};
const loader = new GLTFLoader();
function model(id) {
  let M = MODELS[id];
  if (M) return M.ready ? M : null;
  M = MODELS[id] = { ready: false };
  const url = globalThis.DINO_URLS?.[id] || `./khunglong/models/${id}.glb`;
  loader.loadAsync(url).then((gltf) => {
    const clips = {};
    for (const c of gltf.animations) clips[c.name] = c;
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = false;
      const m = o.material;
      if (m && m.name === 'Membrane') { m.side = THREE.DoubleSide; }
    });
    Object.assign(M, { ready: true, scene: gltf.scene, clips });
  }).catch((e) => { M.failed = true; console.warn('Không tải được khủng long', id, e); });
  return null;
}

class DinoRig {
  constructor(id) {
    const M = MODELS[id], d = DINOS[id];
    this.object = skeletonClone(M.scene);
    const R = Math.max(d.length, d.span || 0) / d.scale * 0.75;
    this.object.traverse((o) => { if (o.isSkinnedMesh) o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, d.hip, 0), R); });
    this.clips = M.clips;
    this.mixer = new THREE.AnimationMixer(this.object);
    this.actions = {}; this.cur = null; this.name = '';
  }
  clip(want) { for (const n of CLIP_ALT[want] || [want]) if (this.clips[n]) return n; return 'idle'; }
  play(want, fade = 0.3, speed = 1) {
    const n = this.clip(want);
    if (n !== this.name) {
      let a = this.actions[n];
      if (!a) {
        a = this.actions[n] = this.mixer.clipAction(this.clips[n]);
        if (n === 'dead') { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
      }
      a.reset().setEffectiveWeight(1).fadeIn(this.cur ? fade : 0).play();
      if (LOOPS.has(n)) a.time = Math.random() * a.getClip().duration; else a.time = 0;
      if (this.cur) this.cur.fadeOut(fade);
      this.cur = a; this.name = n;
    }
    this.cur.timeScale = speed;
  }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.object); }
}

// ---------------- Tổ trứng ----------------
const nestMat = new THREE.MeshLambertMaterial({ vertexColors: true });
function nestMesh(L, eggs) {
  // trứng phóng to hơn thật cho dễ thấy trong game
  const p = [], r = 0.8 + Math.min(1.8, L * 0.1), er = 0.2 + Math.min(0.3, L * 0.025);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    p.push(P.cyl(0.035, 0.05, r * 0.9, 4, i % 3 ? '#8a6a3e' : '#6e5230', [Math.cos(a) * r * 0.82, 0.12, Math.sin(a) * r * 0.82], 0.2, [Math.PI / 2, -a + 0.6, 0.3]));
  }
  p.push(P.cyl(r * 0.95, r * 0.7, 0.16, 12, '#7a6440', [0, 0.04, 0], 0.15));
  for (let i = 0; i < eggs; i++) {
    const a = (i / Math.max(1, eggs)) * Math.PI * 2 + 0.3, rr = eggs > 1 ? r * 0.38 : 0;
    p.push(P.sphere(er, 9, i % 2 ? '#e8dcc0' : '#d8ccb0', [Math.cos(a) * rr, 0.13 + er, Math.sin(a) * rr], 0.03, [1, 1.35, 1], [0.5, a, 0.2]));
  }
  const m = new THREE.Mesh(mergeParts(p, { ao: 1 }), nestMat);
  m.castShadow = true; m.receiveShadow = true;
  if (eggs > 0) { const s = new THREE.Sprite(eggIcon()); s.scale.set(1.3, 1.6, 1); s.position.y = r + 2.6; s.name = 'icon'; m.add(s); }
  return m;
}
// biểu tượng quả trứng lơ lửng trên tổ còn trứng
let EGG_ICON = null;
function eggIcon() {
  if (EGG_ICON) return EGG_ICON;
  const c = document.createElement('canvas'); c.width = 64; c.height = 80;
  const x = c.getContext('2d');
  x.beginPath(); x.ellipse(32, 44, 22, 30, 0, 0, 7);
  x.fillStyle = '#fff4d2'; x.fill(); x.lineWidth = 5; x.strokeStyle = '#7a4a1a'; x.stroke();
  x.fillStyle = '#c9a46a'; for (const [a, b, r] of [[24, 34, 4], [40, 50, 5], [30, 60, 3], [42, 30, 3]]) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (EGG_ICON = new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
}

// chiều cao mặt lưng (chỗ đặt yên): trên hông một đoạn, con 4 chân lưng gù cao hơn
function backH(sp) { const d = DINOS[sp]; return d.hip * d.scale * GAME_SCALE * (d.plan === 'quad' ? 1.3 : 1.14) + 0.05; }
// yên da + tua đỏ của khủng long chiến (bộ lạc nuôi)
function saddleMesh(sp) {
  const d = DINOS[sp], L = d.length, k = Math.max(0.5, L * 0.09), y = backH(sp) - k * 0.06;
  const p = [
    P.box(k * 1.0, k * 0.08, k * 1.5, '#8a2a1e', [0, 0, 0], 0.1),
    P.box(k * 0.06, k * 0.55, k * 1.3, '#b83a26', [k * 0.52, -k * 0.27, 0], 0.1),
    P.box(k * 0.06, k * 0.55, k * 1.3, '#b83a26', [-k * 0.52, -k * 0.27, 0], 0.1),
    P.cyl(k * 0.05, k * 0.05, k * 0.7, 5, '#e8dcc0', [0, k * 0.3, k * 0.55], 0.1, [0.5, 0, 0]),
    P.cyl(k * 0.05, k * 0.05, k * 0.7, 5, '#e8dcc0', [0, k * 0.3, -k * 0.55], 0.1, [-0.5, 0, 0]),
  ];
  const m = new THREE.Mesh(mergeParts(p, { ao: 1 }), nestMat);
  m.position.y = y + k * 0.04; m.castShadow = true;
  return m;
}

// giọng theo loài
function voiceOf(sp) {
  const d = DINOS[sp], L = d.length, fam = d.family, meat = d.diet === 'thịt' || d.diet === 'cá';
  if (d.plan === 'ptero') return { call: 'squawk', angry: 'squawk' };
  if (fam === 'sauropod' || fam === 'crocodylian') return { call: 'bellow', angry: fam === 'crocodylian' ? 'roar' : 'bellow' };
  if (meat) return L >= 6 ? { call: 'roar', angry: 'roar' } : { call: 'screech', angry: 'screech' };
  if (fam === 'ornithopod' && L >= 5) return { call: 'honk', angry: 'honk' };
  if (L >= 5) return { call: 'grunt', angry: 'bellow' };
  return { call: 'grunt', angry: 'alarm' };
}

let UID = 1;
const ang = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export class Dinos {
  constructor(game) {
    this.game = game;
    this.list = [];       // khủng long (hoang dã + đã thuần)
    this.nests = [];
    this.eggs = [];       // trứng trong làng: { sp, t (0..1 tiến độ ấp), hatchery }
    this.seen = {};       // bách khoa: loài đã gặp / số con đã hạ / đã thuần
    this.spawnT = 2; this.raidDay = -1; this.dayT = 0;
    this.v3 = new THREE.Vector3();
  }
  get world() { return this.game.world; }
  get spray() { return (this._spray ||= new Spray(this.game.scene, this.game.world)); }
  get total() { return Object.values(SPEC).reduce((s, x) => s + x.weight, 0); }

  // ---------------- Sinh ra / xoá ----------------
  spawn(sp, x, z, o = {}) {
    const S = SPEC[sp];
    const root = new THREE.Group();
    root.visible = false;
    this.game.scene.add(root);
    const e = {
      isDino: true, uid: o.uid || UID++, sp, x, z, heading: o.heading ?? Math.random() * 6.28, alive: true, dead: false,
      hp: o.hp ?? S.hp, maxHp: S.hp, tame: !!o.tame, role: o.role || (o.tame ? 'rest' : null), age: o.age ?? 1, petName: o.petName || null,
      home: o.home || { x, z }, target: null, wait: Math.random() * 4, cool: 0, alt: 0, air: S.fly && !o.tame ? Math.random() < 0.6 : false,
      root, rig: null, pos: new THREE.Vector3(x, 0, z), char: { root }, r: Math.max(0.8, S.L * 0.22 * GAME_SCALE), name: DINOS[sp].name, raider: !!o.raider, size: S.L, foe: o.foe || null, mode: o.mode || null, fed: o.fed ?? 1, workT: Math.random() * 20,
    };
    UID = Math.max(UID, e.uid + 1);
    if (o.juv) e.juv = o.juv;
    e.sex = o.sex || (Math.random() < 0.5 ? 'm' : 'f');
    e.thirst = Math.random() * 0.8;   // 0..1: tới 1 là khát, phải đi ra sông hồ uống
    e.breedCD = (this.game.simT || 0) + DAYLEN() * (0.3 + Math.random() * 1.5);   // mùa sinh sản lệch nhau, không đẻ cùng lúc
    if (!e.tame && !o.foe && !o.raider) { setLevel(e, o.lv ?? wildLevel(e.home.x, e.home.z)); if (o.hp != null) e.hp = Math.min(e.maxHp, o.hp); }
    if (e.air) { e.alt = 14 + Math.random() * 16; e.orbA = Math.random() * 6.28; e.orbR = 18 + Math.random() * 30; e.airT = 30 + Math.random() * 60; }
    this.list.push(e);
    return e;
  }
  label(e) { return e.tame ? `${e.petName || DINOS[e.sp].name}` : e.foe ? `${DINOS[e.sp].name} của ${e.foe.name}` : DINOS[e.sp].name; }
  remove(e) {
    e.alive = false;
    if (e.rig) { e.rig.dispose(); e.root.remove(e.rig.object); e.rig = null; }
    this.game.scene.remove(e.root);
    const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1);
    if (this.game.selected === e) this.game.select(null);
  }
  kill(e, by) {
    if (e.dead) return;
    if (e.rider) this.dismount(e, true);
    this.call(e, 'die');
    this.deathFx(e); e.fx = null; e.kb = null;
    if (e.foe && e.mode === 'guard') e.foe.dinoCount = Math.max(0, (e.foe.dinoCount ?? 1) - 1);
    e.dead = true; e.alive = false; e.deadT = 0; e.target = null; e.air = false;
    if (e.alt > 0.5) e.fall = true;
    if (by === 'village') {
      const S = SPEC[e.sp], g = this.game, pos = { x: e.x, z: e.z };
      const meat = g.addRes('meat', S.meat, pos), hide = g.addRes('hide', S.hide), bone = g.addRes('bone', S.bone);
      if (S.kind === 'predator' && S.L >= 9) g.addRes('gem', 1, null, true);
      this.seenOf(e.sp).kills++;
      g.stats.bigKills = (g.stats.bigKills || 0) + (S.L >= 6 ? 1 : 0);
      g.ui.toast(`Hạ được ${DINOS[e.sp].name}! +${meat} thịt, +${hide} da thú, +${bone} xương`, 'good');
      g.audio?.event('good');
    }
  }
  // phát tiếng (con non giọng cao hơn)
  call(e, type, force) {
    const a = this.game.audio;
    if (!a || !e) return;
    const V = voiceOf(e.sp), L = SPEC[e.sp].L * kOf(e);
    if (!isFinite(L) || !isFinite(e.x) || !isFinite(e.z)) return;
    a.dino(type === 'call' ? V.call : type === 'angry' ? V.angry : type, e.x, e.z, L, force);
  }
  hurtSound(e) { const t = this.game.simT; if (!e.hurtS || t - e.hurtS > 1.6) { e.hurtS = t; this.call(e, 'hurt'); } }
  // chiều dài thực (con nuôi chưa lớn thì nhỏ hơn)
  effL(e) { return SPEC[e.sp].L * kOf(e); }
  // sát thương một đòn của a lên t: con to cắn con bé đau hơn hẳn, con bé cắn con to chỉ xước da (nhưng cả bầy cùng cắn thì vẫn hạ được)
  biteDmg(a, t, bonus = 0) {
    const SA = SPEC[a.sp], ST = SPEC[t.sp], la = this.effL(a), lt = this.effL(t);
    const base = SA.W * 0.32 * la ** 1.5 + bonus;
    const ratio = Math.max(0.2, Math.min(1.8, (la / lt) ** 0.7));
    return Math.max(0.15, base * ratio * ST.armor * (a.dmgMul || 1) * (a.dmgK || 1) * (1 + 0.035 * ((a.lv || 1) - 1)) * (t.guardT > 0 ? 0.3 : 1));
  }
  // một đòn cắn / húc / quật đuôi giữa hai con khủng long. Trả về true nếu hạ gục được.
  strike(a, t, by, bonus = 0) {
    const SA = SPEC[a.sp];
    a.cool = SA.cd * (0.9 + Math.random() * 0.2);
    this.moveFx(a, t);
    if (!t.alive || t.dead) return false;
    const dmg = this.biteDmg(a, t, bonus) * (a.spar ? 0.5 : 1);
    t.hp -= dmg;
    this.hitFx(a, t, dmg);
    if (a.avatar || t.avatar) this.game.avatar?.onStrike(a, t, dmg);
    if (t.hp <= 0) { t.hp = 0; this.kill(t, by); t.carcass = !t.tame; if (a.avatar) this.game.avatar?.gainXp(t); return true; }
    this.hurtSound(t);
    if (a.spar) return false;
    if (!t.angryAt || !t.angryAt.alive || Math.random() < 0.3) t.angryAt = a;
    if (!t.tame) this.rally(t, a);
    return false;
  }
  // động tác ra đòn của kẻ tấn công (hoạt ảnh + chuyển động thêm bằng code)
  moveFx(a, t) {
    const SA = SPEC[a.sp], mv = SA.move;
    const dur = { pounce: 0.75, shake: 0.9, charge: 0.85, whip: 1.0, slash: 0.7, kick: 0.6, peck: 0.5 }[mv];
    a.fx = { type: mv, t: 0, dur, side: Math.random() < 0.5 ? -1 : 1 };
    a.atkAnim = mv === 'pounce' ? 'pounce' : 'attack';
    a.anim = a.atkAnim; a.restart = true; a.attackT = Math.min(dur * 0.85, Math.max(0.45, SA.cd * 0.75));
    if (Math.random() < 0.35) this.call(a, 'angry');
    // thú săn lớn ngoạm con nhỏ: nhấc bổng lên lắc
    if (mv === 'shake' && t.isDino && this.effL(t) < this.effL(a) * 0.5) t.fx = { type: 'shaken', t: 0, dur: 0.9, side: 1 };
  }
  // máu bắn, bụi tung, bị hất lùi, giật mình
  hitFx(a, t, dmg) {
    const ST = SPEC[t.sp], SA = SPEC[a.sp], lt = this.effL(t), la = this.effL(a), d = DINOS[t.sp];
    const dx = t.x - a.x, dz = t.z - a.z, dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl;
    const heavy = dmg / t.maxHp;
    // bị hất lùi: đòn càng nặng, kẻ đánh càng to so với mình thì văng càng xa
    const push = Math.min(7, (1.2 + heavy * 14) * Math.max(0.15, Math.min(2.5, la / lt)) * (SA.move === 'charge' || SA.move === 'whip' ? 1.6 : 1));
    const sx = SA.move === 'whip' ? -uz * (a.fx?.side || 1) * 0.6 : 0, sz = SA.move === 'whip' ? ux * (a.fx?.side || 1) * 0.6 : 0;
    t.kb = { x: (ux + sx) * push, z: (uz + sz) * push };
    t.flinch = 0.45; t.hurtT = 0.35;
    if (!t.root.visible && !a.root.visible) return;
    const k = kOf(t), hip = d.hip * d.scale * k;
    const gy = Math.max(this.world.h(t.x, t.z), -0.4);
    const cx = t.x - ux * t.r * 0.5, cz = t.z - uz * t.r * 0.5, cy = gy + hip * (SA.move === 'whip' || SA.move === 'charge' ? 0.7 : 1.05);
    const n = Math.round(Math.min(38, 6 + heavy * 70)), sz0 = 0.035 + Math.min(0.12, Math.sqrt(la) * 0.025), sp = 2 + Math.min(5, Math.sqrt(la));
    for (let i = 0; i < n; i++) {
      const r = () => (Math.random() - 0.5) * 2;
      this.spray.emit(cx + r() * 0.2, cy + r() * 0.2, cz + r() * 0.2, (ux + r() * 0.7) * sp * Math.random(), 1 + Math.random() * sp * 0.8, (uz + r() * 0.7) * sp * Math.random(),
        sz0 * (0.5 + Math.random()), Math.random() < 0.6 ? 0x8a0b0b : 0x5a0606, 8 + Math.random() * 4);
    }
    // đòn nặng / húc / quật đuôi: bụi tung ở chân
    if (heavy > 0.12 || SA.move === 'charge' || SA.move === 'whip' || lt >= 9) {
      const m = Math.round(6 + Math.min(14, lt + la * 0.5));
      for (let i = 0; i < m; i++) {
        const an = Math.random() * 6.28, rr = t.r * (0.4 + Math.random() * 0.6);
        this.spray.emit(t.x + Math.cos(an) * rr, gy + 0.1, t.z + Math.sin(an) * rr, Math.cos(an) * 1.5, 0.6 + Math.random() * 1.2, Math.sin(an) * 1.5,
          0.15 + Math.min(0.5, lt * 0.04), Math.random() < 0.5 ? 0xa08a68 : 0x8c7656, 1.4 + Math.random(), 0, 2.5);
      }
    }
  }
  // con vật ngã gục: tung bụi
  deathFx(e) {
    if (!e.root.visible) return;
    const L = this.effL(e), gy = Math.max(this.world.h(e.x, e.z), -0.4);
    for (let i = 0; i < 10 + Math.min(20, L * 2); i++) {
      const an = Math.random() * 6.28, rr = e.r * (0.5 + Math.random() * 1.5);
      this.spray.emit(e.x + Math.cos(an) * rr, gy + 0.1, e.z + Math.sin(an) * rr, Math.cos(an) * 2, 0.4 + Math.random(), Math.sin(an) * 2, 0.2 + Math.min(0.7, L * 0.05), 0x9a8462, 1.8 + Math.random(), 0, 3);
    }
  }
  // đồng loại được người chơi (đang hoá thân) gọi tới: đánh kẻ thù của người chơi, không thì đi theo
  allyAI(e, dt) {
    const S = SPEC[e.sp], a = e.ally;
    e.allyT -= dt;
    if (!a || !a.alive || a.dead || !a.avatar) { e.allyT = 0; return null; }
    if (e.attackT > 0) { e.attackT -= dt; e.anim = e.atkAnim || 'attack'; return 0; }
    if (!e.angryAt && a.lastFoe && a.lastFoe.alive && !a.lastFoe.dead && Math.hypot(a.lastFoe.x - e.x, a.lastFoe.z - e.z) < 40) e.angryAt = a.lastFoe;
    if (e.angryAt && e.angryAt.isDino && S.temper !== 'shy') { e.standT = 0; const sp = this.duel(e, dt); if (sp !== null) return sp; }
    const d = Math.hypot(a.x - e.x, a.z - e.z);
    if (d < 7) { e.target = null; e.anim = 'idle'; return 0; }
    const off = (e.uid % 5) - 2;
    e.target = { x: a.x + Math.sin(a.heading + 2.4 + off * 0.3) * 5, z: a.z + Math.cos(a.heading + 2.4 + off * 0.3) * 5 };
    e.anim = d > 14 ? 'run' : 'walk';
    return d > 14 ? S.run : S.walk * 1.5;
  }
  // gặp nhau giữa rừng: thú săn tranh lãnh thổ, thú ăn cỏ cùng loài đấu đầu giành con đầu đàn
  encounter(e) {
    const S = SPEC[e.sp], g = this.game;
    if (S.fly || e.avatar || e.allyT > 0 || e.rest > 0 || e.flee > 0 || e.angryAt || e.prey) return;
    const le = this.effL(e), R = 10 + le;
    for (const p of this.list) {
      if (p === e || !p.alive || p.dead || p.tame || p.foe || p.raider || SPEC[p.sp].fly || p.angryAt || p.flee > 0) continue;
      if (p === e.mate || p.mother === e || e.mother === p || (p.sp === e.sp && (p.juv || e.juv))) continue;   // không đánh bạn đời, con mình
      if (Math.abs(p.x - e.x) > R || Math.abs(p.z - e.z) > R) continue;
      const P2 = SPEC[p.sp], lp = this.effL(p), r = lp / le;
      if (S.kind === 'predator' && P2.kind === 'predator') {
        if (p.sp === e.sp && (S.pack || e.packed)) continue;
        if (r > 2.2) { const a0 = Math.atan2(e.x - p.x, e.z - p.z); e.target = { x: e.x + Math.sin(a0) * 30, z: e.z + Math.cos(a0) * 30 }; e.flee = 5; return; }
        if (r < 0.45 || Math.random() > (p.sp === e.sp ? 0.15 : 0.3)) continue;
        this.startDuel(e, p, false);
        if (e.camD < 120 && (!this.fightToastT || g.simT - this.fightToastT > 90)) { this.fightToastT = g.simT; g.ui.toast(`${DINOS[e.sp].name} và ${DINOS[p.sp].name} đang tranh giành lãnh thổ!`, 'info'); }
        return;
      }
      if (S.kind === 'herb' && p.sp === e.sp && S.temper === 'defend' && !g.env.isNight && Math.hypot(p.x - e.x, p.z - e.z) < 4 + le * 0.6 && Math.random() < 0.04 && e.hp > e.maxHp * 0.8 && p.hp > p.maxHp * 0.8) {
        this.startDuel(e, p, true);
        return;
      }
    }
  }
  startDuel(e, p, spar) {
    for (const [x, y] of [[e, p], [p, e]]) { x.angryAt = y; x.standT = 1 + Math.random() * 1.2; x.spar = spar; x.prey = null; x.rest = 0; }
    this.call(e, 'angry'); setTimeout(() => p.alive && this.call(p, 'angry'), 500);
  }
  // bị tấn công: con nhút nhát bỏ chạy, con dữ / to cắn trả, cả bầy cả đàn xông vào cứu
  rally(t, a) {
    const ST = SPEC[t.sp];
    const big = this.effL(t) > this.effL(a) * 2;   // kẻ đánh bé tí thì đánh trả chứ không chạy
    // kẻ đánh to hơn hẳn: bỏ chạy thoát thân (loài có giáp, sừng thì vẫn quay lại đánh)
    if (!t.foe && !t.tame && !t.avatar && ST.temper !== 'defend' && this.effL(a) > this.effL(t) * 1.6 && !(t.love?.stage === 'nest')) {
      const a0 = Math.atan2(t.x - a.x, t.z - a.z); t.target = { x: t.x + Math.sin(a0) * 30, z: t.z + Math.cos(a0) * 30 }; t.flee = 5; t.angryAt = null; t.prey = null; t.drinkAt = null; t.drinking = false;
      for (const p of this.list) if (p !== t && p.alive && !p.tame && !p.avatar && p.sp === t.sp && Math.abs(p.x - t.x) < 25 && Math.abs(p.z - t.z) < 25 && this.effL(a) > this.effL(p) * 1.6) { const b0 = Math.atan2(p.x - a.x, p.z - a.z); p.target = { x: p.x + Math.sin(b0) * 28, z: p.z + Math.cos(b0) * 28 }; p.flee = 5; p.angryAt = null; p.prey = null; }
      return;
    }
    if (big && !t.foe && !t.tame) { t.angryAt = a; t.flee = 0; t.spar = false; t.standT = 0.3; if (a.avatar) t.avChase = { t: 0, x: t.x, z: t.z }; }
    else if (ST.temper === 'shy' && !t.foe) { const ang0 = Math.atan2(t.x - a.x, t.z - a.z); t.target = { x: t.x + Math.sin(ang0) * 24, z: t.z + Math.cos(ang0) * 24 }; t.flee = 4; t.angryAt = null; }
    for (const p of this.list) {
      if (p === t || !p.alive || p.tame || p.sp !== t.sp || p.angryAt || Math.abs(p.x - t.x) > 30 || Math.abs(p.z - t.z) > 30) continue;
      if (SPEC[p.sp].temper === 'shy' && !(this.effL(p) > this.effL(a) * 2)) { if (!p.flee) { const ang0 = Math.atan2(p.x - a.x, p.z - a.z); p.target = { x: p.x + Math.sin(ang0) * 24, z: p.z + Math.cos(ang0) * 24 }; p.flee = 4; } }
      else p.angryAt = a;
    }
  }
  // khủng long hoang dã đánh nhau: tiến tới cắn đến khi một bên gục hoặc quá yếu thì bỏ chạy
  duel(e, dt) {
    const S = SPEC[e.sp], t = e.angryAt;
    const end = () => { e.angryAt = null; e.spar = false; e.standT = 0; e.stalkAv = false; e.stalking = false; return null; };
    if (!t || !t.alive || t.dead || (t.isDino ? Math.hypot(t.x - e.x, t.z - e.z) > (t.avatar ? 60 : 35) : true)) { e.bsk = null; return end(); }
    // săn người chơi: đuổi quá lâu / quá xa nhà thì bỏ cuộc
    if (t.avatar && e.avChase) {
      e.avChase.t += dt;
      if (e.avChase.t > 45 || Math.hypot(e.x - e.avChase.x, e.z - e.avChase.z) > 120 || !this.canReach(e, t) || (t.perch && t.alt > 3)) {
        e.avIgnore = 25; e.bsk = null; e.avChase = null; e.target = { x: e.home.x, z: e.home.z };
        if (e.root.visible) this.game.floatText({ x: e.x, z: e.z }, 'Bỏ cuộc', '#ccc');
        return end();
      }
    }
    if (e.stalkAv) {
      const dc0 = Math.hypot(t.x - e.x, t.z - e.z);
      if (!t.avatar || dc0 < 11 + S.reach * kOf(e) || e.hp < (e.stalkHp ?? e.hp) - 0.01 || (e.avChase && e.avChase.t > 35)) this.reveal(e, t);
      else { e.standT = 0; e.bsk = null; e.target = { x: t.x, z: t.z }; e.anim = 'walk'; e.stalking = true; return S.walk * 1.1; }
    }
    const le = this.effL(e), lt = this.effL(t), nw = this.game.simT;
    // đối thủ đã bỏ chạy: gầm thắng trận (thú săn đói thì đuổi theo ăn thịt con bé hơn)
    if (t.flee > 0 && t.angryAt !== e) {
      if (S.kind === 'predator' && !e.spar && lt < le * 0.8 && (e.hunger || 0) > 30) { e.prey = t; return end(); }
      e.roarT = 1.8; this.call(e, 'angry'); return end();
    }
    // mỗi con một độ lì: có con đánh tới chết, có con bị thương là bỏ đi
    e.grit ??= 0.1 + Math.random() * 0.4;
    const quit = e.spar ? Math.max(0.55, e.grit + 0.2) : e.grit;
    if (e.hp < e.maxHp * quit && (e.spar || lt > le * 0.6)) {
      const a0 = Math.atan2(e.x - t.x, e.z - t.z); e.target = { x: e.x + Math.sin(a0) * 40, z: e.z + Math.cos(a0) * 40 }; e.flee = 6; e.wounded = true;
      if (S.kind === 'predator') e.rest = 0;
      this.call(e, 'hurt'); e.anim = 'run'; end(); return S.run * 0.85;
    }
    const dc = Math.hypot(t.x - e.x, t.z - e.z), d = dc - t.r * 0.8, reach = S.reach * kOf(e) + 1;
    const face = () => { e.heading += ang(Math.atan2(t.x - e.x, t.z - e.z) - e.heading) * Math.min(1, dt * 4); };
    // gầm doạ nhau trước khi lao vào
    if (e.standT > 0) {
      e.standT -= dt; e.target = null; face();
      if (d > reach + 8) { e.target = { x: t.x, z: t.z }; e.anim = 'walk'; return S.walk; }
      e.anim = 'roar'; return 0;
    }
    if (t.avatar && !e.tame) { const sp = this.botSkill(e, t, dt, d, reach); if (sp !== undefined) return sp; }
    if (d < reach) {
      e.target = null; face();
      if (e.cool <= 0) {
        if (this.strike(e, t)) { end(); if (S.kind === 'predator') { e.rest = 50; e.hunger = 0; } else { e.roarT = 1.5; } }
        return 0;
      }
    }
    // giữa hai đòn: lùi lại, vờn vòng quanh đối thủ tìm sơ hở
    if (e.cool > 0 && d < reach + 3.5 && !e.tame) {
      const w = this.world, nav = this.game.nav;
      const just = e.cool > S.cd * 0.55, side = e.side || 1;
      const a0 = Math.atan2(e.x - t.x, e.z - t.z);
      const na = a0 + side * dt * (1.6 / Math.max(1, Math.sqrt(le)));
      const rr = just ? dc + dt * S.walk * 1.4 : Math.max(dc - dt * S.walk * 0.5, t.r * 0.8 + reach * 0.85);
      const nx = t.x + Math.sin(na) * rr, nz = t.z + Math.cos(na) * rr;
      if (nav.walkable(nx, nz) && w.h(nx, nz) > 0.15) { e.x = nx; e.z = nz; } else e.side = -side;
      if (!e.circT || nw - e.circT > 4) { e.circT = nw; if (Math.random() < 0.35) e.side = -side; }
      e.target = null; face();
      e.anim = 'walk'; return 0;
    }
    e.target = { x: t.x, z: t.z };
    // cả bầy vây người chơi từ nhiều phía
    if (t.avatar && d > reach + 1 && d < 16) {
      const off = ((e.uid % 5) - 2) * 0.75, a0 = Math.atan2(e.x - t.x, e.z - t.z) + off, rr = t.r * 0.8 + reach * 0.85;
      e.target = { x: t.x + Math.sin(a0) * rr, z: t.z + Math.cos(a0) * rr };
    }
    e.anim = 'run';
    if (t.avatar && e.avChase) return S.run * (1 + 0.006 * ((e.lv || 1) - 1)) * (e.avChase.t > 18 ? 0.85 : 1) * (e.sprintT > 0 ? 1.35 : 1);
    return S.run;
  }
  // khủng long hoang dã nhìn thấy người chơi đang hoá thân: đủ mạnh (tính cả bầy) thì săn, yếu hơn nhiều thì bỏ chạy
  // con bay ở độ cao này thì con e còn đớp tới được không
  canReach(e, t) { return !t.air || (t.alt || 0) < 2 + this.effL(e) * 0.22; }
  senseAvatar(e, dt, av) {
    if (e.avIgnore > 0) { e.avIgnore -= dt; return; }
    // cá sấu rình ở mép nước: ai cúi xuống uống nước gần đó là bị đớp
    if (SPEC[e.sp].aquatic && av.drinking && !(av.stealthT > 0) && Math.hypot(av.x - e.x, av.z - e.z) < 24 && !e.angryAt && this.effL(e) > this.effL(av) * 0.5) { this.aggroAv(e, av, []); return; }
    e.avScan = (e.avScan ?? Math.random() * 0.5) - dt;
    if (e.avScan > 0) return;
    e.avScan = 0.5;
    if (e.angryAt === av || e.flee > 0 || e.stunT > 0 || e.dead) return;
    if (e.angryAt && e.angryAt.alive && !e.angryAt.dead) return;
    const S = SPEC[e.sp], g = this.game, AS = SPEC[av.sp];
    if (S.fly || S.aquatic || !this.canReach(e, av) || av.graceT > 0) return;
    const d = Math.hypot(av.x - e.x, av.z - e.z), le = this.effL(e);
    let R = S.kind === 'predator' ? S.sense * 1.4 + le : 10 + le * 1.5;
    if (av.stealthT > 0 || av.sub) R *= 0.3;
    if (av.cover > 0) R *= 1 - 0.65 * av.cover * (av.stealthT > 0 ? 1 : 0.5);   // nấp trong cỏ cao, sau bụi, tảng đá
    if (S.kind === 'predator' && g.env.isNight) R *= 1.25;
    if (d > R) return;
    const pw = (x) => this.effL(x) ** 1.5 * (1 + 0.06 * ((x.lv || 1) - 1)) * (0.4 + 0.6 * x.hp / x.maxHp);
    const mates = [];
    for (const p of this.list) if (p !== e && p.alive && !p.dead && p.sp === e.sp && !p.tame && !p.foe && !p.avatar && !(p.allyT > 0) && Math.abs(p.x - e.x) < 30 && Math.abs(p.z - e.z) < 30) mates.push(p);
    const r = pw(e) * (1 + (S.pack || e.packed ? 0.8 : 0.35) * Math.min(4, mates.length)) / pw(av);
    if (S.kind === 'predator') {
      const hungry = (e.hunger || 0) > 40;
      if (r > (hungry ? 0.55 : 0.9) && !(e.rest > 0 && !hungry && d > 12)) return this.aggroAv(e, av, mates);
      if (r < (hungry ? 0.4 : 0.6) && d < R * 0.75) { const a = Math.atan2(e.x - av.x, e.z - av.z); e.target = { x: e.x + Math.sin(a) * 30, z: e.z + Math.cos(a) * 30 }; e.flee = 4; e.prey = null; }
    } else if ((S.temper !== 'shy' || r > 3) && AS.kind === 'predator' && d < 6 + le * 0.8 && r > 0.7) this.aggroAv(e, av, mates);   // con to bị con bé lảng vảng sát thì húc đuổi
  }
  aggroAv(e, av, mates) {
    const g = this.game, go = (m, st) => { m.angryAt = av; m.spar = false; m.standT = st; m.prey = null; m.rest = 0; m.flee = 0; m.avChase = { t: 0, x: m.x, z: m.z }; m.skT = 2 + Math.random() * 4; m.bsk = null; };
    go(e, 0.6 + Math.random() * 0.6);
    // thú săn to: không gầm ngay mà rón rén áp sát trong im lặng, tới gần mới lộ diện lao vồ
    const dd = Math.hypot(av.x - e.x, av.z - e.z);
    if (SPEC[e.sp].kind === 'predator' && !SPEC[e.sp].aquatic && SPEC[e.sp].L >= 7 && dd > 15 && !e.juv) {
      e.stalkAv = true; e.standT = 0; e.stalkHp = e.hp;
      for (const m of mates) if (!m.angryAt && !(m.flee > 0) && Math.random() < 0.85) { go(m, 0); m.stalkAv = true; m.stalkHp = m.hp; }
      return;
    }
    this.call(e, 'angry');
    if (e.root.visible) g.floatText({ x: e.x, z: e.z }, '!', '#ff5a3a');
    for (const m of mates) if (!m.angryAt && !(m.flee > 0) && Math.random() < 0.85) go(m, 0.3 + Math.random());
    g.avatar?.alert(e, mates.length);
  }
  // kết thúc rình: gầm lên rồi lao vồ (cả bầy đang rình cùng lộ diện)
  reveal(e, t) {
    const g = this.game, group = [e];
    for (const m of this.list) if (m !== e && m.stalkAv && m.angryAt === t && Math.hypot(m.x - e.x, m.z - e.z) < 40) group.push(m);
    for (const m of group) { m.stalkAv = false; m.stalking = false; m.standT = 0.25; if (m.avChase) m.avChase.t = 0; m.sprintT = 2.5; }
    this.call(e, 'angry');
    if (e.root.visible) g.floatText({ x: e.x, z: e.z }, '!', '#ff5a3a');
    if (t.avatar) g.avatar?.alert(e, group.length - 1);
  }
  // chiêu của bot: báo trước (gầm / khựng lại) rồi mới ra đòn, người chơi kịp né thì hụt
  botSkill(e, t, dt, d, reach) {
    const S = SPEC[e.sp], g = this.game, K = BOT_SK[S.move] || BOT_SK.kick;
    const face = (k) => { e.heading += ang(Math.atan2(t.x - e.x, t.z - e.z) - e.heading) * Math.min(1, dt * k); };
    const b = e.bsk;
    if (b) {
      b.t += dt;
      if (b.type === 'heavy') {
        if (b.t < b.wind) { e.target = null; face(3); e.anim = 'roar'; return 0; }
        e.bsk = null; e.skT = 6 + Math.random() * 5;
        if (d < reach + 0.9) {
          e.dmgMul = 2; this.strike(e, t); e.dmgMul = 1;
          if (t.alive && !t.dead) { t.stunT = Math.max(t.stunT || 0, 0.8 * Math.min(1.5, this.effL(e) / this.effL(t))); if (t.kb) { t.kb.x *= 1.8; t.kb.z *= 1.8; } }
        } else if (e.root.visible) g.floatText({ x: e.x, z: e.z }, 'Hụt!', '#ccc');
        return 0;
      }
      // lao vồ: khựng lại lấy đà rồi phóng thẳng tới chỗ người chơi
      if (b.t < b.wind) { e.target = null; face(5); e.anim = 'idle'; return 0; }
      const v = S.run * 2.4, st = v * dt;
      const nx = e.x + Math.sin(e.heading) * st, nz = e.z + Math.cos(e.heading) * st;
      b.gone += st;
      if (g.nav.walkable(nx, nz) && this.world.h(nx, nz) > 0.1) { e.x = nx; e.z = nz; } else b.gone = b.max;
      e.target = null; e.anim = S.move === 'pounce' ? 'pounce' : 'run';
      if (Math.hypot(t.x - e.x, t.z - e.z) - t.r * 0.8 < reach) {
        e.bsk = null; e.skT = 5 + Math.random() * 5;
        e.dmgMul = 1.5; this.strike(e, t); e.dmgMul = 1;
        if (t.alive && !t.dead && this.effL(e) > this.effL(t) * 0.6) t.stunT = Math.max(t.stunT || 0, 0.5);
        return 0;
      }
      if (b.gone >= b.max) { e.bsk = null; e.skT = 4 + Math.random() * 3; e.cool = 0.6; }
      return 0;
    }
    e.skT = (e.skT ?? 4) - dt;
    if (e.skT > 0 || e.standT > 0 || e.cool > S.cd * 0.5) return;
    if (K.lunge && d > reach + 2 && d < reach + 10 + S.L * 0.4) {
      e.bsk = { type: 'lunge', t: 0, wind: 0.45, gone: 0, max: d + 3 };
      e.heading = Math.atan2(t.x - e.x, t.z - e.z);
      if (e.root.visible) g.floatText({ x: e.x, z: e.z }, K.lunge + '!', '#ff8a5a');
      this.call(e, 'angry');
      return 0;
    }
    if (d < reach + 0.3 && Math.random() < 0.6) {
      e.bsk = { type: 'heavy', t: 0, wind: 0.75 };
      if (e.root.visible) g.floatText({ x: e.x, z: e.z }, '⚠ ' + K.heavy, '#ff5a3a');
      this.call(e, 'angry', 1);
      return 0;
    }
    e.skT = 1.5;
  }
  seenOf(sp) { return (this.seen[sp] ||= { seen: 0, kills: 0, tamed: 0 }); }

  // nước nông sát bờ: nơi cá sấu rình mồi
  waterSpot(x, z) {
    const w = this.world, h = w.h(x, z);
    if (h > -0.4 || h < -4) return false;
    for (let a = 0; a < 6.28; a += 0.8) if (this.game.nav.walkable(x + Math.cos(a) * 9, z + Math.sin(a) * 9)) return true;
    return false;
  }
  okSpot(sp, x, z) {
    const w = this.world, S = SPEC[sp];
    if (S.aquatic) return this.waterSpot(x, z);
    if (!this.game.nav.walkable(x, z)) return false;
    const y = w.h(x, z);
    if (y < 0.6 || y > 18) return false;
    const fd = w.forestDensity(x, z);
    if (S.sauro || (S.kind === 'herb' && S.L >= 5.5)) return fd < 0.45 && w.slope(x, z) < 0.35;
    return true;
  }
  randomSpot(sp, minD, far = 0) {
    const t = this.game.rig?.target;
    for (let k = 0; k < 60; k++) {
      const x = (Math.random() - 0.5) * (WORLD - 60), z = (Math.random() - 0.5) * (WORLD - 60), d = Math.hypot(x, z);
      if (d < minD) continue;
      if (far && t && Math.hypot(x - t.x, z - t.z) < far) continue;
      if (this.okSpot(sp, x, z)) return { x, z };
    }
    return null;
  }
  pickSpecies() {
    let r = Math.random() * this.total;
    for (const id of DINO_IDS) { r -= SPEC[id].weight; if (r <= 0) return id; }
    return DINO_IDS[0];
  }
  herd(sp, p, nest = true) {
    const S = SPEC[sp];
    let n = S.herd[0] + Math.floor(Math.random() * (S.herd[1] - S.herd[0] + 1));
    // thú săn, cá sấu: đi lẻ một mình, hoặc bầy 3–4 con đi săn chung (loài khổng lồ hay đi lẻ hơn)
    if (S.kind === 'predator') n = Math.random() < (S.L >= 9 ? 0.5 : 0.3) ? 1 : 2 + (Math.random() < 0.5);
    const spread = 4 + S.L * 0.8 + n * 0.6;
    // cả đàn / bầy dùng chung một "nhà": nhà trôi dần nên cả nhóm cùng di cư với nhau
    const home = { x: p.x, z: p.z, grp: n > 1, next: 0 };
    const lv = wildLevel(p.x, p.z);
    for (let i = 0; i < n; i++) {
      const x = p.x + (Math.random() - 0.5) * spread, z = p.z + (Math.random() - 0.5) * spread;
      // đàn ăn cỏ có vài con non đi giữa đàn
      const juv = S.kind === 'herb' && n >= 5 && i === n - 1 ? 0.45 + Math.random() * 0.2 : 0;
      if (this.okSpot(sp, x, z) || S.fly) { const e = this.spawn(sp, x, z, { home, juv, sex: i % 2 ? 'f' : 'm', lv: juv ? Math.max(1, Math.round(lv * 0.5)) : lv }); if (S.kind === 'predator' && n > 1) e.packed = true; }
    }
    if (nest && Math.random() < 0.85) {
      // bãi đẻ: 1–3 tổ quanh chỗ bầy ở
      const k = 1 + (Math.random() < 0.45) + (Math.random() < 0.2);
      for (let i = 0; i < k; i++) { const a = Math.random() * 6.28, r = 6 + Math.random() * 8; this.addNest(sp, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r); }
    }
  }
  addNest(sp, x, z, eggs) {
    // chọn chỗ trống ít cây gần đó, rồi dọn cây bụi quanh tổ cho dễ thấy
    const w = this.world;
    let best = null;
    for (let k = 0; k < 10; k++) {
      const a = k * 2.4, r = k ? 2 + k * 1.5 : 0, xx = x + Math.cos(a) * r, zz = z + Math.sin(a) * r;
      if (!this.game.nav.walkable(xx, zz) || w.h(xx, zz) < 0.6) continue;
      const f = w.forestDensity(xx, zz) + w.slope(xx, zz);
      if (!best || f < best.f) best = { x: xx, z: zz, f };
      if (f < 0.3) break;
    }
    if (!best) return null;
    x = best.x; z = best.z;
    w.clearArea(x, z, 3.5, true);
    const n = { isNest: true, sp, x, z, eggs: eggs ?? 2 + Math.floor(Math.random() * 3), max: 5, regrow: 0, r: 1.2, mesh: null, taken: 0 };
    n.name = `Tổ trứng ${DINOS[sp].name}`;
    this.nests.push(n);
    this.nestVisual(n);
    return n;
  }
  nestVisual(n) {
    if (n.mesh) { this.game.scene.remove(n.mesh); n.mesh.geometry.dispose(); }
    n.mesh = nestMesh(SPEC[n.sp].L, Math.round(n.eggs));
    n.mesh.position.set(n.x, this.world.h(n.x, n.z) + 0.05, n.z);
    n.mesh.visible = false;
    this.game.scene.add(n.mesh);
  }
  get target() { return this.game.mobile ? 130 : 200; }
  get nestCap() { return 110; }
  wildCount() { let n = 0; for (const e of this.list) if (!e.tame && e.alive) n++; return n; }
  populate() {
    let guard = 0;
    // vài bầy ăn cỏ hiền có tổ khá gần làng để sớm có trứng
    const easy = DINO_IDS.filter((id) => SPEC[id].kind === 'herb' && SPEC[id].temper === 'shy' && SPEC[id].L < 5.5);
    for (let i = 0; i < 5 && easy.length; i++) {
      const sp = easy[Math.floor(Math.random() * easy.length)];
      for (let k = 0; k < 40; k++) {
        const a = Math.random() * 6.28, r = 65 + Math.random() * 70, x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (this.okSpot(sp, x, z)) { this.herd(sp, { x, z }, false); this.addNest(sp, x + 7, z + 3) || this.addNest(sp, x - 7, z - 3); break; }
      }
    }
    // vài loài khổng lồ ở tầm khám phá được ngay từ đầu
    const pick = (f) => { const a = DINO_IDS.filter((id) => f(SPEC[id])); return a[Math.floor(Math.random() * a.length)]; };
    for (const [f, r0, r1] of [[(S) => S.sauro, 105, 150], [(S) => S.sauro, 130, 190], [(S) => S.kind === 'herb' && !S.sauro && S.L >= 6, 95, 140], [(S) => S.kind === 'predator' && S.L >= 9, 175, 230]]) {
      const sp = pick(f);
      if (!sp) continue;
      for (let k = 0; k < 60; k++) {
        const a = Math.random() * 6.28, r = r0 + Math.random() * (r1 - r0), x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (this.okSpot(sp, x, z)) { this.herd(sp, { x, z }); break; }
      }
    }
    while (this.wildCount() < this.target && guard++ < 400) {
      const sp = this.pickSpecies(), p = this.randomSpot(sp, SPEC[sp].minD);
      if (p) this.herd(sp, p, this.nests.length < this.nestCap);
    }
  }
  clearAll() {
    for (const e of [...this.list]) this.remove(e);
    for (const n of this.nests) { this.game.scene.remove(n.mesh); n.mesh.geometry.dispose(); }
    this.nests = []; this.eggs = []; this.seen = {};
    this._spray?.clear();
  }

  // ---------------- Vòng lặp ----------------
  update(dt) {
    const g = this.game, env = g.env;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 8;
      if (this.wildCount() < this.target) { const sp = this.pickSpecies(), p = this.randomSpot(sp, SPEC[sp].minD, 160); if (p) this.herd(sp, p, this.nests.length < this.nestCap); }
    }
    // trứng trong tổ đẻ thêm, trứng trong trại ấp lớn dần
    this.dayT += dt;
    if (this.dayT > 5) { this.tickSlow(this.dayT); this.dayT = 0; }
    // khủng long săn mồi nhỏ kéo bầy đến làng ban đêm (sau ngày 6)
    if (env.isNight && this.raidDay !== env.day && env.hour > 21 && env.day >= 6 && g.villagers.length >= 6) {
      this.raidDay = env.day;
      if (Math.random() < 0.25) this.raid();
    }
    const tg = g.rig.target, viewR = 50 + g.rig.dist * 2.4, c = g.campfire();
    const av0 = g.avatar?.obj, av = av0 && av0.alive && !av0.dead ? av0 : null;
    let rigs = 0;
    // gần camera thì dựng mô hình trước
    for (const e of this.list) e.camD = Math.hypot(e.x - tg.x, e.z - tg.z);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      const S = SPEC[e.sp];
      const vis = e.camD < viewR + S.L * 2 && (e.tame || FOW.explored(e.x, e.z));
      if (e.dead) {
        e.deadT += dt;
        if (e.fall) { e.alt = Math.max(0, e.alt - dt * 9); if (e.alt <= 0) e.fall = false; }
        this.show(e, vis, dt, 'dead', 0);
        if (e.deadT > (e.carcass ? 60 : 120) && !e.avatar) this.remove(e);
        continue;
      }
      let edt = dt;
      const far = !vis && !e.tame && !e.angry && !e.raider && !e.foe && Math.hypot(e.x - c.x, e.z - c.z) > 140;
      if (far) { e.acc = (e.acc || 0) + dt; if (e.acc < 0.6) { this.show(e, false, 0, 'idle', 0); continue; } edt = e.acc; }
      e.acc = 0;
      e.cool -= edt;
      e.anim = 'idle';
      let speed;
      // chảy máu
      if (e.bleed) {
        e.bleed.t -= edt; e.hp -= e.bleed.dps * edt;
        if (e.hp <= 0) { e.hp = 0; const by = e.bleed.by; this.kill(e); e.carcass = true; if (by?.avatar) g.avatar?.gainXp(e); continue; }
        if (e.bleed.t <= 0) e.bleed = null;
      }
      if (av && !e.tame && !e.foe && !e.raider && !e.avatar && !(e.allyT > 0) && e.camD < 90) this.senseAvatar(e, edt, av);
      if (e.stunT > 0) { e.stunT -= edt; e.anim = 'hurt'; e.target = null; speed = 0; e.bsk = null; }
      else if (e.avatar && g.avatar?.obj === e) { speed = g.avatar.drive(e, edt, S); e.target = null; }
      else if (e.allyT > 0 && !e.tame && (speed = this.allyAI(e, edt)) !== null) { /* theo người chơi */ }
      else if (e.ctrl && g.fp.obj === e) speed = g.fp.driveDino(e, edt, S);
      else if (e.tame) speed = this.petAI(e, edt);
      else if (e.foe) speed = this.foeAI(e, edt);
      else if (e.mother && e.juv && (speed = this.kidAI(e, edt)) !== null) { /* con non theo mẹ */ }
      else if (e.thirst > 1 && !e.tame && !e.foe && !e.raider && !S.aquatic && !S.fly && (speed = this.drinkAI(e, edt)) !== null) { /* đi uống nước */ }
      else if (e.love && (speed = this.loveAI(e, edt)) !== null) { /* tán tỉnh, đẻ trứng, giữ tổ */ }
      else if (S.fly) speed = this.flyAI(e, edt);
      else if (S.kind === 'predator') speed = this.predAI(e, edt);
      else speed = this.herbAI(e, edt);
      // bị thương nặng thì đi khập khiễng
      if (speed > 0 && e.hp < e.maxHp * 0.45 && !e.ctrl) speed *= 0.78;
      if (speed > 0 && !e.avatar && e.juv) speed *= 0.55 + 0.45 * e.juv;   // con non chạy chậm
      if (e.target && speed > 0) this.move(e, speed, edt, S.fly && e.air);
      // bị hất văng sau đòn đánh
      if (e.kb) {
        const nx = e.x + e.kb.x * edt, nz = e.z + e.kb.z * edt;
        if (g.nav.walkable(nx, nz) && this.world.h(nx, nz) > 0.1) { e.x = nx; e.z = nz; }
        const f = Math.exp(-7 * edt); e.kb.x *= f; e.kb.z *= f;
        if (Math.abs(e.kb.x) + Math.abs(e.kb.z) < 0.15) e.kb = null;
      }
      if (e.hurtT > 0) { e.hurtT -= edt; if (speed < 0.5 && e.anim !== 'attack' && e.anim !== 'pounce') e.anim = 'hurt'; }
      // gặp con khác giữa rừng
      if (!e.tame && !e.foe && !e.raider) { e.scanT = (e.scanT ?? Math.random() * 2) - edt; if (e.scanT <= 0) { e.scanT = 1.5 + Math.random(); this.encounter(e); } }
      // vết thương rỉ máu
      if (vis && e.hp < e.maxHp * 0.5 && e.camD < 90) {
        e.dripT = (e.dripT || 0) - edt;
        if (e.dripT <= 0) { e.dripT = 0.25 + (e.hp / e.maxHp) * 1.2; const dd = DINOS[e.sp], hy = dd.hip * dd.scale * kOf(e); this.spray.emit(e.x + (Math.random() - 0.5) * e.r, this.world.h(e.x, e.z) + hy * 0.8, e.z + (Math.random() - 0.5) * e.r, 0, 0, 0, 0.03 + e.r * 0.02, 0x6a0808, 10); }
      }
      // tiếng kêu tự nhiên khi ở gần camera; con săn mồi gầm kèm động tác
      if (vis && e.camD < 160) {
        e.callT = (e.callT ?? 5 + Math.random() * 40) - edt;
        if (e.callT <= 0) {
          const pred = S.kind === 'predator';
          e.callT = (pred ? 22 : 30) + Math.random() * (pred && g.env.isNight ? 25 : 50);
          if (!e.dead && !(e.anim === 'sleep')) { this.call(e, 'call'); if (pred && speed === 0) e.roarT = 1.6; }
        }
      }
      if (e.sprintT > 0 && !e.avatar) e.sprintT -= edt;
      if (e.roarT > 0) { e.roarT -= edt; if (speed === 0 && e.anim === 'idle') e.anim = 'roar'; }
      if (vis) {
        if (!e.seenMark && FOW.explored(e.x, e.z) && e.camD < viewR * 0.7) { e.seenMark = true; this.seenOf(e.sp).seen++; }
        rigs++;
      }
      this.show(e, vis, edt, e.anim, speed);
    }
    if (this._spray && this._spray.p.length + this._spray.mesh.count + this._spray.dust.length) this._spray.update(dt);
    for (const n of this.nests) n.mesh.visible = Math.hypot(n.x - tg.x, n.z - tg.z) < viewR && FOW.explored(n.x, n.z);
  }
  // đặt vị trí, dựng/huỷ mô hình theo tầm nhìn, chạy hoạt ảnh
  show(e, vis, dt, anim, speed) {
    const w = this.world, S = SPEC[e.sp], d = DINOS[e.sp];
    let gy = Math.max(w.h(e.x, e.z), S.fly ? 0 : -0.4);
    if (S.aquatic) {
      // cá sấu dưới nước: lưng sát mặt nước, đang lặn thì chỉ hở mắt
      const wh = w.h(e.x, e.z), hipH = d.hip * d.scale * kOf(e);
      if (wh < 0.05) gy = Math.max(wh, -hipH * (e.sub ? 1.05 : 0.75));
    }
    e.pos.set(e.x, gy + e.alt, e.z);
    e.root.position.copy(e.pos);
    e.root.rotation.order = 'YXZ';
    e.root.rotation.y = e.heading;
    if (S.fly && e.air) e.root.rotation.z = THREE.MathUtils.clamp(-(e.bank || 0), -0.5, 0.5); else e.root.rotation.z = 0;
    e.root.rotation.x = 0;
    if (e.fx || e.flinch > 0) this.fxPose(e, dt);
    e.root.visible = vis && !e.hideBody;
    if (!vis) {
      if (e.rig && e.camD > 260) { e.rig.dispose(); e.root.remove(e.rig.object); e.rig = null; }
      return;
    }
    if (!e.rig) {
      if (!model(e.sp)) return;
      e.rig = new DinoRig(e.sp);
      e.root.add(e.rig.object);
      if (e.saddle && !e.saddleMesh) { e.saddleMesh = saddleMesh(e.sp); e.root.add(e.saddleMesh); }
    }
    const sc = d.scale * GAME_SCALE * kOf(e);
    e.rig.object.scale.setScalar(sc);
    let ts = 1;
    if (anim === 'walk' || anim === 'run') {
      const nat = (anim === 'walk' ? S.natWalk : S.natRun) * GAME_SCALE * (sc / (d.scale * GAME_SCALE));
      ts = THREE.MathUtils.clamp(speed / Math.max(0.2, nat), 0.45, 2.4);
    }
    if (anim === 'attack' || anim === 'pounce') ts = 1.25;
    // đòn mới: chạy lại clip từ đầu
    if (e.restart) { e.restart = false; if (e.rig.cur && e.rig.name === e.rig.clip(anim)) e.rig.cur.time = 0; }
    e.rig.play(anim, anim === 'dead' ? 0.15 : anim === 'attack' || anim === 'pounce' || anim === 'hurt' ? 0.12 : 0.3, ts);
    e.rig.mixer.update(dt);
  }
  // tư thế thêm khi ra đòn / trúng đòn (cộng lên hoạt ảnh gốc)
  fxPose(e, dt) {
    const L = this.effL(e), r = e.root;
    let fwd = 0, up = 0, yaw = 0, roll = 0, pitch = 0;
    const f = e.fx;
    if (f && !e.dead) {
      f.t += dt;
      const p = Math.min(1, f.t / f.dur), s = Math.sin(Math.PI * p);
      switch (f.type) {
        case 'pounce': { // bật nhảy vồ tới, cắm vuốt
          const q = Math.min(1, p / 0.55), j = Math.sin(Math.PI * q);
          fwd = (p < 0.55 ? q : 1 - (p - 0.55) / 0.45 * 0.8) * L * 0.45; up = j * L * 0.22; pitch = -0.35 * j + (p > 0.45 && p < 0.7 ? 0.25 : 0); break;
        }
        case 'shake': // chồm tới ngoạm rồi lắc đầu xé thịt
          fwd = (p < 0.3 ? p / 0.3 : 1 - (p - 0.3) / 0.7) * L * 0.1; yaw = p > 0.25 ? Math.sin(f.t * 26) * 0.16 * (1 - p) : 0; pitch = p < 0.3 ? 0.12 * p / 0.3 : 0.12 * (1 - p); break;
        case 'charge': // lùi lấy đà, cúi đầu húc mạnh
          fwd = (p < 0.35 ? -p / 0.35 * 0.6 : p < 0.55 ? -0.6 + (p - 0.35) / 0.2 * 1.6 : 1 - (p - 0.55) / 0.45) * L * 0.12;
          pitch = p < 0.35 ? -0.08 : p < 0.7 ? 0.18 : 0.18 * (1 - p) / 0.3; break;
        case 'whip': // xoay người quật đuôi
          yaw = f.side * Math.sin(Math.PI * Math.min(1, p * 1.1)) * 1.7; roll = f.side * s * 0.06; break;
        case 'slash': fwd = s * L * 0.1; roll = Math.sin(f.t * 18) * 0.1 * s; pitch = -0.15 * s; break;
        case 'roll': roll = Math.sin(f.t * 9) * 1.4 * s; break;
        case 'kick': fwd = s * L * 0.07; pitch = -0.1 * s; roll = f.side * 0.06 * s; break;
        case 'peck': fwd = s * 0.5; up = s * 0.3; pitch = 0.3 * s; break;
        case 'shaken': // bị ngoạm nhấc bổng, lắc qua lắc lại
          up = s * L * 0.35; roll = Math.sin(f.t * 24) * 0.5 * (1 - p * 0.5); yaw = Math.sin(f.t * 13) * 0.3 * s; break;
      }
      if (p >= 1) { e.fx = null; e.atkAnim = null; }
    }
    if (e.flinch > 0) { e.flinch -= dt; const k = Math.max(0, e.flinch / 0.45); roll += Math.sin(e.flinch * 38) * 0.12 * k; pitch -= 0.08 * k; }
    if (fwd) { r.position.x += Math.sin(e.heading) * fwd; r.position.z += Math.cos(e.heading) * fwd; }
    r.position.y += up; r.rotation.y += yaw; r.rotation.z += roll; r.rotation.x += pitch;
  }
  move(e, speed, dt, flying) {
    const w = this.world, nav = this.game.nav, S = SPEC[e.sp];
    const dx = e.target.x - e.x, dz = e.target.z - e.z, d = Math.hypot(dx, dz);
    if (d < 0.4 + S.L * 0.05) { e.target = null; return; }
    // quay đầu từ từ (con to quay chậm)
    const want = Math.atan2(dx, dz), turn = Math.min(1, dt * 5 / Math.sqrt(Math.max(1, S.L * 0.5)));
    const dh = ang(want - e.heading);
    e.heading += dh * turn;
    if (flying) e.bank = dh * 0.6;
    const st = Math.min(d, speed * dt) * Math.max(0.25, Math.cos(Math.min(1.4, Math.abs(dh))));
    const c = this.game.campfire();
    const free = (x, z) => S.aquatic ? (nav.walkable(x, z) || (w.h(x, z) < 0.05 && w.h(x, z) > -40)) : nav.walkable(x, z) && w.h(x, z) > 0.15 && (Math.hypot(x - c.x, z - c.z) > 22 || e.tame || e.raider || e.foe || e.angry || S.kind === 'predator');
    // vướng cây, đá, nhà: thử lách sang hai bên
    let moved = flying;
    for (const off of flying ? [0] : [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
      const h = e.heading + off * (e.side || 1), nx = e.x + Math.sin(h) * st, nz = e.z + Math.cos(h) * st;
      if (flying || free(nx, nz)) { e.x = nx; e.z = nz; moved = true; if (off) { e.heading += off * (e.side || 1) * Math.min(1, dt * 3); } break; }
    }
    if (!moved) { e.target = null; e.side = -(e.side || 1); }
    if (!flying && e.anim === 'idle') e.anim = speed > S.walk * 1.4 ? 'run' : 'walk';
  }
  nearVillager(e, R, filter) {
    let best = null, bd = R * R;
    for (const v of this.game.villagers) {
      if (!v.char.root.visible || v.captive || (filter && !filter(v))) continue;
      const d = (v.pos.x - e.x) ** 2 + (v.pos.z - e.z) ** 2;
      if (d < bd) { bd = d; best = v; }
    }
    return best ? { v: best, d: Math.sqrt(bd) } : null;
  }
  wander(e, dt, R = 10, homeR = 60) {
    if (e.target) return SPEC[e.sp].walk;
    e.wait -= dt;
    e.anim = e.wait % 5 < 2.5 ? 'eat' : 'idle';
    if (SPEC[e.sp].kind === 'predator') e.anim = 'idle';
    const H = e.home;
    if (H.grp && !e.tame && this.game.simT > H.next) {
      // cả đàn chuyển bãi ăn: nhà chung trôi 25–50 m sang chỗ đi được
      H.next = this.game.simT + 50 + Math.random() * 70;
      for (let k = 0; k < 8; k++) {
        const a = Math.random() * 6.28, r = 25 + Math.random() * 25, x = H.x + Math.cos(a) * r, z = H.z + Math.sin(a) * r;
        if (Math.abs(x) < WORLD / 2 - 40 && Math.abs(z) < WORLD / 2 - 40 && this.okSpot(e.sp, x, z)) { H.x = x; H.z = z; break; }
      }
    }
    if (e.wait <= 0) {
      e.wait = 4 + Math.random() * 8;
      const hx = e.home.x - e.x, hz = e.home.z - e.z;
      if (Math.hypot(hx, hz) > (H.grp ? Math.min(homeR, 12 + SPEC[e.sp].L * 1.2) : homeR)) e.target = { x: e.x + hx * 0.3, z: e.z + hz * 0.3 };
      else { const a = Math.random() * 6.28, r = R * (0.4 + Math.random()); e.target = { x: e.x + Math.cos(a) * r, z: e.z + Math.sin(a) * r }; }
    }
    return 0;
  }
  // khủng long cắn / húc / quật một người
  hitVillager(e, v, mult = 1) {
    const g = this.game, S = SPEC[e.sp];
    e.cool = Math.max(1.4, Math.min(3.2, S.cd * 1.6));
    e.anim = 'attack'; e.attackT = 0.8;
    const dmg = Math.round(S.dmg * mult * (1 - (ARMORS[g.gear.armor]?.def || 0) * 0.6));
    v.health -= dmg; v.bitten = 'dino'; v.killer = DINOS[e.sp].name;
    g.audio?.event('bite');
    if (Math.random() < 0.5) this.call(e, 'angry');
    if (!e.toastT || g.simT - e.toastT > 8) { e.toastT = g.simT; g.ui.toast(`${v.name} bị ${DINOS[e.sp].name} ${S.kind === 'predator' ? 'tấn công' : 'húc ngã'}!`, 'bad'); }
    if (v.health < 35 && !v.party && !v.order) { const c = g.campfire(); if (v.mission) { g.ui.toast(`${v.name} bị thương nặng — rút quân về làng`, 'bad'); v.mission = null; } v.clear(); v.asleep = false; v.status = 'Chạy về lửa trại!'; v.goto(c.x + (Math.random() - 0.5) * 4, c.z + (Math.random() - 0.5) * 4, { run: true }); }
  }

  // ---------------- Ăn cỏ ----------------
  herbAI(e, dt) {
    const g = this.game, S = SPEC[e.sp];
    if (e.attackT > 0) { e.attackT -= dt; e.anim = e.atkAnim || 'attack'; return 0; }
    // bị thú săn / khủng long khác tấn công: loài to, có sừng, có giáp thì quay lại đánh
    if (e.angryAt && e.angryAt.isDino) {
      if (e.flee || (S.temper === 'shy' && !(this.effL(e) > this.effL(e.angryAt) * 2))) e.angryAt = null;
      else { const sp = this.duel(e, dt); if (sp !== null) return sp; }
    }
    // bị chọc giận: lao vào người tấn công (loài to) hoặc bỏ chạy (loài nhỏ)
    if (e.angry) {
      e.angryT -= dt;
      const v = e.angry;
      if (e.angryT <= 0 || !g.villagers.includes(v)) { e.angry = null; }
      else if (S.temper === 'defend') {
        const d = Math.hypot(v.pos.x - e.x, v.pos.z - e.z);
        e.target = { x: v.pos.x, z: v.pos.z };
        if (d < S.reach + 1.6) { e.heading += ang(Math.atan2(v.pos.x - e.x, v.pos.z - e.z) - e.heading) * Math.min(1, dt * 4); if (e.cool <= 0) this.hitVillager(e, v); e.anim = e.attackT > 0 ? 'attack' : 'idle'; return 0; }
        e.anim = 'run';
        return S.run * 0.85;
      }
    }
    // người chơi hoá thân thành thú săn tới gần (không rình) → bỏ chạy
    const av = g.avatar?.obj;
    if (!e.flee && av && av !== e && !av.dead && !(av.stealthT > 0) && SPEC[av.sp].kind === 'predator' && !(e.allyT > 0)) {
      const dd = Math.hypot(av.x - e.x, av.z - e.z), la = this.effL(av), le = this.effL(e);
      // chỉ sợ khi thú săn đủ lớn so với mình: con non bé xíu thì đàn to chẳng thèm chạy
      if (dd < 12 + la * 1.5 && la > le * (S.temper === 'shy' ? 0.6 : 1.2)) { const a = Math.atan2(e.x - av.x, e.z - av.z); e.target = { x: e.x + Math.sin(a) * 24, z: e.z + Math.cos(a) * 24 }; e.flee = 3; }
    }
    // khủng long săn mồi ở gần → cả đàn bỏ chạy
    if (!e.flee) {
      const thr = this.threatNear(e, 18 + S.L);
      if (thr) { const a = Math.atan2(e.x - thr.x, e.z - thr.z); e.target = { x: e.x + Math.sin(a) * 22, z: e.z + Math.cos(a) * 22 }; e.flee = 4; if (Math.random() < 0.35) this.call(e, 'angry'); }
    }
    if (S.temper === 'shy' && !e.flee) {
      const n = this.nearVillager(e, 9 + S.L * 1.5);
      if (n || e.angry) {
        const src = n ? n.v.pos : e.angry.pos, a = Math.atan2(e.x - src.x, e.z - src.z) + (Math.random() - 0.5) * 0.6;
        e.target = { x: e.x + Math.sin(a) * 16, z: e.z + Math.cos(a) * 16 }; e.flee = 3;
      }
    } else if (!e.flee) {
      // loài to: người đứng quá sát thì doạ (gầm) rồi húc
      const n = this.nearVillager(e, S.reach + 1.2);
      if (n && !n.v.party && Math.random() < dt * 0.5) { e.angry = n.v; e.angryT = 6; }
    }
    if (e.flee) {
      // chạy mãi cũng mệt: bị đuổi dai thì đuối sức, chạy chậm dần (người săn bằng sức bền)
      e.tired = (e.tired || 0) + dt;
      e.flee -= dt; if (e.flee <= 0) e.flee = 0;
      const k = Math.max(0.3, 1 - Math.max(0, e.tired - 15) / 30);
      if (k <= 0.31 && !e.spentMsg && e.root.visible) { e.spentMsg = true; g.floatText({ x: e.x, z: e.z }, 'Kiệt sức!', '#ffd27a'); }
      e.anim = k < 0.6 ? 'walk' : 'run'; return S.run * k;
    }
    if (e.tired > 0) { e.tired = Math.max(0, e.tired - dt * 0.4); if (e.tired < 10) e.spentMsg = false; }
    // ban đêm phần lớn nằm ngủ
    if (g.env.isNight && (e.uid % 3)) { e.target = null; e.anim = 'sleep'; return 0; }
    return this.wander(e, dt, 8 + S.L, 50 + S.L * 3);
  }
  threatNear(e, R) {
    for (const p of this.list) if (p !== e && p.alive && !p.tame && SPEC[p.sp].kind === 'predator' && p.prey === e && Math.abs(p.x - e.x) < R && Math.abs(p.z - e.z) < R) return p;
    return null;
  }

  // ---------------- Săn mồi ----------------
  predAI(e, dt) {
    const g = this.game, S = SPEC[e.sp], c = g.campfire(), env = g.env;
    if (e.attackT > 0) { e.attackT -= dt; e.anim = e.atkAnim || 'attack'; return 0; }
    if (e.flee > 0) { e.flee -= dt; e.anim = 'run'; return S.run; }
    // đang đánh nhau với một con khủng long khác
    if (e.angryAt && e.angryAt.isDino) { e.rest = 0; const sp = this.duel(e, dt); if (sp !== null) return sp; }
    if (e.rest > 0) { e.rest -= dt; e.anim = e.rest > 25 ? 'eat' : 'sleep'; return 0; }
    const dark = env.isNight || env.hour > 18.5 || env.hour < 5.5;
    const fireR = 12 + (c.level || 0) * 2;
    // bầy đột kích: rút lui khi trời sáng hoặc đã cắn đủ
    if (e.raider && (!dark || (e.bites || 0) >= 3 || e.hp < e.maxHp * 0.4)) {
      if (!e.target) { const a = Math.atan2(e.x - c.x, e.z - c.z) + (Math.random() - 0.5); e.target = { x: e.x + Math.sin(a) * 30, z: e.z + Math.cos(a) * 30 }; }
      if (Math.hypot(e.x - c.x, e.z - c.z) > 100) { this.remove(e); return 0; }
      e.anim = 'run'; return S.run;
    }
    // đang bị đánh: quay lại cắn kẻ tấn công
    const aggressive = e.raider || e.angry || S.L >= 6 || dark;
    let tv = null;
    if (e.angry) { e.angryT = (e.angryT ?? 12) - dt; if (e.angryT <= 0) e.angry = null; }
    if (e.angry && g.villagers.includes(e.angry)) tv = { v: e.angry, d: Math.hypot(e.angry.pos.x - e.x, e.angry.pos.z - e.z) };
    else e.angry = null;
    if (!tv && aggressive) tv = this.nearVillager(e, S.sense * (dark ? 1 : 0.65), (v) => Math.hypot(v.pos.x - c.x, v.pos.z - c.z) > fireR);
    if (!tv && aggressive && !e.raider) {
      // thú nuôi canh làng cũng là con mồi
      for (const p of this.list) if (p.tame && p.alive && Math.hypot(p.x - e.x, p.z - e.z) < S.sense * 0.6 && SPEC[p.sp].L * (0.3 + 0.7 * p.age) < S.L * 1.3) { tv = { pet: p, d: Math.hypot(p.x - e.x, p.z - e.z) }; break; }
    }
    if (tv && !e.aggro) { e.aggro = true; this.call(e, 'angry'); }
    if (!tv) e.aggro = false;
    if (tv) {
      const tx = tv.v ? tv.v.pos : tv.pet;
      e.target = { x: tx.x, z: tx.z };
      if (tv.d < S.reach + 1.4) {
        e.heading += ang(Math.atan2(tx.x - e.x, tx.z - e.z) - e.heading) * Math.min(1, dt * 5);
        if (e.cool <= 0) {
          if (tv.v) { this.hitVillager(e, tv.v); e.bites = (e.bites || 0) + 1; }
          else if (this.strike(e, tv.pet)) g.ui.toast(`${this.label(tv.pet)} của bộ lạc đã bị ${DINOS[e.sp].name} giết!`, 'bad');
        }
        return 0;
      }
      e.anim = 'run';
      return S.run;
    }
    // cá sấu: nằm lặn rình dưới nước, con nào ra gần bờ thì phóng lên đớp
    if (S.aquatic) {
      const inW = this.world.h(e.x, e.z) < 0.05;
      e.sub = inW && !e.prey;
      if (!e.prey && inW) {
        e.scanP = (e.scanP || 0) - dt;
        if (e.scanP <= 0) {
          e.scanP = 1;
          for (const p of this.list) if (p !== e && p.alive && !p.dead && !p.foe && !SPEC[p.sp].fly && !SPEC[p.sp].aquatic && this.effL(p) <= S.L * 1.2 && Math.abs(p.x - e.x) < 16 && Math.abs(p.z - e.z) < 16) { e.prey = p; e.hunger = 50; break; }
          if (!e.prey) for (const p of g.wildlife.list) if (p.alive && !p.pen && (p.kind === 'deer' || p.kind === 'boar') && Math.abs(p.x - e.x) < 14 && Math.abs(p.z - e.z) < 14) { e.prey = p; break; }
        }
      }
      // không đi xa khỏi nước
      if (e.prey && Math.hypot(e.prey.x - e.home.x, e.prey.z - e.home.z) > 45) e.prey = null;
    }
    // đói thì săn con mồi: khủng long ăn cỏ nhỏ hơn, hươu, lợn rừng
    e.hunger = (e.hunger || 0) + dt;
    if (e.prey && (!e.prey.alive || Math.hypot(e.prey.x - e.x, e.prey.z - e.z) > 50)) e.prey = null;
    // cá sấu: phục kích con đang cúi uống nước ở bờ
    if (S.aquatic && !e.prey && (e.hunger || 0) > 25) {
      const myL = this.effL(e);
      for (const p of this.list) if (p.drinking && p.alive && !p.dead && !p.tame && p !== e && !SPEC[p.sp].aquatic && this.effL(p) < myL * 1.6 && Math.abs(p.x - e.x) < 24 && Math.abs(p.z - e.z) < 24) { e.prey = p; e.hunger = 50; this.call(e, 'angry'); break; }
    }
    if (!e.prey && e.hunger > 70 && !e.raider && !S.aquatic) {
      e.hunger = 50;
      let best = null, bd = 40 * 40;
      // săn theo bầy: càng đông càng dám vồ con mồi to; thú săn lớn bắt cả thú săn bé
      const mates = S.pack || e.packed ? this.list.filter((p) => p !== e && p.alive && !p.tame && !p.foe && p.sp === e.sp && Math.abs(p.x - e.x) < 30 && Math.abs(p.z - e.z) < 30) : [];
      const myL = this.effL(e), maxL = myL * (1.1 + 0.45 * Math.min(3, mates.length));
      for (const p of this.list) {
        if (!p.alive || p.tame || p.foe || p === e || p.sp === e.sp || (SPEC[p.sp].fly && !this.canReach(e, p))) continue;
        const P2 = SPEC[p.sp];
        const pl = this.effL(p);   // con non của loài to cũng là mồi
        if (!(P2.kind === 'herb' ? pl <= maxL : pl <= myL * 0.45)) continue;
        const d = (p.x - e.x) ** 2 + (p.z - e.z) ** 2; if (d < bd) { bd = d; best = p; }
      }
      if (best) for (const m of mates) if (!m.prey && !(m.rest > 0) && !m.angryAt) { m.prey = best; m.hunger = 50; }
      if (!best) for (const p of g.wildlife.list) if (p.alive && !p.pen && (p.kind === 'deer' || p.kind === 'boar') && (p.x - e.x) ** 2 + (p.z - e.z) ** 2 < bd) { best = p; break; }
      e.prey = best; e.stalkT = 0;
    }
    if (e.prey) {
      const p = e.prey, d = Math.hypot(p.x - e.x, p.z - e.z);
      e.target = { x: p.x, z: p.z };
      if (d < S.reach + 0.8 + (p.isDino ? p.r * 0.8 : 0)) {
        e.target = null;
        e.heading += ang(Math.atan2(p.x - e.x, p.z - e.z) - e.heading) * Math.min(1, dt * 5);
        if (e.cool > 0) return 0;
        if (p.isDino) {
          // cắn liên tục đến khi con mồi gục; con mồi to thì chống trả
          if (this.strike(e, p)) for (const m of this.list) if (m.prey === p || m === e) { m.prey = null; m.hunger = 0; m.rest = 50; }
        } else { e.anim = 'attack'; e.attackT = 0.9; e.prey = null; e.hunger = 0; e.rest = 50; g.wildlife.kill(p); }
        return 0;
      }
      // thú săn to: rón rén áp sát trước, tới gần (hoặc mồi phát hiện bỏ chạy) mới bùng lên lao vồ
      if (S.L >= 7 && e.stalkP !== p && !e.juv) {
        e.stalkT = (e.stalkT || 0) + dt;
        if (d > 13 + S.reach && !(p.flee > 0) && e.stalkT < 30) { e.anim = 'walk'; e.stalking = true; return S.walk * 1.1; }
        e.stalkP = p; e.stalkT = 0; e.stalking = false; e.sprintT = 2.5; this.call(e, 'angry'); if (p.avatar) g.avatar?.alert(e, 0);
      }
      e.chaseT = (e.chaseT || 0) + dt;
      if (e.chaseT > 25) { e.prey = null; e.chaseT = 0; e.hunger = 30; }
      e.anim = 'run';
      return (p.isDino ? S.run : S.run * 0.9) * (e.sprintT > 0 ? 1.3 : 1);
    }
    e.chaseT = 0;
    // đột kích: lảng vảng quanh làng
    if (e.raider) {
      if (!e.target || Math.hypot(e.target.x - c.x, e.target.z - c.z) < fireR) { const a = Math.random() * 6.28, r = fireR + 6 + Math.random() * 14; e.target = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r }; }
      return S.walk * 1.6;
    }
    if (!dark && S.L < 6 && (e.uid % 2) && env.hour > 11 && env.hour < 15) { e.target = null; e.anim = 'sleep'; return 0; }
    return this.wander(e, dt, 14 + S.L, 80 + S.L * 4);
  }
  // ---------------- Kỵ binh: chiến binh cưỡi khủng long đi đánh trại ----------------
  mounts() {
    return this.list.filter((e) => e.tame && e.alive && !e.dead && e.age >= 0.5 && !SPEC[e.sp].fly && SPEC[e.sp].L >= 2.5 && !e.rider && !e.ctrl && e.fed > 0)
      .sort((a, b) => SPEC[b.sp].L - SPEC[a.sp].L);
  }
  // độ cao chỗ ngồi trên lưng
  seatY(e) {
    const d = DINOS[e.sp];
    return e.pos.y + backH(e.sp) * (0.3 + 0.7 * Math.min(1, e.age));
  }
  mount(v, e, camp) {
    v.mount = e; e.rider = v; e.mission = camp; e.retreat = false;
    e.target = null; e.air = false; e.alt = 0; e.saddle = true;
    if (e.rig && !e.saddleMesh) { e.saddleMesh = saddleMesh(e.sp); e.root.add(e.saddleMesh); }
    v.status = `Cưỡi ${this.label(e)} đi đánh ${camp.name}`;
  }
  dismount(e, fell) {
    const v = e.rider, g = this.game;
    e.rider = null; e.mission = null; e.retreat = false;
    if (!v) return;
    v.mount = null;
    if (!g.villagers.includes(v)) return;
    v.mission = null;
    const p = g.nav.nearestWalkable(e.x + 1.5, e.z + 1.5, 6) || { x: e.x, z: e.z };
    v.pos.x = p.x; v.pos.z = p.z; v.place(); v.clear();
    v.status = fell ? 'Ngã khỏi lưng khủng long!' : 'Xuống ngựa… à không, xuống khủng long';
    if (fell) {
      v.health -= 10; g.ui.toast(`${this.label(e)} gục ngã, ${v.name} rơi xuống đất!`, 'bad');
      // xa làng: chạy bộ về, không đi săn lung tung
      const c = g.campfire();
      if (Math.hypot(v.pos.x - c.x, v.pos.z - c.z) > g.territory() + 30) { v.status = 'Chạy bộ về làng'; v.goto(c.x + (Math.random() - 0.5) * 6, c.z + (Math.random() - 0.5) * 6, { run: true }); v.homeward = true; }
    }
  }
  // đi đường xa: theo lối tìm được (vòng qua sông, núi), kẹt thì tìm lại
  travel(e, tx, tz, dt) {
    const g = this.game, S = SPEC[e.sp];
    e.stuckT = (e.stuckT || 0) + dt;
    if (e.stuckT > 3) {
      const moved = e.lastP ? Math.hypot(e.x - e.lastP.x, e.z - e.lastP.z) : 99;
      e.stuckT = 0; e.lastP = { x: e.x, z: e.z };
      if (moved < 1.5) e.route = null;
    }
    if (!e.route || !e.routeTo || Math.hypot(e.routeTo.x - tx, e.routeTo.z - tz) > 8) {
      e.route = g.nav.findPath(e.x, e.z, tx, tz) || [{ x: tx, z: tz }]; e.routeI = 0; e.routeTo = { x: tx, z: tz };
    }
    let p = e.route[e.routeI];
    while (p && Math.hypot(p.x - e.x, p.z - e.z) < 2 + S.L * 0.08) { e.routeI++; p = e.route[e.routeI]; }
    e.target = p ? { x: p.x, z: p.z } : { x: tx, z: tz };
  }
  petMission(e, dt) {
    const g = this.game, S = SPEC[e.sp], camp = e.mission, cp = camp.poi, c = g.campfire();
    const v = e.rider;
    if (!v || !g.villagers.includes(v)) { this.dismount(e); return 0; }
    if (e.attackT > 0) { e.attackT -= dt; e.anim = e.atkAnim || 'attack'; return 0; }
    const myL = S.L * (0.3 + 0.7 * e.age);
    if (!e.retreat && (camp.destroyed || e.hp < e.maxHp * 0.25 || v.health < 25)) {
      e.retreat = true;
      if (!camp.destroyed) g.ui.toast(`${v.name} cưỡi ${this.label(e)} rút về làng (${e.hp < e.maxHp * 0.25 ? 'khủng long bị thương nặng' : 'người cưỡi bị thương'}).`, 'bad');
    }
    if (e.retreat) {
      if (Math.hypot(e.x - c.x, e.z - c.z) < 16) { this.dismount(e); return 0; }
      // trên đường về bị tấn công thì đánh trả
      if (e.angryAt && e.angryAt.alive && !e.angryAt.dead && Math.hypot(e.angryAt.x - e.x, e.angryAt.z - e.z) < 12) return this.petFight(e, e.angryAt, dt, myL);
      this.travel(e, c.x + 6, c.z + 6, dt); e.anim = 'run';
      return S.run * 0.75;
    }
    // địch gần nhất quanh trại: lính gác, khủng long canh trại
    let foe = null, fd = Math.hypot(cp.x - e.x, cp.z - e.z) < 70 ? 40 : 18;
    for (const x of g.enemies.list) if (x.alive && x.state !== 'dead' && x.camp === camp) { const d = Math.hypot(x.x - e.x, x.z - e.z); if (d < fd) { fd = d; foe = x; } }
    for (const x of this.list) if (x.foe === camp && x.alive && !x.dead) { const d = Math.hypot(x.x - e.x, x.z - e.z) - 3; if (d < fd) { fd = d; foe = x; } }
    if (foe) { v.status = `Cưỡi ${this.label(e)} xông trận`; return this.petFight(e, foe, dt, myL); }
    const d = Math.hypot(cp.x - e.x, cp.z - e.z);
    if (d > 12) {
      v.status = `Cưỡi ${this.label(e)} tới ${camp.name}`;
      this.travel(e, cp.x + Math.sin(e.uid) * 6, cp.z + Math.cos(e.uid) * 6, dt);
      e.anim = d < 60 ? 'run' : 'walk';
      return d < 60 ? S.run * 0.85 : Math.max(S.walk * 1.8, 3.2);
    }
    // tới nơi mà chưa thấy ai: lôi lính trong trại ra, hết lính thì phá trại
    if (camp.warriors > 0) g.enemies.activateCamp(camp, true);
    else g.enemies.destroyCamp(camp);
    e.target = null; e.anim = 'idle';
    return 0;
  }

  // ---------------- Khủng long chiến của bộ lạc khác ----------------
  // loài bộ lạc nuôi theo sức mạnh: yếu thì raptor, mạnh thì khủng long sừng / bạo chúa
  warSpecies(strength, big) {
    const pool = DINO_IDS.filter((id) => {
      const S = SPEC[id];
      if (S.fly || S.sauro) return false;
      if (big) return S.L >= 9 && S.kind === 'predator';
      if (strength <= 2) return S.kind === 'predator' && S.L >= 2 && S.L < 5;
      return (S.kind === 'predator' && S.L >= 4 && S.L < 9.5) || (S.temper === 'defend' && S.L >= 5 && S.L < 9.5);
    });
    return pool[Math.floor(Math.random() * pool.length)] || 'velociraptor';
  }
  spawnWar(camp, sp, x, z, mode) {
    const e = this.spawn(sp, x, z, { foe: camp, mode, home: mode === 'guard' ? { x, z } : { x: camp.poi.x, z: camp.poi.z } });
    e.hp = e.maxHp = SPEC[sp].hp;
    e.saddle = true;
    return e;
  }
  // con đi theo toán đột kích
  raidDinos(camp, start) {
    const g = this.game, s = camp.strength, out = [];
    const late = g.env.day >= 18;
    if (Math.random() < (s >= 4 || late ? 1 : s >= 2 ? 0.75 : 0.45)) {
      const n = s <= 2 ? 2 : 1;
      const sp = this.warSpecies(s, false);
      for (let i = 0; i < (SPEC[sp].L < 5 ? n : 1); i++) out.push(this.spawnWar(camp, sp, start.x + i * 1.5, start.z - i, 'raid'));
    }
    if (s >= 4 && g.env.day >= 14 && (late || Math.random() < 0.5)) out.push(this.spawnWar(camp, this.warSpecies(s, true), start.x - 3, start.z + 2, 'raid'));
    // tiếng gầm vọng từ xa báo hiệu
    const big = out.reduce((a, b) => (!a || SPEC[b.sp].L > SPEC[a.sp].L ? b : a), null);
    if (big) setTimeout(() => this.call(big, 'angry', 0.6), 900);
    return out;
  }
  // con nuôi ở trại (hiện khi trại hoạt động)
  campDinos(camp, on) {
    const have = this.list.filter((e) => e.foe === camp && e.mode === 'guard' && e.alive);
    if (!on) { for (const e of have) this.remove(e); return; }
    if (camp.dinoCount == null) camp.dinoCount = camp.strength >= 2 ? 1 + (camp.strength >= 4 ? 1 : 0) : 1;
    const c = camp.poi;
    for (let i = have.length; i < camp.dinoCount; i++) {
      const big = camp.strength >= 4 && i === 1;
      const sp = camp.dinoSp?.[i] || this.warSpecies(camp.strength, big);
      (camp.dinoSp ||= [])[i] = sp;
      const a = 2.2 + i * 1.3, r = 11 + i * 3;
      this.spawnWar(camp, sp, c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 'guard');
    }
  }
  // trại bị phá: khủng long còn sống quy phục bộ lạc mình
  adoptCamp(camp) {
    const g = this.game;
    const got = this.list.filter((e) => e.foe === camp && e.alive && !e.dead);
    for (const e of got) {
      e.foe = null; e.mode = null; e.tame = true; e.role = SPEC[e.sp].roles.includes('guard') ? 'guard' : SPEC[e.sp].roles[0]; e.age = 1; e.fed = 1;
      e.petName = this.petNameFor(e.sp); e.angry = null; e.angryAt = null; e.hp = Math.max(e.hp, e.maxHp * 0.5);
      this.seenOf(e.sp).tamed++;
    }
    camp.dinoCount = 0;
    if (got.length) g.ui.toast(`Thu phục được ${got.map((e) => DINOS[e.sp].name).join(', ')} của ${camp.name}!`, 'good');
  }
  foeAI(e, dt) {
    const g = this.game, S = SPEC[e.sp], c = g.campfire(), camp = e.foe, E = g.enemies, cp = camp.poi;
    if (e.attackT > 0) { e.attackT -= dt; e.anim = e.atkAnim || 'attack'; return 0; }
    const raid = e.mode === 'raid';
    if (raid) {
      const r = E.raid;
      const leave = !r || r.camp !== camp || r.broken || e.hp < e.maxHp * 0.3 || (e.bites || 0) >= 5 || (g.env.hour > 5.5 && g.env.hour < 7);
      if (leave) {
        e.target = { x: cp.x, z: cp.z }; e.anim = 'run';
        if (Math.hypot(e.x - c.x, e.z - c.z) > g.territory() + 130 || Math.hypot(cp.x - e.x, cp.z - e.z) < 10) this.remove(e);
        return S.run * 0.85;
      }
    }
    if (camp.destroyed && !raid) return this.wander(e, dt, 6, 10);
    // mục tiêu: dân làng, thú nuôi của làng
    const R = raid ? S.sense + 16 : 24;
    let best = null, bd = R;
    for (const v of g.villagers) {
      if (!v.char.root.visible || v.captive || v.mount) continue;
      if (!raid && Math.hypot(v.pos.x - cp.x, v.pos.z - cp.z) > 45) continue;
      const d = Math.hypot(v.pos.x - e.x, v.pos.z - e.z);
      if (d < bd) { bd = d; best = v; }
    }
    for (const p of this.list) {
      if (!p.tame || !p.alive || p.dead) continue;
      const d = Math.hypot(p.x - e.x, p.z - e.z) - (e.angryAt === p ? 8 : 0);
      if (d < bd) { bd = d; best = p; }
    }
    if (best && !e.aggro) { e.aggro = true; this.call(e, 'angry'); }
    if (!best) e.aggro = false;
    if (best) {
      const t = best.isDino ? best : best.pos, d = Math.hypot(t.x - e.x, t.z - e.z) - (best.isDino ? best.r : 0);
      e.target = { x: t.x, z: t.z };
      if (d < S.reach + 1.4) {
        e.target = null;
        e.heading += ang(Math.atan2(t.x - e.x, t.z - e.z) - e.heading) * Math.min(1, dt * 5);
        if (e.cool <= 0) {
          if (best.isDino) {
            if (this.strike(e, best)) g.ui.toast(`${this.label(best)} đã bị ${this.label(e)} giết!`, 'bad');
          } else { this.hitVillager(e, best, 0.42); best.killer = this.label(e); e.bites = (e.bites || 0) + 1; }
        }
        return 0;
      }
      e.anim = 'run';
      return S.run * (raid ? 0.85 : 1);
    }
    if (raid) {
      // theo toán giặc tiến vào làng
      const lead = E.raid.party.find((x) => x.alive && x.state !== 'dead');
      const tx = lead ? lead.x : c.x, tz = lead ? lead.z : c.z;
      if (Math.hypot(tx - e.x, tz - e.z) > 5) { e.target = { x: tx + Math.sin(e.uid) * 3, z: tz + Math.cos(e.uid) * 3 }; e.anim = 'walk'; return Math.max(S.walk * 1.6, 2.9); }
      e.target = null; e.anim = 'idle'; return 0;
    }
    // canh trại: quanh quẩn bên chuồng
    return this.wander(e, dt, 5, 9);
  }
  raid() {
    const g = this.game, c = g.campfire();
    const small = DINO_IDS.filter((id) => SPEC[id].kind === 'predator' && SPEC[id].L < 4);
    const sp = small[Math.floor(Math.random() * small.length)];
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * 6.28, r = 55 + Math.random() * 15, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (!this.okSpot(sp, x, z)) continue;
      for (let i = 0; i < 3; i++) this.spawn(sp, x + i, z + i * 0.7, { raider: true });
      g.audio?.event('wolf');
      g.ui.toast(`Một bầy ${DINOS[sp].name} đang rình quanh làng trong đêm! Thợ săn, chiến binh và khủng long canh làng sẽ xua đuổi chúng.`, 'bad');
      return;
    }
  }

  // ---------------- Thằn lằn bay ----------------
  flyAI(e, dt) {
    const g = this.game, S = SPEC[e.sp], w = this.world;
    if (e.air) {
      e.airT -= dt;
      const ground = Math.max(0, w.h(e.x, e.z));
      if (e.landing) {
        const d = Math.hypot(e.landing.x - e.x, e.landing.z - e.z);
        e.target = e.landing;
        const want = Math.min(e.alt, d * 0.35);
        e.alt += (want - e.alt) * Math.min(1, dt * 1.2);
        e.anim = 'glide';
        if (d < 1.5 || e.alt < 0.4) { e.air = false; e.alt = 0; e.landing = null; e.target = null; e.groundT = 20 + Math.random() * 30; e.anim = 'idle'; return 0; }
        return Math.max(3, Math.min(S.run, d));
      }
      // bay vòng quanh nhà, vỗ cánh khi lên cao, lượn khi đủ độ cao
      e.orbA += dt * S.run / e.orbR;
      e.target = { x: e.home.x + Math.cos(e.orbA) * e.orbR, z: e.home.z + Math.sin(e.orbA) * e.orbR };
      const want = (e.cruise ||= 14 + Math.random() * 16);
      const flap = e.alt < want - 1 || (e.flapT = (e.flapT || 0) + dt) % 9 < 2.5;
      e.alt += Math.sign(want - e.alt) * Math.min(Math.abs(want - e.alt), dt * (flap ? 4 : 1.5));
      e.alt = Math.max(e.alt, 3 - ground * 0);
      e.anim = flap ? 'fly' : 'glide';
      if (e.airT <= 0) {
        // đáp xuống chỗ đất trống gần đó
        for (let k = 0; k < 10; k++) { const a = Math.random() * 6.28, r = 10 + Math.random() * 20, x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r; if (this.okSpot(e.sp, x, z)) { e.landing = { x, z }; break; } }
        e.airT = 20;
      }
      return S.run;
    }
    // trên mặt đất
    e.groundT = (e.groundT ?? 20) - dt;
    const n = this.nearVillager(e, 8 + S.L * 2);
    if (e.groundT <= 0 || n || e.angry) {
      e.air = true; e.airT = 40 + Math.random() * 70; e.cruise = 14 + Math.random() * 16; e.orbR = 18 + Math.random() * 30;
      e.orbA = Math.atan2(e.z - e.home.z, e.x - e.home.x); e.alt = 0.5; e.angry = null;
      return 0;
    }
    return this.wander(e, dt, 4, 40);
  }

  // ---------------- Thú nuôi ----------------
  petAI(e, dt) {
    const g = this.game, S = SPEC[e.sp], c = g.campfire();
    if (e.mission) return this.petMission(e, dt);
    if (e.age < 1) e.age = Math.min(1, e.age + dt / (S.grow * DAYLEN()));
    if (e.attackT > 0) { e.attackT -= dt; e.anim = e.atkAnim || 'attack'; return 0; }
    const grown = e.age >= 0.5 && e.fed > 0;
    const myL = S.L * (0.3 + 0.7 * e.age);
    // bị tấn công thì cắn trả
    if (e.angryAt && (!e.angryAt.alive || e.angryAt.state === 'dead' || e.angryAt.dead || Math.hypot(e.angryAt.x - e.x, e.angryAt.z - e.z) > 25)) e.angryAt = null;
    // con đã lớn: canh gác / săn (loài ăn thịt) đánh mọi mối nguy; con khác vẫn xông ra khi làng bị giặc đánh
    const fight = e.angryAt || (grown ? ((e.role === 'guard' || (e.role === 'hunt' && S.kind === 'predator')) ? this.threatFor(e) : g.enemies.alarm && e.role !== 'scout' ? this.raiderNear(e) : null) : null);
    if (fight) return this.petFight(e, fight, dt, myL);
    const work = grown ? e.role : 'rest';
    if (work === 'hunt') return this.petHunt(e, dt, myL);
    if (work === 'carry') return this.petCarry(e, dt, myL);
    if (work === 'scout') return this.petScout(e, dt);
    if (work === 'guard') {
      if (!e.target) { e.wait -= dt; e.anim = 'idle'; if (e.wait <= 0) { e.wait = 5 + Math.random() * 8; const a = (e.uid * 2.4 + Math.random()) % 6.28, r = g.territory() * (0.45 + Math.random() * 0.25); e.target = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r }; } return 0; }
      return S.walk;
    }
    // nghỉ: quanh quẩn gần lửa trại (thằn lằn bay đậu dưới đất)
    if (S.fly && e.alt > 0) { e.alt = Math.max(0, e.alt - dt * 4); e.anim = 'glide'; e.air = e.alt > 0; }
    e.home = { x: c.x + 8, z: c.z + 8 };
    if (g.env.isNight) { e.target = null; e.anim = 'sleep'; return 0; }
    return this.wander(e, dt, 6, 14);
  }
  threatFor(e) {
    const g = this.game, c = g.campfire(), R = e.role === 'guard' ? g.territory() + 20 : 30;
    const cx = e.role === 'guard' ? c.x : e.x, cz = e.role === 'guard' ? c.z : e.z;
    // giặc bộ lạc khác: khủng long canh gác đi chặn từ xa, con khác đánh khi giặc tới gần
    const RR = e.role === 'guard' ? g.territory() + 70 : 35;
    let foe = null, fd = RR;
    for (const x of g.enemies.list) {
      if (!x.alive || x.state === 'dead' || x.guard) continue;
      const d = Math.min(Math.hypot(x.x - cx, x.z - cz), Math.hypot(x.x - e.x, x.z - e.z) + 10);
      if (d < fd) { fd = d; foe = x; }
    }
    if (foe) return foe;
    for (const p of this.list) if (p.alive && !p.tame && (SPEC[p.sp].kind === 'predator' || p.angry || p.foe) && Math.hypot(p.x - cx, p.z - cz) < R + (p.foe ? 40 : 0)) return p;
    for (const w of g.wildlife.threats(cx, cz, R)) return w;
    return null;
  }
  raiderNear(e) {
    const g = this.game, c = g.campfire(), R = g.territory() + 40;
    if (Math.hypot(e.x - c.x, e.z - c.z) > R + 60) return null;
    let foe = null, fd = 1e9;
    for (const x of g.enemies.list) {
      if (!x.alive || x.state === 'dead' || x.guard || x.state === 'flee' || Math.hypot(x.x - c.x, x.z - c.z) > R) continue;
      const d = Math.hypot(x.x - e.x, x.z - e.z);
      if (d < fd) { fd = d; foe = x; }
    }
    return foe;
  }
  petFight(e, t, dt, myL) {
    const g = this.game, S = SPEC[e.sp];
    const d = Math.hypot(t.x - e.x, t.z - e.z) - (t.isDino ? t.r * 0.8 : 0);
    e.target = { x: t.x, z: t.z };
    if (S.fly && e.alt > 0) e.alt = Math.max(0, e.alt - dt * 6);
    if (d < S.reach * (0.3 + 0.7 * e.age) + 1) {
      e.heading += ang(Math.atan2(t.x - e.x, t.z - e.z) - e.heading) * Math.min(1, dt * 5);
      if (e.cool <= 0) {
        e.cool = Math.max(0.9, S.cd * 1.1); e.anim = 'attack'; e.attackT = Math.min(0.7, e.cool * 0.6);
        const dmg = Math.max(1, Math.round(myL / 2.5)) + (e.rider ? Math.round(WEAPONS[g.gear.weapon].atk / 8) : 0);
        if (t.camp) {
          // con to quật đuôi / húc: trúng cả mấy tên đứng quanh
          if (myL >= 6) for (const x of g.enemies.list) if (x !== t && x.alive && x.state !== 'dead' && Math.hypot(x.x - t.x, x.z - t.z) < 1.5 + myL * 0.15) g.enemies.hitEnemy(x, dmg * 1.5, e.rider || null);
          g.enemies.hitEnemy(t, dmg * 5, e.rider || null); if (!t.alive || t.state === 'dead') { g.ui.toast(`${this.label(e)} đã hạ gục một tên giặc ${t.camp.name}!`, 'good'); e.angryAt = null; } else if (!t.target || !t.target.isDino) { t.target = e; } }
        else if (t.isDino) {
          if (t.raider || SPEC[t.sp].kind === 'predator') t.angry = null;
          if (this.strike(e, t, 'village', e.rider ? WEAPONS[g.gear.weapon].atk / 10 : 0)) { g.ui.toast(`${this.label(e)} đã hạ gục ${this.label(t)}!`, 'good'); e.angryAt = null; }
        }
        else { t.hp -= Math.max(1, Math.round(myL / 4)); if (t.hp <= 0) { g.wildlife.kill(t); g.addRes('meat', 6, e); g.ui.toast(`${this.label(e)} đã hạ một con thú dữ!`, 'good'); } else if (t.kind !== 'snake') { t.hurtT = 6; } }
      }
      return 0;
    }
    e.anim = 'run';
    return S.run;
  }
  petHunt(e, dt, myL) {
    const g = this.game, S = SPEC[e.sp];
    if (e.carry) {
      // mang thịt / cá về kho
      const st = this.store(e);
      e.target = { x: st.x + 2, z: st.z + 2 };
      if (S.fly) { e.alt += (8 - e.alt) * Math.min(1, dt); e.air = true; }
      if (Math.hypot(st.x - e.x, st.z - e.z) < st.r + 3) { g.addRes(e.carry.type, e.carry.n, e); e.carry = null; e.target = null; e.wait = 8; }
      e.anim = S.fly ? 'fly' : 'walk';
      return S.fly ? S.run * 0.6 : S.walk * 1.3;
    }
    if (S.fly) {
      // thằn lằn bay: bắt cá ở sông hồ gần làng
      e.workT -= dt;
      if (!e.fishAt && e.workT <= 0) { e.workT = 30; const s = g.fauna.findSchool(e.x, e.z, 120); if (s) e.fishAt = s.shore || s; }
      if (e.fishAt) {
        e.target = { x: e.fishAt.x, z: e.fishAt.z };
        e.air = true; e.alt += ((Math.hypot(e.fishAt.x - e.x, e.fishAt.z - e.z) < 6 ? 1 : 10) - e.alt) * Math.min(1, dt);
        e.anim = 'fly';
        if (Math.hypot(e.fishAt.x - e.x, e.fishAt.z - e.z) < 2) { e.fishAt = null; e.carry = { type: 'fish', n: Math.max(1, Math.round(myL * 1.5)) }; }
        return S.run * 0.6;
      }
      e.alt = Math.max(0, e.alt - dt * 4); e.air = e.alt > 0;
      return this.wander(e, dt, 6, 20);
    }
    // săn: tìm thú hoang / khủng long ăn cỏ nhỏ gần trại săn
    const hb = g.buildings.list.find((b) => b.type === 'hunter' && b.done) || g.campfire();
    if (e.prey && (!e.prey.alive || e.prey.dead)) e.prey = null;
    e.workT -= dt;
    if (!e.prey && e.workT <= 0) {
      e.workT = 20;
      const w = g.wildlife.findPrey(hb.x, hb.z, 80);
      const dp = this.findPrey(hb.x, hb.z, 80, myL);
      e.prey = dp && (!w || Math.random() < 0.5) ? dp : w;
    }
    if (e.prey) {
      const p = e.prey, d = Math.hypot(p.x - e.x, p.z - e.z);
      // đuổi mãi không kịp thì bỏ, tìm con khác
      e.chaseT = (e.chaseT || 0) + dt;
      if (e.chaseT > 18) { e.prey = null; e.chaseT = 0; e.workT = 6; return 0; }
      e.target = { x: p.x, z: p.z };
      if (d < S.reach + 1) {
        e.chaseT = 0;
        e.anim = 'attack'; e.attackT = 0.8; e.prey = null;
        if (p.isDino) { if (this.strike(e, p)) { e.carry = { type: 'meat', n: Math.round(SPEC[p.sp].meat * 0.7) }; this.seenOf(p.sp).kills++; } else e.prey = p; }
        else { g.wildlife.kill(p); e.carry = { type: 'meat', n: p.kind === 'deer' ? 10 : p.kind === 'boar' ? 8 : 3 }; }
        return 0;
      }
      e.anim = 'run';
      return S.run;
    }
    e.home = { x: hb.x + 4, z: hb.z + 4 };
    return this.wander(e, dt, 8, 16);
  }
  petCarry(e, dt, myL) {
    const g = this.game, S = SPEC[e.sp];
    // qua lại giữa trại đốn gỗ / mỏ đá và kho
    if (!e.leg) {
      const src = g.buildings.list.filter((b) => (b.type === 'woodcamp' || b.type === 'quarry') && b.done);
      if (!src.length) { e.home = { x: g.campfire().x + 6, z: g.campfire().z + 6 }; return this.wander(e, dt, 6, 14); }
      const b = src[e.uid % src.length];
      e.leg = { to: b, load: b.type === 'woodcamp' ? 'wood' : (b.mode === 'stone' || !b.mode ? 'stone' : b.mode) };
    }
    const L = e.leg;
    if (!g.buildings.list.includes(L.to)) { e.leg = null; return 0; }
    const dest = L.full ? this.store(e) : L.to;
    e.target = { x: dest.x + dest.r + 1.5, z: dest.z + 1 };
    if (Math.hypot(dest.x - e.x, dest.z - e.z) < dest.r + 3.5) {
      e.wait = (e.wait || 0) - dt; e.anim = 'idle'; e.target = null;
      if (e.wait > 0) return 0;
      e.wait = 3;
      if (L.full) { const n = Math.max(2, Math.round(myL * 1.4)); g.addRes(L.load, Math.round(n * (g.bonus.work || 1)), e); L.full = false; e.leg = null; }
      else L.full = true;
      return 0;
    }
    return S.walk * 1.2;
  }
  store(e) { const s = this.game.nearestStorage(e.x, e.z); return s ? s.b : this.game.campfire(); }
  petScout(e, dt) {
    const g = this.game, S = SPEC[e.sp], c = g.campfire();
    e.air = true;
    if (!e.goal) {
      e.dirA = (e.dirA ?? Math.random() * 6.28) + 1.1;
      const p = g.explore.frontier(e.dirA);
      e.goal = p || { x: c.x, z: c.z, back: true };
    }
    e.target = { x: e.goal.x, z: e.goal.z };
    e.alt += (22 - e.alt) * Math.min(1, dt * 0.8);
    e.anim = e.alt < 18 ? 'fly' : 'glide';
    e.revealT = (e.revealT || 0) - dt;
    if (e.revealT <= 0) { e.revealT = 0.5; FOW.reveal(e.x, e.z, 26); }
    if (Math.hypot(e.goal.x - e.x, e.goal.z - e.z) < 4) e.goal = e.goal.back ? null : { x: c.x + 5, z: c.z + 5, back: true };
    return S.run * 0.8;
  }
  findPrey(x, z, R, maxL = 4.5) {
    let best = null, bd = R * R;
    for (const e of this.list) {
      if (!e.alive || e.tame || e.hunters || SPEC[e.sp].kind !== 'herb' || SPEC[e.sp].L > maxL || SPEC[e.sp].fly) continue;
      const d = (e.x - x) ** 2 + (e.z - z) ** 2;
      if (d >= bd || !FOW.explored(e.x, e.z)) continue;
      bd = d; best = e;
    }
    return best;
  }

  // ---------------- Người săn khủng long ----------------
  // một người tiếp cận rồi đâm liên tục đến khi con vật gục (hoặc người bị thương nặng)
  sendHunter(v, e) {
    const g = this.game, S = SPEC[e.sp];
    e.hunters = (e.hunters || 0) + 1;
    v.party = e; v.order = 'dino';
    v.status = 'Săn ' + DINOS[e.sp].name;
    v.fighting = e; v.updateLook();
    // chỉ bỏ cuộc khi đuổi mãi không lại gần được, con mồi chạy quá xa, hoặc đã đuổi rất lâu
    let best = Infinity, stall = 0;
    const t0 = g.simT;
    const done = (vv) => { if (vv.party === e) e.hunters = Math.max(0, (e.hunters || 1) - 1); vv.party = null; vv.fighting = null; vv.updateLook(); return false; };
    const loop = (vv) => {
      if (!e.alive || e.dead) return done(vv);
      if (vv.health < 30) { vv.status = 'Bị thương, rút lui'; done(vv); const c = g.campfire(); vv.goto(c.x, c.z, { run: true }); return; }
      const reach = S.reach + 1.2, d = Math.hypot(e.x - vv.pos.x, e.z - vv.pos.z);
      if (d > reach) {
        if (d < best - 1.5 || d < 30) { best = Math.min(best, d); stall = 0; } else stall++;
        if (stall > 12 || d > 170 || g.simT - t0 > 300) {
          vv.status = 'Mất dấu ' + DINOS[e.sp].name;
          if (!e.lostT || g.simT - e.lostT > 20) { e.lostT = g.simT; g.ui.toast(`${DINOS[e.sp].name} chạy mất — thợ săn đành quay về.`, 'bad'); }
          return done(vv);
        }
        const a = Math.atan2(vv.pos.x - e.x, vv.pos.z - e.z), p = g.nav.nearestWalkable(e.x + Math.sin(a) * (reach - 0.8), e.z + Math.cos(a) * (reach - 0.8), 4) || { x: e.x, z: e.z };
        // xa thì đi một mạch dài rồi mới tính lại, gần thì bám sát
        vv.actions.unshift({ t: 'goto', x: p.x, z: p.z, run: true, chase: d > 40 ? 6 : d > 15 ? 3 : 1.6 }, { t: 'do', fn: loop });
        return;
      }
      stall = 0; best = Infinity;
      vv.status = 'Đâm giáo vào ' + DINOS[e.sp].name;
      vv.actions.unshift({ t: 'anim', name: 'hunt', time: 1.0 / g.weaponMult(), face: e }, {
        t: 'do', fn: (w) => {
          if (!e.alive || e.dead) return done(w);
          e.hp -= 1 + Math.floor(WEAPONS[g.gear.weapon].atk / 12);
          if (e.hp > 0) this.hurtSound(e);
          // con vật phản ứng: chạy hoặc quay lại đánh
          e.angry = w; e.angryT = 12; if (S.temper === 'shy') e.flee = 2.5;
          if (S.fly && !e.air) { e.air = true; e.airT = 30; e.alt = 0.5; e.cruise = 16; e.orbR = 25; e.orbA = 0; }
          if (e.hp <= 0) { this.kill(e, 'village'); return done(w); }
          return loop(w);
        },
      });
    };
    v.do(loop);
  }
  huntParty(e) {
    const g = this.game, S = SPEC[e.sp];
    if (!e.alive || e.tame) return;
    const want = Math.min(8, 1 + Math.ceil(e.hp / 4));
    const cand = g.villagers.filter((v) => !v.isChild && v.health > 45 && !v.party && !v.mission && !v.ctrl && (v.job === 'hunt' || v.job === 'warrior'))
      .sort((a, b) => Math.hypot(a.pos.x - e.x, a.pos.z - e.z) - Math.hypot(b.pos.x - e.x, b.pos.z - e.z)).slice(0, want);
    if (!cand.length) return g.ui.toast('Không có thợ săn hay chiến binh nào rảnh tay — xây Trại săn / Doanh trại và giao người.', 'bad');
    for (const v of cand) { v.clear(); v.asleep = false; v.char.root.visible = true; this.sendHunter(v, e); }
    // thú nuôi săn cùng cũng tham gia
    for (const p of this.list) if (p.tame && p.role === 'hunt' && p.age >= 0.5 && !SPEC[p.sp].fly) p.angryAt = e;
    const danger = S.kind === 'predator' || S.temper === 'defend';
    g.ui.toast(`${cand.length} người lên đường săn ${DINOS[e.sp].name}${danger ? ' — con này nguy hiểm, cẩn thận!' : ''}`, danger ? 'bad' : 'good');
    g.audio?.event('good');
  }
  // tự động: thợ săn và chiến binh đánh đuổi khủng long săn mồi vào làng
  defend() {
    const g = this.game, c = g.campfire(), R = g.territory() + 25;
    for (const e of this.list) {
      const want = e.foe ? Math.max(3, Math.ceil(SPEC[e.sp].L / 2.5)) : 3;
      if (!e.alive || e.tame || (SPEC[e.sp].kind !== 'predator' && !e.angry && !e.foe) || (e.hunters || 0) >= want) continue;
      if (Math.hypot(e.x - c.x, e.z - c.z) > R + (e.foe ? 40 : 0)) continue;
      const free = g.villagers.filter((v) => !v.isChild && v.health > 45 && !v.party && !v.mission && !v.mount && !v.ctrl && !v.homeward && !(v.fighting && v.fighting.alive) && (v.job === 'hunt' || v.job === 'warrior') && Math.hypot(v.pos.x - c.x, v.pos.z - c.z) < R + 30);
      for (const v of free.slice(0, want - (e.hunters || 0))) { v.clear(); v.asleep = false; v.char.root.visible = true; this.sendHunter(v, e); }
    }
  }

  // ---------------- Trứng, trại ấp, nở ----------------
  stealEgg(n) {
    const g = this.game;
    if (n.eggs < 1) return g.ui.toast('Tổ đã hết trứng — chờ vài ngày sẽ có trứng mới.', 'bad');
    if (n.claimed) return g.ui.toast('Đã có người đang đến lấy trứng ở tổ này.');
    const v = g.villagers.filter((v) => !v.isChild && v.health > 50 && !v.party && !v.mission)
      .sort((a, b) => (a.job === 'idle' ? -50 : 0) + Math.hypot(a.pos.x - n.x, a.pos.z - n.z) - ((b.job === 'idle' ? -50 : 0) + Math.hypot(b.pos.x - n.x, b.pos.z - n.z)))[0];
    if (!v) return g.ui.toast('Không còn ai đủ khoẻ để đi lấy trứng', 'bad');
    n.claimed = v.id;
    v.clear(); v.asleep = false; v.order = 'egg'; v.status = 'Đi lấy trộm trứng ' + DINOS[n.sp].name;
    const p = g.nav.nearestWalkable(n.x + 1, n.z + 1, 5) || n;
    v.goto(p.x, p.z, { run: true }).anim('gather', 2.2, { face: n }).do((w) => {
      n.claimed = 0;
      if (n.eggs < 1) { w.status = 'Tổ trống mất rồi'; return false; }
      n.eggs -= 1; n.taken++; this.nestVisual(n);
      // bố mẹ gần đó nổi giận
      for (const e of this.list) if (e.alive && !e.tame && e.sp === n.sp && Math.hypot(e.x - n.x, e.z - n.z) < 35) { e.angry = w; e.angryT = 14; if (SPEC[e.sp].temper === 'shy') e.angry = null; }
      w.eggSp = n.sp;
      w.status = 'Mang trứng về làng!';
      const c = g.campfire(), h = this.freeHatchery() || c;
      return void w.goto(h.x + 1.5, h.z + 1.5, { run: true }).do((u) => {
        this.eggs.push({ sp: n.sp, t: 0 });
        u.eggSp = null; u.order = null;
        g.ui.toast(`${u.name} đã mang về một quả trứng ${DINOS[n.sp].name}!${this.freeHatchery() ? '' : ' Hãy xây Trại ấp trứng để ấp nở.'}`, 'good');
        this.seenOf(n.sp).seen++;
      });
    });
    g.ui.toast(`${v.name} lên đường lấy trứng ${DINOS[n.sp].name}. Coi chừng con bố mẹ!`);
  }
  hatcheries() { return this.game.buildings.list.filter((b) => b.type === 'hatchery' && (b.done || b.level > 0)); }
  slots() { return this.hatcheries().reduce((s, b) => s + [2, 4, 6][b.done ? b.level : b.level - 1], 0); }
  freeHatchery() { return this.hatcheries()[0] || null; }
  // ---------------- Sinh sản của khủng long hoang dã ----------------
  // trưởng thành, hoang dã, không phải con người chơi / quân giặc
  breeder(e) { return e.alive && !e.dead && !e.tame && !e.foe && !e.raider && !e.avatar && !e.juv && !SPEC[e.sp].fly; }
  calm(e) { return !e.angryAt && !(e.flee > 0) && !e.prey && !e.duel && !(e.stunT > 0) && !(e.allyT > 0); }
  breed(dt) {
    const g = this.game, now = g.simT, wild = this.wildCount(), room = wild < this.target * 1.05;
    for (const e of this.list) {
      if (e.mate && (!e.mate.alive || e.mate.dead || e.mate.tame || e.mate.mate !== e)) { e.mate = null; if (e.love?.stage === 'court') e.love = null; }
      if (!this.breeder(e) || e.sex !== 'f') continue;
      // kết đôi: con cái tìm con đực cùng loài, trưởng thành, chưa có đôi, ở gần
      if (!e.mate) {
        let best = null, bd = 60;
        for (const m of this.list) {
          if (m.sp !== e.sp || m.sex !== 'm' || m.mate || !this.breeder(m)) continue;
          const d = Math.hypot(m.x - e.x, m.z - e.z); if (d < bd) { bd = d; best = m; }
        }
        if (best) { e.mate = best; best.mate = e; this.note(e, '💕 Kết đôi', '#ff9ac8'); }
        continue;
      }
      // tới mùa: hai con tìm nhau, rồi con cái đi đắp tổ đẻ trứng
      const m = e.mate;
      if (room && !e.love && !m.love && now > (e.breedCD || 0) && now > (m.breedCD || 0) && this.calm(e) && this.calm(m) && Math.random() < 0.2) {
        e.love = { stage: 'court', t: 0 }; m.love = { stage: 'court', t: 0 };
        e.breedCD = m.breedCD = now + DAYLEN() * (1.5 + Math.random());
      }
    }
  }
  // chữ nổi chỉ hiện khi người chơi / camera ở gần
  note(e, txt, col) { if (e.camD < 70 && e.root.visible) this.game.floatText({ x: e.x, z: e.z }, txt, col); }
  loveAI(e, dt) {
    const L = e.love, S = SPEC[e.sp], m = e.mate;
    if (L.stage === 'nest') {
      const n = L.nest;
      if (!n || !this.nests.includes(n) || !n.brood) { e.love = null; return null; }
      if (!this.calm(e)) return null;
      // giữ tổ: kẻ lạ (người chơi) lại gần tổ thì lao ra đuổi
      const av = this.game.avatar?.obj;
      if (av && av.alive && !av.dead && av.sp !== e.sp && Math.hypot(av.x - n.x, av.z - n.z) < 9 + S.L * 0.5 && !(av.stealthT > 0)) { this.note(e, 'Bảo vệ tổ!', '#ff7a5a'); this.aggroAv(e, av, []); return null; }
      const d = Math.hypot(n.x - e.x, n.z - e.z);
      if (d > 5 + e.r) { e.target = { x: n.x + (Math.random() - 0.5) * 3, z: n.z + (Math.random() - 0.5) * 3 }; e.anim = 'walk'; return S.walk; }
      e.target = null; e.anim = (this.game.simT + e.uid) % 14 < 9 ? 'idle' : S.kind === 'herb' ? 'eat' : 'idle';
      return 0;
    }
    if (!m || !m.love || !this.calm(e) || !this.calm(m)) { e.love = null; if (m?.love?.stage === 'court') m.love = null; return null; }
    L.t += dt;
    if (L.t > 70) { e.love = null; m.love = null; return null; }
    const d = Math.hypot(m.x - e.x, m.z - e.z), near = (e.r + m.r) * 1.1 + 1.5;
    if (d > near) {
      // con đực đi tới, con cái đi chậm lại gặp
      e.target = { x: m.x, z: m.z }; e.anim = 'walk';
      return e.sex === 'm' ? S.walk * 1.3 : S.walk * 0.6;
    }
    e.target = null;
    e.heading += ang(Math.atan2(m.x - e.x, m.z - e.z) - e.heading) * Math.min(1, dt * 3);
    L.close = (L.close || 0) + dt;
    e.anim = L.close < 2.5 ? 'roar' : 'idle';
    if (L.close > 1 && !L.called) { L.called = true; this.call(e, 'call', 0.7); if (e.sex === 'f') this.note(e, '💕', '#ff9ac8'); }
    if (L.close > 6 && e.sex === 'f') this.layEggs(e);
    return 0;
  }
  layEggs(e) {
    const S = SPEC[e.sp], m = e.mate;
    if (m) m.love = null;
    e.love = null;
    // đẻ ở chỗ nhà (đàn) hoặc ngay cạnh, cách xa tổ khác một chút
    const a = Math.random() * 6.28, x = e.x + Math.cos(a) * (2 + e.r), z = e.z + Math.sin(a) * (2 + e.r);
    const clutch = S.sauro ? 3 + Math.floor(Math.random() * 3) : S.kind === 'herb' ? 2 + Math.floor(Math.random() * 3) : 2 + Math.floor(Math.random() * 2);
    // tổ cũ đã trống thì bỏ bớt cho khỏi đầy bản đồ
    if (this.nests.length >= this.nestCap) {
      const i = this.nests.findIndex((n) => !n.brood && n.eggs <= 0) ?? -1;
      if (i < 0) return;
      const old = this.nests.splice(i, 1)[0]; this.game.scene.remove(old.mesh); old.mesh.geometry.dispose();
    }
    const n = this.addNest(e.sp, x, z, clutch);
    if (!n) return;
    n.max = clutch;
    n.brood = { t: 0, dur: S.incubate * DAYLEN() * 0.6, mother: e, father: m || null };
    e.love = { stage: 'nest', nest: n };
    this.note(e, `🥚 Đẻ ${clutch} trứng`, '#ffe2a8');
  }
  incubate(n, dt) {
    const b = n.brood, S = SPEC[n.sp];
    if (n.eggs <= 0) { n.brood = null; return; }
    // đầy đất rồi thì trứng nằm chờ
    b.t += dt;
    if (b.t < b.dur) return;
    if (this.wildCount() >= this.target * 1.2) {
      // quá đông: trứng nằm chờ, lâu quá thì hỏng
      if (b.t > b.dur * 2.5) { n.eggs = 0; n.brood = null; this.nestVisual(n); if (b.mother?.love?.nest === n) b.mother.love = null; }
      return;
    }
    const mo = b.mother && b.mother.alive && !b.mother.dead ? b.mother : null;
    const k = Math.floor(n.eggs), lv = Math.max(1, Math.round((mo?.lv || wildLevel(n.x, n.z)) * 0.35));
    const home = mo ? mo.home : { x: n.x, z: n.z };
    for (let i = 0; i < k; i++) {
      const a = Math.random() * 6.28, x = n.x + Math.cos(a) * 1.2, z = n.z + Math.sin(a) * 1.2;
      const c = this.spawn(n.sp, x, z, { home, juv: 0.3, lv });
      c.mother = mo; c.born = this.game.simT;
      if (mo?.packed) c.packed = true;
    }
    n.eggs = 0; n.brood = null; this.nestVisual(n);
    if (mo?.love?.nest === n) mo.love = null;
    const near = this.game.avatar?.obj;
    if (near && Math.hypot(near.x - n.x, near.z - n.z) < 60) this.game.floatText({ x: n.x, z: n.z }, `🐣 ${k} con ${DINOS[n.sp].name} vừa nở`, '#ffe2a8');
  }
  // con non: lớn dần, đi theo mẹ
  grow(dt) {
    for (const e of this.list) {
      if (!e.juv || e.tame || !e.alive || e.dead || e.avatar) continue;
      const S = SPEC[e.sp];
      e.juv = Math.min(1, e.juv + dt * 0.7 / (S.grow * DAYLEN() * 1.2));
      if (e.mother && (!e.mother.alive || e.mother.dead)) e.mother = null;
      if (e.juv >= 0.995) { e.juv = 0; e.mother = null; this.note(e, 'Đã trưởng thành', '#9fd'); }
      setLevel(e, e.juv ? e.lv : e.lv + Math.floor(Math.random() * 3));
    }
  }
  kidAI(e, dt) {
    const mo = e.mother, S = SPEC[e.sp];
    if (!mo || !mo.alive || mo.dead || mo.tame) { e.mother = null; return null; }
    if (e.flee > 0 || e.angryAt) return null;
    // mẹ bị tấn công / đang chạy thì con chạy theo sát
    const d = Math.hypot(mo.x - e.x, mo.z - e.z), keep = 3 + mo.r * 1.5;
    if (d > keep) { e.target = { x: mo.x + (Math.random() - 0.5) * 2, z: mo.z + (Math.random() - 0.5) * 2 }; e.anim = d > keep * 2 ? 'run' : 'walk'; return d > keep * 2 ? S.run * 0.9 : S.walk * 1.2; }
    if (e.target && d < keep * 0.6) e.target = null;
    if (!e.target) { e.anim = (this.game.simT + e.uid) % 10 < 5 && S.kind === 'herb' ? 'eat' : 'idle'; return 0; }
    return S.walk;
  }
  // ---------------- Khát nước ----------------
  // điểm bờ gần nhất có nước: { x, z (chỗ đứng trên bờ), wx, wz (mặt nước) }
  waterNear(x, z, R = 420) {
    const w = this.world, nav = this.game.nav;
    for (let r = 6; r <= R; r += 6) {
      const n = Math.max(12, Math.round(r / 3)), a0 = Math.random() * 6.28;
      for (let i = 0; i < n; i++) {
        const a = a0 + i / n * 6.28, wx = x + Math.cos(a) * r, wz = z + Math.sin(a) * r;
        if (w.h(wx, wz) > 0.02 || w.h(wx, wz) < -40) continue;
        // lùi dần về phía mình tới chỗ đất khô đứng được
        for (let k = 1; k < 30; k++) {
          const bx = wx - Math.cos(a) * k, bz = wz - Math.sin(a) * k;
          if (w.h(bx, bz) >= 0.12 && nav.walkable(bx, bz)) return { x: bx, z: bz, wx: wx - Math.cos(a) * (k - 1.5), wz: wz - Math.sin(a) * (k - 1.5) };
        }
      }
    }
    return null;
  }
  drinkAI(e, dt) {
    const S = SPEC[e.sp];
    if (!this.calm(e) || e.love?.stage === 'nest') { e.drinking = false; return null; }
    if (!e.drinkAt) {
      // cả đàn đi chung một bến nước
      const mate = this.list.find((p) => p !== e && p.drinkAt && p.home === e.home && p.alive);
      e.drinkAt = mate ? { ...mate.drinkAt, x: mate.drinkAt.x + (Math.random() - 0.5) * 4, z: mate.drinkAt.z + (Math.random() - 0.5) * 4 } : this.waterNear(e.x, e.z);
      if (!e.drinkAt) { e.thirst = 0.6; return null; }
      e.drinkT = 0;
    }
    const p = e.drinkAt, d = Math.hypot(p.x - e.x, p.z - e.z);
    if (d > 2 + e.r * 0.5 && e.drinkT === 0) {
      e.drinking = false;
      e.walkWater = (e.walkWater || 0) + dt;
      if (e.walkWater > 120) { e.drinkAt = null; e.walkWater = 0; e.thirst = 0.6; return null; }   // đi mãi không tới: thôi
      e.target = { x: p.x, z: p.z }; e.anim = 'walk';
      return S.walk * 1.4;
    }
    e.target = null; e.walkWater = 0;
    e.heading += ang(Math.atan2(p.wx - e.x, p.wz - e.z) - e.heading) * Math.min(1, dt * 3);
    e.drinking = true; e.anim = 'eat';
    e.drinkT += dt;
    if (e.drinkT > 7) { e.thirst = 0; e.drinkAt = null; e.drinking = false; e.drinkT = 0; }
    return 0;
  }
  tickSlow(dt) {
    const g = this.game;
    this.breed(dt); this.grow(dt);
    // muông thú khát dần: 2–3 ngày phải ra sông hồ uống một lần
    for (const e of this.list) {
      if (e.tame || e.avatar || !e.alive || SPEC[e.sp].aquatic || SPEC[e.sp].fly) continue;
      e.thirst = (e.thirst || 0) + dt / (DAYLEN() * (2 + (e.uid % 10) / 10));
      if (e.drinking && e.thirst <= 1 && !e.drinkAt) e.drinking = false;
    }
    for (const e of this.list) e.hunters = 0;
    for (const v of g.villagers) if (v.party && v.party.alive) v.party.hunters++; else v.party = null;
    let told = false;
    for (const n of this.nests) {
      if (!n.found && FOW.explored(n.x, n.z)) {
        n.found = true;
        if (!told && g.simT > 3 && !g.wild) { told = true; g.ui.toast(`Phát hiện tổ trứng ${DINOS[n.sp].name} — ${g.ui.where(n.x, n.z)}. Xem ở tab Khám phá.`, 'good'); }
      }
      if (n.brood) { this.incubate(n, dt); continue; }
      if (n.eggs >= n.max || g.wild) continue;
      n.regrow += dt;
      if (n.regrow > DAYLEN() * 2) { n.regrow = 0; n.eggs = Math.min(n.max, n.eggs + 1); this.nestVisual(n); }
    }
    // ấp trứng: các ô của trại ấp lần lượt nhận trứng
    const slots = this.slots();
    let used = 0;
    for (const egg of this.eggs) {
      if (used >= slots) break;
      used++;
      egg.t += dt / (SPEC[egg.sp].incubate * DAYLEN());
      if (egg.t >= 1) egg.hatch = true;
    }
    for (const egg of this.eggs.filter((x) => x.hatch)) {
      this.eggs.splice(this.eggs.indexOf(egg), 1);
      const h = this.freeHatchery() || g.campfire();
      const pet = this.spawn(egg.sp, h.x + 2, h.z + 2, { tame: true, age: 0, home: { x: h.x, z: h.z } });
      pet.petName = this.petNameFor(egg.sp);
      pet.role = SPEC[egg.sp].roles[0];
      this.seenOf(egg.sp).tamed++;
      g.ui.toast(`Trứng đã nở! Một con ${DINOS[egg.sp].name} non (đặt tên ${pet.petName}) — nó sẽ lớn và làm việc cho bộ lạc.`, 'good');
      g.floatText(h, 'Trứng nở!', '#ffd27a');
      g.audio?.event('birth');
    }
    // thú nuôi ăn mỗi ngày
    this.feedT = (this.feedT || 0) + dt;
    if (this.feedT > DAYLEN() * 0.5) {
      this.feedT = 0;
      for (const e of this.list) {
        if (!e.tame || !e.alive) continue;
        const S = SPEC[e.sp], need = Math.max(1, Math.round(S.L * (0.3 + 0.7 * e.age) * 0.5));
        const foods = S.kind === 'herb' ? ['berry', 'grain'] : S.kind === 'predator' ? ['meat', 'fish'] : ['fish', 'meat'];
        const k = foods.find((f) => g.res[f] >= need);
        if (k) { g.res[k] -= need; e.fed = 1; } else { e.fed = 0; if (!this.hungryWarn || g.simT - this.hungryWarn > 60) { this.hungryWarn = g.simT; g.ui.toast(`${this.label(e)} đang đói (cần ${foods.map((f) => g.resName(f).toLowerCase()).join(' hoặc ')}) — đói thì không chịu làm việc.`, 'bad'); } }
        if (e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + 1);
      }
    }
    this.defend();
  }
  petNameFor(sp) {
    const A = ['Bờm', 'Mít', 'Sấm', 'Tũn', 'Đốm', 'Vằn', 'Cốm', 'Gió', 'Nanh', 'Bão', 'Đá', 'Lửa', 'Mây', 'Cò', 'Mực'];
    return A[Math.floor(Math.random() * A.length)];
  }

  // ---------------- Chọn bằng cách chạm ----------------
  pick(cx, cy, cam, maxPx) {
    let best = null, bd = maxPx;
    for (const e of this.list) {
      if (!e.root.visible || !e.rig) continue;
      const d = DINOS[e.sp], h = d.hip * d.scale * GAME_SCALE * kOf(e);
      this.v3.set(e.pos.x, e.pos.y + h * 0.8, e.pos.z).project(cam);
      if (this.v3.z > 1) continue;
      const sx = (this.v3.x + 1) / 2 * innerWidth, sy = (1 - this.v3.y) / 2 * innerHeight;
      // con to: vùng chạm rộng hơn theo khoảng cách nhìn
      const dist = cam.position.distanceTo(e.pos), rad = Math.max(maxPx, (SPEC[e.sp].L * 0.35 * GAME_SCALE) / Math.max(1, dist) * innerHeight);
      const dd = Math.hypot(sx - cx, sy - cy);
      if (dd < rad && dd < bd + (rad - maxPx) * 0.5) { bd = dd; best = e; }
    }
    return best;
  }
  nestAt(p) {
    for (const n of this.nests) if (n.mesh.visible && Math.hypot(n.x - p.x, n.z - p.z) < 2.6) return n;
    return null;
  }

  // ---------------- Bảng thông tin ----------------
  sheet(o, esc) {
    const g = this.game;
    if (o.isNest) {
      if (!this.nests.includes(o)) return '';
      const S = SPEC[o.sp], d = DINOS[o.sp];
      const parents = this.list.filter((e) => e.alive && !e.tame && e.sp === o.sp && Math.hypot(e.x - o.x, e.z - o.z) < 35).length;
      return `<p class="note">Tổ của ${d.name} (${FAMILY[d.family]}). Trứng nở trong Trại ấp trứng sau khoảng ${S.incubate.toFixed(1)} ngày; con non lớn hẳn sau ${S.grow.toFixed(1)} ngày.</p>
        <div class="kv"><dt>Số trứng</dt><dd>${Math.floor(o.eggs)}/${o.max}</dd><dt>Bố mẹ gần tổ</dt><dd>${parents ? parents + ' con' + (S.kind === 'predator' || S.temper === 'defend' ? ' — sẽ tấn công kẻ trộm trứng!' : ' (nhút nhát)') : 'Không thấy'}</dd>
        <dt>Trứng trong làng</dt><dd>${this.eggs.length} quả · Trại ấp: ${this.slots()} ô</dd></div>
        <div class="row" style="margin-top:10px"><button class="btn ok big" style="flex:1" data-act="dinoegg" ${o.eggs < 1 ? 'disabled' : ''}>Cử người lấy trứng</button></div>
        ${this.hatcheries().length ? '' : '<p class="note">Chưa có Trại ấp trứng: trứng vẫn được giữ trong làng nhưng không nở. Xây ở tab Xây dựng.</p>'}`;
    }
    const e = o;
    if (!this.list.includes(e)) return '';
    const S = SPEC[e.sp], d = DINOS[e.sp];
    const bar = (n, cls = 'hp') => `<div class="meter ${cls}"><i style="width:${Math.max(0, Math.min(100, n))}%"></i></div>`;
    const len = (S.L * kOf(e)).toFixed(1);
    let h = `<div class="kv"><dt>Loài</dt><dd>${d.name} · ${FAMILY[d.family]}</dd><dt>Thức ăn</dt><dd>${DIET[d.diet]}</dd>
      <dt>Dài</dt><dd>${len} m${d.span ? ` · sải cánh ${d.span} m` : ''}</dd><dt>Sức khoẻ</dt><dd>${bar(e.hp / e.maxHp * 100)}</dd>`;
    if (e.dead) return h + '<dt>Trạng thái</dt><dd>Đã chết</dd></div>';
    if (e.tame) {
      h += this.statsHtml(e);
      h += `<dt>Lớn</dt><dd>${bar(e.age * 100, 'food')}${e.age < 0.5 ? '<small>Lớn được nửa thì mới làm việc</small>' : ''}</dd><dt>Đói no</dt><dd>${e.fed ? 'No' : 'Đói — không chịu làm'}</dd>
        <dt>Việc</dt><dd>${ROLES[e.role]?.name || 'Nghỉ'}</dd></div><!--split--><div class="sec">Giao việc</div><div class="row" style="flex-wrap:wrap">`;
      for (const r of [...S.roles, 'rest']) h += `<button class="btn ${e.role === r ? 'ok' : ''}" data-act="dinorole" data-r="${r}">${ROLES[r].name}</button>`;
      h += `</div><p class="note">${ROLES[e.role]?.desc || ''}</p><div class="row" style="margin-top:8px"><button class="btn ok" style="flex:1" data-act="fpv">Cưỡi (góc nhìn thứ nhất)</button></div><div class="row" style="margin-top:6px"><button class="btn" style="flex:1" data-act="dinofollow">Theo dõi</button><button class="btn bad" style="flex:1" data-act="dinofree">Thả về rừng</button></div>`;
      return h;
    }
    if (e.foe) h += `<dt>Chủ</dt><dd>${e.foe.name} — khủng long chiến, đánh người và thú nuôi của làng</dd>`;
    if (e.foe && e.mode === 'guard') h += `<dt>Mẹo</dt><dd>Phá được trại thì con này sẽ quy phục bộ lạc mình</dd>`;
    const temper = S.kind === 'predator' ? 'Săn mồi — nguy hiểm' : S.kind === 'flyer' ? 'Bay lượn, nhát người' : S.temper === 'defend' ? 'Hiền nhưng sẽ chống trả quyết liệt' : 'Nhút nhát, dễ bỏ chạy';
    h += this.statsHtml(e);
    h += `<dt>Tính khí</dt><dd>${temper}</dd><dt>Hạ được</dt><dd>${S.meat} thịt, ${S.hide} da, ${S.bone} xương${S.kind === 'predator' && S.L >= 9 ? ', 1 đá quý' : ''}</dd>${e.hunters ? `<dt>Đang bị săn</dt><dd>${e.hunters} người</dd>` : ''}</div><!--split-->
      <div class="row" style="margin-top:10px"><button class="btn bad big" style="flex:1" data-act="dinohunt">Săn!</button><button class="btn" data-act="dinofollow">Theo dõi</button></div>
      ${e.foe ? '' : '<div class="row" style="margin-top:6px"><button class="btn ok" style="flex:1" data-act="dinoavatar">Hoá thân thành con này</button></div>'}
      <p class="note">Gọi thợ săn và chiến binh gần nhất (tối đa 8) vây đánh. Vũ khí tốt ở Lò rèn giúp hạ nhanh hơn, giáp giúp chịu đòn. Muốn nuôi: tìm tổ trứng của loài này gần đàn của chúng.</p>`;
    return h;
  }
  // chỉ số chiến đấu: so với một con khủng long cỡ T-rex để người chơi dễ hình dung
  statsHtml(e) {
    const S = SPEC[e.sp], k = kOf(e), L = S.L * k;
    const atk = S.W * 0.32 * L ** 1.5, mass = S.mass * k ** 3;
    const kg = mass >= 1 ? `${mass.toFixed(mass < 10 ? 1 : 0)} tấn` : `${Math.max(1, Math.round(mass * 1000))} kg`;
    const run = S.run * (e.tame ? 0.6 + 0.4 * k : 1) * 3.6;
    const arm = S.armor < 1 ? ` · giáp chặn ${Math.round((1 - S.armor) * 100)}%` : '';
    return `<dt>Nặng</dt><dd>${kg}</dd><dt>Sát thương</dt><dd>${atk.toFixed(atk < 10 ? 1 : 0)} / đòn · ${(1 / S.cd).toFixed(1)} đòn/giây${arm}</dd><dt>Chạy</dt><dd>${Math.round(run)} km/h</dd><dt>Máu</dt><dd>${Math.ceil(e.hp)}/${e.maxHp}</dd>`;
  }
  hatcheryBlock(b) {
    const g = this.game, slots = this.slots();
    let h = `<div class="sec">Trứng đang ấp (${Math.min(slots, this.eggs.length)}/${slots} ô)</div>`;
    if (!this.eggs.length) h += '<p class="note">Chưa có trứng. Tìm tổ trứng khủng long ngoài hoang dã (gần các đàn), chạm vào tổ → “Cử người lấy trứng”.</p>';
    this.eggs.forEach((egg, i) => {
      h += `<div class="item"><div class="grow"><b>${DINOS[egg.sp].name}</b>${i < slots ? `<div class="meter food"><i style="width:${Math.round(egg.t * 100)}%"></i></div>` : '<small>Chờ ô trống</small>'}</div></div>`;
    });
    const pets = this.list.filter((e) => e.tame && e.alive);
    if (pets.length) {
      h += `<div class="sec">Khủng long của bộ lạc (${pets.length})</div>`;
      for (const p of pets) h += `<div class="item"><div class="grow"><b>${p.petName}</b><small>${DINOS[p.sp].name} · ${ROLES[p.role]?.name || 'Nghỉ'}${p.age < 1 ? ` · lớn ${Math.round(p.age * 100)}%` : ''}${p.fed ? '' : ' · đói'}</small></div><button class="btn" data-act="dinosel" data-id="${p.uid}">Xem</button></div>`;
    }
    return h;
  }
  dex() {
    const g = this.game;
    const rows = DINO_IDS.map((id) => {
      const d = DINOS[id], s = this.seen[id], S = SPEC[id];
      if (!s) return `<div class="item"><div class="grow"><b>???</b><small>${FAMILY[d.family]} · chưa gặp</small></div></div>`;
      return `<div class="item"><div class="grow"><b>${d.name}</b><small>${FAMILY[d.family]} · ${DIET[d.diet]} · dài ${S.L} m${d.span ? `, sải cánh ${d.span} m` : ''} · đã hạ ${s.kills} · đã nuôi ${s.tamed}</small></div></div>`;
    });
    const found = Object.keys(this.seen).length;
    g.ui.modal(`Bách khoa khủng long (${found}/${DINO_IDS.length})`, `<p class="note">Loài sẽ hiện tên khi dân làng nhìn thấy. Đi khám phá xa hơn để gặp các loài lớn: khủng long cổ dài sống ở đồng trống xa làng, khủng long bạo chúa ở vùng hoang dã sâu.</p><div class="list" style="max-height:55vh;overflow:auto">${rows.join('')}</div>`);
  }
  act(a, d, sel) {
    const g = this.game;
    switch (a) {
      case 'dinohunt': if (sel?.isDino) this.huntParty(sel); g.ui.refreshSheet(); return true;
      case 'dinofollow': if (sel?.isDino) { g.rig.follow = sel.pos; g.rig.goalDist = 18 + SPEC[sel.sp].L * 1.5; g.ui.closeSheet(); } return true;
      case 'dinoegg': if (sel?.isNest) this.stealEgg(sel); g.ui.refreshSheet(); return true;
      case 'dinorole': if (sel?.tame) { sel.role = d.r; sel.leg = null; sel.goal = null; sel.prey = null; sel.carry = null; sel.target = null; g.ui.toast(`${this.label(sel)}: ${ROLES[d.r].name}`); } g.ui.refreshSheet(); return true;
      case 'dinofree': if (sel?.tame) g.ui.confirm(`Thả ${this.label(sel)} về rừng?`, 'Nó sẽ trở lại hoang dã.', () => { sel.tame = false; sel.role = null; sel.home = { x: sel.x * 3, z: sel.z * 3 }; g.select(null); }); return true;
      case 'dinosel': { const p = this.list.find((e) => e.uid === +d.id); if (p) { g.rig.focus(p.x, p.z, 26); g.select(p); } return true; }
      case 'dinodex': this.dex(); return true;
      case 'dinoavatar': if (sel?.isDino) g.avatar.enter(sel); return true;
      case 'avpick': g.ui.closeSheet(); g.avatar.picker(); return true;
    }
    return false;
  }

  // ---------------- Lưu / tải ----------------
  serialize() {
    return {
      d: this.list.filter((e) => e.alive && !e.raider && !e.foe).map((e) => (e.tame
        ? [e.sp, +e.x.toFixed(1), +e.z.toFixed(1), +e.hp.toFixed(1), 1, e.role, +e.age.toFixed(3), e.petName, e.uid, e.fed]
        : [e.sp, +e.x.toFixed(1), +e.z.toFixed(1), +e.hp.toFixed(1), 0, +e.home.x.toFixed(0), +e.home.z.toFixed(0)])),
      n: this.nests.map((n) => [n.sp, +n.x.toFixed(1), +n.z.toFixed(1), Math.floor(n.eggs), n.found ? 1 : 0]),
      e: this.eggs.map((x) => [x.sp, +x.t.toFixed(3)]),
      s: this.seen,
    };
  }
  load(s) {
    this.clearAll();
    if (!s) return this.populate();
    for (const r of s.d || []) {
      if (!DINOS[r[0]]) continue;
      if (r[4]) this.spawn(r[0], r[1], r[2], { hp: r[3], tame: true, role: r[5], age: r[6], petName: r[7], uid: r[8], fed: r[9] ?? 1 });
      else this.spawn(r[0], r[1], r[2], { hp: r[3], home: { x: r[5] ?? r[1], z: r[6] ?? r[2] } });
    }
    for (const n of s.n || []) if (DINOS[n[0]]) { const o = this.addNest(n[0], n[1], n[2], n[3]); if (o) o.found = !!n[4]; }
    this.eggs = (s.e || []).filter((x) => DINOS[x[0]]).map((x) => ({ sp: x[0], t: x[1] }));
    this.seen = s.s || {};
    if (this.wildCount() < this.target * 0.6) this.populate();
  }
}
