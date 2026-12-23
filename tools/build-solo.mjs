// Makes dist/solo: the practice game against bots as plain files that any static
// host can serve. No server, so no playing with other people.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist', 'solo');
await rm(out, { recursive: true, force: true });
await cp(path.join(root, 'public'), out, { recursive: true });
await rm(path.join(out, 'card.jpg'), { force: true });

// Libraries and fonts come from a public CDN, at the versions installed here.
const { dependencies } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const cdn = (name, file) => `https://cdn.jsdelivr.net/npm/${name}@${dependencies[name].replace(/^\D*/, '')}/${file}`;
await mkdir(path.join(out, 'vendor'), { recursive: true });
await writeFile(path.join(out, 'vendor', 'three.module.js'), `export * from '${cdn('three', 'build/three.module.js')}';\n`);
const css = await readFile(path.join(out, 'style.css'), 'utf8');
await writeFile(path.join(out, 'style.css'), css
  .replace('vendor/bungee.woff2', cdn('@fontsource/bungee', 'files/bungee-latin-400-normal.woff2'))
  .replace('vendor/barlow-500.woff2', cdn('@fontsource/barlow-condensed', 'files/barlow-condensed-latin-500-normal.woff2'))
  .replace('vendor/barlow-700.woff2', cdn('@fontsource/barlow-condensed', 'files/barlow-condensed-latin-700-normal.woff2')));

let html = await readFile(path.join(out, 'index.html'), 'utf8');
html = html
  .replace('<html lang="en">', '<html lang="en" data-solo>')
  .replace(/<meta (property="og:|name="twitter:)[^>]*>\n/g, '')
  .replace('<title>Hot Air</title>', `<title>Hot Air</title>
<meta name="claude:search" content="A 3D party brawler you play against bots in the browser. Squishy inflatable shop mascots (a donut, a burger, a cactus, a sleepy pillow and more) in silly hats and outfits punch, headbutt, lift and throw each other off a car-lot platform, a sushi belt and cracking ice. Pick a mascot and costume, press play, and use the keyboard, a gamepad or touch.">`);
await writeFile(path.join(out, 'index.html'), html);
console.log('Wrote', path.relative(process.cwd(), out));
