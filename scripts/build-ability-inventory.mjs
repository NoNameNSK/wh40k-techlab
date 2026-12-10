import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const local = new URL('../data/gdc-11th/', import.meta.url);
const output = new URL('../playtest/ability-coverage/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', local), 'utf8'));
const legends = JSON.parse(await readFile(new URL('legends-exclusions.json', output), 'utf8'));
if (legends.commit !== manifest.commit) throw new Error('Legends exclusions must be checked against the current GDC commit');
const repository = 'https://api.github.com/repos/game-datacards/datasources';
const prefix = '11th/gdc/';

async function request(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

const { sha: head } = await (await request(`${repository}/commits/main`)).json();
if (head !== manifest.commit) throw new Error(`Local catalogue ${manifest.commit} differs from upstream ${head}`);
const { tree, truncated } = await (await request(`${repository}/git/trees/${head}?recursive=1`)).json();
if (truncated) throw new Error('Incomplete upstream file tree');
const factions = new Map(manifest.files.map(({ id, count }) => [`${prefix}${id}.json`, count]));
const upstream = tree.filter(({ path }) => /^11th\/gdc\/[^/]+\.json$/.test(path));
const files = upstream;
const datasheets = [];

for (let offset = 0; offset < files.length; offset += 6) {
  const batch = await Promise.all(files.slice(offset, offset + 6).map(async ({ path, sha }) => {
    const relative = path.slice(prefix.length);
    const bytes = factions.has(path)
      ? await readFile(new URL(`${head}/${relative}`, local))
      : Buffer.from(await (await request(`https://raw.githubusercontent.com/game-datacards/datasources/${head}/${path}`)).arrayBuffer());
    const blob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    if (blob !== sha) throw new Error(`Unexpected content at ${path}`);
    return { path, data: JSON.parse(bytes.toString('utf8')) };
  }));
  for (const { path, data } of batch) {
    if (!Array.isArray(data.datasheets)) continue;
    if (factions.get(path) !== data.datasheets.length) throw new Error(`Local catalogue omits profiles at ${path}`);
    const scopedLegends = legends.excluded[path.slice(prefix.length, -5)];
    for (const card of data.datasheets) {
      if (data.isCombatPatrol || card.isCombatPatrol || card.isLegends || card.legends || scopedLegends?.[card.id]) continue;
      const abilities = Object.values(card.abilities ?? {}).flatMap(value => Array.isArray(value) ? value : [])
        .map(ability => ability?.name?.en).filter(Boolean);
      const weapons = [...(card.rangedWeapons ?? []), ...(card.meleeWeapons ?? [])]
        .flatMap(weapon => weapon.profiles ?? []).filter(profile => profile.keywords?.length)
        .map(profile => `${profile.name.en} [${profile.keywords.join(', ')}]`);
      datasheets.push(['standard', data.id, card.id, card.name.en, path, data.updated, data.compatibleDataVersion,
        [...new Set(abilities)].join(' | '), [...new Set(weapons)].join(' | ')]);
    }
  }
}

function tsv(rows) {
  return rows.map(row => row.map(value => String(value ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n') + '\n';
}

await mkdir(output, { recursive: true });
await writeFile(new URL('datasheets.tsv', output), tsv([
  ['format', 'faction', 'datasheet_id', 'name', 'source_file', 'source_updated', 'data_version', 'ability_names', 'weapon_rules'], ...datasheets,
]));
console.log(`${datasheets.length} standard datasheets at ${head}`);
