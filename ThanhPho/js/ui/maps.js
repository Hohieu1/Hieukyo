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
  open(x, z) { this.big.hidden = false; this.view.x = x; this.view.z = z; this.player = { x, z }; this.resize(); this.drawBig(); }
  close() { this.big.hidden = true; }
  get isOpen() { return !this.big.hidden; }

  resize() {
    const d = Math.min(2, devicePixelRatio || 1);
    this.bc.width = innerWidth * d; this.bc.height = innerHeight * d; this.dpr = d;
  }

  bind() {
    document.getElementById('bmClose').addEventListener('click', () => this.close());
    const c = this.bc;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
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
    const up = (e) => this.ptr.delete(e.pointerId);
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(e.deltaY > 0 ? 0.85 : 1.18); this.drawBig(); }, { passive: false });
    addEventListener('resize', () => { if (this.isOpen) { this.resize(); this.drawBig(); } });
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
    // người chơi
    const p = this.player;
    if (p) {
      const sx = W / 2 + (p.x - v.x) * s, sy = H / 2 + (p.z - v.z) * s;
      c.fillStyle = '#e74c3c'; c.strokeStyle = '#fff'; c.lineWidth = 3 * d;
      c.beginPath(); c.arc(sx, sy, 8 * d, 0, 7); c.fill(); c.stroke();
    }
  }
}
