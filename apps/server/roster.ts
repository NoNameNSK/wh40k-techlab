import { z } from 'zod';
import { airRaidRules, chargeImpactRules, closeDeepStrikeRules, datasheetRedeployRules, drakolitheCapacity, equippedWeapon, forcedEscapeRules, groundMineRules, guardOrders, hasKeyword, isTorrent, moveImpactRules, normalizeKeyword, officerOrders, postShotImpactRules, proximityMoveRuleKey, proximityMoveRules, rangedWeaponDistance, repairRuleNames, randomMovementExpression, randomMovementMinimum, reserveDenialRules, reserveReturnRules, rileByMovementRules, roster, securedObjectiveRules, shootingPowerRules, stratagemDiscountRules, transportProfile, type Footprint, type RangedWeaponDistance, type Roster } from '@techlab/protocol';
import { MatchError } from './match.ts';
import { iconOfDespairIssue, isIconOfDespair, iconOfDespairHost, iconOfDespairBoltgun, iconOfDespairForeignFaction, gravInhibitorDroneIssue, isGravInhibitorDrone, isGravInhibitorConflict, kustomForceFieldIssue, isKustomForceField, isTellyportBlasta, kustomForceFieldForeignFaction, canEquipRatlingBattlemutt, plasmacyteCapacity, shadowAssassinNames, shrineTokenCapacity, shrineTokenName, type Command } from '@techlab/protocol';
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
const modelWeapons = z.array(z.union([equippedWeapon, weaponReference])).max(100);
// Before the historical optional weapons array can catch an invalid entry
// and erase every item, validate this exact explicit physical selection.
function validateRawSingleGear(payload: unknown, isGear:(name:string)=>boolean, label:string) {
  const obj=(value:unknown):Record<string,unknown>|undefined=>value && typeof value==='object' && !Array.isArray(value)?value as Record<string,unknown>:undefined;
  const envelope=obj(payload);
  const units=obj(envelope?.armyData??envelope?.units);
  for(const unit of Object.values(units??{})){
    const groups=obj(obj(obj(unit)?.models)?.models);
    for(const rawModel of Object.values(groups??{})){
      const value=obj(rawModel)?.weapons;
      const entries=Array.isArray(value)?value:obj(value)?[value,...Object.values(obj(value)!)]:[value];
      const explicit=entries.filter(item=>{
        const name=typeof item==='string'?item:obj(item)?.name;
        return typeof name==='string'?isGear(name):typeof obj(name)?.en==='string' && isGear(obj(name)!.en as string);
      });
      if(!explicit.length)continue;
      const selected=explicit.map(obj).filter((item):item is Record<string,unknown>=>typeof item?.name==='string' && isGear(item.name));
      if(selected.length!==explicit.length)throw new MatchError(label+': некорректное явное снаряжение');
      if(!selected.length)continue;
      if(!Array.isArray(value) || selected.length!==1 || selected.some(item=>
          Object.keys(item).some(k=>!['name','number','count'].includes(k)) ||
          ['number','count'].some(k=>Object.hasOwn(item,k)&&item[k]!==1)))
        throw new MatchError(label+': допустим один явно указанный экземпляр, не профиль оружия');
      // Reject instead of silently losing this drone or unrelated equipment
      // when another raw item makes the model weapons array invalid.
      if(!modelWeapons.safeParse(value).success)throw new MatchError(label+': недопустимое снаряжение в группе');
    }
  }
}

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
      weapons: modelWeapons.optional().catch(undefined),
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

function movementStat(...values: unknown[]): {movement:number|null;randomMovement?:string} {
  for (const value of values) {
    const expression = randomMovementExpression(value);
    if (expression) return {movement:randomMovementMinimum(expression),randomMovement:expression};
    const fixed = stat('m',value);
    if (fixed!==null) return {movement:fixed};
  }
  return {movement:null};
}

const key = (value: string) => value.normalize('NFKC').trim().toLowerCase();
const equippedRadialRules = new Set(['accelerator mandible', 'cult icon', 'healing serum', 'salvationist medikit', 'arbites medi-kit',
  'death korps medi-pack', 'medi-pack', 'regimental standard', 'alchemicus familiar', 'banner of macragge', 'tome-skull', 'battlesuit support system', 'grav-chutes', 'teleport crest',
  'vox-relay beacon', 'survey augur', 'spotter', 'pulsa rokkit', 'homing beacon', "ancient's banner", 'pulse accelerator drone', 'flare launcher', 'denuncia oratory',
  'broad spectrum data-tether', 'grapnel launchers', 'shadowfield', 'rod of office', 'sacred banner']);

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
  const strength = stats.strength !== undefined ? stats.strength : stats.s;
  const weapon = equippedWeapon.safeParse({
    name, count, range, attacks: characteristic(stats.attacks ?? stats.a), hit: torrent ? null : signedNumber(stats.skill ?? stats.bsws),
    strength: strength === null ? null :
      typeof strength === 'string' && /^[-–—−]$/.test(strength.trim()) ? '-' :
        signedNumber(strength), ap: typeof stats.ap === 'string' && /^[-–—−]$/.test(stats.ap.trim()) ? 0 : signedNumber(stats.ap),
    damage: characteristic(stats.damage ?? stats.d), keywords: torrent && !keywords.some(isTorrent) ? [...keywords, 'Torrent'] : keywords,
    rulesText: stats.abilities && stats.abilities !== '-' && !isTorrent(stats.abilities) ? stats.abilities : undefined,
  });
  return weapon.success ? weapon.data : undefined;
}
const hullNames = new Set(inventory.entries.map(({ name }) => key(name)));
// December 2026 Necrons FAQ p29. Keep the scope tied to the genuine cards;
// their stand dimensions alone are not the frame's full horizontal outline.
const necronDecemberFrameIds = new Set([
  'a80a9cb1-793f-59b4-b0e6-ec18824c6acc', // Annihilation Barge
  '8cbe6f65-d230-53c3-b557-1515956cdf40', // Catacomb Command Barge
  'dca6f6bb-b1c6-53fb-8cb2-e75d238522f6', // Convergence of Dominion
  'ef8f605c-4b7d-575e-a1e6-c70fe7f573f7', // Doomsday Ark
  'a8d89da6-daf1-5add-9281-46d513b11f4f', // Ghost Ark
  '73c29a81-5e70-55e8-b659-e64f8f8d1350', // Monolith
  'e63764d8-2928-51f1-b48b-6399c027c282', // Obelisk
  '9e73708e-63b1-5a21-8c87-734ae7a9c16d', // Seraptek Heavy Construct
  'aaf70701-a3e2-5308-994f-7310ec7d0018', // Tesseract Vault
  '83a47f9c-54be-527b-a12a-1d057ce9b871', // Triarch Stalker
]);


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

const achillesRidgerunnersDatasheet = '5d8d96bd-da91-5ee6-aad3-e9eea1a4c84e';
const achillesWeaponName = (name: string) => key(name) === 'twin heavy stubbers' ? 'Twin heavy stubber' : name;
const azraelDatasheet = 'dba448cc-ea5e-5fd9-bd91-c795467fd1d2';
// The registered GDC profile uses a straight apostrophe. Preserve the
// exact mandatory weapon for imports with typographic punctuation.
const azraelWeaponName = (name: string) =>
  key(name).replace(/[‘’]/g, "'") === "lion's wrath" ? "Lion's Wrath" : name;
const tesseractVaultDatasheet = 'aaf70701-a3e2-5308-994f-7310ec7d0018';
// Its loadout/wargear entry is singular but the actual ranged profile is plural.
const vaultWeaponName = (name: string) => key(name) === 'tesla sphere' ? 'Tesla spheres' : name;


const acolyteAutopistolsDatasheet = '6f65e51e-194a-5132-8d68-f970d11ce5bb';
const acolyteHandFlamersDatasheet = 'f89305e0-3998-5f69-81d3-a3223397410b';
function acolyteWeaponName(id: string | undefined, name: string) {
  // The Hand Flamers wargear instruction calls this bio-weapons, while
  // its weapon profile is Leader’s cult weapons. Do not transfer the
  // Autopistols card's anti-monster/vehicle rule to the Hand Flamers.
  const label = key(name).replace(/[‘’]/g, "'");
  if (id === acolyteHandFlamersDatasheet && ["leader's bio-weapons", "leader's cult weapons"].includes(label))
    return 'Leader’s cult weapons';
  if (id === acolyteAutopistolsDatasheet && label === "leader's bio-weapons")
    return 'Leader’s bio-weapons';
  return name;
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
  validateRawSingleGear(payload,isGravInhibitorDrone,'Grav-inhibitor Drone');
  validateRawSingleGear(payload,isKustomForceField,'Kustom Force Field');
  validateRawSingleGear(payload,isIconOfDespair,'Icon of Despair');
  const { order = [], armyData: stored, units } = yellowScribe.parse(payload);
  const armyData = stored ?? units ?? {};
  const ids = [...new Set([...order, ...Object.keys(armyData)])].filter(id => Object.hasOwn(armyData, id));
  const indices = new Map(ids.map((id, index) => [id, index]));
  return roster.parse(ids.map(id => {
    const entry = armyData[id];
    const cards = catalogue.get(key(entry.name)) ?? [];
    const exportedModels = Object.values(entry.models.models);
    const gravName = isGravInhibitorDrone;
    const gravSelections = exportedModels.filter(model=>model.weapons?.some(w=>gravName(w.name)));
    if (gravSelections.length) {
      const holder=gravSelections[0];
      const copies=holder.weapons?.filter(w=>gravName(w.name)).reduce((n,w)=>n+('number' in w?w.number:w.count),0);
      if (!cards.some(card=>card.id==='2eda711d-e384-5f6a-b1ef-ee8936bae847' && card.factionId==='tau') ||
          gravSelections.length!==1 || copies!==1 || holder.number!==1 || normalizeKeyword(holder.name)!=="pathfinder shas'ui" ||
          exportedModels.filter(m=>normalizeKeyword(m.name)==="pathfinder shas'ui").reduce((n,m)=>n+m.number,0)!==1 ||
          exportedModels.some(m=>m.weapons?.some(w=>isGravInhibitorConflict(w.name))))
        throw new MatchError('Grav-inhibitor Drone: недопустимый носитель, число или другой специальный дрон');
    }
    const fieldSelections=exportedModels.filter(model=>model.weapons?.some(w=>isKustomForceField(w.name)));
    if(fieldSelections.length){
      const bearer=fieldSelections[0];
      const copies=bearer.weapons?.filter(w=>isKustomForceField(w.name)).reduce((n,w)=>n+('number' in w?w.number:w.count),0);
      if(!cards.some(card=>card.id==='2b660da7-5b42-5386-a510-b6f835cf5be2' && card.factionId==='orks') ||
          fieldSelections.length!==1 || exportedModels.length!==1 || copies!==1 || bearer.number!==1 || normalizeKeyword(bearer.name)!=='big mek in mega armour' ||
          kustomForceFieldForeignFaction([...entry.keywords,...entry.factionKeywords??[],...bearer.keywords??[]]) ||
          bearer.weapons?.some(w=>isTellyportBlasta(w.name)))
        throw new MatchError('Kustom Force Field: один Big Mek in Mega Armour без Tellyport Blasta');
    }
    const iconSelections = exportedModels.filter(model=>model.weapons?.some(w=>isIconOfDespair(w.name)));
    if(iconSelections.length){
      const bearer=iconSelections[0];
      const exactCard=normalizeKeyword(entry.name)==='deathshroud terminators'?'eb5e8c1b-7044-5a1c-9fa7-6acc0917b4c8':'27c961bb-dde0-57b3-abca-1e9823dfa9c9';
      const copies=bearer.weapons?.filter(w=>isIconOfDespair(w.name)).reduce((n,w)=>n+('number' in w?w.number:w.count),0);
      if(!cards.some(card=>card.id===exactCard && card.factionId==='deathguard') || iconSelections.length!==1 ||
          copies!==1 || bearer.number!==1 || !iconOfDespairHost(entry.name,bearer.name) ||
          iconOfDespairForeignFaction([...entry.keywords,...entry.factionKeywords??[],...bearer.keywords??[]]) ||
          normalizeKeyword(entry.name)==='plague marines' && !iconOfDespairBoltgun((bearer.weapons??[])
            .filter(w=>!isIconOfDespair(w.name)).map(w=>({name:w.name,count:'number' in w?w.number:w.count}))))
        throw new MatchError('Icon of Despair: один Deathshroud Champion или Plague Marine с boltgun');
    }
    const explicitWarlords = exportedModels.filter(model => hasKeyword(model.keywords, 'WARLORD'));
    const matchingCards = explicitFactionCards(cards, [...entry.factionKeywords ?? [], ...entry.keywords]);
    const scopedCharacters = (matchingCards.length ? matchingCards : cards).filter(card =>
      card.modelKeywords?.some(item => item.keywords.some(word => transportKeyword(word.en) === 'CHARACTER')));
    const characterModels = scopedCharacters.length ? exportedModels.filter(model => scopedCharacters.every(card =>
      card.modelKeywords?.some(item => compositionModelKey(item.name.en) === compositionModelKey(model.name) &&
        item.keywords.some(word => transportKeyword(word.en) === 'CHARACTER')))) :
      exportedModels.filter(model => hasKeyword(model.keywords, 'CHARACTER'));
    // A unit-level export has not specified the model. For a command
    // squad the catalogue identifies the only CHARACTER, irrespective of the
    // order of the exported rows. Leave an ambiguous multi-CHARACTER choice
    // open instead of silently nominating a non-character.
    const declaredWarlord = entry.warlord || hasKeyword(entry.keywords, 'WARLORD') ?
      explicitWarlords.length === 1 ? explicitWarlords[0] : explicitWarlords.length > 1 ? undefined :
      characterModels.length === 1 ? characterModels[0] : scopedCharacters.length || characterModels.length > 1 ? undefined :
      exportedModels.find(model => key(model.name) === key(entry.name)) ?? (exportedModels.length === 1 ? exportedModels[0] : undefined) : undefined;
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
        ? 'Nodebeast' : key(entry.name) === 'neophyte hybrids' && compositionModelKey(model.name) === 'neophyte leader'
          ? 'Neophyte Hybrids' : kriegHeavyWeaponsGunner(entry.name, model.name) ? 'Heavy Weapons Squad' : model.name;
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
      if (key(entry.name) === 'neophyte hybrids') {
        const total = (model.weapons ?? []).filter(item => key(item.name) === 'cult icon')
          .reduce((sum, item) => sum + ('count' in item ? item.count : item.number), 0);
        if (total > 1) unresolvedWeapons.push('Cult Icon (duplicate)');
        const launcher = (model.weapons ?? []).filter(item => key(item.name) === 'grenade launcher');
        if (launcher.length && (launcher.length > 1 || model.weapons?.some(item => /^grenade launcher\s*[–—-]/i.test(item.name))))
          unresolvedWeapons.push('Grenade launcher (duplicate)');
      }
      // Preserve physical upgrade quantities before generic radial rule deduplication.
      if (key(entry.name) === 'canoptek macrocytes') for (const special of ['Nanoscarab Projector', 'Accelerator Mandible']) {
        const total = (model.weapons ?? []).filter(item => key(item.name) === key(special))
          .reduce((sum, item) => sum + ('count' in item ? item.count : item.number), 0);
        if (total > 1) unresolvedWeapons.push(special + ' (duplicate)');
      }
      // Optional Spyder gear has no weapon profile. Preserve quantities before
      // the generic unresolved-name fallback loses the exported count.
      if (key(entry.name) === 'canoptek spyders') for (const gear of ['Gloom Prism', 'Fabricator Claw Array']) {
        const total = (model.weapons ?? []).filter(item => key(item.name).replace(/\s*\(aura\)$/, '') === key(gear))
          .reduce((sum, item) => sum + ('count' in item ? item.count : item.number), 0);
        if (total > 1) unresolvedWeapons.push(gear + ' (duplicate)');
      }
      const rangedWeaponDistances: RangedWeaponDistance[] = [];
      const candidates = compatibleCards.length ? compatibleCards : factionCards;
      const supportsNarthecium = /^(?:grey knights terminator squad|brotherhood terminator squad|paladin squad)(?: \(.+\))?$/i.test(entry.name);
      const narthecium = supportsNarthecium && model.number === 1 &&
        model.weapons?.some(weapon => /^(?:apothecary's )?narthecium$/i.test(normalizeKeyword(weapon.name)));
      const orbUnit = /^(?:overlord(?: with translocation shroud)?|lokhust lord|catacomb command barge)(?: \(.+\))?$/i.test(entry.name);
      const resurrectionOrb = orbUnit && model.weapons?.some(weapon => normalizeKeyword(weapon.name) === 'resurrection orb') &&
        !model.weapons.some(weapon => ['tachyon arrow', 'nanoscarab amulet'].includes(normalizeKeyword(weapon.name)));
      // Shroud and command barge equipment is validated at roster registration. Preserve
      // duplicate Orb evidence before the generic importer collapses it to a boolean.
      if (['overlord with translocation shroud', 'catacomb command barge'].includes(key(entry.name)) && (model.weapons?.filter(weapon =>
          normalizeKeyword(weapon.name) === 'resurrection orb').reduce((sum, weapon) =>
          sum + ('count' in weapon ? weapon.count : weapon.number), 0) ?? 0) > 1) {
        unresolvedWeapons.push('Resurrection Orb (duplicate)');
      }
      if (key(entry.name) === 'catacomb command barge' && (model.weapons?.filter(weapon =>
          normalizeKeyword(weapon.name) === 'staff of light').reduce((sum, weapon) =>
          sum + ('count' in weapon ? weapon.count : weapon.number), 0) ?? 0) > 1) {
        unresolvedWeapons.push('Staff of light (duplicate)');
      }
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
      if (candidates.some(card => card.id === 'ff8ab591-db4a-5588-a5b6-0fb6c84d1eb8') &&
          (model.weapons?.filter(weapon => key(weapon.name) === 'rod of office')
            .reduce((total, weapon) => total + ('count' in weapon ? weapon.count : weapon.number), 0) ?? 0) > 1) {
        unresolvedWeapons.push('Rod of Office (duplicate)');
      }
      for (const gear of ['Sacred Banner', 'Simulacrum Imperialis', 'Salvationist Medikit']) if (candidates.some(card =>
          card.abilities?.wargear?.some(ability => key(ability.name.en) === key(gear))) &&
          (model.weapons?.filter(weapon => key(weapon.name) === key(gear))
            .reduce((total, weapon) => total + ('count' in weapon ? weapon.count : weapon.number), 0) ?? 0) > 1) {
        unresolvedWeapons.push(gear + ' (duplicate)');
      }
      const equippedRadial = equippedRadialWargear(candidates, (model.weapons ?? []).map(weapon => weapon.name), model.name);
      const mine = /^kasrkin(?: \(.+\))?$/i.test(entry.name) ? 'Melta Mine' :
        /^krieg combat engineers(?: \(.+\))?$/i.test(entry.name) ? 'Remote Mine' :
        /^wolf scouts(?: \(.+\))?$/i.test(entry.name) ? 'Haywire Mine' : undefined;
      const groundMineEquipment = mine && model.number === 1 &&
        model.weapons?.some(weapon => normalizeKeyword(weapon.name) === normalizeKeyword(mine)) ? mine : undefined;
      for (const originalItem of model.weapons ?? []) {
        const acolyte = candidates.find(card => card.id === acolyteAutopistolsDatasheet || card.id === acolyteHandFlamersDatasheet);
        const item = candidates.some(card => card.id === achillesRidgerunnersDatasheet)
          ? { ...originalItem, name: achillesWeaponName(originalItem.name) } :
          acolyte ? { ...originalItem, name: acolyteWeaponName(acolyte.id, originalItem.name) } :
          candidates.some(card => card.id === tesseractVaultDatasheet) ? { ...originalItem, name: vaultWeaponName(originalItem.name) } :
          candidates.some(card => card.id === azraelDatasheet) ? { ...originalItem, name: azraelWeaponName(originalItem.name) } : originalItem;
        if (masterVox && normalizeKeyword(item.name) === 'master vox') continue;
        if (simulacrumImperialis && normalizeKeyword(item.name) === 'simulacrum imperialis') continue;
        if (iconOfKhorne && normalizeKeyword(item.name) === 'icon of khorne') continue;
        if (chaosIcon && normalizeKeyword(item.name) === 'chaos icon') continue;
        if (servoScribes && /^servo[-‐‑]scribes$/i.test(normalizeKeyword(item.name))) continue;
        if (markerDrone && normalizeKeyword(item.name) === 'marker drone') continue;
        if (guardianDrone && normalizeKeyword(item.name) === 'guardian drone') continue;
        if (shieldDrones && normalizeKeyword(item.name) === 'shield drone') continue;
        if (gravSelections.includes(model) && gravName(item.name)) continue;
        if (fieldSelections.includes(model) && isKustomForceField(item.name)) continue;
        if (iconSelections.includes(model) && isIconOfDespair(item.name)) continue;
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
        if (/^canoptek macrocytes$/i.test(entry.name) && normalizeKeyword(item.name) === 'nanoscarab projector') {
          unresolvedWeapons.push('Nanoscarab Projector'); continue;
        }
        if (equippedRadial.some(rule => proximityMoveRuleKey(rule) === proximityMoveRuleKey(item.name))) continue;
        if ('count' in item) {
          weapons.push(item);
          continue;
        }
        const exported = entry.weapons && Object.hasOwn(entry.weapons, originalItem.name) ? entry.weapons[originalItem.name] : undefined;
        // The Void Dragon's printed physical spear spans separate ranged
        // and melee catalogue groups. The singleton ranged profile must
        // accompany the two melee alternatives, not replace them.
        const voidSpear = candidates.length === 1 && candidates[0].id === '02c9bae8-99ee-5435-bf83-438502bf958b' &&
          key(item.name) === 'spear of the void dragon' && !model.weapons?.some(profile =>
            key(profile.name) !== key(item.name) && weaponProfileGroup({ name: profile.name }) === weaponProfileGroup({ name: item.name }));
        if (voidSpear) {
          const names = ['Spear of the Void Dragon – Ranged', 'Spear of the Void Dragon – Sweep', 'Spear of the Void Dragon – Strike'];
          const profiles = [...(candidates[0].rangedWeapons ?? []), ...(candidates[0].meleeWeapons ?? [])].flatMap(group =>
            group.profiles.flatMap(raw => {
              const parsed = weaponStats.safeParse(raw), label = parsed.success && parsed.data.name;
              const name = label && names.find(name => key(name) === key(typeof label === 'string' ? label : label.en));
              const profile = name && weaponFromStats(raw, name, item.number);
              return profile ? [{ ...profile, ...(name !== names[0] ? { modeGroup: names.slice(1).map(key).sort().join(' | ') } : {}) }] : [];
            }));
          if (profiles.length === names.length) { weapons.push(...profiles); continue; }
        }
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
      const rules = [...new Set([...exportedRules.filter(rule => !equippedRadialRules.has(proximityMoveRuleKey(rule)) &&
        !(key(entry.name) === 'canoptek spyders' && ['gloom prism', 'fabricator claw array'].includes(key(rule).replace(/\s*\(aura\)$/, '')))), ...catalogueRules,
        ...equippedRadial])].slice(0, 50);
      return {
        name: model.name,
        count: model.number,
        ...(model.number > 1 && (model === declaredWarlord || hasKeyword(model.keywords, 'WARLORD')) ? { warlordModel: 0 } : {}),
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
        gravInhibitorDrone: gravSelections.includes(model) ? true as const : undefined,
        kustomForceField: fieldSelections.includes(model) ? true as const : undefined,
        iconOfDespair: iconSelections.includes(model) ? true as const : undefined,
        shieldDrones: shieldDrones || undefined,
        keywords: smokeReplacedByWargear(entry.name, equippedRadial) ?
          modelKeywords.filter(word => !hasKeyword([word], 'SMOKE')) : modelKeywords,
        rules: rules.length ? rules : undefined,
        ...(hasKeyword(modelKeywords, 'AIRCRAFT') ? {movement:0} : movementStat(own?.m,fallback?.m)),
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
    // December descriptions also use "its" and occasionally the
    // apostrophe-less "this models". The numerical penalty is identical.
    const damageOC = /subtract ([1-9]\d*) from (?:its|this model[’']?s) objective control characteristic/i.exec(damaged?.description?.en ?? '')?.[1];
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
    'ammo runts (once per battle, per unit)', 'biological warfare', 'twisted science', 'hulking bodyguards',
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
      'disintegration beams', 'twisted sorceries', 'pious fervour', 'rokkit charge', 'bio-horror disruption', 'psionic shield', 'rampart', 'vehement aggression',
      'shokk-boosta', 'transdimensional displacement', 'storm of vengeance', 'fated hero', 'nova charge', 'defend the divine work',
      'holy mission', 'ministorum sermon', 'righteous smiting', 'holy hatred', 'warp rift firepower', 'hand of asuryan', 'extremis trigger word', 'geomantic hunters', "raider's due",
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
        const scopedCharacterKeywords = ['CHARACTER','OFFICER'].filter(keyword =>
          card.modelKeywords?.some(entry => entry.keywords.some(word => transportKeyword(word.en) === keyword)));
        const words = (specificWords.some(word => modelTypes.includes(word)) ? common.filter(word => !modelTypes.includes(word)) : common)
          .filter(word => !scopedCharacterKeywords.includes(word));
        return [...new Set([...words, ...specificWords])].sort();
      }) : [];
      const allKeywordsKnown = keywordLists.length > 0 && keywordLists.every(words => words !== null);
      const catalogueKeywords = allKeywordsKnown ? keywordLists[0]!.filter(word => keywordLists.every(words => words!.includes(word))) : [];
      const scopedCharacterKeywords = ['CHARACTER','OFFICER'].filter(keyword =>
        preferGdc && candidates.length > 0 && candidates.every(card =>
          card.modelKeywords?.some(entry => entry.keywords.some(word => transportKeyword(word.en) === keyword))));
      const controlledKeywords = [...modelTypes, 'AIRCRAFT', 'FORTIFICATION', 'TRANSPORT', 'DEDICATED TRANSPORT', 'FLY', 'WALKER', 'TITANIC', ...scopedCharacterKeywords];
      const importedKeywords = model.keywords.filter(word => {
        const normalized = transportKeyword(word);
        return (!tigerShark || normalized !== 'TRANSPORT') && (!allKeywordsKnown || !controlledKeywords.includes(normalized) || keywordLists.some(words => words!.includes(normalized)));
      });
      const words = [...new Map([...importedKeywords, ...factions, ...catalogueTypes, ...catalogueKeywords.filter(word =>
        !tigerShark || word !== 'TRANSPORT'),
        ...(transportBay ? ['TRANSPORT'] : [])].map(keyword => [transportKeyword(keyword), keyword])).values()];
      const equippedRadial = equippedRadialWargear(candidates, [...equipped, ...(model.rules ?? []).filter(rule => equippedRadialRules.has(proximityMoveRuleKey(rule)))], model.name);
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
      const fixedMovement = modifiers.find(effect => effect.move !== null)?.move;
      const printedFixedMovement = consensus(profileStats.map(row => stat('m', row?.m)));
      const randomMovement = fixedMovement != null ? undefined :
        consensus(profileStats.map(row => randomMovementExpression(row?.m))) ?? (printedFixedMovement == null ? model.randomMovement : undefined);
      const movement = fixedMovement ?? (randomMovement ? randomMovementMinimum(randomMovement) : printedFixedMovement) ?? model.movement;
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
      const necronFrame = catalogueKeywords.includes('FRAME') &&
        candidates.find(card => necronDecemberFrameIds.has(card.id));
      // An exported stand must never replace the attributed approximation for
      // a known FRAME. If no sourced outline exists, request a full measurement.
      const frameFallback = necronFrame && !measuredFrame ? hulls.get(key(necronFrame.name.en)) : undefined;
      const frameMissing = !!necronFrame && !measuredFrame && !frameFallback;
      const fallbackFootprint: Footprint | undefined = frameFallback
        ? { shape: 'hull', width: frameFallback.width, length: frameFallback.length } : undefined;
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
        const modelBaseName = key(model.sourceUnit ?? unit.name) === 'neophyte hybrids' && compositionModelKey(model.name) === 'neophyte leader'
          ? 'Neophyte Hybrids' : kriegGunner ? 'Heavy Weapons Squad' : model.name;
        return namedBase(sizes, modelBaseName) ?? (card.stats?.length === 1 ? base(sizes) : null);
      })) : null;
      const weapons = model.weapons?.map(weapon => {
        const deathwing = candidates.find(card => card.id === deathwingTerminatorSquadId)?.id;
        const acolyte = candidates.find(card => card.id === acolyteAutopistolsDatasheet || card.id === acolyteHandFlamersDatasheet);
        const name = candidates.some(card => card.id === achillesRidgerunnersDatasheet)
          ? achillesWeaponName(weapon.name) : acolyte ? acolyteWeaponName(acolyte.id, weapon.name) :
          candidates.some(card => card.id === tesseractVaultDatasheet) ? vaultWeaponName(weapon.name) :
          deathwingChainfistName(deathwing, weapon.name, weapon.attacks, weapon.strength);
        const groups = candidates.map(card => catalogueWeaponModes(card, name)?.modeGroup);
        // This exact physical spear has a separate ranged profile and an
        // alternate-melee group. Generic base-name matching must not rejoin
        // them during import or the later formation re-enrichment.
        const voidDragonRanged = candidates.length === 1 && candidates[0].id === '02c9bae8-99ee-5435-bf83-438502bf958b' &&
          key(name) === 'spear of the void dragon – ranged';
        const modeGroup = voidDragonRanged ? undefined :
          preferGdc ? consensus(groups) ?? weapon.modeGroup : weapon.modeGroup ?? consensus(groups) ?? undefined;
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
        return canonical || modeGroup || name !== weapon.name || voidDragonRanged ? { ...(canonical ?? weapon), name, modeGroup } : weapon;
      });
      if (modifiers.some(effect => effect.fly) && !hasKeyword(words, 'FLY')) words.push('FLY');
      const activeDrones = [guardianDrone && 'guardian drone', markerDrone && 'marker drone', shieldDrones && 'shield drone'];
      const droneWeapons = Object.entries(tauDroneWeapons).flatMap(([name, weapon]) => {
        const count = droneCount(name);
        if (!count) return [];
        activeDrones.push(name);
        return (weapons ?? []).some(known => known.name === weapon.name) ? [] : [{ ...weapon, count }];
      });
      const ridgerunnerSpotter = candidates.some(card => key(card.name.en) === 'achilles ridgerunners') &&
        equippedRadial.some(rule => key(rule) === 'spotter');
      const modelWeapons = [...(weapons ?? []).filter(weapon => !activeDrones.includes(key(weapon.name)) && !appliedWargear.has(key(weapon.name))), ...droneWeapons]
        .map(weapon => ridgerunnerSpotter && weapon.range !== null && weapon.hit !== null ? { ...weapon, hit: 3 } : weapon);
      return { ...model, movement: words.includes('AIRCRAFT') ? 0 : movement,
        ...(!words.includes('AIRCRAFT') && randomMovement ? {randomMovement} : model.randomMovement ? {randomMovement: undefined} : {}), oc: words.includes('AIRCRAFT') ? 0 : oc,
        wounds: defencePlatform ? 15 : wounds, toughness, save, leadership, invulnerable,
        footprint: frameMissing ? null : fallbackFootprint ?? footprint ?? model.footprint,
        footprintSource: frameFallback?.source ?? (frameMissing || footprint ? undefined : model.footprintSource),
        footprintHint: frameMissing ? 'hull' : necronFrame ? undefined : model.footprintHint,
        weapons: modelWeapons.length ? modelWeapons : undefined,
        wargear: wargear.length ? wargear : undefined,
        unresolvedWeapons: model.unresolvedWeapons?.filter(name => !activeDrones.includes(key(name)) && !appliedWargear.has(key(name)) && !equippedRadial.some(rule => key(rule) === key(name))), transport,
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

// The ordinary 11e GSC datasheet has one primary gun, one twin
// stubber, one hull and exactly one item from the three-way gear choice.
// Apply only to the named catalogue card; incomplete or custom profiles are
// not silently treated as this datasheet.
function registeredAchillesLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'achilles ridgerunners' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit &&
        compositionModelKey(model.name) === 'achilles ridgerunner' &&
        hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'ACHILLES RIDGERUNNERS'))) return unit;
  const card = catalogue.get('achilles ridgerunners')?.find(candidate => candidate.id === achillesRidgerunnersDatasheet);
  if (!card) return unit;
  const primary = ['Heavy mining laser', 'Achilles missile launcher', 'Heavy mortar'];
  const weapons = [...primary, 'Twin heavy stubber', 'Armoured hull'];
  const equipment = ['Flare launcher', 'Spotter', 'Survey Augur'];
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const canonical = weapons.find(name => key(name) === key(achillesWeaponName(typeof label === 'string' ? label : label.en)));
      const profile = canonical && weaponFromStats(raw, canonical, 1);
      return canonical && profile ? [[canonical, profile] as const] : [];
    })));
  if (profiles.size !== weapons.length || !equipment.every(name => card.abilities?.wargear?.some(rule => key(rule.name.en) === key(name)))) return unit;
  const error = (reason: string): never => { throw new MatchError('Achilles Ridgerunners · ' + reason); };
  const count = unit.models.reduce((total, model) => total + model.count, 0);
  if (count < 1 || count > 2) error('допустимо от 1 до 2 моделей');
  const models = unit.models.map(model => {
    const selected = new Set(equipment.filter(name =>
      [...model.rules ?? [], ...model.wargear ?? []].some(rule => key(rule) === key(name))));
    const slots = new Map<string, number>();
    const unresolved: string[] = [];
    for (const entry of [...(model.weapons ?? []), ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 }))]) {
      const gear = equipment.find(name => key(name) === key(entry.name));
      if (gear) { selected.add(gear); continue; }
      const name = weapons.find(name => key(name) === key(achillesWeaponName(entry.name)));
      if (!name) { unresolved.push(entry.name); continue; }
      slots.set(name, (slots.get(name) ?? 0) + entry.count);
    }
    if (selected.size > 1) error('у каждой модели только один Flare launcher, Spotter или Survey Augur');
    const gunChoices = primary.filter(name => slots.has(name));
    if (gunChoices.length > 1 || [...slots.values()].some(value => value !== 1))
      error('у каждой модели один основной ствол, один Twin heavy stubber и один Armoured hull');
    // The stated default equipment applies when there is no explicitly
    // declared replacement. Preserve unrelated unresolved entries for review.
    const gear = [...selected][0] ?? 'Flare launcher';
    const spotter = gear === 'Spotter';
    const modelWeapons = [gunChoices[0] ?? primary[0], 'Twin heavy stubber', 'Armoured hull'].map(name => {
      const profile = profiles.get(name)!;
      return spotter && profile.range !== null ? { ...profile, hit: 3 } : profile;
    });
    const rules = [...new Set([...(model.rules ?? []).filter(rule => !equipment.some(name => key(name) === key(rule))), gear])];
    const keywords = [...model.keywords.filter(word => transportKeyword(word) !== 'SMOKE'), ...(gear === 'Flare launcher' ? ['SMOKE'] : [])];
    return { ...model, weapons: modelWeapons, rules, keywords, unresolvedWeapons: unresolved.length ? unresolved : undefined };
  });
  // The unit is SMOKE while a living bearer has this item. Store the
  // keyword on that model only, so losing the bearer removes the grant.
  return { ...unit, models };
}

// Validate only the two ordinary 11e Acolyte datasheets. A weapon that
// replaces another item is not an extra copy. Limits count actual models,
// including grouped roster rows, not just entries in that array.
// Normal Neophytes: one leader, 9-19 ordinary models; replacements use
// two independent per-ten weapon pools and an individual maximum for each.
function registeredNeophyteLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'neophyte hybrids' || !unit.models.length || !unit.models.every(m =>
      !m.sourceUnit && hasKeyword(m.keywords, 'GENESTEALER CULTS') && hasKeyword(m.keywords, unit.name))) return unit;
  const card = catalogue.get('neophyte hybrids')?.find(c => c.id === 'ec6bdc77-1eec-501e-be1a-1e4105102db9');
  if (!card) return unit;
  const pistol='Autopistol', rifle='Hybrid firearm', close='Close combat weapon', anointed='Anointed pistol',
    chain='Chainsword', power='Power weapon', frag='Grenade launcher – Frag', krak='Grenade launcher – Krak',
    grenade='Grenade launcher', icon='Cult Icon';
  const light=['Flamer',grenade,'Webber'], heavy=['Heavy stubber','Mining laser','Seismic cannon'];
  const all=[pistol,rifle,close,anointed,chain,power,frag,krak,...light.filter(n=>n!==grenade),...heavy];
  const alias=(name:string)=>key(name.replace(/\s*[–—-]\s*/g,' – '));
  const canonical=(name:string)=>[...all,icon,grenade].find(n=>alias(n)===alias(name));
  const modes=catalogueWeaponModes(card,grenade);
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed=weaponStats.safeParse(raw), label=parsed.success && parsed.data.name;
      if (!label) return [];
      const name=canonical(typeof label==='string'?label:label.en), profile=name && weaponFromStats(raw,name,1);
      return name && profile ? [[name,profile] as const] : [];
    })));
  if (profiles.size !== all.length || !modes?.modeGroup || !card.abilities?.wargear?.some(r=>key(r.name.en)===key(icon))) return unit;
  const error=(reason:string):never=>{throw new MatchError(unit.name+' · '+reason);};
  const role=(m:Roster[number]['models'][number])=>compositionModelKey(m.name);
  const leaders=unit.models.filter(m=>role(m)==='neophyte leader').reduce((s,m)=>s+m.count,0);
  const bodies=unit.models.filter(m=>role(m)==='neophyte hybrid').reduce((s,m)=>s+m.count,0);
  const total=unit.models.reduce((s,m)=>s+m.count,0);
  if (leaders!==1 || bodies<9 || bodies>19 || leaders+bodies!==total) error('допустим 1 Neophyte Leader и 9–19 Neophyte Hybrids');
  const perTen=Math.floor(total/10), counts=new Map<string,number>();let icons=0;
  const models=unit.models.map(m=>{
    const leader=role(m)==='neophyte leader';
    let hasIcon=[...(m.rules??[]),...(m.wargear??[])].some(n=>key(n)===key(icon));
    const slots=new Set<string>();
    for (const entry of [...m.weapons??[], ...(m.unresolvedWeapons??[]).map(name=>({name,count:1}))]) {
      const name=canonical(entry.name);
      if (!name) return error('недопустимое снаряжение: '+entry.name);
      if (entry.count!==1 || slots.has(name)) error('только один экземпляр профиля на модели');
      slots.add(name);
      if(name===icon)hasIcon=true;
    }
    if(slots.has(grenade)&&(slots.has(frag)||slots.has(krak))) error('Grenade launcher и профили — один комплект');
    if(slots.has(frag)||slots.has(krak))slots.add(grenade);
    const specials=[...light,...heavy].filter(n=>slots.has(n));
    const leaderKit=slots.has(anointed)||slots.has(chain)||slots.has(power);
    if(leader && (specials.length||hasIcon) || !leader && leaderKit) error('снаряжение предназначено для другого типа модели');
    if(leaderKit && (!slots.has(anointed)||slots.has(chain)===slots.has(power)||slots.has(rifle)||slots.has(close)))
      error('выберите Anointed pistol и ровно Chainsword или Power weapon взамен Hybrid firearm и Close combat weapon');
    if(specials.length>1 || specials.length && slots.has(rifle))error('одна замена Hybrid firearm на модель');
    if(hasIcon && specials.length)error('Cult Icon требует Hybrid firearm');
    if(hasIcon)icons+=m.count;
    if(specials.length)counts.set(specials[0],(counts.get(specials[0])??0)+m.count);
    const choice=[pistol,...(leaderKit?[anointed,slots.has(chain)?chain:power]:[
      ...(specials[0]===grenade?[frag,krak]:[specials[0]??rifle]),close])];
    return {...m,weapons:choice.map(n=>({...profiles.get(n)!,...(n===frag||n===krak?{modeGroup:modes.modeGroup}:{})})),
      rules:[...new Set([...(m.rules??[]).filter(n=>key(n)!==key(icon)),...(hasIcon?[icon]:[])])],
      unresolvedWeapons:undefined,wargear:undefined};
  });
  if(icons>1)error('только один Cult Icon на отряд');
  for(const [n,count] of counts)if(count>perTen)error(n+' · максимум '+perTen);
  for(const pool of [light,heavy])if(pool.reduce((s,n)=>s+(counts.get(n)??0),0)>perTen*2)error('превышено число замен Hybrid firearm в группе');
  const points=number(card.points?.find(p=>number(p.models)===(total===10?10:20))?.cost);
  return {...unit,models,points:unit.points??points??undefined};
}

function registeredAcolyteLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const name = key(unit.name);
  const isFlamer = name === 'acolyte hybrids with hand flamers';
  const id = isFlamer ? acolyteHandFlamersDatasheet :
    name === 'acolyte hybrids with autopistols' ? acolyteAutopistolsDatasheet : undefined;
  if (!id || !unit.models.length || !unit.models.every(model => !model.sourceUnit &&
    hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
    hasKeyword(model.keywords, unit.name))) return unit;
  // Unexpected model identities on an official card must not be silently
  // normalised as ordinary Acolyte models.
  const card = catalogue.get(name)?.find(candidate => candidate.id === id);
  if (!card) return unit;
  const gun = isFlamer ? 'Hand flamer' : 'Autopistol';
  const special = isFlamer ? 'Demolition charges' : 'Heavy mining tool';
  const claws = 'Cult claws and knife';
  const leaderWeapon = isFlamer ? 'Leader’s cult weapons' : 'Leader’s bio-weapons';
  const allowed = [gun, special, claws, leaderWeapon];
  const canonicalName = (label: string) => allowed.find(value => key(value) === key(acolyteWeaponName(id, label)));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const canonical = canonicalName(typeof label === 'string' ? label : label.en);
      const profile = canonical && weaponFromStats(raw, canonical, 1);
      return canonical && profile ? [[canonical, profile] as const] : [];
    })));
  if (profiles.size !== allowed.length ||
      !card.abilities?.wargear?.some(rule => key(rule.name.en) === 'cult icon')) return unit;
  const error = (reason: string): never => { throw new MatchError(unit.name + ' · ' + reason); };
  const modelRole = (model: Roster[number]['models'][number]) => compositionModelKey(model.name);
  const leaders = unit.models.filter(model => modelRole(model) === 'acolyte leader').reduce((n, model) => n + model.count, 0);
  const bodies = unit.models.filter(model => modelRole(model) === 'acolyte hybrid').reduce((n, model) => n + model.count, 0);
  const count = unit.models.reduce((n, model) => n + model.count, 0);
  if (leaders !== 1 || bodies < 4 || bodies > 9 || leaders + bodies !== count)
    error('допустим 1 Acolyte Leader и от 4 до 9 Acolyte Hybrids');
  let specialCount = 0, iconCount = 0;
  const models = unit.models.map(model => {
    const isLeader = modelRole(model) === 'acolyte leader';
    let icon = [...model.rules ?? [], ...model.wargear ?? []].some(rule => key(rule) === 'cult icon');
    const slots = new Set<string>();
    for (const entry of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 }))]) {
      if (key(entry.name) === 'cult icon') { if (entry.count !== 1) error('только один Cult Icon у модели'); icon = true; continue; }
      const weapon = canonicalName(entry.name);
      if (!weapon) return error('недопустимое оружие: ' + entry.name);
      if (entry.count !== 1 || slots.has(weapon)) error('один комплект каждого разрешённого оружия у модели');
      slots.add(weapon);
    }
    if (isLeader && (icon || slots.has(special)) || !isLeader && slots.has(leaderWeapon))
      error('снаряжение предназначено для другого типа модели');
    if (slots.has(claws) && slots.has(leaderWeapon) ||
        slots.has(special) && (icon || slots.has(gun) || !isFlamer && slots.has(claws)) ||
        icon && slots.has(gun))
      error('заменённое оружие нельзя оставить вместе с его заменой');
    if (slots.has(special)) specialCount += model.count;
    if (icon) iconCount += model.count;
    const chosen = slots.has(special) ? [special, ...(isFlamer ? [claws] : [])] :
      [...(icon ? [] : [gun]), slots.has(leaderWeapon) ? leaderWeapon : claws];
    const rules = [...new Set([...(model.rules ?? []).filter(rule => key(rule) !== 'cult icon'), ...(icon ? ['Cult Icon'] : [])])];
    return { ...model, weapons: chosen.map(weapon => profiles.get(weapon)!), rules, unresolvedWeapons: undefined };
  });
  const limit = Math.floor(count / 5) * (isFlamer ? 2 : 3);
  if (specialCount > limit) error(special + ': не более ' + limit + ' на ' + count + ' моделей');
  if (iconCount > 1) error('только один Cult Icon на отряд');
  return { ...unit, models };
}

// Ordinary 11e Atalan Jackals: the two model profiles have different
// equipment and composition restrictions. Count physical bearers, not rows
// or the two alternative profiles of one grenade launcher.
function registeredAtalanLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'atalan jackals' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit &&
        hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'ATALAN JACKALS'))) return unit;
  const card = catalogue.get('atalan jackals')?.find(candidate => candidate.id === '8402f9e4-eda8-559e-96fb-6a64a44110a0');
  if (!card) return unit;
  const small = 'Atalan small arms', close = 'Close combat weapon', power = 'Atalan power weapon';
  const heavy = ['Heavy stubber', 'Atalan incinerator', 'Mining laser'];
  const krak = 'Grenade launcher – Krak', frag = 'Grenade launcher – Frag', launcher = 'Grenade launcher';
  const all = [small, close, power, ...heavy, krak, frag];
  const slotKey = (label: string) => key(label).replace(/[‐‑–—]/g, '-');
  const canonical = (label: string) => all.find(name => slotKey(name) === slotKey(label));
  const modes = catalogueWeaponModes(card, launcher);
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== all.length || !modes) return unit;
  const error = (reason: string): never => { throw new MatchError('Atalan Jackals · ' + reason); };
  const role = (m: Roster[number]['models'][number]) => compositionModelKey(m.name);
  const jackals = unit.models.filter(m => role(m) === 'atalan jackal').reduce((n,m) => n + m.count,0);
  const quads = unit.models.filter(m => role(m) === 'atalan wolfquad').reduce((n,m) => n + m.count,0);
  if (jackals < 4 || jackals > 8 || quads < 1 || quads > 2 || quads === 2 && jackals !== 8 ||
      jackals + quads !== unit.models.reduce((n,m) => n + m.count,0))
    error('допустимо 4–8 Atalan Jackals и 1 Atalan Wolfquad (2 только при 8 Jackals)');
  let grenadeCount = 0, powerCount = 0;
  const models = unit.models.map(model => {
    const quad = role(model) === 'atalan wolfquad';
    const slots = new Set<string>();
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 }))]) {
      const name = slotKey(item.name) === slotKey(launcher) ? launcher : canonical(item.name);
      if (!name) return error('недопустимое оружие: ' + item.name);
      if (item.count !== 1 || slots.has(name)) error('один экземпляр каждого разрешённого оружия на модель');
      slots.add(name);
    }
    // Import normally expands the launcher into both alternative profiles.
    // A single explicit mode also means the physical weapon, not extra gear.
    if (slots.has(launcher) && (slots.has(krak) || slots.has(frag)))
      error('один Grenade launcher на модель');
    const grenade = slots.has(launcher) || slots.has(krak) || slots.has(frag);
    const heavySelected = heavy.filter(name => slots.has(name));
    if (quad && (grenade || slots.has(power)) || !quad && heavySelected.length)
      error('снаряжение предназначено для другого типа модели');
    if (grenade && slots.has(small) || slots.has(power) && slots.has(close) || heavySelected.length > 1)
      error('заменённое оружие нельзя оставить вместе с его заменой');
    if (grenade) grenadeCount += model.count;
    if (slots.has(power)) powerCount += model.count;
    const chosen = [...(grenade ? [krak,frag] : [small]), ...(quad ? [heavySelected[0] ?? heavy[0]] : []),
      slots.has(power) ? power : close];
    const weapons = chosen.map(name => {
      const profile = profiles.get(name)!;
      return name === krak || name === frag ? { ...profile, modeGroup: modes.modeGroup } : profile;
    });
    return { ...model, weapons, unresolvedWeapons: undefined };
  });
  const groups = Math.floor(jackals / 4);
  if (grenadeCount > groups) error('Grenade launcher: не более ' + groups + ' на ' + jackals + ' Atalan Jackals');
  if (powerCount > 2 * groups) error('Atalan power weapon: не более ' + 2 * groups + ' на ' + jackals + ' Atalan Jackals');
  return { ...unit, models };
}

// Ordinary Jackal Alphus has one model and a fixed, non-optional loadout.
// Restrict this check to the pinned Genestealer Cults datasheet.
function registeredAlphusLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'jackal alphus' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit &&
        hasKeyword(model.keywords, 'GENESTEALER CULTS') && hasKeyword(model.keywords, 'JACKAL ALPHUS'))) return unit;
  const card = catalogue.get('jackal alphus')?.find(candidate => candidate.id === '9168e404-b555-505a-976a-22682fbb8f9b');
  if (!card) return unit;
  const fixed = ['Autopistol', 'Cult sniper rifle', 'Close combat weapon'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Jackal Alphus · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 ||
      key(unit.models[0].name) !== 'jackal alphus')
    error('допустима ровно одна модель Jackal Alphus');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!), unresolvedWeapons: undefined }] };
}

// Ordinary Acolyte Iconward has one model and a fixed, non-optional loadout.
// Restrict this check to the pinned Genestealer Cults datasheet.
function registeredIconwardLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'acolyte iconward' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit &&
        hasKeyword(model.keywords, 'GENESTEALER CULTS') && hasKeyword(model.keywords, 'ACOLYTE ICONWARD'))) return unit;
  const card = catalogue.get('acolyte iconward')?.find(candidate => candidate.id === 'b6026705-2477-5b43-9b8e-aeb99b014ecd');
  if (!card) return unit;
  const fixed = ['Autopistol', 'Cult claws'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Acolyte Iconward · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 ||
      key(unit.models[0].name) !== 'acolyte iconward')
    error('допустима ровно одна модель Acolyte Iconward');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })), ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!), unresolvedWeapons: undefined, wargear: undefined }] };
}

// The ordinary Aberrants datasheet has exactly one Hypermorph, four to
// nine Aberrants, and no replacement weapons. Keep the separate roles even
// when the catalogue supplies an identical stat profile for both.
function registeredAberrantsLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'aberrants' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit &&
        hasKeyword(model.keywords, 'GENESTEALER CULTS') && hasKeyword(model.keywords, 'ABERRANTS'))) return unit;
  const card = catalogue.get('aberrants')?.find(candidate => candidate.id === 'f4c5f27a-5cb4-5868-a895-d8d6c1236708');
  if (!card) return unit;
  const name = 'Aberrant weapons';
  const raw = card.meleeWeapons?.flatMap(group => group.profiles).find((raw): raw is object => {
    const parsed = weaponStats.safeParse(raw);
    const label = parsed.success && parsed.data.name;
    return !!label && key(typeof label === 'string' ? label : label.en) === key(name);
  });
  const profile = raw && weaponFromStats(raw, name, 1);
  if (!profile) return unit;
  const error = (reason: string): never => { throw new MatchError('Aberrants · ' + reason); };
  const roles = unit.models.reduce((counts, model) => {
    const role = key(model.name);
    if (role === 'aberrant hypermorph') counts.hypermorph += model.count;
    else if (role === 'aberrant') counts.aberrants += model.count;
    else error('недопустимая модель: ' + model.name);
    return counts;
  }, { hypermorph: 0, aberrants: 0 });
  if (roles.hypermorph !== 1 || roles.aberrants < 4 || roles.aberrants > 9)
    error('допустимы 1 Aberrant Hypermorph и 4–9 Aberrants');
  const models = unit.models.map(model => {
    let count = 0;
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
        ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
      if (key(item.name) !== key(name)) error('недопустимое оружие: ' + item.name);
      count += item.count;
    }
    if (count > 1) error('один экземпляр Aberrant weapons на модель');
    return { ...model, weapons: [{ ...profile }], unresolvedWeapons: undefined, wargear: undefined };
  });
  return { ...unit, models };
}

// The ordinary Abominant has one model and exactly one fixed melee weapon.
function registeredAbominantLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'abominant' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit &&
        hasKeyword(model.keywords, 'GENESTEALER CULTS') && hasKeyword(model.keywords, 'ABOMINANT'))) return unit;
  const card = catalogue.get('abominant')?.find(candidate => candidate.id === '7513b7ed-5c02-570f-b1a3-974cd2526952');
  if (!card) return unit;
  const name = 'Power sledgehammer';
  const raw = card.meleeWeapons?.flatMap(group => group.profiles).find((raw): raw is object => {
    const parsed = weaponStats.safeParse(raw);
    const label = parsed.success && parsed.data.name;
    return !!label && key(typeof label === 'string' ? label : label.en) === key(name);
  });
  const profile = raw && weaponFromStats(raw, name, 1);
  if (!profile) return unit;
  const error = (reason: string): never => { throw new MatchError('Abominant · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 ||
      key(unit.models[0].name) !== 'abominant') error('допустима ровно одна модель Abominant');
  const model = unit.models[0];
  let count = 0;
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    if (key(item.name) !== key(name)) error('недопустимое оружие: ' + item.name);
    count += item.count;
  }
  if (count > 1) error('один экземпляр Power sledgehammer на модель');
  return { ...unit, models: [{ ...model, weapons: [{ ...profile }], unresolvedWeapons: undefined, wargear: undefined }] };
}

// Ordinary Hybrid Metamorphs: one leader, four to nine bodyguards,
// one pistol or a legal replacement, and one melee weapon (two modes
// of the ordinary Metamorph mutations are one physical weapon).
function registeredMetamorphLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'hybrid metamorphs' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'HYBRID METAMORPHS'))) return unit;
  const card = catalogue.get('hybrid metamorphs')?.find(candidate => candidate.id === '5e67b9d9-f2fb-5659-b6b6-29c78ea6f7cb');
  if (!card) return unit;
  const pistol = 'Autopistol', flamer = 'Hand flamer', strike = 'Metamorph mutations – Strike',
    sweep = 'Metamorph mutations – Sweep', leaderWeapon = 'Leader’s cult weapons', iconName = 'Cult Icon';
  const allowed = [pistol, flamer, strike, sweep, leaderWeapon];
  const labelKey = (name: string) => key(name).replace(/[‘’]/g, "'").replace(/\s+[-–—]\s+/g, ' – ');
  const canonical = (name: string) => allowed.find(entry => labelKey(entry) === labelKey(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  const modes = catalogueWeaponModes(card, strike);
  if (profiles.size !== allowed.length || !modes?.modeGroup ||
      !card.abilities?.wargear?.some(rule => key(rule.name.en) === key(iconName))) return unit;
  const error = (reason: string): never => { throw new MatchError('Hybrid Metamorphs · ' + reason); };
  const role = (model: Roster[number]['models'][number]) => compositionModelKey(model.name);
  const leaders = unit.models.filter(model => role(model) === 'metamorph leader').reduce((n, model) => n + model.count, 0);
  const bodies = unit.models.filter(model => role(model) === 'hybrid metamorph').reduce((n, model) => n + model.count, 0);
  const count = unit.models.reduce((n, model) => n + model.count, 0);
  if (leaders !== 1 || bodies < 4 || bodies > 9 || count !== leaders + bodies)
    error('допустимы 1 Metamorph Leader и 4–9 Hybrid Metamorphs');
  let icons = 0;
  const models = unit.models.map(model => {
    const leader = role(model) === 'metamorph leader';
    let icon = [...model.rules ?? [], ...model.wargear ?? []].some(rule => key(rule) === key(iconName));
    const slots = new Set<string>();
    let baseMutations = false;
    for (const entry of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 }))]) {
      if (key(entry.name) === key(iconName)) {
        if (entry.count !== 1) error('один Cult Icon на модель');
        icon = true;
        continue;
      }
      if (key(entry.name) === 'metamorph mutations') {
        if (entry.count !== 1 || baseMutations) error('один комплект Metamorph mutations на модель');
        baseMutations = true;
        continue;
      }
      const name = canonical(entry.name);
      if (!name) return error('недопустимое оружие: ' + entry.name);
      if (entry.count !== 1 || slots.has(name)) error('один экземпляр каждого разрешённого оружия на модель');
      slots.add(name);
    }
    for (const gear of model.wargear ?? []) if (key(gear) !== key(iconName))
      error('недопустимое снаряжение: ' + gear);
    const mutations = baseMutations || slots.has(strike) || slots.has(sweep);
    if (baseMutations && (slots.has(strike) || slots.has(sweep)))
      error('один комплект Metamorph mutations на модель');
    if (leader && (mutations || icon) || !leader && slots.has(leaderWeapon))
      error('снаряжение предназначено для другого типа модели');
    if (slots.has(pistol) && slots.has(flamer) || icon && (slots.has(pistol) || slots.has(flamer)))
      error('заменённый пистолет нельзя оставить вместе с его заменой');
    if (icon) icons += model.count;
    const chosen = [...(icon ? [] : [slots.has(flamer) ? flamer : pistol]), ...(leader ? [leaderWeapon] : [strike, sweep])];
    const weapons = chosen.map(name => name === strike || name === sweep ?
      { ...profiles.get(name)!, modeGroup: modes.modeGroup } : profiles.get(name)!);
    const rules = [...new Set([...(model.rules ?? []).filter(rule => key(rule) !== key(iconName)), ...(icon ? [iconName] : [])])];
    return { ...model, weapons, rules, unresolvedWeapons: undefined };
  });
  if (icons > 1) error('только один Cult Icon на отряд');
  return { ...unit, models };
}

// Benefictus carries one Psionic Cascade with two mutually exclusive
// modes and one close combat weapon. Do not apply to custom/mixed units.
function registeredBenefictusLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'benefictus' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'BENEFICTUS'))) return unit;
  const card = catalogue.get('benefictus')?.find(candidate => candidate.id === 'faa7ee69-e580-5771-a7c2-1cff06f447f3');
  if (!card) return unit;
  const witch = 'Psionic Cascade – Witchfire', focus = 'Psionic Cascade – Focused witchfire', close = 'Close combat weapon';
  const allowed = [witch, focus, close];
  const labelKey = (name: string) => key(name).replace(/\s+[-–—]\s+/g, ' – ');
  const canonical = (name: string) => allowed.find(entry => labelKey(entry) === labelKey(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  const modes = catalogueWeaponModes(card, witch);
  if (profiles.size !== allowed.length || !modes?.modeGroup) return unit;
  const error = (reason: string): never => { throw new MatchError('Benefictus · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'benefictus')
    error('допустима ровно одна модель Benefictus');
  const model = unit.models[0], slots = new Set<string>();
  let baseCascade = false;
  for (const entry of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({name,count:1})),
      ...(model.wargear ?? []).map(name => ({name,count:1}))]) {
    if (key(entry.name) === 'psionic cascade') {
      if (entry.count !== 1 || baseCascade) error('одна Psionic Cascade на модель');
      baseCascade = true;
      continue;
    }
    const name = canonical(entry.name);
    if (!name) return error('недопустимое оружие: ' + entry.name);
    if (entry.count !== 1 || slots.has(name)) error('один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  if (baseCascade && (slots.has(witch) || slots.has(focus))) error('одна Psionic Cascade на модель');
  const weapons = allowed.map(name => name === close ? profiles.get(name)! : { ...profiles.get(name)!, modeGroup: modes.modeGroup });
  return { ...unit, models: [{ ...model, weapons, unresolvedWeapons: undefined, wargear: undefined }] };
}

// Ordinary Biophagus has three mandatory weapons and one non-optional Familiar.
// The Familiar is a rule, not a fourth weapon; identical exported mentions are
// normalized to one once-per-battle rule by the import path.
function registeredBiophagusLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'biophagus' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'BIOPHAGUS'))) return unit;
  const card = catalogue.get('biophagus')?.find(candidate => candidate.id === 'cfdb4aa9-ff45-5a9e-8a4e-ea6f50128ad3');
  if (!card) return unit;
  const fixed = ['Autopistol', 'Chemical vials', 'Injector goad'], familiar = 'Alchemicus Familiar';
  const canonical = (name: string) => [...fixed, familiar].find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length || !card.abilities?.wargear?.some(rule => key(rule.name.en) === key(familiar))) return unit;
  const error = (reason: string): never => { throw new MatchError('Biophagus · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'biophagus')
    error('допустима ровно одна модель Biophagus');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    rules: [...new Set([...(model.rules ?? []).filter(rule => key(rule) !== key(familiar)), familiar])],
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredClamavusLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'clamavus' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'CLAMAVUS'))) return unit;
  const card = catalogue.get('clamavus')?.find(candidate => candidate.id === 'ea424452-a5a5-5a1c-a78d-54162f5267f4');
  if (!card) return unit;
  const fixed = ['Autopistol', 'Close combat weapon'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Clamavus · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'clamavus')
    error('допустима ровно одна модель Clamavus');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredNexosLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'nexos' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'NEXOS'))) return unit;
  const card = catalogue.get('nexos')?.find(candidate => candidate.id === 'fcc4ee42-b0d2-5147-be51-c2280f9f7cea');
  if (!card) return unit;
  const fixed = ['Autopistol', 'Close combat weapon'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Nexos · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'nexos')
    error('допустима ровно одна модель Nexos');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredMagusLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'magus' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'MAGUS'))) return unit;
  const card = catalogue.get('magus')?.find(candidate => candidate.id === 'ab65d861-6ce0-53d3-acc2-695be18ba436');
  if (!card) return unit;
  const fixed = ['Autopistol', 'Force stave'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Magus · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'magus')
    error('допустима ровно одна модель Magus');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredRockgrinderLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'goliath rockgrinder' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'GOLIATH ROCKGRINDER'))) return unit;
  const card = catalogue.get('goliath rockgrinder')?.find(candidate => candidate.id === '0e213523-9fb4-5f6f-9fa7-3c06a2d101a3');
  if (!card) return unit;
  const fixed = ['Heavy stubber', 'Drilldozer blade', 'Demolition charge cache'];
  const main = ['Heavy mining laser', 'Clearance incinerator', 'Heavy seismic cannon'];
  const all = [...main, ...fixed];
  const canonical = (name: string) => all.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== all.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Goliath Rockgrinder · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'goliath rockgrinder')
    error('допустима ровно одна модель Goliath Rockgrinder');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  const chosen = main.filter(name => slots.has(name));
  if (chosen.length > 1) error('допустим только один вариант основного оружия');
  return { ...unit, models: [{ ...model, weapons: [chosen[0] ?? main[0], ...fixed].map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredPurestrainLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'purestrain genestealers' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'PURESTRAIN GENESTEALERS'))) return unit;
  const card = catalogue.get('purestrain genestealers')?.find(candidate => candidate.id === 'a070396e-3f03-567d-984c-8f65dc57e5ea');
  if (!card) return unit;
  const claw = 'Cult claws and talons';
  const raw = card.meleeWeapons?.flatMap(group => group.profiles).find((raw): raw is object => {
    const result = weaponStats.safeParse(raw);
    return result.success && !!result.data.name &&
      key(typeof result.data.name === 'string' ? result.data.name : result.data.name.en) === key(claw);
  });
  const profile = raw && weaponFromStats(raw, claw, 1);
  if (!profile) return unit;
  const error = (reason: string): never => { throw new MatchError('Purestrain Genestealers · ' + reason); };
  const count = unit.models.reduce((sum, model) => sum + model.count, 0);
  if (count < 5 || count > 10 || unit.models.some(model => compositionModelKey(model.name) !== 'purestrain genestealer'))
    error('допустимы от 5 до 10 моделей Purestrain Genestealer');
  const models = unit.models.map(model => {
    let equipped = false;
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
        ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
      if (key(item.name) !== key(claw)) return error('недопустимое оружие: ' + item.name);
      if (item.count !== 1 || equipped) error('только один экземпляр штатного оружия на модель');
      equipped = true;
    }
    return { ...model, weapons: [{ ...profile }], unresolvedWeapons: undefined, wargear: undefined };
  });
  return { ...unit, models };
}

function registeredScarabsLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'canoptek scarab swarms' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'SCARAB SWARMS'))) return unit;
  const card = catalogue.get('canoptek scarab swarms')?.find(candidate => candidate.id === '44f4d714-cd8c-5925-a5aa-e201ca586e96');
  if (!card) return unit;
  const claw = 'Feeder mandibles';
  const raw = card.meleeWeapons?.flatMap(group => group.profiles).find((raw): raw is object => {
    const result = weaponStats.safeParse(raw);
    return result.success && !!result.data.name &&
      key(typeof result.data.name === 'string' ? result.data.name : result.data.name.en) === key(claw);
  });
  const profile = raw && weaponFromStats(raw, claw, 1);
  if (!profile) return unit;
  const error = (reason: string): never => { throw new MatchError('Canoptek Scarab Swarms · ' + reason); };
  const count = unit.models.reduce((sum, model) => sum + model.count, 0);
  if (count < 3 || count > 6 || unit.models.some(model => compositionModelKey(model.name) !== 'canoptek scarab swarm'))
    error('допустимы от 3 до 6 моделей Canoptek Scarab Swarm');
  const models = unit.models.map(model => {
    let equipped = false;
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
        ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
      if (key(item.name) !== key(claw)) return error('недопустимое оружие: ' + item.name);
      if (item.count !== 1 || equipped) error('только один экземпляр штатного оружия на модель');
      equipped = true;
    }
    return { ...model, weapons: [{ ...profile }], unresolvedWeapons: undefined, wargear: undefined };
  });
  return { ...unit, models };
}

// Ordinary Spyders: one compulsory melee profile, zero or two guns, and
// at most one of each optional gear item on each physical bearer.
function registeredSpydersLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'canoptek spyders' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'SPYDERS'))) return unit;
  const card = catalogue.get('canoptek spyders')?.find(candidate => candidate.id === '6dae1d03-f361-5929-8ef7-1c39901387f8');
  if (!card) return unit;
  const claw = 'Automaton claws', gun = 'Particle beamer';
  const gear = ['Gloom Prism (Aura)', 'Fabricator Claw Array (Aura)'];
  const normal = (name: string) => key(name).replace(/\s*\(aura\)$/, '');
  const canonicalGear = (name: string) => gear.find(entry => normal(entry) === normal(name));
  const profiles = new Map([...(card.rangedWeapons ?? []), ...(card.meleeWeapons ?? [])].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const title = parsed.success && parsed.data.name;
      const name = title && [claw, gun].find(entry => key(entry) === key(typeof title === 'string' ? title : title.en));
      const profile = name && weaponFromStats(raw, name, name === gun ? 2 : 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== 2) return unit;
  const error = (reason: string): never => { throw new MatchError('Canoptek Spyders · ' + reason); };
  const count = unit.models.reduce((sum, model) => sum + model.count, 0);
  if (count < 1 || count > 2 || unit.models.some(model =>
      !['canoptek spyder', 'canoptek spyders'].includes(compositionModelKey(model.name)))) {
    error('допустимы одна или две модели Canoptek Spyder');
  }
  return { ...unit, models: unit.models.map(model => {
    let claws = 0, guns = 0;
    const selected = new Map<string, number>();
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
        ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
      if (key(item.name) === key(claw)) claws += item.count;
      else if (key(item.name) === key(gun)) guns += item.count;
      else {
        const named = canonicalGear(item.name);
        if (!named) return error('недопустимое оружие или снаряжение: ' + item.name);
        selected.set(named, (selected.get(named) ?? 0) + item.count);
      }
    }
    if (claws > 1) error('только один экземпляр Automaton claws на модель');
    if (guns !== 0 && guns !== 2) error('Particle beamer выбирается только парой (два на модель)');
    if ([...selected.values()].some(n => n !== 1)) error('только один экземпляр каждого дополнительного снаряжения на модель');
    // A previously normalized roster stores gear in rules, not in weapons.
    for (const rule of model.rules ?? []) {
      const named = canonicalGear(rule);
      if (named && !selected.has(named)) selected.set(named, 1);
    }
    const rules = [...new Set([...(model.rules ?? []).filter(rule => !canonicalGear(rule)), ...gear.filter(name => selected.has(name))])];
    return { ...model, rules, weapons: [...(guns ? [profiles.get(gun)!] : []), profiles.get(claw)!],
      unresolvedWeapons: undefined, wargear: undefined };
  }) };
}

function registeredPatriarchLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'patriarch' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'PATRIARCH'))) return unit;
  const card = catalogue.get('patriarch')?.find(candidate => candidate.id === 'c39cb3e9-b054-5588-ab06-e2b08ec6506e');
  if (!card) return unit;
  const fixed = ['Patriarch’s claws'];
  const alias = (name: string) => key(name.replace(/'/g, '’'));
  const canonical = (name: string) => fixed.find(entry => alias(name) === alias(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Patriarch · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1)
    throw new MatchError('Supreme Commander · в армии может быть только один Patriarch');
  if (key(unit.models[0].name) !== 'patriarch') error('допустима ровно одна модель Patriarch');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredPrimusLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'primus' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'PRIMUS'))) return unit;
  const card = catalogue.get('primus')?.find(candidate => candidate.id === '6bc7aa70-cfae-5340-ad63-c7e925499136');
  if (!card) return unit;
  const fixed = ['Scoped needle pistol', 'Cult bonesword', 'Toxin injector claw'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Primus · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'primus')
    error('допустима ровно одна модель Primus');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredGoliathTruckLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'goliath truck' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'GOLIATH TRUCK'))) return unit;
  const card = catalogue.get('goliath truck')?.find(candidate => candidate.id === '8ef21ea8-18fc-59ee-b096-146e535232fb');
  if (!card) return unit;
  const fixed = ['Twin autocannon', 'Heavy stubber', 'Demolition charge cache', 'Armoured hull'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Goliath Truck · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'goliath truck')
    error('допустима ровно одна модель Goliath Truck');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredReductusSaboteurLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'reductus saboteur' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'REDUCTUS SABOTEUR'))) return unit;
  const card = catalogue.get('reductus saboteur')?.find(candidate => candidate.id === '0ad632db-93d0-5fd1-82ad-37461921747e');
  if (!card) return unit;
  const fixed = ['Autopistol', 'Demolition charges', 'Remote explosives', 'Close combat weapon'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Reductus Saboteur · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'reductus saboteur')
    error('допустима ровно одна модель Reductus Saboteur');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

// The Geomancer has one physical Tremorglaive with two alternative ranged
// profiles and a separate melee profile. Some imports list only a mode.
function registeredGeomancerLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'geomancer' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'GEOMANCER'))) return unit;
  const card = catalogue.get('geomancer')?.find(candidate => candidate.id === '21b8c892-252b-57ab-977f-95ac8c2daa0e');
  if (!card) return unit;
  const melee = 'Tremorglaive', beam = melee + ' – Reverberating beam', pulse = melee + ' – Shock wave pulse';
  const fixed = [beam, pulse, melee];
  const alias = (name: string) => key(name.replace(/\s*[‐‑–—-]\s*/g, ' – '));
  const canonical = (name: string) => fixed.find(entry => alias(entry) === alias(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  const modes = catalogueWeaponModes(card, beam);
  if (profiles.size !== fixed.length || !modes?.modeGroup) return unit;
  const error = (reason: string): never => { throw new MatchError('Geomancer · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'geomancer')
    error('допустима ровно одна модель Geomancer');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('один экземпляр каждого штатного профиля Tremorglaive');
    slots.add(name);
  }
  const weapons = fixed.map(name => name === melee ? { ...profiles.get(name)!, modeGroup: undefined } :
    { ...profiles.get(name)!, modeGroup: modes.modeGroup });
  return { ...unit, models: [{ ...model, weapons, unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredPsychomancerLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'psychomancer' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'PSYCHOMANCER'))) return unit;
  const card = catalogue.get('psychomancer')?.find(candidate => candidate.id === '3ebad3d7-fc84-58a4-87fc-160adfda7708');
  if (!card) return unit;
  const stave = 'Abyssal lance', fixed = [stave + ' – Ranged', stave + ' – Melee'];
  const alias = (name: string) => key(name.replace(/'/g, '’').replace(/\s*[‐‑–—-]\s*/g, ' – '));
  const canonical = (name: string) => fixed.find(entry => alias(entry) === alias(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Psychomancer · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'psychomancer')
    error('допустима ровно одна модель Psychomancer');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const isBase = alias(item.name) === alias(stave), name = canonical(item.name);
    if (!isBase && !name) return error('недопустимое оружие: ' + item.name);
    const labels = isBase ? fixed : [name!];
    if (item.count !== 1 || labels.some(entry => slots.has(entry))) error('только один экземпляр копья и каждого его профиля');
    labels.forEach(entry => slots.add(entry));
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredPlasmancerLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'plasmancer' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'PLASMANCER'))) return unit;
  const card = catalogue.get('plasmancer')?.find(candidate => candidate.id === 'b6d6c4a7-4a8c-562e-a839-3fd476ce08a0');
  if (!card) return unit;
  const stave = 'Plasmic lance', fixed = [stave + ' – Ranged', stave + ' – Melee'];
  const alias = (name: string) => key(name.replace(/'/g, '’').replace(/\s*[‐‑–—-]\s*/g, ' – '));
  const canonical = (name: string) => fixed.find(entry => alias(entry) === alias(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Plasmancer · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'plasmancer')
    error('допустима ровно одна модель Plasmancer');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const isBase = alias(item.name) === alias(stave), name = canonical(item.name);
    if (!isBase && !name) return error('недопустимое оружие: ' + item.name);
    const labels = isBase ? fixed : [name!];
    if (item.count !== 1 || labels.some(entry => slots.has(entry))) error('только один экземпляр копья и каждого его профиля');
    labels.forEach(entry => slots.add(entry));
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredChronomancerLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'chronomancer' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'CHRONOMANCER'))) return unit;
  const card = catalogue.get('chronomancer')?.find(candidate => candidate.id === 'faa0ece4-e8aa-531f-a556-193d430a23de');
  if (!card) return unit;
  const stave = 'Chronomancer’s stave', fixed = [stave + ' – Ranged', stave + ' – Melee'];
  const alias = (name: string) => key(name.replace(/'/g, '’').replace(/\s*[‐‑–—-]\s*/g, ' – '));
  const canonical = (name: string) => fixed.find(entry => alias(entry) === alias(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Chronomancer · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'chronomancer')
    error('допустима ровно одна модель Chronomancer');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const isBase = alias(item.name) === alias(stave), name = canonical(item.name);
    if (!isBase && !name) return error('недопустимое оружие: ' + item.name);
    const labels = isBase ? fixed : [name!];
    if (item.count !== 1 || labels.some(entry => slots.has(entry))) error('только один экземпляр посоха и каждого его профиля');
    labels.forEach(entry => slots.add(entry));
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredRoyalWardenLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'royal warden' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'ROYAL WARDEN'))) return unit;
  const card = catalogue.get('royal warden')?.find(candidate => candidate.id === '57ac88bc-bc0f-5865-8bcb-663f9c6126e1');
  if (!card) return unit;
  const fixed = ['Relic gauss blaster', 'Close combat weapon'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Royal Warden · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'royal warden')
    error('допустима ровно одна модель Royal Warden');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredSanctusLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'sanctus' || !unit.models.length || !unit.models.every(model =>
      !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') && hasKeyword(model.keywords, 'SANCTUS'))) return unit;
  const card = catalogue.get('sanctus')?.find(candidate => candidate.id === '68761649-a23b-59dd-94a5-0ccaa4d13d85');
  if (!card) return unit;
  const dagger = 'Sanctus bio-dagger', rifle = 'Cult sniper rifle', melee = 'Close combat weapon', fixed = [dagger, rifle, melee];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Sanctus · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'sanctus')
    error('допустима ровно одна модель Sanctus');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого оружия');
    slots.add(name);
  }
  const replacement = slots.has(rifle) || slots.has(melee);
  if (replacement && slots.has(dagger)) error('bio-dagger заменяется на Cult sniper rifle и Close combat weapon вместе');
  return { ...unit, models: [{ ...model, weapons: (replacement ? [rifle, melee] : [dagger]).map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredKelermorphLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'kelermorph' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'KELERMORPH'))) return unit;
  const card = catalogue.get('kelermorph')?.find(candidate => candidate.id === 'dfedd2b9-1c09-5540-b1eb-4db139e1a860');
  if (!card) return unit;
  const fixed = ['Liberator autostubs', 'Close combat weapon'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Kelermorph · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'kelermorph')
    error('допустима ровно одна модель Kelermorph');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredLocusLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'locus' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'GENESTEALER CULTS') &&
        hasKeyword(model.keywords, 'LOCUS'))) return unit;
  const card = catalogue.get('locus')?.find(candidate => candidate.id === '83a5765a-556e-5072-9035-2f972f434876');
  if (!card) return unit;
  const fixed = ['Locus blades'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Locus · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'locus')
    error('допустима ровно одна модель Locus');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

// Nekrosor has three mandatory weapons and Nullstone Field Generator.
// The published December Blade tail and whip coils uses a shorter catalogue label.
function registeredNekrosorLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'nekrosor ammentar' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'NEKROSOR AMMENTAR'))) return unit;
  const card = catalogue.get('nekrosor ammentar')?.find(candidate => candidate.id === 'd4b9d96f-2553-5e2e-87d0-17f0e524d39b');
  if (!card) return unit;
  const fixed = ['Enmitic disintegrators', 'Blade tail', 'Unmaker Gauntlet'], familiar = 'Nullstone Field Generator (Aura)';
  const canonical = (name: string) => key(name) === 'blade tail and whip coils' ? fixed[1] :
    key(name) === 'nullstone field generator' ? familiar : [...fixed, familiar].find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length || !card.abilities?.wargear?.some(rule => key(rule.name.en) === key(familiar))) return unit;
  const error = (reason: string): never => { throw new MatchError('Nekrosor Ammentar · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'nekrosor ammentar')
    error('допустима ровно одна модель Nekrosor Ammentar');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!),
    rules: [...new Set([...(model.rules ?? []).filter(rule => key(rule) !== key(familiar)), familiar])],
    unresolvedWeapons: undefined, wargear: undefined }] };
}

// The ordinary Reanimator has two identical beam weapons and one claw profile.
function registeredReanimatorLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'canoptek reanimator' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'REANIMATOR'))) return unit;
  const card = catalogue.get('canoptek reanimator')?.find(candidate => candidate.id === '7b8c53c9-c127-5ada-9eab-20ef9850f9f8');
  if (!card) return unit;
  const fixed = new Map([['Atomiser beam', 2], ['Reanimator’s claws', 1]]);
  const canonical = (name: string) => [...fixed.keys()].find(entry => key(name.replace(/'/g, '’')) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, fixed.get(name)!);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.size) return unit;
  const error = (reason: string): never => { throw new MatchError('Canoptek Reanimator · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'canoptek reanimator')
    error('допустима ровно одна модель Canoptek Reanimator');
  const model = unit.models[0], counts = new Map<string, number>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    const count = (counts.get(name) ?? 0) + item.count;
    if (item.count < 1 || count > fixed.get(name)!) error('превышено число штатных экземпляров: ' + name);
    counts.set(name, count);
  }
  return { ...unit, models: [{ ...model, weapons: [...fixed.keys()].map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

// This specific Overlord has no alternative equipment: the blade and Orb are fixed.
function registeredShroudOverlordLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const named = 'overlord with translocation shroud';
  if (key(unit.name) !== named || !unit.models.length || !unit.models.every(model =>
      !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') && hasKeyword(model.keywords, 'OVERLORD WITH TRANSLOCATION SHROUD'))) return unit;
  const card = catalogue.get(named)?.find(candidate => candidate.id === '605f4267-f9af-50b4-bd76-8820bd1315cb');
  if (!card) return unit;
  const blade = 'Overlord’s blade', orb = 'Resurrection Orb';
  const canonical = (name: string) => [blade, orb].find(entry => normalizeKeyword(entry) === normalizeKeyword(name));
  const profile = card.meleeWeapons?.flatMap(group => group.profiles).map(raw => {
    const parsed = weaponStats.safeParse(raw);
    if (!parsed.success || !parsed.data.name || canonical(typeof parsed.data.name === 'string' ? parsed.data.name : parsed.data.name.en) !== blade) return;
    return weaponFromStats(raw, blade, 1);
  }).find(Boolean);
  if (!profile || !card.abilities?.wargear?.some(rule => key(rule.name.en) === key(orb))) return unit;
  const error = (reason: string): never => { throw new MatchError('Overlord with Translocation Shroud · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== named)
    error('допустима ровно одна модель Overlord with Translocation Shroud');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    if (key(item.name) === 'resurrection orb (duplicate)') error('допустим только один Resurrection Orb');
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр штатного снаряжения');
    slots.add(name);
  }
  return { ...unit, models: [{ ...model, weapons: [profile], resurrectionOrb: true,
    unresolvedWeapons: undefined, wargear: undefined }] };
}

// Standard Necron Warriors: each row is a group of models with the same kit.
function registeredMacrocytesLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'canoptek macrocytes' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'MACROCYTES'))) return unit;
  const card = catalogue.get('canoptek macrocytes')?.find(candidate => candidate.id === 'fd485a3b-39ef-5c9d-ac69-740352b9402e');
  if (!card) return unit;
  const gun = 'Gauss scalpel', tesla = 'Tesla caster', atom = 'Atomiser beam', claw = 'Claws';
  const mandible = 'Accelerator Mandible', projector = 'Nanoscarab Projector';
  const fixed = [gun, tesla, atom, claw], supported = [...fixed, mandible, projector];
  const canonical = (name: string) => supported.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Canoptek Macrocytes · ' + reason); };
  if (unit.models.reduce((sum, model) => sum + model.count, 0) !== 5 ||
      unit.models.some(model => compositionModelKey(model.name) !== 'canoptek macrocyte'))
    error('допустимы ровно пять моделей Canoptek Macrocytes');
  let atomisers = 0, mandibles = 0;
  const models = unit.models.map(model => {
    const slots = new Set<string>();
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
      const name = canonical(item.name);
      if (!name) return error('недопустимое оружие или снаряжение: ' + item.name);
      if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия и снаряжения');
      slots.add(name);
    }
    if (model.rules?.some(rule => key(rule) === key(mandible))) slots.add(mandible);
    if (slots.has(projector)) slots.add(atom);
    const ranged = [gun, tesla, atom, mandible].filter(slot => slots.has(slot));
    if (ranged.length > 1) error('одна модель может иметь только одно заменяемое штатное оружие');
    const chosen = ranged[0] ?? gun;
    if (chosen === atom) atomisers += model.count;
    if (chosen === mandible) mandibles += model.count;
    const rules = [...new Set([...(model.rules ?? []).filter(rule => key(rule) !== key(mandible) && key(rule) !== key(projector)),
      ...(chosen === mandible ? [mandible] : [])])];
    return { ...model, rules, weapons: [...(chosen === mandible ? [] : [profiles.get(chosen)!]), profiles.get(claw)!],
      unresolvedWeapons: undefined, wargear: undefined };
  });
  if (atomisers > 1 || mandibles > 1) error('не более одного Atomiser beam с Nanoscarab Projector и одного Accelerator Mandible на отряд');
  return { ...unit, models };
}

// Canoptek Wraiths: every model has exactly one melee kit and at most one gun.
function registeredWraithsLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'canoptek wraiths' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'WRAITHS'))) return unit;
  const card = catalogue.get('canoptek wraiths')?.find(candidate => candidate.id === '4793e7d8-15bd-5e65-81a8-9ab86598479f');
  if (!card) return unit;
  const claw = 'Vicious claws', whip = 'Whip coils', caster = 'Particle caster', beamer = 'Transdimensional beamer';
  const fixed = [claw, whip, caster, beamer];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Canoptek Wraiths · ' + reason); };
  const count = unit.models.reduce((sum, model) => sum + model.count, 0);
  if (count < 3 || count > 6 || unit.models.some(model => compositionModelKey(model.name) !== 'canoptek wraith'))
    error('допустимы от трёх до шести моделей Canoptek Wraiths');
  return { ...unit, models: unit.models.map(model => {
    const slots = new Set<string>();
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
        ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
      const name = canonical(item.name);
      if (!name) return error('недопустимое оружие: ' + item.name);
      if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия на модель');
      slots.add(name);
    }
    if (slots.has(claw) && slots.has(whip)) error('модель может иметь только один из двух профилей ближнего боя');
    if (slots.has(caster) && slots.has(beamer)) error('модель может иметь не более одного стрелкового оружия');
    const melee = slots.has(whip) ? whip : claw;
    const ranged = slots.has(caster) ? caster : slots.has(beamer) ? beamer : undefined;
    return { ...model, weapons: [...(ranged ? [profiles.get(ranged)!] : []), profiles.get(melee)!],
      unresolvedWeapons: undefined, wargear: undefined };
  }) };
}

// The normal Annihilation Barge carries its fixed main gun and melee profile,
// plus exactly one of the two legal secondary guns.
function registeredAnnihilationBargeLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'annihilation barge' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'ANNIHILATION BARGE'))) return unit;
  const card = catalogue.get('annihilation barge')?.find(candidate => candidate.id === 'a80a9cb1-793f-59b4-b0e6-ec18824c6acc');
  if (!card) return unit;
  const twin = 'Twin tesla destructor', gauss = 'Gauss cannon', tesla = 'Tesla cannon', melee = 'Armoured bulk';
  const fixed = [twin, gauss, tesla, melee];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Annihilation Barge · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'annihilation barge')
    error('допустима ровно одна модель Annihilation Barge');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  if (slots.has(gauss) && slots.has(tesla)) error('выберите Gauss cannon или Tesla cannon');
  const secondary = slots.has(tesla) ? tesla : gauss;
  return { ...unit, models: [{ ...model, weapons: [profiles.get(twin)!, profiles.get(secondary)!, profiles.get(melee)!],
    unresolvedWeapons: undefined, wargear: undefined }] };
}

// The exact Void Dragon card has one compulsory physical spear with
// one ranged and two alternate melee profiles, plus two fixed weapons.
function registeredVoidDragonLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const named = "c'tan shard of the void dragon";
  const alias = (name: string) => key(name.replace(/[‘’]/g, "'").replace(/\s*[‐‑–—-]\s*/g, ' – '));
  if (alias(unit.name) !== named || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS'))) return unit;
  const card = catalogue.get(key(unit.name))?.find(candidate => candidate.id === '02c9bae8-99ee-5435-bf83-438502bf958b') ??
    catalogue.get("c’tan shard of the void dragon")?.find(candidate => candidate.id === '02c9bae8-99ee-5435-bf83-438502bf958b');
  if (!card) return unit;
  const spear = 'Spear of the Void Dragon', ranged = spear + ' – Ranged', sweep = spear + ' – Sweep', strike = spear + ' – Strike';
  const fixed = ['Canoptek tail blades', ranged, sweep, strike, 'Voltaic storm'];
  const canonical = (name: string) => [...fixed, spear].find(entry => alias(entry) === alias(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw), label = parsed.success && parsed.data.name;
      const name = label && canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, { ...profile, ...(name === sweep || name === strike ?
        { modeGroup: [sweep, strike].map(key).sort().join(' | ') } : {}) }] as const] : [];
    })));
  if (!fixed.every(name => profiles.has(name))) return unit;
  const fail = (reason: string): never => { throw new MatchError('C’tan Shard of the Void Dragon · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || alias(unit.models[0].name) !== named) return fail('допустима ровно одна модель Void Dragon');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return fail('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) return fail('только один экземпляр каждого штатного профиля');
    slots.add(name);
  }
  if (slots.has(spear) && [ranged, sweep, strike].some(name => slots.has(name))) return fail('Spear of the Void Dragon и его профили обозначают одно оружие');
  return { ...unit, models: [{ ...model, weapons: fixed.map(name => profiles.get(name)!), unresolvedWeapons: undefined, wargear: undefined }] };
}

// One normal Canoptek Doomstalker, three compulsory physical profiles.
function registeredDoomstalkerLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const named='canoptek doomstalker';
  if(key(unit.name)!==named || !unit.models.length || !unit.models.every(model=>!model.sourceUnit &&
      hasKeyword(model.keywords,'NECRONS') && hasKeyword(model.keywords,'DOOMSTALKER'))) return unit;
  const card=catalogue.get(named)?.find(c=>c.id==='7dfc54da-b57e-55f9-a991-8de1ccf802a0');
  if(!card)return unit;
  const allowed=['Doomsday blaster','Twin gauss flayer','Doomstalker limbs'];
  const canonical=(n:string)=>allowed.find(a=>key(a)===key(n));
  const profiles=new Map([...card.rangedWeapons??[],...card.meleeWeapons??[]].flatMap(group=>group.profiles.flatMap(raw=>{
    const parsed=weaponStats.safeParse(raw),label=parsed.success&&parsed.data.name;
    if(!label)return [];
    const name=canonical(typeof label==='string'?label:label.en),profile=name&&weaponFromStats(raw,name,1);
    return name&&profile?[[name,profile] as const]:[];
  })));
  if(profiles.size!==allowed.length)return unit;
  const error=(reason:string):never=>{throw new MatchError('Canoptek Doomstalker · '+reason);};
  if(unit.models.length!==1||unit.models[0].count!==1||key(unit.models[0].name)!==named)
    error('допустима ровно одна модель Canoptek Doomstalker');
  const model=unit.models[0],slots=new Set<string>();
  for(const item of [...model.weapons??[],...(model.unresolvedWeapons??[]).map(name=>({name,count:1})),
      ...(model.wargear??[]).map(name=>({name,count:1}))]){
    const name=canonical(item.name);
    if(!name)return error('недопустимое оружие: '+item.name);
    if(item.count!==1||slots.has(name))error('только один экземпляр каждого штатного профиля');
    slots.add(name);
  }
  return {...unit,models:[{...model,weapons:allowed.map(n=>profiles.get(n)!),unresolvedWeapons:undefined,wargear:undefined}]};
}

// Both normal Arks have two physical flayer arrays and one melee profile;
// only the Doomsday Ark also has its mandatory Doomsday cannon.
function registeredArkLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const named = key(unit.name);
  const doom = named === 'doomsday ark', ghost = named === 'ghost ark';
  const title = doom ? 'Doomsday Ark' : 'Ghost Ark';
  if ((!doom && !ghost) || !unit.models.length || !unit.models.every(model => !model.sourceUnit &&
      hasKeyword(model.keywords, 'NECRONS') && hasKeyword(model.keywords, title))) return unit;
  const card = catalogue.get(named)?.find(c => c.id === (doom ? 'ef8f605c-4b7d-575e-a1e6-c70fe7f573f7' : 'a8d89da6-daf1-5add-9281-46d513b11f4f'));
  if (!card) return unit;
  const allowed = doom ? ['Doomsday cannon', 'Gauss flayer array', 'Armoured bulk'] : ['Gauss flayer array', 'Armoured bulk'];
  const required = doom ? [1, 2, 1] : [2, 1];
  const canonical = (n: string) => allowed.find(a => key(a) === key(n));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group => group.profiles.flatMap(raw => {
    const parsed = weaponStats.safeParse(raw), label = parsed.success && parsed.data.name;
    if (!label) return [];
    const name = canonical(typeof label === 'string' ? label : label.en);
    const profile = name && weaponFromStats(raw, name, required[allowed.indexOf(name)]);
    return name && profile ? [[name, profile] as const] : [];
  })));
  if (profiles.size !== allowed.length) return unit;
  const error = (reason: string): never => { throw new MatchError(title + ' · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== named)
    error('допустима ровно одна модель ' + title);
  const model = unit.models[0];
  const slots = new Map<string, number>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    const total = (slots.get(name) ?? 0) + item.count;
    if (total > required[allowed.indexOf(name)]) error('слишком много экземпляров ' + name);
    slots.set(name, total);
  }
  if (model.footprint?.shape !== 'hull') error('FRAME: укажите измеренные ширину и длину корпуса, не диаметр подставки');
  return { ...unit, models: [{ ...model, weapons: allowed.map(n => profiles.get(n)!),
    unresolvedWeapons: undefined, wargear: undefined, footprintHint: undefined }] };
}

// A Monolith has four matching corner guns (all arcs or all rays), one
// particle whip and one portal. Incomplete roster exports restore the physical
// defaults without silently treating an explicit mixed or foreign kit as legal.
function registeredMonolithLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const named = 'monolith';
  if (key(unit.name) !== named || !unit.models.length || !unit.models.every(model => !model.sourceUnit &&
      hasKeyword(model.keywords, 'NECRONS') && hasKeyword(model.keywords, 'MONOLITH'))) return unit;
  const card = catalogue.get(named)?.find(candidate => candidate.id === '73c29a81-5e70-55e8-b659-e64f8f8d1350');
  if (!card) return unit;
  const arc = 'Gauss flux arc', ray = 'Death ray', whip = 'Particle whip', portal = 'Portal of exile';
  const allowed = [arc, ray, whip, portal];
  const canonical = (name: string) => allowed.find(value => key(value) === key(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group => group.profiles.flatMap(raw => {
    const parsed = weaponStats.safeParse(raw), label = parsed.success && parsed.data.name;
    if (!label) return [];
    const name = canonical(typeof label === 'string' ? label : label.en);
    const profile = name && weaponFromStats(raw, name, name === arc || name === ray ? 4 : 1);
    return name && profile ? [[name, profile] as const] : [];
  })));
  if (profiles.size !== 4) return unit;
  const error = (reason: string): never => { throw new MatchError('Monolith · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== named)
    error('допустима ровно одна модель Monolith');
  const model = unit.models[0], slots = new Map<string, number>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    const count = (slots.get(name) ?? 0) + item.count;
    if (count > (name === arc || name === ray ? 4 : 1)) error('слишком много экземпляров ' + name);
    slots.set(name, count);
  }
  if (slots.has(arc) && slots.has(ray)) error('четыре Gauss flux arcs либо четыре Death rays; смешивать нельзя');
  const guns = slots.has(ray) ? ray : arc;
  return { ...unit, models: [{ ...model, weapons: [guns, whip, portal].map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

// The genuine Tesseract Vault has four identical sphere guns and one bulk.
// C'tan powers are selected per Shooting phase, not permanent weapon slots.
function registeredTesseractVaultLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const named = 'tesseract vault';
  if (key(unit.name) !== named || !unit.models.length || !unit.models.every(model => !model.sourceUnit &&
      hasKeyword(model.keywords, 'NECRONS') && hasKeyword(model.keywords, 'TESSERACT VAULT'))) return unit;
  const card = catalogue.get(named)?.find(candidate => candidate.id === tesseractVaultDatasheet);
  if (!card) return unit;
  const tesla = 'Tesla spheres', melee = 'Armoured bulk';
  const allowed = [tesla, melee];
  const canonical = (name: string) => allowed.find(value => key(value) === key(vaultWeaponName(name)));
  const optionalPowers = ['Antimatter Meteor', 'Cosmic Fire', 'Time’s Arrow'];
  const powersKey = (name: string) => key(name.replace(/[‘’]/g, "'"));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group => group.profiles.flatMap(raw => {
    const parsed = weaponStats.safeParse(raw), label = parsed.success && parsed.data.name;
    if (!label) return [];
    const name = canonical(typeof label === 'string' ? label : label.en);
    const profile = name && weaponFromStats(raw, name, name === tesla ? 4 : 1);
    return name && profile ? [[name, profile] as const] : [];
  })));
  if (profiles.size !== 2) return unit;
  const error = (reason: string): never => { throw new MatchError('Tesseract Vault · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== named)
    error('допустима ровно одна модель Tesseract Vault');
  const model = unit.models[0], slots = new Map<string, number>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    // Imported power references do not pre-select or equip a power; the
    // existing per-phase selection alone appends those profiles.
    if (optionalPowers.some(power => powersKey(power) === powersKey(item.name))) continue;
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    const count = (slots.get(name) ?? 0) + item.count;
    if (count > (name === tesla ? 4 : 1)) error('слишком много экземпляров ' + name);
    slots.set(name, count);
  }
  return { ...unit, models: [{ ...model, weapons: allowed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

// The genuine Obelisk has four identical Tesla spheres and one Armoured bulk.
function registeredObeliskLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const named = 'obelisk';
  if (key(unit.name) !== named || !unit.models.length || !unit.models.every(model => !model.sourceUnit &&
      hasKeyword(model.keywords, 'NECRONS') && hasKeyword(model.keywords, 'OBELISK'))) return unit;
  const card = catalogue.get(named)?.find(candidate => candidate.id === 'e63764d8-2928-51f1-b48b-6399c027c282');
  if (!card) return unit;
  const tesla = 'Tesla sphere', melee = 'Armoured bulk';
  const allowed = [tesla, melee];
  const canonical = (name: string) => allowed.find(value => key(value) === (key(name) === 'tesla spheres' ? 'tesla sphere' : key(name)));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group => group.profiles.flatMap(raw => {
    const parsed = weaponStats.safeParse(raw), label = parsed.success && parsed.data.name;
    if (!label) return [];
    const name = canonical(typeof label === 'string' ? label : label.en);
    const profile = name && weaponFromStats(raw, name, name === tesla ? 4 : 1);
    return name && profile ? [[name, profile] as const] : [];
  })));
  if (profiles.size !== 2) return unit;
  const error = (reason: string): never => { throw new MatchError('Obelisk · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== named)
    error('допустима ровно одна модель Obelisk');
  const model = unit.models[0], slots = new Map<string, number>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    const count = (slots.get(name) ?? 0) + item.count;
    if (count > (name === tesla ? 4 : 1)) error('слишком много экземпляров ' + name);
    slots.set(name, count);
  }
  return { ...unit, models: [{ ...model, weapons: allowed.map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

// One Seraptek has a complete matching ranged package and a single
// physical Titanic forelimbs weapon, represented by its two exclusive modes.
function registeredSeraptekLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const named = 'seraptek heavy construct';
  if (key(unit.name) !== named || !unit.models.length || !unit.models.every(model => !model.sourceUnit &&
      hasKeyword(model.keywords, 'NECRONS') && hasKeyword(model.keywords, 'SERAPTEK HEAVY CONSTRUCT'))) return unit;
  const card = catalogue.get(named)?.find(candidate => candidate.id === '9e73708e-63b1-5a21-8c87-734ae7a9c16d');
  if (!card) return unit;
  const generator = 'Singularity generator', synaptic = 'Synaptic obliterator', trans = 'Transdimensional projector';
  const limb = 'Titanic forelimbs', sweep = limb + ' – Sweep', strike = limb + ' – Strike';
  const guns = [generator, synaptic, trans], modes = [sweep, strike], allowed = [...guns, ...modes];
  const canonical = (name: string) => {
    const n = key(name).replace(/\s*[-–—]\s*/g, ' – ');
    return allowed.find(value => key(value) === n || guns.includes(value) && key(value) + 's' === n);
  };
  const modeGroup = catalogueWeaponModes(card, limb)?.modeGroup;
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group => group.profiles.flatMap(raw => {
    const parsed = weaponStats.safeParse(raw), label = parsed.success && parsed.data.name;
    if (!label) return [];
    const name = canonical(typeof label === 'string' ? label : label.en);
    const profile = name && weaponFromStats(raw, name, guns.includes(name) ? 2 : 1);
    return name && profile ? [[name, guns.includes(name) ? profile : { ...profile, modeGroup }] as const] : [];
  })));
  if (profiles.size !== 5 || !modeGroup) return unit;
  const error = (reason: string): never => { throw new MatchError('Seraptek · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== named)
    error('допустима ровно одна модель Seraptek Heavy Construct');
  const model = unit.models[0], slots = new Map<string, number>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = canonical(item.name);
    const names = key(item.name) === key(limb) ? modes : name ? [name] : [];
    if (!names.length) return error('недопустимое оружие: ' + item.name);
    for (const n of names) {
      const count = (slots.get(n) ?? 0) + item.count;
      if (count > (guns.includes(n) ? 2 : 1)) error('слишком много экземпляров ' + n);
      slots.set(n, count);
    }
  }
  if (slots.has(generator) && (slots.has(synaptic) || slots.has(trans)))
    error('два Singularity generators либо два Synaptic obliterators и два Transdimensional projectors; смешивать нельзя');
  const ranged = slots.has(synaptic) || slots.has(trans) ? [synaptic, trans] : [generator];
  return { ...unit, models: [{ ...model, weapons: [...ranged, ...modes].map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined }] };
}

// Convergence is one to three identical Starsteles, each with one compulsory abductor.
function registeredConvergenceLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const named = 'convergence of dominion';
  if (key(unit.name) !== named || !unit.models.length || !unit.models.every(model =>
      !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') && hasKeyword(model.keywords, 'CONVERGENCE OF DOMINION'))) return unit;
  const card = catalogue.get(named)?.find(candidate => candidate.id === 'dca6f6bb-b1c6-53fb-8cb2-e75d238522f6');
  const gun = 'Transdimensional abductor';
  const raw = card?.rangedWeapons?.flatMap(group => group.profiles).find((profile): profile is object => {
    const parsed = weaponStats.safeParse(profile);
    const label = parsed.success && parsed.data.name;
    return !!label && key(typeof label === 'string' ? label : label.en) === key(gun);
  });
  const profile = raw && weaponFromStats(raw, gun, 1);
  if (!profile) return unit;
  const error = (reason: string): never => { throw new MatchError('Convergence of Dominion · ' + reason); };
  const count = unit.models.reduce((total, model) => total + model.count, 0);
  if (count < 1 || count > 3) error('допустимо от одной до трёх стел');
  const models = unit.models.map(model => {
    if (![named, named + ' starstele', 'starstele'].includes(key(model.name))) error('недопустимая модель стелы');
    let equipped = false;
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
        ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
      if (key(item.name) !== key(gun)) error('недопустимое оружие: ' + item.name);
      if (equipped || item.count !== 1) error('один Transdimensional abductor на модель');
      equipped = true;
    }
    return { ...model, weapons: [{ ...profile }], unresolvedWeapons: undefined, wargear: undefined };
  });
  return { ...unit, models };
}

// Catacomb Command Barge has two independent kit choices and one optional Orb.
// Staff of light is a physical kit with a ranged and a melee profile, not two copies.
function registeredCommandBargeLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const named = 'catacomb command barge';
  if (key(unit.name) !== named || !unit.models.length || !unit.models.every(model =>
      !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') && hasKeyword(model.keywords, 'CATACOMB COMMAND BARGE'))) return unit;
  const card = catalogue.get(named)?.find(candidate => candidate.id === '8cbe6f65-d230-53c3-b557-1515956cdf40');
  if (!card) return unit;
  const gauss = 'Gauss cannon', tesla = 'Tesla cannon', staff = 'Staff of light', ranged = 'Staff of light – Ranged',
    melee = 'Staff of light – Melee', blade = 'Overlord’s blade', orb = 'Resurrection Orb';
  const profileNames = [gauss, tesla, ranged, melee, blade];
  const alias = (name: string) => key(name.replace(/[‘’]/g, "'").replace(/\s*[‐‑–—-]\s*/g, ' – '));
  const canonical = (name: string) => [...profileNames, staff, orb].find(entry => alias(entry) === alias(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw), label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== profileNames.length || !card.abilities?.wargear?.some(rule => key(rule.name.en) === key(orb))) return unit;
  const error = (reason: string): never => { throw new MatchError('Catacomb Command Barge · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== named)
    error('допустима ровно одна модель Catacomb Command Barge');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    if (key(item.name) === 'resurrection orb (duplicate)') error('допустим только один Resurrection Orb');
    if (key(item.name) === 'staff of light (duplicate)') error('допустим только один Staff of light');
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного профиля');
    slots.add(name);
  }
  if (slots.has(gauss) && slots.has(tesla)) error('выберите Gauss cannon или Tesla cannon');
  const staffProfiles = slots.has(ranged) || slots.has(melee);
  if (slots.has(staff) && staffProfiles) error('Staff of light и его профили обозначают один комплект');
  if ((slots.has(staff) || staffProfiles) && slots.has(blade)) error('выберите Staff of light или Overlord’s blade');
  return { ...unit, models: [{ ...model,
    weapons: [profiles.get(slots.has(tesla) ? tesla : gauss)!,
      ...(slots.has(blade) ? [profiles.get(blade)!] : [profiles.get(ranged)!, profiles.get(melee)!])],
    resurrectionOrb: model.resurrectionOrb || slots.has(orb) || undefined,
    unresolvedWeapons: undefined, wargear: undefined }] };
}

// One normal Triarch Stalker has a compulsory melee profile and exactly one
// physical ranged kit. Heat ray modes are alternative profiles of that kit.
function registeredTriarchStalkerLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'triarch stalker' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'TRIARCH') && hasKeyword(model.keywords, 'STALKER'))) return unit;
  const card = catalogue.get('triarch stalker')?.find(candidate => candidate.id === '83a47f9c-54be-527b-a12a-1d057ce9b871');
  if (!card) return unit;
  const melee = 'Stalker’s forelimbs', heat = 'Heat ray', dispersed = 'Heat ray – Dispersed', focused = 'Heat ray – Focused',
    particle = 'Particle shredder', gauss = 'Heavy gauss cannon array';
  const fixed = [dispersed, focused, particle, gauss, melee];
  const alias = (name: string) => key(name.replace(/[‘’]/g, "'").replace(/\s*[‐‑–—-]\s*/g, ' – '));
  const canonical = (name: string) => fixed.find(entry => alias(entry) === alias(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  const modes = catalogueWeaponModes(card, dispersed);
  if (profiles.size !== fixed.length || !modes?.modeGroup) return unit;
  const error = (reason: string): never => { throw new MatchError('Triarch Stalker · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'triarch stalker')
    error('допустима ровно одна модель Triarch Stalker');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
      ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
    const name = alias(item.name) === alias(heat) ? heat : canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого выбранного профиля');
    slots.add(name);
  }
  const hasModes = slots.has(dispersed) || slots.has(focused);
  if (slots.has(heat) && hasModes) error('Heat ray и его режимы обозначают один и тот же комплект');
  const kits = [slots.has(heat) || hasModes, slots.has(particle), slots.has(gauss)].filter(Boolean).length;
  if (kits > 1) error('допустим только один вариант основного стрелкового оружия');
  const ranged = slots.has(particle) ? [profiles.get(particle)!] : slots.has(gauss) ? [profiles.get(gauss)!] :
    [dispersed, focused].map(name => ({ ...profiles.get(name)!, modeGroup: modes.modeGroup }));
  return { ...unit, models: [{ ...model, weapons: [...ranged, profiles.get(melee)!],
    unresolvedWeapons: undefined, wargear: undefined }] };
}

function registeredWarriorLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'necron warriors' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'NECRONS') &&
        hasKeyword(model.keywords, 'NECRON WARRIORS'))) return unit;
  const card = catalogue.get('necron warriors')?.find(candidate => candidate.id === '82668436-e355-57ef-9312-3c5cafe0cff4');
  if (!card) return unit;
  const fixed = ['Gauss flayer', 'Gauss reaper', 'Close combat weapon'];
  const canonical = (name: string) => fixed.find(entry => key(name) === key(entry));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      if (!label) return [];
      const name = canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason: string): never => { throw new MatchError('Necron Warriors · ' + reason); };
  const count = unit.models.reduce((total, model) => total + model.count, 0);
  if (count < 10 || count > 20 || unit.models.some(model => compositionModelKey(model.name) !== 'necron warrior'))
    error('допустимы от 10 до 20 моделей Necron Warrior');
  return { ...unit, models: unit.models.map(model => {
    const slots = new Set<string>();
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({ name, count: 1 })),
        ...(model.wargear ?? []).map(name => ({ name, count: 1 }))]) {
      const name = canonical(item.name);
      if (!name) return error('недопустимое оружие: ' + item.name);
      if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого штатного оружия на модель');
      slots.add(name);
    }
    if (slots.has(fixed[0]) && slots.has(fixed[1])) error('модель может иметь только одну из двух винтовок');
    const ranged = slots.has(fixed[1]) ? fixed[1] : fixed[0];
    return { ...model, weapons: [profiles.get(ranged)!, profiles.get(fixed[2])!],
      unresolvedWeapons: undefined, wargear: undefined };
  }) };
}

// The two Vindictor profiles are attached to the same physical weapon. Use the
// model's own datasheet, not the ambiguous army-wide Power weapon name.
function registeredPriestLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'ministorum priest' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'MINISTORUM PRIEST'))) return unit;
  const cards = catalogue.get(key(unit.name))?.filter(card => card.id === '94fc8f61-aafe-53c9-9cad-e37a8a6dd614') ?? [];
  if (!cards.length) return unit;
  const model = unit.models[0];
  const selected = explicitFactionCards(cards, model.keywords);
  const card = selected[0] ?? cards[0];
  const vind = 'Zealot’s vindictor', ranged = vind + ' – Ranged', melee = vind + ' – Melee';
  const pistol = 'Holy pistol', power = 'Power weapon';
  const canon = (name: string) => [vind, ranged, melee, pistol, power].find(entry =>
    key(entry).replace(/’/g, "'").replace(/\s*[–—-]\s*/g, ' - ') === key(name).replace(/’/g, "'").replace(/\s*[–—-]\s*/g, ' - '));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      const name = label && canon(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  if (![ranged, melee, pistol, power].every(name => profiles.has(name))) return unit;
  const fail = (reason: string): never => { throw new MatchError('Ministorum Priest · ' + reason); };
  if (unit.models.length !== 1 || model.count !== 1 || key(model.name) !== 'ministorum priest') fail('допустима одна модель');
  const gear = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({name, count: 1})),
      ...(model.wargear ?? []).map(name => ({name, count: 1}))]) {
    const name = canon(item.name);
    if (!name) return fail('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || gear.has(name)) fail('допустим один экземпляр каждого оружия');
    gear.add(name);
  }
  const alternative = gear.has(pistol) || gear.has(power);
  if (alternative && (gear.size !== 2 || !gear.has(pistol) || !gear.has(power))) fail('Holy pistol и Power weapon только в одном полном комплекте взамен Vindictor');
  if (gear.has(vind) && gear.size > 1) fail('Vindictor и его профили обозначают один комплект');
  return {...unit, models: [{...model, weapons: (alternative ? [pistol, power] : [ranged, melee]).map(name => profiles.get(name)!),
    unresolvedWeapons: undefined, wargear: undefined}]};
}

// December 2026 Sisters p.10 and Agents p.7: Sanctifiers have an exact
// nine-model composition and two mutually exclusive replacements of the
// same melee slot (on different Sanctifier models if both are selected).
function registeredSanctifiersLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'sanctifiers' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'SANCTIFIERS'))) return unit;
  const cards = catalogue.get(key(unit.name))?.filter(card => card.id === 'fb25fb97-0644-5c52-ac27-40ba1170b23e') ?? [];
  const card = explicitFactionCards(cards, unit.models.flatMap(m => m.keywords))[0] ?? cards[0];
  if (!card) return unit;
  const hand = 'Ministorum hand flamer', melee = 'Sanctifier melee weapon', cc = 'Close combat weapon',
    holy = 'Holy fire', burn = 'Burning hands', blades = 'Death Cult blades', flamer = 'Ministorum flamer',
    melta = 'Meltagun', plasma = 'Plasma gun', standard = 'Plasma gun – standard', supercharge = 'Plasma gun – supercharge';
  const names = [hand, melee, cc, holy, burn, blades, flamer, melta, standard, supercharge];
  const label = (name: string) => key(name).replace(/\s*[–—-]\s*/g, ' – ');
  const canon = (name: string) => [...names, plasma].find(n => label(n) === label(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const title = parsed.success && parsed.data.name;
      const name = title && canon(typeof title === 'string' ? title : title.en);
      const weapon = name && weaponFromStats(raw, name, 1);
      const modeGroup = name && catalogueWeaponModes(card, name)?.modeGroup;
      return name && weapon ? [[name, modeGroup ? {...weapon, modeGroup} : weapon] as const] : [];
    })));
  if (!names.every(name => profiles.has(name))) return unit;
  const fail = (reason: string): never => { throw new MatchError('Sanctifiers · ' + reason); };
  const roles = new Map([['miraculist',1],['salvationist',1],['death cult assassin',1],['missionary',2],['sanctifier',4]]);
  for (const [role,count] of roles) if (unit.models.filter(m => compositionModelKey(m.name) === role).reduce((n,m)=>n+m.count,0) !== count)
    fail('требуемое число моделей ' + role + ': ' + count);
  if (unit.models.some(m => !roles.has(compositionModelKey(m.name)))) fail('недопустимая модель');
  let doubleFlamers = 0, plasmaOrMelta = 0, ordinaryFlamers = 0;
  // Sparse default-only exports may group two otherwise identical Missionaries.
  // Complete the printed default kit, never silently change an explicit choice.
  const missionaries = unit.models.filter(model => compositionModelKey(model.name) === 'missionary');
  const missionaryGun = (model: typeof unit.models[number]) => {
    const labels = [...(model.weapons ?? []).map(w=>w.name), ...model.unresolvedWeapons ?? [], ...model.wargear ?? []].map(canon);
    return { other: labels.some(name=>name===plasma || name===standard || name===supercharge || name===melta),
      flamer: labels.includes(flamer) };
  };
  let assignedOther = missionaries.some(model=>missionaryGun(model).other);
  let assignedFlamer = missionaries.some(model=>missionaryGun(model).flamer);
  const entries = unit.models.flatMap<{model: Roster[number]["models"][number]; defaultGun?: string}>(model => {
    if (compositionModelKey(model.name)!=='missionary') return [{model,defaultGun:undefined}];
    const gun = missionaryGun(model);
    if (gun.other || gun.flamer) return [{model,defaultGun:undefined}];
    return Array.from({length:model.count},()=>{
      const defaultGun = !assignedOther ? standard : !assignedFlamer ? flamer : undefined;
      if(defaultGun===standard) assignedOther=true; if(defaultGun===flamer) assignedFlamer=true;
      return {model:{...model,count:1},defaultGun};
    });
  });
  const models = entries.map(({model,defaultGun}) => {
    const role = compositionModelKey(model.name);
    const selected = new Map<string,number>();
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name=>({name,count:1})),
        ...(model.wargear ?? []).filter(name => !['salvationist medikit','simulacrum imperialis'].includes(key(name))).map(name=>({name,count:1}))]) {
      const name = canon(item.name);
      if (!name) return fail('недопустимое оружие ' + item.name);
      selected.set(name,(selected.get(name)??0)+item.count);
    }
    if (defaultGun) selected.set(defaultGun,1);
    const qty = (name: string) => selected.get(name) ?? 0;
    for (const [name,count] of selected) if (name !== hand && count !== 1) fail('один экземпляр ' + name);
    const allowed = (valid:string[]) => {
      if ([...selected.keys()].some(name=>!valid.includes(name))) fail('недопустимое оружие у ' + model.name);
    };
    const equipped = (name: string,count=1) => ({...profiles.get(name)!,count});
    let loadout: NonNullable<typeof model.weapons>;
    if (role === 'miraculist') {
      allowed([holy,burn]); loadout=[equipped(burn),equipped(holy)];
    } else if (role === 'salvationist') {
      allowed([cc]); loadout=[equipped(cc)];
    } else if (role === 'death cult assassin') {
      allowed([blades]); loadout=[equipped(blades)];
    } else if (role === 'missionary') {
      allowed([plasma,standard,supercharge,holy,melta,flamer,melee]);
      const hasPlasma = qty(plasma) || qty(standard) || qty(supercharge);
      if (qty(plasma) && (qty(standard) || qty(supercharge))) fail('Plasma gun и его режимы обозначают одно оружие');
      if (Number(!!hasPlasma)+Number(!!qty(melta))+Number(!!qty(flamer)) !== 1)
        fail('Missionary: один Plasma gun, Meltagun или Ministorum flamer');
      if (qty(holy) && !hasPlasma) fail('Holy fire требует Plasma gun');
      if (qty(flamer)) ordinaryFlamers+=model.count; else plasmaOrMelta+=model.count;
      loadout=[...(hasPlasma?[equipped(standard),equipped(supercharge)]:[equipped(qty(melta)?melta:flamer)]),
        equipped(melee),...(qty(holy)?[equipped(holy)]:[])];
    } else {
      allowed([hand,melee,cc]);
      const n = qty(hand);
      if (model.simulacrumImperialis) {
        if (n>1 || qty(melee)) fail('Simulacrum Imperialis и дополнительный Ministorum hand flamer заменяют одно оружие');
        loadout=[equipped(hand),equipped(cc)];
      } else if (n === 2) {
        if (!qty(cc) || qty(melee)) fail('дополнительный Ministorum hand flamer требует Close combat weapon вместо Sanctifier melee weapon');
        doubleFlamers+=model.count;
        loadout=[equipped(hand,2),equipped(cc)];
      } else {
        if (n>1 || qty(cc)) fail('Sanctifier: штатный комплект либо допустимая замена');
        loadout=[equipped(hand),equipped(melee)];
      }
    }
    return {...model, weapons:loadout, unresolvedWeapons:undefined, wargear:undefined};
  });
  if (doubleFlamers>1) fail('дополнительный Ministorum hand flamer только у одной модели');
  if (ordinaryFlamers!==1 || plasmaOrMelta!==1) fail('нужны один Missionary с Ministorum flamer и один с Plasma gun или Meltagun');
  return {...unit,models};
}

// Repair only the known spelling variant on previously registered Azrael
// rows as well. Never infer a weapon for any other datasheet or unknown name.
// Celestian Sacresants have one Superior and 4–9 bodyguards. Their
// two plasma profiles are alternatives of a single physical pistol.
function registeredSacresantsLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'celestian sacresants' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'ADEPTA SORORITAS') &&
        hasKeyword(model.keywords, 'CELESTIAN SACRESANTS'))) return unit;
  const card = catalogue.get('celestian sacresants')?.find(candidate => candidate.id === '520d767b-3df5-5b7b-b156-0d98246c4472');
  if (!card) return unit;
  const bolt = 'Bolt pistol', plasma = 'Plasma pistol', standard = 'Plasma pistol – Standard', hot = 'Plasma pistol – Supercharge',
    inferno = 'Inferno pistol', flamer = 'Ministorum hand flamer', mace = 'Hallowed mace',
    halberd = 'Anointed halberd', spear = 'Spear of the faithful';
  const weapons = [bolt,standard,hot,inferno,flamer,mace,halberd,spear];
  const alias = (name:string) => key(name.replace(/\s*[‐‑–—-]\s*/g, ' – '));
  const canonical = (name:string) => weapons.find(entry => alias(entry) === alias(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      const name = label && canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw,name,1);
      return name && profile ? [[name, profile] as const] : [];
    })));
  const modes = catalogueWeaponModes(card, standard);
  if (profiles.size !== weapons.length || !modes?.modeGroup) return unit;
  const error = (reason:string):never => { throw new MatchError('Celestian Sacresants · ' + reason); };
  const superior = (model: Roster[number]['models'][number]) =>
    ['celestian sacresant superior','sacresant superior'].includes(compositionModelKey(model.name));
  const body = (model: Roster[number]['models'][number]) =>
    compositionModelKey(model.name) === 'celestian sacresant';
  const superiors = unit.models.filter(superior).reduce((n,m)=>n+m.count,0);
  const bodies = unit.models.filter(body).reduce((n,m)=>n+m.count,0);
  if (superiors !== 1 || bodies < 4 || bodies > 9 || unit.models.some(model => !superior(model) && !body(model)))
    error('нужна одна Sacresant Superior и от четырёх до девяти Celestian Sacresants');
  const models = unit.models.map(model => {
    const slots = new Set<string>();
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name=>({name,count:1})),
      ...(model.wargear ?? []).map(name=>({name,count:1}))]) {
      const name = alias(item.name) === alias(plasma) ? plasma : canonical(item.name);
      if (!name) return error('недопустимое оружие: ' + item.name);
      if (item.count !== 1 || slots.has(name)) error('только один экземпляр каждого выбранного профиля на модель');
      slots.add(name);
    }
    const plasmaModes = slots.has(standard) || slots.has(hot);
    if (slots.has(plasma) && plasmaModes) error('Plasma pistol и его два режима обозначают одну физическую модель оружия');
    const gunChoices = [slots.has(bolt), slots.has(plasma) || plasmaModes, slots.has(inferno), slots.has(flamer)].filter(Boolean).length;
    const meleeChoices = [mace,halberd,spear].filter(name=>slots.has(name));
    if (gunChoices > 1 || meleeChoices.length > 1) error('допустим один пистолет и одно оружие ближнего боя на модель');
    if (!superior(model) && (slots.has(plasma) || plasmaModes || slots.has(inferno) || slots.has(flamer) || slots.has(spear)))
      error('замена пистолета и Spear of the faithful допустимы только у Sacresant Superior');
    const ranged = slots.has(plasma) || plasmaModes
      ? [standard,hot].map(name=>({...profiles.get(name)!,modeGroup:modes.modeGroup}))
      : [profiles.get(slots.has(inferno)?inferno:slots.has(flamer)?flamer:bolt)!];
    return {...model,weapons:[...ranged,profiles.get(meleeChoices[0] ?? mace)!],
      unresolvedWeapons:undefined,wargear:undefined};
  });
  return {...unit,models};
}

// The Arco-flagellants datasheet has 3–10 identical models and no wargear
// alternatives. Recover the mandatory melee profile when import omits it.
function registeredArcoFlagellantsLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'arco-flagellants' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'ADEPTA SORORITAS') &&
        hasKeyword(model.keywords, 'ARCO-FLAGELLANTS'))) return unit;
  const card = catalogue.get('arco-flagellants')?.find(candidate => candidate.id === '88b82e4e-c012-50aa-976a-9b63482f25b2');
  if (!card) return unit;
  const name = 'Arco-flails';
  const alias = (value: string) => key(value.replace(/\s*[‐‑–—-]\s*/g, '-'));
  const raw = card.meleeWeapons?.flatMap(group => group.profiles).find(raw => {
    const parsed = weaponStats.safeParse(raw);
    const label = parsed.success && parsed.data.name;
    return !!label && alias(typeof label === 'string' ? label : label.en) === alias(name);
  });
  if (!raw) return unit;
  const profile = weaponFromStats(raw, name, 1);
  if (!profile) return unit;
  const error = (reason: string): never => { throw new MatchError('Arco-flagellants · ' + reason); };
  const count = unit.models.reduce((n, model) => n + model.count, 0);
  if (count < 3 || count > 10) error('допустимо от трёх до десяти моделей Arco-flagellants');
  if (unit.models.some(model => !['arco-flagellant','arco-flagellants'].includes(compositionModelKey(model.name))))
    error('допустимы только модели Arco-flagellants');
  return {...unit, models: unit.models.map(model => {
    let equipped = false;
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name => ({name, count: 1})),
        ...(model.wargear ?? []).map(name => ({name, count: 1}))]) {
      if (alias(item.name) !== alias(name)) return error('недопустимое оружие: ' + item.name);
      if (item.count !== 1 || equipped) error('допустим один экземпляр Arco-flails на модель');
      equipped = true;
    }
    return {...model, weapons:[profile], unresolvedWeapons:undefined, wargear:undefined};
  })};
}

// Penitent Engines each carry flamers and exactly one of the three
// physical melee loadouts. The printed replacement uses plural "flails",
// but the actual GDC weapon profile is singular.
function registeredPenitentEnginesLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'penitent engines' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'ADEPTA SORORITAS') &&
        hasKeyword(model.keywords, 'PENITENT ENGINES'))) return unit;
  const card = catalogue.get('penitent engines')?.find(candidate => candidate.id === 'af6e6459-79bd-50a0-8e7d-5bd94c3b9701');
  if (!card) return unit;
  const flamers = 'Penitent flamers', buzz = 'Penitent buzz-blade', flail = 'Penitent Flail',
    twins = 'Twin penitent buzz-blades', twinFlail = 'Twin penitent flail';
  const names = [flamers, buzz, flail, twins, twinFlail];
  const alias = (name:string) => key(name.replace(/\s*[‐‑–—-]\s*/g, '-'));
  const canonical = (name:string) => alias(name) === 'twin penitent flails' ? twinFlail :
    alias(name) === 'twin penitent buzz-blade' ? twins : names.find(entry => alias(entry) === alias(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      const name = label && canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw, name, 1);
      return profile && name ? [[name, profile] as const] : [];
    })));
  if (profiles.size !== names.length) return unit;
  const error = (reason:string):never => { throw new MatchError('Penitent Engines · ' + reason); };
  const count = unit.models.reduce((n, model) => n + model.count, 0);
  if (count < 1 || count > 2 || unit.models.some(model =>
      !['penitent engine', 'penitent engines'].includes(compositionModelKey(model.name))))
    error('допустимо от одной до двух моделей Penitent Engines');
  return {...unit, models:unit.models.map(model => {
    const slots = new Set<string>();
    for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name=>({name,count:1})),
        ...(model.wargear ?? []).map(name=>({name,count:1}))]) {
      const name = canonical(item.name);
      if (!name) return error('недопустимое оружие: ' + item.name);
      if (item.count !== 1 || slots.has(name)) error('допустим один экземпляр каждого профиля на модель');
      slots.add(name);
    }
    const mixed = slots.has(buzz) || slots.has(flail);
    if (Number(mixed) + Number(slots.has(twins)) + Number(slots.has(twinFlail)) > 1)
      error('выберите один комплект: twin buzz-blades, buzz-blade и flail либо twin flail');
    const selected = mixed ? [buzz, flail] : [slots.has(twinFlail) ? twinFlail : twins];
    return {...model, weapons:[flamers, ...selected].map(name=>profiles.get(name)!),
      unresolvedWeapons:undefined,wargear:undefined};
  })};
}

function registeredSammaelLoadout(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  if (key(unit.name) !== 'sammael' || !unit.models.length ||
      !unit.models.every(model => !model.sourceUnit && hasKeyword(model.keywords, 'DARK ANGELS') &&
        hasKeyword(model.keywords, 'ADEPTUS ASTARTES'))) return unit;
  const card = catalogue.get('sammael')?.find(candidate => candidate.id === '171df937-ae5f-5b45-8d8d-2685fe36fcc2');
  if (!card) return unit;
  const fixed = ['Bolt Pistol','Master-crafted Plasma Cannon','Twin Storm Bolter','The Raven Sword'];
  const alias = (name:string) => key(name.replace(/\s*[‐‑–—-]\s*/g,'-'));
  const canonical = (name:string) => fixed.find(entry => alias(entry) === alias(name));
  const profiles = new Map([...card.rangedWeapons ?? [], ...card.meleeWeapons ?? []].flatMap(group =>
    group.profiles.flatMap(raw => {
      const parsed = weaponStats.safeParse(raw);
      const label = parsed.success && parsed.data.name;
      const name = label && canonical(typeof label === 'string' ? label : label.en);
      const profile = name && weaponFromStats(raw,name,1);
      return profile && name ? [[name,profile] as const] : [];
    })));
  if (profiles.size !== fixed.length) return unit;
  const error = (reason:string):never => { throw new MatchError('Sammael · ' + reason); };
  if (unit.models.length !== 1 || unit.models[0].count !== 1 || key(unit.models[0].name) !== 'sammael')
    error('допустима ровно одна модель Sammael');
  const model = unit.models[0], slots = new Set<string>();
  for (const item of [...model.weapons ?? [], ...(model.unresolvedWeapons ?? []).map(name=>({name,count:1})),
      ...(model.wargear ?? []).map(name=>({name,count:1}))]) {
    const name = canonical(item.name);
    if (!name) return error('недопустимое оружие: ' + item.name);
    if (item.count !== 1 || slots.has(name)) error('допустим один экземпляр каждого штатного оружия');
    slots.add(name);
  }
  return {...unit,models:[{...model,weapons:fixed.map(name=>profiles.get(name)!),
    unresolvedWeapons:undefined,wargear:undefined}]};
}

function registeredAzraelWeaponAlias(unit: Roster[number], catalogue: Catalogue): Roster[number] {
  const card = (catalogue.get(key(unit.name)) ?? []).find(entry => entry.id === azraelDatasheet);
  if (!card) return unit;
  const raw = (card.rangedWeapons ?? []).flatMap(group => group.profiles).find(entry => {
    const parsed = weaponStats.safeParse(entry);
    const name = parsed.success ? parsed.data.name : undefined;
    return name && key(typeof name === 'string' ? name : name.en) === "lion's wrath";
  });
  const weapon = raw && weaponFromStats(raw, "Lion's Wrath", 1);
  if (!weapon) return unit;
  const alias = (name: string) => key(azraelWeaponName(name)) === "lion's wrath";
  return { ...unit, models: unit.models.map(model => {
    if (model.sourceUnit || key(model.name) !== 'azrael') return model;
    const old = (model.unresolvedWeapons ?? []).some(alias) ||
      (model.weapons ?? []).some(w => alias(w.name) && key(w.name) !== "lion's wrath");
    if (!old) return model;
    const unresolved = (model.unresolvedWeapons ?? []).filter(name => !alias(name));
    return { ...model, weapons: [...(model.weapons ?? []).filter(w => !alias(w.name)), weapon],
      unresolvedWeapons: unresolved.length ? unresolved : undefined };
  }) };
}

export async function enrichRegisteredRoster(units: Roster): Promise<Roster> {
  const enriched = await enrichGdcRoster(units, true);
  const catalogue = await getCatalogue();
  return enriched.map(original => {
    const normalized = registeredNeophyteLoadout(registeredAlphusLoadout(registeredAtalanLoadout(registeredAcolyteLoadout(registeredAchillesLoadout(registeredSacresantsLoadout(registeredPenitentEnginesLoadout(registeredSammaelLoadout(registeredArcoFlagellantsLoadout(registeredAzraelWeaponAlias(original, catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue);
    const sanctus = registeredSanctusLoadout(registeredShroudOverlordLoadout(registeredKelermorphLoadout(registeredWarriorLoadout(registeredMagusLoadout(registeredNexosLoadout(registeredReanimatorLoadout(registeredLocusLoadout(registeredClamavusLoadout(registeredNekrosorLoadout(registeredBiophagusLoadout(registeredBenefictusLoadout(registeredMetamorphLoadout(registeredIconwardLoadout(registeredAbominantLoadout(registeredAberrantsLoadout(normalized, catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue);
    const wraiths = registeredPurestrainLoadout(registeredMacrocytesLoadout(registeredPatriarchLoadout(registeredGeomancerLoadout(registeredPrimusLoadout(registeredPsychomancerLoadout(registeredGoliathTruckLoadout(registeredPlasmancerLoadout(registeredRockgrinderLoadout(registeredChronomancerLoadout(registeredReductusSaboteurLoadout(registeredRoyalWardenLoadout(sanctus, catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue);
    const packed = registeredArkLoadout(registeredDoomstalkerLoadout(registeredConvergenceLoadout(registeredCommandBargeLoadout(registeredAnnihilationBargeLoadout(registeredTriarchStalkerLoadout(registeredSpydersLoadout(registeredScarabsLoadout(registeredWraithsLoadout(wraiths, catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue), catalogue);
    const unit = registeredVoidDragonLoadout(registeredPriestLoadout(registeredSeraptekLoadout(registeredObeliskLoadout(registeredMonolithLoadout(registeredTesseractVaultLoadout(packed, catalogue), catalogue), catalogue), catalogue), catalogue), catalogue);
    // Register genuine Sisters wargear per model, not per datasheet. Preserve
    // explicit duplicate information from the import before its rule is deduplicated.
    const sisterCards = catalogue.get(key(unit.name)) ?? [];
    const isZephyrim = sisterCards.some(card => card.id === 'd7f0b494-8805-52ab-99c7-6660b49c0763');
    const isNovitiate = sisterCards.some(card => card.id === '06efe54d-9b91-59ee-a6c0-22cfa29ca99f');
    const isBattleSister = sisterCards.some(card => card.id === 'd5bfff1a-8946-5275-8b37-0c5e14f353f9');
    const isDominion = sisterCards.some(card => card.id === 'ca91f29f-892d-59b8-bb46-55e50ee598d1');
    const isSanctifier = sisterCards.some(card => card.id === 'fb25fb97-0644-5c52-ac27-40ba1170b23e');
    const isInsidiant = sisterCards.some(card => card.id === 'e1f565d6-930f-5acf-9854-57b3f36517ea');
    if (isZephyrim || isNovitiate || isBattleSister || isDominion || isSanctifier || isInsidiant) {
      const models = unit.models.filter(model => !model.sourceUnit && (hasKeyword(model.keywords, 'ADEPTA SORORITAS') ||
        isSanctifier && hasKeyword(model.keywords, 'AGENTS OF THE IMPERIUM') && hasKeyword(model.keywords, 'SANCTIFIERS')));
      const banner = models.filter(model => model.rules?.some(rule => key(rule) === 'sacred banner'));
      const simulacrum = models.filter(model => model.simulacrumImperialis);
      const fail = (gear: string, message: string): never => { throw new MatchError(gear + ' · ' + message); };
      const duplicate = (model: Roster[number]['models'][number], gear: string) =>
        model.unresolvedWeapons?.some(name => key(name) === key(gear + ' (duplicate)'));
      if (isSanctifier) {
        const medikit = 'Salvationist Medikit';
        const native = unit.models.filter(model => !model.sourceUnit && hasKeyword(model.keywords, 'SANCTIFIERS'));
        const carriers = native.filter(model => model.rules?.some(rule => key(rule) === key(medikit)));
        if (carriers.some(model => key(model.name) !== 'salvationist'))
          fail(medikit, 'допустимый носитель — только Salvationist');
        if (carriers.reduce((total, model) => total + model.count, 0) > 1 || native.some(model => duplicate(model, medikit)))
          fail(medikit, 'допустим один экземпляр');
        // The medikit is mandatory default equipment, not a selectable upgrade.
        unit.models = unit.models.map(model => native.includes(model) && key(model.name) === 'salvationist' && !model.rules?.some(rule => key(rule) === key(medikit)) ?
          { ...model, rules: [...new Set([...(model.rules ?? []), medikit])] } : model);
      }
      if (isSanctifier) {
        // Holy fire belongs to individual models, not the shared unit. There
        // is a mandatory Miraculist copy and at most one extra, on the
        // plasma-equipped Missionary, in both faction versions.
        const holy = 'Holy fire';
        const card = sisterCards.find(card => card.id === 'fb25fb97-0644-5c52-ac27-40ba1170b23e');
        const profile = card?.rangedWeapons?.flatMap(group => group.profiles).map(raw => {
          const parsed = weaponStats.safeParse(raw);
          const label = parsed.success && parsed.data.name;
          return label && key(typeof label === 'string' ? label : label.en) === key(holy) ? weaponFromStats(raw, holy, 1) : undefined;
        }).find(entry => entry !== undefined);
        if (profile) {
          let extra = 0, defaultCopies = 0;
          unit.models = unit.models.map(model => {
            if (model.sourceUnit || !hasKeyword(model.keywords, 'SANCTIFIERS')) return model;
            const isHoly = (name: string) => key(name) === key(holy);
            const selected = (model.weapons ?? []).filter(w => isHoly(w.name)).reduce((n,w) => n+w.count, 0) +
              (model.unresolvedWeapons ?? []).filter(isHoly).length + (model.wargear ?? []).filter(isHoly).length;
            if (selected > 1 || duplicate(model, holy)) return fail(holy, 'допустим один экземпляр на модель');
            const miraculist = key(model.name) === 'miraculist';
            if (miraculist) defaultCopies += model.count;
            if (selected && !miraculist) {
              const weapons = (model.weapons ?? []).map(w => key(w.name));
              const plasma = weapons.some(w => w === 'plasma gun' || w.startsWith('plasma gun – '));
              if (key(model.name) !== 'missionary' || !plasma || weapons.some(w => w === 'meltagun' || w === 'ministorum flamer'))
                return fail(holy, 'дополнительный экземпляр только Missionary со штатным Plasma gun');
              extra += model.count;
            }
            if (!miraculist && !selected) return model;
            const unresolved = model.unresolvedWeapons?.filter(name => !isHoly(name));
            const wargear = model.wargear?.filter(name => !isHoly(name));
            return {...model, weapons: [...(model.weapons ?? []).filter(w => !isHoly(w.name)), {...profile}],
              unresolvedWeapons: unresolved?.length ? unresolved : undefined, wargear: wargear?.length ? wargear : undefined};
          });
          if (defaultCopies > 1 || extra > 1) fail(holy, 'один штатный Miraculist и не более одного дополнительного экземпляра');
        }
      }
      if (isZephyrim || isNovitiate) {
        if (banner.reduce((total, model) => total + model.count, 0) > 1 || banner.some(model => duplicate(model, 'Sacred Banner')))
          fail('Sacred Banner', 'допустим один носитель и один экземпляр');
        for (const model of banner) {
          if (key(model.name) !== (isZephyrim ? 'zephyrim superior' : 'sister novitiate'))
            fail('Sacred Banner', 'недопустимый носитель');
          if (isNovitiate && (model.simulacrumImperialis || model.weapons?.some(w =>
              ['autogun', 'ministorum flamer', 'novitiate melee weapons'].includes(key(w.name)))))
            fail('Sacred Banner', 'заменяет Autogun, не совмещается с другой заменой');
        }
      }
      if (isBattleSister || isNovitiate || isDominion || isSanctifier || isInsidiant) {
        if (simulacrum.reduce((total, model) => total + model.count, 0) > 1 || simulacrum.some(model => duplicate(model, 'Simulacrum Imperialis')))
          fail('Simulacrum Imperialis', 'допустим один носитель и один экземпляр');
        for (const model of simulacrum) {
          if (key(model.name) !== (isBattleSister ? 'battle sister' : isDominion ? 'dominion' :
              isSanctifier ? 'sanctifier' : isInsidiant ? 'celestian insidiant' : 'sister novitiate'))
            fail('Simulacrum Imperialis', 'недопустимый носитель');
          if ((isBattleSister || isDominion) && (!model.weapons?.some(w => key(w.name) === 'boltgun') || model.weapons?.some(w =>
              ['artificer-crafted storm bolter','heavy bolter','meltagun','ministorum flamer','ministorum heavy flamer','multi-melta'].includes(key(w.name)))))
            fail('Simulacrum Imperialis', 'требует штатный Boltgun');
          if (isSanctifier && (!model.weapons?.some(w => key(w.name) === 'close combat weapon') ||
              model.weapons?.some(w => key(w.name) === 'sanctifier melee weapon')))
            fail('Simulacrum Imperialis', 'заменяет Sanctifier melee weapon на Close combat weapon');
          if (isInsidiant && (!model.weapons?.some(w => key(w.name) === 'condemnor bolt pistol') ||
              model.weapons?.some(w => ['ministorum hand flamer', 'blessed sword', 'virge of admonition'].includes(key(w.name))) ||
              [...model.rules ?? [], ...model.wargear ?? []].some(name => key(name) === 'denuncia oratory')))
            fail('Simulacrum Imperialis', 'требует штатный Condemnor bolt pistol');
          if (isNovitiate && (model.rules?.some(rule => key(rule) === 'sacred banner') || model.weapons?.some(w =>
              ['autogun', 'ministorum flamer', 'novitiate melee weapons'].includes(key(w.name)))))
            fail('Simulacrum Imperialis', 'заменяет Autogun, не совмещается с другой заменой');
        }
      }
    }
    if (isSanctifier) unit.models = registeredSanctifiersLoadout(unit, catalogue).models;
    // The genuine Canoness can take the Rod only with the plasma pistol and
    // power weapon. The paired plasma modes are one physical pistol.
    if (catalogue.get(key(unit.name))?.some(card => card.id === 'ff8ab591-db4a-5588-a5b6-0fb6c84d1eb8')) {
      for (const model of unit.models) if (!model.sourceUnit && key(model.name) === 'canoness' &&
          model.rules?.some(rule => key(rule) === 'rod of office')) {
        if (model.unresolvedWeapons?.some(name => key(name) === 'rod of office (duplicate)')) {
          throw new MatchError('Canoness · допускается только один Rod of Office');
        }
        const carried = [...model.rules ?? [], ...model.wargear ?? [], ...model.unresolvedWeapons ?? [],
          ...(model.weapons ?? []).map(weapon => weapon.name)].map(key);
        if (carried.includes('brazier of holy fire') || carried.includes('null rod')) {
          throw new MatchError('Canoness · Rod of Office нельзя совмещать с Brazier of holy fire или Null Rod');
        }
        if (!model.weapons?.some(weapon => key(weapon.name).startsWith('plasma pistol')) ||
            !model.weapons?.some(weapon => key(weapon.name) === 'power weapon')) {
          throw new MatchError('Canoness · Rod of Office требует plasma pistol и power weapon');
        }
      }
    }
    // Registration is authoritative, including direct WebSocket commands that
    // bypass the roster review. Existing saves are not silently rewritten.
    for (const model of unit.models) {
      const cards = catalogue.get(key(model.sourceUnit ?? unit.name)) ?? [];
      if (hasKeyword(model.keywords, 'NECRONS') && hasKeyword(model.keywords, 'FRAME') &&
          cards.some(card => necronDecemberFrameIds.has(card.id)) && model.footprint?.shape !== 'hull') {
        throw new MatchError(unit.name + ' · FRAME: укажите измеренные ширину и длину полного контура, включая выступающую подставку');
      }
    }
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
    if(Array.isArray(payload)){
      const issue=gravInhibitorDroneIssue(parsed)??kustomForceFieldIssue(parsed)??iconOfDespairIssue(parsed);
      if(issue)throw new MatchError(issue);
    }
    const prepared = await enrichGdcRoster(parsed, true);
    const gravIssue = gravInhibitorDroneIssue(prepared)??kustomForceFieldIssue(prepared)??iconOfDespairIssue(prepared);
    if (gravIssue) throw new MatchError(gravIssue);
    return prepared;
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
