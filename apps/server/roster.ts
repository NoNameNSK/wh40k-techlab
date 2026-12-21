import { z } from 'zod';
import { airRaidRules, chargeImpactRules, closeDeepStrikeRules, datasheetRedeployRules, drakolitheCapacity, equippedWeapon, forcedEscapeRules, groundMineRules, guardOrders, hasKeyword, isTorrent, moveImpactRules, normalizeKeyword, officerOrders, postShotImpactRules, proximityMoveRuleKey, proximityMoveRules, rangedWeaponDistance, repairRuleNames, reserveDenialRules, reserveReturnRules, rileByMovementRules, roster, securedObjectiveRules, shootingPowerRules, stratagemDiscountRules, transportProfile, type Footprint, type RangedWeaponDistance, type Roster } from '@techlab/protocol';
import { MatchError } from './match.ts';
import { canEquipRatlingBattlemutt, plasmacyteCapacity, shadowAssassinNames, shrineTokenCapacity, shrineTokenName, type Command } from '@techlab/protocol';
import { hulls } from './hulls.ts';
import { gdcFaction, gdcManifest } from './gdc-files.ts';
import { readGdcTransport, transportKeyword } from './gdc-transport.ts';
import inventory from '../../data/hull-inventory.json' with { type: 'json' };
import type { Snapshot } from '@techlab/protocol';
import { alliedChaosCult, armyFactionKeyword, armyFactionKeywords, detachmentNames, hasMelta, officialDisposition, rosterDispositions, smokeReplacedByWargear, type ArmyReference } from '@techlab/protocol';
import { afterShootingMoves, deadlyDemiseExpression, shootingReactionMoves } from '@techlab/protocol';
import { weaponProfileGroup } from '@techlab/protocol';
import { datasheetFightOnDeathRules, destructionRevivalRules, endFightMoveRules, fightOpeningMoraleRules, huntedUnitRules, modelRestorationRules, phaseAreaDamageRules, phaseMoraleRecoveryRules, timedEnemyMarkRules,
  unrestrictedModelMovementRules } from '@techlab/protocol';

const text = z.string().trim().min(1).max(160);
const keywords = z.array(z.string().max(100)).max(80);
const profile = z.object({
  name: z.string().optional(), m: z.unknown().optional(), w: z.unknown().optional(), oc: z.unknown().optional(),
  t: z.unknown().optional(), sv: z.unknown().optional(), ld: z.unknown().optional(), inv: z.unknown().optional(), invsv: z.unknown().optional(),
  insv: z.unknown().optional(),
});
const weaponReference = z.object({ name: text, number: z.number().int().min(1).max(100).default(1) });
const tauDroneWeapons: Record<string, Omit<z.infer<typeof equippedWeapon>, 'count'>> = {
  'gun drone': {
    name: 'Gun Drone (Twin pulse carbine)', range: 20, attacks: 2, hit: 5, strength: 5, ap: 0, damage: 1,
    keywords: ['Assault', 'Twin-linked'],
  },
  'missile drone': {
    name: 'Missile Drone (Missile pod)', range: 30, attacks: 2, hit: 5, strength: 7, ap: -1, damage: 2, keywords: [],
  },
};
const weaponStats = z.object({
  name: z.union([text, z.object({ en: text })]).optional(),
  range: z.unknown().optional(), a: z.unknown().optional(), attacks: z.unknown().optional(),
  bsws: z.unknown().optional(), skill: z.unknown().optional(), s: z.unknown().optional(),
  strength: z.unknown().optional(), ap: z.unknown().optional(), d: z.unknown().optional(), damage: z.unknown().optional(),
  keywords: keywords.optional().catch(undefined),
  abilities: z.string().trim().max(4000).optional().catch(undefined),
});
const unit = z.object({
  name: text,
  warlord: z.boolean().optional(),
  attachedTo: z.string().optional().catch(undefined),
  enhancements: z.union([text, z.array(z.union([text, z.object({ name: text })])).max(150)]).optional().catch(undefined),
  abilities: z.record(z.string(), z.unknown()).optional().catch(undefined),
  keywords: keywords.default([]),
  factionKeywords: keywords.optional().catch(undefined),
  points: z.unknown().optional(),
  weapons: z.record(z.string(), z.unknown()).optional().catch(undefined),
  models: z.object({
    models: z.record(z.string(), z.object({ name: text, number: z.number().int().min(1).max(100), profileID: z.string().optional(),
      keywords: keywords.optional(),
      transport: transportProfile.optional().catch(undefined),
      weapons: z.array(z.union([equippedWeapon, weaponReference])).max(100).optional().catch(undefined),
      base: z.object({ shape: z.enum(['round', 'oval', 'hull']), w: z.number().min(0).max(1000), h: z.number().min(0).max(1000) }).optional() })),
    totalNumberOfModels: z.number().int().positive().optional(),
  }),
  modelProfiles: z.record(z.string(), profile).default({}),
});
const yellowScribe = z.object({ order: z.array(z.string()).optional(), armyData: z.record(z.string(), unit).optional(),
  units: z.record(z.string(), unit).optional() });

function number(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*["″]?$/);
  return match ? Number(match[1]) : null;
}

function stat(name: 'm' | 'w' | 'oc', ...values: unknown[]) {
  for (const value of values) {
    if (name !== 'w' && typeof value === 'string' && /^[-–—]$/.test(value.trim())) return 0;
    const parsed = number(value);
    if (parsed !== null && parsed >= (name === 'w' ? 1 : 0) &&
        parsed <= (name === 'w' ? 500 : 100) && (name === 'm' || Number.isInteger(parsed))) return parsed;
  }
  return null;
}

const key = (value: string) => value.normalize('NFKC').trim().toLowerCase();
const equippedRadialRules = new Set(['accelerator mandible', 'cult icon', 'healing serum', 'salvationist medikit', 'arbites medi-kit',
  'death korps medi-pack', 'medi-pack', 'regimental standard', 'alchemicus familiar', 'banner of macragge', 'tome-skull', 'battlesuit support system', 'grav-chutes', 'teleport crest',
  'vox-relay beacon', 'survey augur', 'pulsa rokkit', 'homing beacon', "ancient's banner", 'pulse accelerator drone', 'flare launcher', 'denuncia oratory',
  'broad spectrum data-tether', 'grapnel launchers', 'shadowfield']);

function equippedRadialWargear(cards: NonNullable<ReturnType<Catalogue['get']>>, items: string[], modelName: string) {
  const equipment = new Set(items.map(proximityMoveRuleKey).filter(item => equippedRadialRules.has(item)));
  if (key(modelName) === 'chapter ancient') equipment.add('banner of macragge');
  if (key(modelName) === 'archon') equipment.add('shadowfield');
  return [...new Set(cards.flatMap(card => (card.abilities?.wargear ?? []).map(rule => rule.name.en)))]
    .filter(rule => equipment.has(proximityMoveRuleKey(rule)));
}

function hasChaosIcon(cards: Card[], modelName: string, items: string[]) {
  return cards.some(card => card.abilities?.wargear?.some(ability => key(ability.name.en) === 'chaos icon') &&
    (items.some(item => key(item) === 'chaos icon') || key(card.name.en) === 'dark commune' && key(modelName) === 'iconarch'));
}
const signedNumber = (value: unknown) => {
  const normalized = String(value).trim().replace(/^−/, '-');
  return /^-?\d+\+?$/.test(normalized) ? Number(normalized.replace(/\+$/, '')) : undefined;
};
function characteristic(value: unknown) {
  return signedNumber(value) ?? (typeof value === 'string' ? value.trim().toUpperCase().replace(/\s+/g, '') : undefined);
}
function defenceStat(min: number, max: number, ...values: unknown[]) {
  return values.map(signedNumber).find(value => value !== undefined && value >= min && value <= max);
}
export function weaponFromStats(input: unknown, name: string, count: number) {
  const parsed = weaponStats.safeParse(input);
  if (!parsed.success) return undefined;
  const stats = parsed.data;
  const range = typeof stats.range === 'string' && /^(melee|ближний бой)$/i.test(stats.range.trim())
    ? null : number(stats.range) ?? undefined;
  const keywords = stats.keywords ?? [];
  const torrent = keywords.some(isTorrent) || !!stats.abilities?.split(/[,;\n]+/).some(isTorrent);
  const weapon = equippedWeapon.safeParse({
    name, count, range, attacks: characteristic(stats.attacks ?? stats.a), hit: torrent ? null : signedNumber(stats.skill ?? stats.bsws),
    strength: signedNumber(stats.strength ?? stats.s), ap: typeof stats.ap === 'string' && /^[-–—−]$/.test(stats.ap.trim()) ? 0 : signedNumber(stats.ap),
    damage: characteristic(stats.damage ?? stats.d), keywords: torrent && !keywords.some(isTorrent) ? [...keywords, 'Torrent'] : keywords,
    rulesText: stats.abilities && stats.abilities !== '-' && !isTorrent(stats.abilities) ? stats.abilities : undefined,
  });
  return weapon.success ? weapon.data : undefined;
}
const hullNames = new Set(inventory.entries.map(({ name }) => key(name)));

function base(value: string): Footprint | null {
  if (/^large flying base$/i.test(value.trim())) return { shape: 'round', diameter: 60 };
  if (/^small flying base$/i.test(value.trim())) return { shape: 'round', diameter: 32 };
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(?:[x×]\s*(\d+(?:\.\d+)?)\s*)?mm(?:\s+(?:oval|flying) base)?$/i);
  if (!match) return null;
  return match[2]
    ? { shape: 'oval', length: Number(match[1]), width: Number(match[2]) }
    : { shape: 'round', diameter: Number(match[1]) };
}

function namedBase(value: string, modelName: string) {
  const name = compositionModelKey(modelName);
  // The published Atalan datasheet names the profile "Atalan Wolfquad" but labels
  // its separate round base "Wolfquad". Match only that exact catalogue alias.
  const labels = name === 'atalan wolfquad' ? [name, 'wolfquad'] : [name];
  return consensus(value.split(/\r?\n/).flatMap(line => {
    const entry = /^(.+?):\s*(.+)$/.exec(line);
    const footprint = entry && entry[1].split(',').some(label => labels.includes(compositionModelKey(label))) ? base(entry[2]) : null;
    return footprint ? [footprint] : [];
  }));
}

// The Krieg datasheet labels the 50 mm base with the squad name, not
// the name of the gunner's profile. Scope the alias to that datasheet.
function kriegHeavyWeaponsGunner(unitName: string, modelName: string) {
  return key(unitName) === 'krieg heavy weapons squad' && compositionModelKey(modelName) === 'heavy weapons gunner';
}

export function compositionModelKey(name: string) {
  return key(name).replace(/['’]s\b/g, '').replace(/s$/, '');
}

export function declaredCompositionModels(entries: { en: string }[] = []) {
  return entries.flatMap(({ en }) => en.replace(/<\/?(?:ul|li)>/gi, '\n').replace(/\*\*/g, '').split(/\r?\n/).flatMap(line => {
    const entry = /^\s*[•-]?\s*(\d+)(?:\s*[-–]\s*\d+)?\s+(.+?)(?:\s+models?)?\s*$/i.exec(line.replace(/\s*\*+\s*$/, ''));
    return entry ? [{ count: Number(entry[1]), name: entry[2] }] : [];
  }));
}

const localizedDescription = z.object({ en: z.string().trim().max(12000).optional() });
const ability = z.object({ name: z.object({ en: text }), description: localizedDescription.optional().catch(undefined),
  isBondsman: z.boolean().optional().catch(undefined) });
const card = z.object({
  id: z.string().optional(),
  factionId: z.string().optional(),
  name: z.object({ en: text }),
  factions: keywords.optional().catch(undefined),
  attachesTo: z.array(z.object({ type: z.enum(['leader', 'support']), target: text,
    targetType: z.enum(['datasheet', 'keyword']) })).optional().catch(undefined),
  transport: localizedDescription.nullish().catch(undefined),
  baseSize: z.object({ en: z.string().nullish() }).nullish(),
  points: z.array(z.object({ cost: z.unknown(), models: z.unknown(), faction: z.object({ en: text }).nullish(),
    detachment: z.object({ en: text }).nullish() })).optional().catch(undefined),
  keywords: z.array(z.object({ en: z.string().trim().min(1).max(100).optional() })).max(80).optional().catch(undefined),
  modelKeywords: z.array(z.object({ name: z.object({ en: text }), keywords: z.array(z.object({ en: text })) })).optional().catch(undefined),
  stats: z.array(profile.extend({ name: z.union([z.string(), z.object({ en: z.string() })]).optional() })).optional(),
  composition: z.array(z.object({ en: z.string() })).optional().catch(undefined),
  rangedWeapons: z.array(z.object({ profiles: z.array(z.unknown()) })).optional().catch(undefined),
  meleeWeapons: z.array(z.object({ profiles: z.array(z.unknown()) })).optional().catch(undefined),
  abilities: z.object({
    invul: z.object({ value: z.unknown() }).optional().catch(undefined),
    core: z.array(ability).optional().catch(undefined),
    faction: z.array(ability).optional().catch(undefined),
    other: z.array(ability).optional().catch(undefined),
    wargear: z.array(ability).optional().catch(undefined),
    primarch: z.array(z.object({ name: z.object({ en: text }).optional(), abilities: z.array(ability).optional() })).optional().catch(undefined),
    special: z.array(ability).optional().catch(undefined),
    damaged: z.object({ range: localizedDescription.optional(), description: localizedDescription.optional() }).optional().catch(undefined),
  }).optional().catch(undefined),
});
type Card = z.infer<typeof card>;
type Catalogue = Map<string, Card[]>;

let cached: Promise<Catalogue> | undefined;

export async function readJson(url: URL | string, limit: number) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'error' });
  if (!response.ok || !response.body) throw new Error('HTTP ' + response.status);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error('Payload too large');
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

const deathwingTerminatorSquadId = '76f2cda0-0d76-57a6-9b61-7db0598b1683';

export function deathwingChainfistName(cardId: string | undefined, name: string, attacks: unknown, strength: unknown) {
  if (cardId !== deathwingTerminatorSquadId || key(name) !== 'chainfist') return name;
  if (number(attacks) === 2 && number(strength) === 8) return 'Chainfist – Standard';
  if (number(attacks) === 3 && number(strength) === 12) return 'Chainfist – Hunter';
  return name;
}

async function loadCatalogue(): Promise<Catalogue> {
  const { files } = await gdcManifest();
  const index: Catalogue = new Map();
  const batches = await Promise.all(files.map(async ({ id, count }) => {
    const dataset = z.object({ datasheets: z.array(z.unknown()).length(count) }).parse(await gdcFaction(id));
    return dataset.datasheets.map(raw => ({ ...card.parse(raw), factionId: id }));
  }));
  for (const entry of batches.flat()) {
    if (entry.id === deathwingTerminatorSquadId) for (const group of entry.meleeWeapons ?? []) {
      group.profiles = group.profiles.map(raw => {
        const parsed = weaponStats.safeParse(raw);
        if (!parsed.success || !parsed.data.name) return raw;
        const { name, attacks, strength, a, s } = parsed.data;
        const title = typeof name === 'string' ? name : name.en;
        const corrected = deathwingChainfistName(entry.id, title, attacks ?? a, strength ?? s);
        return corrected === title ? raw : { ...raw as object, name: { en: corrected } };
      });
    }
    const name = key(entry.name.en);
    const group = index.get(name) ?? [];
    group.push(entry);
    index.set(name, group);
  }
  return index;
}

function consensus<T>(options: T[]): T | null {
  return options.length && options.every(item => JSON.stringify(item) === JSON.stringify(options[0])) ? options[0] : null;
}

function catalogueWeaponModes(card: Card, name: string) {
  for (const group of [...(card.rangedWeapons ?? []), ...(card.meleeWeapons ?? [])]) {
    if (group.profiles.length < 2) continue;
    const profiles = group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const name = parsed.success ? parsed.data.name : undefined;
      return name ? [{ raw, name: typeof name === 'string' ? name : name.en }] : [];
    });
    const sameGroup = profiles.length > 1 && profiles.every(profile => weaponProfileGroup(profile) === weaponProfileGroup({ name }));
    if (!sameGroup && (!card.factionId || !profiles.some(profile => key(profile.name) === key(name)))) continue;
    return { profiles, modeGroup: profiles.map(profile => key(profile.name)).sort().join(' | '), sameGroup };
  }
}

function readWeaponDistance(name: string, stats: z.infer<typeof weaponStats>) {
  const result = rangedWeaponDistance.safeParse({ name, range: number(stats.range),
    melta: hasMelta({ keywords: stats.keywords ?? [], rulesText: stats.abilities }) ? true : undefined });
  return result.success ? result.data : undefined;
}

function catalogueDistance(name: string, cards: Card[]) {
  const ranges = cards.flatMap(card => (card.rangedWeapons ?? []).flatMap(weapon => weapon.profiles.flatMap(profile => {
    const parsed = weaponStats.safeParse(profile);
    if (!parsed.success || !parsed.data.name) return [];
    const title = typeof parsed.data.name === 'string' ? parsed.data.name : parsed.data.name.en;
    const stats = key(title) === key(name) ? readWeaponDistance(name, parsed.data) : undefined;
    return stats ? [stats] : [];
  })));
  const range = consensus(ranges.map(entry => entry.range));
  return range === null ? undefined : { name, range, melta: ranges.every(entry => entry.melta) ? true as const : undefined };
}

export function normalizeRoster(payload: unknown, catalogue: Catalogue = new Map()): Roster {
  const { order = [], armyData: stored, units } = yellowScribe.parse(payload);
  const armyData = stored ?? units ?? {};
  const ids = [...new Set([...order, ...Object.keys(armyData)])].filter(id => Object.hasOwn(armyData, id));
  const indices = new Map(ids.map((id, index) => [id, index]));
  return roster.parse(ids.map(id => {
    const entry = armyData[id];
    const cards = catalogue.get(key(entry.name)) ?? [];
    const exportedModels = Object.values(entry.models.models);
    const declaredWarlord = entry.warlord || hasKeyword(entry.keywords, 'WARLORD')
      ? exportedModels.find(model => key(model.name) === key(entry.name)) ?? exportedModels[0] : undefined;
    const singleModelName = new Set(exportedModels.map(model => key(model.name))).size === 1;
    const unitHull = singleModelName ? hulls.get(key(entry.name)) : undefined;
    const models = exportedModels.map(model => {
      const explicitProfile = model.profileID && Object.hasOwn(entry.modelProfiles, model.profileID) ? entry.modelProfiles[model.profileID] : undefined;
      const byName = Object.hasOwn(entry.modelProfiles, model.name) ? entry.modelProfiles[model.name] : undefined;
      const own = explicitProfile ?? byName ?? Object.values(entry.modelProfiles).find(item => item.name && key(item.name) === key(model.name));
      const farstalkerLeader = key(entry.name) === 'kroot farstalkers' && key(model.name) === 'kroot kill-broker';
      const statName = farstalkerLeader ? 'kroot farstalker' : key(model.name);

      const modelCards = catalogue.get(key(model.name));
      const matchingCards = modelCards ?? (singleModelName ? cards : []);
      const fallback = consensus((modelCards ?? cards).map(item => item.stats?.find(stat => {
        const name = typeof stat.name === 'string' ? stat.name : stat.name?.en;
        return name && key(name) === statName;
      }) ??
        (item.stats?.length === 1 && (modelCards || singleModelName || declaredCompositionModels(item.composition).some(entry =>
          compositionModelKey(entry.name) === compositionModelKey(model.name))) ? item.stats[0] : null)));
      const listedKeywords = consensus(matchingCards.map(item =>
        item.keywords?.flatMap(word => word.en ? [transportKeyword(word.en)] : []).sort() ?? []));
      const exported = model.base;
      const exportedSize: Footprint | null = exported && exported.w > 0 && exported.h > 0
        ? exported.shape === 'round' ? { shape: 'round', diameter: exported.w }
          : { shape: exported.shape, width: exported.w, length: exported.h }
        : null;
      const tankbustaSize = key(entry.name) === 'tankbustas' &&
        cards.some(card => /^32mm,\s*40mm$/i.test(card.baseSize?.en ?? '')) &&
        (key(model.name) === 'nob' ? base('40mm') : key(model.name) === 'tankbusta' ? base('32mm') : undefined);
      const baseModelName = key(entry.name) === 'neurogaunts' && key(model.name) === 'neurogaunt nodebeast'
        ? 'Nodebeast' : kriegHeavyWeaponsGunner(entry.name, model.name) ? 'Heavy Weapons Squad' : model.name;
      const farstalkerSize = key(entry.name) === 'kroot farstalkers' && !farstalkerLeader &&
        ['kroot farstalker', 'kroot hound'].includes(key(model.name))
        ? consensus(cards.map(item => namedBase(item.baseSize?.en ?? '', 'Other models'))) : null;
      const listedSize = exportedSize ?? (tankbustaSize || undefined) ?? farstalkerSize ??
        consensus(matchingCards.map(item => base(item.baseSize?.en ?? ''))) ??
        consensus(cards.map(item => namedBase(item.baseSize?.en ?? '', baseModelName) ?? (fallback ? base(item.baseSize?.en ?? '') : null)));
      const measured = hulls.get(key(model.name)) ?? unitHull;
      const hullDefault = measured && !listedSize ? measured : undefined;
      const listedHull = consensus(matchingCards.map(item => key(item.baseSize?.en ?? ''))) === 'hull';
      const missingHull = !listedSize && !hullDefault && (exported?.shape === 'hull' || listedHull || hullNames.has(key(model.name)) ||
        (singleModelName && hullNames.has(key(entry.name))));
      const factionCards = cards.length ? cards : matchingCards;
      const exportedKeywords = model.keywords ?? entry.keywords;
      const compatibleCards = factionCards.filter(item => {
        const words = new Set(item.keywords?.flatMap(word => word.en ? [normalizeKeyword(word.en)] : []));
        return exportedKeywords.every(word => words.has(normalizeKeyword(word)));
      });
      const listedFactions = consensus((compatibleCards.length ? compatibleCards : factionCards).map(item =>
        item.factions?.map(transportKeyword).sort() ?? []));
      const weapons: z.infer<typeof equippedWeapon>[] = [];
      const unresolvedWeapons: string[] = [];
      const rangedWeaponDistances: RangedWeaponDistance[] = [];
      const candidates = compatibleCards.length ? compatibleCards : factionCards;
      const supportsNarthecium = /^(?:grey knights terminator squad|brotherhood terminator squad|paladin squad)(?: \(.+\))?$/i.test(entry.name);
      const narthecium = supportsNarthecium && model.number === 1 &&
        model.weapons?.some(weapon => /^(?:apothecary's )?narthecium$/i.test(normalizeKeyword(weapon.name)));
      const orbUnit = /^(?:overlord(?: with translocation shroud)?|lokhust lord|catacomb command barge)(?: \(.+\))?$/i.test(entry.name);
      const resurrectionOrb = orbUnit && model.weapons?.some(weapon => normalizeKeyword(weapon.name) === 'resurrection orb') &&
        !model.weapons.some(weapon => ['tachyon arrow', 'nanoscarab amulet'].includes(normalizeKeyword(weapon.name)));
      const dataTether = /^(?:serberys raiders|skitarii rangers|skitarii vanguard)$/i.test(entry.name) &&
        model.weapons?.some(weapon => normalizeKeyword(weapon.name) === 'enhanced data-tether');
      const archaeopter = /^archaeopter (?:fusilave|stratoraptor|transvector)$/i.test(entry.name);
      const chaff = archaeopter && model.weapons?.some(weapon => normalizeKeyword(weapon.name) === 'chaff launcher');
      const masterVox = candidates.some(card => card.abilities?.wargear?.some(ability => key(ability.name.en) === 'master vox')) &&
        model.weapons?.some(weapon => normalizeKeyword(weapon.name) === 'master vox');
      const simulacrumImperialis = candidates.some(card =>
        card.abilities?.wargear?.some(ability => key(ability.name.en) === 'simulacrum imperialis')) &&
        model.weapons?.some(weapon => normalizeKeyword(weapon.name) === 'simulacrum imperialis');
      const iconOfKhorne = candidates.some(card =>
        card.abilities?.wargear?.some(ability => key(ability.name.en) === 'icon of khorne')) &&
        model.weapons?.some(weapon => normalizeKeyword(weapon.name) === 'icon of khorne');
      const chaosIcon = hasChaosIcon(candidates, model.name, model.weapons?.map(weapon => weapon.name) ?? []);
      const servoScribes = /^krieg command squad(?: \(.+\))?$/i.test(entry.name) &&
        model.weapons?.some(weapon => /^servo[-‐‑]scribes$/i.test(normalizeKeyword(weapon.name)));
      const markerDrone = candidates.some(card => card.factionId === 'tau' &&
        card.abilities?.wargear?.some(ability => key(ability.name.en) === 'marker drone')) &&
        model.weapons?.some(weapon => normalizeKeyword(weapon.name) === 'marker drone');
      const guardianDrone = candidates.some(card => card.factionId === 'tau' &&
        card.abilities?.wargear?.some(ability => key(ability.name.en) === 'guardian drone')) &&
        model.weapons?.some(weapon => normalizeKeyword(weapon.name) === 'guardian drone');
      const shieldDrones = candidates.some(card => card.factionId === 'tau' &&
        card.abilities?.wargear?.some(ability => key(ability.name.en) === 'shield drone'))
        ? model.weapons?.filter(weapon => normalizeKeyword(weapon.name) === 'shield drone')
          .reduce((count, weapon) => count + ('count' in weapon ? weapon.count : weapon.number), 0) : undefined;
      const helixGauntlet = candidates.some(card => card.abilities?.wargear?.some(ability => key(ability.name.en) === 'helix gauntlet')) &&
        model.weapons?.some(weapon => normalizeKeyword(weapon.name) === 'helix gauntlet');
      const nuncioAcquila = candidates.some(card => card.abilities?.wargear?.some(ability => key(ability.name.en) === 'nuncio-acquila')) &&
        model.weapons?.some(weapon => normalizeKeyword(weapon.name) === 'nuncio-acquila');
      const equippedRadial = equippedRadialWargear(candidates, (model.weapons ?? []).map(weapon => weapon.name), model.name);
      const mine = /^kasrkin(?: \(.+\))?$/i.test(entry.name) ? 'Melta Mine' :
        /^krieg combat engineers(?: \(.+\))?$/i.test(entry.name) ? 'Remote Mine' :
        /^wolf scouts(?: \(.+\))?$/i.test(entry.name) ? 'Haywire Mine' : undefined;
      const groundMineEquipment = mine && model.number === 1 &&
        model.weapons?.some(weapon => normalizeKeyword(weapon.name) === normalizeKeyword(mine)) ? mine : undefined;
      for (const item of model.weapons ?? []) {
        if (masterVox && normalizeKeyword(item.name) === 'master vox') continue;
        if (simulacrumImperialis && normalizeKeyword(item.name) === 'simulacrum imperialis') continue;
        if (iconOfKhorne && normalizeKeyword(item.name) === 'icon of khorne') continue;
        if (chaosIcon && normalizeKeyword(item.name) === 'chaos icon') continue;
        if (servoScribes && /^servo[-‐‑]scribes$/i.test(normalizeKeyword(item.name))) continue;
        if (markerDrone && normalizeKeyword(item.name) === 'marker drone') continue;
        if (guardianDrone && normalizeKeyword(item.name) === 'guardian drone') continue;
        if (shieldDrones && normalizeKeyword(item.name) === 'shield drone') continue;
        const droneWeapon = tauDroneWeapons[key(item.name)];
        if (droneWeapon && candidates.some(card => card.factionId === 'tau' &&
            card.abilities?.wargear?.some(ability => key(ability.name.en) === key(item.name)))) {
          weapons.push({ ...droneWeapon, count: 'count' in item ? item.count : item.number });
          continue;
        }
        if (helixGauntlet && normalizeKeyword(item.name) === 'helix gauntlet') continue;
        if (nuncioAcquila && normalizeKeyword(item.name) === 'nuncio-acquila') continue;
        if (groundMineEquipment && normalizeKeyword(item.name) === normalizeKeyword(groundMineEquipment)) continue;
        if (orbUnit && normalizeKeyword(item.name) === 'resurrection orb') continue;
        if (dataTether && normalizeKeyword(item.name) === 'enhanced data-tether') continue;
        if (archaeopter && normalizeKeyword(item.name) === 'command uplink') continue;
        if (/^drakolithe$/i.test(item.name) && /^dragon knights(?: \(.+\))?$/i.test(entry.name)) continue;
        if (/^plasmacyte$/i.test(item.name) && /^(skorpekh|ophydian) destroyers(?: \(.+\))?$/i.test(entry.name)) continue;
        if (/^(?:aspect|incubi) shrine token$/i.test(item.name)) continue;
        if (/^ratling battlemutt$/i.test(item.name) && /^ratlings(?: \(.+\))?$/i.test(entry.name)) continue;
        if (supportsNarthecium && /^(?:apothecary's )?narthecium$/i.test(normalizeKeyword(item.name))) continue;
        if (/^canoptek macrocytes$/i.test(entry.name) && normalizeKeyword(item.name) === 'nanoscarab projector') continue;
        if (equippedRadial.some(rule => proximityMoveRuleKey(rule) === proximityMoveRuleKey(item.name))) continue;
        if ('count' in item) {
          weapons.push(item);
          continue;
        }
        const exported = entry.weapons && Object.hasOwn(entry.weapons, item.name) ? entry.weapons[item.name] : undefined;
        const modes = consensus(candidates.map(card => catalogueWeaponModes(card, item.name)));
        const catalogueProfiles = consensus(candidates.map(card => [card.rangedWeapons, card.meleeWeapons].flatMap(groups => {
          const matching = (groups ?? []).flatMap(weapon => weapon.profiles).filter(raw => {
            const parsed = weaponStats.safeParse(raw);
            const name = parsed.success ? parsed.data.name : undefined;
            return !!name && key(typeof name === 'string' ? name : name.en) === key(item.name);
          });
          const profile = matching.length === 1 ? weaponFromStats(matching[0], item.name, item.number) : undefined;
          return profile ? [profile] : [];
        }))) ?? [];
        if (modes?.sameGroup && !model.weapons?.some(profile => key(profile.name) !== key(item.name) &&
            modes.profiles.some(mode => key(mode.name) === key(profile.name)))) {
          const resolvedModes = modes.profiles.flatMap(profile => {
            const resolved = weaponFromStats(profile.raw, profile.name, item.number);
            return resolved ? [{ ...resolved, modeGroup: modes.modeGroup }] : [];
          });
          if (resolvedModes.length === modes.profiles.length) {
            weapons.push(...resolvedModes, ...catalogueProfiles.filter(profile =>
              resolvedModes.every(mode => (mode.range === null) !== (profile.range === null))));
            continue;
          }
        }
        const exportedProfile = weaponFromStats(exported, item.name, item.number);
        const resolved = exportedProfile ? [exportedProfile, ...catalogueProfiles.filter(profile =>
          (profile.range === null) !== (exportedProfile.range === null))] : catalogueProfiles;
        if (resolved.length) weapons.push(...resolved.map(profile => modes?.modeGroup && modes.profiles.some(({ name }) => key(name) === key(profile.name)) ?
          { ...profile, modeGroup: modes.modeGroup } : profile));
        else {
          unresolvedWeapons.push(item.name);
          const source = weaponStats.safeParse(exported);
          const distance = source.success ? readWeaponDistance(item.name, source.data) : undefined;
          const catalogue = catalogueDistance(item.name, candidates);
          const ranged = distance && catalogue?.melta ? { ...distance, melta: true as const } : distance ?? catalogue;
          if (ranged) rangedWeaponDistances.push(ranged);
        }
      }
      const modelKeywords = [...new Map([
        ...(model.keywords ?? (entry.keywords.length ? entry.keywords.filter(word => !hasKeyword([word], 'WARLORD')) : listedKeywords ?? [])),
        ...(entry.factionKeywords ?? listedFactions ?? []),
        ...(model === declaredWarlord ? ['WARLORD'] : []),
      ].map(word => [normalizeKeyword(word), word])).values()];
      const exportedRules = Object.values(entry.abilities ?? {}).flatMap(ability => {
        const parsed = z.object({ name: text }).safeParse(ability);
        return parsed.success ? [parsed.data.name] : [];
      });
      const catalogueRules = consensus(candidates.map(card => [
        ...(card.abilities?.core ?? []), ...(card.abilities?.faction ?? []), ...(card.abilities?.other ?? []),
      ].map(rule => rule.name.en).sort())) ?? [];
      const rules = [...new Set([...exportedRules.filter(rule => !equippedRadialRules.has(proximityMoveRuleKey(rule))), ...catalogueRules,
        ...equippedRadial])].slice(0, 50);
      return {
        name: model.name,
        count: model.number,
        narthecium: narthecium ? true as const : undefined,
        helixGauntlet: helixGauntlet ? true as const : undefined,
        nuncioAcquila: nuncioAcquila ? true as const : undefined,
        resurrectionOrb: resurrectionOrb || undefined,
        enhancedDataTether: dataTether || undefined,
        commandUplink: chaff ? false : undefined,
        groundMineEquipment,
        masterVox: masterVox ? true as const : undefined,
        simulacrumImperialis: simulacrumImperialis ? true as const : undefined,
        iconOfKhorne: iconOfKhorne ? true as const : undefined,
        chaosIcon: chaosIcon ? true as const : undefined,
        servoScribes: servoScribes ? true as const : undefined,
        markerDrone: markerDrone ? true as const : undefined,
        guardianDrone: guardianDrone ? true as const : undefined,
        shieldDrones: shieldDrones || undefined,
        keywords: smokeReplacedByWargear(entry.name, equippedRadial) ?
          modelKeywords.filter(word => !hasKeyword([word], 'SMOKE')) : modelKeywords,
        rules: rules.length ? rules : undefined,
        movement: hasKeyword(modelKeywords, 'AIRCRAFT') ? 0 : stat('m', own?.m, fallback?.m),
        wounds: stat('w', own?.w, fallback?.w),
        oc: hasKeyword(modelKeywords, 'AIRCRAFT') ? 0 : stat('oc', own?.oc, fallback?.oc),
        footprint: listedSize ?? (hullDefault ? { shape: 'hull', length: hullDefault.length, width: hullDefault.width } : null),
        footprintSource: hullDefault?.source,
        footprintHint: missingHull ? 'hull' : undefined,
        transport: model.transport,
        toughness: defenceStat(1, 100, own?.t, fallback?.t),
        save: defenceStat(2, 7, own?.sv, fallback?.sv),
        leadership: defenceStat(2, 12, own?.ld, fallback?.ld),
        invulnerable: defenceStat(2, 6, own?.insv, own?.invsv, own?.inv, fallback?.insv, fallback?.invsv, fallback?.inv,
          singleModelName ? consensus(candidates.map(card => card.abilities?.invul?.value)) : undefined),
        weapons: model.weapons ? weapons : undefined,
        unresolvedWeapons: unresolvedWeapons.length ? unresolvedWeapons : undefined,
        rangedWeaponDistances: rangedWeaponDistances.length ? rangedWeaponDistances : undefined,
      };
    });
    if (entry.models.totalNumberOfModels !== undefined &&
        entry.models.totalNumberOfModels !== models.reduce((sum, model) => sum + model.count, 0)) {
      throw new MatchError('Экспорт содержит несогласованное число моделей', 422);
    }
    const cost = number(entry.points);
    const points = cost !== null && Number.isInteger(cost) && cost >= 0 && cost <= 10000 ? cost : undefined;
    const attachedTo = entry.attachedTo ? indices.get(entry.attachedTo) : undefined;
    const enhancements = typeof entry.enhancements === 'string' ? [entry.enhancements] :
      entry.enhancements?.map(item => typeof item === 'string' ? item : item.name);
    const unit = { name: entry.name, models, points, attachedTo, enhancements };
    const capacity = drakolitheCapacity(unit);
    const tokens = Object.values(entry.models.models).flatMap(model => model.weapons ?? [])
      .filter(item => /^drakolithe$/i.test(item.name))
      .reduce((count, item) => count + ('count' in item ? item.count : item.number), 0);
    const drakolithe = capacity > 0 && tokens <= capacity && (tokens === 2 || tokens === 4) ? tokens : undefined;
    const plasmacytes = Object.values(entry.models.models).flatMap(model => model.weapons ?? [])
      .filter(item => /^plasmacyte$/i.test(item.name))
      .reduce((count, item) => count + ('count' in item ? item.count : item.number), 0);
    const ratlingBattlemutt = canEquipRatlingBattlemutt(unit) && Object.values(entry.models.models).some(model =>
      model.weapons?.some(item => /^ratling battlemutt$/i.test(item.name)));
    const shrineTokens = Object.values(entry.models.models).flatMap(model => model.weapons ?? [])
      .filter(item => normalizeKeyword(item.name) === normalizeKeyword(shrineTokenName(unit)))
      .reduce((count, item) => count + ('count' in item ? item.count : item.number), 0);
    return { ...unit, drakolithe, plasmacytes: plasmacytes > 0 && plasmacytes <= plasmacyteCapacity(unit) ? plasmacytes : undefined,
      ratlingBattlemutt: ratlingBattlemutt || undefined, shrineTokens: shrineTokens > 0 && shrineTokens <= shrineTokenCapacity(unit) ? shrineTokens : undefined };
  }));
}

function getCatalogue() {
  return cached ??= loadCatalogue();
}

function supportedModelRules(cards: NonNullable<ReturnType<Catalogue['get']>>) {
  if (!cards.length) return [];
  const names = (card: typeof cards[number]) => {
    const rules = [...(card.abilities?.core ?? []), ...(card.abilities?.other ?? []), ...(card.abilities?.faction ?? []),
      ...(card.abilities?.primarch ?? []).flatMap(group => group.abilities ?? []),
      ...(card.abilities?.special ?? []).filter(rule => ['rites of teleportation', 'lord of the eightbound', 'holy mission', 'holy vanguard',
        "archon's retinue", 'atttached unit', 'lord of the host', 'vanguard protocols', 'loyal protector', 'support artillery', 'using sir hekhtur',
        'compact'].includes(proximityMoveRuleKey(rule.name.en))),
      ...(card.abilities?.wargear ?? []).filter(ability => ['aquiline prow', 'cherub', 'cherubs', 'flip belt', 'glovodan psyber-eagle']
        .includes(proximityMoveRuleKey(ability.name.en)))]
      .map(ability => ability.name.en);
    for (const group of card.abilities?.primarch ?? []) {
      if (group.name && /\(psyker level \d+\)$/i.test(group.name.en)) rules.push(group.name.en);
    }
    const damaged = card.abilities?.damaged;
    const range = /^1\s*[-–‑−]\s*(\d+)\s+wounds remaining$/i.exec(damaged?.range?.en ?? '')?.[1];
    if (range && /subtract 1 from the hit roll/i.test(damaged?.description?.en ?? '')) rules.push('Damaged ' + range);
    const damageOC = /subtract ([1-9]\d*) from this model[’']s objective control characteristic/i.exec(damaged?.description?.en ?? '')?.[1];
    if (range && damageOC) rules.push('Damaged ' + range + ' OC -' + damageOC);
    return rules;
  };
  return names(cards[0]).filter(rule => (['never too busy to fight', 'tactical mainstay', 'network override',
    'sentinel protocols (once per phase, per unit)', 'defensive array (once per phase, per unit)', 'sentry programming (once per phase, per unit)', 'hive defences',
    'predictive guidance', 'brutal example', 'deathstrike missile', 'aerial deployment', 'aggressive advance', 'blitz', 'blur of movement', 'attuned onslaught', 'bloodlust', 'black rage', 'codex adept',
    'carrier wave', 'lord of badab', 'unclean icon', 'meet your quota!', 'seekers of divine arcana', 'unflinching determination', 'extraction of fresh disease', 'trophy takers',
    'champion slayer', 'hunter of souls', 'swallow whole', 'spirit leech', 'daemonkin', 'jolly gutpipes', 'sickening vitality', 'optimised gait', 'ram jets', 'split',
    'sacrificial dagger', 'sacrificial blessing', 'beast handler', 'blackwing mantle (once per phase, per army)', 'mysterious saviours', 'pouncing leap', 'protection protocols',
    'relentless avalanche', 'snarling protector', 'cruel amusement', 'embodied prophecy', 'harbinger of death', 'master of magicks',
    'altered reality', 'glimpse of eternity', "hero of lion's gate (once per battle, per unit)", 'branching fates',
    'chaos familiar', 'resilient organism', 'surgeon acolyte',
    'formless horror', 'shadow of khorne', 'burning lance', 'exemplar of the einhyr', 'the bloody-handed',
    'agent of discord', 'guns blazing', 'one-man army', 'multi-threat eliminator', 'final duty',
    'malign presence', 'mind like a steel trap', 'one head looks back', 'reign of confusion',
    'legendary freeblade', 'line-breaker', 'siege shield', 'workshop', 'kill team', 'shock charge', 'brutalis charge (once per phase, per unit)',
    'veiling smoke (once per phase, per unit)',
    'destroyer of futures (once per phase, per unit)',
    'captain of the honour guard', 'loyal protector', 'support artillery', 'leader', 'support', 'incensor cherub',
    'prioritised efficiency', 'computational mastermind', 'ancestral fortune', 'resource transmutation', 'seized opportunity',
    'using sir hekhtur',
    'watcher in the dark (once per battle, per unit)',
    'rod of the war forge', 'mechanicus bodyguard', 'repulsor grid', 'flickerjump', 'empyric ambush', 'psychic barrier', 'malign wardings', 'airborne insertion',
    'deff from the shadows (first battle round onwards)',
    'quickening (psychic level 1)', 'transfixing gaze (psychic level 2)', 'unstable energies', 'daemonic patrons', 'exploding horrors',
    'ammo runts (once per battle, per unit)', 'biological warfare', 'twisted science',
    'fiery conviction', 'litany of deeds', 'recount the deeds of the saints', 'righteous repugnance', 'unleash wrath',
    'primarch of the first legion', 'surrogate hosts', 'backroom deals', 'let loose the wolves', 'old greymanes', 'taktikal know-wotz', 'bloody fury', 'blinding spray',
    'psychic familiar', 'spirit mark', 'cult infiltration', 'overkill', 'extreme mobility', 'choreographer of war', 'onslaught',
    'on the hunt', 'one scalpel short of a medpack', 'strategic knowledge', 'flexible asset', 'full throttle',
    'cutting down the foe', 'devastating assault', 'hammerhand', 'impetuous glory', 'jungle fighters', 'leading the charge', 'mandiblasters', 'rapid assault',
    'high king of fenris (once per battle round, per unit)', 'eternity gate', 'drop pod assault', 'termite assault', 'deployment complete',
    'miraculous saviour (once per battle, per army)',
    'rites of teleportation', 'lord of the eightbound', 'thunderhawk insertion',
    'bestial raiders', 'quantum invader', 'aerial assault', 'aerial seeding',
    'infiltrators', 'hive commander', 'seed spore mines', 'bounding leap', 'floating death', 'super-heavy walker', 'code chivalric',
    'strategic commander', 'tactical leader (once per battle round, per army)', 'grinding line-breaker (once per phase, per unit)',
    'bio-minefield', 'deep strike', 'stealth', 'burning spray', 'defensive stance', 'spore mine cysts', 'shadow in the warp',
    'psychic terror', 'neuroloids', 'node lash', 'fear of the unseen', 'feeder tendrils', 'neural disruption',
    'singular purpose',
    'psychological saboteur', 'hyperspace hunters', 'hypersensory abilities', 'devastating charge', 'mobbed', 'horrifying visage',
    'harbinger of despair', 'neocapacitor shields', 'idol of belligerence', 'waaagh! effigy',
    'elevated strider', 'dynamic efficiency', 'relentless combatants', 'daemon primarch of slaanesh',
    'self-repair mechanisms', 'repair auto-simulacra', 'unstoppable monster', 'regenerating monstrosities', 'tears of isha', 'choice samples',
    'reanimation protocols', 'nanoscarab reanimation beam', 'repair barge', 'vanguard of the dark city', "archon's will",
    'aethersails', 'flank speed', 'revenant jet pack', 'translocation shroud', 'whirling death',
    'a worthy skull', 'bloody spectacle', 'skulls for khorne', 'will of iron', 'broad spectrum data-tether',
    'gheistskull', 'primed and ready', 'grenadiers', "drive-by skorchin'", 'subterranean explosives',
    'rapid embarkation', 'mount up!', 'invasion beams', 'lithe embarkation', 'aerialists', 'combat embarkation', 'authority of the inquisition', 'compact',
    'terror from the deep', 'grim determination', 'lord castellan', 'senior officer', 'mechanised spearhead', 'for the greater good',
    'target uploaded', 'precise targeting', 'forward observers', 'coordinated strike', 'acts of faith', 'stirring rhetoric',
    'solemn procession', 'cherub', 'cherubs', 'power from pain', 'matchless swiftness',
    'acrobatic gladiators', 'pain adept', 'pain engine', 'hatred eternal', 'master of blades',
    'battlefield butchery', 'decapitating strikes', 'brides of death', 'splinter racks', 'winged strike',
    'archon of the poisoned tongue', 'rapid deployment', 'lithe agility', 'fleshcraft', 'pain parasite',
    'torture device', "assassins' poisons", 'experimental enhancements', 'mindless killing machines', 'waaagh!', 'da boss', 'transhuman strategist', 'curse of the wulfen',
    "thievin' scavengers",
    'blessings of khorne', 'idol of blessed blood', 'reborn in blood'].includes(normalizeKeyword(rule)) ||
    ['dark pacts', 'dark destiny', 'despoilers', 'daemonforge', 'dark ascension', 'unholy bloodshed'].includes(normalizeKeyword(rule)) ||
    ['doctrina imperatives', 'combat doctrines', 'strategic acumen', 'master tactician', 'masterful tactician', 'author of the codex',
      'master of shadows', 'cerebrex logic engine', 'master strategist', 'grand master of the ravenwing',
      'demi-company commander (once per turn, per unit)'].includes(normalizeKeyword(rule)) ||
    ['battle focus', 'fleet of foot', 'superlative strategist', 'indomitable strength of will'].includes(normalizeKeyword(rule)) ||
    ['cabal of sorcerers', 'arch-sorcerer of tzeentch', 'lord of the planet of the sorcerers', 'immaterial flare'].includes(normalizeKeyword(rule)) ||
    ['spirit snare', 'ensorcelled annihilation', 'ensorcelled destruction'].includes(normalizeKeyword(rule)) ||
    ["nurgle's gift (aura)", 'gift of poxes', 'blistering fusillade', 'diseased malice', 'gift of contagion',
      'host of plagues', 'death approaches', 'spore-laced shock waves', 'metalophagic infection', 'explosive blight'].includes(normalizeKeyword(rule)) ||
    ['harbingers of dread', 'dread dominion', 'infernal aegis', 'dark fervour', 'huntmaster', 'consumed with hunger',
      'offerings for the dark gods', 'preysight', 'taskmaster', 'frenzied rampage', 'close-range killers', 'the shadow of chaos', "martial ka'tah", "master of ka'tahs", 'thrill seekers',
      'assault ramp', 'assault vehicle', 'cult ambush', 'teleport homer', 'hover', 'flip belt', 'self repair', 'self-repair', 'narthecium',
      'voice of new truths', 'drone harassment tactics', 'canticles of the omnissiah', 'warmaster', 'the warmaster',
      'temple relics', 'triarch abilities', 'shadow form abilities', 'wrathful presence', 'unearthly power',
      'hero of hades hive'].includes(proximityMoveRuleKey(rule)) ||
    chargeImpactRules.some(impact => key(impact.name) === key(rule)) ||
    [...airRaidRules.keys()].some(name => key(name) === key(rule)) ||
    groundMineRules.some(mine => !mine.bearer &&
      (key(mine.name) === key(rule) || key(mine.name + ' (Once per battle, per unit)') === key(rule))) ||
    shootingPowerRules.some(opening => key(opening.name) === key(rule)) ||
    reserveReturnRules.some(reserve => key(reserve.name) === key(rule)) ||
    closeDeepStrikeRules.some(name => key(name) === key(rule)) ||
    reserveDenialRules.some(name => key(name) === key(rule)) ||
    datasheetRedeployRules.some(redeploy => key(redeploy.name) === key(rule)) ||
    moveImpactRules.some(impact => proximityMoveRuleKey(impact.name) === proximityMoveRuleKey(rule)) ||
    (key(rule) === 'forwards, for blood!' || shootingReactionMoves.some(ability => proximityMoveRuleKey(ability.name) === proximityMoveRuleKey(rule))) ||
    afterShootingMoves.some(ability => proximityMoveRuleKey(ability.name) === proximityMoveRuleKey(rule)) ||
    huntedUnitRules.some(ability => normalizeKeyword(ability.rule) === normalizeKeyword(rule)) ||
    timedEnemyMarkRules.some(ability => proximityMoveRuleKey(ability.rule) === proximityMoveRuleKey(rule)) ||
    phaseAreaDamageRules.some(ability => proximityMoveRuleKey(ability.name) === proximityMoveRuleKey(rule)) ||
    [...fightOpeningMoraleRules, ...phaseMoraleRecoveryRules].some(ability => proximityMoveRuleKey(ability.name) === proximityMoveRuleKey(rule)) ||
    endFightMoveRules.some(ability => proximityMoveRuleKey(ability.name) === proximityMoveRuleKey(rule)) ||
    unrestrictedModelMovementRules.some(ability => proximityMoveRuleKey(ability) === proximityMoveRuleKey(rule)) ||
    datasheetFightOnDeathRules.some(ability => proximityMoveRuleKey(ability.name) === proximityMoveRuleKey(rule)) ||
    destructionRevivalRules.some(ability => proximityMoveRuleKey(ability.name) === proximityMoveRuleKey(rule)) ||
    modelRestorationRules.some(ability => !equippedRadialRules.has(key(ability)) && proximityMoveRuleKey(ability) === proximityMoveRuleKey(rule)) ||
    ['boon of death', 'inflamed reprisal', 'dance of death', 'soul eater', 'meet any challenge', 'planted explosives',
      'grasping tendrils', 'harpoon barbs', 'runes of fortune', 'mischief makers', 'guardians of the machine',
      'priority target identified', 'ds8 support turret', 'curse of the walking pox', 'crude surgery', 'catch dat red bit',
      'fix dat armour up', 'healing balms', 'grotesque regeneration', 'divine deliverance', 'euphoric strikes', 'malefic destruction', 'dark ritual',
      'vengeful exhortation', 'redeemer of the lost', 'strikes of retribution', 'intractable will', 'one last kill',
      'honour of ultramar', 'anvil of endurance', 'murder-maker', 'heroic last stand', 'death befitting an officer', 'inevitable death', 'ethereal form',
      'battle protocols', 'data-severed', 'frenzied metabolism', 'clever know-wotz', 'master of the forge', 'blessings of the omnissiah', 'gift of the iron wolf', 'rapturous blows',
      'thunderous head-butt', 'hammer aflame', 'adaptive instincts', 'bladeguard', 'cold and calculating', 'moment shackle', 'righteous fury',
      'prescience (psychic level 2)', 'force dome (psychic level 1)', 'might of heroes (psychic level 1)',
      'thunderous force (psychic level 1)', 'engulfing fear (psychic level 1)', 'whispers of the shadow forest (psychic level 1)',
      'shrouding (psychic level 1)', 'storm caller (psychic level 1)', 'soul sight (psychic level 1)', 'murderous hurricane (psychic level 1)',
      "tempest's wrath (psychic level 1)", 'warpath (psychic level 1)', 'veil of time (psychic level 1)',
      'da jump (psychic level 1, once per army, per battle round)', 'beastscent (psychic level 1)', 'warrior elite', 'parasitic infection', 'chitinous horrors',
      'mad dok', 'push dat bit back in', 'finest hour', 'zealot', 'servo-sentry', 'relics of the matriarchs', "powers of the c'tan",
      'disintegration beams', 'twisted sorceries', 'pious fervour', 'rokkit charge', 'psionic shield', 'rampart', 'vehement aggression',
      'shokk-boosta', 'transdimensional displacement', 'storm of vengeance', 'fated hero', 'nova charge', 'defend the divine work',
      'holy mission', 'warp rift firepower', 'hand of asuryan', 'extremis trigger word', 'geomantic hunters', "raider's due",
      'crush all who stand before us', 'librarius', 'fiery vengeance', "boss' ammo runt", 'frenzy',
      'malevolent arcing', 'concussive wave', 'harvester of souls', 'thundershock', 'lethal ichor', 'lord of the storm', 'daemonic ordnance',
      'chance for glory', 'fear incarnate', 'herald of the apocalypse', 'nightmare shroud', 'tocsin of misery', 'soulless horror',
      'executioner', 'grisly spectacle', 'plough through the enemy', 'tremor quake', "the emperor's grace", 'the stars are right', 'psychic veil',
      'martial honour', 'thrilling spectacle', 'kroot packmates', 'unholy vigour', 'might of titan', 'possessed lord', 'shieldbreaker',
      'gut hatch', 'rapid disembarkation', 'assault dropship', 'holy vanguard', 'blistering advance', 'fully loaded butchery',
      "archon's retinue", 'atttached unit', 'lord of the host', 'vanguard protocols',
      'rapid strike vehicle', 'raucous occupants', 'mobile command vehicle', 'faithful cenobytes', 'seed mucolids', 'seeker of the unfound',
      'outrider gangs', 'summon the cult', 'pheromone trail', 'swift ruin', 'hypersensory array'
    ].includes(proximityMoveRuleKey(rule)) || /\(psyker level \d+\)$/i.test(rule) ||
    cards.every(card => card.abilities?.other?.some(ability => ability.isBondsman && key(ability.name.en) === key(rule))) ||
    key(rule) === 'outflank' && cards.every(card => key(card.name.en) === 'scout bike squad') ||
    /^scouts\s+[1-9]\d*(?:["”″])?$/i.test(rule.trim()) ||
    securedObjectiveRules.some(name => key(name) === key(rule)) ||
    [...stratagemDiscountRules.keys()].some(name => normalizeKeyword(name) === normalizeKeyword(rule)) ||
    [...postShotImpactRules.keys()].some(name => key(name) === key(rule)) ||
    ["nazdreg's know-wotz", 'makari, hoist dat banner!'].includes(proximityMoveRuleKey(rule)) ||
    key(rule) === 'terminatus assault' && cards.every(card => card.factionId === 'deathwatch') ||
    !!deadlyDemiseExpression(rule) || ['unstable payload', 'armour obliteration', 'demolition charges', 'devastating refrain'].includes(key(rule)) ||
    /^lone operative(?:\s+[1-9]\d*["″”]?)?$/.test(key(rule)) ||
    /^firing deck\s+[1-9]\d*$/.test(key(rule)) ||
    /^feel no pain [2-6]\+(?: against mortal wounds)?$/.test(key(rule)) || /^damaged [1-9]\d*(?: oc -[1-9]\d*)?$/.test(key(rule)) ||
    proximityMoveRules.has(proximityMoveRuleKey(rule)) || rileByMovementRules.has(proximityMoveRuleKey(rule)) ||
    forcedEscapeRules.has(normalizeKeyword(rule)) || repairRuleNames.has(normalizeKeyword(rule)) || proximityMoveRuleKey(rule) === "pilin' out") &&
    cards.every(card => names(card).some(other => key(other) === key(rule))));
}

function explicitFactionCards(cards: Card[], keywords: readonly string[]) {
  const exported = new Set(keywords.map(transportKeyword));
  if (exported.has('IMPERIAL AGENTS')) exported.add('AGENTS OF THE IMPERIUM');
  return cards.filter(entry => entry.factions?.some(faction => exported.has(transportKeyword(faction))));
}

function parseOfficerOrders(card: Card, modelName: string, keywords: readonly string[]) {
  const text = card.abilities?.special?.find(ability => key(ability.name.en) === 'orders')?.description?.en;
  if (!text) return;
  const officers = card.modelKeywords?.filter(entry => entry.keywords.some(word => normalizeKeyword(word.en) === 'officer')) ?? [];
  if (officers.length ? !officers.some(entry => normalizeKeyword(entry.name.en) === normalizeKeyword(modelName)) :
      !hasKeyword(keywords, 'OFFICER') && (card.stats?.length ?? 0) !== 1) return;
  const limit = /can issue (?:up to )?(\d+) Order/i.exec(text)?.[1];
  const targets = [...text.matchAll(/\*\*(REGIMENT|SQUADRON|TITANIC|GAUNT[’']S GHOSTS)\*\*/gi)].map(match => match[1]);
  if (!limit || !targets.length) return;
  const restricted = /only issue(.+)/i.exec(text)?.[1];
  const allowed = restricted ? guardOrders.filter(order => normalizeKeyword(restricted).includes(normalizeKeyword(order))) : undefined;
  const range = card.abilities?.other?.some(ability => key(ability.name.en) === 'vox-net') ? 12 : 6;
  const parsed = officerOrders.safeParse({ limit: Number(limit), targets, range, allowed });
  return parsed.success ? parsed.data : undefined;
}

export async function loadMovementTraits() {
  const catalogue = await getCatalogue();
  const profileRules = new Map([...catalogue].map(([name, entries]) => [name, supportedModelRules(entries)]));
  const variantRules = new Map<string, string[]>();
  // Scuttling Walker has several datasheet variants. Match the unrestricted passage effect.
  const scuttling = new Set([...catalogue].flatMap(([name, cards]) => cards.every(entry =>
    entry.abilities?.other?.some(rule => key(rule.name.en) === 'scuttling walker' &&
      /move through models \(excluding titanic models\) and terrain features/i.test(
        (rule.description?.en ?? '').replace(/[*_]/g, '')))) ? [name] : []));
  return (state: Snapshot): Snapshot => {
    const ids = state.models?.flatMap(model => {
      const [, unitIndex, profileIndex] = model.id.split('-').map(Number);
      const unit = state.armies?.[model.owner]?.[unitIndex];
      const profile = unit?.models[profileIndex];
      const name = profile?.sourceUnit ?? unit?.name ?? model.unit;
      return scuttling.has(key(name)) || scuttling.has(key(model.name)) ? [model.id] : [];
    });
    let armies = state.armies;
    for (const seat of [1, 2] as const) {
      const units = armies?.[seat];
      const missingRules = (unit: Roster[number], model: Roster[number]['models'][number]) => {
        const name = key(model.sourceUnit ?? unit.name);
        const entries = catalogue.get(name);
        const explicit = entries && entries.length > 1 ? explicitFactionCards(entries, model.keywords) : [];
        let rules = profileRules.get(name) ?? [];
        if (entries && explicit.length && explicit.length < entries.length) {
          const variant = name + ':' + explicit.map(card => entries.indexOf(card)).join(',');
          rules = variantRules.get(variant) ?? supportedModelRules(explicit);
          variantRules.set(variant, rules);
        }
        return rules.filter(rule => !(model.cherubRemoved && ['cherub', 'cherubs'].includes(key(rule))) &&
          !model.rules?.some(existing => key(existing) === key(rule)));
      };
      if (!units?.some(unit => unit.models.some(model => missingRules(unit, model).length))) continue;
      armies = { ...armies, [seat]: units.map(unit => ({
        ...unit,
        models: unit.models.map(model => {
          const rules = missingRules(unit, model);
          return rules.length ? { ...model, rules: [...(model.rules ?? []), ...rules] } : model;
        }),
      })) };
    }
    return ids?.length || state.scuttlingWalkers || armies !== state.armies
      ? { ...state, armies, scuttlingWalkers: ids?.length ? ids : undefined } : state;
  };
}

function rosterFaction(units: Roster, catalogue: Catalogue, allowed?: ReadonlySet<string>) {
  const votes = new Map<string, number>();
  for (const name of new Set(units.flatMap(unit => [unit.name, ...unit.models.flatMap(model => model.sourceUnit ?? [])]).map(key))) {
    const matches = new Set((catalogue.get(name) ?? []).flatMap(card =>
      card.factionId && (!allowed || allowed.has(card.factionId)) ? [card.factionId] : []));
    for (const id of matches) votes.set(id, (votes.get(id) ?? 0) + 1);
  }
  const ranked = [...votes].sort((a, b) => b[1] - a[1]);
  return ranked[0] && ranked[0][1] > (ranked[1]?.[1] ?? 0) ? ranked[0][0] : undefined;
}

export async function inferRosterFaction(units: Roster, allowed: ReadonlySet<string>) {
  return rosterFaction(units, await getCatalogue(), allowed);
}

function permanentBearerWargear(cards: Card[], equipped: readonly string[]) {
  const modifiers = [];
  for (const name of new Set(equipped.map(key))) {
    if (name === 'shield drone') continue; // Drone wounds are already tracked separately.
    const description = consensus(cards.map(card => card.abilities?.wargear?.find(rule =>
      key(rule.name.en) === name)?.description?.en));
    if (!description) continue;
    const text = description.replace(/<[^>]+>|\*\*/g, '').trim();
    const passive = /^(?:The bearer|This model) (?:can FLY and )?has (.+?)(?:\.|$)/i.exec(text)?.[1];
    if (!passive) continue;
    const move = stat('m', /\bMove characteristic of (\d+)"?/i.exec(passive)?.[1]);
    const wounds = stat('w', /\bWounds characteristic of (\d+)/i.exec(passive)?.[1]);
    const extraWounds = Number(/^\+(\d+) W$/i.exec(passive)?.[1] ?? 0);
    const save = defenceStat(2, 7, /\bSave characteristic of (\d+\+)/i.exec(passive)?.[1]);
    const invulnerable = defenceStat(2, 6, /\b(\d+\+) (?:invulnerable save|InSv)\b/i.exec(passive)?.[1]);
    const fly = /^(?:The bearer|This model) can FLY and has /i.test(text);
    if (move !== null || wounds !== null || extraWounds || save !== undefined || invulnerable !== undefined || fly) {
      modifiers.push({ name, move, wounds, extraWounds, save, invulnerable, fly });
    }
  }
  return modifiers;
}

function catalogueAttachmentTargets(cards: Card[]): Roster[number]['attachmentTargets'] {
  if (!cards.length) return;
  const list = (card: Card) => {
    const datasheets = new Set((card.attachesTo ?? []).filter(entry => entry.targetType === 'datasheet').map(entry => key(entry.target)));
    // Some printed Support lists include Legends targets missing from the structured index.
    for (const ability of card.abilities?.special ?? []) {
      if (!['leader', 'support'].includes(key(ability.name.en))) continue;
      for (const match of (ability.description?.en ?? '').matchAll(/^\s*■\s*\*\*([^*]+)\*\*\s*$/gm)) datasheets.add(key(match[1]));
    }
    return { datasheets: [...datasheets].sort(), allKeywords: [...new Set((card.attachesTo ?? [])
      .filter(entry => entry.targetType === 'keyword').map(entry => key(entry.target)))].sort() };
  };
  const targets = consensus(cards.map(list));
  return targets && (targets.datasheets.length || targets.allKeywords.length) ? targets : undefined;
}

export async function enrichGdcRoster(units: Roster, preferGdc = false): Promise<Roster> {
  const catalogue = await getCatalogue();
  const inferred = rosterFaction(units, catalogue);
  const factionPresence = new Map<string, number>();
  if (preferGdc) for (const unit of units) {
    for (const word of new Set(unit.models.flatMap(model => model.keywords.map(transportKeyword)))) {
      factionPresence.set(word, (factionPresence.get(word) ?? 0) + 1);
    }
  }
  const vocabulary = new Set([...catalogue.values()].flatMap(cards => cards.flatMap(entry =>
    [...(entry.factions ?? []), ...(entry.keywords ?? []).flatMap(keyword => keyword.en ? [keyword.en] : [])]
      .map(transportKeyword))));
  const hasCalgar = units.some(unit => key(unit.name) === 'marneus calgar' || unit.models.some(model =>
    key(model.sourceUnit ?? model.name) === 'marneus calgar' || hasKeyword(model.keywords, 'MARNEUS CALGAR')));
  return units.map(unit => {
    const hostCards = catalogue.get(key(unit.name)) ?? [];
    const explicitHosts = explicitFactionCards(hostCards, unit.models.flatMap(model => model.keywords));
    const inferredHosts = inferred ? hostCards.filter(entry => entry.factionId === inferred) : [];
    return {
    ...unit,
    attachmentTargets: catalogueAttachmentTargets(explicitHosts.length ? explicitHosts : inferredHosts.length ? inferredHosts : hostCards),
    models: unit.models.map(model => {
      const cards = catalogue.get(key(model.sourceUnit ?? unit.name)) ?? catalogue.get(key(model.name)) ?? [];
      const exported = new Set(model.keywords.map(transportKeyword));
      const explicit = explicitFactionCards(cards, model.keywords);
      const inferredCards = inferred ? cards.filter(entry => entry.factionId === inferred) : [];
      const factionEvidence = (card: Card) => Math.max(0, ...(card.factions ?? []).map(word => factionPresence.get(transportKeyword(word)) ?? 0));
      const highestEvidence = Math.max(0, ...cards.map(factionEvidence));
      const alliedCards = highestEvidence ? cards.filter(card => factionEvidence(card) === highestEvidence) : cards;
      const candidates = explicit.length ? explicit : inferredCards.length ? inferredCards : alliedCards;
      const factions = consensus(candidates.map(entry => (entry.factions ?? []).map(transportKeyword).sort())) ?? [];
      const modelTypes = ['INFANTRY', 'BEAST', 'BEASTS', 'SWARM', 'VEHICLE', 'MONSTER', 'MOUNTED'];
      const catalogueTypes = hasKeyword(model.keywords, ...modelTypes) ? [] : consensus(candidates.map(card => {
        const specific = card.modelKeywords?.find(entry => compositionModelKey(entry.name.en) === compositionModelKey(model.name));
        return (specific?.keywords ?? card.keywords ?? []).flatMap(word => {
          const keyword = word.en && transportKeyword(word.en);
          return keyword && modelTypes.includes(keyword) ? [keyword] : [];
        }).sort();
      })) ?? [];
      const factionMatches = (entry: Card) => (entry.factions ?? []).filter(word => exported.has(transportKeyword(word))).length;
      const bestFactionMatch = Math.max(...candidates.map(factionMatches));
      const matchingTransportCards = candidates.filter(entry => factionMatches(entry) === bestFactionMatch);
      const inferredTransportCards = matchingTransportCards.filter(entry => entry.factionId === inferred);
      const fullyMatchedTransportCards = matchingTransportCards.filter(entry => entry.factions?.length === bestFactionMatch);
      const transportCards = inferredTransportCards.length ? inferredTransportCards : fullyMatchedTransportCards.length ?
        fullyMatchedTransportCards : matchingTransportCards;
      const equipped = [...(model.weapons ?? []).map(weapon => weapon.name), ...(model.unresolvedWeapons ?? []), ...(model.wargear ?? [])];
      const defencePlatform = candidates.some(entry => key(entry.name.en) === 'tidewall shieldline') &&
        equipped.some(item => transportKeyword(item) === 'TIDEWALL DEFENCE PLATFORM');
      const tigerShark = candidates.some(entry => key(entry.name.en) === 'tiger shark' &&
        entry.abilities?.wargear?.some(rule => key(rule.name.en) === 'transport bay'));
      const transportBay = tigerShark && !equipped.some(name => key(name).startsWith('skyspear missile rack'));
      const catalogueTransport: typeof model.transport = !tigerShark ? consensus(transportCards.map(entry => {
        if (key(entry.name.en) === 'tyrannocyte') return {
          capacity: 20, accepts: [], requires: ['TYRANIDS', 'INFANTRY'],
          additionalBays: [{ capacity: 1, requiresAny: [['TYRANIDS', 'MONSTER']], maxWounds: 12, baseSeats: 20 }],
          woundedModelSeats: { above: 1, seats: 3 },
        };
        const description = entry.transport?.en ?? entry.abilities?.special?.find(rule => key(rule.name.en) === 'transport')?.description?.en;
        return description ? readGdcTransport(description, vocabulary, equipped) : undefined;
      })) ?? undefined : undefined;
      const transport = tigerShark ? transportBay ? { capacity: 12, accepts: ['TACTICAL DRONES'] } : undefined :
        !preferGdc && model.transport && catalogueTransport?.splitUnits ? { splitUnits: catalogueTransport.splitUnits,
          splitCherub: catalogueTransport.splitCherub, ...model.transport } : (preferGdc ? catalogueTransport ?? model.transport : model.transport ?? catalogueTransport);
      const keywordLists = preferGdc ? candidates.map(card => {
        if (!card.keywords) return null;
        const specific = card.modelKeywords?.find(entry => compositionModelKey(entry.name.en) === compositionModelKey(model.name));
        const specificWords = specific?.keywords.map(word => transportKeyword(word.en)) ?? [];
        const common = card.keywords.flatMap(word => word.en ? [transportKeyword(word.en)] : []);
        const words = specificWords.some(word => modelTypes.includes(word)) ? common.filter(word => !modelTypes.includes(word)) : common;
        return [...new Set([...words, ...specificWords])].sort();
      }) : [];
      const allKeywordsKnown = keywordLists.length > 0 && keywordLists.every(words => words !== null);
      const catalogueKeywords = allKeywordsKnown ? keywordLists[0]!.filter(word => keywordLists.every(words => words!.includes(word))) : [];
      const controlledKeywords = [...modelTypes, 'AIRCRAFT', 'FORTIFICATION', 'TRANSPORT', 'DEDICATED TRANSPORT', 'FLY', 'WALKER', 'TITANIC'];
      const importedKeywords = model.keywords.filter(word => {
        const normalized = transportKeyword(word);
        return (!tigerShark || normalized !== 'TRANSPORT') && (!allKeywordsKnown || !controlledKeywords.includes(normalized) || keywordLists.some(words => words!.includes(normalized)));
      });
      const words = [...new Map([...importedKeywords, ...factions, ...catalogueTypes, ...catalogueKeywords.filter(word =>
        !tigerShark || word !== 'TRANSPORT'),
        ...(transportBay ? ['TRANSPORT'] : [])].map(keyword => [transportKeyword(keyword), keyword])).values()];
      const equippedRadial = equippedRadialWargear(candidates, equipped, model.name);
      if (equippedRadial.some(rule => key(rule) === 'flare launcher') && !words.some(word => transportKeyword(word) === 'SMOKE')) words.push('SMOKE');
      const catalogueRules = [...supportedModelRules(candidates), ...equippedRadial];
      const attachmentRoles = new Set(candidates.flatMap(card => (card.attachesTo ?? []).map(entry => entry.type)));
      if (attachmentRoles.size === 1) {
        const canonical = attachmentRoles.has('support') ? 'Support' : 'Leader';
        for (let i = catalogueRules.length - 1; i >= 0; i--) {
          if (['leader', 'support'].includes(key(catalogueRules[i]))) catalogueRules.splice(i, 1);
        }
        catalogueRules.push(canonical);
      }
      const ruleFamily = (name: string) => proximityMoveRuleKey(name)
        .replace(/^(firing deck|scouts|deep strike|deadly demise|feel no pain) [\dD+]+(?:["″])?$/i, '$1');
      const importedRules = preferGdc ? model.rules?.filter(rule =>
        !catalogueRules.some(canonical => ruleFamily(canonical) === ruleFamily(rule))) : model.rules;
      // December Tyrant datasheets replace the old aura rather than adding a second discount.
      const replacedHiveMind = ['hive tyrant', 'winged hive tyrant'].includes(key(model.sourceUnit ?? unit.name)) &&
        catalogueRules.some(rule => key(rule) === 'tactical leader (once per battle round, per army)');
      const currentRules = replacedHiveMind ? importedRules?.filter(rule => key(rule) !== 'will of the hive mind') : importedRules;
      const roleRules = attachmentRoles.size === 1 ? currentRules?.filter(rule => !['leader', 'support'].includes(key(rule))) : currentRules;
      const additionalRules = catalogueRules
        .filter(rule => !(model.cherubRemoved && ['cherub', 'cherubs'].includes(key(rule))) &&
          !roleRules?.some(existing => key(existing) === key(rule)));
      let rules = additionalRules.length ? [...(roleRules ?? []), ...additionalRules] : roleRules;
      if (key(model.sourceUnit ?? unit.name) === 'cato sicarius' && rules?.some(rule => key(rule) === 'captain of the honour guard')) {
        rules = [...rules.filter(rule => !['leader', 'support'].includes(key(rule))), hasCalgar ? 'Support' : 'Leader'];
      }
      const replacesSmoke = smokeReplacedByWargear(model.sourceUnit ?? unit.name, rules);
      const orders = model.officerOrders ?? consensus(candidates.map(candidate => parseOfficerOrders(candidate, model.name, words))) ?? undefined;
      const simulacrumImperialis = model.simulacrumImperialis ?? (candidates.some(card =>
        card.abilities?.wargear?.some(ability => key(ability.name.en) === 'simulacrum imperialis')) &&
        (model.weapons?.some(weapon => key(weapon.name) === 'simulacrum imperialis') ||
          model.unresolvedWeapons?.some(weapon => key(weapon) === 'simulacrum imperialis')) ? true as const : undefined);
      const iconOfKhorne = model.iconOfKhorne ?? (candidates.some(card =>
        card.abilities?.wargear?.some(ability => key(ability.name.en) === 'icon of khorne')) &&
        (model.weapons?.some(weapon => key(weapon.name) === 'icon of khorne') ||
          model.unresolvedWeapons?.some(weapon => key(weapon) === 'icon of khorne')) ? true as const : undefined);
      const chaosIcon = model.chaosIcon ?? (hasChaosIcon(candidates, model.name,
        [...(model.weapons ?? []).map(weapon => weapon.name), ...(model.unresolvedWeapons ?? [])]) ? true as const : undefined);
      const helixGauntlet = model.helixGauntlet ?? (candidates.some(card => card.abilities?.wargear?.some(ability => key(ability.name.en) === 'helix gauntlet')) &&
        (model.weapons?.some(weapon => key(weapon.name) === 'helix gauntlet') || model.unresolvedWeapons?.some(weapon => key(weapon) === 'helix gauntlet')) ? true as const : undefined);
      const nuncioAcquila = model.nuncioAcquila ?? (candidates.some(card => card.abilities?.wargear?.some(ability => key(ability.name.en) === 'nuncio-acquila')) &&
        (model.weapons?.some(weapon => key(weapon.name) === 'nuncio-acquila') || model.unresolvedWeapons?.some(weapon => key(weapon) === 'nuncio-acquila')) ? true as const : undefined);
      const drones = ['guardian drone', 'marker drone', 'shield drone', ...Object.keys(tauDroneWeapons)].filter(name =>
        candidates.some(card => card.factionId === 'tau' && card.abilities?.wargear?.some(ability => key(ability.name.en) === name)));
      const droneCount = (name: string) => drones.includes(name) ? model.weapons?.filter(weapon =>
        key(weapon.name) === name).reduce((sum, weapon) => sum + weapon.count, 0) ||
        Number(model.unresolvedWeapons?.some(item => key(item) === name) ?? false) : 0;
      const guardianDrone = model.guardianDrone ?? (droneCount('guardian drone') ? true as const : undefined);
      const markerDrone = model.markerDrone ?? (droneCount('marker drone') ? true as const : undefined);
      const shieldDrones = model.shieldDrones ?? (droneCount('shield drone') || undefined);
      const profileStats = preferGdc ? candidates.map(card => card.stats?.find(row =>
        compositionModelKey(typeof row.name === 'string' ? row.name : row.name?.en ?? '') === compositionModelKey(model.name)) ??
        (card.stats?.length === 1 ? card.stats[0] : undefined)) : [];
      const modifiers = preferGdc ? permanentBearerWargear(candidates, equipped) : [];
      const wargear = [...new Set([...(model.wargear ?? []).map(key), ...modifiers.map(effect => effect.name)])];
      const appliedWargear = new Set(modifiers.map(effect => effect.name));
      const movement = modifiers.find(effect => effect.move !== null)?.move ??
        consensus(profileStats.map(row => stat('m', row?.m))) ?? model.movement;
      const baseWounds = consensus(profileStats.map(row => stat('w', row?.w)));
      const woundsBeforeBonus = modifiers.find(effect => effect.wounds !== null)?.wounds ?? baseWounds;
      const wounds = woundsBeforeBonus === null ? model.wounds :
        woundsBeforeBonus + modifiers.reduce((total, effect) => total + effect.extraWounds, 0);
      const oc = consensus(profileStats.map(row => stat('oc', row?.oc))) ?? model.oc;
      const toughness = consensus(profileStats.map(row => defenceStat(1, 100, row?.t))) ?? model.toughness;
      const save = modifiers.find(effect => effect.save !== undefined)?.save ??
        consensus(profileStats.map(row => defenceStat(2, 7, row?.sv))) ?? model.save;
      const leadership = consensus(profileStats.map(row => defenceStat(2, 12, row?.ld))) ?? model.leadership;
      const invulnerable = defenceStat(2, 6, Math.min(
        consensus(profileStats.map((row, index) =>
          defenceStat(2, 6, row?.insv, row?.invsv, row?.inv, candidates[index].abilities?.invul?.value))) ?? model.invulnerable ?? 7,
        ...modifiers.flatMap(effect => effect.invulnerable ?? []),
      ));
      // For FRAME the catalogue may report its stand, not the model's measured
      // outline. Preserve an explicit hull for a catalogue-confirmed FRAME.
      const measuredFrame = catalogueKeywords.includes('FRAME') && model.footprint?.shape === 'hull';
      const ratlings = key(model.sourceUnit ?? unit.name) === 'ratlings';
      const tankstopper = ratlings && equipped.some(name => key(name) === 'tankstopper rifle');
      const wolfquad = key(model.sourceUnit ?? unit.name) === 'atalan jackals' && compositionModelKey(model.name) === 'atalan wolfquad';
      const kriegGunner = kriegHeavyWeaponsGunner(model.sourceUnit ?? unit.name, model.name);
      const footprint = preferGdc && !measuredFrame && !((ratlings || wolfquad || kriegGunner) && model.footprint) ? consensus(candidates.map(card => {
        const sizes = card.baseSize?.en ?? '';
        // Ratlings' comma-qualified entry identifies the equipped specialist, not an
        // alternative size for an ordinary model with the same profile name.
        if (ratlings) {
          return tankstopper ? namedBase(sizes, 'Tankstopper Rifle') :
            namedBase(sizes.split(/\r?\n/).filter(line => !line.split(':')[0].includes(',')).join('\n'), 'Ratlings');
        }
        return namedBase(sizes, kriegGunner ? 'Heavy Weapons Squad' : model.name) ?? (card.stats?.length === 1 ? base(sizes) : null);
      })) : null;
      const weapons = model.weapons?.map(weapon => {
        const deathwing = candidates.find(card => card.id === deathwingTerminatorSquadId)?.id;
        const name = deathwingChainfistName(deathwing, weapon.name, weapon.attacks, weapon.strength);
        const groups = candidates.map(card => catalogueWeaponModes(card, name)?.modeGroup);
        const modeGroup = preferGdc ? consensus(groups) ?? weapon.modeGroup : weapon.modeGroup ?? consensus(groups) ?? undefined;
        const canonical = preferGdc ? consensus(candidates.map(card => {
          const entries = (weapon.range === null ? card.meleeWeapons : card.rangedWeapons) ?? [];
          return consensus(entries.flatMap(group => group.profiles.flatMap(raw => {
            const parsed = weaponStats.safeParse(raw);
            const title = parsed.success && parsed.data.name;
            if (!title || key(typeof title === 'string' ? title : title.en) !== key(name)) return [];
            const profile = weaponFromStats(raw, name, weapon.count);
            return profile ? [profile] : [];
          })));
        })) : null;
        return canonical || modeGroup || name !== weapon.name ? { ...(canonical ?? weapon), name, modeGroup } : weapon;
      });
      if (modifiers.some(effect => effect.fly) && !hasKeyword(words, 'FLY')) words.push('FLY');
      const activeDrones = [guardianDrone && 'guardian drone', markerDrone && 'marker drone', shieldDrones && 'shield drone'];
      const droneWeapons = Object.entries(tauDroneWeapons).flatMap(([name, weapon]) => {
        const count = droneCount(name);
        if (!count) return [];
        activeDrones.push(name);
        return (weapons ?? []).some(known => known.name === weapon.name) ? [] : [{ ...weapon, count }];
      });
      const modelWeapons = [...(weapons ?? []).filter(weapon => !activeDrones.includes(key(weapon.name)) && !appliedWargear.has(key(weapon.name))), ...droneWeapons];
      return { ...model, movement: words.includes('AIRCRAFT') ? 0 : movement, oc: words.includes('AIRCRAFT') ? 0 : oc,
        wounds: defencePlatform ? 15 : wounds, toughness, save, leadership, invulnerable,
        footprint: footprint ?? model.footprint, footprintSource: footprint ? undefined : model.footprintSource,
        weapons: modelWeapons.length ? modelWeapons : undefined,
        wargear: wargear.length ? wargear : undefined,
        unresolvedWeapons: model.unresolvedWeapons?.filter(name => !activeDrones.includes(key(name)) && !appliedWargear.has(key(name))), transport,
        keywords: words.filter(word => (!replacesSmoke || transportKeyword(word) !== 'SMOKE') &&
          (attachmentRoles.size !== 1 || !['leader', 'support'].includes(key(word)))),
        rules, officerOrders: orders, simulacrumImperialis, iconOfKhorne, chaosIcon, helixGauntlet, nuncioAcquila,
        guardianDrone, markerDrone, shieldDrones };
    }),
  }; });
}

// This audit covers the ordinary Tyranids datasheet only, not Combat Patrol or custom profiles.
const termagantsDatasheet = '00fb3f2f-b6be-50ac-935d-eed391fe6ac1';
const termagantRangedWeapons = ['Fleshborer', 'Termagant devourer', 'Termagant spinefists', 'Shardlauncher', 'Spike rifle', 'Strangleweb'];
const termagantClaws = 'Chitinous claws and teeth';

export async function enrichRegisteredRoster(units: Roster): Promise<Roster> {
  const enriched = await enrichGdcRoster(units, true);
  const catalogue = await getCatalogue();
  return enriched.map(unit => {
    if (!unit.models.length || !unit.models.every(model =>
      key(model.sourceUnit ?? unit.name) === 'termagants' && hasKeyword(model.keywords, 'TYRANIDS') &&
      hasKeyword(model.keywords, 'TERMAGANTS'))) return unit;
    const card = catalogue.get('termagants')?.find(candidate => candidate.id === termagantsDatasheet);
    if (!card) return unit;
    const count = unit.models.reduce((total, model) => total + model.count, 0);
    if (count < 10 || count > 20) throw new MatchError('Termagants · допустимо от 10 до 20 моделей');
    const canonicalName = (label: string) => {
      const normalized = key(label).replace(/^(devourer|spinefists)$/, 'termagant $1');
      return [...termagantRangedWeapons, termagantClaws].find(name => key(name) === normalized);
    };
    const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []]
      .flatMap(group => group.profiles.flatMap(raw => {
        const parsed = weaponStats.safeParse(raw);
        if (!parsed.success || !parsed.data.name) return [];
        const label = typeof parsed.data.name === 'string' ? parsed.data.name : parsed.data.name.en;
        const name = canonicalName(label);
        const weapon = name && weaponFromStats(raw, name, 1);
        return name && weapon ? [[name, weapon] as const] : [];
      })));
    // Do not overwrite any gear if the chosen catalogue is incomplete.
    if (profiles.size !== termagantRangedWeapons.length + 1) return unit;
    const specialCounts = new Map<string, number>();
    const models = unit.models.map(model => {
      const ranged: string[] = [];
      let claws = 0;
      for (const { name, count } of [...(model.weapons ?? []), ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 }))]) {
        const canonical = canonicalName(name);
        if (!canonical) throw new MatchError('Termagants · недопустимое оружие: ' + name);
        if (canonical === termagantClaws) claws += count;
        else if (count !== 1) throw new MatchError('Termagants · у каждой модели одно стрелковое оружие');
        else ranged.push(canonical);
      }
      if (ranged.length > 1) throw new MatchError('Termagants · у каждой модели одно стрелковое оружие');
      if (claws > 1) throw new MatchError('Termagants · только один комплект ' + termagantClaws + ' у каждой модели');
      const choice = ranged[0] ?? termagantRangedWeapons[0];
      if (termagantRangedWeapons.indexOf(choice) >= 3) specialCounts.set(choice, (specialCounts.get(choice) ?? 0) + model.count);
      return { ...model, weapons: [profiles.get(choice)!, profiles.get(termagantClaws)!], unresolvedWeapons: undefined };
    });
    const limit = Math.floor(count / 10);
    for (const [name, used] of specialCounts) {
      if (used > limit) throw new MatchError('Termagants · ' + name + ': не более ' + limit + ' для ' + count + ' моделей');
    }
    return { ...unit, models };
  });
}

export async function shadowAssignmentRoster(units: Roster, choices: NonNullable<Extract<Command['action'], { type: 'declareFormation' }>['formation']['shadowAssignments']>,
  detachments: string[]): Promise<Roster> {
  const catalogue = await getCatalogue();
  if (rosterFaction(units, catalogue) !== 'agents') throw new MatchError('Shadow Assignment доступна армии Agents of the Imperium');
  const cards = new Map(shadowAssassinNames.map(name => [key(name), catalogue.get(key(name))?.find(card => card.factionId === 'agents')]));
  const pointCost = (card: Card) => {
    const points = card.points?.filter(entry => number(entry.models) === 1) ?? [];
    const detachment = points.find(entry => entry.detachment && detachments.some(name => key(name) === key(entry.detachment!.en)));
    const base = points.find(entry => key(entry.faction?.en ?? '') === 'agents of the imperium');
    return number((detachment ?? base)?.cost);
  };
  const replacements = new Map<number, Roster[number]>();
  for (const choice of choices) {
    const previous = units[choice.unit];
    const from = previous && cards.get(key(previous.name));
    const card = cards.get(key(choice.assassin));
    if (!from || !card || from === card || replacements.has(choice.unit) || previous.models.length !== 1 || previous.models[0].count !== 1 ||
        previous.models[0].sourceUnit || !from.abilities?.special?.some(rule => key(rule.name.en) === 'shadow assignment')) {
      throw new MatchError('Выберите другого одиночного ассасина для Shadow Assignment');
    }
    const before = pointCost(from), points = pointCost(card);
    if (before === null || points === null || points > before) throw new MatchError('Shadow Assignment не может увеличить стоимость модели');
    const weapons = [...(card.rangedWeapons ?? []), ...(card.meleeWeapons ?? [])].flatMap(group => group.profiles).flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      if (!parsed.success || !parsed.data.name) return [];
      const name = typeof parsed.data.name === 'string' ? parsed.data.name : parsed.data.name.en;
      return [{ name, number: 1 }];
    });
    const [replacement] = normalizeRoster({ armyData: { assassin: { name: choice.assassin, points,
      factionKeywords: ['AGENTS OF THE IMPERIUM'], models: { models: { operative: { name: choice.assassin, number: 1, weapons } } },
    } } }, new Map([[key(choice.assassin), [card]]]));
    replacements.set(choice.unit, replacement);
  }
  const roster = units.map((unit, index) => replacements.get(index) ?? unit);
  const entries = roster.map(unit => key(unit.name)).filter(name => cards.has(name));
  if (new Set(entries).size !== entries.length) throw new MatchError('Shadow Assignment запрещает двух ассасинов одного типа');
  return roster;
}

export async function referenceProfiles(units: Roster, factions: string[], preferredFaction?: string): Promise<ArmyReference['profiles']> {
  if (!factions.length) return [];
  const catalogue = await getCatalogue();
  const result: ArmyReference['profiles'] = [];
  for (const unit of units) {
    for (const model of unit.models) {
      const source = model.sourceUnit ?? unit.name;
      const cult = alliedChaosCult(preferredFaction, source, model.keywords);
      const cards = (catalogue.get(key(source)) ?? []).filter(card =>
        cult ? hasKeyword(card.factions, cult.faction) : card.factionId && factions.includes(card.factionId));
      const profiles = cards.flatMap(card => {
        const stats = card.stats ?? [];
        const exact = stats.filter(profile => {
          const name = typeof profile.name === 'string' ? profile.name : profile.name?.en;
          return name && key(name) === key(model.name);
        });
        return exact.length ? exact : stats.length === 1 ? stats : [];
      });
      const shared = (field: 't' | 'sv' | 'ld', min: number, max: number) =>
        consensus(profiles.map(profile => defenceStat(min, max, profile[field]))) ?? undefined;
      const rules = consensus(cards.map(card => [...(card.abilities?.core ?? []), ...(card.abilities?.faction ?? []),
        ...(card.abilities?.other ?? [])].map(ability => ability.name.en).sort())) ?? undefined;
      const rangedWeaponDistances = (model.unresolvedWeapons ?? []).flatMap(name => {
        const recorded = model.rangedWeaponDistances?.find(distance => key(distance.name) === key(name));
        if (recorded?.melta) return [];
        const distance = catalogueDistance(name, cards);
        return distance && (!recorded || distance.melta) ? [{ ...distance, range: recorded?.range ?? distance.range }] : [];
      });
      const abilities = consensus(cards.map(({ abilities }) => [
        ...(abilities?.core ?? []), ...(abilities?.faction ?? []), ...(abilities?.other ?? []), ...(abilities?.wargear ?? []),
      ].map(entry => ({ name: entry.name.en, description: entry.description?.en })).concat(abilities?.damaged?.description?.en ?
        [{ name: abilities.damaged.range?.en ?? 'Damaged', description: abilities.damaged.description.en }] : [])
        .sort((a, b) => a.name.localeCompare(b.name)))) ?? undefined;
      const displayStat = (value: unknown) => typeof value === 'number' ? String(value) :
        typeof value === 'string' && value.length <= 40 ? value : undefined;
      const weaponProfiles = [...new Set([...(model.unresolvedWeapons ?? []),
        ...(model.rangedWeaponDistances ?? []).map(weapon => weapon.name)])].flatMap(name => {
        const matches = cards.flatMap(card => ([false, true] as const).flatMap(melee =>
          ((melee ? card.meleeWeapons : card.rangedWeapons) ?? []).flatMap(weapon => weapon.profiles.flatMap(profile => {
            const parsed = weaponStats.safeParse(profile);
            if (!parsed.success || !parsed.data.name) return [];
            const stats = parsed.data;
            const title = typeof parsed.data.name === 'string' ? parsed.data.name : parsed.data.name.en;
            return key(title) === key(name) ? [{ name, melee, range: displayStat(stats.range),
              attacks: displayStat(stats.attacks ?? stats.a), skill: displayStat(stats.skill ?? stats.bsws),
              strength: displayStat(stats.strength ?? stats.s), ap: displayStat(stats.ap),
              damage: displayStat(stats.damage ?? stats.d), keywords: stats.keywords }] : [];
          }))));
        const resolved = consensus(matches);
        return resolved ? [resolved] : [];
      });
      if (profiles.length || abilities?.length || rangedWeaponDistances.length || weaponProfiles.length) result.push({ unit: unit.name, model: model.name,
        toughness: shared('t', 1, 100), save: shared('sv', 2, 7), leadership: shared('ld', 2, 12), rules,
        invulnerable: consensus(cards.map(card => defenceStat(2, 6, card.abilities?.invul?.value))) ?? undefined,
        abilities: abilities?.length ? abilities : undefined,
        weaponProfiles: weaponProfiles.length ? weaponProfiles : undefined,
        rangedWeaponDistances: rangedWeaponDistances.length ? rangedWeaponDistances : undefined });
    }
  }
  return result;
}

export async function prepareRoster(payload: unknown) {
  try {
    const parsed = Array.isArray(payload) ? roster.parse(payload) : normalizeRoster(payload, await getCatalogue());
    return enrichGdcRoster(parsed, true);
  }
  catch (error) {
    if (error instanceof MatchError) throw error;
    throw new MatchError('Формат ростера YellowScribe не распознан', 422);
  }
}

export async function importRoster(code: string) {
  const url = new URL('/get_army_by_id', process.env.YELLOW_SCRIBE_ORIGIN ?? 'https://yellowscribe.link');
  url.searchParams.set('id', code);
  let payload: unknown;
  try { payload = await readJson(url, 8_000_000); }
  catch { throw new MatchError('YellowScribe не вернул ростер. Проверьте код и попробуйте снова', 422); }
  return rosterPreview(payload);
}

export async function rosterPreview(payload: unknown) {
  const options = new Set<NonNullable<ReturnType<typeof officialDisposition>>>();
  const detachments = new Set<string>();
  function collect(value: unknown) {
    if (Array.isArray(value)) {
      value.forEach(collect);
    } else if (value && typeof value === 'object') {
      const entry = value as Record<string, unknown>;
      collect(entry.name ?? entry.value ?? entry.en);
    } else if (typeof value === 'string') {
      for (const part of value.split(/[,;|\n]/)) {
        const disposition = officialDisposition(part);
        if (disposition) options.add(disposition);
      }
    }
  }
  function scan(value: unknown) {
    if (!value || typeof value !== 'object') return;
    const entry = value as Record<string, unknown>;
    if (typeof entry.name === 'string' && /^force dispositions?$/i.test(entry.name.trim())) {
      collect(entry.value ?? entry.selections ?? entry.characteristics);
    }
    function addDetachments(value: unknown) {
      if (Array.isArray(value)) { value.forEach(addDetachments); return; }
      if (value && typeof value === 'object') {
        const entry = value as Record<string, unknown>;
        addDetachments(entry.name ?? entry.value ?? entry.en);
        return;
      }
      if (typeof value === 'string' && value.trim().length && value.trim().length <= 160) detachments.add(value.trim());
    }
    if (typeof entry.name === 'string' && /^detachments?$/i.test(entry.name.trim())) {
      addDetachments(entry.selections ?? entry.value);
    }
    for (const [key, child] of Object.entries(entry)) {
      if (/^(?:available[\s_-]*)?force[\s_-]*dispositions?$/i.test(key)) collect(child);
      else if (/^(?:selected[\s_-]*)?detachments?$/i.test(key)) addDetachments(child);
      else if (child && typeof child === 'object') scan(child);
    }
  }
  const envelope = z.object({ roster: z.array(z.unknown()), dispositions: rosterDispositions.optional(),
    detachments: detachmentNames.optional(), armyFaction: armyFactionKeyword.optional() }).safeParse(payload);
  if (envelope.success) return { ...envelope.data, roster: await prepareRoster(envelope.data.roster) };
  scan(payload);
  const parsed = rosterDispositions.safeParse([...options]);
  const imported = detachmentNames.safeParse([...detachments]);
  const declared = payload && typeof payload === 'object' ? (payload as Record<string, unknown>).armyFaction : undefined;
  const armyFaction = typeof declared === 'string' ? armyFactionKeywords.find(faction => hasKeyword([declared], faction)) : undefined;
  return { roster: await prepareRoster(payload), dispositions: parsed.success ? parsed.data : undefined,
    detachments: imported.success && imported.data.length ? imported.data : undefined, armyFaction };
}
