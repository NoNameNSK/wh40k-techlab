import { readFile } from 'node:fs/promises';
import { z } from 'zod';

const folder = new URL('../../data/gdc-11th/', import.meta.url);
const id = z.string().regex(/^[a-z_]+$/);
const manifest = z.object({
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  files: z.array(z.object({ id, count: z.number().int().nonnegative() })).min(1),
});
const index = readFile(new URL('manifest.json', folder), 'utf8').then(raw => manifest.parse(JSON.parse(raw)));
const datasets = new Map<string, Promise<unknown>>();

export function gdcManifest() {
  return index;
}

export async function gdcCore() {
  const { commit } = await index;
  const raw = await readFile(new URL(commit + '/core.json', folder), 'utf8');
  return JSON.parse(raw) as unknown;
}

export function gdcFaction(faction: string) {
  const name = id.parse(faction);
  const existing = datasets.get(name);
  if (existing) return existing;
  const loaded = index.then(({ commit, files }) => {
    if (!files.some(file => file.id === name)) throw Error('В каталоге GDC нет фракции ' + name);
    return readFile(new URL(commit + '/' + name + '.json', folder), 'utf8');
  }).then(raw => JSON.parse(raw) as unknown);
  datasets.set(name, loaded);
  return loaded;
}
