// Lưu / tải tiến trình vào localStorage. Có phiên bản để sau này đổi cấu trúc mà không làm hỏng bản lưu cũ.
const KEY = 'phohanoi.save.v1';
const SETTINGS_KEY = 'phohanoi.settings';
export const SAVE_VERSION = 1;

export function hasSave() {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}

export function writeSave(data) {
  const doc = { version: SAVE_VERSION, savedAt: Date.now(), ...data };
  try { localStorage.setItem(KEY, JSON.stringify(doc)); return true; } catch { return false; }
}

export function readSave() {
  let doc;
  try { doc = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
  if (!doc || typeof doc !== 'object') return null;
  if (doc.version !== SAVE_VERSION) return null;          // phiên bản lạ: bỏ qua an toàn
  const p = doc.player;
  if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) return null;
  return doc;
}

export function deleteSave() { try { localStorage.removeItem(KEY); } catch { /* bỏ qua */ } }

export function readSettings() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch { return {}; }
}
export function writeSettings(s) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* bỏ qua */ } }
