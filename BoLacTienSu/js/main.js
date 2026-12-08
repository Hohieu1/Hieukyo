// Khởi động game
import { Game } from './game.js';

const setLoad = (p, t) => {
  document.getElementById('loadbar').style.width = Math.round(p * 100) + '%';
  if (t) document.getElementById('loadtext').textContent = t;
};

window.addEventListener('error', (e) => {
  const el = document.getElementById('loadtext');
  if (el && !document.getElementById('loading').hidden) el.textContent = 'Lỗi: ' + e.message;
});

(async () => {
  setLoad(0.1, 'Đang tạo thế giới…');
  await new Promise((r) => setTimeout(r, 30));
  const game = new Game(document.getElementById('c'), setLoad);
  window.game = game; // để kiểm thử
  await game.init();
  setLoad(1, 'Sẵn sàng');
  document.getElementById('loading').hidden = true;
  game.showStart();
})();
