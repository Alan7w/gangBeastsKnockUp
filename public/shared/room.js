// One room: who is in it, whose round it is, who won. It knows nothing about
// sockets. A "connection" is any object with send(data) and close(code), so the
// server and in-browser practice mode use the same class.

import {
  DT, SNAPSHOT_EVERY, MAX_PLAYERS, BTN, PHASE, PHASE_TIME, LOOKS, HATS, OUTFITS, BOT_NAMES, GHOST, HIPS,
} from './constants.js';
import { ARENAS } from './arenas.js';
import { World, GROUP, makeRng } from './sim.js';
import { makeBrain, think } from './bots.js';
import { encodeWorld, withSelf, decodeInput } from './protocol.js';

const LOBBY_ARENA = 0;
const REJOIN_SECONDS = 20;
const QUIET_SECONDS = 15 * 60; // an abandoned lobby closes itself
const STILL = { x: 0, z: 0, held: 0 };

export function cleanName(name) {
  const s = String(name ?? '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, 14).join('') || 'Player';
}

const pick = (n, list) => (Number.isInteger(n) && n >= 0 && n < list.length ? n : 0);

export class Room {
  constructor(code, { seed = (Math.random() * 2 ** 31) | 0, token = () => Math.random().toString(36).slice(2) } = {}) {
    this.code = code;
    this.rng = makeRng(seed);
    this.makeToken = token;
    this.members = [];
    this.hostId = 0;
    this.need = 3; // round wins to take the match
    this.round = 0;
    this.acc = 0;
    this.outbox = [];
    this.emptyFor = 0;
    this.quietFor = 0;
    this.open = true; // shown in the list of open lobbies
    this.onCard = null; // called when that listing changes
    this.lastWinner = 0;
    this.toLobby();
  }

  get humans() {
    return this.members.filter((m) => !m.bot && m.conn);
  }

  // ------------------------------------------------------------------ members

  join(conn, { name, look, hat, outfit, token } = {}) {
    const back = token && this.members.find((m) => !m.bot && m.token === token);
    if (back) {
      const old = back.conn;
      back.conn = conn;
      back.gone = 0;
      if (old && old !== conn) old.close?.(4001);
      this.welcome(back);
      this.tellAll();
      return back;
    }
    if (this.members.length >= MAX_PLAYERS) {
      // A person always beats a bot to a seat.
      const bot = this.members.findLast((m) => m.bot);
      if (!bot) return null;
      this.remove(bot);
    }
    const m = this.addMember(cleanName(name), look);
    m.hat = pick(hat, HATS);
    m.outfit = pick(outfit, OUTFITS);
    m.conn = conn;
    m.token = this.makeToken();
    if (!this.member(this.hostId)?.conn) this.hostId = m.id;
    this.welcome(m);
    this.tellAll();
    return m;
  }

  addMember(name, look) {
    let id = 1;
    while (this.members.some((m) => m.id === id)) id++;
    const used = new Set(this.members.map((m) => m.look));
    if (!Number.isInteger(look) || look < 0 || look >= LOOKS.length || used.has(look)) {
      const free = LOOKS.map((_, i) => i).filter((i) => !used.has(i));
      look = free[Math.floor(this.rng() * free.length)] ?? 0;
    }
    let unique = name;
    for (let n = 2; this.members.some((m) => m.name === unique); n++) unique = `${Array.from(name).slice(0, 12).join('')} ${n}`;
    const m = {
      id, name: unique, look, hat: 0, outfit: 0, wins: 0, bot: false, brain: null, conn: null, token: '', gone: 0,
      queue: [], ack: 0, heard: 0, hold: 0, spare: Infinity, spareT: 0, idle: 0, input: STILL,
      ghost: { x: 0, z: 0, cd: 0 },
    };
    this.members.push(m);
    if (this.phase === PHASE.LOBBY) this.world.addPlayer(id);
    return m;
  }

  addBot() {
    if (this.members.length >= MAX_PLAYERS) return false;
    const used = new Set(this.members.map((m) => m.name));
    const free = BOT_NAMES.filter((n) => !used.has(n));
    const m = this.addMember(free[Math.floor(this.rng() * free.length)] || 'Bot', -1);
    m.bot = true;
    m.brain = makeBrain(this.rng);
    // Most bots raid the storeroom.
    if (this.rng() < 0.7) m.hat = 1 + Math.floor(this.rng() * (HATS.length - 1));
    if (this.rng() < 0.6) m.outfit = 1 + Math.floor(this.rng() * (OUTFITS.length - 1));
    return true;
  }

  remove(m) {
    this.members = this.members.filter((o) => o !== m);
    this.world.removePlayer(m.id);
    if (this.hostId === m.id) this.hostId = (this.members.find((o) => o.conn) || this.members.find((o) => !o.bot))?.id || 0;
  }

  // The connection dropped. Keep the seat for a while in case it comes back.
  drop(m, conn) {
    if (m.conn !== conn) return;
    m.conn = null;
    m.input = STILL;
    m.gone = 0;
    if (this.hostId === m.id) {
      const next = this.members.find((o) => o.conn);
      if (next) this.hostId = next.id;
    }
    this.tellAll();
  }

  // They pressed Leave.
  quit(m) {
    m.conn = null;
    this.remove(m);
    this.tellAll();
  }

  member(id) {
    return this.members.find((m) => m.id === id);
  }

  // ----------------------------------------------------------------- messages

  receive(m, msg) {
    const host = m.id === this.hostId;
    switch (msg.t) {
      case 'start':
        if (host && this.phase === PHASE.LOBBY && this.members.length >= 2) this.startMatch();
        break;
      case 'addBot':
        if (host && this.phase === PHASE.LOBBY && this.addBot()) this.tellAll();
        break;
      case 'removeBot': {
        const bot = this.members.findLast((o) => o.bot);
        if (host && this.phase === PHASE.LOBBY && bot) {
          this.remove(bot);
          this.tellAll();
        }
        break;
      }
      case 'need':
        if (host && this.phase === PHASE.LOBBY && [1, 2, 3, 5].includes(msg.n)) {
          this.need = msg.n;
          this.tellAll();
        }
        break;
      case 'look': {
        if (this.phase !== PHASE.LOBBY) break;
        const n = msg.n;
        if (Number.isInteger(n) && n >= 0 && n < LOOKS.length && !this.members.some((o) => o.look === n)) m.look = n;
        m.hat = pick(msg.hat, HATS);
        m.outfit = pick(msg.outfit, OUTFITS);
        this.tellAll();
        break;
      }
      case 'open':
        if (host) {
          this.open = !!msg.v;
          this.tellAll();
        }
        break;
      case 'lobby':
        if (host && this.phase !== PHASE.LOBBY) this.toLobby();
        break;
      case 'ping':
        this.send(m, { t: 'pong', c: msg.c });
        break;
      default:
    }
  }

  // Players only write when something changes: "from tick seq on, this is what I
  // am pressing". Between messages we carry on as if nothing changed, counting
  // their ticks for them. ack is the last of their ticks we have played.
  input(m, view) {
    const i = decodeInput(view);
    if (!i || (m.heard && i.seq <= m.heard)) return;
    if (!m.heard || i.seq > m.ack + 600) {
      m.ack = i.seq - 1;
      m.queue = [];
      m.hold = 0;
    }
    m.heard = i.seq;
    m.queue.push(i);
    if (m.queue.length > 60) m.queue.shift();
    // Late: we had already played past it, so wait that long before counting on.
    if (i.seq <= m.ack) m.hold = Math.min(30, Math.max(m.hold, m.ack - i.seq + 1));
    else m.spare = Math.min(m.spare, i.seq - m.ack - 1);
    if (i.x || i.z || i.held || i.pressed) this.quietFor = 0;
  }

  send(m, data) {
    m.conn?.send(typeof data === 'object' && !(data instanceof Uint8Array) ? JSON.stringify(data) : data);
  }

  broadcast(data) {
    const s = JSON.stringify(data);
    for (const m of this.members) m.conn?.send(s);
  }

  welcome(m) {
    Object.assign(m, { ack: 0, heard: 0, hold: 0, queue: [], input: STILL, idle: 0, spare: Infinity });
    this.quietFor = 0;
    this.send(m, { t: 'hello', id: m.id, token: m.token, code: this.code });
  }

  tellAll() {
    this.flushEvents();
    this.broadcast(this.describe());
    this.onCard?.();
  }

  // The line shown in the list of lobbies.
  card() {
    const host = this.member(this.hostId);
    return { code: this.code, host: host?.name || '', people: this.humans.length, seats: MAX_PLAYERS, playing: this.phase !== PHASE.LOBBY, open: this.open };
  }

  describe() {
    return {
      t: 'room',
      code: this.code,
      phase: this.phase,
      arena: ARENAS.indexOf(this.world.arena),
      round: this.round,
      need: this.need,
      host: this.hostId,
      open: this.open,
      winner: this.lastWinner,
      players: this.members.map((m) => ({
        id: m.id, name: m.name, look: m.look, hat: m.hat, outfit: m.outfit, wins: m.wins, bot: m.bot, here: m.bot || !!m.conn,
      })),
    };
  }

  // ------------------------------------------------------------------- phases

  setPhase(phase, timer = 0) {
    this.phase = phase;
    this.timer = timer;
  }

  newWorld(arena, forever) {
    const old = this.world;
    this.world = new World(arena, { seed: (this.rng() * 2 ** 31) | 0, forever });
    this.world.tick = old ? old.tick : 0; // the clock never runs backwards for players
    const seats = this.world.arena.spawns.map((_, i) => i);
    for (let i = seats.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [seats[i], seats[j]] = [seats[j], seats[i]];
    }
    this.members.forEach((m, i) => {
      this.world.addPlayer(m.id, this.world.spawnSpot(seats[i]));
      m.ghost = { x: 0, z: 0, cd: 1 };
    });
  }

  toLobby() {
    this.setPhase(PHASE.LOBBY);
    this.round = 0;
    this.lastWinner = 0;
    for (const m of this.members) m.wins = 0;
    this.newWorld(LOBBY_ARENA, true);
    this.tellAll();
  }

  startMatch() {
    this.round = 0;
    for (const m of this.members) m.wins = 0;
    this.nextRound();
  }

  nextRound() {
    this.round++;
    this.lastWinner = 0;
    this.newWorld((this.round - 1) % ARENAS.length, false);
    this.world.frozen = true;
    this.setPhase(PHASE.COUNTDOWN, PHASE_TIME.countdown);
    this.tellAll();
  }

  endRound(winner) {
    this.lastWinner = winner ? winner.id : 0;
    if (winner) winner.wins++;
    // Let the winner celebrate on whatever floor is left.
    this.world.forever = true;
    for (const g of this.world.groups) if (g.state === GROUP.SHAKE) g.state = GROUP.OK;
    const done = winner && winner.wins >= this.need;
    this.setPhase(done ? PHASE.MATCH_END : PHASE.ROUND_END, done ? PHASE_TIME.matchEnd : PHASE_TIME.roundEnd);
    this.tellAll();
  }

  stepPhase() {
    if (this.timer > 0) this.timer = Math.max(0, this.timer - DT);
    switch (this.phase) {
      case PHASE.COUNTDOWN:
        if (this.timer <= 0) {
          this.world.frozen = false;
          this.setPhase(PHASE.PLAY);
          this.tellAll();
        }
        break;
      case PHASE.PLAY: {
        const alive = this.members.filter((m) => this.world.player(m.id)?.alive);
        if (alive.length <= 1) this.endRound(alive[0]);
        // Only bots left fighting: hurry the floor along for the people watching.
        else if (!alive.some((m) => !m.bot && m.conn)) this.world.clock += DT * 2;
        break;
      }
      case PHASE.ROUND_END:
        if (this.timer <= 0) {
          if (this.members.length < 2) this.toLobby();
          else this.nextRound();
        }
        break;
      case PHASE.MATCH_END:
        if (this.timer <= 0) this.toLobby();
        break;
      default:
    }
  }

  // -------------------------------------------------------------------- ticks

  update(seconds) {
    this.quietFor += seconds;
    if (this.quietFor > QUIET_SECONDS) {
      for (const m of this.humans) {
        this.send(m, { t: 'no', why: 'quiet' });
        m.conn.close?.(4002);
        this.quit(m);
      }
      this.quietFor = 0;
      return;
    }
    this.acc = Math.min(this.acc + seconds, 0.25);
    while (this.acc >= DT) {
      this.acc -= DT;
      this.step();
    }
  }

  step() {
    this.stepPhase();
    const w = this.world;
    for (const m of this.members) {
      if (!m.bot && !m.conn) {
        m.gone += DT;
        if (m.gone > REJOIN_SECONDS) {
          this.remove(m);
          this.tellAll();
          continue;
        }
      }
      const p = w.player(m.id);
      if (m.bot) {
        if (p?.alive) {
          if (this.phase === PHASE.ROUND_END || this.phase === PHASE.MATCH_END) this.celebrate(p);
          else think(w, p, m.brain, DT);
        } else this.botGhost(m);
      } else this.takeInput(m, p);
      if (!p?.alive && this.phase === PHASE.PLAY) this.stepGhost(m);
    }
    w.step();
    if (w.events.length) {
      this.outbox.push(...w.events);
      w.events = [];
    }
    if (w.tick % SNAPSHOT_EVERY === 0) {
      this.flushEvents();
      this.sendState();
    }
  }

  takeInput(m, p) {
    let pressed = 0;
    if (m.hold > 0) m.hold--;
    else if (m.heard) m.ack++;
    // Messages that always arrive with time to spare mean needless delay. Trim it.
    m.spareT += DT;
    if (m.spareT > 2) {
      if (m.spare > 1 && m.spare < 60) m.ack += m.spare - 1;
      m.spare = Infinity;
      m.spareT = 0;
    }
    while (m.queue.length && m.queue[0].seq <= m.ack) {
      const i = m.queue.shift();
      m.input = i;
      pressed |= i.pressed;
      m.idle = 0;
    }
    m.idle += DT;
    if (m.idle > 1) m.input = STILL; // gone quiet: let go of everything
    m.pressed = pressed;
    if (!p) return;
    p.input.x = m.input.x;
    p.input.z = m.input.z;
    p.input.held = m.input.held;
    p.input.pressed |= pressed;
  }

  celebrate(p) {
    p.input.x = p.input.z = 0;
    p.input.held = BTN.DANCE;
  }

  // Knocked out: float above the arena and drop junk on the others.
  stepGhost(m) {
    const g = m.ghost;
    const b = this.world.arena.bounds;
    g.cd = Math.max(0, g.cd - DT);
    g.x = Math.max(-b.x, Math.min(b.x, g.x + m.input.x * GHOST.speed * DT));
    g.z = Math.max(-b.z, Math.min(b.z, g.z + m.input.z * GHOST.speed * DT));
    if (!m.pressed || !(m.pressed & (BTN.PUNCH | BTN.JUMP | BTN.GRAB)) || g.cd > 0) return;
    if (this.world.props.length >= GHOST.maxProps) return;
    const kinds = this.world.arena.drops;
    this.world.addProp(kinds[Math.floor(this.rng() * kinds.length)], g.x, GHOST.dropHeight, g.z, { y: -7, owner: m.id });
    g.cd = GHOST.cooldown;
    this.outbox.push({ k: 'lob', id: m.id, x: g.x, z: g.z });
  }

  botGhost(m) {
    m.pressed = 0;
    const target = this.world.players.find((p) => p.alive && p.id !== m.id);
    if (!target) return;
    const h = target.parts[HIPS];
    const dx = h.x - m.ghost.x;
    const dz = h.z - m.ghost.z;
    const d = Math.hypot(dx, dz);
    m.input = d > 0.4 ? { x: (dx / d) * 0.6, z: (dz / d) * 0.6, held: 0 } : STILL;
    if (d < 1 && this.rng() < DT * 0.35) m.pressed = BTN.PUNCH;
  }

  flushEvents() {
    if (!this.outbox.length) return;
    const e = this.outbox.map((ev) => {
      const o = { ...ev };
      for (const k of ['x', 'y', 'z']) if (typeof o[k] === 'number') o[k] = Math.round(o[k] * 100) / 100;
      return o;
    });
    this.outbox = [];
    this.broadcast({ t: 'ev', at: this.world.tick, e });
  }

  sendState() {
    const w = this.world;
    const bodies = this.members.map((m) => ({ id: m.id, p: w.player(m.id), ghost: m.ghost }));
    const shared = encodeWorld(w, this.phase, this.timer, bodies);
    for (let i = 0; i < this.members.length; i++) {
      const m = this.members[i];
      if (m.conn && !m.conn.choked?.()) m.conn.send(withSelf(shared, bodies[i].p, m.ack));
    }
  }
}
