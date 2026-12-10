// Âm thanh đường phố tổng hợp bằng WebAudio (không tải tệp nào):
// - Nền máy xe: tiếng ù động cơ xe máy / ô tô, to nhỏ theo số xe gần và tốc độ của chúng.
// - Còi: xe máy (bíp bíp cao), ô tô (hai tông trầm), xe buýt (tông thấp, dài); có vị trí trái / phải và nhỏ dần theo khoảng cách.
// - Tiếng người: rì rầm của đám đông gần đó.
// Trình duyệt chỉ cho phát âm thanh sau thao tác đầu tiên của người chơi (chạm / bấm / phím).
const HORN = {
  moto: { f: [430, 540], type: 'square', lp: 2600, gain: 0.16 },
  car: { f: [350, 440], type: 'sawtooth', lp: 1700, gain: 0.2 },
  truck: { f: [250, 315], type: 'sawtooth', lp: 1300, gain: 0.24 },
  bus: { f: [210, 265], type: 'sawtooth', lp: 1200, gain: 0.26 },
};

export class StreetAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.vol = 0.8;
    this.active = 0;          // số còi đang kêu
    this.stats = { horns: 0, played: 0 };
    const start = () => this.start();
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, start, { once: true, capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else if (!this.muted) this.ctx.resume();
    });
  }

  start() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : this.vol;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    // tạp âm nâu dùng chung (2 s, lặp)
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    this.noise = buf;
    // ---- nền máy xe: tạp âm lọc thấp + hai dao động răng cưa lệch nhau (tiếng nổ xe máy)
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    this.engLP = ctx.createBiquadFilter(); this.engLP.type = 'lowpass'; this.engLP.frequency.value = 400;
    this.engG = ctx.createGain(); this.engG.gain.value = 0;
    src.connect(this.engLP).connect(this.engG).connect(this.master);
    src.start();
    this.osc = [];
    const oLP = ctx.createBiquadFilter(); oLP.type = 'lowpass'; oLP.frequency.value = 260;
    this.oscG = ctx.createGain(); this.oscG.gain.value = 0;
    for (const f of [52, 57.5, 71]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      o.connect(oLP); o.start(); this.osc.push(o);
    }
    oLP.connect(this.oscG).connect(this.master);
    // ---- tiếng người rì rầm: tạp âm qua lọc dải giọng nói, điều biên chậm
    const s2 = ctx.createBufferSource(); s2.buffer = buf; s2.loop = true; s2.playbackRate.value = 1.7;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 1.4;
    this.talkG = ctx.createGain(); this.talkG.gain.value = 0;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 3.1;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.35;
    const am = ctx.createGain(); am.gain.value = 0.65;
    lfo.connect(lfoG).connect(am.gain); lfo.start();
    s2.connect(bp).connect(am).connect(this.talkG).connect(this.master);
    s2.start();
  }

  setMuted(m) {
    this.muted = m;
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(m ? 0 : this.vol, this.ctx.currentTime, 0.1);
  }

  // còi ở (x, z): kind = moto / car / truck / bus, beeps = số tiếng
  horn(x, z, kind, beeps = 1, long = false) {
    this.stats.horns++;
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running' || !this.L) return false;
    const dx = x - this.L.x, dz = z - this.L.z, dist = Math.hypot(dx, dz);
    if (dist > 90 || this.active >= 4) return false;
    const H = HORN[kind] || HORN.car;
    const att = H.gain / (1 + dist / 9);
    if (att < 0.004) return false;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.max(-0.9, Math.min(0.9, (dx * this.L.rx + dz * this.L.rz) / Math.max(4, dist)));
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = H.lp * (dist > 40 ? 0.6 : 1);
    const g = ctx.createGain(); g.gain.value = 0;
    const out = pan ? (lp.connect(g).connect(pan).connect(this.master), g) : (lp.connect(g).connect(this.master), g);
    const t0 = ctx.currentTime + 0.01, on = long ? 0.55 : kind === 'moto' ? 0.13 : 0.22, off = 0.09;
    const jit = 0.97 + Math.random() * 0.06;
    const os = H.f.map((f) => { const o = ctx.createOscillator(); o.type = H.type; o.frequency.value = f * jit; o.connect(lp); return o; });
    for (let k = 0; k < beeps; k++) {
      const a = t0 + k * (on + off);
      g.gain.setValueAtTime(0, a);
      g.gain.linearRampToValueAtTime(att, a + 0.015);
      g.gain.setValueAtTime(att, a + on - 0.02);
      g.gain.linearRampToValueAtTime(0, a + on);
    }
    const end = t0 + beeps * (on + off);
    for (const o of os) { o.start(t0); o.stop(end); }
    this.active++; this.stats.played++;
    os[0].onended = () => { this.active--; lp.disconnect(); out.disconnect(); pan?.disconnect(); };
    return true;
  }

  // tiếng va chạm (xe đâm tường / đâm xe): tạp âm ngắn lọc thấp, mạnh theo lực va
  thud(x, z, power = 1) {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running' || !this.L || !this.noise) return;
    const d = Math.hypot(x - this.L.x, z - this.L.z), att = Math.min(0.9, 0.25 * power) / (1 + d / 8);
    if (att < 0.01) return;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.playbackRate.value = 0.6 + Math.random() * 0.3;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500 + power * 250;
    const g = ctx.createGain(); const t = ctx.currentTime;
    g.gain.setValueAtTime(att, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35 + power * 0.08);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t, Math.random()); src.stop(t + 0.6 + power * 0.1);
    src.onended = () => { lp.disconnect(); g.disconnect(); };
  }

  // mỗi khung: vị trí người nghe (camera), xe và người quanh đó
  update(dt, { camera, vehicles, peds, rain = 0 }) {
    // hướng phải của camera để đặt trái / phải
    const e = camera.matrixWorld.elements;
    this.L = { x: camera.position.x, z: camera.position.z, rx: e[0], rz: e[2] };
    const ctx = this.ctx;
    if (!ctx) return;
    let eng = 0, sp = 0, n = 0;
    for (const V of vehicles) {
      if (V.loading) continue;
      const d = Math.hypot(V.x - this.L.x, V.z - this.L.z);
      if (d > 70) continue;
      const w = 1 / (1 + d / 7) * (V.kind === 'moto' ? 1 : V.kind === 'bus' || V.kind === 'truck' ? 1.8 : 1.2);
      eng += w * (0.35 + Math.min(1, V.v / 9)); sp += V.v * w; n += w;
    }
    const vAvg = n ? sp / n : 0;
    const t = ctx.currentTime;
    this.engG.gain.setTargetAtTime(Math.min(0.5, eng * 0.09), t, 0.4);
    this.engLP.frequency.setTargetAtTime(260 + vAvg * 70, t, 0.5);
    this.oscG.gain.setTargetAtTime(Math.min(0.12, eng * 0.022), t, 0.4);
    for (let k = 0; k < this.osc.length; k++) this.osc[k].frequency.setTargetAtTime([52, 57.5, 71][k] * (1 + vAvg * 0.05), t, 0.6);
    let talk = 0;
    for (const P of peds) {
      if (P.loading || P.dead) continue;
      const d = Math.hypot(P.x - this.L.x, P.z - this.L.z);
      if (d < 30) talk += 1 / (1 + d / 4);
    }
    this.talkG.gain.setTargetAtTime(Math.min(0.09, talk * 0.012) * (1 - rain * 0.6), t, 0.8);
    this.level = { engine: +eng.toFixed(2), talk: +talk.toFixed(2), vAvg: +vAvg.toFixed(1) };
  }
}
