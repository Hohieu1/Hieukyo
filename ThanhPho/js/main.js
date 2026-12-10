// Khởi động: màn tải → chọn Chơi mới / Chơi tiếp → vào game.
import './core/pak.js';
import { Game } from './game.js';
import { hasSave } from './core/save.js';

const $ = (id) => document.getElementById(id);
const bar = document.querySelector('#loading .prog i');
const text = $('loadText');

const game = new Game($('view'));
window.__game = game;              // để kiểm thử tự động / gỡ lỗi

function progress(p, msg) { bar.style.width = Math.round(p * 100) + '%'; if (msg) text.textContent = msg; }

game.init(progress).then(() => {
  document.querySelector('#loading .start').hidden = false;
  text.textContent = 'Hà Nội · dữ liệu bản đồ © Những người đóng góp OpenStreetMap';
  if (hasSave()) $('bCont').hidden = false;
  const go = (fromSave) => { $('loading').hidden = true; game.start(fromSave); };
  $('bNew').onclick = () => go(false);
  $('bCont').onclick = () => go(true);
}).catch((e) => {
  console.error(e);
  text.textContent = 'Lỗi khi tải: ' + (e?.message || e);
});
