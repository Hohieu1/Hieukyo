// Camera góc nhìn 3/4: kéo 1 ngón để di chuyển, chụm 2 ngón để phóng to/thu nhỏ, xoay 2 ngón để xoay góc nhìn.
// Chuột: kéo trái = di chuyển, kéo phải = xoay, cuộn = phóng to. Bàn phím: WASD / mũi tên, Q/E xoay.
import * as THREE from 'three';
import { clamp, lerp } from './noise.js';

export class CameraRig {
  constructor(camera, dom, world) {
    this.camera = camera;
    this.dom = dom;
    this.world = world;
    this.target = new THREE.Vector3(0, 1.5, 6);
    this.goal = this.target.clone();
    this.yaw = 0.6; this.goalYaw = 0.6;
    this.dist = 42; this.goalDist = 42;
    this.minDist = 4; this.maxDist = 130;      // cho phép lại gần để thấy rõ mặt, quần áo nhân vật
    this.vel = new THREE.Vector2();
    this.pointers = new Map();
    this.keys = new Set();
    this.follow = null;
    this.onTap = null;
    this.enabled = true;
    this.bound = 560;
    this._plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._ray = new THREE.Raycaster();
    this.bind();
  }

  bind() {
    const d = this.dom;
    d.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', (e) => this.up(e, true));
    d.addEventListener('wheel', (e) => { e.preventDefault(); if (this.fp) { this.fp.wheel?.(e.deltaY); return; } this.goalDist = clamp(this.goalDist * Math.pow(1.0015, e.deltaY), this.minDist, this.maxDist); }, { passive: false });
    d.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => { if (e.target.tagName !== 'INPUT') this.keys.add(e.key.toLowerCase()); });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  groundPoint(cx, cy, y = this.target.y) {
    const r = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this._ray.setFromCamera(ndc, this.camera);
    this._plane.constant = -y;
    const p = new THREE.Vector3();
    return this._ray.ray.intersectPlane(this._plane, p) ? p : null;
  }
  raycaster(cx, cy) {
    const r = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this._ray.setFromCamera(ndc, this.camera);
    return this._ray;
  }

  down(e) {
    if (!this.enabled) return;
    this.dom.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), btn: e.button });
    this.vel.set(0, 0);
    if (this.pointers.size === 1) { this.moved = false; this.panStart = this.groundPoint(e.clientX, e.clientY); this.goalAtStart = this.goal.clone(); }
    if (this.pointers.size === 2) { this.moved = true; this.twoStart = this.twoState(); }
  }
  twoState() {
    const [a, b] = [...this.pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, dist: this.goalDist, yaw: this.goalYaw, goal: this.goal.clone(), fz: this.fp?.zoom ?? 1 };
  }
  move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const px = p.x, py = p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > 8) this.moved = true;
    if (!this.moved) return;
    if (this.fp) {
      if (this.pointers.size === 1) this.fp.drag(p.x - px, p.y - py);
      else if (this.pointers.size === 2 && this.twoStart && this.fp.setZoom) { const s = this.twoState(); this.fp.setZoom(this.twoStart.fz * (this.twoStart.d / Math.max(20, s.d))); }   // chụm / mở 2 ngón: thu phóng
      return;
    }
    if (this.pointers.size === 1) {
      if (p.btn === 2) { this.goalYaw -= (p.x - px) * 0.006; return; }
      this.follow = null;
      // kéo bản đồ: điểm đất dưới ngón tay luôn đi theo ngón tay
      const now = this.groundPointFrom(p.x, p.y);
      if (now && this.panStart) {
        const dx = this.panStart.x - now.x, dz = this.panStart.z - now.z;
        this.goal.x = clamp(this.goal.x + dx, -this.bound, this.bound);
        this.goal.z = clamp(this.goal.z + dz, -this.bound, this.bound);
        this.vel.set(dx, dz).multiplyScalar(30);
        this.target.x = this.goal.x; this.target.z = this.goal.z; // bám ngón tay tức thì
        this.updateCamera();
      }
    } else if (this.pointers.size === 2 && this.twoStart) {
      const s = this.twoState(), s0 = this.twoStart;
      this.goalDist = clamp(s0.dist * (s0.d / Math.max(20, s.d)), this.minDist, this.maxDist);
      let da = s.ang - s0.ang; if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
      this.goalYaw = s0.yaw - da;
    }
  }
  groundPointFrom(x, y) { return this.groundPoint(x, y); }
  up(e, cancel) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 1) {
      const q = [...this.pointers.values()][0];
      this.panStart = this.groundPoint(q.x, q.y); q.sx = q.x; q.sy = q.y;
      this.twoStart = null;
      return;
    }
    if (this.pointers.size === 0) {
      this.twoStart = null;
      if (!this.moved && !cancel && performance.now() - p.t < 600 && p.btn !== 2 && this.onTap) this.onTap(e.clientX, e.clientY);
      if (!this.moved) this.vel.set(0, 0);
    }
  }

  rotate(dir) { this.goalYaw += dir * Math.PI / 4; }
  zoom(f) { this.goalDist = clamp(this.goalDist * f, this.minDist, this.maxDist); }
  focus(x, z, dist) { this.goal.set(x, this.goal.y, z); this.vel.set(0, 0); if (dist) this.goalDist = dist; }

  update(dt) {
    if (this.fp) return this.fp.updateCamera(this, dt);
    this._fpInit = false;
    // bàn phím
    const k = this.keys, sp = this.dist * 0.9 * dt;
    let mx = 0, mz = 0;
    if (k.has('w') || k.has('arrowup')) mz -= 1;
    if (k.has('s') || k.has('arrowdown')) mz += 1;
    if (k.has('a') || k.has('arrowleft')) mx -= 1;
    if (k.has('d') || k.has('arrowright')) mx += 1;
    if (k.has('q')) this.goalYaw += dt * 1.5;
    if (k.has('e')) this.goalYaw -= dt * 1.5;
    if (mx || mz) {
      this.follow = null;
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      this.goal.x += (mx * c + mz * s) * sp; this.goal.z += (-mx * s + mz * c) * sp;
    }
    // quán tính sau khi thả tay
    if (this.pointers.size === 0 && this.vel.lengthSq() > 0.01) {
      this.goal.x += this.vel.x * dt; this.goal.z += this.vel.y * dt;
      this.vel.multiplyScalar(Math.pow(0.02, dt));
    }
    if (this.follow) { this.goal.x = this.follow.x; this.goal.z = this.follow.z; }
    this.goal.x = clamp(this.goal.x, -this.bound, this.bound);
    this.goal.z = clamp(this.goal.z, -this.bound, this.bound);
    const f = 1 - Math.pow(0.0008, dt);
    if (this.pointers.size !== 1 || this.pointers.values().next().value?.btn === 2) {
      this.target.x = lerp(this.target.x, this.goal.x, f);
      this.target.z = lerp(this.target.z, this.goal.z, f);
    }
    const gy = Math.max(0, this.world.h(this.target.x, this.target.z));
    this.target.y = lerp(this.target.y, gy, 1 - Math.pow(0.05, dt));
    this.yaw = lerp(this.yaw, this.goalYaw, f);
    this.dist = lerp(this.dist, this.goalDist, f);
    this.updateCamera();
  }
  updateCamera() {
    // nhìn gần thì thấp hơn, nhìn xa thì gần như từ trên xuống (góc 3/4)
    const pitch = lerp(0.62, 1.05, clamp((this.dist - this.minDist) / (this.maxDist - this.minDist), 0, 1));
    const h = Math.sin(pitch) * this.dist, r = Math.cos(pitch) * this.dist;
    const c = this.camera;
    c.position.set(this.target.x + Math.sin(this.yaw) * r, this.target.y + h, this.target.z + Math.cos(this.yaw) * r);
    const gy = this.world.h(c.position.x, c.position.z) + 2;
    if (c.position.y < gy) c.position.y = gy;
    c.lookAt(this.target.x, this.target.y + 1, this.target.z);
  }
}
