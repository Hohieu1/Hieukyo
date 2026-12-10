import { drawIcon, ICON } from './mapIcons.js';

// Bản đồ nhỏ (xoay theo hướng camera) và bản đồ lớn (kéo / phóng to), cùng dùng ảnh map.png dựng từ OSM.
export class Maps {
  constructor(index, imgURL) {
    this.info = index.map;
    this.places = index.places;
    this.img = new Image();
    this.img.src = imgURL;
    this.ready = false;
    this.img.onload = () => { this.ready = true; };
    this.mini = document.getElementById('minimap');
    this.mctx = this.mini.getContext('2d');
    this.north = document.querySelector('#minimapWrap .north');
    this.range = 170;                       // mét từ tâm tới mép bản đồ nhỏ
    // bản đồ lớn
    this.big = document.getElementById('bigmap');
    this.bc = document.getElementById('bigmapCanvas');
    this.bctx = this.bc.getContext('2d');
    this.view = { x: 0, z: 0, s: 0.5 };    // tâm (m) và tỉ lệ (px/m)
    this.ptr = new Map();
    this.pois = [];                         // địa điểm cửa hàng: {x, z, type, name, open, hours}
    this.car = null;                        // xe của người chơi đang đỗ {x, z}
    this.way = null;                        // điểm đến người chơi chọn {x, z, name}
    this.list = document.getElementById('bmList');
    this.bind();
  }

  // đổi mét → điểm ảnh của map.png
  px(x) { return (x - this.info.x0) / this.info.res; }
  pz(z) { return (z - this.info.z0) / this.info.res; }

  drawMini(x, z, camYaw, heroYaw) {
    if (!this.ready) return;
    const c = this.mctx, W = this.mini.width, R = W / 2, k = R / this.range;   // px màn / mét
    c.save();
    c.fillStyle = '#d8d2c6'; c.fillRect(0, 0, W, W);
    c.translate(R, R);
    c.rotate(camYaw);
    const s = k * this.info.res;                                                // px màn / px ảnh
    c.imageSmoothingEnabled = true;
    const span = this.range * 1.5 / this.info.res;
    const sx = this.px(x) - span, sy = this.pz(z) - span;
    c.drawImage(this.img, sx, sy, span * 2, span * 2, -span * s, -span * s, span * 2 * s, span * 2 * s);
    // địa điểm: vẽ thẳng đứng (không xoay theo bản đồ), ngoài tầm thì ghim ở mép
    const cs = Math.cos(camYaw), sn = Math.sin(camYaw), ir = W * 0.042, lim = R - ir - 3;
    const mark = (px0, pz0, type, dim, pin) => {
      let dx = (px0 - x) * k, dz = (pz0 - z) * k;
      const d = Math.hypot(dx, dz);
      if (d > lim) { if (!pin) return; dx *= lim / d; dz *= lim / d; }
      const ux = dx * cs - dz * sn, uz = dx * sn + dz * cs;
      c.save(); c.rotate(-camYaw); drawIcon(c, type, ux, uz, ir, dim); c.restore();
    };
    for (const p of this.pois) mark(p.x, p.z, p.type, !p.open, false);
    if (this.car) mark(this.car.x, this.car.z, 'car', false, true);
    if (this.way) mark(this.way.x, this.way.z, 'way', false, true);
    // vùng công an đang lục soát (mất dấu) + chấm công an nhấp nháy đỏ / xanh
    if (this.search) {
      const S = this.search;
      c.strokeStyle = 'rgba(255,60,60,.8)'; c.fillStyle = 'rgba(255,60,60,.12)'; c.lineWidth = 2;
      c.beginPath(); c.arc((S.x - x) * k, (S.z - z) * k, S.r * k, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    if (this.police?.length) {
      const ph = (performance.now() / 250 | 0) % 2;
      for (const q of this.police) {
        let dx = (q.x - x) * k, dz = (q.z - z) * k; const d = Math.hypot(dx, dz);
        if (d > lim) { dx *= lim / d; dz *= lim / d; }
        c.fillStyle = ph ? '#ff3030' : '#3a6bff'; c.strokeStyle = '#fff'; c.lineWidth = 1.5;
        c.beginPath(); c.arc(dx, dz, q.foot ? 4 : 6.5, 0, Math.PI * 2); c.fill(); c.stroke();
      }
    }
    // mũi tên người chơi
    c.rotate(Math.atan2(-Math.sin(heroYaw), Math.cos(heroYaw)));
    c.fillStyle = '#e74c3c'; c.strokeStyle = '#fff'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, 11); c.lineTo(8, -7); c.lineTo(0, -3); c.lineTo(-8, -7); c.closePath(); c.fill(); c.stroke();
    c.restore();
    const cw = this.mini.clientWidth || 150, cc = cw / 2, r = cc - 9;
    this.north.style.left = (cc + Math.sin(camYaw) * r) + 'px';
    this.north.style.top = (cc - Math.cos(camYaw) * r) + 'px';
  }

  // ---------- bản đồ lớn
  open(x, z) { this.big.hidden = false; this.view.x = x; this.view.z = z; this.player = { x, z }; this.resize(); this.drawBig(); this.fillList(); }
  close() { this.big.hidden = true; }
  get isOpen() { return !this.big.hidden; }

  resize() {
    const d = Math.min(2, devicePixelRatio || 1);
    this.bc.width = innerWidth * d; this.bc.height = innerHeight * d; this.dpr = d;
  }

  bind() {
    document.getElementById('bmClose').addEventListener('click', () => this.close());
    const c = this.bc;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); });
    c.addEventListener('pointermove', (e) => {
      const p = this.ptr.get(e.pointerId); if (!p) return;
      if (this.ptr.size === 1) {
        this.view.x -= (e.clientX - p.x) / this.view.s; this.view.z -= (e.clientY - p.y) / this.view.s;
      } else if (this.ptr.size === 2) {
        const [a, b] = [...this.ptr.values()];
        const d0 = Math.hypot(a.x - b.x, a.y - b.y);
        p.x = e.clientX; p.y = e.clientY;
        const d1 = Math.hypot(a.x - b.x, a.y - b.y);
        if (d0 > 10) this.zoomBy(d1 / d0);
      }
      p.x = e.clientX; p.y = e.clientY;
      this.drawBig();
    });
    const up = (e) => {
      const p = this.ptr.get(e.pointerId);
      this.ptr.delete(e.pointerId);
      if (!p || e.type !== 'pointerup' || Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 6) return;
      this.tap(e.clientX - c.getBoundingClientRect().left, e.clientY - c.getBoundingClientRect().top);
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(e.deltaY > 0 ? 0.85 : 1.18); this.drawBig(); }, { passive: false });
    addEventListener('resize', () => { if (this.isOpen) { this.resize(); this.drawBig(); } });
  }

  // chạm bản đồ: chọn quán gần chỗ chạm làm điểm đến, chạm lại điểm đến để bỏ
  tap(mx, my) {
    let best = null, bd = 22;
    for (const h of this.hits || []) { const dd = Math.hypot(h.sx - mx, h.sy - my); if (dd < bd) { bd = dd; best = h; } }
    if (best?.zoom) { this.view.x = best.x; this.view.z = best.z; this.view.s = 1.6; }
    else if (best && this.way && Math.hypot(best.x - this.way.x, best.z - this.way.z) < 1) this.way = null;
    else if (best) this.way = { x: best.x, z: best.z, name: best.label };
    else {
      const v = this.view, W = this.bc.width / this.dpr, H = this.bc.height / this.dpr;
      this.way = { x: v.x + (mx - W / 2) / v.s, z: v.z + (my - H / 2) / v.s, name: 'Điểm đánh dấu' };
    }
    this.drawBig(); this.fillList();
  }

  // danh sách địa điểm bên cạnh bản đồ lớn: bấm để xem + đặt điểm đến
  fillList() {
    if (!this.list) return;
    const p = this.player || { x: 0, z: 0 };
    const rows = this.pois.map((q) => ({ q, d: Math.hypot(q.x - p.x, q.z - p.z) })).sort((a, b) => a.d - b.d);
    if (!this.iconURL) {
      this.iconURL = {};
      for (const t of Object.keys(ICON)) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 40;
        drawIcon(cv.getContext('2d'), t, 20, 20, 17); this.iconURL[t] = cv.toDataURL();
      }
    }
    const way = this.way;
    const li = (t, name, sub, x, z) => `<li data-x="${x}" data-z="${z}" class="${way && Math.hypot(way.x - x, way.z - z) < 1 ? 'on' : ''}"><img src="${this.iconURL[t]}" alt=""><span><b>${name}</b><small>${sub}</small></span></li>`;
    let h = '<h3>Địa điểm <small>bấm để chỉ đường</small></h3><ul>';
    if (this.car) h += li('car', 'Xe của bạn', Math.round(Math.hypot(this.car.x - p.x, this.car.z - p.z)) + ' m', this.car.x, this.car.z);
    for (const { q, d } of rows) h += li(q.type, q.name, `${ICON[q.type]?.label || ''} · ${q.open ? '<i class="op">đang mở</i>' : '<i class="cl">đóng cửa</i>'} · ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'}`, q.x, q.z);
    h += '</ul>';
    if (way) h += `<button id="bmClear">Bỏ điểm đến</button>`;
    this.list.innerHTML = h;
    for (const el of this.list.querySelectorAll('li')) el.onclick = () => {
      const x = +el.dataset.x, z = +el.dataset.z;
      const q = this.pois.find((o) => Math.hypot(o.x - x, o.z - z) < 0.5);
      this.way = { x, z, name: q ? q.name : 'Xe của bạn' };
      this.view.x = x; this.view.z = z; this.view.s = Math.max(this.view.s, 2);
      this.drawBig(); this.fillList();
    };
    const b = this.list.querySelector('#bmClear');
    if (b) b.onclick = () => { this.way = null; this.drawBig(); this.fillList(); };
  }

  zoomBy(f) { this.view.s = Math.min(6, Math.max(0.04, this.view.s * f)); }

  drawBig() {
    if (!this.ready) return;
    const c = this.bctx, d = this.dpr, W = this.bc.width, H = this.bc.height, v = this.view, s = v.s * d;
    c.fillStyle = '#1b1f24'; c.fillRect(0, 0, W, H);
    c.save();
    c.translate(W / 2, H / 2); c.scale(s, s); c.translate(-v.x, -v.z);
    c.imageSmoothingEnabled = v.s < 1.5;
    const I = this.info;
    c.drawImage(this.img, I.x0, I.z0, I.w * I.res, I.h * I.res);
    c.restore();
    // tên khu vực
    c.font = `${12 * d}px -apple-system, sans-serif`; c.textAlign = 'center';
    const lim = v.s < 0.12 ? 60 : v.s < 0.3 ? 200 : 2000;
    let n = 0;
    for (const [name, cls, x, z] of this.places) {
      if (v.s < 0.3 && cls !== 'suburb' && cls !== 'quarter') continue;
      const sx = W / 2 + (x - v.x) * s, sy = H / 2 + (z - v.z) * s;
      if (sx < 0 || sy < 0 || sx > W || sy > H) continue;
      c.lineWidth = 3 * d; c.strokeStyle = 'rgba(255,255,255,.85)'; c.strokeText(name, sx, sy);
      c.fillStyle = '#333'; c.fillText(name, sx, sy);
      if (++n > lim) break;
    }
    // cửa hàng / xe / điểm đến
    const big = v.s > 0.9;
    c.font = `600 ${12 * d}px -apple-system, sans-serif`;
    this.hits = []; this.lab = [];
    const put = (x, z, type, dim, label) => {
      const sx = W / 2 + (x - v.x) * s, sy = H / 2 + (z - v.z) * s;
      if (sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20) return;
      drawIcon(c, type, sx, sy, 11 * d, dim);
      this.hits.push({ sx: sx / d, sy: sy / d, x, z, label });
      const lw = label ? c.measureText(label).width + 16 * d : 0, rect = [sx + 12 * d, sy - 9 * d, sx + 14 * d + lw, sy + 9 * d];
      const free = label && !this.lab.some((q) => rect[0] < q[2] && rect[2] > q[0] && rect[1] < q[3] && rect[3] > q[1]);
      if (free) this.lab.push(rect);
      if (label && big && free) {
        c.textAlign = 'left'; c.lineWidth = 3 * d; c.strokeStyle = 'rgba(255,255,255,.9)';
        c.strokeText(label, sx + 14 * d, sy + 4 * d); c.fillStyle = dim ? '#666' : '#222'; c.fillText(label, sx + 14 * d, sy + 4 * d);
      }
    };
    // các quán gần nhau: khi thu nhỏ thì gộp thành một chấm đếm số
    if (v.s < 0.35 && this.pois.length) {
      const cx = this.pois.reduce((a, p) => a + p.x, 0) / this.pois.length, cz = this.pois.reduce((a, p) => a + p.z, 0) / this.pois.length;
      const sx = W / 2 + (cx - v.x) * s, sy = H / 2 + (cz - v.z) * s;
      c.fillStyle = '#d9452b'; c.strokeStyle = '#fff'; c.lineWidth = 2 * d;
      c.beginPath(); c.arc(sx, sy, 13 * d, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(String(this.pois.length), sx, sy + 4 * d);
      c.textAlign = 'left'; c.lineWidth = 3 * d; c.strokeStyle = 'rgba(255,255,255,.9)';
      c.strokeText('Phố Trần Nguyên Hãn: quán xá, cửa hàng', sx + 17 * d, sy + 4 * d); c.fillStyle = '#222'; c.fillText('Phố Trần Nguyên Hãn: quán xá, cửa hàng', sx + 17 * d, sy + 4 * d);
      this.hits.push({ sx: sx / d, sy: sy / d, x: cx, z: cz, zoom: true });
    } else for (const p of this.pois) put(p.x, p.z, p.type, !p.open, p.name);
    if (this.car) put(this.car.x, this.car.z, 'car', false, 'Xe của bạn');
    if (this.way) put(this.way.x, this.way.z, 'way', false, this.way.name || 'Điểm đến');
    // người chơi
    const p = this.player;
    if (p) {
      const sx = W / 2 + (p.x - v.x) * s, sy = H / 2 + (p.z - v.z) * s;
      c.fillStyle = '#e74c3c'; c.strokeStyle = '#fff'; c.lineWidth = 3 * d;
      c.beginPath(); c.arc(sx, sy, 8 * d, 0, 7); c.fill(); c.stroke();
    }
  }
}
