import {
  activeFightOnDeath, activeProximityShot, automaticWeaponAbilities, baseDistance, boardModelProfile,
  canRerollCharge, chargeFor, cleanseOptions, closingObjectiveStratagemOptions, closingRosterStratagemOptions,
  coherenceCasualtyUnits, crushingImpactOptions, ctanPowerOption, currentFightMovement, declareChargeIssue,
  destroyedObjectiveStratagemOptions, eligibleChargeTargets, explosivesOptions, fightOrder, fightSupportOptions,
  firingDeckSelections, forcedMoraleDecision, linkedFireSpotters, loneOperativeDistance, manualShootingShooters,
  openingObjectiveStratagemOptions, openingRosterStratagemOptions, plasmaWarheadOption, plunderOptions,
  rangedEngagementIssue, salvusRangeBonus, seedSporeMinesIssue, seedSporeMinesModels, selectedShootingUnit,
  shootingCompletionStratagemOptions, shootingPowerOptions, sightGeometry, stratagemDiscounts, unitPsychicActive, unitPsychicOptions,
  unitShotThisPhase, visibleToShooter, weaponTargetIssue,
  type Layout, type MissionPack, type Room, type Seat, type Snapshot,
} from '@techlab/protocol';
import { applyAction, MatchError } from './match.ts';
import { withEvaluationSeed } from './match-random.ts';

export function canApproveEmptyAiPhase(room: Room, actor: Seat, requestReason: string) {
  const { pending, active } = room.snapshot;
  const previous = room.events.at(-1);
  return pending?.type === 'transition' && !pending.reaction && !pending.endTurn &&
    !room.snapshot.willOfIron?.some(entry => entry.roll) &&
    active === actor && !pending.approvals.includes(actor) && previous?.version === room.version &&
    previous.actor === actor && !previous.voided && previous.label.endsWith(' · ИИ: ' + requestReason);
}

const objectiveActionPrimaries = new Set(['Death Trap', 'Smoke and Mirrors', 'Triangulation', 'Surveil the Foe',
  'Gather Intel', 'Secure Asset', 'Vital Link', 'Extract Relic', 'Locate and Deny', 'Vanguard Operation', 'Sabotage']);
type Model = NonNullable<Snapshot['models']>[number];

function grouped(models: Model[]) {
  const units = new Map<string, Model[]>();
  for (const model of models) {
    const unit = model.id.split('-').slice(0, 2).join('-');
    const group = units.get(unit);
    if (group) group.push(model);
    else units.set(unit, [model]);
  }
  return units;
}

function hasShot(state: Snapshot, actor: Seat, own: Model[], enemies: Model[][]) {
  if (!enemies.length) return false;
  const eligible = grouped(manualShootingShooters(state, actor));
  const models = state.models ?? [];
  const shooters = [...grouped(own)].filter(([id]) => eligible.has(id)).flatMap(([, members]) => members);
  for (const model of shooters) {
    const profile = boardModelProfile(state, model);
    // An incomplete profile may still be usable through an explicitly declared shot.
    if (!profile?.weapons) return true;
    const deck = firingDeckSelections(state, actor, model.id).weapons.map(entry => entry.weapon);
    const weapons = [...profile.weapons.filter((weapon, index) =>
      !state.spentWeapons?.includes(model.id + ':' + index) && weapon.range !== null), ...deck];
    if (!weapons.length) continue;
    const geometry = sightGeometry(state.layout, models, model, model.id);
    const rangeBonus = 6 * Number(unitPsychicActive(state, model.id, 'Thunderous Force')) + salvusRangeBonus(state, model);
    for (const weapon of weapons) {
      const abilities = automaticWeaponAbilities(weapon);
      if (linkedFireSpotters(state, model, weapon.name).length) return true;
      if (enemies.some(group => !weaponTargetIssue(weapon, group) && group.some(target => {
        const distance = baseDistance(model, target);
        const limit = Math.min((weapon.range ?? Infinity) + rangeBonus, loneOperativeDistance(state, group) ?? Infinity);
        if (distance > limit) return false;
        return (!rangedEngagementIssue(state, model, !!abilities?.closeQuarters, false, group, !!abilities?.blast) &&
          visibleToShooter(state, model, target, geometry)) ||
          (abilities?.indirectFire && !rangedEngagementIssue(state, model, !!abilities.closeQuarters, true, group, !!abilities.blast));
      }))) return true;
    }
  }
  return false;
}

export function canSkipAiPhase(state: Snapshot, actor: Seat, layouts: Layout[] = [], missions?: MissionPack) {
  if (!state.firstPlayer || state.active !== actor || state.pending || state.preBattle || state.finalScoring || state.finished ||
      state.phase < 2 || state.phase > 4 || state.attackRollWindow || state.stratagemTaxWindow || state.proximityMove ||
      state.manualAttack || state.outOfPhaseCharge || state.reanimation || forcedMoraleDecision(state) ||
      state.deadlyDemise?.length || state.deadlyDemiseDamage?.length || state.floatingDeath?.length ||
      state.floatingDeathDamage || state.emergencyDisembarkDamage ||
      activeProximityShot(state, actor) || activeFightOnDeath(state, actor).length || coherenceCasualtyUnits(state).length ||
      openingRosterStratagemOptions(state, actor).length || openingObjectiveStratagemOptions(state, actor).length ||
      destroyedObjectiveStratagemOptions(state, actor).length) return false;

  const onBoard = (state.models ?? []).filter(model => model.position && model.wounds > 0);
  const own = onBoard.filter(model => model.owner === actor);
  const units = [...grouped(own).values()];
  if (state.phase === 2) {
    if (selectedShootingUnit(state) || shootingPowerOptions(state, actor).length || shootingCompletionStratagemOptions(state, actor).length ||
        own.some(model => ctanPowerOption(state, actor, model.id) || plasmaWarheadOption(state, actor, model.id) ||
          explosivesOptions(state, actor, model.id) || explosivesOptions(state, actor, model.id, 'gheistskull') ||
          unitPsychicOptions(state, actor, model.id).length) ||
        units.some(([model]) => {
          const sources = seedSporeMinesModels(state, actor, model.id);
          return cleanseOptions(state, actor, model.id).length || plunderOptions(state, actor, model.id).length ||
            sources.length && !seedSporeMinesIssue(state, actor, sources);
        })) return false;
    const primary = state.missions?.players?.[actor]?.primary;
    if (primary && objectiveActionPrimaries.has(primary) && units.some(([model]) => !unitShotThisPhase(state, model.id))) return false;
    if (hasShot(state, actor, own, [...grouped(onBoard.filter(model => model.owner !== actor)).values()])) return false;
  }
  if (state.phase === 3 && (state.pendingChargeDeclaration || state.crushingImpactWindow ||
      units.some(group => {
        const charge = chargeFor(state, group[0].id);
        return (charge && (!charge.moved || charge.failed &&
          (canRerollCharge(state, actor, group[0].id) || canRerollCharge(state, actor, group[0].id, undefined, true) ||
            [...stratagemDiscounts(state, actor, group[0].id, 'commandReroll').keys()]
              .some(discount => canRerollCharge(state, actor, group[0].id, discount))))) ||
          crushingImpactOptions(state, actor, group[0].id) ||
          !declareChargeIssue(state, actor, group) && eligibleChargeTargets(state, actor, group).size;
      }))) return false;
  if (state.phase === 4 && (currentFightMovement(state) || fightOrder(state).next ||
      own.some(model => fightSupportOptions(state, actor, model.id)))) return false;

  try {
    const proposed = withEvaluationSeed(0, () => applyAction(state, [], actor, { type: 'request' }, layouts, missions).state);
    return proposed.pending?.type === 'transition' && !proposed.pending.reaction && !proposed.pending.endTurn &&
      !closingRosterStratagemOptions(proposed, actor).length && !closingObjectiveStratagemOptions(proposed, actor).length;
  } catch (error) {
    if (error instanceof MatchError) return false;
    throw error;
  }
}
