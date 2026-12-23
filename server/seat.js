// One connected player, from hello to goodbye. Shared by the Node server and the
// Cloudflare one, which only differ in how a socket is made.
//
// conn: { send(data), close(code), choked?() }

export function seat(room, conn) {
  let member = null;
  let budget = 40; // text messages allowed right now; refills at 20 a second
  let refill = Date.now();
  const hurry = setTimeout(() => !member && conn.close(4000), 10_000);

  return {
    text(data) {
      const now = Date.now();
      budget = Math.min(40, budget + ((now - refill) / 1000) * 20);
      refill = now;
      if (budget < 1 || data.length > 1000) return;
      budget--;
      let msg;
      try {
        msg = JSON.parse(data);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (member) {
        if (msg.t === 'leave') {
          room.quit(member);
          member = null;
          conn.close(1000);
        } else room.receive(member, msg);
        return;
      }
      if (msg.t !== 'join') return;
      member = room.join(conn, {
        name: msg.name, look: msg.look, hat: msg.hat, outfit: msg.outfit, token: typeof msg.token === 'string' ? msg.token : '',
      });
      clearTimeout(hurry);
      if (!member) {
        conn.send(JSON.stringify({ t: 'no', why: 'full' }));
        conn.close(1000);
      }
    },

    binary(view) {
      if (member) room.input(member, view);
    },

    closed() {
      clearTimeout(hurry);
      if (member) room.drop(member, conn);
      member = null;
    },
  };
}

export function randomCode(letters, below) {
  let code = '';
  for (let i = 0; i < 4; i++) code += letters[below(letters.length)];
  return code;
}
