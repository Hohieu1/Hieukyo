// Giao diện cảm ứng: thanh tài nguyên, các tab, bảng thông tin, đặt công trình, ra lệnh, bản đồ nhỏ, menu.
import { RES, RES_KEYS, FOODS, POP_ICON, HOUSE_ICON, BUILDINGS, BUILD_ORDER, ERAS, JOBS, TOOL_BONUS, WEAPONS, ARMORS } from './data.js';
import { QUESTS } from './quests.js';
import { TRIBES } from './explore.js';
import { FOW } from './fow.js';
import { Villager } from './villagers.js';
import { Building } from './buildings.js';
import { WORLD, HALF } from './config.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// màu đánh dấu mỏ trên bản đồ (khớp màu đá ngoài thế giới)
const ORE = { flint: { name: 'Đá lửa', color: '#8e95b8' }, copper: { name: 'Đồng', color: '#3fbf8a' }, iron: { name: 'Sắt', color: '#c0603a' }, gold: { name: 'Vàng', color: '#ffd040' } };
const SHOW_RES = ['wood', 'stone', 'berry', 'meat', 'fish', 'grain', 'water', 'tools', 'hide', 'bone', 'flint', 'copper', 'iron', 'gold', 'gem'];

export class UI {
  constructor(game) {
    this.g = game;
    this.tab = null; this.view = null;
    this.placing = null; this.ordering = false;
    this.sheetDown = false;
    $('sheetClose').onclick = () => { this.closeSheet(); this.g.selected = null; };
    document.querySelectorAll('#tabs button').forEach((b) => (b.onclick = () => (this.tab === b.dataset.tab ? this.closeSheet() : this.openTab(b.dataset.tab))));
    document.querySelectorAll('#camBtns button').forEach((b) => (b.onclick = () => {
      const r = this.g.rig;
      ({ rotl: () => r.rotate(1), rotr: () => r.rotate(-1), in: () => r.zoom(0.75), out: () => r.zoom(1.33), home: () => { const c = this.g.campfire(); r.follow = null; r.focus(c.x, c.z + 3, 40); },
        sound: () => { this.g.audio.toggleMute(); this.g.saveSettings(); this.soundIcon(); if (this.view === 'menu') this.refreshSheet(); } })[b.dataset.cam]();
    }));
    this.soundIcon();
    // tiếng bấm nút
    document.addEventListener('pointerdown', (e) => {
      const b = e.target.closest?.('button');
      if (b) this.g.audio?.event(b.closest('#tabs') ? 'tab' : 'click');
    }, true);
    $('speedBtn').onclick = () => {
      const g = this.g;
      if (g.paused) { g.paused = false; g.speed = 1; } else if (g.speed === 1) g.speed = 2; else if (g.speed === 2) g.speed = 4; else g.paused = true;
      this.update();
    };
    $('eraBtn').onclick = () => this.openEra();
    $('placeCancel').onclick = () => this.cancelPlace();
    $('placeRot').onclick = () => { if (this.placing) { this.placing.rot += Math.PI / 2; this.refreshGhost(); } };
    $('placeOk').onclick = () => this.confirmPlace();
    $('res').onclick = () => {
      if (this.view === 'store') return this.closeSheet();
      this.cancelPlace(); this.tab = null;
      document.querySelectorAll('#tabs button').forEach((b) => b.classList.remove('on'));
      this.openSheet('Kho tài nguyên', 'store');
    };
    $('orderCancel').onclick = () => { this.ordering = false; $('orderBar').hidden = true; };
    const body = $('sheetBody');
    body.addEventListener('pointerdown', () => (this.sheetDown = true));
    addEventListener('pointerup', () => setTimeout(() => (this.sheetDown = false), 50));
    body.addEventListener('input', (e) => {
      const k = e.target.dataset?.vol;
      if (!k) return;
      this.g.audio.setVolume(k, e.target.value / 100, false); // chưa ghi vào cài đặt để bảng không vẽ lại khi đang kéo
    });
    body.addEventListener('change', (e) => { const k = e.target.dataset?.vol; if (k) { this.g.audio.setVolume(k, e.target.value / 100); this.g.saveSettings(); this.soundIcon(); if (e.target.dataset.vol === 'sfx') this.g.audio.event('good'); } });
    body.addEventListener('click', (e) => { const t = e.target.closest('[data-act]'); if (t) this.act(t.dataset.act, t.dataset, t); });
    // không cho chạm trên giao diện lọt xuống bản đồ
    for (const id of ['hud', 'modal', 'start']) $(id).addEventListener('pointerdown', (e) => { if (e.target.id !== 'hud') e.stopPropagation(); });
    this.miniBase = null;
  }

  show() { $('hud').hidden = false; this.update(); }

  // ---------------- Thanh trên ----------------
  update() {
    const g = this.g;
    if (!g.started) return;
    const pop = g.villagers.length, cap = g.housingCap();
    let html = `<span class="r pop" title="Dân số / chỗ ở">${POP_ICON}<b>${pop}</b><small>/${cap}</small></span>`;
    for (const k of SHOW_RES) {
      const n = Math.floor(g.res[k]);
      const low = (FOODS.includes(k) && g.foodTotal() < pop * 2) || (k === 'water' && n < pop * 2);
      const full = n >= g.cap(k);
      html += `<span class="r ${low ? 'low' : ''} ${n === 0 ? 'zero' : ''}" title="${RES[k].name}">${RES[k].icon}<span class="rv"><b>${n}</b><i>${full ? 'đầy' : RES[k].short || RES[k].name}</i></span></span>`;
    }
    if (html !== this.lastRes) { $('res').innerHTML = html; this.lastRes = html; }
    const h = g.env.hour, hh = Math.floor(h), mm = Math.floor((h - hh) * 60 / 10) * 10;
    $('clockTime').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    $('clockDay').textContent = `Ngày ${g.env.day} · ${g.env.weatherName}`;
    $('speedBtn').textContent = g.paused ? '❚❚' : 'x' + g.speed;
    $('eraName').textContent = ERAS[g.era].short;
    const miss = g.eraCheck();
    $('eraProg').textContent = miss == null ? 'Thời kỳ cuối' : miss.length ? 'Thời kỳ tiếp: còn ' + miss.length + ' điều kiện' : 'Sẵn sàng tiến lên!';
    $('eraBtn').style.borderColor = miss && !miss.length ? '#f2b75c' : '';
    if (this.placing) this.refreshGhost();
    if (this.view && !this.sheetDown) this.refreshSheet();
    if (this.view === 'explore') this.drawMini();
  }

  // ---------------- Bảng trượt ----------------
  openSheet(title, view) {
    this.view = view; $('sheetTitle').textContent = title; $('sheet').hidden = false; document.body.classList.add('sheet-open');
    $('sheetBody').scrollTop = 0; this.lastSheet = null;
    this.refreshSheet();
  }
  closeSheet() {
    $('sheet').hidden = true; this.view = null; this.tab = null; document.body.classList.remove('sheet-open');
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.remove('on'));
  }
  openTab(tab) {
    if (tab !== 'build') this.cancelPlace();
    this.g.selected = null;
    this.tab = tab;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'quests') this.questDot(false);
    const titles = { build: 'Xây dựng', people: 'Dân làng', quests: 'Nhiệm vụ', explore: 'Khám phá', menu: 'Menu' };
    this.openSheet(titles[tab], tab);
  }
  refreshSheet() {
    if (!this.view) return;
    const fn = { store: () => this.vStore(), build: () => this.vBuild(), people: () => this.vPeople(), quests: () => this.vQuests(), explore: () => this.vExplore(), menu: () => this.vMenu(), era: () => this.vEra(), sel: () => this.vSel(), poi: () => this.vPOI() }[this.view];
    if (!fn) return;
    // Mỗi bảng có thể chia nhiều phần bằng <!--split-->: chỉ phần nào đổi mới vẽ lại, để nút bấm không bị thay giữa chừng
    const parts = fn().split('<!--split-->');
    const body = $('sheetBody');
    if (this.lastSheet == null || body.children.length !== parts.length) {
      body.innerHTML = parts.map(() => '<div></div>').join('');
      this.lastParts = [];
    }
    this.lastSheet = 1;
    let changed = false;
    parts.forEach((h, i) => { if (this.lastParts[i] !== h) { body.children[i].innerHTML = h; this.lastParts[i] = h; changed = true; } });
    if (changed && this.view === 'explore') { this.drawMini(true); this.bindMini(); }
  }
  costHtml(c, ok = true) {
    const g = this.g;
    const e = Object.entries(c || {});
    if (!e.length) return '<span>Miễn phí</span>';
    return e.map(([k, n]) => `<span class="${ok && g.res[k] < n ? 'no' : ''}">${RES[k].icon}${n}</span>`).join('');
  }

  vStore() {
    const g = this.g;
    return '<div class="store">' + SHOW_RES.map((k) => {
      const n = Math.floor(g.res[k]), cap = g.cap(k), pct = Math.min(100, n / cap * 100);
      return `<div class="srow ${n === 0 ? 'zero' : ''}">${RES[k].icon}<div class="sinfo"><div class="shead"><b>${RES[k].name}</b><span>${n} / ${cap}</span></div>
        <div class="sbar"><i style="width:${pct.toFixed(0)}%"></i></div><small>${RES[k].food ? 'Thức ăn · ' : ''}${RES[k].how || ''}</small></div></div>`;
    }).join('') + '</div><p class="note">Sức chứa tăng khi nâng cấp Lửa trại và xây thêm Kho chứa.</p>';
  }

  vBuild() {
    const g = this.g;
    return '<div class="grid">' + BUILD_ORDER.map((t) => {
      const d = BUILDINGS[t], lock = g.canBuildType(t), cost = d.cost[0], afford = g.has(cost);
      const n = g.buildings.list.filter((b) => b.type === t).length;
      return `<button class="card2 ${lock ? 'lock' : ''}" data-act="place" data-type="${t}">
        <h3>${d.name}${n ? ` <small style="color:var(--dim);font-size:13px">(${n})</small>` : ''}</h3><p>${lock || d.desc}</p>
        <div class="cost">${this.costHtml(cost)}</div>${!lock && !afford ? '<p style="color:#ff8a6a">Chưa đủ tài nguyên</p>' : ''}</button>`;
    }).join('') + '</div><p class="note">Mẹo: chọn công trình, kéo bản đồ để đưa khung xanh tới chỗ muốn xây, rồi bấm “Đặt ở đây”. Dân rảnh rỗi và thợ xây sẽ tự đến xây.</p>';
  }

  vPeople() {
    const g = this.g, V = g.villagers;
    const kids = V.filter((v) => v.isChild).length;
    const free = V.filter((v) => !v.isChild && v.job === 'idle').length;
    const jobs = ['wood', 'berry', 'water', 'stone', 'hunt', 'fish', 'warrior', 'farm', 'herd', 'craft'];
    let h = `<div class="kv"><dt>Dân số</dt><dd>${V.length} người (${kids} trẻ em) · chỗ ở ${g.housingCap()}</dd><dt>Rảnh rỗi</dt><dd>${free} người</dd>
      <dt>Lương thực</dt><dd>${Math.floor(g.foodTotal())} · Nước ${Math.floor(g.res.water)}</dd><dt>Năng suất</dt><dd>x${(g.res.tools > 0 ? TOOL_BONUS[g.era] : 1).toFixed(1)} ${g.res.tools > 0 ? '(có công cụ)' : '(chưa có công cụ)'}</dd>
      <dt>Vũ khí</dt><dd>${WEAPONS[g.gear.weapon].name} (sức đánh ${WEAPONS[g.gear.weapon].atk})</dd><dt>Giáp</dt><dd>${ARMORS[g.gear.armor].name}${ARMORS[g.gear.armor].def ? ` (đỡ ${Math.round(ARMORS[g.gear.armor].def * 100)}%)` : ''}</dd></div>`;
    h += '<div class="sec">Giao việc</div><div class="list">';
    for (const j of [...jobs, 'builder']) {
      const n = g.countJob(j);
      let slots = 0;
      if (j !== 'builder') for (const b of g.buildings.list) if (b.def.job === j && b.state !== 'construct') slots += b.slots();
      if (j !== 'builder' && !slots && !n) continue;
      h += `<div class="item"><div class="grow"><b>${JOBS[j].name}</b><small>${j === 'builder' ? 'Chuyên đi xây công trình' : `${n}/${slots} chỗ làm`}</small></div>
        <div class="stepper"><button data-act="jobminus" data-job="${j}" aria-label="Bớt">−</button><b>${n}</b><button data-act="jobplus" data-job="${j}" aria-label="Thêm">+</button></div></div>`;
    }
    h += '</div><!--split--><div class="sec">Thành viên</div><div class="list">';
    for (const v of V) {
      h += `<button class="item" data-act="selv" data-id="${v.id}" style="text-align:left"><div class="grow"><b>${esc(v.name)} <small>${v.female ? 'nữ' : 'nam'}, ${v.years} tuổi</small></b><small>${esc(v.jobName)} · ${esc(v.status)}</small></div>
        <div style="width:70px;display:grid;gap:3px"><div class="meter food"><i style="width:${v.hunger}%"></i></div><div class="meter water"><i style="width:${v.thirst}%"></i></div><div class="meter"><i style="width:${v.energy}%"></i></div></div></button>`;
    }
    return h + '</div>';
  }

  vQuests() {
    const g = this.g, act = g.quests.active();
    let h = '<div class="list">';
    for (const i of act) {
      const q = QUESTS[i];
      h += `<div class="item cur"><div class="grow"><b>${q.title}</b><small>${q.desc}</small><div class="cost">Thưởng: ${this.costHtml(q.reward, false)}</div></div></div>`;
    }
    if (!act.length) h += '<div class="item"><div class="grow"><b>Đã hoàn thành mọi nhiệm vụ!</b><small>Bộ lạc của bạn đã trở thành huyền thoại. Hãy tiếp tục mở rộng.</small></div></div>';
    h += `</div><p class="note">Đã xong ${g.quests.done.size}/${QUESTS.length} nhiệm vụ.</p>`;
    h += '<div class="sec">Tiến lên thời kỳ mới</div>' + this.eraBlock();
    h += `<div class="sec">Thống kê</div><div class="kv"><dt>Sinh / mất</dt><dd>${g.stats.births} / ${g.stats.deaths}</dd><dt>Đã khám phá</dt><dd>${Math.round(g.explorePct() * 100)}% bản đồ</dd>
      <dt>Gỗ đã thu</dt><dd>${g.stats.harvest.wood}</dd><dt>Đá đã thu</dt><dd>${g.stats.harvest.stone}</dd><dt>Thức ăn đã thu</dt><dd>${g.stats.harvest.berry + g.stats.harvest.meat + g.stats.harvest.grain}</dd></div>`;
    return h;
  }
  eraBlock() {
    const g = this.g, next = ERAS[g.era + 1];
    if (!next) return `<p>Bộ lạc đang ở <b>${ERAS[g.era].name}</b> — thời kỳ cao nhất.</p>`;
    const miss = g.eraCheck();
    let h = `<p><b>${next.name}</b>: ${next.desc}</p><div class="kv"><dt>Dân số</dt><dd>${g.villagers.length}/${next.req.pop}</dd>`;
    for (const [t, n] of Object.entries(next.req.build || {})) h += `<dt>Công trình</dt><dd>${BUILDINGS[t].name} ${g.buildings.count(t)}/${n}</dd>`;
    h += `<dt>Chi phí</dt><dd><div class="cost">${this.costHtml(next.cost)}</div></dd></div>`;
    h += `<div class="row" style="margin-top:8px"><button class="btn ok big" data-act="era" ${miss.length ? 'disabled' : ''}>${miss.length ? 'Chưa đủ điều kiện' : 'Tiến lên ' + next.short + '!'}</button></div>`;
    return h;
  }
  openEra() { this.g.selected = null; this.tab = null; this.openSheet(ERAS[this.g.era].name, 'era'); }
  vEra() { return `<p>${ERAS[this.g.era].desc}</p><div class="sec">Thời kỳ tiếp theo</div>` + this.eraBlock(); }

  vExplore() {
    const g = this.g;
    let h = `<p class="note">Đã khám phá ${(g.explorePct() * 100).toFixed(g.explorePct() < 0.1 ? 1 : 0)}% bản đồ. Chạm vào vùng xám trên bản đồ để cử trinh sát tới đó.</p><!--split-->
      <div style="position:relative;width:min(100%,340px);aspect-ratio:1;margin:0 auto"><canvas id="mini" width="360" height="360" style="width:100%;height:100%;border-radius:12px;touch-action:none"></canvas></div>
      <div class="row" style="justify-content:center;margin-top:6px"><button class="btn ${this.miniZoom ? '' : 'ok'}" data-act="minizoom" data-z="0">Toàn bản đồ</button><button class="btn ${this.miniZoom ? 'ok' : ''}" data-act="minizoom" data-z="1">Quanh đây</button></div>
      <div class="row" style="justify-content:center;margin-top:8px">${[['Bắc', Math.PI], ['Đông', Math.PI / 2], ['Nam', 0], ['Tây', -Math.PI / 2]].map(([n, a]) => `<button class="btn" data-act="scoutdir" data-a="${a}">Trinh sát hướng ${n}</button>`).join('')}</div>`;
    const deps = this.seenDeposits().sort((a, b) => Object.keys(ORE).indexOf(a.type) - Object.keys(ORE).indexOf(b.type) || Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
    h += `<!--split--><div class="row" style="justify-content:center;flex-wrap:wrap;gap:10px;margin-top:8px;font-size:13px">${Object.entries(ORE).map(([k, o]) => `<span><i style="display:inline-block;width:10px;height:10px;transform:rotate(45deg);background:${o.color};border:1px solid #1a1410;margin-right:5px"></i>${o.name}</span>`).join('')}<span><i style="display:inline-block;width:10px;height:10px;transform:rotate(45deg);background:#777;border:1px solid #1a1410;margin-right:5px"></i>Đã cạn</span></div>`;
    h += '<div class="sec">Mỏ khoáng đã thấy</div><div class="list">';
    if (!deps.length) h += '<div class="item"><div class="grow"><small>Chưa thấy mỏ nào. Đá lửa có ở các đồi gần làng; đồng, sắt, vàng ở xa hơn (từ khoảng 80 bước) — hãy cử trinh sát.</small></div></div>';
    for (const dp of deps) h += `<div class="item ${dp.left > 0 ? '' : 'done'}"><div class="grow"><b><i style="display:inline-block;width:9px;height:9px;transform:rotate(45deg);background:${ORE[dp.type].color};margin-right:7px"></i>${ORE[dp.type].name}</b><small>${this.where(dp.x, dp.z)} · ${dp.left > 0 ? `còn ${dp.left}` : 'đã cạn'}</small></div><button class="btn" data-act="depfocus" data-i="${dp.i}">Xem</button></div>`;
    h += '</div>';
    const nests = g.dinos.nests.filter((n) => n.found).sort((a, b) => (b.eggs >= 1) - (a.eggs >= 1) || Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
    h += `<div class="sec">Tổ trứng khủng long đã thấy (${nests.length})</div><div class="list">`;
    if (!nests.length) h += '<div class="item"><div class="grow"><small>Chưa thấy tổ nào. Tổ nằm cạnh các bầy khủng long ngoài vùng sương mù (từ khoảng 65 bước) — cử trinh sát hoặc khủng long do thám đi tìm. Trên bản đồ, tổ hiện bằng quả trứng màu kem.</small></div></div>';
    for (const n of nests.slice(0, 12)) h += `<div class="item ${n.eggs >= 1 ? '' : 'done'}"><div class="grow"><b>${n.name}</b><small>${this.where(n.x, n.z)} · ${n.eggs >= 1 ? Math.floor(n.eggs) + ' trứng' : 'hết trứng'}</small></div><button class="btn" data-act="nestfocus" data-i="${g.dinos.nests.indexOf(n)}">Xem</button></div>`;
    if (nests.length > 12) h += `<div class="item"><div class="grow"><small>…và ${nests.length - 12} tổ khác ở xa hơn.</small></div></div>`;
    h += '</div>';
    const found = g.world.pois.filter((p) => p.discovered);
    h += '<!--split--><div class="sec">Địa danh đã thấy</div><div class="list">';
    if (!found.length) h += '<div class="item"><div class="grow"><small>Chưa tìm thấy gì. Hãy cử trinh sát vào vùng sương mù!</small></div></div>';
    for (const p of found) {
      const kind = { cave: 'Hang động', ruin: 'Di tích cổ', tribe: 'Bộ lạc', enemy: 'Bộ lạc ăn thịt người' }[p.type];
      if (p.type === 'enemy') {
        const c = g.enemies.campOf(p);
        h += `<div class="item ${c.destroyed ? 'done' : ''}"><div class="grow"><b>${p.name}</b><small>${kind} · ${c.destroyed ? 'Đã bị phá huỷ' : `${'★'.repeat(c.strength)} · ${c.warriors} chiến binh`}</small></div>
          <button class="btn" data-act="poifocus" data-id="${p.id}">Xem</button>${c.destroyed ? '' : `<button class="btn bad" data-act="attack" data-id="${p.id}">Tấn công</button>`}</div>`;
        continue;
      }
      const st = p.type === 'tribe' ? (p.visited ? `Quan hệ: ${['Xa lạ', 'Quen biết', 'Thân thiện', 'Đồng minh'][Math.min(3, g.explore.relations[p.tribe])]}` : 'Chưa gặp') : p.visited ? 'Đã khám phá' : 'Chưa vào';
      h += `<div class="item ${p.visited && p.type !== 'tribe' ? 'done' : ''}"><div class="grow"><b>${p.name}</b><small>${kind} · ${st}</small></div>
        <button class="btn" data-act="poifocus" data-id="${p.id}">Xem</button>${p.type === 'tribe' && p.visited ? `<button class="btn ok" data-act="trade" data-id="${p.tribe}">Giao thương</button>` : !p.visited ? `<button class="btn ok" data-act="poisend" data-id="${p.id}">Cử người</button>` : ''}</div>`;
    }
    return h + '</div>';
  }
  // ---------------- Mỏ khoáng: gom các tảng quặng gần nhau thành một mỏ ----------------
  deposits() {
    if (this._deps) return this._deps;
    const deps = [];
    for (const r of this.g.world.rocks) {
      if (r.gone || !ORE[r.type]) continue;
      let d = deps.find((d) => d.type === r.type && Math.hypot(d.x - r.x, d.z - r.z) < 16);
      if (!d) deps.push(d = { type: r.type, x: r.x, z: r.z, rocks: [] });
      d.rocks.push(r);
      d.x = d.rocks.reduce((a, k) => a + k.x, 0) / d.rocks.length; d.z = d.rocks.reduce((a, k) => a + k.z, 0) / d.rocks.length;
    }
    deps.forEach((d, i) => { d.i = i; });
    return (this._deps = deps);
  }
  seenDeposits() {
    return this.deposits().filter((d) => d.rocks.some((r) => FOW.explored(r.x, r.z)))
      .map((d) => Object.assign(d, { left: d.rocks.reduce((a, r) => a + (r.alive ? Math.floor(r.amount) : 0), 0) }));
  }
  where(x, z) {
    const c = this.g.campfire(), dx = x - c.x, dz = z - c.z;
    const dirs = ['Bắc', 'Đông Bắc', 'Đông', 'Đông Nam', 'Nam', 'Tây Nam', 'Tây', 'Tây Bắc'];
    const a = Math.atan2(dx, -dz), k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
    return `${dirs[k]}, cách ${Math.round(Math.hypot(dx, dz))} bước`;
  }
  // bản đồ nhỏ: xem toàn bản đồ hoặc phóng to vùng quanh camera
  miniView() {
    const S = this.miniZoom ? 360 : WORLD, t = this.g.rig.target;
    const cx = this.miniZoom ? Math.max(-HALF + S / 2, Math.min(HALF - S / 2, t.x)) : 0, cz = this.miniZoom ? Math.max(-HALF + S / 2, Math.min(HALF - S / 2, t.z)) : 0;
    return { S, x0: cx - S / 2, z0: cz - S / 2 };
  }
  bindMini() {
    const c = $('mini');
    if (!c) return;
    c.onclick = (e) => {
      const r = c.getBoundingClientRect(), v = this.miniView();
      const x = v.x0 + ((e.clientX - r.left) / r.width) * v.S, z = v.z0 + ((e.clientY - r.top) / r.height) * v.S;
      const g = this.g;
      if (FOW.explored(x, z)) { g.rig.follow = null; g.rig.focus(x, z); this.closeSheet(); }
      else if (g.explore.sendScout(x, z)) this.refreshSheet();
    };
  }
  drawMini() {
    const c = $('mini');
    if (!c) return;
    const g = this.g, w = g.world, ctx = c.getContext('2d'), M = WORLD / 2, CW = c.width;
    if (!this.miniBase) {
      const img = new ImageData(M, M), GW = w.G + 1, step = WORLD / M / 2;
      for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
        const h = w.hgrid[Math.round(j * step) * GW + Math.round(i * step)], k = (j * M + i) * 4;
        let col;
        if (h < -2.5) col = [38, 92, 140]; else if (h < 0) col = [55, 120, 160]; else if (h < 0.8) col = [200, 185, 130]; else if (h > 24) col = [235, 238, 240]; else if (h > 11) col = [130, 122, 112];
        else { const f = w.forestDensity(i * 2 - HALF, j * 2 - HALF); col = [92 - f * 50, 150 - f * 45, 60 - f * 20]; }
        img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
      }
      this.miniBase = img;
      this.miniCv = document.createElement('canvas'); this.miniCv.width = this.miniCv.height = M;
    }
    const img = new ImageData(new Uint8ClampedArray(this.miniBase.data), M, M);
    const F = FOW.data, FN = FOW.N, d = img.data;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const e = F[j * FN + i] / 255, k = (j * M + i) * 4;
      if (e < 1) { const m = 1 - e; d[k] = d[k] * e + 70 * m; d[k + 1] = d[k + 1] * e + 66 * m; d[k + 2] = d[k + 2] * e + 64 * m; }
    }
    this.miniCv.getContext('2d').putImageData(img, 0, 0);
    const v = this.miniView(), sc = CW / v.S;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.miniCv, (v.x0 + HALF) / 2, (v.z0 + HALF) / 2, v.S / 2, v.S / 2, 0, 0, CW, CW);
    const PX = (x) => (x - v.x0) * sc, PZ = (z) => (z - v.z0) * sc;
    ctx.strokeStyle = '#ffd27a88'; ctx.lineWidth = 1;
    const cf = g.campfire();
    ctx.beginPath(); ctx.arc(PX(cf.x), PZ(cf.z), g.territory() * sc, 0, 7); ctx.stroke();
    // mỏ khoáng đã khám phá: hình thoi theo màu quặng (xám = đã cạn)
    const ms = this.miniZoom ? 7 : 5;
    for (const dp of this.seenDeposits()) {
      const x = PX(dp.x), y = PZ(dp.z);
      if (x < -ms || y < -ms || x > CW + ms || y > CW + ms) continue;
      ctx.beginPath(); ctx.moveTo(x, y - ms); ctx.lineTo(x + ms, y); ctx.lineTo(x, y + ms); ctx.lineTo(x - ms, y); ctx.closePath();
      ctx.fillStyle = dp.left > 0 ? ORE[dp.type].color : '#777'; ctx.fill();
      ctx.strokeStyle = '#1a1410'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    // tổ trứng đã thấy: quả trứng màu kem (nhạt = hết trứng)
    const es = this.miniZoom ? 5 : 3.5;
    for (const n of g.dinos.nests) if (n.found) {
      const x = PX(n.x), y = PZ(n.z);
      if (x < -es || y < -es || x > CW + es || y > CW + es) continue;
      ctx.beginPath(); ctx.ellipse(x, y, es * 0.78, es, 0, 0, 7);
      ctx.fillStyle = n.eggs >= 1 ? '#fff3cf' : '#9a927e'; ctx.fill(); ctx.strokeStyle = '#7a4a1a'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    const bs = Math.max(2, 4 * sc);
    for (const b of g.buildings.list) { ctx.fillStyle = b.type === 'campfire' ? '#ff9a40' : '#e8c890'; ctx.fillRect(PX(b.x) - bs / 2, PZ(b.z) - bs / 2, bs, bs); }
    for (const p of w.pois) if (p.discovered) {
      ctx.fillStyle = p.type === 'enemy' ? (g.enemies.campOf(p).destroyed ? '#555' : '#e03030') : { cave: '#222', ruin: '#d8c070', tribe: '#5ab4e8' }[p.type];
      ctx.beginPath(); ctx.arc(PX(p.x), PZ(p.z), 4, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    ctx.fillStyle = '#ff3a3a';
    for (const e of g.enemies.list) if (e.alive && e.state !== 'dead' && !e.guard && FOW.explored(e.x, e.z)) ctx.fillRect(PX(e.x) - 2, PZ(e.z) - 2, 4, 4);
    for (const vv of g.villagers) { ctx.fillStyle = vv.job === 'scout' ? '#ff5050' : '#fff'; ctx.fillRect(PX(vv.pos.x) - 1.5, PZ(vv.pos.z) - 1.5, 3, 3); }
    // khung camera
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
    const t = g.rig.target, s = Math.max(3, g.rig.dist * 0.5 * sc);
    ctx.strokeRect(PX(t.x) - s, PZ(t.z) - s * 0.7, s * 2, s * 1.4);
  }

  vMenu() {
    const g = this.g;
    return `<div class="list">
      <button class="btn big ok" data-act="avpick">Hoá thân thành khủng long</button>
      <button class="btn big" data-act="dinodex">Bách khoa khủng long</button>
      <button class="btn big" data-act="save">Lưu game</button>
      <button class="btn big ghost" data-act="load">Tải lại bản lưu gần nhất</button>
      <div class="row"><button class="btn ghost" style="flex:1" data-act="export">Sao chép mã lưu</button><button class="btn ghost" style="flex:1" data-act="import">Nhập mã lưu</button></div>
      <div class="item"><div class="grow"><b>Đồ hoạ</b><small>Thấp: mượt hơn, tiết kiệm pin trên điện thoại</small></div>
        <button class="btn ${g.settings.quality === 'high' ? 'ok' : ''}" data-act="q" data-q="high">Cao</button><button class="btn ${g.settings.quality === 'low' ? 'ok' : ''}" data-act="q" data-q="low">Thấp</button></div>
      <div class="item vol"><div class="grow"><b>Nhạc nền</b><input type="range" min="0" max="100" step="5" value="${Math.round(g.settings.music * 100)}" data-vol="music" aria-label="Âm lượng nhạc nền"></div></div>
      <div class="item vol"><div class="grow"><b>Hiệu ứng & thiên nhiên</b><input type="range" min="0" max="100" step="5" value="${Math.round(g.settings.sfx * 100)}" data-vol="sfx" aria-label="Âm lượng hiệu ứng"></div></div>
      <button class="btn ghost" data-act="help">Cách chơi</button>
      <button class="btn bad" data-act="newgame">Chơi mới từ đầu</button>
    </div><p class="note">Game tự lưu mỗi 45 giây và khi bạn rời ứng dụng. Mẹo: trên iPhone, mở bằng Safari → Chia sẻ → “Thêm vào MH chính” để chơi toàn màn hình.</p>`;
  }

  // ---------------- Bảng chọn đối tượng ----------------
  openSelection(o) {
    this.tab = null;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.remove('on'));
    this.openSheet(o.isDino ? this.g.dinos.label(o) : o.name, 'sel');
  }
  vSel() {
    const o = this.g.selected;
    if (!o) { setTimeout(() => this.closeSheet(), 0); return ''; }
    if (o instanceof Villager) { if (!this.g.villagers.includes(o)) { setTimeout(() => this.closeSheet(), 0); return ''; } return this.vVillager(o); }
    if (o.isDino || o.isNest) { const h = this.g.dinos.sheet(o); if (!h) setTimeout(() => this.closeSheet(), 0); return h; }
    if (o instanceof Building) { if (!this.g.buildings.list.includes(o)) { setTimeout(() => this.closeSheet(), 0); return ''; } return this.vBuilding(o); }
    return '';
  }
  vVillager(v) {
    const g = this.g, wp = g.buildings.get(v.workplace), home = g.buildings.get(v.home);
    const bar = (cls, n, label) => `<dt>${label}</dt><dd><div class="meter ${cls}"><i style="width:${Math.max(0, n)}%"></i></div></dd>`;
    let h = `<div class="kv"><dt>Giới tính</dt><dd>${v.female ? 'Nữ' : 'Nam'}, ${v.years} tuổi${v.isChild ? ' (trẻ em)' : ''}</dd>
      <dt>Công việc</dt><dd>${esc(v.jobName)}${wp ? ' · ' + wp.name : ''}</dd><dt>Đang</dt><dd>${esc(v.status)}</dd>${v.task ? `<dt>Theo lệnh</dt><dd>${{ tree: 'Chặt gỗ', bush: 'Hái quả', rock: 'Đào ' + g.resName(v.task.mode === 'stone' ? 'stone' : v.task.mode) }[v.task.kind]} liên tục</dd>` : ''}
      <dt>Nhà</dt><dd>${home ? home.name + ' #' + home.id : 'Chưa có nhà'}</dd>${v.carry ? `<dt>Mang theo</dt><dd>${v.carry.amount} ${g.resName(v.carry.type)}</dd>` : ''}
      ${bar('food', v.hunger, 'No bụng')}${bar('water', v.thirst, 'Đủ nước')}${bar('', v.energy, 'Sức lực')}${bar('hp', v.health, 'Sức khoẻ')}</div><!--split-->`;
    if (!v.isChild) {
      h += `<div class="row" style="margin-top:10px"><button class="btn ok" style="flex:1" data-act="order">Ra lệnh</button><button class="btn" style="flex:1" data-act="follow">Theo dõi</button></div>
        <div class="row" style="margin-top:6px"><button class="btn" style="flex:1" data-act="fpv">Góc nhìn thứ nhất (nhập vai)</button></div>
        <div class="row" style="margin-top:8px"><button class="btn ghost" style="flex:1" data-act="vjob" data-job="builder">Làm thợ xây</button><button class="btn ghost" style="flex:1" data-act="vjob" data-job="idle">Cho rảnh</button></div>
        ${v.task ? '<div class="row" style="margin-top:8px"><button class="btn bad" style="flex:1" data-act="stoptask">Thôi, nghỉ việc này</button></div>' : ''}
        <p class="note">“Ra lệnh”: chạm vào đất để đi tới, vào cây/đá/bụi quả để thu hoạch liên tục (làm mãi đến khi giao việc khác), vào sương mù hay hang động để khám phá, vào công trình đang xây để giúp xây.</p>`;
    } else h += '<p class="note">Trẻ em sẽ lớn và đi làm sau khoảng 2 ngày.</p>';
    return h;
  }
  vBuilding(b) {
    const g = this.g, d = b.def;
    let h = `<p class="note">${d.desc}</p><div class="kv"><dt>Cấp</dt><dd>${b.displayLevel}/${b.maxLevel + 1}</dd>`;
    if (b.state !== 'done') h += `<dt>${b.state === 'upgrade' ? 'Nâng cấp' : 'Đang xây'}</dt><dd><div class="meter"><i style="width:${Math.round(b.progress * 100)}%"></i></div><small>${Math.round(b.progress * 100)}% — cần thợ xây hoặc người rảnh</small></dd>`;
    if (d.housing) { const ppl = g.villagers.filter((v) => v.home === b.id); h += `<dt>Chỗ ở</dt><dd>${ppl.length}/${b.housing()} ${ppl.map((v) => esc(v.name)).join(', ')}</dd>`; }
    if (d.cap) h += `<dt>Sức chứa</dt><dd>+${d.cap[b.level]} mỗi loại</dd>`;
    if (b.type === 'campfire') h += `<dt>Lãnh thổ</dt><dd>bán kính ${g.territory()}</dd>`;
    if (d.reveal) h += `<dt>Tầm nhìn</dt><dd>${d.reveal[b.level]}</dd>`;
    if (b.type === 'farm') h += `<dt>Lúa chín</dt><dd><div class="meter food"><i style="width:${Math.round(b.growth * 100)}%"></i></div></dd>`;
    if (b.type === 'pen') h += `<dt>Đàn dê</dt><dd><div class="meter food"><i style="width:${Math.round(b.growth * 100)}%"></i></div></dd>`;
    if (d.job) {
      const W = g.workers(b);
      h += `<dt>Người làm</dt><dd>${W.map((v) => `${esc(v.name)}: ${esc(v.status)}`).join('<br>') || 'Chưa có ai'}</dd>`;
    }
    h += '</div><!--split-->';
    if (d.job) {
      const W = g.workers(b);
      h += `<div class="sec">${JOBS[d.job].name}</div><div class="item"><div class="grow"><small>Chạm + để giao việc cho người rảnh rỗi, − để rút người về.</small></div>
        <div class="stepper"><button data-act="wminus" aria-label="Bớt">−</button><b>${W.length}/${b.slots()}</b><button data-act="wplus" aria-label="Thêm">+</button></div></div>`;
    }
    if (d.modes) {
      const modes = [['stone', 'Đá', 0], ['flint', 'Đá lửa', 0], ['copper', 'Đồng', 1], ['iron', 'Sắt', 2], ['gold', 'Vàng', 2]];
      h += `<div class="sec">Khai thác</div><div class="row">${modes.map(([m, n, e]) => `<button class="btn ${b.mode === m ? 'ok' : ''}" data-act="mode" data-m="${m}" ${g.era < e ? 'disabled' : ''}>${n}${g.era < e ? ' (' + ERAS[e].short + ')' : ''}</button>`).join('')}</div>
        <p class="note">Thợ mỏ chỉ tìm quặng trong vòng 90 bước quanh Mỏ đá, ở vùng đã khám phá. Vị trí các mỏ: tab Khám phá → bản đồ (hình thoi màu).</p>`;
      const near = Object.keys(ORE).map((k) => [k, this.seenDeposits().filter((dp) => dp.type === k && dp.left > 0 && Math.hypot(dp.x - b.x, dp.z - b.z) < 90)]);
      h += `<div class="kv"><dt>Trong tầm</dt><dd>${near.map(([k, l]) => `${ORE[k].name}: ${l.length ? '<b style="color:#9fe07a">có</b>' : '<span style="opacity:.6">không</span>'}`).join(' · ')}</dd></div>`;
    }
    if (b.type === 'campfire') h += '<div class="sec">Thời kỳ</div>' + this.eraBlock();
    if (b.type === 'forge') h += this.forgeBlock();
    if (b.type === 'hatchery') h += g.dinos.hatcheryBlock(b);
    if (b.type === 'barracks') h += `<p class="note">Chiến binh tự ra đánh khi làng bị đột kích. Muốn tấn công trại địch: mở tab Khám phá, chọn trại bộ lạc ăn thịt người đã tìm thấy → “Tấn công”. Đã hạ ${g.stats.raidersKilled || 0} kẻ địch, phá ${g.stats.campsDestroyed || 0}/20 trại.</p>`;
    if (b.level < b.maxLevel) {
      const lv = b.level + 1, er = d.era[lv];
      h += `<div class="sec">Nâng lên cấp ${lv + 1}</div><div class="cost">${this.costHtml(d.cost[lv])}</div>
        <div class="row" style="margin-top:8px"><button class="btn ok" style="flex:1" data-act="upgrade" ${!b.done || g.era < er || !g.has(d.cost[lv]) ? 'disabled' : ''}>${g.era < er ? 'Cần ' + ERAS[er].name : !b.done ? 'Đang thi công' : 'Nâng cấp'}</button></div>`;
    }
    if (b.type !== 'campfire') h += '<div class="row" style="margin-top:10px"><button class="btn bad" data-act="demolish">Phá bỏ (hoàn ½ chi phí)</button></div>';
    return h;
  }
  forgeBlock() {
    const g = this.g;
    let h = '';
    for (const [kind, list, title] of [['weapon', WEAPONS, 'Vũ khí'], ['armor', ARMORS, 'Giáp']]) {
      const cur = list[g.gear[kind]], next = list[g.gear[kind] + 1];
      h += `<div class="sec">${title}: ${cur.name}</div>`;
      if (!next) { h += '<p class="note">Đã rèn được loại tốt nhất.</p>'; continue; }
      const bad = g.forgeCheck(kind);
      const stat = kind === 'weapon' ? `sức đánh ${cur.atk} → <b>${next.atk}</b>` : `đỡ ${Math.round(cur.def * 100)}% → <b>${Math.round(next.def * 100)}%</b> sát thương`;
      h += `<div class="item"><div class="grow"><b>${next.name}</b><small>${next.desc} ${stat}</small><div class="cost">${this.costHtml(next.cost)}</div></div>
        <button class="btn ok" data-act="forge" data-k="${kind}" ${bad ? 'disabled' : ''}>${bad && bad !== 'Chưa đủ nguyên liệu' ? esc(bad) : 'Rèn'}</button></div>`;
    }
    return h + '<p class="note">Vũ khí dùng cho chiến binh, thợ săn (săn nhanh hơn, hạ thú dữ dễ hơn) và ngư dân (bắt nhiều cá hơn). Giáp giúp chiến binh chịu đòn.</p>';
  }
  openPOI(p) { this.poi = p; this.tab = null; this.openSheet(p.name, 'poi'); }
  vPOI() {
    const p = this.poi, g = this.g;
    const kind = { cave: 'Hang động bí ẩn', ruin: 'Di tích cổ', tribe: 'Trại của bộ lạc khác', enemy: 'Trại của bộ lạc ăn thịt người' }[p.type];
    let h = `<p>${kind}.</p>`;
    if (p.type === 'enemy') return h + this.enemyBlock(p);
    if (p.type === 'tribe') h += `<p class="note">${TRIBES[p.tribe].desc}</p>`;
    if (p.visited && p.type !== 'tribe') return h + '<p class="note">Nơi này đã được khám phá.</p>';
    if (p.type === 'tribe' && p.visited) return h + `<button class="btn ok big" data-act="trade" data-id="${p.tribe}">Giao thương</button>`;
    return h + `<button class="btn ok big" data-act="poisend" data-id="${p.id}">Cử người đến ${p.type === 'tribe' ? 'làm quen' : 'khám phá'}</button>`;
  }
  enemyBlock(p) {
    const g = this.g, c = g.enemies.campOf(p), cf = g.campfire();
    const dist = Math.round(Math.hypot(p.x - cf.x, p.z - cf.z));
    if (c.destroyed) return '<p class="note">Trại đã bị phá huỷ. Vùng đất này giờ đã yên bình.</p>';
    const army = g.villagers.filter((v) => !v.isChild && v.job === 'warrior');
    const going = g.villagers.filter((v) => v.mission === c).length;
    return `<div class="kv"><dt>Sức mạnh</dt><dd>${'★'.repeat(c.strength)}${'☆'.repeat(5 - c.strength)}</dd><dt>Chiến binh</dt><dd>${c.warriors}/${c.max}</dd><dt>Khoảng cách</dt><dd>${dist} bước</dd>
      <dt>Quân ta</dt><dd>${army.length} chiến binh · vũ khí ${WEAPONS[g.gear.weapon].name}, ${ARMORS[g.gear.armor].name}</dd><dt>Kỵ binh</dt><dd>${(() => { const m = g.dinos.mounts(), n = Math.min(m.length, army.length); return n ? `${n} chiến binh sẽ cưỡi ${m.slice(0, n).map((e) => g.dinos.label(e)).join(', ')}` : m.length ? 'Có khủng long nhưng thiếu chiến binh để cưỡi' : 'Chưa có khủng long đã thuần đủ lớn để cưỡi'; })()}</dd>
      ${(() => { const dz = g.dinos.list.filter((e) => e.foe === c && e.alive); return dz.length ? `<dt>Khủng long canh trại</dt><dd>${dz.map((e) => g.dinos.label(e).split(' của ')[0]).join(', ')}</dd>` : ''; })()}
      ${going ? `<dt>Đang đánh</dt><dd>${going} chiến binh</dd>` : ''}</div>
      <p class="note">Bọn chúng đột kích làng vào lúc chạng vạng. Phá trại để chấm dứt, thu vàng, đá quý và giải cứu người bị bắt. Trại mạnh cần nhiều chiến binh và vũ khí tốt. Chiến binh cưỡi khủng long đã thuần (con lớn quá nửa, không bay) đi trước; con to quật được nhiều tên một lúc. Phá trại thì khủng long canh trại quy phục bộ lạc mình.</p>
      <div class="row"><button class="btn bad big" style="flex:1" data-act="attack" data-id="${p.id}">Tấn công!</button><button class="btn" data-act="poifocus" data-id="${p.id}">Xem</button></div>`;
  }
  nodeInfo({ kind, n }) {
    const g = this.g;
    const name = kind === 'tree' ? 'Cây' : kind === 'bush' ? 'Bụi quả mọng' : { stone: 'Tảng đá', copper: 'Mỏ đồng', iron: 'Mỏ sắt', flint: 'Bãi đá lửa', gold: 'Mỏ vàng' }[n.type];
    const unit = kind === 'tree' ? 'gỗ' : kind === 'bush' ? 'quả' : g.resName(n.type).toLowerCase();
    this.toast(`${name}: còn ${Math.floor(n.amount)} ${unit}. Chọn một người rồi “Ra lệnh” để thu hoạch.`);
  }
  fogTap(p) { this.toast('Vùng sương mù chưa khám phá. Mở tab Khám phá hoặc chọn một người → Ra lệnh → chạm vào đây.'); }

  // ---------------- Xử lý nút ----------------
  act(a, d) {
    const g = this.g, sel = g.selected;
    switch (a) {
      case 'place': return this.startPlace(d.type);
      case 'jobplus': case 'jobminus': return this.jobStep(d.job, a === 'jobplus' ? 1 : -1);
      case 'selv': { const v = g.villagers.find((x) => x.id === +d.id); if (v) { g.rig.focus(v.pos.x, v.pos.z, 26); g.select(v); } return; }
      case 'era': if (g.advanceEra()) this.refreshSheet(); return;
      case 'scoutdir': { const p = g.explore.frontier(+d.a); if (!p) return this.toast('Hướng này đã khám phá hết'); g.explore.sendScout(p.x, p.z); return this.refreshSheet(); }
      case 'depfocus': { const dp = this.deposits()[+d.i]; g.rig.follow = null; g.rig.focus(dp.x, dp.z, 40); return this.closeSheet(); }
      case 'nestfocus': { const n = g.dinos.nests[+d.i]; if (!n) return; g.rig.follow = null; g.rig.focus(n.x, n.z, 34); this.closeSheet(); return g.select(n); }
      case 'poifocus': { const p = g.world.pois[+d.id]; g.rig.focus(p.x, p.z, 40); return this.closeSheet(); }
      case 'poisend': { const p = g.world.pois[+d.id]; g.explore.sendScout(p.x, p.z, p); return this.closeSheet(); }
      case 'trade': return g.explore.openTribe(+d.id);
      case 'forge': return g.forgeUpgrade(d.k);
      case 'attack': { const p = g.world.pois[+d.id]; g.enemies.attackCamp(g.enemies.campOf(p)); return this.refreshSheet(); }
      case 'save': return g.save(false);
      case 'load': return this.confirm('Tải lại bản lưu?', 'Tiến trình chưa lưu sẽ mất.', () => { if (!g.load()) this.toast('Chưa có bản lưu', 'bad'); this.closeSheet(); });
      case 'export': return this.exportSave();
      case 'import': return this.importSave();
      case 'q': g.setQuality(d.q); return this.refreshSheet();
      case 'minizoom': this.miniZoom = d.z === '1'; this.refreshSheet(); return this.drawMini();
      case 'help': return this.help();
      case 'newgame': return this.confirm('Chơi mới từ đầu?', 'Bộ lạc hiện tại sẽ bị xoá.', () => g.newGame());
      case 'order': this.ordering = true; $('orderText').textContent = `Chạm vào bản đồ để ra lệnh cho ${sel.name}`; $('orderBar').hidden = false; return this.closeSheet();
      case 'fpv': if (sel) g.fp.enter(sel); return;
      case 'follow': g.rig.follow = sel.pos; g.rig.goalDist = 22; return this.closeSheet();
      case 'stoptask': sel.stopTask(); sel.clear(); sel.status = 'Thôi làm'; return this.refreshSheet();
      case 'vjob': g.setJob(sel, d.job, null); return this.refreshSheet();
      case 'wplus': g.addWorker(sel); return this.refreshSheet();
      case 'wminus': g.removeWorker(sel); return this.refreshSheet();
      case 'mode': sel.mode = d.m; for (const v of g.workers(sel)) v.clear(); return this.refreshSheet();
      case 'upgrade': return g.upgradeBuilding(sel);
      case 'demolish': return this.confirm(`Phá bỏ ${sel.name}?`, 'Bạn sẽ nhận lại một nửa chi phí.', () => g.demolish(sel));
      default: g.dinos.act(a, d, sel);
    }
  }
  jobStep(job, dir) {
    const g = this.g;
    if (job === 'builder') {
      if (dir > 0) { const v = g.villagers.find((v) => !v.isChild && v.job === 'idle'); if (!v) return this.toast('Không còn ai rảnh', 'bad'); g.setJob(v, 'builder', null); }
      else { const v = g.villagers.find((v) => v.job === 'builder'); if (v) g.setJob(v, 'idle', null); }
      return this.refreshSheet();
    }
    const bs = g.buildings.list.filter((b) => b.def.job === job && b.state !== 'construct');
    if (dir > 0) { const b = bs.find((b) => g.workers(b).length < b.slots()); if (!b) return this.toast('Hết chỗ làm — xây thêm hoặc nâng cấp công trình', 'bad'); g.addWorker(b); }
    else { const b = [...bs].reverse().find((b) => g.workers(b).length); if (b) g.removeWorker(b); }
    this.refreshSheet();
  }

  // ---------------- Đặt công trình ----------------
  startPlace(type) {
    const g = this.g;
    const lock = g.canBuildType(type);
    if (lock) return this.toast(lock, 'bad');
    if (!g.has(BUILDINGS[type].cost[0])) return this.toast('Chưa đủ tài nguyên', 'bad');
    this.closeSheet();
    const t = g.rig.target;
    let spot = { x: t.x, z: t.z };
    // tìm chỗ hợp lệ gần tâm màn hình
    outer: for (let r = 0; r < 30; r += 2) for (let a = 0; a < 6.28; a += 0.4) {
      const x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r;
      if (!g.buildings.check(type, x, z)) { spot = { x, z }; break outer; }
    }
    g.rig.focus(spot.x, spot.z);
    g.rig.target.x = spot.x; g.rig.target.z = spot.z;
    this.placing = { type, rot: 0 };
    $('placeBar').hidden = false;
    this.refreshGhost();
  }
  movePlacement(x, z) { this.g.rig.focus(x, z); }
  refreshGhost() {
    const p = this.placing, g = this.g;
    if (!p) return;
    const t = g.rig.target;
    p.x = Math.round(t.x * 2) / 2; p.z = Math.round(t.z * 2) / 2;
    const bad = g.buildings.showGhost(p.type, p.x, p.z, p.rot);
    const info = $('placeInfo');
    info.innerHTML = `<b>${BUILDINGS[p.type].name}</b> · <span class="cost" style="display:inline-flex">${this.costHtml(BUILDINGS[p.type].cost[0])}</span><br>${bad ? esc(bad) : 'Kéo bản đồ để chọn chỗ, rồi bấm Đặt'}`;
    info.className = bad ? 'bad' : '';
    $('placeOk').disabled = !!bad;
  }
  confirmPlace() {
    const p = this.placing;
    if (!p) return;
    const b = this.g.placeBuilding(p.type, p.x, p.z, p.rot);
    if (b) this.cancelPlace();
  }
  cancelPlace() { this.placing = null; $('placeBar').hidden = true; this.g.buildings?.hideGhost(); }

  soundIcon() {
    const m = this.g.audio.muted;
    $('soundBtn').innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" />${m ? '<path d="M16 9l5 6M21 9l-5 6" />' : '<path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />'}</svg>`;
  }

  // ---------------- Thông báo & hộp thoại ----------------
  toast(msg, cls = '') {
    this.g.audio?.toastSfx(cls);
    const el = document.createElement('div');
    el.className = 'toast ' + cls; el.textContent = msg;
    const box = $('toasts');
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), 4200);
  }
  // cảnh báo quan trọng (đột kích): thông báo dài hơn
  alert(msg) {
    this.toast(msg, 'bad');
    const box = $('toasts'), el = box.lastChild;
    if (el) { el.classList.add('alert'); clearTimeout(el._t); setTimeout(() => el.remove(), 8000); }
  }
  questDot(on) { $('questDot').hidden = !on || this.view === 'quests'; }
  modal(title, html, buttons = [{ label: 'OK', cls: 'ok' }], onOpen) {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = html;
    const bb = $('modalBtns'); bb.innerHTML = '';
    for (const b of buttons) {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.cls || ''); el.textContent = b.label;
      el.onclick = () => { $('modal').hidden = true; b.fn && b.fn(); };
      bb.appendChild(el);
    }
    $('modal').hidden = false;
    if (onOpen) onOpen($('modalBody'));
  }
  confirm(title, text, fn) { this.modal(title, `<p>${text}</p>`, [{ label: 'Huỷ', cls: 'ghost' }, { label: 'Đồng ý', cls: 'ok', fn }]); }
  exportSave() {
    const code = this.g.exportSave();
    this.modal('Mã lưu game', '<p>Sao chép đoạn mã này và cất ở nơi an toàn (ghi chú, tin nhắn…). Dán lại bằng “Nhập mã lưu” để chơi tiếp trên máy khác.</p><textarea id="codeBox" readonly style="width:100%;height:120px;font-size:11px;border-radius:10px;background:#0006;color:#f4ead8;border:1px solid #fff2"></textarea>',
      [{ label: 'Đóng', cls: 'ghost' }, { label: 'Sao chép', cls: 'ok', fn: () => { navigator.clipboard?.writeText(code).then(() => this.toast('Đã sao chép mã lưu', 'good'), () => this.toast('Không sao chép được — hãy bôi đen và copy thủ công', 'bad')); } }],
      (root) => { const t = root.querySelector('#codeBox'); t.value = code; t.addEventListener('focus', () => t.select()); });
  }
  importSave() {
    this.modal('Nhập mã lưu', '<textarea id="codeIn" placeholder="Dán mã lưu vào đây" style="width:100%;height:120px;font-size:13px;border-radius:10px;background:#0006;color:#f4ead8;border:1px solid #fff2"></textarea>',
      [{ label: 'Huỷ', cls: 'ghost' }, { label: 'Nhập', cls: 'ok', fn: () => { const v = document.getElementById('codeIn').value; if (this.g.importSave(v)) { this.g.save(true); this.toast('Đã tải bản lưu', 'good'); this.closeSheet(); } else this.toast('Mã lưu không hợp lệ', 'bad'); } }]);
  }
  help() {
    this.modal('Cách chơi', `
      <p><b>Mục tiêu:</b> đưa bộ lạc từ thời Nguyên thuỷ lên thời Đồ sắt, khám phá toàn bộ vùng đất.</p>
      <p><b>Điều khiển:</b> kéo 1 ngón để di chuyển, chụm 2 ngón để phóng to/thu nhỏ, xoay 2 ngón để xoay góc nhìn. Chạm vào người, công trình, hang động để xem và ra lệnh.</p>
      <p><b>Vòng chơi:</b> xây <b>Trại đốn gỗ, Chòi hái lượm, Chòi lấy nước</b> → giao việc (+) → dân tự đi thu hoạch và mang về Lửa trại/Kho. Xây <b>Nhà ở</b>: đủ nhà, đủ ăn uống thì dân sinh con.</p>
      <p><b>Sinh tồn:</b> dân cần ăn (quả, thịt, ngũ cốc), uống nước và ngủ ban đêm. Thiếu lâu sẽ chết. Ban đêm có thể có sói — thợ săn sẽ xua đuổi.</p>
      <p><b>Thú hoang & cá:</b> thợ săn săn hươu, thỏ, lợn rừng (thêm da thú); Chòi đánh cá cho ngư dân ra sông hồ đâm cá.</p>
      <p><b>Kẻ thù:</b> 20 bộ lạc ăn thịt người sống rải rác khắp bản đồ và kéo quân đột kích vào chạng vạng. Xây Doanh trại, giao người làm chiến binh, rèn vũ khí và giáp ở Lò rèn (cần đá lửa, da thú, đồng, sắt, vàng). Khi tìm thấy trại địch, có thể cử chiến binh đi phá trại.</p>
      <p><b>Khám phá:</b> tab Khám phá → cử trinh sát vào sương mù để tìm hang động (đá quý), di tích (phần thưởng vĩnh viễn), mỏ đồng/sắt và bộ lạc khác (giao thương, kết đồng minh).</p>
      <p><b>Tiến bộ:</b> chạm tên thời kỳ ở góc trái để xem điều kiện lên thời kỳ mới. Mỗi thời kỳ mở khoá công trình, cấp nâng cấp, công cụ và trang phục mới.</p>
      <p><b>Tốc độ:</b> nút x1/x2/x4/❚❚ ở góc phải trên.</p>`, [{ label: 'Đã hiểu', cls: 'ok' }]);
  }
}
