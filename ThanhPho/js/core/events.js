// Kênh sự kiện đơn giản để các hệ thống báo cho nhau mà không phụ thuộc trực tiếp.
export class EventBus {
  constructor() { this.map = new Map(); }
  on(name, fn) {
    if (!this.map.has(name)) this.map.set(name, new Set());
    this.map.get(name).add(fn);
    return () => this.off(name, fn);
  }
  off(name, fn) { this.map.get(name)?.delete(fn); }
  emit(name, data) {
    const set = this.map.get(name);
    if (set) for (const fn of [...set]) fn(data);
  }
}
