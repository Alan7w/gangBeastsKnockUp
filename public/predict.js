// Hides network delay for your own fighter. Your browser runs the real physics
// for you alone, right away. When the server's version arrives, it rewinds to
// that, replays the buttons the server has not seen yet, and eases out whatever
// difference is left.

import { DT, PART_COUNT, PHASE, CHEST } from './shared/constants.js';
import { World } from './shared/sim.js';
import { applySelf } from './shared/protocol.js';

export class Predictor {
  constructor() {
    this.seq = 0;
    this.sent = { x: 0, z: 0, held: 0, pressed: 0 };
    this.since = 99; // ticks since we last told the server anything
    this.reset(0, 0);
  }

  reset(arena, id) {
    this.id = id;
    this.world = new World(arena, { quiet: true, forever: true });
    this.me = null;
    this.waiting = [];
    this.off = [0, 0, 0];
    this.trust = 0; // 0 show the server's version, 1 show ours
    this.want = 0;
    this.old = new Float32Array(PART_COUNT * 3);
    this.error = 0;
    this.carry = 0;
  }

  // One tick of input. Most ticks nothing has changed, so nothing is sent and both
  // sides assume the same as before. news says whether to send this one.
  tick(raw) {
    const last = this.sent;
    this.since++;
    const x = Math.round(raw.x * 127) / 127;
    const z = Math.round(raw.z * 127) / 127;
    const turn = Math.abs(x - last.x) + Math.abs(z - last.z);
    const steer = turn > 0.14 || (turn > 0 && !(x || z));
    const news = !!raw.pressed || raw.held !== last.held || (steer && this.since > 2) || this.since > 24;
    if (news) {
      this.sent = { x, z, held: raw.held, pressed: 0 };
      this.since = 0;
    }
    const i = { ...this.sent, pressed: raw.pressed, seq: ++this.seq, news };
    this.waiting.push(i);
    if (this.waiting.length > 60) this.waiting.shift();
    if (this.me) {
      for (let n = 0; n < this.old.length; n += 3) {
        const q = this.me.parts[n / 3];
        this.old[n] = q.x;
        this.old[n + 1] = q.y;
        this.old[n + 2] = q.z;
      }
      this.world.live = true;
      this.play(i);
      this.world.live = false;
    }
    return i;
  }

  play(i) {
    const p = this.me;
    p.input.x = i.x;
    p.input.z = i.z;
    p.input.held = i.held;
    p.input.pressed = i.pressed;
    this.world.step();
  }

  events() {
    const e = this.world.events;
    this.world.events = [];
    return e;
  }

  sync(s) {
    const w = this.world;
    this.waiting = this.waiting.filter((i) => i.seq > s.ack);
    if (!s.self) {
      this.me = null;
      this.trust = 0;
      w.players = [];
      return;
    }
    w.time = s.time;
    w.clock = s.clock;
    w.beltSpeed = s.beltSpeed;
    w.frozen = s.phase === PHASE.COUNTDOWN;
    w.dropped = 0;
    for (const g of w.groups) {
      if (!g.float) {
        g.state = 0;
        g.oy = 0;
        g.vy = 0;
      }
    }
    for (const g of s.groups) Object.assign(w.groups[g.i], { state: g.state, oy: g.oy, vy: g.vy });

    // Everybody else is an obstacle standing where the server last saw them.
    w.players = w.players.filter((p) => p.id === this.id || s.players.get(p.id)?.alive);
    for (const r of s.players.values()) {
      if (!r.alive || r.id === this.id) continue;
      const p = w.player(r.id) || w.addPlayer(r.id, { x: 0, y: 0, z: 0 });
      p.remote = true;
      p.limp = r.limp ? 1 : 0;
      p.parts.forEach((q, i) => {
        q.x = r.pos[i * 3];
        q.y = r.pos[i * 3 + 1];
        q.z = r.pos[i * 3 + 2];
      });
    }

    const first = !this.me;
    if (first) this.me = w.player(this.id) || w.addPlayer(this.id, { x: 0, y: 0, z: 0 });
    const p = this.me;
    const c = p.parts[CHEST];
    const bx = c.x;
    const by = c.y;
    const bz = c.z;
    applySelf(p, s.self);
    for (const i of this.waiting) this.play(i);
    if (first) {
      this.off = [0, 0, 0];
    } else {
      const dx = bx - c.x;
      const dy = by - c.y;
      const dz = bz - c.z;
      this.error = Math.hypot(dx, dy, dz);
      if (this.error > 2.5) this.off = [0, 0, 0];
      else {
        this.off[0] += dx;
        this.off[1] += dy;
        this.off[2] += dz;
      }
      for (let n = 0; n < this.old.length; n += 3) {
        this.old[n] -= dx;
        this.old[n + 1] -= dy;
        this.old[n + 2] -= dz;
      }
    }
    // Being thrown about, or carrying someone, is the server's story to tell.
    this.want = p.limp > 0 || p.heldBy || p.grabbedBy || p.busyHands || p.stun > 0.12 ? 0 : 1;
    if (first) this.trust = this.want;
  }

  // Where to draw us: k is how far we are into the current tick.
  pose(dt, k, seen) {
    if (!this.me) return seen;
    const fade = Math.exp(-dt * 13);
    for (let i = 0; i < 3; i++) this.off[i] *= fade;
    this.trust += (this.want - this.trust) * (1 - Math.exp(-dt * 11));
    if (this.want && this.trust > 0.995) this.trust = 1;
    if (this.trust < 0.01) return seen;
    const p = this.me;
    const pos = new Float32Array(15);
    for (let i = 0; i < PART_COUNT; i++) {
      const q = p.parts[i];
      const now = [q.x, q.y, q.z];
      for (let a = 0; a < 3; a++) {
        const n = i * 3 + a;
        const mine = this.old[n] + (now[a] - this.old[n]) * k + this.off[a];
        pos[n] = seen ? seen.pos[n] + (mine - seen.pos[n]) * this.trust : mine;
      }
    }
    if (this.trust < 0.5 && seen) return { ...seen, pos };
    const h = p.hold;
    return {
      id: this.id, alive: true, dizzy: p.dizzy > 0, charge: p.charge, limp: p.limp > 0, ko: p.ko, stun: p.stun > 0, grounded: p.grounded, held: !!p.heldBy, dancing: p.dancing,
      grabbing: !!(p.input.held & 4), act: p.act.kind, hand: p.act.hand, actT: p.act.t, yaw: p.yaw, air: seen ? seen.air : p.air, hoist: p.hoist,
      hold0: h[0]?.type || 0, hold1: h[1]?.type || 0, pos,
    };
  }
}

export { DT };
