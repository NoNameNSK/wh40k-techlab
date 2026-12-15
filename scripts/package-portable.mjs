import { spawnSync } from 'node:child_process';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.argv[2] ?? 'release/NadvalCyberFly.tar.gz');
const manifest = JSON.parse(await readFile(new URL('../data/gdc-11th/manifest.json', import.meta.url), 'utf8'));
const scripts = (await readdir(new URL('../scripts/', import.meta.url), { withFileTypes: true }))
  .filter(entry => entry.isFile() && /\.(?:ts|mjs)$/.test(entry.name)).map(entry => 'scripts/' + entry.name);
const aiProfiles = (await readdir(new URL('../data/', import.meta.url), { withFileTypes: true }))
  .filter(entry => entry.isFile() && /^ai-.*\.json$/.test(entry.name)).map(entry => 'data/' + entry.name);
const files = [
  'Dockerfile', '.dockerignore', 'compose.portable.yaml', 'Start-Techlab.cmd', 'start-techlab.sh', 'PORTABLE.md',
  'package.json', 'package-lock.json', 'tsconfig.json', 'apps', 'packages', ...scripts,
  'data/armageddon.env', 'data/armageddon-layout-v1.4.json', 'data/armageddon-layout-provisional-v1.3.json', 'data/armageddon-mission-pack-2026-27.json',
  ...aiProfiles, 'data/AI_EXPERIMENTS.md', 'data/hull-inventory.json', 'data/gdc-11th/manifest.json',
  ...['core', ...manifest.files.map(({ id }) => id)].map(id => `data/gdc-11th/${manifest.commit}/${id}.json`),
  `data/gdc-11th/${manifest.commit}/reference`,
  ...['d2537efeae366d59b7', '7a64cb97dbe0b1e660', 'incursion-tyranids', 'incursion-emperors-children']
    .map(id => `playtest/league/${id}.json`),
];

await mkdir(dirname(output), { recursive: true });
const result = spawnSync('tar', ['--exclude=dist', '--exclude=node_modules', '-czf', output, '-C', root, ...files], { stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(`Unable to create archive (tar exit ${result.status})`);
console.log(output);
