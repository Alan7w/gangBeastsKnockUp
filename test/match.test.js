import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, cleanName } from '../public/shared/room.js';
import { ARENAS } from '../public/shared/arenas.js';
import { PHASE, BTN, MAX_PLAYERS } from '../public/shared/constants.js';
import { encodeInput } from '../public/shared/protocol.js';

function conn() {
  const c = { json: [], states: 0, closed: 0, send: (d) => (typeof d === 'string' ? c.json.push(JSON.parse(d)) : c.states++), close: (code) => (c.closed = code) };
  return c;
}
const step = (r, n) => {
  for (let i = 0; i < n; i++) r.step();
};
let seq = 0;
const press = (r, m, x, z, held, pressed) => r.input(m, new DataView(encodeInput({ seq: ++seq, x, z, held, pressed })));

test('nobody moves or falls during a countdown, in any arena, with a full room', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = new Room('TEST', { seed });
    r.join(conn(), { name: 'Ana' });
    while (r.addBot());
    assert.equal(r.members.length, MAX_PLAYERS);
    for (let a = 0; a < ARENAS.length; a++) {
      r.round = a;
      r.nextRound();
      const from = r.world.players.map((p) => ({ ...p.parts[0] }));
      step(r, 180);
      r.world.players.forEach((p, i) => {
        assert.ok(p.alive);
        const d = Math.hypot(p.parts[0].x - from[i].x, p.parts[0].z - from[i].z);
        assert.ok(d < 0.35, `seed ${seed} arena ${a} player ${i} drifted ${d}`);
      });
    }
  }
});

test('a whole match plays out: rounds, arenas in turn, a winner, back to the lobby', () => {
  const r = new Room('TEST', { seed: 9 });
  const c = conn();
  const m = r.join(c, { name: 'Ana' });
  for (let i = 0; i < 5; i++) r.addBot();
  r.receive(m, { t: 'need', n: 2 });
  r.receive(m, { t: 'start' });
  const arenas = [];
  let champion = null;
  for (let i = 0; i < 60 * 60 * 14 && !(champion && r.phase === PHASE.LOBBY); i++) {
    const before = r.round;
    r.step();
    if ((r.round !== before && r.round) || i === 0) arenas.push(ARENAS.indexOf(r.world.arena));
    if (r.phase === PHASE.MATCH_END) champion = r.member(r.lastWinner);
  }
  assert.ok(champion, 'someone won');
  assert.equal(r.phase, PHASE.LOBBY);
  // However many rounds it took, the arenas came round in order.
  assert.ok(arenas.length >= 2);
  assert.deepEqual(arenas, arenas.map((_, i) => i % ARENAS.length));
  assert.ok(c.states > 500);
  assert.ok(r.members.every((o) => o.wins === 0), 'scores are cleared for next time');
});

test('rounds always end, even if nobody fights', () => {
  for (let a = 0; a < ARENAS.length; a++) {
    const r = new Room('TEST', { seed: 4 });
    r.join(conn(), { name: 'Ana' });
    r.join(conn(), { name: 'Ben' });
    r.round = a;
    r.nextRound();
    let t = 0;
    while (r.phase !== PHASE.ROUND_END && r.phase !== PHASE.MATCH_END && t < 60 * 240) {
      r.step();
      t++;
    }
    assert.ok(t < 60 * 200, `${ARENAS[a].id} took ${t / 60}s`);
  }
});

test('ten seats, a person takes a bot’s seat, and the eleventh person is turned away', () => {
  const r = new Room('TEST', { seed: 2 });
  for (let i = 0; i < 9; i++) assert.ok(r.join(conn(), { name: `P${i}` }));
  r.addBot();
  assert.equal(r.members.length, 10);
  assert.ok(r.join(conn(), { name: 'Tenth' }));
  assert.equal(r.members.filter((m) => m.bot).length, 0);
  assert.equal(r.join(conn(), { name: 'Late' }), null);
  assert.equal(new Set(r.members.map((m) => m.look)).size, 10, 'everyone looks different');
});

test('losing the connection keeps your seat and score, and hands over the host', () => {
  const r = new Room('TEST', { seed: 2 });
  const c1 = conn();
  const a = r.join(c1, { name: 'Ana' });
  const b = r.join(conn(), { name: 'Ben' });
  a.wins = 2;
  r.drop(a, c1);
  assert.equal(r.hostId, b.id);
  step(r, 60 * 5);
  const c2 = conn();
  const back = r.join(c2, { name: 'Ana', token: a.token });
  assert.equal(back, a);
  assert.equal(back.wins, 2);
  // A second tab with the same seat replaces the first.
  const c3 = conn();
  assert.equal(r.join(c3, { token: a.token }), a);
  assert.equal(c2.closed, 4001);
  r.drop(a, c2);
  assert.equal(a.conn, c3, 'the old tab closing does not kick the new one');
  r.drop(a, c3);
  step(r, 60 * 21);
  assert.equal(r.member(a.id), undefined, 'gone for good after a while');
});

test('only the host runs the room, and only from the lobby', () => {
  const r = new Room('TEST', { seed: 2 });
  const a = r.join(conn(), { name: 'Ana' });
  const b = r.join(conn(), { name: 'Ben' });
  for (const t of ['start', 'addBot']) r.receive(b, { t });
  r.receive(b, { t: 'need', n: 1 });
  assert.deepEqual([r.phase, r.members.length, r.need], [PHASE.LOBBY, 2, 3]);
  r.receive(a, { t: 'need', n: 999 });
  assert.equal(r.need, 3);
  r.receive(a, { t: 'start' });
  assert.equal(r.phase, PHASE.COUNTDOWN);
  r.receive(a, { t: 'addBot' });
  assert.equal(r.members.length, 2);
});

test('joining mid-round means watching, then playing the next one', () => {
  const r = new Room('TEST', { seed: 2 });
  const a = r.join(conn(), { name: 'Ana' });
  r.join(conn(), { name: 'Ben' });
  r.receive(a, { t: 'start' });
  step(r, 60 * 4);
  const c = r.join(conn(), { name: 'Cy' });
  assert.equal(r.world.player(c.id), null);
  r.nextRound();
  assert.ok(r.world.player(c.id).alive);
});

test('knocked-out players aim and drop things on the rest', () => {
  const r = new Room('TEST', { seed: 2 });
  const [a, b, c] = ['Ana', 'Ben', 'Cy'].map((name) => r.join(conn(), { name }));
  r.receive(a, { t: 'start' });
  step(r, 60 * 4);
  r.world.player(c.id).alive = false;
  const target = r.world.player(b.id).parts[0];
  for (let i = 0; i < 120; i++) {
    const dx = target.x - c.ghost.x;
    const dz = target.z - c.ghost.z;
    const d = Math.hypot(dx, dz);
    press(r, c, d > 0.2 ? dx / d : 0, d > 0.2 ? dz / d : 0, 0, i === 90 ? BTN.PUNCH : 0);
    r.step();
  }
  const dropped = r.world.props.filter((o) => o.owner === c.id);
  assert.equal(dropped.length, 1);
  assert.ok(c.ghost.cd > 0, 'has to reload');
  step(r, 60);
  assert.ok(r.world.player(b.id).air < 100 || r.world.player(b.id).sinceHit < 3, 'it hit');
});

test('if everyone else leaves, the round ends and the room goes back to the lobby', () => {
  const r = new Room('TEST', { seed: 2 });
  const a = r.join(conn(), { name: 'Ana' });
  const b = r.join(conn(), { name: 'Ben' });
  r.receive(a, { t: 'start' });
  step(r, 60 * 4);
  r.quit(b);
  step(r, 60 * 6);
  assert.equal(r.phase, PHASE.LOBBY);
});

test('a vanished player stops pressing buttons', () => {
  const r = new Room('TEST', { seed: 2 });
  const a = r.join(conn(), { name: 'Ana' });
  press(r, a, 1, 0, 0, 0);
  step(r, 30);
  assert.equal(r.world.player(a.id).input.x, 1, 'carries on between messages');
  step(r, 45);
  assert.equal(r.world.player(a.id).input.x, 0);
});

test('costumes are shared with everyone, and nonsense is ignored', () => {
  const r = new Room('TEST', { seed: 2 });
  const c = conn();
  const a = r.join(c, { name: 'Ana', look: 3, hat: 2, outfit: 5 });
  const b = r.join(conn(), { name: 'Ben', look: 3, hat: 99, outfit: 'tutu' });
  const seen = () => c.json.findLast((m) => m.t === 'room').players.map((p) => [p.look, p.hat, p.outfit]);
  assert.deepEqual(seen()[0], [3, 2, 5]);
  assert.notEqual(b.look, 3, 'a mascot is only ever worn by one person');
  assert.deepEqual([b.hat, b.outfit], [0, 0]);
  r.receive(b, { t: 'look', n: 3, hat: 4, outfit: 1 });
  assert.notEqual(b.look, 3);
  assert.deepEqual(seen()[1].slice(1), [4, 1]);
  r.receive(a, { t: 'start' });
  r.receive(b, { t: 'look', n: b.look, hat: 7, outfit: 7 });
  assert.equal(b.hat, 4, 'no changing mid-fight');
});

test('lobbies are listed until the host says otherwise, and close when abandoned', () => {
  const r = new Room('TEST', { seed: 2 });
  let changes = 0;
  r.onCard = () => changes++;
  const c = conn();
  const a = r.join(c, { name: 'Ana' });
  const b = r.join(conn(), { name: 'Ben' });
  assert.deepEqual(r.card(), { code: 'TEST', host: 'Ana', people: 2, seats: 10, playing: false, open: true });
  r.receive(b, { t: 'open', v: false });
  assert.ok(r.open, 'only the host decides');
  r.receive(a, { t: 'open', v: false });
  assert.equal(r.card().open, false);
  assert.ok(changes >= 3);
  for (let i = 0; i < 60 * 15 + 30; i++) r.update(1);
  assert.equal(r.humans.length, 0);
  assert.equal(c.closed, 4002);
  assert.equal(c.json.at(-1).why, 'quiet');
});

test('names are cleaned and kept apart', () => {
  assert.equal(cleanName('  A\u0000na\n\u202e '), 'Ana');
  assert.equal(cleanName(''), 'Player');
  assert.equal(cleanName(undefined), 'Player');
  assert.equal(cleanName('x'.repeat(50)).length, 14);
  const r = new Room('TEST', { seed: 2 });
  r.join(conn(), { name: 'Ana' });
  assert.equal(r.join(conn(), { name: 'Ana' }).name, 'Ana 2');
});
