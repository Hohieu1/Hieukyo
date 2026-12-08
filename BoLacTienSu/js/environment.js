// Bầu trời, mặt trời/mặt trăng, ngày đêm, mây, mưa, sương mù thời tiết.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './noise.js';
import { mergeParts, P } from './geo.js';
import { FOW } from './fow.js';

export const DAY_LENGTH = 240; // giây thực cho 1 ngày (tốc độ x1)

const KEYS = [ // t, đỉnh trời, chân trời, màu nắng, cường độ nắng, ánh sáng môi trường
  [0.00, '#0a1024', '#1c2540', '#8fa8ff', 0.18, 0.28],
  [0.19, '#101a3a', '#2a3050', '#8fa8ff', 0.15, 0.30],
  [0.235, '#4a6aa0', '#f0a070', '#ffb070', 0.7, 0.55],
  [0.30, '#5b9be0', '#c8e0f0', '#fff0d8', 2.2, 0.95],
  [0.5, '#4a90e0', '#bfe0f5', '#fffaf0', 2.6, 1.05],
  [0.74, '#5b9be0', '#c8e0f0', '#fff0d8', 2.2, 0.95],
  [0.81, '#4a5a98', '#f08a5a', '#ff9050', 0.8, 0.55],
  [0.87, '#121a3a', '#2a2848', '#8fa8ff', 0.15, 0.30],
  [1.00, '#0a1024', '#1c2540', '#8fa8ff', 0.18, 0.28],
];
const WEATHERS = {
  clear: { name: 'Nắng', cloud: 0.25, dim: 1.0, fog: 1.0, rain: 0 },
  cloudy: { name: 'Nhiều mây', cloud: 0.8, dim: 0.75, fog: 0.85, rain: 0 },
  rain: { name: 'Mưa', cloud: 1.0, dim: 0.55, fog: 0.6, rain: 1 },
  fog: { name: 'Sương mù', cloud: 0.5, dim: 0.7, fog: 0.32, rain: 0 },
};

export class Environment {
  constructor(scene, renderer, quality) {
    this.scene = scene;
    this.time = 0.3;   // thời điểm trong ngày (0..1), bắt đầu buổi sáng
    this.day = 1;
    this.weather = 'clear';
    this.weatherTimer = 200;
    this.wBlend = { cloud: 0.25, dim: 1, fog: 1, rain: 0 };
    this.light = 1;

    this.skyU = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, night: { value: 0 } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }',
      fragmentShader: `uniform vec3 top, horizon, sunDir, sunCol; uniform float night; varying vec3 vD;
        float h(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,45.164)))*43758.5453);}
        void main(){
          float y = max(vD.y, 0.0);
          vec3 c = mix(horizon, top, pow(y, 0.55));
          if (vD.y < 0.0) c = horizon * 0.85;
          float sd = max(dot(normalize(vD), normalize(sunDir)), 0.0);
          c += sunCol * (pow(sd, 900.0) * 3.0 + pow(sd, 12.0) * 0.25) * (1.0 - night);
          // mặt trăng và sao
          float md = max(dot(normalize(vD), -normalize(sunDir)), 0.0);
          c += vec3(0.9,0.92,1.0) * smoothstep(0.9993, 0.9996, md) * night;
          vec3 cell = floor(vD * 220.0);
          float st = step(0.9965, h(cell)) * night * smoothstep(0.05, 0.3, vD.y);
          c += vec3(st);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    sky.renderOrder = -1;
    sky.frustumCulled = false;
    this.sky = sky;
    scene.add(sky);

    this.hemi = new THREE.HemisphereLight('#bfe0ff', '#5a4a30', 0.9);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffffff', 2.5);
    this.sun.castShadow = quality.shadows;
    this.sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
    const sc = this.sun.shadow.camera;
    sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 220;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target);

    scene.fog = new THREE.Fog('#bfe0f5', 80, 260);

    // Mây
    this.clouds = [];
    const cgeo = mergeParts([P.ico(4, 1, '#ffffff', [0, 0, 0], 0.05, [1.6, 0.6, 1]), P.ico(3.2, 1, '#ffffff', [4, 0.8, 1], 0.05, [1.3, 0.6, 1]), P.ico(3, 1, '#ffffff', [-4, 0.5, -0.5], 0.05, [1.2, 0.55, 1]), P.ico(2.6, 1, '#f4f6f8', [1, 1.8, 0], 0.05, [1.2, 0.7, 1])]);
    this.cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.9, emissive: '#606a78', fog: false });
    for (let i = 0; i < 22; i++) {
      const m = new THREE.Mesh(cgeo, this.cloudMat);
      m.position.set((Math.random() - 0.5) * 340, 118 + Math.random() * 20, (Math.random() - 0.5) * 340);
      m.scale.setScalar(2 + Math.random() * 2);
      m.rotation.y = Math.random() * 6;
      m.userData.on = i / 22;
      this.clouds.push(m); scene.add(m);
    }

    // Mưa
    const N = quality.low ? 700 : 1500;
    const rp = new Float32Array(N * 6);
    this.rainSeeds = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.rainSeeds[i * 3] = Math.random(); this.rainSeeds[i * 3 + 1] = Math.random(); this.rainSeeds[i * 3 + 2] = Math.random(); }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#aac4dd', transparent: true, opacity: 0.55 }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
    this.rainT = 0;
  }

  get hour() { return this.time * 24; }
  get isNight() { const h = this.hour; return h < 5 || h > 21; }
  get weatherName() { return WEATHERS[this.weather].name; }

  setWeather(w) { this.weather = w; this.weatherTimer = 150 + Math.random() * 250; }

  update(dt, center, camDist) {
    const prev = this.time;
    this.time += dt / DAY_LENGTH;
    if (this.time >= 1) { this.time -= 1; this.day++; this.onNewDay && this.onNewDay(this.day); }
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      const r = Math.random();
      this.setWeather(r < 0.45 ? 'clear' : r < 0.7 ? 'cloudy' : r < 0.9 ? 'rain' : 'fog');
      this.onWeather && this.onWeather(this.weather);
    }
    const W = WEATHERS[this.weather];
    const k = Math.min(1, dt * 0.25);
    for (const key of ['cloud', 'dim', 'fog', 'rain']) this.wBlend[key] = lerp(this.wBlend[key], W[key], k);

    // nội suy khung màu
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1][0] <= this.time) i++;
    const A = KEYS[i], B = KEYS[i + 1], f = (this.time - A[0]) / (B[0] - A[0]);
    const top = new THREE.Color(A[1]).lerp(new THREE.Color(B[1]), f);
    const hor = new THREE.Color(A[2]).lerp(new THREE.Color(B[2]), f);
    const sunCol = new THREE.Color(A[3]).lerp(new THREE.Color(B[3]), f);
    const sunI = lerp(A[4], B[4], f), amb = lerp(A[5], B[5], f);
    const dim = this.wBlend.dim;
    const grey = new THREE.Color('#8a949e').multiplyScalar(amb);
    top.lerp(grey, (1 - dim) * 1.2); hor.lerp(grey, (1 - dim));

    const tt = this.time, day0 = 0.215, day1 = 0.845;
    const ang = tt >= day0 && tt <= day1 ? ((tt - day0) / (day1 - day0)) * Math.PI : Math.PI + (((tt - day1 + 1) % 1) / (1 - (day1 - day0))) * Math.PI;
    const sunDir = new THREE.Vector3(Math.cos(ang) * 0.85, Math.sin(ang), 0.45).normalize();
    const night = smoothstep(0.05, -0.12, sunDir.y);
    this.night = night;
    const lightDir = sunDir.y > -0.05 ? sunDir.clone() : sunDir.clone().negate(); // ban đêm: ánh trăng
    lightDir.y = Math.max(lightDir.y, 0.25); lightDir.normalize();

    this.skyU.top.value.copy(top); this.skyU.horizon.value.copy(hor);
    this.skyU.sunDir.value.copy(sunDir); this.skyU.sunCol.value.copy(sunCol); this.skyU.night.value = night * dim;
    this.sun.color.copy(sunCol);
    this.sun.intensity = sunI * dim;
    this.hemi.intensity = amb * (0.65 + 0.35 * dim);
    this.hemi.color.copy(hor).lerp(new THREE.Color('#ffffff'), 0.4);
    this.sun.position.set(center.x + lightDir.x * 100, lightDir.y * 100, center.z + lightDir.z * 100);
    this.sun.target.position.set(center.x, 0, center.z);
    this.light = clamp(amb * dim * 1.05, 0.2, 1);
    FOW.light.value = this.light;

    const fog = this.scene.fog;
    fog.color.copy(hor);
    const fz = this.wBlend.fog;
    fog.near = (camDist * 1.2 + 30) * fz; fog.far = (camDist * 2.4 + 170) * fz;

    // mây
    this.cloudMat.opacity = 0.35 + this.wBlend.cloud * 0.6;
    this.cloudMat.emissive.copy(hor).multiplyScalar(0.5);
    this.cloudMat.color.setScalar(lerp(1.0, 0.55, 1 - dim));
    const showN = this.wBlend.cloud;
    for (const c of this.clouds) {
      c.position.x += dt * 1.6;
      if (c.position.x > center.x + 170) c.position.x -= 340;
      if (c.position.x < center.x - 170) c.position.x += 340;
      if (c.position.z > center.z + 170) c.position.z -= 340;
      if (c.position.z < center.z - 170) c.position.z += 340;
      c.visible = c.userData.on < showN;
    }
    FOW.wind.value = 1 + this.wBlend.rain * 1.5;

    // mưa
    const rv = this.wBlend.rain;
    this.rain.visible = rv > 0.05;
    if (this.rain.visible) {
      this.rainT += dt;
      const p = this.rain.geometry.attributes.position, S = this.rainSeeds, n = p.count / 2;
      const box = 40, H = 30;
      for (let j = 0; j < n; j++) {
        if (j / n > rv) { p.setXYZ(j * 2, 0, -999, 0); p.setXYZ(j * 2 + 1, 0, -999, 0); continue; }
        const x = center.x + (S[j * 3] - 0.5) * box * 2, z = center.z + (S[j * 3 + 1] - 0.5) * box * 2;
        const y = H - ((this.rainT * 26 + S[j * 3 + 2] * H) % H);
        p.setXYZ(j * 2, x, y, z); p.setXYZ(j * 2 + 1, x + 0.1, y + 0.9, z);
      }
      p.needsUpdate = true;
    }
    return prev;
  }

  serialize() { return { time: this.time, day: this.day, weather: this.weather }; }
  load(s) { this.time = s.time; this.day = s.day; this.weather = s.weather || 'clear'; Object.assign(this.wBlend, WEATHERS[this.weather]); }
}
