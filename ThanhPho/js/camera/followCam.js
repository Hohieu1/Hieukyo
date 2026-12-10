// Camera kiểu GTA: bám sau vai nhân vật, xoay bằng chuột / cần phải / vuốt màn hình, tự quay về sau lưng khi chạy,
// không xuyên tường (bắn tia từ đầu nhân vật ra), phóng to / thu nhỏ, chuyển góc nhìn thứ nhất (phím V).
import * as THREE from 'three';

export class FollowCam {
  constructor(camera, collision) {
    this.camera = camera;
    this.col = collision;
    this.yaw = Math.PI;           // camera ở phía (sin,cos)·d so với nhân vật
    this.pitch = -0.18;           // âm = nhìn xuống
    this.dist = 4.2; this.goalDist = 4.2;
    this.minDist = 1.8; this.maxDist = 11;
    this.fp = false;
    this.curDist = 4.2;
    this.idleLook = 0;
    this.pos = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.smooth = new THREE.Vector3();
    this.first = true;
  }

  zoom(dir) { this.goalDist = THREE.MathUtils.clamp(this.goalDist * (dir > 0 ? 0.82 : 1.22), this.minDist, this.maxDist); }
  toggleView() { this.fp = !this.fp; }

  update(dt, look, ctrl, hero) {
    // look: radian xoay tích luỹ từ input
    if (look.x || look.y) this.idleLook = 0; else this.idleLook += dt;
    this.yaw += look.x;
    this.pitch = THREE.MathUtils.clamp(this.pitch + look.y, this.fp ? -1.3 : -1.05, this.fp ? 1.2 : 0.45);
    // đang chạy và không xoay camera >1,2 s: camera từ từ quay về sau lưng
    // đang lái xe: camera bám sau xe nhanh hơn (sau 0,5 s không xoay tay), như game lái xe
    const driving = ctrl.state === 'drive';
    if (!this.fp && this.idleLook > (driving ? 0.5 : 1.2) && ctrl.speed > (driving ? 0.8 : 1.5)) {
      const behind = ctrl.yaw + Math.PI;
      let d = behind - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      const rate = driving ? 3.2 * Math.min(1, ctrl.speed / 3) : 1.6 * Math.min(1, ctrl.speed / 4);
      this.yaw += d * Math.min(1, dt * rate);
    }
    this.dist += (this.goalDist - this.dist) * Math.min(1, dt * 8);
    const p = ctrl.pos;
    // điểm nhìn: ngang vai, mượt theo trục dọc để nhảy không giật
    const ty = p.y + (this.fp ? 1.62 : 1.5);
    if (this.first) { this.smooth.set(p.x, ty, p.z); this.first = false; }
    this.smooth.x = p.x; this.smooth.z = p.z;
    this.smooth.y += (ty - this.smooth.y) * Math.min(1, dt * (ctrl.grounded ? 14 : 6));
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);

    if (this.fp) {
      hero.model.visible = false;
      // mắt đặt hơi trước mặt
      this.pos.set(p.x + Math.sin(ctrl.yaw) * 0.12, this.smooth.y, p.z + Math.cos(ctrl.yaw) * 0.12);
      this.camera.position.copy(this.pos);
      this.target.set(this.pos.x - Math.sin(this.yaw) * cp, this.pos.y + sp, this.pos.z - Math.cos(this.yaw) * cp);
      this.camera.lookAt(this.target);
      // nhân vật xoay theo hướng nhìn khi đứng yên trong góc nhìn 1
      return;
    }
    hero.model.visible = true;
    // lệch vai phải một chút
    const sx = Math.cos(this.yaw) * 0.45, sz = -Math.sin(this.yaw) * 0.45;
    const t = this.target.set(this.smooth.x + sx * 0.6, this.smooth.y, this.smooth.z + sz * 0.6);
    const dx = Math.sin(this.yaw) * cp, dy = -sp, dz = Math.cos(this.yaw) * cp;
    // tránh tường: tia từ điểm nhìn tới vị trí camera mong muốn
    let d = this.dist;
    const hit = this.col.raycast(t.x, t.y, t.z, dx, dy, dz, d + 0.3, (o) => o.data !== 'water' && o.data !== 'tree');
    d = Math.min(d, Math.max(0.6, hit - 0.3));
    // kéo vào nhanh, lùi ra chậm
    this.curDist = d < this.curDist ? d : this.curDist + (d - this.curDist) * Math.min(1, dt * 3);
    let cy = t.y + dy * this.curDist;
    // không chui xuống đất
    cy = Math.max(cy, p.y + 0.35);
    this.pos.set(t.x + dx * this.curDist, cy, t.z + dz * this.curDist);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(t.x, t.y - 0.1 + Math.max(0, this.pitch) * 0.6, t.z);
    // đứng quá gần thì làm mờ bớt nhân vật bằng cách ẩn (tránh nhìn xuyên đầu)
    hero.model.visible = this.curDist > 0.75;
  }

  // góc nhìn thứ nhất: hướng nhân vật quay theo camera
  get facingYaw() { return this.yaw + Math.PI; }
}
