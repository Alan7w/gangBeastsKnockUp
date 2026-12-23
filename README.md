# Hot Air

A floppy physics brawler for up to 10 people, played in the browser. You are an inflatable shop mascot that got loose: a donut, a cactus, a burger, a very tired pillow. Raid the storeroom for a costume, then punch, headbutt, lift, and throw everyone else off. Last one standing wins the round.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
```

```bash
npm start
```

Open http://localhost:3000. People on the same Wi-Fi can use the second address it prints.

## Put it online

Once it is online, you share one address. Anyone who opens it can play vs bots, host a lobby, or join one. No installs, no sign-ups.

**Cloudflare (recommended).** Free to start, and it never sleeps. Pick one way:

- *From GitHub.* Put this folder in a GitHub repository. In the [Cloudflare dashboard](https://dash.cloudflare.com), open Workers, choose Create application, connect the repository, and select Save and Deploy. Every change you push goes live by itself.
- *From your computer.* In this folder:

```bash
npm install
```

```bash
npx wrangler login
```

```bash
npx wrangler deploy
```

Either way you get an address ending in `workers.dev`. Playing vs bots costs nothing, because it runs in the visitor's browser. Lobbies count towards a free [daily allowance](https://developers.cloudflare.com/durable-objects/platform/pricing/) of 100,000 requests. The game sends few messages to make that last, but a long evening with a full lobby could use it up. It resets at midnight UTC, and visitors can still play bots until then. The paid plan removes that worry.

**Tonight, from your own computer.** With `npm start` running, open a second terminal and start a [quick tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). Install `cloudflared` first; no account is needed. The address works until you stop it.

```bash
cloudflared tunnel --url http://localhost:3000
```

**Anywhere else.** Any host that runs Node or Docker and allows WebSockets works. `render.yaml` has settings for [Render](https://render.com), whose free plan sleeps after 15 quiet minutes and takes about a minute to wake.

Lobbies live in memory, so restarting the server ends any match in progress.

## Controls

| | Keyboard and mouse | Gamepad | Phone |
|---|---|---|---|
| Move | WASD or arrows | Left stick | Left thumb |
| Jump | Space | A | Jump |
| Punch (hold for a haymaker) | J or left click | X | Punch |
| Grab (hold) | K, Shift or right click | B or right trigger | Grab |
| Dance (hold) | E | Y | Dance |

- Keep holding punch and you wind up a haymaker. Two or three clean ones knock anyone out. Getting hit spoils it.
- A quick flurry of hits makes someone dizzy: slow, wandering, and easy to finish.
- Out cold means just that, for about four seconds. Hold grab to lift them, carry them to the edge, and let go. If it is you, mash buttons to come round.
- Jump, then punch: a flying kick. You always end up on the floor after one.
- Punch while holding someone: a headbutt.
- Keep holding grab to lift. Let go to throw.
- Fall past an edge while holding grab and you catch it. Jump climbs back up.
- Air is your health. Low on air, you fly further and get lifted faster. At zero you are knocked out.
- Knocked out? Move to aim, then punch to drop things on the others.

## Change things

- `public/shared/constants.js`: speeds, damage, timings, colours, bot names.
- `public/shared/arenas.js`: the three arenas, as plain data.
- `public/shared/sim.js`: physics and moves. `room.js`: rounds and scoring. `bots.js`: computer players.
- `public/render/mascots.js`: the ten mascots. `wardrobe.js`: hats and outfits. To add one, add its name to `HATS` or `OUTFITS` in `constants.js` and its shape in the same position here.
- `public/render/`: everything else you see. `public/audio.js`: every sound, made in code.

The server runs the real game: `server/` for Node, `worker/` for Cloudflare, both using the same `room.js`. Each browser also runs the same physics for its own fighter, so your moves show at once even on a slow line (`public/predict.js`).

```bash
npm test
```

```bash
node tools/soak.mjs
```

The second one plays whole matches with nine bots and reports round lengths. `node tools/build-solo.mjs` makes a practice-only version in `dist/solo` for any static host.

Built with [three.js](https://threejs.org) and [ws](https://github.com/websockets/ws) (MIT), and the Bungee and Barlow Condensed fonts (SIL Open Font License).
