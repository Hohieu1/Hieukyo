// Giai đoạn 1: bản đồ 3D và nhân vật (bản tạm để kiểm thử)
import * as THREE from 'three';
import { World } from './world.js';
import { Environment } from './environment.js';
import { CameraRig } from './camera.js';
import { Character, Animal, randomLook } from './character.js';
import { FOW } from './fow.js';

export class Game {
  constructor(canvas, setLoad) { this.canvas = canvas; this.setLoad = setLoad; }
  async init() {
    const mobile = /iPhone|iPad|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 1100);
    this.quality = { low: mobile, shadows: true, shadowSize: mobile ? 1024 : 2048 };
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !mobile, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.5, 900);
    this.world = new World(this.scene, 1337);
    this.env = new Environment(this.scene, r, this.quality);
    this.rig = new CameraRig(this.camera, this.canvas, this.world);
    FOW.reveal(0, 0, 60);
    this.chars = [];
    for (let i = 0; i < 8; i++) {
      const c = new Character(randomLook(100 + i, i % 2 === 1), i % 4);
      c.root.position.set(-6 + (i % 4) * 4, this.world.h(0, 0), 4 + Math.floor(i / 4) * 4);
      c.anim = ['walk', 'chop', 'mine', 'gather', 'build', 'eat', 'idle', 'dance'][i];
      c.setTool(['none', 'axe', 'pick', 'basket', 'hammer', 'none', 'spear', 'none'][i]);
      this.scene.add(c.root); this.chars.push(c);
    }
    this.animals = [];
    ['deer', 'boar', 'goat', 'wolf'].forEach((k, i) => {
      const a = new Animal(k); a.anim = i % 2 ? 'walk' : 'graze';
      a.root.position.set(-6 + i * 4, this.world.h(0, -4), -4); this.scene.add(a.root); this.animals.push(a);
    });
    this.world.pois.forEach((p) => (p.group.visible = true));
    addEventListener('resize', () => { r.setSize(innerWidth, innerHeight); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); });
    this.clock = new THREE.Clock();
    r.setAnimationLoop(() => this.frame());
  }
  showStart() { document.getElementById('hud').hidden = false; }
  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.rig.update(dt);
    this.env.update(dt, this.rig.target, this.rig.dist);
    this.world.update(dt, this.env.light);
    FOW.time.value += dt;
    FOW.flush();
    const wu = this.world.waterUniforms;
    wu.uSunDir.value.copy(this.env.sun.position).sub(this.env.sun.target.position).normalize();
    wu.uLight.value = this.env.light; wu.uSky.value.copy(this.scene.fog.color);
    wu.fogColor.value.copy(this.scene.fog.color); wu.fogNear.value = this.scene.fog.near; wu.fogFar.value = this.scene.fog.far;
    for (const c of this.chars) c.update(dt, 2);
    for (const a of this.animals) a.update(dt, 1);
    this.renderer.render(this.scene, this.camera);
  }
}
