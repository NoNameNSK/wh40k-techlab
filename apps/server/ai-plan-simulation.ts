import { forwardTeamOpening } from './ai-forward-team.ts';
import { createHash } from 'node:crypto';
import { baseDistance, chargeFor, totalPoints, type MatchEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, decisionHistory, effectiveControl, homeDefenseValue, homeObjective, objectivePoint, playerView, type Decision } from './ai-policy.ts';
import { rosterRoles } from './ai-roles.ts';
import { activeTacticalPolicy, type TacticalPolicy } from './ai-tactical-policy.ts';
import { applyAction, MatchError } from './match.ts';
import { withEvaluationSeed } from './match-random.ts';

export type CoordinatedPlan = {
  name: string;
  opening: Decision;
  units: string[];
  delivery?: NonNullable<Decision['transportIntent']>;
  targetUnit?: string;
  targetSetupRound?: number;
  homeGuard?: string;
  screen?: { unit: string; position: { x: number; y: number } };
  missionRunner?: string;
  counterchargeSupport?: string;
  closeSupport?: boolean;
  forwardFollowUp?: Decision;
  continuation: 'mission' | 'assault' | 'protect' | 'baseline';
};
export type OpponentResponse = 'baseline' | 'contest' | 'attack';
export const coordinatedHorizon = 'through-opponent-reply' as const;

type PlanMemo = {
  decisions: Map<string, Decision[]>;
  views: WeakMap<Snapshot, { state: Snapshot; key: string }>;
  layouts: WeakMap<NonNullable<Snapshot['layout']>, string>;
  missionPacks: WeakMap<NonNullable<Snapshot['missions']>['pack'], string>;
  policies: WeakMap<TacticalPolicy, string>;
};

function memoFingerprint<T extends object>(cache: WeakMap<T, string>, key: T, serialize: () => unknown) {
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const digest = createHash('sha256').update(JSON.stringify(serialize())).digest('hex');
  cache.set(key, digest);
  return digest;
}

function memoPlayerView(state: Snapshot, memo: PlanMemo) {
  const cached = memo.views.get(state);
  if (cached) return cached;
  const view = playerView(state);
  const layout = view.layout && memoFingerprint(memo.layouts, view.layout, () => view.layout);
  const missions = view.missions && {
    ...view.missions,
    pack: memoFingerprint(memo.missionPacks, view.missions.pack, () => view.missions?.pack),
  };
  const key = createHash('sha256').update(JSON.stringify({ ...view, layout, missions })).digest('hex');
  const entry = { state: view, key };
  memo.views.set(state, entry);
  return entry;
}

type ReplyTrial = { outcome: { status: string; finishedBattle?: boolean; actions: { seat: Seat; action: Decision['action'] }[] } };

function isRoutineReply(action: Decision['action']) {
  return action.type === 'approve' || action.type === 'passFightMovement' || action.type === 'resolveDeadlyDemise';
}

export function distinctCompleteOpponentReplies(trials: ReplyTrial[], opponent: Seat) {
  return new Set(trials.flatMap(({ outcome }) => {
    if (outcome.status !== 'complete') return [];
    const reply = outcome.actions.filter(step => step.seat === opponent && !isRoutineReply(step.action)).map(step => step.action);
    return reply.length ? [JSON.stringify(reply)] : [];
  })).size;
}

type PlanTrial = { outcome: ReturnType<typeof simulateCoordinatedPlan> };

export function onlyMandatoryFinalReplies(state: Pick<Snapshot, 'round' | 'firstPlayer'>,
    trials: ReplyTrial[], opponent: Seat) {
  return state.round === 5 && state.firstPlayer === opponent && trials.length > 0 && trials.every(({ outcome }) =>
    outcome.status === 'complete' && outcome.finishedBattle &&
    outcome.actions.every(step => step.seat !== opponent || isRoutineReply(step.action)));
}

export function simulatedPointMargins(trials: PlanTrial[]) {
  const margins = trials.flatMap(({ outcome }) => outcome.status === 'complete' ? [outcome.vp - outcome.opponentVP] : []);
  if (!margins.length || margins.length !== trials.length) return;
  return { worst: Math.min(...margins), mean: margins.reduce((total, margin) => total + margin, 0) / margins.length };
}

export function simulatedMatchPoints(
    trials: { outcome: { status: string; finishedBattle?: boolean; vp?: number; opponentVP?: number } }[],
    openingMargin: number) {
  if (!trials.length || trials.some(({ outcome }) => outcome.status !== 'complete' ||
      !outcome.finishedBattle || outcome.vp === undefined || outcome.opponentVP === undefined)) return;
  return trials.reduce((points, { outcome }) => {
    const margin = openingMargin + outcome.vp! - outcome.opponentVP!;
    return points + (margin > 0 ? 1 : margin === 0 ? .5 : 0);
  }, 0);
}

export function preservesVictoryPointOutcomes(challenger: PlanTrial[], reference: PlanTrial[]) {
  const candidate = simulatedPointMargins(challenger), base = simulatedPointMargins(reference);
  return !!candidate && !!base && (candidate.worst > base.worst ||
    candidate.worst === base.worst && candidate.mean >= base.mean);
}

export function decisionUnit(decision: Decision) {
  const action = decision.action;
  const id = 'id' in action ? action.id : 'unit' in action ? action.unit :
    'attacker' in action ? action.attacker : undefined;
  if (typeof id !== 'string' || !/^\d+-\d+(?:-|$)/.test(id)) return;
  return id.split('-').slice(0, 2).join('-');
}

export function planCandidates(state: Snapshot, history: MatchEvent[], actor: Seat, policy: TacticalPolicy,
    search: NonNullable<Parameters<typeof candidates>[0]['movementSearch']> = 'expanded',
    memo?: PlanMemo, attackUnits?: readonly string[]) {
  const initial = history.find(event => !event.voided && event.after.round === state.round &&
    event.after.active === state.active && event.after.phase === 0 && !event.after.preBattle)?.after ?? state;
  const context = decisionHistory(history, state, actor);
  const view = memo && memoPlayerView(state, memo);
  const turnStart = memo && memoPlayerView(initial, memo);
  const key = memo && JSON.stringify([
    view?.key, turnStart?.key,
    actor, memoFingerprint(memo.policies, policy, () => policy), search, context, attackUnits,
  ]);
  const cached = key && memo?.decisions.get(key);
  if (cached) return cached;
  const decisions = candidates({ state: view?.state ?? playerView(state), turnStart: turnStart?.state ?? playerView(initial), actor, tacticalPolicy: policy,
    movementSearch: search, attackUnits, layouts: state.layout ? [state.layout] : [],
    missions: state.missions?.pack, profile: 'territory', autoFinish: true, ...context });
  if (memo && key && memo.decisions.size < 1000) memo.decisions.set(key, decisions);
  return decisions;
}

export function material(state: Snapshot, owner: Seat) {
  const roles = rosterRoles(state);
  const totals = new Map<string, { maximum: number; remaining: number }>();
  for (const model of state.models ?? []) {
    if (model.owner !== owner) continue;
    const unit = model.id.split('-').slice(0, 2).join('-');
    const wounds = totals.get(unit) ?? { maximum: 0, remaining: 0 };
    wounds.maximum += model.maxWounds;
    wounds.remaining += Math.max(0, model.wounds);
    totals.set(unit, wounds);
  }
  return [...totals].reduce((sum, [unit, wounds]) =>
    sum + (roles.get(unit)?.points ?? 0) * wounds.remaining / Math.max(1, wounds.maximum), 0);
}

export function planPositions(state: Snapshot, units: readonly string[]) {
  return state.models?.filter(model => model.position && units.includes(model.id.split('-').slice(0, 2).join('-')))
    .map(model => ({ id: model.id, position: model.position })) ?? [];
}

const attack = new Set(['proposeShot', 'rollCharge', 'recordFight']);
const mission = new Set(['setUnitAction', 'beginCleanse', 'beginPlunder', 'scoreSecondary']);

function decisionDestination({ action }: Decision) {
  if (action.type === 'moveUnit') return action.position;
  if (action.type === 'reformUnit') return action.moves.find(move => move.id === action.id)?.position ?? action.moves[0]?.position;
  if (action.type === 'arriveUnit') return action.placements.find(move => move.id === action.id)?.position ?? action.placements[0]?.position;
}

export function threatenedHome(state: Snapshot, actor: Seat) {
  const index = homeObjective(state, actor);
  const objective = state.layout?.objectives[index];
  if (!objective) return;
  const point = objectivePoint(objective);
  const control = effectiveControl(state)[index];
  if (!point || control?.controller !== actor) return;
  const guards = [...new Set(control.contributing.filter(id => id.startsWith(actor + '-'))
    .map(id => id.split('-').slice(0, 2).join('-')))];
  if (guards.length !== 1) return;
  const models = state.models ?? [];
  const enemies = models.filter(model => model.owner !== actor && model.wounds > 0 && model.position);
  const nearest = enemies.reduce<{ point: typeof point; gap: number } | undefined>((best, enemy) => {
    const location = enemy.position!;
    const gap = Math.hypot(location.x - point.x, location.y - point.y);
    return !best || gap < best.gap ? { point: location, gap } : best;
  }, undefined);
  if (!nearest || nearest.gap < 4 || nearest.gap > 16 ||
      new Set(models.filter(model => model.owner === actor && model.wounds > 0 && model.position)
        .map(model => model.id.split('-').slice(0, 2).join('-'))).size < 3) return;
  const offset = Math.min(6, nearest.gap * .55) / nearest.gap;
  return { guard: guards[0], point, screenPoint: { x: point.x + (nearest.point.x - point.x) * offset,
    y: point.y + (nearest.point.y - point.y) * offset } };
}

function screenMoves(options: Decision[], unit: string | undefined, position: { x: number; y: number }) {
  return options.flatMap(decision => {
    if (!decision.movement || decision.movement.features.mission < 0 || unit && decisionUnit(decision) !== unit) return [];
    const end = decisionDestination(decision);
    if (!end) return [];
    const gap = Math.hypot(end.x - position.x, end.y - position.y);
    return gap <= 3 ? [{ decision, score: decision.movement.features.safety * .2 - gap }] : [];
  }).sort((a, b) => b.score - a.score).map(({ decision }) => decision);
}

export function generateCoordinatedPlans(state: Snapshot, history: MatchEvent[], policy = activeTacticalPolicy,
    onRejected?: (decision: Decision, reason: string) => void, previousPlan?: CoordinatedPlan,
    referencePolicy = policy): CoordinatedPlan[] {
  const ranked = planCandidates(state, history, state.active, referencePolicy);
  if (!ranked[0]) return [];
  const legal = new Map<string, boolean>();
  const passes = (decision: Decision) => {
    const key = JSON.stringify(decision.action);
    const cached = legal.get(key);
    if (cached !== undefined) return cached;
    try {
      withEvaluationSeed(1717, () => applyAction(state, history, state.active, decision.action,
        state.layout ? [state.layout] : [], state.missions?.pack));
      legal.set(key, true);
      return true;
    } catch (error) {
      if (!(error instanceof MatchError)) throw error;
      legal.set(key, false);
      onRejected?.(decision, error.message);
      return false;
    }
  };
  const fallback = ranked.find(passes);
  if (!fallback) return [];
  const baseline: CoordinatedPlan = { name: 'baseline', opening: fallback, units: [], continuation: 'baseline' };
  if (state.phase !== 1 || state.pending || !state.layout) return [baseline];
  const roles = rosterRoles(state);
  const openings = planCandidates(state, history, state.active, policy, 'probe').filter(decision =>
    decision.movement || decision.transportIntent || decision.action.type === 'arriveUnit' || decision.action.type === 'rollAdvance');
  const groups = new Map<string, Decision[]>();
  for (const decision of openings) {
    const unit = decisionUnit(decision);
    if (unit) groups.set(unit, [...(groups.get(unit) ?? []), decision]);
  }
  const stationed = new Map<string, { x: number; y: number }>();
  for (const model of state.models ?? []) {
    if (model.owner !== state.active || model.wounds <= 0 || !model.position) continue;
    const unit = model.id.split('-').slice(0, 2).join('-');
    if (!stationed.has(unit)) stationed.set(unit, model.position);
  }
  const availablePartners = [...new Set([...groups.keys(), ...stationed.keys()])];
  const plans: CoordinatedPlan[] = [baseline];
  const chosen = new Set<string>();
  const team = policy.aggressiveTrade && forwardTeamOpening(state, state.active, openings, (action, from) => {
    try {
      return withEvaluationSeed(1717, () => applyAction(from, history, state.active, action,
        state.layout ? [state.layout] : [], state.missions?.pack).state);
    } catch (error) {
      if (!(error instanceof MatchError)) throw error;
    }
  });
  if (team) plans.push({ name: 'forward-team', opening: team.opening, units: [team.strike, team.screen, team.holder],
    targetUnit: team.target, missionRunner: team.holder, continuation: 'assault', homeGuard: team.holder,
    forwardFollowUp: team.followUp });
  const offensiveSearch = !!policy.prepareAttacks && policy !== referencePolicy;
  const defense = threatenedHome(state, state.active);
  if (defense) {
    for (const [unit, position] of stationed) {
      if (unit === defense.guard || Math.hypot(position.x - defense.point.x, position.y - defense.point.y) > 10) continue;
      const role = roles.get(unit);
      if (!role?.melee && !role?.trade) continue;
      const eligibleScreen = (screen: string | undefined) => !!screen && stationed.has(screen) &&
        screen !== unit && screen !== defense.guard;
      const existing = screenMoves(openings.filter(option => eligibleScreen(decisionUnit(option))), undefined, defense.screenPoint);
      const direct: Decision[] = (state.models ?? []).flatMap(model => {
        const screen = model.id.split('-').slice(0, 2).join('-');
        if (!eligibleScreen(screen) || model.position !== stationed.get(screen)) return [];
        return [{ action: { type: 'moveUnit', id: model.id, position: defense.screenPoint } }];
      });
      const opening = [...existing, ...direct].find(passes);
      const screen = opening && decisionUnit(opening);
      if (!opening || !screen) continue;
      plans.push({ name: 'screened-home', opening: { ...opening, reason: 'Прикрыть домашнюю цель · гарнизон и резерв остаются на месте' },
        units: [screen, defense.guard, unit], continuation: 'protect',
        homeGuard: defense.guard, screen: { unit: screen, position: defense.screenPoint }, counterchargeSupport: unit });
      break;
    }
  }
  const home = homeObjective(state, state.active);
  const homeControl = home >= 0 ? effectiveControl(state)[home] : undefined;
  const homeUnits = new Set(homeControl?.contributing.map(id => id.split('-').slice(0, 2).join('-')));
  const guard = decisionUnit(fallback);
  if (!offensiveSearch && guard && homeControl?.controller === state.active && homeUnits.size === 1 && homeUnits.has(guard) &&
      (fallback.movement || fallback.action.type === 'rollAdvance')) {
    const value = homeDefenseValue(state, state.active);
    if (value.primary + value.tactical + value.denial > 0) {
      const opening = openings.find(decision => decisionUnit(decision) !== guard && passes(decision));
      const lead = opening && decisionUnit(opening);
      if (opening && lead) plans.push({ name: 'hold-home', opening, units: [lead, guard], continuation: 'protect', homeGuard: guard });
    }
  }
  if (previousPlan && previousPlan.continuation !== 'baseline') {
    const revised = reviseCoordinatedPlan(previousPlan, state, state.active, openings);
    if (revised && revised.units.filter(unit => previousPlan.units.includes(unit)).length >= 2) {
      const options = openings.filter(decision => {
        const unit = decisionUnit(decision);
        return unit && unit !== revised.homeGuard && revised.units.includes(unit);
      });
      const next = options.find(decision => preference(decision, revised.continuation) && passes(decision)) ??
        options.find(decision => decision.movement && passes(decision));
      if (next) {
        plans.push({ ...revised, name: 'continue-' + revised.continuation, opening: next });
        chosen.add(JSON.stringify(next.action));
      }
    }
  }
  const delivery = openings.find(decision => {
    const passenger = decision.transportIntent && roles.get(decision.transportIntent.passenger);
    return decision.transportIntent && (!offensiveSearch || passenger?.melee || passenger?.trade) &&
      !chosen.has(JSON.stringify(decision.action)) && passes(decision);
  });
  if (delivery?.transportIntent) {
    const { carrier, passenger } = delivery.transportIntent;
    const role = roles.get(passenger);
    plans.push({ name: 'transport-delivery', opening: delivery, units: [carrier, passenger], delivery: delivery.transportIntent,
      continuation: role?.melee || role?.trade ? 'assault' : 'mission' });
    chosen.add(JSON.stringify(delivery.action));
  }
  const intents = offensiveSearch
    ? [{ name: 'staged-assault', intent: 'assault', staged: true }, { name: 'assault', intent: 'assault', staged: false }] as const
    : [{ name: 'mission', intent: 'mission', staged: false }, { name: 'assault', intent: 'assault', staged: false },
      { name: 'protect', intent: 'protect', staged: false }] as const;
  for (const { name, intent, staged } of intents) {
    const rankOpening = (decision: Decision) => {
      const features = decision.movement?.features;
      const role = roles.get(decisionUnit(decision) ?? '');
      const compatible = intent === 'mission' ? role?.action || role?.control : intent === 'assault' ?
        role?.melee || role?.trade : role?.support || role?.control;
      const value = features ? intent === 'mission' ? features.mission + features.territory :
        intent === 'assault' ? features.role + features.nextTurn : features.concealment + features.safety : 0;
      const opportunityCost = intent === 'mission' && role?.points !== undefined ?
        Math.min(3, role.points / 125) - Number(role.action) : 0;
      const stagedAttack = intent === 'assault' ? Math.min(8, (decision.movement?.attackSetup ?? 0) / 10) : 0;
      return preference(decision, intent) * 4 + Number(!!compatible) * 2 + value + stagedAttack - opportunityCost;
    };
    const room = openings.filter(decision => !chosen.has(JSON.stringify(decision.action)) && rankOpening(decision) > 0 &&
        (!offensiveSearch || !!decision.movement?.targetUnit && (!staged || !!decision.movement.attackSetup)))
      .sort((a, b) => rankOpening(b) - rankOpening(a)).find(passes);
    const lead = room && decisionUnit(room);
    if (!room || !lead) continue;
    const destination = decisionDestination(room) ?? stationed.get(lead);
    const carried = state.setup?.formations?.[state.active]?.passengers.filter(entry =>
      entry.transport.startsWith(lead + '-') && groups.has(state.active + '-' + entry.unit))
      .map(entry => state.active + '-' + entry.unit) ?? [];
    const rankPartner = (id: string, useProjectedPosition: boolean) => {
      const role = roles.get(id);
      const point = stationed.get(id);
      const gap = (position?: { x: number; y: number }) => destination && position
        ? Math.hypot(destination.x - position.x, destination.y - position.y) : 24;
      const options = groups.get(id) ?? [];
      const distance = useProjectedPosition ? options.reduce((nearest, option) => {
        const position = decisionDestination(option);
        return position ? Math.min(nearest, gap(position)) : nearest;
      }, gap(point)) : gap(point);
      const complementary = intent === 'mission' ? role?.melee || role?.trade : intent === 'assault' ?
        role?.action || role?.control : role?.control || role?.support;
      const sharedTarget = intent === 'assault' && room.movement?.targetUnit &&
        options.some(option => option.movement?.targetUnit === room.movement?.targetUnit);
      const supportsPreparedAttack = sharedTarget && room.movement?.attackSetup &&
        options.some(option => option.movement?.targetUnit === room.movement?.targetUnit && option.movement?.attackSetup);
      return (carried.includes(id) ? 100 : 0) + Number(!!complementary) * 6 + Number(!!sharedTarget) * 3 +
        Number(!!supportsPreparedAttack) * 5 +
        Number(options.length > 0) - distance / 4;
    };
    const partnerChoices = (useProjectedPosition: boolean) => availablePartners.filter(unit => unit !== lead)
      .sort((a, b) => rankPartner(b, useProjectedPosition) - rankPartner(a, useProjectedPosition)).slice(0, 2);
    const partners = partnerChoices(true);
    if (partners.length) {
      chosen.add(JSON.stringify(room.action));
      plans.push({ name, opening: room, units: [lead, ...partners], continuation: intent,
        targetUnit: intent === 'assault' ? room.movement?.targetUnit : undefined,
        targetSetupRound: intent === 'assault' && room.movement?.attackSetup ? state.round + 1 : undefined });
      if (intent === 'mission') {
        // Compare support already near the destination with support that has to move into place.
        const stationedPartners = partnerChoices(false);
        if (stationedPartners.some(unit => !partners.includes(unit))) {
          plans.push({ name: 'mission-nearby-support', opening: room, units: [lead, ...stationedPartners], continuation: intent });
        }
      }
    }
  }
  return plans;
}

function preference(decision: Decision, continuation: CoordinatedPlan['continuation']) {
  if (continuation === 'assault') return Number(attack.has(decision.action.type) ||
    decision.movement?.intent === 'attack' || !!decision.movement?.targetUnit);
  if (continuation === 'mission') return Number(mission.has(decision.action.type) || decision.movement?.intent === 'mission');
  if (continuation === 'protect') return Number(['cover', 'screen', 'support'].includes(decision.movement?.intent ?? ''));
  return 0;
}

export function transportDeliveryLanding(plan: CoordinatedPlan, ranked: Decision[]) {
  const delivery = plan.delivery ?? plan.opening.transportIntent;
  if (!delivery || !plan.units.includes(delivery.passenger) || !plan.units.includes(delivery.carrier)) return;
  return ranked.find(decision => decision.action.type === 'arriveUnit' &&
    decision.transportIntent?.passenger === delivery.passenger && decision.transportIntent.carrier === delivery.carrier);
}

function attackTargets(action: Decision['action']) {
  if (action.type === 'rollCharge') return action.targets ?? [];
  if (action.type !== 'proposeShot') return [];
  return [action.target, ...(action.splitTargets ?? []).map(split => split.target),
    ...(action.additionalWeapons ?? []).flatMap(weapon =>
      [weapon.target ?? action.target, ...(weapon.splitTargets ?? []).map(split => split.target)])];
}

export function reviseCoordinatedPlan(plan: CoordinatedPlan, state: Snapshot, actor: Seat, ranked: Decision[]) {
  if (plan.continuation === 'baseline') return plan;
  const reroll = new Set(ranked.filter(decision => decision.action.type === 'rerollCharge').map(decisionUnit));
  const living = new Set(state.models?.filter(model => model.owner === actor && model.wounds > 0 &&
    !(state.phase === 3 && plan.continuation === 'assault' && chargeFor(state, model.id)?.failed &&
      !reroll.has(model.id.split('-').slice(0, 2).join('-'))))
    .map(model => model.id.split('-').slice(0, 2).join('-')));
  const units = plan.units.filter(unit => living.has(unit));
  if (plan.screen && (!units.includes(plan.screen.unit) || !units.includes(plan.counterchargeSupport ?? ''))) return;
  if (plan.screen && state.active === actor && state.phase === 1) {
    const control = effectiveControl(state)[homeObjective(state, actor)];
    if (control?.controller !== actor || !control.contributing.some(id => id.startsWith(plan.homeGuard + '-'))) return;
  }
  if (plan.homeGuard && (!units.includes(plan.homeGuard) || !plan.counterchargeSupport && !plan.forwardFollowUp && state.active === actor && state.phase === 1 &&
      !Object.values(homeDefenseValue(state, actor)).some(value => value > 0))) return;
  const delivery = plan.delivery ?? plan.opening.transportIntent;
  const lostDelivery = delivery && (!units.includes(delivery.carrier) || !units.includes(delivery.passenger));
  const enemies = new Set(state.models?.filter(model => model.owner !== actor && model.wounds > 0 && model.position)
    .map(model => model.id.split('-').slice(0, 2).join('-')));
  let targetUnit = plan.targetUnit && enemies.has(plan.targetUnit) ? plan.targetUnit : undefined;
  const preservePlannedTarget = targetUnit !== undefined && plan.targetSetupRound !== undefined &&
    state.round < plan.targetSetupRound;
  if (plan.continuation === 'assault' && state.active === actor && state.phase >= 2) {
    const attacks = new Map<string, Set<string>>();
    for (const decision of ranked) {
      const unit = decisionUnit(decision);
      if (!unit || !units.includes(unit)) continue;
      for (const target of attackTargets(decision.action)) {
        const targetKey = target.split('-').slice(0, 2).join('-');
        if (!enemies.has(targetKey)) continue;
        const attackers = attacks.get(targetKey) ?? new Set<string>();
        attackers.add(unit);
        attacks.set(targetKey, attackers);
      }
    }
    if (!preservePlannedTarget && attacks.size && (!targetUnit || !attacks.has(targetUnit))) targetUnit = [...attacks.entries()]
      .sort((a, b) => b[1].size - a[1].size)[0][0];
  }
  if (units.length === plan.units.length) return targetUnit === plan.targetUnit ? plan : { ...plan, targetUnit };
  const available = ranked.filter(decision => preference(decision, plan.continuation))
    .map(decisionUnit).filter((unit): unit is string => !!unit && living.has(unit));
  const revised = [...new Set([...units, ...available])].slice(0, plan.units.length);
  if (revised.length < 2) return;
  return { ...plan, units: revised, targetUnit, ...(lostDelivery ? {
    opening: { ...plan.opening, transportIntent: undefined }, delivery: undefined,
  } : {}) };
}

export function prioritize(ranked: Decision[], plan: CoordinatedPlan, owner: Seat, actor: Seat, response: OpponentResponse) {
  if (owner !== actor) {
    if (response === 'baseline') return ranked;
    const intent = response === 'attack' ? 'assault' : 'mission';
    const coordinatedUnits = new Set(plan.units);
    const openingUnit = decisionUnit(plan.opening);
    if (openingUnit) coordinatedUnits.add(openingUnit);
    const value = (decision: Decision) => {
      const { action, movement } = decision;
      const targets = attackTargets(action);
      const pressuresPlan = response === 'attack' && targets?.some(id =>
        coordinatedUnits.has(id.split('-').slice(0, 2).join('-')));
      return preference(decision, intent) * 3 + Number(!!pressuresPlan) * 4 + (movement ?
        response === 'attack' ? movement.features.role + movement.features.nextTurn :
          movement.features.mission + movement.features.territory : 0);
    };
    const options = ranked.filter(decision => value(decision) > 0).sort((a, b) => value(b) - value(a));
    return [...new Set([...options, ...ranked])];
  }
  if (plan.continuation === 'baseline') return ranked;
  const followUp = plan.forwardFollowUp && ranked.find(decision =>
    JSON.stringify(decision.action) === JSON.stringify(plan.forwardFollowUp!.action));
  const landing = transportDeliveryLanding(plan, ranked);
  const coordinated = ranked.filter(decision => {
    const unit = decisionUnit(decision);
    if (plan.continuation === 'mission' && decision.movement && decision.movement.features.mission < 0) return false;
    return unit && plan.units.includes(unit) && (decision === landing || preference(decision, plan.continuation) ||
      (unit !== plan.units[0] && !!decision.movement));
  });
  const attacksOnTarget = plan.targetUnit ? coordinated.filter(({ action }) => {
    const targets = attackTargets(action);
    return targets?.some(id => id === plan.targetUnit || id.startsWith(plan.targetUnit + '-'));
  }) : [];
  const supportAttack = plan.targetUnit && plan.continuation === 'assault' ? coordinated.filter(({ movement }) =>
    movement && movement.targetUnit === plan.targetUnit && movement.attackSetup) : [];
  const missionMoves = plan.missionRunner ? ranked.filter(decision => decisionUnit(decision) === plan.missionRunner &&
    (decision.movement?.features.mission ?? 0) > 0) : [];
  const screening = plan.screen ? screenMoves(ranked, plan.screen.unit, plan.screen.position) : [];
  const countercharge = plan.screen ? ranked.filter(decision =>
    decisionUnit(decision) === plan.counterchargeSupport && decision.action.type === 'rollCountercharge') : [];
  const ordered = [...new Set([...(followUp ? [followUp] : []), ...(landing ? [landing] : []), ...countercharge, ...screening, ...missionMoves,
    ...attacksOnTarget, ...supportAttack, ...coordinated, ...ranked])];
  if (!plan.homeGuard && !plan.counterchargeSupport) return ordered;
  const defer = (decision: Decision) => {
    const unit = decisionUnit(decision);
    const movement = decision.action.type === 'moveUnit' || decision.action.type === 'reformUnit' || decision.action.type === 'rollAdvance';
    return !!unit && (unit === plan.homeGuard && movement ||
      unit === plan.counterchargeSupport && (decision.action.type === 'rollCharge' || decision.action.type === 'chooseChargeTargets' ||
        !!plan.screen && movement));
  };
  return [...ordered.filter(decision => !defer(decision)), ...ordered.filter(defer)];
}

function prepareCounterchargeSupport(state: Snapshot, actor: Seat, plan: CoordinatedPlan, options: Decision[]) {
  const support = plan.counterchargeSupport;
  const lead = decisionUnit(plan.opening);
  if (!plan.closeSupport || !support || !lead || state.phase !== 1 || state.active !== actor || state.pending) return options;
  const members = (snapshot: Snapshot, unit: string) =>
    (snapshot.models ?? []).filter(model => model.id.startsWith(unit + '-') && model.position && model.wounds > 0);
  const front = members(state, lead);
  const distance = (snapshot: Snapshot) => {
    const reserve = members(snapshot, support);
    return Math.max(...front.map(model => Math.min(...reserve.map(other => baseDistance(model, other)))));
  };
  if (!front.length || !members(state, support).length) return options;
  const before = distance(state);
  if (before <= 6) return options;
  const ranked = options.filter(option => option.movement && decisionUnit(option) === support).slice(0, 8).flatMap(option => {
    try {
      const preview = withEvaluationSeed(0, () => applyAction(state, [], actor, option.action,
        state.layout ? [state.layout] : [], state.missions?.pack).state);
      const progress = before - distance(preview);
      const safety = option.movement?.features.safety ?? 0;
      return progress >= .5 && safety >= -6 ? [{ option, value: progress + Math.min(0, safety) }] : [];
    } catch (error) {
      if (error instanceof MatchError) return [];
      throw error;
    }
  }).sort((a, b) => b.value - a.value);
  const best = ranked[0];
  return best && best.value > 0 ? [best.option, ...options.filter(option => option !== best.option)] : options;
}

export function chooseCoordinatedPlan(state: Snapshot, history: MatchEvent[], seed: number,
    policy: TacticalPolicy, opponentPolicy: TacticalPolicy = policy,
    onTrial?: (trial: { plan: string; response: OpponentResponse; seed: number; status: string;
      milliseconds: number; actions: number; rejections?: string[] }) => void, previousPlan?: CoordinatedPlan,
    referencePolicy = policy.prepareAttacks ? activeTacticalPolicy : policy, defenseOnly = false,
    turns: 1 | 2 = defenseOnly ? 1 : 2, onOptions?: (count: number) => void) {
  const rejectedOpenings: { action: Decision['action']; reason: string }[] = [];
  const generated = generateCoordinatedPlans(state, history, policy,
    (decision, reason) => rejectedOpenings.push({ action: decision.action, reason }), previousPlan, referencePolicy);
  const plans = defenseOnly ? generated.filter(plan => plan.screen || plan.name === 'baseline' || plan.name === 'assault') : generated;
  onOptions?.(plans.length);
  if (defenseOnly && !generated.some(plan => plan.screen)) return;
  if (plans.length < 2) return;
  const memo: PlanMemo = {
    decisions: new Map(), views: new WeakMap(), layouts: new WeakMap(), missionPacks: new WeakMap(), policies: new WeakMap(),
  };
  const responses: OpponentResponse[] = ['baseline', 'contest', 'attack'];
  const trial = (plan: CoordinatedPlan, response: OpponentResponse, trialSeed: number, fullSearch = false) => {
    const started = performance.now();
    const continuationPolicy = plan.continuation === 'baseline' ? referencePolicy : policy;
    const outcome = simulateCoordinatedPlan(state, history, plan, trialSeed, response, continuationPolicy, turns, 420, opponentPolicy,
      memo, fullSearch ? 'expanded' : 'rollout', referencePolicy);
    onTrial?.({ plan: plan.name, response, seed: trialSeed, status: outcome.status,
      milliseconds: Math.round(performance.now() - started), actions: outcome.actions.length,
      rejections: 'rejections' in outcome ? outcome.rejections : undefined });
    return { response, outcome };
  };
  const evaluations = [];
  const finishInHorizon = state.round + turns > 5;
  const openingMargin = totalPoints(state.scores?.[state.active]) - totalPoints(state.scores?.[state.active === 1 ? 2 : 1]);
  let baselineWorstVP: number | undefined;
  for (const plan of plans) {
    const trials: { response: OpponentResponse; outcome: ReturnType<typeof simulateCoordinatedPlan> }[] = [];
    const rewards: number[] = [];
    let pruned = false;
    for (const response of responses) {
      const measured = trial(plan, response, seed);
      const { outcome } = measured;
      trials.push(measured);
      if (outcome.status === 'complete') rewards.push(outcome.reward);
      if (plan.continuation !== 'baseline' && trials.length < responses.length &&
          (outcome.status !== 'complete' || !finishInHorizon && baselineWorstVP !== undefined &&
            outcome.vp - outcome.opponentVP < baselineWorstVP)) {
        pruned = true;
        break;
      }
    }
    const complete = rewards.length === responses.length;
    const worst = complete ? Math.min(...rewards) : null;
    if (plan.continuation === 'baseline') baselineWorstVP = simulatedPointMargins(trials)?.worst;
    evaluations.push({ plan, trials, pruned, worst, victoryPoints: complete ? simulatedPointMargins(trials) : undefined,
      matchPoints: complete ? simulatedMatchPoints(trials, openingMargin) : undefined,
      mean: complete ? rewards.reduce((sum, reward) => sum + reward, 0) / rewards.length : null });
  }
  const baseline = evaluations[0];
  type Comparison = { trials: PlanTrial[]; worst: number | null; mean: number | null };
  const matchPointDifference = (candidate: Comparison, base: Comparison) => {
    const next = simulatedMatchPoints(candidate.trials, openingMargin);
    const before = simulatedMatchPoints(base.trials, openingMargin);
    return next === undefined || before === undefined ? 0 : next - before;
  };
  const compare = (challenger: Comparison, reference: Comparison) => {
    const candidate = simulatedPointMargins(challenger.trials);
    const base = simulatedPointMargins(reference.trials);
    if (!candidate || !base) return 0;
    return matchPointDifference(challenger, reference) || candidate.worst - base.worst || candidate.mean - base.mean ||
      challenger.worst! - reference.worst! || challenger.mean! - reference.mean!;
  };
  const benefits = (challenger: Comparison, reference: Comparison) => compare(challenger, reference) > 0;
  const preservesTrade = (challenger: Comparison, reference: Comparison) => {
    if (!policy.prepareAttacks || policy === referencePolicy) return true;
    const trade = (comparison: Comparison) => comparison.trials.flatMap(({ outcome }) => outcome.status === 'complete'
      ? [outcome.opponentLosses - outcome.ownLosses] : []);
    const next = trade(challenger), prior = trade(reference);
    if (next.length !== responses.length || prior.length !== responses.length) return false;
    return Math.min(...next) >= Math.min(...prior) &&
      next.reduce((sum, value) => sum + value, 0) >= prior.reduce((sum, value) => sum + value, 0);
  };
  const finalists = evaluations.slice(1).filter(result => benefits(result, baseline) && preservesTrade(result, baseline))
    .sort((a, b) => compare(b, a));
  let selected = baseline.plan;
  let confirmation;
  const confirmations = [];
  if (finalists.length) {
    const confirmationSeed = (seed ^ 0x9e3779b9) >>> 0;
    const confirm = (plan: CoordinatedPlan, referenceWorstVP?: number) => {
      const trials = [];
      for (const response of responses) {
        const measured = trial(plan, response, confirmationSeed, true);
        trials.push(measured);
        if (referenceWorstVP !== undefined && (measured.outcome.status !== 'complete' ||
            measured.outcome.vp - measured.outcome.opponentVP < referenceWorstVP)) break;
      }
      const rewards = trials.flatMap(({ outcome }) => outcome.status === 'complete' ? [outcome.reward] : []);
      const complete = rewards.length === responses.length;
      return { plan, trials, worst: complete ? Math.min(...rewards) : null,
        victoryPoints: complete ? simulatedPointMargins(trials) : undefined,
        matchPoints: complete ? simulatedMatchPoints(trials, openingMargin) : undefined,
        mean: complete ? rewards.reduce((sum, reward) => sum + reward, 0) / rewards.length : null };
    };
    const reference = confirm(baseline.plan);
    if (reference.worst !== null) for (const finalist of finalists) {
      const challenger = confirm(finalist.plan, finishInHorizon ? undefined : reference.victoryPoints?.worst);
      const attempt = { seed: confirmationSeed, reference, challenger };
      confirmations.push(attempt);
      confirmation ??= attempt;
      const opponent: Seat = state.active === 1 ? 2 : 1;
      if (benefits(challenger, reference) && preservesTrade(challenger, reference) && (matchPointDifference(challenger, reference) > 0 ||
          preservesVictoryPointOutcomes(challenger.trials, reference.trials)) &&
          (distinctCompleteOpponentReplies(challenger.trials, opponent) >= 2 ||
            onlyMandatoryFinalReplies(state, challenger.trials, opponent) &&
            onlyMandatoryFinalReplies(state, reference.trials, opponent))) {
        confirmation = attempt;
        selected = finalist.plan;
        break;
      }
    }
  }
  return { selected, evaluations, seed, confirmation, confirmations, rejectedOpenings };
}

export function simulateCoordinatedPlan(start: Snapshot, history: MatchEvent[], plan: CoordinatedPlan,
    seed: number, response: OpponentResponse, policy = activeTacticalPolicy, turns = 2, limit = 420,
    opponentPolicy = policy, memo?: PlanMemo, movementSearch: 'rollout' | 'expanded' = 'rollout', referencePolicy = policy,
    observe?: (state: Snapshot) => void) {
  return withEvaluationSeed(seed, () => {
    const actor = start.active, rival: Seat = actor === 1 ? 2 : 1;
    const events = [...history];
    const actions: { seat: Seat; round: number; phase: number; action: Decision['action'] }[] = [];
    let state = start;
    let answeredTurns = 0;
    const includeFinalScoring = start.round + turns > 5;
    let activePlan: CoordinatedPlan | undefined = plan;
    const rejections = new Set<string>();
    const attempt = (owner: Seat, decision: Decision) => {
      try {
        const result = applyAction(state, events, owner, decision.action, state.layout ? [state.layout] : [], state.missions?.pack);
        actions.push({ seat: owner, round: state.round, phase: state.phase, action: decision.action });
        events.push({ version: (events.at(-1)?.version ?? 0) + 1, actor: owner,
          label: result.label + (decision.reason ? ' · ИИ: ' + decision.reason : ''),
          after: result.state, voided: false });
        if (state.active === rival && result.state.active === actor) answeredTurns++;
        state = result.state;
      } catch (error) {
        if (!(error instanceof MatchError)) throw error;
        if (rejections.size < 12) rejections.add(decision.action.type + ': ' + error.message);
        return false;
      }
      observe?.(state);
      return true;
    };
    if (!attempt(actor, plan.opening)) return { status: 'illegal-opening' as const, actions, rejections: [...rejections] };
    for (let step = 0; step <= limit; step++) {
      // Include the reply to the last planned turn, even when the plan scores early in that turn.
      if (state.finished || !includeFinalScoring && answeredTurns >= turns) {
        const vp = (seat: Seat) => totalPoints(state.scores?.[seat]) - totalPoints(start.scores?.[seat]);
        const losses = (seat: Seat) => material(start, seat) - material(state, seat);
        const materialDelta = losses(rival) - losses(actor);
        const targetWounds = (snapshot: Snapshot, unit: string) => (snapshot.models ?? [])
          .filter(model => model.id.startsWith(unit + '-')).reduce((sum, model) => sum + model.wounds, 0);
        const target = plan.targetUnit && {
          unit: plan.targetUnit, startingWounds: targetWounds(start, plan.targetUnit), survivingWounds: targetWounds(state, plan.targetUnit),
        };
        return { status: 'complete' as const, finishedBattle: !!state.finished, vp: vp(actor), opponentVP: vp(rival), ownLosses: losses(actor),
          opponentLosses: losses(rival), reward: vp(actor) - vp(rival) + (state.finished ? 0 : materialDelta / 100), actions,
          positions: planPositions(state, plan.units), target };
      }
      if (step === limit) break;
      const passive: Seat = state.active === 1 ? 2 : 1;
      rejections.clear();
      const seats = state.phase === 4 ? [passive, state.active] : [state.active, passive];
      const advanced = seats.some(owner => {
        const currentPolicy = owner !== actor ? opponentPolicy : activePlan ? policy : referencePolicy;
        const assigned = owner === actor && currentPolicy.prepareAttacks && currentPolicy !== referencePolicy ? activePlan?.units : undefined;
        let ranked = planCandidates(state, events, owner, currentPolicy, movementSearch, memo, assigned);
        if (activePlan && owner === actor) {
          activePlan = reviseCoordinatedPlan(activePlan, state, actor, ranked);
          if (!activePlan && referencePolicy !== currentPolicy) {
            ranked = planCandidates(state, events, owner, referencePolicy, movementSearch, memo);
          } else if (assigned && activePlan && activePlan.units !== assigned) {
            ranked = planCandidates(state, events, owner, currentPolicy, movementSearch, memo, activePlan.units);
          }
        }
        const continuation = owner === actor ? activePlan : plan;
        const options = continuation ? prioritize(ranked, continuation, owner, actor, response) : ranked;
        const prepared = activePlan && owner === actor ? prepareCounterchargeSupport(state, actor, activePlan, options) : options;
        return prepared.some(decision => attempt(owner, decision));
      });
      if (!advanced) return { status: 'blocked' as const, actions, phase: state.phase, round: state.round, rejections: [...rejections] };
    }
    return { status: 'step-limit' as const, actions, phase: state.phase, round: state.round };
  });
}
