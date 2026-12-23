// Plays many full matches with ten bots as fast as possible and checks that
// nothing breaks. node tools/soak.mjs [matches] [seed]
import { Room } from '../public/shared/room.js';
import { PHASE } from '../public/shared/constants.js';
const [matches = 4, seed = 1] = process.argv.slice(2).map(Number);
const rounds = [[], [], []]; let draws = 0; let ticks = 0; let worst = 0; const how = {}; let respawns = 0;
for (let i = 0; i < matches; i++) {
  const r = new Room('SOAK', { seed: seed * 1000 + i });
  const m = r.join({ send() {}, close() {} }, { name: 'Host' });
  while (r.addBot()); // the host never moves, so nine fight and one is easy prey
  r.receive(m, { t: 'start' });
  let from = 0; let phase = r.phase; let t = 0;
  while (r.phase !== PHASE.LOBBY && t < 60 * 3600) {
    const a = performance.now(); r.step(); const d = performance.now() - a; if (ticks > 2000) worst = Math.max(worst, d); ticks++; t++;
    for (const e of r.outbox) if (e.k === 'fall') { const k = e.by ? e.how : 'alone'; how[k] = (how[k] || 0) + 1; }
    for (const p of r.world.players) for (const q of p.parts) { if (!Number.isFinite(q.x + q.y + q.z)) throw new Error('not a number'); if (Math.abs(q.x) > 90 || q.y > 40) respawns++; }
    if (r.world.props.length > 20) throw new Error('props pile up');
    if (r.phase !== phase) { if (r.phase === PHASE.PLAY) from = t; if (phase === PHASE.PLAY) { rounds[r.describe().arena].push((t - from) / 60); if (!r.lastWinner) draws++; } phase = r.phase; }
  }
  if (r.phase !== PHASE.LOBBY) throw new Error('match never ended');
}
const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1]?.toFixed(0);
console.log(`matches ${matches}, rounds ${rounds.flat().length}, typical length ${rounds.map((r) => `${mid(r)}s (longest ${Math.max(...r).toFixed(0)}s)`).join(', ')}, draws ${draws}, flew too far ${respawns}, slowest step ${worst.toFixed(1)} ms`);
console.log('knocked out by', JSON.stringify(how));
