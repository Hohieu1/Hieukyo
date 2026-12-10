// Giao diện cửa hàng + luồng chơi của người chơi:
//  - quán ăn / cà phê: gọi món → ngồi vào ghế trống → ăn (hồi no / máu / thể lực dần) → chủ quán mang hoá đơn → trả tiền mặt.
//    Đứng dậy bỏ đi khi chưa trả (ra xa quán 9 m) = ăn quỵt: chủ quán la lên, ghi nợ, không bán cho tới khi trả nợ.
//  - tạp hoá / cửa hàng cây xăng: mua là dùng ngay
//  - thời trang: thử đồ (xem ngay trên người), mua, đổi đồ đã có; tiệm sửa xe bán mũ bảo hiểm
//  - ngân hàng (giờ hành chính): gửi / rút không phí; ATM 24/7: rút tiền, phí 1.100 ₫/lần; lãi 0,1%/ngày trong game
//  - sửa xe, đổ xăng: hiện bảng giá dịch vụ, cần xe máy riêng (bước 6: lái xe) nên chưa bấm được
import { CATALOG, byId, DEFAULT_WEAR } from '../player/outfit.js';
import { vnd, hoursText, SAYS, TYPE_NAME } from '../world/shops.js';
import { FUEL_PRICE } from '../player/driving.js';

const EAT = new Set(['pho', 'com', 'cafe']);
const ATM_FEE = 1100;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export class ShopUI {
  constructor(game) {
    this.g = game;
    this.el = document.getElementById('shop');
    this.isOpen = false;
    this.meal = null;
    this.state = { owned: CATALOG.filter((c) => c.price === 0).map((c) => c.id), wear: { ...DEFAULT_WEAR }, debt: {}, day: 0 };
    this.el.addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (b && !b.disabled) this.act(b.dataset.k, b.dataset.v); });
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  get stats() { return this.g.stats; }
  say(v, text, secs = 3) {
    const sl = v.slots.find((s) => s.vendor && s.ped && !s.ped.loading);
    if (sl) this.g.pop?.peds.life.bub.show(sl.ped, text, secs, 'happy');
    this.g.hud.toast(`${v.name}: “${text}”`, secs);
  }

  // ---------------------------------------------------------------- mở / đóng
  open(v, kind = 'main') {
    this.v = v; this.kind = kind; this.order = {}; this.tab = 'jacket'; this.trial = null;
    this.isOpen = true; this.el.hidden = false;
    this.g.input.unlock();
    if (kind === 'main' && v.open && this.state.debt[v.name] == null) {
      if (EAT.has(v.type) && this.meal?.v === v && !this.meal.paid) this.view = 'bill';
      else { this.view = 'menu'; if (Math.random() < 0.7) this.say(v, SAYS.greet[v.type] || 'Mời anh!', 2.2); }
    } else this.view = 'menu';
    if (this.meal?.v === v && !this.meal.paid) this.view = 'bill';
    this.render();
  }

  close() {
    if (this.trial) { this.g.outfit?.apply(this.state.wear); this.trial = null; }
    this.isOpen = false; this.el.hidden = true;
    this.g.input.clearPresses(); this.g.last = performance.now();
  }

  // ---------------------------------------------------------------- vẽ
  render() {
    const v = this.v, S = this.stats;
    const head = `<h2>${esc(this.kind === 'atm' ? 'ATM Sông Hồng 24/7' : this.kind === 'pump' ? 'Trụ bơm xăng' : v.name)}</h2>
      <div class="sub">${TYPE_NAME[v.type]} · ${hoursText(v.hours)} · ${v.open ? '<span class="open">đang mở cửa</span>' : '<span class="closed">đã đóng cửa</span>'}</div>`;
    let body = '';
    const debt = this.state.debt[v.name];
    if (debt != null && this.kind === 'main') {
      body = `<div class="note">Chủ quán nhớ mặt bạn: lần trước ăn quỵt ${vnd(debt)}. Trả nợ thì mới bán tiếp.</div>
        <div class="row"><button class="s y" data-k="paydebt" ${S.money < debt ? 'disabled' : ''}>Trả nợ ${vnd(debt)}</button></div>`;
    } else if (this.kind === 'atm') body = this.atmView();
    else if (this.kind === 'pump') body = this.servicesView('gas');
    else if (!v.open) body = `<div class="note">Cửa hàng đã đóng. Giờ mở cửa: ${hoursText(v.hours)}.${v.type === 'bank' ? ' Cây ATM bên cạnh vẫn rút được tiền 24/7.' : ''}</div>`;
    else if (this.view === 'bill') body = this.billView();
    else if (EAT.has(v.type)) body = this.eatView();
    else if (v.type === 'mart' || v.type === 'gas') body = this.buyView(v.menu) + (v.type === 'gas' ? `<h3>Đổ xăng</h3>${this.servicesView('gas')}` : '');
    else if (v.type === 'fashion') body = this.fashionView();
    else if (v.type === 'repair') body = this.servicesView('repair') + `<h3>Phụ kiện</h3>` + this.wearRows(['ac_helmet']);
    else if (v.type === 'bank') body = this.bankView();
    this.el.innerHTML = `${head}${body}
      <div class="wallet"><span>Tiền mặt: <b>${vnd(S.money)}</b></span><span>Tài khoản: <b>${vnd(S.bank)}</b></span><span>No: <b>${Math.round(S.food)}%</b></span></div>
      <button data-k="close" class="s" style="width:100%;margin-top:10px;padding:10px">Đóng (Esc)</button>`;
  }

  fx(it) {
    const a = [];
    if (it.food) a.push(`+${it.food} no`); if (it.hp) a.push(`+${it.hp} máu`); if (it.st) a.push(`+${it.st} thể lực`);
    return a.join(' · ');
  }

  eatView() {
    const v = this.v;
    const rows = v.menu.map((it) => `<div class="item"><span class="n">${esc(it.name)}<span class="d">${this.fx(it)}</span></span><span class="p">${vnd(it.price)}</span>
      <button class="s" data-k="dec" data-v="${it.id}">−</button><b style="min-width:16px;text-align:center">${this.order[it.id] || 0}</b><button class="s" data-k="inc" data-v="${it.id}">+</button></div>`).join('');
    const tot = this.orderTotal();
    const free = v.slots.some((s) => s.cust && s.seat && !s.ped && !s.player);
    return `${rows}<div class="tot"><span>Tạm tính</span><span>${vnd(tot)}</span></div>
      ${free ? '' : '<div class="note">Hết chỗ ngồi, đợi khách đứng dậy một lát.</div>'}
      <div class="note" style="color:#9fb4c8">Ăn trước, trả tiền sau khi chủ quán mang hoá đơn ra.</div>
      <button class="s y" style="width:100%;padding:10px" data-k="sit" ${tot && free ? '' : 'disabled'}>Gọi món & ngồi ${v.type === 'cafe' ? 'uống' : 'ăn'}</button>`;
  }

  orderTotal() { return Object.entries(this.order).reduce((a, [id, n]) => a + (this.v.menu.find((m) => m.id === id)?.price || 0) * n, 0); }

  billView() {
    const m = this.meal, S = this.stats;
    const lines = m.items.map(({ it, n }) => `<div><span>${n} × ${esc(it.name)}</span><span>${vnd(it.price * n)}</span></div>`).join('');
    const ok = S.money >= m.total;
    return `<div class="bill"><div><b>${esc(this.v.name.toUpperCase())}</b><span>HOÁ ĐƠN</span></div><hr>${lines}<hr><div><b>TỔNG</b><b>${vnd(m.total)}</b></div></div>
      ${m.eaten ? '' : `<div class="note" style="color:#9fb4c8">Đang ${this.v.type === 'cafe' ? 'uống' : 'ăn'}: ${Math.round(m.t / m.dur * 100)}%</div>`}
      ${ok ? '' : `<div class="note">Không đủ tiền mặt (thiếu ${vnd(m.total - S.money)}). Cây ATM ở Ngân Hàng Sông Hồng, cách vài nhà.</div>`}
      <button class="s y" style="width:100%;padding:10px" data-k="paybill" ${ok ? '' : 'disabled'}>Trả tiền mặt ${vnd(m.total)}</button>`;
  }

  buyView(menu) {
    return menu.map((it) => `<div class="item"><span class="n">${esc(it.name)}<span class="d">${this.fx(it)}</span></span><span class="p">${vnd(it.price)}</span>
      <button class="s y" data-k="buy" data-v="${it.id}" ${this.stats.money < it.price ? 'disabled' : ''}>Mua</button></div>`).join('');
  }

  // dịch vụ cho xe: cần xe của bạn (hoặc xe đang lái) đỗ gần quầy / trụ bơm
  servicesView(type) {
    const D = this.g.drive, v = this.v;
    const V = D?.vehicleNear(v.ix, v.iz, type === 'gas' ? 16 : 9);
    const rows = this.svcRows(type, V, D);
    const disabled = !V || !v.open;
    const list = rows.map(([id, n, p]) => `<div class="item"><span class="n">${esc(n)}</span><span class="p">${p ? vnd(p) : 'miễn phí'}</span><button class="s" data-k="svc" data-v="${id}" ${disabled || p > this.stats.money || (id !== 'tire' && p === null) ? 'disabled' : ''}>Chọn</button></div>`).join('');
    let note;
    if (!v.open) note = 'Đã đóng cửa — quay lại trong giờ mở cửa.';
    else if (!V) note = 'Đưa xe của bạn (hoặc xe vừa lấy được) vào sát quầy / trụ bơm. Đứng cạnh một chiếc xe bấm F để lên xe.';
    else {
      const S = D.specOf(V);
      note = `Xe: ${esc(D.vname(V))} — ${V.name === 'moto_escooter' ? 'pin ' + Math.round(V.fuel / S.tank * 100) + '%' : 'xăng ' + V.fuel.toFixed(1) + ' / ' + S.tank + ' lít'} · độ bền ${Math.round(V.hp)}%`;
    }
    return list + `<div class="note" style="color:#9fb4c8">${note}</div>`;
  }

  svcRows(type, V, D) {
    if (type === 'gas') {
      if (V?.name === 'moto_escooter') return [['tire', 'Bơm lốp', 0], ['charge', 'Sạc nhanh xe điện (đầy pin)', 15000]];
      const need = V ? Math.max(0, D.specOf(V).tank - V.fuel) : 0;
      const r = (n, price) => Math.ceil(n * price / 1000) * 1000;
      return [
        ['fill95', `Xăng RON 95 — đổ đầy${V ? ` (${need.toFixed(1)} lít)` : ''}`, V ? r(need, FUEL_PRICE.ron95) : 94000],
        ['fillE5', `Xăng E5 RON 92 — đổ đầy${V ? ` (${need.toFixed(1)} lít)` : ''}`, V ? r(need, FUEL_PRICE.e5) : 89000],
        ['f50', 'Đổ 50.000 ₫ xăng RON 95', 50000],
        ['tire', 'Bơm lốp', 0],
      ];
    }
    const per = !V ? 2500 : V.kind === 'moto' ? 2500 : V.kind === 'truck' ? 12000 : 9000;
    const dmg = V ? 100 - V.hp : 0;
    return [
      ['fix', `Sửa toàn bộ (gò, hàn, thay phụ tùng)${V ? ` — hỏng ${Math.round(dmg)}%` : ''}`, dmg > 0.5 ? Math.max(20000, Math.ceil(dmg * per / 1000) * 1000) : 0],
      ['oil', 'Thay dầu máy (+10% độ bền)', V?.kind === 'moto' || !V ? 110000 : 450000],
      ['brake', 'Thay má phanh (+6% độ bền)', V?.kind === 'moto' || !V ? 80000 : 350000],
      ['tube', 'Vá săm', 30000],
      ['wash', 'Rửa xe', V?.kind === 'moto' || !V ? 30000 : 80000],
      ['tire', 'Bơm lốp', 5000],
    ];
  }

  service(id) {
    const D = this.g.drive, v = this.v, hud = this.g.hud;
    const type = this.kind === 'pump' || v.type === 'gas' ? 'gas' : 'repair';
    const V = D?.vehicleNear(v.ix, v.iz, type === 'gas' ? 16 : 9);
    if (!V || !v.open) return;
    const row = this.svcRows(type, V, D).find((r) => r[0] === id);
    if (!row) return;
    const [, name, price] = row;
    if (id === 'fix' && price === 0) { hud.toast('Xe không hỏng gì cả', 1.5); return; }
    if (price > 0 && !this.stats.pay(price)) return;
    this.spent(price);
    const S = D.specOf(V);
    if (id === 'fill95' || id === 'fillE5' || id === 'charge') { V.fuel = S.tank; D.stats.refuels++; }
    if (id === 'f50') { V.fuel = Math.min(S.tank, V.fuel + 50000 / FUEL_PRICE.ron95); D.stats.refuels++; }
    if (id === 'fix') { V.hp = 100; D.warnedDead = false; D.stats.repairs++; }
    if (id === 'oil') V.hp = Math.min(100, V.hp + 10);
    if (id === 'brake') V.hp = Math.min(100, V.hp + 6);
    hud.toast(`${name}${price ? ` (−${vnd(price)})` : ''}`, 2.5);
    this.say(v, type === 'gas' ? pick(['Xong rồi anh nhé!', 'Đầy bình rồi ạ', 'Anh đi cẩn thận nhé']) : pick(['Xong rồi, chạy ngon lành!', 'Lần sau đi chậm thôi anh', 'Máy móc ổn cả rồi']), 2.2);
  }

  fashionView() {
    const tabs = [['jacket', 'Áo khoác'], ['shirt', 'Áo trong'], ['pants', 'Quần'], ['acc', 'Phụ kiện']];
    const t = tabs.map(([k, n]) => `<button class="s ${this.tab === k ? 'y' : ''}" data-k="tab" data-v="${k}">${n}</button>`).join('');
    const ids = CATALOG.filter((c) => c.slot === this.tab && c.id !== 'ac_helmet').map((c) => c.id);
    return `<div class="row">${t}</div>${this.wearRows(ids)}<div class="note" style="color:#9fb4c8">Bấm “Thử” để xem ngay trên người (camera sau lưng). Đóng mà chưa mua thì trả lại đồ đang mặc.</div>`;
  }

  wearRows(ids) {
    const st = this.state, S = this.stats;
    return ids.map((id) => {
      const c = byId.get(id), own = st.owned.includes(id), on = st.wear[c.slot] === id;
      const btn = on ? '<button class="s" disabled>Đang mặc</button>'
        : own ? `<button class="s y" data-k="wear" data-v="${id}">Mặc</button>`
          : `<button class="s" data-k="try" data-v="${id}">Thử</button><button class="s y" data-k="buywear" data-v="${id}" ${S.money < c.price ? 'disabled' : ''}>Mua</button>`;
      return `<div class="item"><span class="n">${esc(c.name)}${this.trial === id ? ' <span class="d" style="display:inline;color:#8fe38a">đang thử</span>' : ''}</span><span class="p">${own ? 'đã có' : vnd(c.price)}</span>${btn}</div>`;
    }).join('');
  }

  bankView() {
    const S = this.stats;
    const amt = [100000, 500000, 1000000, 2000000];
    return `<div class="note" style="color:#9fb4c8">Giao dịch tại quầy không mất phí. Lãi suất 0,1%/ngày (cộng lúc 0:00 trong game).</div>
      <h3>Rút tiền</h3><div class="row">${amt.map((a) => `<button class="s y" data-k="wd" data-v="${a}" ${S.bank < a ? 'disabled' : ''}>${vnd(a)}</button>`).join('')}</div>
      <h3>Gửi tiền</h3><div class="row">${amt.map((a) => `<button class="s" data-k="dep" data-v="${a}" ${S.money < a ? 'disabled' : ''}>${vnd(a)}</button>`).join('')}
      <button class="s" data-k="dep" data-v="all" ${S.money < 1000 ? 'disabled' : ''}>Gửi hết</button></div>`;
  }

  atmView() {
    const S = this.stats;
    const amt = [100000, 200000, 500000, 1000000, 2000000];
    return `<div class="note" style="color:#9fb4c8">Số dư khả dụng: ${vnd(S.bank)} · phí rút ${vnd(ATM_FEE)}/lần · ATM chỉ rút, gửi tiền tại quầy giờ hành chính.</div>
      <div class="row">${amt.map((a) => `<button class="s y" data-k="atm" data-v="${a}" ${S.bank < a + ATM_FEE ? 'disabled' : ''}>${vnd(a)}</button>`).join('')}</div>`;
  }

  // ---------------------------------------------------------------- hành động
  act(k, val) {
    const v = this.v, S = this.stats, st = this.state, hud = this.g.hud;
    if (k === 'close') return this.close();
    if (k === 'inc') this.order[val] = (this.order[val] || 0) + 1;
    if (k === 'dec') this.order[val] = Math.max(0, (this.order[val] || 0) - 1);
    if (k === 'sit') return this.startMeal();
    if (k === 'paybill') return this.payBill();
    if (k === 'paydebt') {
      const d = st.debt[v.name];
      if (d != null && S.pay(d)) { delete st.debt[v.name]; this.spent(d); this.say(v, 'Thôi được, lần sau đừng thế nữa nhé!'); }
    }
    if (k === 'buy') {
      const it = v.menu.find((m) => m.id === val);
      if (it && S.pay(it.price)) { S.eat(it); this.spent(it.price); hud.toast(`Đã mua ${it.name} (−${vnd(it.price)}) ${this.fx(it)}`, 2.5); }
    }
    if (k === 'svc') this.service(val);
    if (k === 'tab') this.tab = val;
    if (k === 'try') { this.trial = val; const c = byId.get(val); this.g.outfit?.apply({ ...st.wear, [c.slot]: val }); }
    if (k === 'wear' || k === 'buywear') {
      const c = byId.get(val);
      if (k === 'buywear') { if (!S.pay(c.price)) return; st.owned.push(val); this.spent(c.price); hud.toast(`Đã mua ${c.name} (−${vnd(c.price)})`, 2.5); if (Math.random() < 0.8) this.say(v, 'Anh mặc hợp lắm!', 2); }
      st.wear = { ...st.wear, [c.slot]: val };
      this.trial = null;
      this.g.outfit?.apply(st.wear);
    }
    if (k === 'wd') { const a = +val; if (S.bank >= a) { S.bank -= a; S.money += a; hud.toast(`Đã rút ${vnd(a)} tại quầy`, 2); } }
    if (k === 'dep') { const a = val === 'all' ? Math.floor(S.money / 1000) * 1000 : +val; if (S.money >= a && a > 0) { S.money -= a; S.bank += a; hud.toast(`Đã gửi ${vnd(a)} vào tài khoản`, 2); } }
    if (k === 'atm') { const a = +val; if (S.bank >= a + ATM_FEE) { S.bank -= a + ATM_FEE; S.money += a; hud.toast(`ATM: rút ${vnd(a)} (phí ${vnd(ATM_FEE)})`, 2.5); } }
    this.render();
  }

  spent(n) { if (this.g.shops) this.g.shops.stats.playerSpent += n; }

  // ---------------------------------------------------------------- ăn tại quán
  startMeal() {
    const v = this.v;
    const items = Object.entries(this.order).filter(([, n]) => n > 0).map(([id, n]) => ({ it: v.menu.find((m) => m.id === id), n }));
    if (!items.length) return;
    const ctl = this.g.ctrl;
    // ghế trống gần người chơi nhất
    const seats = v.slots.filter((s) => s.cust && s.seat && !s.ped && !s.player)
      .sort((a, b) => Math.hypot(a.x - ctl.pos.x, a.z - ctl.pos.z) - Math.hypot(b.x - ctl.pos.x, b.z - ctl.pos.z));
    const sl = seats[0];
    if (!sl) return;
    sl.player = true;
    const total = items.reduce((a, { it, n }) => a + it.price * n, 0);
    const dur = Math.max(4, items.reduce((a, { it, n }) => a + (it.secs || 3) * n, 0));
    this.meal = { v, sl, items, total, dur, t: 0, eaten: false, paid: false, gone: false };
    this.close();
    ctl.seatAt(sl.x, sl.z, sl.yaw, sl.seat, v.type === 'cafe' ? 'drink' : 'eat');
    this.say(v, v.type === 'cafe' ? 'Có ngay, anh ngồi chờ tí!' : 'Có ngay! Anh ngồi đi.', 2.5);
  }

  payBill() {
    const m = this.meal, S = this.stats;
    if (!m || !S.pay(m.total)) return;
    m.paid = true;
    this.spent(m.total);
    this.g.shops.stats.served++; this.g.shops.stats.revenue += m.total;
    this.say(m.v, pick(SAYS.thanks), 2.5);
    this.g.hud.toast(`Đã trả ${vnd(m.total)} cho ${m.v.name}`, 2.5);
    this.close();
    if (m.eaten && this.g.ctrl.state !== 'seat') this.endMeal();
  }

  endMeal() { if (this.meal) { this.meal.sl.player = false; this.meal = null; } }

  // gọi mỗi khung (khi game đang chạy)
  update(dt) {
    const m = this.meal;
    if (!m) return null;
    const ctl = this.g.ctrl, S = this.stats;
    const seated = ctl.state === 'seat';
    if (seated && !m.eaten) {
      const k = Math.min(dt, m.dur - m.t) / m.dur;
      m.t += dt;
      for (const { it, n } of m.items) S.eat({ food: (it.food || 0) * n * k, hp: (it.hp || 0) * n * k, st: (it.st || 0) * n * k });
      if (m.t >= m.dur) {
        m.eaten = true;
        if (!m.paid) { this.say(m.v, m.v.type === 'cafe' ? 'Anh uống xong chưa, em tính tiền nhé!' : 'Anh ăn xong rồi ạ? Em tính tiền nhé!', 3); this.open(m.v); }
      }
      return `${m.v.type === 'cafe' ? 'Đang uống' : 'Đang ăn'}… ${Math.round(m.t / m.dur * 100)}% — đi để đứng dậy`;
    }
    if (!seated) {
      m.sl.player = false;
      if (m.paid) { this.endMeal(); return null; }
      // bỏ đi khi chưa trả tiền
      const d = Math.hypot(ctl.pos.x - m.v.ix, ctl.pos.z - m.v.iz);
      if (d > 9) { this.dineDash(); return null; }
      return `<kbd>E</kbd>Chưa trả tiền ${vnd(m.total)} — quay lại quầy ${m.v.name}`;
    }
    return m.paid ? 'Đã trả tiền — đi để đứng dậy' : `<kbd>E</kbd>Gọi tính tiền (${vnd(m.total)})`;
  }

  dineDash() {
    const m = this.meal;
    this.state.debt[m.v.name] = m.total;
    this.g.shops.stats.dineDash++;
    this.say(m.v, 'Ơ kìa! Ăn xong không trả tiền à! Đứng lại!', 4);
    this.g.bus.emit('crime', { kind: 'an_quyt', x: m.v.ix, z: m.v.iz, amount: m.total, where: m.v.name });
    // người quanh đó quay ra nhìn
    const peds = this.g.pop?.peds;
    if (peds) for (const P of peds.list) if (!P.dead && !P.loading && Math.hypot(P.x - m.v.ix, P.z - m.v.iz) < 14 && P.mode === 'act' && !P.slot?.vendor) peds.life.say?.(P, 'Ăn quỵt kìa!', 'angry');
    this.g.hud.toast(`Bạn đã ăn quỵt ${vnd(m.total)} ở ${m.v.name}! Chủ quán ghi nợ, không bán cho bạn nữa.`, 4);
    this.meal = null;
  }

  // lãi ngân hàng mỗi ngày trong game
  newDay() {
    const S = this.stats;
    const i = Math.floor(S.bank * 0.001);
    if (i > 0) { S.bank += i; this.g.hud.toast(`Ngân hàng: cộng lãi ${vnd(i)}`, 3); }
    this.state.day++;
  }

  toJSON() { return { owned: this.state.owned, wear: this.state.wear, debt: this.state.debt, day: this.state.day }; }
  load(d) {
    if (!d) return;
    if (Array.isArray(d.owned)) this.state.owned = [...new Set([...this.state.owned, ...d.owned.filter((id) => byId.has(id))])];
    if (d.wear) this.state.wear = { ...DEFAULT_WEAR, ...Object.fromEntries(Object.entries(d.wear).filter(([, id]) => byId.has(id))) };
    if (d.debt) this.state.debt = { ...d.debt };
    this.state.day = d.day || 0;
    this.g.outfit?.apply(this.state.wear);
  }
}
