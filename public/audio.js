// Every sound is made on the spot from tones and noise. No audio files.

// Quick rise, a decay you can actually hear, then a short fade to nothing.
function swell(gain, t, attack, vol, len) {
  gain.setValueAtTime(0, t);
  gain.linearRampToValueAtTime(vol, t + attack);
  gain.exponentialRampToValueAtTime(vol * 0.09, t + Math.max(attack + 0.01, len * 0.86));
  gain.linearRampToValueAtTime(0, t + len);
}

export class Sound {
  constructor() {
    this.ctx = null;
    this.on = true;
    try {
      this.on = localStorage.getItem('hotair:sound') !== 'off';
    } catch {
      /* private window */
    }
    this.last = {};
    this.mood = 0; // 0 silent, 1 lobby, 2 match
    const wake = () => this.start();
    for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, wake, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend();
      else this.ctx.resume();
    });
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.setup(new AC());
    this.clock = setInterval(() => this.band(), 60);
  }

  setup(ctx) {
    this.ctx = ctx;
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -9;
    squash.knee.value = 8;
    squash.ratio.value = 10;
    squash.attack.value = 0.002;
    squash.release.value = 0.12;
    this.out = ctx.createGain();
    this.out.gain.value = this.on ? 0.8 : 0;
    this.out.connect(squash).connect(ctx.destination);
    this.fx = ctx.createGain();
    this.fx.gain.value = 1.15;
    this.fx.connect(this.out);
    this.music = ctx.createGain();
    this.music.gain.value = 0;
    this.music.connect(this.out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.next = ctx.currentTime + 0.1;
    this.step = 0;
  }

  toggle() {
    this.on = !this.on;
    try {
      localStorage.setItem('hotair:sound', this.on ? 'on' : 'off');
    } catch {
      /* private window */
    }
    this.start();
    if (this.ctx) this.out.gain.setTargetAtTime(this.on ? 0.8 : 0, this.ctx.currentTime, 0.02);
    return this.on;
  }

  tone(type, f0, f1, len, vol, { at = 0, wobble = 0, wobbleRate = 20, to = this.fx, attack = 0.004 } = {}) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    if (wobble) {
      const l = c.createOscillator();
      const lg = c.createGain();
      l.frequency.value = wobbleRate;
      lg.gain.value = wobble;
      l.connect(lg).connect(o.frequency);
      l.start(t);
      l.stop(t + len);
    }
    swell(g.gain, t, attack, vol, len);
    o.connect(g).connect(to);
    o.start(t);
    o.stop(t + len + 0.02);
  }

  hiss(kind, f0, f1, len, vol, { at = 0, q = 0.8, to = this.fx, attack = 0.005 } = {}) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = kind;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len);
    const g = c.createGain();
    swell(g.gain, t, attack, vol, len);
    s.connect(f).connect(g).connect(to);
    s.start(t, Math.random() * 0.8);
    s.stop(t + len + 0.02);
  }

  // near: 0..1, how much it concerns the local player.
  play(name, near = 0.6) {
    if (!this.ctx || !this.on || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - (this.last[name] || 0) < 0.035) return;
    this.last[name] = now;
    SOUNDS[name]?.(this, 0.35 + near * 0.65);
  }

  // A little shuffle for the lobby, quieter while fighting.
  band() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const want = this.mood === 1 ? 0.2 : this.mood === 2 ? 0.11 : 0;
    this.music.gain.setTargetAtTime(want, c.currentTime, 0.4);
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    const beat = this.mood === 2 ? 60 / 132 : 60 / 112;
    while (this.next < c.currentTime + 0.16) {
      if (want) this.sixteenth(this.step, this.next - c.currentTime);
      this.next += (beat / 4) * (this.step % 2 ? 0.86 : 1.14);
      this.step = (this.step + 1) % 128;
    }
  }

  sixteenth(n, at) {
    const bar = Math.floor(n / 16);
    const s = n % 16;
    const root = [0, 0, 5, 0, 3, 3, 5, 7][bar];
    const hz = (k) => 55 * 2 ** ((k + root) / 12);
    const to = this.music;
    const bass = { 0: 0, 3: 12, 6: 7, 8: 0, 10: 10, 11: 12, 14: bar % 2 ? 3 : 7 }[s];
    if (bass !== undefined) this.tone('triangle', hz(bass) * 1.02, hz(bass), 0.2, 0.42, { at, to });
    if (s === 0 || s === 8 || (s === 10 && bar % 4 === 3)) this.tone('sine', 120, 42, 0.16, 0.6, { at, to });
    if (s === 4 || s === 12) this.hiss('bandpass', 1900, 1300, 0.11, 0.3, { at, to });
    if (s % 2 === 0) this.hiss('highpass', 7500, 7500, 0.035, s % 4 === 2 ? 0.13 : 0.07, { at, to });
    if (s === 2 || s === 7 || s === 13) {
      for (const k of [24, 27, 31]) this.tone('square', hz(k), hz(k), 0.07, 0.035, { at, to });
    }
    const tune = [[0, 36], [3, 39], [4, 41], [7, 36], [10, 34], [12, 31]][Math.floor(n / 3) % 6];
    if (bar % 4 >= 2 && s === tune[0]) this.tone('sine', hz(tune[1]), hz(tune[1]) * 0.985, 0.16, 0.1, { at, to, wobble: 6, wobbleRate: 7 });
  }
}

const SOUNDS = {
  swing: (s, v) => s.hiss('bandpass', 480, 1500, 0.13, 1.1 * v, { q: 1.2 }),
  punch: (s, v) => {
    s.tone('sine', 190, 52, 0.17, 0.75 * v);
    s.hiss('lowpass', 1500, 300, 0.07, 0.55 * v);
    s.tone('triangle', 720, 410, 0.09, 0.13 * v, { at: 0.012 });
  },
  kick: (s, v) => {
    s.tone('sine', 150, 40, 0.26, 0.9 * v);
    s.hiss('lowpass', 1100, 180, 0.13, 0.6 * v);
    s.tone('triangle', 540, 250, 0.16, 0.16 * v, { at: 0.02, wobble: 40, wobbleRate: 34 });
  },
  butt: (s, v) => {
    s.tone('triangle', 520, 230, 0.16, 0.6 * v);
    s.tone('sine', 1180, 640, 0.05, 0.2 * v);
  },
  wallop: (s, v) => {
    s.tone('sine', 130, 30, 0.42, 1.0 * v);
    s.hiss('lowpass', 1900, 140, 0.2, 1.1 * v);
    s.tone('triangle', 420, 120, 0.2, 0.3 * v, { at: 0.015, wobble: 60, wobbleRate: 40 });
  },
  whirr: (s, v) => {
    for (let i = 0; i < 6; i++) s.hiss('bandpass', 380 + i * 90, 900 + i * 160, 0.09, 0.5 * v, { at: i * (0.12 - i * 0.008), q: 1.6 });
  },
  bell: (s, v) => {
    for (const [f, g] of [[1244, 0.2], [1866, 0.12], [2990, 0.06]]) s.tone('sine', f, f * 0.996, 1.1, g * v, { at: 0.05 });
    for (const [f, g] of [[1244, 0.16], [1866, 0.1]]) s.tone('sine', f, f * 0.996, 0.9, g * v, { at: 0.23 });
  },
  tweet: (s, v) => {
    [0, 0.13, 0.3, 0.42, 0.62].forEach((at, i) => s.tone('sine', 2300 + (i % 2) * 500, 3200 - (i % 3) * 300, 0.085, 0.13 * v, { at, wobble: 160, wobbleRate: 42 }));
  },
  leap: (s, v) => s.hiss('bandpass', 300, 1000, 0.26, 1.1 * v, { q: 1.1 }),
  jump: (s, v) => s.tone('sine', 250, 560, 0.15, 0.3 * v),
  land: (s, v) => s.tone('sine', 120, 55, 0.11, 0.36 * v),
  grab: (s, v) => {
    s.tone('triangle', 640, 900, 0.055, 0.14 * v);
    s.tone('triangle', 820, 1080, 0.05, 0.11 * v, { at: 0.06 });
  },
  throw: (s, v) => {
    s.hiss('bandpass', 380, 2100, 0.3, 1.1 * v, { q: 1 });
    s.tone('sine', 280, 760, 0.22, 0.2 * v);
  },
  pop: (s, v) => {
    s.tone('sine', 980, 180, 0.09, 0.5 * v);
    s.hiss('highpass', 1200, 900, 0.04, 0.3 * v);
  },
  ko: (s, v) => {
    s.tone('sawtooth', 340, 62, 1.05, 0.2 * v, { wobble: 46, wobbleRate: 31 });
    s.hiss('highpass', 2600, 700, 0.95, 0.24 * v);
  },
  wake: (s, v) => {
    s.tone('sine', 170, 760, 0.46, 0.26 * v, { attack: 0.05 });
    s.hiss('bandpass', 500, 2600, 0.42, 0.18 * v, { attack: 0.1 });
  },
  fall: (s, v) => s.tone('sine', 1150, 210, 0.95, 0.2 * v, { wobble: 18, wobbleRate: 9 }),
  splash: (s, v) => {
    s.hiss('lowpass', 2600, 320, 0.6, 0.6 * v);
    s.tone('sine', 260, 70, 0.22, 0.4 * v);
  },
  shake: (s, v) => s.hiss('lowpass', 240, 130, 0.9, 1.6 * v, { attack: 0.1 }),
  crack: (s, v) => {
    s.hiss('highpass', 3200, 1400, 0.06, 0.4 * v);
    s.hiss('highpass', 2400, 1000, 0.09, 0.34 * v, { at: 0.09 });
    s.tone('sine', 95, 48, 0.5, 0.5 * v);
  },
  drop: (s, v) => s.hiss('lowpass', 520, 90, 0.9, 1.2 * v),
  rev: (s, v) => s.tone('sawtooth', 48, 165, 1.05, 0.11 * v, { attack: 0.3 }),
  blow: (s, v) => s.hiss('bandpass', 420, 760, 2.1, 0.9 * v, { q: 0.6, attack: 0.18 }),
  lob: (s, v) => s.tone('sine', 1300, 420, 0.65, 0.12 * v),
  bump: (s, v) => s.tone('sine', 230, 90, 0.09, 0.24 * v),
  count: (s) => s.tone('square', 440, 440, 0.12, 0.26),
  go: (s) => {
    s.tone('square', 880, 880, 0.3, 0.2);
    s.tone('square', 660, 660, 0.3, 0.09);
  },
  win: (s) => {
    [0, 4, 7, 12, 9, 12, 16].forEach((k, i) => s.tone('square', 392 * 2 ** (k / 12), 392 * 2 ** (k / 12), i === 6 ? 0.5 : 0.13, 0.1, { at: i * 0.105 }));
  },
  click: (s) => s.tone('sine', 620, 820, 0.06, 0.32),
};

export { SOUNDS };
