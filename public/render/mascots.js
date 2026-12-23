// The fighters: inflatable shop mascots that got loose. The physics supplies five
// points (hips, chest, head, two hands). Everything here is what you see: a fat
// vinyl body that jiggles, eyes with loose pupils, gloves, shoes and costumes.

import * as THREE from '../vendor/three.module.js';
import { LOOKS, RIDE } from '../shared/constants.js';
import { Rope, spline } from './rope.js';
import { Spine, Skin, frame, join, vinyl, painted, paper } from './skin.js';
import { hats, outfits } from './wardrobe.js';

const PI = Math.PI;
const TAU = PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const ease = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// A smooth line through [v, value] pairs.
const line = (pts) => (v) => {
  if (v <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (v <= pts[i][0]) return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * ease(pts[i - 1][0], pts[i][0], v);
  return pts[pts.length - 1][1];
};
// Rounds off the bottom and top of a body.
const cap = (v, b, t) => {
  let k = 1;
  if (v < b) k *= Math.sqrt(Math.max(0, 1 - ((b - v) / b) ** 2));
  if (v > 1 - t) k *= Math.sqrt(Math.max(0, 1 - ((v - 1 + t) / t) ** 2));
  return k;
};
const ROWS = Array.from({ length: 29 }, (_, i) => 0.5 - 0.5 * Math.cos((PI * i) / 28));
const cyl = (a, b, h, n = 20) => new THREE.CylinderGeometry(a, b, h, n);
const ball = (r, w = 18, h = 14) => new THREE.SphereGeometry(r, w, h);
const rng = (seed) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

// ------------------------------------------------------------ printed bodies

const W = 512;
const band = (g, v0, v1, color) => {
  g.fillStyle = color;
  g.fillRect(0, (1 - v1) * W, W, (v1 - v0) * W + 1);
};
function finish(g) {
  // Welded seams down both sides, and a bit of grime low down.
  for (const u of [0.25, 0.75]) {
    g.fillStyle = 'rgba(0,0,0,.16)';
    g.fillRect(u * W - 3, 0, 3, W);
    g.fillStyle = 'rgba(255,255,255,.28)';
    g.fillRect(u * W, 0, 3, W);
  }
  const d = g.createLinearGradient(0, W * 0.78, 0, W);
  d.addColorStop(0, 'rgba(60,20,30,0)');
  d.addColorStop(1, 'rgba(60,20,30,.3)');
  g.fillStyle = d;
  g.fillRect(0, W * 0.78, W, W * 0.22);
}

const flower = () => join([
  ...Array.from({ length: 6 }, (_, i) => [ball(0.085, 12, 8).scale(1, 0.4, 0.62), '#ff6fae', { x: Math.cos((i / 6) * TAU) * 0.1, y: 0.03, z: Math.sin((i / 6) * TAU) * 0.1, ry: (-i / 6) * TAU, rz: 0.35 }]),
  [ball(0.062, 12, 8), '#ffc61a', { y: 0.05 }],
]);

const leaves = () => {
  const parts = [];
  for (let j = 0; j < 3; j++) {
    const n = [8, 6, 4][j];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + j * 0.5;
      const lean = [0.95, 0.55, 0.18][j];
      const h = [0.34, 0.42, 0.46][j];
      parts.push([new THREE.ConeGeometry(0.075, h, 5).scale(1, 1, 0.35).translate(0, h / 2, 0.05), j % 2 ? '#3fae52' : '#2f8f4a', { ry: a, rx: lean, order: 'YXZ' }]);
    }
  }
  return join(parts);
};

const icing = () => {
  // The front of a ring donut, with a wavy edge and sprinkles.
  const R = 0.3;
  const r = 0.187;
  const N = 60;
  const M = 12;
  const pos = [];
  const idx = [];
  const edge = (u) => 1.45 + 0.17 * Math.sin(u * 5 + 1) + 0.1 * Math.sin(u * 9);
  const at = (u, w, lift) => {
    const rr = r + lift;
    const ring = R + Math.cos(w) * 0 + Math.sin(w) * rr;
    return [Math.cos(u) * ring, Math.sin(u) * ring, Math.cos(w) * rr];
  };
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * TAU;
    for (let j = 0; j <= M; j++) {
      const k = (j / M) * 2 - 1;
      pos.push(...at(u, k * edge(u), 0.022 * Math.sqrt(1 - Math.abs(k) ** 5) - 0.002));
      if (i < N && j < M) {
        const a = i * (M + 1) + j;
        idx.push(a, a + M + 1, a + 1, a + 1, a + M + 1, a + M + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const parts = [[new THREE.TorusGeometry(R, r, 18, 44), '#e9b271'], [g, '#ff7fb4']];
  const rand = rng(7);
  for (let i = 0; i < 34; i++) {
    const u = rand() * TAU;
    const w = (rand() - 0.5) * 1.9;
    const [x, y, z] = at(u, w, 0.024);
    // Leave the face clear.
    if (z > 0.1 && Math.abs(x) < 0.33 && ((y > 0.12 && y < 0.42) || (y < -0.18 && Math.abs(x) < 0.2))) continue;
    parts.push([new THREE.CapsuleGeometry(0.013, 0.04, 3, 6), ['#ffffff', '#35b6d8', '#ffc61a', '#7ed04b', '#9a6be0'][i % 5], { x, y, z, rx: rand() * 3, rz: rand() * 3 }]);
  }
  return join(parts);
};

const nightcap = () => {
  const path = new THREE.CatmullRomCurve3([[0, 0.02, 0], [0.02, 0.22, -0.02], [0.14, 0.38, -0.04], [0.32, 0.36, -0.03], [0.43, 0.2, 0]].map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(path, 18, 1, 16);
  const p = g.attributes.position;
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / 17) / 18;
    path.getPointAt(Math.min(1, t), c);
    const r = 0.29 * (1 - t) ** 0.8 + 0.035;
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r * (0.5 + t * 0.5), c.z + (p.getZ(i) - c.z) * r);
  }
  g.computeVertexNormals();
  return join([[g, '#24418f'], [new THREE.TorusGeometry(0.29, 0.065, 10, 26).rotateX(PI / 2), '#ffffff', { y: 0.02 }], [ball(0.085, 14, 10), '#ffffff', { x: 0.44, y: 0.16 }]]);
};

const base = () => join([
  [new THREE.BoxGeometry(0.98, 0.07, 0.98), '#e2530f'], [new THREE.BoxGeometry(0.8, 0.05, 0.8), '#ff6a1f', { y: 0.055 }],
  ...[-1, 1].flatMap((x) => [-1, 1].map((z) => [ball(0.075, 10, 8).scale(1, 0.55, 1), '#c94608', { x: x * 0.44, z: z * 0.44 }])),
]);

// ------------------------------------------------------------- the ten of them
// shape(v, a): radius in metres. eyes, mouth and arms say where those sit.
// top: a piece that a hat replaces. neck: how high clothes may go.

const waffle = (g, y0, y1) => {
  g.save();
  g.beginPath();
  g.rect(0, y0, W, y1 - y0);
  g.clip();
  g.strokeStyle = '#a8672a';
  g.lineWidth = 7;
  for (let i = -14; i < 28; i++) {
    g.beginPath();
    g.moveTo(i * 36.57, y0);
    g.lineTo(i * 36.57 + (y1 - y0), y1);
    g.moveTo(i * 36.57, y1);
    g.lineTo(i * 36.57 + (y1 - y0), y0);
    g.stroke();
  }
  g.restore();
};

const DEFS = [
  { // Dancer: the original, red with bands and streamer hair
    shape: ((r) => (v) => r(v) * cap(v, 0.16, 0.25))(line([[0, 0.36], [0.22, 0.42], [0.52, 0.36], [0.8, 0.36], [1, 0.35]])),
    paint(g) {
      band(g, 0, 1, '#e4281f');
      for (const v of [0.07, 0.2, 0.33]) band(g, v, v + 0.065, '#ffc61a');
    },
    eyes: { v: 0.785, a: 0.4, size: 0.135 }, mouth: { v: 0.6, style: 0, w: 0.4 }, limb: '#e4281f', leg: '#e4281f', shoe: '#ffc61a', cuff: '#ffc61a', hair: true,
  },
  { // Donut: a dough belly with a frosted ring for a head
    shape: ((r) => (v) => r(v) * cap(v, 0.17, 0) * (v > 0.46 ? Math.sqrt(Math.max(0, 1 - ((v - 0.46) / 0.24) ** 2)) : 1))(line([[0, 0.37], [0.2, 0.43], [0.46, 0.33], [1, 0.33]])),
    paint(g) {
      band(g, 0, 1, '#e9b271');
      const r = rng(5);
      for (let i = 0; i < 240; i++) {
        g.fillStyle = r() > 0.5 ? 'rgba(255,235,200,.35)' : 'rgba(150,85,30,.22)';
        g.beginPath();
        g.arc(r() * W, W * 0.3 + r() * W * 0.7, 2 + r() * 7, 0, 7);
        g.fill();
      }
      band(g, 0.26, 0.3, 'rgba(255,240,214,.7)');
    },
    eyes: { v: 0.78, side: 0.2, up: 0.3, fwd: 0.165, size: 0.125 }, mouth: { v: 0.78, up: -0.265, fwd: 0.212, style: 1, w: 0.3 },
    limb: '#e9b271', leg: '#e9b271', shoe: '#ff7fb4', cuff: '#ff7fb4', neck: 0.44, capeTop: 0.48, solids: [{ v: 0.78, up: 0.03, geo: icing, sway: 0.5 }], hat: { v: 0.78, up: 0.5, s: 0.78 },
  },
  { // Cactus
    shape: ((r) => (v, a) => r(v) * cap(v, 0.15, 0.25) * (1 + 0.075 * Math.cos(a * 10) * (1 - 0.8 * ease(0.9, 0.5, Math.abs(a)) * ease(0.48, 0.56, v))))(line([[0, 0.34], [0.3, 0.39], [0.7, 0.37], [1, 0.36]])),
    paint(g) {
      for (let i = 0; i < W; i++) {
        const k = 0.5 + 0.5 * Math.cos(((i / W) * 2 - 1) * PI * 10);
        g.fillStyle = `rgb(${38 + k * 32},${128 + k * 58},${62 + k * 26})`;
        g.fillRect(i, 0, 1, W);
      }
    },
    eyes: { v: 0.765, a: 0.42, size: 0.13 }, mouth: { v: 0.595, style: 0, w: 0.36, out: 0.02 }, limb: '#3fae52', leg: '#338f46', shoe: '#b5562f', cuff: '#ff6fae',
    studs: { geo: () => new THREE.ConeGeometry(0.014, 0.085, 5).rotateX(PI / 2).translate(0, 0, 0.035), color: '#fff6d8', at: Array.from({ length: 40 }, (_, i) => ({ v: 0.09 + ((i * 7) % 8) * 0.115, a: ((i % 10) / 10) * TAU })).filter(({ v, a }) => !(v > 0.45 && Math.cos(a) > 0.6)) },
    top: { v: 1, up: -0.03, geo: flower, sway: 1 },
  },
  { // Pineapple
    shape: ((r) => (v, a) => r(v) * cap(v, 0.15, 0.2) + 0.02 * Math.abs(Math.sin(a * 5 + v * 15) * Math.sin(a * 5 - v * 15)) * (1 - ease(1, 0.55, Math.abs(a)) * ease(0.46, 0.55, v)) * cap(v, 0.1, 0.1))(line([[0, 0.33], [0.26, 0.43], [0.55, 0.43], [0.82, 0.37], [1, 0.32]])),
    paint(g) {
      band(g, 0, 1, '#ffbf1f');
      g.strokeStyle = '#c97a10';
      g.lineWidth = 7;
      const k = 15 / 5 / TAU; // follow the bumps
      for (let i = -16; i < 27; i++) {
        for (const s of [-1, 1]) {
          g.beginPath();
          g.moveTo((i / 10) * W, W);
          g.lineTo(((i / 10) + s * k) * W, 0);
          g.stroke();
        }
      }
      g.fillStyle = '#ffd255';
      g.beginPath();
      g.ellipse(W / 2, W * 0.31, 96, 100, 0, 0, 7);
      g.fill();
    },
    eyes: { v: 0.765, a: 0.4, size: 0.132 }, mouth: { v: 0.6, style: 1, w: 0.34 }, limb: '#ffbf1f', leg: '#e09a12', shoe: '#2f8f4a', cuff: '#2f8f4a', top: { v: 0.985, up: -0.02, geo: leaves, sway: 1 },
  },
  { // Tooth: roots for legs, bumps on top, impeccable bow tie
    shape: ((r) => (v, a) => r(v) * cap(v, 0.1, 0.15) * (1 + 0.055 * Math.cos(a * 4) * ease(0.4, 0.8, v)))(line([[0, 0.3], [0.24, 0.35], [0.52, 0.39], [0.82, 0.45], [1, 0.44]])),
    paint(g) {
      const d = g.createLinearGradient(0, 0, 0, W);
      d.addColorStop(0, '#ffffff');
      d.addColorStop(0.7, '#f1f7fa');
      d.addColorStop(1, '#f6d9c4');
      g.fillStyle = d;
      g.fillRect(0, 0, W, W);
    },
    eyes: { v: 0.77, a: 0.37, size: 0.138 }, mouth: { v: 0.6, style: 0, w: 0.36 }, limb: '#f4f7f8', leg: '#f7e4d4', shoe: '#35b6d8', cuff: '#35b6d8',
    solids: [
      { v: 0.95, geo: () => join([[0.19, 0.17], [-0.19, 0.17], [0.19, -0.17], [-0.19, -0.17]].map(([x, z]) => [ball(0.185, 16, 12), '#ffffff', { x, z, y: 0.0, sy: 0.82 }])) },
      { v: 0.47, out: 0.03, bare: true, geo: () => join([[new THREE.ConeGeometry(0.085, 0.16, 12).rotateZ(PI / 2), '#e4281f', { x: 0.085, sz: 0.5 }], [new THREE.ConeGeometry(0.085, 0.16, 12).rotateZ(-PI / 2), '#e4281f', { x: -0.085, sz: 0.5 }], [ball(0.038, 10, 8), '#b81d15']]), sway: 0.6 },
    ],
    hat: { v: 1, up: -0.05, s: 1.14 },
  },
  { // Pillow: quilted, flat and very tired
    shape: (v, a) => {
      const e = Math.abs(v * 2 - 1);
      const x = 0.47 * (1 + 0.12 * e ** 4) * (e > 0.985 ? 0.97 : 1);
      const z = 0.31 * Math.sqrt(Math.max(0, 1 - e ** 5)) + 0.014;
      return 1 / ((Math.abs(Math.cos(a)) / z) ** 2.6 + (Math.abs(Math.sin(a)) / x) ** 2.6) ** (1 / 2.6);
    },
    paint(g) {
      band(g, 0, 1, '#f7f9ff');
      g.fillStyle = '#3f74e8';
      for (let i = 0; i < 16; i++) g.fillRect((i * W) / 16, 0, W / 34, W);
      g.fillStyle = '#24418f';
      for (const u of [0.25, 0.75]) g.fillRect(u * W - 6, 0, 12, W);
    },
    eyes: { v: 0.75, a: 0.52, size: 0.132, lid: 0.42 }, mouth: { v: 0.585, style: 2, w: 0.34 }, limb: '#3f74e8', leg: '#3f74e8', shoe: '#24418f', cuff: '#24418f', lidColor: '#8fb0ff',
    top: { v: 1, up: -0.04, geo: nightcap, sway: 1.2 }, hat: { v: 1, up: -0.03, s: 0.95 }, arm: 0.95,
  },
  { // Cone: official road equipment
    shape: ((r) => (v) => r(v) * cap(v, 0.03, 0.05))(line([[0, 0.45], [0.06, 0.43], [1, 0.1]].flatMap((p, i, l) => (i < 2 ? [p] : Array.from({ length: 9 }, (_, k) => [0.06 + ((k + 1) / 9) * 0.94, l[1][1] + (p[1] - l[1][1]) * ((k + 1) / 9)]))))),
    paint(g) {
      band(g, 0, 1, '#ff6a1f');
      band(g, 0.17, 0.33, '#ffffff');
      band(g, 0.74, 0.86, '#ffffff');
    },
    eyes: { v: 0.62, a: 0.5, size: 0.125 }, mouth: { v: 0.445, style: 0, w: 0.34 }, limb: '#ff6a1f', leg: '#c94608', shoe: '#33363d', cuff: '#ffffff', neck: 0.35, capeTop: 0.5, arm: 0.86, armV: 0.42,
    solids: [{ v: 0.035, geo: base }], hat: { v: 0.9, up: -0.02, s: 0.66 },
  },
  { // Burger: every layer present
    rows: [0, 0.01, 0.03, 0.06, 0.11, 0.17, 0.225, 0.25, 0.258, 0.266, 0.29, 0.325, 0.345, 0.352, 0.36, 0.385, 0.392, 0.4, 0.425, 0.45, 0.458, 0.466, 0.49, 0.505, 0.512, 0.52, 0.56, 0.63, 0.7, 0.77, 0.84, 0.9, 0.95, 0.98, 1],
    shape: (v, a) => {
      if (v < 0.256) return 0.46 * cap(v, 0.16, 0) * (v > 0.2 ? Math.sqrt(1 - ((v - 0.2) / 0.075) ** 2 * 0.35) : 1);
      if (v < 0.35) return 0.5 - 0.05 * (Math.abs(v - 0.3) / 0.05) ** 3;
      if (v < 0.39) return 0.485 + 0.02 * Math.cos(a * 4);
      if (v < 0.456) return 0.51 + 0.04 * Math.cos(a * 13);
      if (v < 0.51) return 0.47;
      return 0.5 * Math.sqrt(Math.max(0, 1 - ((v - 0.512) / 0.488) ** 2.4));
    },
    paint(g) {
      band(g, 0, 0.256, '#e3a257');
      band(g, 0.256, 0.352, '#6b3718');
      band(g, 0.35, 0.392, '#ffc42e');
      g.fillStyle = '#ffc42e';
      for (let i = 0; i < 6; i++) {
        g.beginPath();
        g.moveTo(((i + 0.1) / 6) * W, (1 - 0.355) * W);
        g.lineTo(((i + 0.9) / 6) * W, (1 - 0.355) * W);
        g.lineTo(((i + 0.5) / 6) * W, (1 - 0.285) * W);
        g.fill();
      }
      band(g, 0.392, 0.458, '#6fc93f');
      band(g, 0.458, 0.51, '#e2382c');
      band(g, 0.51, 1, '#d98f42');
      const d = g.createLinearGradient(0, 0, 0, W * 0.49);
      d.addColorStop(0, 'rgba(120,55,10,.4)');
      d.addColorStop(1, 'rgba(255,220,160,.35)');
      g.fillStyle = d;
      g.fillRect(0, 0, W, W * 0.488);
      const r = rng(9);
      g.fillStyle = '#fff3d3';
      for (let i = 0; i < 70; i++) {
        g.save();
        g.translate(r() * W, W * (0.02 + r() * 0.2));
        g.rotate(r() * 3);
        g.beginPath();
        g.ellipse(0, 0, 8, 4.4, 0, 0, 7);
        g.fill();
        g.restore();
      }
    },
    eyes: { v: 0.755, a: 0.36, size: 0.138 }, mouth: { v: 0.595, style: 1, w: 0.38 }, limb: '#d98f42', leg: '#d98f42', shoe: '#e2382c', cuff: '#6fc93f', neck: 0.36,
    top: { v: 0.99, geo: () => join([[cyl(0.011, 0.011, 0.4, 6), '#d9a867', { y: 0.16 }], [ball(0.066, 12, 10).scale(1, 1.2, 1), '#7a9a2c', { y: 0.09 }], [ball(0.024, 8, 6), '#e4281f', { y: 0.17 }], [new THREE.BoxGeometry(0.21, 0.13, 0.012), '#e4281f', { x: 0.11, y: 0.29 }]]), sway: 1.1 },
  },
  { // Boba: a cup of tea with a fat straw
    rows: [0, 0.008, 0.02, 0.045, 0.1, 0.18, 0.27, 0.36, 0.45, 0.53, 0.61, 0.68, 0.705, 0.712, 0.72, 0.745, 0.752, 0.76, 0.8, 0.85, 0.9, 0.94, 0.97, 0.99, 1],
    shape: (v) => {
      if (v < 0.71) return line([[0, 0.31], [0.35, 0.37], [0.71, 0.42]])(v) * cap(v, 0.05, 0);
      if (v < 0.75) return 0.46;
      return 0.43 * Math.sqrt(Math.max(0, 1 - ((v - 0.75) / 0.25) ** 2.2));
    },
    paint(g) {
      const d = g.createLinearGradient(0, W * 0.29, 0, W);
      d.addColorStop(0, '#cdb0f5');
      d.addColorStop(0.6, '#a87be8');
      d.addColorStop(1, '#8a58d6');
      g.fillStyle = d;
      g.fillRect(0, W * 0.28, W, W * 0.72);
      for (let j = 0; j < 4; j++) {
        for (let i = 0; i < 13; i++) {
          const x = ((i + (j % 2) / 2 + 0.2) * W) / 13;
          const y = W - 22 - j * 27;
          g.fillStyle = '#3a2333';
          g.beginPath();
          g.arc(x, y, 14.5, 0, 7);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,.4)';
          g.beginPath();
          g.arc(x - 5, y - 5, 3.6, 0, 7);
          g.fill();
        }
      }
      band(g, 0.71, 0.752, '#ffffff');
      band(g, 0.75, 1, '#f1e8ff');
    },
    eyes: { v: 0.6, a: 0.4, size: 0.13 }, mouth: { v: 0.435, style: 0, w: 0.36 }, limb: '#a87be8', leg: '#8a58d6', shoe: '#3a2333', cuff: '#ffffff', neck: 0.33, armV: 0.45,
    top: { v: 0.99, geo: () => join(Array.from({ length: 7 }, (_, i) => [cyl(0.062, 0.062, 0.085, 14), i % 2 ? '#ffffff' : '#ff5f9e', { x: 0.05 + i * 0.026, y: -0.06 + i * 0.08, rz: -0.31 }])), sway: 0.9 },
  },
  { // Scoop: waffle cone, one generous scoop
    rows: [0, 0.006, 0.02, 0.06, 0.13, 0.21, 0.3, 0.39, 0.45, 0.47, 0.478, 0.486, 0.5, 0.525, 0.55, 0.6, 0.66, 0.73, 0.8, 0.86, 0.91, 0.95, 0.98, 1],
    shape: (v, a) => {
      if (v < 0.475) return line([[0, 0.25], [0.475, 0.41]])(v) * cap(v, 0.05, 0);
      if (v < 0.53) return 0.5 + 0.035 * Math.cos(a * 7) - 0.03 * Math.abs((v - 0.505) / 0.025) ** 2;
      return 0.485 * Math.sqrt(Math.max(0, 1 - Math.max(0, (v - 0.56) / 0.44) ** 2.2));
    },
    paint(g) {
      band(g, 0, 0.48, '#e0a558');
      waffle(g, W * 0.52, W);
      band(g, 0.476, 1, '#45d1b2');
      const r = rng(31);
      g.fillStyle = '#4a2a1c';
      for (let i = 0; i < 46; i++) {
        const x = r() * W;
        const y = r() * W * 0.47;
        if (Math.abs(x - W / 2) < 92 && y > W * 0.14) continue;
        g.save();
        g.translate(x, y);
        g.rotate(r() * 3);
        g.fillRect(-7, -4, 14, 8);
        g.restore();
      }
    },
    eyes: { v: 0.76, a: 0.38, size: 0.138 }, mouth: { v: 0.6, style: 2, w: 0.34 }, limb: '#45d1b2', leg: '#e0a558', shoe: '#e4281f', cuff: '#ffffff', neck: 0.44,
    top: { v: 0.985, geo: () => join([[ball(0.115, 16, 12), '#d8182a', { y: 0.05 }], [new THREE.TorusGeometry(0.13, 0.012, 6, 12, 1.3), '#5a7a2a', { x: 0.13, y: 0.13, rz: 1.9 }], [cyl(0.042, 0.042, 0.42, 10), '#c98a45', { x: -0.17, y: 0.1, rz: 0.42 }]]), sway: 0.7 },
  },
];

// ------------------------------------------------------------------- mouths

const CELL = [256, 160];
let mouths = null;
function mouthSheet() {
  if (mouths) return mouths;
  mouths = paper(CELL[0] * 4, CELL[1] * 3, (g) => {
    const dark = '#231318';
    const pink = '#ff6f86';
    for (let row = 0; row < 3; row++) {
      for (let c = 0; c < 4; c++) {
        g.save();
        g.translate(c * 256 + 128, row * 160 + 80);
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.strokeStyle = dark;
        const open = (draw, tongue, teeth) => {
          g.fillStyle = dark;
          g.beginPath();
          draw();
          g.closePath();
          g.fill();
          g.save();
          g.clip();
          g.fillStyle = pink;
          g.beginPath();
          g.ellipse(tongue[0], tongue[1], tongue[2], tongue[3], 0, 0, 7);
          g.fill();
          g.fillStyle = '#fff';
          for (const t of teeth) g.fillRect(...t);
          g.restore();
          g.lineWidth = 9;
          g.beginPath();
          draw();
          g.closePath();
          g.stroke();
        };
        if (c === 0 && row === 0) { // delighted
          open(() => {
            g.moveTo(-98, -46);
            g.quadraticCurveTo(0, -22, 98, -46);
            g.quadraticCurveTo(86, 66, 0, 66);
            g.quadraticCurveTo(-86, 66, -98, -46);
          }, [0, 62, 52, 28], [[-78, -50, 156, 34]]);
        } else if (c === 0 && row === 1) { // dim, two front teeth
          g.lineWidth = 13;
          g.beginPath();
          g.moveTo(-72, -18);
          g.quadraticCurveTo(0, 36, 72, -18);
          g.stroke();
          g.fillStyle = '#fff';
          g.lineWidth = 7;
          for (const x of [-27, 1]) {
            g.beginPath();
            g.roundRect(x, 8, 26, 34, 5);
            g.fill();
            g.stroke();
          }
        } else if (c === 0) { // snoozing
          open(() => g.ellipse(0, 0, 27, 23, 0, 0, 7), [0, 18, 17, 9], []);
        } else if (c === 1) { // yelling
          open(() => {
            g.moveTo(-70, -58);
            g.quadraticCurveTo(0, -78, 70, -58);
            g.quadraticCurveTo(92, 66, 0, 70);
            g.quadraticCurveTo(-92, 66, -70, -58);
          }, [0, 56, 48, 27], [[-52, -72, 104, 27], [-24, 58, 48, 22]]);
        } else if (c === 2) { // ouch
          open(() => {
            g.moveTo(-88, -24);
            g.quadraticCurveTo(-44, -46, 0, -26);
            g.quadraticCurveTo(44, -6, 88, -32);
            g.lineTo(84, 26);
            g.quadraticCurveTo(44, 46, 0, 28);
            g.quadraticCurveTo(-44, 10, -84, 34);
          }, [0, 0, 1, 1], [[-100, -50, 200, 100]]);
          g.lineWidth = 6;
          for (let x = -56; x <= 56; x += 28) {
            g.beginPath();
            g.moveTo(x, -34);
            g.lineTo(x, 34);
            g.stroke();
          }
          g.beginPath();
          g.moveTo(-86, 4);
          g.quadraticCurveTo(-42, -16, 0, 1);
          g.quadraticCurveTo(44, 19, 86, -4);
          g.stroke();
        } else { // flat out
          g.lineWidth = 13;
          g.beginPath();
          g.moveTo(-74, 0);
          g.quadraticCurveTo(-38, -32, 0, -2);
          g.quadraticCurveTo(38, 26, 74, -8);
          g.stroke();
          g.fillStyle = pink;
          g.lineWidth = 8;
          g.beginPath();
          g.moveTo(8, 4);
          g.quadraticCurveTo(4, 70, 34, 70);
          g.quadraticCurveTo(62, 68, 54, 8);
          g.closePath();
          g.fill();
          g.stroke();
        }
        g.restore();
      }
    }
  });
  return mouths;
}

// ------------------------------------------------------------- shared pieces

const bank = new Map();
const keep = (key, make) => {
  if (!bank.has(key)) bank.set(key, make());
  return bank.get(key);
};
const bodyMat = (id) => keep(`body${id}`, () => vinyl({ map: paper(W, W, (g) => {
  DEFS[id].paint(g);
  finish(g);
}) }));
const solidMat = (metal) => keep(metal ? 'metal' : 'solid', () => (metal ? painted({ metalness: 0.75, roughness: 0.28, clearcoat: 0 }) : painted({ side: THREE.DoubleSide })));
const gloveGeo = (cuff) => keep(`glove${cuff}`, () => join([
  [ball(0.155, 18, 14).scale(1, 1.02, 0.86), '#ffffff', { y: 0.05 }], [new THREE.CapsuleGeometry(0.052, 0.08, 4, 10), '#ffffff', { x: 0.13, y: 0.03, z: 0.06, rz: -0.75 }],
  [new THREE.TorusGeometry(0.098, 0.04, 10, 20).rotateX(PI / 2), cuff, { y: -0.09 }],
  ...[-0.05, 0, 0.05].map((x) => [new THREE.CapsuleGeometry(0.008, 0.06, 2, 6), '#c9ced3', { x, y: 0.06, z: -0.131 }]),
]));
const shoeGeo = (color) => keep(`shoe${color}`, () => join([
  [ball(0.165, 18, 12).scale(0.98, 0.74, 1.35), color, { y: 0.035, z: 0.055 }], [ball(0.175, 18, 10).scale(1, 0.32, 1.38), '#ffffff', { y: -0.055, z: 0.055 }],
  [new THREE.TorusGeometry(0.105, 0.035, 8, 18).rotateX(PI / 2), '#ffffff', { y: 0.125, z: -0.045 }],
  ...[0, 1].map((i) => [new THREE.CapsuleGeometry(0.012, 0.11, 2, 6).rotateZ(PI / 2), '#ffffff', { y: 0.152 - i * 0.022, z: 0.08 + i * 0.055, rx: 0.5 }]),
]));
const eyeGeo = () => keep('eye', () => join([[ball(1, 24, 16).scale(1, 1, 0.5), '#ffffff'], [new THREE.TorusGeometry(0.99, 0.1, 8, 28), '#23262e']]));
const pupilGeo = () => keep('pupil', () => join([[ball(1, 18, 12).scale(1, 1, 0.34), '#141419'], [ball(0.27, 10, 8).scale(1, 1, 0.4), '#ffffff', { x: 0.34, y: 0.38, z: 0.26 }]]));
const lidGeo = () => keep('lid', () => new THREE.SphereGeometry(1.1, 22, 10, 0, TAU, 0, PI / 2).scale(1, 1, 1));
const valveGeo = () => keep('valve', () => join([[cyl(0.062, 0.075, 0.03, 16).rotateX(PI / 2), '#ffffff'], [cyl(0.034, 0.04, 0.08, 12).rotateX(PI / 2), '#e8edf0', { z: 0.045 }], [cyl(0.045, 0.045, 0.03, 12).rotateX(PI / 2), '#e4281f', { z: 0.095 }]]));

// Several soft tubes in one mesh: both arms and both legs.
class Limbs {
  constructor(colors, rings, segs) {
    this.rings = rings;
    this.segs = segs;
    const each = (rings + 1) * (segs + 1);
    const n = each * colors.length;
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    const rgb = new Float32Array(n * 3);
    const index = [];
    const c = new THREE.Color();
    colors.forEach((color, t) => {
      c.set(color);
      for (let i = 0; i <= rings; i++) {
        for (let j = 0; j <= segs; j++) {
          const k = t * each + i * (segs + 1) + j;
          rgb.set([c.r, c.g, c.b], k * 3);
          if (i < rings && j < segs) index.push(k, k + 1, k + segs + 1, k + 1, k + segs + 2, k + segs + 1);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, keep('limb', () => painted()));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.path = Array.from({ length: rings + 1 }, () => new THREE.Vector3());
    this.t = new THREE.Vector3();
    this.f = new THREE.Vector3();
    this.s = new THREE.Vector3();
  }

  // Skin tube number n over this.path.
  tube(n, radius, ref) {
    const { rings, segs, path, pos, nor, t, f, s } = this;
    let k = n * (rings + 1) * (segs + 1) * 3;
    f.copy(ref);
    for (let i = 0; i <= rings; i++) {
      t.subVectors(path[Math.min(rings, i + 1)], path[Math.max(0, i - 1)]).normalize();
      f.addScaledVector(t, -f.dot(t));
      if (f.lengthSq() < 1e-4) f.set(t.y, -t.x, 0.01);
      f.normalize();
      s.crossVectors(t, f);
      const r = radius(i / rings);
      const c = path[i];
      for (let j = 0; j <= segs; j++) {
        const a = (j / segs) * TAU;
        const cs = Math.cos(a);
        const sn = Math.sin(a);
        const x = f.x * cs + s.x * sn;
        const y = f.y * cs + s.y * sn;
        const z = f.z * cs + s.z * sn;
        nor[k] = x;
        pos[k++] = c.x + x * r;
        nor[k] = y;
        pos[k++] = c.y + y * r;
        nor[k] = z;
        pos[k++] = c.z + z * r;
      }
    }
  }

  done() {
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
}

const HAIR = 11;
const HAIR_POINTS = 5;

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const P = new THREE.Vector3();
const M = new THREE.Matrix4();
const N = new THREE.Matrix4();
const E = new THREE.Euler();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const FR = frame();

export class Mascot {
  constructor(lookId, hat = 0, outfit = 0) {
    this.lookId = lookId;
    const def = DEFS[lookId];
    this.def = def;
    this.group = new THREE.Group();
    this.time = Math.random() * 100;
    this.seed = Math.random() * 100;
    this.p = Array.from({ length: 5 }, () => new THREE.Vector3());
    this.last = Array.from({ length: 5 }, () => new THREE.Vector3());
    this.vel = new THREE.Vector3();
    this.headVel = new THREE.Vector3();
    this.headAcc = new THREE.Vector3();
    this.placed = false;
    this.puff = 1;
    this.sunk = 0;
    this.fatness = 0; // belly spring
    this.fatVel = 0;
    this.ripples = [];
    this.spine = new Spine();
    this.up = new THREE.Vector3(0, 1, 0);
    this.wind = new THREE.Vector3();
    this.valve = new THREE.Vector3();
    this.neck = def.neck ?? 0.5;

    this.body = new Skin({ rows: def.rows || ROWS, segs: 26, shape: def.shape, material: bodyMat(lookId) });
    this.group.add(this.body.mesh);

    const wear = outfits[outfit]?.({ body: def, neck: this.neck });
    this.clothes = (wear?.skins || []).map((k) => {
      const skin = new Skin({
        rows: k.rows, segs: k.segs, a0: k.a0, a1: k.a1, uv: k.uv, rigid: k.rigid ?? null, shape: (v, a) => def.shape(v, wrapAngle(a)) + k.off(v, a),
        material: vinyl({ map: k.map || null, color: k.color || '#ffffff', side: k.both ? THREE.DoubleSide : THREE.FrontSide, roughness: k.rough, clearcoat: k.rough < 0.4 ? 0.6 : 0 }),
      });
      this.group.add(skin.mesh);
      return { skin, drop: k.drop || null, flap: k.flap || null };
    });

    const arm = wear?.sleeve || def.limb;
    const leg = wear?.legs || def.leg;
    this.limbs = new Limbs([arm, arm, leg, leg], 9, 10);
    this.group.add(this.limbs.mesh);
    this.armRopes = [new Rope(6, 0.74), new Rope(6, 0.74)];
    this.feet = [new THREE.Vector3(), new THREE.Vector3()];
    this.stride = 0;
    this.fist = [1, 1];

    this.gloves = this.pair(gloveGeo(def.cuff), solidMat());
    this.shoes = this.pair(shoeGeo(def.shoe), solidMat());
    this.whites = this.pair(eyeGeo(), keep('eyeMat', () => painted({ roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06 })), false);
    this.pupils = this.pair(pupilGeo(), keep('pupilMat', () => painted({ roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 })), false);
    this.lids = this.pair(lidGeo(), keep(`lid${lookId}`, () => vinyl({ color: def.lidColor || def.limb, side: THREE.DoubleSide })), false);
    this.look = [0, 1].map(() => ({ x: 0, y: -0.2, vx: 0, vy: 0 }));
    this.lid = 0;
    this.blink = 1 + Math.random() * 4;
    this.wide = 1;

    // Mouth: a little curved sticker. Its picture changes with the mood.
    const w = def.mouth.w;
    const h = (w * CELL[1]) / CELL[0];
    const R = def.mouth.fwd ? 1.2 : def.shape(def.mouth.v, 0) * 1.03;
    const mg = new THREE.PlaneGeometry(w, h, 10, 2);
    const mp = mg.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      const a = mp.getX(i) / R;
      mp.setXYZ(i, Math.sin(a) * R, mp.getY(i), (Math.cos(a) - 1) * R);
    }
    mg.computeVertexNormals();
    this.mouthUv = mg.attributes.uv.array.slice();
    this.mouth = new THREE.Mesh(mg, keep('mouth', () => new THREE.MeshStandardMaterial({ map: mouthSheet(), transparent: true, alphaTest: 0.3, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })));
    this.mouth.matrixAutoUpdate = false;
    this.mouth.frustumCulled = false;
    this.group.add(this.mouth);
    this.mood = -1;
    this.setMood(0);

    // Solid extras: things on the body, on the clothes, and one thing on top.
    this.solids = [];
    const add = (s, material) => {
      const m = new THREE.Mesh(s.geometry, material);
      m.matrixAutoUpdate = false;
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
      const o = { ...s, mesh: m, lx: 0, lz: 0, vx: 0, vz: 0 };
      this.solids.push(o);
      return o;
    };
    (def.solids || []).forEach((s, i) => {
      if (!(s.bare && outfit)) add({ ...s, geometry: keep(`solid${lookId}.${i}`, s.geo) }, solidMat());
    });
    (wear?.solids || []).forEach((s) => add({ ...s, geometry: s.geo, own: true }, solidMat()));
    add({ v: 0.36, a: PI, geometry: valveGeo(), valve: true }, solidMat());
    if (hat) {
      const made = keep(`hat${hat}`, hats[hat]);
      const at = { v: 1, up: -0.075, s: 1, ...def.hat };
      add({ ...at, geometry: made.geo, sway: (made.wobble || 1) * 0.8 }, solidMat(made.metal));
      if (made.spin) this.prop = add({ ...at, geometry: made.spin.geo, sway: (made.wobble || 1) * 0.8, lift: made.spin.y, turn: true }, solidMat());
    } else if (def.top) add({ ...def.top, geometry: keep(`top${lookId}`, def.top.geo) }, solidMat());

    if (def.studs) {
      const { geo, color, at } = def.studs;
      this.studs = new THREE.InstancedMesh(keep(`stud${lookId}`, geo), keep(`stud${color}`, () => vinyl({ color, clearcoat: 0 })), at.length);
      this.studs.frustumCulled = false;
      this.group.add(this.studs);
    }
    if (def.hair && !hat) this.growHair();
  }

  pair(geometry, material, shadow = true) {
    const m = new THREE.InstancedMesh(geometry, material, 2);
    m.frustumCulled = false;
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    this.group.add(m);
    return m;
  }

  setMood(mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    const uv = this.mouth.geometry.attributes.uv;
    const row = this.def.mouth.style;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (this.mouthUv[i * 2] + mood) / 4, (this.mouthUv[i * 2 + 1] + 2 - row) / 3);
    uv.needsUpdate = true;
  }

  // Something hit us at (x, y, z), this hard. Sends a wave through the vinyl.
  jolt(x, y, z, power) {
    let v = 0.5;
    let best = Infinity;
    for (let i = 0; i <= 10; i++) {
      this.spine.at(FR, i / 10);
      const d = FR.c.distanceToSquared(P.set(x, y, z));
      if (d < best) {
        best = d;
        v = i / 10;
      }
    }
    this.spine.at(FR, v);
    P.sub(FR.c);
    this.ripples.push({ v, cs: P.dot(FR.f), sn: P.dot(FR.s), amp: Math.min(0.13, 0.035 + power * 0.0045), t: 0 });
    const r = this.ripples[this.ripples.length - 1];
    const l = Math.hypot(r.cs, r.sn) || 1;
    r.cs /= l;
    r.sn /= l;
    if (this.ripples.length > 3) this.ripples.shift();
    this.fatVel += power * 0.1;
    for (const e of this.look) {
      e.vx += (Math.random() - 0.5) * 26;
      e.vy += Math.random() * 16;
    }
    this.wide = 1.28;
  }

  // Put X, Y, Z and P at an anchor on the body.
  anchor(o, flipA = 1) {
    const f = this.spine.at(FR, o.v);
    if (o.fwd !== undefined || o.side !== undefined) {
      P.copy(f.c).addScaledVector(f.s, (o.side || 0) * flipA).addScaledVector(f.f, o.fwd || 0);
      Z.copy(f.f);
    } else if (o.a !== undefined || o.out !== undefined) {
      const a = (o.a || 0) * flipA;
      Z.copy(f.f).multiplyScalar(Math.cos(a)).addScaledVector(f.s, Math.sin(a)).normalize();
      P.copy(f.c).addScaledVector(Z, this.def.shape(o.v, a) * this.fat(o.v) + (o.out || 0));
    } else {
      P.copy(f.c);
      Z.copy(f.f);
    }
    Y.copy(f.t);
    X.crossVectors(Y, Z).normalize();
    Z.crossVectors(X, Y).normalize();
    P.addScaledVector(Y, (o.up || 0) * (0.5 + 0.5 * this.puff));
  }

  // s: { pos, yaw, air, limp, ko, stun, held, grounded, act, hand, actT, dancing }
  // floor: height of the floor under the hips, or null over nothing.
  update(dt, s, floor) {
    dt = clamp(dt, 0.0005, 0.05);
    this.time += dt;
    const t = this.time;
    const { p, last, def, spine } = this;
    for (let i = 0; i < 5; i++) p[i].set(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]);
    const jumped = !this.placed || p[0].distanceToSquared(last[0]) > 9;
    if (jumped) {
      for (let i = 0; i < 5; i++) last[i].copy(p[i]);
      for (const r of [...this.armRopes, ...(this.hair || [])]) r.fresh = true;
      this.vel.set(0, 0, 0);
      this.headVel.set(0, 0, 0);
    }
    const vy = this.vel.y;
    this.vel.lerp(A.subVectors(p[0], last[0]).divideScalar(dt), 1 - Math.exp(-dt * 26));
    B.copy(this.headVel);
    this.headVel.lerp(A.subVectors(p[2], last[2]).divideScalar(dt), 1 - Math.exp(-dt * 22));
    A.subVectors(this.headVel, B).divideScalar(dt);
    if (A.lengthSq() > 8100) A.setLength(90);
    this.headAcc.lerp(A, 1 - Math.exp(-dt * 30));

    // ---- how full, how squashed
    const want = s.ko ? 0.36 : 0.8 + (0.2 * s.air) / 100;
    this.puff += (want - this.puff) * (1 - Math.exp(-dt * (s.ko ? 5 : 8)));
    const slack = 1 - this.puff;
    const land = clamp(this.vel.y - vy, -4, 6);
    if (vy < -1.5 && land > 0) this.fatVel += land * 0.85;
    else if (land > 0 && this.vel.y > 2) this.fatVel -= land * 0.3;
    this.fatVel += (-this.fatness * 250 - this.fatVel * 9) * dt;
    this.fatness = clamp(this.fatness + this.fatVel * dt, -0.16, 0.32);
    for (const r of this.ripples) r.t += dt;
    if (this.ripples.length && this.ripples[0].t > 0.8) this.ripples.shift();

    // A flat mascot sinks to the floor, because there is less of it.
    const low = floor !== null && p[0].y - floor < 0.75 && (s.ko || s.limp) ? slack * 0.3 : 0;
    this.sunk += (low - this.sunk) * (1 - Math.exp(-dt * 9));

    // ---- spine
    const [hips, chest, head] = p;
    const up = this.up.subVectors(head, chest).normalize();
    const down = B.subVectors(hips, chest).normalize();
    const tall = (1 - this.fatness * 0.55) * (1 - slack * 0.25);
    spine.pts[0].copy(hips).addScaledVector(down, 0.31 * tall);
    spine.pts[1].copy(hips);
    spine.pts[2].copy(chest);
    spine.pts[3].copy(head);
    spine.pts[4].copy(head).addScaledVector(up, 0.34 * tall);
    for (const q of spine.pts) q.y -= this.sunk;
    const fx = Math.sin(s.yaw);
    const fz = Math.cos(s.yaw);
    spine.bend(A.set(fx, 0, fz));

    // ---- skins
    const { ripples, seed } = this;
    const crumple = Math.max(0, slack - 0.22) * 0.13;
    const extra = ripples.length || crumple > 0.002 ? (v, a, cs, sn) => {
      let r = 0;
      for (const w of ripples) {
        const d = (v - w.v) / 0.19;
        const spread = Math.max(0, 0.35 + 0.65 * (cs * w.cs + sn * w.sn));
        r += -w.amp * Math.cos(w.t * 34 - Math.abs(d) * 1.6) * Math.exp(-d * d * 0.6 - w.t * 6) * spread;
      }
      if (crumple > 0.002) r += crumple * Math.sin(a * 5 + v * 17 + seed) * Math.sin(a * 3 - v * 23 + seed * 2);
      return r;
    } : null;
    this.fat = (v) => (0.36 + 0.64 * this.puff) * (1 + this.fatness * (0.3 + 0.9 * Math.sin(PI * clamp(v, 0, 1)))) + Math.sin(t * 2.4 + v * 5) * 0.006;
    this.body.wrap(spine, this.fat, extra);
    const speed = Math.hypot(this.vel.x, this.vel.z);
    for (const c of this.clothes) {
      if (c.flap) {
        const gust = 0.35 + Math.min(1.2, speed * 0.22 + Math.max(0, -this.vel.y) * 0.12);
        c.skin.wrap(spine, this.fat, (v, a, cs, sn) => {
          const k = c.flap(v);
          return (extra ? extra(v, a, cs, sn) : 0) + k * gust * 0.17 + Math.sin(t * 9 - v * 9 + a * 2.4) * 0.055 * k * gust;
        });
      } else c.skin.wrap(spine, this.fat, extra, c.drop);
    }

    // ---- solids that wobble
    for (const o of this.solids) {
      this.anchor(o);
      let rx = 0;
      let rz = 0;
      if (o.sway) {
        o.vx += (-o.lx * 150 - o.vx * 8 + this.headAcc.dot(X) * 0.8 * o.sway) * dt;
        o.vz += (-o.lz * 150 - o.vz * 8 + this.headAcc.dot(Z) * 0.8 * o.sway) * dt;
        o.lx = clamp(o.lx + o.vx * dt, -0.7, 0.7);
        o.lz = clamp(o.lz + o.vz * dt, -0.7, 0.7);
        rz = o.lx;
        rx = -o.lz;
      }
      M.makeBasis(X, Y, Z).setPosition(P);
      const size = (o.s || 1) * (0.62 + 0.38 * this.puff);
      N.compose(S.set(0, 0, 0), Q.setFromEuler(E.set(rx, 0, rz)), S.clone().setScalar(size));
      M.multiply(N);
      if (o.turn) {
        N.makeRotationY(t * (6 + speed * 7 + Math.abs(this.vel.y) * 5));
        N.setPosition(0, o.lift, 0);
        M.multiply(N);
      }
      o.mesh.matrix.copy(M);
      if (o.valve) this.valve.copy(P);
    }
    if (this.studs) {
      def.studs.at.forEach((o, i) => {
        this.anchor({ v: o.v, a: o.a, out: 0 });
        this.studs.setMatrixAt(i, M.makeBasis(X, Y, Z).setPosition(P));
      });
      this.studs.instanceMatrix.needsUpdate = true;
    }

    this.face(dt, s);
    this.reach(dt, s, fx, fz);
    this.walk(dt, s, floor, fx, fz, speed, jumped);
    this.limbs.done();
    if (this.hair) this.blowHair(dt, s);
    for (let i = 0; i < 5; i++) last[i].copy(p[i]);
    this.placed = true;
  }

  face(dt, s) {
    const { def, time: t } = this;
    const fighting = (s.act && s.actT < 0.3) || s.act === 4;
    this.setMood(s.ko || s.dizzy ? 3 : s.held || (s.limp && Math.sin(t * 9 + this.seed) > 0) ? 1 : s.stun || s.limp ? 2 : fighting || s.hoist > 0.4 ? 1 : 0);
    this.anchor({ out: 0.012, ...def.mouth, ...(def.mouth.fwd !== undefined ? {} : { a: 0 }) });
    const open = this.mood === 1 ? 1 + Math.sin(t * 38) * 0.06 : 1;
    M.makeBasis(X, Y, Z).setPosition(P);
    M.scale(S.setScalar(open * (0.6 + 0.4 * this.puff)));
    this.mouth.matrix.copy(M);

    // Lids: a resting droop, blinks, and heavy when flat.
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.5 + Math.random() * 4;
    const rest = def.eyes.lid || 0;
    const lid = s.ko ? 0.52 : this.blink < 0 ? 1 : s.stun || s.limp || s.held ? 0 : rest;
    this.lid += (lid - this.lid) * (1 - Math.exp(-dt * 34));
    this.wide += ((s.held || s.limp ? 1.16 : 1) - this.wide) * (1 - Math.exp(-dt * 7));

    const e = def.eyes;
    const size = e.size * this.wide * (0.62 + 0.38 * this.puff);
    const pr = 0.46;
    for (let i = 0; i < 2; i++) {
      this.anchor(e, i ? -1 : 1);
      // Loose pupils: gravity and every knock throw them about inside the eye.
      const w = this.look[i];
      const free = s.ko || s.limp || s.held ? 1 : 0.4;
      const pull = s.ko || s.limp ? 0 : 60;
      w.vx += (-this.headAcc.dot(X) * 0.9 - X.y * 60 * free + (0.0 - w.x) * pull - w.vx * 3.2) * dt;
      w.vy += (-this.headAcc.dot(Y) * 0.9 - Y.y * 60 * free + (0.12 - w.y) * pull - w.vy * 3.2) * dt;
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      if (s.dizzy && !s.ko) {
        // Round and round, one eye each way.
        w.x = Math.cos(this.time * 11) * 0.4 * (i ? 1 : -1);
        w.y = Math.sin(this.time * 11) * 0.4;
      }
      const d = Math.hypot(w.x, w.y);
      const max = 1 - pr - 0.05;
      if (d > max) {
        const nx = w.x / d;
        const ny = w.y / d;
        w.x = nx * max;
        w.y = ny * max;
        const into = w.vx * nx + w.vy * ny;
        if (into > 0) {
          w.vx -= nx * into * 1.6;
          w.vy -= ny * into * 1.6;
        }
      }
      M.makeBasis(X, Y, Z).setPosition(P);
      M.scale(S.set(size, size, size));
      this.whites.setMatrixAt(i, M);
      N.compose(P.set(w.x, w.y, 0.5 * Math.sqrt(Math.max(0, 1 - w.x * w.x - w.y * w.y)) - 0.05), Q.setFromEuler(E.set(-w.y * 0.5, w.x * 0.5, 0)), S.setScalar(pr));
      this.pupils.setMatrixAt(i, N.premultiply(M));
      N.compose(P.set(0, 0, 0), Q.setFromEuler(E.set(-PI / 2 + PI * this.lid, 0, 0)), S.set(1, 1, 1));
      N.premultiply(new THREE.Matrix4().makeScale(1, 1, 0.56)).premultiply(M);
      this.lids.setMatrixAt(i, N);
    }
    this.lids.visible = this.lid > 0.06;
    this.whites.instanceMatrix.needsUpdate = this.pupils.instanceMatrix.needsUpdate = this.lids.instanceMatrix.needsUpdate = true;
  }

  // Arms: ropes from shoulder to glove, with a bit of air in them.
  reach(dt, s, fx, fz) {
    const { time: t, limbs, puff } = this;
    const lively = s.ko ? 0 : s.limp ? 0.3 : 1;
    for (let i = 0; i < 2; i++) {
      const hand = A.copy(this.p[3 + i]);
      hand.y -= this.sunk;
      this.anchor({ v: this.def.armV ?? 0.53, a: PI / 2, out: -0.09 }, i ? -1 : 1);
      const seed = this.seed + i * 7;
      const reach = P.distanceTo(hand);
      this.wind.set(0, s.ko ? -22 : 5 * lively, 0);
      const rope = this.armRopes[i];
      rope.step(dt, P, hand, this.wind, 0.9, Math.max(0.66, reach * 1.03), lively ? (k, axis) => Math.sin(t * 8 + k * 1.3 + seed + axis * 2) * 9 * lively : null);
      for (let k = 0; k <= limbs.rings; k++) spline(limbs.path[k], rope.p, k / limbs.rings);
      limbs.tube(i, (v) => (0.118 - 0.026 * v + Math.sin(v * PI) * 0.008) * (0.5 + 0.5 * puff), B.set(0.3, 1, 0.2));

      const swing = s.act === 1 && s.hand === i && s.actT > 0.02 && s.actT < 0.25;
      const winding = s.act === 4 && s.hand === i;
      const walloping = s.act === 5 && s.hand === i && s.actT < 0.3;
      const size = walloping ? 2.5 : winding ? 1.15 + 1.05 * (s.charge || 0) : swing ? 1.7 : 1;
      this.fist[i] += (size - this.fist[i]) * (1 - Math.exp(-dt * 30));
      Y.subVectors(rope.p[5], rope.p[4]).normalize();
      X.set(fz * (i ? -1 : 1), 0, -fx * (i ? -1 : 1));
      Z.crossVectors(X, Y);
      if (Z.lengthSq() < 1e-3) Z.set(fx, 0, fz);
      Z.normalize();
      X.crossVectors(Y, Z).normalize();
      M.makeBasis(X, Y, Z).setPosition(hand);
      M.scale(S.setScalar(this.fist[i] * (0.62 + 0.38 * puff)));
      this.gloves.setMatrixAt(i, M);
    }
    this.gloves.instanceMatrix.needsUpdate = true;
  }

  // Short legs doing their best.
  walk(dt, s, floor, fx, fz, speed, jumped) {
    const { limbs, puff } = this;
    const hips = P.copy(this.spine.pts[1]).clone();
    const down = B.subVectors(this.spine.pts[0], this.spine.pts[1]).normalize().clone();
    const walking = s.grounded && !s.limp && !s.held && floor !== null;
    this.stride += speed * dt * 5;
    const run = Math.min(1, speed / 4);
    const rx = fz;
    const rz = -fx;
    for (let i = 0; i < 2; i++) {
      const sg = i ? -1 : 1;
      const foot = this.feet[i];
      const ph = this.stride + i * PI;
      const wide = 0.2;
      if (walking) {
        const dx = speed > 0.3 ? this.vel.x / speed : fx;
        const dz = speed > 0.3 ? this.vel.z / speed : fz;
        const step = Math.sin(ph) * 0.3 * run;
        const lift = Math.max(0, Math.cos(ph)) * 0.27 * run + (s.dancing ? Math.max(0, Math.sin(this.time * 7.2 + i * PI)) * 0.13 : 0);
        A.set(hips.x + rx * sg * wide + dx * step, floor + 0.11 + lift, hips.z + rz * sg * wide + dz * step);
        foot.lerp(A, jumped ? 1 : 1 - Math.exp(-dt * 30));
      } else {
        const kick = s.act === 2;
        if (kick) A.set(hips.x + fx * 0.62 + rx * sg * 0.13, hips.y - 0.04 + sg * 0.05, hips.z + fz * 0.62 + rz * sg * 0.13);
        else {
          const wave = Math.sin(this.time * 12 + i * 2.6) * 0.13;
          A.copy(hips).addScaledVector(down, 0.5);
          A.x += rx * sg * wide + fx * wave;
          A.z += rz * sg * wide + fz * wave;
        }
        foot.lerp(A, jumped ? 1 : 1 - Math.exp(-dt * (kick ? 32 : 16)));
        if (floor !== null && foot.y < floor + 0.1 && hips.y > floor) foot.y = floor + 0.1;
      }
      A.subVectors(foot, hips);
      const len = A.length();
      if (len > RIDE + 0.14) foot.copy(hips).addScaledVector(A, (RIDE + 0.14) / len);
      const hx = hips.x + rx * sg * 0.17 + down.x * 0.16;
      const hy = hips.y + down.y * 0.16;
      const hz = hips.z + rz * sg * 0.17 + down.z * 0.16;
      const bend = Math.max(0, 0.42 - Math.hypot(foot.x - hx, foot.y - hy, foot.z - hz)) * 0.7;
      for (let k = 0; k <= limbs.rings; k++) {
        const v = k / limbs.rings;
        const arc = Math.sin(v * PI) * bend;
        limbs.path[k].set(hx + (foot.x - hx) * v + fx * arc, hy + (foot.y + 0.05 - hy) * v, hz + (foot.z - hz) * v + fz * arc);
      }
      limbs.tube(2 + i, (v) => (0.15 - 0.03 * v) * (0.5 + 0.5 * puff), A.set(fx, 0.1, fz));
      E.set(walking ? Math.max(-0.2, -Math.sin(ph)) * 0.6 * run : 0.55, s.yaw + sg * 0.22, 0, 'YXZ');
      M.compose(foot, Q.setFromEuler(E), S.setScalar(0.75 + 0.25 * puff));
      this.shoes.setMatrixAt(i, M);
    }
    this.shoes.instanceMatrix.needsUpdate = true;
  }

  // Streamers blown up out of the head. Only the dancer has them.
  growHair() {
    this.hair = Array.from({ length: HAIR }, () => new Rope(HAIR_POINTS, 0.46));
    const verts = HAIR * HAIR_POINTS * 2;
    const g = new THREE.BufferGeometry();
    const index = [];
    const rgb = new Float32Array(verts * 3);
    const c = new THREE.Color();
    for (let r = 0; r < HAIR; r++) {
      c.set(r % 2 ? '#ffc61a' : '#ff8a1f');
      for (let i = 0; i < HAIR_POINTS; i++) {
        const k = (r * HAIR_POINTS + i) * 2;
        rgb.set([c.r, c.g, c.b, c.r, c.g, c.b], k * 3);
        if (i < HAIR_POINTS - 1) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    g.setIndex(index);
    this.hairMesh = new THREE.Mesh(g, solidMat());
    this.hairMesh.frustumCulled = false;
    this.hairMesh.castShadow = true;
    this.group.add(this.hairMesh);
  }

  blowHair(dt, s) {
    const g = this.hairMesh.geometry.attributes;
    const pos = g.position.array;
    const nor = g.normal.array;
    const t = this.time;
    this.spine.at(FR, 0.96);
    const f = { c: FR.c.clone(), f: FR.f.clone(), s: FR.s.clone(), t: FR.t.clone() };
    const k0 = s.ko ? -16 : 40;
    for (let r = 0; r < HAIR; r++) {
      const a = (r / HAIR) * TAU;
      const rad = r % 2 ? 0.17 : 0.08;
      P.copy(f.c).addScaledVector(f.f, Math.cos(a) * rad).addScaledVector(f.s, Math.sin(a) * rad);
      X.copy(P).sub(f.c);
      this.wind.set(f.t.x * k0 + X.x * 100, f.t.y * k0 - 5, f.t.z * k0 + X.z * 100);
      const seed = r * 1.7 + this.seed;
      const rope = this.hair[r];
      rope.step(dt, P, null, this.wind, 0.88, rope.len, (i, axis) => Math.sin(t * 15 + i * 1.5 + seed + axis * 1.9) * 28);
      const wx = Math.cos(a);
      const wz = -Math.sin(a);
      for (let i = 0; i < HAIR_POINTS; i++) {
        const c = rope.p[i];
        const w = 0.046 * (1 - (i / HAIR_POINTS) * 0.4);
        const k = (r * HAIR_POINTS + i) * 6;
        pos[k] = c.x - wx * w;
        pos[k + 1] = pos[k + 4] = c.y;
        pos[k + 2] = c.z - wz * w;
        pos[k + 3] = c.x + wx * w;
        pos[k + 5] = c.z + wz * w;
        nor[k] = nor[k + 3] = -wz * 0.8;
        nor[k + 1] = nor[k + 4] = 0.6;
        nor[k + 2] = nor[k + 5] = wx * 0.8;
      }
    }
    g.position.needsUpdate = true;
    g.normal.needsUpdate = true;
  }

  dispose() {
    // Shared pieces stay in the bank; only this fighter's own surfaces go.
    this.body.dispose();
    this.limbs.mesh.geometry.dispose();
    this.mouth.geometry.dispose();
    this.hairMesh?.geometry.dispose();
    for (const c of this.clothes) {
      c.skin.dispose();
      c.skin.mesh.material.dispose();
    }
    for (const o of this.solids) if (o.own) o.mesh.geometry.dispose();
    for (const m of [this.gloves, this.shoes, this.whites, this.pupils, this.lids, this.studs]) m?.dispose();
  }
}

function wrapAngle(a) {
  while (a > PI) a -= TAU;
  while (a < -PI) a += TAU;
  return a;
}

export { DEFS };
export const colorOf = (id) => LOOKS[id].body;
