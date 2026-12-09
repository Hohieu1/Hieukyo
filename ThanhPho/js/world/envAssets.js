// Nạp tài nguyên đồ hoạ thật cho thành phố: bộ vân PBR mặt tiền / mặt đất (ảnh từ Poly Haven, CC0),
// ảnh bầu trời HDRI, và mô hình GLB (cây, cột đèn, cột điện, đồ vật đường phố, xe).
// Mỗi mô hình được tách thành các phần {geometry, material} để vẽ bằng InstancedMesh.
// Nơi đăng không phục vụ được tệp nhị phân thì có thể ánh xạ địa chỉ qua globalThis.ASSET_URLS.
import * as THREE from 'three';
import { GLTFLoader } from '../../lib/addons/loaders/GLTFLoader.js';

const ROOT = new URL('../../', import.meta.url);
export const url = (p) => (globalThis.ASSET_URLS && globalThis.ASSET_URLS[p]) || new URL(p, ROOT).href;

export const FACADE_SETS = ['glass', 'office', 'apartment', 'tube', 'shop', 'villa'];
export const GROUND_SETS = ['asphalt', 'paving', 'curb', 'grass', 'roof', 'plaster'];
export const MODELS = ['tree_a', 'tree_b', 'tree_c', 'lamp', 'pole', 'hydrant', 'trash', 'aircon', 'chair', 'stool', 'crate', 'potplant', 'ubox', 'manhole', 'shutter', 'moto', 'car'];

export class EnvAssets {
  constructor(renderer, low) {
    this.r = renderer;
    this.low = low;
    this.aniso = Math.min(low ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
    this.tl = new THREE.TextureLoader();
    this.facade = {}; this.ground = {}; this.models = {}; this.sky = {};
  }

  tex(path, srgb) {
    return this.tl.loadAsync(url(path)).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = this.aniso;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
  }

  async load(progress = () => {}) {
    const jobs = [];
    let done = 0;
    const add = (p) => { jobs.push(p.then((v) => { progress(++done / total); return v; })); };
    const meta = fetch(url('textures/facade/facades.json')).then((r) => r.json());
    for (const k of FACADE_SETS) {
      add(Promise.all([this.tex(`textures/facade/${k}_d.jpg`, true), this.tex(`textures/facade/${k}_n.jpg`), this.tex(`textures/facade/${k}_m.jpg`), this.tex(`textures/facade/${k}_e.jpg`, true), meta])
        .then(([d, n, m, e, mt]) => { this.facade[k] = { d, n, m, e, tileW: mt[k].tileW, tileH: mt[k].tileH }; }));
    }
    for (const k of GROUND_SETS) {
      add(Promise.all([this.tex(`textures/pbr/${k}_d.jpg`, true), this.tex(`textures/pbr/${k}_n.jpg`), this.tex(`textures/pbr/${k}_m.jpg`)])
        .then(([d, n, m]) => { this.ground[k] = { d, n, m }; }));
    }
    for (const k of ['day', 'dusk']) {
      add(this.tl.loadAsync(url(`textures/sky/${k}.jpg`)).then((t) => {
        t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping;
        this.sky[k] = t;
      }));
    }
    const gl = new GLTFLoader();
    for (const k of MODELS) {
      add(gl.loadAsync(url(`models/env/${k}.glb`)).then((g) => { this.models[k] = this.parts(g.scene); }).catch((e) => console.warn('thiếu mô hình', k, e)));
    }
    const total = jobs.length;
    await Promise.all(jobs);
    return this;
  }

  // tách mô hình thành phần {geo, mat, lod} theo toạ độ gốc của mô hình
  parts(root) {
    root.updateMatrixWorld(true);
    const out = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      const lod = /lod1/.test(o.name) ? 1 : 0;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        m.envMapIntensity = 1;
        if (m.map) m.map.anisotropy = this.aniso;
        if (/card|leaf|leaves/i.test(m.name) || /leaves/.test(o.name)) {
          m.alphaTest = 0.45; m.transparent = false; m.side = THREE.DoubleSide;
          m.alphaToCoverage = !this.low;
          m.userData.foliage = true;
        }
      }
      if (geo.groups.length > 1 && mats.length > 1) {
        // nhiều vật liệu trong một lưới: tách theo nhóm
        for (const g of geo.groups) {
          const sub = geo.clone();
          sub.setIndex(Array.from(geo.index.array.slice(g.start, g.start + g.count)));
          sub.clearGroups();
          out.push({ geo: sub, mat: mats[g.materialIndex], lod, name: o.name });
        }
      } else out.push({ geo, mat: mats[0], lod, name: o.name });
    });
    return out;
  }
}
