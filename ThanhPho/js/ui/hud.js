// HUD: thanh máu / thể lực, đồng hồ, tiền, tên đường + khu vực, thông báo ngắn.
const fmt = new Intl.NumberFormat('vi-VN');

export class Hud {
  constructor() {
    this.root = document.getElementById('hud');
    this.hp = this.root.querySelector('.hp i');
    this.stBar = this.root.querySelector('.bar.st');
    this.st = this.root.querySelector('.st i');
    this.clock = document.getElementById('clock');
    this.money = document.getElementById('money');
    this.street = document.querySelector('#street b');
    this.area = document.querySelector('#street span');
    this.toastEl = document.getElementById('toast');
    this.toastT = 0;
    this.last = {};
  }

  show(on) { this.root.hidden = !on; }

  set(key, el, v, fn) { if (this.last[key] !== v) { this.last[key] = v; fn(el, v); } }

  update(dt, { stats, time, street, area }) {
    this.set('hp', this.hp, Math.round(stats.health / stats.maxHealth * 200) / 2, (e, v) => { e.style.width = v + '%'; });
    this.set('st', this.st, Math.round(stats.stamina / stats.maxStamina * 200) / 2, (e, v) => { e.style.width = v + '%'; });
    this.set('w', this.stBar, stats.winded, (e, v) => e.classList.toggle('winded', v));
    this.set('clock', this.clock, time, (e, v) => { e.textContent = v; });
    this.set('money', this.money, stats.money, (e, v) => { e.textContent = fmt.format(v) + ' ₫'; });
    this.set('street', this.street, street || '', (e, v) => { e.textContent = v; });
    this.set('area', this.area, area || '', (e, v) => { e.textContent = v; });
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.toastEl.classList.remove('on');
  }

  toast(msg, sec = 2.5) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('on');
    this.toastT = sec;
  }
}
