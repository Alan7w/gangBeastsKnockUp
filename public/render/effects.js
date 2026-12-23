// Puffs, stars, rings, splashes, confetti, and the wind from the blower.

import * as THREE from '../vendor/three.module.js';
import { texture } from './kit.js';

const PUFFS = 220;
const CONFETTI = 170;
const STREAKS = 46;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.o = new THREE.Object3D();
    this.c = new THREE.Color();
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);

    this.puffMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.12 }), PUFFS);
    this.puffs = Array.from({ length: PUFFS }, () => ({ life: 0 }));
    this.nextPuff = 0;

    this.paperMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.12), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 }), CONFETTI);
    this.paper = Array.from({ length: CONFETTI }, () => ({ life: 0 }));
    this.nextPaper = 0;

    this.streakMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 1, 0.035), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.62, depthWrite: false }), STREAKS);
    this.streaks = Array.from({ length: STREAKS }, () => ({ a: Math.random() * 7, r: Math.sqrt(Math.random()), y: Math.random(), v: 0.8 + Math.random() * 0.6 }));

    for (const m of [this.puffMesh, this.paperMesh, this.streakMesh]) {
      m.frustumCulled = false;
      for (let i = 0; i < m.count; i++) m.setMatrixAt(i, this.zero);
      scene.add(m);
    }

    const star = texture(256, 256, (g, w) => {
      g.translate(w / 2, w / 2);
      const spike = (n, r1, r2, color) => {
        g.fillStyle = color;
        g.beginPath();
        for (let i = 0; i < n * 2; i++) {
          const a = (i / (n * 2)) * Math.PI * 2;
          const r = i % 2 ? r2 : r1 * (0.82 + 0.18 * Math.sin(i * 2.7));
          g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.fill();
      };
      spike(9, 124, 62, '#23262e');
      spike(9, 110, 56, '#ffc61a');
      spike(9, 70, 34, '#ffffff');
    });
    this.stars = Array.from({ length: 14 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: star, transparent: true, depthTest: false, fog: false }));
      s.visible = false;
      s.renderOrder = 5;
      s.userData.life = 0;
      scene.add(s);
      return s;
    });
    this.nextStar = 0;

    const ringGeo = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
    this.rings = Array.from({ length: 12 }, () => {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      m.userData.life = 0;
      scene.add(m);
      return m;
    });
    this.nextRing = 0;

    // Stars that circle a sore head.
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 ? 0.055 : 0.125;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    this.sore = new THREE.InstancedMesh(
      new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }).translate(0, 0, -0.02),
      new THREE.MeshStandardMaterial({ color: '#ffd23c', emissive: '#ffb000', emissiveIntensity: 0.55, roughness: 0.35 }),
      50,
    );
    this.sore.frustumCulled = false;
    scene.add(this.sore);
    this.setStars([], 0);

    // Big words that pop up and drift away.
    this.wordArt = new Map();
    this.words = Array.from({ length: 6 }, () => {
      const w = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, fog: false }));
      w.visible = false;
      w.renderOrder = 6;
      w.userData.life = 0;
      scene.add(w);
      return w;
    });
    this.nextWord = 0;

    // Where knocked-out players are aiming.
    const aimArt = texture(128, 128, (g, w) => {
      g.strokeStyle = '#fff';
      g.lineWidth = 11;
      g.beginPath();
      g.arc(w / 2, w / 2, 45, 0, 7);
      g.stroke();
      g.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        g.beginPath();
        g.moveTo(w / 2 + Math.cos(a) * 30, w / 2 + Math.sin(a) * 30);
        g.lineTo(w / 2 + Math.cos(a) * 58, w / 2 + Math.sin(a) * 58);
        g.stroke();
      }
    });
    // A soft dark patch under each fighter, so they sit on the floor.
    const smudge = texture(128, 128, (g, w) => {
      const d = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      d.addColorStop(0, 'rgba(255,255,255,.95)');
      d.addColorStop(0.45, 'rgba(255,255,255,.5)');
      d.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = d;
      g.fillRect(0, 0, w, w);
    });
    this.blobs = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: smudge, color: '#2a1c2c', transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      12,
    );
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 1;
    scene.add(this.blobs);
    this.aimGeo = new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2);
    this.aimArt = aimArt;
    this.aims = new Map();
  }

  puff(x, y, z, { n = 6, color = '#ffffff', speed = 2.4, size = 0.16, up = 1.2, life = 0.5, spread = 0.1, gravity = 0 } = {}) {
    for (let i = 0; i < n; i++) {
      const p = this.puffs[this.nextPuff];
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.75);
      Object.assign(p, {
        x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread, z: z + (Math.random() - 0.5) * spread,
        vx: Math.cos(a) * v, vy: up * (0.4 + Math.random()), vz: Math.sin(a) * v,
        life: life * (0.7 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8), gravity,
      });
      p.max = p.life;
      this.puffMesh.setColorAt(this.nextPuff, this.c.set(color));
      this.nextPuff = (this.nextPuff + 1) % PUFFS;
    }
    if (this.puffMesh.instanceColor) this.puffMesh.instanceColor.needsUpdate = true;
  }

  star(x, y, z, size = 1) {
    const s = this.stars[this.nextStar++ % this.stars.length];
    s.position.set(x, y, z);
    s.userData = { life: 0.2, size };
    s.material.rotation = Math.random() * 6;
    s.visible = true;
  }

  word(text, x, y, z) {
    if (!this.wordArt.has(text)) {
      this.wordArt.set(text, texture(512, 256, (g, w, h) => {
        g.translate(w / 2, h / 2 + 8);
        g.rotate(-0.09);
        g.font = '170px Bungee, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.lineWidth = 44;
        g.strokeStyle = '#23262e';
        g.strokeText(text, 0, 0, w - 60);
        g.lineWidth = 20;
        g.strokeStyle = '#ffffff';
        g.strokeText(text, 0, 0, w - 60);
        g.fillStyle = '#dd2f25';
        g.fillText(text, 0, 0, w - 60);
      }));
    }
    const s = this.words[this.nextWord++ % this.words.length];
    s.material.map = this.wordArt.get(text);
    s.material.needsUpdate = true;
    s.position.set(x, y, z);
    s.userData.life = 1.15;
    s.visible = true;
  }

  // list: [{ x, y, z, out }], out for a full knockout, which gets more of them
  setStars(list, time) {
    let k = 0;
    for (const h of list) {
      const n = h.out ? 5 : 3;
      for (let i = 0; i < n && k < this.sore.count; i++, k++) {
        const a = time * (h.out ? 3.2 : 5.5) + (i / n) * Math.PI * 2;
        this.o.position.set(h.x + Math.cos(a) * 0.46, h.y + Math.sin(a * 2 + i) * 0.05, h.z + Math.sin(a) * 0.46);
        this.o.rotation.set(0, time * 4 + i, 0);
        this.o.scale.setScalar(h.out ? 1.15 : 0.9);
        this.o.updateMatrix();
        this.sore.setMatrixAt(k, this.o.matrix);
      }
    }
    for (; k < this.sore.count; k++) this.sore.setMatrixAt(k, this.zero);
    this.sore.instanceMatrix.needsUpdate = true;
  }

  ring(x, y, z, size = 1.4, color = '#ffffff') {
    const m = this.rings[this.nextRing++ % this.rings.length];
    m.position.set(x, y + 0.03, z);
    m.material.color.set(color);
    m.userData = { life: 0.42, size };
    m.visible = true;
  }

  confetti(x, y, z, colors) {
    for (let i = 0; i < 110; i++) {
      const p = this.paper[this.nextPaper];
      const a = Math.random() * Math.PI * 2;
      const v = 1.5 + Math.random() * 5;
      Object.assign(p, {
        x, y, z, vx: Math.cos(a) * v, vy: 5 + Math.random() * 7, vz: Math.sin(a) * v,
        life: 2.6 + Math.random() * 1.6, spin: Math.random() * 9, tilt: Math.random() * 6,
      });
      this.paperMesh.setColorAt(this.nextPaper, this.c.set(colors[i % colors.length]));
      this.nextPaper = (this.nextPaper + 1) % CONFETTI;
    }
    this.paperMesh.instanceColor.needsUpdate = true;
  }

  // list: [{ x, y, z, lift }], lift being how far above the floor the body is
  setBlobs(list) {
    for (let i = 0; i < this.blobs.count; i++) {
      const b = list[i];
      if (!b) {
        this.blobs.setMatrixAt(i, this.zero);
        continue;
      }
      const k = Math.max(0, 1 - b.lift / 3.2);
      this.o.position.set(b.x, b.y + 0.018, b.z);
      this.o.rotation.set(0, 0, 0);
      this.o.scale.setScalar(1.75 * (0.35 + 0.65 * k) * (k > 0 ? 1 : 0));
      this.o.updateMatrix();
      this.blobs.setMatrixAt(i, this.o.matrix);
    }
    this.blobs.instanceMatrix.needsUpdate = true;
  }

  // list: [{ id, x, y, z, color, ready }]
  setAims(list) {
    const seen = new Set();
    for (const a of list) {
      seen.add(a.id);
      let m = this.aims.get(a.id);
      if (!m) {
        m = new THREE.Mesh(this.aimGeo, new THREE.MeshBasicMaterial({ map: this.aimArt, transparent: true, depthWrite: false, depthTest: false }));
        m.renderOrder = 4;
        this.aims.set(a.id, m);
        this.scene.add(m);
      }
      m.position.set(a.x, a.y + 0.05, a.z);
      m.material.color.set(a.color);
      m.material.opacity = (a.ready ? 0.95 : 0.35) * (a.me ? 1 : 0.6);
      m.scale.setScalar(a.me ? 1.15 : 0.75);
      m.rotation.y += 0.01;
    }
    for (const [id, m] of this.aims) {
      if (seen.has(id)) continue;
      this.scene.remove(m);
      m.material.dispose();
      this.aims.delete(id);
    }
  }

  update(dt, fans) {
    const { o } = this;
    this.puffs.forEach((p, i) => {
      if (p.life <= 0) return;
      p.life -= dt;
      if (p.life <= 0) {
        this.puffMesh.setMatrixAt(i, this.zero);
        return;
      }
      const drag = Math.exp(-dt * (p.gravity ? 0.6 : 3.4));
      p.vx *= drag;
      p.vz *= drag;
      p.vy = p.vy * drag - p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const k = p.life / p.max;
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(p.size * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.62));
      o.updateMatrix();
      this.puffMesh.setMatrixAt(i, o.matrix);
    });
    this.puffMesh.instanceMatrix.needsUpdate = true;

    this.paper.forEach((p, i) => {
      if (p.life <= 0) return;
      p.life -= dt;
      if (p.life <= 0) {
        this.paperMesh.setMatrixAt(i, this.zero);
        return;
      }
      const drag = Math.exp(-dt * 1.7);
      p.vx *= drag;
      p.vz *= drag;
      p.vy = Math.max(-1.7, p.vy * drag - 7 * dt);
      p.x += (p.vx + Math.sin(p.life * 5 + p.spin)) * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(p.life * p.spin, p.tilt, p.life * 3);
      o.scale.setScalar(Math.min(1, p.life * 2));
      o.updateMatrix();
      this.paperMesh.setMatrixAt(i, o.matrix);
    });
    this.paperMesh.instanceMatrix.needsUpdate = true;

    for (const s of this.stars) {
      if (!s.visible) continue;
      s.userData.life -= dt;
      const k = s.userData.life / 0.2;
      if (k <= 0) s.visible = false;
      else {
        s.scale.setScalar(s.userData.size * (1.25 - k * 0.55));
        s.material.opacity = Math.min(1, k * 2.4);
      }
    }
    for (const s of this.words) {
      if (!s.visible) continue;
      s.userData.life -= dt;
      const k = s.userData.life / 1.15;
      if (k <= 0) s.visible = false;
      else {
        const grow = Math.min(1, (1 - k) * 9);
        const size = 2.3 * (grow < 1 ? 0.4 + grow * 0.85 : 1.25 - Math.min(0.25, (1 - k) * 1.4));
        s.scale.set(size, size / 2, 1);
        s.position.y += dt * 0.65;
        s.material.opacity = Math.min(1, k * 3.5);
      }
    }
    for (const m of this.rings) {
      if (!m.visible) continue;
      m.userData.life -= dt;
      const k = m.userData.life / 0.42;
      if (k <= 0) m.visible = false;
      else {
        m.scale.setScalar(m.userData.size * (1.15 - k * 0.85));
        m.material.opacity = k * 0.8;
      }
    }

    const f = fans.find((n) => n.state === 2);
    this.wind = (this.wind || 0) + ((f ? 1 : 0) - (this.wind || 0)) * Math.min(1, dt * 6);
    const at = f || this.lastFan;
    if (f) this.lastFan = f;
    this.streakMesh.visible = this.wind > 0.02 && !!at;
    if (this.streakMesh.visible) {
      this.streaks.forEach((s, i) => {
        s.y += dt * s.v * 2.1;
        if (s.y > 1) {
          s.y -= 1;
          s.a = Math.random() * 7;
          s.r = Math.sqrt(Math.random());
        }
        o.position.set(at.x + Math.cos(s.a) * s.r * at.r * 0.92, 0.2 + s.y * at.h, at.z + Math.sin(s.a) * s.r * at.r * 0.92);
        o.rotation.set(0, 0, 0);
        const k = Math.sin(s.y * Math.PI) * this.wind;
        o.scale.set(k * 1.2, 0.5 + k * 0.9, k * 1.2);
        o.updateMatrix();
        this.streakMesh.setMatrixAt(i, o.matrix);
      });
      this.streakMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
