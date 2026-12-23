// What each arena looks like. Floors are built from the same boxes the physics
// uses, so nothing you see is ever out of step with what you stand on.

import * as THREE from '../vendor/three.module.js';
import { ARENAS, LOT_TILE } from '../shared/arenas.js';
import { texture, slab, many, strut, mat, mesh, random, freeAll } from './kit.js';

const TAU = Math.PI * 2;

export function buildScenery(index) {
  const arena = ARENAS[index];
  const root = new THREE.Group();
  const nodes = arena.groups.map((g) => {
    const n = new THREE.Group();
    n.userData = { spin: 0, tilt: 0, x: g.x, z: g.z };
    root.add(n);
    return n;
  });
  const s = { arena, root, nodes, tick: [] };
  const look = { lot: buildLot, sushi: buildSushi, ice: buildIce }[arena.id](s);

  return {
    root,
    ...look,
    // ctx: { dt, time, groups, fans, beltSpeed }
    update(ctx) {
      nodes.forEach((n, i) => {
        const g = ctx.groups[i];
        n.visible = g.state !== 3;
        const shake = g.state === 1 ? 0.045 : 0;
        n.position.set(
          shake ? Math.sin(ctx.time * 61 + i) * shake : 0,
          g.oy + (shake ? Math.sin(ctx.time * 47 + i * 2) * shake * 0.6 : 0),
          shake ? Math.cos(ctx.time * 53 + i) * shake : 0,
        );
        // Tip over as it falls, about its own middle. Purely for show.
        const fall = g.state === 2 && !arena.groups[i].float ? Math.min(1, -g.oy / 9) : 0;
        if (fall) {
          const k = i % 2 ? 1 : -1;
          n.rotation.set(fall * 0.5 * k, 0, fall * 0.35 * -k);
          const p = new THREE.Vector3(arena.groups[i].x, 0, arena.groups[i].z);
          n.position.add(p.clone().sub(p.applyEuler(n.rotation)));
        } else n.rotation.set(0, 0, 0);
      });
      for (const f of s.tick) f(ctx);
    },
    dispose() {
      root.removeFromParent();
      freeAll(root);
    },
  };
}

// ================================================================ Car lot

const LOT_Y = -13;

function buildLot(s) {
  const { arena, root, nodes, tick } = s;
  const T = LOT_TILE;
  const span = T * 5;

  // One painting across the whole platform: a pale sunburst, so bright fighters
  // stand out, with a candy-striped warning edge.
  const art = texture(1024, 1024, (g, w) => {
    const m = w / span;
    g.fillStyle = '#efeadf';
    g.fillRect(0, 0, w, w);
    g.translate(w / 2, w / 2);
    g.fillStyle = '#dfd8c9';
    for (let i = 0; i < 24; i += 2) {
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, w, (i / 24) * TAU, ((i + 1) / 24) * TAU);
      g.fill();
    }
    g.strokeStyle = '#5fb3b3';
    g.lineWidth = 0.28 * m;
    g.beginPath();
    g.arc(0, 0, T * 1.4 * m, 0, TAU);
    g.stroke();
    g.lineWidth = 0.09 * m;
    g.beginPath();
    g.arc(0, 0, (T * 1.4 - 0.42) * m, 0, TAU);
    g.stroke();
    // Scuffs and tyre marks.
    const r = random(4);
    g.strokeStyle = 'rgba(70,60,50,.10)';
    for (let i = 0; i < 26; i++) {
      g.lineWidth = (0.05 + r() * 0.16) * m;
      g.beginPath();
      g.arc((r() - 0.5) * w, (r() - 0.5) * w, (1 + r() * 4) * m, r() * TAU, r() * TAU);
      g.stroke();
    }
    // Striped edge, following the plus-shaped outline.
    const a = T * 1.5;
    const b = T * 2.5;
    const o = [[-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]];
    g.lineCap = 'butt';
    const edge = (color, dash, off) => {
      g.strokeStyle = color;
      g.lineWidth = 0.76 * m;
      g.setLineDash(dash.map((d) => d * m));
      g.lineDashOffset = off * m;
      g.beginPath();
      o.forEach(([x, y], i) => (i ? g.lineTo(x * m, y * m) : g.moveTo(x * m, y * m)));
      g.closePath();
      g.stroke();
    };
    edge('#ffffff', [], 0);
    edge('#dd2f25', [0.5, 0.5], 0);
    g.setLineDash([]);
  });
  // Slab UVs are metres; scale them to the painting.
  art.wrapS = art.wrapT = THREE.ClampToEdgeWrapping;
  // Red and white on the outside edges, plain wood where two tiles meet.
  const awning = texture(64, 64, (g) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#dd2f25';
    g.fillRect(0, 0, 32, 64);
    g.fillStyle = '#d6c8aa';
    g.fillRect(0, 0, 64, 16);
  }, { repeat: [1, 1] });
  const joined = (x, z) => arena.groups.some((g) => g.x === x && g.z === z);
  const topMat = mat('#ffffff', { map: art, roughness: 0.85 });
  const sideMat = mat('#ffffff', { map: awning, roughness: 0.7 });

  arena.boxes.forEach((b) => {
    const node = nodes[b.g];
    if (b.kind === 'deck') {
      const g = slab(b.w, b.h, b.d, { round: 0.004, bevel: 0.008 });
      const uv = g.attributes.uv;
      const pos = g.attributes.position;
      const nor = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        if (Math.abs(nor.getY(i)) > 0.99) uv.setXY(i, (pos.getX(i) + b.x) / span + 0.5, 0.5 - (pos.getZ(i) + b.z) / span);
        else {
          const nx = Math.round(nor.getX(i));
          const nz = Math.round(nor.getZ(i));
          // One fixed spot of plain wood, so distant seams never pick up red.
          if (joined(b.x + nx * b.w, b.z + nz * b.d)) uv.setXY(i, 0.25, 0.9);
          else uv.setXY(i, pos.getX(i) + b.x + pos.getZ(i) + b.z, (pos.getY(i) / b.h + 0.5) * 0.72);
        }
      }
      node.add(mesh(g, [topMat, sideMat], b.x, b.y, b.z));
    } else node.add(gift(b));
  });

  // Blower in the middle.
  const f = arena.fans[0];
  const hub = nodes[arena.groups.findIndex((g) => g.x === 0 && g.z === 0)];
  hub.add(mesh(new THREE.CylinderGeometry(f.r, f.r, 0.03, 40), mat('#23262e', { roughness: 0.9 }), 0, 0.012, 0));
  const ringMat = mat('#ffc61a', { emissive: '#ff8a00', emissiveIntensity: 0 });
  const rim = mesh(new THREE.TorusGeometry(f.r, 0.1, 10, 48).rotateX(Math.PI / 2), ringMat, 0, 0.04, 0);
  hub.add(rim);
  const blades = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const b = mesh(new THREE.BoxGeometry(f.r * 0.78, 0.02, 0.42).translate(f.r * 0.49, 0, 0), mat('#7f8a96', { roughness: 0.4, metalness: 0.5 }), 0, 0.035, 0, false);
    b.rotation.y = (i / 5) * TAU;
    blades.add(b);
  }
  hub.add(blades);
  const bars = [];
  for (let i = 0; i < 9; i++) {
    const x = ((i - 4) / 4.5) * f.r;
    const half = Math.sqrt(f.r * f.r - x * x);
    bars.push(strut([x, 0.06, -half], [x, 0.06, half], 0.028));
  }
  for (const r of [f.r * 0.32, f.r * 0.66]) hub.add(mesh(new THREE.TorusGeometry(r, 0.028, 6, 36).rotateX(Math.PI / 2), mat('#3c424d'), 0, 0.065, 0, false));
  hub.add(many(new THREE.CylinderGeometry(1, 1, 1, 6), mat('#3c424d'), bars));
  let spin = 0;
  tick.push((c) => {
    const state = c.fans[0] || 0;
    spin += ((state === 2 ? 26 : state === 1 ? 10 : 1.4) - spin) * Math.min(1, c.dt * 3);
    blades.rotation.y += spin * c.dt;
    ringMat.emissiveIntensity = state === 1 ? 0.6 + Math.sin(c.time * 26) * 0.6 : state === 2 ? 1 : 0;
  });

  // Scaffolding holding it all up.
  const poles = [];
  const thin = [];
  const seen = new Set();
  for (const g of arena.groups) {
    const h = T / 2;
    for (const [cx, cz] of [[-h, -h], [h, -h], [h, h], [-h, h]]) {
      const key = `${g.x + cx},${g.z + cz}`;
      if (seen.has(key)) continue;
      seen.add(key);
      poles.push(strut([g.x + cx, -0.9, g.z + cz], [g.x + cx, LOT_Y, g.z + cz], 0.1));
    }
    for (const y of [-3.4, -7.2]) {
      thin.push(strut([g.x - h, y, g.z + h], [g.x + h, y, g.z + h], 0.055));
      thin.push(strut([g.x + h, y, g.z - h], [g.x + h, y, g.z + h], 0.055));
    }
    thin.push(strut([g.x - h, -7.2, g.z + h], [g.x + h, -3.4, g.z + h], 0.045));
  }
  const pipe = new THREE.CylinderGeometry(1, 1, 1, 8);
  const steel = mat('#a9b4bd', { metalness: 0.35, roughness: 0.5 });
  root.add(many(pipe, steel, poles), many(pipe, steel, thin));

  // Bunting on four poles that stand in the cut-off corners.
  const corner = T * 1.86;
  const high = 6.2;
  const post = [[-corner, -corner], [corner, -corner], [corner, corner], [-corner, corner]];
  root.add(many(pipe, mat('#f4f4f0', { roughness: 0.4 }), post.map(([x, z]) => strut([x, LOT_Y, z], [x, z > 0 ? 1.6 : high, z], 0.09)), { shadow: true }));
  root.add(many(new THREE.SphereGeometry(0.2, 12, 8), mat('#ffc61a', { roughness: 0.3 }), post.map(([x, z]) => ({ x, y: z > 0 ? 1.7 : high + 0.12, z }))));
  root.add(bunting([[-corner, high, -corner], [corner, high, -corner]], 22, tick));
  root.add(bunting([[-corner, high, -corner], [-corner, 1.6, corner]], 22, tick));
  root.add(bunting([[corner, high, -corner], [corner, 1.6, corner]], 22, tick));

  buildLotBelow(root);

  return {
    // Early evening: low sun, long shadows, warm haze over the lot.
    sky: ['#58a6cb', '#f2d3b2', '#ffe6c6'],
    fog: ['#f2d6bb', 42, 124],
    sun: { color: '#ffd9a9', power: 3.4, at: [-11, 11.5, 9] },
    hemi: { sky: '#b4d3f2', ground: '#b9a08f', power: 0.85 },
    studio: { top: '#9cc9e8', side: '#d9cbbd', floor: '#b79a82', power: 0.6 },
  };
}

function gift(b) {
  const g = new THREE.Group();
  const paper = mat('#1fa7a8', { roughness: 0.45 });
  const ribbon = mat('#fff4d6', { roughness: 0.4 });
  g.add(mesh(slab(b.w, b.h, b.d, { round: 0.06, bevel: 0.04 }), paper));
  g.add(mesh(new THREE.BoxGeometry(b.w + 0.03, b.h + 0.02, 0.34), ribbon));
  g.add(mesh(new THREE.BoxGeometry(0.34, b.h + 0.02, b.d + 0.03), ribbon));
  for (const [a, k] of [[0.5, 1], [-0.5, 1], [2.64, 1], [-2.64, 1]]) {
    const loop = mesh(new THREE.TorusGeometry(0.24, 0.075, 8, 18).scale(1.25, 0.72, 1), ribbon, Math.cos(a) * 0.28 * k, b.h / 2 + 0.1, Math.sin(a) * 0.28);
    loop.rotation.set(-0.7, -a, 0, 'YXZ');
    g.add(loop);
  }
  g.position.set(b.x, b.y, b.z);
  return g;
}

function bunting([a, b], n, tick) {
  const colors = ['#e4281f', '#ffc61a', '#ffffff', '#1fa7a8'];
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.27, 0, 0, 0.27, 0, 0, 0, -0.62, 0], 3));
  tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * 0.9, a[2] + (b[2] - a[2]) * t];
  const ry = Math.atan2(b[0] - a[0], b[2] - a[2]) + Math.PI / 2;
  const items = Array.from({ length: n }, (_, i) => {
    const [x, y, z] = at((i + 0.5) / n);
    return { x, y, z, ry, color: colors[i % 4] };
  });
  const flags = many(tri, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), items);
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(Array.from({ length: 31 }, (_, i) => new THREE.Vector3(...at(i / 30)))),
    new THREE.LineBasicMaterial({ color: '#f7f7f0' }),
  );
  const g = new THREE.Group();
  g.add(flags, line);
  const o = new THREE.Object3D();
  tick.push((c) => {
    items.forEach((it, i) => {
      o.position.set(it.x, it.y, it.z);
      o.rotation.set(Math.sin(c.time * 3.4 + i * 0.8) * 0.45 + 0.2, it.ry, Math.sin(c.time * 5 + i) * 0.08, 'YXZ');
      o.updateMatrix();
      flags.setMatrixAt(i, o.matrix);
    });
    flags.instanceMatrix.needsUpdate = true;
  });
  return g;
}

function buildLotBelow(root) {
  const r = random(11);
  const ground = texture(1024, 1024, (g, w) => {
    g.fillStyle = '#7c8488';
    g.fillRect(0, 0, w, w);
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.05)';
      g.fillRect(r() * w, r() * w, 1 + r() * 4, 1 + r() * 4);
    }
    // Four rows of bays per tile.
    g.strokeStyle = '#eef1ea';
    g.lineWidth = 5;
    const bay = w / 16;
    for (let row = 0; row < 2; row++) {
      const y = row * (w / 2) + w * 0.13;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      for (let i = 0; i < 16; i++) {
        g.moveTo(i * bay + 2, y - w * 0.115);
        g.lineTo(i * bay + 2, y + w * 0.115);
      }
      g.stroke();
    }
    g.fillStyle = '#ffd23c';
    for (const y of [0.37, 0.87]) {
      for (let i = 0; i < 4; i++) {
        const x = (i + 0.4) * (w / 4);
        g.beginPath();
        g.moveTo(x, y * w - 9);
        g.lineTo(x + 62, y * w - 9);
        g.lineTo(x + 62, y * w - 24);
        g.lineTo(x + 96, y * w);
        g.lineTo(x + 62, y * w + 24);
        g.lineTo(x + 62, y * w + 9);
        g.lineTo(x, y * w + 9);
        g.fill();
      }
    }
  }, { repeat: [4, 4] });
  const plane = mesh(new THREE.PlaneGeometry(192, 192).rotateX(-Math.PI / 2), mat('#ffffff', { map: ground, roughness: 0.95 }), 0, LOT_Y, 0, false);
  root.add(plane);

  // Cars in the bays. A tile is 48 m wide with 16 bays, so a bay is 3 m.
  const paint = ['#d8392d', '#f0b429', '#2f6fd0', '#f4f4ef', '#23836f', '#8a939b', '#e8743b', '#6b4fb0', '#f4f4ef', '#3b4048'];
  const bodies = [];
  const cabins = [];
  const wheels = [];
  const stickers = [];
  for (let row = -7; row <= 5; row++) {
    const z0 = -96 + (row + 4) * 24 + 48 * 0.13;
    for (const half of [-1, 1]) {
      const z = z0 + half * 2.85;
      if (z < -32 || z > 40) continue;
      for (let i = -13; i <= 13; i++) {
        if (r() < 0.2) continue;
        const x = i * 3 + 1.5;
        const color = paint[Math.floor(r() * paint.length)];
        const van = r() < 0.22;
        const f = half;
        bodies.push({ x, y: LOT_Y + 0.62, z, color });
        cabins.push({ x, y: LOT_Y + (van ? 1.36 : 1.22), z: z + f * (van ? 0.25 : 0.12), color, sy: van ? 1.35 : 1, sz: van ? 1.45 : 1 });
        for (const wx of [-0.84, 0.84]) for (const wz of [-1.3, 1.3]) wheels.push({ x: x + wx, y: LOT_Y + 0.34, z: z + wz });
        if (r() < 0.4) stickers.push({ x: x + (r() - 0.5) * 0.4, y: LOT_Y + 1.0, z: z - f * 1.5, ry: 0, rx: -Math.PI / 2, color: r() < 0.5 ? '#ffe45c' : '#ff8fc0' });
      }
    }
  }
  root.add(many(slab(1.78, 0.72, 4.3, { round: 0.42, bevel: 0.12, coarse: true }), mat('#ffffff', { roughness: 0.24, metalness: 0.25 }), bodies));
  root.add(many(slab(1.5, 0.66, 2.1, { round: 0.36, bevel: 0.16, coarse: true }), mat('#aebfca', { roughness: 0.15, metalness: 0.2 }), cabins.map((c) => ({ ...c, color: '#33414d' }))));
  root.add(many(slab(1.42, 0.1, 1.7, { round: 0.3, bevel: 0.04, coarse: true }), mat('#ffffff', { roughness: 0.32 }), cabins.map((c) => ({ ...c, y: c.y + 0.36 * (c.sy || 1), sy: 1 }))));
  root.add(many(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12).rotateZ(Math.PI / 2), mat('#20232a'), wheels));
  root.add(many(new THREE.PlaneGeometry(1.0, 0.5), mat('#ffffff', { roughness: 0.6 }), stickers));

  root.add(parade(r));

  root.add(roadSign());

  // Palms and hedges between the rows.
  const trunk = [];
  const leaf = [];
  const leafGeo = new THREE.ConeGeometry(0.42, 3.4, 4).scale(1, 1, 0.22).translate(0, 1.7, 0).rotateX(Math.PI / 2);
  for (const [x, z] of [[-21, -8], [21, -14], [-27, -30], [28, -32], [-22, 13], [22, 11], [-33, 2], [34, -4]]) {
    const h = 6.4 + r() * 1.6;
    trunk.push(strut([x, LOT_Y, z], [x + r() - 0.5, LOT_Y + h, z], 0.2));
    for (let i = 0; i < 9; i++) leaf.push({ x, y: LOT_Y + h, z, ry: (i / 9) * TAU + r(), rx: 0.25 + (i % 3) * 0.22, color: i % 2 ? '#3f9a55' : '#2f8248' });
  }
  root.add(many(new THREE.CylinderGeometry(0.8, 1.15, 1, 7), mat('#a98259'), trunk));
  root.add(many(leafGeo, mat('#ffffff'), leaf));
}

// The shops the mascots escaped from, with their signs up on the roofs.
function parade(r) {
  const g = new THREE.Group();
  g.position.set(0, LOT_Y, -40);
  const shops = [
    ['DONUTS', '#ffd9e6', '#ff7fb4', '#7a2348'], ['DENTIST', '#e8f4f8', '#35b6d8', '#ffffff'], ['BURGERS', '#ffe1a8', '#d6402f', '#fff3c9'],
    ['BEDS', '#dfe7ff', '#3f74e8', '#ffffff'], ['BOBA', '#e9dcff', '#9a6be0', '#ffffff'], ['ICE CREAM', '#d9f7ee', '#2fae92', '#ffffff'], ['PLANTS', '#dcf0d4', '#3f8f4a', '#fff6d8'],
  ];
  const wide = 11;
  const walls = [];
  const trims = [];
  const posts = [];
  const units = [];
  const doors = [];
  shops.forEach(([name, wall, color, ink], i) => {
    const x = (i - (shops.length - 1) / 2) * wide;
    const h = 5.4 + (i % 3) * 0.7;
    walls.push({ x, y: h / 2, z: 0, sx: wide - 0.25, sy: h, sz: 12, color: wall });
    trims.push({ x, y: h + 0.2, z: 0, sx: wide, sy: 0.5, sz: 12.4, color });
    doors.push({ x: x - 1.6, y: 1.9, z: 6.05, sx: 5.6, sy: 2.7, sz: 0.1, color: '#5fa9b8' }, { x: x + 3.4, y: 1.6, z: 6.05, sx: 1.7, sy: 3.2, sz: 0.1, color });
    // Striped awning
    for (let k = 0; k < 9; k++) trims.push({ x: x - 4.4 + k * 1.1, y: 3.95, z: 6.9, sx: 1.1, sy: 0.12, sz: 2.1, rx: 0.42, color: k % 2 ? '#ffffff' : color });
    units.push({ x: x + 2.6 + r(), y: h + 0.95, z: -3 + r() * 2, s: 1 }, { x: x - 3 + r(), y: h + 0.8, z: -1.5 - r() * 2, s: 0.75 });
    // Roof sign
    const art = texture(512, 128, (c, w, hh) => {
      c.fillStyle = color;
      c.fillRect(0, 0, w, hh);
      c.strokeStyle = ink;
      c.lineWidth = 7;
      c.strokeRect(9, 9, w - 18, hh - 18);
      c.fillStyle = ink;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '78px Bungee, sans-serif';
      c.fillText(name, w / 2, hh / 2 + 5, w - 56);
    });
    const face = mat('#ffffff', { map: art, roughness: 0.5, emissive: '#ffffff', emissiveMap: art, emissiveIntensity: 0.3 });
    const side = mat(color);
    const sign = mesh(new THREE.BoxGeometry(9.4, 2.35, 0.4), [side, side, side, side, face, side], x, h + 2.6, 3.4, false);
    sign.rotation.x = -0.12;
    g.add(sign);
    for (const k of [-3.4, 3.4]) posts.push(strut([x + k, h, 2.6], [x + k, h + 2.6, 3.1], 0.11));
  });
  const cube = new THREE.BoxGeometry(1, 1, 1);
  g.add(many(cube, mat('#ffffff', { roughness: 0.85 }), walls), many(cube, mat('#ffffff', { roughness: 0.6 }), trims), many(cube, mat('#ffffff', { roughness: 0.15, metalness: 0.3 }), doors));
  g.add(many(new THREE.CylinderGeometry(1, 1, 1, 8), mat('#6d7880'), posts));
  g.add(many(new THREE.BoxGeometry(2, 1.3, 1.8), mat('#c7ccc9', { metalness: 0.2 }), units));
  return g;
}

// The lot's own sign. Lettering is drawn, so it needs the page font loaded.
function roadSign() {
  const g = new THREE.Group();
  const board = texture(1024, 640, (c, w, h) => {
    c.fillStyle = '#dd2f25';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#ffc61a';
    c.lineWidth = 26;
    c.strokeRect(34, 34, w - 68, h - 68);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#fff';
    c.font = '210px Bungee, sans-serif';
    c.fillText('HOT AIR', w / 2, h * 0.37, w - 150);
    c.fillStyle = '#ffc61a';
    c.font = '112px Bungee, sans-serif';
    c.fillText('MOTORS', w / 2, h * 0.7, w - 150);
  });
  g.add(mesh(new THREE.BoxGeometry(11, 6.9, 0.7), [0, 1, 2, 3, 4, 5].map((i) => (i === 4 ? mat('#ffffff', { map: board, roughness: 0.55, emissive: '#ffffff', emissiveMap: board, emissiveIntensity: 0.18 }) : mat('#a51f18'))), 0, 0, 0, false));
  const bulbs = [];
  for (let i = 0; i < 17; i++) for (const y of [-3.28, 3.28]) bulbs.push({ x: -5.2 + i * 0.65, y, z: 0.42 });
  for (let i = 1; i < 10; i++) for (const x of [-5.3, 5.3]) bulbs.push({ x, y: -3.28 + i * 0.656, z: 0.42 });
  g.add(many(new THREE.SphereGeometry(0.13, 8, 6), mat('#fff3c4', { emissive: '#ffd36b', emissiveIntensity: 1 }), bulbs));
  const pipe = new THREE.CylinderGeometry(1, 1, 1, 10);
  g.add(many(pipe, mat('#f4f4f0'), [strut([-3.4, -3.4, -0.2], [-3.4, -16, -0.2], 0.3), strut([3.4, -3.4, -0.2], [3.4, -16, -0.2], 0.3)]));
  g.position.set(16.5, -0.4, -23);
  g.rotation.y = -0.34;
  return g;
}

// ================================================================ Sushi belt

function woodTexture(light, dark, repeat) {
  const r = random(8);
  return texture(512, 256, (g, w, h) => {
    g.fillStyle = light;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = dark;
    for (let i = 0; i < 60; i++) {
      const y = r() * h;
      g.globalAlpha = 0.08 + r() * 0.22;
      g.lineWidth = 0.6 + r() * 2.4;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.012 + i) * 5);
      g.stroke();
    }
    g.globalAlpha = 1;
  }, { repeat });
}

function buildSushi(s) {
  const { arena, root, nodes, tick } = s;
  const wood = woodTexture('#f0d9ab', '#b98a4e', [0.28, 0.28]);
  const woodMat = mat('#ffffff', { map: wood, roughness: 0.5 });
  const woodSide = mat('#c79a5b', { roughness: 0.6 });
  const chrome = mat('#cfd8dd', { metalness: 0.65, roughness: 0.28 });

  // Crescent plates that overlap, like a real carousel.
  const belt = texture(512, 512, (g, w) => {
    g.fillStyle = '#454c57';
    g.fillRect(0, 0, w, w);
    const n = 4;
    for (let i = -1; i <= n; i++) {
      const x = (i + 0.5) * (w / n);
      g.fillStyle = '#596371';
      g.beginPath();
      g.moveTo(x - 58, 0);
      g.quadraticCurveTo(x + 62, w / 2, x - 58, w);
      g.lineTo(x + 50, w);
      g.quadraticCurveTo(x + 170, w / 2, x + 50, 0);
      g.fill();
      g.strokeStyle = '#363c46';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(x - 58, 0);
      g.quadraticCurveTo(x + 62, w / 2, x - 58, w);
      g.stroke();
      g.fillStyle = '#8f9baa';
      for (const y of [0.18, 0.82]) {
        g.beginPath();
        g.arc(x + 32, y * w, 7, 0, 7);
        g.fill();
      }
    }
  });
  belt.wrapS = belt.wrapT = THREE.RepeatWrapping;

  let run = 0;
  arena.boxes.forEach((b) => {
    const node = nodes[b.g];
    if (b.kind === 'counter') {
      node.add(mesh(slab(b.w - 0.04, b.h, b.d, { round: 0.08, bevel: 0.05 }), [woodMat, woodSide], b.x, b.y, b.z));
      node.add(mesh(new THREE.BoxGeometry(b.w - 0.04, 0.06, b.d + 0.05), mat('#a8322a', { roughness: 0.35 }), b.x, b.y + 0.12, b.z));
    } else if (b.kind === 'belt') {
      const t = belt.clone();
      t.needsUpdate = true;
      const len = b.w / b.d;
      t.repeat.set(len * b.belt, 1);
      const m = mat('#ffffff', { map: t, roughness: 0.55, metalness: 0.15 });
      node.add(mesh(new THREE.PlaneGeometry(b.w, b.d).rotateX(-Math.PI / 2), m, b.x, b.y + b.h / 2 + 0.002, b.z));
      node.add(mesh(new THREE.BoxGeometry(b.w, b.h - 0.02, b.d), mat('#39404a'), b.x, b.y - 0.01, b.z));
      const drum = new THREE.CylinderGeometry(b.h / 2, b.h / 2, b.d, 20).rotateX(Math.PI / 2);
      for (const e of [-1, 1]) node.add(mesh(drum, chrome, b.x + (e * b.w) / 2, b.y, b.z));
      for (const e of [-1, 1]) node.add(mesh(new THREE.BoxGeometry(b.w, 0.12, 0.1), chrome, b.x, b.y + b.h / 2 - 0.02, b.z + (e * b.d) / 2));
      tick.push(() => {
        t.offset.x = -run / b.d;
      });
    } else if (b.kind === 'teapot') node.add(teapot(b));
    else node.add(soyBottle(b));
  });
  tick.unshift((c) => {
    run += c.beltSpeed * c.dt;
  });

  // The table far below, laid for giants.
  const TABLE = -10;
  const lacquer = woodTexture('#6e2420', '#3d0f10', [5, 7]);
  root.add(mesh(new THREE.PlaneGeometry(130, 110).rotateX(-Math.PI / 2), mat('#ffffff', { map: lacquer, roughness: 0.32 }), 0, TABLE, -8, false));
  const plateGeo = new THREE.LatheGeometry([[0, 0], [3.4, 0], [4.4, 0.5], [4.7, 0.6], [4.6, 0.75], [3.3, 0.28], [0, 0.24]].map(([x, y]) => new THREE.Vector2(x, y)), 40);
  const spots = [[-15, -15, '#2b6f8f'], [2, -19, '#f2efe6'], [18, -13, '#d9a22f'], [-19, 6, '#f2efe6'], [19, 7, '#2f8f74'], [-34, -8, '#d9a22f'], [35, -20, '#2b6f8f'], [-33, -30, '#2f8f74'], [12, -36, '#f2efe6'], [-10, -36, '#a8322a']];
  root.add(many(plateGeo, mat('#ffffff', { roughness: 0.25 }), spots.map(([x, z, color]) => ({ x, y: TABLE, z, color }))));
  const rice = mat('#fbf8ee', { roughness: 0.9 });
  spots.forEach(([x, z], i) => {
    const g = new THREE.Group();
    g.position.set(x, TABLE + 0.3, z);
    g.rotation.y = i * 1.3;
    if (i % 3 === 2) {
      for (let k = 0; k < 3; k++) g.add(roll(1.05, 1.5, Math.cos(k * 2.1) * 1.35, Math.sin(k * 2.1) * 1.35));
    } else {
      const top = mat(i % 3 ? '#ff8b5e' : '#f2555a', { roughness: 0.4 });
      for (const k of [-1, 1]) {
        g.add(mesh(slab(1.5, 1.0, 3.6, { round: 0.7, bevel: 0.3 }), rice, k * 1.15, 0.6, 0, false));
        g.add(mesh(slab(1.85, 0.5, 4.3, { round: 0.6, bevel: 0.2 }), top, k * 1.15, 1.28, 0, false));
        for (let j = -1; j <= 1; j++) {
          const stripe = mesh(new THREE.BoxGeometry(1.5, 0.05, 0.14), mat('#ffd9c7'), k * 1.15, 1.54, j * 1.1, false);
          stripe.rotation.y = 0.5;
          g.add(stripe);
        }
      }
    }
    root.add(g);
  });
  const stick = new THREE.CylinderGeometry(0.34, 0.2, 34, 10).rotateZ(Math.PI / 2);
  for (const [z, r] of [[14.5, 0.05], [15.9, 0.0]]) {
    const m = mesh(stick, mat('#1f2430', { roughness: 0.3 }), 4, TABLE + 0.5, z, false);
    m.rotation.y = r;
    root.add(m);
  }
  root.add(mesh(new THREE.CylinderGeometry(3, 2.2, 0.8, 30), mat('#f2efe6', { roughness: 0.3 }), -4, TABLE + 0.4, 11.5, false));
  root.add(mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.05, 30), mat('#2a1410', { roughness: 0.08 }), -4, TABLE + 0.8, 11.5, false));

  // Paper lanterns and a patterned curtain behind.
  const paper = texture(256, 256, (g, w) => {
    g.fillStyle = '#ffe9bd';
    g.fillRect(0, 0, w, w);
    g.strokeStyle = 'rgba(160,80,30,.35)';
    g.lineWidth = 3;
    for (let y = 8; y < w; y += 20) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    g.fillStyle = '#d63a2b';
    for (const x of [0.25, 0.75]) {
      g.beginPath();
      g.arc(x * w, w / 2, 34, 0, 7);
      g.fill();
    }
  });
  const lampMat = mat('#ffffff', { map: paper, emissive: '#ffb45a', emissiveMap: paper, emissiveIntensity: 0.75 });
  const lamps = [];
  const caps = [];
  for (let i = 0; i < 7; i++) {
    const x = -21 + i * 7;
    const y = 3.4 + (i % 2) * 1.3;
    lamps.push({ x, y, z: -14.5, s: 1.5, sy: 1.75 });
    caps.push({ x, y: y + 1.7, z: -14.5 }, { x, y: y - 1.7, z: -14.5 });
  }
  root.add(many(new THREE.SphereGeometry(1, 24, 16), lampMat, lamps));
  root.add(many(new THREE.CylinderGeometry(0.62, 0.62, 0.24, 18), mat('#1f2430'), caps));
  const waves = texture(512, 256, (g, w, h) => {
    g.fillStyle = '#1d3f63';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#47698c';
    for (let j = 5; j >= 0; j--) {
      for (let i = -1; i < 5; i++) {
        const x = i * 128 + (j % 2) * 64;
        const y = h - j * 56 + 52;
        g.fillStyle = '#1d3f63';
        g.beginPath();
        g.arc(x, y, 64, Math.PI, 0);
        g.fill();
        for (const r of [62, 42, 22]) {
          g.lineWidth = 6;
          g.beginPath();
          g.arc(x, y, r, Math.PI, 0);
          g.stroke();
        }
      }
    }
  }, { repeat: [1, 1] });
  const cloth = mat('#ffffff', { map: waves, roughness: 0.9, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
    const c = mesh(new THREE.PlaneGeometry(9.4, 9, 8, 1), cloth, -25 + i * 10, -3.4, -27, false);
    root.add(c);
    tick.push((k) => {
      c.rotation.x = Math.sin(k.time * 0.9 + i) * 0.03;
    });
  }
  root.add(mesh(new THREE.BoxGeometry(70, 0.8, 0.8), mat('#5a2a1c'), 0, 1.5, -27, false));

  return {
    // Lamplight: warm from above, dim below the counter.
    sky: ['#2a1a22', '#54292a', '#7a3b2c'],
    fog: ['#5c2c28', 34, 92],
    sun: { color: '#ffdca6', power: 3.1, at: [7, 15, 8] },
    hemi: { sky: '#ffe6c8', ground: '#8a4038', power: 0.7 },
    studio: { top: '#ffd9a6', side: '#8a4d40', floor: '#7a3a30', power: 0.72 },
  };
}

function roll(r, h, x, z) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(r, r, h, 24, 1, true), mat('#1f3a2c', { roughness: 0.65 }), 0, h / 2, 0, false));
  g.add(mesh(new THREE.CylinderGeometry(r * 0.97, r * 0.97, h * 1.02, 24), mat('#fbf8ee', { roughness: 0.9 }), 0, h / 2, 0, false));
  g.add(mesh(new THREE.CylinderGeometry(r * 0.44, r * 0.44, h * 1.05, 16), mat('#ff7f50'), 0, h / 2, 0, false));
  g.position.set(x, 0, z);
  return g;
}

function teapot(b) {
  const g = new THREE.Group();
  const iron = mat('#2f7d78', { roughness: 0.42 });
  const dark = mat('#1c4c4a', { roughness: 0.42 });
  g.add(mesh(slab(b.w, b.h * 0.86, b.d, { round: 0.42, bevel: 0.2 }), iron, 0, -b.h * 0.07, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.4, 0.46, 0.14, 24), dark, 0, b.h * 0.41, 0));
  g.add(mesh(new THREE.SphereGeometry(0.11, 12, 10), mat('#ffc61a'), 0, b.h * 0.52, 0));
  const spout = mesh(new THREE.CylinderGeometry(0.1, 0.19, 0.62, 12), iron, 0, 0.12, b.d / 2 + 0.12);
  spout.rotation.x = 0.75;
  g.add(spout);
  const handle = mesh(new THREE.TorusGeometry(0.6, 0.055, 8, 24, Math.PI), dark, 0, b.h * 0.36, 0);
  handle.rotation.y = Math.PI / 2;
  g.add(handle);
  g.position.set(b.x, b.y, b.z);
  return g;
}

function soyBottle(b) {
  const g = new THREE.Group();
  g.add(mesh(slab(b.w, b.h * 0.72, b.d, { round: 0.3, bevel: 0.12 }), mat('#4a1f14', { roughness: 0.12 }), 0, -b.h * 0.14, 0));
  g.add(mesh(new THREE.BoxGeometry(b.w * 0.8, b.h * 0.34, b.d + 0.02), mat('#fff3d9', { roughness: 0.8 }), 0, -b.h * 0.14, 0));
  g.add(mesh(new THREE.SphereGeometry(0.17, 16, 12).scale(1, 1, 0.2), mat('#d63a2b'), 0, -b.h * 0.14, b.d / 2 + 0.02));
  g.add(mesh(new THREE.CylinderGeometry(0.36, 0.52, b.h * 0.3, 22), mat('#d63a2b', { roughness: 0.35 }), 0, b.h * 0.35, 0));
  g.position.set(b.x, b.y, b.z);
  return g;
}

// ================================================================ Thin ice

function buildIce(s) {
  const { arena, root, nodes, tick } = s;
  const r = random(21);

  const snow = texture(512, 512, (g, w) => {
    g.fillStyle = '#eef7fb';
    g.fillRect(0, 0, w, w);
    for (let i = 0; i < 90; i++) {
      const x = r() * w;
      const y = r() * w;
      const rad = 20 + r() * 70;
      const c = g.createRadialGradient(x, y, 0, x, y, rad);
      const tint = r() > 0.5 ? '255,255,255' : '190,221,236';
      c.addColorStop(0, `rgba(${tint},.5)`);
      c.addColorStop(1, `rgba(${tint},0)`);
      g.fillStyle = c;
      // Wrap round the edges so repeats do not show.
      for (const ox of [-w, 0, w]) {
        for (const oy of [-w, 0, w]) {
          g.setTransform(1, 0, 0, 1, ox, oy);
          g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    // Skate-like scratches show how slippery it is.
    g.strokeStyle = 'rgba(120,175,200,.35)';
    for (let i = 0; i < 34; i++) {
      g.lineWidth = 1 + r();
      g.beginPath();
      const x = r() * w;
      const y = r() * w;
      const a = r() * TAU;
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * 40, y + Math.sin(a) * 40, x + Math.cos(a + 0.5) * 90, y + Math.sin(a + 0.5) * 90);
      g.stroke();
    }
  }, { repeat: [0.17, 0.17] });
  const topMat = mat('#ffffff', { map: snow, roughness: 0.38 });
  const sideMat = mat('#8fd3ea', { roughness: 0.2, emissive: '#3aa0c8', emissiveIntensity: 0.22 });
  const crackMat = arena.groups.map(() => new THREE.MeshBasicMaterial({ map: null, transparent: true, opacity: 0, depthWrite: false, color: '#2d7fa3' }));
  const crackArt = texture(512, 512, (g, w) => {
    g.clearRect(0, 0, w, w);
    g.strokeStyle = '#fff';
    g.lineCap = 'round';
    const branch = (x, y, a, len, width) => {
      if (width < 1.2) return;
      let px = x;
      let py = y;
      for (let i = 0; i < 5; i++) {
        a += (r() - 0.5) * 0.9;
        const nx = px + Math.cos(a) * (len / 5);
        const ny = py + Math.sin(a) * (len / 5);
        g.lineWidth = width * (1 - i * 0.12);
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(nx, ny);
        g.stroke();
        px = nx;
        py = ny;
        if (r() < 0.45) branch(px, py, a + (r() > 0.5 ? 0.8 : -0.8), len * 0.5, width * 0.6);
      }
    };
    for (let i = 0; i < 6; i++) branch(w / 2, w / 2, (i / 6) * TAU + r() * 0.5, w * 0.6, 9);
  }, { srgb: false });
  crackMat.forEach((m) => {
    m.alphaMap = null;
    m.map = crackArt;
  });

  arena.boxes.forEach((b) => {
    const node = nodes[b.g];
    if (b.kind === 'ice') {
      node.add(mesh(slab(b.w, b.h, b.d, { bevel: 0.07, wobble: r }), [topMat, sideMat], b.x, b.y, b.z));
      const crack = mesh(new THREE.PlaneGeometry(b.w * 0.94, b.d * 0.94).rotateX(-Math.PI / 2), crackMat[b.g], b.x, b.y + b.h / 2 + 0.012, b.z, false);
      node.add(crack);
    } else {
      const block = new THREE.Group();
      block.position.set(b.x, b.y, b.z);
      block.add(mesh(slab(b.w, b.h, b.d, { round: 0.1, bevel: 0.1 }), mat('#a8e0f2', { roughness: 0.12, emissive: '#4fb3d6', emissiveIntensity: 0.25 })));
      block.add(mesh(slab(b.w * 0.98, 0.16, b.d * 0.98, { round: 0.3, bevel: 0.07 }), topMat, 0, b.h / 2 - 0.02, 0));
      node.add(block);
    }
  });
  tick.push((c) => {
    c.groups.forEach((g, i) => {
      const want = g.state === 1 ? 0.95 : g.state === 2 ? 1 : 0;
      crackMat[i].opacity += (want - crackMat[i].opacity) * Math.min(1, c.dt * 6);
    });
  });

  // Sea, with a drifting ripple map.
  const ripples = texture(256, 256, (g, w) => {
    const img = g.createImageData(w, w);
    const wave = (x, y) => {
      let v = 0;
      for (const [fx, fy, a, p] of [[1, 2, 1, 0], [3, 1, 0.6, 1], [2, 5, 0.45, 2], [6, 3, 0.3, 4], [4, 8, 0.22, 5]]) v += Math.sin(((x * fx + y * fy) / w) * TAU + p + Math.sin((y / w) * TAU * 2) * 0.6) * a;
      return v;
    };
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        const dx = wave(x + 1, y) - wave(x - 1, y);
        const dy = wave(x, y + 1) - wave(x, y - 1);
        const i = (y * w + x) * 4;
        img.data[i] = 128 - dx * 260;
        img.data[i + 1] = 128 + dy * 260;
        img.data[i + 2] = 235;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false, repeat: [16, 16] });
  const sea = mesh(new THREE.PlaneGeometry(220, 220).rotateX(-Math.PI / 2), mat('#1a7fa0', { normalMap: ripples, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.2, metalness: 0.05 }), 0, arena.water, 0, false);
  sea.receiveShadow = true;
  root.add(sea);
  tick.push((c) => {
    ripples.offset.set(c.time * 0.012, c.time * 0.02);
  });

  // Drifting crumbs of ice, icebergs, and a rather invested crowd.
  const crumbs = [];
  for (let i = 0; i < 70; i++) {
    const a = r() * TAU;
    const d = 19 + r() * 34;
    crumbs.push({ x: Math.cos(a) * d, y: arena.water + 0.02, z: Math.sin(a) * d, ry: r() * TAU, sx: 0.3 + r() * 1.1, sz: 0.3 + r() * 1 });
  }
  root.add(many(new THREE.CylinderGeometry(1, 0.92, 0.24, 7), mat('#e6f4f9', { roughness: 0.5 }), crumbs));
  const bergGeo = new THREE.IcosahedronGeometry(1, 1);
  {
    const p = bergGeo.attributes.position;
    const seen = new Map();
    for (let i = 0; i < p.count; i++) {
      const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      if (!seen.has(k)) seen.set(k, 0.75 + r() * 0.5);
      const m = seen.get(k);
      p.setXYZ(i, p.getX(i) * m, p.getY(i) * m, p.getZ(i) * m);
    }
    bergGeo.computeVertexNormals();
  }
  const bergs = [[-24, -26, 7, 6], [-9, -36, 9, 8], [14, -34, 8, 10], [30, -24, 8, 6], [-38, -8, 8, 7], [40, -4, 9, 8], [-27, 12, 5, 3], [29, 13, 6, 3.4]]
    .map(([x, z, w, h], i) => ({ x, y: arena.water, z, sx: w, sy: h, sz: w * 0.8, ry: i * 1.1 }));
  root.add(many(bergGeo, mat('#dff2fa', { roughness: 0.55, flatShading: true, emissive: '#6fb9d8', emissiveIntensity: 0.14 }), bergs));

  const seats = [];
  for (const [x, z, n] of [[-15.6, -10.5, 3], [15.8, -10, 3], [-16.6, 5.5, 2], [16.8, 6.5, 2], [0, -16.6, 4]]) {
    root.add(mesh(slab(1.4 + n * 1.15, 0.7, 2.4, { bevel: 0.06, wobble: r }), [topMat, sideMat], x, arena.water + 0.1, z));
    for (let i = 0; i < n; i++) seats.push({ x: x + (i - (n - 1) / 2) * 1.15, y: arena.water + 0.45, z: z + (r() - 0.5) * 0.6, a: Math.atan2(-x, -z), p: r() * 9 });
  }
  root.add(penguins(seats, tick));

  return {
    // Polar afternoon: a low peach sun against blue ice.
    sky: ['#6fb4de', '#f6d8cf', '#ffe9d6'],
    fog: ['#e3dfe6', 36, 110],
    sun: { color: '#ffdcb8', power: 3.2, at: [-12, 11, 8] },
    hemi: { sky: '#cfe6ff', ground: '#6fa9c8', power: 0.72 },
    studio: { top: '#bfe0f5', side: '#dfe3ee', floor: '#6fb0cf', power: 0.66 },
  };
}

function penguins(seats, tick) {
  const g = new THREE.Group();
  const parts = [
    [new THREE.CapsuleGeometry(0.34, 0.5, 6, 16), mat('#262a35', { roughness: 0.6 }), [0, 0.6, 0]],
    [new THREE.CapsuleGeometry(0.28, 0.42, 6, 14).scale(0.92, 1, 0.8), mat('#ffffff', { roughness: 0.8 }), [0, 0.54, 0.13]],
    [new THREE.ConeGeometry(0.08, 0.24, 8).rotateX(Math.PI / 2), mat('#ff9a2e'), [0, 1.02, 0.4]],
    [new THREE.SphereGeometry(0.05, 8, 6), mat('#ffffff'), [0.13, 1.1, 0.27]],
    [new THREE.SphereGeometry(0.05, 8, 6), mat('#ffffff'), [-0.13, 1.1, 0.27]],
    [new THREE.SphereGeometry(0.1, 8, 6).scale(1, 0.4, 1.4), mat('#ff9a2e'), [0.14, 0.03, 0.2]],
    [new THREE.SphereGeometry(0.1, 8, 6).scale(1, 0.4, 1.4), mat('#ff9a2e'), [-0.14, 0.03, 0.2]],
  ].map(([geo, m, at]) => {
    geo.translate(...at);
    const i = many(geo, m, seats);
    i.frustumCulled = false;
    g.add(i);
    return i;
  });
  const o = new THREE.Object3D();
  tick.push((c) => {
    const joy = Math.max(0, c.cheer || 0);
    seats.forEach((s, i) => {
      const hop = joy > 0 ? Math.abs(Math.sin(c.time * 11 + s.p)) * 0.4 * Math.min(1, joy) : 0;
      o.position.set(s.x, s.y + hop, s.z);
      o.rotation.set(0, s.a + Math.sin(c.time * 0.7 + s.p) * 0.35, Math.sin(c.time * (joy > 0 ? 11 : 2.2) + s.p) * (joy > 0 ? 0.16 : 0.05), 'YXZ');
      o.updateMatrix();
      for (const m of parts) m.setMatrixAt(i, o.matrix);
    });
    for (const m of parts) m.instanceMatrix.needsUpdate = true;
  });
  return g;
}
