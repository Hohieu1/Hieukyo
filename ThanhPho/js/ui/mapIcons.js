// Ký hiệu địa điểm trên bản đồ: vẽ bằng nét (không cần phông emoji), mỗi loại một màu.
export const ICON = {
  pho:     { col: '#d9452b', label: 'Quán phở' },
  com:     { col: '#3d8b3d', label: 'Quán cơm' },
  cafe:    { col: '#7a4a26', label: 'Cà phê' },
  mart:    { col: '#e08a1e', label: 'Tạp hoá' },
  fashion: { col: '#b0306a', label: 'Thời trang' },
  bank:    { col: '#1d5fa8', label: 'Ngân hàng / ATM' },
  repair:  { col: '#5b6470', label: 'Sửa xe' },
  gas:     { col: '#d8b11c', label: 'Cây xăng' },
  car:     { col: '#e74c3c', label: 'Xe của bạn' },
  way:     { col: '#a64dff', label: 'Điểm đến' },
};

// vẽ một ký hiệu tâm (x, y), bán kính r (px). dim = đang đóng cửa
export function drawIcon(c, type, x, y, r, dim = false) {
  const I = ICON[type] || ICON.mart;
  c.save();
  c.translate(x, y);
  c.globalAlpha = dim ? 0.55 : 1;
  c.fillStyle = I.col; c.strokeStyle = '#fff'; c.lineWidth = Math.max(1.5, r * 0.16);
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill(); c.stroke();
  const k = r / 10;
  c.scale(k, k);
  c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineWidth = 1.6; c.lineCap = 'round'; c.lineJoin = 'round';
  const P = (f) => { c.beginPath(); f(); };
  switch (type) {
    case 'pho': case 'com':
      // bát + đũa (phở) / bát + hơi (cơm)
      P(() => { c.moveTo(-6, -1); c.lineTo(6, -1); c.arc(0, -1, 6, 0, Math.PI); c.closePath(); }); c.fill();
      if (type === 'pho') { P(() => { c.moveTo(1, -2); c.lineTo(6, -7.5); c.moveTo(3, -2); c.lineTo(7.5, -6); }); c.stroke(); }
      else { P(() => { c.moveTo(-2.5, -3); c.quadraticCurveTo(-4, -5, -2.5, -7); c.moveTo(1.5, -3); c.quadraticCurveTo(0, -5, 1.5, -7); }); c.stroke(); }
      break;
    case 'cafe':
      P(() => { c.moveTo(-5, -3); c.lineTo(3, -3); c.lineTo(2, 4); c.lineTo(-4, 4); c.closePath(); }); c.fill();
      P(() => { c.arc(4, 0, 2.2, -Math.PI / 2, Math.PI / 2); }); c.stroke();
      P(() => { c.moveTo(-6, 6); c.lineTo(5, 6); }); c.stroke();
      break;
    case 'mart':
      P(() => { c.moveTo(-7, -5); c.lineTo(-5, -5); c.lineTo(-3, 3); c.lineTo(5, 3); c.lineTo(6.5, -2.5); c.lineTo(-4, -2.5); }); c.stroke();
      P(() => { c.arc(-2, 5.8, 1.3, 0, 7); c.arc(4, 5.8, 1.3, 0, 7); }); c.fill();
      break;
    case 'fashion':
      P(() => { c.moveTo(-2.5, -6); c.lineTo(-7, -3.5); c.lineTo(-5.5, 0); c.lineTo(-4, -1); c.lineTo(-4, 6); c.lineTo(4, 6); c.lineTo(4, -1); c.lineTo(5.5, 0); c.lineTo(7, -3.5); c.lineTo(2.5, -6); c.quadraticCurveTo(0, -3.5, -2.5, -6); }); c.fill();
      break;
    case 'bank':
      P(() => { c.moveTo(-7, -3); c.lineTo(0, -7.5); c.lineTo(7, -3); c.closePath(); }); c.fill();
      c.fillRect(-6, 4, 12, 2);
      for (const xx of [-4.5, -1, 2.5]) c.fillRect(xx, -2, 2, 6);
      break;
    case 'repair':
      // cờ lê
      c.rotate(-Math.PI / 4);
      c.fillRect(-1.3, -2, 2.6, 9);
      P(() => { c.arc(0, -4, 3.6, 0, Math.PI * 2); }); c.fill();
      c.fillStyle = ICON.repair.col; c.fillRect(-1.2, -8.5, 2.4, 4.6);
      break;
    case 'gas':
      c.fillRect(-5, -6, 7, 12);
      c.fillStyle = I.col; c.fillRect(-3.5, -4.5, 4, 3); c.fillStyle = '#fff';
      P(() => { c.moveTo(2, -3); c.lineTo(5, -1); c.lineTo(5, 4); c.lineTo(6.5, 4); c.lineTo(6.5, -2); }); c.stroke();
      break;
    case 'car':
      // xe máy nhìn ngang
      P(() => { c.arc(-4.5, 3, 2.6, 0, 7); }); c.stroke();
      P(() => { c.arc(4.5, 3, 2.6, 0, 7); }); c.stroke();
      P(() => { c.moveTo(-4.5, 3); c.lineTo(-1, -1); c.lineTo(3, -1); c.lineTo(4.5, 3); c.moveTo(3, -1); c.lineTo(2, -5); c.lineTo(4.5, -5.5); }); c.stroke();
      break;
    case 'way':
      P(() => { c.moveTo(-3, 7); c.lineTo(-3, -7); c.lineTo(6, -4); c.lineTo(-3, -1); }); c.fill();
      break;
  }
  c.restore();
}
