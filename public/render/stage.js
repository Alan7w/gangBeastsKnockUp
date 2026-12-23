// Renderer, light, sky and camera.

import * as THREE from '../vendor/three.module.js';
import { studio } from './light.js';
import { buildScenery } from './scenery.js';

const PITCH = 0.63;

export class Stage {
  constructor(canvas, { touch = false } = {}) {
    this.canvas = canvas;
    this.touch = touch;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 260);
    this.hemi = new THREE.HemisphereLight('#fff', '#888', 1);
    this.sun = new THREE.DirectionalLight('#fff', 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(touch ? 1024 : 2048, touch ? 1024 : 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3.2;
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -13;
    c.right = c.top = 13;
    c.near = 1;
    c.far = 60;
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(240, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() } },
        vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'varying vec3 p; uniform vec3 a,b,c; void main(){ float h = clamp(p.y*1.6+.06,0.,1.); vec3 k = mix(c,b,smoothstep(0.,.22,h)); k = mix(k,a,smoothstep(.18,.9,h)); gl_FragColor = vec4(k,1.);\n#include <colorspace_fragment>\n}',
      }),
    );
    this.scene.add(this.hemi, this.sun, this.sun.target, this.sky);
    this.at = new THREE.Vector3(0, 0, 0);
    this.dist = 40;
    this.pitch = PITCH;
    this.turn = 0;
    this.shift = 0;
    this.lift = 0;
    this.shake = 0;
    this.want = { x: 0, y: 0, z: 0, dist: 32, pitch: PITCH, turn: 0, shift: 0, lift: 0 };
    this.arena = -1;
    this.dpr = Math.min(window.devicePixelRatio || 1, touch ? 1.75 : 2);
    this.slow = 0;
    this.v = new THREE.Vector3();
    this.resize();
  }

  setArena(index) {
    if (index === this.arena) return;
    this.arena = index;
    this.scenery?.dispose();
    const s = buildScenery(index);
    this.scenery = s;
    this.scene.add(s.root);
    const u = this.sky.material.uniforms;
    u.a.value.set(s.sky[0]);
    u.b.value.set(s.sky[1]);
    u.c.value.set(s.sky[2]);
    this.scene.fog = new THREE.Fog(...s.fog);
    this.hemi.color.set(s.hemi.sky);
    this.hemi.groundColor.set(s.hemi.ground);
    this.hemi.intensity = s.hemi.power;
    this.sun.color.set(s.sun.color);
    this.sun.intensity = s.sun.power;
    this.sun.position.set(...s.sun.at).multiplyScalar(1.3);
    this.scene.environment?.dispose();
    this.scene.environment = studio(this.renderer, { ...s.studio, sun: s.sun.color, at: s.sun.at });
    this.scene.environmentIntensity = s.studio.power;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    const portrait = w / h < 1;
    this.camera.aspect = w / h;
    this.baseFov = portrait ? 52 : 36;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  // Frame a set of points. focus is the local player, who must stay in view.
  frame(points, focus, bounds) {
    const portrait = this.w / this.h < 1;
    const tanV = Math.tan((this.camera.fov * Math.PI) / 360);
    const tanH = tanV * this.camera.aspect;
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const p of points) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
    if (!points.length) {
      x0 = z0 = -3;
      x1 = z1 = 3;
    }
    const lim = (v, m) => Math.max(-m, Math.min(m, v));
    let cx = lim((x0 + x1) / 2, bounds.x * 0.75);
    let cz = lim((z0 + z1) / 2, bounds.z * 0.75);
    if (focus) {
      const k = portrait ? 0.75 : 0.22;
      cx += (lim(focus.x, bounds.x) - cx) * k;
      cz += (lim(focus.z, bounds.z) - cz) * k;
    }
    const s = Math.sin(PITCH);
    const c = Math.cos(PITCH);
    const fit = (p, mx, my) => {
      const x = p.x - cx;
      const y = p.y - 0.8;
      const z = p.z - cz;
      const up = y * c - z * s;
      const toward = y * s + z * c;
      return Math.max((Math.abs(x) + mx) / tanH, (Math.abs(up) + my) / tanV) + toward;
    };
    let d = 0;
    for (const p of points) d = Math.max(d, fit(p, 1.5, 1.9));
    const max = portrait ? 23 : 33;
    d = Math.max(portrait ? 12.5 : 11, Math.min(max, d));
    if (focus) d = Math.max(d, Math.min(40, fit(focus, 1.2, 1.5)));
    Object.assign(this.want, { x: cx, y: 0.8, z: cz, dist: d, pitch: PITCH, turn: 0 });
  }

  update(dt, { snap = false } = {}) {
    const k = snap ? 1 : 1 - Math.exp(-dt * 3.2);
    const w = this.want;
    this.at.x += (w.x - this.at.x) * k;
    this.at.y += (w.y - this.at.y) * k;
    this.at.z += (w.z - this.at.z) * k;
    this.dist += (w.dist - this.dist) * k;
    this.pitch += (w.pitch - this.pitch) * k;
    this.turn += (w.turn - this.turn) * k;
    this.shift += (w.shift - this.shift) * k;
    this.lift += (w.lift - this.lift) * k;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    const cp = Math.cos(this.pitch);
    this.camera.position.set(
      this.at.x + Math.sin(this.turn) * cp * this.dist,
      this.at.y + Math.sin(this.pitch) * this.dist,
      this.at.z + Math.cos(this.turn) * cp * this.dist,
    );
    this.camera.lookAt(this.at);
    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.35;
      const t = performance.now() / 1000;
      this.camera.position.x += Math.sin(t * 71) * s;
      this.camera.position.y += Math.sin(t * 83 + 1) * s;
    }
    // Slide the picture to make room for a side panel or thumbs.
    if (Math.abs(this.shift) > 1 || Math.abs(this.lift) > 1) this.camera.setViewOffset(this.w, this.h, -this.shift, this.lift, this.w, this.h);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    this.sky.position.copy(this.camera.position);
    const s = this.scenery;
    if (s) {
      this.sun.position.set(...s.sun.at).multiplyScalar(1.3);
      this.sun.target.position.set(0, 0, 0);
    }
  }

  project(x, y, z) {
    const v = this.v.set(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h, on: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
  }

  render(dt) {
    // Drop resolution on machines that cannot keep up. Resizing empties the
    // canvas, so it has to happen before drawing, not after.
    if (dt > 0 && dt < 0.25) this.slow += ((dt > 1 / 42 ? 1 : 0) - this.slow) * 0.02;
    if (this.slow > 0.6 && this.dpr > 0.7) {
      this.dpr = Math.max(0.7, this.dpr * 0.8);
      this.slow = 0;
      this.resize();
    }
    this.renderer.render(this.scene, this.camera);
  }
}
