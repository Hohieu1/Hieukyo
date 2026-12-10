// Worker: tải một ô bản đồ 1 km (JSON đề-xi-mét) và dựng sẵn hình học thành mảng số để luồng chính chỉ việc tạo lưới.
import '../core/pak.js';
import { build, transferList } from './chunkBuild.js';

self.onmessage = async (e) => {
  const { id, url, i, j, excl } = e.data;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const d = await res.json();
    const out = build(d, i, j, excl);
    self.postMessage({ id, ok: true, out }, transferList(out));
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
