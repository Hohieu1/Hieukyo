// Thế giới va chạm tĩnh: các hộp AABB trong lưới băm không gian.
// Dùng cho: nhân vật (đẩy ra khỏi tường, tìm mặt đất, leo mép), camera (bắn tia tránh tường), tương tác.

const CELL = 16;

export class Collision {
  constructor() {
    this.boxes = [];
    this.grid = new Map();
    this.stamp = 0;
  }

  key(i, j) { return i * 73856093 ^ j * 19349663; }

  // b: {minX,minY,minZ,maxX,maxY,maxZ, tag?, data?}
  add(b) {
    b.id = this.boxes.length; b.seen = 0;
    this.boxes.push(b);
    const i0 = Math.floor(b.minX / CELL), i1 = Math.floor(b.maxX / CELL);
    const j0 = Math.floor(b.minZ / CELL), j1 = Math.floor(b.maxZ / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j);
      let c = this.grid.get(k);
      if (!c) { c = []; this.grid.set(k, c); }
      c.push(b);
    }
    return b;
  }

  box(minX, minY, minZ, maxX, maxY, maxZ, tag, data) {
    return this.add({ minX, minY, minZ, maxX, maxY, maxZ, tag, data });
  }

  // gọi fn(b) với mọi hộp có thể chạm vùng [x0,x1]×[z0,z1] (mỗi hộp một lần)
  query(x0, z0, x1, z1, fn) {
    const s = ++this.stamp;
    const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = this.grid.get(this.key(i, j));
      if (!c) continue;
      for (const b of c) {
        if (b.seen === s) continue;
        b.seen = s;
        if (b.maxX < x0 || b.minX > x1 || b.maxZ < z0 || b.minZ > z1) continue;
        fn(b);
      }
    }
  }

  // độ cao mặt đất dưới hình tròn (x,z,r): đỉnh hộp cao nhất không vượt quá maxY; nền mặc định baseY
  groundAt(x, z, r, maxY, baseY = 0) {
    let g = baseY, hit = null;
    this.query(x - r, z - r, x + r, z + r, (b) => {
      if (b.maxY > maxY || b.maxY <= g) return;
      if (b.noStand) return;
      const cx = Math.max(b.minX, Math.min(x, b.maxX)), cz = Math.max(b.minZ, Math.min(z, b.maxZ));
      if ((cx - x) ** 2 + (cz - z) ** 2 <= r * r * 0.49) { g = b.maxY; hit = b; }   // tâm chân phải nằm khá sâu trên mặt hộp
    });
    return { y: g, box: hit };
  }

  // đẩy hình tròn ra khỏi các hộp chắn đoạn cao [y0,y1]; trả về vị trí mới và pháp tuyến va chạm cuối
  pushOut(x, z, r, y0, y1) {
    let nx = 0, nz = 0, hit = null;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      this.query(x - r, z - r, x + r, z + r, (b) => {
        if (b.maxY <= y0 || b.minY >= y1 || b.ghost) return;
        const cx = Math.max(b.minX, Math.min(x, b.maxX)), cz = Math.max(b.minZ, Math.min(z, b.maxZ));
        let dx = x - cx, dz = z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) return;
        if (d2 < 1e-10) {
          // tâm nằm trong hộp: đẩy ra cạnh gần nhất
          const l = x - b.minX, rr = b.maxX - x, t = z - b.minZ, bt = b.maxZ - z;
          const m = Math.min(l, rr, t, bt);
          if (m === l) { x = b.minX - r; dx = -1; dz = 0; }
          else if (m === rr) { x = b.maxX + r; dx = 1; dz = 0; }
          else if (m === t) { z = b.minZ - r; dx = 0; dz = -1; }
          else { z = b.maxZ + r; dx = 0; dz = 1; }
        } else {
          const d = Math.sqrt(d2), k = (r - d) / d;
          x += dx * k; z += dz * k; dx /= d; dz /= d;
        }
        nx = dx; nz = dz; hit = b; moved = true;
      });
      if (!moved) break;
    }
    return { x, z, nx, nz, hit };
  }

  // bắn tia từ (ox,oy,oz) theo (dx,dy,dz) dài tối đa len; trả về khoảng cách chạm đầu tiên (hoặc len)
  raycast(ox, oy, oz, dx, dy, dz, len, filter) {
    let best = len;
    const x1 = ox + dx * len, z1 = oz + dz * len;
    this.query(Math.min(ox, x1), Math.min(oz, z1), Math.max(ox, x1), Math.max(oz, z1), (b) => {
      if (filter && !filter(b)) return;
      let t0 = 0, t1 = best;
      for (const [o, d, mn, mx] of [[ox, dx, b.minX, b.maxX], [oy, dy, b.minY, b.maxY], [oz, dz, b.minZ, b.maxZ]]) {
        if (Math.abs(d) < 1e-9) { if (o < mn || o > mx) return; continue; }
        let a = (mn - o) / d, c = (mx - o) / d;
        if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, c);
        if (t0 > t1) return;
      }
      if (t0 < best) best = t0;
    });
    return best;
  }
}
