// The three arenas, as plain data. The physics reads this, and so does the
// scenery code, so what you see is always what you stand on.
//
// A box sits in a "group". Groups move as one: they shake, fall or sink.

const TAU = Math.PI * 2;

function ring(n, radius, y = 0, turn = 0) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU + turn;
    return { x: Math.sin(a) * radius, y, z: Math.cos(a) * radius };
  });
}

// ---------------------------------------------------------------- Grand opening
// A show platform on scaffolding, high over a used-car lot. A blower in the
// middle fires you into the air. The floor drops away from the outside in.

export const LOT_TILE = 3.5;

function lot() {
  const size = LOT_TILE;
  const boxes = [];
  const groups = [];
  const outer = [];
  const inner = [];
  let center = -1;
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 5; i++) {
      const edgeI = i === 0 || i === 4;
      const edgeJ = j === 0 || j === 4;
      if (edgeI && edgeJ) continue;
      const g = groups.length;
      const x = (i - 2) * size;
      const z = (j - 2) * size;
      groups.push({ x, z, w: size, d: size });
      boxes.push({ x, y: -0.4, z, w: size, h: 0.8, d: size, g, kind: 'deck' });
      if (i === 2 && j === 2) center = g;
      else if (edgeI || edgeJ) outer.push(g);
      else inner.push(g);
    }
  }
  const at = (x, z) => groups.findIndex((g) => g.x === x && g.z === z);
  boxes.push({ x: -size, y: 0.55, z: -size, w: 1.7, h: 1.1, d: 1.7, g: at(-size, -size), kind: 'gift' });
  boxes.push({ x: size, y: 0.55, z: size, w: 1.7, h: 1.1, d: 1.7, g: at(size, size), kind: 'gift' });
  return {
    id: 'lot',
    name: 'Grand opening',
    tip: 'Stand on the blower for a lift. The floor drops from the outside in.',
    boxes,
    groups,
    killY: -11,
    fans: [{ x: 0, z: 0, r: 1.55, h: 6.2, every: 9, warn: 1.1, on: 2.2, speed: 9.6 }],
    drop: { start: 42, every: 3.6, shake: 1.6, order: [outer, inner, [center]] },
    spawns: ring(10, 5.4, 0, 0.471),
    props: [
      { kind: 'tire', x: -7.2, z: 0.9 },
      { kind: 'tire', x: 7.2, z: -0.9 },
      { kind: 'ball', x: 0.9, z: 7.2 },
      { kind: 'cone', x: -0.9, z: -7.2 },
    ],
    drops: ['tire', 'ball', 'cone'],
    bounds: { x: size * 2.5, z: size * 2.5 },
  };
}

// ---------------------------------------------------------------- Sushi belt
// A counter between two belts that run in opposite directions. The belts carry
// you off the ends, and they keep getting faster.

function sushi() {
  const boxes = [];
  const groups = [];
  const seg = 3.2;
  const counter = [];
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * seg;
    const g = groups.length;
    groups.push({ x, z: 0, w: seg, d: 3.2 });
    boxes.push({ x, y: -0.2, z: 0, w: seg, h: 1.1, d: 3.2, g, kind: 'counter' });
    counter.push(g);
  }
  const beltA = groups.length;
  groups.push({ x: 0, z: 3.5, w: 18.4, d: 3.7, fixed: true });
  boxes.push({ x: 0, y: -0.35, z: 3.5, w: 18.4, h: 0.7, d: 3.7, g: beltA, kind: 'belt', belt: 1 });
  const beltB = groups.length;
  groups.push({ x: 0, z: -3.5, w: 18.4, d: 3.7, fixed: true });
  boxes.push({ x: 0, y: -0.35, z: -3.5, w: 18.4, h: 0.7, d: 3.7, g: beltB, kind: 'belt', belt: -1 });
  boxes.push({ x: -5.7, y: 1.0, z: 0, w: 1.3, h: 1.3, d: 1.3, g: counter[0], kind: 'teapot' });
  boxes.push({ x: 5.7, y: 1.0, z: 0, w: 1.3, h: 1.3, d: 1.3, g: counter[4], kind: 'soy' });
  return {
    id: 'sushi',
    name: 'Sushi belt',
    tip: 'The belts carry you off the ends, and they speed up.',
    boxes,
    groups,
    killY: -9,
    fans: [],
    belt: { speed: 2.2, rampStart: 18, rampEnd: 95, max: 5.6, final: 8 },
    drop: { start: 48, every: 8, shake: 1.6, order: [[counter[0], counter[4]], [counter[1], counter[3]], [counter[2]]] },
    spawns: [
      { x: -5.8, z: 3.5 }, { x: 0, z: 3.5 }, { x: 5.8, z: 3.5 },
      { x: -5.8, z: -3.5 }, { x: 0, z: -3.5 }, { x: 5.8, z: -3.5 },
      { x: -2, z: 0 }, { x: 2, z: 0 }, { x: -2.9, z: 3.5 }, { x: 2.9, z: -3.5 },
    ].map((s) => ({ ...s, y: 0.35 })),
    props: [],
    spawner: { kind: 'maki', every: 5, max: 6, from: [{ x: -8.4, z: 3.5 }, { x: 8.4, z: -3.5 }] },
    drops: ['maki', 'maki', 'ball'],
    bounds: { x: 9.2, z: 5.4 },
  };
}

// ---------------------------------------------------------------- Thin ice
// Floating slabs. Slippery, and they sink when a crowd stands on them. One by
// one they crack and go under.

function ice() {
  const boxes = [];
  const groups = [];
  const slab = (x, z, w, d) => {
    const g = groups.length;
    groups.push({ x, z, w, d, float: true });
    boxes.push({ x, y: -0.45, z, w, h: 0.9, d, g, kind: 'ice', ice: true });
    return g;
  };
  const center = slab(0, 0, 5.4, 5.4);
  const n = 4.95;
  const sides = [slab(0, -n, 5, 3.6), slab(n, 0, 3.6, 5), slab(0, n, 5, 3.6), slab(-n, 0, 3.6, 5)];
  const corners = [slab(n, -n, 4, 4), slab(n, n, 4, 4), slab(-n, n, 4, 4), slab(-n, -n, 4, 4)];
  const far = 8.35;
  const small = [slab(0, -far, 2.6, 2.3), slab(far, 0, 2.3, 2.6), slab(0, far, 2.6, 2.3), slab(-far, 0, 2.3, 2.6)];
  boxes.push({ x: 5.5, y: 0.55, z: -5.5, w: 1.5, h: 1.1, d: 1.5, g: corners[0], kind: 'iceblock' });
  boxes.push({ x: -5.5, y: 0.55, z: 5.5, w: 1.5, h: 1.1, d: 1.5, g: corners[2], kind: 'iceblock' });
  return {
    id: 'ice',
    name: 'Thin ice',
    tip: 'Slippery. Slabs sink under a crowd, and the water is freezing.',
    boxes,
    groups,
    killY: -1.75,
    water: -0.62,
    fans: [],
    drop: { start: 30, every: 6, shake: 2.2, order: [small, corners, sides, [center]] },
    spawns: [
      { x: 0, z: -n }, { x: n, z: 0 }, { x: 0, z: n }, { x: -n, z: 0 },
      { x: 4.1, z: -4.1 }, { x: 4.7, z: 4.7 }, { x: -4.1, z: 4.1 }, { x: -4.7, z: -4.7 },
      { x: 1.4, z: -1.1 }, { x: -1.4, z: 1.1 },
    ].map((s) => ({ ...s, y: 0 })),
    props: [
      { kind: 'snow', x: 0, z: 0 },
      { kind: 'snow', x: 5.9, z: 1.3 },
      { kind: 'snow', x: -5.9, z: -1.3 },
    ],
    drops: ['snow', 'snow', 'ball'],
    bounds: { x: 9.5, z: 9.5 },
  };
}

export const ARENAS = [lot(), sushi(), ice()];
export const arenaIndex = (id) => ARENAS.findIndex((a) => a.id === id);
