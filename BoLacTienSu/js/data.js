// Dữ liệu game: tài nguyên, thời kỳ, công trình.

const ic = (body, color) => `<svg viewBox="0 0 24 24" style="color:${color}">${body}</svg>`;
export const RES = {
  wood: { name: 'Gỗ', icon: ic('<ellipse cx="7" cy="12" rx="3" ry="5"/><path d="M7 7h11a3 5 0 0 1 0 10H7"/><ellipse cx="7" cy="12" rx="1" ry="2"/>', '#d09a5e') },
  stone: { name: 'Đá', icon: ic('<path d="M4 17l3-8 6-3 6 5 1 6z"/><path d="M9 9l2 4 6-1"/>', '#c4bcb0') },
  berry: { name: 'Quả mọng', food: true, icon: ic('<circle cx="8" cy="15" r="3.2"/><circle cx="15" cy="15" r="3.2"/><circle cx="11.5" cy="9.5" r="3.2"/><path d="M12 6c1-2 3-3 5-3"/>', '#ef5a72') },
  meat: { name: 'Thịt', food: true, icon: ic('<path d="M14 4a6 6 0 0 1 0 12c-2 0-3-1-4-2l-4 4a2 2 0 1 1-2-2l4-4c-1-1-2-2-2-4a6 6 0 0 1 8-4z"/>', '#ef8a6a') },
  grain: { name: 'Ngũ cốc', food: true, icon: ic('<path d="M12 21V8"/><path d="M12 8c-3-1-4-3-4-5 3 0 4 2 4 5zM12 8c3-1 4-3 4-5-3 0-4 2-4 5zM12 14c-3-1-4-3-4-5 3 0 4 2 4 5zM12 14c3-1 4-3 4-5-3 0-4 2-4 5z"/>', '#f0c860') },
  water: { name: 'Nước', icon: ic('<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>', '#6ac0f0') },
  tools: { name: 'Công cụ', icon: ic('<path d="M5 19L15 9"/><path d="M13 5l6 6-3 1-4-4z"/>', '#e0d0b0') },
  copper: { name: 'Đồng', icon: ic('<path d="M3 16l3-6h12l3 6z"/><path d="M6 10l2-3h8l2 3"/>', '#f0a05a') },
  iron: { name: 'Sắt', icon: ic('<path d="M3 16l3-6h12l3 6z"/><path d="M6 10l2-3h8l2 3"/>', '#b8c2cc') },
  fish: { name: 'Cá', food: true, icon: ic('<path d="M3 12c3-4 8-5 12-3l5-3-1 6 1 6-5-3c-4 2-9 1-12-3z"/><circle cx="8" cy="11" r="0.8"/>', '#7ec8d8') },
  hide: { name: 'Da thú', icon: ic('<path d="M6 4c2 1 4 1 6 0s4-1 6 0l-1 4 2 4-2 3 1 5c-2-1-4-1-6 0s-4 1-6 0l1-5-2-3 2-4z"/>', '#c89a6a') },
  flint: { name: 'Đá lửa', icon: ic('<path d="M5 18l4-12 6-2 4 7-5 9z"/><path d="M9 6l3 7 7-2"/>', '#8a8fa8') },
  gold: { name: 'Vàng', icon: ic('<path d="M3 17l3-6h12l3 6z"/><path d="M6 11l2-3h8l2 3"/><path d="M9 14h6"/>', '#ffd34a') },
  gem: { name: 'Đá quý', icon: ic('<path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18M9 4l3 16 3-16"/>', '#8ad8ff') },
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
    work: [10, 30, 45, 60], cap: [80, 140, 220, 320], territory: [28, 38, 50, 64],
    desc: 'Trái tim bộ lạc. Nâng cấp để mở rộng lãnh thổ và chứa thêm tài nguyên.' },
  hut: { name: 'Nhà ở', r: 2, era: [0, 1, 2], cost: [{ wood: 15 }, { wood: 25, stone: 10 }, { wood: 20, stone: 40, copper: 5 }],
    work: [18, 28, 40], housing: [3, 5, 7], desc: 'Chỗ ngủ cho dân. Đủ nhà và thức ăn thì dân sẽ sinh con.' },
  storage: { name: 'Kho chứa', r: 2.4, era: [0, 1, 2], cost: [{ wood: 25 }, { wood: 40, stone: 25 }, { wood: 50, stone: 60, copper: 10 }],
    work: [22, 30, 40], cap: [80, 180, 300], desc: 'Tăng sức chứa mỗi loại tài nguyên. Dân mang đồ về kho gần nhất.' },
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
};
export const BUILD_ORDER = ['hut', 'storage', 'woodcamp', 'gatherer', 'water', 'quarry', 'hunter', 'fishery', 'barracks', 'forge', 'farm', 'pen', 'workshop', 'tower', 'totem'];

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
