import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const coverage = join(root, 'playtest', 'ability-coverage');
const data = join(root, 'data', 'gdc-11th');
const strip = value => value.toLowerCase().replace(/[‘’]/g, "'").replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' ');

function table(file) {
  const [header, ...lines] = readFileSync(join(coverage, file), 'utf8').trimEnd().split(/\r?\n/);
  const fields = header.split('\t');
  return lines.map(line => Object.fromEntries(line.split('\t').map((value, index) => [fields[index], value])));
}

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(file) : /\.tsx?$/.test(entry.name) ? [file] : [];
  });
}

function searchableText(directory) {
  return sourceFiles(join(root, directory)).map(file => strip(readFileSync(file, 'utf8'))).join('\n');
}

const files = new Map();
function sourceAt(reference) {
  const [file, pointer] = reference.split('#');
  assert.ok(file && pointer?.startsWith('/'), 'Missing source pointer: ' + reference);
  if (!files.has(file)) files.set(file, JSON.parse(readFileSync(join(data, file), 'utf8')));
  const keys = pointer.slice(1).split('/').map(key => key.replaceAll('~1', '/').replaceAll('~0', '~'));
  let current = files.get(file);
  for (const key of keys) {
    assert.ok(current != null && Object.hasOwn(current, key), 'Invalid source pointer: ' + reference);
    current = current[key];
  }
  const datasheet = keys[0] === 'datasheets' ? files.get(file).datasheets?.[keys[1]] : undefined;
  return { datasheet };
}

const ledger = table('radial-ability-ledger.tsv');
const actions = table('radial-abilities.tsv');
const families = table('radial-mechanisms.tsv');
const expected = new Map(ledger.filter(row => row.decision === 'include').map(row => [row.source, row]));
assert.equal(expected.size, actions.length, 'Published actions and ledger entries differ');
for (const row of ledger) {
  const { datasheet } = sourceAt(row.source);
  if (datasheet) assert.equal(datasheet.id, row.datasheet_id, 'Source datasheet changed: ' + row.source);
}

const grouped = new Map();
for (const row of actions) {
  const entry = expected.get(row.source);
  assert.ok(entry, 'Duplicate or unclassified action: ' + row.source);
  assert.equal(row.status, entry.status, 'Conflicting status: ' + row.source);
  assert.ok(row.trigger && row.surface && row.interface_reason, 'Missing gameplay timing or entry point: ' + row.source);
  if (row.army_rule_source) sourceAt(row.army_rule_source);
  const group = grouped.get(row.family) ?? [];
  group.push(row);
  grouped.set(row.family, group);
  expected.delete(row.source);
}
assert.equal(grouped.size, families.length);
for (const { family, entries } of families) {
  assert.equal(grouped.get(family)?.length, Number(entries), 'Family count changed: ' + family);
}

const view = searchableText('apps/web');
const scenarios = searchableText('tests');
function seenAnywhere(text, rows) {
  return rows.some(row => {
    const name = strip(row.ability.replace(/\s*\((?:once per|psychic level).*\)\s*$/i, ''));
    return name.length >= 4 && text.includes(name);
  });
}

const partial = actions.filter(row => row.status !== 'реализовано').map(({ faction, datasheet, ability, status }) =>
  ({ faction, datasheet, ability, status }));
const evidence = [...grouped].map(([family, rows]) => ({ family, ability: rows[0].ability, surface: rows[0].surface,
  listedInClient: seenAnywhere(view, rows), listedInTests: seenAnywhere(scenarios, rows) }));
console.log(JSON.stringify({
  sourceEntries: ledger.length, actionEntries: actions.length, groups: grouped.size, partial,
  clientMentions: evidence.filter(row => row.listedInClient).length,
  testMentions: evidence.filter(row => row.listedInTests).length,
  ...(process.argv.includes('--gaps') ? { groupsWithoutNamedTest: evidence.filter(row => !row.listedInTests) } : {}),
}, null, 2));
