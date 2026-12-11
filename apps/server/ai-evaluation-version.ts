import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
export const policyFingerprint = (policy: unknown) => createHash('sha256').update(JSON.stringify(policy)).digest('hex');

async function evaluationFiles(folder: string): Promise<string[]> {
  const entries = await readdir(new URL(folder + '/', root), { withFileTypes: true });
  const paths = await Promise.all(entries.map(entry => {
    const path = folder + '/' + entry.name;
    return entry.isDirectory() ? evaluationFiles(path) :
      entry.isFile() && /\.(?:ts|json)$/.test(entry.name) ? [path] : [];
  }));
  return paths.flat();
}

export async function aiEvaluationVersion() {
  const files = [...(await Promise.all(['apps/server', 'packages/protocol', 'data/gdc-11th'].map(evaluationFiles))).flat(),
    'scripts/evaluate-ai.ts', 'data/hull-inventory.json', 'data/armageddon.env', 'data/armageddon-layout-v1.4.json', 'data/armageddon-layout-provisional-v1.3.json',
    'data/armageddon-mission-pack-2026-27.json'].sort();
  const version = Object.fromEntries(await Promise.all(files.map(async file => [
    file, createHash('sha256').update(await readFile(new URL(file, root))).digest('hex'),
  ])));
  return { version, rulesFingerprint: policyFingerprint(version) };
}
