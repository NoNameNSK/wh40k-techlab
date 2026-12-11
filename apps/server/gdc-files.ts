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

export async function gdcMissionCards() {
  const { commit } = await index;
  const raw = await readFile(new URL(commit + '/reference/gdc/missions/chapter_approved_2026_2027.json', folder), 'utf8');
  const english = z.object({ en: z.string() });
  const action = z.object({
    name: english,
    unitsText: english.nullish(),
    startsText: english.nullish(),
    completesText: english.nullish(),
    effectText: english.nullish(),
    useLimitText: english.nullish(),
    restrictionText: english.nullish(),
  });
  const card = z.object({
    name: english,
    lore: english.nullish(),
    description: english.nullish(),
    actions: z.array(action).default([]),
    objectives: z.array(z.object({
      name: english,
      whenText: english.nullish(),
      scoring: z.array(z.object({
        victoryPoints: z.number(),
        victoryPointsCap: z.number().nullish(),
        scoringType: z.string().optional(),
        scoringCriteria: english,
        isCumulative: z.boolean(),
        isMutuallyExclusive: z.boolean(),
      })),
    })),
  });
  const data = z.object({ primaryMissions: z.array(card), secondaryMissions: z.array(card) }).parse(JSON.parse(raw));
  const plain = (value: string) => value.replace(/<\/?(?:b|i|u|k)>|\*\*/gi, '').replace(/<br\s*\/?\s*>/gi, ' ');
  const optionalText = (value: z.infer<typeof english> | null | undefined) => value ? plain(value.en) : undefined;
  const cards = (entries: z.infer<typeof card>[]) => entries.map(entry => ({
    name: entry.name.en,
    lore: optionalText(entry.lore),
    description: optionalText(entry.description),
    actions: entry.actions.map(action => ({
      name: plain(action.name.en),
      units: optionalText(action.unitsText),
      start: optionalText(action.startsText),
      complete: optionalText(action.completesText),
      effect: optionalText(action.effectText),
      limit: optionalText(action.useLimitText),
      restriction: optionalText(action.restrictionText),
    })),
    score: entry.objectives.flatMap(objective => objective.scoring.map(scoring => ({
      when: [objective.name.en, plain(objective.whenText?.en ?? '')].filter(Boolean).join(' · '),
      mode: [scoring.scoringType === 'standard' ? undefined : scoring.scoringType,
        scoring.isCumulative ? 'Cumulative' : scoring.isMutuallyExclusive ? 'Or' : undefined].filter(Boolean).join(' · '),
      max: scoring.victoryPointsCap ?? undefined,
      items: [{ vp: scoring.victoryPoints, text: plain(scoring.scoringCriteria.en) }],
    }))),
  }));
  return { primary: cards(data.primaryMissions), secondary: cards(data.secondaryMissions) };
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
