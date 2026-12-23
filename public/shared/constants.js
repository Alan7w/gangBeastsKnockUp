// Numbers shared by the server and the browser. Change the feel of the game here.

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const SNAPSHOT_EVERY = 2; // ticks between state updates sent to players (30 a second)

export const MAX_PLAYERS = 10;
export const ROOM_CODE = /^[A-Z]{4}$/;
export const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so codes never spell anything rude

export const GRAVITY = 24;
export const SUBSTEPS = 2;
export const ITERATIONS = 4;
export const MAX_SPEED = 24;

// Body: five linked balls. Everything floppy comes from these links.
export const HIPS = 0;
export const CHEST = 1;
export const HEAD = 2;
export const HAND_L = 3;
export const HAND_R = 4;
export const PART_COUNT = 5;
export const PART_RADIUS = [0.37, 0.36, 0.33, 0.16, 0.16];
export const PART_MASS = [1.5, 1.0, 0.6, 0.2, 0.2];
export const SPINE = 0.42; // hips to chest
export const NECK = 0.42; // chest to head
export const FOLD_MIN = 0.55; // closest hips and head can fold together
export const ARM = 0.74; // shoulder to hand
export const RIDE = 0.61; // hip height above the floor when standing

export const MOVE = {
  speed: 5.1,
  dragSpeed: 3.1, // while pulling someone around
  carrySpeed: 3.5, // while someone is held overhead
  groundAccel: 37,
  airAccel: 15,
  airBrake: 9,
  iceAccel: 10,
  jump: 9.0,
  coyote: 0.1,
  jumpBuffer: 0.12,
  turn: 11,
};

export const AIR = {
  full: 100,
  wake: 50, // pressure after getting back up
  regen: 7, // per second
  regenDelay: 2.5, // seconds without being hit
  koTime: 4.2, // seconds out cold
  koStep: 0.6, // each knockout in a round lasts a bit longer
  koMax: 7,
};

export const PUNCH = { windup: 0.05, strike: 0.17, end: 0.31, cooldown: 0.33, power: 6.4, body: 13, head: 18, reach: 1.9 };
// Keep holding punch and you wind up a haymaker. Let go to swing it. Values in
// pairs run from a rushed swing to a full wind-up.
export const SLAM = { after: 0.3, full: 0.55, least: 0.12, slow: 0.5, windup: 0.05, strike: 0.22, end: 0.5, cooldown: 0.5, lunge: 5.2, reach: 2.3, power: [6.5, 10], damage: [20, 36], head: 1.3, koBelow: 40 };
// A flurry of hits leaves you dizzy: slow, wandering, and wide open.
export const DIZZY = { at: 40, fade: 13, time: 1.4, bonus: 1.5, slow: 0.45 };
export const KICK = { time: 0.62, speed: 7.4, lift: 2.2, power: 6.2, damage: 17, cooldown: 1.0, flop: 0.5, flopHit: 0.24 };
// Full of air you barely budge. Low on air you fly.
export const STURDY = { full: 0.68, empty: 1.25 };
export const BUTT = { windup: 0.09, strike: 0.2, end: 0.42, cooldown: 0.5, power: 4.2, damage: 22 };

export const GRAB = {
  reach: 1.3,
  ledgeReach: 0.95,
  hoistDelay: 0.22, // before a limp body goes overhead
  hoistDelayAir: 0.9, // extra for someone awake and full of air, so soften them up first
  gripDrain: 0.2,
  gripDrainAir: 0.24, // extra, at full pressure
  mash: 0.085, // grip lost per button press by the person being held
  hang: 6, // seconds you can hang from a ledge
  throwSpeed: 8.8,
  throwLift: 4.4,
  propSpeed: 13.5,
  propLift: 2.6,
};

// Buttons, as bits.
export const BTN = { JUMP: 1, PUNCH: 2, GRAB: 4, DANCE: 8 };

export const PHASE = { LOBBY: 0, COUNTDOWN: 1, PLAY: 2, ROUND_END: 3, MATCH_END: 4 };
export const PHASE_TIME = { countdown: 3.2, roundEnd: 4.6, matchEnd: 9 };

export const GHOST = { cooldown: 3.2, speed: 11, dropHeight: 11, maxProps: 14 };

// Ten inflatable shop mascots. Everyone in a room gets a different one. How they
// are built is in render/mascots.js; these colours are for menus and effects.
export const LOOKS = [
  { name: 'Dancer', body: '#e4281f', trim: '#ffc61a' },
  { name: 'Donut', body: '#ff7fb4', trim: '#e9b271' },
  { name: 'Cactus', body: '#3fae52', trim: '#ff6fae' },
  { name: 'Pineapple', body: '#ffbf1f', trim: '#2f8f4a' },
  { name: 'Tooth', body: '#f4f7f8', trim: '#35b6d8' },
  { name: 'Pillow', body: '#3f74e8', trim: '#ffffff' },
  { name: 'Cone', body: '#ff6a1f', trim: '#ffffff' },
  { name: 'Burger', body: '#b9682f', trim: '#7ed04b' },
  { name: 'Boba', body: '#9a6be0', trim: '#3a2333' },
  { name: 'Scoop', body: '#45d1b2', trim: '#e0a558' },
];

// Costumes, mixed and matched with any mascot. Built in render/wardrobe.js.
export const HATS = ['No hat', 'Lampshade', 'Plunger', 'Colander', 'Birthday cake', 'Rubber duck', 'Propeller cap', 'Mop wig', 'Shower cap', 'Newspaper hat'];
export const OUTFITS = ['No outfit', 'Office wear', 'Hi-vis vest', 'Tutu', 'Swim ring', 'Towel cape', 'Apron', 'Heart boxers', 'Scarf'];

export const BOT_NAMES = ['Gus Tee', 'Flapjack', 'Windy Lou', 'Sir Flops', 'Puffington', 'Breezy', 'Noodle', 'Big Draft', 'Whoosh', 'Airy Ann', 'Bendy Ken', 'Squall'];

export const PROP_KINDS = {
  tire: { r: 0.42, mass: 1.1, bounce: 0.55, roll: 0.988, damage: 13 },
  ball: { r: 0.5, mass: 0.35, bounce: 0.8, roll: 0.995, damage: 6 },
  cone: { r: 0.34, mass: 0.6, bounce: 0.3, roll: 0.95, damage: 9 },
  maki: { r: 0.5, mass: 1.3, bounce: 0.15, roll: 0.93, damage: 12 },
  snow: { r: 0.4, mass: 0.7, bounce: 0.1, roll: 0.985, damage: 9 },
};
export const PROP_LIST = Object.keys(PROP_KINDS);
