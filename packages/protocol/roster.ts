import { z } from 'zod';
import { attackPool, diceCharacteristic, type AttackAbilities } from './combat.ts';
import { hasKeyword, normalizeKeyword } from './keywords.ts';

export const detachmentNames = z.array(z.string().trim().min(1).max(160)).max(20);
export const armyFactionKeywords = [
  'Adepta Sororitas', 'Adeptus Astartes', 'Adeptus Custodes', 'Adeptus Mechanicus', 'Adeptus Titanicus',
  'Agents of the Imperium', 'Anathema Psykana', 'Astra Militarum', 'Asuryani', 'Black Templars', 'Blood Angels',
  'Chaos Knights', 'Dark Angels', 'Death Guard', 'Deathwatch', 'Drukhari', 'Emperor’s Children', 'Genestealer Cults',
  'Grey Knights', 'Harlequins', 'Heretic Astartes', 'Imperial Fists', 'Imperial Knights', 'Iron Hands',
  'Leagues of Votann', 'Legiones Daemonica', 'Necrons', 'Orks', 'Raven Guard', 'Salamanders', 'Space Wolves',
  'Thousand Sons', 'Tyranids', 'T’au Empire', 'Ultramarines', 'White Scars', 'World Eaters', 'Ynnari',
] as const;
export const armyFactionKeyword = z.enum(armyFactionKeywords);

export function rosterFactionOptions(units: z.infer<typeof roster>) {
  return armyFactionKeywords.filter(faction => units.some(unit => unit.models.some(model => hasKeyword(model.keywords, faction))));
}

export const daemonicAllegiances = ['KHORNE', 'TZEENTCH', 'NURGLE', 'SLAANESH'] as const;
export function normalizeDetachmentName(name: string) {
  return name.normalize('NFKC').trim().toLowerCase().replace(/[‘’]/g, "'").replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' ');
}

const size = z.number().positive().max(1000);
export const footprint = z.discriminatedUnion('shape', [
  z.object({ shape: z.literal('round'), diameter: size }),
  z.object({ shape: z.enum(['oval', 'hull']), width: size, length: size }),
]);
const transportKeywords = z.array(z.string().trim().min(1).max(100)).max(50);
const rangedWeaponRange = z.number().positive().max(500);
const transportCapacity = z.number().int().min(1).max(250);
export const transportProfile = z.object({ capacity: transportCapacity,
  accepts: transportKeywords, requires: transportKeywords.optional(), excludes: transportKeywords.optional(),
  eligibleUnits: transportKeywords.min(1).optional(),
  splitUnits: transportKeywords.min(1).optional(),
  splitCherub: z.literal(true).optional(),
  conditionalExclusions: z.array(z.object({ keyword: transportKeywords.element, unless: transportKeywords.min(1) })).max(12).optional(),
  wholeUnits: z.literal(true).optional(),
  additionalBays: z.array(z.object({ capacity: transportCapacity, requiresAny: z.array(transportKeywords.min(1)).min(1).max(12),
    maxWounds: z.number().int().positive().optional(), baseSeats: z.union([transportCapacity, z.literal('wounds')]).optional(),
  })).max(4).optional(),
  woundedModelSeats: z.object({ above: z.number().int().positive(), seats: transportCapacity }).optional(),
  requiresAny: z.array(transportKeywords.min(1)).min(1).max(12).optional(),
  seatCosts: z.array(z.object({ keyword: z.string().min(1).max(100), requires: transportKeywords.min(1).optional(),
    seats: z.number().int().min(2).max(30) })).max(30).optional(),
});
export const equippedWeapon = attackPool.omit({ weapons: true }).extend({
  name: z.string().trim().min(1).max(160),
  count: z.number().int().min(1).max(100),
  range: rangedWeaponRange.nullable(),
  // Core 02.04.01: an explicitly absent Strength is S1 when a rule
  // interacts with it. Keep an explicit marker for the source profile.
  // An incomplete numeric weapon export is still invalid unless it
  // explicitly declares that characteristic absent.
  strength: z.union([attackPool.shape.strength, z.null(), z.string().trim().regex(/^[-–—−]$/)]).optional(),
  noStrength: z.literal(true).optional(),
  keywords: transportKeywords.default([]),
  rulesText: z.string().trim().min(1).max(4000).optional(),
  modeGroup: z.string().trim().min(1).max(900).optional(),
}).superRefine((weapon, ctx) => {
  if (weapon.strength === undefined && !weapon.noStrength ||
      weapon.noStrength && typeof weapon.strength === 'number' && weapon.strength !== 1) {
    ctx.addIssue({code: 'custom', path: ['strength'], message: 'Укажите S либо явно отметьте отсутствие характеристики'});
  }
}).transform(({strength, noStrength: declared, ...weapon}) => {
  const noStrength = declared || typeof strength !== 'number';
  return {...weapon, strength: noStrength ? 1 : strength as number, ...(noStrength ? {noStrength: true as const} : {})};
});

export function weaponProfileGroup(weapon: Pick<z.infer<typeof equippedWeapon>, 'name' | 'modeGroup'>) {
  return alternativeWeaponProfileGroup(weapon) ?? normalizeWeaponKeyword(weapon.name);
}

export function alternativeWeaponProfileGroup(weapon: Pick<z.infer<typeof equippedWeapon>, 'name' | 'modeGroup'>) {
  const [name, mode] = weapon.name.split(/\s+[-–—]\s+/, 2);
  return weapon.modeGroup ?? (mode ? normalizeWeaponKeyword(name) : undefined);
}
export function isTorrent(keyword: string) {
  return normalizeWeaponKeyword(keyword) === 'torrent';
}

const normalizedWeaponKeywords = new Map<string, string>();

function normalizeWeaponKeyword(keyword: string) {
  const cached = normalizedWeaponKeywords.get(keyword);
  if (cached !== undefined) return cached;
  const result = normalizeKeyword(keyword).replace(/^\[\s*([^\]]+?)\s*\]$/, '$1').replace(/[‐‑–]/g, '-');
  if (normalizedWeaponKeywords.size < 2048 && keyword.length <= 256) normalizedWeaponKeywords.set(keyword, result);
  return result;
}

type WeaponRules = Pick<z.infer<typeof equippedWeapon>, 'keywords' | 'rulesText'> & Partial<Pick<z.infer<typeof equippedWeapon>, 'name'>>;

const conversionProfiles = new Map([
  // Both Moirax datasheets require an already successful hit.
  ['conversion beam cannon', { range: 12, successfulOnly: true }],
  ['sp conversion beamer', { range: 12, successfulOnly: false }],
  ['sp heavy conversion beamer', { range: 12, successfulOnly: true }],
  ['conversion beam obliterator', { range: 18, successfulOnly: true }],
  ['twin conversion beam cannon', { range: 24, successfulOnly: true }],
]);

function weaponRules(weapon: WeaponRules) {
  return [...new Set([...weapon.keywords, ...(weapon.rulesText?.split(/[,;\n]+/) ?? [])].map(normalizeWeaponKeyword).filter(Boolean))];
}

export type SustainedHitChoice = number | 'D3';
export type DuplicateWeaponChoice = { sustained?: SustainedHitChoice; anti?: string };

/** Variants printed on a profile, plus fixed Sustained grants the caller has verified. */
export function duplicateWeaponAbilityOptions(weapon: WeaponRules, sustainedGrants: readonly SustainedHitChoice[] = []) {
  const rules = weaponRules(weapon);
  const sustained = new Set<SustainedHitChoice>(sustainedGrants);
  const anti = new Map<string, { keyword: string; threshold: number }>();
  for (const rule of rules) {
    const hits = /^sustained hits ([1-9]\d?|d3)$/.exec(rule)?.[1];
    if (hits) sustained.add(hits === 'd3' ? 'D3' : Number(hits));
    const entry = /^anti-([\p{L}\p{N} /-]+) ([2-6])\+$/u.exec(rule);
    if (entry) anti.set(rule, { keyword: entry[1], threshold: Number(entry[2]) });
  }
  return { sustained: [...sustained], anti };
}

export function hasExtraAttacks(weapon: WeaponRules) {
  return weaponRules(weapon).includes('extra attacks');
}

export function hasMelta(weapon: WeaponRules) {
  return weaponRules(weapon).some(rule => /^melta [1-9]\d?$/.test(rule));
}

export function weaponTargetMatches(selector: string, keywords: readonly string[]) {
  const excluded = selector.startsWith('non-');
  const words = (excluded ? selector.slice(4) : selector).split('/');
  return hasKeyword(keywords, ...words) !== excluded;
}

export function automaticWeaponAbilities(weapon: WeaponRules, targetKeywords?: readonly string[]): AttackAbilities | undefined {
  const rules = weaponRules(weapon);
  const abilities: AttackAbilities = {};
  let matchingAnti: NonNullable<AttackAbilities['anti']> | undefined;
  for (const text of rules) {
    const [rule, selector] = text.split(/\s*:\s*/, 2);
    const numbered = /^(sustained hits|blast|melta|rapid fire|cleave) ([1-9]\d?)$/.exec(rule);
    const rapidFireDice = /^rapid fire ((?:[1-9]|1[0-2])?d[36](?:\+\d+)?)$/.exec(rule)?.[1].toUpperCase();
    const anti = /^anti-([\p{L}\p{N} /-]+) ([2-6])\+$/u.exec(rule);
    if (selector !== undefined) {
      if (!/^(?:lethal hits|devastating wounds|sustained hits (?:[1-9]\d?|d3))$/.test(rule) ||
          !/^[\p{L}\p{N} -]+(?:\/[\p{L}\p{N} -]+)*$/u.test(selector)) return undefined;
      if (!targetKeywords || !weaponTargetMatches(selector, targetKeywords)) continue;
    }
    if (rule === 'torrent') abilities.torrent = true;
    else if (rule === 'assault') abilities.assault = true;
    else if (rule === 'lethal hits') abilities.lethalHits = true;
    else if (rule === 'sustained hits d3') abilities.sustainedHitsD3 = true;
    else if (rule === 'conversion') {
      const profile = conversionProfiles.get(normalizeWeaponKeyword(weapon.name ?? ''));
      if (!profile) return undefined;
      abilities.conversion = profile;
    }
    else if (rule === 'twin-linked') abilities.twinLinked = true;
    else if (rule === 'lance') abilities.lance = true;
    else if (rule === 'devastating wounds') abilities.devastatingWounds = true;
    else if (rule === 'one shot') abilities.oneShot = true;
    else if (rule === 'heavy') abilities.heavy = true;
    else if (rule === 'indirect fire') abilities.indirectFire = true;
    else if (rule === 'ignores cover') abilities.ignoresCover = true;
    else if (rule === 'psychic') abilities.psychic = true;
    else if (rule === 'psychic assassin') abilities.psychicAssassin = true;
    else if (rule === 'precision') abilities.precision = true;
    else if (rule === 'hazardous') abilities.hazardous = true;
    else if (rule === 'supa-hazardous') {
      abilities.hazardous = true;
      abilities.supaHazardous = true;
    }
    else if (['harpooned', 'reverberating summons', 'linked fire', 'overcharge', 'blinding light'].includes(rule)) continue;
    else if (rule === 'pistol' || rule === 'close-quarters' || rule === 'close quarters') abilities.closeQuarters = true;
    else if (rule === 'extra attacks') abilities.extraAttacks = true;
    else if (rapidFireDice && diceCharacteristic.safeParse(rapidFireDice).success) {
      if (abilities.rapidFire || abilities.rapidFireDice && abilities.rapidFireDice !== rapidFireDice) return undefined;
      abilities.rapidFireDice = rapidFireDice;
    }
    else if (anti) {
      const option = { keyword: anti[1], threshold: Number(anti[2]) };
      abilities.anti ??= option;
      if (targetKeywords && weaponTargetMatches(option.keyword, targetKeywords) &&
          (!matchingAnti || option.threshold < matchingAnti.threshold)) matchingAnti = option;
    }
    else if (rule === 'blast' && abilities.blast === undefined) abilities.blast = 1;
    else if (numbered) {
      const modifier = { 'sustained hits': 'sustainedHits', blast: 'blast', melta: 'melta', 'rapid fire': 'rapidFire', cleave: 'cleave' } as const;
      const name = modifier[numbered[1] as keyof typeof modifier];
      const amount = Number(numbered[2]);
      if (name === 'rapidFire' && abilities.rapidFireDice) return undefined;
      if (name === 'sustainedHits') {
        abilities.sustainedHits = Math.max(abilities.sustainedHits ?? 0, amount);
        continue;
      }
      if (abilities[name] !== undefined && abilities[name] !== amount) return undefined;
      abilities[name] = amount;
    }
    else return undefined;
  }
  if (matchingAnti) abilities.anti = matchingAnti;
  return abilities.torrent && abilities.precision ? undefined : abilities;
}

export function supportsAutomaticShooting(weapon: z.infer<typeof equippedWeapon>) {
  const abilities = automaticWeaponAbilities(weapon);
  return weapon.range !== null && !!abilities && !abilities.cleave && !abilities.lance && !abilities.extraAttacks && (weapon.hit !== null || !!abilities.torrent);
}
export function supportsAutomaticMelee(weapon: z.infer<typeof equippedWeapon>) {
  const abilities = automaticWeaponAbilities(weapon);
  return weapon.range === null && weapon.hit !== null && !!abilities &&
    !abilities.torrent && !abilities.blast && !abilities.melta && !abilities.rapidFire && !abilities.heavy && !abilities.assault &&
    // Ignores Cover can be granted to all weapons; it has no melee effect.
    !abilities.indirectFire && !abilities.closeQuarters;
}
export const rangedWeaponDistance = z.object({ name: z.string().trim().min(1).max(160), range: rangedWeaponRange,
  melta: z.literal(true).optional() });
export type RangedWeaponDistance = z.infer<typeof rangedWeaponDistance>;
export const guardOrders = ['Move! Move! Move!', 'Fix Bayonets!', 'Take Aim!', 'First Rank, Fire! Second Rank, Fire!',
  'Take Cover!', 'Duty and Honour!'] as const;
export const guardOrder = z.enum([...guardOrders, 'Target Weak Spot', 'Move to the Shadows', 'On My Signal']);
export type GuardOrder = z.infer<typeof guardOrder>;
export const officerOrders = z.object({ limit: z.number().int().min(1).max(5), targets: z.array(z.string()).min(1).max(6),
  range: z.number().int().min(6).max(24), allowed: z.array(guardOrder).min(1).optional() });
export const randomMovementPattern = /^(?:[1-9]|1[0-2])?D[36](?:\+(?:[1-9]|1\d|20))?$/;
export function randomMovementExpression(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const expression = value.trim().toUpperCase().replace(/[\s"″]/g, '');
  return randomMovementPattern.test(expression) ? expression : undefined;
}
export function randomMovementParts(expression: string) {
  const match = /^(\d+)?D([36])(?:\+(\d+))?$/.exec(expression);
  if (!match || !randomMovementPattern.test(expression)) return undefined;
  return { dice: Number(match[1] ?? 1), sides: Number(match[2]) as 3 | 6, bonus: Number(match[3] ?? 0) };
}
export function randomMovementMinimum(expression: string) {
  const parts = randomMovementParts(expression);
  return parts ? parts.dice + parts.bonus : 0;
}

export const modelProfile = z.object({
  name: z.string().trim().min(1).max(160),
  sourceUnit: z.string().trim().min(1).max(160).optional(),
  attachmentOrigin: z.object({ unit: z.number().int().min(0).max(149), profile: z.number().int().min(0).max(99) }).optional(),
  // A grouped profile may have several identical models; only one token is the Warlord.
  warlordModel: z.number().int().min(0).max(99).optional(),
  rules: z.array(z.string().trim().min(1).max(160)).max(50).optional(),
  narthecium: z.literal(true).optional(),
  helixGauntlet: z.literal(true).optional(),
  nuncioAcquila: z.literal(true).optional(),
  resurrectionOrb: z.boolean().optional(),
  enhancedDataTether: z.boolean().optional(),
  commandUplink: z.boolean().optional(),
  cherubRemoved: z.literal(true).optional(),
  groundMineEquipment: z.enum(['Melta Mine', 'Remote Mine', 'Haywire Mine']).optional(),
  officerOrders: officerOrders.optional(),
  masterVox: z.literal(true).optional(),
  simulacrumImperialis: z.literal(true).optional(),
  iconOfKhorne: z.literal(true).optional(),
  chaosIcon: z.literal(true).optional(),
  servoScribes: z.literal(true).optional(),
  markerDrone: z.literal(true).optional(),
  guardianDrone: z.literal(true).optional(),
  gravInhibitorDrone: z.literal(true).optional(),
  kustomForceField: z.literal(true).optional(),
  iconOfDespair: z.literal(true).optional(),
  shieldDrones: z.number().int().min(1).max(2).optional(),
  wargear: z.array(z.string().trim().min(1).max(160)).max(100).optional(),
  count: z.number().int().min(1).max(100),
  movement: z.number().min(0).max(100).nullable(),
  randomMovement: z.string().regex(randomMovementPattern).optional(),
  wounds: z.number().int().min(1).max(500).nullable(),
  oc: z.number().int().min(0).max(100).nullable(),
  footprint: footprint.nullable(),
  footprintHint: z.literal('hull').optional(),
  footprintSource: z.url({ protocol: /^https?$/ }).optional(),
  keywords: z.array(z.string().max(100)).max(80),
  transport: transportProfile.optional(),
  toughness: z.number().int().min(1).max(100).optional(),
  save: z.number().int().min(2).max(7).optional(),
  leadership: z.number().int().min(2).max(12).optional(),
  invulnerable: z.number().int().min(2).max(6).optional(),
  weapons: z.array(equippedWeapon).max(100).optional(),
  rangedWeaponDistances: z.array(rangedWeaponDistance).max(100).optional(),
  unresolvedWeapons: z.array(z.string().trim().min(1).max(160)).max(100).optional(),
});
export const chaosMarks = ['CHAOS UNDIVIDED', 'KHORNE', 'TZEENTCH', 'NURGLE', 'SLAANESH'] as const;

const rosterShape = z.array(z.object({
  name: z.string().trim().min(1).max(160),
  attachedTo: z.number().int().min(0).max(149).optional(),
  // Derived from the matching catalogue datasheet; never trusted as raw roster input.
  attachmentTargets: z.object({
    datasheets: z.array(z.string().min(1).max(160)).max(100),
    allKeywords: z.array(z.string().min(1).max(100)).max(20),
  }).optional(),
  enhancements: z.array(z.string().trim().min(1).max(160)).max(150).optional(),
  drakolithe: z.union([z.literal(0), z.literal(2), z.literal(4)]).optional(),
  plasmacytes: z.number().int().min(0).max(2).optional(),
  shrineTokens: z.number().int().min(0).max(2).optional(),
  ratlingBattlemutt: z.boolean().optional(),
  daemonicAllegiance: z.enum(daemonicAllegiances).optional(),
  chaosMark: z.enum(chaosMarks).optional(),
  nartheciumBearer: z.object({ profile: z.number().int().min(0).max(99), model: z.number().int().min(0).max(99) }).nullable().optional(),
  models: z.array(modelProfile).min(1).max(100),
  points: z.number().int().min(0).max(10000).optional(),
})).min(1).max(150).refine(units =>
  units.reduce((total, unit) => total + unit.models.reduce((count, model) => count + model.count, 0), 0) <= 600,
  'Ростер содержит более 600 моделей',
).superRefine((units, ctx) => {
  if (!units.some(unit=>unit.models.some(model=>model.randomMovement))) return;
  for (const [index, unit] of units.entries()) {
    const expressions = new Set(unit.models.flatMap(m => m.randomMovement ? [m.randomMovement] : []));
    for (const attached of units.filter(entry => entry.attachedTo === index)) {
      for (const model of attached.models) if (model.randomMovement) expressions.add(model.randomMovement);
    }
    if (expressions.size > 1) ctx.addIssue({code:'custom',path:[index,'models'],message:'Разные формулы случайного M одного отряда не поддерживаются'});
  }
});
// Normalize a declared random Move to a safe minimum for previews, while
// retaining its printed expression. Actual Movement is rolled once when selected.
export const roster = z.preprocess(raw => Array.isArray(raw) && raw.some(unit=>unit && Array.isArray(unit.models) &&
  unit.models.some((model: any)=>model && (typeof model.movement === 'string' || model.randomMovement !== undefined))) ? raw.map(unit => {
  if (!unit || typeof unit !== 'object' || Array.isArray(unit) || !Array.isArray(unit.models)) return unit;
  return {...unit, models: unit.models.map((model: unknown) => {
    if (!model || typeof model !== 'object' || Array.isArray(model)) return model;
    const fields = model as Record<string, unknown>;
    const printed = randomMovementExpression(fields.movement), marked = randomMovementExpression(fields.randomMovement);
    if (printed && fields.randomMovement !== undefined && printed !== marked) return model;
    const expression = printed ?? marked;
    if (!expression) return model;
    return {...fields, movement: randomMovementMinimum(expression), randomMovement: expression};
  })};
}) : raw, rosterShape);
export type Roster = z.infer<typeof roster>;
export type ModelProfile = z.infer<typeof modelProfile>;
export type Footprint = z.infer<typeof footprint>;

// Explicit physical selection, never inferred from the datasheet ability list.
export const gravInhibitorEquipmentKey = (name: string) => normalizeKeyword(name).replace(/[‐‑‒–—−]/g, '-');
export const isGravInhibitorDrone = (name:string) => gravInhibitorEquipmentKey(name)==='grav-inhibitor drone';
export const isGravInhibitorConflict = (name:string) => ['pulse accelerator drone','recon drone','drone burst cannon'].includes(gravInhibitorEquipmentKey(name));
export function gravInhibitorDroneIssue(units: Roster) {
  for (const unit of units) {
    const selected = unit.models.filter(model => model.gravInhibitorDrone);
    if (unit.models.some(model => [...model.unresolvedWeapons ?? [], ...model.wargear ?? [], ...(model.weapons ?? []).map(w=>w.name)].some(isGravInhibitorDrone)))
      return 'Grav-inhibitor Drone: требуется явный выбор снаряжения';
    if (!selected.length) continue;
    if (normalizeKeyword(unit.name) !== 'pathfinder team' || selected.length !== 1 ||
        unit.models.filter(model => normalizeKeyword(model.name) === "pathfinder shas'ui").reduce((n,m)=>n+m.count,0)!==1)
      return 'Grav-inhibitor Drone: только один Pathfinder Shas’ui';
    const model=selected[0];
    if (model.count!==1 || model.sourceUnit || normalizeKeyword(model.name)!=="pathfinder shas'ui" ||
        !hasKeyword(model.keywords, 'T’AU EMPIRE') || armyFactionKeywords.some(faction=>faction!=='T’au Empire' && hasKeyword(model.keywords,faction)) ||
        unit.models.some(m=>[...m.rules??[],...m.wargear??[],...m.unresolvedWeapons??[],...(m.weapons??[]).map(w=>w.name)].some(isGravInhibitorConflict)))
      return 'Grav-inhibitor Drone: недопустимый носитель или другой специальный дрон';
  }
}

// Big Mek in Mega Armour's optional field is neither a weapon nor an aura.
export const isKustomForceField=(name:string)=>normalizeKeyword(name)==='kustom force field';
export const isTellyportBlasta=(name:string)=>normalizeKeyword(name)==='tellyport blasta';
export const kustomForceFieldForeignFaction=(words:readonly string[])=>armyFactionKeywords.some(faction=>faction!=='Orks' && hasKeyword(words,faction)) ||
  hasKeyword(words,'AELDARI','IMPERIUM','CHAOS','TAU EMPIRE','CHAOS DAEMONS');
export function kustomForceFieldIssue(units:Roster) {
  for(const unit of units){
    const selected=unit.models.filter(model=>model.kustomForceField);
    const physicalNames=(model:ModelProfile)=>[...model.unresolvedWeapons??[],...model.wargear??[],...(model.weapons??[]).map(w=>w.name)];
    if(unit.models.some(model=>physicalNames(model).some(isKustomForceField)))
      return 'Kustom Force Field: требуется явный выбор снаряжения';
    if(!selected.length)continue;
    const model=selected[0];
    if(normalizeKeyword(unit.name)!=='big mek in mega armour' || selected.length!==1 || unit.models.length!==1 ||
        model.count!==1 || model.sourceUnit || normalizeKeyword(model.name)!=='big mek in mega armour' ||
        !hasKeyword(model.keywords,'ORKS') || kustomForceFieldForeignFaction(model.keywords) ||
        [...model.rules??[],...physicalNames(model)].some(isTellyportBlasta))
      return 'Kustom Force Field: один Big Mek in Mega Armour без Tellyport Blasta';
  }
}


// Icon of Despair is selected physical wargear, not a stock datasheet aura.
export const isIconOfDespair=(name:string)=>/^icon of despair(?: \(aura\))?$/.test(normalizeKeyword(name));
export const iconOfDespairForeignFaction=(words:readonly string[])=>armyFactionKeywords.some(faction=>faction!=='Death Guard' && hasKeyword(words,faction)) ||
  hasKeyword(words,'AELDARI','IMPERIUM','TAU EMPIRE','CHAOS DAEMONS');
export const iconOfDespairHost=(unit:string,model:string)=>normalizeKeyword(unit)==='deathshroud terminators' && normalizeKeyword(model)==='deathshroud champion' ||
  normalizeKeyword(unit)==='plague marines' && normalizeKeyword(model)==='plague marine';
export const iconOfDespairBoltgun=(names:readonly {name:string;count:number}[])=>names.filter(w=>normalizeKeyword(w.name)==='boltgun').length===1 &&
  names.some(w=>normalizeKeyword(w.name)==='boltgun' && w.count===1) &&
  names.every(w=>['boltgun','plague knives'].includes(normalizeKeyword(w.name)));
export function iconOfDespairIssue(units:Roster) {
  for(const unit of units){
    const selected=unit.models.filter(model=>model.iconOfDespair);
    if(unit.models.some(model=>[...model.unresolvedWeapons??[],...model.wargear??[],...(model.weapons??[]).map(w=>w.name)].some(isIconOfDespair)))
      return 'Icon of Despair: требуется явный выбор снаряжения';
    if(!selected.length)continue;
    const model=selected[0];
    if(selected.length!==1 || model.count!==1 || model.sourceUnit || !iconOfDespairHost(unit.name,model.name) ||
        !hasKeyword(model.keywords,'DEATH GUARD') || iconOfDespairForeignFaction(model.keywords) ||
        normalizeKeyword(unit.name)==='deathshroud terminators' &&
          unit.models.filter(m=>normalizeKeyword(m.name)==='deathshroud champion').reduce((n,m)=>n+m.count,0)!==1 ||
        normalizeKeyword(unit.name)==='plague marines' && !iconOfDespairBoltgun(model.weapons??[]))
      return 'Icon of Despair: один Deathshroud Champion или Plague Marine с boltgun';
  }
}
