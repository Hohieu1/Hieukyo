// Đèn tín hiệu giao thông: chu kỳ 2 pha (xanh 13 s, vàng 3 s, đỏ toàn phần 1 s), lệch pha ngẫu nhiên giữa các nút giao.
// Hình: cột + hộp đèn 3 bóng đặt ở mép phải mỗi hướng vào nút giao, bóng đang sáng phát sáng (bloom).
import * as THREE from 'three';
import { pointAt } from './roadnet.js';

export const CYCLE = 34;
const G = 13, Y = 3, AR = 1;

// trạng thái cho xe đi theo pha `phase` của đèn `L` lúc t: 'g' | 'y' | 'r'
export function lightState(L, phase, t) {
  let u = (t + L.off) % CYCLE;
  if (phase === 1) u = (u + CYCLE - (G + Y + AR)) % CYCLE;
  return u < G ? 'g' : u < G + Y ? 'y' : 'r';
}
// thời gian còn lại của trạng thái hiện tại
export function lightLeft(L, phase, t) {
  let u = (t + L.off) % CYCLE;
  if (phase === 1) u = (u + CYCLE - (G + Y + AR)) % CYCLE;
  return u < G ? G - u : u < G + Y ? G + Y - u : CYCLE - u;
}

const MAX = 72;
const COL = { r: new THREE.Color(5, 0.25, 0.15), y: new THREE.Color(4.2, 2.6, 0.2), g: new THREE.Color(0.2, 4, 1.4), off: new THREE.Color(0.06, 0.06, 0.06) };

export class SignalHeads {
  constructor(scene, net) {
    this.net = net;
    const metal = new THREE.MeshStandardMaterial({ color: 0x3b3f44, roughness: 0.5, metalness: 0.6 });
    const house = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 });
    const pole = new THREE.CylinderGeometry(0.07, 0.09, 3.6, 8).translate(0, 1.8, 0);
    const box = new THREE.BoxGeometry(0.34, 1.0, 0.24).translate(0, 3.1, 0);
    // tấm che nắng trên mỗi bóng
    const lamp = new THREE.CircleGeometry(0.11, 14);
    this.poles = new THREE.InstancedMesh(pole, metal, MAX);
    this.boxes = new THREE.InstancedMesh(box, house, MAX);
    this.lamps = new THREE.InstancedMesh(lamp, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), MAX * 3);
    for (const m of [this.poles, this.boxes, this.lamps]) { m.count = 0; m.frustumCulled = false; scene.add(m); }
    this.poles.castShadow = this.boxes.castShadow = true;
    this.lamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 9), 3);
    this.heads = [];
    this.at = { x: 1e9, z: 1e9, v: -1 };
  }

  // chọn các hướng vào nút có đèn trong bán kính R quanh người chơi
  rebuild(px, pz, R = 230) {
    const net = this.net, heads = [], p = {};
    for (const e of net.edges.values()) {
      for (const end of [0, 1]) {
        const L = end ? e.lb : e.la;
        if (!L) continue;
        const light = net.lights.get(L[0]);
        if (!light || Math.hypot(light.x - px, light.z - pz) > R) continue;
        // xe đi vào nút ở đầu `end`: end=1 → đi a→b; end=0 → đi b→a (chỉ khi đường hai chiều)
        if (end === 0 && e.one) continue;
        const node = end ? e.b : e.a;
        const back = net.stopBack(node, e.id);
        const s = end ? e.len - back : back;
        if (s < 1 || s > e.len - 1) continue;
        pointAt(e, s, p);
        let dx = end ? p.dx : -p.dx, dz = end ? p.dz : -p.dz;
        const rx = -dz, rz = dx;               // bên phải hướng đi
        const off = e.w / 2 + 0.7;
        heads.push({ x: p.x + rx * off, z: p.z + rz * off, yaw: Math.atan2(-dx, -dz), light, phase: L[1], d: Math.hypot(p.x - px, p.z - pz) });
      }
    }
    heads.sort((a, b) => a.d - b.d);
    this.heads = heads.slice(0, MAX);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    this.heads.forEach((h, i) => {
      q.setFromAxisAngle(up, h.yaw);
      m.compose(new THREE.Vector3(h.x, 0.15, h.z), q, one);
      this.poles.setMatrixAt(i, m); this.boxes.setMatrixAt(i, m);
      for (let k = 0; k < 3; k++) {
        const lp = new THREE.Vector3(0, 3.42 - k * 0.32, 0.125).applyQuaternion(q).add(new THREE.Vector3(h.x, 0.15, h.z));
        m.compose(lp, q, one);
        this.lamps.setMatrixAt(i * 3 + k, m);
      }
    });
    this.poles.count = this.boxes.count = this.heads.length;
    this.lamps.count = this.heads.length * 3;
    for (const im of [this.poles, this.boxes, this.lamps]) im.instanceMatrix.needsUpdate = true;
  }

  update(t, px, pz, version) {
    if (Math.hypot(px - this.at.x, pz - this.at.z) > 60 || version !== this.at.v) {
      this.rebuild(px, pz);
      this.at = { x: px, z: pz, v: version };
    }
    const c = this.lamps.instanceColor;
    this.heads.forEach((h, i) => {
      const s = lightState(h.light, h.phase, t);
      c.setXYZ(i * 3, ...(s === 'r' ? COL.r : COL.off).toArray());
      c.setXYZ(i * 3 + 1, ...(s === 'y' ? COL.y : COL.off).toArray());
      c.setXYZ(i * 3 + 2, ...(s === 'g' ? COL.g : COL.off).toArray());
    });
    c.needsUpdate = true;
  }
}
