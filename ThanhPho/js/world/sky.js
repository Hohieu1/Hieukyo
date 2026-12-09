// Ngày / đêm: mặt trời quay theo giờ trong game, ánh sáng + sương + màu trời đổi theo, sao ban đêm.
// Giờ trong game: TIME.dayMinutes phút thật = 24 giờ.
import * as THREE from 'three';
import { TIME } from '../config.js';

const C = (h) => new THREE.Color(h);
// bảng màu theo độ cao mặt trời (sin): đêm → bình minh → ngày
const KEYS = [
  { s: -0.35, top: C(0x070d20), hor: C(0x1a2436), sun: C(0x000000), amb: 0.5, sunI: 0 },
  { s: -0.05, top: C(0x1d2748), hor: C(0x6d5a6a), sun: C(0xff7a40), amb: 0.5, sunI: 0 },
  { s: 0.08, top: C(0x4a6ea0), hor: C(0xf0a070), sun: C(0xffb27a), amb: 0.55, sunI: 1.3 },
  { s: 0.35, top: C(0x4f86c6), hor: C(0xc8dbe8), sun: C(0xfff1dc), amb: 0.8, sunI: 2.6 },
  { s: 1.0, top: C(0x3e7cc9), hor: C(0xd2e2ee), sun: C(0xffffff), amb: 0.9, sunI: 3.0 },
];

export class Sky {
  constructor(scene, renderer, quality) {
    this.scene = scene;
    this.hour = TIME.startHour;
    this.q = quality;
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    const S = this.sun.shadow;
    S.mapSize.set(quality.shadow, quality.shadow);
    const r = quality.shadowRange;
    Object.assign(S.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 400 });
    S.bias = -0.0004; S.normalBias = 0.04;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xcfe0f0, 0x5a5048, 0.8);
    scene.add(this.hemi);
    // ánh đèn đường quanh người chơi ban đêm (một đèn điểm ấm đi theo, rẻ hơn nhiều đèn thật)
    this.lamp = new THREE.PointLight(0xffc27a, 0, 45, 1.2);
    scene.add(this.lamp);
    scene.fog = new THREE.Fog(0xc8dbe8, 60, quality.fogFar);

    // vòm trời: dải màu đỉnh → chân trời + đĩa mặt trời
    this.uni = { top: { value: C(0x3e7cc9) }, hor: { value: C(0xd2e2ee) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: C(0xffffff) }, starA: { value: 0 } };
    const geo = new THREE.SphereGeometry(1800, 32, 16);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uni, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vd; void main(){ vd = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
      fragmentShader: `uniform vec3 top, hor, sunDir, sunCol; uniform float starA; varying vec3 vd;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
        void main(){
          float y = max(vd.y, 0.0);
          vec3 c = mix(hor, top, pow(y, 0.55));
          if (vd.y < 0.0) c = hor * 0.85;
          float d = max(dot(vd, sunDir), 0.0);
          c += sunCol * (pow(d, 900.0) * 3.0 + pow(d, 12.0) * 0.25);
          vec3 q = floor(vd * 420.0);
          float s = step(0.9975, h(q)) * starA * smoothstep(0.02, 0.25, vd.y);
          c += vec3(s);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(geo, mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1;
    scene.add(this.dome);
    this.tmp = { top: new THREE.Color(), hor: new THREE.Color(), sun: new THREE.Color() };
    this.night = 0;
    this.apply();
  }

  get timeText() {
    const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60);
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }

  update(dt, focus) {
    this.hour = (this.hour + dt * 24 / (TIME.dayMinutes * 60)) % 24;
    this.apply(focus);
  }

  apply(focus) {
    // mặt trời mọc 6h hướng đông, lặn 18h hướng tây, nghiêng về nam (Hà Nội ~21°B)
    const a = (this.hour - 6) / 12 * Math.PI;
    const sin = Math.sin(a);
    const dir = new THREE.Vector3(Math.cos(a), sin, 0.38).normalize();
    // nội suy bảng màu
    let k = 0;
    while (k < KEYS.length - 2 && sin > KEYS[k + 1].s) k++;
    const A = KEYS[k], B = KEYS[k + 1], t = THREE.MathUtils.clamp((sin - A.s) / (B.s - A.s), 0, 1);
    const { top, hor, sun } = this.tmp;
    top.copy(A.top).lerp(B.top, t); hor.copy(A.hor).lerp(B.hor, t); sun.copy(A.sun).lerp(B.sun, t);
    const amb = A.amb + (B.amb - A.amb) * t, sunI = A.sunI + (B.sunI - A.sunI) * t;
    this.uni.top.value.copy(top); this.uni.hor.value.copy(hor); this.uni.sunCol.value.copy(sun);
    this.uni.sunDir.value.copy(dir);
    this.night = THREE.MathUtils.clamp((0.12 - sin) / 0.25, 0, 1);
    this.uni.starA.value = this.night;
    this.lamp.intensity = this.night * 90;
    this.scene.fog.color.copy(hor);
    this.hemi.intensity = amb;
    this.hemi.color.copy(top).lerp(C(0xffffff), 0.5);
    // ban đêm: ánh trăng xanh nhạt thay cho mặt trời
    const moon = sin < 0;
    const L = moon ? new THREE.Vector3(-dir.x, -dir.y, dir.z) : dir;
    this.sun.intensity = moon ? 0.6 * this.night : sunI;
    this.sun.color.copy(moon ? C(0x9fb4e0) : sun);
    if (focus) {
      this.sun.target.position.copy(focus);
      this.sun.position.copy(focus).addScaledVector(L, 200);
      this.dome.position.copy(focus);
      this.lamp.position.set(focus.x + 2, focus.y + 7, focus.z + 2);
    }
  }
}
