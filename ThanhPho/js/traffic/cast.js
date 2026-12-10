// Chọn người từ thư viện 200 người cho từng vai: người đi bộ, người lái xe, người ngồi sau, tài xế công nghệ, xe ôm, người bán hàng…
// Ưu tiên người chưa xuất hiện trong cảnh (không để hai bản sao một người đứng cạnh nhau),
// giới hạn số mẫu GLB nạp cùng lúc để nhẹ máy (iPhone), xoay vòng dần qua cả thư viện.
export class Cast {
  constructor(lib, rng, { cap = 48 } = {}) {
    this.lib = lib;
    this.rng = rng;
    this.cap = cap;
    this.active = new Map();     // id → số bản đang dùng
    this.loaded = new Set();     // id đã nạp mẫu
    this.seen = new Set();       // id đã từng xuất hiện (để báo cáo)
    this.people = lib.index.people;
  }

  ok(p, f) {
    if (f.role) return p.role === f.role;
    if (p.role) return false;                       // tài xế chỉ đóng vai tài xế
    if (f.not && p.id === f.not) return false;
    if (f.gender && p.gender !== f.gender) return false;
    if (f.cat && !(Array.isArray(f.cat) ? f.cat : [f.cat]).includes(p.cat)) return false;
    if (f.notCat && f.notCat.includes(p.cat)) return false;
    if (f.notDesc && f.notDesc.test(p.desc || '')) return false;
    if (f.rider && p.acc.includes('non_la')) return false;
    if (f.sit && p.sit !== 'any' && f.sit !== p.sit) return false;
    return true;
  }

  pick(f = {}) {
    const all = this.people.filter((p) => this.ok(p, f));
    if (!all.length) return null;
    const idle = all.filter((p) => !this.active.get(p.id));
    const pool = idle.length ? idle : all;
    // người lái xe: ưu tiên người có sẵn mũ bảo hiểm / nón cối
    if (f.rider) {
      const hel = pool.filter((p) => p.acc.includes('helmet') || p.acc.includes('non_coi'));
      if (hel.length && this.rng() < 0.55) return hel[Math.floor(this.rng() * hel.length)].id;
    }
    const warm = pool.filter((p) => this.loaded.has(p.id));
    if (warm.length && (this.loaded.size >= this.cap || this.rng() < 0.5)) return warm[Math.floor(this.rng() * warm.length)].id;
    return pool[Math.floor(this.rng() * pool.length)].id;
  }

  async body(id) {
    this.active.set(id, (this.active.get(id) || 0) + 1);
    this.loaded.add(id);
    this.seen.add(id);
    const b = await this.lib.spawn(id);
    b.id = id;
    return b;
  }

  release(b) {
    if (!b || b.released) return;
    b.released = true;
    this.active.set(b.id, Math.max(0, (this.active.get(b.id) || 1) - 1));
    b.dispose();
  }

  info(id) { return this.lib.byId.get(id); }
}
