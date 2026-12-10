import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const resource = path => new URL(path, import.meta.url);
const args = process.argv.slice(2);
const groupFilter = args.find(arg => arg.startsWith('--group='))?.slice(8);
const catalogue = JSON.parse(execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning',
  fileURLToPath(resource('./check-stratagem-coverage.ts')), '--all'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
const detachment = JSON.parse(readFileSync(resource('../playtest/ability-coverage/detachment-inventory.json'), 'utf8'));
const [header, ...rows] = readFileSync(resource('../playtest/ability-coverage/faction-rules.tsv'), 'utf8').trimEnd().split(/\r?\n/);
const columns = header.split('\t');
const factions = rows.map(line => Object.fromEntries(line.split('\t').map((value, index) => [columns[index], value])));
const groups = [
  ['reroll', 'Перебросы', 'stratagem', /\bre[ -]?roll\w*/i],
  ['hit-wound-modifier', 'Модификаторы попадания и ранения', 'stratagem', /(?:add|subtract|improve|worsen|ignore)[^.]{0,80}(?:hit roll|wound roll|ballistic skill|weapon skill)/i],
  ['save-damage', 'Защита, FNP и модификаторы урона', 'stratagem', /feel no pain|invulnerable sav|saving throw|reduce[^.]{0,45}damage|subtract[^.]{0,45}damage/i],
  ['weapon-keyword', 'Ключевые слова оружия', 'stratagem', /lethal hits|sustained hits|devastating wounds|precision|twin.linked/i],
  ['battle-shock', 'Battle-shock', 'faction', /battle[ -]shock/i],
  ['resources', 'CP и фракционные ресурсы', 'faction', /gain\s+\d+\s*cp|command point|resource point|yield point|pact point/i],
  ['reserves', 'Резервы и повторная высадка', 'detachment', /strategic reserves|deep strike|rapid ingress|remove[^.]{0,75}from the battlefield/i],
  ['movement-reaction', 'Перемещение и реактивное движение', 'detachment', /normal move|surge move|reactive move|fall back|advance move/i],
  ['restoration', 'Лечение и возвращение моделей', 'faction', /regain[^.]{0,45}wound|restore[^.]{0,45}wound|return[^.]{0,70}(?:destroyed|model)|reanimat/i],
  ['objective-control', 'Контроль целей', 'detachment', /objective control|control of (?:that|the|an) objective|retains? control|remain[s]? under your control/i],
];
if (groupFilter && groupFilter !== 'unclassified' && !groups.some(([id]) => id === groupFilter)) {
  throw new Error('Unknown mechanic group: ' + groupFilter);
}
const entries = [
  ...catalogue.entries.map(row => ({ layer: 'stratagem', id: row.id ?? row.key, name: row.name,
    scope: [row.faction, row.detachment].filter(Boolean).join(' / '), status: row.status,
    body: [row.effect, row.target, row.when].filter(Boolean).join(' ') })),
  ...detachment.detachments.flatMap(parent => [
    ...parent.rules.map((row, index) => ({ layer: 'detachment', id: parent.id + '/rule/' + index, name: row.name,
      scope: parent.name, status: row.status, body: row.sections.map(section => section.text).join(' ') })),
    ...parent.enhancements.map(row => ({ layer: 'enhancement', id: row.id, name: row.name,
      scope: parent.name, status: row.status, body: row.description })),
  ]),
  ...factions.map(row => ({ layer: 'faction', id: row.file + ':' + row.pointer, name: row.variant || row.rule,
    scope: row.file, status: row.status, body: [row.rule, row.variant, row.trigger, row.gap].join(' ') })),
].filter(row => row.status !== 'verified' && row.status !== 'verified-mechanic');
const matches = (row, pattern) => pattern.test(row.name + ' ' + (row.body ?? ''));
const unclassified = entries.filter(row => !groups.some(([, , , pattern]) => matches(row, pattern)));
const result = groups.map(([id, name, owner, pattern]) => {
  const candidates = entries.filter(row => matches(row, pattern));
  return { id, name, owner, count: candidates.length, ...(groupFilter === id ? { candidates } : {}) };
});
console.log(JSON.stringify({ openEntries: entries.length, unclassified: unclassified.length,
  groups: groupFilter ? result.filter(group => group.id === groupFilter) : result.sort((a, b) => b.count - a.count),
  ...(groupFilter === 'unclassified' ? { candidates: unclassified } : {}) }, null, 2));
