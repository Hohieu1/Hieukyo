// Gói tệp cho bản đăng trực tuyến: nền tảng giới hạn số tệp, nên các tệp nhỏ (ô bản đồ, mô hình người, xe, nhà)
// được gộp vào pak/*.txt (mô hình mã base64). Lớp này thay fetch: đường dẫn nằm trong pak/index.json thì cắt từ gói, còn lại tải như thường.
// Chạy cục bộ (không có pak/index.json) thì không làm gì.
const ROOT = new URL('../../', import.meta.url).href;
const realFetch = self.fetch.bind(self);
let idx = null;
const ready = realFetch(ROOT + 'pak/index.json')
  .then((r) => (r.ok ? r.json() : null)).catch(() => null)
  .then((j) => { idx = j && j.files ? j : null; });
const packs = new Map();

function unb64(t) {
  const s = atob(t), n = s.length, u = new Uint8Array(n);
  for (let i = 0; i < n; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}

function pack(name) {
  let p = packs.get(name);
  if (!p) {
    p = realFetch(ROOT + 'pak/' + name).then((r) => { if (!r.ok) throw new Error('pak ' + name + ' HTTP ' + r.status); return name.endsWith('.b64.txt') ? r.text().then(unb64) : r.arrayBuffer(); });
    p.catch(() => packs.delete(name));
    packs.set(name, p);
  }
  return p;
}

self.fetch = async (input, init) => {
  await ready;
  if (idx) {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const abs = new URL(u, self.location.href).href;
    if (abs.startsWith(ROOT)) {
      const key = decodeURIComponent(abs.slice(ROOT.length).split(/[?#]/)[0]);
      const e = idx.files[key];
      if (e) {
        const buf = await pack(e[0]);
        return new Response(buf.slice(e[1], e[1] + e[2]), { status: 200, headers: { 'Content-Type': e[3] || 'application/octet-stream', 'Content-Length': String(e[2]) } });
      }
    }
  }
  return realFetch(input, init);
};
