// Dữ liệu game: tài nguyên, thời kỳ, công trình.

const ic = (body, color) => `<svg viewBox="0 0 24 24" style="color:${color}">${body}</svg>`;
// biểu tượng tô màu đầy đủ (fill riêng từng phần) để nhìn là biết
const fi = (body) => `<svg viewBox="0 0 24 24" class="fi" stroke-width="1.2">${body}</svg>`;
export const RES = {
  wood: { name: 'Gỗ', how: 'Trại đốn gỗ chặt cây', icon: fi('<rect x="3" y="7" width="15" height="10" rx="2" fill="#a8672f" stroke="#5a3415"/><ellipse cx="18" cy="12" rx="3" ry="5" fill="#e8bf86" stroke="#5a3415"/><ellipse cx="18" cy="12" rx="1.4" ry="2.4" fill="none" stroke="#a8672f"/><path d="M6 10h8M5 14h9" stroke="#5a3415"/>') },
  stone: { name: 'Đá', how: 'Mỏ đá đập đá', icon: fi('<path d="M3 18l2-7 5-4 6 1 5 5-1 5z" fill="#9c958b" stroke="#4e4a44"/><path d="M5 11l5 2 6-5M10 13l1 5M16 8l1 5 4 0" fill="none" stroke="#4e4a44"/><path d="M7 10l3-2" stroke="#d9d3c9"/>') },
  berry: { name: 'Quả mọng', short: 'Quả', food: true, how: 'Chòi hái lượm hái bụi quả', icon: fi('<path d="M12 7c0-2 2-4 5-4-1 2-2 4-5 4z" fill="#5fae4a" stroke="#2f6a24"/><circle cx="8" cy="15" r="3.6" fill="#d8344f" stroke="#7a1527"/><circle cx="15.5" cy="15" r="3.6" fill="#d8344f" stroke="#7a1527"/><circle cx="11.7" cy="9.6" r="3.4" fill="#e8455f" stroke="#7a1527"/><circle cx="7" cy="14" r="0.9" fill="#ffd0d8" stroke="none"/><circle cx="14.5" cy="14" r="0.9" fill="#ffd0d8" stroke="none"/>') },
  meat: { name: 'Thịt', food: true, how: 'Trại săn, chuồng thú', icon: fi('<path d="M15 3a6 6 0 0 1 1 11c-2 1-4 0-5-1l-4 4" fill="none" stroke="#e9e1d1" stroke-width="2.6"/><path d="M15 3a6 6 0 0 1 1 11c-2 1-4 0-5-1-2-2-2-6 0-8 1-1.5 2.5-2 4-2z" fill="#c8483a" stroke="#6e1f17"/><circle cx="5.5" cy="18.5" r="2" fill="#f4efe4" stroke="#8c8577"/><circle cx="8" cy="20.5" r="1.6" fill="#f4efe4" stroke="#8c8577"/>') },
  grain: { name: 'Ngũ cốc', short: 'Lúa', food: true, how: 'Ruộng (từ thời Đồ đá)', icon: fi('<path d="M12 22V7" stroke="#8a6a20" stroke-width="1.6"/><g fill="#f0c440" stroke="#9a7414"><ellipse cx="9.5" cy="8" rx="1.8" ry="3" transform="rotate(-25 9.5 8)"/><ellipse cx="14.5" cy="8" rx="1.8" ry="3" transform="rotate(25 14.5 8)"/><ellipse cx="9.5" cy="13" rx="1.8" ry="3" transform="rotate(-25 9.5 13)"/><ellipse cx="14.5" cy="13" rx="1.8" ry="3" transform="rotate(25 14.5 13)"/><ellipse cx="12" cy="4" rx="1.6" ry="2.6"/></g>') },
  water: { name: 'Nước', how: 'Chòi lấy nước gần sông', icon: fi('<path d="M12 2.5c4.5 5.5 6.5 8.5 6.5 11.5a6.5 6.5 0 0 1-13 0c0-3 2-6 6.5-11.5z" fill="#3e9be0" stroke="#174f7a"/><path d="M9 14a3 3 0 0 0 3 3" fill="none" stroke="#bfe6ff" stroke-width="1.6"/>') },
  tools: { name: 'Công cụ', short: 'C.cụ', how: 'Xưởng chế tạo', icon: fi('<path d="M6 20L15 11" stroke="#8a5a2b" stroke-width="2.6"/><path d="M12 5l7 7-3 1.5-5.5-5.5z" fill="#9aa3ab" stroke="#3e4348"/><path d="M17 3l4 4-1.5 1.5-4-4z" fill="#c9d0d6" stroke="#3e4348"/>') },
  copper: { name: 'Đồng', how: 'Mỏ đá đào đồng (thời Đồ đá)', icon: fi('<path d="M3 17l3-6h12l3 6z" fill="#c8682a" stroke="#6a2f0c"/><path d="M6 11l2-3.5h8l2 3.5z" fill="#e88a44" stroke="#6a2f0c"/><path d="M8 9h5" stroke="#ffd2a8"/>') },
  iron: { name: 'Sắt', how: 'Mỏ đá đào sắt (thời Đồ đồng)', icon: fi('<path d="M3 17l3-6h12l3 6z" fill="#7d8792" stroke="#323941"/><path d="M6 11l2-3.5h8l2 3.5z" fill="#a9b3bd" stroke="#323941"/><path d="M8 9h5" stroke="#eef3f7"/>') },
  fish: { name: 'Cá', food: true, how: 'Chòi đánh cá gần nước', icon: fi('<path d="M2.5 12c3-4.5 8.5-5.5 12.5-3l5-3-1.2 6 1.2 6-5-3c-4 2.5-9.5 1.5-12.5-3z" fill="#4fa7c4" stroke="#1b5568"/><path d="M8 9.5c1 1.5 1 3.5 0 5" fill="none" stroke="#1b5568"/><circle cx="5.5" cy="11.3" r="0.9" fill="#0d2a33" stroke="none"/>') },
  hide: { name: 'Da thú', how: 'Săn thú lớn', icon: fi('<path d="M6 4c2 1 4 1 6 0s4-1 6 0l-1 4 2 4-2 3 1 5c-2-1-4-1-6 0s-4 1-6 0l1-5-2-3 2-4z" fill="#b07a48" stroke="#5a3519"/><path d="M9 9c2 1 4 1 6 0M9 14c2 1 4 1 6 0" fill="none" stroke="#7a4d26"/>') },
  flint: { name: 'Đá lửa', short: 'Đ.lửa', how: 'Mỏ đá đập đá lửa', icon: fi('<path d="M5 19l4-13 6-2.5 4.5 7.5-5.5 9.5z" fill="#4a4f66" stroke="#1d2030"/><path d="M9 6l3 7 7.5-2M12 13l2 7" fill="none" stroke="#8e95b8"/><path d="M18 3l1.5-1.5M20 5.5h2" stroke="#ffb84a" stroke-width="1.6"/>') },
  gold: { name: 'Vàng', how: 'Mỏ đá đào vàng (thời Đồ đồng)', icon: fi('<path d="M3 17l3-6h12l3 6z" fill="#e0a81e" stroke="#6e4f05"/><path d="M6 11l2-3.5h8l2 3.5z" fill="#ffd54a" stroke="#6e4f05"/><path d="M8 9h5M5 15h7" stroke="#fff2b0"/>') },
  bone: { name: 'Xương', how: 'Săn khủng long', icon: fi('<path d="M7 5.5a2.2 2.2 0 1 0-2.6 2.9L14.6 18.6a2.2 2.2 0 1 0 2.9 2.6 2.2 2.2 0 1 0 2.6-2.9L9.9 8.1A2.2 2.2 0 1 0 7 5.5z" fill="#efe6d2" stroke="#7d7262"/><path d="M9 9l7 7" stroke="#c9bea8"/>') },
  gem: { name: 'Đá quý', short: 'Đ.quý', how: 'Khám phá hang động, di tích', icon: fi('<path d="M6 4h12l3 5-9 11L3 9z" fill="#47b8e8" stroke="#145a78"/><path d="M3 9h18M9 4l3 16 3-16" fill="none" stroke="#145a78"/><path d="M7 5l-2 3.5" stroke="#d8f4ff"/>') },
};
export const RES_KEYS = Object.keys(RES);
export const FOODS = ['berry', 'meat', 'grain', 'fish'];
export const POP_ICON = ic('<circle cx="12" cy="7" r="3.5"/><path d="M5 21c0-5 3-8 7-8s7 3 7 8"/>', '#f2b75c');
export const HOUSE_ICON = ic('<path d="M3 11l9-7 9 7"/><path d="M6 10v10h12V10"/>', '#f2b75c');

export const ERAS = [
  { name: 'Nguyên thuỷ', short: 'Nguyên thuỷ', desc: 'Bộ lạc sống nhờ hái lượm và săn bắt bằng tay không, gậy gộc.' },
  { name: 'Thời kỳ Đồ đá', short: 'Đồ đá', req: { pop: 6, build: { quarry: 1 } }, cost: { wood: 50, stone: 30, berry: 20 },
    desc: 'Mở khoá: Ruộng, Chuồng thú, Xưởng chế tạo, Tháp canh, nhà gỗ cấp 2, áo da thú, công cụ đá.' },
  { name: 'Thời kỳ Đồ đồng', short: 'Đồ đồng', req: { pop: 12, build: { workshop: 1 } }, cost: { wood: 110, stone: 90, tools: 10, copper: 25 },
    desc: 'Mở khoá: Cột Tổ Tiên, khai thác sắt, nhà đá cấp 3, quần áo vải nhuộm, công cụ đồng.' },
  { name: 'Thời kỳ Đồ sắt', short: 'Đồ sắt', req: { pop: 18, build: { totem: 1 } }, cost: { wood: 160, stone: 140, tools: 20, copper: 30, iron: 35 },
    desc: 'Mở khoá: công trình cấp cao nhất, giáp sắt, công cụ sắt mạnh nhất.' },
];
export const TOOL_BONUS = [1, 1.3, 1.6, 2.0];

// r: nửa cạnh nền (đơn vị), era: thời kỳ cần cho từng cấp, cost: chi phí từng cấp, work: công xây (giây làm việc)
export const BUILDINGS = {
  campfire: { name: 'Lửa trại trung tâm', r: 2.4, era: [0, 1, 2, 3], unique: true, noBuild: true,
    cost: [{}, { wood: 40, stone: 20 }, { wood: 80, stone: 60, copper: 10 }, { wood: 120, stone: 110, iron: 15 }],
    work: [10, 30, 45, 60], cap: [200, 320, 480, 700], territory: [28, 38, 50, 64],
    desc: 'Trái tim bộ lạc. Nâng cấp để mở rộng lãnh thổ và chứa thêm tài nguyên.' },
  hut: { name: 'Nhà ở', r: 2, era: [0, 1, 2], cost: [{ wood: 15 }, { wood: 25, stone: 10 }, { wood: 20, stone: 40, copper: 5 }],
    work: [18, 28, 40], housing: [3, 5, 7], desc: 'Chỗ ngủ cho dân. Đủ nhà và thức ăn thì dân sẽ sinh con.' },
  storage: { name: 'Kho chứa', r: 2.4, era: [0, 1, 2], cost: [{ wood: 25 }, { wood: 40, stone: 25 }, { wood: 50, stone: 60, copper: 10 }],
    work: [22, 30, 40], cap: [150, 300, 500], desc: 'Tăng sức chứa mỗi loại tài nguyên. Dân mang đồ về kho gần nhất.' },
  woodcamp: { name: 'Trại đốn gỗ', r: 1.8, era: [0, 1, 2], cost: [{ wood: 10 }, { wood: 30, stone: 10 }, { wood: 40, stone: 30, copper: 5 }],
    work: [12, 22, 32], job: 'wood', slots: [2, 3, 4], desc: 'Thợ đốn chặt cây quanh trại.' },
  gatherer: { name: 'Chòi hái lượm', r: 1.8, era: [0, 1, 2], cost: [{ wood: 10 }, { wood: 25, stone: 10 }, { wood: 40, stone: 25, copper: 5 }],
    work: [12, 22, 32], job: 'berry', slots: [2, 3, 4], desc: 'Người hái lượm thu quả mọng từ bụi cây.' },
  water: { name: 'Chòi lấy nước', r: 1.6, era: [0, 1, 2], cost: [{ wood: 12 }, { wood: 20, stone: 20 }, { wood: 30, stone: 40, copper: 5 }],
    work: [12, 22, 32], job: 'water', slots: [2, 3, 4], desc: 'Dân gánh nước từ sông hồ gần nhất. Xây gần nước.' },
  quarry: { name: 'Mỏ đá', r: 2.2, era: [0, 1, 2], cost: [{ wood: 20 }, { wood: 30, stone: 20 }, { wood: 40, stone: 40, copper: 10 }],
    work: [16, 26, 36], job: 'stone', slots: [2, 3, 4], modes: true, desc: 'Thợ mỏ đập đá, đá lửa; thời Đồ đá đào đồng, thời Đồ đồng đào sắt và vàng.' },
  fishery: { name: 'Chòi đánh cá', r: 1.8, era: [0, 1, 2], cost: [{ wood: 15 }, { wood: 25, stone: 10, hide: 4 }, { wood: 40, stone: 25, copper: 5 }],
    work: [12, 22, 32], job: 'fish', slots: [2, 3, 4], desc: 'Ngư dân ra sông hồ, biển dùng giáo đâm cá. Xây gần nước có đàn cá. Vũ khí tốt bắt được nhiều cá hơn.' },
  barracks: { name: 'Doanh trại', r: 2.4, era: [0, 1, 2], cost: [{ wood: 40, stone: 15 }, { wood: 50, stone: 40, hide: 10 }, { wood: 60, stone: 60, iron: 15 }],
    work: [22, 32, 44], job: 'warrior', slots: [3, 5, 8], desc: 'Chiến binh canh giữ làng, đánh đuổi bộ lạc ăn thịt người và có thể đi tấn công trại của chúng.' },
  forge: { name: 'Lò rèn vũ khí', r: 2.2, era: [0, 2, 3], unique: true, cost: [{ wood: 30, stone: 25 }, { wood: 50, stone: 60, copper: 20 }, { wood: 60, stone: 80, iron: 25, gold: 5 }],
    work: [22, 36, 48], desc: 'Rèn vũ khí và giáp cho cả bộ lạc. Nâng cấp lò để rèn được đồ đồng, sắt, vàng.' },
  hunter: { name: 'Trại săn', r: 2, era: [0, 1, 2], cost: [{ wood: 20, stone: 5 }, { wood: 30, stone: 20 }, { wood: 40, stone: 40, copper: 10 }],
    work: [16, 26, 36], job: 'hunt', slots: [2, 3, 4], desc: 'Thợ săn đi săn hươu và lợn rừng, đuổi sói về đêm.' },
  farm: { name: 'Ruộng', r: 3.4, era: [1, 2, 3], cost: [{ wood: 20, berry: 10 }, { wood: 30, stone: 20 }, { wood: 40, stone: 30, iron: 5 }],
    work: [18, 26, 36], job: 'farm', slots: [2, 3, 4], desc: 'Trồng ngũ cốc. Mưa giúp cây lớn nhanh hơn.' },
  pen: { name: 'Chuồng thú', r: 3.4, era: [1, 2, 3], cost: [{ wood: 40, meat: 10 }, { wood: 50, stone: 20 }, { wood: 60, stone: 40, iron: 5 }],
    work: [22, 30, 40], job: 'herd', slots: [1, 2, 3], desc: 'Nuôi dê lấy thịt đều đặn.' },
  workshop: { name: 'Xưởng chế tạo', r: 2.2, era: [1, 2, 3], cost: [{ wood: 30, stone: 20 }, { wood: 40, stone: 40, copper: 10 }, { wood: 50, stone: 50, iron: 15 }],
    work: [24, 32, 42], job: 'craft', slots: [1, 2, 3], desc: 'Làm công cụ từ gỗ và đá (thêm đồng/sắt ở thời sau). Công cụ tăng năng suất mọi nghề.' },
  tower: { name: 'Tháp canh', r: 1.4, era: [1, 2, 3], cost: [{ wood: 30, stone: 15 }, { wood: 40, stone: 40 }, { wood: 40, stone: 60, iron: 10 }],
    work: [20, 28, 36], reveal: [30, 42, 56], desc: 'Xua tan sương mù quanh tháp. Có thể đặt ngoài lãnh thổ (trong vùng đã khám phá).', outside: true },
  totem: { name: 'Cột Tổ Tiên', r: 1.4, era: [2, 3], cost: [{ wood: 40, stone: 40, copper: 15, gem: 2 }, { wood: 60, stone: 60, iron: 20, gem: 4 }],
    work: [30, 40], unique: true, desc: 'Niềm tự hào bộ lạc: dân vui hơn, sinh con nhanh hơn, lãnh thổ +8.' },
  hatchery: { name: 'Trại ấp trứng', r: 2.6, era: [0, 1, 2], unique: true, cost: [{ wood: 35, stone: 15, hide: 6 }, { wood: 50, stone: 40, bone: 12 }, { wood: 60, stone: 60, bone: 30, copper: 10 }],
    work: [20, 30, 40], desc: 'Ấp trứng khủng long lấy từ tổ ngoài hoang dã (2/4/6 ô ấp theo cấp). Con non lớn lên sẽ săn cùng thợ săn, canh làng, chở gỗ đá hoặc bay do thám.' },
};
export const BUILD_ORDER = ['hut', 'storage', 'woodcamp', 'gatherer', 'water', 'quarry', 'hunter', 'fishery', 'barracks', 'forge', 'farm', 'pen', 'workshop', 'tower', 'hatchery', 'totem'];

export const JOBS = {
  idle: { name: 'Rảnh rỗi', tool: 'none' },
  wood: { name: 'Thợ đốn gỗ', tool: 'axe' },
  berry: { name: 'Người hái lượm', tool: 'basket' },
  water: { name: 'Người gánh nước', tool: 'jug' },
  stone: { name: 'Thợ mỏ', tool: 'pick' },
  hunt: { name: 'Thợ săn', tool: 'spear' },
  farm: { name: 'Nông dân', tool: 'hoe' },
  herd: { name: 'Người chăn nuôi', tool: 'none' },
  craft: { name: 'Thợ chế tạo', tool: 'hammer' },
  builder: { name: 'Thợ xây', tool: 'hammer' },
  scout: { name: 'Trinh sát', tool: 'spear' },
  fish: { name: 'Ngư dân', tool: 'spear' },
  warrior: { name: 'Chiến binh', tool: 'weapon' },
};

// Vũ khí & giáp của cả bộ lạc (rèn ở Lò rèn). atk: sát thương mỗi đòn, def: giảm sát thương nhận vào.
export const WEAPONS = [
  { name: 'Gậy gỗ', atk: 8, desc: 'Gậy gộc thô sơ.' },
  { name: 'Giáo đá lửa', atk: 12, era: 0, forge: 0, cost: { wood: 30, flint: 15 }, desc: 'Mũi giáo đá lửa ghè sắc.' },
  { name: 'Rìu đá mài', atk: 16, era: 1, forge: 0, cost: { wood: 40, stone: 40, flint: 25, hide: 10 }, desc: 'Lưỡi rìu đá mài nhẵn, cán bọc da.' },
  { name: 'Giáo đồng', atk: 22, era: 2, forge: 1, cost: { wood: 40, copper: 30, hide: 10 }, desc: 'Mũi giáo đúc bằng đồng.' },
  { name: 'Kiếm đồng', atk: 28, era: 2, forge: 1, cost: { copper: 45, hide: 15, flint: 20 }, desc: 'Kiếm đồng ngắn, chém mạnh.' },
  { name: 'Kiếm sắt', atk: 36, era: 3, forge: 2, cost: { iron: 45, wood: 40, hide: 20 }, desc: 'Kiếm sắt dài, sắc bén.' },
  { name: 'Giáo vàng', atk: 46, era: 3, forge: 2, cost: { gold: 30, iron: 30, gem: 4 }, desc: 'Giáo sắt khảm vàng và đá quý — vũ khí của các vị vua.' },
];
export const ARMORS = [
  { name: 'Không giáp', def: 0, desc: '' },
  { name: 'Áo da thú', def: 0.15, era: 0, forge: 0, cost: { hide: 25 }, desc: 'Áo da dày đỡ được vết cào.' },
  { name: 'Khiên gỗ bọc da', def: 0.25, era: 1, forge: 0, cost: { wood: 40, hide: 30 }, desc: 'Khiên tròn bằng gỗ bọc da sống.' },
  { name: 'Giáp đồng', def: 0.38, era: 2, forge: 1, cost: { copper: 40, hide: 20 }, desc: 'Tấm giáp ngực bằng đồng.' },
  { name: 'Giáp sắt', def: 0.5, era: 3, forge: 2, cost: { iron: 50, hide: 20 }, desc: 'Giáp vảy sắt và mũ sắt.' },
  { name: 'Giáp vàng', def: 0.6, era: 3, forge: 2, cost: { gold: 35, iron: 25, gem: 3 }, desc: 'Giáp sắt viền vàng, khiến kẻ thù khiếp sợ.' },
];

const M = ['Ka', 'Ro', 'Tu', 'Ba', 'Ngu', 'Hú', 'Đa', 'Mo', 'Gơ', 'Lu', 'Pa', 'Tơ', 'Khu', 'Ra', 'Bơ', 'Du'];
const E = ['rắc', 'gu', 'ma', 'ngô', 'tô', 'ka', 'rơ', 'pô', 'lư', 'dăm', 'hu', 'ba'];
const F = ['Ni', 'La', 'Mi', 'Ha', 'Ê', 'Su', 'Ya', 'Na', 'Lê', 'Ơ', 'Thi', 'Ri'];
const FE = ['a', 'na', 'li', 'mi', 'ya', 'lan', 'nga', 'rê', 'hoa', 'sa'];
export function randomName(female, r = Math.random) {
  return female ? F[Math.floor(r() * F.length)] + FE[Math.floor(r() * FE.length)] : M[Math.floor(r() * M.length)] + E[Math.floor(r() * E.length)];
}

// 20 bộ lạc ăn thịt người thù địch. Sức mạnh tăng dần theo khoảng cách tới làng.
export const HOSTILE_TRIBES = [
  'Bộ lạc Đầu Lâu', 'Bộ lạc Nanh Đỏ', 'Bộ lạc Xương Trắng', 'Bộ lạc Mặt Quỷ', 'Bộ lạc Răng Cưa',
  'Bộ lạc Hắc Thạch', 'Bộ lạc Lửa Đen', 'Bộ lạc Máu Đỏ', 'Bộ lạc Sọ Người', 'Bộ lạc Rắn Đen',
  'Bộ lạc Bóng Đêm', 'Bộ lạc Móng Vuốt', 'Bộ lạc Cú Đêm', 'Bộ lạc Đá Đen', 'Bộ lạc Mặt Nạ Xương',
  'Bộ lạc Kền Kền', 'Bộ lạc Lưỡi Rìu', 'Bộ lạc Đầm Lầy', 'Bộ lạc Tro Tàn', 'Bộ lạc Huyết Nguyệt',
];
export const HOSTILE_PAINT = ['#b02a1e', '#e8e2d0', '#1c1a1a', '#6a1a6a', '#d8a020'];
