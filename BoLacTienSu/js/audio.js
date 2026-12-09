// Âm thanh của game, tổng hợp hoàn toàn bằng Web Audio (không cần file âm thanh):
// nhạc nền bộ lạc tự sáng tác theo ngày/đêm và thời kỳ, âm thanh môi trường (gió, sông, thác, mưa, sấm, chim, dế, lửa, sói)
// và tiếng làm việc của dân (chặt cây, đào đá, xây, hái, múc nước) theo vị trí camera.
import * as THREE from 'three';
import { WATERFALL } from './world.js';

const SCALE = [0, 3, 5, 7, 10];             // ngũ cung thứ
const ROOT = 146.83;                          // nốt Rê
const hz = (deg, oct = 0) => {
  const n = SCALE.length, o = Math.floor(deg / n) + oct, d = ((deg % n) + n) % n;
  return ROOT * Math.pow(2, o + SCALE[d] / 12);
};
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const _v = new THREE.Vector3();

// Mẫu trống 16 phách: 1 = trống trầm, 2 = gõ cao, 3 = lắc
const DAY_DRUMS = [
  [1, 0, 3, 0, 2, 0, 3, 1, 1, 0, 3, 0, 2, 0, 3, 3],
  [1, 0, 0, 2, 0, 0, 1, 0, 1, 0, 2, 0, 3, 2, 3, 0],
  [1, 3, 0, 1, 2, 0, 3, 0, 1, 3, 0, 1, 2, 3, 2, 3],
];
const NIGHT_DRUMS = [
  [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
  [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
];

export class GameAudio {
  constructor(game) {
    this.g = game;
    this.musicVol = game.settings.music ?? 0.6;
    this.sfxVol = game.settings.sfx ?? 0.8;
    this.ctx = null;
    this.lastEvt = 0;
    this.voices = 0;
    this.envT = 0;
    const unlock = () => this.unlock();
    for (const e of ['pointerdown', 'touchend', 'keydown']) addEventListener(e, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
    });
  }

  // iPhone chỉ cho phát âm thanh sau lần chạm đầu tiên
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      // phát cả khi gạt công tắc im lặng trên iPhone (Safari 16.4+)
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* */ }
      try { this.ctx = new AC({ latencyHint: 'playback' }); } catch (e) { return; }
      this.build();
    }
    if (this.ctx.state !== 'running' && !document.hidden) {
      this.ctx.resume();
      const s = this.ctx.createBufferSource(); s.buffer = this.ctx.createBuffer(1, 1, 22050); s.connect(this.ctx.destination); s.start();
    }
  }
  get ready() { return this.ctx && this.ctx.state === 'running'; }

  build() {
    const c = this.ctx;
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 4; this.comp.attack.value = 0.005; this.comp.release.value = 0.2;
    this.comp.connect(c.destination);
    this.master = c.createGain(); this.master.connect(this.comp);
    this.musicBus = c.createGain(); this.musicBus.connect(this.master);
    this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
    this.ambBus = c.createGain(); this.ambBus.connect(this.master);
    // vang (tiếng vọng núi rừng)
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(2.6, 2.2);
    this.verbOut = c.createGain(); this.verbOut.gain.value = 0.55;
    this.verb.connect(this.verbOut); this.verbOut.connect(this.master);
    // đường gửi vào vang riêng cho từng nhóm để thanh âm lượng điều khiển cả tiếng vang
    this.sends = new Map([this.musicBus, this.sfxBus, this.ambBus].map((b) => { const s = c.createGain(); s.connect(this.verb); return [b, s]; }));
    this.applyVolume();
    // nhiễu trắng dùng chung
    const len = c.sampleRate * 2, nb = c.createBuffer(1, len, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    // nhiễu nâu cho gió, sấm
    const bb = c.createBuffer(1, len, c.sampleRate), bd = bb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = last * 3.5; }
    this.brown = bb;
    this.buildAmbience();
    // nhạc
    this.music = { next: c.currentTime + 0.3, step: 0, bar: 0, section: null, rest: 0 };
    this.timer = setInterval(() => this.schedule(), 60);
  }
  impulse(sec, decay) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }
  applyVolume() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.musicVol * this.musicVol * 0.55, t, 0.1);
    this.sfxBus.gain.setTargetAtTime(this.sfxVol * this.sfxVol * 0.9, t, 0.1);
    this.ambBus.gain.setTargetAtTime(this.sfxVol * this.sfxVol * 0.7, t, 0.1);
    for (const [b, s] of this.sends) s.gain.setTargetAtTime(b === this.musicBus ? this.musicVol * this.musicVol * 0.55 : this.sfxVol * this.sfxVol * 0.8, t, 0.1);
  }
  setVolume(kind, v, keep = true) {
    v = Math.max(0, Math.min(1, v));
    if (kind === 'music') this.musicVol = v; else this.sfxVol = v;
    if (keep) this.g.settings[kind] = v;
    this.applyVolume();
  }
  get muted() { return this.musicVol === 0 && this.sfxVol === 0; }
  toggleMute() {
    if (this.muted) { this.musicVol = this.saved?.[0] ?? 0.6; this.sfxVol = this.saved?.[1] ?? 0.8; }
    else { this.saved = [this.musicVol, this.sfxVol]; this.musicVol = 0; this.sfxVol = 0; }
    this.g.settings.music = this.musicVol; this.g.settings.sfx = this.sfxVol;
    this.applyVolume();
  }

  // ---------------- Lớp âm thanh môi trường liên tục ----------------
  loop(buf, type, freq, q, bus = this.ambBus) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = buf; s.loop = true;
    s.loopStart = Math.random(); s.loopEnd = s.loopStart + 0.99;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = 0;
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(0, Math.random());
    return { s, f, g };
  }
  buildAmbience() {
    this.wind = this.loop(this.brown, 'lowpass', 500, 0.7);
    this.river = this.loop(this.noise, 'bandpass', 900, 0.5);
    this.river2 = this.loop(this.noise, 'highpass', 2600, 0.3);
    this.fall = this.loop(this.brown, 'lowpass', 1200, 0.4);
    this.rainL = this.loop(this.noise, 'highpass', 1400, 0.4);
    this.rainLow = this.loop(this.brown, 'lowpass', 700, 0.4);
    this.fire = this.loop(this.brown, 'lowpass', 260, 0.6);
    this.amb = { birdT: 2, cricketT: 1, crackleT: 0, howlT: 8, thunderT: 30, waterT: 0, water: 0 };
  }
  set(node, v, tc = 0.6) { if (isFinite(v)) node.g.gain.setTargetAtTime(v, this.ctx.currentTime, tc); }

  // gọi mỗi khung hình
  update(dt) {
    if (!this.ready) return;
    const g = this.g, env = g.env, rig = g.rig, tg = rig.target, A = this.amb;
    const zoom = Math.max(0.2, Math.min(1, 34 / rig.dist));
    const day = 1 - env.night, rain = env.wBlend.rain;
    const playing = g.started && !g.paused;
    // gió: mạnh khi nhìn xa và khi mưa
    const gust = 0.5 + 0.5 * Math.sin(performance.now() * 0.00031) * Math.sin(performance.now() * 0.00077);
    this.set(this.wind, (0.05 + 0.18 * (1 - zoom) + rain * 0.12) * (0.6 + gust * 0.6), 1.2);
    this.wind.f.frequency.setTargetAtTime(300 + gust * 500 + rain * 300, this.ctx.currentTime, 1);
    // sông: lấy mẫu độ cao quanh tâm camera để biết có nước gần không
    A.waterT -= dt;
    if (A.waterT <= 0) {
      A.waterT = 0.4;
      let wet = 0, n = 0;
      for (const r of [0, 8, 16]) for (let k = 0; k < (r ? 8 : 1); k++) {
        const a = (k / 8) * Math.PI * 2, x = tg.x + Math.cos(a) * r, z = tg.z + Math.sin(a) * r;
        n++; if (g.world.h(x, z) < -0.25) wet += r === 0 ? 2 : r === 8 ? 1.2 : 0.6;
      }
      A.water = Math.min(1, wet / (n * 0.45));
    }
    this.set(this.river, A.water * 0.22 * (0.5 + zoom * 0.5), 0.8);
    this.set(this.river2, A.water * 0.05 * zoom, 0.8);
    const df = Math.hypot(tg.x - WATERFALL.x, tg.z - WATERFALL.z);
    this.set(this.fall, Math.max(0, 1 - df / 55) ** 2 * 0.55, 0.8);
    // mưa
    this.set(this.rainL, rain * 0.16, 1.5);
    this.set(this.rainLow, rain * 0.12, 1.5);
    // lửa trại
    const c = g.campfire ? g.campfire() : null;
    const dc = c ? Math.hypot(tg.x - c.x, tg.z - c.z) : 999;
    const near = Math.max(0, 1 - dc / 30) * zoom * (0.4 + env.night * 0.6);
    this.set(this.fire, near * 0.25, 0.5);
    A.crackleT -= dt;
    if (A.crackleT <= 0 && near > 0.05) { A.crackleT = rnd(0.05, 0.35); this.crackle(near); }
    // chim ban ngày, dế ban đêm
    A.birdT -= dt;
    if (A.birdT <= 0) { A.birdT = rnd(1.2, 5); if (day > 0.6 && rain < 0.3) this.bird(zoom * day); }
    A.cricketT -= dt;
    if (A.cricketT <= 0) { A.cricketT = rnd(0.4, 1.4); if (env.night > 0.5 && rain < 0.5) this.cricket(env.night); }
    // sói tru
    A.howlT -= dt;
    if (A.howlT <= 0) {
      A.howlT = rnd(14, 30);
      const w = playing ? g.wildlife.wolves() : [];
      if (w.length) this.howl(this.spatial(w[0].x, w[0].z, 120)?.pan ?? 0, 0.6);
    }
    // sấm khi mưa
    A.thunderT -= dt;
    if (A.thunderT <= 0) { A.thunderT = rnd(18, 50); if (env.weather === 'rain' && rain > 0.7) this.thunder(); }
  }

  // ---------------- Công cụ tạo tiếng ----------------
  out(pan = 0, bus = this.sfxBus, verb = 0) {
    const c = this.ctx, g = c.createGain();
    let head = g;
    if (c.createStereoPanner && pan) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); head = p; }
    head.connect(bus);
    if (verb) { const s = c.createGain(); s.gain.value = verb; head.connect(s); s.connect(this.sends.get(bus)); }
    return g;
  }
  adsr(gain, t, a, peak, dec) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(peak, t + a);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  osc(type, f, t, dur, dest, peak = 0.3, a = 0.005, f2) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    this.adsr(g, t, a, peak, dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + a + dur + 0.05);
    return o;
  }
  burst(t, dur, dest, type, freq, q, peak = 0.3, a = 0.002, buf = this.noise, f2) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buf; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    this.adsr(g, t, a, peak, dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + a + dur + 0.05);
  }

  // âm lượng & vị trí trái/phải của một điểm trên bản đồ so với camera
  spatial(x, z, range = 1) {
    const rig = this.g.rig, tg = rig.target;
    const R = (16 + rig.dist * 0.55) * range;
    const d = Math.hypot(x - tg.x, z - tg.z);
    if (d > R) return null;
    const zoom = Math.max(0.15, Math.min(1, 30 / rig.dist));
    _v.set(x, this.g.world.h(x, z), z).project(this.g.camera);
    return { vol: (1 - d / R) ** 2 * zoom, pan: Math.max(-1, Math.min(1, _v.x)) * 0.75 };
  }
  // giới hạn số tiếng cùng lúc để máy yếu không bị rè
  voice(dur) {
    if (this.voices >= 10) return false;
    this.voices++;
    setTimeout(() => this.voices--, dur * 1000);
    return true;
  }

  // ---------------- Tiếng làm việc của dân (theo vị trí) ----------------
  work(kind, x, z) {
    if (!this.ready || !this.g.started || this.sfxVol === 0) return;
    const s = this.spatial(x, z);
    if (!s || s.vol < 0.02 || !this.voice(0.4)) return;
    const t = this.ctx.currentTime + 0.01, v = s.vol, o = this.out(s.pan, this.sfxBus, 0.15);
    switch (kind) {
      case 'chop': // rìu bổ vào gỗ
        this.osc('sine', rnd(150, 190), t, 0.16, o, 0.5 * v, 0.002, 80);
        this.burst(t, 0.09, o, 'bandpass', rnd(500, 750), 1.5, 0.6 * v);
        break;
      case 'mine': { // cuốc đập đá: tiếng keng
        const f = rnd(1700, 2300);
        this.osc('triangle', f, t, 0.25, o, 0.16 * v, 0.001);
        this.osc('sine', f * 1.51, t, 0.14, o, 0.08 * v, 0.001);
        this.burst(t, 0.06, o, 'highpass', 2500, 0.7, 0.35 * v);
        break;
      }
      case 'build': // búa gỗ gõ cọc
        this.osc('sine', rnd(260, 340), t, 0.1, o, 0.4 * v, 0.002, 180);
        this.burst(t, 0.05, o, 'bandpass', 1300, 2, 0.4 * v);
        break;
      case 'gather': // lá cây xào xạc
        this.burst(t, 0.25, o, 'bandpass', rnd(2500, 4000), 0.8, 0.12 * v, 0.06);
        break;
      case 'farm': // cuốc đất
        this.burst(t, 0.12, o, 'lowpass', 700, 0.8, 0.35 * v, 0.004, this.brown);
        this.burst(t, 0.08, o, 'bandpass', 1800, 1, 0.12 * v);
        break;
      case 'fetch': // múc nước
        this.burst(t, 0.3, o, 'bandpass', 600, 3, 0.25 * v, 0.02, this.noise, 1800);
        this.osc('sine', 500, t + 0.05, 0.12, o, 0.08 * v, 0.005, 1100);
        break;
      case 'hunt': // phóng lao
        this.burst(t, 0.25, o, 'bandpass', 900, 1.2, 0.25 * v, 0.03, this.noise, 3000);
        break;
      case 'eat':
        this.burst(t, 0.05, o, 'bandpass', 2200, 1, 0.12 * v);
        break;
      case 'strike': case 'clash': { // vũ khí va chạm: gỗ / đá / kim loại tuỳ cấp rèn
        const metal = (this.g.gear?.weapon || 0) >= 3;
        if (metal) { const f = rnd(2400, 3200); this.osc('triangle', f, t, 0.3, o, 0.12 * v, 0.001); this.osc('sine', f * 1.37, t, 0.2, o, 0.06 * v, 0.001); }
        else this.osc('sine', rnd(180, 260), t, 0.1, o, 0.4 * v, 0.002, 110);
        this.burst(t, 0.07, o, 'bandpass', rnd(900, 1500), 1.2, 0.45 * v);
        break;
      }
      case 'drop': // đặt đồ vào kho
        this.osc('sine', rnd(220, 280), t, 0.12, o, 0.22 * v, 0.003, 150);
        this.burst(t, 0.06, o, 'lowpass', 900, 0.7, 0.2 * v);
        break;
    }
  }

  // ---------------- Tiếng môi trường ngắn ----------------
  crackle(v) {
    if (!this.voice(0.1)) return;
    const t = this.ctx.currentTime, o = this.out(rnd(-0.3, 0.3), this.ambBus);
    this.burst(t, rnd(0.01, 0.04), o, 'bandpass', rnd(1500, 5000), 1.2, rnd(0.1, 0.4) * v);
  }
  bird(v) {
    if (!this.voice(1)) return;
    const t = this.ctx.currentTime, o = this.out(rnd(-0.8, 0.8), this.ambBus, 0.3);
    const base = rnd(2200, 3800), n = Math.floor(rnd(2, 6)), kind = Math.random();
    for (let i = 0; i < n; i++) {
      const tt = t + i * rnd(0.09, 0.16);
      if (kind < 0.5) this.osc('sine', base, tt, 0.07, o, 0.05 * v, 0.01, base * rnd(1.2, 1.6));
      else this.osc('sine', base * 1.3, tt, 0.1, o, 0.045 * v, 0.01, base * 0.8);
    }
  }
  cricket(v) {
    if (!this.voice(0.4)) return;
    const t = this.ctx.currentTime, o = this.out(rnd(-0.9, 0.9), this.ambBus), f = rnd(4200, 4800);
    for (let i = 0; i < 3; i++) this.osc('sine', f, t + i * 0.055, 0.03, o, 0.025 * v, 0.004);
  }
  howl(pan = 0, v = 1) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime + 0.05, o = this.out(pan, this.ambBus, 0.9);
    for (const [det, dl] of [[1, 0], [1.26, 0.6]]) {
      const os = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(), lfo = c.createOscillator(), lg = c.createGain();
      os.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 3;
      const s = t + dl, base = 330 * det;
      os.frequency.setValueAtTime(base, s);
      os.frequency.linearRampToValueAtTime(base * 1.6, s + 0.6);
      os.frequency.linearRampToValueAtTime(base * 1.5, s + 1.8);
      os.frequency.linearRampToValueAtTime(base * 1.05, s + 2.6);
      lfo.frequency.value = 5.5; lg.gain.value = 6; lfo.connect(lg); lg.connect(os.frequency);
      g.gain.setValueAtTime(0.0001, s); g.gain.linearRampToValueAtTime(0.1 * v, s + 0.4); g.gain.setValueAtTime(0.1 * v, s + 1.8); g.gain.exponentialRampToValueAtTime(0.0001, s + 2.7);
      os.connect(f); f.connect(g); g.connect(o);
      os.start(s); lfo.start(s); os.stop(s + 2.8); lfo.stop(s + 2.8);
    }
  }
  // tiếng gầm: tiếng ồn trầm qua bộ lọc + dao động méo
  roar(t, dest, v = 1, pitch = 1) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(), sh = c.createWaveShaper();
    const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 4); }
    sh.curve = curve;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(70 * pitch, t); o.frequency.linearRampToValueAtTime(110 * pitch, t + 0.35); o.frequency.linearRampToValueAtTime(55 * pitch, t + 1.4);
    f.type = 'lowpass'; f.frequency.setValueAtTime(500 * pitch, t); f.frequency.linearRampToValueAtTime(1200 * pitch, t + 0.3); f.frequency.linearRampToValueAtTime(300 * pitch, t + 1.4); f.Q.value = 4;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.35 * v, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5 / pitch);
    o.connect(sh); sh.connect(f); f.connect(g); g.connect(dest);
    o.start(t); o.stop(t + 1.6);
    this.burst(t, 1.2 / pitch, dest, 'bandpass', 400 * pitch, 1.5, 0.5 * v, 0.1, this.brown);
  }
  // ---------------- Tiếng khủng long ----------------
  // type: roar (gầm), screech (rít), bellow (rống trầm), honk (kèn mũi), grunt (khịt), squawk (kêu chim), hurt, die, alarm
  // L: chiều dài (m) — con càng to giọng càng trầm, càng dài, càng vang xa
  dino(type, x, z, L = 4, force = false) {
    if (!this.ready || !this.g.started || this.sfxVol === 0) return;
    const s = this.spatial(x, z, 1.4 + Math.min(3, L / 5));
    if (!s && !force) return;
    const vol = force ? (typeof force === 'number' ? force : 1) : s.vol;
    if (!(vol >= 0.03) || !isFinite(L)) return;
    const size = Math.max(0.6, Math.min(30, L));
    const dur0 = { roar: 1.1 + size * 0.09, screech: 0.45 + size * 0.05, bellow: 1.6 + size * 0.06, honk: 1.0 + size * 0.04, grunt: 0.35 + size * 0.03, squawk: 0.5, hurt: 0.45 + size * 0.03, die: 1.4 + size * 0.06, alarm: 0.5 + size * 0.03 }[type] || 1;
    const dur = Math.min(3.4, dur0);
    if (!this.voice(Math.min(dur, 1.5))) return;
    const c = this.ctx, t = c.currentTime + 0.02, o = this.out(s && !force ? s.pan : 0, this.sfxBus, 0.25 + Math.min(0.5, size / 30));
    const v = Math.min(0.95, vol * (0.5 + Math.min(0.6, size / 20)));
    const f0 = 900 / Math.pow(size, 0.85); // tần số giọng: raptor ~300Hz, T-rex ~105Hz, cổ dài ~50Hz
    const dist = (amt) => { const sh = c.createWaveShaper(), cv = new Float32Array(512); for (let i = 0; i < 512; i++) { const xx = i / 256 - 1; cv[i] = Math.tanh(xx * amt); } sh.curve = cv; return sh; };
    // giọng chính: dao động răng cưa méo + bộ lọc formant + rung (độ khàn)
    const throat = (fa, fb, fc, form, q, rough, peak, d, wave = 'sawtooth', amt = 5) => {
      const os = c.createOscillator(), sh = dist(amt), f = c.createBiquadFilter(), f2 = c.createBiquadFilter(), g = c.createGain(), am = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      os.type = wave;
      os.frequency.setValueAtTime(fa, t); os.frequency.linearRampToValueAtTime(fb, t + d * 0.3); os.frequency.linearRampToValueAtTime(fc, t + d);
      f.type = 'lowpass'; f.frequency.setValueAtTime(form * 0.6, t); f.frequency.linearRampToValueAtTime(form, t + d * 0.25); f.frequency.linearRampToValueAtTime(form * 0.45, t + d); f.Q.value = q;
      f2.type = 'peaking'; f2.frequency.value = form * 1.8; f2.gain.value = 8; f2.Q.value = 2;
      lfo.frequency.value = rough; lg.gain.value = 0.45; am.gain.value = 0.6; lfo.connect(lg); lg.connect(am.gain);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + Math.min(0.25, d * 0.15)); g.gain.setValueAtTime(peak * 0.9, t + d * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      os.connect(sh); sh.connect(f); f.connect(f2); f2.connect(am); am.connect(g); g.connect(o);
      os.start(t); lfo.start(t); os.stop(t + d + 0.05); lfo.stop(t + d + 0.05);
    };
    const sub = (f, d, peak) => { this.osc('sine', f * 1.2, t, d, o, peak, Math.min(0.3, d * 0.2), f * 0.8); };
    const breath = (freq, q, d, peak, f2) => this.burst(t, d, o, 'bandpass', freq, q, peak, Math.min(0.2, d * 0.15), this.noise, f2);
    switch (type) {
      case 'roar':
        throat(f0 * 0.8, f0 * 1.25, f0 * 0.6, f0 * 7, 3, 22 + 300 / size, 0.32 * v, dur);
        throat(f0 * 1.51, f0 * 2.3, f0 * 1.1, f0 * 9, 2, 31, 0.12 * v, dur * 0.9, 'square', 3);
        breath(f0 * 6, 0.8, dur, 0.45 * v, f0 * 3);
        if (size >= 7) sub(Math.max(28, f0 * 0.5), dur, 0.5 * v);
        break;
      case 'screech':
        throat(f0 * 1.6, f0 * 2.6, f0 * 1.3, f0 * 10, 4, 45, 0.22 * v, dur, 'sawtooth', 8);
        breath(3200, 1.2, dur * 0.8, 0.3 * v, 1800);
        break;
      case 'bellow':
        throat(f0 * 0.9, f0 * 1.1, f0 * 0.7, f0 * 5, 5, 9, 0.3 * v, dur, 'sawtooth', 2.5);
        sub(Math.max(24, f0 * 0.5), dur * 1.1, 0.7 * v);
        breath(f0 * 4, 1, dur * 0.7, 0.2 * v);
        break;
      case 'honk': // khủng long mỏ vịt: kèn ống mũi, cộng hưởng rõ
        throat(f0 * 1.2, f0 * 1.35, f0 * 1.15, f0 * 4, 12, 6, 0.26 * v, dur, 'sawtooth', 1.5);
        throat(f0 * 2.4, f0 * 2.7, f0 * 2.3, f0 * 8, 10, 6, 0.08 * v, dur, 'triangle', 1.2);
        break;
      case 'grunt':
        throat(f0 * 1.1, f0 * 0.9, f0 * 0.7, f0 * 5, 3, 18, 0.28 * v, dur, 'sawtooth', 6);
        breath(f0 * 8, 0.7, dur * 0.6, 0.35 * v);
        break;
      case 'squawk':
        throat(700, 1100, 550, 2600, 6, 35, 0.16 * v, dur, 'sawtooth', 6);
        this.osc('square', 1300, t + 0.05, 0.12, o, 0.05 * v, 0.002, 900);
        break;
      case 'alarm':
        throat(f0 * 1.8, f0 * 2.4, f0 * 1.6, f0 * 8, 5, 25, 0.2 * v, dur, 'sawtooth', 5);
        break;
      case 'hurt':
        throat(f0 * 2.2, f0 * 2.8, f0 * 1.4, f0 * 9, 4, 40, 0.22 * v, dur, 'sawtooth', 7);
        break;
      case 'die':
        throat(f0 * 1.4, f0 * 1.2, f0 * 0.45, f0 * 6, 3, 14, 0.28 * v, dur, 'sawtooth', 4);
        if (size >= 6) { sub(Math.max(26, f0 * 0.6), dur, 0.4 * v); this.burst(t + dur * 0.8, 0.6, o, 'lowpass', 180, 0.7, 0.9 * v, 0.01, this.brown); }
        break;
    }
  }
  thunder() {
    const t = this.ctx.currentTime, o = this.out(rnd(-0.6, 0.6), this.ambBus, 0.8);
    this.burst(t, 0.15, o, 'lowpass', 2000, 0.5, 0.5, 0.005, this.noise);
    this.burst(t + 0.05, 3.5, o, 'lowpass', 300, 0.6, 1.2, 0.2, this.brown, 60);
  }

  // ---------------- Sự kiện trong game ----------------
  // chặn tiếng thông báo chung ngay sau một sự kiện có tiếng riêng
  mark() { this.lastEvt = this.ctx ? this.ctx.currentTime : 0; }
  event(name) {
    if (!this.ready || this.sfxVol === 0) return;
    const t = this.ctx.currentTime + 0.02, o = this.out(0, this.sfxBus, 0.35);
    if (name !== 'click' && name !== 'tab') this.mark();
    const wood = (f, tt, p = 0.3, d = 0.5) => { this.osc('sine', f, tt, d, o, p); this.osc('sine', f * 3.9, tt, d * 0.25, o, p * 0.25); };
    switch (name) {
      case 'click': this.osc('sine', 820, t, 0.05, o, 0.09, 0.002, 520); break;
      case 'tab': this.osc('triangle', 520, t, 0.07, o, 0.08, 0.002, 380); break;
      case 'good': wood(hz(7), t, 0.22, 0.5); wood(hz(9), t + 0.1, 0.22, 0.7); break;
      case 'bad':
        this.osc('sine', 120, t, 0.3, o, 0.45, 0.004, 70);
        this.osc('sine', 110, t + 0.18, 0.35, o, 0.4, 0.004, 60);
        break;
      case 'place': // đóng cọc móng
        this.osc('sine', 110, t, 0.3, o, 0.7, 0.003, 50);
        this.burst(t, 0.12, o, 'lowpass', 900, 0.7, 0.5, 0.003, this.brown);
        this.osc('sine', 300, t + 0.16, 0.1, o, 0.3, 0.002, 190);
        break;
      case 'built': // xây xong: trống + đàn đá đi lên
        this.drum(t, 0.8, o); this.drum(t + 0.22, 0.6, o);
        [5, 7, 9, 10].forEach((d, i) => wood(hz(d), t + 0.35 + i * 0.12, 0.25, 0.8));
        break;
      case 'quest': [5, 7, 8, 10, 12].forEach((d, i) => wood(hz(d), t + i * 0.09, 0.2, 0.9)); break;
      case 'birth': [10, 12, 14, 12, 15].forEach((d, i) => this.osc('sine', hz(d), t + i * 0.14, 1.2, o, 0.09, 0.01)); break;
      case 'death': // tù và trầm buồn
        this.horn(hz(2, -1), t, 1.4, o, 0.25); this.horn(hz(0, -1), t + 1.3, 2.2, o, 0.25);
        break;
      case 'era': // trống dồn + tù và
        for (let i = 0; i < 10; i++) this.drum(t + i * 0.09 * (1 - i * 0.04), 0.3 + i * 0.07, o);
        this.drum(t + 0.95, 1.2, o);
        this.horn(hz(0, -1), t + 0.95, 2.5, o, 0.3); this.horn(hz(2, -1), t + 0.95, 2.5, o, 0.18); this.horn(hz(5, -1), t + 1.6, 2, o, 0.2);
        if (this.g.era >= 2) this.gong(t + 0.95, o, 0.5);
        break;
      case 'dawn': this.horn(hz(0, -1), t, 1.2, o, 0.16); this.horn(hz(3, -1), t + 1.0, 1.8, o, 0.16); break;
      case 'wolf': this.howl(0.3, 1); break;
      case 'tiger': this.roar(t, o, 1); break;
      case 'leopard': this.roar(t, o, 0.6, 1.7); break;
      case 'bite': this.burst(t, 0.12, o, 'bandpass', 900, 1, 0.5); this.roar(t, o, 0.35, 2.2); break;
      case 'snake': this.burst(t, 1.1, o, 'highpass', 5000, 0.8, 0.22, 0.15); break;
      case 'discover': [0, 3, 7].forEach((d, i) => this.osc('triangle', hz(d, 1), t + i * 0.16, 1.2, o, 0.07, 0.01)); break;
      case 'warhorn': // tù và chiến + trống trận dồn dập
        this.horn(hz(0, -2), t, 1.8, o, 0.35); this.horn(hz(1, -2), t + 1.6, 2.2, o, 0.32);
        for (let i = 0; i < 12; i++) this.drum(t + 0.3 + i * 0.22, i % 3 === 0 ? 1.1 : 0.6, o);
        break;
      case 'enemydie': this.osc('sine', 160, t, 0.5, o, 0.3, 0.01, 70); this.burst(t, 0.2, o, 'lowpass', 600, 0.7, 0.3, 0.005, this.brown); break;
      case 'flap': for (let i = 0; i < 10; i++) this.burst(t + i * 0.05 + Math.random() * 0.03, 0.06, o, 'bandpass', rnd(900, 1600), 0.8, 0.12); break;
      case 'forge': // búa gõ đe
        for (let i = 0; i < 3; i++) { const f = rnd(2200, 2500); this.osc('triangle', f, t + i * 0.28, 0.5, o, 0.14, 0.001); this.osc('sine', f * 1.5, t + i * 0.28, 0.3, o, 0.06, 0.001); }
        this.burst(t + 0.9, 0.5, o, 'highpass', 3000, 0.7, 0.15, 0.02);
        break;
      case 'trade':
        for (let i = 0; i < 4; i++) this.osc('triangle', rnd(2500, 3500), t + i * 0.06, 0.1, o, 0.06, 0.001);
        wood(hz(7), t + 0.25, 0.2, 0.5);
        break;
    }
  }
  toastSfx(cls) {
    if (!this.ready || this.ctx.currentTime - this.lastEvt < 0.6) return;
    if (cls === 'good') this.event('good'); else if (cls === 'bad') this.event('bad');
  }

  // ---------------- Nhạc cụ ----------------
  drum(t, v, dest) { // trống da trầm
    this.osc('sine', 120, t, 0.45, dest, 0.7 * v, 0.003, 52);
    this.burst(t, 0.04, dest, 'lowpass', 1500, 0.7, 0.35 * v);
  }
  tak(t, v, dest) { // gõ thanh tre
    this.osc('sine', 680, t, 0.06, dest, 0.18 * v, 0.001, 420);
    this.burst(t, 0.03, dest, 'bandpass', 2200, 2, 0.25 * v);
  }
  shaker(t, v, dest) { this.burst(t, 0.07, dest, 'highpass', 6000, 0.7, 0.1 * v, 0.015); }
  litho(f, t, v, dest, dur = 0.9) { // đàn đá
    this.osc('sine', f, t, dur, dest, 0.22 * v, 0.003);
    this.osc('sine', f * 2.76, t, dur * 0.3, dest, 0.07 * v, 0.002);
    this.osc('sine', f * 5.4, t, dur * 0.12, dest, 0.03 * v, 0.001);
  }
  flute(f, t, dur, v, dest) { // sáo trúc: rung nhẹ + hơi thổi
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(f * 0.985, t); o.frequency.linearRampToValueAtTime(f, t + 0.06);
    lfo.frequency.value = 5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.012, t + dur * 0.6);
    lfo.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11 * v, t + 0.08);
    g.gain.setValueAtTime(0.1 * v, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.25);
    o.connect(g); g.connect(dest);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.3); lfo.stop(t + dur + 0.3);
    this.burst(t, 0.12, dest, 'bandpass', f * 2, 2, 0.05 * v, 0.03);
  }
  horn(f, t, dur, dest, v) { // tù và sừng
    const c = this.ctx, o = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.97, t); o.frequency.linearRampToValueAtTime(f, t + 0.15);
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(300, t); fl.frequency.linearRampToValueAtTime(900, t + 0.3); fl.frequency.linearRampToValueAtTime(500, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.2); g.gain.setValueAtTime(v * 0.8, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl); fl.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }
  drone(f, t, dur, dest, v) { // tiếng ù trầm nền
    const c = this.ctx, fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass'; fl.frequency.value = 260; fl.Q.value = 2;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    for (const d of [1, 1.004, 1.5]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * d;
      o.connect(fl); o.start(t); o.stop(t + dur + 0.05);
    }
    fl.connect(g); g.connect(dest);
  }
  gong(t, dest, v) { // chiêng đồng (thời kỳ đồ đồng trở đi)
    for (const [r, a, d] of [[1, 0.2, 3], [2.4, 0.08, 2], [3.6, 0.05, 1.4], [5.1, 0.03, 0.9]]) this.osc('sine', 98 * r, t, d, dest, a * v, 0.01);
  }

  // ---------------- Nhạc nền tự sáng tác ----------------
  // Mỗi đoạn 4 ô nhịp: chọn tâm trạng (ngày / đêm / mưa), tiết tấu trống và một mô-típ giai điệu
  // rồi phát theo cấu trúc hỏi–đáp A A' B A''. Giữa các đoạn có lúc nghỉ để chỉ còn tiếng thiên nhiên.
  newSection() {
    const g = this.g, env = g.env, era = g.era || 0;
    const night = env.night > 0.5 || !g.started, rain = env.weather === 'rain';
    const mood = night ? 'night' : rain ? 'rain' : 'day';
    const bpm = mood === 'day' ? 84 + era * 4 : mood === 'rain' ? 72 : 60;
    const motif = (len, dense) => {
      const m = new Array(16).fill(null);
      let d = Math.floor(rnd(4, 8));
      for (let i = 0; i < len; i++) {
        if (Math.random() < dense) { m[i] = d; d += pick([-2, -1, -1, 1, 1, 2, 0]); d = Math.max(2, Math.min(11, d)); }
      }
      m[0] = m[0] ?? d;
      return m;
    };
    const dense = mood === 'day' ? 0.55 : 0.3;
    const A = motif(16, dense), B = motif(16, dense);
    const A2 = A.slice(); for (let i = 12; i < 16; i++) A2[i] = Math.random() < 0.5 ? null : (A[i] ?? 5) + pick([-1, 1]);
    const A3 = A.slice(); A3[12] = 5; for (let i = 13; i < 16; i++) A3[i] = null;
    return {
      mood, bpm, era,
      drums: pick(mood === 'night' ? NIGHT_DRUMS : DAY_DRUMS),
      bars: [A, A2, B, A3],
      lead: mood === 'night' ? 'flute' : mood === 'rain' ? (Math.random() < 0.5 ? 'flute' : 'litho') : (Math.random() < 0.7 ? 'litho' : 'flute'),
      drumsOn: mood !== 'night' || Math.random() < 0.6,
      bass: [0, 0, 3, 0].map((d) => d + pick([0, 0, 2])),
    };
  }
  schedule() {
    if (!this.ready) return;
    const c = this.ctx, M = this.music;
    if (M.next < c.currentTime - 0.5) M.next = c.currentTime + 0.05; // sau khi app bị tạm dừng
    while (M.next < c.currentTime + 0.25) {
      if (M.step === 0 && M.bar === 0) {
        if (M.rest > 0) { M.rest--; M.next += 2.4; continue; }
        M.section = this.newSection();
      }
      if (this.musicVol > 0) this.playStep(M.section, M.bar, M.step, M.next);
      M.next += 60 / M.section.bpm / 4;
      if (++M.step >= 16) {
        M.step = 0;
        if (++M.bar >= 4) { M.bar = 0; M.sectionCount = (M.sectionCount || 0) + 1; if (Math.random() < 0.35) M.rest = Math.floor(rnd(2, 6)); }
      }
    }
  }
  playStep(S, bar, step, t) {
    const o = this.musicOut || (this.musicOut = this.out(0, this.musicBus, 0.6));
    const beat = 60 / S.bpm, era = S.era;
    // nền
    if (step === 0 && (S.mood !== 'day' || bar === 0)) {
      const len = S.mood === 'day' ? beat * 16 : beat * 4;
      this.drone(hz(S.bass[bar], -2), t, len, o, S.mood === 'night' ? 0.05 : 0.035);
    }
    if (S.mood === 'day' && step === 0 && era >= 2 && bar === 0) this.gong(t, o, 0.35);
    if (S.mood === 'day' && step === 0 && era >= 3 && bar === 2) this.horn(hz(S.bass[bar], -1), t, beat * 3, o, 0.07);
    // trống
    if (S.drumsOn) {
      const d = S.drums[step], v = S.mood === 'rain' ? 0.5 : 0.75;
      if (d === 1) this.drum(t, v * (step === 0 ? 1 : 0.75), o);
      else if (d === 2 && (era >= 1 || S.mood === 'day')) this.tak(t, v, o);
      else if (d === 3 && S.mood === 'day') this.shaker(t, v, o);
    }
    // giai điệu
    const n = S.bars[bar][step];
    if (n == null) return;
    if (S.lead === 'flute') {
      if (step % 2) return; // sáo chơi nốt dài hơn
      let len = 2; while (step + len < 16 && S.bars[bar][step + len] == null && len < 8) len += 2;
      this.flute(hz(n), t, beat * len / 4 * 0.95, S.mood === 'night' ? 0.8 : 1, o);
    } else {
      this.litho(hz(n), t, 0.9, o);
      if (era >= 1 && step % 4 === 0 && Math.random() < 0.3) this.litho(hz(n - 5), t, 0.5, o, 1.2);
    }
  }
}
