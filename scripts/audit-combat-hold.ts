import { baseDistance, boardModelProfile, chargeFor, supportsAutomaticShooting, visibleToShooter,
  type Command, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, effectiveControl, movementHoldRisk, movementPrimaryForecast, type DecisionFrame } from '../apps/server/ai-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

type Action = Command['action'];
type Trial = { type: 'fire' | 'charge'; seed: number; actions: Action[]; status: 'resolved' | 'blocked' | 'unresolved';
  loss?: number; heldVP?: number; controllers?: unknown[] };
const unit = (id: string) => id.split('-').slice(0, 2).join('-');

// Offline stress test. Each probe is independent: this never adds the worst
// shot to the worst charge, or feeds sampled luck into the active policy.
export function auditCombatHold(frame: DecisionFrame, settled: Snapshot, seeds = [11, 37, 101]) {
  const { actor, state } = frame;
  const rival: Seat = actor === 1 ? 2 : 1;
  const round = state.round + Number(state.firstPlayer === rival);
  const intact = movementPrimaryForecast(frame, settled);
  const control = effectiveControl(settled);
  const moveLoss = movementHoldRisk(frame, settled, control);
  const trials: Trial[] = [];
  if (!intact.hold || round > 5 || !settled.layout) return { intact, moveLoss, trials, status: 'no-remaining-window' };
  const holdings = new Set(control.filter(goal => goal.controller === actor).flatMap(goal => goal.contributing));
  const victims = (settled.models ?? []).filter(model => holdings.has(model.id) && model.owner === actor && model.wounds > 0 && model.position);
  const threats = (settled.models ?? []).filter(model => model.owner === rival && model.wounds > 0 && model.position);
  const ruler = { ...settled, active: rival, round, pending: null };
  const run = (probe: Snapshot, seat: Seat, action: Action) => {
    try { return applyAction(probe, [], seat, action, [settled.layout!], settled.missions?.pack).state; }
    catch (error) { if (!(error instanceof MatchError)) throw error; return undefined; }
  };
  const choices = (s: Snapshot) => candidates({ ...frame, state: s, actor: rival, turnStart: s,
    movementSearch: 'rollout', automaticMissionScoring: true, primaryScored: false,
    previousTurnLosses: undefined, destroyedFromObjective: undefined, attackUnits: undefined, auditMovement: undefined });
  const record = (type: Trial['type'], seed: number, actions: Action[], after?: Snapshot, blocked = false) => {
    if (!after || after.pending || blocked) {
      trials.push({ type, seed, actions, status: blocked ? 'blocked' : 'unresolved' });
      return;
    }
    const { hold } = movementPrimaryForecast(frame, settled, after);
    trials.push({ type, seed, actions, status: 'resolved', loss: Math.max(0, intact.hold - hold),
      heldVP: hold, controllers: effectiveControl(after).map(goal => goal.controller) });
  };
  const shooting = { ...ruler, phase: 2 };
  const shot = threats.flatMap(source => (boardModelProfile(shooting, source)?.weapons ?? []).flatMap((weapon, index) => {
    if (!supportsAutomaticShooting(weapon) || !weapon.range) return [];
    return victims.filter(victim => baseDistance(source, victim) <= weapon.range! && visibleToShooter(shooting, source, victim))
      .map(victim => ({ action: { type: 'proposeShot', attacker: source.id, target: victim.id, weapon: index } as const,
        quality: (typeof weapon.damage === 'number' ? weapon.damage : 1) * (typeof weapon.attacks === 'number' ? weapon.attacks : 1) }));
  })).sort((a, b) => b.quality - a.quality).slice(0, 4)
    .map(({ action }) => action).find(action => withEvaluationSeed(0, () => run(shooting, rival, action)?.pending?.type === 'shot'));
  if (shot) for (const seed of seeds) withEvaluationSeed(seed, () => {
    const pending = run(shooting, rival, shot);
    const confirm = { type: 'approve' } as const;
    record('fire', seed, [shot, confirm], pending?.pending?.type === 'shot' ? run(pending, actor, confirm) : undefined);
  });
  const charge = { ...ruler, phase: 3 };
  const occupiedUnits = new Set(victims.map(model => unit(model.id)));
  if (!threats.some(foe => victims.some(victim => baseDistance(foe, victim) <= 13))) {
    return { intact, moveLoss, trials, status: 'sampled' };
  }
  const declarations = choices(charge).flatMap(({ action }) => action.type === 'rollCharge' &&
    (action.targets ?? (action.target ? [action.target] : [])).some(target => occupiedUnits.has(unit(target))) ? [action] : []).slice(0, 2);
  if (declarations.length) for (const seed of seeds) withEvaluationSeed(seed, () => {
    for (const declaration of declarations) {
      const rolled = run(charge, rival, declaration);
      if (!rolled || rolled.pending) continue;
      for (const { action } of choices(rolled)) {
        if (!(action.type === 'moveUnit' || action.type === 'reformUnit') || unit(action.id) !== unit(declaration.id)) continue;
        const after = run(rolled, rival, action);
        if (!after || !chargeFor(after, declaration.id)?.successful) continue;
        record('charge', seed, [declaration, action], after);
        return;
      }
      // Do not roll another declaration on the same sampled branch.
      record('charge', seed, [declaration], undefined, true);
      return;
    }
    record('charge', seed, [], undefined, true);
  });
  return { intact, moveLoss, trials, status: 'sampled' };
}
