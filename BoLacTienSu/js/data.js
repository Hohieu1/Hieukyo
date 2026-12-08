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
  gem: { name: 'Đá quý', icon: ic('<path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18M9 4l3 16 3-16"/>', '#8ad8ff') },
};
export const RES_KEYS = Object.keys(RES);
export const FOODS = ['berry', 'meat', 'grain'];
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
    work: [16, 26, 36], job: 'stone', slots: [2, 3, 4], modes: true, desc: 'Thợ mỏ đập đá. Từ thời Đồ đá có thể đào đồng, thời Đồ đồng đào sắt.' },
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
export const BUILD_ORDER = ['hut', 'storage', 'woodcamp', 'gatherer', 'water', 'quarry', 'hunter', 'farm', 'pen', 'workshop', 'tower', 'totem'];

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
};

const M = ['Ka', 'Ro', 'Tu', 'Ba', 'Ngu', 'Hú', 'Đa', 'Mo', 'Gơ', 'Lu', 'Pa', 'Tơ', 'Khu', 'Ra', 'Bơ', 'Du'];
const E = ['rắc', 'gu', 'ma', 'ngô', 'tô', 'ka', 'rơ', 'pô', 'lư', 'dăm', 'hu', 'ba'];
const F = ['Ni', 'La', 'Mi', 'Ha', 'Ê', 'Su', 'Ya', 'Na', 'Lê', 'Ơ', 'Thi', 'Ri'];
const FE = ['a', 'na', 'li', 'mi', 'ya', 'lan', 'nga', 'rê', 'hoa', 'sa'];
export function randomName(female, r = Math.random) {
  return female ? F[Math.floor(r() * F.length)] + FE[Math.floor(r() * FE.length)] : M[Math.floor(r() * M.length)] + E[Math.floor(r() * E.length)];
}
