// Costumes from the shops' storerooms. Hats are solid pieces that wobble on top.
// Outfits are extra skins worn over the body, so they bend and jiggle with it.
// The order here matches HATS and OUTFITS in shared/constants.js.

import * as THREE from '../vendor/three.module.js';
import { join, paper } from './skin.js';

const PI = Math.PI;
const cyl = (a, b, h, n = 24, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
const ball = (r, w = 18, h = 14) => new THREE.SphereGeometry(r, w, h);
const dome = (r, w = 24, h = 12) => new THREE.SphereGeometry(r, w, h, 0, PI * 2, 0, PI / 2);
const donut = (R, r, n = 28) => new THREE.TorusGeometry(R, r, 8, n).rotateX(PI / 2);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

// ---------------------------------------------------------------------- hats
// y = 0 is where the hat meets a head about 0.34 m in radius.

export const hats = [
  null,

  // Lampshade
  () => {
    const tassels = Array.from({ length: 18 }, (_, i) => {
      const a = (i / 18) * PI * 2;
      return [cyl(0.012, 0.022, 0.08, 6), '#c8402f', { x: Math.cos(a) * 0.455, y: -0.1, z: Math.sin(a) * 0.455 }];
    });
    return { geo: join([
      [cyl(0.22, 0.46, 0.44, 30, true), '#fbe6b8', { y: 0.16 }],
      [donut(0.22, 0.018), '#c8402f', { y: 0.38 }], [donut(0.46, 0.022), '#c8402f', { y: -0.06 }],
      [cyl(0.2, 0.2, 0.012, 24), '#e0c48b', { y: 0.36 }], [cyl(0.014, 0.014, 0.12, 8), '#b88a2c', { y: 0.42 }], [ball(0.04, 12, 8), '#d9a93a', { y: 0.49 }],
      ...tassels,
    ]) };
  },

  // Plunger, firmly stuck
  () => ({ wobble: 1.6, geo: join([
    [dome(0.27).scale(1, 0.72, 1), '#c22f22', { y: 0.02 }], [donut(0.28, 0.035), '#9c2117', { y: 0.02 }],
    [cyl(0.06, 0.09, 0.1, 18), '#9c2117', { y: 0.22 }], [cyl(0.034, 0.034, 0.66, 12), '#d9a867', { y: 0.56 }], [ball(0.036, 10, 8), '#d9a867', { y: 0.89 }],
  ]) }),

  // Colander
  () => {
    const holes = [];
    for (let j = 1; j <= 3; j++) {
      const n = 6 + j * 4;
      for (let i = 0; i < n; i++) {
        const p = 0.32 + j * 0.3;
        const a = ((i + (j % 2) / 2) / n) * PI * 2;
        holes.push([ball(0.02, 6, 5), '#4a525a', { x: Math.sin(p) * Math.cos(a) * 0.392, y: Math.cos(p) * 0.33 - 0.03, z: Math.sin(p) * Math.sin(a) * 0.392, sy: 0.7 }]);
      }
    }
    return { metal: true, geo: join([
      [dome(0.39).scale(1, 0.84, 1), '#c3ccd3', { y: -0.03 }], [donut(0.4, 0.024), '#9aa5ad', { y: -0.03 }], [donut(0.13, 0.018), '#9aa5ad', { y: 0.29 }],
      [new THREE.TorusGeometry(0.09, 0.02, 8, 16, PI).rotateZ(-PI / 2), '#9aa5ad', { x: 0.4, y: -0.03 }],
      [new THREE.TorusGeometry(0.09, 0.02, 8, 16, PI).rotateZ(PI / 2), '#9aa5ad', { x: -0.4, y: -0.03 }], ...holes,
    ]) };
  },

  // Birthday cake
  () => {
    const parts = [
      [cyl(0.44, 0.44, 0.03, 30), '#f2f2ee', { y: -0.03 }], [cyl(0.34, 0.34, 0.2, 30), '#f7c6d9', { y: 0.08 }], [cyl(0.355, 0.355, 0.05, 30), '#ffffff', { y: 0.18 }],
      [cyl(0.22, 0.22, 0.17, 26), '#fbe9c6', { y: 0.29 }], [cyl(0.235, 0.235, 0.045, 26), '#ff7fb4', { y: 0.38 }],
    ];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      parts.push([ball(0.034, 8, 6), '#ffffff', { x: Math.cos(a) * 0.35, y: 0.15 - (i % 2) * 0.035, z: Math.sin(a) * 0.35 }]);
      if (i % 2) parts.push([ball(0.03, 8, 6), '#e4281f', { x: Math.cos(a) * 0.3, y: 0.22, z: Math.sin(a) * 0.3 }]);
    }
    [[0, 0.1, '#35b6d8'], [2.1, 0.12, '#ffc61a'], [4.2, 0.12, '#7ed04b']].forEach(([a, r, c]) => {
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      parts.push([cyl(0.018, 0.018, 0.17, 8), c, { x, y: 0.48, z }], [new THREE.ConeGeometry(0.026, 0.08, 8), '#ffb52e', { x, y: 0.61, z }]);
    });
    return { wobble: 1.2, geo: join(parts) };
  },

  // Rubber duck
  () => ({ wobble: 1.3, geo: join([
    [ball(0.23, 20, 14).scale(1, 0.72, 1.2), '#ffd21f', { y: 0.12 }], [new THREE.ConeGeometry(0.1, 0.2, 12), '#ffd21f', { y: 0.24, z: -0.26, rx: -0.9 }],
    [ball(0.155, 18, 14), '#ffd21f', { y: 0.38, z: 0.13 }], [ball(0.075, 12, 8).scale(1.15, 0.42, 1.3), '#ff8a1f', { y: 0.355, z: 0.29 }],
    [ball(0.03, 10, 8), '#1c1d22', { x: 0.075, y: 0.43, z: 0.255 }], [ball(0.03, 10, 8), '#1c1d22', { x: -0.075, y: 0.43, z: 0.255 }],
    [ball(0.13, 12, 8).scale(0.3, 0.62, 1), '#f3bd0c', { x: 0.225, y: 0.15, z: -0.02 }], [ball(0.13, 12, 8).scale(0.3, 0.62, 1), '#f3bd0c', { x: -0.225, y: 0.15, z: -0.02 }],
  ]) }),

  // Propeller cap
  () => {
    const colors = ['#e4281f', '#ffc61a', '#2463e6', '#3fae52', '#ff7a1a', '#9a6be0'];
    const parts = colors.map((c, i) => [new THREE.SphereGeometry(0.37, 6, 12, (i / 6) * PI * 2, PI / 3, 0, PI / 2).scale(1, 0.82, 1), c, { y: -0.03 }]);
    parts.push([cyl(0.3, 0.3, 0.025, 24, false).scale(1, 1, 0.75), '#e4281f', { y: -0.02, z: 0.3 }], [donut(0.37, 0.02), '#1d3f9a', { y: -0.03 }], [cyl(0.014, 0.014, 0.14, 8), '#8d979f', { y: 0.33 }]);
    return { geo: join(parts), spin: { y: 0.41, geo: join([
      [ball(0.035, 10, 8), '#e4281f'], [box(0.27, 0.014, 0.085), '#ffc61a', { x: 0.14, rx: 0.35 }], [box(0.27, 0.014, 0.085), '#ffc61a', { x: -0.14, rx: -0.35 }],
    ]) } };
  },

  // Mop wig
  () => {
    const parts = [[dome(0.2, 16, 8).scale(1, 0.6, 1), '#dfe3da', { y: 0.06 }], [cyl(0.05, 0.06, 0.08, 12), '#2f8fbf', { y: 0.2 }], [cyl(0.026, 0.026, 0.4, 10), '#d9a867', { y: 0.42 }]];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * PI * 2 + (i % 2) * 0.1;
      const front = Math.max(0, Math.sin(a)); // z is the front
      const len = (0.62 - front * 0.4) * (0.86 + ((i * 7) % 5) * 0.06);
      const x = Math.cos(a);
      const z = Math.sin(a);
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x * 0.05, 0.15, z * 0.05), new THREE.Vector3(x * 0.3, 0.1, z * 0.3), new THREE.Vector3(x * 0.43, -0.06 - len * 0.2, z * 0.43),
        new THREE.Vector3(x * (0.45 + (i % 3) * 0.015), -0.08 - len * 0.6, z * 0.45), new THREE.Vector3(x * 0.43, -0.08 - len, z * 0.43),
      ]);
      parts.push([new THREE.TubeGeometry(path, 9, 0.036, 5), i % 3 ? '#eef0e8' : '#cfd4ca']);
    }
    return { wobble: 1.4, geo: join(parts) };
  },

  // Shower cap
  () => {
    const puff = dome(0.43, 30, 12);
    const p = puff.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const low = 1 - p.getY(i) / 0.43;
      const k = 1 + Math.sin(a * 15) * 0.035 * low;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * 0.84, p.getZ(i) * k);
    }
    puff.computeVertexNormals();
    const parts = [[puff, '#8fdcec', { y: 0.02 }]];
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * PI * 2;
      parts.push([ball(0.047, 8, 6).scale(1, 0.8, 1), i % 2 ? '#ffffff' : '#c8f0f7', { x: Math.cos(a) * 0.42, y: 0, z: Math.sin(a) * 0.42 }]);
    }
    for (let j = 0; j < 3; j++) {
      const n = [1, 6, 11][j];
      for (let i = 0; i < n; i++) {
        const q = j * 0.48;
        const a = (i / n) * PI * 2 + j;
        parts.push([ball(0.04, 8, 6), '#ff7fb4', { x: Math.sin(q) * Math.cos(a) * 0.415, y: Math.cos(q) * 0.35 + 0.02, z: Math.sin(q) * Math.sin(a) * 0.415 }]);
      }
    }
    return { geo: join(parts) };
  },

  // Newspaper hat
  () => {
    const s = new THREE.Shape([new THREE.Vector2(-0.4, 0), new THREE.Vector2(0.4, 0), new THREE.Vector2(0, 0.44)]);
    const peak = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false }).translate(0, 0, -0.05);
    const parts = [[peak, '#f4f2e8', { y: -0.08, s: 0.92 }]];
    const brim = new THREE.Shape([new THREE.Vector2(-0.52, 0.02), new THREE.Vector2(0.52, 0.02), new THREE.Vector2(0.4, 0.18), new THREE.Vector2(-0.4, 0.18)]);
    for (const k of [-1, 1]) {
      parts.push([new THREE.ExtrudeGeometry(brim, { depth: 0.02, bevelEnabled: false }), '#ffffff', { y: -0.17, z: k * 0.21 - 0.01, rx: k * 0.75, s: 0.86 }]);
      for (let i = 0; i < 3; i++) parts.push([box(0.62 - i * 0.05, 0.012, 0.006), '#8b8f92', { y: -0.13 + i * 0.03, z: k * (0.2 - i * 0.026), rx: k * 0.75, s: 0.86 }]);
      for (let i = 0; i < 4; i++) parts.push([box(0.4 - i * 0.09, 0.013, 0.004), '#8b8f92', { y: 0.06 + i * 0.045, z: k * 0.05 }]);
    }
    return { geo: join(parts) };
  },
];

// ------------------------------------------------------------------- outfits
// Each returns { skins, solids, sleeve, legs }. body is the mascot's own shape,
// neck the height clothes may reach. off is metres outside the body.

const span = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
const seen = new Map();
const cloth = (key, w, h, draw) => {
  if (!seen.has(key)) seen.set(key, paper(w, h, draw));
  return seen.get(key);
};
const flat = (v0, v1) => (v, a) => [(a + PI) / (PI * 2), (v - v0) / (v1 - v0)];

export const outfits = [
  null,

  // Office wear: shirt, tie, pens, belt, sensible trousers
  ({ neck }) => {
    const top = neck;
    const map = cloth('office', 1024, 512, (g, w, h) => {
      g.fillStyle = '#fbfcfd';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#2c3a55';
      g.fillRect(0, h * 0.56, w, h * 0.44);
      g.fillStyle = '#5a3420';
      g.fillRect(0, h * 0.53, w, h * 0.07);
      g.fillStyle = '#e2b93b';
      g.fillRect(w / 2 - 24, h * 0.52, 48, h * 0.09);
      g.fillStyle = '#5a3420';
      g.fillRect(w / 2 - 14, h * 0.54, 28, h * 0.05);
      const m = w / 2;
      g.fillStyle = '#c62f27'; // tie
      g.beginPath();
      g.moveTo(m - 20, 26);
      g.lineTo(m + 20, 26);
      g.lineTo(m + 13, 62);
      g.lineTo(m + 34, h * 0.47);
      g.lineTo(m, h * 0.56);
      g.lineTo(m - 34, h * 0.47);
      g.lineTo(m - 13, 62);
      g.fill();
      g.save();
      g.clip();
      g.strokeStyle = '#ffd86b';
      g.lineWidth = 9;
      for (let i = -2; i < 9; i++) {
        g.beginPath();
        g.moveTo(m - 60, i * 44 + 60);
        g.lineTo(m + 60, i * 44);
        g.stroke();
      }
      g.restore();
      g.fillStyle = '#dfe6ec'; // collar
      for (const k of [-1, 1]) {
        g.beginPath();
        g.moveTo(m + k * 4, 0);
        g.lineTo(m + k * 100, 0);
        g.lineTo(m + k * 66, 66);
        g.lineTo(m + k * 14, 34);
        g.fill();
      }
      g.strokeStyle = '#c4ced6';
      g.lineWidth = 5;
      g.strokeRect(m + 92, 112, 78, 84);
      ['#2463e6', '#e4281f', '#1c1d22'].forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(m + 106 + i * 19, 84, 9, 46);
      });
    });
    return { sleeve: '#fbfcfd', legs: '#2c3a55', skins: [{ rows: span(0.03, top, 12), segs: 24, off: () => 0.017, uv: flat(0.03, top), map, rough: 0.8 }] };
  },

  // Hi-vis vest, open at the front
  ({ neck }) => {
    const map = cloth('hivis', 1024, 256, (g, w, h) => {
      g.fillStyle = '#d8f21a';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff7a1a';
      for (const y of [0.3, 0.68]) g.fillRect(0, h * y - 26, w, 52);
      for (const x of [0.2, 0.8]) g.fillRect(w * x - 26, 0, 52, h);
      g.fillStyle = '#e9eef0';
      for (const y of [0.3, 0.68]) g.fillRect(0, h * y - 14, w, 28);
      for (const x of [0.2, 0.8]) g.fillRect(w * x - 14, 0, 28, h);
      g.fillStyle = '#ff7a1a';
      g.fillRect(0, 0, w, 10);
      g.fillRect(0, h - 10, w, 10);
      g.fillRect(0, 0, 16, h);
      g.fillRect(w - 16, 0, 16, h);
    });
    const open = 0.42;
    return { skins: [{ rows: span(0.14, neck, 9), segs: 22, a0: open, a1: PI * 2 - open, off: () => 0.034, uv: (v, a) => [(a - open) / (PI * 2 - open * 2), (v - 0.14) / (neck - 0.14)], map, both: true, rough: 0.7 }] };
  },

  // Tutu: two frilly layers
  () => {
    const frill = (rows, big, n, color, lift) => ({
      rows, segs: 56, color, both: true, rough: 0.85,
      off: (v, a) => {
        const k = (rows[0] - v) / (rows[0] - rows[rows.length - 1]);
        return 0.012 + big * k + Math.sin(a * n) * 0.03 * k;
      },
      drop: (v, a) => {
        const k = (rows[0] - v) / (rows[0] - rows[rows.length - 1]);
        return Math.sin(a * n) * 0.05 * k + lift * k;
      },
    });
    return { skins: [
      frill(span(0.25, 0.2, 6), 0.36, 14, '#ff9cc8', 0.06), frill(span(0.23, 0.18, 6), 0.31, 13, '#ffd3e6', -0.03),
      { rows: span(0.2, 0.29, 4), segs: 24, off: () => 0.02, color: '#ff6fae', rough: 0.5 },
    ] };
  },

  // Swim ring
  () => {
    const map = cloth('ring', 512, 64, (g, w, h) => {
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? '#ffffff' : '#ff4f3d';
        g.fillRect((i * w) / 8, 0, w / 8 + 1, h);
      }
      g.fillStyle = '#ffc61a';
      for (let i = 1; i < 8; i += 2) {
        g.beginPath();
        g.arc(((i + 0.5) * w) / 8, h / 2, 13, 0, 7);
        g.fill();
      }
    });
    return { skins: [{ rows: span(0.13, 0.36, 11), segs: 32, rigid: 0.245, off: (v) => 0.004 + 0.175 * Math.sqrt(Math.max(0, 1 - ((v - 0.245) / 0.115) ** 2)), uv: flat(0.13, 0.36), map, rough: 0.25 }] };
  },

  // Towel cape: high on the back, tied low at the front, so it never hides a face
  ({ body, neck }) => {
    const map = cloth('towel', 256, 512, (g, w, h) => {
      g.fillStyle = '#ffd23c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#17a2a6';
      for (const y of [0.1, 0.8]) g.fillRect(0, h * y, w, h * 0.06);
      g.fillStyle = '#ffffff';
      for (const y of [0.17, 0.75]) g.fillRect(0, h * y, w, h * 0.02);
      g.strokeStyle = 'rgba(160,110,0,.25)';
      g.lineWidth = 2;
      for (let y = 6; y < h; y += 9) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      g.fillStyle = '#fff4c9';
      for (let x = 0; x < w; x += 10) g.fillRect(x, h - 16, 5, 16);
    });
    const low = 0.0;
    const side = 1.42;
    const top = Math.max(neck, body.capeTop ?? 0.56);
    const rise = (a) => ((top - neck) * (1 - Math.cos(a))) / 2;
    return {
      skins: [
        { rows: span(top, low, 12), segs: 18, a0: side, a1: PI * 2 - side, both: true, map, rough: 0.95,
          off: (v) => 0.03 + ((top - v) / top) ** 1.4 * 0.27, uv: (v, a) => [(a - side) / (PI * 2 - side * 2), v / top],
          flap: (v) => ((top - v) / top) ** 1.5 },
        { rows: span(neck - 0.05, neck + 0.015, 5), segs: 32, color: '#ffd23c', rough: 0.95, drop: (v, a) => rise(a) * 1.45,
          off: (v, a) => body.shape(Math.min(0.99, v + rise(a)), a) - body.shape(v, a) + 0.03 + 0.03 * Math.sin(((v - neck + 0.05) / 0.065) * PI) },
      ],
      solids: [{ v: neck - 0.02, out: 0.05, geo: join([[ball(0.07, 12, 10), '#f3c022'], [new THREE.ConeGeometry(0.055, 0.17, 10), '#ffd23c', { x: 0.07, y: -0.1, rz: 2.6 }], [new THREE.ConeGeometry(0.055, 0.17, 10), '#ffd23c', { x: -0.07, y: -0.1, rz: -2.6 }]]), sway: 0.6 }],
    };
  },

  // Apron, already used
  ({ neck }) => {
    const map = cloth('apron', 512, 512, (g, w, h) => {
      g.fillStyle = '#fdfaf3';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(214,52,40,.55)';
      for (let i = 0; i < 16; i += 2) {
        g.fillRect((i * w) / 16, 0, w / 16, h);
        g.fillRect(0, (i * h) / 16, w, h / 16);
      }
      g.fillStyle = '#fdfaf3';
      g.fillRect(w * 0.27, h * 0.5, w * 0.46, h * 0.3);
      g.strokeStyle = '#c62f27';
      g.lineWidth = 8;
      g.strokeRect(w * 0.27, h * 0.5, w * 0.46, h * 0.3);
      g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = 'rgba(120,60,20,.75)';
      for (const [x, y, r] of [[0.36, 0.28, 34], [0.44, 0.22, 17], [0.31, 0.2, 11], [0.62, 0.36, 21], [0.68, 0.3, 9]]) {
        g.beginPath();
        g.ellipse(x * w, y * h, r, r * 0.8, x * 9, 0, 7);
        g.fill();
      }
    });
    const side = 1.15;
    return { skins: [
      { rows: span(0.05, neck, 10), segs: 16, a0: -side, a1: side, off: () => 0.024, uv: (v, a) => [(a + side) / (side * 2), (v - 0.05) / (neck - 0.05)], map, both: true, rough: 0.9 },
      { rows: span(0.27, 0.31, 3), segs: 24, off: () => 0.018, color: '#c62f27', rough: 0.9 },
    ] };
  },

  // Heart boxers
  () => {
    const map = cloth('boxers', 1024, 256, (g, w, h) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#e4281f';
      const heart = (x, y, s) => {
        g.beginPath();
        g.moveTo(x, y + s);
        g.bezierCurveTo(x - s * 1.7, y - s * 0.2, x - s * 0.8, y - s * 1.3, x, y - s * 0.4);
        g.bezierCurveTo(x + s * 0.8, y - s * 1.3, x + s * 1.7, y - s * 0.2, x, y + s);
        g.fill();
      };
      for (let j = 0; j < 3; j++) for (let i = 0; i < 11; i++) heart(((i + (j % 2) / 2 + 0.25) * w) / 11, 86 + j * 62, 21);
      g.fillStyle = '#ffd3d8';
      g.fillRect(0, 0, w, 36);
      g.fillStyle = '#e4281f';
      g.fillRect(0, 32, w, 6);
    });
    return { legs: '#ffffff', skins: [{ rows: span(0.012, 0.27, 9), segs: 24, off: (v) => 0.02 + (v < 0.09 ? 0.02 : 0), uv: flat(0.012, 0.27), map, rough: 0.85 }] };
  },

  // Scarf
  ({ neck }) => {
    const stripes = (n) => (g, w, h) => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = ['#2f8f74', '#f3e3b3', '#d6402f'][i % 3];
        g.fillRect((i * w) / n, 0, w / n + 1, h);
      }
      g.strokeStyle = 'rgba(0,0,0,.13)';
      g.lineWidth = 2;
      for (let x = 0; x < w; x += 8) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + 5, h);
        g.stroke();
      }
    };
    const mid = neck - 0.02;
    const parts = [];
    for (let i = 0; i < 7; i++) parts.push([box(0.15, 0.063, 0.045), ['#2f8f74', '#f3e3b3', '#d6402f'][i % 3], { y: -0.04 - i * 0.06 }]);
    for (let i = 0; i < 5; i++) parts.push([box(0.018, 0.07, 0.018), '#f3e3b3', { x: -0.06 + i * 0.03, y: -0.47 }]);
    return {
      skins: [{ rows: span(mid - 0.055, mid + 0.055, 8), segs: 28, rigid: mid, off: (v) => 0.01 + 0.085 * Math.sqrt(Math.max(0, 1 - ((v - mid) / 0.056) ** 2)), uv: flat(mid - 0.055, mid + 0.055), map: cloth('scarf', 512, 32, stripes(18)), rough: 1 }],
      solids: [{ v: mid, a: 0.42, out: 0.1, geo: join(parts), sway: 1.6 }],
    };
  },
];
