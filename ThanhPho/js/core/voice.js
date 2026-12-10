// Tiếng người khi ẩu đả: chửi bới, kêu la, tiếng đấm / đá trúng, tiếng "hự".
// Hai cách nói (không tải tệp âm thanh nào):
//  - Máy có giọng đọc tiếng Việt (iPhone, Android, Windows, Chrome có mạng…): đọc đúng câu trong bong bóng thoại.
//  - Không có: "giả giọng" tổng hợp bằng WebAudio — mỗi chữ một âm tiết, nguyên âm lấy formant theo chữ cái,
//    cao độ đi theo dấu thanh (sắc lên, huyền xuống, hỏi trũng, ngã gãy, nặng tụt) nên nghe ra nhịp tiếng Việt;
//    giận thì giọng cao, gắt, nhanh, khàn (méo tiếng).
// Chế độ: 'auto' (ưu tiên giọng đọc) | 'babble' (chỉ giả giọng) | 'off'.

// formant (F1, F2, F3) của các nguyên âm tiếng Việt (Hz, giọng nam; nữ nhân ~1,15)
const VOW = {
  a: [800, 1300, 2600], ă: [760, 1350, 2600], â: [600, 1350, 2500], e: [600, 1900, 2600], ê: [430, 2100, 2800],
  i: [300, 2300, 3000], y: [300, 2300, 3000], o: [520, 880, 2500], ô: [430, 820, 2450], ơ: [520, 1300, 2500],
  u: [330, 800, 2300], ư: [350, 1350, 2400],
};

// tách chữ: nguyên âm chính + dấu thanh + phụ âm đầu
function parseWord(w) {
  const d = w.toLowerCase().normalize('NFD');
  let tone = 0;
  if (d.includes('́')) tone = 1;          // sắc
  else if (d.includes('̀')) tone = 2;     // huyền
  else if (d.includes('̉')) tone = 3;     // hỏi
  else if (d.includes('̃')) tone = 4;     // ngã
  else if (d.includes('̣')) tone = 5;     // nặng
  // bỏ dấu thanh, giữ dấu mũ / móc để phân biệt ă â ê ô ơ ư
  const base = d.replace(/[̣̀́̃̉]/g, '').normalize('NFC');
  const m = base.match(/[aăâeêioôơuưy]+/);
  let v = 'a';
  if (m) { const s = m[0]; v = s.length > 1 && (s[0] === 'u' || s[0] === 'o' || s[0] === 'i') && s.length < 3 ? s[1] : s[0]; }
  const onset = m ? base.slice(0, m.index) : base;
  const stop = /[ptck]h?$/.test(base) && !/ng$|nh$/.test(base);
  return { v: VOW[v] ? v : 'a', tone, onset, stop };
}

function hash(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; }

export class Voices {
  constructor(audio) {
    this.a = audio;
    this.mode = 'auto';
    this.live = 0;                 // số giọng giả đang phát
    this.stats = { said: 0, tts: 0, babble: 0, punches: 0, grunts: 0, skipped: 0 };
    this.vi = null;
    this.ttsBusyUntil = 0;
    const tts = globalThis.speechSynthesis;
    if (tts) {
      const pick = () => { this.vi = tts.getVoices().find((v) => /^vi([-_]|$)/i.test(v.lang)) || null; };
      pick();
      tts.addEventListener?.('voiceschanged', pick);
    }
  }

  get ok() { const c = this.a.ctx; return c && !this.a.muted && c.state === 'running' && this.a.L && this.a.vol > 0; }

  // độ to theo khoảng cách tới người nghe (camera); vượt tầm trả 0
  att(x, z, range = 28) {
    const L = this.a.L; if (!L) return 0;
    const d = Math.hypot(x - L.x, z - L.z);
    return d > range ? 0 : 1 / (1 + d / 5);
  }

  pan(x, z) {
    const c = this.a.ctx, L = this.a.L;
    if (!c.createStereoPanner) return null;
    const p = c.createStereoPanner(), dx = x - L.x, dz = z - L.z, d = Math.max(3, Math.hypot(dx, dz));
    p.pan.value = Math.max(-0.85, Math.min(0.85, (dx * L.rx + dz * L.rz) / d));
    return p;
  }

  // một câu thoại: who = { id, male, x, z }, mood = angry | panic | afraid | normal
  say(text, who, mood = 'angry') {
    if (this.mode === 'off' || !this.ok || !text || text[0] === '(') return false;
    const k = this.att(who.x, who.z);
    if (k < 0.05) { this.stats.skipped++; return false; }
    this.stats.said++;
    if (this.mode === 'auto' && this.vi && this.speak(text, who, mood, k)) return true;
    return this.babble(text, who, mood, k);
  }

  // giọng đọc tiếng Việt của máy: một câu một lúc, câu mới (gần hơn) chen ngang câu cũ đã nói được một lúc
  speak(text, who, mood, k) {
    const tts = globalThis.speechSynthesis, now = performance.now();
    if (tts.speaking && now < this.ttsBusyUntil) return false;      // đang nói câu khác: để giả giọng lo
    tts.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = this.vi; u.lang = this.vi.lang;
    const hi = mood === 'panic' || mood === 'afraid';
    u.pitch = Math.max(0.1, Math.min(2, (who.male ? 0.75 : 1.25) + (hi ? 0.35 : mood === 'angry' ? 0.15 : 0) + (hash(who.id) - 0.5) * 0.3));
    u.rate = mood === 'angry' || hi ? 1.3 : 1.1;
    u.volume = Math.min(1, this.a.vol * (0.35 + 0.9 * k));
    tts.speak(u);
    this.ttsBusyUntil = now + 900;
    this.stats.tts++;
    return true;
  }

  // giả giọng: âm tiết theo từng chữ, formant theo nguyên âm, cao độ theo dấu thanh
  babble(text, who, mood, k) {
    if (this.live >= 3) { this.stats.skipped++; return false; }
    const c = this.a.ctx, toks = (text.match(/[^\s,.!?…;:“”"()\-]+[,.!?…]*/g) || []).slice(0, 10);
    const words = toks.map((x) => x.replace(/[,.!?…]+$/, ''));
    if (!words.length) return false;
    const angry = mood === 'angry', hi = mood === 'panic' || mood === 'afraid';
    const sp = hash(who.id);
    const f0 = (who.male ? 112 + sp * 30 : 205 + sp * 45) * (angry ? 1.3 : hi ? 1.45 : 1);
    const fk = who.male ? 1 : 1.16;
    const syl = (angry ? 0.145 : hi ? 0.13 : 0.18) * (0.92 + sp * 0.16);
    const t0 = c.currentTime + 0.02;
    const vol = Math.min(0.55, 0.5 * k) * (angry || hi ? 1 : 0.7);

    // nguồn: răng cưa (dây thanh) + chút tạp âm (hơi thở)
    const osc = c.createOscillator(); osc.type = 'sawtooth';
    const vib = c.createOscillator(), vibG = c.createGain();
    vib.frequency.value = hi ? 9 : 5.5; vibG.gain.value = f0 * (hi ? 0.04 : 0.015);
    vib.connect(vibG).connect(osc.frequency);
    const nz = c.createBufferSource(); nz.buffer = this.a.noise; nz.loop = true;
    const nzG = c.createGain(); nzG.gain.value = angry ? 0.35 : 0.18;
    // khàn: méo tiếng khi gắt
    const sh = c.createWaveShaper();
    const cur = new Float32Array(256), drive = angry ? 3.2 : 1.4;
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; cur[i] = Math.tanh(x * drive) / Math.tanh(drive); }
    sh.curve = cur;
    const pre = c.createGain(); pre.gain.value = 0.6;
    osc.connect(pre); nz.connect(nzG).connect(pre); pre.connect(sh);
    // ba bộ lọc formant song song
    const env = c.createGain(); env.gain.value = 0;
    const F = [0, 1, 2].map((i) => {
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = [6, 9, 11][i];
      const g = c.createGain(); g.gain.value = [1, 0.55, 0.25][i];
      sh.connect(f).connect(g).connect(env);
      return f;
    });
    // phụ âm đầu: tạp âm lọc cao
    const cn = c.createBufferSource(); cn.buffer = this.a.noise; cn.loop = true; cn.playbackRate.value = 2.2;
    const cf = c.createBiquadFilter(); cf.type = 'highpass'; cf.frequency.value = 2200;
    const cg = c.createGain(); cg.gain.value = 0;
    cn.connect(cf).connect(cg);
    const out = c.createGain(); out.gain.value = vol;
    env.connect(out); cg.connect(out);
    const p = this.pan(who.x, who.z);
    if (p) out.connect(p).connect(this.a.master); else out.connect(this.a.master);

    let t = t0;
    words.forEach((w, i) => {
      const { v, tone, onset, stop } = parseWord(w);
      const last = i === words.length - 1;
      const dur = syl * (last ? 1.5 : 1) * (tone === 5 || stop ? 0.75 : 1) * (0.9 + hash(w + i) * 0.2);
      // cao độ: câu gắt lên giọng ở cuối, câu thường xuống giọng
      const base = f0 * (1 + (angry || hi ? 0.12 : -0.08) * (i / Math.max(1, words.length - 1))) * (last && (angry || hi) ? 1.12 : 1);
      const C = {
        0: [1, 1], 1: [1.02, 1.3], 2: [0.9, 0.72], 3: [0.92, 0.8, 1.05], 4: [1, 0.85, 1.35], 5: [0.88, 0.62],
      }[tone];
      osc.frequency.setValueAtTime(base * C[0], t);
      if (C.length === 3) { osc.frequency.linearRampToValueAtTime(base * C[1], t + dur * 0.5); osc.frequency.linearRampToValueAtTime(base * C[2], t + dur); }
      else osc.frequency.linearRampToValueAtTime(base * C[1], t + dur);
      const fm = VOW[v];
      F.forEach((f, j) => { f.frequency.setValueAtTime(fm[j] * fk * (angry && j === 0 ? 1.08 : 1), t); });
      // phụ âm xát / bật ở đầu chữ
      const fric = /^(s|x|ch|th|t|ph|kh|c|k|q|tr|h|gi|d)/.test(onset);
      const onT = fric ? 0.035 : 0.012;
      if (fric) { cg.gain.setValueAtTime(0, t); cg.gain.linearRampToValueAtTime(0.35, t + 0.01); cg.gain.linearRampToValueAtTime(0, t + onT); }
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(1, t + onT + 0.012);
      env.gain.setValueAtTime(last ? 1 : 0.9, t + dur * 0.7);
      env.gain.linearRampToValueAtTime(0, t + dur - (stop ? 0.025 : 0.005));
      t += dur + (/[,.!?…]$/.test(toks[i]) ? 0.09 : 0.012);
    });
    const end = t + 0.05;
    for (const s of [osc, vib, nz, cn]) { s.start(t0); s.stop(end); }
    this.live++; this.stats.babble++;
    osc.onended = () => { this.live--; for (const n of [pre, sh, env, out, cg, cf, nzG, vibG, p, ...F]) n?.disconnect(); };
    return true;
  }

  // tiếng đòn trúng: bịch (đấm) / huỵch (đá)
  punch(x, z, kind = 'punch') {
    if (this.mode === 'off' || !this.ok) return;
    const k = this.att(x, z, 35); if (k < 0.04) return;
    const c = this.a.ctx, t = c.currentTime + 0.005, kick = kind === 'kick';
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(kick ? 120 : 170, t); o.frequency.exponentialRampToValueAtTime(kick ? 45 : 60, t + 0.12);
    const og = c.createGain(); og.gain.setValueAtTime(0.9 * k, t); og.gain.exponentialRampToValueAtTime(0.001, t + (kick ? 0.2 : 0.14));
    const n = c.createBufferSource(); n.buffer = this.a.noise; n.playbackRate.value = 3;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = kick ? 900 : 1500; bp.Q.value = 0.8;
    const ng = c.createGain(); ng.gain.setValueAtTime(0.7 * k, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    const out = c.createGain(); out.gain.value = 0.8;
    const p = this.pan(x, z);
    o.connect(og).connect(out); n.connect(bp).connect(ng).connect(out);
    if (p) out.connect(p).connect(this.a.master); else out.connect(this.a.master);
    o.start(t); o.stop(t + 0.25); n.start(t, Math.random()); n.stop(t + 0.08);
    o.onended = () => { for (const q of [og, bp, ng, out, p]) q?.disconnect(); };
    this.stats.punches++;
  }

  // "hự" / "á" khi trúng đòn hoặc ra đòn
  grunt(who, pain = true) {
    if (this.live >= 4) return;
    const r = Math.random();
    const text = pain ? (who.male ? (r < 0.5 ? 'hự' : 'ặc') : (r < 0.5 ? 'á' : 'ối')) : (who.male ? 'hây' : 'hứ');
    if (this.mode === 'off' || !this.ok) return;
    const k = this.att(who.x, who.z, 25); if (k < 0.05) return;
    this.babble(text, who, pain ? 'panic' : 'angry', k * 0.9);
    this.stats.grunts++;
  }
}
