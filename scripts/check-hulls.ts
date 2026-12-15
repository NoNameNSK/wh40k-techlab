import { hulls } from '../apps/server/hulls.ts';
import inventory from '../data/hull-inventory.json' with { type: 'json' };
import { modelProfile } from '@techlab/protocol';

const known = new Set<string>();
const issues: string[] = [];
const missing = inventory.entries.filter(({ name }) => {
  const key = name.normalize('NFKC').trim().toLowerCase();
  if (known.has(key)) issues.push('Повторяющийся профиль в инвентаре: ' + name);
  known.add(key);
  return !hulls.has(key);
});
for (const [name, size] of hulls) {
  if (!known.has(name)) issues.push('Замер вне инвентаря: ' + name);
  const parsed = modelProfile.pick({ footprint: true, footprintSource: true }).safeParse({
    footprint: { shape: 'hull', length: size.length, width: size.width }, footprintSource: size.source,
  });
  if (!parsed.success) issues.push('Недопустимые габариты или ссылка на источник: ' + name);
}
console.log(JSON.stringify({ source: inventory.source, total: known.size,
  covered: [...known].filter(name => hulls.has(name)).length, missing, issues }, null, 2));
if (missing.length || issues.length) process.exitCode = 1;
