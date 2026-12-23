// Two ways to play with one interface: over the network, or against bots with
// the whole game running in this tab.

import { Room } from './shared/room.js';
import { encodeInput, decodeWorld } from './shared/protocol.js';

const store = {
  get: (k) => {
    try {
      return sessionStorage.getItem(k) || '';
    } catch {
      return '';
    }
  },
  set: (k, v) => {
    try {
      sessionStorage.setItem(k, v);
    } catch {
      /* private window */
    }
  },
};

export class Online {
  constructor(on) {
    this.on = on;
    this.closed = false;
    this.tries = 0;
    this.code = '';
    this.rtt = 0;
  }

  join({ code = '', name, look, hat, outfit }) {
    this.who = { name, look, hat, outfit };
    this.code = code;
    this.open();
  }

  open() {
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${this.code || 'new'}`;
    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'join', token: this.code ? store.get(`hotair:${this.code}`) : '', ...this.who }));
    };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      if (typeof e.data !== 'string') {
        this.on.state(decodeWorld(e.data));
        return;
      }
      const m = JSON.parse(e.data);
      if (m.t === 'hello') {
        this.tries = 0;
        this.known = true;
        this.code = m.code;
        store.set(`hotair:${m.code}`, m.token);
        clearInterval(this.pinger);
        this.pinger = setInterval(() => this.send({ t: 'ping', c: Math.round(performance.now()) }), 9000);
        // Some free hosts nod off unless they see plain web requests now and then.
        clearInterval(this.awake);
        this.awake = setInterval(() => fetch('healthz').catch(() => {}), 4 * 60 * 1000);
      } else if (m.t === 'pong') {
        this.rtt = performance.now() - m.c;
        return;
      } else if (m.t === 'no') {
        this.closed = true;
        ws.close();
      }
      this.on.message(m);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      clearInterval(this.pinger);
      if (this.closed) return;
      if (e.code === 4001) {
        this.closed = true;
        this.on.message({ t: 'no', why: 'elsewhere' });
        return;
      }
      this.tries++;
      if (this.tries > (this.known ? 9 : 3)) {
        this.closed = true;
        this.on.message({ t: 'no', why: this.known ? 'lost' : 'unreachable' });
        return;
      }
      if (this.known) this.on.message({ t: 'away' });
      setTimeout(() => !this.closed && this.open(), Math.min(3000, 300 * this.tries));
    };
  }

  input(i) {
    if (this.ws?.readyState === 1) this.ws.send(encodeInput(i));
  }

  send(m) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m));
  }

  update() {}

  leave() {
    this.closed = true;
    clearInterval(this.awake);
    this.send({ t: 'leave' });
    this.ws?.close();
  }
}

export class Practice {
  constructor(on) {
    this.on = on;
    this.rtt = 0;
    this.queue = [];
  }

  join({ name, look, hat, outfit, bots = 5 }) {
    this.room = new Room('SOLO');
    const conn = {
      send: (d) => {
        // Hand over a copy, exactly as a socket would.
        this.queue.push(typeof d === 'string' ? d : d.slice().buffer);
      },
      close() {},
    };
    this.me = this.room.join(conn, { name, look, hat, outfit });
    for (let i = 0; i < bots; i++) this.room.addBot();
    this.room.startMatch();
    this.flush();
  }

  flush() {
    const q = this.queue;
    this.queue = [];
    for (const d of q) {
      if (typeof d === 'string') this.on.message(JSON.parse(d));
      else this.on.state(decodeWorld(d));
    }
  }

  input(i) {
    this.room.input(this.me, new DataView(encodeInput(i)));
  }

  send(m) {
    this.room.receive(this.me, m);
    this.flush();
  }

  update(dt) {
    this.room.update(dt);
    this.flush();
  }

  leave() {
    this.room = null;
    this.update = () => {};
    this.input = () => {};
    this.send = () => {};
  }
}
