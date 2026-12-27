import { harassmentSwarmApplies } from '@techlab/protocol';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useGameError } from './game-errors';
import { createPortal } from 'react-dom';
import { gscCultDemagogueApplies, gscIndustrialisedDestruction, integratedTacticsTargetIssue, integratedTacticsExternalTargetIssue, loneOperativeDistance, loneOperativeTargetIssue } from '@techlab/protocol';
import { duplicateWeaponAbilityOptions, type DuplicateWeaponChoice, activePostShotEffects, closestAttackRuleOption, commanderModeApplies, dreadAbilityApplies, fightEmpowermentActive, fightEmpowermentAttackBonus, hasModelRule, hyperAdaptationEffects, infernalAegisApplies, khorneMeleeBlessings, manualPainAttackOptions, manualPainEffects, meleeChargeEffects, postShotImpactRules, postShotSupportApplies, raiderBladeAttackBonus, raiderPassengerCount, righteousFuryActive, spiritMarkApplies, treasonOfTzeentchApplies, tremorCannon, warDogAuraApplies, wreathedInShadowsIssue } from '@techlab/protocol';
import { BoardDecision, DecisionPrompt } from './decision-prompt';
import { righteousRageOption, triptychModifierNames, triptychOfJudgementApplies } from '@techlab/protocol';
import { armyOfFaithBearer } from '@techlab/protocol';
import { drukhariDetachmentBearer } from '@techlab/protocol';
import { AttackReport } from './attack-dice';
import { psychicSkillModifierNames, psychicHitModifierNames, salvoesSkillModifierNames, salvoesHitModifierNames, type SalvoesIgnore, type PsychicIgnore, blackCrusadeWoundsRemaining, remainingOneShotCopies, epicChallengeActive, extendedMeleeTarget, fightOnDeathParticipants, mortalThrallsAlly, rosterStratagemActive } from '@techlab/protocol';
import type { AttackPair } from './attack-arrows';
import { playerLabel } from './player-label';
import { acceleratedWeaponSkill, activeAttackAbility, activeDanceOfDeath, activeEversorOverkill, activeKastelanProtocol, ammoRuntsRule, attackAbilityKey, attackAbilityOptions, canActAsFighter, canFightAircraft, closeQuartersFireRule, closeQuartersNoBlastIssue, coldAndCalculatingOptions, crushAllMeleeTarget, daemonicPatronsUnit, helbruteFrenzyOptions, huntedUnitEffects, legacyDemolisherFire, rangedEngagementIssue,
  linkedFireSpotters, normalizeKeyword, novaChargeAvailable, plasmaWarheadOption, rapturousBlowsActive, rapturousBlowsOption, resourceTransmutationAvailable, righteousRepugnanceOption, salvusRangeBonus, servoSentryWeapon, unitPsychicActive,
  weaponModeApplies, weaponModeNames, weaponModeOptions } from '@techlab/protocol';
import { activeDarkPact, activeFightOnDeath, activeProximityShot, advanceFor, assassinPoisonWeapon, automaticWeaponAbilities, boardModelProfile, canShootAfterRetreat, closeQuartersShootingIssue, cpTurn, currentFightMovement, darkPactOptions, distanceToUnit, fallBackFor, fightOnDeathName, fightOrder, firingDeckSelections, hasKeyword, inMeleeRange, missionTacticsPrecision, thrillSeekersTargetIssue, unitActionPermissions, unitStartedAction,
  miracleOptions, painAttackOptions, painEmpowered, painUnitRule, resolveAttackPool, stratagemBlockedByBattleShock, supportsAutomaticMelee, supportsAutomaticShooting, unitRangedAssault, type Command, type Seat, type Snapshot } from '@techlab/protocol';
import { activeBondsmanGrant, alternativeWeaponProfileGroup, attackBoostWeaponGrant, canDeclareOverwatch, darkPactParticipants, manualFightTargetUnits, manualOverwatchTargets, manualOverwatchWeaponCanTarget, manualShootingShooters, proximityShotUsesSourceOnly, rosterStratagemAttackTargetIssue,
  overwatchBlocked, overwatchTargetProtection, pendingAttackStratagemOptions, postShotImpactNeedsWeapon, smokescreenCoverSources, stratagemTargetAvailable, visibleToShooter, weaponTargetIssue } from '@techlab/protocol';
import { activeMovementRepairRules, availableOverwatchAbilities, brutalExampleCasualties, brutalExampleCasualtyLabel, lionAuraApplies, matriarchAuraApplies, movementPhaseKey, overwatchAbilityRules, stratagemDiscounts, tauAttackGuidance, timedEnemyMarkModifiers, unitBelowHalfStrength } from '@techlab/protocol';
import { activeFightStance, activeMomentShackle, activePlague, attackDemiseRules, branchingFatesSource, commandRerollOffers, deadlyDemiseValue, manualAttackRerollStages, manualDefenceOptions, manualWatcherOption, independentlySelectableRangedProfile, nazdregKnowWotzApplies, piousFervourBonus, piousFervourDecision, psychicBarrierActive, psychicMarkActive, repulsorGridApplies, selectedShootingUnit, sporeWaveMortar } from '@techlab/protocol';
import { manualAdeptOmnissiahOptions } from '@techlab/protocol';
import { fightGeometryModels, sightGeometry } from '@techlab/protocol';

const miracleAttackKinds = ['hit', 'wound', 'damage'] as const;
const painAttackModes = ['empower', 'lethal', 'sustained', 'controlled', 'hazardous'] as const;
const unitOf = (id: string) => id.split('-').slice(0, 2).join('-');
const postShotCombatNotes = new Map([
  ['cover', 'без Benefit of Cover'], ['ap', 'AP улучшен на 1'], ['wound-reroll', 'переброс Wound'], ['hit-reroll', 'переброс Hit'],
  ['hit-ones', 'переброс Hit 1'], ['hit-bonus', '+1 к Hit'], ['hit-and-wound', '+1 к Hit и Wound'], ['critical-hit', 'Critical Hit на 5+'],
  ['strength', '+1 к Strength'], ['lethal', 'Lethal Hits'], ['critical-wound-ap', '+1 AP при Critical Wound'],
]);
const timedMarkCombatNotes = new Map([
  ['denyCover', 'без Benefit of Cover'], ['power', '+1 к Strength и Damage, AP улучшен на 1'], ['damage', '+1 к Damage'], ['toughness', '−1 к Toughness'],
  ['hit', '+1 к Hit'], ['woundBonus', '+1 к Wound'], ['hitOnes', 'переброс Hit 1'], ['woundOnes', 'переброс Wound 1'],
  ['hitAndWoundRerolls', 'переброс Hit и Wound'], ['outgoingHit', '−1 к Hit'], ['outgoingWound', '−1 к Wound'],
  ['weaponSkill', 'ухудшение Weapon Skill на 1'], ['attackPenalty', '−1 Attacks у основного оружия'], ['lethal', 'Lethal Hits'],
  ['blightBombardment', 'переброс Hit 1, полный переброс Hit для Blast'], ['forgefather', '+2 к Strength для Melta и Torrent'],
  ['overlappingDestruction', 'Blast 1 для Heavy Bolter'],
  ['devastating', 'Devastating Wounds'], ['pulsaRokkit', 'AP улучшен на 1, Lethal Hits'], ['specialOptics', '+6″ к обнаружению'],
]);
type OverwatchChoice = { key: string; label: string; cost: number; ability?: keyof typeof overwatchAbilityRules; casualty?: string; discount?: string };
const coldCalculationLabels = { lethal: 'Lethal Hits · Monster / Vehicle', sustained: 'Sustained Hits 1 · прочие цели',
  both: 'Оба эффекта · Tactical Doctrine' };

export function ShotResult({ shot }: { shot: NonNullable<Snapshot['lastShot']> }) {
  if (shot.dicePools?.length) return <details>
    <summary>{shot.weapon} → {shot.target} · потеряно ран {shot.losses.reduce((sum, loss) => sum + loss.wounds, 0)}</summary>
    <AttackReport shot={shot} />
  </details>;
  const rerolls = new Map(shot.woundRerolls?.map(roll => [roll.index, roll.value]));
  const hitRerolls = new Map(shot.hitRerolls?.map(roll => [roll.index, roll.value]));
  return <details>
    <summary>{shot.weapon} → {shot.target} · потеряно ран {shot.losses.reduce((sum, loss) => sum + loss.wounds, 0)}</summary>
    {!!shot.declarations?.length &&
      (new Set(shot.declarations.map(entry => entry.targetId)).size > 1 || shot.declarations.some(entry => entry.hitModifier || entry.passenger || entry.copies)) && <ul>
      {shot.declarations.map(entry => <li key={entry.attacker + ':' + (entry.passenger ?? '') + ':' + entry.weapon + ':' + entry.targetId}>
        {entry.weapon}{entry.attacks ? ' ×' + entry.attacks : ''} ({entry.attacker}) → {entry.target} ({entry.targetId})
        {entry.copies && ' · экземпляров: ' + entry.copies}
        {entry.passenger && ' · Firing Deck · ' + entry.passenger}
        {!!entry.hitModifier && ' · попадание ' + (entry.hitModifier > 0 ? '+' : '') + entry.hitModifier}
      </li>)}
    </ul>}
    <p>{shot.attacker} · попадания: {shot.hitRolls.map((die, index) =>
      hitRerolls.has(index) ? die + ' → ' + hitRerolls.get(index) : die).join(', ') || '—'}
      {shot.automaticHits !== undefined && ' · автоматические попадания: ' + shot.automaticHits}
      {!!shot.extraHits && ' · дополнительные попадания: ' + shot.extraHits}</p>
    {(!!shot.bonusAttacks || !!shot.bonusDamage) && <p>
      {!!shot.bonusAttacks && (shot.bonusAttacks < 0 ? 'Модификатор атак: ' : 'Дополнительные атаки: ') + shot.bonusAttacks + ' '}
      {!!shot.bonusDamage && 'Суммарный бонус к урону: +' + shot.bonusDamage}
    </p>}
    <p>Ранение: {shot.woundRolls.map((die, index) => rerolls.has(index) ? die + ' → ' + rerolls.get(index) : die).join(', ') || '—'}
      {!!shot.automaticWounds && ' · автоматические ранения: ' + shot.automaticWounds}
      {!!shot.mortalWounds && ' · смертельные ранения: ' + shot.mortalWounds}
      {' · спасброски: '}{shot.saveRolls.join(', ') || '—'}</p>
    {!!shot.miracles?.length && <p>Miracle Dice · {shot.miracles.map(({ kind, value }) => kind + ' ' + value).join(', ')}</p>}
    {!!shot.feelNoPainRolls?.length && <p>Feel No Pain · {shot.feelNoPainRolls.map(({ id, rolled, threshold }) =>
      `${id} ${rolled} (${threshold}+)`).join(', ')}</p>}
  </details>;
}

type MapAttack = { attacker: string; target: string; firingDeck?: boolean };
type AttackOrder = NonNullable<Extract<Command['action'], { type: 'proposeShot' }>['attackOrder']>;
type ProfileOrder = { id: string; name: string; copies: number; members: AttackOrder };
type TargetOrder = { id: string; name: string; profiles: ProfileOrder[] };

function moveItem<T>(items: T[], index: number, direction: -1 | 1) {
  const next = [...items];
  [next[index], next[index + direction]] = [next[index + direction], next[index]];
  return next;
}

function AttackSettings({ open, children }: { open: boolean; children: ReactNode }) {
  return open ? <DecisionPrompt portal title="Настройки расчёта атаки">{children}</DecisionPrompt> : children;
}

function AutoAddMapAttack({ add }: { add: () => void }) {
  useEffect(() => { add(); }, [add]);
  return null;
}

function PublishAttackDraft({ pairs, publish }: { pairs: AttackPair[]; publish: (pairs: AttackPair[]) => void }) {
  const key = JSON.stringify(pairs);
  useEffect(() => {
    publish(JSON.parse(key) as AttackPair[]);
    return () => publish([]);
  }, [key, publish]);
  return null;
}

type TriptychModifier = typeof triptychModifierNames[number];

function TriptychChoice({ selected, select }: { selected: TriptychModifier[]; select: (modifiers: TriptychModifier[]) => void }) {
  return <details>
    <summary>Triptych of Judgement</summary>
    <button type="button" onClick={() => select([...triptychModifierNames])}>Ignore all modifiers</button>
    <button type="button" onClick={() => select([])}>Keep all modifiers</button>
    {triptychModifierNames.map(modifier => <label key={modifier}>
      <input type="checkbox" checked={selected.includes(modifier)} onChange={event =>
        select(event.target.checked ? [...selected, modifier] : selected.filter(entry => entry !== modifier))} />
      {modifier}
    </label>)}
  </details>;
}

function RighteousRageDice({ dice, selected, select }: {
  dice: { id: number; value: number }[];
  selected: number[];
  select: (ids: number[]) => void;
}) {
  if (!dice.length) return null;
  return <fieldset><legend>Righteous Rage</legend>
    {dice.map(die => <label key={die.id}><input type="checkbox" checked={selected.includes(die.id)}
      disabled={selected.length >= 3 && !selected.includes(die.id)}
      onChange={event => select(event.target.checked ? [...selected, die.id] : selected.filter(id => id !== die.id))} />
      Miracle Die {die.value}
    </label>)}
  </fieldset>;
}

export function Shooting({ snapshot, me, connected, act, mapAttackRequest, overwatchRequest, patronSelection, onPatronSelection, onAttackDraft }: {
  snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void;
  mapAttackRequest?: MapAttack;
  overwatchRequest?: { attacker: string; option: string };
  onAttackDraft: (pairs: AttackPair[]) => void;
  patronSelection?: string; onPatronSelection: (unit?: string) => void;
}) {
  const formId = useId();
  const [picker, setPicker] = useState<MapAttack>();
  const [pickerIndirect, setPickerIndirect] = useState<boolean>();
  const [pickedProfiles, setPickedProfiles] = useState<string[]>([]);
  const [unitMeleeProfiles, setUnitMeleeProfiles] = useState<Record<string, string>>();
  const [mapDraft, setMapDraft] = useState(false);
  const [mapTokenTargets, setMapTokenTargets] = useState<Record<string, string>>({});
  const [attackOrder, setAttackOrder] = useState<TargetOrder[]>();
  const orderSubmit = useRef<HTMLButtonElement>(null);
  const [settings, setSettings] = useState(false);
  const [selectedWeapon, setSelected] = useState<string>();
  const [target, setTarget] = useState('');
  const [additional, setAdditional] = useState<string[]>([]);
  const [psychicIgnores, setPsychicIgnores] = useState<Record<string, PsychicIgnore>>({});
  const [salvoesIgnores, setSalvoesIgnores] = useState<Record<string, SalvoesIgnore | undefined>>({});
  const [weaponCounts, setWeaponCounts] = useState<Record<string, number>>({});
  const [weaponTargets, setWeaponTargets] = useState<Record<string, string>>({});
  const [splitAllocations, setSplitAllocations] = useState<Record<string, Record<string, number>>>({});
  const [indirect, setIndirect] = useState(false);
  const [spotters, setSpotters] = useState<Record<string, string>>({});
  const [precisionTargets, setPrecisionTargets] = useState<Record<string, string>>({});
  const [allocatePrecision, setAllocatePrecision] = useState(false);
  const [offerCommandReroll, setOfferCommandReroll] = useState(true);
  const [miracleAttack, setMiracleAttack] = useState('');
  const [painAttack, setPainAttack] = useState<typeof painAttackModes[number]>();
  const [makePact, setMakePact] = useState(false);
  const [invokeContract, setInvokeContract] = useState(false);
  const [unholyBloodshed, setUnholyBloodshed] = useState(false);
  const [selectedAttackAbilities, setSelectedAttackAbilities] = useState<string[]>([]);
  const [attackAbilityTargets, setAttackAbilityTargets] = useState<Record<string, string>>({});
  const [novaChargeSelection, setNovaChargeSelection] = useState<string>();
  const [transmuteSource, setTransmuteSource] = useState<string>();
  const [vahlMiracle, setVahlMiracle] = useState<number>();
  const [palatineMiracle, setPalatineMiracle] = useState<number>();
  const [rageMiracles, setRageMiracles] = useState<number[]>([]);
  const [triptych, setTriptych] = useState<TriptychModifier[]>([]);
  const [calculationChoice, setCalculationChoice] = useState('');
  const [warheadSource, setWarheadSource] = useState<string>();
  const [weaponModes, setWeaponModes] = useState<Record<string, keyof typeof weaponModeNames | undefined>>({});
  const [duplicateWeaponModes, setDuplicateWeaponModes] = useState<Record<string, DuplicateWeaponChoice>>({});
  const [extraWeaponModes, setExtraWeaponModes] = useState<Record<string, keyof typeof weaponModeNames | undefined>>({});
  const [closeQuarters, setCloseQuarters] = useState<Record<string, { noBlast?: true; ignoreModifiers?: true }>>({});
  const [confirmedNearest, setConfirmedNearest] = useState<Record<string, boolean>>({});
  const [smokeCover, setSmokeCover] = useState<Record<string, string>>({});
  const [overwatchSelection, setOverwatchSelection] = useState(overwatchRequest?.option ?? '');
  const shootingPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = shootingPanel.current;
    if (!overwatchRequest || !panel) return;
    const settingsPanel = panel.closest<HTMLDetailsElement>('.map-action-panel');
    if (settingsPanel) settingsPanel.open = true;
    panel.scrollIntoView({ block: 'start' });
    panel.querySelector('select')?.focus({ preventScroll: true });
  }, [overwatchRequest]);
  useEffect(() => {
    if (!mapAttackRequest) return;
    setAttackOrder(undefined);
    setSettings(false);
    setPickedProfiles([]);
    setUnitMeleeProfiles(undefined);
    setPickerIndirect(undefined);
    setPicker(mapAttackRequest);
  }, [mapAttackRequest]);
  const reaction = activeProximityShot(snapshot, me);
  const sentryDuringIngress = reaction?.rule === 'Servo-sentry' &&
    snapshot.pending?.type === 'transition' && snapshot.pending.reaction === me;
  const overwatch = !reaction && canDeclareOverwatch(snapshot, me);
  const sentry = reaction?.rule === 'Servo-sentry';
  const fieryVengeance = reaction?.rule === 'Fiery Vengeance';
  const deathFight = !!snapshot.fightOnDeath?.length;
  if (!snapshot.firstPlayer || helbruteFrenzyOptions(snapshot).length || (!reaction && !overwatch && !snapshot.manualOverwatch && !deathFight && snapshot.phase !== 2 && snapshot.phase !== 4)) return null;
  const melee = !reaction && snapshot.phase === 4 || deathFight;
  const deathFighters = activeFightOnDeath(snapshot, me);
  const fightMovement = currentFightMovement(snapshot);
  if (fightMovement && !deathFight) return null;
  const fight = melee && !deathFight ? fightOrder(snapshot) : undefined;
  const live = (snapshot.models ?? []).filter(model => model.position && model.wounds > 0);
  const overwatchChoices = (id: string) => {
    const choices: OverwatchChoice[] = [];
    if (snapshot.overwatchTargets?.[unitOf(id)] === movementPhaseKey(snapshot)) return choices;
    const cp = snapshot.scores?.[me]?.cp ?? 0;
    if (snapshot.overwatchTurn !== cpTurn(snapshot)) {
      if (cp >= 1) choices.push({ key: 'regular', label: 'Fire Overwatch', cost: 1 });
      for (const [discount, source] of stratagemDiscounts(snapshot, me, id, 'fireOverwatch')) {
        choices.push({ key: 'discount:' + discount, label: 'Fire Overwatch · ' + source.name, cost: 0, discount });
      }
    }
    for (const ability of availableOverwatchAbilities(snapshot, me, id)) {
      const { name, cost } = overwatchAbilityRules[ability];
      if (cost > cp) continue;
      if (ability === 'brutalExample') {
        for (const casualty of brutalExampleCasualties(snapshot, me, id)) if (casualty.id !== id) {
          choices.push({ key: ability + ':' + casualty.id, label: name + ' · ' + brutalExampleCasualtyLabel(snapshot, casualty), cost, ability, casualty: casualty.id });
        }
      } else choices.push({ key: ability, label: name, cost, ability });
    }
    return choices;
  };
  const deathParticipants = deathFight ? new Set(fightOnDeathParticipants(snapshot, me)) : undefined;
  const candidates = deathParticipants ? (snapshot.models ?? []).filter(model => deathParticipants.has(model.id)) : melee ?
    (snapshot.models ?? []).filter(model => model.position && canActAsFighter(snapshot, model)) :
      reaction && ['Death Befitting An Officer', 'Final Duty'].includes(reaction.rule)
        ? (snapshot.models ?? []).filter(model => model.id === reaction.source && model.position) : live;
  const overwatchEligible = (id: string) => {
    if (!stratagemTargetAvailable(snapshot, id) || overwatchBlocked(snapshot, id) || !overwatchChoices(id).length) return false;
    const members = live.filter(member => unitOf(member.id) === unitOf(id));
    return !stratagemBlockedByBattleShock(snapshot, members) &&
      !members.some(member => hasKeyword(member.keywords, 'TITANIC') || inMeleeRange(member, live));
  };
  const selectedUnit = !melee && !overwatch && !reaction ? selectedShootingUnit(snapshot) : undefined;
  const choices = candidates.filter(model => model.owner === me && (!selectedUnit || unitOf(model.id) === selectedUnit) && (!overwatch || overwatchEligible(model.id)) &&
    (!reaction || unitOf(model.id) === reaction.unit) &&
    (!(sentry || fieryVengeance) || model.id === reaction.source) &&
    (melee || !fallBackFor(snapshot, model.id) || canShootAfterRetreat(snapshot, model)) &&
    (melee || !unitStartedAction(snapshot, model.id) || unitActionPermissions(snapshot, model.id).shooting) &&
    (melee || snapshot.firingDeckLocked?.[unitOf(model.id)] !== cpTurn(snapshot)) &&
    (!melee || deathFight || fight?.selectable.some(unit => unit.id === unitOf(model.id)))).flatMap(model => {
    const used = !melee && !reaction && snapshot.shooting?.turn === snapshot.round * 2 + me &&
      snapshot.shooting.used.some(key => unitOf(key) === unitOf(model.id));
    if (used) return [];
    const deck = firingDeckSelections(snapshot, me, model.id);
    const weapons = [...(boardModelProfile(snapshot, model)?.weapons ?? []).map((weapon, index) => ({ weapon, index, passenger: undefined as string | undefined, cost: 0 })),
      ...(!overwatch ? deck.weapons.map(entry => ({ weapon: entry.weapon, index: entry.index, passenger: entry.model.id, cost: entry.cost })) : [])];
    const seenIndependentProfiles = new Set<string>();
    return weapons.flatMap(({ weapon: fullWeapon, index, passenger, cost }) => {
      let weapon = fullWeapon;
      if (!passenger && independentlySelectableRangedProfile(model, weapon)) {
        const name = normalizeKeyword(weapon.name);
        if (seenIndependentProfiles.has(name)) return [];
        seenIndependentProfiles.add(name);
      }
      if (sentry && (passenger || !servoSentryWeapon(weapon.name))) return [];
      const id = model.id + ':' + (passenger ? 'deck:' + passenger + ':' : '') + index;
      const abilities = automaticWeaponAbilities(weapon);
      if (abilities?.oneShot) weapon = { ...weapon, count: remainingOneShotCopies(snapshot, id, weapon.count) };
      const blockedByAdvance = !melee && advanceFor(snapshot, model.id) && !abilities?.assault &&
        !canShootAfterRetreat(snapshot, model) && !unitRangedAssault(snapshot, model) &&
        (passenger || reaction || overwatch || !weaponModeOptions(snapshot, me, model.id, false)
          .some(option => option.existing ? option.existing === 'assault' : option.modes.includes('assault')));
      const blockedByEngagement = !melee && closeQuartersShootingIssue(snapshot, model, !!abilities?.closeQuarters, false);
      return !weapon.count || blockedByAdvance || blockedByEngagement || snapshot.spentWeapons?.includes(id) ||
        !(melee ? supportsAutomaticMelee(weapon) : supportsAutomaticShooting(weapon)) ? [] :
        [{ label: model.name + ' · ' + model.id + ' · ' + weapon.name + (passenger ? ' · Firing Deck ' + passenger : ''), id, weapon,
          attacker: model.id, index, model, range: weapon.range === null ? null : weapon.range +
            6 * Number(unitPsychicActive(snapshot, model.id, 'Thunderous Force')) + (overwatch || reaction ? 0 : salvusRangeBonus(snapshot, model)),
          passenger, deckLimit: deck.limit, cost,
          indirect: !!abilities?.indirectFire || activeAttackAbility(snapshot, model.id, 'Warp Rift Firepower'),
          closeQuarters: !!abilities?.closeQuarters, blast: !!abilities?.blast, extraAttacks: !!abilities?.extraAttacks,
          precision: !!automaticWeaponAbilities(weapon)?.precision || melee &&
            (epicChallengeActive(snapshot, model.id) || rosterStratagemActive(snapshot, 'Assassin Beasts', model.id) ||
              rosterStratagemActive(snapshot, 'Honour Is for Fools', model.id)),
          splits: melee && (!abilities?.extraAttacks || weapon.count === 1) && typeof weapon.attacks === 'number' ?
            weapon.attacks + fightEmpowermentAttackBonus(snapshot, model.id, weapon) + raiderBladeAttackBonus(snapshot, model.id, weapon) +
            meleeChargeEffects(snapshot, model, weapon).reduce((bonus, effect) => bonus + (effect.attacks ?? 0), 0) : 0 }];
    });
  });
  const duplicateOptionsFor = (entry: typeof choices[number]) =>
    duplicateWeaponAbilityOptions(entry.weapon,
      !melee && warDogAuraApplies(snapshot, entry.model, 'Offerings for the Dark Gods') ? [1] : []);
  const duplicateFor = (entry: typeof choices[number]): DuplicateWeaponChoice | undefined => {
    const current = duplicateWeaponModes[entry.id];
    if (!current) return;
    const options = duplicateOptionsFor(entry);
    const sustained = current.sustained !== undefined && options.sustained.length > 1 &&
      options.sustained.includes(current.sustained) ? current.sustained : undefined;
    const anti = current.anti && options.anti.size > 1 && options.anti.has(current.anti) ? current.anti : undefined;
    if (sustained !== undefined || anti !== undefined) return { sustained, anti };
  };
  const duplicateFields = (entry: typeof choices[number]) => {
    const options = duplicateOptionsFor(entry);
    if (options.sustained.length < 2 && options.anti.size < 2) return null;
    const current = duplicateFor(entry);
    return <fieldset><legend>Дублирующиеся свойства · {entry.weapon.name}</legend>
      {options.sustained.length > 1 && <label>Sustained Hits <select aria-label="Sustained Hits" value={current?.sustained ?? ''}
        onChange={event => {
          const value = options.sustained.find(option => String(option) === event.target.value);
          setDuplicateWeaponModes(previous => ({ ...previous, [entry.id]: { ...previous[entry.id], sustained: value } }));
        }}>
        <option value="">Автовыбор</option>
        {options.sustained.map(value => <option key={value} value={value}>Sustained Hits {value}</option>)}
      </select></label>}
      {options.anti.size > 1 && <label>Anti <select aria-label="Anti" value={current?.anti ?? ''}
        onChange={event => {
          const value = event.target.value || undefined;
          setDuplicateWeaponModes(previous => ({ ...previous, [entry.id]: { ...previous[entry.id], anti: value } }));
        }}>
        <option value="">Автовыбор</option>
        {[...options.anti].map(([key, option]) => <option key={key} value={key}>Anti-{option.keyword} {option.threshold}+</option>)}
      </select></label>}
    </fieldset>;
  };
  const targetUnits = new Map<string, typeof live>();
  for (const model of live) {
    if (model.owner === me || reaction?.target && unitOf(model.id) !== reaction.target) continue;
    const id = unitOf(model.id);
    const members = targetUnits.get(id);
    if (members) members.push(model);
    else targetUnits.set(id, [model]);
  }
  const targets = [...targetUnits.values()].map(members => members.at(-1)!);
  const radialWeapon = overwatch && overwatchRequest && selectedWeapon === undefined
    ? choices.find(entry => entry.attacker === overwatchRequest.attacker &&
      overwatchChoices(entry.attacker).some(option => option.key === overwatchRequest.option))
      ?? choices.find(entry => unitOf(entry.attacker) === unitOf(overwatchRequest.attacker) &&
        overwatchChoices(entry.attacker).some(option => option.key === overwatchRequest.option))
    : undefined;
  const selected = selectedWeapon ?? radialWeapon?.id ?? '';
  const choice = choices.find(entry => entry.id === selected);
  const overwatchOptions = overwatch && choice ? overwatchChoices(choice.attacker) : [];
  const overwatchChoice = overwatchOptions.find(option => option.key === overwatchSelection) ?? overwatchOptions[0];
  const matchingModes = (left: typeof choices[number], right: typeof choices[number]) => {
    const group = alternativeWeaponProfileGroup(left.weapon);
    if (!left.passenger && independentlySelectableRangedProfile(left.model, left.weapon) &&
        independentlySelectableRangedProfile(right.model, right.weapon)) return false;
    return !!group && left.attacker === right.attacker && left.passenger === right.passenger && group === alternativeWeaponProfileGroup(right.weapon);
  };
  const warhead = choice && !choice.passenger && !melee && !reaction ? plasmaWarheadOption(snapshot, me, choice.attacker) : undefined;
  const mixesSidearms = (left: typeof choices[number], right: typeof choices[number]) =>
    !melee && left.attacker === right.attacker && !left.passenger && !right.passenger &&
    !hasKeyword(left.model.keywords, 'MONSTER', 'VEHICLE') && left.closeQuarters !== right.closeQuarters;
  const compatibleWeapon = (main: typeof choices[number], entry: typeof choices[number]) => !sentry &&
    entry.id !== main.id && entry.attacker !== overwatchChoice?.casualty && unitOf(entry.attacker) === unitOf(main.attacker) &&
    (melee ? !entry.extraAttacks || !main.extraAttacks || !matchingModes(entry, main) :
      !matchingModes(entry, main) || Math.min(entry.weapon.count, main.weapon.count) > 1) &&
    (melee ? entry.attacker !== main.attacker || entry.extraAttacks || main.extraAttacks : !mixesSidearms(main, entry));
  const otherWeapons = choices.filter(entry => choice && compatibleWeapon(choice, entry));
  const extraWeapons = additional.flatMap(id => {
    const entry = otherWeapons.find(weapon => weapon.id === id);
    return entry ? [entry] : [];
  });
  const activeWeaponModes = choice && !overwatch && !reaction && !deathFight ? weaponModeOptions(snapshot, me, choice.attacker, melee).filter(option =>
    [choice, ...extraWeapons].some(entry => !entry.passenger && weaponModeApplies(option, entry.attacker, entry.weapon.name))) : [];
  const selectedWeaponModes = activeWeaponModes.flatMap(option => {
    const mode = weaponModes[option.source];
    const extra = extraWeaponModes[option.source];
    const extraMode = option.allowsExtra && extra && extra !== mode && option.modes.includes(extra) ? extra : undefined;
    return mode && option.modes.includes(mode) && !option.existing ? [{ source: option.source, mode, extraMode }] : [];
  });
  const attackOptions = choice && !overwatch && !reaction && !deathFight ? attackAbilityOptions(snapshot, me, choice.attacker, melee)
    .filter(option => option.rule !== 'Shieldbreaker' || [choice, ...extraWeapons].some(entry => entry.attacker === option.source &&
      !entry.passenger && normalizeKeyword(entry.weapon.name) === 'exitus rifle')).flatMap(option => {
      if (!option.targets) return [option];
      return option.rule === 'Sacrificial Dagger' && ![choice, ...extraWeapons].some(entry => entry.attacker === option.source) ? [] : [option];
    }) : [];
  const selectedAbilities = attackOptions.filter(option => selectedAttackAbilities.includes(option.key));
  const novaWeapons = !melee && !reaction && choice ? [choice, ...extraWeapons].filter(weapon =>
    !weapon.passenger && novaChargeAvailable(snapshot, me, weapon.attacker)) : [];
  const novaCharge = novaWeapons.find(weapon => weapon.id === novaChargeSelection);
  const transmuteOptions = !melee && !reaction && choice ? [...new Map([choice, ...extraWeapons].filter(entry => !entry.passenger &&
    resourceTransmutationAvailable(snapshot, me, entry.attacker)).map(entry => [entry.attacker, entry.model])).values()] : [];
  const resourceTransmutation = transmuteOptions.some(model => model.id === transmuteSource) ? transmuteSource : undefined;
  const selectedDeck = [...(choice ? [choice] : []), ...extraWeapons].filter(entry => entry.passenger);
  const canAddDeckWeapon = (entry: typeof choices[number]) => {
    const selected = selectedDeck.filter(weapon => weapon.attacker === entry.attacker);
    return !entry.passenger || additional.includes(entry.id) ||
      selected.reduce((sum, weapon) => sum + weapon.cost, entry.cost) <= entry.deckLimit &&
      !selected.some(weapon => weapon.passenger === entry.passenger);
  };
  const mayUseIndirect = (attacker: string) => !overwatch && !melee &&
    (!reaction || reaction.rule === 'Inflamed Reprisal' || reaction.rule === 'Storm of Vengeance' || fieryVengeance) &&
    !advanceFor(snapshot, attacker) && !live.some(model => unitOf(model.id) === unitOf(attacker) && inMeleeRange(model, live));
  const canShootIndirect = !!choice && mayUseIndirect(choice.attacker) &&
    (choice.indirect || extraWeapons.some(entry => entry.indirect));
  const indirectShooting = canShootIndirect && indirect;
  const linkedFrom = (entry: typeof choices[number], useIndirect = indirectShooting) => !melee && !entry.passenger && !useIndirect ?
    linkedFireSpotters(snapshot, entry.model, entry.weapon.name).find(model => model.id === spotters[entry.id]) : undefined;
  const spotterFor = (entry: typeof choices[number]) => linkedFrom(entry)?.id;
  const closeRule = (entry: typeof choices[number]) => !melee && !reaction && !entry.passenger && closeQuartersFireRule(snapshot, entry.model);
  const closeOverrideFor = (entry: typeof choices[number]) => closeRule(entry) ? closeQuarters[entry.id] : undefined;
  const smokeOptions = (targetId: string) => melee || reaction || !targetId ? [] :
    smokescreenCoverSources(snapshot, me === 1 ? 2 : 1, unitOf(targetId));
  const smokeFor = (entry: typeof choices[number], targetId: string) => {
    const selected = smokeCover[entry.id + ':' + targetId];
    return smokeOptions(targetId).some(model => model.id === selected) ? selected : undefined;
  };
  const smokeField = (entry: typeof choices[number], targetId: string) => {
    const sources = smokeOptions(targetId);
    if (!sources.length) return null;
    return <label>Smokescreen · {entry.weapon.name}
      <select value={smokeFor(entry, targetId) ?? ''} onChange={event => {
        const source = event.target.value;
        setSmokeCover(current => ({ ...current, [entry.id + ':' + targetId]: source }));
      }}>
        <option value="">Дым не закрывает цель</option>
        {sources.map(model => <option key={model.id} value={model.id}>{model.name} · {model.id} частично закрывает цель</option>)}
      </select>
    </label>;
  };
  const closeFields = (entry: typeof choices[number]) => {
    const rule = closeRule(entry);
    if (!rule) return null;
    const fields = [{ key: 'ignoreModifiers', name: 'Игнорировать модификаторы BS и Hit в ближнем бою' },
      ...(entry.blast ? [{ key: 'noBlast', name: 'Отключить Blast' }] as const : [])] as const;
    return <fieldset><legend>{rule} · {entry.weapon.name}</legend>{fields.map(({ key, name }) => <label key={key}>
      <input type="checkbox" checked={!!closeOverrideFor(entry)?.[key]} onChange={event => {
        const checked = event.target.checked;
        setCloseQuarters(current => ({ ...current, [entry.id]: { ...current[entry.id], [key]: checked ? true : undefined } }));
      }} />{name}
    </label>)}</fieldset>;
  };
  const rangeIssue = melee ? 'вне зоны боя этой модели' : 'вне дальности';
  const firingGeometry = new Map<string, ReturnType<typeof sightGeometry>>();
  const visibility = new Map<string, boolean>();
  const loneLimits = new Map<string, number | undefined>();
  const targetIssue = (entry: typeof choices[number], targetId: string, previewCrush = false, useIndirect = indirectShooting) => {
    if (!targets.some(model => model.id === targetId)) return rangeIssue;
    const protection = overwatch && overwatchTargetProtection(snapshot, targetId);
    if (protection) return protection;
    if (overwatch && !live.some(member => unitOf(member.id) === unitOf(entry.attacker) &&
        distanceToUnit(member, targetUnits.get(unitOf(targetId)) ?? []) <= 24)) return 'Fire Overwatch · цель вне 24″';
    const profileIssue = weaponTargetIssue(entry.weapon, targetUnits.get(unitOf(targetId)) ?? []);
    if (profileIssue) return profileIssue;
    const integrated = !melee && integratedTacticsTargetIssue(snapshot, entry.model.id, targetId);
    if (integrated) return integrated;
    const thrillIssue = !melee && !reaction && thrillSeekersTargetIssue(snapshot, entry.model, targetId);
    if (thrillIssue) return thrillIssue;
    const members = targetUnits.get(unitOf(targetId)) ?? [];
    const origin = linkedFrom(entry, useIndirect) ?? entry.model;
    if (!melee && !(warhead && warheadSource === entry.attacker)) {
      const unit = unitOf(targetId);
      if (!loneLimits.has(unit)) loneLimits.set(unit, loneOperativeDistance(snapshot, members));
      const issue = loneOperativeTargetIssue(distanceToUnit(origin, members), loneLimits.get(unit));
      if (issue) return issue;
    }
    const restrictedTarget = rosterStratagemAttackTargetIssue(snapshot, entry.model, members);
    if (restrictedTarget) return restrictedTarget;
    const shadows = !melee && wreathedInShadowsIssue(snapshot, origin, members);
    if (shadows) return shadows;
    const noBlast = closeOverrideFor(entry)?.noBlast;
    const legacy = !melee && legacyDemolisherFire(snapshot, entry.model, entry.weapon.name, members);
    const closeIssue = !melee && ((noBlast && closeQuartersNoBlastIssue(snapshot, entry.model, members)) ||
      rangedEngagementIssue(snapshot, entry.model, entry.closeQuarters, useIndirect && entry.indirect, members, entry.blast && !noBlast && !(legacy && legacy.allowBlast)));
    if (closeIssue) return closeIssue;
    const meleeTargets = melee ? members.filter(model => canFightAircraft(entry.model, model, members)) : members;
    if (melee && !meleeTargets.length) return 'Недопустимая цель ближнего боя для Aircraft';
    const reachable = entry.range === null ? inMeleeRange(entry.model, meleeTargets) || extendedMeleeTarget(snapshot, entry.model, meleeTargets) ||
      ((previewCrush || activeAttackAbility(snapshot, entry.attacker, 'Crush All Who Stand Before Us', selectedAbilities)) &&
        crushAllMeleeTarget(snapshot, entry.model, meleeTargets)) :
      distanceToUnit(origin, members) <= entry.range + 1e-7;
    if (!reachable) return rangeIssue;
    if (!melee && snapshot.layout && !(useIndirect && entry.indirect)) {
      const geometryKey = origin.id + ':' + entry.attacker;
      const key = geometryKey + ':' + unitOf(targetId);
      if (!visibility.has(key)) {
        if (!firingGeometry.has(geometryKey)) {
          firingGeometry.set(geometryKey, sightGeometry(snapshot.layout, fightGeometryModels(snapshot), origin, entry.attacker));
        }
        visibility.set(key, members.some(model => visibleToShooter(snapshot, origin, model, firingGeometry.get(geometryKey), entry.attacker)));
      }
      if (!visibility.get(key)) return 'Нет линии видимости';
    }
    return undefined;
  };
  const inRange = (entry: typeof choices[number], targetId: string) => !targetIssue(entry, targetId);
  const allTargetsInRange = (entry: typeof choices[number], main: string) =>
    inRange(entry, main) && (melee || remainingCopies(entry, main) >= 1) &&
    (splitsFor(entry, main) ?? []).every(split => inRange(entry, split.target));
  const attackMiracleOptions = choice ? miracleOptions(snapshot, me, choice.attacker).flatMap(die =>
    miracleAttackKinds.map(kind => ({ key: kind + ':' + die.id, kind, die: die.id, value: die.value }))) : [];
  const attackMiracle = attackMiracleOptions.find(option => option.key === miracleAttack);
  const repugnance = choice && (!reaction || !proximityShotUsesSourceOnly(reaction.rule)) && !deathFight ?
    righteousRepugnanceOption(snapshot, me, choice.attacker, melee, overwatch || !!reaction) : undefined;
  const repugnanceDice = repugnance?.miracles.filter(die => die.id !== attackMiracle?.die) ?? [];
  const repugnanceDie = repugnanceDice.find(die => die.id === vahlMiracle);
  const rapturous = choice && !reaction && !deathFight ? rapturousBlowsOption(snapshot, me, choice.attacker, melee) : undefined;
  const rapturousDice = rapturous?.miracles.filter(die => die.id !== attackMiracle?.die && die.id !== repugnanceDie?.id) ?? [];
  const rapturousDie = rapturousDice.find(die => die.id === palatineMiracle);
  const rageDice = choice && !deathFight ? righteousRageOption(snapshot, me, choice.attacker, melee)?.miracles.filter(die =>
    die.id !== attackMiracle?.die && die.id !== rapturousDie?.id && die.id !== repugnanceDie?.id) ?? [] : [];
  const selectedRage = rageMiracles.filter(id => rageDice.some(die => die.id === id));
  const canUseTriptych = !!choice && triptychOfJudgementApplies(snapshot, me, choice.attacker);
  const calculations = choice && !reaction && !deathFight ? coldAndCalculatingOptions(snapshot, me, choice.attacker, melee) : [];
  const calculation = calculations.find(mode => mode === calculationChoice);
  const painRules = choice && !overwatch && !reaction && !deathFight ? painAttackOptions(snapshot, me, choice.attacker, melee) : [];
  const malys = painRules.includes('Archon of the Poisoned Tongue');
  const wracks = painRules.includes('Experimental Enhancements');
  const painSelection = painRules.length > 0 && painAttack && (malys ? painAttack === 'lethal' || painAttack === 'sustained' :
    wracks ? painAttack === 'controlled' || painAttack === 'hazardous' : painAttack === 'empower') ? painAttack : undefined;
  const darkPact = choice && !deathFight ? darkPactOptions(snapshot, me, choice.attacker, melee, overwatch) : undefined;
  const patronUnit = choice && melee && !deathFight ? daemonicPatronsUnit(snapshot, me, choice.attacker) : undefined;
  const patronsOption = patronUnit && <label title="Критический Wound с 3+. Если отряд не уничтожит ни одной модели, в конце Fight он потеряет одну свою модель.">
    <input type="checkbox" checked={patronSelection === patronUnit}
      onChange={event => onPatronSelection(event.target.checked ? patronUnit : undefined)} />
    Daemonic Patrons
  </label>;
  const pactInEffect = choice && activeDarkPact(snapshot, choice.attacker);
  const selectedWeapons = choice ? [choice, ...extraWeapons] : [];
  const canSelectWeaponCount = (entry: typeof choices[number]) => !melee && !entry.passenger && entry.weapon.count > 1 &&
    (!!alternativeWeaponProfileGroup(entry.weapon) || !!automaticWeaponAbilities(entry.weapon)?.oneShot);
  const countFor = (entry: typeof choices[number]) => canSelectWeaponCount(entry) ? Math.min(weaponCounts[entry.id] ?? entry.weapon.count, entry.weapon.count) : entry.weapon.count;
  const canSplitCopies = (entry: typeof choices[number]) => !melee && !overwatch && !reaction && !entry.passenger &&
    entry.weapon.count > 1;
  const remainingCopies = (entry: typeof choices[number], main: string) => countFor(entry) -
    (splitsFor(entry, main) ?? []).reduce((total, split) => total + split.attacks, 0);
  const tooManyInstances = !melee && selectedWeapons.some(entry => selectedWeapons.filter(other => other === entry || matchingModes(entry, other))
    .reduce((sum, other) => sum + countFor(other), 0) > entry.weapon.count);
  const advanceBlocked = !melee && selectedWeapons.some(entry => advanceFor(snapshot, entry.attacker) &&
    !automaticWeaponAbilities(entry.weapon)?.assault && !canShootAfterRetreat(snapshot, entry.model) && !unitRangedAssault(snapshot, entry.model) &&
    !activeWeaponModes.some(option => weaponModeApplies(option, entry.attacker, entry.weapon.name) &&
      (option.existing === 'assault' || option.existingExtra === 'assault' || selectedWeaponModes.some(selection =>
        selection.source === option.source && (selection.mode === 'assault' || selection.extraMode === 'assault')))));
  const canSubmit = !!choice && !tooManyInstances && !advanceBlocked && allTargetsInRange(choice, target) && extraWeapons.every(entry =>
    allTargetsInRange(entry, weaponTargets[entry.id] || target)) && selectedAbilities.every(option =>
    !option.targets || option.targets.some(model => model.id === attackAbilityTargets[option.key])) && activeWeaponModes.every(option =>
    option.existing || option.modes.length === 1 || selectedWeaponModes.some(selection => selection.source === option.source));
  function targetOptions(entry?: typeof choices[number]) {
    return targets.map(model => {
      const distance = entry ? distanceToUnit(linkedFrom(entry) ?? entry.model, targetUnits.get(unitOf(model.id)) ?? []) : undefined;
      const issue = entry && targetIssue(entry, model.id);
      return <option key={model.id} value={model.id} disabled={!!issue}>
        {model.unit} · {unitOf(model.id)}{distance !== undefined && ' · ' + distance.toFixed(1) + '″'}
        {issue && ' · ' + issue}
      </option>;
    });
  }
  function splitsFor(entry: typeof choices[number], main: string) {
    if (!melee && (!canSplitCopies(entry) || countFor(entry) < 2)) return undefined;
    const targetsToSplit = targets.filter(model => unitOf(model.id) !== unitOf(main) && (splitAllocations[entry.id]?.[model.id] ?? 0) > 0)
      .map(model => ({ target: model.id, attacks: splitAllocations[entry.id][model.id], precisionTarget: precisionFor(entry, model.id) }));
    return targetsToSplit.length ? targetsToSplit : undefined;
  }
  const closeRangeChoices = choice && target ? [choice, ...extraWeapons].flatMap(entry => {
    if (entry.passenger) return [];
    const main = weaponTargets[entry.id] || target;
    return [main, ...(splitsFor(entry, main) ?? []).map(split => split.target)].flatMap(id => {
      const option = closestAttackRuleOption(snapshot, entry.model, id, { ...entry.weapon, range: entry.range },
        { indirect: indirectShooting, overwatch, origin: linkedFrom(entry) });
      if (!option?.canConfirm) return [];
      const confirmation = { attacker: entry.attacker, weapon: entry.index, target: unitOf(id) };
      return [{ confirmation, rule: option.rule, id: [entry.id, id, ...option.nearer.map(entry => entry.unit)].join(':'),
        text: `${entry.label} → ${targets.find(model => model.id === id)?.unit ?? id}`,
        nearer: option.nearer.map(entry => entry.name).join(', ') }];
    });
  }) : [];
  function splitFields(entry: typeof choices[number], main: string) {
    if (!main || targets.length < 2) return null;
    const random = melee && entry.weapon.count === 1 && typeof entry.weapon.attacks === 'string';
    const roll = random && snapshot.meleeAttackRolls?.phase === movementPhaseKey(snapshot)
      ? snapshot.meleeAttackRolls.profiles[entry.id] : undefined;
    if (random && !roll) {
      if (!inRange(entry, main) || !targets.some(model => unitOf(model.id) !== unitOf(main) && inRange(entry, model.id))) return null;
      return <button type="button" disabled={!connected || !!snapshot.pending}
        onClick={() => act({ type: 'rollMeleeAttacks', attacker: entry.attacker, weapon: entry.index, target: main })}>
        Определить число атак для распределения · {entry.label} · {entry.weapon.attacks}
      </button>;
    }
    const mode = painSelection ?? (painEmpowered(snapshot, entry.attacker) ? snapshot.painModes?.[unitOf(entry.attacker)] : undefined);
    const splits = roll ? Math.max(1, roll.base + roll.bonus) :
      canSplitCopies(entry) ? countFor(entry) : melee && entry.weapon.count === 1 && !hasKeyword(entry.model.keywords, 'CHARACTER') &&
      (mode === 'controlled' || mode === 'hazardous') ? mode === 'hazardous' ? 4 : 3 : entry.splits;
    if (splits < 2) return roll ? <p>{entry.label} · выпала одна атака, она направлена на основную цель.</p> : null;
    const remaining = splits - (splitsFor(entry, main) ?? []).reduce((sum, part) => sum + part.attacks, 0);
    return <details><summary>{melee ? 'Разделить атаки' : 'Распределить орудия по целям'} · {entry.label}</summary>
      {roll && <p>{roll.expression} · кубики {roll.rolls.join(', ')} · до модификаторов {roll.base}</p>}
      <p>На основную цель · {remaining} из {splits}</p>
      {targets.filter(model => unitOf(model.id) !== unitOf(main)).map(model => {
        const reachable = inRange(entry, model.id);
        const attacks = splitAllocations[entry.id]?.[model.id] ?? 0;
        const maximum = !reachable ? 0 : Math.max(0, remaining + attacks - 1);
        return <div key={model.id}><label>{model.unit} · {unitOf(model.id)}{!reachable && ' · ' + rangeIssue}
        <input type="number" min="0" max={maximum} disabled={!reachable && !attacks} value={attacks} onChange={event => {
          const attacks = Math.min(maximum, Math.max(0, Math.trunc(Number(event.target.value))));
          setSplitAllocations(current => ({ ...current, [entry.id]: { ...current[entry.id], [model.id]: attacks } }));
        }} />
      </label>{reachable && attacks > 0 && precisionField(entry, model.id)}</div>; })}
    </details>;
  }
  function spotterField(entry: typeof choices[number], useIndirect = indirectShooting, allowIndirectSpotter = true) {
    const linked = !melee && !entry.passenger && !useIndirect ? linkedFireSpotters(snapshot, entry.model, entry.weapon.name) : [];
    if (linked.length) return <label>Linked Fire · точка отсчёта для {entry.label}
      <select value={linkedFrom(entry, useIndirect)?.id ?? ''} onChange={event => {
        const value = event.target.value;
        setSpotters(current => ({ ...current, [entry.id]: value }));
      }}>
        <option value="">От самого Fire Prism</option>
        {linked.map(model => <option key={model.id} value={model.id}>{model.unit} · {model.id} · 1 атака</option>)}
      </select>
    </label>;
    if (!allowIndirectSpotter || !useIndirect || !entry.indirect) return null;
    return <small>Для неподвижного отряда видимость цели любой дружественной моделью учитывается автоматически.</small>;
  }
  function precisionAvailable(entry: typeof choices[number], target: string) {
    const hunted = huntedUnitEffects(snapshot, entry.model, target, melee);
    if (hyperAdaptationEffects(snapshot, entry.model, targetUnits.get(unitOf(target)) ?? []).has('precision')) return true;
    if (hunted.has('precisionAndDevastating') || hunted.has('precisionAndLethal') || hunted.has('precisionAndHitRerolls')) return true;
    const group = targetUnits.get(unitOf(target)) ?? [];
    const agenda = snapshot.murderousAgenda?.[me];
    if (agenda?.mode === 'Trophy Hunters' && !agenda.completed && agenda.target === unitOf(target) &&
        snapshot.models?.some(model => unitOf(model.id) === unitOf(entry.attacker) && model.wounds > 0 &&
          hasKeyword(model.keywords, 'KABAL', 'BLADES FOR HIRE'))) return true;
    if (drukhariDetachmentBearer(snapshot, entry.attacker, 'Kabalite Agonysts', 'Contempt for Rivals', 'ARCHON') ||
        missionTacticsPrecision(snapshot, entry.model, group) ||
        attackBoostWeaponGrant(snapshot, entry.model, melee, group)?.precision) return true;
    return entry.precision || activeWeaponModes.some(option => weaponModeApplies(option, entry.attacker, entry.weapon.name) &&
      ['precision', 'coverAndPrecision', 'precisionAndSustained3'].some(mode => (option.existing ?? weaponModes[option.source]) === mode)) ||
      assassinPoisonWeapon(entry.weapon.name) &&
      (!!painSelection && painRules.includes('Assassins’ Poisons') || painEmpowered(snapshot, entry.attacker) &&
        painUnitRule(snapshot, me, entry.attacker, 'Assassins’ Poisons'));
  }
  function precisionField(entry: typeof choices[number], main: string) {
    if (!precisionAvailable(entry, main)) return null;
    const candidates = visibleCharacters(entry, main);
    if (!candidates.length) return null;
    const key = entry.id + ':' + unitOf(main);
    return <label>Precision · видимая модель · {entry.label}
      <select value={candidates.some(model => model.id === precisionTargets[key]) ? precisionTargets[key] : ''}
        onChange={event => setPrecisionTargets({ ...precisionTargets, [key]: event.target.value })}>
        <option value="">Обычный порядок распределения</option>
        {candidates.map(model => <option key={model.id} value={model.id}>{model.name} · {model.id}</option>)}
      </select>
    </label>;
  }
  function precisionFor(entry: typeof choices[number], main: string) {
    const id = precisionTargets[entry.id + ':' + unitOf(main)];
    return precisionAvailable(entry, main) && id && visibleCharacters(entry, main).some(model => model.id === id) ? id : undefined;
  }
  function visibleCharacters(entry: typeof choices[number], target: string) {
    return (targetUnits.get(unitOf(target)) ?? []).filter(model => hasKeyword(model.keywords, 'CHARACTER') &&
      visibleToShooter(snapshot, linkedFrom(entry) ?? entry.model, model, undefined, entry.model.id));
  }
  const psychicFor = (entry: typeof choices[number]) => automaticWeaponAbilities(entry.weapon)?.psychic
    ? psychicIgnores[entry.id] ?? {} : undefined;
  function psychicModifierField(entry: typeof choices[number]) {
    const current = psychicFor(entry);
    if (current === undefined || entry.weapon.hit === null) return null;
    const set = (update: Partial<PsychicIgnore>) =>
      setPsychicIgnores(values => ({ ...values, [entry.id]: { ...current, ...update } }));
    return <details>
      <summary>Psychic · {entry.weapon.name} · игнорирование модификаторов</summary>
      <label><input type="checkbox" checked={!!current.allSkill} onChange={e =>
        set({ allSkill: e.target.checked ? true : undefined })} />Игнорировать все модификаторы BS/WS</label>
      <label>Отдельные модификаторы BS/WS (Ctrl для нескольких)
        <select multiple disabled={current.allSkill} value={current.skill ?? []} onChange={e =>
          set({ skill: [...e.currentTarget.selectedOptions].map(o => o.value as NonNullable<PsychicIgnore['skill']>[number]) })}>
          {psychicSkillModifierNames.map(name => <option key={name} value={name}>{name === 'Cover' ? 'Cover · укрытие' : name}</option>)}
        </select>
      </label>
      <label><input type="checkbox" checked={!!current.allHit} onChange={e =>
        set({ allHit: e.target.checked ? true : undefined })} />Игнорировать все модификаторы броска Hit</label>
      <label>Отдельные модификаторы Hit (Ctrl для нескольких)
        <select multiple disabled={current.allHit} value={current.hit ?? []} onChange={e =>
          set({ hit: [...e.currentTarget.selectedOptions].map(o => o.value as NonNullable<PsychicIgnore['hit']>[number]) })}>
          {psychicHitModifierNames.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
    </details>;
  }
  const salvoesKey = (entry: typeof choices[number]) => movementPhaseKey(snapshot) + ':' + entry.id;
  const salvoesRule = (entry: typeof choices[number]) => {
    if (melee || entry.weapon.hit === null) return;
    if (rosterStratagemActive(snapshot, 'Final Hour', entry.attacker)) return 'Final Hour';
    if (!entry.passenger && !overwatch && !reaction && rosterStratagemActive(snapshot, 'Swarm-guided Salvoes', entry.attacker)) return 'Swarm-guided Salvoes';
  };
  const salvoesFor = (entry: typeof choices[number]) => salvoesRule(entry) ? salvoesIgnores[salvoesKey(entry)] : undefined;
  function salvoesModifierField(entry: typeof choices[number]) {
    const rule = salvoesRule(entry);
    if (!rule) return null;
    const key = salvoesKey(entry);
    const current = salvoesFor(entry);
    const set = (next: SalvoesIgnore | undefined) =>
      setSalvoesIgnores(values => ({ ...values, [key]: next }));
    return <details className="salvoes-modifiers">
      <summary>{rule} · {entry.weapon.name} · модификаторы</summary>
      <label><input type="checkbox" checked={current !== undefined}
        onChange={e => set(e.target.checked ? {} : undefined)} />Выбирать модификаторы вручную</label>
      {current !== undefined && <div className="salvoes-modifier-grid">
        <div>
        <label><input type="checkbox" checked={!!current.allSkill} onChange={e =>
          set({ ...current, allSkill: e.target.checked ? true : undefined })} />Игнорировать все модификаторы BS</label>
        <label>Какие модификаторы BS игнорировать
          <select multiple size={4} aria-label="Какие модификаторы BS игнорировать" disabled={current.allSkill} value={current.skill ?? []} onChange={e =>
            set({ ...current, skill: [...e.currentTarget.selectedOptions].map(o => o.value as NonNullable<SalvoesIgnore['skill']>[number]) })}>
            {(rule === 'Final Hour' ? psychicSkillModifierNames : salvoesSkillModifierNames).map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        </div>
        <div>
        <label><input type="checkbox" checked={!!current.allHit} onChange={e =>
          set({ ...current, allHit: e.target.checked ? true : undefined })} />Игнорировать все модификаторы Hit</label>
        <label>Какие модификаторы Hit игнорировать
          <select multiple size={4} aria-label="Какие модификаторы Hit игнорировать" disabled={current.allHit} value={current.hit ?? []} onChange={e =>
            set({ ...current, hit: [...e.currentTarget.selectedOptions].map(o => o.value as NonNullable<SalvoesIgnore['hit']>[number]) })}>
            {salvoesHitModifierNames.filter(name => rule !== 'Final Hour' || name !== 'Stealth')
              .map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        </div>
      </div>}
    </details>;
  }
  function weaponCountField(entry: typeof choices[number]) {
    if (!canSelectWeaponCount(entry)) return null;
    return <label>Экземпляров · {entry.weapon.name}
      <input type="number" min="1" max={entry.weapon.count} value={countFor(entry)} onChange={event => {
        const count = Number(event.target.value);
        setWeaponCounts(current => ({ ...current, [entry.id]: Math.max(1, Math.min(entry.weapon.count, count || 1)) }));
      }} />
    </label>;
  }
  const canAllocatePrecision = selectedWeapons.some(entry => {
    const main = entry.id === choice?.id ? target : weaponTargets[entry.id] || target;
    return [main, ...Object.entries(splitAllocations[entry.id] ?? {}).filter(([, count]) => count > 0).map(([id]) => id)]
      .some(id => id && precisionAvailable(entry, id) && visibleCharacters(entry, id).length > 0);
  });
  const pickedTarget = picker && targets.find(model => unitOf(model.id) === unitOf(picker.target));
  const pickerWeapons = picker ? choices.filter(entry => entry.attacker === picker.attacker && !!entry.passenger === !!picker.firingDeck) : [];
  const pickerCanUseIndirect = !!picker && mayUseIndirect(picker.attacker) &&
    choices.some(entry => unitOf(entry.attacker) === unitOf(picker.attacker) && entry.indirect && !entry.passenger);
  const pickerUsesIndirect = pickerCanUseIndirect && (pickerIndirect ?? indirectShooting);
  const pickerCrush = picker && pickedTarget && melee && !deathFight && pickerWeapons.some(entry =>
    inMeleeRange(entry.model, targetUnits.get(unitOf(pickedTarget.id)) ?? []) === false &&
    crushAllMeleeTarget(snapshot, entry.model, targetUnits.get(unitOf(pickedTarget.id)) ?? []))
    ? attackAbilityOptions(snapshot, me, picker.attacker, true).find(option => option.rule === 'Crush All Who Stand Before Us') : undefined;
  const usingPickerCrush = !!pickerCrush && selectedAttackAbilities.includes(pickerCrush.key);
  const pickerIssue = (entry: typeof choices[number]) => pickedTarget ?
    targetIssue(entry, pickedTarget.id, usingPickerCrush, pickerUsesIndirect) : rangeIssue;
  const eligiblePickerWeapons = pickerWeapons.filter(entry => !pickerIssue(entry));
  const anotherUnit = !!(picker && mapDraft && choice && unitOf(choice.attacker) !== unitOf(picker.attacker));
  const meleeSlots = new Map<string, typeof choices>();
  if (picker && pickedTarget && melee && !anotherUnit && !picker.firingDeck) {
    for (const entry of choices) {
      if (unitOf(entry.attacker) !== unitOf(picker.attacker) || pickerIssue(entry)) continue;
      const slot = entry.extraAttacks
        ? JSON.stringify([entry.attacker, 'extra', alternativeWeaponProfileGroup(entry.weapon) ?? entry.id])
        : JSON.stringify([entry.attacker, 'main']);
      const profiles = meleeSlots.get(slot) ?? [];
      profiles.push(entry);
      meleeSlots.set(slot, profiles);
    }
  }
  const unitMeleeChoices = [...meleeSlots].flatMap(([slot, profiles]) => {
    const selected = profiles.length === 1 ? profiles[0] : profiles.find(profile => profile.id === unitMeleeProfiles?.[slot]);
    return selected ? [selected] : [];
  });
  const showUnitMelee = meleeSlots.size > 0;
  const unitMeleeReady = showUnitMelee && unitMeleeChoices.length === meleeSlots.size;
  const unitVolley: typeof choices = [];
  if (picker && pickedTarget && !anotherUnit && !picker.firingDeck && !melee && !reaction && !overwatch) {
    const sourceUnit = unitOf(picker.attacker);
    const byModel = new Map<string, typeof choices>();
    for (const entry of choices) {
      if (entry.passenger || unitOf(entry.attacker) !== sourceUnit || pickerIssue(entry)) continue;
      const profiles = byModel.get(entry.attacker) ?? [];
      profiles.push(entry);
      byModel.set(entry.attacker, profiles);
    }
    for (const profiles of byModel.values()) {
      const preferred = profiles.filter(entry => pickedProfiles.includes(entry.id));
      const ordered = [...preferred, ...profiles.filter(entry => !preferred.includes(entry))];
      const preferClose = preferred[0]?.closeQuarters;
      const distinct = (entries: typeof choices) => entries.filter((entry, index) =>
        !entries.slice(0, index).some(other => matchingModes(entry, other)));
      if (hasKeyword(profiles[0].model.keywords, 'MONSTER', 'VEHICLE')) {
        unitVolley.push(...distinct(ordered));
      } else {
        const standard = distinct(ordered.filter(entry => !entry.closeQuarters));
        const close = distinct(ordered.filter(entry => entry.closeQuarters));
        unitVolley.push(...((preferClose ?? (close.length > standard.length)) ? close : standard));
      }
    }
  }
  const picking = !picker?.firingDeck && eligiblePickerWeapons.length === 1 ? eligiblePickerWeapons :
    pickerWeapons.filter(entry => pickedProfiles.includes(entry.id));
  const previousDeclarations = mapDraft ? selectedWeapons.filter(entry => !picking.some(next => entry.id === next.id ||
    entry.attacker === next.attacker && (matchingModes(entry, next) || mixesSidearms(entry, next) ||
      !!entry.passenger && entry.passenger === next.passenger || melee && !entry.extraAttacks && !next.extraAttacks))) : [];
  const nextDeclarations = [...previousDeclarations, ...picking];
  const firstDeclaration = nextDeclarations[0];
  const pickerCompatible = firstDeclaration && nextDeclarations.slice(1).every(entry => compatibleWeapon(firstDeclaration, entry));
  const pickerDeck = nextDeclarations.filter(entry => entry.passenger);
  const pickerDeckCost = pickerDeck.reduce((total, entry) => total + entry.cost, 0);
  const pickerDeckAllowed = pickerDeck.every(entry => pickerDeckCost <= entry.deckLimit);
  const retainedTargetsValid = previousDeclarations.every(entry =>
    !targetIssue(entry, entry.id === selected ? target : weaponTargets[entry.id] || target, usingPickerCrush, pickerUsesIndirect));
  const addIssue = !pickedTarget ? 'Выберите цель' :
    anotherUnit ? 'Сначала завершите атаку другого отряда' :
    !pickerDeckAllowed ? 'Превышено число профилей Firing Deck' :
    !picking.length ? (pickerWeapons.length && !eligiblePickerWeapons.length
      ? pickerIssue(pickerWeapons[0]) : 'Выберите профиль атаки') :
    !pickerCompatible ? 'Выбранные профили нельзя использовать вместе' :
    !retainedTargetsValid ? 'Проверьте цели ранее выбранных профилей' :
    picking.map(pickerIssue).find(Boolean);
  const canAdd = !addIssue;
  function assignFromMap(weapons: typeof choices, retained: typeof choices) {
    const first = retained[0] ?? weapons[0];
    if (!picker || !pickedTarget || !first) return;
    const assigned = Object.fromEntries(retained.map(entry => [entry.id, entry.id === selected ? target : weaponTargets[entry.id] || target]));
    for (const entry of weapons) assigned[entry.id] = pickedTarget.id;
    const all = [...retained, ...weapons];
    if (weapons.some(pickerIssue) || all.some(entry => targetIssue(entry, assigned[entry.id], usingPickerCrush, pickerUsesIndirect))) return;
    setMapTokenTargets(previous => ({
      ...previous, ...Object.fromEntries(weapons.map(entry => [entry.id, picker.target])),
    }));
    setSelected(first.id);
    setTarget(assigned[first.id]);
    setAdditional(all.slice(1).map(entry => entry.id));
    setIndirect(pickerUsesIndirect);
    setWeaponTargets(assigned);
    setSplitAllocations({});
    setMapDraft(true);
    setPicker(undefined);
  }
  function addFromMap() {
    if (canAdd) assignFromMap(picking, previousDeclarations);
  }
  function clearMapAttack() {
    setMapDraft(false);
    setSettings(false);
    setAttackOrder(undefined);
    setPicker(undefined);
    setSelected('');
    setTarget('');
    setAdditional([]);
    setWeaponTargets({});
    setDuplicateWeaponModes({});
    setMapTokenTargets({});
    setSplitAllocations({});
    setIndirect(false);
    setSpotters({});
  }
  const showUnitVolley = unitVolley.length > 1 || unitVolley.some(entry => entry.attacker !== picker?.attacker);
  const mapReady = !!(connected && !snapshot.pending && !snapshot.darkPactTest && !snapshot.floatingDeathDamage);
  const pickerCanUseLinkedFire = pickerWeapons.some(entry => !melee && !entry.passenger &&
    linkedFireSpotters(snapshot, entry.model, entry.weapon.name).length > 0);
  const autoPick = !!(picker && !picker.firingDeck && !showUnitVolley && !showUnitMelee && !pickerCanUseIndirect &&
    !pickerCanUseLinkedFire && mapReady && eligiblePickerWeapons.length === 1 && canAdd);
  const orderTargets = new Map<string, TargetOrder>();
  for (const entry of selectedWeapons) {
    const main = entry.id === selected ? target : weaponTargets[entry.id] || target;
    const { name, range, attacks, hit, strength, ap, damage, keywords } = entry.weapon;
    const profileKey = JSON.stringify([normalizeKeyword(name), range, attacks, hit, strength, ap, damage,
      [...keywords].map(normalizeKeyword).sort(), closeOverrideFor(entry), spotterFor(entry), smokeFor(entry, main),
      selectedWeaponModes.filter(option => option.source === entry.attacker).map(option => option.mode)]);
    for (const id of [main, ...(splitsFor(entry, main) ?? []).map(split => split.target)]) {
      const model = targets.find(candidate => candidate.id === id);
      if (!model) continue;
      const unit = unitOf(id);
      const destination = orderTargets.get(unit) ?? { id: unit, name: model.unit, profiles: [] };
      const profile = destination.profiles.find(profile => profile.id === profileKey) ??
        { id: profileKey, name, copies: 0, members: [] };
      if (!profile.members.length) destination.profiles.push(profile);
      profile.copies += melee ? countFor(entry) : id === main ? remainingCopies(entry, main) :
        splitAllocations[entry.id]?.[id] ?? 0;
      profile.members.push({ weaponId: entry.id, target: id });
      orderTargets.set(unit, destination);
    }
  }
  const groups = [...orderTargets.values()];
  const needsOrder = groups.some(group => group.profiles.length > 1) || groups.length > 1;
  const hasAbilitySettings = !!(attackOptions.length || activeWeaponModes.length || attackMiracleOptions.length ||
    selectedWeapons.some(entry => {
      if (salvoesRule(entry) || automaticWeaponAbilities(entry.weapon)?.psychic && entry.weapon.hit !== null) return true;
      const variants = duplicateOptionsFor(entry);
      return variants.sustained.length > 1 || variants.anti.size > 1;
    }) ||
    painRules.length || canAllocatePrecision || transmuteOptions.length || novaWeapons.length || repugnanceDice.length ||
    rapturousDice.length || calculations.length || darkPact || warhead || closeRangeChoices.length);
  return <div ref={shootingPanel}>
    {mapDraft && mapReady && <PublishAttackDraft publish={onAttackDraft} pairs={selectedWeapons.flatMap(entry => {
      const main = entry.id === selected ? target : weaponTargets[entry.id] || target;
      const token = mapTokenTargets[entry.id];
      return [main, ...(splitsFor(entry, main) ?? []).map(split => split.target)].filter(Boolean).map(id => ({
        source: entry.attacker, target: token && unitOf(token) === unitOf(id) ? token : id,
      }));
    })} />}
    {autoPick && <AutoAddMapAttack add={addFromMap} />}
    {attackOrder && mapReady && <DecisionPrompt portal title="Порядок розыгрыша атак" priority={2}
      detail="Сначала разыгрываются все профили по первой цели, затем атака переходит к следующей.">
      <ol className="attack-order">{attackOrder.map((group, targetIndex) => <li key={group.id}>
        <div className="actions"><strong>{group.name} · {group.id}</strong>
          {attackOrder.length > 1 && ([-1, 1] as const).map(direction => <button type="button" key={direction}
            aria-label={group.name + (direction < 0 ? ' · цель раньше' : ' · цель позже')}
            disabled={targetIndex + direction < 0 || targetIndex + direction >= attackOrder.length}
            onClick={() => setAttackOrder(moveItem(attackOrder, targetIndex, direction))}>{direction < 0 ? '↑' : '↓'}</button>)}
        </div>
        <ol>{group.profiles.map((profile, profileIndex) => <li key={profile.id} className="actions">
          <span>{profile.name} ×{profile.copies}</span>
          {group.profiles.length > 1 && ([-1, 1] as const).map(direction => <button type="button" key={direction}
            aria-label={profile.name + (direction < 0 ? ' · профиль раньше' : ' · профиль позже')}
            disabled={profileIndex + direction < 0 || profileIndex + direction >= group.profiles.length}
            onClick={() => setAttackOrder(attackOrder.map((entry, index) => index === targetIndex ?
              { ...entry, profiles: moveItem(entry.profiles, profileIndex, direction) } : entry))}>{direction < 0 ? '↑' : '↓'}</button>)}
        </li>)}</ol>
      </li>)}</ol>
      {patronsOption}
      <div className="actions">
        <button type="submit" form={formId} ref={orderSubmit} disabled={!canSubmit}>Рассчитать в этом порядке</button>
        <button type="button" onClick={() => setAttackOrder(undefined)}>Назад</button>
        {mapDraft && <button type="button" onClick={clearMapAttack}>Очистить черновик</button>}
      </div>
    </DecisionPrompt>}
    {picker && mapReady && !autoPick && <DecisionPrompt portal onDismiss={() => setPicker(undefined)}
      title={unitMeleeProfiles ? 'Все атаки отряда · выберите профили' : picker.firingDeck ? 'Firing Deck · выберите оружие' : melee ? 'Выберите профиль ближнего боя' : 'Выберите оружие'}
      detail={`${snapshot.models?.find(model => model.id === picker.attacker)?.name ?? picker.attacker} → ${pickedTarget?.unit ?? picker.target}`}>
      {unitMeleeProfiles && !anotherUnit ? <>
        <div className="map-attack-profiles">
          {[...meleeSlots].filter(([, profiles]) => profiles.length > 1).map(([slot, profiles]) => {
            const [entry] = profiles;
            return <label key={slot}>{entry.model.name} · {entry.attacker} · {entry.extraAttacks ? 'Extra Attacks' : 'Основная атака'}
              <select value={unitMeleeProfiles[slot] ?? ''} onChange={event => {
                const id = event.target.value;
                setUnitMeleeProfiles(previous => ({ ...previous, [slot]: id }));
              }}>
                <option value="">Выберите профиль</option>
                {profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.weapon.name}</option>)}
              </select>
            </label>;
          })}
        </div>
        <div className="actions">
          <button type="button" disabled={!unitMeleeReady} onClick={() => assignFromMap(unitMeleeChoices, [])}>Назначить все атаки</button>
          <button type="button" onClick={() => setUnitMeleeProfiles(undefined)}>Назад</button>
        </div>
      </> : <>
      {anotherUnit ? <p>В черновике уже есть атака другого отряда. Рассчитайте или очистите её перед выбором следующего.</p> :
        <div className="map-attack-profiles">
          {pickerCanUseIndirect && <label><input type="checkbox" checked={pickerUsesIndirect}
            onChange={event => setPickerIndirect(event.target.checked)} />Непрямая стрельба</label>}
          {pickerCrush && <label><input type="checkbox" checked={usingPickerCrush}
            onChange={event => {
              const checked = event.target.checked;
              setSelectedAttackAbilities(current => checked ? [...current, pickerCrush.key] : current.filter(key => key !== pickerCrush.key));
            }} /> {pickerCrush.rule}</label>}
          {pickerWeapons.map(entry => {
          const issue = pickerIssue(entry);
          return <div key={entry.id}><label><input type="checkbox" checked={picking.includes(entry)} disabled={!!issue}
            onChange={event => {
              const checked = event.target.checked;
              setPickedProfiles(previous => checked ? [...previous.filter(id => {
                const other = pickerWeapons.find(candidate => candidate.id === id);
                return other && !matchingModes(entry, other) && !mixesSidearms(entry, other) && (!entry.passenger || entry.passenger !== other.passenger) &&
                  (!melee || entry.extraAttacks || other.extraAttacks);
              }), entry.id] : previous.filter(id => id !== entry.id));
            }} /> {entry.weapon.name}{entry.passenger && ` · ${entry.passenger}`}{entry.range === null ? '' : ` · ${entry.range}″`}{issue && ` · ${issue}`}</label>
            {spotterField(entry, pickerUsesIndirect, false)}
          </div>;
        })}{!pickerWeapons.length && <p>У модели нет доступного профиля для автоматической атаки.</p>}
          {picker.firingDeck && !!pickerWeapons.length && <p>Места Firing Deck: {pickerDeckCost} / {pickerWeapons[0].deckLimit}</p>}
          {picking.length > 0 && !pickerCompatible && <p>Эти профили нельзя разыграть вместе в одной атаке.</p>}
          {!retainedTargetsValid && <p>При выбранном способе стрельбы одна из целей в черновике недоступна.</p>}
        </div>}
      <div className="actions">
        {showUnitMelee && <button type="button" onClick={() => {
          if (unitMeleeReady) assignFromMap(unitMeleeChoices, []);
          else setUnitMeleeProfiles({});
        }}>Все атаки отряда</button>}
        {showUnitVolley && <button type="button" onClick={() => {
          setWeaponCounts({});
          assignFromMap(unitVolley, []);
        }}>Вся стрельба отряда</button>}
        {addIssue && <span role="status">{addIssue}</span>}
        <button type="button" disabled={!canAdd} onClick={addFromMap}>Добавить в атаку</button>
        <button type="button" onClick={() => setPicker(undefined)}>Отмена</button>
      </div>
      </>}
    </DecisionPrompt>}
    {mapDraft && choice && mapReady && !picker && !settings && !attackOrder && createPortal(<aside className="map-attack-tray" aria-label="Черновик атаки">
      <strong>{choice.model.unit} · {groups.reduce((sum, group) => sum + group.profiles.length, 0)} групп атак</strong>
      <ul>{groups.flatMap(group => group.profiles.map(profile =>
        <li key={group.id + profile.id}>{profile.name} ×{profile.copies} → {group.name}</li>))}</ul>
      {patronsOption}
      <div className="actions">
        {hasAbilitySettings
          ? <button type="button" onClick={() => setSettings(true)}>Выбрать способности и рассчитать</button>
          : <>
            <button type="submit" form={formId} disabled={!canSubmit}>Рассчитать</button>
            <button type="button" onClick={() => setSettings(true)}>{selectedWeapons.some(canSplitCopies) && targets.length > 1 ?
              'Распределить орудия' : 'Настройки атаки'}</button>
          </>}
        <button type="button" onClick={clearMapAttack}>Очистить</button>
      </div>
    </aside>, document.body)}
    <ManualAttackDecisions snapshot={snapshot} me={me} connected={connected} act={act} />
    {snapshot.darkPactTest?.owner === me && <div className="actions" aria-label="Dark Pacts · Leadership">
      <span role="status">Dark Pacts · {snapshot.darkPactTest.dice.join(' + ')} · Ld {snapshot.darkPactTest.leadership}+</span>
      {snapshot.darkPactTest.resolved ? <>
        {(['lethal', 'sustained'] as const).map(mode => <button type="button" key={mode}
          disabled={!connected || !!snapshot.floatingDeathDamage || !!snapshot.deadlyDemise?.length || !!snapshot.deadlyDemiseDamage?.length}
          onClick={() => act({ type: 'resolveDarkPact', mode })}>
          {mode === 'lethal' ? 'Lethal Hits' : 'Sustained Hits 1'}
        </button>)}
      </> : <>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveDarkPact', reroll: true })}>
          {snapshot.darkPactTest.rerollSource ?? 'Chaos Icon'} · перебросить Leadership
        </button>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveDarkPact' })}>Принять Leadership</button>
      </>}
    </div>}
    {deathFight && !deathFighters.length && <p role="status">Соперник разыгрывает {fightOnDeathName(snapshot)}</p>}
    {connected && deathFighters.length > 0 && !snapshot.pending && !picker && !mapDraft &&
      <DecisionPrompt title={fightOnDeathName(snapshot)} detail="Перетащите модели отряда на цели ответной атаки." portal>
        {viewMap => <>
          <button type="button" onClick={viewMap}>Выбрать цель на карте</button>
          {deathFighters.map(id => <button key={id} type="button" onClick={() => act({ type: 'skipFightOnDeath', id })}>
            Пропустить · {snapshot.models?.find(model => model.id === id)?.name ?? id}
          </button>)}
        </>}
      </DecisionPrompt>}
    {fight?.next === me && snapshot.models?.filter(model => snapshot.retainedFighters?.[model.id] &&
      fight.selectable.some(unit => unit.id === unitOf(model.id))).map(model =>
      <button key={model.id} type="button" disabled={!connected || !!snapshot.pending}
        onClick={() => act({ type: 'skipFightOnDeath', id: model.id })}>
        {snapshot.retainedFighters?.[model.id]} · пропустить атаку {model.name}
      </button>)}
    <h3>{reaction?.rule ?? (melee ? 'Ближний бой' : choice && live.some(model => unitOf(model.id) === unitOf(choice.attacker) &&
      inMeleeRange(model, live)) ? 'Close-quarters · стрельба' : 'Стрельба')}</h3>
    {connected && !snapshot.pending && fight?.next === me && <BoardDecision
      key={fight.selectable.map(unit => unit.id).join(',')}
      title="Ваша очередь выбрать отряд для ближнего боя"
      detail="Объявите атаку или запишите результат ручного розыгрыша в панели партии." />}
    {fight && <p>{fight.next ? 'Атакует · ' + playerLabel(fight.next, me) : 'Очередь боя завершена'}</p>}
    {(melee ? deathFighters.length > 0 || fight?.next === me : reaction || overwatch || snapshot.active === me) && (choices.length ?
      <AttackSettings open={settings && mapReady}><form id={formId} onSubmit={event => {
      event.preventDefault();
      if (choice && canSubmit) {
        const ordered = !!attackOrder && (event.nativeEvent as SubmitEvent).submitter === orderSubmit.current;
        if (needsOrder && !ordered) {
          setAttackOrder(groups);
          return;
        }
        const declarationFor = (entry: typeof choices[number], main: string, weaponCount?: number) =>
          ({ attacker: entry.attacker, weapon: entry.index, passenger: entry.passenger, target: !overwatch ? main : undefined,
            weaponCount, duplicateWeaponChoice: duplicateFor(entry), psychicIgnore: psychicFor(entry), salvoesIgnore: salvoesFor(entry),
            precisionTarget: precisionFor(entry, main),
            spotter: spotterFor(entry), closeQuartersOverride: closeOverrideFor(entry),
            smokeCover: smokeFor(entry, main) });
        const weapons = selectedWeapons.flatMap(entry => {
          const main = entry === choice ? target : weaponTargets[entry.id] || target;
          const splits = splitsFor(entry, main);
          const primary = entry === choice ? [] : [{ ...declarationFor(entry, main,
            canSelectWeaponCount(entry) || !melee && splits ? remainingCopies(entry, main) : undefined),
            splitTargets: melee ? splits : undefined }];
          return [...primary, ...(melee ? [] : (splits ?? []).map(split => declarationFor(entry, split.target, split.attacks)))];
        });
        act({ type: 'proposeShot', attacker: choice.attacker, weapon: choice.index, passenger: choice.passenger, target, mode: melee ? 'melee' : undefined,
          overwatch: overwatch ? true : undefined,
          overwatchAbility: overwatchChoice?.ability, overwatchCasualty: overwatchChoice?.casualty, discount: overwatchChoice?.discount,
          weaponCount: canSelectWeaponCount(choice) || !melee && splitsFor(choice, target) ? remainingCopies(choice, target) : undefined,
          weaponModes: selectedWeaponModes.length ? selectedWeaponModes : undefined,
          closeQuartersOverride: closeOverrideFor(choice),
          closeRangeConfirmations: closeRangeChoices.filter(option => confirmedNearest[option.id]).map(option => option.confirmation),
          smokeCover: smokeFor(choice, target),
          plasmaWarhead: warhead && warheadSource === choice.attacker ? true : undefined,
          miracle: attackMiracle && { die: attackMiracle.die, kind: attackMiracle.kind },
          pain: painSelection,
          daemonicPatrons: patronUnit && patronSelection === patronUnit ? true : undefined,
          attackAbilities: selectedAbilities.map(({ rule, source, key, targets }) => ({ rule, source, target: targets ? attackAbilityTargets[key] : undefined })),
          novaCharge: novaCharge && { source: novaCharge.attacker, weapon: novaCharge.index },
          resourceTransmutation,
          righteousRepugnance: repugnanceDie?.id,
          rapturousBlows: rapturousDie?.id,
          righteousRage: selectedRage.length ? selectedRage : undefined,
          triptych: canUseTriptych && triptych.length ? triptych : undefined,
          coldAndCalculating: calculation,
          darkPact: darkPact && makePact ? { unholy: darkPact.unholy && unholyBloodshed ? true : undefined,
            contract: darkPact.contractEligible && invokeContract ? true : undefined } : undefined,
          precisionTarget: precisionFor(choice, target),
          allocatePrecision: canAllocatePrecision && allocatePrecision ? true : undefined,
          commandReroll: offerCommandReroll ? true : undefined,
          indirect: indirectShooting || undefined, spotter: spotterFor(choice),
          splitTargets: melee ? splitsFor(choice, target) : undefined,
          duplicateWeaponChoice: duplicateFor(choice), psychicIgnore: psychicFor(choice), salvoesIgnore: salvoesFor(choice),
          attackOrder: ordered ? attackOrder?.flatMap(group => group.profiles.flatMap(profile => profile.members)) : undefined,
          additionalWeapons: weapons.length ? weapons : undefined });
        setAttackOrder(undefined);
        if (patronUnit && patronSelection === patronUnit) onPatronSelection();
        setSelectedAttackAbilities([]);
        setAttackAbilityTargets({});
        setWeaponModes({});
        setExtraWeaponModes({});
        setDuplicateWeaponModes({});
        setSalvoesIgnores({});
        setCloseQuarters({});
        setConfirmedNearest({});
        setSmokeCover({});
        setAllocatePrecision(false);
        setWeaponCounts({});
        setTransmuteSource(undefined);
        setNovaChargeSelection(undefined);
        setVahlMiracle(undefined);
        setSettings(false);
      }
    }}>
      <p>{reaction ? 'Соперник подтверждает видимость цели реакции и допустимость выстрела.' : melee ? 'Соперник подтверждает объявленные атаки перед броском.' : indirectShooting ?
        'Укажите наблюдателя, только если стреляющий отряд оставался неподвижным, а наблюдатель видит цель. Соперник подтверждает видимость.' :
        'Оба игрока подтверждают допустимость выстрела. Выберите цель без укрытия и дополнительных эффектов.'}</p>
      <label>Оружие модели <select value={choice?.id ?? ''} onChange={event => {
        setSelected(event.target.value);
        setAdditional([]);
        setWeaponTargets({});
        setSplitAllocations({});
        setIndirect(false);
        setSpotters({});
        setPrecisionTargets({});
        setMiracleAttack('');
        setPainAttack(undefined);
        setMakePact(false);
        setUnholyBloodshed(false);
      }} required>
        <option value="">Выбрать</option>
        {choices.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
      </select></label>
      {choice && weaponCountField(choice)}
      {choice && psychicModifierField(choice)}
      {choice && salvoesModifierField(choice)}
      {choice && duplicateFields(choice)}
      {closeRangeChoices.map(option => <label key={option.id}>
        <input type="checkbox" checked={!!confirmedNearest[option.id]} onChange={event =>
          setConfirmedNearest(current => ({ ...current, [option.id]: event.target.checked }))} />
        {option.rule} · {option.text} · более близкие цели вне видимости ({option.nearer})
      </label>)}
      {canShootIndirect && <label><input type="checkbox" checked={indirectShooting}
        onChange={event => setIndirect(event.target.checked)} />Непрямая стрельба</label>}
      {activeWeaponModes.map(option => option.existing || option.modes.length === 1 ?
        <span key={option.source}>{option.rule.rule} · {weaponModeNames[option.existing ?? option.modes[0]]}
          {option.existingExtra && ' + ' + weaponModeNames[option.existingExtra]}</span> :
        <div key={option.source}><label>{option.rule.rule}
          <select value={weaponModes[option.source] ?? ''} onChange={event => {
            const mode = option.modes.find(mode => mode === event.target.value);
            setWeaponModes(current => ({ ...current, [option.source]: mode }));
          }}>
            <option value="">Выберите режим</option>
            {option.modes.map(mode => <option value={mode} key={mode}>{weaponModeNames[mode]}</option>)}
          </select>
        </label>
        {option.allowsExtra && <label>Untapped Power
          <select value={extraWeaponModes[option.source] === weaponModes[option.source] ? '' : extraWeaponModes[option.source] ?? ''}
            onChange={event => {
              const extra = option.modes.find(mode => mode === event.target.value);
              setExtraWeaponModes(current => ({ ...current, [option.source]: extra }));
            }}>
            <option value="">Выберите дополнительный режим</option>
            {option.modes.filter(mode => mode !== weaponModes[option.source]).map(mode =>
              <option value={mode} key={mode}>{weaponModeNames[mode]}</option>)}
          </select>
        </label>}</div>)}
      {!!otherWeapons.length && <details><summary>Другое оружие этого отряда</summary>
        {otherWeapons.map(entry => <div key={entry.id}><label>
          <input type="checkbox" checked={additional.includes(entry.id)} disabled={!canAddDeckWeapon(entry)} onChange={event => {
            const checked = event.target.checked;
            setAdditional(current => checked ? [...current.filter(id => !choices.some(other => other.id === id &&
              (mixesSidearms(entry, other) || melee && other.attacker === entry.attacker &&
                (entry.extraAttacks ? other.extraAttacks && matchingModes(entry, other) : !other.extraAttacks)))), entry.id] :
              current.filter(id => id !== entry.id));
          }} />{entry.label}
        </label>
        {additional.includes(entry.id) && closeFields(entry)}
        {additional.includes(entry.id) && weaponCountField(entry)}
        {additional.includes(entry.id) && psychicModifierField(entry)}
        {additional.includes(entry.id) && salvoesModifierField(entry)}
        {additional.includes(entry.id) && duplicateFields(entry)}
        {additional.includes(entry.id) && smokeField(entry, weaponTargets[entry.id] || target)}
        {additional.includes(entry.id) && !overwatch && targets.length > 1 && <label>Цель для {entry.label}
          <select value={weaponTargets[entry.id] ?? ''} onChange={event => {
            const value = event.target.value;
            setWeaponTargets(current => ({ ...current, [entry.id]: value }));
          }}>
            <option value="">Как у основного оружия</option>
            {targetOptions(entry)}
          </select>
        </label>}
        {additional.includes(entry.id) && !!target && !inRange(entry, weaponTargets[entry.id] || target) &&
          <small>{melee ? 'Выберите цель в зоне боя этой модели.' : 'Выберите цель в дальности этого оружия.'}</small>}
        {additional.includes(entry.id) && splitFields(entry, weaponTargets[entry.id] || target)}
        {additional.includes(entry.id) && spotterField(entry)}
        {additional.includes(entry.id) && precisionField(entry, weaponTargets[entry.id] || target)}</div>)}
      </details>}
      {choice && closeFields(choice)}
      {choice && smokeField(choice, target)}
      <label>Целевой отряд <select value={choice && inRange(choice, target) ? target : ''}
        onChange={event => setTarget(event.target.value)} required disabled={!choice}>
        <option value="">Выбрать</option>
        {targetOptions(choice)}
      </select></label>
      {choice && !targets.some(model => inRange(choice, model.id)) &&
        <p role="status">{choice.range === null ? 'Нет целей в зоне боя этой модели.' : `Нет целей в пределах ${choice.range}″.`}</p>}
      {choice && splitFields(choice, target)}
      {choice && spotterField(choice)}
      {choice && precisionField(choice, target)}
      {canAllocatePrecision && <label><input type="checkbox" checked={allocatePrecision}
        onChange={event => setAllocatePrecision(event.target.checked)} />Precision · выбрать видимую модель после бросков на ранение</label>}
      {transmuteOptions.length > 0 && <label>Resource Transmutation · 1 YP
        <select value={resourceTransmutation ?? ''} onChange={event => setTransmuteSource(event.target.value || undefined)}>
          <option value="">Пропустить</option>
          {transmuteOptions.map(model => <option key={model.id} value={model.id}>{model.name} · {model.id}</option>)}
        </select>
      </label>}
      {!!attackMiracleOptions.length && <label>Miracle Die
        <select aria-label="Miracle Die" value={attackMiracle?.key ?? ''} onChange={event => setMiracleAttack(event.target.value)}>
          <option value="">Обычные броски</option>
          {attackMiracleOptions.map(option => <option key={option.key} value={option.key}>{option.kind} · {option.value}</option>)}
        </select>
      </label>}
      {!!painRules.length && <label>{painRules.join(', ')} · 1 Pain token
        <select aria-label="Power from Pain" value={painSelection ?? ''} onChange={event => {
          setPainAttack(painAttackModes.find(option => option === event.target.value));
          setSplitAllocations({});
        }}>
          <option value="">Не тратить жетон</option>
          {malys ? <><option value="lethal">Lethal Hits</option><option value="sustained">Sustained Hits 1</option></> :
            wracks ? <><option value="controlled">3 атаки</option><option value="hazardous">4 атаки · Hazardous</option></> :
              <option value="empower">Empower</option>}
        </select>
      </label>}
      {patronsOption}
      {attackOptions.map(option => option.targets ? <label key={option.key}>{option.rule}
        <select value={attackAbilityTargets[option.key] ?? ''} onChange={event => {
          const target = event.target.value;
          setAttackAbilityTargets(current => ({ ...current, [option.key]: target }));
          setSelectedAttackAbilities(current => target ? [...new Set([...current, option.key])] : current.filter(key => key !== option.key));
        }}>
          <option value="">Не применять</option>
          {option.targets.map(model => <option key={model.id} value={model.id}>{model.name} · {model.id}</option>)}
        </select>
      </label> : <label key={option.key} title={option.rule === 'Frenzied Metabolism'
        ? '+1 к ранению, после атак D6: на 2+ модель получает D3 смертельных ран' : undefined}>
        <input type="checkbox" checked={selectedAttackAbilities.includes(option.key)} onChange={event => setSelectedAttackAbilities(current =>
          event.target.checked ? [...current, option.key] : current.filter(key => key !== option.key))} />{option.rule}
      </label>)}
      {!!novaWeapons.length && <label>Nova Charge · Devastating Wounds
        <select value={novaCharge?.id ?? ''} onChange={event => setNovaChargeSelection(event.target.value || undefined)}>
          <option value="">Не применять</option>
          {novaWeapons.map(weapon => <option key={weapon.id} value={weapon.id}>{weapon.weapon.name}</option>)}
        </select>
      </label>}
      {!!repugnanceDice.length && <label>Righteous Repugnance
        <select value={repugnanceDie?.id ?? ''} onChange={event => setVahlMiracle(event.target.value ? Number(event.target.value) : undefined)}>
          <option value="">Не применять</option>
          {repugnanceDice.map(die => <option key={die.id} value={die.id}>Сбросить Miracle Die {die.value}</option>)}
        </select>
      </label>}
      {!!rapturousDice.length && <label>Rapturous Blows
        <select value={rapturousDie?.id ?? ''} onChange={event => setPalatineMiracle(event.target.value ? Number(event.target.value) : undefined)}>
          <option value="">Не применять</option>
          {rapturousDice.map(die => <option key={die.id} value={die.id}>Сбросить Miracle Die {die.value}</option>)}
        </select>
      </label>}
      <RighteousRageDice dice={rageDice} selected={selectedRage} select={setRageMiracles} />
      {canUseTriptych && <TriptychChoice selected={triptych} select={setTriptych} />}
      {!!calculations.length && <label>Cold and Calculating
        <select value={calculation ?? ''} onChange={event => setCalculationChoice(event.target.value)}>
          <option value="">Не применять</option>
          {calculations.map(mode => <option key={mode} value={mode}>{coldCalculationLabels[mode]}</option>)}
        </select>
      </label>}
      {darkPact && <label><input type="checkbox" checked={makePact} onChange={event => setMakePact(event.target.checked)} />Dark Pacts</label>}
      {choice && (snapshot.scores?.[me]?.cp || stratagemDiscounts(snapshot, me, choice.attacker, 'commandReroll').size) > 0 &&
        <label><input type="checkbox" checked={offerCommandReroll} onChange={event => setOfferCommandReroll(event.target.checked)} />
          Предлагать Command Re-roll для бросков атаки</label>}
      {darkPact?.unholy && makePact && <label><input type="checkbox" checked={unholyBloodshed}
        onChange={event => setUnholyBloodshed(event.target.checked)} />Unholy Bloodshed</label>}
      {darkPact?.contractEligible && makePact && <label><input type="checkbox" checked={invokeContract}
        onChange={event => setInvokeContract(event.target.checked)} />Debt to the Soul Forge</label>}
      {pactInEffect && <p role="status">Dark Pacts · {pactInEffect.both ? 'Lethal Hits и Sustained Hits 1' :
        pactInEffect.mode === 'lethal' ? 'Lethal Hits' : 'Sustained Hits 1'}</p>}
      {warhead && choice && <label><input type="checkbox" checked={warheadSource === choice.attacker}
        onChange={event => setWarheadSource(event.target.checked ? choice.attacker : undefined)} />
        Plasma Warhead · отрядов в 6″: {warhead.targets.length}</label>}
      {tooManyInstances && <p role="status">Распределите экземпляры оружия между профилями.</p>}
      {overwatchChoice && (overwatchOptions.length > 1 || overwatchChoice.key !== 'regular') && <label>Вариант Fire Overwatch
        <select value={overwatchChoice.key} onChange={event => setOverwatchSelection(event.target.value)}>
          {overwatchOptions.map(option => <option key={option.key} value={option.key}>{option.label} · {option.cost} CP</option>)}
        </select>
      </label>}
      <button disabled={!connected || !!snapshot.pending && !overwatch && !sentryDuringIngress || !!snapshot.darkPactTest || !!snapshot.floatingDeathDamage || !canSubmit}>
        {darkPact && makePact ? 'Заключить Dark Pact' : melee ? 'Предложить ближний бой' : overwatch ?
          'Предложить Fire Overwatch · ' + (overwatchChoice?.cost ?? 1) + ' CP' : 'Предложить стрельбу'}
      </button>
      {settings && mapDraft && <button type="button" onClick={clearMapAttack}>Очистить черновик</button>}
    </form></AttackSettings> : <p>Для автоматической атаки нужно выставленное оружие с базовым профилем.</p>)}
    <ManualAttack key={movementPhaseKey(snapshot)} snapshot={snapshot} me={me} connected={connected} act={act}
      patronChoice={patronSelection} setPatronChoice={onPatronSelection}
      fighters={fight?.next === me ? fight.selectable.map(unit => unit.anchor) : undefined}
      overwatchSources={overwatch && !snapshot.manualOverwatch ? live.filter(model => model.owner === me && overwatchEligible(model.id)) : []}
      overwatchChoices={overwatchChoices} />
    {snapshot.lastShot && !snapshot.lastShot.dicePools?.length && <ShotResult shot={snapshot.lastShot} />}
  </div>;
}

function ManualAttack({ snapshot, me, connected, act, fighters, overwatchSources, overwatchChoices, patronChoice, setPatronChoice }: {
  snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void; fighters?: NonNullable<Snapshot['models']>;
  overwatchSources: NonNullable<Snapshot['models']>; overwatchChoices: (id: string) => OverwatchChoice[];
  patronChoice?: string; setPatronChoice: (unit?: string) => void;
}) {
  const [targetResults, setTargetResults] = useState<Record<string, string>>({});
  const [woundResults, setWoundResults] = useState<Record<string, string>>({});
  const [casualtyOrder, setCasualtyOrder] = useState<string[]>([]);
  const [shooter, setShooter] = useState('');
  const [watchTarget, setWatchTarget] = useState('');
  const [watchChoice, setWatchChoice] = useState('');
  const [tremorTarget, setTremorTarget] = useState('');
  const [sporeWaveTarget, setSporeWaveTarget] = useState('');
  const [selectedBoosts, setSelectedBoosts] = useState<string[]>([]);
  const [sacrifices, setSacrifices] = useState<Record<string, string>>({});
  const [painChoice, setPainChoice] = useState<(typeof painAttackModes)[number]>();
  const [palatineMiracle, setPalatineMiracle] = useState<number>();
  const [rageMiracles, setRageMiracles] = useState<number[]>([]);
  const [triptych, setTriptych] = useState<TriptychModifier[]>([]);
  const [vahlMiracle, setVahlMiracle] = useState<number>();
  const [calculationChoice, setCalculationChoice] = useState('');
  const overwatch = snapshot.manualOverwatch?.owner === me ? snapshot.manualOverwatch : undefined;
  const plan = snapshot.manualAttack?.owner === me ? snapshot.manualAttack : undefined;
  const available = overwatchSources.length ? overwatchSources : fighters ?? manualShootingShooters(snapshot, me);
  const selected = plan?.unit ?? (!fighters && !overwatch && !overwatchSources.length && !activeProximityShot(snapshot, me)
    ? selectedShootingUnit(snapshot) : undefined);
  const sources = selected ? available.filter(source => source.id.startsWith(selected + '-')) : available;
  const melee = !!fighters;
  if (!sources.length || melee && snapshot.pending) return null;
  const reaction = !melee ? activeProximityShot(snapshot, me) : undefined;
  const selectedShooter = sources.find(source => source.id === shooter) ?? sources[0];
  if (overwatchSources.length) {
    const options = overwatchChoices(selectedShooter.id);
    const choice = options.find(option => option.key === watchChoice) ?? options[0];
    const targets = manualOverwatchTargets(snapshot, selectedShooter, choice?.casualty);
    const chosen = targets.find(model => model.id === watchTarget) ?? targets[0];
    return <details>
      <summary>Записать Fire Overwatch по внешним кубам</summary>
      <form onSubmit={event => {
        event.preventDefault();
        if (choice && chosen) act({ type: 'declareOverwatch', id: selectedShooter.id, discount: choice.discount,
          overwatchAbility: choice.ability, overwatchCasualty: choice.casualty, externalTarget: chosen.id.split('-').slice(0, 2).join('-') });
      }}>
        <label>Стрелявшая модель <select value={selectedShooter.id} onChange={event => setShooter(event.target.value)}>{sources.map(source =>
          <option key={source.id} value={source.id}>{source.name} · {source.id}</option>)}</select></label>
        <label>Вариант Fire Overwatch <select value={choice?.key ?? ''} onChange={event => setWatchChoice(event.target.value)}>{options.map(option =>
          <option key={option.key} value={option.key}>{option.label} · {option.cost} CP</option>)}</select></label>
        <label>Цель Fire Overwatch <select value={chosen?.id ?? ''} onChange={event => setWatchTarget(event.target.value)}>{targets.map(target =>
          <option key={target.id} value={target.id}>{target.unit} · {target.id.split('-').slice(0, 2).join('-')}</option>)}</select></label>
        <button disabled={!connected || !choice || !chosen}>Объявить Fire Overwatch перед бросками</button>
      </form>
    </details>;
  }
  const fightTargets = melee ? manualFightTargetUnits(snapshot, selectedShooter) : undefined;
  const sourceUnit = selectedShooter.id.split('-').slice(0, 2).join('-');
  const patronUnit = !plan && melee && !snapshot.fightOnDeath?.length ? daemonicPatronsUnit(snapshot, me, selectedShooter.id) : undefined;
  const rapturous = !plan && melee ? rapturousBlowsOption(snapshot, me, selectedShooter.id, melee) : undefined;
  const rapturousDie = rapturous?.miracles.find(die => die.id === palatineMiracle);
  const repugnance = !plan && (!reaction || !proximityShotUsesSourceOnly(reaction.rule)) && !snapshot.fightOnDeath?.length ?
    righteousRepugnanceOption(snapshot, me, selectedShooter.id, melee, !!overwatch || !!reaction) : undefined;
  const repugnanceDice = repugnance?.miracles.filter(die => die.id !== rapturousDie?.id) ?? [];
  const repugnanceDie = repugnanceDice.find(die => die.id === vahlMiracle);
  const activePalatine = melee && rapturousBlowsActive(snapshot, me, selectedShooter.id);
  const rageDice = !plan && melee ? righteousRageOption(snapshot, me, selectedShooter.id, melee)?.miracles.filter(die =>
    die.id !== rapturousDie?.id && die.id !== repugnanceDie?.id) ?? [] : [];
  const selectedRage = rageMiracles.filter(id => rageDice.some(die => die.id === id));
  const canUseTriptych = !plan && triptychOfJudgementApplies(snapshot, me, selectedShooter.id);
  const patrons = !!patronUnit && patronChoice === patronUnit;
  const calculations = !plan && !reaction && !overwatch && !snapshot.fightOnDeath?.length ?
    coldAndCalculatingOptions(snapshot, me, selectedShooter.id, melee) : [];
  const calculation = calculations.find(mode => mode === calculationChoice);
  const attackModels = reaction && proximityShotUsesSourceOnly(reaction.rule) ? [selectedShooter] : darkPactParticipants(snapshot, me, sourceUnit, melee);
  const participants = attackModels.map(model => ({ model, profile: boardModelProfile(snapshot, model) }));
  const recordSkulltaker = participants.length > 1 && participants.some(({ profile }) =>
    !!profile && hasModelRule(profile, 'Skulls for Khorne'));
  const recordSoulEater = melee && participants.length > 1 && participants.some(({ profile }) =>
    !!profile && hasModelRule(profile, 'Soul Eater'));
  const recordProphet = participants.length > 1 && participants.some(({ profile }) => !!profile && hasModelRule(profile, 'Prophet of Destruction'));
  const recordBlight = !melee && !reaction && !overwatch && participants.length > 1 && participants.some(({ profile }) =>
    !!profile && hasModelRule(profile, 'Explosive Blight'));
  const recordFury = melee && participants.length > 1 && righteousFuryActive(snapshot, me, sourceUnit);
  const recordVahl = participants.length > 1 && participants.some(({ profile }) => !!profile && hasModelRule(profile, 'Righteous Repugnance'));
  const poxwalkers = participants.filter(({ profile }) => !!profile && !profile.sourceUnit && hasModelRule(profile, 'Curse of the Walking Pox'));
  const recordPoxwalker = poxwalkers.length > 0 && poxwalkers.length !== participants.length;
  const cannon = !melee && !reaction && !overwatch && snapshot.active === me ? tremorCannon(snapshot, selectedShooter) : undefined;
  const mortar = !melee && !reaction && !overwatch && snapshot.active === me ? sporeWaveMortar(boardModelProfile(snapshot, selectedShooter)) : undefined;
  const demiseWeapons = melee ? [] : participants.flatMap(({ model, profile }) => profile?.weapons?.flatMap((weapon, index) => {
    if (weapon.range === null) return [];
    const { armourObliteration, devastatingRefrain } = attackDemiseRules(profile, weapon, !reaction && !overwatch && snapshot.active === me);
    const rule = armourObliteration ? 'Armour Obliteration' : devastatingRefrain ? 'Devastating Refrain' : undefined;
    return rule ? [{ key: `${model.id}:${index}`, model: model.id, index, label: `${rule} · ${model.name} · ${weapon.name}` }] : [];
  }) ?? []);
  const experimental = melee && plan?.pain === 'hazardous';
  const crusade = !melee && participants.some(({ model, profile }) => profile?.weapons?.some(weapon =>
    (blackCrusadeWoundsRemaining(snapshot, model.id, weapon) ?? 0) > 0));
  const needsWeapons = !!cannon || !!mortar || experimental || !!demiseWeapons.length || reaction?.rule === 'Servo-sentry' || participants.some(({ model, profile }) => profile?.rules?.some(postShotImpactNeedsWeapon) ||
    activeBondsmanGrant(snapshot, model.id)?.rule === 'Styrix’s Duty');
  const overwatchMembers = overwatch ? (snapshot.models ?? []).filter(model =>
    unitOf(model.id) === overwatch.target && model.position && model.wounds > 0) : undefined;
  const evidenceOptions = needsWeapons ? participants.flatMap(({ model, profile }) => profile?.weapons?.flatMap((weapon, index) =>
    (weapon.range === null) === melee && (reaction?.rule !== 'Servo-sentry' || servoSentryWeapon(weapon.name)) &&
      (!overwatchMembers || manualOverwatchWeaponCanTarget(snapshot, model, weapon, overwatchMembers)) ? [{ key: model.id + ':' + index, model: model.id, index,
      label: model.name + ' · ' + model.id + ' · ' + weapon.name, targeted: !melee && !overwatch && !reaction && snapshot.active === me && snapshot.phase === 2 && !!profile.rules?.some(rule => postShotImpactRules.get(rule)?.onTarget), tremor: !!cannon && normalizeKeyword(weapon.name) === 'tremor cannon',
      mortar: !!mortar && model.id === selectedShooter.id && normalizeKeyword(weapon.name) === 'plagueburst mortar' }] : []) ?? []) : [];
  const targets = new Map<string, NonNullable<Snapshot['models']>>();
  for (const model of snapshot.models ?? []) {
    if (model.owner === me || !model.position || model.wounds <= 0) continue;
    const unit = model.id.split('-').slice(0, 2).join('-');
    if (fightTargets && !fightTargets.has(unit)) continue;
    if (snapshot.formlessHorrorBlocked?.[sourceUnit + ':' + unit] === movementPhaseKey(snapshot)) continue;
    if (overwatch && overwatch.target !== unit) continue;
    if (plan && !plan.targets.includes(unit)) continue;
    if (reaction?.target && reaction.target !== unit || !melee && !reaction && thrillSeekersTargetIssue(snapshot, selectedShooter, unit)) continue;
    const members = targets.get(unit) ?? [];
    members.push(model);
    targets.set(unit, members);
  }
  if (!melee) for (const [unit, members] of targets) {
    if (integratedTacticsExternalTargetIssue(snapshot, selectedShooter.id, members)) { targets.delete(unit); continue; }
    const limit = loneOperativeDistance(snapshot, members);
    if (attackModels.every(model => loneOperativeTargetIssue(distanceToUnit(model, members), limit) ||
        wreathedInShadowsIssue(snapshot, model, members) ||
        rosterStratagemAttackTargetIssue(snapshot, model, members))) targets.delete(unit);
  }
  const casualties = [...targets].flatMap(([unit, members]) => targetResults[unit] === 'hit'
    ? members.filter(model => woundResults[model.id] === '0') : []);
  const ovipositors = melee ? participants.flatMap(({ model, profile }) => profile && hasModelRule(profile, 'Parasitic Infection') ?
    profile.weapons?.flatMap((weapon, index) => weapon.range === null && normalizeKeyword(weapon.name) === 'barbed ovipositor' ?
      [{ key: `${model.id}:${index}`, model: model.id, index, label: model.name + ' · ' + weapon.name }] : []) ?? [] : []) : [];
  const infectionCasualties = ovipositors.length ? casualties.filter(model => hasKeyword(model.keywords, 'INFANTRY')) : [];
  const demiseCasualties = demiseWeapons.length ? casualties.filter(model => deadlyDemiseValue(snapshot, model)) : [];
  const ordered = [...casualtyOrder.filter(id => casualties.some(model => model.id === id)),
    ...casualties.filter(model => !casualtyOrder.includes(model.id)).map(model => model.id)];
  const killChoices = new Map<string, string>();
  if (recordPoxwalker) for (const dead of casualties) if (!hasKeyword(dead.keywords, 'MONSTER', 'VEHICLE')) {
    killChoices.set(dead.id, `Curse of the Walking Pox · кто уничтожил ${dead.name} · ${dead.id}`);
  }
  if (recordFury) for (const dead of casualties) killChoices.set(dead.id, `Righteous Fury · кто уничтожил ${dead.name} · ${dead.id}`);
  if (recordSkulltaker || recordSoulEater || recordProphet || recordBlight || recordVahl) for (const members of targets.values()) {
    if (!members.every(model => ordered.includes(model.id))) continue;
    const last = ordered.filter(id => members.some(model => model.id === id)).at(-1)!;
    if (recordSkulltaker && members.some(model => hasKeyword(model.keywords, 'CHARACTER'))) {
      killChoices.set(last, 'Skulls for Khorne · кто уничтожил отряд ' + members[0].unit);
    } else if (recordSoulEater || recordProphet || recordBlight || recordVahl) killChoices.set(last, (recordSoulEater ? 'Soul Eater' : recordProphet ?
      'Prophet of Destruction' : recordBlight ? 'Explosive Blight' : 'Righteous Repugnance') +
      ' · кто уничтожил отряд ' + members[0].unit);
  }
  const hasTargets = [...targets.keys()].some(unit => targetResults[unit]);
  const treason = !melee && treasonOfTzeentchApplies(snapshot, selectedShooter.id);
  const declaredTargets = [...targets.keys()].filter(unit => targetResults[unit]);
  const closeRangeChoices = !plan && !melee ? participants.flatMap(({ model, profile }) =>
    profile?.weapons?.flatMap((weapon, index) => weapon.range === null ? [] : declaredTargets.flatMap(unit => {
      const option = closestAttackRuleOption(snapshot, model, unit, weapon, { overwatch: !!overwatch });
      if (!option?.canConfirm) return [];
      return [{ id: [model.id, index, unit, ...option.nearer.map(entry => entry.unit)].join(':'), rule: option.rule,
        confirmation: { attacker: model.id, weapon: index, target: unit },
        label: `${model.name} · ${weapon.name} → ${targets.get(unit)?.[0].unit}`,
        nearer: option.nearer.map(entry => entry.name).join(', ') }];
    })) ?? []) : [];
  const smokeChoices = !plan && !melee && !reaction && !overwatch ? declaredTargets.flatMap(unit => {
    const screens = smokescreenCoverSources(snapshot, me === 1 ? 2 : 1, unit);
    return screens.length ? participants.map(({ model }) => ({ key: `smokescreen:${model.id}:${unit}`, model, unit, screens })) : [];
  }) : [];
  const cannonTargets = cannon ? declaredTargets.filter(unit => distanceToUnit(selectedShooter, targets.get(unit)!) <= (cannon.range ?? 0) + 1e-7) : [];
  const cannonTarget = cannonTargets.includes(tremorTarget) ? tremorTarget : '';
  const mortarTargets = mortar ? declaredTargets.filter(unit => {
    const models = targets.get(unit)!;
    return distanceToUnit(selectedShooter, models) <= (mortar.range ?? 0) + 1e-7 && !weaponTargetIssue(mortar, models) &&
      !rangedEngagementIssue(snapshot, selectedShooter, false, false, models, !!automaticWeaponAbilities(mortar)?.blast);
  }) : [];
  const mortarTarget = mortarTargets.includes(sporeWaveTarget) ? sporeWaveTarget : '';
  const boosts = !plan ? attackAbilityOptions(snapshot, me, selectedShooter.id, melee)
    .flatMap(({ rule, key, source, targets }) => rule === 'Alchemicus Familiar' || rule === 'Biological Warfare' ||
      rule === 'Banner of Macragge' || rule === 'Frenzied Metabolism' || rule === 'Pious Fervour' ||
      (rule === 'Sacrificial Dagger' || rule === 'Sacrificial Blessing') && !reaction && !overwatch && !snapshot.fightOnDeath?.length ||
      rule === ammoRuntsRule && !reaction && !overwatch
      ? [{ rule, key, source, targets }] : []) : [];
  const declaredBoosts = boosts.flatMap(({ rule, source, key, targets }) => {
    const target = sacrifices[key];
    return (targets ? targets.some(model => model.id === target) : selectedBoosts.includes(key)) ?
      [{ rule, source, target: targets ? target : undefined }] : [];
  });
  const painRules = !plan && !reaction && !overwatch ? manualPainAttackOptions(snapshot, me, selectedShooter.id, melee) : [];
  const painOptions = painRules.includes('Archon of the Poisoned Tongue') ? painAttackModes.slice(1, 3) :
    painRules.includes('Experimental Enhancements') ? painAttackModes.slice(3) : painRules.length ? painAttackModes.slice(0, 1) : [];
  const pain = painChoice && painOptions.includes(painChoice) ? painChoice : undefined;
  const unrolledTargets = [...targets.keys()].some(unit => targetResults[unit] === 'target' || plan && !targetResults[unit]);
  const waitingForDefence = !!plan && (manualDefenceOptions(snapshot).length > 0 || manualAdeptOmnissiahOptions(snapshot).length > 0);
  return <details>
    <summary>{melee ? 'Записать бой вручную' : overwatch ? 'Записать Fire Overwatch по внешним кубам' : 'Записать стрельбу по внешним кубам'}</summary>
    <form onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const killingWeapon = (id: string) => ovipositors.find(entry => entry.key === data.get('infectionWeapon:' + id)) ??
        demiseWeapons.find(entry => entry.key === data.get('demiseWeapon:' + id));
      const selected = [...targets].flatMap(([unit, members]) => {
        const result = targetResults[unit];
        if (!result || result === 'target') return [];
        const hit = result === 'hit';
        const chosen = new Set(data.getAll('weapon:' + unit));
        if (hit) for (const model of members) {
          const weapon = killingWeapon(model.id);
          if (weapon) chosen.add(weapon.key);
        }
        const weapons = evidenceOptions.filter(entry => chosen.has(entry.key) && (hit || entry.targeted)).map(({ model, index }) => ({ model, index }));
        const repulsorSaveSixes = data.get('repulsorSaveSixes:' + unit);
        const rapturousWounds = data.get('rapturousWounds:' + unit);
        const brutalAllocations = data.get('brutalAllocations:' + unit);
        return [{ unit, hit, weapons: weapons.length ? weapons : undefined,
          repulsorSaveSixes: repulsorSaveSixes === null ? undefined : Number(repulsorSaveSixes),
          rapturousWounds: rapturousWounds === null ? undefined : Number(rapturousWounds),
          brutalAllocations: brutalAllocations === null ? undefined : Number(brutalAllocations),
          thrallMortalWounds: data.has('thrallMortalWounds:' + unit) ? Number(data.get('thrallMortalWounds:' + unit)) : undefined }];
      });
      const nonFatal = selected.flatMap(({ unit, hit }) => hit ? targets.get(unit)!.flatMap(model => {
        const wounds = Number(data.get(model.id));
        return wounds > 0 && wounds < model.wounds ? [{ id: model.id, wounds }] : [];
      }) : []);
      const remaining = [...nonFatal, ...ordered.map(id => {
        const weapon = killingWeapon(id);
        return { id, wounds: 0, destroyedBy: weapon?.model ?? (String(data.get('destroyedBy:' + id) ?? '') || undefined),
          destroyedByWeapon: weapon?.index };
      })];
      const attacker = selectedShooter.id;
      if (melee) {
        const note = String(data.get('fightNote') ?? '').trim();
        if (selected.length) act({ type: 'proposeManualFight', attacker, targets: selected, remaining, note: note || undefined,
          hazardousWeapons: experimental ? Number(data.get('hazardousWeapons')) : undefined });
        else if (note) act({ type: 'recordFight', id: attacker, note });
      } else act({ type: 'proposeManualShooting', attacker, targets: selected, remaining,
        blackCrusadeWounds: crusade ? Number(data.get('blackCrusadeWounds')) : undefined,
        hazardousWeapons: treason && selected.length ? Number(data.get('hazardousWeapons')) : undefined });
      setTargetResults({});
      setWoundResults({});
      setCasualtyOrder([]);
    }}>
      <label>{melee ? 'Сражавшийся отряд' : 'Стрелявший отряд'} <select value={selectedShooter.id}
        onChange={event => { setShooter(event.target.value); setTargetResults({}); setWoundResults({}); setCasualtyOrder([]); setTremorTarget(''); setSelectedBoosts([]); setPainChoice(undefined); setPalatineMiracle(undefined); }}>{sources.map(source =>
        <option key={source.id} value={source.id}>{source.unit} · {source.id.split('-').slice(0, 2).join('-')}</option>)}</select></label>
      <ManualDarkPact snapshot={snapshot} me={me} connected={connected} act={act} id={selectedShooter.id} melee={melee ? true : undefined} />
      {!!painOptions.length && <label>{painRules.join(', ')} · 1 Pain token
        <select value={pain ?? ''} onChange={event => setPainChoice(painAttackModes.find(mode => mode === event.target.value))}>
          <option value="">Без Pain token</option>
          {painOptions.map(mode => <option key={mode} value={mode}>{{ empower: 'Empower', lethal: 'Lethal Hits', sustained: 'Sustained Hits 1',
            controlled: 'Attacks 3', hazardous: 'Attacks 4 и Hazardous' }[mode]}</option>)}
        </select>
      </label>}
      {treason && <label>Treason of Tzeentch · использовано дальнобойных орудий
        <input name="hazardousWeapons" type="number" min={1} max={600} required={hasTargets} key={sourceUnit} />
      </label>}
      {experimental && <label>Experimental Enhancements · использовано орудий ближнего боя обычных моделей
        <input name="hazardousWeapons" type="number" min={0} max={600} required={hasTargets} key={sourceUnit} />
      </label>}
      {overwatch && <p role="status">Попадания на {overwatch.hit}+. Броски на попадание нельзя перебрасывать, и попадания не считаются критическими.</p>}
      {reaction?.rule === 'Inflamed Reprisal' && <p role="status">Inflamed Reprisal · ухудшите BS на 1.</p>}
      {[...targets].map(([unit, members]) => <div key={unit}>
        <label>{members[0].unit} · {unit} <select value={targetResults[unit] || (plan ? 'target' : '')}
          onChange={event => setTargetResults(previous => ({ ...previous, [unit]: event.target.value }))}>
          {!plan && <option value="">Вне атаки</option>}
          <option value="target">Цель выбрана</option>
          <option value="miss">Без попаданий</option>
          <option value="hit">Есть попадания</option>
        </select></label>
        {(targetResults[unit] === 'hit' || targetResults[unit] === 'miss' && evidenceOptions.some(option => option.targeted)) && evidenceOptions.length > 0 && <fieldset>
          <legend>{evidenceOptions.some(option => option.targeted) ? 'Оружие, выбравшее целью ' : 'Оружие, попавшее в '}{members[0].unit}</legend>
          {evidenceOptions.some(option => option.targeted) && <small>Для Crossfire и Survey Augur укажите все объявленные орудия, включая промахнувшиеся.</small>}
          {evidenceOptions.filter(option => (targetResults[unit] === 'hit' || option.targeted) && (!option.tremor || plan?.tremorTarget === unit) &&
            (!option.mortar || plan?.sporeWaveTarget === unit)).map(option => <label key={option.key}>
            <input type="checkbox" name={'weapon:' + unit} value={option.key} />{option.label}
          </label>)}
        </fieldset>}
        {!melee && targetResults[unit] === 'hit' && repulsorGridApplies(snapshot, unit) && <label>
          {members[0].unit} · Repulsor Grid · немодифицированные шестёрки на спасбросках
          <input name={'repulsorSaveSixes:' + unit} type="number" min={0} max={600} defaultValue={0} required />
        </label>}
        {!melee && targetResults[unit] === 'hit' && mortalThrallsAlly(snapshot, unit) && <label>
          {members[0].unit} · Mortal Thralls · смертельные раны прислужникам
          <input name={'thrallMortalWounds:' + unit} type="number" min={0} max={600} defaultValue={0} required />
        </label>}
        {activePalatine && targetResults[unit] === 'hit' && <label>
          {members[0].unit} · Rapturous Blows · успешные ранения {activePalatine.name}
          <input name={'rapturousWounds:' + unit} type="number" min={0} max={600} defaultValue={0} required />
        </label>}
        {melee && targetResults[unit] === 'hit' && rosterStratagemActive(snapshot, 'Brutal Attrition', unit) && <label>
          {members[0].unit} · Brutal Attrition · распределённые атаки
          <input name={'brutalAllocations:' + unit} type="number" min={0} max={600} defaultValue={0} required />
        </label>}
        {targetResults[unit] === 'hit' && members.map(model => <label key={model.id}>{model.name} · {model.id} · осталось ран
          <input name={model.id} type="number" min={0} max={model.wounds} value={woundResults[model.id] ?? model.wounds}
            onChange={event => setWoundResults(previous => ({ ...previous, [model.id]: event.target.value }))} required />
        </label>)}
      </div>)}
      {crusade && <label>Black Crusade · потерянные раны от Devastating Wounds
        <input name="blackCrusadeWounds" type="number" min={0} max={600} defaultValue={0} required />
      </label>}
      {ordered.length > 1 && <fieldset>
        <legend>Порядок уничтожения моделей</legend>
        <ol>{ordered.map((id, index) => <li key={id}>
          {casualties.find(model => model.id === id)?.name} · {id}
          <button type="button" disabled={!index} aria-label={'Переместить раньше ' + id} onClick={() => {
            const next = [...ordered];
            [next[index - 1], next[index]] = [next[index], next[index - 1]];
            setCasualtyOrder(next);
          }}>Раньше</button>
        </li>)}</ol>
      </fieldset>}
      {[...killChoices].map(([id, label]) => <label key={id}>
          {label}
          <select name={'destroyedBy:' + id}>
            <option value="">Не указывать</option>
            {participants.map(({ model }) => <option key={model.id} value={model.id}>{model.name} · {model.id}</option>)}
          </select>
        </label>)}
      {infectionCasualties.map(dead => <label key={dead.id}>
        Parasitic Infection · чем уничтожена модель {dead.name} · {dead.id}
        <select name={'infectionWeapon:' + dead.id}>
          <option value="">Другое оружие или неизвестно</option>
          {ovipositors.map(weapon => <option key={weapon.key} value={weapon.key}>{weapon.label}</option>)}
        </select>
      </label>)}
      {demiseCasualties.map(dead => <label key={dead.id}>
        Deadly Demise · чем уничтожена модель {dead.name} · {dead.id}
        <select name={'demiseWeapon:' + dead.id}>
          <option value="">Другое оружие или неизвестно</option>
          {demiseWeapons.map(weapon => <option key={weapon.key} value={weapon.key}>{weapon.label}</option>)}
        </select>
      </label>)}
      {!plan && cannon && !!cannonTargets.length && <label>Цель Tremor cannon <select value={cannonTarget}
        onChange={event => setTremorTarget(event.target.value)}>
        <option value="">Tremor cannon не стреляет</option>
        {cannonTargets.map(unit => <option key={unit} value={unit}>{targets.get(unit)?.[0].unit}</option>)}
      </select></label>}
      {!plan && mortar && !!mortarTargets.length && <label>Цель Plagueburst mortar <select value={mortarTarget}
        onChange={event => setSporeWaveTarget(event.target.value)}>
        <option value="">Plagueburst mortar не стреляет</option>
        {mortarTargets.map(unit => <option key={unit} value={unit}>{targets.get(unit)?.[0].unit}</option>)}
      </select></label>}
      {boosts.map(option => option.targets ? <label key={option.key}>{option.rule}
        <select value={option.targets.some(model => model.id === sacrifices[option.key]) ? sacrifices[option.key] : ''}
          onChange={event => setSacrifices({ ...sacrifices, [option.key]: event.target.value })}>
          <option value="">Не применять</option>
          {option.targets.map(model => <option key={model.id} value={model.id}>{model.name} · {model.id}</option>)}
        </select></label> : <label key={option.key}>
        <input type="checkbox" checked={selectedBoosts.includes(option.key)} onChange={event => {
          const enabled = event.target.checked;
          setSelectedBoosts(previous => enabled ? [...previous, option.key] : previous.filter(key => key !== option.key));
        }} />{option.rule}
      </label>)}
      {patronUnit && <label>
        <input type="checkbox" checked={patrons} onChange={event => setPatronChoice(event.target.checked ? patronUnit : undefined)} />
        Daemonic Patrons
      </label>}
      {rapturous && <label>Rapturous Blows
        <select value={rapturousDie?.id ?? ''} onChange={event => setPalatineMiracle(event.target.value ? Number(event.target.value) : undefined)}>
          <option value="">Не применять</option>
          {rapturous.miracles.filter(die => die.id !== repugnanceDie?.id).map(die =>
            <option key={die.id} value={die.id}>Сбросить Miracle Die {die.value}</option>)}
        </select>
      </label>}
      {!!repugnanceDice.length && <label>Righteous Repugnance
        <select value={repugnanceDie?.id ?? ''} onChange={event => setVahlMiracle(event.target.value ? Number(event.target.value) : undefined)}>
          <option value="">Не применять</option>
          {repugnanceDice.map(die => <option key={die.id} value={die.id}>Сбросить Miracle Die {die.value}</option>)}
        </select>
      </label>}
      <RighteousRageDice dice={rageDice} selected={selectedRage} select={setRageMiracles} />
      {canUseTriptych && <TriptychChoice selected={triptych} select={setTriptych} />}
      {!!calculations.length && <label>Cold and Calculating
        <select value={calculation ?? ''} onChange={event => setCalculationChoice(event.target.value)}>
          <option value="">Не применять</option>
          {calculations.map(mode => <option key={mode} value={mode}>{coldCalculationLabels[mode]}</option>)}
        </select>
      </label>}
      {closeRangeChoices.map(option => <label key={option.id}>
        <input type="checkbox" name="closeRangeConfirmations" value={option.id} />
        {option.rule} · {option.label} · более близкие цели вне видимости ({option.nearer})
      </label>)}
      {smokeChoices.map(({ key, model, unit, screens }) => <label key={key}>
        Smokescreen · {model.name} → {targets.get(unit)?.[0]?.unit}
        <select name={key}>
          <option value="">Цель видна полностью</option>
          {screens.map(screen => <option key={screen.id} value={screen.id}>Цель прикрыта · {screen.name} · {screen.id}</option>)}
        </select>
      </label>)}
      {!plan && declaredTargets.length > 0 && <button type="button" disabled={!connected || !!snapshot.darkPactTest}
        onClick={event => {
          const data = new FormData(event.currentTarget.form ?? undefined);
          const checked = new Set(data.getAll('closeRangeConfirmations'));
          const smokeCover = smokeChoices.flatMap(({ key, model, unit, screens }) => {
            const source = screens.find(screen => screen.id === data.get(key));
            return source ? [{ attacker: model.id, target: unit, source: source.id }] : [];
          });
          act({ type: 'declareManualAttack', id: selectedShooter.id, melee: melee ? true : undefined, targets: declaredTargets,
            closeRangeConfirmations: closeRangeChoices.filter(option => checked.has(option.id)).map(option => option.confirmation),
            smokeCover: smokeCover.length ? smokeCover : undefined,
            tremorTarget: cannonTarget || undefined, attackAbilities: declaredBoosts.length ? declaredBoosts : undefined, pain,
            daemonicPatrons: patrons ? true : undefined, rapturousBlows: rapturousDie?.id, righteousRepugnance: repugnanceDie?.id,
            righteousRage: selectedRage.length ? selectedRage : undefined,
            triptych: canUseTriptych && triptych.length ? triptych : undefined,
            coldAndCalculating: calculation,
            sporeWaveTarget: mortarTarget || undefined });
        }}>
        Объявить цели до бросков
      </button>}
      {plan && !plan.tremorTarget && !plan.sporeWaveTarget && !plan.pain && !plan.daemonicPatrons && plan.rapturousBlows === undefined &&
        plan.righteousRepugnance === undefined && !plan.righteousRage && !plan.defenceUsed && !plan.branchingFates && !plan.rerolls?.length &&
        !plan.attackAbilities?.some(({ rule, target }) => rule === 'Banner of Macragge' || rule === 'Frenzied Metabolism' || target) &&
        <button type="button" disabled={!connected || !!snapshot.darkPactTest} onClick={() => act({ type: 'cancelManualAttack' })}>Отменить объявление атаки</button>}
      {melee && <label>Результат или причина отсутствия атак <input name="fightNote" required={!hasTargets && !plan} maxLength={200} /></label>}
      <button disabled={!connected || !!snapshot.darkPactTest || unrolledTargets || waitingForDefence || (!!cannon || !!mortar ||
        !!declaredBoosts.length || !!pain || patrons || !!rapturousDie || !!repugnanceDie || !!calculation) && !plan || !!(reaction || overwatch) && !hasTargets}>{melee ? (hasTargets || plan ? 'Предложить результат боя' : 'Записать бой') :
        'Предложить результат стрельбы'}</button>
    </form>
  </details>;
}

const manualMiracleRolls = { hit: 'Hit', wound: 'Wound', save: 'Save', damage: 'Damage' } as const;
const manualCommandRerollLabels = { ...manualMiracleRolls, attacks: 'Число атак', hazard: 'Hazardous' };

function ManualAttackDecisions({ snapshot, me, connected, act }: {
  snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void;
}) {
  const plan = snapshot.manualAttack;
  if (!plan || plan.sigilRetarget) return null;
  const attacking = plan.owner === me;
  const stratagems = pendingAttackStratagemOptions(snapshot);
  if (stratagems.length) return <DecisionPrompt portal title={stratagems[0].rule} active={connected && attacking}>
    {stratagems.map(({ rule, target, payment }) => <button key={[rule, payment.discount].join(':')} type="button"
      onClick={() => act({ type: 'useRosterStratagem', rule, units: [target.unit], discount: payment.discount })}>
      {rule} · {target.name} · {payment.label}
    </button>)}
    <button type="button" onClick={() => act({ type: 'declineAttackStratagem' })}>Продолжить без стратагемы</button>
  </DecisionPrompt>;
  const units = attacking ? [plan.unit] : plan.targets;
  const dance = activeDanceOfDeath(snapshot, plan.unit);
  const activePatrons = snapshot.daemonicPatrons?.[plan.unit];
  const activePact = activeDarkPact(snapshot, plan.unit);
  const attacker = snapshot.models?.filter(model => model.id.startsWith(plan.unit + '-')) ?? [];
  const fatesStages = attacking && !plan.branchingFates ? (['hit', 'wound', 'damage'] as const)
    .filter(stage => manualAttackRerollStages(snapshot, me, plan.unit).includes(stage)) : [];
  const fatesModels = fatesStages.length ? attacker.filter(model => model.position && model.wounds > 0 && branchingFatesSource(snapshot, model)) : [];
  const robotAttackProtocol = plan.melee ? 'Conqueror Protocol' : 'Protector Protocol';
  const aegisUnits = new Map<string, string>();
  for (const model of snapshot.models ?? []) {
    const unit = model.id.split('-').slice(0, 2).join('-');
    if (model.position && model.wounds > 0 && plan.targets.includes(unit) && activeKastelanProtocol(snapshot, model) === 'Aegis Protocol') {
      aegisUnits.set(unit, model.unit);
    }
  }
  const dreadAttacker = attacker.filter(model => plan.melee ? canActAsFighter(snapshot, model) : model.position && model.wounds > 0)
    .filter(model => dreadAbilityApplies(snapshot, model, 'Doom'));
  const dreadTargets = plan.targets.map(unit => snapshot.models?.filter(model => model.id.startsWith(unit + '-') &&
    model.position && model.wounds > 0) ?? []).filter(group => group.length);
  const attackingModel = attacker.find(model => model.position && canActAsFighter(snapshot, model));
  const stance = attackingModel && activeFightStance(snapshot, attackingModel.id);
  const psychicOffence = plan.melee ? [['Might of Heroes', '+2 к Strength']] as const : [['Thunderous Force', '+6″ к дальности']] as const;
  const psychicDefence = [['Whispers of the Shadow Forest', '−1 к Hit'], ['Shrouding', '−1 к Hit'], ['Storm Caller', '−3″ к обнаружению'],
    ['Prescience', 'Save улучшен на 1'], ['Force Dome', 'InSv 4+']] as const;
  const timedNotes = new Set(dreadTargets.flatMap(([target]) => attacker.filter(model => model.position &&
    (plan.melee ? canActAsFighter(snapshot, model) : model.wounds > 0)).flatMap(model =>
    timedEnemyMarkModifiers(snapshot, model, target.id, !!plan.melee).flatMap(({ rule, effect }) => {
      if (effect === 'criticalHit') return [`${rule} · ${model.name} → ${target.unit} · Critical Hit ${unitBelowHalfStrength(snapshot, target.id) ? 4 : 5}+`];
      const text = timedMarkCombatNotes.get(effect);
      if (!text || effect === 'denyCover' && plan.melee) return [];
      const subject = ['outgoingHit', 'outgoingWound', 'weaponSkill', 'attackPenalty'].includes(effect) ? model.unit : target.unit;
      return [`${rule} · ${subject} · ${text}`];
    }))));
  const markedTargets = dreadTargets.filter(([target]) => attacker.some(model => model.position &&
    (plan.melee ? canActAsFighter(snapshot, model) : model.wounds > 0) && spiritMarkApplies(snapshot, model, target)));
  const largeTargets = plan.targets.filter(unit => snapshot.models?.some(model => model.id.startsWith(unit + '-') && model.wounds > 0 &&
    (hasKeyword(model.keywords, 'TITANIC') || hasKeyword(model.keywords, 'TOWERING'))));
  const hasInfantryTarget = plan.melee && snapshot.models?.some(model => model.wounds > 0 && hasKeyword(model.keywords, 'INFANTRY') &&
    plan.targets.some(unit => model.id.startsWith(unit + '-')));
  const blessings = new Set(plan.melee ? attacker.filter(model => canActAsFighter(snapshot, model))
    .flatMap(model => khorneMeleeBlessings(snapshot, model)) : []);
  const closeRangeWeapons = attacker.filter(model => plan.melee ? canActAsFighter(snapshot, model) : model.wounds > 0 && model.position)
    .flatMap(model => (boardModelProfile(snapshot, model)?.weapons ?? []).flatMap((weapon, index) =>
      (weapon.range === null) !== !!plan.melee ? [] : plan.targets.flatMap(unit => {
        const option = closestAttackRuleOption(snapshot, model, unit, weapon, { overwatch: snapshot.manualOverwatch?.owner === plan.owner });
        if (!option || !(option.nearest || option.canConfirm && plan.closeRangeConfirmations?.some(confirmation =>
          confirmation.attacker === model.id && confirmation.weapon === index && confirmation.target === unit))) return [];
        return [{ id: `${model.id}:${index}:${unit}`, rule: option.rule, label: `${model.name} · ${weapon.name} → ${
          snapshot.models?.find(target => target.id.startsWith(unit + '-'))?.unit ?? unit}` }];
      })));
  const warDogAuras = plan.melee ? [['Frenzied Rampage', 'переброс Hit 1']] as const :
    [['Taskmaster', 'переброс Hit 1'], ['Preysight', 'Ignores Cover'], ['Offerings for the Dark Gods', 'Sustained Hits 1']] as const;
  const painMode = snapshot.painModes?.[plan.unit];
  const painModeEffect = painMode && ({ lethal: 'Lethal Hits', sustained: 'Sustained Hits 1',
    controlled: 'Attacks 3 для моделей без CHARACTER', hazardous: 'Attacks 4 и Hazardous для моделей без CHARACTER' })[painMode];
  const tauNotes = !plan.melee && !snapshot.manualOverwatch && !activeProximityShot(snapshot, plan.owner) ? dreadTargets.flatMap(([target]) => {
    const model = attacker.find(model => model.position && model.wounds > 0 && hasKeyword(model.keywords, "T'AU EMPIRE"));
    const effects = model && tauAttackGuidance(snapshot, model, target.id);
    if (!effects) return [];
    const modifiers = [effects.ballisticSkill && 'улучшение BS на 1', effects.ignoresCover && 'Ignores Cover',
      effects.rerollHits ? 'переброс Hit' : effects.rerollHitOnes && 'переброс Hit 1', effects.rerollWoundOnes && 'переброс Wound 1'].filter(Boolean);
    return modifiers.length ? [{ id: target.id, text: `Spotted · ${target.unit} · ${modifiers.join(' · ')}` }] : [];
  }) : [];
  return <div className="actions" aria-label="Способности для внешних бросков">
    {tauNotes.map(({ id, text }) => <span key={id} role="status">{text}</span>)}
    {!plan.melee && dreadTargets.filter(([target]) => snapshot.smokescreenUnits?.[unitOf(target.id)] === movementPhaseKey(snapshot))
      .map(([target]) => <span key={target.id} role="status">Smokescreen · {target.unit} · Benefit of Cover</span>)}
    {plan.smokeCover?.map(entry => <span key={`${entry.attacker}:${entry.target}`} role="status">
      Smokescreen · {attacker.find(model => model.id === entry.attacker)?.name} → {dreadTargets.find(([target]) =>
        unitOf(target.id) === entry.target)?.[0]?.unit} · Benefit of Cover</span>)}
    {dreadTargets.filter(([target]) => attacker.some(model => model.position && model.wounds > 0 &&
      huntedUnitEffects(snapshot, model, target.id, !!plan.melee).has('ignoreHitModifiers'))).map(([target]) =>
      <span key={target.id + ':slayers-oath'} role="status">Slayer's Oath · {target.unit} · можно игнорировать модификаторы {plan.melee ? 'WS' : 'BS'} и Hit</span>)}
    {snapshot.manualOverwatch?.owner !== plan.owner && attacker.some(model => model.position && model.wounds > 0 && gscCultDemagogueApplies(snapshot, model)) &&
      <span role="status">Cult Demagogue · переброс Hit (любой куб, единожды; кроме Snap и Indirect Shooting)</span>}
    {dreadTargets.flatMap(([target]) => {
      const benefit = attacker.map(model => gscIndustrialisedDestruction(snapshot, model, target)).find(Boolean);
      return benefit ? [<span key={target.id + ':industrialised'} role="status">Industrialised Destruction · {target.unit} · {benefit === 'all'
        ? 'переброс Wound 1; можно перебросить любой другой куб (каждый только один раз)' : 'переброс Wound 1'}</span>] : [];
    })}
    {plan.attackAbilities?.some(({ rule }) => rule === 'Banner of Macragge') &&
      <span role="status">Banner of Macragge · +1 Attacks и Strength для атак ближнего боя</span>}
    {plan.melee && attacker.filter(model => piousFervourDecision(snapshot, model.id)?.use ||
      plan.attackAbilities?.some(({ rule, source }) => rule === 'Pious Fervour' && source === model.id)).map(marshal =>
      <span key={marshal.id} role="status">Pious Fervour · {marshal.name} · +{piousFervourBonus(snapshot, marshal)} Attacks</span>)}
    {plan.attackAbilities?.filter(({ rule }) => rule === 'Frenzied Metabolism').map(({ source }) =>
      <span key={source} role="status">Frenzied Metabolism · +1 к Wound модели {source} · после атак D6, на 2+ D3 смертельных ран</span>)}
    {plan.attackAbilities?.flatMap(({ rule, source }) => {
      const caster = attacker.find(model => model.id === source && model.wounds > 0);
      if (!caster) return [];
      const blessing = snapshot.sacrificialBlessings?.[source];
      const text = rule === 'Sacrificial Dagger' ? '+1 к Hit и Wound для Psychic' :
        rule === 'Sacrificial Blessing' && blessing?.phase === movementPhaseKey(snapshot) ? `+${blessing.bonus} к Attacks и Strength для Psychic` : undefined;
      return text ? [<span key={`${source}:${rule}`} role="status">{rule} · {caster.name} · {text}</span>] : [];
    })}
    {dance === 'Hero’s Prowess' && <span role="status">Hero’s Prowess · переброс Hit 1</span>}
    {dance === 'Villain’s Doom' && <span role="status">Villain’s Doom · +1 к Wound</span>}
    {dreadTargets.filter(([target]) => activeDanceOfDeath(snapshot, target.id) === 'Trickster’s Grace')
      .map(([target]) => <span key={target.id + ':trickster'} role="status">{target.unit} · Trickster’s Grace · −1 к Hit</span>)}
    {plan.melee && acceleratedWeaponSkill(snapshot, plan.unit) && <span role="status">Accelerator Mandible · улучшение Weapon Skill на 1</span>}
    {attacker.filter(model => model.position && (plan.melee ? canActAsFighter(snapshot, model) : model.wounds > 0)).flatMap(model =>
      activeMovementRepairRules(snapshot, model.id).map(rule => <span key={`${model.id}:${rule}`} role="status">
        {model.name} · {rule} · {rule === 'Clever Know-wotz' ? '+1 к Hit' :
          `можно игнорировать модификаторы ${rule === 'Master of the Forge' && !plan.melee ? 'BS, ' : ''}Hit и Wound`}
      </span>))}
    {plan.melee && attacker.some(model => canActAsFighter(snapshot, model) && lionAuraApplies(snapshot, model, 'Martial Exemplar')) &&
      <span role="status">Martial Exemplar · переброс Hit 1 и Wound 1 в ближнем бою</span>}
    {dreadTargets.filter(([target]) => lionAuraApplies(snapshot, target, 'No Hiding from the Watchers')).map(([target]) =>
      <span key={target.id + ':watchers'} role="status">{target.unit} · No Hiding from the Watchers · Feel No Pain 5+ против Psychic и смертельных ран</span>)}
    {dreadTargets.flatMap(([target]) => {
      const unit = target.id.split('-').slice(0, 2).join('-');
      if (snapshot.watcherPhases?.[unit] === plan.phase) return [<span key={unit + ':watcher'} role="status">
        {target.unit} · Watcher in the Dark · Feel No Pain 4+ против смертельных ран
      </span>];
      return target.owner === me && manualWatcherOption(snapshot, unit) ? [<button key={unit + ':watcher'} type="button" disabled={!connected}
        onClick={() => act({ type: 'resolveWatcher', use: true, target: unit })}>
        {target.unit} · Получена смертельная рана · Watcher in the Dark
      </button>] : [];
    })}
    {plan.melee && attacker.some(model => canActAsFighter(snapshot, model) && matriarchAuraApplies(snapshot, model, 'Petals of the Bloody Rose')) &&
      <span role="status">Petals of the Bloody Rose · AP оружия ближнего боя улучшен на 1</span>}
    {!plan.melee && attacker.some(model => model.position && model.wounds > 0 && matriarchAuraApplies(snapshot, model, 'Simulacrum of the Argent Shroud')) &&
      <span role="status">Simulacrum of the Argent Shroud · переброс Wound 1 дальнобойных атак</span>}
    {dreadTargets.filter(([target]) => matriarchAuraApplies(snapshot, target, 'Icon of the Valorous Heart')).map(([target]) =>
      <span key={target.id + ':valorous'} role="status">{target.unit} · Icon of the Valorous Heart · Feel No Pain 6+</span>)}
    {activePostShotEffects(snapshot, plan.unit).some(effect => effect.rule === 'Prophet of Destruction') &&
      <span role="status">Prophet of Destruction · переброс Wound 1</span>}
    {plan.melee && righteousFuryActive(snapshot, plan.owner, plan.unit) && <span role="status">Righteous Fury · +1 Strength для ближнего боя</span>}
    {attacker.filter(model => model.wounds > 0 && model.position && (snapshot.soulEaterAttacks?.[model.id] ?? 0) > 0).map(model =>
      <span key={model.id + ':soul-eater'} role="status">{model.name} · Soul Eater · +{snapshot.soulEaterAttacks?.[model.id]} Attacks</span>)}
    {markedTargets.map(([target]) => <span key={target.id + ':spiritMark'} role="status">Spirit Mark · {target.unit} · Sustained Hits 1</span>)}
    {plan.melee && attacker.some(model => canActAsFighter(snapshot, model) && activeEversorOverkill(snapshot, model.id) &&
      model.movedOnTurn === cpTurn(snapshot)) && <span role="status">Overkill · +3 атаки оружия Eversor Assassin</span>}
    {attacker.some(model => model.position && model.wounds > 0 && activeKastelanProtocol(snapshot, model) === robotAttackProtocol) &&
      <span role="status">{robotAttackProtocol} · +2 атаки оружия Kastelan Robots</span>}
    {[...aegisUnits].map(([unit, name]) => <span key={unit + ':aegis'} role="status">{name} · Aegis Protocol · +1 Toughness моделей Kastelan Robots</span>)}
    {dreadTargets.filter(([target]) => psychicBarrierActive(snapshot, target.id)).map(([target]) =>
      <span key={`${target.id}:psychicBarrier`} role="status">{target.unit} · Psychic Barrier · InSv 4+</span>)}
    {dreadTargets.flatMap(group => group.filter(target => activeMomentShackle(snapshot, target) === 'invulnerable').map(target =>
      <span key={`${target.id}:momentShackle`} role="status">{target.name} · Moment Shackle · InSv 3+</span>))}
    {plan.melee && attacker.filter(model => canActAsFighter(snapshot, model) && activeMomentShackle(snapshot, model) === 'axe').map(model =>
      <span key={`${model.id}:momentShackle`} role="status">{model.name} · Moment Shackle · Watcher’s Axe +3 A</span>)}
    {attacker.some(model => canActAsFighter(snapshot, model) && commanderModeApplies(snapshot, model, 'Paragon of Hatred')) &&
      <span role="status">Paragon of Hatred · переброс Hit</span>}
    {dreadTargets.filter(group => group.some(target => commanderModeApplies(snapshot, target, 'Mark of Chaos Ascendant'))).map(([target]) =>
      <span key={`${target.id}:markOfChaos`} role="status">{target.unit} · Mark of Chaos Ascendant · InSv 4+</span>)}
    {plan.melee && attacker.some(model => canActAsFighter(snapshot, model) && commanderModeApplies(snapshot, model, 'Driven by Ultimate Rage')) &&
      <span role="status">Driven by Ultimate Rage · переброс Hit 1 и Wound 1</span>}
    {attackingModel && psychicOffence.filter(([rule]) => unitPsychicActive(snapshot, attackingModel.id, rule)).map(([rule, effect]) =>
      <span key={rule} role="status">{rule} · {effect}</span>)}
    {attackingModel && psychicMarkActive(snapshot, attackingModel.id, "Tempest's Wrath") &&
      <span role="status">Tempest's Wrath · −1 к Hit</span>}
    {plan.melee && stance === 'strength' && <span role="status">Adaptive Instincts · +1 к Strength</span>}
    {plan.melee && stance === 'hitBonus' && <span role="status">Bladeguard · +1 к Hit</span>}
    {dreadTargets.flatMap(([target]) => psychicDefence.filter(([rule]) => unitPsychicActive(snapshot, target.id, rule)).map(([rule, effect]) =>
      <span key={`${target.id}:${rule}`} role="status">{target.unit} · {rule} · {effect}</span>))}
    {!plan.melee && dreadTargets.filter(([target]) => psychicMarkActive(snapshot, target.id, 'Soul Sight')).map(([target]) =>
      <span key={`${target.id}:soulSight`} role="status">{target.unit} · Soul Sight · Ignores Cover</span>)}
    {plan.melee && dreadTargets.flatMap(([target]) => {
      const mode = activeFightStance(snapshot, target.id);
      return mode === 'toughness' ? [<span key={`${target.id}:toughness`} role="status">{target.unit} · Adaptive Instincts · +1 к Toughness</span>] :
        mode === 'hitPenalty' ? [<span key={`${target.id}:hitPenalty`} role="status">{target.unit} · Bladeguard · −1 к Hit</span>] : [];
    })}
    {!plan.melee && snapshot.attackAbilityUses?.[attackAbilityKey(ammoRuntsRule, plan.unit)] === plan.phase &&
      <span role="status">Ammo Runts · +1 к Hit</span>}
    {!plan.melee && nazdregKnowWotzApplies(snapshot, plan.unit) &&
      <span role="status">Nazdreg’s Know‑wotz · Ignores Cover</span>}
    {painEmpowered(snapshot, plan.unit) && Object.entries(manualPainEffects).filter(([rule, effect]) =>
      painUnitRule(snapshot, plan.owner, plan.unit, rule) && (effect || (rule === 'Experimental Enhancements' ?
        painMode === 'controlled' || painMode === 'hazardous' : painMode === 'lethal' || painMode === 'sustained'))).map(([rule, effect]) => <span key={rule} role="status">
      {rule} · {effect || painModeEffect}
    </span>)}
    {blessings.has('Martial Excellence') && <span role="status">Martial Excellence · Sustained Hits 1 в melee</span>}
    {activePact?.both && <span role="status">Dark Pacts · Lethal Hits и Sustained Hits 1</span>}
    {plan.melee && (plan.daemonicPatrons || activePatrons?.phase === plan.phase && activePatrons.invoked) &&
      <span role="status">Daemonic Patrons · Critical Wound 3+</span>}
    {plan.melee && rapturousBlowsActive(snapshot, plan.owner, plan.unit) &&
      <span role="status">Rapturous Blows · +1 смертельная рана за каждое успешное ранение Palatine</span>}
    {plan.righteousRage && <span role="status">Righteous Rage · {snapshot.models?.find(model => model.id === plan.righteousRage?.bearer)?.name}
      {' · +'}{plan.righteousRage.bonus} A/S</span>}
    {!!plan.triptych?.length && <span role="status">Triptych of Judgement · {plan.triptych.join(', ')}</span>}
    {attacker.filter(model => snapshot.righteousRepugnance?.[model.id] === plan.phase).map(model =>
      <span key={model.id + ':repugnance'} role="status">Righteous Repugnance · {plan.melee ? 'Lance of Illumination' : 'Fidelis'} · +3 Attacks</span>)}
    {attackingModel && activePlague(snapshot, attackingModel) === 'Skullsquirm Blight' && <span role="status">
      {attackingModel.unit} · Skullsquirm Blight · {plan.melee ? '−1 к Hit' : 'цели получают Benefit of Cover'}
    </span>}
    {dreadTargets.flatMap(([target]) => {
      const plague = activePlague(snapshot, target);
      return plague ? [<span key={target.id + ':afflicted'} role="status">
        {target.unit} · Afflicted · −1 к Toughness{plague === 'Rattlejoint Ague' && ', Save ухудшен на 1'}
      </span>] : [];
    })}
    {plan.coldAndCalculating && dreadTargets.flatMap(group => {
      const large = group.some(model => hasKeyword(model.keywords, 'MONSTER', 'VEHICLE'));
      if (large && plan.coldAndCalculating === 'sustained' || !large && plan.coldAndCalculating === 'lethal') return [];
      return [<span key={group[0].id + ':coldAndCalculating'} role="status">
        {group[0].unit} · Cold and Calculating · {large ? 'Lethal Hits' : 'Sustained Hits 1'}
      </span>];
    })}
    {plan.sporeWaveChecks?.map(({ target, roll, bonus }) => <span key={target + ':sporeWave'} role="status">
      Spore-laced Shock Waves · {snapshot.models?.find(model => model.id.startsWith(target + '-'))?.unit ?? target} · D6: {roll}{bonus ? ' + 1' : ''}
    </span>)}
    {blessings.has('Warp Blades') && <span role="status">Warp Blades · Lethal Hits в melee</span>}
    {blessings.has('Decapitating Strikes') && hasInfantryTarget && <span role="status">Decapitating Strikes · Devastating Wounds в melee против INFANTRY</span>}
    {closeRangeWeapons.map(entry => <span key={entry.id} role="status">{entry.rule} · {entry.label} ·
      {entry.rule === 'Bloody Fury' ? ' переброс Hit' : ' AP улучшен на 1'}</span>)}
    {dreadTargets.flatMap(([target]) => activePostShotEffects(snapshot, target.id).flatMap(effect => {
      const config = postShotImpactRules.get(effect.rule);
      const note = config?.grantsIgnoresCover ? 'Ignores Cover (Stealth сохраняется)' : config && postShotCombatNotes.get(config.effect);
      if (!config || !note || config.effect === 'cover' && plan.melee) return [];
      const universalCover = config.effect === 'cover' && !(config.keyword || config.attackerKeywords || config.mode);
      const sources = attacker.filter(model => (plan.melee ? canActAsFighter(snapshot, model) : model.position && model.wounds > 0) &&
        postShotSupportApplies(snapshot, model, effect, !!plan.melee, !!config.psychicSupport &&
          (boardModelProfile(snapshot, model)?.weapons?.some(weapon => (weapon.range === null) === !!plan.melee &&
            hasKeyword(weapon.keywords, 'PSYCHIC')) ?? false)));
      if (!universalCover && !sources.length) return [];
      return [<span key={`${target.id}:${effect.rule}:${effect.source}`} role="status">
        {effect.rule === 'Murderous Crossfire' ? `${target.unit} · ${effect.rule}` : `${effect.rule} · ${target.unit}`} · {note}{config.psychicSupport && ' для Psychic'}
      </span>];
    }))}
    {activePostShotEffects(snapshot, plan.unit).filter(effect => postShotImpactRules.get(effect.rule)?.effect === 'hit').map(effect =>
      <span key={`${plan.unit}:${effect.rule}`} role="status">{effect.rule} · −1 к Hit</span>)}
    {[...timedNotes].map(note => <span key={note} role="status">{note}</span>)}
    {dreadAttacker.flatMap(model => dreadTargets.filter(group => group.some(target => target.battleShocked)).map(group =>
      <span key={model.id + group[0].id} role="status">{model.name} → {group[0].unit} · Doom · +1 к Wound</span>))}
    {!plan.melee && dreadTargets.filter(group => group.every(model => dreadAbilityApplies(snapshot, model, 'Darkness') ||
      hasModelRule(boardModelProfile(snapshot, model) ?? { keywords: [] }, 'Stealth')) &&
      group.some(model => dreadAbilityApplies(snapshot, model, 'Darkness'))).map(group =>
      <span key={group[0].id + ':darkness'} role="status">{group[0].unit} · Darkness · Benefit of Cover</span>)}
    {!plan.melee && dreadTargets.filter(([target]) => snapshot.hallucinogenGrenades?.[target.id.split('-').slice(0, 2).join('-')] === plan.phase)
      .map(([target]) => <span key={target.id + ':hallucinogen'} role="status">{target.unit} · Hallucinogen Grenades · Benefit of Cover</span>)}
    {harassmentSwarmApplies(snapshot, plan.unit) && <span role="status">Harassment Swarm · −1 к Hit</span>}
    {plan.melee && snapshot.mischiefMakers?.[plan.unit] === plan.phase && <span role="status">Mischief Makers · −1 к Hit</span>}
    {!plan.melee && plan.targets.filter(unit => infernalAegisApplies(snapshot, unit)).map(unit => <span key={unit} role="status">
      {snapshot.models?.find(model => model.id.startsWith(unit + '-'))?.unit} · Infernal Aegis · Benefit of Cover
    </span>)}
    {snapshot.models?.filter(model => model.wounds > 0 && model.position && plan.targets.some(unit => model.id.startsWith(unit + '-')) &&
      commanderModeApplies(snapshot, model, 'Impossible Form')).map(model => <span key={model.id} role="status">
        {model.name} · Impossible Form · −1 к Damage обычных атак
      </span>)}
    {attacker.flatMap(model => warDogAuras.filter(([rule]) => warDogAuraApplies(snapshot, model, rule)).map(([rule, effect]) =>
      <span key={model.id + rule} role="status">{model.name} · {rule} · {effect}</span>))}
    {!!largeTargets.length && attacker.filter(model => warDogAuraApplies(snapshot, model, 'Consumed with Hunger')).map(model =>
      <span key={model.id} role="status">{model.name} · Consumed with Hunger · переброс Hit по TITANIC или TOWERING</span>)}
    {plan.melee && snapshot.models?.some(model => model.wounds > 0 && hasKeyword(model.keywords, 'CHARACTER') &&
      plan.targets.some(unit => model.id.startsWith(unit + '-'))) && attacker.filter(model => canActAsFighter(snapshot, model) &&
      hasModelRule(boardModelProfile(snapshot, model) ?? { keywords: [] }, 'Bloody Spectacle')).map(model =>
      <span key={model.id + ':spectacle'} role="status">{model.name} · Bloody Spectacle · переброс Hit и Wound против отрядов CHARACTER</span>)}
    {plan.melee && attacker.flatMap(model => ([['Divine Deliverance', '+3 Attacks и Devastating Wounds'],
      ['Euphoric Strikes', '+3 Attacks и улучшенный AP'], ['Malefic Destruction', '+3 Attacks для Hellforged weapons']] as const)
      .filter(([rule]) => fightEmpowermentActive(snapshot, model.id, rule))
      .map(([rule, effect]) => <span key={model.id + rule} role="status">{model.name} · {rule} · {effect}</span>))}
    {plan.melee && attacker.flatMap(model => {
      const bonus = raiderPassengerCount(snapshot, model.id, 'visions', 'WRACKS');
      return bonus ? [<span key={model.id + ':visions'} role="status">{model.name} · Visions of Butchery · +{bonus} Attacks для Bladevanes and chainsnares</span>] : [];
    })}
    {plan.melee && attacker.filter(model => canActAsFighter(snapshot, model)).flatMap(model =>
      (boardModelProfile(snapshot, model)?.weapons ?? []).flatMap((weapon, index) =>
        meleeChargeEffects(snapshot, model, weapon).map(effect => <span key={`${model.id}:${index}:${effect.rule}`} role="status">
          {model.name} · {effect.rule} · {weapon.name} · {[
            effect.strength && `+${effect.strength} Strength`, effect.attacks && `+${effect.attacks} Attacks`,
            effect.damage && `+${effect.damage} Damage`, effect.devastating && 'Devastating Wounds', effect.lethal && 'Lethal Hits',
            effect.wound && `+${effect.wound} к Wound`, effect.criticalHit && `Critical Hit на нескорректированном ${effect.criticalHit}+`,
          ].filter(Boolean).join(', ')}
        </span>)))}
    {plan.melee && attacker.filter(model => activeAttackAbility(snapshot, model.id, 'Biological Warfare')).map(model =>
      <span key={model.id + ':biological'} role="status">{model.name} · Biological Warfare · +3 Attacks и Damage для Injector goad</span>)}
    {plan.melee && attacker.some(model => activeAttackAbility(snapshot, model.id, 'Alchemicus Familiar')) &&
      <span role="status">Alchemicus Familiar · +1 к Wound против INFANTRY</span>}
    {plan.miracles?.map(({ unit, roll, value, automaticSave }, index) => <span key={index} role="status">
      {unit} · {manualMiracleRolls[roll]} · Miracle Die {value}{automaticSave && ' · Triptych of the Macharian Crusade · successful save'}
    </span>)}
    {plan.rerolls?.map(({ unit, stage, original, value, sides, miracle }, index) => <span key={'reroll:' + index} role="status">
      {unit} · Command Re-roll · {manualCommandRerollLabels[stage]} · D{sides ?? 6} {original} → {value}{miracle !== undefined && ' · Miracle Die ' + miracle}
    </span>)}
    {plan.branchingFates && <span role="status">Branching Fates · {attacker.find(model => model.id === plan.branchingFates?.id)?.name} ·
      {' '}{manualMiracleRolls[plan.branchingFates.stage]} · {plan.branchingFates.original} → 6</span>}
    {!!fatesModels.length && <details>
      <summary>Branching Fates</summary>
      <form className="actions" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const stage = fatesStages.find(entry => entry === data.get('stage'));
        const original = Number(data.get('original'));
        if (stage) act({ type: 'useManualBranchingFates', id: String(data.get('model')), stage, original });
      }}>
        <label>Модель <select name="model">{fatesModels.map(model => <option key={model.id} value={model.id}>{model.name} · {model.id}</option>)}</select></label>
        <label>Бросок <select name="stage">{fatesStages.map(stage => <option key={stage} value={stage}>{manualMiracleRolls[stage]}</option>)}</select></label>
        <label>Исходный результат <input name="original" type="number" min={1} max={92} required /></label>
        <button disabled={!connected}>Заменить на 6</button>
      </form>
    </details>}
    {units.map(unit => {
      const stages = manualAttackRerollStages(snapshot, me, unit);
      const offers = stages.length ? commandRerollOffers(snapshot, me, unit) : [];
      if (!offers.length) return null;
      const name = snapshot.models?.find(model => model.id.startsWith(unit + '-'))?.unit ?? unit;
      return <details key={unit + ':Command Re-roll'}>
        <summary>{name} · Command Re-roll</summary>
        <form className="actions" onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const [kind, sides] = String(data.get('stage')).split(':');
          const stage = stages.find(candidate => candidate === kind);
          const offer = offers[Number(data.get('offer'))];
          if (!stage || !offer) return;
          const miracle = data.get('miracle');
          act({ type: 'useManualAttackReroll', id: unit, stage, sides: sides === '3' ? 3 : undefined,
            original: Number(data.get('original')), discount: offer.source || undefined,
            ...(typeof miracle === 'string' && miracle ? { miracle: Number(miracle) } : {}) });
        }}>
          <label>Бросок <select name="stage">{stages.flatMap(stage => [
            <option key={stage + ':6'} value={stage + ':6'}>{manualCommandRerollLabels[stage]} · D6</option>,
            ...(stage === 'attacks' || stage === 'damage' ? [<option key={stage + ':3'} value={stage + ':3'}>{manualCommandRerollLabels[stage]} · D3</option>] : []),
          ])}</select></label>
          <label>Исходный куб <input name="original" type="number" min={1} max={6} required /></label>
          <label>Стоимость <select name="offer">{offers.map((offer, index) =>
            <option key={offer.source} value={index}>{offer.name} · {offer.cost} CP</option>)}</select></label>
          {!!miracleOptions(snapshot, me, unit).length && <label>Miracle Die (Hit/Wound/Save/Damage)
            <select name="miracle" defaultValue=""><option value="">Обычный переброс</option>
              {miracleOptions(snapshot, me, unit).map(die => <option key={die.id} value={die.id}>{die.value}</option>)}
            </select></label>}
          <button disabled={!connected}>Перебросить куб</button>
        </form>
      </details>;
    })}
    {units.flatMap(unit => miracleOptions(snapshot, me, unit).flatMap(die =>
      (attacking ? ['hit', 'wound', 'damage'] as const : ['save'] as const).map(roll =>
        <button type="button" key={unit + ':' + roll + ':' + die.id} disabled={!connected ||
          !!snapshot.pending && snapshot.pending.type !== 'transition' || !!snapshot.darkPactTest}
          onClick={() => act({ type: 'useManualAttackMiracle', id: unit, die: die.id, roll })}>
          {unit} · {manualMiracleRolls[roll]} · Miracle Die {die.value}
        </button>)))}
    {!attacking && (snapshot.models ?? []).filter(model => model.owner === me && model.position && model.wounds > 0 &&
      units.includes(unitOf(model.id)) && armyOfFaithBearer(snapshot, model, 'Triptych of the Macharian Crusade')).flatMap(model =>
      miracleOptions(snapshot, me, model.id).map(die => <button type="button" key={model.id + ':triptych:' + die.id}
        disabled={!connected || !!snapshot.pending && snapshot.pending.type !== 'transition' || !!snapshot.darkPactTest}
        onClick={() => act({ type: 'useManualAttackMiracle', id: model.id, die: die.id, roll: 'save' })}>
        {model.name} · Triptych of the Macharian Crusade · Miracle Die {die.value}
      </button>))}
  </div>;
}

function ManualDarkPact({ snapshot, me, connected, act, id, melee }: {
  snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void; id?: string; melee?: true;
}) {
  const [unholy, setUnholy] = useState(false);
  const [invokeContract, setInvokeContract] = useState(false);
  if (!id) return null;
  const active = activeDarkPact(snapshot, id);
  if (active?.awaitingAttack) return <p role="status">Dark Pacts · {active.both ? 'Lethal Hits и Sustained Hits 1' :
    active.mode === 'lethal' ? 'Lethal Hits' : 'Sustained Hits 1'}{active.unholy && ' · Unholy Bloodshed'}
    {active.contract && ' · Debt to the Soul Forge'}</p>;
  const option = darkPactOptions(snapshot, me, id, !!melee, snapshot.manualOverwatch?.owner === me);
  if (!option) return null;
  return <div className="actions">
    {option.unholy && <label><input type="checkbox" checked={unholy} onChange={event => setUnholy(event.target.checked)} />Unholy Bloodshed</label>}
    {option.contractEligible && <label><input type="checkbox" checked={invokeContract}
      onChange={event => setInvokeContract(event.target.checked)} />Debt to the Soul Forge</label>}
    <button type="button" disabled={!connected} onClick={() => act({ type: 'startManualDarkPact', id, melee,
      pact: { unholy: unholy && option.unholy ? true : undefined,
        contract: invokeContract && option.contractEligible ? true : undefined } })}>Заключить Dark Pact перед бросками</button>
  </div>;
}

function d6() {
  const byte = new Uint8Array(1);
  do { crypto.getRandomValues(byte); } while (byte[0] >= 252);
  return byte[0] % 6 + 1;
}

export function CombatCalculator() {
  const [result, setResult] = useState<ReturnType<typeof resolveAttackPool>>();
  const [error, setError] = useGameError();
  return <section className="combat-calculator">
    <h1>Разрешение атак</h1>
    <p>Рассчитайте одну группу одинаковых атак против моделей с одинаковыми защитными характеристиками.
      Введите число оставшихся ран каждой модели через запятую.</p>
    <form onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const number = (field: string) => Number(fields.get(field));
      const stat = (field: string) => {
        const value = String(fields.get(field)).trim().toUpperCase();
        return value.includes('D') ? value : Number(value);
      };
      try {
        setError('');
        setResult(resolveAttackPool({
          weapons: number('weapons'), attacks: stat('attacks'), hit: number('hit'),
          strength: number('strength'), ap: number('ap'), damage: stat('damage'),
        }, {
          toughness: number('toughness'), save: number('save'),
          invulnerable: fields.get('invulnerable') ? number('invulnerable') : undefined,
          maximumWounds: number('maximumWounds'),
          remainingWounds: String(fields.get('remainingWounds')).split(',').map(Number),
        }, d6));
      } catch {
        setResult(undefined);
        setError('Проверьте профиль оружия и защиты. Для атак и урона допустимы, например, 4, D3 и 2D6+1.');
      }
    }}>
      <fieldset><legend>Оружие</legend>
        <label>Оружий <input name="weapons" type="number" min="1" max="100" defaultValue="1" required /></label>
        <label>Атак на оружие <input name="attacks" defaultValue="4" required /></label>
        <label>Попадание от <input name="hit" type="number" min="2" max="7" defaultValue="3" required /></label>
        <label>Сила <input name="strength" type="number" min="1" max="100" defaultValue="4" required /></label>
        <label>AP <input name="ap" type="number" min="-100" max="0" defaultValue="-1" required /></label>
        <label>Урон <input name="damage" defaultValue="2" required /></label>
      </fieldset>
      <fieldset><legend>Цель</legend>
        <label>Стойкость <input name="toughness" type="number" min="1" max="100" defaultValue="4" required /></label>
        <label>Броня от <input name="save" type="number" min="2" max="7" defaultValue="3" required /></label>
        <label>Непробиваемый спасбросок от <input name="invulnerable" type="number" min="2" max="6" /></label>
        <label>Максимум ран модели <input name="maximumWounds" type="number" min="1" max="500" defaultValue="2" required /></label>
        <label>Оставшиеся раны <input name="remainingWounds" defaultValue="2, 2, 2" required /></label>
      </fieldset>
      <button>Бросить кубики атаки</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <div aria-live="polite">
      <h2>Результат атаки</h2>
      <p>Попадания ({result.hits}) · {result.hitRolls.join(', ')}</p>
      <p>Ранения ({result.wounds}) · {result.woundRolls.join(', ') || '—'}</p>
      <p>Спасброски · {result.saveRolls.join(', ') || '—'}</p>
      <p>Потеряно ран · {result.damage.reduce((sum, item) => sum + item.lost, 0)}</p>
      <p>Оставшиеся раны · {result.remainingWounds.join(', ')}</p>
    </div>}
  </section>;
}
