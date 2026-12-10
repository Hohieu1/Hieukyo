// Điều khiển cảm ứng cho iPhone: cần ảo bên trái (đẩy hết = chạy), vuốt nửa phải màn hình để xoay camera,
// chụm 2 ngón để phóng to / thu nhỏ, các nút hành động.
export class Touch {
  constructor(input, canvas) {
    this.input = input;
    this.root = document.getElementById('touch');
    this.stick = document.getElementById('stick');
    this.knob = this.stick.querySelector('.knob');
    this.stickId = null;
    this.looks = new Map();
    this.sens = 0.0055;
    this.pinch = null;

    this.stick.addEventListener('pointerdown', (e) => { e.preventDefault(); this.stickId = e.pointerId; this.stick.setPointerCapture(e.pointerId); this.moveStick(e); });
    this.stick.addEventListener('pointermove', (e) => { if (e.pointerId === this.stickId) this.moveStick(e); });
    const end = (e) => { if (e.pointerId === this.stickId) { this.stickId = null; this.input.setTouchMove(0, 0); this.knob.style.transform = ''; } };
    this.stick.addEventListener('pointerup', end);
    this.stick.addEventListener('pointercancel', end);

    for (const b of this.root.querySelectorAll('button[data-a]')) {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.input.press(b.dataset.a); b.classList.add('on'); });
      const off = () => b.classList.remove('on');
      b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
    }
    const sp = this.root.querySelector('[data-hold=sprint]');
    sp.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); sp.setPointerCapture(e.pointerId); this.input.setTouchSprint(true); sp.classList.add('on'); });
    const spOff = () => { this.input.setTouchSprint(false); sp.classList.remove('on'); };
    sp.addEventListener('pointerup', spOff); sp.addEventListener('pointercancel', spOff);

    // vuốt nhìn trên vùng màn chơi
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.looks.size === 2) this.pinch = this.spread();
    });
    canvas.addEventListener('pointermove', (e) => {
      const l = this.looks.get(e.pointerId);
      if (!l) return;
      if (this.looks.size >= 2) {
        l.x = e.clientX; l.y = e.clientY;
        const s = this.spread();
        if (this.pinch && Math.abs(s - this.pinch) > 40) { this.input.press(s > this.pinch ? 'zoomIn' : 'zoomOut'); this.pinch = s; }
        return;
      }
      this.input.addLook(-(e.clientX - l.x) * this.sens, -(e.clientY - l.y) * this.sens);
      l.x = e.clientX; l.y = e.clientY;
    });
    const lend = (e) => { this.looks.delete(e.pointerId); if (this.looks.size < 2) this.pinch = null; };
    canvas.addEventListener('pointerup', lend);
    canvas.addEventListener('pointercancel', lend);
  }

  spread() { const [a, b] = [...this.looks.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }

  moveStick(e) {
    const r = this.stick.getBoundingClientRect();
    const R = r.width / 2;
    let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    this.knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
    this.input.setTouchMove(x, -y);
  }

  show(on) { this.root.hidden = !on; }

  // nút Xe: hiện khi có xe trong tầm tay / đang lái
  setVehicle(text) {
    const b = this.root.querySelector('button[data-a=vehicle]');
    if (!b || this.vehText === text) return;
    this.vehText = text; b.hidden = !text; if (text) b.textContent = text;
  }

  // đang lái: nút Nhảy = phanh tay, Đấm = còi, Đá = đèn
  setDriving(on) {
    const L = on ? { jump: 'Phanh tay', punch: 'Còi', kick: 'Đèn' } : { jump: 'Nhảy', punch: 'Đấm', kick: 'Đá' };
    for (const [a, t] of Object.entries(L)) { const b = this.root.querySelector(`button[data-a=${a}]`); if (b) b.textContent = t; }
    const sp = this.root.querySelector('[data-hold=sprint]'); if (sp) sp.textContent = on ? 'Tăng tốc' : 'Chạy';
  }

  // nhãn nút tương tác (Ngồi / Vào / Tính tiền)
  setAction(text) {
    if (this.actText === text) return;
    this.actText = text;
    const b = this.root.querySelector('button[data-a=interact]');
    if (b) b.textContent = text;
  }
}
