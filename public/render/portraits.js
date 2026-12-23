// Little pictures of the mascots for menus, taken with a throwaway camera.

import * as THREE from '../vendor/three.module.js';
import { LOOKS, RIDE, SPINE, NECK } from '../shared/constants.js';
import { Mascot } from './mascots.js';
import { studio } from './light.js';

// Calls done(id, dataUrl) for each, a few at a time so the menu never stutters.
export async function takePortraits(done) {
  const size = 144;
  const canvas = document.createElement('canvas');
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size, false);
  r.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const at = [5, 7, 7];
  scene.environment = studio(r, { top: '#dff1f7', side: '#b9c8cc', floor: '#d9b98c', sun: '#fff0d8', at });
  scene.environmentIntensity = 0.85;
  const sun = new THREE.DirectionalLight('#fff0da', 2.4);
  sun.position.set(...at);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 30);
  cam.position.set(0.7, 1.5, 5.3);
  cam.lookAt(0.03, 1.12, 0);
  const pose = {
    pos: new Float32Array([0, RIDE, 0, 0, RIDE + SPINE, 0.01, 0, RIDE + SPINE + NECK, 0.02, 0.62, 0.86, 0.2, -0.6, 1.5, 0.12]),
    yaw: 0.12, air: 100, limp: false, ko: false, stun: false, held: false, grounded: true, act: 0, hand: 0, actT: 0, hoist: 0, dancing: false,
  };
  for (let id = 0; id < LOOKS.length; id++) {
    await new Promise((go) => setTimeout(go, 30));
    const m = new Mascot(id);
    m.time = 1;
    m.blink = 99;
    for (let i = 0; i < 24; i++) m.update(1 / 30, pose, 0);
    scene.add(m.group);
    r.render(scene, cam);
    done(id, canvas.toDataURL('image/png'));
    scene.remove(m.group);
    m.dispose();
  }
  scene.environment.dispose();
  r.dispose();
  r.forceContextLoss();
}
