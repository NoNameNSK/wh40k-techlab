import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { missionPack } from '@techlab/protocol';

const input = z.object({
  name: z.string(), version: z.string(),
  primaries: z.object({ dispositions: z.array(z.string()),
    matrix: z.record(z.string(), z.record(z.string(), z.object({ mission: z.string() }))) }),
  secondaries: z.object({ cards: z.array(z.object({
    name: z.string(), type: z.enum(['Fixed / Tactical', 'Tactical']), whenDrawn: z.string().nullish(),
  })) }),
});

const [file, source, output] = process.argv.slice(2);
if (!file || !source || !output) throw Error('Укажите входной JSON, URL его версии и путь к выходному JSON');
const { name, version, primaries, secondaries } = input.parse(JSON.parse(await readFile(file, 'utf8')));
const primary = Object.fromEntries(Object.entries(primaries.matrix).map(([own, row]) => [own,
  Object.fromEntries(Object.entries(row).map(([opponent, entry]) => [opponent, entry.mission])),
]));
const pack = missionPack.parse({
  name, source: { url: source, version }, stagedSelection: true, dispositions: primaries.dispositions, primary,
  secondary: secondaries.cards.map(card => ({
    id: card.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    name: card.name, fixed: card.type === 'Fixed / Tactical', specialDraw: card.whenDrawn?.trim() ? true : undefined,
    roundOneRedraw: /^In R1, you may shuffle this back and draw a new Secondary\.$/i.test(card.whenDrawn?.trim() ?? '') || undefined,
    skipRoundOne: /^In R1, shuffle this back and draw a new Secondary\.$/i.test(card.whenDrawn?.trim() ?? '') || undefined,
    redrawWith: /^If you have (Cleanse|Plunder) active, you may shuffle this back and draw a new Secondary\.$/i
      .exec(card.whenDrawn?.trim() ?? '')?.[1].toLowerCase(),
    redrawWithoutTarget: /^If no enemy models with Wounds 10\+ are on the battlefield,/i.test(card.whenDrawn ?? '') ? 'wounds10' :
      /^If no enemy units with Starting Strength 13\+ are on the battlefield,/i.test(card.whenDrawn ?? '') ? 'startingStrength13' : undefined,
  })),
  scoring: { primaryMax: 45, secondaryMax: 45, primaryPerRound: 15, secondaryPerRound: 15,
    fixedCardMax: 20, battleReadyBonus: 10, endOfBattleScoring: true },
});
await writeFile(output, JSON.stringify(pack, null, 2) + '\n');
