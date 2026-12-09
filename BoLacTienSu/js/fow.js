// Sương mù chiến tranh (fog of war): vùng chưa khám phá bị phủ mây mù trắng xám.
import * as THREE from 'three';
import { WORLD } from './config.js';

const CELL = 2;           // 2 đơn vị mỗi ô
const N = WORLD / CELL;   // độ phân giải lưới

const data = new Uint8Array(N * N);
const tex = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.UnsignedByteType);
tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
tex.needsUpdate = true;
let seen = 0, flushT = 0;

export const FOW = {
  N, CELL, data, tex,
  uniform: { value: tex },
  time: { value: 0 },
  light: { value: 1 },
  wind: { value: 1 },
  dirty: false,
  onReveal: null,
  // Mở vùng tròn bán kính r quanh (x,z)
  reveal(x, z, r) {
    const ci = (x + WORLD / 2) / CELL, cj = (z + WORLD / 2) / CELL, rc = r / CELL;
    let changed = 0;
    for (let j = Math.max(0, Math.floor(cj - rc - 1)); j <= Math.min(N - 1, Math.ceil(cj + rc + 1)); j++)
      for (let i = Math.max(0, Math.floor(ci - rc - 1)); i <= Math.min(N - 1, Math.ceil(ci + rc + 1)); i++) {
        const d = Math.hypot(i + 0.5 - ci, j + 0.5 - cj);
        const v = Math.round(Math.max(0, Math.min(1, (rc - d) / 1.5 + 0.5)) * 255);
        const k = j * N + i, o = data[k];
        if (v > o) { if (o <= 128 && v > 128) seen++; data[k] = v; changed++; }
      }
    if (changed) { this.dirty = true; if (this.onReveal) this.onReveal(x, z, r); }
    return changed;
  },
  explored(x, z) {
    const i = Math.floor((x + WORLD / 2) / CELL), j = Math.floor((z + WORLD / 2) / CELL);
    if (i < 0 || j < 0 || i >= N || j >= N) return false;
    return data[j * N + i] > 128;
  },
  percent() { return seen / data.length; },
  // tải kết cấu lên GPU tối đa ~6 lần/giây (bản đồ lớn)
  flush(force) {
    const now = performance.now();
    if (this.dirty && (force || now - flushT > 160)) { tex.needsUpdate = true; this.dirty = false; flushT = now; }
  },
  recount() { seen = 0; for (let i = 0; i < data.length; i++) if (data[i] > 128) seen++; },
  // nén: (giá trị lượng tử 0..15, độ dài chạy) — bản đồ chủ yếu là 0 hoặc 255 nên rất gọn
  serialize() {
    const out = [];
    let cur = data[0] >> 4, run = 0;
    const push = () => { while (run > 0) { const n = Math.min(run, 4095); out.push(String.fromCharCode(cur * 4096 + n)); run -= n; } };
    for (let i = 0; i < data.length; i++) { const q = data[i] >> 4; if (q !== cur) { push(); cur = q; } run++; }
    push();
    const s = out.join('');
    let bin = '';
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); bin += String.fromCharCode(c >> 8, c & 255); }
    return 'R' + btoa(bin);
  },
  load(b64) {
    data.fill(0);
    if (b64 && b64[0] === 'R') {
      const bin = atob(b64.slice(1));
      let tot = 0;
      for (let i = 0; i + 1 < bin.length; i += 2) tot += ((bin.charCodeAt(i) << 8) | bin.charCodeAt(i + 1)) & 4095;
      // bản lưu từ bản đồ cỡ khác: đặt vùng đã khám phá vào giữa bản đồ mới
      const M = Math.round(Math.sqrt(tot)), src = M === N ? data : new Uint8Array(M * M);
      let k = 0;
      for (let i = 0; i + 1 < bin.length; i += 2) {
        const c = (bin.charCodeAt(i) << 8) | bin.charCodeAt(i + 1), q = c >> 12, n = c & 4095, v = q === 15 ? 255 : q * 17;
        src.fill(v, k, Math.min(src.length, k + n)); k += n;
      }
      if (src !== data) {
        const o = (N - M) >> 1;
        for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const x = i + o, y = j + o; if (x >= 0 && y >= 0 && x < N && y < N) data[y * N + x] = src[j * M + i]; }
      }
    }
    this.recount();
    tex.needsUpdate = true;
  },
  revealAll() { data.fill(255); this.recount(); tex.needsUpdate = true; },
  reset() { data.fill(0); seen = 0; tex.needsUpdate = true; },
};

// Gắn hiệu ứng sương mù (và gió lay cho lá cây) vào material có sẵn của three.js
export function patchFOW(material, sway = false) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uFow = FOW.uniform;
    sh.uniforms.uFowTime = FOW.time;
    sh.uniforms.uFowLight = FOW.light;
    sh.uniforms.uWind = FOW.wind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uFowTime; uniform float uWind; varying vec2 vFowUv; varying vec2 vFowW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${sway ? `{
          vec4 wp0 = modelMatrix * vec4(0.0,0.0,0.0,1.0);
          #ifdef USE_INSTANCING
            wp0 = modelMatrix * instanceMatrix * vec4(0.0,0.0,0.0,1.0);
          #endif
          float k = max(transformed.y - 0.3, 0.0) * 0.045 * uWind;
          transformed.x += sin(uFowTime*1.7 + wp0.x*0.35 + wp0.z*0.2) * k;
          transformed.z += cos(uFowTime*1.3 + wp0.z*0.31) * k * 0.6;
        }` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 fp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            fp = instanceMatrix * fp;
          #endif
          fp = modelMatrix * fp;
          vFowW = fp.xz; vFowUv = fp.xz / ${WORLD.toFixed(1)} + 0.5;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uFow; uniform float uFowTime; uniform float uFowLight; varying vec2 vFowUv; varying vec2 vFowW;
        float fowH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float fowN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(fowH(i),fowH(i+vec2(1,0)),f.x),mix(fowH(i+vec2(0,1)),fowH(i+vec2(1,1)),f.x),f.y);}`)
      .replace('#include <fog_fragment>', `
        {
          float ex = texture2D(uFow, vFowUv).r;
          float m = fowN(vFowW*0.08 + vec2(uFowTime*0.05, uFowTime*0.03))*0.6 + fowN(vFowW*0.2 - uFowTime*0.04)*0.4;
          vec3 mist = mix(vec3(0.70,0.73,0.76), vec3(0.93,0.94,0.95), m) * mix(0.28, 1.0, uFowLight);
          gl_FragColor.rgb = mix(mist, gl_FragColor.rgb, smoothstep(0.2, 0.9, ex + (m-0.5)*0.25));
        }
        #include <fog_fragment>`);
  };
  material.customProgramCacheKey = () => (sway ? 'fow-sway' : 'fow');
  return material;
}
