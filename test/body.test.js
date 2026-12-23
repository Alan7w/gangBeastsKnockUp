import test from 'node:test';
import assert from 'node:assert/strict';
import { World, HOLD } from '../public/shared/sim.js';
import { BTN, RIDE, SPINE, NECK, KICK, AIR } from '../public/shared/constants.js';

function world(arena = 0) {
  const w = new World(arena, { seed: 3, forever: true });
  w.props = [];
  return w;
}
function run(w, ticks, each) {
  const seen = [];
  for (let i = 0; i < ticks; i++) {
    each?.(i);
    w.step();
    seen.push(...w.events);
    w.events = [];
  }
  return seen;
}
const EAST = Math.PI / 2;

test('stands still and upright', () => {
  const w = world();
  const p = w.addPlayer(1, { x: -4, y: 0, z: 0 });
  run(w, 240);
  assert.ok(p.grounded);
  assert.ok(Math.abs(p.parts[0].y - RIDE) < 0.05);
  assert.ok(Math.hypot(p.parts[0].x + 4, p.parts[0].z) < 0.1);
  assert.ok(p.parts[2].y > RIDE + SPINE + NECK - 0.08);
});

test('walks, stops, and jumps onto a gift box', () => {
  const w = world();
  const p = w.addPlayer(1, { x: 0, y: 0, z: 3.5, yaw: EAST });
  p.input.x = 1;
  run(w, 24);
  assert.ok(p.parts[0].vx > 4.5, 'reaches full speed quickly');
  p.input.pressed = BTN.JUMP;
  run(w, 80, () => {
    // Ease off once above the box, as a person would.
    p.input.x = p.parts[0].x < 2.8 ? 1 : p.parts[0].x > 3.7 ? -1 : 0;
  });
  assert.ok(p.grounded && p.parts[0].y > 1.1 + RIDE - 0.1, `on top of the box, at ${p.parts[0].y}`);
});

test('enough punches knock someone flat, and they get back up', () => {
  const w = world();
  const a = w.addPlayer(1, { x: -5, y: 0, z: 0, yaw: EAST });
  const b = w.addPlayer(2, { x: -3.9, y: 0, z: 0 });
  const seen = run(w, 260, (i) => {
    a.input.x = b.parts[0].x - a.parts[0].x > 1.05 ? 1 : 0;
    if (i % 21 === 0) a.input.pressed = BTN.PUNCH;
  });
  const hits = seen.filter((e) => e.k === 'hit').length;
  assert.ok(seen.some((e) => e.k === 'ko' && e.id === 2 && e.by === 1), `ko after ${hits} hits`);
  assert.ok(hits >= 5, 'it takes several hits');
  a.input.x = 0;
  const later = run(w, 60 * 7);
  assert.ok(later.some((e) => e.k === 'wake' && e.id === 2) || !b.ko);
});

// Hold punch long enough to wind up, step in, and let go.
function haymaker(w, a, b, wind = 55) {
  a.input.held = BTN.PUNCH;
  const seen = run(w, wind, () => {
    const d = b.parts[0].x - a.parts[0].x;
    a.input.x = d > 1.15 ? 1 : 0;
  });
  a.input.held = 0;
  a.input.x = 0;
  return seen.concat(run(w, 34));
}

test('hard punches: three clean haymakers at most, and they are out cold', () => {
  const w = world();
  const a = w.addPlayer(1, { x: -6, y: 0, z: 0, yaw: EAST });
  const b = w.addPlayer(2, { x: -4.9, y: 0, z: 0 });
  let n = 0;
  let out = null;
  while (n < 6 && !out) {
    n++;
    const seen = haymaker(w, a, b);
    assert.ok(seen.some((e) => e.k === 'hit' && e.how === 'slam'), `swing ${n} connects`);
    out = seen.find((e) => e.k === 'ko');
    if (!out) run(w, 40, () => { a.input.x = b.parts[0].x - a.parts[0].x > 1.15 ? 1 : 0; });
  }
  assert.ok(out && n >= 2 && n <= 3, `out cold after ${n}`);
  assert.ok(b.ko && b.limp > 3, 'and stays down a while');
  const low = run(w, 60) && b.parts[2].y;
  assert.ok(low < 0.75, `lying down, head at ${low.toFixed(2)}`);
});

test('a tap is a quick jab, and being hit spoils a wind-up', () => {
  const w = world();
  const a = w.addPlayer(1, { x: -6, y: 0, z: 0, yaw: EAST });
  a.input.pressed = BTN.PUNCH;
  a.input.held = BTN.PUNCH;
  let seen = run(w, 6);
  a.input.held = 0;
  seen = seen.concat(run(w, 60));
  assert.ok(seen.some((e) => e.k === 'swing') && !seen.some((e) => e.k === 'slam'));
  const b = w.addPlayer(2, { x: -4.9, y: 0, z: 0, yaw: -EAST });
  a.input.held = BTN.PUNCH;
  run(w, 40);
  assert.ok(a.charge > 0.2);
  b.input.pressed = BTN.PUNCH;
  run(w, 12);
  assert.equal(a.act.kind, 0);
});

test('a flurry leaves you dizzy, slow and easier to finish', () => {
  const w = world();
  const a = w.addPlayer(1, { x: -6, y: 0, z: 0, yaw: EAST });
  const b = w.addPlayer(2, { x: -4.95, y: 0, z: 0 });
  const seen = run(w, 150, (i) => {
    a.input.x = b.parts[0].x - a.parts[0].x > 1.05 ? 1 : 0;
    if (i % 21 === 0) a.input.pressed = BTN.PUNCH;
    if (b.dizzy > 0) a.input.x = a.input.pressed = 0;
  });
  assert.ok(seen.some((e) => e.k === 'dizzy' && e.id === 2));
  const from = b.air;
  w.strike(a, b, 1, 1, 0, 0, 5, 10, 'punch');
  assert.ok(b.dizzy <= 0 || from - b.air > 10);
  assert.ok(AIR.koTime > 4);
});

test('mashing buttons gets you up sooner', () => {
  const time = (mash) => {
    const w = world();
    const p = w.addPlayer(1, { x: -4, y: 0, z: 0 });
    p.ko = true;
    p.limp = 3.2;
    let t = 0;
    while (p.limp > 0 && t < 600) {
      if (mash && t % 8 === 0) p.input.pressed = BTN.JUMP;
      w.step();
      t++;
    }
    return t;
  };
  assert.ok(time(true) < time(false) * 0.6);
});

test('flying kick lands, and always costs the kicker a tumble', () => {
  const w = world();
  const a = w.addPlayer(1, { x: -5, y: 0, z: 0, yaw: EAST });
  w.addPlayer(2, { x: -2.4, y: 0, z: 0 });
  run(w, 15);
  a.input.x = 1;
  a.input.pressed = BTN.JUMP;
  run(w, 9);
  a.input.pressed = BTN.PUNCH;
  let fell = false;
  const seen = run(w, 50, () => {
    fell ||= a.limp > 0;
  });
  assert.ok(seen.some((e) => e.k === 'hit' && e.how === 'kick' && e.n === KICK.damage));
  assert.ok(fell);
});

test('grab, lift and throw a flat body over the edge', () => {
  const w = world();
  const a = w.addPlayer(1, { x: 6.2, y: 0, z: 0, yaw: EAST });
  const b = w.addPlayer(2, { x: 7.3, y: 0, z: 0 });
  b.ko = true;
  b.air = 0;
  b.limp = 6;
  run(w, 20);
  a.input.held = BTN.GRAB;
  run(w, 50);
  assert.equal(a.hoist, 1);
  assert.ok(b.parts[1].y > 1.85, 'held overhead');
  assert.ok(a.grounded && a.parts[2].y > 1.25, 'the carrier stays on their feet');
  a.input.held = 0;
  const seen = run(w, 150);
  assert.ok(seen.some((e) => e.k === 'throw' && e.who === 2));
  const fall = seen.find((e) => e.k === 'fall');
  assert.deepEqual([fall?.id, fall?.by, fall?.how], [2, 1, 'throw']);
});

test('someone awake can wriggle free, faster by mashing', () => {
  const free = (mash) => {
    const w = world();
    const a = w.addPlayer(1, { x: -5, y: 0, z: 0, yaw: EAST });
    const b = w.addPlayer(2, { x: -4, y: 0, z: 0 });
    run(w, 10);
    a.input.held = BTN.GRAB;
    for (let t = 0; t < 600; t++) {
      if (mash && t % 9 === 0) b.input.pressed = BTN.JUMP;
      w.step();
      if (w.events.some((e) => e.k === 'break')) return t;
      w.events = [];
    }
    return Infinity;
  };
  const slow = free(false);
  const fast = free(true);
  assert.ok(slow < 260, `lets go on its own after ${slow}`);
  assert.ok(fast < slow * 0.75, `${fast} against ${slow}`);
});

test('headbutt while holding', () => {
  const w = world();
  const a = w.addPlayer(1, { x: -5, y: 0, z: 0, yaw: EAST });
  w.addPlayer(2, { x: -4, y: 0, z: 0 });
  run(w, 10);
  a.input.held = BTN.GRAB;
  run(w, 25);
  a.input.pressed = BTN.PUNCH;
  assert.ok(run(w, 30).some((e) => e.k === 'hit' && e.how === 'butt'));
});

for (const [arena, start, dir, name] of [[0, { x: 8.0, y: 0, z: 0 }, 1, 'car lot'], [1, { x: 7.2, y: 0.35, z: 0 }, 1, 'sushi counter'], [2, { x: 8.8, y: 0, z: 0 }, 1, 'ice']]) {
  test(`catch the edge and climb back up: ${name}`, () => {
    const w = world(arena);
    const p = w.addPlayer(1, { ...start, yaw: EAST });
    run(w, 10);
    p.input.x = dir;
    let hung = 0;
    let caught = false;
    run(w, 260, () => {
      const edge = start.x + 0.5;
      if (!p.grounded && p.parts[0].x > edge) {
        p.input.held = BTN.GRAB;
        p.input.x = 0;
      }
      if (p.hold[0]?.type === HOLD.LEDGE) {
        caught = true;
        if (++hung === 25) p.input.pressed = BTN.JUMP;
      }
      if (caught && !p.hold[0]) p.input.held = 0;
    });
    assert.ok(caught, 'caught the edge');
    assert.ok(p.grounded, 'standing again');
    assert.ok(p.parts[0].x < start.x + 0.7, 'back on the floor');
  });
}

test('the blower lifts you and sets you down', () => {
  const w = world();
  const p = w.addPlayer(1, { x: 0, y: 0, z: 0 });
  let high = 0;
  run(w, 60 * 9, () => {
    high = Math.max(high, p.parts[0].y);
  });
  assert.ok(high > 4 && high < 7.5, `rose to ${high}`);
});

test('belts carry you, ice slides you', () => {
  const s = world(1);
  const a = s.addPlayer(1, { x: 0, y: 0, z: 3.5 });
  run(s, 150);
  assert.ok(a.parts[0].x > 2.5, 'moved along by the belt');
  const slide = (arena) => {
    const w = world(arena);
    const p = w.addPlayer(1, { x: -2.2, y: 0, z: arena ? 1 : 6, yaw: EAST });
    p.input.x = 1;
    run(w, 30);
    const x = p.parts[0].x;
    p.input.x = 0;
    run(w, 60);
    return p.parts[0].x - x;
  };
  assert.ok(slide(2) > slide(0) * 1.8);
});

test('ice sinks under a crowd, small slabs most', () => {
  const w = world(2);
  for (let i = 0; i < 4; i++) w.addPlayer(i + 1, { x: 8 + (i % 2) * 0.7, y: 0, z: -0.4 + Math.floor(i / 2) * 0.8 });
  run(w, 200);
  assert.ok(w.groups[10].oy < -0.5, `sank to ${w.groups[10].oy}`);
});
