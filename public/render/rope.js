// A soft little rope: a chain of points that drags, flaps and settles.

import * as THREE from '../vendor/three.module.js';

const UP = new THREE.Vector3(0, 1, 0);

export class Rope {
  constructor(n, len) {
    this.n = n;
    this.len = len;
    this.p = Array.from({ length: n }, () => new THREE.Vector3());
    this.o = Array.from({ length: n }, () => new THREE.Vector3());
    this.fresh = true;
  }

  settle(at, dir) {
    for (let i = 0; i < this.n; i++) {
      this.p[i].copy(at).addScaledVector(dir, (i / (this.n - 1)) * this.len);
      this.o[i].copy(this.p[i]);
    }
    this.fresh = false;
  }

  // wind is an acceleration. end, when given, pins the tip.
  step(dt, start, end, wind, damp, len = this.len, stir = null) {
    const { n, p, o } = this;
    if (this.fresh || p[0].distanceToSquared(start) > 9) this.settle(start, UP);
    const h2 = dt * dt;
    for (let i = 1; i < n; i++) {
      const a = p[i];
      const vx = (a.x - o[i].x) * damp;
      const vy = (a.y - o[i].y) * damp;
      const vz = (a.z - o[i].z) * damp;
      o[i].copy(a);
      a.x += vx + (wind.x + (stir ? stir(i, 0) : 0)) * h2;
      a.y += vy + (wind.y + (stir ? stir(i, 1) : 0)) * h2;
      a.z += vz + (wind.z + (stir ? stir(i, 2) : 0)) * h2;
    }
    const seg = len / (n - 1);
    for (let k = 0; k < 4; k++) {
      p[0].copy(start);
      if (end) p[n - 1].copy(end);
      for (let i = 1; i < n; i++) {
        const a = p[i - 1];
        const b = p[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
        const f = (d - seg) / d;
        const wa = i === 1 ? 0 : 0.5;
        const wb = 1 - wa;
        a.x += dx * f * wa;
        a.y += dy * f * wa;
        a.z += dz * f * wa;
        b.x -= dx * f * wb;
        b.y -= dy * f * wb;
        b.z -= dz * f * wb;
      }
    }
    p[0].copy(start);
    if (end) p[n - 1].copy(end);
  }
}

export function spline(out, pts, u) {
  // Catmull-Rom through pts, u in 0..1
  const n = pts.length - 1;
  const f = Math.min(n - 1e-6, Math.max(0, u * n));
  const i = Math.floor(f);
  const t = f - i;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(n, i + 2)];
  const t2 = t * t;
  const t3 = t2 * t;
  const a = -0.5 * t3 + t2 - 0.5 * t;
  const b = 1.5 * t3 - 2.5 * t2 + 1;
  const c = -1.5 * t3 + 2 * t2 + 0.5 * t;
  const d = 0.5 * t3 - 0.5 * t2;
  return out.set(p0.x * a + p1.x * b + p2.x * c + p3.x * d, p0.y * a + p1.y * b + p2.y * c + p3.y * d, p0.z * a + p1.z * b + p2.z * c + p3.z * d);
}
