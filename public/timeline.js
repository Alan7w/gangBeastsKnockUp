// Smooth playback of server states. Everyone else is shown a fraction of a second
// in the past, so there is always a newer state to glide towards.

import { DT, SNAPSHOT_EVERY } from './shared/constants.js';

const GAP = SNAPSHOT_EVERY * DT;

export class Timeline {
  constructor() {
    this.clear();
  }

  clear() {
    this.list = [];
    this.offset = null; // server clock minus ours, from the quickest arrivals
    this.jitter = 0.01;
    this.delay = GAP + 0.02;
  }

  push(s, now) {
    s.at = s.tick * DT;
    const last = this.list[this.list.length - 1];
    if (last && s.tick <= last.tick) return;
    this.list.push(s);
    if (this.list.length > 40) this.list.shift();
    const off = s.at - now;
    if (this.offset === null) this.offset = off;
    const late = this.offset - off;
    if (late < 0) this.offset = off;
    else {
      this.offset -= late * 0.004; // follow slow drift
      this.jitter = Math.max(this.jitter * 0.992, Math.min(late, 0.25));
    }
    const want = Math.min(0.2, GAP + 0.008 + this.jitter * 1.1);
    this.delay += (want - this.delay) * (want > this.delay ? 0.25 : 0.015);
  }

  get latest() {
    return this.list[this.list.length - 1] || null;
  }

  // The two states around the moment to show, and how far between them we are.
  sample(now) {
    const { list } = this;
    if (!list.length) return null;
    const t = now + this.offset - this.delay;
    while (list.length > 2 && list[1].at <= t) list.shift();
    const a = list[0];
    const b = list[1] || a;
    const k = b === a ? 0 : Math.max(0, Math.min(1, (t - a.at) / (b.at - a.at)));
    return { a, b, k, t };
  }
}

const mix = (a, b, k) => a + (b - a) * k;

export function mixPose(a, b, k) {
  if (!a || !a.alive || !b.alive) return b;
  const pos = new Float32Array(15);
  const far = Math.abs(a.pos[3] - b.pos[3]) + Math.abs(a.pos[4] - b.pos[4]) + Math.abs(a.pos[5] - b.pos[5]) > 3;
  for (let i = 0; i < 15; i++) pos[i] = far ? b.pos[i] : mix(a.pos[i], b.pos[i], k);
  let turn = b.yaw - a.yaw;
  if (turn > Math.PI) turn -= Math.PI * 2;
  if (turn < -Math.PI) turn += Math.PI * 2;
  const n = k < 0.5 ? a : b;
  return { ...n, pos, yaw: a.yaw + turn * k, air: mix(a.air, b.air, k), hoist: mix(a.hoist, b.hoist, k), charge: mix(a.charge, b.charge, k), actT: a.act === b.act && b.actT >= a.actT ? mix(a.actT, b.actT, k) : n.actT };
}

export function mixProps(a, b, k) {
  const old = new Map(a.map((p) => [p.id, p]));
  return b.map((p) => {
    const q = old.get(p.id);
    if (!q || q.kind !== p.kind || Math.abs(q.x - p.x) + Math.abs(q.z - p.z) > 4) return p;
    return { ...p, x: mix(q.x, p.x, k), y: mix(q.y, p.y, k), z: mix(q.z, p.z, k) };
  });
}
