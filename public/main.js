// Ties it together: menus, the network, prediction, and drawing each frame.

import * as THREE from './vendor/three.module.js';
import { DT, LOOKS, HATS, OUTFITS, PHASE, BTN, HEAD, CHEST, RIDE, ROOM_CODE, MAX_PLAYERS } from './shared/constants.js';
import { ARENAS } from './shared/arenas.js';
import { World, OWN_EVENTS, HOLD } from './shared/sim.js';
import { Stage } from './render/stage.js';
import { Mascot } from './render/mascots.js';
import { Props } from './render/props.js';
import { Effects } from './render/effects.js';
import { Timeline, mixPose, mixProps } from './timeline.js';
import { Predictor } from './predict.js';
import { Online, Practice } from './net.js';
import { Input } from './input.js';
import { Sound } from './audio.js';

const $ = (s) => document.querySelector(s);
const touch = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
document.body.classList.toggle('touch', touch);

const memory = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private window */
    }
  },
};

// A page published as a stand-alone demo has no server behind it.
const SOLO_ONLY = document.documentElement.hasAttribute('data-solo');

let stage;
try {
  stage = new Stage($('#view'), { touch });
} catch {
  const p = $('#problem');
  p.textContent = 'This browser could not start 3D graphics. Turn on hardware acceleration in its settings, or try Chrome, Edge, Firefox or Safari.';
  p.hidden = false;
  throw new Error('WebGL is unavailable');
}
const effects = new Effects(stage.scene);
const props = new Props(stage.scene);
const sound = new Sound();
const input = new Input($('#view'), $('#touch'));
const timeline = new Timeline();
const predictor = new Predictor();

let session = null;
let me = 0;
let room = null;
let worldKey = '';
let fighters = new Map(); // id -> { d, look }
let pendingEvents = [];
let acc = 0;
let clock = 0;
let cheer = 0;
let lastCount = 0;
let shoutUntil = 0;
let snapCamera = true;
let poses = new Map();

// ------------------------------------------------------------------ home screen

const params = location.pathname.split('/').pop().toUpperCase();
let invited = !SOLO_ONLY && ROOM_CODE.test(params) ? params : '';
const anyOf = (list) => Math.floor(Math.random() * list.length);
const saved = (key, list, otherwise) => {
  const n = memory.get(key);
  return n !== null && Number.isInteger(Number(n)) && Number(n) >= 0 && Number(n) < list.length ? Number(n) : otherwise;
};
// What you are wearing. First-timers get something silly.
const style = {
  look: saved('hotair:look', LOOKS, anyOf(LOOKS)),
  hat: saved('hotair:hat', HATS, 1 + anyOf(HATS.slice(1))),
  outfit: saved('hotair:outfit', OUTFITS, 1 + anyOf(OUTFITS.slice(1))),
};
$('#name').value = memory.get('hotair:name') || '';

// Menu pictures come from one strip, faces.webp. Mascots added since it was made
// are drawn on the spot instead.
const STRIP = 10;
const portraits = LOOKS.map(() => '');
const portrait = (id) => {
  const i = document.createElement('i');
  i.className = 'face';
  i.dataset.look = id;
  i.style.setProperty('--a', LOOKS[id].body);
  if (id < STRIP) i.style.background = `url(faces.webp) ${(id / (STRIP - 1)) * 100}% 0 / ${STRIP * 100}% 100%`;
  else if (portraits[id]) i.style.backgroundImage = `url(${portraits[id]})`;
  return i;
};

// The wardrobe: ten mascots, a hat and an outfit. Used on the menu and in the room.
const wardrobes = [];
function wardrobe(root, changed) {
  const grid = document.createElement('div');
  grid.className = 'looks';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', 'Mascot');
  const set = (part) => {
    Object.assign(style, part);
    for (const [k, v] of Object.entries(style)) memory.set(`hotair:${k}`, v);
    for (const w of wardrobes) w.paint();
    sound.play('jump');
    changed?.();
  };
  const faces = LOOKS.map((l, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = l.name;
    b.setAttribute('aria-label', l.name);
    b.append(portrait(i));
    b.addEventListener('click', () => set({ look: i }));
    grid.append(b);
    return b;
  });
  const picker = (key, list, what) => {
    const row = document.createElement('div');
    row.className = 'picker';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', what);
    const name = document.createElement('output');
    const arrow = (d, label, text) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', label);
      b.textContent = text;
      b.addEventListener('click', () => set({ [key]: (style[key] + d + list.length) % list.length }));
      return b;
    };
    row.append(arrow(-1, `Previous ${what}`, '\u2039'), name, arrow(1, `Next ${what}`, '\u203a'));
    return { row, paint: () => (name.textContent = list[style[key]]) };
  };
  const hat = picker('hat', HATS, 'hat');
  const outfit = picker('outfit', OUTFITS, 'outfit');
  const both = document.createElement('div');
  both.className = 'pickers';
  both.append(hat.row, outfit.row);
  root.append(grid, both);
  const w = {
    paint() {
      hat.paint();
      outfit.paint();
      const taken = new Set(room ? room.players.filter((p) => p.id !== me).map((p) => p.look) : []);
      faces.forEach((b, i) => {
        b.setAttribute('aria-pressed', style.look === i);
        b.disabled = taken.has(i);
      });
    },
  };
  wardrobes.push(w);
  w.paint();
  return {
    shuffle() {
      const taken = new Set(room ? room.players.filter((p) => p.id !== me).map((p) => p.look) : []);
      const free = LOOKS.map((_, i) => i).filter((i) => !taken.has(i));
      set({ look: free[anyOf(free)], hat: 1 + anyOf(HATS.slice(1)), outfit: 1 + anyOf(OUTFITS.slice(1)) });
    },
  };
}
const homeWardrobe = wardrobe($('#homeWardrobe'));
$('#shuffle').addEventListener('click', () => homeWardrobe.shuffle());
const wearIt = () => session?.send({ t: 'look', n: style.look, hat: style.hat, outfit: style.outfit });
wardrobe($('#roomWardrobe'), wearIt);

// Three ways in. Someone who followed an invite sees that lobby first.
let inviter = '';
let lobbies = [];
const joinLobby = (code) => play(new Online(handlers), { code });
const withBots = () => play(new Practice(handlers), {});

function paintHome() {
  const n = lobbies.length;
  const set = (id, text, act) => {
    $(id).textContent = text;
    $(id).onclick = act;
  };
  if (invited) {
    set('#go', inviter ? `Join ${inviter}` : `Join lobby ${invited}`, () => joinLobby(invited));
    set('#left', 'Play vs bots', withBots);
    set('#right', n ? `All lobbies (${n})` : 'All lobbies', openFinder);
  } else {
    set('#go', 'Play vs bots', withBots);
    set('#left', 'Host a lobby', () => joinLobby(''));
    set('#right', n ? `Join a lobby (${n})` : 'Join a lobby', openFinder);
  }
  $('.two').hidden = SOLO_ONLY;
}

function openFinder() {
  complain('');
  $('#front').hidden = true;
  $('#finder').hidden = false;
  paintLobbies();
  askLobbies();
}
function closeFinder() {
  $('#front').hidden = false;
  $('#finder').hidden = true;
}
$('#back').addEventListener('click', closeFinder);

function paintLobbies() {
  $('#open').replaceChildren(...(lobbies.length ? lobbies.map((l) => {
    const li = document.createElement('li');
    const text = document.createElement('div');
    const who = document.createElement('b');
    who.textContent = `${l.host}\u2019s lobby`;
    const how = document.createElement('small');
    how.textContent = `${l.people} of ${l.seats}, ${l.playing ? 'match in progress' : 'waiting to start'}`;
    text.append(who, how);
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Join';
    b.setAttribute('aria-label', `Join ${l.host}\u2019s lobby`);
    b.addEventListener('click', () => joinLobby(l.code));
    li.append(text, b);
    return li;
  }) : [Object.assign(document.createElement('li'), { className: 'none', textContent: 'Nobody is hosting right now. Go back and host one, then send the link to your friends.' })]));
}

async function askLobbies() {
  if (SOLO_ONLY || session || document.hidden) return;
  try {
    const ask = async (q) => (await fetch(`lobbies${q}`)).json();
    const [open, mine] = await Promise.all([ask(''), invited ? ask(`?code=${invited}`) : []]);
    lobbies = open;
    inviter = mine[0] ? `${mine[0].host}\u2019s lobby` : '';
  } catch {
    return; // offline, or no server: bots still work
  }
  if (session) return;
  paintHome();
  if (!$('#finder').hidden) paintLobbies();
}
let asked = 0;
setInterval(() => {
  // Often while the list is open, now and then for the number on the button.
  if (++asked % ($('#finder').hidden ? 5 : 1) === 0) askLobbies();
}, 4000);

function useCode() {
  const code = $('#code').value.trim().toUpperCase();
  if (ROOM_CODE.test(code)) joinLobby(code);
  else {
    complain('Lobby codes are 4 letters, like BKRT.');
    $('#code').focus();
  }
}
$('#codeGo').addEventListener('click', useCode);

// Plain clicks and the Enter key, not a form submission: some embedded frames block those.
$('#start').addEventListener('submit', (e) => e.preventDefault());
$('#start').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  if (e.target.id === 'code') useCode();
  else $('#go').click();
});

function complain(text) {
  const p = $('#problem');
  p.textContent = text;
  p.hidden = !text;
}

function setPath(code) {
  if (SOLO_ONLY) return;
  const base = location.pathname.replace(/[^/]*$/, '');
  history.replaceState(null, '', base + code);
}

const busy = (on) => {
  for (const b of document.querySelectorAll('#start .big, #open button')) b.disabled = on;
};

function play(next, options) {
  if (session) return;
  sound.start();
  complain('');
  const name = $('#name').value.trim();
  if (name) memory.set('hotair:name', name);
  busy(true);
  session = next;
  session.join({ name: name || LOOKS[style.look].name, ...style, ...options });
}

function goHome(problem = '') {
  session?.leave();
  session = null;
  room = null;
  worldKey = '';
  me = 0;
  clearFighters();
  props.clear();
  effects.setAims([]);
  effects.setStars([], 0);
  timeline.clear();
  setScreen('home');
  setPath(invited);
  busy(false);
  closeFinder();
  askLobbies();
  $('#away').hidden = true;
  $('#feed').replaceChildren();
  complain(problem);
  paintHome();
  sound.mood = 0;
}

function setScreen(name) {
  if (document.body.dataset.screen === name) return;
  document.body.dataset.screen = name;
  input.active = name !== 'home';
  snapCamera = snapCamera || name === 'home';
}

// --------------------------------------------------------------------- messages

const handlers = {
  message(m) {
    if (m.t === 'hello') {
      me = m.id;
      timeline.clear();
      worldKey = '';
      $('#away').hidden = true;
      busy(false);
      if (session instanceof Online) {
        invited = m.code;
        setPath(m.code);
      }
    } else if (m.t === 'room') onRoom(m);
    else if (m.t === 'ev') pendingEvents.push(m);
    else if (m.t === 'away') $('#away').hidden = false;
    else if (m.t === 'no') {
      const why = {
        full: `That lobby is full. ${MAX_PLAYERS} is the most it can hold.`,
        busy: 'The server is full of lobbies right now. Try again in a few minutes.',
        code: 'Lobby codes are 4 letters, like BKRT.',
        elsewhere: 'You opened this lobby in another tab, so this one stepped out.',
        quiet: 'The lobby closed because nobody had moved for 15 minutes.',
        unreachable: 'Could not reach the game server. You can still play vs bots. If this lasts, the free server may have used up its allowance for today.',
        lost: 'The connection dropped and could not be restored. Check your internet, then join again.',
      }[m.why];
      goHome(why || 'Could not join that lobby.');
    }
  },
  state(s) {
    timeline.push(s, performance.now() / 1000);
    predictor.sync(s);
  },
};

function onRoom(m) {
  const before = room;
  room = m;
  const key = `${m.round}:${m.arena}`;
  if (key !== worldKey) {
    worldKey = key;
    timeline.clear();
    pendingEvents = [];
    predictor.reset(m.arena, me);
    stage.setArena(m.arena);
    props.clear();
    poses = new Map();
    snapCamera = !before || before.phase === PHASE.LOBBY;
  }
  if (!before || before.phase !== m.phase || before.round !== m.round) onPhase(m);
  for (const [id, e] of fighters) {
    const p = m.players.find((q) => q.id === id);
    if (!p || dressOf(p) !== e.dress) dropFighter(id);
  }
  $('#stop').hidden = m.host !== me || m.phase === PHASE.LOBBY;
  paintLobby();
  paintTags();
}

const nameOf = (id) => room?.players.find((p) => p.id === id)?.name || 'Someone';
const lookOf = (id) => LOOKS[room?.players.find((p) => p.id === id)?.look ?? 0];

function onPhase(m) {
  setScreen(m.phase === PHASE.LOBBY ? 'lobby' : 'match');
  sound.mood = m.phase === PHASE.LOBBY || m.phase === PHASE.MATCH_END ? 1 : 2;
  $('#ranks').replaceChildren();
  lastCount = 0;
  document.body.classList.toggle('learn', m.phase !== PHASE.LOBBY && m.round === 1);
  if (m.phase === PHASE.LOBBY) {
    shout('');
    $('#feed').replaceChildren();
  } else if (m.phase === PHASE.COUNTDOWN) {
    shout(ARENAS[m.arena].name, ARENAS[m.arena].tip);
    $('#shout').classList.add('tip');
    $('#feed').replaceChildren();
  } else if (m.phase === PHASE.PLAY) {
    shout('Go!', '', { pop: true, seconds: 0.8 });
    sound.play('go');
  } else if (m.phase === PHASE.ROUND_END) {
    shout(m.winner ? `${nameOf(m.winner)} wins the round` : 'Nobody wins that one', '', { pop: true });
    sound.play('win');
  } else if (m.phase === PHASE.MATCH_END) {
    shout(`${nameOf(m.winner)} wins the match`, '', { pop: true });
    sound.play('win');
    const list = [...m.players].sort((a, b) => b.wins - a.wins).slice(0, 5);
    $('#ranks').append(...list.map((p) => {
      const li = document.createElement('li');
      li.style.setProperty('--a', LOOKS[p.look].body);
      const b = document.createElement('b');
      b.textContent = p.wins === 1 ? '1 round' : `${p.wins} rounds`;
      li.append(p.name, b);
      return li;
    }));
  }
  if (m.winner && (m.phase === PHASE.ROUND_END || m.phase === PHASE.MATCH_END)) {
    const pose = poses.get(m.winner);
    if (pose?.pos) effects.confetti(pose.pos[0], pose.pos[1] + 1.4, pose.pos[2], [lookOf(m.winner).body, lookOf(m.winner).trim, '#ffffff']);
    cheer = 4;
  }
}

function shout(text, sub = '', { pop = false, seconds = 0, count = false } = {}) {
  const el = $('#shout');
  el.querySelector('strong').textContent = text;
  el.querySelector('span').textContent = sub;
  el.classList.toggle('off', !text);
  el.classList.remove('tip');
  el.classList.toggle('count', count);
  el.classList.remove('pop');
  if (pop) {
    void el.offsetWidth; // restart the animation
    el.classList.add('pop');
  }
  shoutUntil = seconds ? clock + seconds : 0;
}

// ------------------------------------------------------------------------ lobby

function paintLobby() {
  if (room.phase !== PHASE.LOBBY) return;
  // The room may have given us another mascot because ours was taken.
  const mine = room.players.find((p) => p.id === me);
  if (mine) style.look = mine.look;
  for (const w of wardrobes) w.paint();
  const solo = session instanceof Practice;
  const host = room.host === me;
  const bots = room.players.filter((p) => p.bot).length;
  $('#roomName').textContent = solo ? 'You vs bots' : `${nameOf(room.host)}\u2019s lobby`;
  $('#roomNote').textContent = solo ? 'Pick how many, then start.' : room.players.length >= MAX_PLAYERS ? 'All 10 places are taken.' : `Send the link, or tell them the code: ${room.code}`;
  $('#openRow').hidden = solo;
  for (const b of document.querySelectorAll('#openTo button')) {
    b.setAttribute('aria-pressed', !!b.value === room.open);
    b.disabled = !host;
  }
  $('#invite').hidden = solo;
  $('#people').replaceChildren(...room.players.map((p) => {
    const li = document.createElement('li');
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = p.name;
    const note = document.createElement('small');
    note.textContent = p.id === me ? 'you' : p.bot ? 'bot' : !p.here ? 'reconnecting' : p.id === room.host ? 'host' : '';
    li.append(portrait(p.look), who, note);
    return li;
  }));
  $('#botCount').textContent = bots;
  $('#fewer').disabled = !host || !bots;
  $('#more').disabled = !host || room.players.length >= MAX_PLAYERS;
  for (const b of document.querySelectorAll('#need button')) {
    b.setAttribute('aria-pressed', Number(b.value) === room.need);
    b.disabled = !host;
  }
  const begin = $('#begin');
  const alone = room.players.length < 2;
  begin.disabled = !host || alone;
  begin.textContent = !host ? `Waiting for ${nameOf(room.host)} to start` : alone ? 'Invite a friend or add a bot' : 'Start match';
}

$('#begin').addEventListener('click', () => {
  sound.play('click');
  session?.send({ t: 'start' });
  $('#begin').blur();
});
$('#more').addEventListener('click', () => session?.send({ t: 'addBot' }));
$('#fewer').addEventListener('click', () => session?.send({ t: 'removeBot' }));
$('#need').addEventListener('click', (e) => e.target.value && session?.send({ t: 'need', n: Number(e.target.value) }));
$('#openTo').addEventListener('click', (e) => e.target.tagName === 'BUTTON' && session?.send({ t: 'open', v: !!e.target.value }));
$('#fold').addEventListener('click', () => {
  const shut = $('#lobby').classList.toggle('shut');
  $('#fold').textContent = shut ? 'Show' : 'Hide';
  $('#fold').setAttribute('aria-expanded', !shut);
});
$('#leave').addEventListener('click', () => {
  invited = '';
  goHome();
});
$('#stop').addEventListener('click', () => {
  session?.send({ t: 'lobby' });
  $('#stop').blur();
});
$('#sound').addEventListener('click', () => {
  const on = sound.toggle();
  $('#sound').textContent = on ? 'Sound on' : 'Sound off';
  $('#sound').setAttribute('aria-pressed', on);
  $('#sound').blur();
});
$('#sound').textContent = sound.on ? 'Sound on' : 'Sound off';
$('#sound').setAttribute('aria-pressed', sound.on);

$('#invite').addEventListener('click', async () => {
  const b = $('#invite');
  const link = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}${room.code}`;
  let ok = false;
  if (touch && navigator.share) {
    try {
      await navigator.share({ title: 'Hot Air', text: 'Come and get deflated.', url: link });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(link);
    ok = true;
  } catch {
    // Clipboard access needs https. Fall back to the old way on plain http.
    const t = document.createElement('textarea');
    t.value = link;
    t.style.cssText = 'position:fixed;opacity:0';
    document.body.append(t);
    t.select();
    ok = document.execCommand('copy');
    t.remove();
  }
  b.textContent = ok ? 'Link copied' : link;
  b.classList.toggle('done', ok);
  clearTimeout(b.timer);
  b.timer = setTimeout(() => {
    b.textContent = 'Copy invite link';
    b.classList.remove('done');
  }, ok ? 2200 : 12000);
});

// ------------------------------------------------------------------------- tags

const tags = new Map();
function paintTags() {
  const root = $('#tags');
  tags.clear();
  root.replaceChildren(...room.players.map((p) => {
    const li = document.createElement('li');
    li.style.setProperty('--a', LOOKS[p.look].body);
    li.classList.toggle('me', p.id === me);
    const card = document.createElement('div');
    card.className = 'card';
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = p.name;
    const air = document.createElement('div');
    air.className = 'air';
    const fill = document.createElement('i');
    air.append(fill);
    card.append(portrait(p.look), who, air);
    const wins = document.createElement('div');
    wins.className = 'wins';
    for (let i = 0; i < room.need; i++) {
      const b = document.createElement('b');
      if (i < p.wins) b.className = 'won';
      wins.append(b);
    }
    li.append(card, wins);
    tags.set(p.id, { li, air, fill });
    return li;
  }));
}

function feed(text) {
  const li = document.createElement('li');
  li.textContent = text;
  const f = $('#feed');
  f.append(li);
  while (f.children.length > 4) f.firstChild.remove();
  setTimeout(() => li.classList.add('old'), 4200);
  setTimeout(() => li.remove(), 4700);
}

// ----------------------------------------------------------------------- events

function near(e) {
  if (e.id === me || e.by === me || e.who === me) return 1;
  return 0.45;
}

function onEvent(e, own = false) {
  if (!own && e.id === me && OWN_EVENTS.has(e.k) && predictor.me) return; // already played, instantly
  const n = near(e);
  const arena = ARENAS[room.arena];
  switch (e.k) {
    case 'swing': sound.play('swing', n); break;
    case 'jump': sound.play('jump', n * 0.8); break;
    case 'kick': sound.play('leap', n); break;
    case 'grab': sound.play('grab', n); break;
    case 'slip': break;
    case 'land':
      sound.play('land', n);
      if (e.x !== undefined) effects.puff(e.x, e.y + 0.1, e.z, { n: 6, size: 0.15, speed: 2.4, up: 0.5, color: '#f4efe2' });
      break;
    case 'hit': {
      sound.play({ kick: 'kick', body: 'kick', butt: 'butt', prop: 'kick', slam: 'wallop' }[e.how] || 'punch', n);
      const big = e.n >= 17;
      const slam = e.how === 'slam';
      effects.star(e.x, e.y + 0.1, e.z, slam ? 2.7 : big ? 1.7 : 1.2);
      if (slam) effects.ring(e.x, e.y - 0.3, e.z, 2.3);
      if (slam && !calm.matches) stage.shake = Math.max(stage.shake, 0.45 * n);
      effects.puff(e.x, e.y, e.z, { n: big ? 9 : 5, color: lookOf(e.id).trim, speed: 3.6, size: 0.12, life: 0.4 });
      fighters.get(e.id)?.d.jolt(e.x, e.y, e.z, e.n);
      if (e.id === me && !calm.matches) {
        stage.shake = Math.min(1, stage.shake + e.n * 0.028);
        if (touch) navigator.vibrate?.(e.n);
      }
      break;
    }
    case 'ko':
      sound.play('ko', n);
      sound.play('bell', n);
      effects.word('KO!', e.x, e.y + 1.1, e.z);
      if (room.phase === PHASE.PLAY && e.by && room.players.some((p) => !p.bot && (p.id === e.by || p.id === e.id))) feed(`${nameOf(e.by)} knocked out ${nameOf(e.id)}`);
      effects.ring(e.x, e.y - 0.4, e.z, 1.6);
      effects.puff(e.x, e.y, e.z, { n: 16, speed: 3.4, size: 0.2, up: 2, life: 0.8 });
      break;
    case 'wake': sound.play('wake', n); break;
    case 'dizzy': sound.play('tweet', n); break;
    case 'wind': sound.play('whirr', n); break;
    case 'slam': sound.play('leap', n); break;
    case 'throw': sound.play('throw', n); break;
    case 'break': sound.play('pop', n); break;
    case 'thud':
    case 'bump': sound.play('bump', 0.5); break;
    case 'shake':
      sound.play(arena.id === 'ice' ? 'crack' : 'shake', 0.7);
      break;
    case 'drop': {
      sound.play('drop', 0.7);
      const g = arena.groups[e.g];
      for (let i = 0; i < 4; i++) {
        effects.puff(g.x + (i % 2 ? 1 : -1) * g.w * 0.42, -0.1, g.z + (i > 1 ? 1 : -1) * g.d * 0.42, { n: 4, size: 0.24, speed: 1.8, life: 0.8, color: '#efe9da' });
      }
      break;
    }
    case 'rev': sound.play('rev', 0.6); break;
    case 'blow': sound.play('blow', 0.6); break;
    case 'lob': sound.play('lob', 0.8); break;
    case 'fall': {
      if (arena.water !== undefined) {
        sound.play('splash', n);
        effects.ring(e.x, arena.water, e.z, 2.4, '#e9fbff');
        effects.puff(e.x, arena.water + 0.2, e.z, { n: 26, color: '#d9f5ff', speed: 2.6, up: 7, gravity: 15, size: 0.17, life: 0.9, spread: 0.6 });
      } else sound.play('fall', n);
      cheer = 1.8;
      if (room.phase === PHASE.PLAY) feed(fallText(e, arena));
      break;
    }
    default:
  }
}

function fallText(e, arena) {
  const who = nameOf(e.id);
  if (!e.by || !room.players.some((p) => p.id === e.by)) return arena.water !== undefined ? `${who} fell in` : `${who} fell off`;
  const by = nameOf(e.by);
  const end = arena.water !== undefined ? 'in' : 'off';
  switch (e.how) {
    case 'throw': return `${by} threw ${who} ${end}`;
    case 'kick': return `${by} kicked ${who} ${end}`;
    case 'butt': return `${by} headbutted ${who} ${end}`;
    case 'body': return `${by} bowled ${who} ${end}`;
    case 'prop': return `${by} knocked ${who} ${end}`;
    default: return `${by} punched ${who} ${end}`;
  }
}

// ---------------------------------------------------------------------- fighters

const dressOf = (p) => `${p.look}.${p.hat || 0}.${p.outfit || 0}`;

function fighterFor(id, dress) {
  let e = fighters.get(id);
  const key = dressOf(dress);
  if (!e || e.dress !== key) {
    if (e) dropFighter(id);
    const d = new Mascot(dress.look, dress.hat || 0, dress.outfit || 0);
    stage.scene.add(d.group);
    const label = document.createElement('div');
    const inner = document.createElement('div');
    inner.className = 'in';
    const who = document.createElement('span');
    who.className = 'who';
    const air = document.createElement('div');
    air.className = 'air';
    const fill = document.createElement('i');
    air.append(fill);
    inner.append(who, air);
    label.append(inner);
    $('#labels').append(label);
    e = { d, dress: key, label, who, air, fill, leak: 0 };
    fighters.set(id, e);
  }
  return e;
}

function dropFighter(id) {
  const e = fighters.get(id);
  if (!e) return;
  stage.scene.remove(e.d.group);
  e.d.dispose();
  e.label.remove();
  fighters.delete(id);
}

function clearFighters() {
  for (const id of [...fighters.keys()]) dropFighter(id);
}

// ------------------------------------------------------------------- home stage

// The menu backdrop is the real thing: three mascots in the real physics.
const show = new World(0, { quiet: true, forever: true });
show.props = [];
[[3.2, 7.2, 0.1], [0.4, 2.8, 0.2], [6.7, 2.4, -0.3]].forEach(([x, z, yaw], i) => {
  const p = show.addPlayer(i + 1, { x, y: 0, z, yaw });
  p.input.held = BTN.DANCE;
});

function poseOf(p) {
  const pos = new Float32Array(15);
  p.parts.forEach((q, i) => {
    pos[i * 3] = q.x;
    pos[i * 3 + 1] = q.y;
    pos[i * 3 + 2] = q.z;
  });
  return { id: p.id, alive: true, dizzy: false, charge: 0, limp: p.limp > 0, ko: p.ko, stun: p.stun > 0, grounded: p.grounded, held: false, dancing: p.dancing, grabbing: false, act: 0, hand: 0, actT: 0, yaw: p.yaw, air: p.air, hoist: 0, hold0: 0, hold1: 0, pos };
}

function frameHome(dt) {
  stage.setArena(0);
  acc = Math.min(acc + dt, 0.1);
  while (acc >= DT) {
    acc -= DT;
    show.step();
  }
  const cast = [style, { look: (style.look + 3) % LOOKS.length, hat: 5, outfit: 3 }, { look: (style.look + 7) % LOOKS.length, hat: 7, outfit: 1 }];
  show.players.forEach((p, i) => {
    const e = fighterFor(-1 - i, cast[i]);
    e.label.style.display = 'none';
    e.d.update(dt, poseOf(p), 0);
  });
  effects.setBlobs(show.players.map((p) => ({ x: p.parts[0].x, y: 0, z: p.parts[0].z, lift: 0 })));
  const portrait = stage.w < stage.h;
  stage.want.lift = portrait ? stage.h * 0.05 : 0;
  Object.assign(stage.want, portrait
    ? { x: 3.2, y: 0.55, z: 6.9, dist: 6.9, pitch: 0.16, turn: 0.06, shift: 0 }
    : { x: 3.0, y: 1.15, z: 6.6, dist: 6.6, pitch: 0.12, turn: 0.14 + Math.sin(clock * 0.16) * (calm.matches ? 0 : 0.05), shift: Math.min(230, stage.w * 0.17) });
  stage.scenery.update({ dt, time: clock, groups: show.groups, fans: show.fans.map((f) => f.state), beltSpeed: 0, cheer: 0 });
  effects.update(dt, show.fans);
}

// ------------------------------------------------------------------- game stage

const blankGroups = ARENAS.map((a) => a.groups.map(() => ({ state: 0, oy: 0 })));

function frameGame(dt) {
  session.update(dt);
  if (!session || !room) return;
  acc = Math.min(acc + dt, 0.1);
  while (acc >= DT) {
    acc -= DT;
    const i = predictor.tick(input.sample());
    if (i.news) session.input(i);
  }
  for (const e of predictor.events()) onEvent({ ...e, id: me }, true);

  const now = performance.now() / 1000;
  const s = timeline.sample(now);
  if (!s) return;
  const { a, b, k } = s;
  while (pendingEvents.length && pendingEvents[0].at * DT <= s.t + DT) {
    for (const e of pendingEvents.shift().e) onEvent(e);
  }

  const arena = ARENAS[room.arena];
  const groups = blankGroups[room.arena].map((g) => ({ ...g }));
  for (const g of b.groups) groups[g.i] = { state: g.state, oy: g.oy };
  for (const g of a.groups) if (groups[g.i].state === g.state) groups[g.i].oy = g.oy + (groups[g.i].oy - g.oy) * k;
  const fans = arena.fans.map((f, i) => ({ ...f, state: b.fans[i] || 0 }));

  // ---- everyone
  const points = [];
  const aims = [];
  const blobs = [];
  const stars = [];
  let focus = null;
  let mine = null;
  const world = predictor.world;
  poses = new Map();
  for (const p of room.players) {
    const rb = b.players.get(p.id);
    if (!rb) {
      dropFighter(p.id);
      continue;
    }
    let pose = mixPose(a.players.get(p.id), rb, k);
    if (p.id === me && pose.alive) pose = predictor.pose(dt, acc / DT, pose);
    poses.set(p.id, pose);
    const tag = tags.get(p.id);
    if (!pose.alive) {
      if (p.id === me) mine = pose;
      dropFighter(p.id);
      tag?.li.classList.add('out');
      tag?.li.classList.remove('ko');
      if (room.phase === PHASE.PLAY && !p.bot) {
        const gi = world.ground(pose.x, pose.z, 4, 0.1, 0.5);
        aims.push({ id: p.id, x: pose.x, y: gi >= 0 ? world.top(world.boxes[gi]) : (arena.water ?? -0.4), z: pose.z, color: LOOKS[p.look].body, ready: pose.cd <= 0, me: p.id === me });
        if (p.id === me) focus = { x: pose.x, y: 0.5, z: pose.z };
      }
      continue;
    }
    tag?.li.classList.remove('out');
    if (tag) {
      tag.fill.style.transform = `scaleX(${pose.air / 100})`;
      tag.air.classList.toggle('low', pose.air < 35);
    }
    const e = fighterFor(p.id, p);
    const hx = pose.pos[0];
    const hy = pose.pos[1];
    const hz = pose.pos[2];
    const gi = world.ground(hx, hz, hy - RIDE + 0.1, 0.16, 0.45);
    const under = gi >= 0 ? world.top(world.boxes[gi]) : null;
    e.d.update(dt, pose, under);
    const below = under === null ? world.ground(hx, hz, hy, 0, 0.2) : gi;
    if (below >= 0) {
      const y = world.top(world.boxes[below]);
      blobs.push({ x: hx, y, z: hz, lift: Math.max(0, hy - y - RIDE) });
    }
    if (pose.ko || pose.dizzy) stars.push({ x: pose.pos[HEAD * 3], y: pose.pos[HEAD * 3 + 1] - e.d.sunk + 0.62, z: pose.pos[HEAD * 3 + 2], out: pose.ko });
    tag?.li.classList.toggle('ko', pose.ko);
    if (pose.ko) {
      e.leak -= dt;
      if (e.leak < 0) {
        e.leak = 0.11;
        const o = e.d.valve;
        effects.puff(o.x, o.y + 0.05, o.z, { n: 1, size: 0.11, speed: 1, up: 2.6, life: 0.6 });
      }
    }
    const at = { x: pose.pos[CHEST * 3], y: Math.max(-1, pose.pos[CHEST * 3 + 1]), z: pose.pos[CHEST * 3 + 2] };
    if (hy > arena.killY * 0.3 - 0.5) points.push(at);
    if (p.id === me) {
      focus = at;
      mine = pose;
    }
  }
  for (const id of [...fighters.keys()]) if (!poses.has(id)) dropFighter(id);

  props.update(mixProps(a.props, b.props, k));
  effects.setAims(aims);
  effects.setBlobs(blobs);
  effects.setStars(stars, clock);
  effects.update(dt, fans);
  cheer = Math.max(0, cheer - dt);
  stage.scenery.update({ dt, time: clock, groups, fans: fans.map((f) => f.state), beltSpeed: b.beltSpeed, cheer });

  // ---- camera
  if (room.phase === PHASE.LOBBY) {
    const side = stage.w > stage.h;
    const shut = $('#lobby').classList.contains('shut');
    Object.assign(stage.want, { x: 0, y: 0, z: 0.6, dist: side ? 32 : 38, pitch: 0.7, turn: 0, shift: side ? 160 : 0, lift: side || shut ? 0 : stage.h * 0.27 });
    if (!side && shut && focus) stage.frame([focus], focus, arena.bounds);
  } else {
    stage.want.shift = 0;
    stage.want.lift = touch && stage.w < stage.h ? stage.h * 0.1 : 0;
    const won = room.winner && poses.get(room.winner);
    if (won?.alive && (room.phase === PHASE.ROUND_END || room.phase === PHASE.MATCH_END)) {
      const [x, y, z] = won.pos;
      Object.assign(stage.want, { x, y: Math.max(0, y) + 0.45, z, dist: stage.w < stage.h ? 11 : 8.6, pitch: 0.3, turn: Math.sin(clock * 0.4) * 0.4 });
    } else stage.frame(points, focus, arena.bounds);
  }
  paintLabels();
  paintHints(mine, b);

  if (room.phase === PHASE.COUNTDOWN) {
    const n = Math.ceil(b.timer);
    if (n !== lastCount && n <= 3 && n > 0) {
      lastCount = n;
      $('#shout').classList.remove('off');
      sound.play('count');
      $('#shout strong').textContent = n === 3 ? arena.name : String(n);
      $('#shout').classList.toggle('count', n !== 3);
      $('#shout span').textContent = arena.tip;
    }
  }
}

function paintLabels() {
  for (const [id, e] of fighters) {
    const pose = poses.get(id);
    if (!pose?.alive) continue;
    const at = stage.project(pose.pos[HEAD * 3], pose.pos[HEAD * 3 + 1] + 1.02, pose.pos[HEAD * 3 + 2]);
    e.label.style.display = at.on ? '' : 'none';
    if (!at.on) continue;
    const mine = id === me;
    e.label.className = mine ? 'me' : '';
    e.label.style.zIndex = mine ? 2 : 1;
    e.label.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    const name = nameOf(id);
    if (e.who.textContent !== name) e.who.textContent = name;
    e.air.style.display = pose.air < 99 ? '' : 'none';
    e.air.classList.toggle('low', pose.air < 35);
    e.fill.style.transform = `scaleX(${pose.air / 100})`;
  }
}

function paintHints(pose, state) {
  let text = '';
  const press = touch ? 'Tap the buttons' : 'Mash any button';
  if (!pose) text = '';
  else if (!pose.alive) {
    if (room.phase === PHASE.PLAY) {
      const drop = touch ? 'tap Punch' : 'punch';
      text = state.players.get(me)?.cd > 0 ? 'You are out. Reloading…' : `You are out. Move to aim, then ${drop} to drop something on them.`;
    }
  } else if (pose.ko) text = `You are out cold! ${press} to come round.`;
  else if (pose.dizzy) text = 'Seeing stars! Get away until it passes.';
  else if (pose.held || (predictor.me?.grabbedBy && !pose.limp)) text = `${press} to wriggle free!`;
  else if (pose.hold0 === HOLD.LEDGE) text = 'Jump to climb up.';
  else if (pose.hoist > 0.5 && room.phase !== PHASE.ROUND_END) text = 'Let go of grab to throw.';
  else if (room.phase === PHASE.PLAY) {
    // Someone is out cold within reach: say what to do about it.
    const near = [...poses.values()].some((o) => o.alive && o.ko && o.id !== me && Math.hypot(o.pos[3] - pose.pos[3], o.pos[5] - pose.pos[5]) < 2);
    if (near) text = 'Out cold! Hold grab to lift them, then let go to throw.';
    else if (touch && room.round === 1) text = ['Tap Punch to jab. Hold it for a haymaker.', 'Knock them out, then hold Grab to lift them.', 'Jump, then Punch: a flying kick.'][Math.floor(clock / 4.5) % 3];
  }
  const h = $('#hint');
  if (h.textContent !== text) h.textContent = text;
}

paintHome();
askLobbies();

// ------------------------------------------------------------------------- loop

let last = performance.now();
function loop(ms) {
  requestAnimationFrame(loop);
  const real = Math.max(0, (ms - last) / 1000);
  last = ms;
  const dt = Math.min(real, 0.1);
  clock += dt;
  if (shoutUntil && clock > shoutUntil) shout('');
  if (session && room) frameGame(dt);
  else if (!session || document.body.dataset.screen === 'home') frameHome(dt);
  stage.update(dt, { snap: snapCamera });
  snapCamera = false;
  stage.render(real);
}

addEventListener('resize', () => stage.resize());

// Signs in the scenery are drawn with the page font, so have it ready first.
Promise.race([document.fonts.load('40px Bungee'), new Promise((r) => setTimeout(r, 1500))]).finally(() => {
  requestAnimationFrame((t) => {
    last = t;
    loop(t);
  });
  if (LOOKS.length <= STRIP) return;
  import('./render/portraits.js').then((m) => m.takePortraits((id, url) => {
    if (id < STRIP) return;
    portraits[id] = url;
    for (const i of document.querySelectorAll(`.face[data-look="${id}"]`)) i.style.backgroundImage = `url(${url})`;
  })).catch(() => {}); // plain colours are fine without them
});

// Handy when checking the game from the console or a test.
window.hotair = { stage, predictor, timeline, sound, get room() { return room; }, get me() { return me; }, get poses() { return poses; }, get session() { return session; }, input, THREE };
