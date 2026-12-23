// The Cloudflare version of the server. Pages come from their network, each lobby
// is one Durable Object running the same Room as everywhere else, and one more
// object keeps the list of open lobbies.

import { DurableObject } from 'cloudflare:workers';
import { Room } from '../public/shared/room.js';
import { CODE_LETTERS, ROOM_CODE } from '../public/shared/constants.js';
import { seat, randomCode } from '../server/seat.js';

const below = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const token = () => crypto.randomUUID().replaceAll('-', '');
const LISTED_FOR = 150_000; // a listing nobody refreshes disappears after this long

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      if (request.headers.get('upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      const code = (url.searchParams.get('room') || 'new').toUpperCase();
      if (code !== 'NEW') {
        if (!ROOM_CODE.test(code)) return refuse('code');
        return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request(`https://room/?code=${code}`, request));
      }
      for (let i = 0; i < 5; i++) {
        const fresh = randomCode(CODE_LETTERS, below);
        const res = await env.ROOMS.get(env.ROOMS.idFromName(fresh)).fetch(new Request(`https://room/?code=${fresh}&fresh=1`, request));
        if (res.status !== 409) return res;
      }
      return refuse('busy');
    }

    if (url.pathname === '/lobbies') {
      const code = url.searchParams.get('code')?.toUpperCase() || '';
      const cards = await env.LIST.get(env.LIST.idFromName('all')).read(code);
      return Response.json(cards, { headers: { 'cache-control': 'no-store' } });
    }

    if (url.pathname === '/healthz') return Response.json({ ok: true });

    // The front page and room links such as /BKRT are the same page.
    if (url.pathname === '/' || ROOM_CODE.test(url.pathname.slice(1).toUpperCase())) {
      const page = await env.ASSETS.fetch(new Request(new URL('/', url), request));
      if (!page.ok || !page.body) return page;
      // Link previews need the picture's full address.
      return new HTMLRewriter().on('meta[property="og:image"]', {
        element: (e) => {
          e.setAttribute('content', `${url.origin}/card.jpg`);
        },
      }).transform(page);
    }
    return env.ASSETS.fetch(request);
  },
};

// Say no over the socket itself, so the page can explain why.
function refuse(why) {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.send(JSON.stringify({ t: 'no', why }));
  server.close(1000);
  return new Response(null, { status: 101, webSocket: client });
}

export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
    this.loop = null;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const code = url.searchParams.get('code');
    if (url.searchParams.has('fresh') && this.room?.humans.length) return new Response('Taken', { status: 409 });

    const [client, server] = Object.values(new WebSocketPair());
    server.binaryType = 'arraybuffer';
    server.accept();
    this.start(code);
    let open = true;
    const conn = {
      send: (data) => {
        if (!open) return;
        try {
          server.send(data);
        } catch {
          open = false;
        }
      },
      close: (reason) => {
        try {
          server.close(reason);
        } catch {
          /* already gone */
        }
      },
    };
    const player = seat(this.room, conn);
    server.addEventListener('message', (e) => {
      if (typeof e.data === 'string') player.text(e.data);
      else player.binary(new DataView(e.data));
    });
    const bye = () => {
      open = false;
      player.closed();
    };
    server.addEventListener('close', bye);
    server.addEventListener('error', bye);
    return new Response(null, { status: 101, webSocket: client });
  }

  start(code) {
    if (this.room) return;
    this.room = new Room(code, { token, seed: below(2 ** 31) });
    this.room.onCard = () => {
      this.stale = true;
    };
    let last = Date.now();
    let empty = 0;
    let listed = 0;
    this.loop = setInterval(() => {
      const now = Date.now();
      const dt = (now - last) / 1000;
      last = now;
      if (this.room.humans.length) {
        empty = 0;
        this.room.update(dt);
      } else {
        empty += dt;
        if (empty > 30) {
          clearInterval(this.loop);
          this.room = null;
          this.tell({ code, people: 0 });
          return;
        }
      }
      // Tell the list about changes, at most once a second, and now and then regardless.
      if ((this.stale && now - listed > 1000) || now - listed > LISTED_FOR / 2) {
        this.stale = false;
        listed = now;
        this.tell(this.room.card());
      }
    }, 1000 / 60);
  }

  tell(card) {
    this.ctx.waitUntil(this.env.LIST.get(this.env.LIST.idFromName('all')).write(card).catch(() => {}));
  }
}

export class LobbyList extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS lobby (code TEXT PRIMARY KEY, card TEXT, at INTEGER)');
  }

  write(card) {
    const { sql } = this.ctx.storage;
    if (!card.people) sql.exec('DELETE FROM lobby WHERE code = ?', card.code);
    else sql.exec('INSERT OR REPLACE INTO lobby VALUES (?, ?, ?)', card.code, JSON.stringify(card), Date.now());
  }

  // One lobby by its code, listed or not. Otherwise every open one, waiting ones first.
  read(code) {
    const { sql } = this.ctx.storage;
    sql.exec('DELETE FROM lobby WHERE at < ?', Date.now() - LISTED_FOR);
    const cards = sql.exec('SELECT card FROM lobby').toArray().map((r) => JSON.parse(r.card));
    if (code) return cards.filter((c) => c.code === code);
    return cards.filter((c) => c.open && c.people < c.seats).sort((a, b) => a.playing - b.playing || b.people - a.people).slice(0, 20);
  }
}
