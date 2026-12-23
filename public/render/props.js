// Things you can pick up and throw.

import * as THREE from '../vendor/three.module.js';
import { PROP_KINDS } from '../shared/constants.js';
import { mat, mesh, texture } from './kit.js';

const shared = {};

function build(kind) {
  const r = PROP_KINDS[kind].r;
  const g = new THREE.Group();
  if (!shared[kind]) shared[kind] = makers[kind](r);
  for (const [geo, m, at] of shared[kind]) g.add(mesh(geo, m, ...(at || [0, 0, 0])));
  return g;
}

const makers = {
  tire: (r) => [
    [new THREE.TorusGeometry(r * 0.72, r * 0.36, 12, 28).scale(1, 1, 1.25), mat('#2a2d34', { roughness: 0.85 })],
    [new THREE.CylinderGeometry(r * 0.5, r * 0.5, r * 0.5, 20).rotateX(Math.PI / 2), mat('#d5dbe0', { roughness: 0.3, metalness: 0.5 })],
    [new THREE.CylinderGeometry(r * 0.16, r * 0.16, r * 0.56, 12).rotateX(Math.PI / 2), mat('#e4281f', { roughness: 0.4 })],
  ],
  ball: (r) => {
    const skin = texture(256, 64, (g, w, h) => {
      ['#e4281f', '#ffffff', '#ffc61a', '#ffffff', '#2463e6', '#ffffff'].forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect((i * w) / 6, 0, w / 6 + 1, h);
      });
    });
    return [[new THREE.SphereGeometry(r, 26, 18), mat('#ffffff', { map: skin, roughness: 0.3 })]];
  },
  cone: (r) => [
    [new THREE.CylinderGeometry(r * 0.16, r * 0.78, r * 2.1, 20), mat('#ff6a1f', { roughness: 0.55 }), [0, r * 0.12, 0]],
    [new THREE.CylinderGeometry(r * 0.4, r * 0.56, r * 0.5, 20), mat('#ffffff', { roughness: 0.55 }), [0, r * 0.22, 0]],
    [new THREE.BoxGeometry(r * 1.8, r * 0.18, r * 1.8), mat('#ff6a1f', { roughness: 0.55 }), [0, -r * 0.9, 0]],
  ],
  maki: (r) => [
    [new THREE.CylinderGeometry(r, r, r * 1.45, 26, 1, true), mat('#1f3a2c', { roughness: 0.6 })],
    [new THREE.CylinderGeometry(r * 0.96, r * 0.96, r * 1.5, 26), mat('#fbf8ee', { roughness: 0.9 })],
    [new THREE.CylinderGeometry(r * 0.46, r * 0.46, r * 1.56, 18), mat('#ff7f50', { roughness: 0.5 })],
    [new THREE.BoxGeometry(r * 0.34, r * 1.6, r * 0.34), mat('#7ed321', { roughness: 0.5 }), [r * 0.2, 0, r * 0.1]],
  ],
  snow: (r) => {
    const geo = new THREE.IcosahedronGeometry(r, 3);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + Math.sin(p.getX(i) * 19) * Math.cos(p.getY(i) * 23 + p.getZ(i) * 17) * 0.05;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    return [[geo, mat('#ffffff', { roughness: 0.95, emissive: '#bfe4f5', emissiveIntensity: 0.12 })]];
  },
};

export class Props {
  constructor(scene) {
    this.scene = scene;
    this.live = new Map();
    this.axis = new THREE.Vector3();
    this.q = new THREE.Quaternion();
  }

  update(list) {
    const seen = new Set();
    for (const p of list) {
      const key = `${p.id}:${p.kind}`;
      seen.add(key);
      let o = this.live.get(key);
      if (!o) {
        o = build(p.kind);
        o.position.set(p.x, p.y, p.z);
        if (p.kind === 'tire') o.rotation.set(Math.PI / 2, 0, 0.4);
        this.live.set(key, o);
        this.scene.add(o);
      }
      // Roll by however far it moved.
      const dx = p.x - o.position.x;
      const dz = p.z - o.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4 && d < 2) {
        const r = PROP_KINDS[p.kind].r;
        this.q.setFromAxisAngle(this.axis.set(dz / d, 0, -dx / d), d / r);
        o.quaternion.premultiply(this.q);
      }
      o.position.set(p.x, p.y, p.z);
    }
    for (const [key, o] of this.live) {
      if (seen.has(key)) continue;
      this.scene.remove(o);
      this.live.delete(key);
    }
  }

  clear() {
    this.update([]);
  }
}
