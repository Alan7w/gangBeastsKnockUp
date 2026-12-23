import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../public/shared/room.js';
import { Predictor } from '../public/predict.js';
import { Timeline, mixPose } from '../public/timeline.js';
import { encodeInput, decodeInput, decodeWorld } from '../public/shared/protocol.js';
import { PHASE, BTN, DT } from '../public/shared/constants.js';

// A server and one browser with a slow line between them, in virtual time.
export function simulate({ delay, jitter = 0, ticks, input, setup, bots = 0, seed = 5 }) {
  const up = [];
  const down = [];
  let now = 0;
  let r = 1;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const post = (q, d) => {
    // Sockets keep order, so nothing overtakes.
    const at = Math.max(now + delay + rnd() * jitter, q.length ? q[q.length - 1].at : 0);
    q.push({ at, d });
  };
  const room = new Room('TEST', { seed });
  const c = { send: (d) => typeof d !== 'string' && post(down, d.slice().buffer), close() {} };
  const m = room.join(c, { name: 'Ana' });
  for (let i = 0; i < bots; i++) room.addBot();
  room.world.props = [];
  setup?.(room, m);
  const pr = new Predictor();
  pr.reset(0, m.id);
  const tl = new Timeline();
  const log = [];
  let sends = 0;
  for (let i = 0; i < ticks; i++) {
    now = i * DT;
    while (up.length && up[0].at <= now) room.input(m, new DataView(up.shift().d));
    room.step();
    while (down.length && down[0].at <= now) {
      const s = decodeWorld(down.shift().d);
      tl.push(s, now);
      pr.sync(s);
    }
    const move = pr.tick(input(i, room, m));
    if (move.news) {
      post(up, encodeInput(move));
      sends++;
    }
    const s = tl.sample(now);
    const seen = s && s.b.players.get(m.id) ? mixPose(s.a.players.get(m.id), s.b.players.get(m.id), s.k) : null;
    const shown = seen ? pr.pose(DT, 1, seen) : null;
    log.push({
      i, shownX: shown?.pos?.[3], shownZ: shown?.pos?.[5], seenX: seen?.pos?.[3], trueX: room.world.player(m.id).parts[1].x, trueZ: room.world.player(m.id).parts[1].z, error: pr.error, trust: pr.trust,
    });
  }
  return { log, room, m, pr, perSecond: sends / (ticks * DT) };
}
const idle = { x: 0, z: 0, held: 0, pressed: 0 };

test('input survives the wire, and junk does not', () => {
  const i = { seq: 70000, x: -1, z: 0.5, held: 5, pressed: 2 };
  const o = decodeInput(new DataView(encodeInput(i)));
  assert.deepEqual([o.seq, o.x, o.held, o.pressed], [70000, -1, 5, 2]);
  assert.ok(Math.abs(o.z - 0.5) < 0.01);
  assert.equal(decodeInput(new DataView(new ArrayBuffer(3))), null);
  assert.equal(decodeInput(new DataView(new ArrayBuffer(9))), null);
});

test('at 150 ms away, your own moves still show at once and match the server', () => {
  const { log } = simulate({
    delay: 0.075, ticks: 420,
    // Walk about in the open, and hop twice.
    input: (i) => (i < 90 ? idle : { x: Math.sin(i / 40), z: Math.cos(i / 31), held: 0, pressed: i === 160 || i === 280 ? BTN.JUMP : 0 }),
  });
  const worst = Math.max(...log.slice(120).map((l) => l.error));
  assert.ok(worst < 0.03, `largest correction ${worst.toFixed(3)} m`);
  const from = log[89];
  const shown = log.findIndex((l) => l.i > 89 && Math.abs(l.shownZ - from.shownZ) > 0.03) - 89;
  const seen = log.findIndex((l) => l.i > 89 && Math.abs(l.seenX - from.seenX) + 0 > 0.03) - 89;
  assert.ok(shown <= 5, `own movement visible after ${shown} ticks`);
  assert.ok(seen > shown + 6, `would have taken ${seen} without prediction`);
});

test('an uneven line (80 to 130 ms) stays smooth', () => {
  const { log } = simulate({ delay: 0.04, jitter: 0.025, ticks: 600, input: (i) => (i < 90 ? idle : { x: Math.sin(i / 26) * 0.8, z: Math.cos(i / 23) * 0.8, held: 0, pressed: 0 }) });
  // Bodies sway as they run, so compare with the server's own motion.
  const biggest = (x, z) => Math.max(...log.slice(122).map((l, i) => Math.hypot(l[x] - log[121 + i][x], l[z] - log[121 + i][z])));
  const shown = biggest('shownX', 'shownZ');
  const real = biggest('trueX', 'trueZ');
  assert.ok(shown < real + 0.03, `largest step ${shown.toFixed(3)} m, on the server ${real.toFixed(3)} m`);
});

test('in a brawl the picture never strays far from the truth for long', () => {
  const { log } = simulate({
    delay: 0.05, jitter: 0.015, ticks: 60 * 40, bots: 5,
    input: (i) => ({ x: Math.sin(i / 60) * 0.7, z: Math.cos(i / 44) * 0.7, held: i % 200 > 150 ? BTN.GRAB : 0, pressed: i % 23 === 0 ? BTN.PUNCH : i % 170 === 0 ? BTN.JUMP : 0 }),
  });
  const gaps = log.slice(120).filter((l) => l.shownX !== undefined).map((l) => Math.hypot(l.shownX - l.trueX, l.shownZ - l.trueZ)).sort((a, b) => a - b);
  // You are shown a little ahead of the server on purpose: about one trip's worth of running.
  assert.ok(gaps[Math.floor(gaps.length * 0.5)] < 0.6, `typical gap ${gaps[Math.floor(gaps.length * 0.5)].toFixed(2)} m`);
  assert.ok(gaps[Math.floor(gaps.length * 0.95)] < 1.6, `95% within ${gaps[Math.floor(gaps.length * 0.95)].toFixed(2)} m`);
});

test('players only write when something changes', () => {
  const busy = simulate({
    delay: 0.04, ticks: 60 * 20,
    input: (i) => ({ x: Math.round(Math.sin(i / 40)), z: Math.round(Math.cos(i / 55)), held: i % 150 > 110 ? BTN.GRAB : 0, pressed: i % 20 === 0 ? BTN.PUNCH : 0 }),
  });
  assert.ok(busy.perSecond < 8, `${busy.perSecond.toFixed(1)} messages a second while mashing`);
  const still = simulate({ delay: 0.04, ticks: 60 * 10, input: () => idle });
  assert.ok(still.perSecond < 3, `${still.perSecond.toFixed(1)} while standing still`);
});

test('world state survives the wire', () => {
  const room = new Room('TEST', { seed: 5 });
  let raw = null;
  const m = room.join({ send: (d) => typeof d !== 'string' && (raw = d), close() {} }, { name: 'Ana' });
  for (let i = 0; i < 9; i++) room.addBot();
  room.receive(m, { t: 'start' });
  for (let i = 0; i < 60 * 9; i++) room.step();
  const s = decodeWorld(raw.slice().buffer);
  assert.equal(s.phase, PHASE.PLAY);
  assert.equal(s.players.size, 10);
  for (const p of room.world.players) {
    const o = s.players.get(p.id);
    assert.equal(o.alive, p.alive);
    if (p.alive) assert.ok(Math.abs(o.pos[4] - p.parts[1].y) < 0.25);
  }
  assert.equal(s.props.length, room.world.props.length);
  assert.ok(raw.length < 1100, `${raw.length} bytes`);
});
