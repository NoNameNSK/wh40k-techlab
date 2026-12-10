import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { importListhammerList, listhammerRows } from '../apps/server/listhammer.ts';

const { positionals: ids, values } = parseArgs({
  allowPositionals: true,
  options: { faction: { type: 'string', multiple: true }, individual: { type: 'boolean' }, 'include-rtt': { type: 'boolean' } },
});
if (!ids.length || !values.individual && ids.length > 2 || new Set(ids).size !== ids.length || ids.some(id => !/^[0-9a-f]{18}$/.test(id))) {
  throw Error('Pass one or two distinct Listhammer list identifiers from the recent 40k lists page');
}
const pages = values.faction?.length ? [...new Set(values.faction)] : [undefined];
const rows = (await Promise.all(pages.map(page => listhammerRows(page, values['include-rtt'])))).flat();
const matches: { roster: Awaited<ReturnType<typeof importListhammerList>>['action'] }[] = [];
const sources: Awaited<ReturnType<typeof importListhammerList>>['source'][] = [];
async function importList(id: string) {
  const entry = rows.find(({ row, data }) => data[row.listUid] === id);
  if (!entry) throw Error('List is absent from the selected recent lists pages: ' + id);
  const { action, source } = await importListhammerList(entry);
  matches.push({ roster: action });
  sources.push(source);
}
async function saveLists(name: string) {
  const output = join('test-results-ai-opponent', 'listhammer-' + name);
  await mkdir(output, { recursive: true });
  await writeFile(join(output, 'rosters.json'), JSON.stringify(matches, null, 2));
  await writeFile(join(output, 'sources.json'), JSON.stringify(sources, null, 2));
  console.log(output, sources);
}
if (values.individual) {
  for (const id of ids) {
    matches.length = sources.length = 0;
    try { await importList(id); }
    catch (error) { console.error(id, (error as Error).message); continue; }
    await saveLists(id);
  }
} else {
  for (const id of ids) await importList(id);
  await saveLists(ids.join('-'));
}
