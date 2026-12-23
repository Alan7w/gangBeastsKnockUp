// Serves the game and runs the rooms. One process, no database.
//   npm start            then open http://localhost:3000
//   PORT=8080 npm start  to use another port

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomInt } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from '../public/shared/room.js';
import { CODE_LETTERS, ROOM_CODE } from '../public/shared/constants.js';
import { seat, randomCode } from './seat.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const MODULES = path.join(ROOT, 'node_modules');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

// Library files the page needs, straight from node_modules.
const VENDOR = {
  '/vendor/three.module.js': 'three/build/three.module.js',
  '/vendor/three.core.js': 'three/build/three.core.js',
  '/vendor/bungee.woff2': '@fontsource/bungee/files/bungee-latin-400-normal.woff2',
  '/vendor/barlow-500.woff2': '@fontsource/barlow-condensed/files/barlow-condensed-latin-500-normal.woff2',
  '/vendor/barlow-700.woff2': '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2',
};

export function createServer({ maxRooms = 200, emptySeconds = 30, dev = process.env.NODE_ENV !== 'production' } = {}) {
  const rooms = new Map();
  const cache = new Map();

  async function load(url) {
    if (!dev && cache.has(url)) return cache.get(url);
    let file;
    if (VENDOR[url]) file = path.join(MODULES, VENDOR[url]);
    else {
      file = path.normalize(path.join(PUBLIC, url));
      if (!file.startsWith(PUBLIC + path.sep)) return null;
    }
    const type = TYPES[path.extname(file)];
    if (!type) return null;
    try {
      const body = await readFile(file);
      const zipped = /woff2|png|jpg|webp/.test(file) ? null : gzipSync(body);
      const hit = { body, zipped, type, vendor: !!VENDOR[url] };
      cache.set(url, hit);
      return hit;
    } catch {
      return null;
    }
  }

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    if (url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    if (url === '/lobbies') {
      // ?code=BKRT asks about one lobby, listed or not. Otherwise: every open one.
      const code = new URL(req.url, 'http://x').searchParams.get('code')?.toUpperCase();
      const cards = [...rooms.values()].filter((r) => r.humans.length).map((r) => r.card());
      const body = code ? cards.filter((c) => c.code === code) : cards.filter((c) => c.open && c.people < c.seats).sort((a, b) => a.playing - b.playing || b.people - a.people).slice(0, 20);
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
      return;
    }
    // A room link is just the site address plus the code: /BKRT
    if (url === '/' || ROOM_CODE.test(url.slice(1).toUpperCase())) url = '/index.html';
    const hit = await load(url);
    if (!hit) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    let zip = hit.zipped && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    let body = zip ? hit.zipped : hit.body;
    if (url === '/index.html') {
      // Link previews need the picture's full address.
      const host = req.headers['x-forwarded-host'] || req.headers.host || '';
      if (/^[\w.:-]+$/.test(host)) {
        const scheme = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
        body = Buffer.from(hit.body.toString().replace('content="card.jpg"', `content="${scheme}://${host}/card.jpg"`));
        zip = false;
      }
    }
    res.writeHead(200, {
      'content-type': hit.type,
      'content-length': body.length,
      'cache-control': hit.vendor ? 'public, max-age=86400' : 'no-cache',
      'x-content-type-options': 'nosniff',
      vary: 'accept-encoding',
      ...(zip ? { 'content-encoding': 'gzip' } : {}),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  });

  // ------------------------------------------------------------------- rooms

  const token = () => randomBytes(12).toString('hex');

  function newCode() {
    for (;;) {
      const code = randomCode(CODE_LETTERS, randomInt);
      if (!rooms.has(code)) return code;
    }
  }

  function openRoom(code) {
    const room = new Room(code, { token, seed: randomInt(2 ** 31) });
    rooms.set(code, room);
    return room;
  }

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024, perMessageDeflate: false });

  wss.on('connection', (ws, req) => {
    ws.binaryType = 'nodebuffer';
    ws.alive = true;
    ws.on('pong', () => {
      ws.alive = true;
    });
    ws.on('error', () => {});
    const conn = {
      send: (data) => {
        if (ws.readyState === ws.OPEN) ws.send(data);
      },
      close: (code) => ws.close(code),
      choked: () => ws.bufferedAmount > 48 * 1024, // slow line: skip states so it catches up
    };
    const refuse = (why) => {
      conn.send(JSON.stringify({ t: 'no', why }));
      ws.close(1000);
    };
    let code = (new URL(req.url, 'http://x').searchParams.get('room') || 'new').toUpperCase();
    if (code === 'NEW') code = newCode();
    if (!ROOM_CODE.test(code)) return refuse('code');
    if (!rooms.has(code) && rooms.size >= maxRooms) return refuse('busy');
    const player = seat(rooms.get(code) || openRoom(code), conn);
    ws.on('message', (data, binary) => {
      if (binary) player.binary(new DataView(data.buffer, data.byteOffset, data.byteLength));
      else player.text(data.toString());
    });
    ws.on('close', () => player.closed());
  });

  // ------------------------------------------------------------------- clocks

  let last = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;
    for (const [code, room] of rooms) {
      if (room.humans.length) {
        room.emptyFor = 0;
        room.update(dt);
      } else {
        room.emptyFor += dt;
        if (room.emptyFor > emptySeconds) rooms.delete(code);
      }
    }
  }, 1000 / 120);

  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) {
        ws.terminate();
        continue;
      }
      ws.alive = false;
      ws.ping();
    }
  }, 8000);

  server.on('close', () => {
    clearInterval(loop);
    clearInterval(beat);
  });

  return { server, rooms, wss };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const { server, wss } = createServer();
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Try: PORT=${port + 1} npm start` : e.message);
    process.exit(1);
  });
  server.listen(port, () => {
    console.log(`\nHot Air is running.\n\n  On this computer:   http://localhost:${port}`);
    for (const list of Object.values(networkInterfaces())) {
      for (const n of list) if (n.family === 'IPv4' && !n.internal) console.log(`  On the same Wi-Fi:  http://${n.address}:${port}`);
    }
    console.log('\nTo play over the internet, see "Play with friends" in README.md.\n');
  });
  const stop = () => {
    for (const ws of wss.clients) ws.close(1001);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
