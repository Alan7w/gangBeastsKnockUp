// Gathers the page and the libraries it needs into dist/site, ready to serve.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist', 'site');
export const VENDOR = {
  'three.module.js': 'three/build/three.module.js',
  'three.core.js': 'three/build/three.core.js',
  'bungee.woff2': '@fontsource/bungee/files/bungee-latin-400-normal.woff2',
  'barlow-500.woff2': '@fontsource/barlow-condensed/files/barlow-condensed-latin-500-normal.woff2',
  'barlow-700.woff2': '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2',
};
// A host that builds straight from the repository may not have installed these yet.
if (!existsSync(path.join(root, 'node_modules', 'three'))) execSync('npm ci --omit=dev', { cwd: root, stdio: 'inherit' });
await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, 'vendor'), { recursive: true });
await cp(path.join(root, 'public'), out, { recursive: true });
for (const [to, from] of Object.entries(VENDOR)) await cp(path.join(root, 'node_modules', from), path.join(out, 'vendor', to));
console.log('Wrote', path.relative(process.cwd(), out));
