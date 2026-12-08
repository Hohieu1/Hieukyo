import { FOW } from './fow.js';
// Chuỗi nhiệm vụ dẫn dắt người chơi qua vòng lặp gameplay.
export const QUESTS = [
  { title: 'Mái nhà đầu tiên', desc: 'Xây 1 Nhà ở để dân có chỗ ngủ.', check: (g) => g.buildings.count('hut') >= 1, reward: { wood: 15 } },
  { title: 'Tiếng rìu trong rừng', desc: 'Xây Trại đốn gỗ và giao việc cho 2 thợ đốn.', check: (g) => g.countJob('wood') >= 2, reward: { berry: 15 } },
  { title: 'Nguồn sống', desc: 'Xây Chòi lấy nước gần sông và giao việc cho 1 người.', check: (g) => g.countJob('water') >= 1, reward: { wood: 15 } },
  { title: 'Kho của bộ lạc', desc: 'Tích trữ 50 gỗ.', check: (g) => g.res.wood >= 50, reward: { stone: 10 } },
  { title: 'Đá cứng', desc: 'Xây Mỏ đá và thu 20 đá.', check: (g) => g.buildings.count('quarry') >= 1 && g.res.stone >= 20, reward: { wood: 20 } },
  { title: 'Thêm miệng ăn', desc: 'Bộ lạc đạt 6 người (đủ nhà và thức ăn thì dân sẽ sinh con).', check: (g) => g.villagers.length >= 6, reward: { berry: 20, water: 10 } },
  { title: 'Bước chân thám hiểm', desc: 'Khám phá 1% bản đồ (mở tab Khám phá để cử trinh sát).', check: (g) => g.explorePct() >= 0.01, reward: { meat: 15 } },
  { title: 'Bóng tối trong hang', desc: 'Cử người vào một hang động.', check: (g) => g.world.pois.some((p) => p.type === 'cave' && p.visited), reward: { stone: 20 } },
  { title: 'Thời kỳ Đồ đá', desc: 'Tiến lên Thời kỳ Đồ đá (chạm vào tên thời kỳ ở góc trái).', check: (g) => g.era >= 1, reward: { wood: 30, stone: 15 } },
  { title: 'Hạt giống đầu tiên', desc: 'Xây Ruộng và thu hoạch ngũ cốc.', check: (g) => g.stats.harvest.grain > 0, reward: { water: 20 } },
  { title: 'Bàn tay khéo léo', desc: 'Xây Xưởng chế tạo và làm 5 công cụ.', check: (g) => g.stats.harvest.tools >= 5, reward: { wood: 25 } },
  { title: 'Những người hàng xóm', desc: 'Gặp một bộ lạc khác.', check: (g) => g.stats.tribesMet >= 1, reward: { meat: 20 } },
  { title: 'Bí ẩn cổ xưa', desc: 'Khám phá một di tích cổ.', check: (g) => g.world.pois.some((p) => p.type === 'ruin' && p.visited), reward: { gem: 1 } },
  { title: 'Mạch đồng xanh', desc: 'Thu 25 đồng (đặt Mỏ đá sang chế độ đào đồng gần mỏ đồng, hoặc trao đổi).', check: (g) => g.stats.harvest.copper >= 25 || g.res.copper >= 25, reward: { stone: 30 } },
  { title: 'Thời kỳ Đồ đồng', desc: 'Tiến lên Thời kỳ Đồ đồng.', check: (g) => g.era >= 2, reward: { wood: 40, stone: 40 } },
  { title: 'Linh hồn tổ tiên', desc: 'Dựng Cột Tổ Tiên.', check: (g) => g.buildings.count('totem') >= 1, reward: { gem: 2 } },
  { title: 'Sắt và lửa', desc: 'Thu 35 sắt.', check: (g) => g.stats.harvest.iron >= 35 || g.res.iron >= 35, reward: { copper: 15 } },
  { title: 'Thời kỳ Đồ sắt', desc: 'Tiến lên Thời kỳ Đồ sắt.', check: (g) => g.era >= 3, reward: { gem: 3 } },
  { title: 'Tiếng sóng phương nam', desc: 'Khám phá bờ biển ở phía nam bản đồ.', check: (g) => g.world.shorePoints.some((p) => p.z > 380 && FOW.explored(p.x, p.z)), reward: { meat: 30, gem: 2 } },
  { title: 'Thợ săn dũng cảm', desc: 'Hạ một con hổ hoặc báo (giao thêm thợ săn để họ đi theo nhóm).', check: (g) => (g.stats.bigKills || 0) >= 1, reward: { tools: 8, gem: 2 } },
  { title: 'Bộ lạc hùng mạnh', desc: 'Đạt 30 dân và khám phá 8% bản đồ.', check: (g) => g.villagers.length >= 30 && g.explorePct() >= 0.08, reward: { gem: 5 } },
  { title: 'Đâm cá bên sông', desc: 'Xây Chòi đánh cá gần sông hồ có cá và bắt 20 con cá.', check: (g) => g.stats.harvest.fish >= 20, reward: { wood: 25, hide: 5 }, after: 4 },
  { title: 'Lò rèn đầu tiên', desc: 'Xây Lò rèn vũ khí và rèn Giáo đá lửa (cần đá lửa từ Mỏ đá chế độ Đá lửa).', check: (g) => g.gear.weapon >= 1, reward: { flint: 10, hide: 10 }, after: 7 },
  { title: 'Người giữ làng', desc: 'Xây Doanh trại và có 3 chiến binh.', check: (g) => g.countJob('warrior') >= 3, reward: { meat: 25, hide: 10 }, after: 8 },
  { title: 'Đẩy lùi kẻ thù', desc: 'Hạ 5 chiến binh của bộ lạc ăn thịt người.', check: (g) => (g.stats.raidersKilled || 0) >= 5, reward: { gem: 2, tools: 6 }, after: 11 },
  { title: 'Ánh vàng', desc: 'Thu 15 vàng (Mỏ đá chế độ Vàng, gần mỏ vàng trên núi).', check: (g) => g.stats.harvest.gold >= 15 || g.res.gold >= 15, reward: { gem: 3 }, after: 16 },
  { title: 'Phá trại thù', desc: 'Cử chiến binh phá một trại bộ lạc ăn thịt người.', check: (g) => (g.stats.campsDestroyed || 0) >= 1, reward: { gold: 10, gem: 3 }, after: 13 },
  { title: 'Vũ khí của vua', desc: 'Rèn Kiếm sắt.', check: (g) => g.gear.weapon >= 5, reward: { gem: 4 }, after: 17 },
  { title: 'Bá chủ vùng đất', desc: 'Phá 5 trại bộ lạc ăn thịt người.', check: (g) => (g.stats.campsDestroyed || 0) >= 5, reward: { gold: 30, gem: 6 } },
];

const ORDER = (() => {
  const base = QUESTS.map((q, i) => i).filter((i) => QUESTS[i].after == null), out = [];
  for (const i of base) { out.push(i); QUESTS.forEach((q, j) => { if (q.after === i) out.push(j); }); }
  return out;
})();

export class Quests {
  constructor(game) { this.game = game; this.done = new Set(); this.checkT = 0; }
  // thứ tự hiển thị: nhiệm vụ mới chen vào sau nhiệm vụ "after" (chỉ số lưu vẫn giữ nguyên)
  active() { const out = []; for (const i of ORDER) { if (out.length >= 3) break; if (!this.done.has(i)) out.push(i); } return out; }
  update(dt) {
    this.checkT -= dt;
    if (this.checkT > 0) return;
    this.checkT = 1;
    for (const i of this.active()) {
      const q = QUESTS[i];
      if (q.check(this.game)) {
        this.done.add(i);
        for (const [k, n] of Object.entries(q.reward)) this.game.addRes(k, n, null, true);
        this.game.audio?.event('quest');
        this.game.ui.toast(`Hoàn thành nhiệm vụ: ${q.title}!`, 'good');
        this.game.ui.questDot(true);
        this.game.ui.refreshSheet();
      }
    }
  }
  serialize() { return [...this.done]; }
  load(a) { this.done = new Set(a || []); }
}
