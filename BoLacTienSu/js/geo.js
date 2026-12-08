// Ghép nhiều khối hình đơn giản thành một BufferGeometry có màu đỉnh (giảm số lần vẽ để chạy mượt trên điện thoại).
import * as THREE from 'three';

const _c = new THREE.Color();
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();

function part(geo, color, pos = [0, 0, 0], jit = 0, rot = [0, 0, 0], scale = [1, 1, 1]) {
  const m = new THREE.Matrix4();
  _e.set(rot[0], rot[1], rot[2]);
  _q.setFromEuler(_e);
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  m.compose(new THREE.Vector3(...pos), _q, new THREE.Vector3(...s));
  return { geo, color, matrix: m, jit };
}

export const P = {
  box: (w, h, d, color, pos, jit, rot, scale) => part(new THREE.BoxGeometry(w, h, d), color, pos, jit, rot, scale),
  cyl: (rt, rb, h, seg, color, pos, jit, rot, scale) => part(new THREE.CylinderGeometry(rt, rb, h, seg), color, pos, jit, rot, scale),
  cone: (r, h, seg, color, pos, jit, rot, scale) => part(new THREE.ConeGeometry(r, h, seg), color, pos, jit, rot, scale),
  ico: (r, detail, color, pos, jit, scale, rot) => part(new THREE.IcosahedronGeometry(r, detail), color, pos, jit, rot, scale),
  sphere: (r, seg, color, pos, jit, scale, rot) => part(new THREE.SphereGeometry(r, seg, Math.max(3, Math.round(seg * 0.75))), color, pos, jit, rot, scale),
  capsule: (r, len, color, pos, jit, scale, rot) => part(new THREE.CapsuleGeometry(r, len, 3, 8), color, pos, jit, rot, scale),
  torus: (r, t, color, pos, jit, rot, scale) => part(new THREE.TorusGeometry(r, t, 5, 12), color, pos, jit, rot, scale),
  blade: (w, h, color, pos, rotY, tilt) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, 0, w / 2, 0, 0, 0, h, 0], 3));
    g.computeVertexNormals();
    return part(g, color, pos, 0.12, [tilt, rotY, 0]);
  },
  geo: (geometry, color, pos, jit, rot, scale) => part(geometry, color, pos, jit, rot, scale),
};

// Tạo geometry gộp với thuộc tính màu (vertex color). darkBottom: tô tối dần phía dưới (giả bóng đổ ambient occlusion).
export function mergeParts(parts, opts = {}) {
  let total = 0;
  const prepared = parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    total += g.attributes.position.count;
    return { g, p };
  });
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  let o = 0;
  for (const { g, p } of prepared) {
    nm.getNormalMatrix(p.matrix);
    const pa = g.attributes.position, na = g.attributes.normal;
    _c.set(p.color);
    const base = _c.clone();
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(p.matrix);
      n.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z;
      nor[o * 3] = n.x; nor[o * 3 + 1] = n.y; nor[o * 3 + 2] = n.z;
      // biến thiên màu theo vị trí (ổn định, không nhấp nháy)
      const h = Math.sin(v.x * 12.9898 + v.y * 78.233 + v.z * 37.719) * 43758.5453;
      const r = (h - Math.floor(h)) - 0.5;
      const k = 1 + r * p.jit * 2;
      const ao = opts.ao ? 0.75 + 0.25 * Math.min(1, Math.max(0, v.y / opts.ao)) : 1;
      col[o * 3] = base.r * k * ao; col[o * 3 + 1] = base.g * k * ao; col[o * 3 + 2] = base.b * k * ao;
      o++;
    }
    if (g !== p.geo) g.dispose();
    p.geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}
