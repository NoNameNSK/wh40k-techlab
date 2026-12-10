import { mkdir, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { z } from 'zod';

const repository = 'https://api.github.com/repos/game-datacards/datasources';
const root = new URL('../data/gdc-11th/', import.meta.url);
const sha = z.string().regex(/^[a-f0-9]{40}$/);
async function request(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw Error(response.status + ' ' + url);
  return response;
}
const commit = z.object({ sha }).parse(await (await request(repository + '/commits/main')).json()).sha;
const directory = new URL(commit + '/', root);
const entries = z.array(z.object({ name: z.string(), type: z.string(), sha })).parse(
  await (await request(repository + '/contents/11th/gdc?ref=' + commit)).json());
const json = entries.filter(entry => entry.type === 'file' && /^[a-z_]+\.json$/.test(entry.name));
const files: { id: string; count: number }[] = [];
await mkdir(directory, { recursive: true });
for (let i = 0; i < json.length; i += 6) {
  await Promise.all(json.slice(i, i + 6).map(async entry => {
    const source = 'https://raw.githubusercontent.com/game-datacards/datasources/' + commit + '/11th/gdc/' + entry.name;
    const bytes = Buffer.from(await (await request(source)).arrayBuffer());
    const hash = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
    if (hash !== entry.sha) throw Error('Несовпадение SHA у ' + entry.name);
    const value = JSON.parse(bytes.toString('utf8'));
    if (entry.name !== 'core.json' && !Array.isArray(value?.datasheets)) return;
    const id = entry.name.slice(0, -5);
    const content = id === 'core' ? JSON.stringify(z.object({
      source: z.literal('40k-11e'),
      updated: z.string(),
      stratagems: z.array(z.object({
        name: z.object({ en: z.string().min(1) }), cost: z.number(), type: z.string(),
      })).transform(entries => entries.filter(card => card.type === 'Core Stratagem').map(({ name, cost }) => ({ name, cost })))
        .refine(cards => cards.length > 0, 'Каталог основных стратагем пуст'),
    }).parse(value), null, 2) + '\n' : bytes;
    const staged = new URL(entry.name + '.download', directory);
    await writeFile(staged, content);
    await rename(staged, new URL(entry.name, directory));
    if (id !== 'core') files.push({ id, count: value.datasheets.length });
  }));
}
if (!files.length) throw Error('Каталог даташитов пуст');
files.sort((a, b) => a.id.localeCompare(b.id));
const manifest = new URL('manifest.json.download', root);
await writeFile(manifest, JSON.stringify({ commit, files }, null, 2) + '\n');
await rename(manifest, new URL('manifest.json', root));
console.log(files.length + ' фракций, ' + files.reduce((sum, entry) => sum + entry.count, 0) + ' даташитов, ' + commit);

