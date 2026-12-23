// Computer players. A bot only presses the same buttons a person can, and it
// thinks a few times a second, so it is beatable and a bit daft.

import { BTN, HIPS, CHEST, GRAB } from './constants.js';
import { HOLD, GROUP } from './sim.js';

const DIRS = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2;
  return { x: Math.sin(a), z: Math.cos(a) };
});

export function makeBrain(rng) {
  return {
    next: 0,
    rng,
    skill: 0.35 + rng() * 0.5, // 0 sleepy, 1 sharp
    nerve: rng(), // how close to an edge it dares to fight
    target: 0,
    aimOff: 0,
    held: 0,
    x: 0,
    z: 0,
    hangT: 0,
    grabFor: 0,
    wind: 0, // seconds left to keep a haymaker wound up
    exit: null,
  };
}

export function think(world, p, brain, dt) {
  const inp = p.input;
  const { rng } = brain;
  const hips = p.parts[HIPS];
  const press = (bit) => {
    inp.pressed |= bit;
  };
  brain.next -= dt;
  brain.grabFor = Math.max(0, brain.grabFor - dt);
  brain.wind = Math.max(0, brain.wind - dt);

  if (world.frozen) {
    inp.x = inp.z = 0;
    inp.held = rng() < 0.7 ? inp.held : p.id % 2 ? BTN.DANCE : 0;
    return;
  }

  // Deflated or held: mash.
  if (p.limp > 0 || p.heldBy || p.grabbedBy) {
    inp.held = 0;
    if (rng() < dt * (2 + brain.skill * 4)) press(rng() < 0.5 ? BTN.JUMP : BTN.PUNCH);
    if (p.limp > 0 || p.heldBy) {
      inp.x = inp.z = 0;
      return;
    }
  }

  // Hanging from an edge: gather yourself, then climb.
  if (p.hold[0]?.type === HOLD.LEDGE) {
    brain.hangT += dt;
    inp.held = BTN.GRAB;
    inp.x = inp.z = 0;
    if (brain.hangT > 0.9 - brain.skill * 0.6) {
      press(BTN.JUMP);
      brain.hangT = 0;
    }
    return;
  }
  brain.hangT = 0;

  // Over nothing: head for the nearest floor and reach for the edge.
  const under = world.ground(hips.x, hips.z, hips.y - 0.4, 0.05, 0.6);
  if (!p.grounded && under < 0) {
    const home = nearestSafe(world, hips.x, hips.z);
    if (home) steer(inp, home.x - hips.x, home.z - hips.z);
    inp.held = BTN.GRAB;
    return;
  }

  if (brain.wind > 0) {
    // Wound up: walk at them and let go when the time is up.
    const q = world.player(brain.target);
    if (q?.alive && !q.ko) {
      const o = q.parts[HIPS];
      steer(inp, o.x - hips.x, o.z - hips.z);
      inp.held = BTN.PUNCH;
      guardEdge(world, p, brain, inp);
      return;
    }
    brain.wind = 0;
  }

  if (brain.next > 0) {
    inp.x = brain.x;
    inp.z = brain.z;
    inp.held = brain.held;
    guardEdge(world, p, brain, inp);
    return;
  }
  brain.next = 0.09 + rng() * (0.2 - brain.skill * 0.12);
  brain.held = 0;
  decide(world, p, brain, press);
  inp.x = brain.x;
  inp.z = brain.z;
  inp.held = brain.held;
  guardEdge(world, p, brain, inp);
}

function steer(o, x, z, k = 1) {
  const d = Math.hypot(x, z) || 1;
  o.x = (x / d) * k;
  o.z = (z / d) * k;
}

function nearestSafe(world, x, z) {
  let best = null;
  let bestD = Infinity;
  for (const g of world.groups) {
    if (g.state !== GROUP.OK) continue;
    const px = Math.max(g.x - g.w / 2 + 0.7, Math.min(g.x + g.w / 2 - 0.7, x));
    const pz = Math.max(g.z - g.d / 2 + 0.7, Math.min(g.z + g.d / 2 - 0.7, z));
    const d = Math.hypot(px - x, pz - z);
    if (d < bestD) {
      bestD = d;
      best = { x: px, z: pz };
    }
  }
  return best;
}

function decide(world, p, brain, press) {
  const { rng } = brain;
  const hips = p.parts[HIPS];
  const foot = hips.y - 0.6;

  // Holding something: carry it to the nearest drop and let go.
  const h = p.hold[0] || p.hold[1];
  if (h && h.type === HOLD.BODY) {
    const q = world.player(h.id);
    if (!brain.exit) brain.exit = nearestDrop(world, hips.x, hips.z, foot);
    const e = brain.exit;
    steer(brain, e.x, e.z);
    brain.held = BTN.GRAB;
    if (q && !q.limp && rng() < 0.35 * brain.skill) press(BTN.PUNCH);
    const lined = Math.sin(p.yaw) * e.x + Math.cos(p.yaw) * e.z > 0.8;
    const near = !world.safe(hips.x + e.x * 2.6, hips.z + e.z * 2.6, foot);
    if (p.hoist > 0.95 && lined && near) {
      brain.held = 0;
      brain.exit = null;
      brain.grabFor = 0;
    }
    return;
  }
  brain.exit = null;
  if (h && h.type === HOLD.PROP) {
    const to = pickTarget(world, p, brain);
    if (to) steer(brain, to.parts[HIPS].x - hips.x, to.parts[HIPS].z - hips.z);
    brain.held = p.holdT > 0.7 + rng() * 0.5 ? 0 : BTN.GRAB;
    return;
  }

  // Get off floor that is shaking, and off a blower that is winding up.
  const gi = world.groupAt(hips.x, hips.z);
  if (gi < 0 || world.groups[gi].state !== GROUP.OK) {
    const home = nearestSafe(world, hips.x, hips.z);
    if (home && Math.hypot(home.x - hips.x, home.z - hips.z) > 0.2) {
      steer(brain, home.x - hips.x, home.z - hips.z);
      if (rng() < 0.12) press(BTN.JUMP);
      return;
    }
  }
  for (const f of world.fans) {
    const d = Math.hypot(hips.x - f.x, hips.z - f.z);
    if (f.state && d < f.r + 0.6 && rng() < brain.skill) {
      steer(brain, hips.x - f.x || 0.1, hips.z - f.z);
      return;
    }
  }

  const q = pickTarget(world, p, brain);
  if (!q) {
    steer(brain, -hips.x + Math.sin(world.time + p.id) * 3, -hips.z + Math.cos(world.time * 0.7 + p.id) * 3, 0.5);
    return;
  }
  const o = q.parts[q.limp ? CHEST : HIPS];
  const dx = o.x - hips.x;
  const dz = o.z - hips.z;
  const d = Math.hypot(dx, dz);

  if (rng() < 0.04) brain.aimOff = (rng() - 0.5) * 1.3;
  const c = Math.cos(brain.aimOff);
  const s = Math.sin(brain.aimOff);
  const far = d > 1.8;
  steer(brain, far ? dx * c - dz * s : dx, far ? dx * s + dz * c : dz, d < 0.95 && !q.limp ? 0.25 : 1);

  if (q.limp > 0.5 && q.ko) {
    if (d < 1.45) brain.held = BTN.GRAB;
    return;
  }
  if (brain.grabFor > 0) {
    brain.held = BTN.GRAB;
    return;
  }
  // Someone seeing stars, or just a good moment: go for the big one.
  if (p.grounded && d < 2.4 && p.dizzy <= 0 && rng() < (q.dizzy > 0 || q.stun > 0 ? 0.3 : 0.035) * (0.5 + brain.skill)) {
    brain.wind = 0.62 + rng() * 0.4;
    return;
  }
  if (d < 1.5) {
    if (rng() < 0.07 * brain.skill || (q.air < 35 && rng() < 0.14)) {
      brain.grabFor = 0.9;
      brain.held = BTN.GRAB;
    } else if (p.grounded && rng() < 0.3 + brain.skill * 0.45) press(BTN.PUNCH);
  } else if (d < 3.4 && d > 2.1 && p.grounded && rng() < 0.03 && world.safe(o.x + (dx / d) * 2.4, o.z + (dz / d) * 2.4, foot)) {
    press(BTN.JUMP);
    brain.kick = true;
  } else if (!p.grounded && brain.kick && p.airTime > 0.1) {
    press(BTN.PUNCH);
    brain.kick = false;
  } else if (o.y - hips.y > 0.7 && d < 3 && rng() < 0.2) press(BTN.JUMP);
  else if (rng() < 0.012) press(BTN.JUMP);

  // Pick up something throwable now and then.
  if (d > 3.5 && rng() < 0.25) {
    for (const pr of world.props) {
      if (Math.hypot(pr.x - hips.x, pr.z - hips.z) < GRAB.reach && Math.abs(pr.y - hips.y) < 0.9) {
        steer(brain, pr.x - hips.x, pr.z - hips.z);
        brain.grabFor = 0.8;
        brain.held = BTN.GRAB;
        break;
      }
    }
  }
}

function pickTarget(world, p, brain) {
  const hips = p.parts[HIPS];
  let best = null;
  let bestScore = Infinity;
  for (const q of world.players) {
    if (q === p || !q.alive || (q.heldBy && q.heldBy !== p.id)) continue;
    const o = q.parts[HIPS];
    let score = Math.hypot(o.x - hips.x, o.z - hips.z) + q.air * 0.02;
    if (q.ko) score -= 2.5;
    if (q.id === p.lastBy && world.time - p.lastAt < 4) score -= 1.5;
    if (q.id === brain.target) score -= 1;
    if (world.ground(o.x, o.z, o.y, 0.1, 0.6) < 0) score += 12;
    if (score < bestScore) {
      bestScore = score;
      best = q;
    }
  }
  brain.target = best ? best.id : 0;
  return best;
}

// Direction in which the floor runs out soonest.
function nearestDrop(world, x, z, y) {
  let best = DIRS[0];
  let bestD = Infinity;
  for (const d of DIRS) {
    for (let r = 0.8; r < 16; r += 0.6) {
      if (!world.safe(x + d.x * r, z + d.z * r, y)) {
        if (r < bestD) {
          bestD = r;
          best = d;
        }
        break;
      }
    }
  }
  return best;
}

// Do not walk off the edge, unless the gap is small enough to jump.
function guardEdge(world, p, brain, inp) {
  if (!p.grounded || p.limp) return;
  const len = Math.hypot(inp.x, inp.z);
  if (len < 0.1) return;
  const hips = p.parts[HIPS];
  const y = hips.y - 0.6;
  const dx = inp.x / len;
  const dz = inp.z / len;
  const speed = Math.hypot(hips.vx, hips.vz);
  const look = 0.55 + speed * (0.16 + (1 - brain.nerve) * 0.1);
  if (world.safe(hips.x + dx * look, hips.z + dz * look, y)) return;
  for (const gap of [1.5, 2.1]) {
    if (world.safe(hips.x + dx * (look + gap), hips.z + dz * (look + gap), y)) {
      inp.pressed |= BTN.JUMP;
      return;
    }
  }
  const home = nearestSafe(world, hips.x * 0.7, hips.z * 0.7);
  if (!home) return;
  // Slide along the edge while easing back in.
  const bx = home.x - hips.x;
  const bz = home.z - hips.z;
  const b = Math.hypot(bx, bz) || 1;
  const side = dx * bz - dz * bx > 0 ? 1 : -1;
  steer(inp, bx / b + dz * side * -0.5, bz / b + dx * side * 0.5, 0.9);
}
