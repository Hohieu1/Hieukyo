// Thế giới: địa hình, sông hồ, thác nước, rừng, đá, bụi quả, hang động, di tích, trại bộ lạc khác.
import * as THREE from 'three';
import { makeNoise2D, mulberry32, clamp, lerp, smoothstep } from './noise.js';
import { patchFOW, FOW } from './fow.js';
import { mergeParts, P } from './geo.js';

export const WORLD = 256;          // kích thước bản đồ (đơn vị)
export const HALF = WORLD / 2;
export const WATER_Y = 0;

// Đường sông (từ hồ dưới thác chảy về phía nam)
const RIVER = [[40, -40], [35, -22], [31, -2], [34, 18], [27, 40], [12, 60], [-4, 82], [-12, 104], [-14, 132]];
const LAKE = { x: 40, z: -52, r: 15 };
const FORDS = [[32.5, 8], [5, 70]]; // chỗ lội qua sông
export const WATERFALL = { x: 40, z: -67 };

function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  const x = ax + dx * t - px, z = az + dz * t - pz;
  return Math.sqrt(x * x + z * z);
}
export function riverDist(x, z) {
  let d = 1e9;
  for (let i = 0; i < RIVER.length - 1; i++) d = Math.min(d, distToSeg(x, z, RIVER[i][0], RIVER[i][1], RIVER[i + 1][0], RIVER[i + 1][1]));
  return d;
}

export function createHeightFn(seed) {
  const N = makeNoise2D(seed);
  const N2 = makeNoise2D(seed + 77);
  function h(x, z) {
    const n = N.fbm(x * 0.014, z * 0.014, 4);
    let y = 2.2 + n * 5.5;
    // Núi phía bắc và phía tây
    const north = smoothstep(-52, -92, z);
    const west = smoothstep(-58, -100, x) * 0.9;
    const east = smoothstep(80, 112, x) * 0.6;
    const mt = Math.max(north, west, east);
    if (mt > 0) y += mt * (8 + N2.ridged(x * 0.025, z * 0.025, 4) * 26);
    // Đồi nhỏ rải rác
    y += Math.max(0, N2.fbm(x * 0.04 + 50, z * 0.04, 3)) * 5;
    // Vùng làng bằng phẳng
    const d0 = Math.hypot(x, z);
    y = lerp(1.3 + n * 0.5, y, smoothstep(16, 42, d0));
    // Biên bản đồ nhô lên
    const edge = Math.max(Math.abs(x), Math.abs(z));
    y += smoothstep(108, 128, edge) * 18;
    // Hồ
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    if (dl < 26) y = lerp(-3.2, y, smoothstep(LAKE.r - 6, LAKE.r + 9, dl));
    // Sông
    const dr = riverDist(x, z);
    if (dr < 12) {
      let bed = -2.0 - N.noise(x * 0.1, z * 0.1) * 0.4;
      for (const f of FORDS) { const df = Math.hypot(x - f[0], z - f[1]); if (df < 11) bed = lerp(-0.2, bed, smoothstep(6.5, 11, df)); }
      y = lerp(bed, y, smoothstep(3.2, 10, dr));
    }
    return y;
  }
  return h;
}

export class World {
  constructor(scene, seed = 1337, low = false) {
    this.scene = scene;
    this.low = low;
    this.seed = seed;
    this.rand = mulberry32(seed);
    this.heightFn = createHeightFn(seed);
    this.noise = makeNoise2D(seed + 5);
    this.G = 256; // lưới độ cao (mỗi ô 1 đơn vị)
    this.hgrid = new Float32Array((this.G + 1) * (this.G + 1));
    for (let j = 0; j <= this.G; j++) for (let i = 0; i <= this.G; i++)
      this.hgrid[j * (this.G + 1) + i] = this.heightFn(i - HALF, j - HALF);
    this.trees = []; this.rocks = []; this.bushes = [];
    this.pois = [];
    this.time = 0;
    this.buildTerrain();
    this.buildWater();
    this.buildWaterfall();
    this.scatter();
    this.buildPOIs();
  }

  // Độ cao nội suy song tuyến
  h(x, z) {
    const gx = clamp(x + HALF, 0, this.G - 0.001), gz = clamp(z + HALF, 0, this.G - 0.001);
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, W = this.G + 1;
    const a = this.hgrid[j * W + i], b = this.hgrid[j * W + i + 1], c = this.hgrid[(j + 1) * W + i], d = this.hgrid[(j + 1) * W + i + 1];
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
  }
  slope(x, z) {
    const e = 1;
    return Math.hypot(this.h(x + e, z) - this.h(x - e, z), this.h(x, z + e) - this.h(x, z - e)) / (2 * e);
  }
  inBounds(x, z, m = 6) { return Math.abs(x) < HALF - m && Math.abs(z) < HALF - m; }

  buildTerrain() {
    const SEG = 192;
    const geo = new THREE.PlaneGeometry(WORLD, WORLD, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const grass = new THREE.Color('#5d9a3a'), grass2 = new THREE.Color('#87b04a'), forest = new THREE.Color('#3b6e2a');
    const sand = new THREE.Color('#d4c08a'), mud = new THREE.Color('#7a6446'), rock = new THREE.Color('#857d72'), rock2 = new THREE.Color('#5f5a55'), snow = new THREE.Color('#f2f4f7');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = this.h(x, z);
      pos.setY(i, y);
      const s = this.slope(x, z);
      const n = this.noise.fbm(x * 0.08, z * 0.08, 3);
      const fd = this.forestDensity(x, z);
      c.copy(grass).lerp(grass2, clamp(0.5 + n * 1.2, 0, 1));
      c.lerp(forest, clamp(fd * 2.2, 0, 0.85));
      if (Math.hypot(x, z) < 20) c.lerp(mud, 0.18 + clamp(n, 0, 0.3));
      if (y < 0.9) c.lerp(sand, smoothstep(0.9, 0.2, y));
      if (y < -0.4) c.lerp(mud, smoothstep(-0.4, -1.6, y));
      const rk = Math.max(smoothstep(0.55, 1.0, s), smoothstep(11, 16, y));
      if (rk > 0) c.lerp(rk > 0.5 && n > 0 ? rock2 : rock, rk);
      if (y > 25) c.lerp(snow, smoothstep(25, 30, y + n * 3) * (1 - smoothstep(1.0, 1.6, s)));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    patchFOW(mat);
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.terrain.name = 'terrain';
    this.scene.add(this.terrain);
  }

  forestDensity(x, z) {
    const n = this.noise.fbm(x * 0.022 + 100, z * 0.022 - 40, 4);
    const d0 = Math.hypot(x, z);
    return clamp(n + 0.12, 0, 1) * smoothstep(22, 34, d0);
  }

  buildWater() {
    // Kết cấu độ sâu (để có màu nước nông/sâu và bọt ven bờ)
    const S = 256, data = new Uint8Array(S * S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const y = this.hgrid[j * (this.G + 1) + i];
      data[j * S + i] = clamp(Math.round((-y / 4) * 255), 0, 255);
    }
    const depthTex = new THREE.DataTexture(data, S, S, THREE.RedFormat, THREE.UnsignedByteType);
    depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter; depthTex.needsUpdate = true;
    this.waterUniforms = {
      uTime: { value: 0 }, uDepth: { value: depthTex }, uFow: FOW.uniform,
      uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3) }, uLight: { value: 1 },
      uSky: { value: new THREE.Color('#9ccbe8') },
      fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms, transparent: true, depthWrite: false,
      vertexShader: `
        uniform float uTime; varying vec2 vUv; varying vec3 vW; varying float vFogD;
        void main(){
          vec3 p = position;
          p.y += sin(p.x*0.35+uTime*1.3)*0.05 + cos(p.z*0.3+uTime*1.1)*0.05;
          vec4 w = modelMatrix*vec4(p,1.0); vW = w.xyz; vUv = w.xz/${WORLD.toFixed(1)}+0.5;
          vec4 mv = viewMatrix*w; vFogD = -mv.z; gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: `
        uniform float uTime, uLight; uniform sampler2D uDepth, uFow; uniform vec3 uSunDir, uSky, fogColor; uniform float fogNear, fogFar;
        varying vec2 vUv; varying vec3 vW; varying float vFogD;
        float hsh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y);}
        void main(){
          float d = texture2D(uDepth, vUv).r;
          vec2 q = vW.xz*0.45;
          float w1 = vn(q+vec2(uTime*0.4,uTime*0.25)), w2 = vn(q*1.7-vec2(uTime*0.3,uTime*0.5));
          vec3 n = normalize(vec3((w1-0.5)*0.5,1.0,(w2-0.5)*0.5));
          vec3 shallow = vec3(0.24,0.62,0.62), deep = vec3(0.05,0.24,0.38);
          vec3 col = mix(shallow, deep, smoothstep(0.02,0.6,d));
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0-max(dot(V,n),0.0),3.0);
          col = mix(col, uSky, fres*0.55);
          vec3 H = normalize(V+normalize(uSunDir));
          col += pow(max(dot(n,H),0.0),120.0)*vec3(1.0,0.95,0.8)*1.4*uLight;
          float foam = smoothstep(0.07,0.0,d) * step(0.45, vn(vW.xz*1.6+uTime*0.6));
          col = mix(col, vec3(0.95), foam*0.7);
          col *= mix(0.25, 1.0, uLight);
          float a = mix(0.55, 0.92, smoothstep(0.0,0.4,d));
          float ex = texture2D(uFow, vUv).r;
          col = mix(vec3(0.78,0.8,0.83)*mix(0.3,1.0,uLight), col, smoothstep(0.15,0.85,ex));
          float fg = smoothstep(fogNear, fogFar, vFogD);
          gl_FragColor = vec4(mix(col, fogColor, fg), a);
        }`,
    });
    const geo = new THREE.PlaneGeometry(WORLD, WORLD, 96, 96);
    geo.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = WATER_Y;
    this.water.renderOrder = 2;
    this.scene.add(this.water);
    // Các điểm ven bờ để lấy nước
    this.shorePoints = [];
    for (let z = -110; z <= 110; z += 3) for (let x = -110; x <= 110; x += 3) {
      const y = this.h(x, z);
      if (y > 0.15 && y < 0.7 && this.slope(x, z) < 0.5) {
        let wet = false;
        for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) if (this.h(x + dx, z + dz) < -0.3) wet = true;
        if (wet) this.shorePoints.push({ x, z });
      }
    }
  }

  buildWaterfall() {
    // Dải nước đổ từ vách núi xuống hồ
    const top = new THREE.Vector3(WATERFALL.x, 0, WATERFALL.z);
    let ty = 0;
    for (let k = 0; k < 20; k++) ty = Math.max(ty, this.h(top.x, top.z - k * 0.5));
    top.y = Math.min(ty, 16);
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push(new THREE.Vector3(top.x, lerp(top.y + 0.3, -0.2, t), top.z + 1.2 + Math.pow(t, 0.7) * 6.5));
    }
    const width = 5.5, geo = new THREE.BufferGeometry();
    const v = [], uv = [], idx = [];
    pts.forEach((p, i) => {
      const w = width * (1 + i / 40);
      v.push(p.x - w / 2, p.y, p.z, p.x + w / 2, p.y, p.z);
      uv.push(0, i / 16, 1, i / 16);
      if (i < 16) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    });
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.fallUniforms = { uTime: { value: 0 }, uLight: { value: 1 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.fallUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `uniform float uTime,uLight; varying vec2 vUv;
        float hsh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
        float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y);}
        void main(){
          float s = vn(vec2(vUv.x*14.0, vUv.y*6.0 - uTime*3.5)) * 0.6 + vn(vec2(vUv.x*30.0, vUv.y*12.0 - uTime*5.0))*0.4;
          vec3 c = mix(vec3(0.45,0.72,0.82), vec3(0.97), smoothstep(0.35,0.8,s));
          float edge = smoothstep(0.0,0.12,vUv.x)*smoothstep(1.0,0.88,vUv.x);
          gl_FragColor = vec4(c*mix(0.3,1.0,uLight), (0.55+0.4*s)*edge);
        }`,
    });
    const fall = new THREE.Mesh(geo, mat);
    fall.renderOrder = 3;
    this.scene.add(fall);
    this.waterfallMesh = fall;
    // Bụi nước dưới chân thác
    const n = 90, mp = new Float32Array(n * 3);
    this.mistSeeds = new Float32Array(n);
    for (let i = 0; i < n; i++) this.mistSeeds[i] = Math.random();
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    this.mist = new THREE.Points(mg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.9, transparent: true, opacity: 0.55, depthWrite: false }));
    this.mistBase = pts[16].clone();
    this.scene.add(this.mist);
  }

  update(dt, light) {
    this.time += dt;
    this.waterUniforms.uTime.value = this.time;
    this.fallUniforms.uTime.value = this.time;
    this.fallUniforms.uLight.value = light;
    const p = this.mist.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const s = this.mistSeeds[i], t = (this.time * 0.6 + s) % 1;
      const a = s * 40;
      p.setXYZ(i, this.mistBase.x + Math.cos(a) * (1 + t * 3), t * 2.5, this.mistBase.z + Math.sin(a) * (0.6 + t * 2) - 0.5);
    }
    p.needsUpdate = true;
    this.mist.material.opacity = 0.5 * light + 0.1;
    // cây non lớn dần
    if (this.regrowQueue && this.regrowQueue.length) this.updateRegrow(dt);
  }

  // ---------- Rừng, đá, bụi quả, cỏ ----------
  scatter() {
    const R = this.rand;
    const treeSpots = [], rockSpots = [], bushSpots = [], grassSpots = [];
    for (let k = 0; k < 9000; k++) {
      const x = (R() - 0.5) * (WORLD - 16), z = (R() - 0.5) * (WORLD - 16);
      const y = this.h(x, z), s = this.slope(x, z), fd = this.forestDensity(x, z);
      if (y < 0.7 || s > 0.75 || y > 22) continue;
      if (Math.hypot(x - WATERFALL.x, z - WATERFALL.z) < 9) continue;
      if (fd > 0.08 && R() < fd * 1.6) treeSpots.push([x, z, y, fd]);
      else if (R() < 0.05 && Math.hypot(x, z) > 24) treeSpots.push([x, z, y, 0.05]);
    }
    for (let k = 0; k < 1400; k++) {
      const x = (R() - 0.5) * (WORLD - 16), z = (R() - 0.5) * (WORLD - 16);
      const y = this.h(x, z), s = this.slope(x, z);
      if (y < 0.5 || Math.hypot(x, z) < 21) continue;
      const mountain = y > 9 || s > 0.5;
      if (R() < (mountain ? 0.5 : 0.07)) rockSpots.push([x, z, y]);
    }
    for (let k = 0; k < 2200; k++) {
      const x = (R() - 0.5) * (WORLD - 20), z = (R() - 0.5) * (WORLD - 20);
      const y = this.h(x, z), fd = this.forestDensity(x, z);
      if (y < 0.8 || y > 14 || this.slope(x, z) > 0.5 || Math.hypot(x, z) < 19) continue;
      if (fd > 0.02 && fd < 0.4 && R() < 0.25) bushSpots.push([x, z, y]);
    }
    for (let k = 0; k < 6000; k++) {
      const x = (R() - 0.5) * 200, z = (R() - 0.5) * 200;
      const y = this.h(x, z);
      if (y < 0.7 || y > 12 || this.slope(x, z) > 0.6 || Math.hypot(x, z) < 9) continue;
      grassSpots.push([x, z, y]);
    }
    // Mỏ khoáng sản: đồng và sắt (ở chân núi)
    const ore = (cx, cz, n, type) => {
      for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2, r = R() * 6;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        rockSpots.push([x, z, this.h(x, z), type]);
      }
    };
    ore(-62, -58, 7, 'copper'); ore(72, -40, 6, 'copper'); ore(-30, 88, 5, 'copper');
    ore(-88, 10, 7, 'iron'); ore(88, 62, 6, 'iron');

    this.buildTrees(treeSpots);
    this.buildRocks(rockSpots);
    this.buildBushes(bushSpots);
    this.buildGrass(this.low ? grassSpots.filter((_, i) => i % 2 === 0) : grassSpots);
  }

  buildTrees(spots) {
    const R = this.rand;
    // 3 loài: thông, cây lá rộng, cây rừng nhiệt đới
    const trunkGeo = mergeParts([P.cyl(0.18, 0.32, 3.2, 7, '#6b4a2f', [0, 1.6, 0], 0.15)]);
    const kinds = [
      { trunk: trunkGeo, crown: mergeParts([P.cone(1.9, 3.2, 8, '#2f6b35', [0, 3.4, 0], 0.15), P.cone(1.5, 2.6, 8, '#367a3b', [0, 4.7, 0], 0.15), P.cone(1.0, 2.0, 8, '#3d8442', [0, 5.9, 0], 0.15)]) },
      { trunk: trunkGeo, crown: mergeParts([P.ico(1.9, this.low ? 0 : 1, '#4f8f34', [0, 4.2, 0], 0.18, [1, 0.85, 1]), P.ico(1.4, this.low ? 0 : 1, '#5d9e3b', [0.9, 4.9, 0.3], 0.18), P.ico(1.3, this.low ? 0 : 1, '#477f2f', [-0.8, 4.6, -0.4], 0.18)]) },
      { trunk: mergeParts([P.cyl(0.14, 0.26, 4.4, 6, '#7a5a3a', [0, 2.2, 0], 0.15)]), crown: mergeParts([P.ico(1.6, 0, '#3e7f2c', [0, 4.8, 0], 0.2, [1.5, 0.5, 1.5]), P.ico(1.1, 0, '#4b9234', [0.3, 5.5, 0.2], 0.2, [1.4, 0.5, 1.4])]) },
    ];
    const lists = [[], [], []];
    spots.forEach(([x, z, y, fd]) => {
      let k = y > 8 ? 0 : (fd > 0.35 && R() < 0.5 ? 2 : (R() < 0.3 ? 0 : 1));
      const t = { id: this.trees.length, kind: k, x, z, y, s: 0.75 + R() * 0.6, rot: R() * Math.PI * 2, amount: 30, alive: true, grow: 1 };
      t.idx = lists[k].length; lists[k].push(t); this.trees.push(t);
    });
    this.treeMeshes = kinds.map((kd, k) => {
      const n = Math.max(1, lists[k].length);
      const mT = new THREE.MeshLambertMaterial({ vertexColors: true }), mC = new THREE.MeshLambertMaterial({ vertexColors: true });
      patchFOW(mT); patchFOW(mC, true);
      const trunk = new THREE.InstancedMesh(kd.trunk, mT, n), crown = new THREE.InstancedMesh(kd.crown, mC, n);
      trunk.castShadow = crown.castShadow = true; crown.receiveShadow = true;
      trunk.count = crown.count = lists[k].length;
      this.scene.add(trunk, crown);
      return { trunk, crown, list: lists[k] };
    });
    this.trees.forEach((t) => this.setTreeMatrix(t));
    this.treeMeshes.forEach((m) => {
      const c = new THREE.Color();
      m.list.forEach((t, i) => { const k = 0.8 + R() * 0.4; c.setRGB(k * (0.85 + R() * 0.3), k, k * (0.8 + R() * 0.25)); m.crown.setColorAt(i, c); });
      if (m.crown.instanceColor) m.crown.instanceColor.needsUpdate = true;
    });
  }
  setTreeMatrix(t) {
    const m = this.treeMeshes[t.kind], M = new THREE.Matrix4(), q = new THREE.Quaternion();
    const s = t.alive ? t.s * t.grow : 0;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot);
    M.compose(new THREE.Vector3(t.x, t.y - 0.15, t.z), q, new THREE.Vector3(s, s, s));
    m.trunk.setMatrixAt(t.idx, M); m.crown.setMatrixAt(t.idx, M);
    m.trunk.instanceMatrix.needsUpdate = m.crown.instanceMatrix.needsUpdate = true;
    // Sửa bounding sphere để không bị cắt nhầm
    m.trunk.boundingSphere = m.crown.boundingSphere = null;
  }

  buildRocks(spots) {
    const R = this.rand;
    const geo = new THREE.DodecahedronGeometry(1, 1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const f = 1 + this.noise.noise(x * 2.3 + 9, z * 2.3 + y) * 0.35;
      p.setXYZ(i, x * f, y * f * 0.75, z * f);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ flatShading: true });
    patchFOW(mat);
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    mesh.castShadow = mesh.receiveShadow = true;
    const c = new THREE.Color();
    spots.forEach(([x, z, y, type], i) => {
      const r = { id: i, idx: i, x, z, y, s: type ? 0.8 + R() * 0.4 : 0.5 + R() * 1.1, rot: R() * 6.28, type: type || 'stone', alive: true };
      r.amount = r.type === 'stone' ? Math.round(25 + r.s * 20) : 40;
      this.rocks.push(r);
      if (r.type === 'copper') c.set('#3f8f6e').lerp(new THREE.Color('#c07a3a'), R() * 0.5);
      else if (r.type === 'iron') c.set('#6e3b2e').lerp(new THREE.Color('#3a3333'), R() * 0.5);
      else c.setHSL(0.08, 0.06 + R() * 0.06, 0.4 + R() * 0.15);
      mesh.setColorAt(i, c);
    });
    this.rockMesh = mesh;
    this.rocks.forEach((r) => this.setRockMatrix(r));
    this.scene.add(mesh);
  }
  setRockMatrix(r) {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.rot);
    const s = r.alive ? r.s * (0.45 + 0.55 * Math.min(1, r.amount / 40)) : 0;
    M.compose(new THREE.Vector3(r.x, r.y + s * 0.2, r.z), q, new THREE.Vector3(s, s, s));
    this.rockMesh.setMatrixAt(r.idx, M);
    this.rockMesh.instanceMatrix.needsUpdate = true;
    this.rockMesh.boundingSphere = null;
  }

  buildBushes(spots) {
    const R = this.rand;
    const bushGeo = mergeParts([P.ico(0.75, 1, '#3f7a30', [0, 0.55, 0], 0.2, [1.2, 0.8, 1.2]), P.ico(0.55, 1, '#4b8a36', [0.5, 0.45, 0.2], 0.2)]);
    const berryParts = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, r = 0.7 + (i % 3) * 0.12;
      berryParts.push(P.sphere(0.1, 5, '#c42a4a', [Math.cos(a) * r, 0.45 + (i % 2) * 0.35, Math.sin(a) * r * 0.9], 0.1));
    }
    const berryGeo = mergeParts(berryParts);
    const mB = new THREE.MeshLambertMaterial({ vertexColors: true }), mR = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#300010' });
    patchFOW(mB); patchFOW(mR);
    this.bushMesh = new THREE.InstancedMesh(bushGeo, mB, spots.length);
    this.berryMesh = new THREE.InstancedMesh(berryGeo, mR, spots.length);
    this.bushMesh.castShadow = true;
    spots.forEach(([x, z, y], i) => this.bushes.push({ id: i, idx: i, x, z, y, s: 0.8 + R() * 0.5, rot: R() * 6.28, amount: 20, max: 20, alive: true }));
    this.bushes.forEach((b) => this.setBushMatrix(b));
    this.scene.add(this.bushMesh, this.berryMesh);
  }
  setBushMatrix(b) {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot);
    const s = b.alive ? b.s : 0;
    M.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(s, s, s));
    this.bushMesh.setMatrixAt(b.idx, M);
    const bs = b.alive && b.amount >= 2 ? s * (0.6 + 0.4 * b.amount / b.max) : 0;
    M.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(bs, bs, bs));
    this.berryMesh.setMatrixAt(b.idx, M);
    this.bushMesh.instanceMatrix.needsUpdate = this.berryMesh.instanceMatrix.needsUpdate = true;
    this.bushMesh.boundingSphere = this.berryMesh.boundingSphere = null;
  }

  buildGrass(spots) {
    const R = this.rand;
    // Bụi cỏ: 3 lá chéo nhau
    const parts = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI;
      parts.push(P.blade(0.12, 0.7 + (i % 2) * 0.25, '#ffffff', [Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1], a, (i - 2) * 0.18));
    }
    const geo = mergeParts(parts);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    patchFOW(mat, true);
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    spots.forEach(([x, z, y], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6.28);
      const s = 0.4 + R() * 0.45;
      M.compose(new THREE.Vector3(x, y - 0.05, z), q, new THREE.Vector3(s, s * (0.7 + R() * 0.5), s));
      mesh.setMatrixAt(i, M);
      const flower = R() < 0.08;
      c.setHSL(flower ? [0.0, 0.13, 0.75, 0.6][Math.floor(R() * 4)] : 0.22 + R() * 0.08, flower ? 0.7 : 0.45, flower ? 0.6 : 0.4 + R() * 0.15);
      mesh.setColorAt(i, c);
    });
    this.grassMesh = mesh;
    this.scene.add(mesh);
  }

  // Xoá cây/đá/bụi trong vùng xây dựng
  clearArea(x, z, r) {
    for (const t of this.trees) if (t.alive && Math.hypot(t.x - x, t.z - z) < r + 0.8) { t.alive = false; t.amount = 0; this.setTreeMatrix(t); }
    for (const b of this.bushes) if (b.alive && Math.hypot(b.x - x, b.z - z) < r + 0.5) { b.alive = false; this.setBushMatrix(b); }
    for (const k of this.rocks) if (k.alive && k.type === 'stone' && Math.hypot(k.x - x, k.z - z) < r + 0.5) { k.alive = false; this.setRockMatrix(k); }
  }

  // Cây mọc lại sau khi bị chặt
  scheduleRegrow(t, delay) {
    (this.regrowQueue ||= []).push({ t, wait: delay });
  }
  updateRegrow(dt) {
    for (let i = this.regrowQueue.length - 1; i >= 0; i--) {
      const q = this.regrowQueue[i];
      q.wait -= dt;
      if (q.wait > 0) continue;
      const t = q.t;
      if (!t.alive) { t.alive = true; t.grow = 0.15; t.amount = 0; }
      t.grow = Math.min(1, t.grow + dt * 0.01);
      t.amount = Math.round(30 * t.grow);
      this.setTreeMatrix(t);
      if (t.grow >= 1) this.regrowQueue.splice(i, 1);
    }
  }

  // ---------- Điểm khám phá: hang động, di tích, bộ lạc khác ----------
  buildPOIs() {
    const defs = [
      { type: 'cave', name: 'Hang Gấu Đá', x: -48, z: -66 },
      { type: 'cave', name: 'Hang Pha Lê', x: 74, z: -72 },
      { type: 'cave', name: 'Hang Tổ Tiên', x: -90, z: 46 },
      { type: 'ruin', name: 'Vòng Đá Cổ', x: -22, z: 62 },
      { type: 'ruin', name: 'Đền Mặt Trời', x: 92, z: 22 },
      { type: 'tribe', name: 'Bộ lạc Sói Xám', x: -72, z: -14, tribe: 0 },
      { type: 'tribe', name: 'Bộ lạc Cá Bạc', x: 58, z: 92, tribe: 1 },
    ];
    for (const d of defs) {
      // dời tới chỗ đất khô gần nhất
      let best = null;
      for (let r = 0; r < 14 && !best; r += 2) for (let a = 0; a < 6.28 && !best; a += 0.5) {
        const x = d.x + Math.cos(a) * r, z = d.z + Math.sin(a) * r, y = this.h(x, z);
        if (y > 1 && this.slope(x, z) < (d.type === 'cave' ? 1.5 : 0.35)) best = { x, z };
      }
      if (best) { d.x = best.x; d.z = best.z; }
      d.y = this.h(d.x, d.z);
      d.discovered = false; d.visited = false; d.id = this.pois.length;
      d.group = d.type === 'cave' ? this.makeCave(d) : d.type === 'ruin' ? this.makeRuin(d) : this.makeCamp(d);
      d.group.position.set(d.x, d.y, d.z);
      d.group.visible = false;
      this.clearArea(d.x, d.z, d.type === 'tribe' ? 8 : 4);
      this.scene.add(d.group);
      this.pois.push(d);
    }
  }
  makeCave(d) {
    const g = new THREE.Group();
    // quay cửa hang về phía làng (dốc xuống)
    g.rotation.y = Math.atan2(-d.x, -d.z);
    const arch = mergeParts([
      P.ico(2.6, 1, '#6d665d', [-2.2, 1.2, 0], 0.25, [1, 1.3, 1.2]),
      P.ico(2.6, 1, '#77706a', [2.2, 1.3, 0], 0.25, [1, 1.3, 1.2]),
      P.ico(3.0, 1, '#625b54', [0, 3.6, -0.3], 0.25, [1.6, 0.8, 1.3]),
      P.ico(1.0, 0, '#8a8178', [3.4, 0.3, 1.8], 0.2),
      P.ico(0.7, 0, '#8a8178', [-3.2, 0.2, 2.0], 0.2),
    ]);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const m = new THREE.Mesh(arch, mat); m.castShadow = m.receiveShadow = true;
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.7, 16, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#0b0806' }));
    mouth.position.set(0, 0.05, 1.0); mouth.scale.set(1, 1.35, 1);
    g.add(m, mouth);
    return g;
  }
  makeRuin(d) {
    const g = new THREE.Group();
    const parts = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, r = 5;
      if (i === 3) { parts.push(P.box(1.0, 0.6, 2.2, '#8b877e', [Math.cos(a) * r, 0.3, Math.sin(a) * r], 0.12, [0.3, a, 0])); continue; }
      parts.push(P.box(0.9, 3 + (i % 3) * 0.5, 0.6, '#9a958b', [Math.cos(a) * r, 1.5, Math.sin(a) * r], 0.12, [0, -a, (i % 2) * 0.06]));
      if (i % 3 === 0) parts.push(P.box(2.8, 0.55, 0.7, '#8f8a80', [Math.cos(a + 0.33) * r, 3.4, Math.sin(a + 0.33) * r], 0.12, [0, -a - 1.57, 0]));
    }
    parts.push(P.cyl(1.2, 1.4, 0.7, 10, '#7f7a72', [0, 0.35, 0], 0.1));
    parts.push(P.box(0.4, 0.05, 0.4, '#d9b24a', [0, 0.73, 0], 0.05));
    const m = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return g;
  }
  makeCamp(d) {
    const g = new THREE.Group();
    const col = d.tribe === 0 ? '#6e6a75' : '#5b8aa0';
    const parts = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4, r = 5;
      parts.push(P.cone(1.7, 3.2, 7, i % 2 ? col : '#a88a63', [Math.cos(a) * r, 1.6, Math.sin(a) * r], 0.15));
      parts.push(P.cyl(0.05, 0.05, 1.2, 4, '#5a4030', [Math.cos(a) * r, 3.4, Math.sin(a) * r], 0));
    }
    parts.push(P.cyl(0.9, 1.0, 0.3, 10, '#6b6660', [0, 0.15, 0], 0.15));
    parts.push(P.cone(0.5, 0.9, 6, '#ff9a2e', [0, 0.6, 0], 0.1));
    parts.push(P.box(0.25, 3.5, 0.25, '#5a4030', [2, 1.75, 1.5], 0));
    parts.push(P.box(1.2, 0.8, 0.05, col, [2.6, 3.0, 1.5], 0.05));
    const m = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return g;
  }
}
