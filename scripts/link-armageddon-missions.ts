import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { missionPack, layout } from '@techlab/protocol';
import { z } from 'zod';

const [zonesFile, indexFile, missionsFile, pdfFile, pdfjs, output] = process.argv.slice(2);
if (!zonesFile || !indexFile || !missionsFile || !pdfFile || !pdfjs || !output) {
  throw Error('Укажите зоны, индекс IRONBUILT, пак миссий, официальный PDF, pdf.js и выходной JSON');
}
const read = async (path: string) => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')) as unknown;
const zones = z.object({ sourceSha256: z.string(), pages: z.array(z.object({
  page: z.number().int(), zones: layout.shape.zones.unwrap(), issues: z.array(z.string()).optional(),
})).length(45) }).parse(await read(zonesFile));
const side = z.object({ disposition: z.string(), mission: z.string() });
const index = z.object({ version: z.string(), layouts: z.array(z.object({
  page: z.number().int(), layout: z.enum(['A', 'B', 'C']), attacker: side, defender: side,
})).length(45) }).parse(await read(indexFile));
const missions = missionPack.parse(await read(missionsFile));
const pdf = await readFile(pdfFile);
const hash = createHash('sha256').update(pdf).digest('hex');
if (hash !== zones.sourceSha256) throw Error('PDF и экспорт зон относятся к разным версиям');
const { getDocument } = createRequire(import.meta.url)(resolve(pdfjs));
const document = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
const entries = new Map(index.layouts.map(entry => [entry.page, entry]));
if (entries.size !== 45 || new Set(zones.pages.map(page => page.page)).size !== 45) throw Error('Повторные номера страниц');
const pairs = new Set<string>();
const normalize = (text: string) => text.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

const linked = [];
for (const { page, issues } of zones.pages) {
  const entry = entries.get(page);
  if (!entry || issues?.length) throw Error('Отсутствует индекс или валидный контур страницы ' + page);
  const primary = [entry.attacker.mission, entry.defender.mission] as const;
  const attackerMission = missions.primary[entry.attacker.disposition]?.[entry.defender.disposition];
  const defenderMission = missions.primary[entry.defender.disposition]?.[entry.attacker.disposition];
  if (!attackerMission || !defenderMission || normalize(attackerMission) !== normalize(primary[0]) ||
    normalize(defenderMission) !== normalize(primary[1])) {
    throw Error('Пара миссий не соответствует матрице на странице ' + page);
  }
  const { items } = await (await document.getPage(page)).getTextContent();
  const text = ' ' + normalize(items.map((item: { str?: string }) => item.str ?? '').join(' ')) + ' ';
  for (const title of [...primary, entry.attacker.disposition, entry.defender.disposition, 'Layout ' + entry.layout]) {
    if (!text.includes(' ' + normalize(title) + ' ')) throw Error('Заголовок страницы ' + page + ' не содержит ' + title);
  }
  const key = JSON.stringify([...primary].map(normalize).sort()) + entry.layout;
  if (pairs.has(key)) throw Error('Повторный вариант пары миссий на странице ' + page);
  pairs.add(key);
  linked.push({ page, variant: entry.layout, attacker: { ...entry.attacker, mission: attackerMission },
    defender: { ...entry.defender, mission: defenderMission } });
}
await writeFile(output, JSON.stringify({ sourceSha256: hash, indexVersion: index.version, pages: linked }, null, 2) + '\n');
