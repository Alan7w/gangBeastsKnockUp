import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import { createServer } from '../server/index.js';
import { decodeWorld, encodeInput } from '../public/shared/protocol.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function start(t, options) {
  const s = createServer({ dev: false, ...options });
  await new Promise((r) => s.server.listen(0, '127.0.0.1', r));
  const port = s.server.address().port;
  // Clean up even when a check fails, or the test run would never end.
  t.after(() => {
    for (const c of s.wss.clients) c.terminate();
    s.server.closeAllConnections();
    return new Promise((r) => s.server.close(r));
  });
  return { ...s, port };
}

function player(port, { code = 'new', ...join }) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?room=${encodeURIComponent(code)}`);
  ws.binaryType = 'arraybuffer';
  const p = { ws, json: [], states: 0, bytes: 0, last: null, closed: 0 };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', ...join })));
  ws.on('message', (d, bin) => {
    if (bin) {
      p.states++;
      p.bytes += d.byteLength;
      p.last = d;
    } else p.json.push(JSON.parse(d.toString()));
  });
  ws.on('close', (c) => (p.closed = c));
  p.say = (m) => ws.send(JSON.stringify(m));
  p.got = async (t, ms = 2000) => {
    for (let i = 0; i < ms / 10; i++) {
      const m = p.json.findLast((o) => o.t === t);
      if (m) return m;
      await wait(10);
    }
    throw new Error(`no ${t} message`);
  };
  return p;
}

function raw(port, path) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode, body, type: res.headers['content-type'] }));
    }).on('error', reject);
  });
}

test('serves the page, room links and libraries, and nothing else', async (t) => {
  const s = await start(t);
  for (const path of ['/', '/BKRT', '/bkrt']) {
    const r = await raw(s.port, path);
    assert.equal(r.status, 200);
    assert.match(r.body, /<title>Hot Air/);
  }
  for (const path of ['/main.js', '/shared/sim.js', '/vendor/three.module.js', '/vendor/bungee.woff2']) assert.equal((await raw(s.port, path)).status, 200, path);
  for (const path of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/server/index.js', '/shared/../../package.json', '/server/index.js', '/nothing-here', '/%']) {
    assert.notEqual((await raw(s.port, path)).status, 200, path);
  }
});

test('ten players share a room for real, and an eleventh is told it is full', async (t) => {
  const s = await start(t);
  const host = player(s.port, { name: 'Host' });
  const { code } = await host.got('hello');
  assert.match(code, /^[A-Z]{4}$/);
  const rest = Array.from({ length: 9 }, (_, i) => player(s.port, { code: code.toLowerCase(), name: `P${i}` }));
  await Promise.all(rest.map((p) => p.got('hello')));
  const late = player(s.port, { code, name: 'Late' });
  assert.equal((await late.got('no')).why, 'full');

  host.say({ t: 'start' });
  const all = [host, ...rest];
  let seq = 0;
  const keys = setInterval(() => {
    seq++;
    all.forEach((p, i) => p.ws.send(encodeInput({ seq, x: Math.sin(seq / 30 + i), z: Math.cos(seq / 25 + i), held: 0, pressed: seq % 20 === 0 ? 2 : 0 })));
  }, 16);
  await wait(3600);
  const from = all.map((p) => [p.states, p.bytes]);
  await wait(2000);
  clearInterval(keys);
  all.forEach((p, i) => {
    const rate = (p.states - from[i][0]) / 2;
    assert.ok(rate > 26 && rate < 34, `player ${i} got ${rate} states a second`);
    const kb = (p.bytes - from[i][1]) / 2 / 1024;
    assert.ok(kb < 32, `player ${i} used ${kb.toFixed(1)} KB a second`);
  });
  // Everyone is looking at the same world.
  const worlds = all.map((p) => decodeWorld(p.last));
  assert.equal(new Set(worlds.map((w) => w.players.size)).size, 1);
  assert.ok(Math.max(...worlds.map((w) => w.tick)) - Math.min(...worlds.map((w) => w.tick)) <= 4);
});

test('coming back with your token returns your seat', async (t) => {
  const s = await start(t);
  const a = player(s.port, { name: 'Ana' });
  const h = await a.got('hello');
  const b = player(s.port, { code: h.code, name: 'Ben' });
  await b.got('hello');
  a.ws.terminate();
  await wait(100);
  const again = player(s.port, { code: h.code, token: h.token, name: 'Ana' });
  assert.equal((await again.got('hello')).id, h.id);
});

test('open lobbies are listed, private ones only answer to their code', async (t) => {
  const s = await start(t);
  const list = async (q = '') => JSON.parse((await raw(s.port, `/lobbies${q}`)).body);
  assert.deepEqual(await list(), []);
  const a = player(s.port, { name: 'Ana' });
  const { code } = await a.got('hello');
  assert.deepEqual(await list(), [{ code, host: 'Ana', people: 1, seats: 10, playing: false, open: true }]);
  a.say({ t: 'open', v: false });
  await wait(60);
  assert.deepEqual(await list(), []);
  assert.equal((await list(`?code=${code.toLowerCase()}`))[0].host, 'Ana');
});

test('garbage does not upset it', async (t) => {
  const s = await start(t);
  const a = player(s.port, { name: 'Ana' });
  await a.got('hello');
  for (const junk of ['', 'null', '[]', '{', '{"t":"start","n":{}}', '{"t":"look","n":1e9}', '{"t":"need","n":"3"}', '5']) a.ws.send(junk);
  a.ws.send(Buffer.from([2, 0]));
  a.ws.send(Buffer.alloc(900, 255));
  const states = a.states;
  await wait(250);
  assert.ok(a.states > states, 'still playing');
  const bad = player(s.port, { code: 'no!', name: 'x' });
  assert.equal((await bad.got('no')).why, 'code');
  const huge = player(s.port, { name: 'x' });
  await huge.got('hello');
  huge.ws.send('x'.repeat(5000));
  await wait(150);
  assert.ok(huge.closed, 'oversized messages end that connection only');
  assert.equal(a.ws.readyState, WebSocket.OPEN);
});

test('empty rooms are cleared away', async (t) => {
  const s = await start(t, { emptySeconds: 0.2 });
  const a = player(s.port, { name: 'Ana' });
  await a.got('hello');
  assert.equal(s.rooms.size, 1);
  a.ws.close();
  await wait(500);
  assert.equal(s.rooms.size, 0);
});
