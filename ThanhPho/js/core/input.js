// Gộp mọi nguồn điều khiển thành "hành động" chung để phần chơi không cần biết người chơi dùng gì:
//   bàn phím + chuột (khoá con trỏ), màn hình cảm ứng (ui/touch.js gọi vào), tay cầm (Gamepad API, sơ đồ chuẩn).
// Hành động giữ:  move {x,y}, sprint
// Hành động bấm:  jump, punch, kick, interact, view, menu, map, zoomIn, zoomOut   (đọc bằng consume())

const KEYMAP = {
  Space: 'jump', KeyE: 'interact', KeyF: 'vehicle', KeyH: 'horn', KeyL: 'lights', KeyZ: 'sigL', KeyC: 'sigR', KeyJ: 'punch', KeyK: 'kick',
  KeyV: 'view', KeyM: 'map', Escape: 'menu', KeyP: 'menu', Equal: 'zoomIn', NumpadAdd: 'zoomIn',
  Minus: 'zoomOut', NumpadSubtract: 'zoomOut',
};
// nút tay cầm (sơ đồ "standard")
const PADMAP = { 0: 'jump', 1: 'kick', 2: 'punch', 3: 'vehicle', 4: 'horn', 14: 'sigL', 15: 'sigR', 5: 'view', 8: 'map', 9: 'menu', 12: 'zoomIn', 13: 'zoomOut' };

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();           // hành động đã bấm, chờ phần chơi đọc
    this.look = { x: 0, y: 0 };         // độ xoay nhìn tích luỹ (radian), camera đọc rồi xoá
    this.move = { x: 0, y: 0 };
    this.sprint = false;
    this.touchMove = { x: 0, y: 0 };
    this.touchSprint = false;
    this.padPrev = [];
    this.padActive = false;
    this.lastDevice = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
    this.mouseSens = 0.0025;
    this.padSens = 2.6;                 // radian/giây khi gạt hết cần phải
    this.invertY = false;
    this.enabled = true;
    this.bind();
  }

  bind() {
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      this.lastDevice = 'keyboard';
      this.keys.add(e.code);
      const a = KEYMAP[e.code];
      if (a && !e.repeat) { this.pressed.add(a); e.preventDefault(); }
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.sprint = false; });
    // chuột: bấm vào màn chơi để khoá con trỏ, rê để nhìn; trái = đấm, phải = đá
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.lastDevice === 'touch' || !this.enabled) return;
      if (document.pointerLockElement !== this.canvas) { this.canvas.requestPointerLock?.(); return; }
      if (e.button === 0) this.pressed.add('punch');
      if (e.button === 2) this.pressed.add('kick');
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas) return;
      this.look.x -= e.movementX * this.mouseSens;
      this.look.y -= e.movementY * this.mouseSens * (this.invertY ? -1 : 1);
    });
    this.canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.pressed.add(e.deltaY > 0 ? 'zoomOut' : 'zoomIn'); }, { passive: false });
    addEventListener('touchstart', () => { this.lastDevice = 'touch'; }, { passive: true, capture: true });
  }

  get locked() { return document.pointerLockElement === this.canvas; }
  unlock() { if (this.locked) document.exitPointerLock(); }

  // ---- gọi từ điều khiển cảm ứng
  setTouchMove(x, y) { this.touchMove.x = x; this.touchMove.y = y; }
  addLook(dx, dy) { this.look.x += dx; this.look.y += dy * (this.invertY ? -1 : 1); }
  press(a) { this.pressed.add(a); }
  setTouchSprint(on) { this.touchSprint = on; }

  // đọc và xoá một hành động bấm
  consume(a) { if (this.pressed.has(a)) { this.pressed.delete(a); return true; } return false; }
  clearPresses() { this.pressed.clear(); }
  takeLook() { const l = { x: this.look.x, y: this.look.y }; this.look.x = 0; this.look.y = 0; return l; }

  // mỗi khung hình: đọc tay cầm, gộp hướng đi
  poll(dt) {
    const k = this.keys;
    let x = 0, y = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    let sprint = k.has('ShiftLeft') || k.has('ShiftRight');
    x += this.touchMove.x; y += this.touchMove.y;
    sprint = sprint || this.touchSprint;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const dz = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
      const lx = dz(p.axes[0] || 0), ly = dz(p.axes[1] || 0), rx = dz(p.axes[2] || 0), ry = dz(p.axes[3] || 0);
      const any = lx || ly || rx || ry || p.buttons.some((b) => b.pressed);
      if (any) { this.lastDevice = 'gamepad'; this.padActive = true; }
      x += lx; y -= ly;
      this.look.x -= rx * Math.abs(rx) * this.padSens * dt;
      this.look.y -= ry * Math.abs(ry) * this.padSens * 0.7 * dt * (this.invertY ? -1 : 1);
      const prev = this.padPrev[p.index] || [];
      p.buttons.forEach((b, i) => {
        if (b.pressed && !prev[i] && PADMAP[i]) this.pressed.add(PADMAP[i]);
      });
      if (p.buttons[7]?.value > 0.3 || p.buttons[10]?.pressed || p.buttons[6]?.value > 0.3) sprint = true;
      this.padPrev[p.index] = p.buttons.map((b) => b.pressed);
    }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    this.move.x = x; this.move.y = y;
    this.sprint = sprint;
  }
}
