import { z } from 'zod';

export const missionRulesDatasetUrl = 'https://raw.githubusercontent.com/IRONBUILT-LLC/ironbuilt-data/main/datasets/wh40k-11e-missions.json';

export const forceDisposition = z.enum(['Purge the Foe', 'Disruption', 'Reconnaissance', 'Priority Assets', 'Take and Hold']);
export const rosterDispositions = z.array(forceDisposition).min(1).max(3)
  .refine(values => new Set(values).size === values.length);
export function officialDisposition(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  return forceDisposition.options.find(name => name.toLowerCase() === normalized);
}

const label = z.string().trim().min(1).max(100);
const player = z.union([z.literal(1), z.literal(2)]);
export const missionPack = z.object({
  name: label,
  stagedSelection: z.boolean().optional(),
  source: z.object({ url: z.url({ protocol: /^https?$/ }), version: label }).optional(),
  scoring: z.object({
    primaryMax: z.number().int().positive().max(999),
    secondaryMax: z.number().int().positive().max(999),
    fixedCardMax: z.number().int().positive().max(999).optional(),
    tacticalCardMax: z.number().int().positive().max(999).optional(),
    battleReadyBonus: z.number().int().positive().max(999).optional(),
    primaryPerRound: z.number().int().positive().max(999).optional(),
    secondaryPerRound: z.number().int().positive().max(999).optional(),
    endOfBattleScoring: z.boolean().optional(),
  }).optional(),
  dispositions: z.array(label).min(2).max(12),
  primary: z.record(z.string(), z.record(z.string(), label)),
  secondary: z.array(z.object({ id: label.regex(/^[a-z0-9][a-z0-9-]*$/), name: label, fixed: z.boolean().default(false),
    url: z.url({ protocol: /^https?$/ }).optional(), specialDraw: z.boolean().optional(),
    roundOneRedraw: z.boolean().optional(), skipRoundOne: z.boolean().optional(), redrawWith: label.optional(),
    redrawWithoutTarget: z.enum(['wounds10', 'startingStrength13']).optional() })).min(2).max(100),
}).superRefine((pack, context) => {
  if (new Set(pack.dispositions).size !== pack.dispositions.length || new Set(pack.secondary.map(card => card.id)).size !== pack.secondary.length) {
    context.addIssue({ code: 'custom', message: 'Идентификаторы должны быть уникальными' });
  }
  if (pack.dispositions.some(a => pack.dispositions.some(b => !Object.hasOwn(pack.primary[a] ?? {}, b)))) {
    context.addIssue({ code: 'custom', message: 'Матрица основных миссий неполная' });
  }
});
export type MissionPack = z.infer<typeof missionPack>;

// Chapter Approved 2026/27 Tactical cards each award at most 5 VP.
// Keep older saved snapshots of this exact official deck compatible; custom
// mission packs opt in via their own scoring.tacticalCardMax.
export function secondaryCardMaximum(pack: MissionPack | undefined, mode: 'tactical' | 'fixed') {
  if (mode === 'fixed') return pack?.scoring?.fixedCardMax;
  if (pack?.scoring?.tacticalCardMax !== undefined) return pack.scoring.tacticalCardMax;
  if (pack?.name === 'Warhammer 40,000 - 11th Edition - Missions' &&
      pack.source?.version === '2026.12.09-gdc-1008') return 5;
}


export function tacticalPool(pack: MissionPack, active: string[], spent: string[], round: number) {
  return pack.secondary.filter(card => !(round === 1 && card.skipRoundOne) &&
    !active.includes(card.id) && !spent.includes(card.id)).map(card => card.id);
}

export const missionChoice = z.object({
  disposition: label,
  mode: z.enum(['tactical', 'fixed']),
  fixed: z.array(label).max(2),
});
export type MissionChoice = z.infer<typeof missionChoice>;

const playerMissions = z.object({
  primary: label,
  mode: z.enum(['tactical', 'fixed']),
  active: z.array(label),
  spent: z.array(label),
  earned: z.record(z.string(), z.number().int().nonnegative()),
  replaced: z.boolean(),
  lastDraw: z.number().int().optional(),
  drawn: z.array(label).optional(),
  lastDiscard: z.number().int().optional(),
  beaconUnit: label.optional(),
  temptingTarget: z.number().int().nonnegative().optional(),
  plunderTurn: z.number().int().optional(),
  plunderUnit: label.optional(),
  cleanse: z.object({ turn: z.number().int(), actions: z.array(z.object({
    unit: label, objective: z.number().int().nonnegative(), cancelled: z.boolean().optional(),
  })) }).optional(),
  burdenGuards: z.object({ turn: z.number().int(), guards: z.array(z.object({
    objective: z.number().int().min(0), unit: z.string().min(1),
  })) }).optional(),
  scoredAt: z.record(z.string(), z.number().int()).optional(),
});

export const missions = z.object({
  pack: missionPack,
  queued: z.array(player),
  dispositionQueued: z.array(player).optional(),
  privateDispositions: z.object({ '1': label.optional(), '2': label.optional() }).optional(),
  dispositions: z.object({ '1': label, '2': label }).optional(),
  privateChoices: z.object({ '1': missionChoice.optional(), '2': missionChoice.optional() }).optional(),
  players: z.object({ '1': playerMissions, '2': playerMissions }).optional(),
});

export function primaryPair(state?: z.infer<typeof missions>): [string, string] | undefined {
  if (state?.players) return [state.players[1].primary, state.players[2].primary];
  if (!state?.dispositions) return undefined;
  const a = state.dispositions[1], b = state.dispositions[2];
  return [state.pack.primary[a][b], state.pack.primary[b][a]];
}

export function matchesMissionPair(layoutPair: [string, string] | undefined, activePair: [string, string] | undefined) {
  return !layoutPair || !!activePair && (layoutPair[0] === activePair[0] && layoutPair[1] === activePair[1] ||
    layoutPair[0] === activePair[1] && layoutPair[1] === activePair[0]);
}
