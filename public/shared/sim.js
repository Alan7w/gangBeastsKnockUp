// The physics and the fighting. Pure JavaScript with no browser or Node calls, so
// the server, practice mode and the lag-hiding prediction all run the same code.
//
// Each player is five linked balls: hips, chest, head and two hands. Links are
// solved by position ("Verlet" style), which is what makes the bodies wobble,
// fold and dangle without ever blowing up.

import {
  DT, GRAVITY, SUBSTEPS, ITERATIONS, MAX_SPEED,
  HIPS, CHEST, HEAD, HAND_L, PART_COUNT, PART_RADIUS, PART_MASS,
  SPINE, NECK, FOLD_MIN, ARM, RIDE,
  MOVE, AIR, PUNCH, SLAM, DIZZY, KICK, BUTT, GRAB, BTN, PROP_KINDS, STURDY,
} from './constants.js';
import { ARENAS } from './arenas.js';

export const ACT = { NONE: 0, PUNCH: 1, KICK: 2, BUTT: 3, WIND: 4, SLAM: 5 };
export const HOLD = { BODY: 1, PROP: 2, LEDGE: 3 };
export const GROUP = { OK: 0, SHAKE: 1, FALL: 2, GONE: 3 };

export const OWN_EVENTS = new Set(['jump', 'swing', 'kick', 'land', 'wind', 'slam']);

const HOP = 1 / SUBSTEPS;
const TOTAL_TORSO = PART_MASS[HIPS] + PART_MASS[CHEST] + PART_MASS[HEAD];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const mix = ([a, b], k) => a + (b - a) * k;
const less = (v) => (v > DT ? v - DT : 0);
const wrap = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function particle(x, y, z, r, m) {
  return {
    x, y, z, ox: x, oy: y, oz: z,
    vx: 0, vy: 0, vz: 0, px: 0, py: 0, pz: 0,
    r, m, w: 1 / m,
    hit: false, nx: 0, ny: 0, nz: 0, box: -1,
  };
}

export function makePlayer(id) {
  return {
    id,
    alive: true,
    remote: false,
    parts: Array.from({ length: PART_COUNT }, (_, i) => particle(0, 0, 0, PART_RADIUS[i], PART_MASS[i])),
    input: { x: 0, z: 0, held: 0, pressed: 0 },
    yaw: 0,
    air: AIR.full,
    ko: false,
    koCount: 0,
    limp: 0, // seconds left with no control over the body
    stun: 0, // seconds left reeling, still standing
    cd: 0, // until the next punch
    grabCd: 0,
    jumpLock: 0,
    jumpBuf: 0,
    punchBuf: 0,
    punchHeld: 0, // seconds the button has been down
    charge: 0, // 0 to 1, how wound up a haymaker is
    combo: 0, // recent damage, which adds up to dizziness
    dizzy: 0, // seconds left seeing stars
    coyote: 0,
    airTime: 0,
    grounded: false,
    groundBox: -1,
    dancing: false,
    stride: 0,
    act: { kind: 0, t: 0, hand: 0, hit: false, dx: 0, dy: 0, dz: 1 },
    hold: [null, null],
    holdT: 0,
    hoist: 0,
    grip: 1,
    hang: GRAB.hang,
    rope: 1,
    climb: { t: 0, nx: 0, nz: 0, top: 0 },
    grabbedBy: 0,
    heldBy: 0,
    skip: 0, // ignore collisions with this player for skipT seconds
    skipT: 0,
    thrown: 0,
    thrownBy: 0,
    sinceHit: 9,
    lastBy: 0,
    lastAt: -99,
    lastHow: '',
  };
}

export class World {
  constructor(arena, { seed = 1, quiet = false, forever = false } = {}) {
    this.arena = typeof arena === 'number' ? ARENAS[arena] : arena;
    this.rng = makeRng(seed);
    this.quiet = quiet; // true when a browser is only predicting its own player
    this.forever = forever; // lobby: the floor never drops and falling respawns you
    this.tick = 0;
    this.time = 0;
    this.clock = 0; // time since the round really started
    this.frozen = false; // countdown: bodies wobble, nobody moves
    this.players = [];
    this.props = [];
    this.events = [];
    this.nextProp = 1;
    this.beltSpeed = 0;
    this.spawnT = 2;
    this.spawnSide = 0;
    this.groups = this.arena.groups.map((g) => ({ ...g, oy: 0, vy: 0, state: GROUP.OK, t: 0, load: 0 }));
    this.boxes = this.arena.boxes.map((b) => ({
      ...b, hw: b.w / 2, hh: b.h / 2, hd: b.d / 2, belt: b.belt || 0, ice: !!b.ice,
    }));
    this.fans = this.arena.fans.map((f) => ({ ...f, state: 0, group: this.groupAt(f.x, f.z) }));
    this.dropQueue = [];
    for (const ringOfGroups of this.arena.drop.order) {
      const list = ringOfGroups.slice();
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      this.dropQueue.push(...list);
    }
    this.dropped = 0;
    if (!quiet) for (const p of this.arena.props) this.addProp(p.kind, p.x, 1.2, p.z);
  }

  emit(k, data) {
    // While predicting, only a player's own moves make a sound, and only once.
    if (!this.quiet || (this.live && OWN_EVENTS.has(k))) this.events.push({ k, ...data });
  }

  // ------------------------------------------------------------------ players

  addPlayer(id, spot) {
    const p = makePlayer(id);
    this.place(p, spot || this.spawnSpot(this.players.length));
    this.players.push(p);
    return p;
  }

  removePlayer(id) {
    const p = this.player(id);
    if (!p) return;
    this.dropHolds(p);
    this.players = this.players.filter((q) => q !== p);
    for (const q of this.players) this.forget(q, id);
  }

  player(id) {
    for (const p of this.players) if (p.id === id) return p;
    return null;
  }

  // Starting place i, stood on whatever is there. Skips places with no floor left.
  spawnSpot(i) {
    const list = this.arena.spawns;
    for (let n = 0; n < list.length; n++) {
      const s = list[(i + n) % list.length];
      const at = this.ground(s.x, s.z, 6, 0.3);
      if (at >= 0 && this.groups[this.boxes[at].g].state === GROUP.OK) return { x: s.x, y: this.top(this.boxes[at]), z: s.z };
    }
    const g = this.groups.find((o) => o.state === GROUP.OK) || this.groups[0];
    return { x: g.x, y: g.oy, z: g.z };
  }

  place(p, { x, y = 0, z, yaw }) {
    p.yaw = yaw ?? Math.atan2(-x, -z);
    const heights = [RIDE, RIDE + SPINE, RIDE + SPINE + NECK, RIDE + 0.35, RIDE + 0.35];
    p.parts.forEach((q, i) => {
      const side = i === HAND_L ? 0.45 : i > HAND_L ? -0.45 : 0;
      q.x = q.ox = x + Math.cos(p.yaw) * side;
      q.y = q.oy = y + heights[i];
      q.z = q.oz = z - Math.sin(p.yaw) * side;
      q.vx = q.vy = q.vz = 0;
    });
  }

  respawn(p) {
    const input = p.input;
    Object.assign(p, makePlayer(p.id));
    p.input = input;
    this.place(p, this.spawnSpot(Math.floor(this.rng() * 10)));
    for (const q of p.parts) q.y = q.oy = q.y + 4;
  }

  forget(q, id) {
    if (q.hold[0]?.type === HOLD.BODY && q.hold[0].id === id) q.hold[0] = null;
    if (q.hold[1]?.type === HOLD.BODY && q.hold[1].id === id) q.hold[1] = null;
    if (!q.hold[0] && !q.hold[1]) q.hoist = 0;
  }

  // -------------------------------------------------------------------- props

  addProp(kind, x, y, z, v = {}) {
    const k = PROP_KINDS[kind];
    const o = particle(x, y, z, k.r, k.mass);
    o.id = this.nextProp;
    this.nextProp = (this.nextProp % 250) + 1;
    o.kind = kind;
    o.spec = k;
    o.owner = v.owner || 0;
    o.hot = v.owner ? 3 : 0; // seconds it can still hurt someone
    o.hitCd = 0;
    o.age = 0;
    o.vx = v.x || 0;
    o.vy = v.y || 0;
    o.vz = v.z || 0;
    this.props.push(o);
    return o;
  }

  prop(id) {
    for (const o of this.props) if (o.id === id) return o;
    return null;
  }

  removeProp(o) {
    this.props = this.props.filter((q) => q !== o);
    for (const p of this.players) {
      for (let i = 0; i < 2; i++) if (p.hold[i]?.type === HOLD.PROP && p.hold[i].id === o.id) p.hold[i] = null;
      if (!p.hold[0] && !p.hold[1]) p.hoist = 0;
    }
  }

  // -------------------------------------------------------------------- floor

  groupAt(x, z) {
    return this.groups.findIndex((g) => Math.abs(x - g.x) <= g.w / 2 && Math.abs(z - g.z) <= g.d / 2);
  }

  solid(b) {
    return this.groups[b.g].state !== GROUP.GONE;
  }

  top(b) {
    return b.y + b.hh + this.groups[b.g].oy;
  }

  // Highest floor under a point whose feet are at height y. Returns a box index or -1.
  ground(x, z, y, pad = 0.1, step = 0.42) {
    let best = -Infinity;
    let found = -1;
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      if (Math.abs(x - b.x) > b.hw + pad || Math.abs(z - b.z) > b.hd + pad || !this.solid(b)) continue;
      const top = this.top(b);
      if (top <= y + step && top > best) {
        best = top;
        found = i;
      }
    }
    return found;
  }

  // True when there is steady floor here, for bots.
  safe(x, z, y = 0) {
    const i = this.ground(x, z, y, -0.15, 0.9);
    if (i < 0) return false;
    const b = this.boxes[i];
    return this.groups[b.g].state === GROUP.OK && this.top(b) > y - 1.4;
  }

  // -------------------------------------------------------------------- arena

  stepArena() {
    const a = this.arena;
    if (!this.frozen) this.clock += DT;

    if (!this.forever && !this.quiet) {
      const d = a.drop;
      while (this.dropped < this.dropQueue.length && this.clock >= d.start + this.dropped * d.every) {
        const g = this.dropQueue[this.dropped++];
        this.groups[g].state = GROUP.SHAKE;
        this.groups[g].t = d.shake;
        this.emit('shake', { g });
      }
    }

    for (const g of this.groups) g.load = 0;
    for (const p of this.players) {
      if (p.alive && p.grounded && p.groundBox >= 0) this.groups[this.boxes[p.groundBox].g].load += p.heldBy ? 0 : p.hoist > 0.5 ? 2 : 1;
    }

    for (let i = 0; i < this.groups.length; i++) {
      const g = this.groups[i];
      if (g.state === GROUP.GONE) continue;
      if (g.state === GROUP.SHAKE) {
        g.t -= DT;
        if (g.t <= 0 && !this.quiet) {
          g.state = GROUP.FALL;
          this.emit('drop', { g: i });
        }
      }
      if (g.state === GROUP.FALL) {
        if (g.float) g.vy += (-1.5 - g.vy) * 0.03;
        else g.vy -= 11 * DT;
        g.oy += g.vy * DT;
        if (g.oy < (g.float ? -3 : -14)) {
          g.state = GROUP.GONE;
          g.vy = 0;
        }
      } else if (g.float && this.quiet) {
        g.oy += g.vy * DT;
      } else if (g.float) {
        // Ice rides lower the more people stand on it, small slabs most of all.
        const sink = Math.min(0.95, (g.load * 2.1) / (g.w * g.d));
        const bob = Math.sin(this.time * 1.3 + i * 1.9) * 0.035;
        const to = bob - sink;
        g.vy += ((to - g.oy) * 14 - g.vy * 5) * DT;
        g.oy += g.vy * DT;
      }
    }

    for (const f of this.fans) {
      const before = f.state;
      const t = this.clock % f.every;
      f.state = t > f.every - f.on ? 2 : t > f.every - f.on - f.warn ? 1 : 0;
      if (f.group >= 0 && this.groups[f.group].state >= GROUP.FALL) f.state = 0;
      if (f.state !== before && f.state) this.emit(f.state === 2 ? 'blow' : 'rev', { x: f.x, z: f.z });
    }

    if (a.belt) {
      const b = a.belt;
      if (this.frozen) this.beltSpeed = 0;
      else {
        const k = clamp((this.clock - b.rampStart) / (b.rampEnd - b.rampStart), 0, 1);
        const want = this.dropped >= this.dropQueue.length ? b.final : b.speed + (b.max - b.speed) * k;
        this.beltSpeed += clamp(want - this.beltSpeed, -2 * DT, 2 * DT);
      }
    }

    const s = a.spawner;
    if (s && !this.quiet && !this.frozen) {
      this.spawnT -= DT;
      if (this.spawnT <= 0) {
        this.spawnT = s.every;
        if (this.props.length < s.max) {
          const at = s.from[this.spawnSide++ % s.from.length];
          this.addProp(s.kind, at.x, 1.6, at.z);
        }
      }
    }
  }

  // --------------------------------------------------------------------- step

  step() {
    this.tick++;
    this.time += DT;
    this.stepArena();

    for (const p of this.players) {
      if (p.remote) continue;
      p.grabbedBy = 0;
      p.heldBy = 0;
    }
    for (const p of this.players) {
      if (!p.alive) continue;
      const h = p.hold[0]?.type === HOLD.BODY ? p.hold[0] : p.hold[1]?.type === HOLD.BODY ? p.hold[1] : null;
      if (!h) continue;
      const q = this.player(h.id);
      if (!q) continue;
      q.grabbedBy = p.id;
      if (p.hoist > 0) q.heldBy = p.id;
    }

    for (const p of this.players) if (p.alive && !p.remote) this.control(p);
    for (const p of this.players) if (p.alive && !p.remote) this.carry(p);
    for (const o of this.props) this.controlProp(o);
    for (let i = 0; i < SUBSTEPS; i++) this.solve(DT * HOP);
    if (!this.quiet) {
      this.propHits();
      this.bodyHits();
      this.checkFalls();
    }
  }

  // ----------------------------------------------------------------- one body

  control(p) {
    const [hips, chest, head] = p.parts;
    const inp = p.input;
    const pressed = this.frozen ? 0 : inp.pressed;
    const held = this.frozen ? inp.held & BTN.DANCE : inp.held;
    let ix = this.frozen ? 0 : inp.x;
    let iz = this.frozen ? 0 : inp.z;
    inp.pressed = 0;
    const len = Math.hypot(ix, iz);
    if (len > 1) {
      ix /= len;
      iz /= len;
    }
    const moving = len > 0.12;

    p.cd = less(p.cd);
    p.grabCd = less(p.grabCd);
    p.stun = less(p.stun);
    p.jumpLock = less(p.jumpLock);
    p.jumpBuf = pressed & BTN.JUMP ? MOVE.jumpBuffer : less(p.jumpBuf);
    p.punchBuf = pressed & BTN.PUNCH ? 0.14 : less(p.punchBuf);
    p.punchHeld = held & BTN.PUNCH ? Math.min(3, p.punchHeld + DT) : 0;
    p.dizzy = less(p.dizzy);
    p.combo = Math.max(0, p.combo - DIZZY.fade * DT);
    p.skipT = less(p.skipT);
    p.thrown = less(p.thrown);
    p.sinceHit += DT;
    if (!p.ko && p.sinceHit > AIR.regenDelay) p.air = Math.min(AIR.full, p.air + AIR.regen * DT);

    this.fanLift(p);

    // Being held: every button press loosens the grip.
    if (p.grabbedBy && !p.limp && pressed & (BTN.JUMP | BTN.PUNCH)) {
      const by = this.player(p.grabbedBy);
      if (by) by.grip -= GRAB.mash * (0.5 + (0.5 * p.air) / AIR.full);
    }

    if (p.limp > 0) {
      if (p.ko && pressed) p.limp -= 0.1; // mash to come round sooner
      p.dizzy = 0;
      p.charge = 0;
      p.limp -= DT;
      p.grounded = false;
      p.airTime += DT;
      p.act.kind = 0;
      p.climb.t = 0;
      p.dancing = false;
      if (p.limp <= 0) {
        p.limp = 0;
        p.stun = 0.12;
        if (p.ko) {
          p.ko = false;
          p.air = AIR.wake;
          p.sinceHit = 0;
          this.emit('wake', { id: p.id });
        }
      }
      return;
    }

    if (p.heldBy) {
      // Kicking and wriggling overhead.
      p.grounded = false;
      p.airTime += DT;
      p.act.kind = 0;
      p.dancing = false;
      const t = this.time * 23 + p.id;
      hips.vx += Math.sin(t) * 26 * DT;
      hips.vz += Math.cos(t * 1.3) * 26 * DT;
      head.vx += Math.cos(t * 0.9) * 30 * DT;
      head.vy += Math.sin(t * 1.1) * 30 * DT;
      return;
    }

    // ---- feet
    const was = p.grounded;
    const foot = hips.y - RIDE;
    p.grounded = false;
    p.groundBox = -1;
    if (p.jumpLock <= 0) {
      const gi = this.ground(hips.x, hips.z, foot);
      if (gi >= 0) {
        const b = this.boxes[gi];
        const gap = foot - this.top(b);
        if (gap < (was ? 0.36 : 0.12) && hips.vy - this.groups[b.g].vy < 4) {
          p.grounded = true;
          p.groundBox = gi;
          if (!was && hips.vy < -7) this.emit('land', { id: p.id, x: hips.x, y: this.top(b), z: hips.z });
        }
      }
    }
    const hanging = p.hold[0]?.type === HOLD.LEDGE || p.hold[1]?.type === HOLD.LEDGE;
    if (p.grounded) {
      p.coyote = MOVE.coyote;
      p.airTime = 0;
      p.hang = Math.min(GRAB.hang, p.hang + DT * 5);
      if (p.climb.t && p.climb.t < 0.4) p.climb.t = 0;
    } else {
      p.coyote = less(p.coyote);
      p.airTime += DT;
    }

    let sx = 0;
    let sz = 0;
    let onIce = false;
    if (p.grounded) {
      const b = this.boxes[p.groundBox];
      const g = this.groups[b.g];
      sx = b.belt * this.beltSpeed;
      onIce = b.ice;
      const err = this.top(b) + RIDE - hips.y;
      const a = clamp(GRAVITY + 270 * err - 27 * (hips.vy - g.vy), -20, 170);
      hips.vy += a * DT;
      chest.vy += a * DT;
      head.vy += a * DT;
    }

    // ---- moving
    const busy = p.hoist > 0.3;
    const pulling = !busy && (p.hold[0]?.type === HOLD.BODY || p.hold[1]?.type === HOLD.BODY);
    const kicking = p.act.kind === ACT.KICK;
    if (!kicking && !hanging && !p.climb.t) {
      const reeling = p.stun > 0;
      let speed = busy ? MOVE.carrySpeed : pulling ? MOVE.dragSpeed : MOVE.speed;
      if (p.act.kind === ACT.WIND) speed *= SLAM.slow;
      if (p.dizzy > 0) {
        // Seeing stars: slow, and never quite where you meant to go.
        speed *= DIZZY.slow;
        const w = Math.sin(this.time * 4.3 + p.id * 2) * 1.1;
        [ix, iz] = [ix * Math.cos(w) - iz * Math.sin(w), ix * Math.sin(w) + iz * Math.cos(w)];
      }
      if (p.grounded) {
        const go = reeling ? 0 : speed;
        let ax = ix * go + sx - hips.vx;
        let az = iz * go + sz - hips.vz;
        const cap = (onIce ? MOVE.iceAccel : MOVE.groundAccel) * (reeling ? 0.35 : 1) * DT;
        const al = Math.hypot(ax, az);
        if (al > cap) {
          ax *= cap / al;
          az *= cap / al;
        }
        this.nudge(p, ax, az);
      } else if (moving && !reeling) {
        // In the air you steer, but never lose speed you were thrown with.
        const along = hips.vx * ix + hips.vz * iz;
        const push = Math.min(MOVE.airAccel * DT, Math.max(0, speed - along));
        this.nudge(p, ix * push, iz * push);
      } else if (!reeling && p.sinceHit > 0.8 && !p.thrown) {
        // Let go of the stick to shorten a jump of your own.
        const v = Math.hypot(hips.vx, hips.vz);
        const k = v > 0.01 ? Math.min(1, (MOVE.airBrake * DT) / v) : 0;
        this.nudge(p, -hips.vx * k, -hips.vz * k);
      }
    }
    const striking = (p.act.kind === ACT.PUNCH && p.act.t < PUNCH.strike) || (p.act.kind === ACT.SLAM && p.act.t < SLAM.strike);
    if (moving && !striking && !kicking && !hanging && p.stun <= 0) {
      p.yaw = wrap(p.yaw + clamp(wrap(Math.atan2(ix, iz) - p.yaw), -MOVE.turn * DT, MOVE.turn * DT));
    }
    const hSpeed = Math.hypot(hips.vx - sx, hips.vz - sz);
    p.stride += hSpeed * DT * 2.6;

    // ---- jumping
    if (hanging) {
      p.hang -= DT;
      p.rope = Math.max(0.5, p.rope - 2.4 * DT);
      if (p.jumpBuf > 0) this.startClimb(p);
      else if (p.hang <= 0) {
        this.dropHolds(p);
        p.grabCd = 0.7;
        this.emit('slip', { id: p.id });
      }
    } else if (p.jumpBuf > 0 && p.coyote > 0 && p.stun <= 0 && !p.climb.t) {
      p.jumpBuf = 0;
      p.coyote = 0;
      p.grounded = false;
      p.jumpLock = 0.16;
      const vy = busy ? MOVE.jump * 0.72 : MOVE.jump;
      for (const q of p.parts) q.vy = Math.max(q.vy, 0) * 0.2 + vy;
      this.emit('jump', { id: p.id });
    }
    if (p.climb.t) this.stepClimb(p);

    // ---- posture: springs that hold the tube up, weaker when low on air
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const rx = fz; // right hand side... of the body's own left arm
    const rz = -fx;
    const firm = (0.55 + (0.45 * p.air) / AIR.full) * (p.stun > 0 ? 0.3 : p.dizzy > 0 ? 0.5 : 1);
    p.dancing = !!(held & BTN.DANCE) && !moving && p.grounded && p.stun <= 0;
    const t = this.time + p.id * 1.7;
    let cf; let cr; let hf; let hr; // chest and head lean: forwards, sideways
    if (p.dancing) {
      cr = Math.sin(t * 7.2) * 0.27;
      cf = Math.sin(t * 5.1) * 0.1;
      hr = -Math.sin(t * 7.2 + 0.9) * 0.28;
      hf = Math.sin(t * 9.3) * 0.13;
    } else {
      const run = Math.min(1, hSpeed / MOVE.speed);
      cf = 0.13 * run + Math.sin(t * 1.9) * 0.02;
      cr = Math.sin(p.stride) * 0.14 * run + Math.sin(t * 2.3) * 0.035;
      hf = 0.05 * run + Math.sin(t * 2.7) * 0.03;
      hr = -Math.sin(p.stride + 0.6) * 0.16 * run + Math.sin(t * 1.7) * 0.05;
    }
    if (hanging) {
      cf = 0;
      hf = 0.06;
    }
    if (kicking) {
      this.lean(chest, hips, fx * -0.35, 0.23, fz * -0.35, 240, 16, 0.5);
      this.lean(head, chest, fx * -0.36, 0.21, fz * -0.36, 160, 12, 1);
    } else {
      const react = p.grounded ? 0.3 : 1;
      this.lean(chest, hips, fx * cf + rx * cr, Math.sqrt(SPINE * SPINE - cf * cf - cr * cr), fz * cf + rz * cr, 170 * firm, 11, react);
      this.lean(head, chest, fx * hf + rx * hr, Math.sqrt(NECK * NECK - hf * hf - hr * hr), fz * hf + rz * hr, 105 * firm, 7.5, 1);
    }

    // ---- fighting
    this.grabbing(p, held, fx, fz, rx, rz);
    this.fighting(p, moving, ix, iz);
    this.arms(p, held, moving, hSpeed, t, rx, rz);
  }

  nudge(p, ax, az) {
    const share = [1, 0.86, 0.6, 0.5, 0.5];
    for (let i = 0; i < PART_COUNT; i++) {
      p.parts[i].vx += ax * share[i];
      p.parts[i].vz += az * share[i];
    }
  }

  // Spring q towards base + (dx, dy, dz), pushing back on the base.
  lean(q, base, dx, dy, dz, k, c, react) {
    const ax = (base.x + dx - q.x) * k - (q.vx - base.vx) * c;
    const ay = (base.y + dy - q.y) * k - (q.vy - base.vy) * c;
    const az = (base.z + dz - q.z) * k - (q.vz - base.vz) * c;
    q.vx += ax * DT;
    q.vy += ay * DT;
    q.vz += az * DT;
    const back = (q.m / base.m) * react * DT;
    base.vx -= ax * back;
    base.vy -= ay * back;
    base.vz -= az * back;
  }

  fanLift(p) {
    for (const f of this.fans) {
      if (f.state !== 2) continue;
      const hips = p.parts[HIPS];
      const y = hips.y;
      if (Math.hypot(hips.x - f.x, hips.z - f.z) > f.r || y < 0 || y > f.h) continue;
      const want = f.speed * (1 - (y / f.h) * 0.75);
      for (const q of p.parts) q.vy += clamp((want - q.vy) * 9 + GRAVITY, 0, 95) * DT;
      p.grounded = false;
      p.jumpLock = Math.max(p.jumpLock, 0.08);
      p.coyote = 0;
    }
  }

  // -------------------------------------------------------------------- moves

  // Best target in front: { q, part, dx, dy, dz, dist } or null.
  aim(p, reach, minCos) {
    const chest = p.parts[CHEST];
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    let best = null;
    let bestScore = Infinity;
    for (const q of this.players) {
      if (q === p || !q.alive || (p.skipT > 0 && p.skip === q.id)) continue;
      for (let i = 0; i < 3; i++) {
        const o = q.parts[i];
        const dx = o.x - chest.x;
        const dy = o.y - chest.y;
        const dz = o.z - chest.z;
        const flat = Math.hypot(dx, dz) || 1e-4;
        const dist = Math.hypot(flat, dy);
        if (dist > reach) continue;
        const cos = (dx * fx + dz * fz) / flat;
        if (cos < minCos && dist > 0.75) continue;
        const score = dist * (1.6 - cos) + Math.abs(dy - 0.12) * 0.5;
        if (score < bestScore) {
          bestScore = score;
          best = { q, part: i, dx: dx / dist, dy: dy / dist, dz: dz / dist, dist };
        }
      }
    }
    return best;
  }

  fighting(p, moving, ix, iz) {
    const act = p.act;
    const holdingBody = p.hold.some((h) => h && h.type !== HOLD.LEDGE);
    const hanging = p.hold.some((h) => h && h.type === HOLD.LEDGE);

    const able = p.stun <= 0 && p.dizzy <= 0 && !hanging && !p.climb.t;
    // Still holding punch after the jab: wind up.
    if (!act.kind && able && !holdingBody && p.cd <= 0 && p.punchHeld > SLAM.after && !(p.input.held & BTN.GRAB)) {
      act.kind = ACT.WIND;
      act.t = 0;
      act.hit = false;
      act.hand = 1 - act.hand;
      p.charge = 0;
      this.emit('wind', { id: p.id });
    }
    if (p.punchBuf > 0 && !act.kind && p.cd <= 0 && able) {
      p.punchBuf = 0;
      act.t = 0;
      act.hit = false;
      if (holdingBody) {
        act.kind = ACT.BUTT;
        p.cd = BUTT.cooldown;
      } else {
        // Punches go where you are steering, then snap to whoever is there.
        if (moving) p.yaw = Math.atan2(ix, iz);
        const air = !p.grounded && p.airTime > 0.09;
        const to = this.aim(p, air ? 3.2 : PUNCH.reach, 0.35);
        act.dx = Math.sin(p.yaw);
        act.dy = 0.04;
        act.dz = Math.cos(p.yaw);
        if (to) {
          act.dx = to.dx;
          act.dy = to.dy;
          act.dz = to.dz;
          if (Math.hypot(to.dx, to.dz) > 0.15) p.yaw = Math.atan2(to.dx, to.dz);
        }
        if (air) {
          act.kind = ACT.KICK;
          p.cd = KICK.cooldown;
          p.jumpLock = 0.22;
          const flat = Math.hypot(act.dx, act.dz) || 1;
          act.dx /= flat;
          act.dz /= flat;
          let vy = Math.max(p.parts[HIPS].vy, 0) * 0.3 + KICK.lift;
          if (to) {
            // Fly an arc that meets the target's chest.
            const hips = p.parts[HIPS];
            const o = to.q.parts[CHEST];
            const time = clamp((Math.hypot(o.x - hips.x, o.z - hips.z) - 0.6) / KICK.speed, 0.08, 0.5);
            vy = clamp((o.y - hips.y) / time + GRAVITY * time * 0.5, -5, 4.5);
          }
          for (let i = 0; i < 3; i++) {
            const q = p.parts[i];
            q.vx = act.dx * KICK.speed;
            q.vz = act.dz * KICK.speed;
            q.vy = vy;
          }
          this.emit('kick', { id: p.id });
        } else {
          act.kind = ACT.PUNCH;
          act.hand = 1 - act.hand;
          p.cd = PUNCH.cooldown;
        }
      }
    }
    if (!act.kind) return;

    const before = act.t;
    act.t += DT;
    const crossed = (t) => before < t && act.t >= t;
    const [hips, chest, head] = p.parts;

    if (act.kind === ACT.WIND) {
      p.charge = clamp(act.t / SLAM.full, 0, 1);
      if (!able || holdingBody || p.input.held & BTN.GRAB) {
        act.kind = 0;
        p.charge = 0;
      } else if (!p.punchHeld) {
        if (act.t < SLAM.least) {
          act.kind = 0;
          p.charge = 0;
          return;
        }
        const to = this.aim(p, SLAM.reach, 0.3);
        act.dx = to ? to.dx : Math.sin(p.yaw);
        act.dy = to ? to.dy : 0.05;
        act.dz = to ? to.dz : Math.cos(p.yaw);
        if (to && Math.hypot(to.dx, to.dz) > 0.15) p.yaw = Math.atan2(to.dx, to.dz);
        act.kind = ACT.SLAM;
        act.t = 0;
        act.hit = false;
        p.cd = SLAM.cooldown + SLAM.end;
      }
    } else if (act.kind === ACT.SLAM) {
      if (p.stun > 0 && !act.hit) {
        act.kind = 0;
        return;
      }
      const fist = p.parts[HAND_L + act.hand];
      if (crossed(SLAM.windup)) {
        const go = SLAM.lunge * (p.grounded ? 1 : 0.5) * (0.55 + 0.45 * p.charge);
        for (let i = 0; i < 3; i++) {
          p.parts[i].vx += act.dx * go;
          p.parts[i].vz += act.dz * go;
        }
        this.emit('slam', { id: p.id });
      }
      if (act.t >= SLAM.windup && act.t < SLAM.strike) {
        fist.vx = chest.vx + act.dx * 17;
        fist.vy = chest.vy + act.dy * 17 + 1.5;
        fist.vz = chest.vz + act.dz * 17;
        if (!act.hit) this.slamHits(p, fist, act);
      }
      if (act.t >= SLAM.end) {
        act.kind = 0;
        if (!act.hit) p.stun = Math.max(p.stun, 0.22); // swung at nothing
        p.charge = 0;
      }
    } else if (act.kind === ACT.PUNCH) {
      if (p.stun > 0) {
        act.kind = 0;
        return;
      }
      const fist = p.parts[HAND_L + act.hand];
      if (crossed(PUNCH.windup)) {
        const go = p.grounded ? 2.3 : 1;
        for (let i = 0; i < 3; i++) {
          p.parts[i].vx += act.dx * go;
          p.parts[i].vz += act.dz * go;
        }
        this.emit('swing', { id: p.id });
      }
      if (act.t >= PUNCH.windup && act.t < PUNCH.strike) {
        fist.vx = chest.vx + act.dx * 15;
        fist.vy = chest.vy + act.dy * 15 + 1.5;
        fist.vz = chest.vz + act.dz * 15;
        if (!act.hit) this.fistHits(p, fist, act);
      }
      if (act.t >= PUNCH.end) act.kind = 0;
    } else if (act.kind === ACT.KICK) {
      if (!act.hit && act.t > 0.05) {
        const x = hips.x + act.dx * 0.4;
        const y = hips.y - 0.05;
        const z = hips.z + act.dz * 0.4;
        const to = this.touching(p, x, y, z, 0.36);
        if (to) {
          act.hit = true;
          this.strike(p, to.q, to.part, act.dx, 0.12, act.dz, KICK.power, KICK.damage, 'kick');
          for (let i = 0; i < 3; i++) {
            p.parts[i].vx *= -0.15;
            p.parts[i].vz *= -0.15;
            p.parts[i].vy = Math.max(p.parts[i].vy, 2.5);
          }
        }
        for (const o of this.props) this.knock(p, o, x, y, z, 0.4, act.dx, act.dz, 10);
      }
      if (p.grounded && act.t > 0.22) {
        act.kind = 0;
        p.limp = act.hit ? KICK.flopHit : KICK.flop; // a kick always costs you a tumble
      } else if (act.t > KICK.time) act.kind = 0;
    } else if (act.kind === ACT.BUTT) {
      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      if (act.t < BUTT.windup) {
        head.vx -= fx * 60 * DT;
        head.vz -= fz * 60 * DT;
      } else if (act.t < BUTT.strike) {
        if (crossed(BUTT.windup)) this.emit('swing', { id: p.id });
        head.vx = chest.vx + fx * 8;
        head.vz = chest.vz + fz * 8;
        if (!act.hit) {
          const h = p.hold.find((o) => o && o.type === HOLD.BODY);
          const q = h && this.player(h.id);
          if (q) {
            act.hit = true;
            this.strike(p, q, HEAD, fx, 0.1, fz, BUTT.power * 0.3, BUTT.damage, 'butt');
          } else {
            const to = this.touching(p, head.x + fx * 0.3, head.y, head.z + fz * 0.3, 0.32);
            if (to) {
              act.hit = true;
              this.strike(p, to.q, to.part, fx, 0.1, fz, BUTT.power, BUTT.damage, 'butt');
            }
          }
        }
      }
      if (act.t >= BUTT.end) act.kind = 0;
    }
  }

  touching(p, x, y, z, r) {
    let best = null;
    let bestD = Infinity;
    for (const q of this.players) {
      if (q === p || !q.alive || (p.skipT > 0 && p.skip === q.id)) continue;
      for (let i = 0; i < 3; i++) {
        const o = q.parts[i];
        const d = Math.hypot(o.x - x, o.y - y, o.z - z) - o.r - r;
        if (d < 0 && d < bestD) {
          bestD = d;
          best = { q, part: i };
        }
      }
    }
    return best;
  }

  fistHits(p, fist, act) {
    const to = this.touching(p, fist.x, fist.y, fist.z, fist.r + 0.13);
    if (to) {
      act.hit = true;
      const dmg = to.part === HEAD ? PUNCH.head : PUNCH.body;
      this.strike(p, to.q, to.part, act.dx, act.dy, act.dz, PUNCH.power, dmg, 'punch');
      fist.vx *= -0.2;
      fist.vz *= -0.2;
      return;
    }
    for (const o of this.props) {
      if (this.knock(p, o, fist.x, fist.y, fist.z, fist.r + 0.1, act.dx, act.dz, 11)) {
        act.hit = true;
        return;
      }
    }
  }

  slamHits(p, fist, act) {
    const to = this.touching(p, fist.x, fist.y, fist.z, fist.r + 0.22);
    if (to) {
      act.hit = true;
      const dmg = Math.round(mix(SLAM.damage, p.charge) * (to.part === HEAD ? SLAM.head : 1));
      // Anyone already soft goes out like a light.
      if (!to.q.remote && !to.q.ko && to.q.air < SLAM.koBelow * (0.4 + 0.6 * p.charge) + (to.q.dizzy > 0 ? 25 : 0)) to.q.air = 0;
      this.strike(p, to.q, to.part, act.dx, act.dy, act.dz, mix(SLAM.power, p.charge), dmg, 'slam');
      return;
    }
    for (const o of this.props) {
      if (this.knock(p, o, fist.x, fist.y, fist.z, fist.r + 0.2, act.dx, act.dz, 15)) {
        act.hit = true;
        return;
      }
    }
  }

  // Send a prop flying if a blow at (x, y, z) reaches it.
  knock(p, o, x, y, z, r, dx, dz, speed) {
    if (o.hitCd > 0 || Math.hypot(o.x - x, o.y - y, o.z - z) > o.r + r) return false;
    o.vx = dx * speed;
    o.vz = dz * speed;
    o.vy = 2.4;
    o.owner = p.id;
    o.hot = 1.6;
    o.hitCd = 0.2;
    this.emit('thud', { x: o.x, y: o.y, z: o.z });
    return true;
  }

  strike(p, q, part, dx, dy, dz, power, damage, how) {
    if (this.quiet || q.remote) return;
    const o = q.parts[part];
    const down = q.ko;
    const k = down ? 0.6 : STURDY.empty + ((STURDY.full - STURDY.empty) * q.air) / AIR.full;
    for (let i = 0; i < 3; i++) {
      const s = (i === part ? 1 : 0.62) * k;
      q.parts[i].vx += dx * power * s;
      q.parts[i].vy += (dy * power * 0.5 + power * 0.26) * s;
      q.parts[i].vz += dz * power * s;
    }
    if (p) {
      q.lastBy = p.id;
      q.lastAt = this.time;
      q.lastHow = how;
    }
    this.emit('hit', { id: q.id, by: p ? p.id : 0, how, part, x: o.x, y: o.y, z: o.z, n: damage });
    if (down) return;
    if (q.dizzy > 0) damage = Math.round(damage * DIZZY.bonus);
    q.air = Math.max(0, q.air - damage);
    q.sinceHit = 0;
    q.combo += damage;
    if (q.act.kind === ACT.WIND) q.act.kind = 0;
    q.stun = Math.max(q.stun, 0.16 + damage * 0.009);
    q.climb.t = 0;
    if (q.hold[0] || q.hold[1]) {
      q.grip -= 0.34;
      q.hang -= 1.5;
      if (how !== 'punch' || q.air <= 0 || q.grip <= 0) this.dropHolds(q);
    }
    if (q.air <= 0) {
      q.ko = true;
      q.koCount++;
      q.limp = Math.min(AIR.koMax, AIR.koTime + AIR.koStep * (q.koCount - 1));
      this.dropHolds(q);
      // Topple: feet one way, head the other.
      const [hips, , head] = q.parts;
      const flat = Math.hypot(dx, dz) || 1;
      head.vx += (dx / flat) * 4.5;
      head.vz += (dz / flat) * 4.5;
      hips.vx -= (dx / flat) * 2.4;
      hips.vz -= (dz / flat) * 2.4;
      this.emit('ko', { id: q.id, by: p ? p.id : 0, x: o.x, y: o.y, z: o.z });
    } else if (how === 'kick' || how === 'body' || how === 'slam') {
      q.limp = Math.max(q.limp, 0.5);
      this.dropHolds(q);
    }
    if (!q.ko && q.combo > DIZZY.at && q.dizzy <= 0) {
      q.combo = 0;
      q.dizzy = DIZZY.time + q.limp;
      this.dropHolds(q);
      this.emit('dizzy', { id: q.id });
    }
  }

  // ----------------------------------------------------------------- grabbing

  dropHolds(p) {
    p.hold[0] = null;
    p.hold[1] = null;
    p.hoist = 0;
    p.holdT = 0;
  }

  // The button came up: throw, shove or let go.
  letGo(p) {
    const h = p.hold[0] || p.hold[1];
    if (!h) return;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const c = p.parts[CHEST];
    if (h.type === HOLD.BODY) {
      const q = this.player(h.id);
      if (q && !this.quiet) {
        const full = p.hoist > 0.55;
        const v = full ? GRAB.throwSpeed : 3.4;
        const up = full ? GRAB.throwLift : 1.4;
        for (const o of q.parts) {
          o.vx = fx * v + c.vx * 0.5;
          o.vy = up;
          o.vz = fz * v + c.vz * 0.5;
        }
        p.skip = q.id;
        p.skipT = 0.45;
        q.lastBy = p.id;
        q.lastAt = this.time;
        q.lastHow = 'throw';
        if (full) {
          q.limp = Math.max(q.limp, 0.6);
          q.thrown = 1.3;
          q.thrownBy = p.id;
          this.emit('throw', { id: p.id, who: q.id });
        }
      }
    } else if (h.type === HOLD.PROP) {
      const o = this.prop(h.id);
      if (o) {
        let dx = fx;
        let dz = fz;
        let dy = 0;
        const to = this.aim(p, 9, 0.86);
        if (to) {
          const flat = Math.hypot(to.dx, to.dz) || 1;
          dx = to.dx / flat;
          dz = to.dz / flat;
          dy = clamp(to.dy, -0.4, 0.4);
        }
        o.vx = dx * GRAB.propSpeed + c.vx * 0.3;
        o.vy = GRAB.propLift + dy * GRAB.propSpeed;
        o.vz = dz * GRAB.propSpeed + c.vz * 0.3;
        o.owner = p.id;
        o.hot = 2;
        o.hitCd = 0;
        this.emit('throw', { id: p.id, who: 0 });
      }
    }
    this.dropHolds(p);
    p.grabCd = 0.22;
  }

  grabbing(p, held, fx, fz, rx, rz) {
    p.reach = null;
    if (!(held & BTN.GRAB)) {
      if (p.hold[0] || p.hold[1]) this.letGo(p);
      return;
    }

    // Losing hold of something.
    const h = p.hold[0] || p.hold[1];
    if (h && h.type !== HOLD.LEDGE) {
      p.holdT += DT;
      const q = h.type === HOLD.BODY ? this.player(h.id) : this.prop(h.id);
      const at = q && (h.type === HOLD.BODY ? q.parts[h.part] : q);
      const c = p.parts[CHEST];
      if (!q || (h.type === HOLD.BODY && !q.alive) || Math.hypot(at.x - c.x, at.y - c.y, at.z - c.z) > 2.4) {
        this.dropHolds(p);
        return;
      }
      if (h.type === HOLD.BODY && !q.limp) {
        p.grip -= (GRAB.gripDrain + (GRAB.gripDrainAir * q.air) / AIR.full) * DT;
        if (p.grip <= 0) {
          this.dropHolds(p);
          p.grabCd = 0.7;
          p.stun = Math.max(p.stun, 0.35);
          p.skip = q.id;
          p.skipT = 0.35;
          const dx = q.parts[CHEST].x - c.x;
          const dz = q.parts[CHEST].z - c.z;
          const d = Math.hypot(dx, dz) || 1;
          for (let i = 0; i < 3; i++) {
            q.parts[i].vx += (dx / d) * 3 + fx * 1.5;
            q.parts[i].vz += (dz / d) * 3 + fz * 1.5;
            q.parts[i].vy += 2;
            p.parts[i].vx -= (dx / d) * 2;
            p.parts[i].vz -= (dz / d) * 2;
          }
          this.emit('break', { id: q.id, by: p.id });
          return;
        }
      }
      const ready = h.type === HOLD.PROP ? 0.12 : GRAB.hoistDelay + (q.limp > 0 ? 0 : (GRAB.hoistDelayAir * q.air) / AIR.full);
      const taken = h.type === HOLD.BODY && q.heldBy && q.heldBy !== p.id;
      if (p.holdT > ready && !taken) p.hoist = Math.min(1, p.hoist + DT / 0.28);
    }

    if ((p.hold[0] && p.hold[1]) || p.stun > 0 || p.grabCd > 0 || p.climb.t) return;
    if (p.dizzy > 0 && p.grounded) return;

    // Falling past an edge beats everything else.
    if (!h && !p.grounded && !p.act.kind) {
      const edge = this.findLedge(p);
      if (edge) {
        p.hold[0] = { type: HOLD.LEDGE, box: edge.box, x: edge.x + edge.tx * 0.2, z: edge.z + edge.tz * 0.2 };
        p.hold[1] = { type: HOLD.LEDGE, box: edge.box, x: edge.x - edge.tx * 0.2, z: edge.z - edge.tz * 0.2 };
        const c = p.parts[CHEST];
        const b = this.boxes[edge.box];
        p.rope = clamp(Math.hypot(edge.x - c.x, this.top(b) - c.y, edge.z - c.z), 0.5, 1.4);
        p.yaw = Math.atan2(-edge.nx, -edge.nz);
        this.emit('grab', { id: p.id, who: 0 });
        return;
      }
    }

    // Reach for the nearest body or prop, one hand at a time.
    let to = null;
    if (h) {
      const q = h.type === HOLD.BODY ? this.player(h.id) : this.prop(h.id);
      to = { type: h.type, id: h.id, part: h.part, o: h.type === HOLD.BODY ? q.parts[h.part] : q };
    } else {
      const c = p.parts[CHEST];
      let best = GRAB.reach + 0.45;
      const consider = (type, id, part, o, bias) => {
        const dx = o.x - c.x;
        const dz = o.z - c.z;
        const flat = Math.hypot(dx, dz) || 1e-4;
        const d = Math.hypot(flat, (o.y - c.y) * 0.7) + bias;
        const cos = (dx * fx + dz * fz) / flat;
        if (d < best && (cos > 0.2 || flat < 0.55)) {
          best = d;
          to = { type, id, part, o };
        }
      };
      for (const q of this.players) {
        if (q === p || !q.alive || (p.skipT > 0 && p.skip === q.id)) continue;
        consider(HOLD.BODY, q.id, CHEST, q.parts[CHEST], q.limp ? -0.15 : 0);
        consider(HOLD.BODY, q.id, HIPS, q.parts[HIPS], 0.12);
      }
      for (const o of this.props) consider(HOLD.PROP, o.id, 0, o, 0.1);
    }
    p.reach = to ? { x: to.o.x, y: to.o.y, z: to.o.z } : null;
    if (!to || this.quiet) return;
    for (let i = 0; i < 2; i++) {
      if (p.hold[i]) continue;
      const hand = p.parts[HAND_L + i];
      if (Math.hypot(hand.x - to.o.x, hand.y - to.o.y, hand.z - to.o.z) > hand.r + to.o.r + 0.16) continue;
      if (!p.hold[0] && !p.hold[1]) {
        p.grip = 1;
        p.holdT = 0;
        p.hoist = 0;
        this.emit('grab', { id: p.id, who: to.type === HOLD.BODY ? to.id : 0 });
      }
      p.hold[i] = { type: to.type, id: to.id, part: to.part };
    }
  }

  // Nearest floor edge the chest is just outside of.
  findLedge(p) {
    const c = p.parts[CHEST];
    const hips = p.parts[HIPS];
    if (hips.vy > 1.5) return null;
    let best = GRAB.ledgeReach + 0.35;
    let found = null;
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      if (!this.solid(b) || this.groups[b.g].state === GROUP.FALL) continue;
      const top = this.top(b);
      if (top > c.y + 0.95 || top < c.y - 0.95 || hips.y - RIDE > top + 0.05) continue;
      const x = clamp(c.x, b.x - b.hw, b.x + b.hw);
      const z = clamp(c.z, b.z - b.hd, b.z + b.hd);
      const dx = c.x - x;
      const dz = c.z - z;
      const d = Math.hypot(dx, dz);
      if (d < 0.02 || d >= best) continue;
      // Grab the flat of whichever side faces us, never a corner.
      const sideX = Math.abs(dx) > Math.abs(dz);
      const nx = sideX ? Math.sign(dx) : 0;
      const nz = sideX ? 0 : Math.sign(dz);
      best = d;
      found = {
        box: i, nx, nz, tx: Math.abs(nz), tz: Math.abs(nx),
        x: sideX ? x : clamp(x, b.x - b.hw + 0.25, b.x + b.hw - 0.25),
        z: sideX ? clamp(z, b.z - b.hd + 0.25, b.z + b.hd - 0.25) : z,
      };
    }
    return found;
  }

  startClimb(p) {
    const h = p.hold[0] || p.hold[1];
    const b = this.boxes[h.box];
    const c = p.parts[CHEST];
    let nx = h.x - c.x;
    let nz = h.z - c.z;
    if (Math.abs(nx) > Math.abs(nz)) {
      nx = Math.sign(nx);
      nz = 0;
    } else {
      nz = Math.sign(nz);
      nx = 0;
    }
    this.dropHolds(p);
    p.jumpBuf = 0;
    p.grabCd = 0.5;
    p.jumpLock = 0.2;
    p.climb.t = 0.8;
    p.climb.nx = nx;
    p.climb.nz = nz;
    p.climb.top = this.top(b);
    p.yaw = Math.atan2(nx, nz);
    this.emit('jump', { id: p.id });
  }

  // Haul up until the feet clear the edge, then step on.
  stepClimb(p) {
    const k = p.climb;
    k.t = less(k.t);
    const hips = p.parts[HIPS];
    const over = hips.y - RIDE > k.top - 0.02;
    for (let i = 0; i < 3; i++) {
      const q = p.parts[i];
      if (!over) {
        q.vy += clamp((6.6 - q.vy) * 12 + GRAVITY, 0, 130) * DT;
        q.vx += (k.nx * 0.6 - q.vx) * 0.2;
        q.vz += (k.nz * 0.6 - q.vz) * 0.2;
      } else {
        q.vy *= 0.86;
        q.vx += (k.nx * 4.2 - q.vx) * 0.3;
        q.vz += (k.nz * 4.2 - q.vz) * 0.3;
      }
    }
    if (over && k.t > 0.24) k.t = 0.24;
  }

  // Lift whatever is held. Steering the load directly keeps carrying steady, so a
  // heavy pile of bodies can never shake the solver apart.
  carry(p) {
    if (!p.hoist) return;
    const h = p.hold[0] || p.hold[1];
    if (!h || h.type === HOLD.LEDGE) return;
    const c = p.parts[CHEST];
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const rx = fz;
    const rz = -fx;
    const k = p.hoist;
    const up = 0.12 + 1.02 * k;
    const out = 0.72 - 0.6 * k;
    const steer = (q, dx, dy, dz, grip) => {
      const wx = c.vx + (c.x + dx - q.x) * 13;
      const wy = c.vy + (c.y + dy - q.y) * 13;
      const wz = c.vz + (c.z + dz - q.z) * 13;
      q.vx += clamp(wx - q.vx, -14, 14) * grip;
      q.vy += clamp(wy - q.vy, -14, 14) * grip + GRAVITY * DT;
      q.vz += clamp(wz - q.vz, -14, 14) * grip;
    };
    if (h.type === HOLD.PROP) {
      const o = this.prop(h.id);
      if (o) steer(o, fx * (0.55 - 0.45 * k), 0.15 + 0.85 * k, fz * (0.55 - 0.45 * k), 0.4);
      return;
    }
    const q = this.player(h.id);
    if (!q || q.remote) return;
    const grip = q.limp ? 0.36 : 0.26;
    steer(q.parts[CHEST], fx * out + rx * 0.21, up, fz * out + rz * 0.21, grip);
    steer(q.parts[HIPS], fx * out - rx * 0.21, up, fz * out - rz * 0.21, grip);
    steer(q.parts[HEAD], fx * out + rx * 0.6, up - 0.1, fz * out + rz * 0.6, grip * 0.5);
  }

  // ----------------------------------------------------------- arms and hands

  arms(p, held, moving, hSpeed, t, rx, rz) {
    const chest = p.parts[CHEST];
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const act = p.act;
    for (let i = 0; i < 2; i++) {
      if (p.hold[i]) continue;
      const hand = p.parts[HAND_L + i];
      const s = i === 0 ? 1 : -1;
      let f = 0.08;
      let side = 0.45;
      let up = -0.16 + Math.sin(t * 2.1 + i * 2) * 0.05;
      let k = 95;
      let c = 9;
      if (act.kind === ACT.WIND && act.hand === i) {
        // Big silly windmill, faster and wider as it builds.
        const a = act.t * (13 + 9 * p.charge);
        const r = 0.34 + 0.14 * p.charge;
        this.pull(hand, chest.x + rx * s * 0.46 + fx * Math.sin(a) * r, chest.y + 0.12 + Math.cos(a) * r, chest.z + rz * s * 0.46 + fz * Math.sin(a) * r, chest, 900, 44);
        continue;
      }
      if (act.kind === ACT.SLAM && act.hand === i && act.t < SLAM.strike) {
        if (act.t < SLAM.windup) this.pull(hand, chest.x - fx * 0.5 + rx * s * 0.4, chest.y + 0.15, chest.z - fz * 0.5 + rz * s * 0.4, chest, 900, 40);
        continue;
      }
      const punching = act.kind === ACT.PUNCH && act.hand === i;
      if (punching && act.t < PUNCH.strike) {
        if (act.t >= PUNCH.windup) continue; // the fist is flying
        f = -0.38;
        side = 0.42;
        up = 0.06;
        k = 700;
        c = 34;
      } else if (p.reach) {
        const o = p.reach;
        this.pull(hand, o.x + rx * s * 0.2, o.y + 0.04, o.z + rz * s * 0.2, chest, 620, 36);
        continue;
      } else if (held & BTN.GRAB) {
        f = 0.72;
        side = 0.26;
        up = 0.12;
        k = 260;
        c = 20;
      } else if (act.kind === ACT.KICK || !p.grounded) {
        const flap = Math.sin(t * 17 + i * 2.4);
        f = 0;
        side = 0.52;
        up = 0.42 + flap * 0.16;
      } else if (p.dancing) {
        up = 0.42 + Math.sin(t * 7.2 + i * Math.PI) * 0.38;
        side = 0.5 + Math.sin(t * 5.3 + i) * 0.12;
        f = Math.sin(t * 6.1 + i * 2) * 0.25;
        k = 130;
      } else if (hSpeed > 0.8) {
        const run = Math.min(1, hSpeed / MOVE.speed);
        f = Math.sin(p.stride + i * Math.PI) * 0.42 * run;
        up = -0.02 + Math.cos(p.stride + i * Math.PI) * 0.12;
        side = 0.42;
        k = 130;
      }
      this.pull(hand, chest.x + fx * f + rx * s * side, chest.y + up, chest.z + fz * f + rz * s * side, chest, k, c);
    }
  }

  pull(q, x, y, z, base, k, c) {
    q.vx += ((x - q.x) * k - (q.vx - base.vx) * c) * DT;
    q.vy += ((y - q.y) * k - (q.vy - base.vy) * c + GRAVITY) * DT;
    q.vz += ((z - q.z) * k - (q.vz - base.vz) * c) * DT;
  }

  controlProp(o) {
    o.age += DT;
    o.hitCd = less(o.hitCd);
    o.hot = less(o.hot);
    for (const f of this.fans) {
      if (f.state === 2 && Math.hypot(o.x - f.x, o.z - f.z) < f.r && o.y > 0 && o.y < f.h) o.vy += clamp((f.speed - o.vy) * 8 + GRAVITY, 0, 90) * DT;
    }
  }

  // ------------------------------------------------------------------- solver

  solve(h) {
    const live = [];
    const pushers = []; // things that bump into each other: torsos and props
    for (const p of this.players) {
      if (!p.alive) continue;
      for (let i = 0; i < PART_COUNT; i++) {
        const q = p.parts[i];
        q.owner = p;
        if (!p.remote) live.push(q);
        if (i < 3) pushers.push(q);
      }
    }
    for (const o of this.props) {
      live.push(o);
      pushers.push(o);
    }

    for (const q of live) {
      q.vy -= GRAVITY * h;
      const s = Math.sqrt(q.vx * q.vx + q.vy * q.vy + q.vz * q.vz);
      if (s > MAX_SPEED) {
        const k = MAX_SPEED / s;
        q.vx *= k;
        q.vy *= k;
        q.vz *= k;
      }
      q.px = q.vx;
      q.py = q.vy;
      q.pz = q.vz;
      q.ox = q.x;
      q.oy = q.y;
      q.oz = q.z;
      q.x += q.vx * h;
      q.y += q.vy * h;
      q.z += q.vz * h;
      q.hit = false;
      q.box = -1;
    }

    for (let it = 0; it < ITERATIONS; it++) {
      for (const p of this.players) if (p.alive && !p.remote) this.solveBody(p);
      this.solvePairs(pushers);
      for (const q of live) this.solveBoxes(q);
    }

    const inv = 1 / h;
    for (const q of live) {
      q.vx = (q.x - q.ox) * inv;
      q.vy = (q.y - q.oy) * inv;
      q.vz = (q.z - q.oz) * inv;
      if (q.hit) this.contact(q);
    }
  }

  // Keep two particles d apart. mode 0: exactly, 1: at most, 2: at least.
  link(a, b, d, mode, stiff) {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let dz = b.z - a.z;
    let len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (mode === 1 ? len <= d : mode === 2 ? len >= d : false) return;
    if (len < 1e-5) {
      dy = 1e-3;
      len = 1e-3;
      dx = 0;
      dz = 0;
    }
    const k = (((len - d) / len) * stiff) / (a.w + b.w);
    a.x += dx * k * a.w;
    a.y += dy * k * a.w;
    a.z += dz * k * a.w;
    b.x -= dx * k * b.w;
    b.y -= dy * k * b.w;
    b.z -= dz * k * b.w;
  }

  solveBody(p) {
    const [hips, chest, head] = p.parts;
    this.link(hips, chest, SPINE, 0, 1);
    this.link(chest, head, NECK, 0, 1);
    this.link(hips, head, FOLD_MIN, 2, 0.5);
    for (let i = 0; i < 2; i++) {
      const hand = p.parts[HAND_L + i];
      const h = p.hold[i];
      if (!h) {
        this.link(chest, hand, ARM, 1, 1);
        continue;
      }
      if (h.type === HOLD.LEDGE) {
        const b = this.boxes[h.box];
        const y = this.top(b) + 0.04;
        hand.x = h.x;
        hand.y = y;
        hand.z = h.z;
        const dx = chest.x - h.x;
        const dy = chest.y - y;
        const dz = chest.z - h.z;
        const d = Math.hypot(dx, dy, dz);
        const max = p.rope + 0.12;
        if (d > max) {
          const k = max / d;
          chest.x = h.x + dx * k;
          chest.y = y + dy * k;
          chest.z = h.z + dz * k;
        }
        continue;
      }
      const q = h.type === HOLD.BODY ? this.player(h.id)?.parts[h.part] : this.prop(h.id);
      if (!q) continue;
      this.link(hand, q, (hand.r + q.r) * 0.82, 0, 0.6);
      if (!p.hoist) this.link(chest, q, 0.98, 1, 0.35);
      this.link(chest, hand, ARM + 0.35, 1, 0.5);
    }
  }

  solvePairs(list) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const pa = a.owner;
        const pb = b.owner;
        const bodyA = typeof pa === 'object';
        const bodyB = typeof pb === 'object';
        if (bodyA && pa === pb) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const min = a.r + b.r;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= min * min) continue;
        if (this.passes(a, b, pa, pb, bodyA, bodyB)) continue;
        const wa = bodyA && pa.remote ? 0 : a.w;
        const wb = bodyB && pb.remote ? 0 : b.w;
        if (wa + wb === 0) continue;
        const d = Math.sqrt(d2) || 1e-3;
        // Capped, so bodies that start overlapped ease apart and never explode.
        const push = Math.min(0.014, (min - d) * 0.45) / (wa + wb) / d;
        a.x -= dx * push * wa;
        a.y -= dy * push * wa;
        a.z -= dz * push * wa;
        b.x += dx * push * wb;
        b.y += dy * push * wb;
        b.z += dz * push * wb;
      }
    }
  }

  passes(a, b, pa, pb, bodyA, bodyB) {
    if (bodyA && bodyB) {
      return (pa.skipT > 0 && pa.skip === pb.id) || (pb.skipT > 0 && pb.skip === pa.id) || holds(pa, HOLD.BODY, pb.id) || holds(pb, HOLD.BODY, pa.id);
    }
    if (bodyA) return holds(pa, HOLD.PROP, b.id) || (b.hot > 0 && pa.id === pb);
    if (bodyB) return holds(pb, HOLD.PROP, a.id) || (a.hot > 0 && pb.id === pa);
    return false;
  }

  solveBoxes(q) {
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      const dx0 = q.x - b.x;
      const dz0 = q.z - b.z;
      if (Math.abs(dx0) > b.hw + q.r || Math.abs(dz0) > b.hd + q.r) continue;
      const g = this.groups[b.g];
      if (g.state === GROUP.GONE) continue;
      const by = b.y + g.oy;
      const dy0 = q.y - by;
      if (Math.abs(dy0) > b.hh + q.r) continue;
      const cx = clamp(dx0, -b.hw, b.hw);
      const cy = clamp(dy0, -b.hh, b.hh);
      const cz = clamp(dz0, -b.hd, b.hd);
      let nx = dx0 - cx;
      let ny = dy0 - cy;
      let nz = dz0 - cz;
      const d2 = nx * nx + ny * ny + nz * nz;
      if (d2 >= q.r * q.r) continue;
      let push;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        nx /= d;
        ny /= d;
        nz /= d;
        push = q.r - d;
      } else {
        // Centre is inside: leave by the shortest way out.
        const ox = b.hw - Math.abs(dx0);
        const oy = b.hh - Math.abs(dy0);
        const oz = b.hd - Math.abs(dz0);
        nx = ny = nz = 0;
        if (oy <= ox && oy <= oz) {
          ny = dy0 >= 0 ? 1 : -1;
          push = oy + q.r;
        } else if (ox <= oz) {
          nx = dx0 >= 0 ? 1 : -1;
          push = ox + q.r;
        } else {
          nz = dz0 >= 0 ? 1 : -1;
          push = oz + q.r;
        }
        push = Math.min(push, 0.08);
      }
      q.x += nx * push;
      q.y += ny * push;
      q.z += nz * push;
      if (!q.hit || ny > q.ny) {
        q.hit = true;
        q.nx = nx;
        q.ny = ny;
        q.nz = nz;
        q.box = i;
      }
    }
  }

  // Bounce and scrape for limp bodies and props.
  contact(q) {
    const p = typeof q.owner === 'object' ? q.owner : null;
    if (p && !p.limp) return;
    const bounce = p ? 0.32 : q.spec.bounce;
    const into = q.px * q.nx + q.py * q.ny + q.pz * q.nz;
    if (into < -2.2) {
      const now = q.vx * q.nx + q.vy * q.ny + q.vz * q.nz;
      const add = Math.max(0, -into * bounce - now);
      q.vx += q.nx * add;
      q.vy += q.ny * add;
      q.vz += q.nz * add;
      if (!p && into < -5) this.emit('bump', { x: q.x, y: q.y, z: q.z, n: Math.round(-into) });
    }
    if (q.ny < 0.5) return;
    const b = this.boxes[q.box];
    const sx = b.belt * this.beltSpeed;
    let keep = p ? 0.93 : Math.sqrt(q.spec.roll);
    if (b.ice) keep = 1 - (1 - keep) * 0.18;
    if (b.belt && !p) keep = Math.min(keep, 0.96);
    q.vx = sx + (q.vx - sx) * keep;
    q.vz *= keep;
  }

  // --------------------------------------------------------------- after-hits

  propHits() {
    for (const o of this.props) {
      if (o.hot <= 0 || o.hitCd > 0) continue;
      const speed = Math.hypot(o.vx, o.vy, o.vz);
      if (speed < 5.5) continue;
      for (const q of this.players) {
        if (!q.alive || q.id === o.owner || holds(q, HOLD.PROP, o.id)) continue;
        let part = -1;
        for (let i = 2; i >= 0; i--) {
          const a = q.parts[i];
          if (Math.hypot(a.x - o.x, a.y - o.y, a.z - o.z) < a.r + o.r + 0.08) {
            part = i;
            break;
          }
        }
        if (part < 0) continue;
        const k = clamp(speed / 12, 0.5, 1.3);
        const by = this.player(o.owner);
        this.strike(by, q, part, o.vx / speed, 0.05, o.vz / speed, (3 + 4 * o.m) * k, Math.round(o.spec.damage * k), 'prop');
        if (!by) q.lastBy = o.owner;
        o.vx *= -0.25;
        o.vz *= -0.25;
        o.vy = 2.5;
        o.hitCd = 0.3;
        break;
      }
    }
  }

  // A thrown body bowls over whoever it lands on.
  bodyHits() {
    for (const q of this.players) {
      if (!q.alive || q.thrown <= 0) continue;
      const c = q.parts[CHEST];
      const speed = Math.hypot(c.vx, c.vy, c.vz);
      if (speed < 5) continue;
      for (const o of this.players) {
        if (o === q || !o.alive || o.id === q.thrownBy || o.ko) continue;
        const a = o.parts[CHEST];
        if (Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z) > 0.85) continue;
        const by = this.player(q.thrownBy);
        this.strike(by, o, CHEST, c.vx / speed, 0.1, c.vz / speed, 5.4, 14, 'body');
        for (let i = 0; i < 3; i++) {
          q.parts[i].vx *= 0.3;
          q.parts[i].vz *= 0.3;
        }
        q.thrown = 0;
        break;
      }
    }
  }

  checkFalls() {
    for (const p of this.players) {
      if (!p.alive) continue;
      const bad = p.parts.some((q) => !Number.isFinite(q.x + q.y + q.z + q.vx + q.vy + q.vz));
      if (bad) {
        this.respawn(p);
        continue;
      }
      if (p.parts[CHEST].y > this.arena.killY) continue;
      const c = p.parts[CHEST];
      const by = this.time - p.lastAt < 7 && p.lastBy !== p.id ? p.lastBy : 0;
      this.dropHolds(p);
      for (const q of this.players) this.forget(q, p.id);
      this.emit('fall', { id: p.id, by, how: by ? p.lastHow : '', x: c.x, y: c.y, z: c.z });
      if (this.forever) this.respawn(p);
      else p.alive = false;
    }
    for (const o of this.props.slice()) {
      if (o.y < this.arena.killY - 2 || !Number.isFinite(o.x + o.y + o.z)) {
        this.removeProp(o);
        if (this.forever) {
          const s = this.arena.props[Math.floor(this.rng() * this.arena.props.length)];
          if (s) this.addProp(s.kind, s.x, 7, s.z);
        }
      }
    }
  }
}

export function holds(p, type, id) {
  const a = p.hold[0];
  const b = p.hold[1];
  return (a !== null && a.type === type && a.id === id) || (b !== null && b.type === type && b.id === id);
}

export { TOTAL_TORSO };
