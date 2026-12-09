// Sinh vân bề mặt bằng canvas lúc tải game (không cần tải ảnh): mặt tiền các kiểu nhà kèm bản đồ đèn cửa sổ ban đêm,
// mặt đường, vỉa hè, cỏ, cát, quảng trường, mái nhà.
// Mỗi vân mặt tiền là một ô lặp; tileW/tileH (mét) cho biết một ô phủ bao nhiêu mét tường để cửa sổ khớp với tầng.
import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }

function tex(c, { srgb = true, repeat = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function noise(g, w, h, rnd, amt, size = 1, alpha = 0.08) {
  for (let i = 0; i < amt; i++) {
    const v = Math.floor(rnd() * 255);
    g.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    g.fillRect(rnd() * w, rnd() * h, size, size);
  }
}

// cửa sổ sáng đèn ban đêm: vẽ vào bản đồ phát sáng; ngẫu nhiên phòng sáng / tối, màu ấm hoặc trắng lạnh
function litWindow(e, rnd, x, y, w, h, p = 0.42) {
  if (rnd() > p) return;
  const warm = rnd() < 0.72;
  const k = 0.55 + rnd() * 0.45;
  e.fillStyle = warm ? `rgb(${255 * k | 0},${200 * k | 0},${120 * k | 0})` : `rgb(${200 * k | 0},${225 * k | 0},${255 * k | 0})`;
  e.fillRect(x, y, w, h);
  // rèm che một phần
  if (rnd() < 0.4) { e.fillStyle = 'rgba(0,0,0,0.55)'; e.fillRect(x, y, w * (0.3 + rnd() * 0.5), h); }
}

const FACADES = {
  // kính xanh của cao ốc: ô 6 m × 7,2 m (2 tầng × 2 khung kính)
  glass(rnd) {
    const W = 256, H = 308;
    const [c, g] = canvas(W, H), [ce, e] = canvas(W, H);
    e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#5f7f93'); gr.addColorStop(0.5, '#34505f'); gr.addColorStop(1, '#4c6b7c');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let f = 0; f < 2; f++) {
      const y0 = f * H / 2;
      g.fillStyle = '#1e2a31'; g.fillRect(0, y0 + H / 2 - 22, W, 22);                 // dải sàn tối
      for (let k = 0; k < 2; k++) {
        const x0 = k * W / 2;
        // phản chiếu trời trên kính
        const r = g.createLinearGradient(x0, y0, x0 + W / 2, y0 + H / 2);
        r.addColorStop(0, `rgba(190,215,230,${0.25 + rnd() * 0.25})`); r.addColorStop(1, 'rgba(40,60,75,0.1)');
        g.fillStyle = r; g.fillRect(x0 + 4, y0 + 4, W / 2 - 8, H / 2 - 30);
        litWindow(e, rnd, x0 + 4, y0 + 4, W / 2 - 8, H / 2 - 30, 0.38);
      }
    }
    g.strokeStyle = '#a9b4ba'; g.lineWidth = 4;
    for (let x = 0; x <= W; x += W / 2) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y <= H; y += H / 2) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    return { c, ce, tileW: 6, tileH: 7.2, rough: 0.12, metal: 0.55 };
  },
  // văn phòng: dải bê tông + dải cửa sổ ngang; ô 8 m × 7,2 m
  office(rnd) {
    const W = 256, H = 232;
    const [c, g] = canvas(W, H), [ce, e] = canvas(W, H);
    e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
    g.fillStyle = '#d9d2c4'; g.fillRect(0, 0, W, H);
    noise(g, W, H, rnd, 2500, 2, 0.06);
    for (let f = 0; f < 2; f++) {
      const y0 = f * H / 2 + 24, h = H / 2 - 40;
      for (let k = 0; k < 4; k++) {
        const x0 = k * W / 4 + 5, w = W / 4 - 10;
        g.fillStyle = '#2b3a44'; g.fillRect(x0, y0, w, h);
        const r = g.createLinearGradient(x0, y0, x0, y0 + h);
        r.addColorStop(0, 'rgba(170,200,220,0.5)'); r.addColorStop(1, 'rgba(30,40,50,0.1)');
        g.fillStyle = r; g.fillRect(x0, y0, w, h);
        g.fillStyle = '#9aa1a6'; g.fillRect(x0 + w / 2 - 1, y0, 2, h);
        litWindow(e, rnd, x0, y0, w, h, 0.45);
      }
    }
    return { c, ce, tileW: 8, tileH: 7.2, rough: 0.55, metal: 0.1 };
  },
  // chung cư: tường sáng (nhuộm theo màu đỉnh), cửa sổ + ban công + cục lạnh điều hoà; ô 7 m × 6 m (2 tầng)
  apartment(rnd) {
    const W = 256, H = 220;
    const [c, g] = canvas(W, H), [ce, e] = canvas(W, H);
    e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
    g.fillStyle = '#f1ece3'; g.fillRect(0, 0, W, H);
    noise(g, W, H, rnd, 3000, 2, 0.05);
    for (let f = 0; f < 2; f++) {
      const y0 = f * H / 2;
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, y0 + H / 2 - 6, W, 6);        // gờ sàn
      for (let k = 0; k < 2; k++) {
        const x0 = k * W / 2;
        const balcony = (k + f) % 2 === 0;
        g.fillStyle = '#33424c'; g.fillRect(x0 + 24, y0 + 18, W / 2 - 48, H / 2 - 40);
        g.fillStyle = 'rgba(190,210,225,0.35)'; g.fillRect(x0 + 24, y0 + 18, W / 2 - 48, (H / 2 - 40) * 0.45);
        g.strokeStyle = '#e8e8e8'; g.lineWidth = 4; g.strokeRect(x0 + 24, y0 + 18, W / 2 - 48, H / 2 - 40);
        litWindow(e, rnd, x0 + 26, y0 + 20, W / 2 - 52, H / 2 - 44, 0.5);
        if (balcony) {
          g.fillStyle = 'rgba(70,70,70,0.9)';
          for (let x = x0 + 16; x < x0 + W / 2 - 16; x += 7) g.fillRect(x, y0 + H / 2 - 40, 2, 30);
          g.fillRect(x0 + 16, y0 + H / 2 - 42, W / 2 - 32, 4);
        } else if (rnd() < 0.6) {
          g.fillStyle = '#d8d8d4'; g.fillRect(x0 + W / 2 - 40, y0 + H / 2 - 36, 30, 20);    // cục nóng điều hoà
          g.fillStyle = '#888'; g.beginPath(); g.arc(x0 + W / 2 - 25, y0 + H / 2 - 26, 7, 0, 7); g.fill();
        }
      }
    }
    return { c, ce, tileW: 7, tileH: 6, rough: 0.85, metal: 0, tint: true };
  },
  // nhà ống phố cũ: một tầng cao 3,4 m, cửa ban công + cửa chớp, rộng 4,5 m; màu tường nhuộm theo đỉnh
  tube(rnd) {
    const W = 192, H = 144;
    const [c, g] = canvas(W, H), [ce, e] = canvas(W, H);
    e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
    g.fillStyle = '#f4efe6'; g.fillRect(0, 0, W, H);
    noise(g, W, H, rnd, 2500, 2, 0.07);
    // vệt ố mưa
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(80,70,60,0.05)'; g.fillRect(rnd() * W, 0, 6 + rnd() * 10, H); }
    const dx = 40, dw = W - 80;
    g.fillStyle = '#6b4a2f'; g.fillRect(dx, 20, dw, 98);                                  // cửa gỗ
    g.fillStyle = 'rgba(30,25,20,0.5)';
    for (let y = 24; y < 116; y += 6) g.fillRect(dx + 3, y, dw - 6, 2);                   // nan chớp
    g.fillStyle = '#4a3a2c'; g.fillRect(dx + dw / 2 - 1, 20, 2, 98);
    litWindow(e, rnd, dx + 4, 22, dw - 8, 94, 0.35);
    g.fillStyle = 'rgba(40,40,40,0.95)';                                                   // lan can ban công
    for (let x = 22; x < W - 22; x += 6) g.fillRect(x, 92, 2, 28);
    g.fillRect(20, 90, W - 40, 4); g.fillRect(20, 118, W - 40, 3);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, H - 8, W, 8);                          // gờ sàn
    return { c, ce, tileW: 4.5, tileH: 3.4, rough: 0.9, metal: 0, tint: true };
  },
  // tầng trệt cửa hàng: kính trưng bày + mái hiên sọc; ô 6 m × 4,2 m (chỉ 1 hàng)
  shop(rnd) {
    const W = 256, H = 180;
    const [c, g] = canvas(W, H), [ce, e] = canvas(W, H);
    e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
    g.fillStyle = '#3a3633'; g.fillRect(0, 0, W, H);
    const cols = [['#c0392b', '#f3efe8'], ['#1f6f8b', '#f3efe8'], ['#2e7d32', '#f3efe8'], ['#e08e0b', '#fff6e0']];
    const [a, b] = cols[Math.floor(rnd() * cols.length)];
    // cửa kính trưng bày, bên trong sáng ấm
    g.fillStyle = '#c9b48a'; g.fillRect(14, 58, W - 28, H - 66);
    const r = g.createLinearGradient(0, 58, 0, H);
    r.addColorStop(0, 'rgba(255,240,200,0.3)'); r.addColorStop(1, 'rgba(60,40,20,0.6)');
    g.fillStyle = r; g.fillRect(14, 58, W - 28, H - 66);
    for (let i = 0; i < 7; i++) { g.fillStyle = `hsl(${rnd() * 360},45%,${35 + rnd() * 30}%)`; g.fillRect(24 + rnd() * (W - 70), 110 + rnd() * 40, 12 + rnd() * 20, 18 + rnd() * 16); }
    g.fillStyle = '#222'; g.fillRect(W / 2 - 2, 58, 4, H - 66);
    e.fillStyle = '#ffdca0'; e.fillRect(14, 58, W - 28, H - 66);
    // mái hiên sọc
    for (let x = 0; x < W; x += 32) { g.fillStyle = (x / 32) % 2 ? a : b; g.fillRect(x, 26, 32, 28); }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 50, W, 6);
    // biển hiệu
    g.fillStyle = '#1b1b1b'; g.fillRect(0, 0, W, 24);
    return { c, ce, tileW: 6, tileH: 4.2, rough: 0.6, metal: 0.05 };
  },
  // biệt thự: tường vữa trắng, cửa kính lớn khung tối; ô 5 m × 3,6 m
  villa(rnd) {
    const W = 192, H = 140;
    const [c, g] = canvas(W, H), [ce, e] = canvas(W, H);
    e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
    g.fillStyle = '#f7f4ee'; g.fillRect(0, 0, W, H);
    noise(g, W, H, rnd, 2000, 2, 0.04);
    g.fillStyle = '#2b2f33'; g.fillRect(36, 22, W - 72, 92);
    g.fillStyle = 'rgba(200,220,235,0.4)'; g.fillRect(40, 26, W - 80, 40);
    g.fillStyle = '#2b2f33'; g.fillRect(W / 2 - 2, 22, 4, 92);
    litWindow(e, rnd, 40, 26, W - 80, 84, 0.5);
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, H - 6, W, 6);
    return { c, ce, tileW: 5, tileH: 3.6, rough: 0.8, metal: 0, tint: true };
  },
};

function groundTex(kind, rnd) {
  const W = 512;
  const [c, g] = canvas(W);
  if (kind === 'asphalt') {
    g.fillStyle = '#3b3d40'; g.fillRect(0, 0, W, W);
    noise(g, W, W, rnd, 40000, 2, 0.08);
    for (let i = 0; i < 8; i++) { g.fillStyle = `rgba(0,0,0,${0.04 + rnd() * 0.05})`; g.beginPath(); g.ellipse(rnd() * W, rnd() * W, 30 + rnd() * 80, 20 + rnd() * 50, rnd() * 3, 0, 7); g.fill(); }
    return { c, size: 8 };
  }
  if (kind === 'sidewalk') {
    g.fillStyle = '#b9b3a8'; g.fillRect(0, 0, W, W);
    noise(g, W, W, rnd, 20000, 2, 0.07);
    g.strokeStyle = 'rgba(80,75,70,0.45)'; g.lineWidth = 3;
    for (let k = 0; k <= 8; k++) { const p = k * W / 8; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, W); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(W, p); g.stroke(); }
    for (let i = 0; i < 20; i++) { g.fillStyle = `rgba(90,80,70,${0.05 + rnd() * 0.06})`; g.fillRect(Math.floor(rnd() * 8) * W / 8, Math.floor(rnd() * 8) * W / 8, W / 8, W / 8); }
    return { c, size: 4 };
  }
  if (kind === 'plaza') {
    g.fillStyle = '#c9bda8'; g.fillRect(0, 0, W, W);
    noise(g, W, W, rnd, 20000, 2, 0.06);
    g.strokeStyle = 'rgba(110,95,80,0.5)'; g.lineWidth = 2;
    for (let r = 0; r < 8; r++) for (let k = 0; k < 8; k++) {
      const o = r % 2 ? W / 16 : 0;
      g.strokeRect(k * W / 8 + o, r * W / 8, W / 8, W / 8);
    }
    return { c, size: 6 };
  }
  if (kind === 'grass') {
    g.fillStyle = '#4f7a35'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 26000; i++) { const h = 80 + rnd() * 40, l = 22 + rnd() * 22; g.fillStyle = `hsla(${h},45%,${l}%,0.5)`; g.fillRect(rnd() * W, rnd() * W, 2, 3 + rnd() * 4); }
    return { c, size: 6 };
  }
  if (kind === 'sand') {
    g.fillStyle = '#dcc79c'; g.fillRect(0, 0, W, W);
    noise(g, W, W, rnd, 40000, 2, 0.1);
    return { c, size: 6 };
  }
  if (kind === 'roof') {
    g.fillStyle = '#8c8984'; g.fillRect(0, 0, W, W);
    noise(g, W, W, rnd, 30000, 2, 0.1);
    g.strokeStyle = 'rgba(40,40,40,0.25)'; g.lineWidth = 2;
    for (let k = 0; k <= 4; k++) { const p = k * W / 4; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, W); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(W, p); g.stroke(); }
    return { c, size: 8 };
  }
  if (kind === 'water') {
    // bản đồ pháp tuyến gợn sóng (lặp liền mạch)
    const N = 256, [cn, gn] = canvas(N), hgt = new Float32Array(N * N);
    for (let k = 0; k < 40; k++) {
      const fx = 1 + Math.floor(rnd() * 6), fy = 1 + Math.floor(rnd() * 6), ph = rnd() * 6.28, a = 1 / (fx + fy);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) hgt[y * N + x] += a * Math.sin(2 * Math.PI * (fx * x + fy * y) / N + ph);
    }
    const im = gn.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = hgt[y * N + (x + 1) % N] - hgt[y * N + (x + N - 1) % N], dy = hgt[((y + 1) % N) * N + x] - hgt[((y + N - 1) % N) * N + x];
      const nx = -dx * 2.2, ny = -dy * 2.2, l = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
      im.data[i] = (nx / l * 0.5 + 0.5) * 255; im.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; im.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; im.data[i + 3] = 255;
    }
    gn.putImageData(im, 0, 0);
    return { c: cn, size: 14, linear: true };
  }
  throw new Error('vân lạ ' + kind);
}

export function makeTextures(seed = 7, low = false) {
  const rnd = mulberry32(seed);
  const out = { facade: {}, ground: {} };
  for (const k of Object.keys(FACADES)) {
    const f = FACADES[k](rnd);
    out.facade[k] = { map: tex(f.c), emissiveMap: tex(f.ce), tileW: f.tileW, tileH: f.tileH, rough: f.rough, metal: f.metal, tint: !!f.tint };
  }
  for (const k of ['asphalt', 'sidewalk', 'plaza', 'grass', 'sand', 'roof', 'water']) {
    const t = groundTex(k, rnd);
    out.ground[k] = { map: tex(t.c, { srgb: !t.linear }), size: t.size };
  }
  return out;
}
