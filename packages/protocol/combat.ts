import { z } from 'zod';

const threshold = z.number().int().min(2).max(7);
export const attackDiceStage = z.object({
  rolls: z.array(z.number()),
  sides: z.number().int().positive().optional(),
  threshold: threshold.optional(),
  ap: z.number().int().optional(),
  index: z.number().int().nonnegative().optional(),
  critical: threshold.optional(),
  successes: z.array(z.boolean()).optional(),
  skill: z.number().int().min(2).optional(),
  modifier: z.number().int().optional(),
  skillRule: z.string().optional(),
});
const indexedReroll = z.object({ index: z.number().int().nonnegative(), value: z.number(), source: z.string().optional() });
const saveDetail = z.object({ original: z.number(), final: z.number(), threshold, ap: z.number().int(),
  model: z.number().int().nonnegative(), reroll: z.number().optional(), rerollSource: z.string().optional(), saved: z.boolean() });
type IndexedReroll = z.infer<typeof indexedReroll>;
export const attackDicePool = z.object({
  weapon: z.string(), attacker: z.string(), target: z.string(),
  attackCounts: z.array(z.number()), attackDice: z.array(z.object({
    sides: z.number(), rolls: z.array(z.number()), rerolls: z.array(indexedReroll),
  })),
  hit: attackDiceStage, wound: attackDiceStage,
  hitRerolls: z.array(indexedReroll), woundRerolls: z.array(indexedReroll),
  resolvedHits: z.array(z.number()), resolvedWounds: z.array(z.number()),
  saves: z.array(saveDetail.extend({ id: z.string() })), unusedSaves: z.array(z.number()),
  damageDice: z.array(z.object({ sides: z.number(), rolls: z.array(z.number()), rerolls: z.array(indexedReroll) })),
  damage: z.array(z.object({ id: z.string(), rolled: z.number(), lost: z.number(), mortal: z.boolean() })),
  feelNoPain: z.array(z.object({ id: z.string(), rolled: z.number(), threshold })),
  sustainedRolls: z.array(z.number()).optional(),
  devastatingWounds: z.number().optional(),
  hits: z.number(), wounds: z.number(), automaticHits: z.number(), automaticWounds: z.number(), extraHits: z.number(),
});
type AttackDiceStage = z.infer<typeof attackDiceStage>;
export const diceCharacteristic = z.union([
  z.number().int().min(1).max(100),
  z.string().regex(/^(?:(?:[1-9]|1[0-2]))?D[36](?:\+(?:[1-9]|1\d|20))?$/),
]);

export const attackPool = z.object({
  weapons: z.number().int().min(1).max(100),
  attacks: diceCharacteristic,
  hit: threshold.nullable(),
  strength: z.number().int().positive().max(100),
  ap: z.number().int().min(-100).max(0),
  damage: diceCharacteristic,
});
const modelDefence = z.object({
  save: threshold,
  invulnerable: threshold.optional(),
});
const defencePool = modelDefence.extend({
  toughness: z.number().int().positive().max(100),
  maximumWounds: z.number().int().positive().max(500),
  remainingWounds: z.array(z.number().int().positive().max(500)).min(1).max(600),
}).refine(target => target.remainingWounds.every(wounds => wounds <= target.maximumWounds),
  'Оставшиеся раны не могут превышать максимум модели.');

export function woundThreshold(strength: number, toughness: number) {
  if (strength >= toughness * 2) return 2;
  if (strength > toughness) return 3;
  if (strength === toughness) return 4;
  return strength * 2 <= toughness ? 6 : 5;
}

export type AttackAbilities = {
  blockedHitRoll?: number;
  hazardous?: boolean;
  supaHazardous?: boolean;
  lethalHits?: boolean;
  sustainedHits?: number;
  sustainedHitsD3?: boolean;
  conversion?: { range: number; successfulOnly: boolean };
  twinLinked?: boolean;
  torrent?: boolean;
  blast?: number;
  melta?: number;
  rapidFire?: number;
  rapidFireDice?: string;
  cleave?: number;
  lance?: boolean;
  anti?: { keyword: string; threshold: number };
  assault?: boolean;
  devastatingWounds?: boolean;
  devastatingWoundsLimit?: number;
  oneShot?: boolean;
  heavy?: boolean;
  indirectFire?: boolean;
  ignoresCover?: boolean;
  psychic?: boolean;
  psychicAssassin?: boolean;
  precision?: boolean;
  precisionOnCritical?: boolean;
  closeQuarters?: boolean;
  extraAttacks?: boolean;
};

export function rangedAttackBonuses(abilities: AttackAbilities, targetCount: number, withinHalfRange: boolean, fullRangeRapidFire = false) {
  const rapidFire = withinHalfRange || fullRangeRapidFire;
  return {
    attackBonus: (abilities.blast ?? 0) * Math.floor(targetCount / 5) +
      (rapidFire ? abilities.rapidFire ?? 0 : 0),
    ...(rapidFire && abilities.rapidFireDice ? { attackBonusDice: abilities.rapidFireDice } : {}),
    damageBonus: withinHalfRange ? abilities.melta ?? 0 : 0,
  };
}

/** Resolves one identical attack pool against one defensive profile. The caller supplies the D6 source. */
export function resolveAttackPool(
  attack: z.input<typeof attackPool>,
  defence: z.input<typeof defencePool>,
  rollD6: () => number,
) {
  const target = defencePool.parse(defence);
  const ordered = target.remainingWounds.map((remainingWounds, index) => ({ ...target, remainingWounds, index }))
    .sort((a, b) => Number(b.remainingWounds < target.maximumWounds) - Number(a.remainingWounds < target.maximumWounds));
  const result = resolveOrderedAttackPool(attack, target.toughness, ordered, rollD6);
  const remainingWounds = [...target.remainingWounds];
  ordered.forEach((model, index) => { remainingWounds[model.index] = result.remainingWounds[index]; });
  return { ...result, remainingWounds, damage: result.damage.map(hit => ({ ...hit, model: ordered[hit.model].index })) };
}

/** The caller supplies models in the defending player's allocation order. */
export function resolveOrderedAttackPool(
  attack: z.input<typeof attackPool>,
  toughness: number,
  targets: readonly (z.infer<typeof modelDefence> & { remainingWounds: number; maximumWounds?: number; character?: boolean;
    feelNoPain?: number; mortalFeelNoPain?: number; damageBonus?: number; damageReduction?: number; damageReductionOnAllocation?: number; damageSetToOne?: boolean; halveDamage?: boolean; benefitOfCover?: boolean;
    armourSaveBonus?: number; allocationGroup?: string;
    miracleSaveSucceeds?: boolean; invulnerableRerollOnes?: string; shadowfield?: boolean; shadowfieldBroken?: boolean })[],
  rollD6: (sides?: 3) => number,
  abilities: AttackAbilities = {},
  { attackBonus = 0, damageBonus = 0, hitBonus = 0, woundBonus = 0, criticalHit = 6, criticalWound = 6, minimumHit = 2, indirectShooting = false, cover = false, stealthHitPenalty = false, honorPsychicCover = false,
    successfulCriticalHit = undefined as number | undefined,
    snapHit = 0, precision = false, rerollHits = false, rerollWounds = false, rerollHitOnes = false, rerollWoundOnes = false, mandatoryWoundOnes = false,
    rerollSources = {} as Partial<Record<'hit' | 'wound' | 'hitOnes' | 'woundOnes' | 'woundTwos' | 'single', string>>,
    singleHitReroll = false, singleWoundReroll = false, manualTwinLinked = false, mortalPerWound = 0, criticalWoundAp = 0, successfulWoundsCritical = false,
    criticalPrecisionModel = undefined as number | undefined } = {},
  attackSources?: readonly { count: number; attacks: z.infer<typeof diceCharacteristic>; bonus: number; bonusDice?: string }[],
  rollSave = () => rollD6(),
  miracle?: (kind: 'hit' | 'wound' | 'save' | 'damage') => number | undefined,
  changeRoll?: (kind: 'hit' | 'wound' | 'save' | 'damage', value: number, defender?: number) => number,
  preventDamage?: (defender: number, remainingWounds: readonly number[], failedSave?: AttackDiceStage) => boolean,
  mortalProtection?: (defender: number, remainingWounds: readonly number[]) => number | undefined,
  choosePrecision?: (wounds: number) => number | undefined,
  chooseReroll?: (kind: 'hit' | 'wound', dice: { index: number; value: number; failed: boolean }[], stage: AttackDiceStage) =>
    ({ index: number } | { indices: number[] }) & { source: string; miracle?: { index: number; value: number } } | undefined,
  allocationProtection?: (defender: number, mortal: boolean) => number | undefined,
  commandReroll?: (kind: 'attacks' | 'hit' | 'wound' | 'save' | 'damage',
    dice: { index: number; value: number; failed: boolean }[], defender: number | undefined,
    stage: AttackDiceStage) => { index: number; report: (value: number) => void; source?: string; miracleValue?: number } | undefined,
  chooseCriticalFirst?: (ordinary: number, critical: number) => boolean,
  chooseDefender?: (remaining: readonly number[], candidates: number[], provisionalLosses?: number) => number,
  preventFailedSaveDamage?: (defender: number, stage: AttackDiceStage) => boolean,
  rerollDamage?: (stage: AttackDiceStage, defender: number) => string | undefined,
  rerollAttacks?: (stage: AttackDiceStage) => string | undefined,
  invulnerableOnAllocation?: (defender: number, threshold: number) => number | undefined,
  redirectPrecision?: (defender: number, remainingWounds: readonly number[]) => number | undefined,
  afterMortalLoss?: (defender: number, remainingWounds: readonly number[]) => void,
  redirectAttackDamage?: (damage: number) => void,
  replaceWoundRoll?: (damage: () => number) => boolean,
  replaceHit?: () => boolean,
  replaceAllocatedAttack?: (damage: () => number) => boolean,
  selectLethalWounds?: (criticalHits: number) => number,
  onDamageLoss?: (defender: number, lost: number, remainingWounds: readonly number[]) => void,
  chooseAutomaticOnes?: (kind: 'hit' | 'wound', source: string,
    dice: { index: number; value: number; failed: boolean }[], stage: AttackDiceStage) =>
    { indices: number[]; miracle?: { index: number; value: number } } | undefined,
) {
  const weapon = attackPool.parse(attack);
  const roll = (generate: () => number = () => rollD6()) => {
    const value = generate();
    if (!Number.isInteger(value) || value < 1 || value > 6) throw new Error('Результат D6 вне диапазона.');
    return value;
  };
  const stage = (kind: 'hit' | 'wound' | 'save' | 'damage', fallback: () => number) => {
    const substituted = miracle?.(kind);
    if (substituted !== undefined) return roll(() => substituted);
    const value = roll(fallback);
    return changeRoll?.(kind, value) ?? value;
  };
  const attackDice: z.infer<typeof attackDicePool>['attackDice'] = [];
  const damageDice: typeof attackDice = [];
  const value = (stat: z.infer<typeof diceCharacteristic>, defender?: number) => {
    if (typeof stat === 'number') return stat;
    const [count, expression] = stat.split('D');
    const [sides, modifier = '0'] = expression.split('+');
    const fixedPart = Number(modifier);
    const damage = defender !== undefined;
    const generator = () => sides === '3' ? rollD6(3) : rollD6();
    const face = (die: number) => sides === '3' ? Math.ceil(die / 2) : die;
    const dice = Array.from({ length: Number(count || 1) }, () => {
      const replacement = damage ? miracle?.('damage') : undefined;
      return { value: roll(replacement === undefined ? generator : () => replacement), substituted: replacement !== undefined };
    });
    // Adepta Sororitas FAQ: a previously substituted die is lost on a
    // re-roll, not protected from it; the Act of Faith remains spent.
    const eligible = commandReroll ? dice.map(({ value }, index) => ({ index, value: face(value), failed: false })) : [];
    const rolls = dice.map(die => face(die.value));
    const rerolls: z.infer<typeof indexedReroll>[] = [];
    const source = damage
      ? rerollDamage?.({ rolls, sides: Number(sides) }, defender) : rerollAttacks?.({ rolls, sides: Number(sides) });
    const selected = !source && eligible.length ? commandReroll?.(damage ? 'damage' : 'attacks', eligible, undefined, { rolls }) : undefined;
    const rerollDamageTotal = damage && selected?.source === 'Fates in Flux';
    const finalSubstituted = dice.map(die => die.substituted);
    const result = dice.reduce((sum, { value }, index) => {
      if (source) {
        finalSubstituted[index] = false;
        const die = face(roll(generator));
        rerolls.push({ index, value: die, source });
        return sum + die;
      }
      const rerolled = rerollDamageTotal || selected?.index === index;
      const replacement = rerolled && !rerollDamageTotal ? selected?.miracleValue : undefined;
      const die = rerolled ? roll(replacement === undefined ? generator : () => replacement) : value;
      if (rerolled && selected) {
        finalSubstituted[index] = replacement !== undefined;
        rerolls.push({ index, value: face(die), source: selected.source ?? 'Command Re-roll' });
        if (!rerollDamageTotal) selected.report(face(die));
      }
      return sum + face(die);
    }, fixedPart);
    if (rerollDamageTotal) selected?.report(result - fixedPart);
    (damage ? damageDice : attackDice).push({ sides: Number(sides), rolls, rerolls });
    return damage && !finalSubstituted.some(Boolean) ? changeRoll?.('damage', result) ?? result : result;
  };
  const attackDamage = (defender: number, afterAllocation: boolean) => {
    const target = targets[defender];
    const rolled = target.damageSetToOne ? 1 : value(weapon.damage, defender);
    // Core 02.02.01: replacement, then additions, division, subtraction,
    // and only then round up. Melta and other D bonuses are halved as well.
    const increased = rolled + damageBonus + (target.damageBonus ?? 0);
    const divided = target.halveDamage ? increased / 2 : increased;
    // Core 04.02.02/24.10: Devastating Wounds ends the attack before the
    // allocation step. It cannot trigger a modifier written only for allocation.
    const reduction = (target.damageReduction ?? 0) + (afterAllocation ? target.damageReductionOnAllocation ?? 0 : 0);
    return Math.max(1, Math.ceil(divided - reduction));
  };
  const sources = attackSources ?? [{ count: weapon.weapons, attacks: weapon.attacks, bonus: attackBonus, bonusDice: undefined }];
  const attackCounts = sources.flatMap(source => Array.from({ length: source.count }, () =>
    Math.max(1, value(source.attacks) + source.bonus + value(source.bonusDice ?? 0))));
  const attacks = attackCounts.reduce((sum, count) => sum + count, 0);
  const hitThreshold = snapHit || (abilities.torrent || weapon.hit === null ? null :
    weapon.hit + Number((!abilities.psychic || honorPsychicCover) && (stealthHitPenalty || cover && !abilities.ignoresCover)));
  const substitutedHits = new Set<number>();
  const substitutedWounds = new Set<number>();
  const rollStage = (kind: 'hit' | 'wound', index: number) => roll(() => {
    const replacement = miracle?.(kind);
    if (replacement === undefined) return rollD6();
    (kind === 'hit' ? substitutedHits : substitutedWounds).add(index);
    return replacement;
  });
  const optionalReroll = (kind: 'hit' | 'wound', dice: number[], substituted: Set<number>,
    rerolls: IndexedReroll[], succeeds: (die: number) => boolean,
    threshold: number, critical?: number) => {
    if (kind === 'hit' && (snapHit || indirectShooting) || (!chooseReroll && !commandReroll)) return dice;
    const used = new Set(rerolls.map(entry => entry.index));
    const options = dice.flatMap((value, index) => used.has(index) ? [] : [{ index, value, failed: !succeeds(value) }]);
    if (!options.length) return dice;
    const reroll = (index: number | undefined, available: typeof options, source?: string, miracleValue?: number) => {
      if (index === undefined || !available.some(option => option.index === index)) return;
      const value = roll(miracleValue === undefined ? undefined : () => miracleValue);
      substituted.delete(index);
      if (miracleValue !== undefined) substituted.add(index);
      rerolls.push(source ? { index, value, source } : { index, value });
      dice = dice.map((die, candidate) => candidate === index ? value : die);
      return value;
    };
    const stage = () => ({ rolls: dice, threshold, critical, successes: dice.map(succeeds) });
    const chosen = chooseReroll?.(kind, options, stage());
    const selected = new Set(chosen ? 'indices' in chosen ? chosen.indices : [chosen.index] : []);
    for (const index of selected) reroll(index, options, chosen?.source, chosen?.miracle?.index === index ? chosen.miracle.value : undefined);
    let remaining = options.filter(option => !selected.has(option.index));
    while (remaining.length && commandReroll) {
      const selection = commandReroll(kind, remaining, undefined, stage());
      if (!selection) break;
      const value = reroll(selection.index, remaining, selection.source ?? 'Command Re-roll', selection.miracleValue);
      if (value !== undefined) selection.report(value);
      if (value === undefined || selection.source !== 'Fates in Flux') break;
      remaining = remaining.filter(option => option.index !== selection.index);
    }
    return dice;
  };
  const hitRolls = hitThreshold === null ? [] : Array.from({ length: attacks }, (_, index) => rollStage('hit', index));
  const succeedsOnHit = (die: number) => die !== abilities.blockedHitRoll &&
    (!indirectShooting || die >= minimumHit) && (snapHit ? die >= snapHit : die >= criticalHit || die >= minimumHit && die + hitBonus >= hitThreshold!);
  const hitRerolls: IndexedReroll[] = [];
  const effectiveHit = hitThreshold === null ? undefined : snapHit ||
    Math.min(7, Math.max(minimumHit, hitThreshold - hitBonus));
  const displayedHitCritical = snapHit ? undefined : Math.max(indirectShooting ? minimumHit : 2, successfulCriticalHit ?? criticalHit);
  const automaticOnesChoice = (kind: 'hit' | 'wound', source: string | undefined, dice: number[],
    threshold: number, critical: number | undefined, succeeds: (die: number) => boolean) => {
    if (!source || !chooseAutomaticOnes) return;
    const eligible = dice.flatMap((value, index) => value === 1 && !succeeds(value) ? [{ index, value, failed: true }] : []);
    if (eligible.length) return chooseAutomaticOnes(kind, source, eligible, { rolls: dice, threshold, critical, successes: dice.map(succeeds) });
  };
  const mandatoryHitOnes = rerollSources.hitOnes === 'Rod of Office' || rerollSources.hitOnes === 'Impetuous Fervour';
  const nativeHit = !snapHit && !indirectShooting && rerollHitOnes && (!rerollHits || mandatoryHitOnes)
    ? automaticOnesChoice('hit', rerollSources.hitOnes, hitRolls, effectiveHit ?? 7, displayedHitCritical, succeedsOnHit) : undefined;
  const automaticHits = hitRolls.map((die, index) => {
    // Snap Shooting (15.09) and Indirect Shooting (10.07) forbid hit rerolls.
    if (snapHit || indirectShooting || succeedsOnHit(die) ||
        !(rerollHits || rerollHitOnes && die === 1) && (!singleHitReroll || hitRerolls.length > 0)) return die;
    if (die === 1 && nativeHit && !nativeHit.indices.includes(index) && !mandatoryHitOnes) return die;
    substitutedHits.delete(index);
    const miracleValue = die === 1 && nativeHit?.miracle?.index === index ? nativeHit.miracle.value : undefined;
    const value = roll(miracleValue === undefined ? undefined : () => miracleValue);
    if (miracleValue !== undefined) substitutedHits.add(index);
    const source = die === 1 && (nativeHit || mandatoryHitOnes) ? rerollSources.hitOnes : rerollSources.hit ??
      (die === 1 ? rerollSources.hitOnes : undefined) ?? rerollSources.single;
    hitRerolls.push(source ? { index, value, source } : { index, value });
    return value;
  });
  const resolvedHits = optionalReroll('hit', automaticHits, substitutedHits, hitRerolls, succeedsOnHit,
    effectiveHit ?? 7, displayedHitCritical)
    .map((die, index) => substitutedHits.has(index) ? die : changeRoll?.('hit', die) ?? die);
  const criticalHits = snapHit ? 0 : resolvedHits.filter(die => die >= (successfulCriticalHit ?? criticalHit) && succeedsOnHit(die)).length;
  const sustainedRolls = abilities.sustainedHitsD3 ?
    Array.from({ length: criticalHits }, () => Math.ceil(roll(() => rollD6(3)) / 2)) : [];
  const extraHits = abilities.sustainedHitsD3 ? sustainedRolls.reduce((sum, value) => sum + value, 0) :
    criticalHits * (abilities.sustainedHits ?? 0);
  const hitSuccesses = resolvedHits.map(succeedsOnHit);
  const hits = hitThreshold === null ? attacks : hitSuccesses.filter(Boolean).length + (snapHit ? 0 : extraHits);
  let redirectedHits = 0;
  let redirectedCriticalHits = 0;
  if (replaceHit) for (let hit = 0; hit < hits; hit++) {
    if (!replaceHit()) break;
    redirectedHits++;
    if (hit < criticalHits) redirectedCriticalHits++;
  }
  // Only the original critical hits still rolling against this target can auto-wound.
  // Extra Sustained Hits still require a wound roll.
  const eligibleLethalHits = abilities.lethalHits ? criticalHits - redirectedCriticalHits : 0;
  const automaticWounds = eligibleLethalHits ? selectLethalWounds?.(eligibleLethalHits) ?? eligibleLethalHits : 0;
  const requiredWound = woundThreshold(weapon.strength, toughness);
  const woundRolls: number[] = [];
  let criticalHitWoundRolls = 0;
  for (let hit = 0; hit < hits - redirectedHits - automaticWounds; hit++) {
    if (replaceWoundRoll?.(() => Math.max(1, value(weapon.damage) + damageBonus))) continue;
    if (hit < criticalHits - redirectedCriticalHits - automaticWounds) criticalHitWoundRolls++;
    woundRolls.push(rollStage('wound', woundRolls.length));
  }
  const succeeds = (die: number) => die > 1 && (die >= criticalWound || die + woundBonus >= requiredWound);
  const woundRerolls: IndexedReroll[] = [];
  const effectiveWound = Math.min(7, Math.max(2, requiredWound - woundBonus));
  const nativeWound = rerollWoundOnes && (mandatoryWoundOnes || !abilities.twinLinked && !rerollWounds)
    ? automaticOnesChoice('wound', rerollSources.woundOnes, woundRolls, effectiveWound,
      successfulWoundsCritical ? effectiveWound : criticalWound, succeeds) : undefined;
  const automaticWoundRolls = woundRolls.map((die, index) => {
    // In a human Twin-linked pool the full choice precedes any automatic wound rerolls.
    // A second rule cannot reroll dice selected in that window.
    if (abilities.twinLinked && manualTwinLinked && !(mandatoryWoundOnes && die === 1)) return die;
    const lowRoll = die === 1 && rerollWoundOnes ? rerollSources.woundOnes : die === 2 ? rerollSources.woundTwos : undefined;
    if (succeeds(die) || !(abilities.twinLinked || rerollWounds || rerollWoundOnes && die === 1 || lowRoll) &&
        (!singleWoundReroll || woundRerolls.length > 0)) return die;
    if (die === 1 && nativeWound && !nativeWound.indices.includes(index) && !mandatoryWoundOnes) return die;
    substitutedWounds.delete(index);
    const miracleValue = die === 1 && nativeWound?.miracle?.index === index ? nativeWound.miracle.value : undefined;
    const value = roll(miracleValue === undefined ? undefined : () => miracleValue);
    if (miracleValue !== undefined) substitutedWounds.add(index);
    const source = (mandatoryWoundOnes || nativeWound) && die === 1 ? rerollSources.woundOnes : abilities.twinLinked ? 'Twin-linked' : rerollSources.wound ??
      lowRoll ?? rerollSources.single;
    woundRerolls.push(source ? { index, value, source } : { index, value });
    return value;
  });
  const resolvedWounds = optionalReroll('wound', automaticWoundRolls, substitutedWounds, woundRerolls, succeeds, effectiveWound,
    successfulWoundsCritical ? effectiveWound : criticalWound)
    .map((die, index) => substitutedWounds.has(index) ? die : changeRoll?.('wound', die) ?? die);
  const woundSuccesses = resolvedWounds.map(succeeds);
  const wounds = automaticWounds + woundSuccesses.filter(Boolean).length;
  const criticals = resolvedWounds.filter(die => successfulWoundsCritical ? succeeds(die) : die >= criticalWound).length;
  let devastating = abilities.devastatingWounds ? criticals : 0;
  let specialSaves = criticalWoundAp ? criticals - devastating : 0;
  let ordinarySaves = wounds - devastating - specialSaves;
  const onlyCriticalPrecision = abilities.precisionOnCritical && !abilities.precision;
  const criticalPrecisionSaves = { ordinary: 0, special: 0, devastating: 0 };
  if (onlyCriticalPrecision) {
    criticalPrecisionSaves.ordinary = automaticWounds;
    resolvedWounds.slice(0, criticalHitWoundRolls).filter(succeeds).forEach(die => {
      const critical = successfulWoundsCritical || die >= criticalWound;
      if (critical && abilities.devastatingWounds) criticalPrecisionSaves.devastating++;
      else if (critical && criticalWoundAp) criticalPrecisionSaves.special++;
      else criticalPrecisionSaves.ordinary++;
    });
  }
  if (replaceAllocatedAttack) {
    const remaining = (count: number, key: keyof typeof criticalPrecisionSaves) => {
      let kept = 0;
      let keptMarked = 0;
      for (let index = 0; index < count; index++) {
        if (replaceAllocatedAttack(() => Math.max(1, value(weapon.damage) + damageBonus))) continue;
        kept++;
        if (index < criticalPrecisionSaves[key]) keptMarked++;
      }
      criticalPrecisionSaves[key] = keptMarked;
      return kept;
    };
    ordinarySaves = remaining(ordinarySaves, 'ordinary');
    specialSaves = remaining(specialSaves, 'special');
    devastating = remaining(devastating, 'devastating');
  }
  const markedWounds = Object.values(criticalPrecisionSaves).reduce((sum, count) => sum + count, 0);
  const precisionModel = onlyCriticalPrecision ? markedWounds ? criticalPrecisionModel ?? choosePrecision?.(markedWounds) : undefined :
    wounds ? choosePrecision?.(wounds) ?? (precision ? 0 : undefined) : undefined;
  const allocation = targets.map((_, index) => index);
  if (!onlyCriticalPrecision && precisionModel !== undefined && precisionModel > 0) {
    allocation.splice(precisionModel, 1);
    allocation.unshift(precisionModel);
  }
  const saves = (count: number) => Array.from({ length: count }, () => {
    const replacement = miracle?.('save');
    return { die: roll(replacement === undefined ? rollSave : () => replacement), substituted: replacement !== undefined };
  }).sort((a, b) => a.die - b.die);
  const poolSaves = (count: number, marked: number) => [
    ...saves(marked).map(entry => ({ ...entry, precision: true })),
    ...saves(count - marked).map(entry => ({ ...entry, precision: false })),
  ];
  if (redirectAttackDamage) {
    for (let attack = 0; attack < wounds; attack++) redirectAttackDamage(Math.max(1, value(weapon.damage) + damageBonus));
  }
  const savePools = redirectAttackDamage ? [] : [{ count: ordinarySaves, marked: criticalPrecisionSaves.ordinary, ap: weapon.ap },
    { count: specialSaves, marked: criticalPrecisionSaves.special, ap: weapon.ap - criticalWoundAp }];
  if (ordinarySaves && specialSaves && chooseCriticalFirst?.(ordinarySaves, specialSaves)) savePools.reverse();
  const saveRolls: number[] = [];
  const savesByModel: z.infer<typeof saveDetail>[] = [];
  const remainingWounds = targets.map(model => model.remainingWounds);
  const attackAllocations = targets.map(() => 0);
  const damage: { model: number; rolled: number; lost: number }[] = [];
  const feelNoPainRolls: { model: number; rolled: number; threshold: number }[] = [];
  const woundLoss = (model: number, rolled: number, threshold?: number) => {
    if (threshold === undefined) return Math.min(rolled, remainingWounds[model]);
    let lost = 0;
    for (let wound = 0; wound < rolled && lost < remainingWounds[model]; wound++) {
      const rolled = roll(rollSave);
      feelNoPainRolls.push({ model, rolled, threshold });
      if (rolled < threshold) lost++;
    }
    return lost;
  };
  let current = 0;
  let chosenDefender: number | undefined;
  const pick = (fallback: number, saves?: { entries: readonly { die: number }[]; start: number; ap: number }) => {
    if (!chooseDefender) return fallback;
    if (chosenDefender !== undefined && remainingWounds[chosenDefender] > 0) return chosenDefender;
    const live = allocation.filter(index => remainingWounds[index] > 0);
    const bodyguards = live.filter(index => !targets[index].character);
    const group = bodyguards.length ? bodyguards : live;
    // Exhaust the declared group before considering wounds in any other group.
    const allocationGroup = targets[group[0]]?.allocationGroup;
    const currentGroup = allocationGroup === undefined ? group :
      group.filter(index => targets[index].allocationGroup === allocationGroup);
    const wounded = currentGroup.filter(index => remainingWounds[index] < (targets[index].maximumWounds ?? targets[index].remainingWounds));
    const candidates = wounded.length ? wounded : currentGroup;
    if (candidates.length <= 1) {
      chosenDefender = candidates[0];
      return chosenDefender ?? fallback;
    }
    const first = targets[candidates[0]];
    const comparable = saves && candidates.every(index => remainingWounds[index] === 1 &&
      targets[index].save === first.save && targets[index].invulnerable === first.invulnerable);
    const provisionalLosses = comparable && saves ? Math.min(candidates.length, saves.entries.slice(saves.start).filter(({ die }) =>
      die === 1 || die + saves.ap < first.save && die < (first.invulnerable ?? 7)).length) : undefined;
    chosenDefender = chooseDefender(remainingWounds, candidates, provisionalLosses);
    return chosenDefender ?? fallback;
  };
  let allocatedSaves = 0;
  // Normal damage can break the field between two saves in the same attack pool.
  const brokenFields = new Set(targets.flatMap((target, index) => target.shadowfieldBroken ? [index] : []));
  const allocateSaves = ({ count, marked, ap }: typeof savePools[number]) => {
    if (!remainingWounds.some(wounds => wounds > 0)) return;
    const entries = poolSaves(count, marked);
    const start = saveRolls.length;
    saveRolls.push(...entries.map(entry => entry.die));
    for (const [index, entry] of entries.entries()) {
      while (remainingWounds[allocation[current]] === 0) current++;
      const aimed = (entry.precision || !onlyCriticalPrecision) && precisionModel !== undefined && remainingWounds[precisionModel] > 0;
      const model = aimed ? redirectPrecision?.(precisionModel, remainingWounds) ?? precisionModel :
        pick(allocation[current], precisionModel === undefined ? { entries, start: index, ap } : undefined);
      const target = targets[model];
      if (!target) break;
      const protection = allocationProtection?.(model, false);
      const armourSave = target.save - (target.armourSaveBonus ?? 0) -
        Number(!!target.benefitOfCover && !abilities.ignoresCover && (ap < 0 || target.save > 3));
      const situationalSave = !brokenFields.has(model) ? invulnerableOnAllocation?.(model, Math.min(armourSave - ap, target.invulnerable ?? 7)) : undefined;
      const invulnerable = brokenFields.has(model) ? 7 : Math.min(target.invulnerable ?? 7, situationalSave ?? 7);
      const saveRerollsForbidden = targets.some((member, index) =>
        member.shadowfield && !brokenFields.has(index) && remainingWounds[index] > 0 && (member.invulnerable ?? 7) < 7);
      const saves = (die: number) => (entry.substituted && target.miracleSaveSucceeds === true) ||
        die !== 1 && (die + ap >= armourSave || die >= invulnerable);
      const requiredSave = Math.min(7, Math.max(2, Math.min(armourSave - ap, invulnerable)));
      const freeReroll = !saveRerollsForbidden && !brokenFields.has(model) && entry.die === 1 && (target.invulnerable !== undefined || situationalSave !== undefined) &&
        invulnerable <= Math.max(2, armourSave - ap) ? target.invulnerableRerollOnes : undefined;
      const reroll = freeReroll || saveRerollsForbidden ? undefined : commandReroll?.('save',
        [{ index: 0, value: entry.die, failed: !saves(entry.die) }], model,
        { rolls: saveRolls.slice(start), threshold: requiredSave, ap, index });
      const replacement = reroll?.index === 0 ? reroll.miracleValue : undefined;
      const savedDie = freeReroll || reroll?.index === 0 ? roll(replacement === undefined ? rollSave : () => replacement) : entry.die;
      if (freeReroll || reroll?.index === 0) entry.substituted = replacement !== undefined;
      if (reroll && reroll.index === 0) reroll.report(savedDie);
      const die = entry.substituted ? savedDie : changeRoll?.('save', savedDie, model) ?? savedDie;
      saveRolls[start + index] = die;
      savesByModel.push({ model, original: entry.die, final: die, threshold: requiredSave, ap, saved: saves(die),
        reroll: freeReroll || reroll?.index === 0 ? savedDie : undefined,
        ...(freeReroll ? { rerollSource: freeReroll } : reroll?.index === 0 ? { rerollSource: reroll.source ?? 'Command Re-roll' } : {}) });
      allocatedSaves++;
      attackAllocations[model]++;
      if (saves(die)) continue;
      // Core FAQ 02.02.06: allocated-attack Damage 0 is decided after the
      // final failed save, including any re-roll/replacement. A successful
      // save neither offers nor spends this protection.
      const failedSave = { rolls: [die], threshold: requiredSave, ap, index };
      const rolled = preventDamage?.(model, remainingWounds, failedSave) || preventFailedSaveDamage?.(model, failedSave) ?
        0 : attackDamage(model, true);
      const lost = woundLoss(model, rolled, Math.min(protection ?? 7, target.feelNoPain ?? 7) === 7 ?
        undefined : Math.min(protection ?? 7, target.feelNoPain ?? 7));
      remainingWounds[model] -= lost;
      if (lost > 0 && target.shadowfield) brokenFields.add(model);
      damage.push({ model, rolled, lost });
      if (lost) onDamageLoss?.(model, lost, remainingWounds);
      if (remainingWounds[model] === 0 && model === allocation[current]) current++;
    }
  };
  for (const pool of savePools) allocateSaves(pool);
  const mortalDamage: typeof damage = [];
  const devastatingHits = redirectAttackDamage ? 0 : devastating;
  let limitedDevastatingLoss = 0;
  let cancelledDevastating = 0;
  for (let i = 0; i < devastatingHits + wounds * mortalPerWound; i++) {
    if (i < devastatingHits && abilities.devastatingWoundsLimit !== undefined &&
        limitedDevastatingLoss >= abilities.devastatingWoundsLimit) {
      cancelledDevastating = devastatingHits - i;
      const marked = Math.max(0, criticalPrecisionSaves.devastating - i);
      allocateSaves({ count: cancelledDevastating, marked, ap: weapon.ap - criticalWoundAp });
      i = devastatingHits - 1;
      continue;
    }
    let model = -1, priority = Infinity;
    targets.forEach((target, index) => {
      if (!remainingWounds[index]) return;
      const rank = Number(!!target.character) * 2 + Number(remainingWounds[index] >= (target.maximumWounds ?? target.remainingWounds));
      if (rank < priority) { model = index; priority = rank; }
    });
    if (precisionModel !== undefined && remainingWounds[precisionModel] > 0 &&
        (!onlyCriticalPrecision || i < criticalPrecisionSaves.devastating)) {
      model = i < devastating ? redirectPrecision?.(precisionModel, remainingWounds) ?? precisionModel : precisionModel;
    }
    else model = pick(model);
    if (model === -1) break;
    if (i < devastatingHits) attackAllocations[model]++;
    const rolled = i < devastatingHits ? preventDamage?.(model, remainingWounds) ? 0 : attackDamage(model, false) : 1;
    const originalProtection = targets[model].mortalFeelNoPain ?? targets[model].feelNoPain;
    let lost = 0;
    if (afterMortalLoss) {
      for (let wound = 0; wound < rolled && remainingWounds[model] > 0; wound++) {
        const protection = Math.min(mortalProtection?.(model, remainingWounds) ?? 7, allocationProtection?.(model, true) ?? 7,
          originalProtection ?? 7);
        const woundLost = woundLoss(model, 1, protection < 7 ? protection : undefined);
        if (!woundLost) continue;
        remainingWounds[model]--;
        lost++;
        afterMortalLoss(model, remainingWounds);
      }
    } else {
      const protection = Math.min(mortalProtection?.(model, remainingWounds) ?? 7, allocationProtection?.(model, true) ?? 7,
        originalProtection ?? 7);
      lost = woundLoss(model, rolled, protection < 7 ? protection : undefined);
      remainingWounds[model] -= lost;
    }
    mortalDamage.push({ model, rolled, lost });
    if (lost) onDamageLoss?.(model, lost, remainingWounds);
    if (i < devastatingHits && abilities.devastatingWoundsLimit !== undefined) limitedDevastatingLoss += lost;
  }
  return { attackCounts, hitRolls, hits, woundRolls, wounds, saveRolls, allocatedSaves, attackAllocations, damage, remainingWounds, feelNoPainRolls,
    automaticWounds, extraHits, hitRerolls, woundRerolls, mortalDamage, attackDice, damageDice, effectiveHit, effectiveWound,
    hitCritical: displayedHitCritical, woundCritical: successfulWoundsCritical ? effectiveWound : criticalWound,
    savesByModel, resolvedHits, resolvedWounds, hitSuccesses, woundSuccesses, sustainedRolls,
    devastatingWounds: devastating - cancelledDevastating, limitedDevastatingLoss };
}
