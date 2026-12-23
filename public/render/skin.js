// Bendy surfaces. A Spine is the curve through a fighter's body. Skins are grids
// wrapped around it: the body itself, and any clothes worn over it.
//
// v runs from 0 at the bottom to 1 at the top. The angle a is 0 at the front,
// +90 degrees at the fighter's left hand, and 180 at the back.

import * as THREE from '../vendor/three.module.js';
import { spline } from './rope.js';

const V = THREE.Vector3;
const STEPS = 40;
const tmp = new V();

export class Spine {
  constructor() {
    this.pts = Array.from({ length: 5 }, () => new V()); // bottom, hips, chest, head, top
    this.c = Array.from({ length: STEPS + 1 }, () => new V());
    this.t = Array.from({ length: STEPS + 1 }, () => new V());
    this.f = Array.from({ length: STEPS + 1 }, () => new V());
    this.s = Array.from({ length: STEPS + 1 }, () => new V());
  }

  // Work out position and direction all along the body. ref is where it faces.
  bend(ref) {
    const { c, t, f, s } = this;
    for (let i = 0; i <= STEPS; i++) spline(c[i], this.pts, warp(i / STEPS));
    tmp.copy(ref);
    for (let i = 0; i <= STEPS; i++) {
      t[i].subVectors(c[Math.min(STEPS, i + 1)], c[Math.max(0, i - 1)]);
      if (t[i].lengthSq() < 1e-9) t[i].set(0, 1, 0);
      t[i].normalize();
      tmp.addScaledVector(t[i], -tmp.dot(t[i]));
      if (tmp.lengthSq() < 1e-4) tmp.set(t[i].y, -t[i].x, 0.01);
      tmp.normalize();
      f[i].copy(tmp);
      s[i].crossVectors(t[i], tmp);
    }
  }

  // Interpolated frame at v, written into out.{c,t,f,s}
  at(out, v) {
    const x = Math.max(0, Math.min(1, v)) * STEPS;
    const i = Math.min(STEPS - 1, Math.floor(x));
    const k = x - i;
    out.c.lerpVectors(this.c[i], this.c[i + 1], k);
    out.t.lerpVectors(this.t[i], this.t[i + 1], k).normalize();
    out.f.lerpVectors(this.f[i], this.f[i + 1], k).normalize();
    out.s.lerpVectors(this.s[i], this.s[i + 1], k).normalize();
    // Carry on past the ends in a straight line.
    if (v > 1) out.c.addScaledVector(out.t, (v - 1) * 1.45);
    if (v < 0) out.c.addScaledVector(out.t, v * 1.45);
    return out;
  }
}

export const frame = () => ({ c: new V(), t: new V(), f: new V(), s: new V() });

// Height along the body to spline position: joints sit at uneven heights.
const KNOTS = [0, 0.2, 0.49, 0.78, 1];
export function warp(v) {
  for (let i = 0; i < 4; i++) if (v <= KNOTS[i + 1]) return (i + (v - KNOTS[i]) / (KNOTS[i + 1] - KNOTS[i])) / 4;
  return 1;
}

export class Skin {
  // rows: list of v. a0..a1: the arc it covers. shape(v, a) is the radius in metres.
  // rigid: the height it hangs from, for hoops that should not stretch as the body bends.
  constructor({ rows, segs, a0 = -Math.PI, a1 = Math.PI, shape, material, uv = null, shadow = true, rigid = null }) {
    this.rows = rows;
    this.rigid = rigid;
    this.segs = segs;
    this.closed = a1 - a0 > 6.28;
    const nr = rows.length;
    const nc = segs + 1;
    this.base = new Float32Array(nr * nc);
    this.cos = new Float32Array(nc);
    this.sin = new Float32Array(nc);
    this.ang = new Float32Array(nc);
    for (let j = 0; j < nc; j++) {
      this.ang[j] = a0 + ((a1 - a0) * j) / segs;
      this.cos[j] = Math.cos(this.ang[j]);
      this.sin[j] = Math.sin(this.ang[j]);
    }
    const uvs = new Float32Array(nr * nc * 2);
    const index = [];
    for (let i = 0; i < nr; i++) {
      for (let j = 0; j < nc; j++) {
        const k = i * nc + j;
        this.base[k] = shape(rows[i], this.ang[j]);
        const [u, w] = uv ? uv(rows[i], this.ang[j]) : [(this.ang[j] + Math.PI) / (Math.PI * 2), rows[i]];
        uvs[k * 2] = u;
        uvs[k * 2 + 1] = w;
        if (i < nr - 1 && j < segs) index.push(k, k + 1, k + nc, k + 1, k + nc + 1, k + nc);
      }
    }
    this.pos = new Float32Array(nr * nc * 3);
    this.nor = new Float32Array(nr * nc * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.fr = frame();
  }

  // fat(v) scales the radius. extra(v, a, i, j) adds metres. drop(v, a) slides along the body.
  wrap(spine, fat, extra = null, drop = null) {
    const { rows, segs, base, cos, sin, ang, pos, fr } = this;
    const nc = segs + 1;
    let k = 0;
    for (let i = 0; i < rows.length; i++) {
      const v = rows[i];
      spine.at(fr, this.rigid ?? v);
      const shift = this.rigid === null ? 0 : (v - this.rigid) * 1.45;
      const { c, t, f, s } = fr;
      const m = fat(v);
      for (let j = 0; j < nc; j++) {
        const cs = cos[j];
        const sn = sin[j];
        const r = base[i * nc + j] * m + (extra ? extra(v, ang[j], cs, sn) : 0);
        const d = shift + (drop ? drop(v, ang[j]) : 0);
        pos[k++] = c.x + (f.x * cs + s.x * sn) * r + t.x * d;
        pos[k++] = c.y + (f.y * cs + s.y * sn) * r + t.y * d;
        pos[k++] = c.z + (f.z * cs + s.z * sn) * r + t.z * d;
      }
    }
    this.normals();
    const a = this.mesh.geometry.attributes;
    a.position.needsUpdate = true;
    a.normal.needsUpdate = true;
  }

  normals() {
    const { pos, nor, segs, closed } = this;
    const nr = this.rows.length;
    const nc = segs + 1;
    for (let i = 0; i < nr; i++) {
      const up = Math.min(nr - 1, i + 1) * nc;
      const dn = Math.max(0, i - 1) * nc;
      for (let j = 0; j < nc; j++) {
        const l = (i * nc + (j > 0 ? j - 1 : closed ? segs - 1 : 0)) * 3;
        const r = (i * nc + (j < segs ? j + 1 : closed ? 1 : segs)) * 3;
        const u = (up + j) * 3;
        const d = (dn + j) * 3;
        const ax = pos[r] - pos[l];
        const ay = pos[r + 1] - pos[l + 1];
        const az = pos[r + 2] - pos[l + 2];
        const bx = pos[u] - pos[d];
        const by = pos[u + 1] - pos[d + 1];
        const bz = pos[u + 2] - pos[d + 2];
        let x = ay * bz - az * by;
        let y = az * bx - ax * bz;
        let z = ax * by - ay * bx;
        let len = Math.sqrt(x * x + y * y + z * z);
        if (len < 1e-7) {
          // The very tip: point along the body.
          x = bx * (i ? 1 : -1);
          y = by * (i ? 1 : -1);
          z = bz * (i ? 1 : -1);
          len = Math.sqrt(x * x + y * y + z * z) || 1;
        }
        const k = (i * nc + j) * 3;
        nor[k] = x / len;
        nor[k + 1] = y / len;
        nor[k + 2] = z / len;
      }
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
  }
}

// ------------------------------------------------------------- solid pieces

const o = new THREE.Object3D();
const col = new THREE.Color();

// Merge coloured shapes into one geometry: [[geometry, colour, { x, y, z, rx, ry, rz, s, sx, sy, sz }]]
export function join(parts) {
  const pos = [];
  const nor = [];
  const rgb = [];
  for (const [geo, color, at = {}] of parts) {
    o.position.set(at.x || 0, at.y || 0, at.z || 0);
    o.rotation.set(at.rx || 0, at.ry || 0, at.rz || 0, at.order || 'XYZ');
    o.scale.set(at.sx ?? at.s ?? 1, at.sy ?? at.s ?? 1, at.sz ?? at.s ?? 1);
    o.updateMatrix();
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(o.matrix);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    col.set(color);
    for (let i = 0; i < g.attributes.position.count; i++) rgb.push(col.r, col.g, col.b);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  return out;
}

export const vinyl = (opts = {}) => new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.28, ...opts });
export const painted = (opts = {}) => vinyl({ vertexColors: true, ...opts });

export function paper(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
