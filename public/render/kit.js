// Small helpers for building scenery out of code instead of model files.

import * as THREE from '../vendor/three.module.js';

export function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}

export function texture(w, h, draw, { repeat, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas(w, h, draw));
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// A slab with soft edges, sitting in the box w x h x d around the origin.
// Material 0 is the top and bottom, 1 is the sides. Top UVs are metres from the
// middle, so a texture can run across several slabs.
export function slab(w, h, d, { round = 0.12, bevel = 0.05, wobble = null, coarse = false } = {}) {
  const x = w / 2 - bevel;
  const y = d / 2 - bevel;
  const r = Math.min(round, x, y);
  const s = new THREE.Shape();
  if (wobble) {
    const pts = [];
    const n = 7;
    const side = (ax, ay, bx, by, nx, ny) => {
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const k = i === 0 ? 0.18 : wobble() * 0.13;
        pts.push(new THREE.Vector2(ax + (bx - ax) * t - nx * k, ay + (by - ay) * t - ny * k));
      }
    };
    side(-x, -y, x, -y, 0, -1);
    side(x, -y, x, y, 1, 0);
    side(x, y, -x, y, 0, 1);
    side(-x, y, -x, -y, -1, 0);
    s.setFromPoints(pts);
  } else {
    s.moveTo(-x + r, -y);
    s.lineTo(x - r, -y);
    s.quadraticCurveTo(x, -y, x, -y + r);
    s.lineTo(x, y - r);
    s.quadraticCurveTo(x, y, x - r, y);
    s.lineTo(-x + r, y);
    s.quadraticCurveTo(-x, y, -x, y - r);
    s.lineTo(-x, -y + r);
    s.quadraticCurveTo(-x, -y, -x + r, -y);
  }
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.01, h - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: coarse ? 1 : 2, curveSegments: coarse ? 2 : 5, steps: 1,
  });
  g.translate(0, 0, -h / 2 + bevel);
  g.rotateX(-Math.PI / 2);
  return g;
}

// Many copies of one mesh. items: [{ x, y, z, rx, ry, rz, sx, sy, sz, color }]
export function many(geometry, material, items, { shadow = false } = {}) {
  const m = new THREE.InstancedMesh(geometry, material, items.length);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  items.forEach((it, i) => {
    o.position.set(it.x || 0, it.y || 0, it.z || 0);
    o.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ');
    o.scale.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    if (it.color !== undefined) m.setColorAt(i, c.set(it.color));
  });
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  m.computeBoundingSphere();
  return m;
}

// A straight pole between two points, as an item for many() with a unit cylinder.
export function strut(a, b, r) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
  return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, rx: e.x, ry: e.y, rz: e.z, sx: r, sy: len, sz: r };
}

export function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...opts });
}

export function mesh(geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  return m;
}

export function freeAll(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    const list = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of list) {
      for (const k of ['map', 'normalMap', 'emissiveMap', 'alphaMap', 'bumpMap']) m[k]?.dispose();
      m.dispose();
    }
    if (o.isInstancedMesh) o.dispose();
  });
}
