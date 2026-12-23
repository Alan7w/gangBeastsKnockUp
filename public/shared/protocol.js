// Wire format. World state goes out 30 times a second, so it is packed binary:
// about 40 bytes per player. Everything rare (names, scores, chat-like events)
// is plain JSON.

import { PART_COUNT, PROP_LIST } from './constants.js';
import { HOLD } from './sim.js';

export const MSG = { STATE: 1, INPUT: 2 };
const POS = 250; // steps per metre
const VEL = 500;

const i16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));

// ------------------------------------------------------------------- your input

export function encodeInput({ seq, x, z, held, pressed }) {
  const d = new DataView(new ArrayBuffer(9));
  d.setUint8(0, MSG.INPUT);
  d.setUint32(1, seq);
  d.setInt8(5, Math.round(x * 127));
  d.setInt8(6, Math.round(z * 127));
  d.setUint8(7, held);
  d.setUint8(8, pressed);
  return d.buffer;
}

export function decodeInput(d) {
  if (d.byteLength !== 9 || d.getUint8(0) !== MSG.INPUT) return null;
  return { seq: d.getUint32(1), x: d.getInt8(5) / 127, z: d.getInt8(6) / 127, held: d.getUint8(7), pressed: d.getUint8(8) };
}

// ------------------------------------------------------------------- world state

const scratch = new DataView(new ArrayBuffer(4096));

// bodies: [{ id, p, ghost }], one per member. p may be null for someone who only watches.
export function encodeWorld(world, phase, timer, bodies) {
  const d = scratch;
  let o = 0;
  const u8 = (v) => d.setUint8(o++, v);
  const s16 = (v) => {
    d.setInt16(o, i16(v));
    o += 2;
  };
  const f32 = (v) => {
    d.setFloat32(o, v);
    o += 4;
  };
  u8(MSG.STATE);
  d.setUint32(o, world.tick);
  o += 4;
  u8(phase);
  f32(timer);
  f32(world.time);
  f32(world.clock);
  f32(world.beltSpeed);
  u8(world.fans.length);
  for (const f of world.fans) u8(f.state);

  const moved = [];
  world.groups.forEach((g, i) => {
    if (g.state || g.float) moved.push(i);
  });
  u8(moved.length);
  for (const i of moved) {
    const g = world.groups[i];
    u8(i | (g.state << 6));
    s16(g.oy * POS);
    s16(g.vy * VEL);
  }

  u8(bodies.length);
  for (const { id, p, ghost } of bodies) {
    const on = !!(p && p.alive);
    u8(id);
    u8(on
      ? 1 | (p.limp > 0 ? 2 : 0) | (p.ko ? 4 : 0) | (p.stun > 0 ? 8 : 0) | (p.grounded ? 16 : 0) | (p.input.held & 4 ? 32 : 0) | (p.dancing ? 64 : 0) | (p.heldBy ? 128 : 0)
      : 0);
    if (!on) {
      s16((ghost?.x || 0) * POS);
      s16((ghost?.z || 0) * POS);
      u8(Math.round(Math.max(0, ghost?.cd || 0) * 50));
      continue;
    }
    u8(p.act.kind | (p.act.hand << 3) | ((p.hold[0]?.type || 0) << 4) | ((p.hold[1]?.type || 0) << 6));
    u8((p.dizzy > 0 ? 1 : 0) | (Math.round(p.charge * 127) << 1));
    u8(Math.round(p.air * 2));
    u8(Math.round(((p.yaw / (Math.PI * 2) + 1) % 1) * 255));
    u8(Math.min(255, Math.round(p.act.t * 200)));
    u8(Math.round(p.hoist * 255));
    for (let i = 0; i < PART_COUNT; i++) {
      const q = p.parts[i];
      s16(q.x * POS);
      s16(q.y * POS);
      s16(q.z * POS);
    }
  }

  u8(world.props.length);
  for (const pr of world.props) {
    u8(pr.id);
    u8(PROP_LIST.indexOf(pr.kind));
    s16(pr.x * POS);
    s16(pr.y * POS);
    s16(pr.z * POS);
  }
  return new Uint8Array(d.buffer.slice(0, o));
}

// The receiver's own body at full precision, so the browser can predict from it.
const SELF_COUNT = PART_COUNT * 6 + 46;

export function withSelf(shared, p, ack) {
  if (!p || !p.alive) {
    const out = new Uint8Array(shared.length + 1);
    out.set(shared);
    return out;
  }
  const out = new Uint8Array(shared.length + 5 + SELF_COUNT * 4);
  out.set(shared);
  const d = new DataView(out.buffer);
  let o = shared.length;
  d.setUint8(o, 1);
  d.setUint32(o + 1, ack);
  o += 5;
  for (const v of selfValues(p)) {
    d.setFloat32(o, v);
    o += 4;
  }
  return out;
}

function selfValues(p) {
  const v = [];
  for (const q of p.parts) v.push(q.x, q.y, q.z, q.vx, q.vy, q.vz);
  const a = p.act;
  const h = p.hold[0];
  const h1 = p.hold[1];
  const ledge = h?.type === HOLD.LEDGE;
  v.push(
    p.yaw, p.air, p.limp, p.stun, p.cd, p.grabCd, p.jumpLock, p.jumpBuf, p.punchBuf, p.coyote, p.airTime,
    p.grounded ? 1 : 0, p.groundBox, p.stride, a.kind, a.t, a.hand, a.hit ? 1 : 0, a.dx, a.dy, a.dz,
    p.holdT, p.hoist, p.grip, p.hang, p.rope, p.climb.t, p.climb.nx, p.climb.nz, p.climb.top,
    p.ko ? 1 : 0, p.sinceHit, p.grabbedBy, p.heldBy,
    h?.type || 0, h1?.type || 0, ledge ? h.box : -1, ledge ? h.x : 0, ledge ? h.z : 0, ledge && h1 ? h1.x : 0, ledge && h1 ? h1.z : 0, p.skipT,
    p.punchHeld, p.charge, p.combo, p.dizzy,
  );
  return v;
}

export function applySelf(p, f) {
  let i = 0;
  for (const q of p.parts) {
    q.x = q.ox = f[i++];
    q.y = q.oy = f[i++];
    q.z = q.oz = f[i++];
    q.vx = f[i++];
    q.vy = f[i++];
    q.vz = f[i++];
  }
  const a = p.act;
  p.yaw = f[i++];
  p.air = f[i++];
  p.limp = f[i++];
  p.stun = f[i++];
  p.cd = f[i++];
  p.grabCd = f[i++];
  p.jumpLock = f[i++];
  p.jumpBuf = f[i++];
  p.punchBuf = f[i++];
  p.coyote = f[i++];
  p.airTime = f[i++];
  p.grounded = f[i++] > 0;
  p.groundBox = f[i++];
  p.stride = f[i++];
  a.kind = f[i++];
  a.t = f[i++];
  a.hand = f[i++];
  a.hit = f[i++] > 0;
  a.dx = f[i++];
  a.dy = f[i++];
  a.dz = f[i++];
  p.holdT = f[i++];
  p.hoist = f[i++];
  p.grip = f[i++];
  p.hang = f[i++];
  p.rope = f[i++];
  p.climb.t = f[i++];
  p.climb.nx = f[i++];
  p.climb.nz = f[i++];
  p.climb.top = f[i++];
  p.ko = f[i++] > 0;
  p.sinceHit = f[i++];
  p.grabbedBy = f[i++];
  p.heldBy = f[i++];
  const t0 = f[i++];
  const t1 = f[i++];
  const box = f[i++];
  const x0 = f[i++];
  const z0 = f[i++];
  const x1 = f[i++];
  const z1 = f[i++];
  p.skipT = f[i++];
  p.punchHeld = f[i++];
  p.charge = f[i++];
  p.combo = f[i++];
  p.dizzy = f[i++];
  // Only ledges are predicted. Holding a person or a prop is left to the server.
  p.hold[0] = t0 === HOLD.LEDGE ? { type: HOLD.LEDGE, box, x: x0, z: z0 } : null;
  p.hold[1] = t1 === HOLD.LEDGE ? { type: HOLD.LEDGE, box, x: x1, z: z1 } : null;
  p.busyHands = (t0 && t0 !== HOLD.LEDGE) || (t1 && t1 !== HOLD.LEDGE);
}

export function decodeWorld(buffer) {
  const d = new DataView(buffer);
  let o = 1;
  const u8 = () => d.getUint8(o++);
  const s16 = () => {
    o += 2;
    return d.getInt16(o - 2);
  };
  const f32 = () => {
    o += 4;
    return d.getFloat32(o - 4);
  };
  const s = { tick: d.getUint32(o) };
  o += 4;
  s.phase = u8();
  s.timer = f32();
  s.time = f32();
  s.clock = f32();
  s.beltSpeed = f32();
  s.fans = Array.from({ length: u8() }, u8);
  s.groups = Array.from({ length: u8() }, () => {
    const b = u8();
    return { i: b & 63, state: b >> 6, oy: s16() / POS, vy: s16() / VEL };
  });
  s.players = new Map();
  for (let n = u8(); n > 0; n--) {
    const id = u8();
    const f = u8();
    const alive = !!(f & 1);
    if (!alive) {
      s.players.set(id, { id, alive, x: s16() / POS, z: s16() / POS, cd: u8() / 50 });
      continue;
    }
    const g = u8();
    const c = u8();
    const r = {
      id, alive,
      limp: !!(f & 2), ko: !!(f & 4), stun: !!(f & 8), grounded: !!(f & 16), grabbing: !!(f & 32), dancing: !!(f & 64), held: !!(f & 128),
      act: g & 7, hand: (g >> 3) & 1, hold0: (g >> 4) & 3, hold1: (g >> 6) & 3, dizzy: !!(c & 1), charge: (c >> 1) / 127,
      air: u8() / 2, yaw: (u8() / 255) * Math.PI * 2, actT: u8() / 200, hoist: u8() / 255,
      pos: new Float32Array(PART_COUNT * 3),
    };
    for (let i = 0; i < PART_COUNT * 3; i++) r.pos[i] = s16() / POS;
    s.players.set(id, r);
  }
  s.props = Array.from({ length: u8() }, () => ({ id: u8(), kind: PROP_LIST[u8()], x: s16() / POS, y: s16() / POS, z: s16() / POS }));
  s.ack = 0;
  s.self = null;
  if (u8()) {
    s.ack = d.getUint32(o);
    o += 4;
    s.self = Float32Array.from({ length: SELF_COUNT }, f32);
  }
  return s;
}
