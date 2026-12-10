// Cửa hàng chơi được ở khu phố mẫu (phố Trần Nguyên Hãn): quán phở, cơm bình dân, cà phê, tạp hoá, thời trang,
// sửa xe máy, ngân hàng + ATM, cây xăng. Mỗi nơi có giờ mở cửa, người bán (NPC), khách NPC vào ngồi ăn / uống rồi ra
// quầy trả tiền, cửa cuốn kéo xuống khi đóng cửa; người chơi đứng trước cửa bấm E (nút "Vào") để mua bằng tiền trong game.
// Tên cửa hàng, ngân hàng, cây xăng đều hư cấu.
import * as THREE from 'three';
import { STREET } from './sampleBlock.js';
import { SIDE } from './chunkBuild.js';
import * as V from './venueProps.js';

const { P: SP, N, yawTo } = STREET;
const F = STREET.F;
export const fmt = new Intl.NumberFormat('vi-VN');
export const vnd = (n) => fmt.format(Math.round(n)) + ' ₫';

// thực đơn: food (no), hp (máu), st (thể lực), secs (thời gian ăn / uống)
const MENU = {
  pho: [
    { id: 'pho_tai', name: 'Phở bò tái', price: 50000, food: 55, hp: 22, secs: 7 },
    { id: 'pho_chin', name: 'Phở bò chín', price: 50000, food: 55, hp: 22, secs: 7 },
    { id: 'pho_ga', name: 'Phở gà', price: 45000, food: 50, hp: 18, secs: 7 },
    { id: 'quay', name: 'Quẩy (2 cái)', price: 5000, food: 8, secs: 2 },
    { id: 'tra_da', name: 'Trà đá', price: 5000, st: 25, secs: 2 },
  ],
  com: [
    { id: 'com_suon', name: 'Cơm sườn rang', price: 40000, food: 60, hp: 15, secs: 7 },
    { id: 'com_ga', name: 'Cơm gà luộc', price: 40000, food: 58, hp: 15, secs: 7 },
    { id: 'com_trung', name: 'Cơm trứng rán', price: 30000, food: 48, hp: 10, secs: 6 },
    { id: 'canh', name: 'Canh chua', price: 15000, food: 12, hp: 6, secs: 3 },
    { id: 'tra_da', name: 'Trà đá', price: 5000, st: 25, secs: 2 },
  ],
  cafe: [
    { id: 'nau_da', name: 'Cà phê nâu đá', price: 25000, st: 60, secs: 4 },
    { id: 'den_da', name: 'Cà phê đen đá', price: 20000, st: 55, secs: 4 },
    { id: 'bac_xiu', name: 'Bạc xỉu', price: 30000, st: 55, food: 6, secs: 4 },
    { id: 'cf_trung', name: 'Cà phê trứng', price: 35000, st: 70, food: 12, secs: 5 },
    { id: 'cam', name: 'Nước cam vắt', price: 30000, st: 40, hp: 10, secs: 4 },
  ],
  mart: [
    { id: 'nuoc', name: 'Nước suối 500 ml', price: 8000, st: 20 },
    { id: 'tang_luc', name: 'Nước tăng lực', price: 15000, st: 50 },
    { id: 'banh_mi_goi', name: 'Bánh mì gói', price: 18000, food: 25 },
    { id: 'mi_coc', name: 'Mì cốc (pha nước sôi)', price: 12000, food: 22 },
    { id: 'sua', name: 'Hộp sữa tươi', price: 10000, food: 8, hp: 4 },
  ],
  gas: [
    { id: 'nuoc', name: 'Nước suối 500 ml', price: 8000, st: 20 },
    { id: 'tang_luc', name: 'Nước tăng lực', price: 15000, st: 50 },
    { id: 'banh', name: 'Bánh quy', price: 12000, food: 12 },
  ],
};

// dịch vụ cần xe máy riêng (hệ thống lái xe là bước 6): hiện giá, chưa bấm được
const NEED_BIKE = {
  repair: [['Vá săm', 30000], ['Bơm lốp', 5000], ['Thay dầu máy', 110000], ['Thay má phanh', 80000], ['Rửa xe', 30000]],
  gas: [['Xăng RON 95 (đổ đầy ~4 lít)', 94000], ['Xăng E5 RON 92 (đổ đầy ~4 lít)', 89000], ['Bơm lốp', 0]],
};

// danh sách cửa hàng: nhà trong khu phố mẫu, loại, tên, giờ mở cửa [[mở, đóng], …]
const DEFS = [
  { house: 'tube02', type: 'pho', name: 'Phở Bò Cô Tư', hours: [[6, 13.5], [17, 22]], sign: { bg: '#b3201f', fg: '#fff3c4', sub: 'Gia truyền · Tái · Chín · Gà' } },
  { house: 'tube04', type: 'repair', name: 'Sửa Xe Anh Tuấn', hours: [[7, 19]], sign: { bg: '#1f5fb8', fg: '#ffffff', sub: 'Vá săm · Thay dầu · Bảo dưỡng' } },
  { house: 'tube07', type: 'fashion', name: 'Thời Trang Mây', hours: [[9, 22]], sign: { bg: '#f3ece2', fg: '#7a2340', sub: 'Áo khoác · Áo phông · Quần · Phụ kiện' } },
  { house: 'tube08', type: 'bank', name: 'Ngân Hàng Sông Hồng', hours: [[8, 16.5]], sign: { bg: '#0c3c6e', fg: '#f2c94c', sub: 'Phòng giao dịch Trần Nguyên Hãn · ATM 24/7' } },
  { house: 'tube09', type: 'com', name: 'Cơm Bình Dân Bà Sáu', hours: [[10, 14], [17, 21]], sign: { bg: '#2c6e3a', fg: '#fff8dc', sub: 'Cơm văn phòng · Canh chua · Trà đá' } },
  { house: 'tube10', type: 'cafe', name: 'Cà Phê Góc Phố', hours: [[7, 23]], sign: { bg: '#3b2414', fg: '#f1d9a8', sub: 'Nâu đá · Bạc xỉu · Cà phê trứng' } },
  { house: 'shop01', type: 'mart', name: 'Tạp Hoá Mini 24h', hours: [[0, 24]], sign: null },
  { lot: 'gas', type: 'gas', name: 'Xăng Dầu Phố Cổ — Cửa hàng số 18', hours: [[5, 23]] },
];
const TYPE_NAME = { pho: 'Quán phở', com: 'Quán cơm', cafe: 'Quán cà phê', mart: 'Tạp hoá', fashion: 'Cửa hàng thời trang', repair: 'Tiệm sửa xe máy', bank: 'Ngân hàng', gas: 'Cây xăng' };
export const SAYS = {
  greet: { pho: 'Ăn gì em làm cho!', com: 'Lấy cơm gì đây cháu?', cafe: 'Uống gì anh ơi?', mart: 'Cần gì anh cứ lấy nhé.', fashion: 'Mời anh vào xem, hàng mới về!', repair: 'Xe bị sao đấy?', bank: 'Chào anh, anh cần giao dịch gì ạ?', gas: 'Mời anh!' },
  thanks: ['Cảm ơn anh, lần sau lại ủng hộ nhé!', 'Cảm ơn, đi cẩn thận nhé!', 'Cảm ơn nhiều!'],
  paidNpc: ['Gửi chị tiền nhé.', 'Bao nhiêu em?', 'Tính tiền cho anh.', 'Ngon lắm, cảm ơn!'],
};

const hourIn = (h, ranges) => ranges.some(([a, b]) => (a <= b ? h >= a && h < b : h >= a || h < b));
export const hoursText = (ranges) => ranges[0][0] === 0 && ranges[0][1] === 24 ? 'mở cả ngày' : ranges.map(([a, b]) => `${hhmm(a)}–${hhmm(b)}`).join(', ');
const hhmm = (h) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

export class Shops {
  constructor({ scene, col, block, pop, bus }) {
    this.scene = scene; this.col = col; this.block = block; this.pop = pop; this.bus = bus;
    this.group = new THREE.Group(); this.group.name = 'shops';
    scene.add(this.group);
    this.list = [];
    this.stats = { served: 0, revenue: 0, playerSpent: 0, dineDash: 0 };
    this.night = 0;
  }

  build() {
    const B = this.block;
    for (const d of DEFS) {
      const h = d.house ? B.place.find((p) => p.id === d.house) : (B.lots || []).find((l) => l.id === d.lot);
      if (!h) { console.warn('không thấy nhà cho cửa hàng', d.house || d.lot); continue; }
      const v = { ...d, s: h.s, W: h.W, slots: [], open: null, menu: MENU[d.type] || [], banned: 0 };
      // gốc toạ độ: giữa mặt tiền, trục +z hướng ra lòng đường
      const [x, z] = SP(h.s, F);
      const root = new THREE.Group();
      root.position.set(x, SIDE, z);
      root.rotation.y = yawTo(-N[0], -N[1]);
      root.updateMatrixWorld();
      v.root = root; v.x = x; v.z = z;
      this.group.add(root);
      this[d.type === 'gas' ? 'layoutGas' : 'layout'](v);
      // điểm tương tác + chỗ khách trả tiền (trước quầy)
      const ip = this.world(v, v.ix ?? 0, v.iz ?? 1.6);
      v.ix = ip.x; v.iz = ip.z;
      this.list.push(v);
    }
    this.registerSpots();
    return this;
  }

  // toạ độ địa phương → thế giới
  world(v, lx, lz) { const p = new THREE.Vector3(lx, 0, lz).applyMatrix4(v.root.matrixWorld); return { x: p.x, z: p.z }; }
  yawLocal(v, ly) { return v.root.rotation.y + ly; }

  boxCol(v, lx, lz, w, d, h = 1.2) {
    const c = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => this.world(v, lx + a, lz + b));
    for (let k = 0; k < 4; k++) this.col.wall(c[k].x, c[k].z, c[(k + 1) % 4].x, c[(k + 1) % 4].z, SIDE, SIDE + h, 'shops');
  }

  add(v, obj, lx, lz, ry = 0, y = 0) { obj.position.set(lx, y, lz); obj.rotation.y = ry; v.root.add(obj); return obj; }

  // chỗ người (NPC): toạ độ địa phương, hướng mặt địa phương (0 = nhìn ra đường)
  slot(v, lx, lz, ly, o) {
    const p = this.world(v, lx, lz);
    v.slots.push({ x: p.x, z: p.z, yaw: this.yawLocal(v, ly), ...o });
  }

  signFor(v) {
    const s = v.sign;
    return V.signMat({ w: 1024, h: 192, bg: s.bg, fg: s.fg, border: s.fg + '88', lines: [{ t: v.name.toUpperCase(), size: 0.56 }, { t: s.sub, size: 0.3, bold: false }] });
  }

  layout(v) {
    const W = v.W, t = v.type;
    if (v.sign) { const sg = V.facadeSign(W - 0.2, this.signFor(v)); this.add(v, sg, 0, 0.03); v.signMat = sg.children[1].material; }
    if (t !== 'mart') { v.shutter = this.add(v, V.shutter(W - 0.3), 0, 0.06); v.shutter.visible = false; }
    const red = V.VMATS.redP, blue = V.VMATS.blueP;
    const face = (lx, lz, tx, tz) => Math.atan2(tx - lx, tz - lz);
    if (t === 'pho' || t === 'com') {
      // quầy sát mặt tiền bên trái, người bán đứng sau quầy nhìn ra đường; 2 bàn thấp, mỗi bàn 4 ghế
      const cx = -W / 2 + 0.85;
      this.add(v, t === 'pho' ? V.phoCounter() : V.comCounter(), cx, 0.75);
      this.boxCol(v, cx, 0.75, t === 'pho' ? 1.25 : 1.4, 0.62);
      this.slot(v, cx, 0.22, 0, { clip: 'talk', vendor: true });
      v.pay = { ...this.world(v, cx, 1.45), yaw: this.yawLocal(v, Math.PI) };
      v.ix = cx; v.iz = 1.7;
      const tables = [[0.35, 1.25], [W / 2 - 0.75, 2.35]];
      if (W < 4.6) tables.pop();
      for (const [tx, tz] of tables) {
        this.add(v, V.eatTable(t), tx, tz, 0);
        this.boxCol(v, tx, tz, 0.7, 0.45, 0.5);
        const seats = [[-0.62, 0], [0.62, 0], [0, -0.5], [0, 0.5]];
        seats.forEach(([a, b], k) => {
          const sx = tx + a, sz = tz + b;
          this.add(v, V.lowStool(k % 2 ? blue : red), sx, sz);
          this.slot(v, sx, sz, face(sx, sz, tx, tz), { clip: 'sit_eat', seat: 0.27, stay: [30, 40], cust: true });
        });
      }
      this.add(v, V.aFrame(this.menuBoard(v)), W / 2 - 0.4, 0.55, 0.3);
    } else if (t === 'cafe') {
      this.add(v, V.cafeCounter(), -W / 2 + 0.8, 0.5);
      this.boxCol(v, -W / 2 + 0.8, 0.5, 1.2, 0.55);
      this.slot(v, -W / 2 + 0.8, 0.0, 0, { clip: 'talk', vendor: true });
      v.pay = { ...this.world(v, -W / 2 + 0.8, 1.15), yaw: this.yawLocal(v, Math.PI) };
      v.ix = -W / 2 + 0.8; v.iz = 1.4;
      // cà phê vỉa hè: ghế ngồi quay ra đường ngắm phố
      for (const [tx, tz] of [[0.6, 1.3], [W / 2 - 0.6, 2.4]]) {
        this.add(v, V.eatTable('cafe'), tx, tz);
        this.boxCol(v, tx, tz, 0.7, 0.45, 0.5);
        [[-0.55, 0.15], [0.55, 0.15], [0, 0.55]].forEach(([a, b], k) => {
          const sx = tx + a, sz = tz + b;
          this.add(v, V.lowStool(k === 2 ? red : blue), sx, sz);
          this.slot(v, sx, sz, k === 2 ? Math.PI : face(sx, sz, tx, tz + 0.4), { clip: 'sit_drink', seat: 0.27, stay: [35, 50], cust: true });
        });
      }
      this.add(v, V.aFrame(this.menuBoard(v)), -W / 2 + 0.35, 1.6, -0.4);
    } else if (t === 'mart') {
      this.slot(v, -W / 2 + 1.0, 0.25, 0.4, { clip: 'idle', vendor: true });
      this.slot(v, 0.6, 0.6, Math.PI, { clip: 'look', stay: [8, 12], cust: true });
      this.slot(v, 1.6, 0.5, Math.PI, { clip: 'phone', stay: [8, 12], cust: true });
      v.ix = 0; v.iz = 1.4;
    } else if (t === 'fashion') {
      this.add(v, V.clothesRack(0, 1.3), -W / 2 + 0.9, 0.9, 0);
      this.add(v, V.clothesRack(3, 1.1), W / 2 - 0.8, 0.9, 0);
      this.boxCol(v, -W / 2 + 0.9, 0.9, 1.35, 0.45, 1.5);
      this.boxCol(v, W / 2 - 0.8, 0.9, 1.15, 0.45, 1.5);
      this.add(v, V.mannequin(0x6e1f24), -0.05, 0.55, 0.2);
      this.add(v, V.mannequin(0x26324f), 0.6, 0.45, -0.2);
      this.slot(v, 0.25, 0.15, 0.2, { clip: 'idle', vendor: true });
      this.slot(v, -W / 2 + 0.9, 1.45, Math.PI, { clip: 'look', stay: [14, 20], cust: true });
      this.slot(v, W / 2 - 0.8, 1.45, Math.PI, { clip: 'phone', stay: [12, 18], cust: true });
      v.ix = 0.1; v.iz = 1.55;
    } else if (t === 'repair') {
      this.add(v, V.repairKit(), 0.1, 0.65, 0);
      this.boxCol(v, 0.3, 0.65, 1.6, 0.9, 0.8);
      // thợ ngồi ghế thấp làm cạnh chiếc xe khách để lại
      this.slot(v, -W / 2 + 0.55, 2.0, Math.PI / 2, { clip: 'sit_eat', seat: 0.27, vendor: true, cat: 'lao_dong' });
      this.add(v, V.lowStool(blue), -W / 2 + 0.55, 2.0);
      this.slot(v, 1.1, 2.4, -Math.PI / 2 - 0.4, { clip: 'phone', stay: [20, 25], cust: true });
      v.motoAt = { lx: -W / 2 + 1.25, lz: 2.0, ry: 0 };
      v.ix = 0.2; v.iz = 1.75;
    } else if (t === 'bank') {
      this.add(v, V.glassFront(W - 0.2), 0, 0.02);
      const atmMat = V.signMat({ w: 512, h: 160, bg: '#0c3c6e', fg: '#f2c94c', lines: [{ t: 'ATM 24/7', size: 0.62 }, { t: 'SÔNG HỒNG BANK', size: 0.28, bold: false }] });
      v.signMats = [atmMat];
      this.add(v, V.atm(atmMat), W / 2 - 0.65, 0.42, 0);
      this.boxCol(v, W / 2 - 0.65, 0.42, 0.78, 0.62, 1.8);
      v.atm = this.world(v, W / 2 - 0.65, 1.15);
      // bảo vệ đứng cửa (ngân hàng mở cửa), người xếp hàng rút tiền
      this.slot(v, -W / 2 + 0.7, 0.45, 0.3, { clip: 'idle', vendor: true, cat: 'trung_nien' });
      this.slot(v, W / 2 - 0.65, 1.05, Math.PI, { clip: 'look', stay: [10, 10], cust: true, atm: true });
      this.slot(v, W / 2 - 0.65, 1.95, Math.PI, { clip: 'phone', stay: [14, 10], cust: true, atm: true });
      v.ix = -0.3; v.iz = 1.5;
    }
  }

  menuBoard(v) {
    const items = v.menu.slice(0, 4);
    const c = document.createElement('canvas'); c.width = 256; c.height = 352;
    const g = c.getContext('2d');
    g.fillStyle = '#1e2a22'; g.fillRect(0, 0, 256, 352);
    g.strokeStyle = '#c9a86a'; g.lineWidth = 6; g.strokeRect(6, 6, 244, 340);
    g.fillStyle = '#f5e6c4'; g.font = '800 30px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText(v.type === 'cafe' ? 'ĐỒ UỐNG' : 'THỰC ĐƠN', 128, 48);
    g.font = '600 19px system-ui, sans-serif';
    items.forEach((it, k) => {
      g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText(it.name, 20, 100 + k * 62, 220);
      g.textAlign = 'right'; g.fillStyle = '#f2c94c'; g.fillText(Math.round(it.price / 1000) + 'k', 236, 126 + k * 62);
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 });
  }

  layoutGas(v) {
    const W = v.W, D = 17;
    const brand = V.signMat({ w: 1024, h: 96, bg: '#0f7d7a', fg: '#ffffff', lines: [{ t: 'XĂNG DẦU PHỐ CỔ', size: 0.8 }] });
    const price = V.signMat({ w: 280, h: 400, bg: '#0f7d7a', fg: '#fff', lines: [
      { t: 'XĂNG DẦU', size: 0.09 }, { t: 'PHỐ CỔ', size: 0.07, bold: false }, { t: ' ', size: 0.03 },
      { t: 'RON 95-III', size: 0.07, bold: false }, { t: '23.450', size: 0.12, color: '#ffe066' },
      { t: 'E5 RON 92', size: 0.07, bold: false }, { t: '22.360', size: 0.12, color: '#ffe066' },
      { t: 'DẦU DO', size: 0.07, bold: false }, { t: '20.180', size: 0.12, color: '#ffe066' }] });
    const shop = V.signMat({ w: 1024, h: 64, bg: '#0f7d7a', fg: '#fff', lines: [{ t: 'CỬA HÀNG XĂNG DẦU SỐ 18 · TIỆN LỢI', size: 0.8 }] });
    v.signMats = [brand, price, shop];
    const g = V.gasStation(W, D, { brand, price, shop });
    this.add(v, g, 0, 0);
    const L = g.userData.layout;
    // va chạm: cột mái che, đảo bơm, cửa hàng, trụ bảng giá
    for (const x of [-L.cw / 2 + 0.6, L.cw / 2 - 0.6]) for (const z of [L.cz - L.cd / 2 + 0.8, L.cz + L.cd / 2 - 0.8]) this.boxCol(v, x, z, 0.4, 0.4, 4);
    for (const x of L.pumpX) this.boxCol(v, x, L.cz, 0.9, 3.4, 1.7);
    this.boxCol(v, L.shop.x, L.shop.z, L.shop.w, L.shop.d, 3.2);
    this.boxCol(v, L.pylon.x, L.pylon.z, 0.3, 0.3, 4);
    // nhân viên bơm xăng đứng cạnh trụ, thu ngân trong cửa hàng
    this.slot(v, L.pumpX[0] + 0.75, L.cz + 1.6, -Math.PI / 2, { clip: 'idle', vendor: true, cat: 'lao_dong' });
    this.slot(v, L.shop.x + 1.2, L.shop.z + L.shop.d / 2 + 0.55, 0, { clip: 'talk', vendor: true });
    v.pay = { ...this.world(v, L.shop.x + 1.2, L.shop.z + L.shop.d / 2 + 1.4), yaw: this.yawLocal(v, Math.PI) };
    this.slot(v, L.shop.x - 1.0, L.shop.z + L.shop.d / 2 + 1.1, Math.PI, { clip: 'phone', stay: [12, 10], cust: true });
    v.motoAt = { lx: L.pumpX[1] - 0.8, lz: L.cz, ry: 0 };
    v.ix = L.shop.x + 1.2; v.iz = L.shop.z + L.shop.d / 2 + 1.6;
    v.pumps = L.pumpX.map((x) => this.world(v, x + 0.8, L.cz));
  }

  // đưa vào hệ người đi bộ: điểm hoạt động cố định (không bị gỡ), khách tự ghé, trả tiền ở quầy
  registerSpots() {
    const peds = this.pop?.peds;
    if (!peds) return;
    for (const v of this.list) {
      const S = { type: 'venue', fixed: true, venue: v, x: v.ix, z: v.iz, slots: v.slots, props: [], closed: true, staffed: false,
        busy: v.type === 'pho' || v.type === 'com' ? 0.8 : 0.5, pay: v.pay || null,
        onPaid: (P) => { this.stats.served++; const it = v.menu[Math.floor(Math.random() * Math.max(1, v.menu.length))]; this.stats.revenue += it?.price || 0;
          if (P.body && Math.random() < 0.5) peds.life.bub.show(P, SAYS.paidNpc[Math.floor(Math.random() * SAYS.paidNpc.length)], 2, 'happy'); } };
      for (const sl of v.slots) sl.spot = S;
      // quán ăn / cà phê: giữ một ghế cho người chơi (NPC không ngồi vào)
      const seat = v.slots.filter((sl) => sl.cust && sl.seat).sort((a, b) => Math.hypot(a.x - v.ix, a.z - v.iz) - Math.hypot(b.x - v.ix, b.z - v.iz))[0];
      if (seat) seat.keep = true;
      v.spot = S;
      peds.spots.push(S);
    }
  }

  // xe máy của khách để lại ở tiệm sửa xe / đang đổ xăng
  async placeBikes() {
    const vm = this.pop?.vm;
    if (!vm) return;
    for (const v of this.list) {
      if (!v.motoAt) continue;
      try {
        const car = await vm.make(v.type === 'gas' ? 'moto_vision' : 'moto_wave', Math.random, {});
        const o = car.obj || car.root || car;
        if (!o?.isObject3D) continue;
        o.position.set(v.motoAt.lx, 0, v.motoAt.lz); o.rotation.y = v.motoAt.ry;
        v.root.add(o);
      } catch (e) { /* không có mẫu xe: bỏ qua */ }
    }
  }

  isOpen(v, hour) { return hourIn(hour, v.hours); }

  update(dt, { hour, px, pz, night = 0, reach = 2.6 }) {
    this.hour = hour;
    V.setNight(night);
    for (const v of this.list) {
      const open = this.isOpen(v, hour);
      if (open !== v.open) this.setOpen(v, open);
      // đã đóng cửa: người vào muộn (đang nạp lúc đóng) cũng ăn nốt rồi về
      if (!open && v.spot) for (const sl of v.slots) { const P = sl.ped; if (P && !P.loading && P.mode === 'act' && P.timer > 8) { if (sl.vendor) { P.paid = true; this.pop.peds.leaveSlot(P); } else P.timer = 2 + Math.random() * 6; } }
      const lit = open && night > 0.15 ? 0.9 : open ? 0.12 : 0.0;
      for (const m of [v.signMat, ...(v.signMats || [])]) if (m) m.emissiveIntensity = v.type === 'bank' && m !== v.signMat ? 0.3 + night * 0.8 : lit;
      // có người bán đứng quầy thì mới nhận khách
      const vendor = v.slots.find((s) => s.vendor && !s.atm);
      if (v.spot) v.spot.staffed = open && !!vendor?.ped && !vendor.ped.loading;
    }
    // cửa hàng gần nhất trong tầm tương tác
    let best = null, bd = reach;
    for (const v of this.list) {
      if (reach > 3 && v.type !== 'gas' && v.type !== 'repair') continue;
      for (const [x, z, kind] of [[v.ix, v.iz, 'main'], ...(v.atm ? [[v.atm.x, v.atm.z, 'atm']] : []), ...(v.pumps || []).map((p) => [p.x, p.z, 'pump'])]) {
        const d = Math.hypot(px - x, pz - z);
        if (d < bd) { bd = d; best = { v, kind }; }
      }
    }
    this.near = best;
  }

  setOpen(v, open) {
    v.open = open;
    if (v.shutter) v.shutter.visible = !open;
    const S = v.spot;
    if (!S) return;
    S.closed = !open;
    const peds = this.pop.peds;
    if (!open) for (const sl of v.slots) {
      const P = sl.ped;
      if (!P || P.loading || P.dead || P.mode !== 'act') continue;
      // khách ăn nốt rồi về; người bán dọn hàng đi về
      if (sl.vendor) { P.paid = true; peds.leaveSlot(P); } else P.timer = Math.min(P.timer, 2 + Math.random() * 6);
    }
  }

  // dòng gợi ý trên HUD
  hint(v, kind) {
    if (kind === 'atm') return `<kbd>E</kbd>Cây ATM ${v.name.replace('Ngân Hàng ', '')} — 24/7`;
    if (kind === 'pump') return `<kbd>E</kbd>Trụ bơm xăng — ${v.open ? 'đang bán' : 'đã đóng'}`;
    return `<kbd>E</kbd>${v.name} — ${v.open ? '<span style="color:#8fe38a">đang mở</span>' : '<span style="color:#ff8c7a">đóng cửa</span>'} (${hoursText(v.hours)})`;
  }

  report() {
    return {
      venues: this.list.map((v) => ({ name: v.name, type: v.type, open: v.open, staff: !!v.slots.find((s) => s.vendor)?.ped, customers: v.slots.filter((s) => s.cust && s.ped && s.ped.mode === 'act').length })),
      ...this.stats,
    };
  }
}

export { TYPE_NAME, NEED_BIKE, MENU };
