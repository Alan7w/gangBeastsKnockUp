// Keyboard, mouse, gamepad and touch, all turned into a direction and buttons.

import { BTN } from './shared/constants.js';

const MOVE = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const KEYS = { Space: BTN.JUMP, KeyJ: BTN.PUNCH, KeyK: BTN.GRAB, ShiftLeft: BTN.GRAB, ShiftRight: BTN.GRAB, KeyE: BTN.DANCE, KeyL: BTN.DANCE };
const PAD = [[0, BTN.JUMP], [2, BTN.PUNCH], [1, BTN.GRAB], [5, BTN.GRAB], [7, BTN.GRAB], [3, BTN.DANCE]];

export class Input {
  constructor(surface, touchRoot) {
    this.down = new Set();
    this.mouse = 0;
    this.touch = 0;
    this.stick = { x: 0, z: 0 };
    this.pressed = 0;
    this.lastPad = 0;
    this.active = false;
    this.onFirstTouch = null;

    const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');
    addEventListener('keydown', (e) => {
      if (!this.active || typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const b = KEYS[e.code];
      if (!b && !MOVE[e.code]) return;
      // Space on a focused button should still press that button.
      if (e.code === 'Space' && e.target?.tagName === 'BUTTON') e.target.blur();
      e.preventDefault();
      if (!e.repeat && b) this.pressed |= b;
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    const clear = () => {
      this.down.clear();
      this.mouse = 0;
    };
    addEventListener('blur', clear);
    document.addEventListener('visibilitychange', clear);

    surface.addEventListener('pointerdown', (e) => {
      if (!this.active || e.pointerType === 'touch') return;
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      const b = e.button === 0 ? BTN.PUNCH : e.button === 2 ? BTN.GRAB : 0;
      this.mouse |= b;
      this.pressed |= b;
    });
    addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'touch') this.mouse &= ~(e.button === 0 ? BTN.PUNCH : e.button === 2 ? BTN.GRAB : 0);
    });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());

    this.bindTouch(touchRoot);
  }

  bindTouch(root) {
    const pad = root.querySelector('.stick');
    const nub = root.querySelector('.nub');
    let id = null;
    let cx = 0;
    let cy = 0;
    const R = 52;
    const move = (e) => {
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        dx *= R / d;
        dy *= R / d;
      }
      nub.style.transform = `translate(${dx}px, ${dy}px)`;
      const k = Math.min(1, d / R);
      const go = k < 0.18 ? 0 : 1;
      this.stick.x = d ? (dx / Math.max(d, R)) * go * (d > R ? 1 : 1) : 0;
      this.stick.z = d ? (dy / Math.max(d, R)) * go : 0;
    };
    pad.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      pad.setPointerCapture(id);
      const r = pad.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      move(e);
    });
    pad.addEventListener('pointermove', (e) => e.pointerId === id && move(e));
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      this.stick.x = this.stick.z = 0;
      nub.style.transform = '';
    };
    pad.addEventListener('pointerup', up);
    pad.addEventListener('pointercancel', up);

    for (const el of root.querySelectorAll('[data-btn]')) {
      const b = BTN[el.dataset.btn];
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        el.classList.add('down');
        this.touch |= b;
        this.pressed |= b;
      });
      const off = () => {
        el.classList.remove('down');
        this.touch &= ~b;
      };
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  }

  sample() {
    let x = 0;
    let z = 0;
    let held = this.mouse | this.touch;
    for (const c of this.down) {
      const m = MOVE[c];
      if (m) {
        x += m[0];
        z += m[1];
      }
      held |= KEYS[c] || 0;
    }
    x += this.stick.x;
    z += this.stick.z;
    let pad = 0;
    for (const g of navigator.getGamepads?.() || []) {
      if (!g || !g.connected) continue;
      const [gx = 0, gy = 0] = g.axes;
      if (Math.hypot(gx, gy) > 0.22) {
        x += gx;
        z += gy;
      }
      if (g.buttons[12]?.pressed) z -= 1;
      if (g.buttons[13]?.pressed) z += 1;
      if (g.buttons[14]?.pressed) x -= 1;
      if (g.buttons[15]?.pressed) x += 1;
      for (const [i, b] of PAD) if (g.buttons[i]?.pressed) pad |= b;
    }
    this.pressed |= pad & ~this.lastPad;
    this.lastPad = pad;
    held |= pad;
    const d = Math.hypot(x, z);
    if (d > 1) {
      x /= d;
      z /= d;
    }
    const pressed = this.pressed;
    this.pressed = 0;
    if (!this.active) return { x: 0, z: 0, held: 0, pressed: 0 };
    return { x, z, held, pressed };
  }
}
