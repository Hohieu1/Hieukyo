// Dữ liệu bản đồ Hải Thành — khu trung tâm (giai đoạn 1).
// Lưới khối phố: mỗi ô là một khối nhà bao quanh bởi đường. Đổi ký tự = đổi loại khối, bộ sinh tự dựng lại.
//
//   R nhà ống (phố cũ)      V biệt thự có vườn     A chung cư trung tầng
//   D cao ốc trung tâm      P quảng trường          C thương mại / cửa hàng
//   K công viên             G công viên + sân tập   W khách sạn ven biển

export const PITCH = 100;          // khoảng cách tâm hai đường song song (m)
export const ROAD = 16;            // bề rộng mặt đường (4 làn)
export const BLOCK = PITCH - ROAD; // bề rộng khối nhà gồm vỉa hè (84 m)
export const WALK = 5;             // bề rộng vỉa hè
export const CURB = 0.15;          // độ cao vỉa hè so với mặt đường

export const MAP = [
  'RRVVRR',
  'AARAAC',
  'DDPDDC',
  'CCKGCC',
  'WWWWWW',
];
export const COLS = MAP[0].length, ROWS = MAP.length;

// tâm khối (i cột, j hàng); thành phố đặt giữa gốc toạ độ
export const blockCenter = (i, j) => ({ x: (i - (COLS - 1) / 2) * PITCH, z: (j - (ROWS - 1) / 2) * PITCH });
// vị trí các đường: dọc (theo x) và ngang (theo z)
export const roadsX = Array.from({ length: COLS + 1 }, (_, i) => (i - COLS / 2) * PITCH);
export const roadsZ = Array.from({ length: ROWS + 1 }, (_, j) => (j - ROWS / 2) * PITCH);

export const CITY = {
  minX: roadsX[0] - ROAD / 2, maxX: roadsX[COLS] + ROAD / 2,
  minZ: roadsZ[0] - ROAD / 2, maxZ: roadsZ[ROWS] + ROAD / 2,
};
// bờ biển phía nam
export const COAST = { promenade: CITY.maxZ, sandFrom: CITY.maxZ + 12, waterFrom: CITY.maxZ + 62, limit: CITY.maxZ + 92 };
// giới hạn đi lại (tường vô hình ở rìa bản đồ)
export const BOUNDS = { minX: CITY.minX - 40, maxX: CITY.maxX + 40, minZ: CITY.minZ - 40, maxZ: COAST.limit };

// tên đường (dọc từ tây sang đông, ngang từ bắc xuống nam) và tên khu
export const STREETS_X = ['Đường Hải Đăng', 'Đường Lụa', 'Đường Cây Me', 'Đại lộ Hải Thành', 'Đường Gốm', 'Đường Sao Biển', 'Đường Gió'];
export const STREETS_Z = ['Đường Đồi Thông', 'Phố Phượng Vĩ', 'Phố Chợ Đêm', 'Phố Ngân Hàng', 'Phố Bến Cũ', 'Đại lộ Ven Biển'];
export const DISTRICT = {
  R: 'Phố Cũ', V: 'Đồi Biệt Thự', A: 'Khu chung cư Lụa', D: 'Trung tâm Hải Thành', P: 'Quảng trường Hải Đăng',
  C: 'Khu chợ – cửa hàng', K: 'Công viên Sóng Biếc', G: 'Công viên Sóng Biếc', W: 'Bến Ngọc',
};

export function cellAt(x, z) {
  const i = Math.round(x / PITCH + (COLS - 1) / 2), j = Math.round(z / PITCH + (ROWS - 1) / 2);
  if (i < 0 || j < 0 || i >= COLS || j >= ROWS) return null;
  return { i, j, type: MAP[j][i] };
}

// mô tả vị trí cho HUD: tên khu + tên đường gần nhất
export function placeName(x, z) {
  if (z > COAST.sandFrom) return 'Bãi biển Ngọc';
  if (z > CITY.maxZ - ROAD / 2) return 'Đại lộ Ven Biển';
  const c = cellAt(x, z);
  let bestD = Infinity, street = '';
  roadsX.forEach((rx, k) => { const d = Math.abs(x - rx); if (d < bestD) { bestD = d; street = STREETS_X[k]; } });
  roadsZ.forEach((rz, k) => { const d = Math.abs(z - rz); if (d < bestD) { bestD = d; street = STREETS_Z[k]; } });
  const area = c ? DISTRICT[c.type] : 'Ngoại ô';
  return bestD < ROAD / 2 + WALK + 2 ? `${street} · ${area}` : area;
}

// điểm xuất phát: quảng trường
export const SPAWN = (() => { const j = MAP.findIndex((r) => r.includes('P')), i = MAP[j].indexOf('P'); const c = blockCenter(i, j); return { x: c.x, z: c.z + 22, heading: Math.PI }; })();
