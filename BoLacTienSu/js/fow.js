// Sương mù chiến tranh (fog of war): vùng chưa khám phá bị phủ mây mù trắng xám.
import * as THREE from 'three';

const N = 128;            // độ phân giải lưới
const WORLD = 256;
const CELL = WORLD / N;   // 2 đơn vị mỗi ô

const data = new Uint8Array(N * N);
const tex = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.UnsignedByteType);
tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
tex.needsUpdate = true;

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
        if (v > data[j * N + i]) { data[j * N + i] = v; changed++; }
      }
    if (changed) { this.dirty = true; if (this.onReveal) this.onReveal(x, z, r); }
    return changed;
  },
  explored(x, z) {
    const i = Math.floor((x + WORLD / 2) / CELL), j = Math.floor((z + WORLD / 2) / CELL);
    if (i < 0 || j < 0 || i >= N || j >= N) return false;
    return data[j * N + i] > 128;
  },
  percent() {
    let s = 0;
    for (let i = 0; i < data.length; i++) if (data[i] > 128) s++;
    return s / data.length;
  },
  flush() { if (this.dirty) { tex.needsUpdate = true; this.dirty = false; } },
  serialize() {
    let s = '';
    for (let i = 0; i < data.length; i++) s += String.fromCharCode(data[i]);
    return btoa(s);
  },
  load(b64) {
    const s = atob(b64);
    for (let i = 0; i < data.length && i < s.length; i++) data[i] = s.charCodeAt(i);
    tex.needsUpdate = true;
  },
  reset() { data.fill(0); tex.needsUpdate = true; },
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
