// Khám phá: trinh sát, hang động, di tích cổ, gặp gỡ và giao thương với bộ lạc khác.
import { FOW } from './fow.js';
import { RES } from './data.js';

const LOOT = {
  'Hang Gấu Đá': { text: 'Trong hang tối có một con gấu hang khổng lồ! Người trinh sát vừa chạy vừa nhặt được đá quý lấp lánh.', res: { gem: 3, stone: 25 }, danger: 0.6 },
  'Hang Pha Lê': { text: 'Vách hang phủ đầy tinh thể và mạch quặng đồng xanh lục.', res: { gem: 6, copper: 12 } },
  'Hang Tổ Tiên': { text: 'Những bức vẽ cổ trên vách kể chuyện săn bò rừng. Cả bộ lạc phấn chấn: dân sinh con nhanh hơn.', res: { gem: 2 }, bonus: { birth: 1.3 } },
  'Vòng Đá Cổ': { text: 'Các tảng đá dựng thẳng hàng với mặt trời mọc. Bộ lạc học được cách tính mùa vụ: ruộng cho thêm 30% lúa.', res: { stone: 30 }, bonus: { farm: 1.3 } },
  'Đền Mặt Trời': { text: 'Một ngôi đền đổ nát còn giữ lò nung cổ. Thợ của bộ lạc học được bí quyết luyện kim: công cụ bền và sắc hơn.', res: { gem: 3, iron: 10, copper: 10 }, bonus: { work: 1.15 } },
};

export const TRIBES = [
  { name: 'Bộ lạc Sói Xám', desc: 'Những thợ săn cao lớn sống ở rừng phía tây, giỏi rèn kim loại.',
    trades: [{ give: { meat: 20 }, get: { copper: 12 } }, { give: { wood: 40 }, get: { iron: 10 } }, { give: { berry: 20 }, get: { tools: 4 } }],
    gift: { meat: 15 } },
  { name: 'Bộ lạc Cá Bạc', desc: 'Những người đánh cá hiền hoà sống ven sông phía nam.',
    trades: [{ give: { stone: 25 }, get: { meat: 18 } }, { give: { grain: 15 }, get: { gem: 2 } }, { give: { wood: 30 }, get: { water: 25 } }],
    gift: { berry: 15 } },
];

export class Explore {
  constructor(game) { this.game = game; this.relations = [0, 0]; this.joined = [false, false]; }
  get pois() { return this.game.world.pois; }

  update() {
    for (const p of this.pois) {
      const vis = FOW.explored(p.x, p.z);
      p.group.visible = vis;
      if (vis && !p.discovered) {
        p.discovered = true;
        const kind = { cave: 'một hang động', ruin: 'một di tích cổ', tribe: 'một bộ lạc lạ' }[p.type];
        this.game.ui?.toast(`Phát hiện ${kind}: ${p.name}! Chạm vào để cử người đến.`, 'good');
        this.game.stats.discovered++;
        this.game.audio?.event('discover');
      }
    }
    const wf = this.game.world;
    wf.waterfallMesh.visible = wf.mist.visible = FOW.explored(40, -62);
  }

  // cử trinh sát đến một điểm (chọn người rảnh gần nhất nếu không chỉ định)
  sendScout(x, z, poi = null, who = null) {
    const g = this.game;
    const cands = g.villagers.filter((v) => !v.isChild && v.job !== 'scout');
    if (!cands.length) { g.ui.toast('Không có ai để cử đi', 'bad'); return null; }
    const v = who || cands.sort((a, b) => score(a) - score(b))[0];
    function score(v) { return (v.job === 'idle' ? 0 : v.job === 'builder' ? 50 : 100) + Math.hypot(v.pos.x - x, v.pos.z - z) * 0.2; }
    v.clear();
    v.prevJob = v.job === 'scout' ? v.prevJob : v.job;
    v.job = 'scout';
    v.scoutTarget = { x, z, poi };
    v.asleep = false; v.char.root.visible = true;
    v.updateLook();
    g.ui.toast(`${v.name} lên đường ${poi ? 'đến ' + poi.name : 'trinh sát'}`);
    return v;
  }
  // điểm biên sương mù gần nhất theo hướng
  frontier(dirAngle) {
    const c = this.game.campfire(), nav = this.game.nav;
    for (let r = 20; r < 125; r += 4) {
      for (const da of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8]) {
        const x = c.x + Math.sin(dirAngle + da) * r, z = c.z + Math.cos(dirAngle + da) * r;
        if (FOW.explored(x, z)) continue;
        // đi sâu thêm vào vùng sương mù để mở được nhiều hơn
        for (let extra = 26; extra >= 0; extra -= 6) {
          const ex = c.x + Math.sin(dirAngle + da) * (r + extra), ez = c.z + Math.cos(dirAngle + da) * (r + extra);
          const p = nav.nearestWalkable(ex, ez, 6);
          if (p && nav.findPath(c.x + 3, c.z + 3, p.x, p.z)) return p;
        }
      }
    }
    return null;
  }
  visit(p, v) {
    const g = this.game;
    v.job = v.prevJob || 'idle'; v.updateLook();
    if (p.type === 'tribe') {
      if (!p.visited) { p.visited = true; g.stats.tribesMet++; }
      v.anim('talk', 3);
      g.ui.toast(`${v.name} đã gặp ${p.name}`, 'good');
      this.openTribe(p.tribe);
      return;
    }
    if (p.visited) { g.ui.toast(`${p.name} đã được khám phá trước đó`); return; }
    p.visited = true;
    g.stats.visited++;
    const L = LOOT[p.name] || { text: 'Không tìm thấy gì.', res: {} };
    // vào hang / quanh di tích một lúc
    v.asleep = true;
    if (p.type === 'cave') v.char.root.visible = false;
    v.anim(p.type === 'cave' ? 'idle' : 'gather', 6).do((vv) => {
      vv.asleep = false; vv.char.root.visible = true;
      let extra = '';
      if (L.danger && Math.random() < L.danger) { vv.health = Math.max(10, vv.health - 40); extra = `<p>${vv.name} bị thương khi thoát ra!</p>`; }
      for (const [k, n] of Object.entries(L.res)) g.addRes(k, n, vv.pos, true);
      if (L.bonus) for (const [k, m] of Object.entries(L.bonus)) g.bonus[k] = (g.bonus[k] || 1) * m;
      const got = Object.entries(L.res).map(([k, n]) => `${RES[k].icon}<b>+${n}</b> ${RES[k].name}`).join(' · ');
      g.ui.modal(p.name, `<p>${L.text}</p>${extra}<div class="cost">${got}</div>`, [{ label: 'Tuyệt vời', cls: 'ok' }]);
    });
  }

  openTribe(i) {
    const g = this.game, T = TRIBES[i], rel = this.relations[i];
    const hearts = ['Xa lạ', 'Quen biết', 'Thân thiện', 'Đồng minh'][Math.min(3, rel)];
    const costHtml = (c) => Object.entries(c).map(([k, n]) => `<span class="${g.res[k] >= n ? '' : 'no'}">${RES[k].icon}${n}</span>`).join('');
    const body = `<p>${T.desc}</p><p>Quan hệ: <b>${hearts}</b></p>` +
      `<div class="list">` + T.trades.map((t, k) => `<div class="item"><div class="grow"><small>Đổi</small><div class="cost">${costHtml(t.give)}</div><small>lấy</small><div class="cost">${Object.entries(t.get).map(([r, n]) => `<span>${RES[r].icon}${n}</span>`).join('')}</div></div><button class="btn ok" data-trade="${k}">Đổi</button></div>`).join('') +
      `<div class="item"><div class="grow"><b>Tặng quà</b><div class="cost">${costHtml(T.gift)}</div><small>Tăng quan hệ. Khi là đồng minh, họ có thể gửi người đến gia nhập.</small></div><button class="btn" data-gift="1">Tặng</button></div></div>`;
    g.ui.modal(T.name, body, [{ label: 'Tạm biệt', cls: 'ghost' }], (root) => {
      root.querySelectorAll('[data-trade]').forEach((b) => b.onclick = () => {
        const t = T.trades[+b.dataset.trade];
        if (!g.pay(t.give)) return g.ui.toast('Không đủ hàng để đổi', 'bad');
        for (const [k, n] of Object.entries(t.get)) g.addRes(k, n, null, true);
        g.stats.trades++;
        g.audio?.event('trade');
        g.ui.toast('Giao thương thành công', 'good');
        this.openTribe(i);
      });
      root.querySelector('[data-gift]').onclick = () => {
        if (!g.pay(T.gift)) return g.ui.toast('Không đủ quà để tặng', 'bad');
        this.relations[i]++;
        g.ui.toast(`${T.name} rất vui với món quà!`, 'good');
        if (this.relations[i] >= 3 && !this.joined[i]) {
          this.joined[i] = true;
          const p = this.pois.find((q) => q.tribe === i);
          for (let k = 0; k < 2; k++) g.spawnVillager({ x: p.x + k, z: p.z + 1, female: k === 1, age: 3 + Math.random() });
          g.ui.modal(T.name, `<p>Để kết tình đồng minh, ${T.name} gửi 2 người trẻ khoẻ đến gia nhập bộ lạc của bạn! Họ đang trên đường về làng.</p>`, [{ label: 'Chào mừng', cls: 'ok' }]);
          return;
        }
        this.openTribe(i);
      };
    });
  }

  serialize() { return { relations: this.relations, joined: this.joined, pois: this.pois.map((p) => [p.discovered ? 1 : 0, p.visited ? 1 : 0]) }; }
  load(s) {
    this.relations = s.relations || [0, 0]; this.joined = s.joined || [false, false];
    (s.pois || []).forEach(([d, v], i) => { if (this.pois[i]) { this.pois[i].discovered = !!d; this.pois[i].visited = !!v; } });
  }
}
