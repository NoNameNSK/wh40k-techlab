import { objectiveControlForState, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, decisionHistory, directMovementOptions, homeObjective, primaryScoringOption, secondaryScoringOptions,
  type Decision, type DecisionFrame } from './ai-policy.ts';
import { rangedThreat } from './ai-deployment.ts';
import { applyAction, MatchError } from './match.ts';
import { withEvaluationSeed } from './match-random.ts';

const unitOf = (id: string) => id.split('-').slice(0, 2).join('-');

export function missionMovementChoices(frame: DecisionFrame): Decision[] {
  const normal = candidates(frame);
  const first = normal[0]?.action.type;
  if (first && first !== 'moveUnit' && first !== 'reformUnit' && first !== 'request') return normal;
  const direct = [...directMovementOptions(frame.state, frame.actor)];
  const ranked = rankOpeningMoves(frame, [...normal.filter(option => option.movement).slice(0, 6), ...direct.slice(0, 8)]);
  const seen = new Set<string>();
  return [...ranked, ...direct, { action: { type: 'request' } as const }].filter(({ action }) => {
    const key = JSON.stringify(action);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function rankOpeningMoves(frame: DecisionFrame, options: Decision[]) {
  const { state, actor, turnStart, layouts, missions } = frame;
  if (!state.layout) return options;
  const home = homeObjective(state, actor);
  const rival: Seat = actor === 1 ? 2 : 1;
  const history = { ...decisionHistory([], state, actor), ...frame };
  const points = (snapshot: Snapshot) => {
    const endTurn = { ...snapshot, phase: 4 };
    const primary = primaryScoringOption(endTurn, actor, turnStart, history)?.value ?? snapshot.scores?.[actor]?.primary ?? 0;
    const secondaries = secondaryScoringOptions(endTurn, actor, turnStart).reduce((sum, card) => sum + card.points, 0);
    const opponentCommand = { ...snapshot, active: rival, phase: 0, round: snapshot.round + Number(snapshot.firstPlayer === rival) };
    const opponentPrimary = primaryScoringOption(opponentCommand, rival, opponentCommand,
      decisionHistory([], opponentCommand, rival))?.value ??
      snapshot.scores?.[rival]?.primary ?? 0;
    return primary + secondaries - opponentPrimary;
  };
  const beforeControl = objectiveControlForState(state);
  const beforePoints = points(state);
  const enemy = (state.models ?? []).filter((model): model is typeof model & { position: NonNullable<typeof model.position> } =>
    model.owner === rival && !!model.position && model.wounds > 0);
  const original = new Map<string, number>();
  const ranked: { decision: Decision; value: number }[] = [];
  for (const decision of options) {
    const { action } = decision;
    if (action.type !== 'moveUnit' && action.type !== 'reformUnit') continue;
    try {
      const next = withEvaluationSeed(0, () => applyAction(state, [], actor, action, layouts, missions).state);
      const unit = unitOf(action.id);
      const placed = (snapshot: Snapshot) => (snapshot.models ?? []).filter(
        (model): model is typeof model & { position: NonNullable<typeof model.position> } =>
          unitOf(model.id) === unit && !!model.position && model.wounds > 0);
      const others = (state.models ?? []).filter(model => unitOf(model.id) !== unit);
      const threat = (members: ReturnType<typeof placed>) => {
        const risk = rangedThreat(state, { members }, enemy, others, false);
        return risk.direct + risk.afterMove * .5;
      };
      if (!original.has(unit)) original.set(unit, threat(placed(state)));
      const extraThreat = Math.max(0, threat(placed(next)) - original.get(unit)!);
      const control = objectiveControlForState(next);
      const homeLost = beforeControl[home]?.controller === actor && control[home]?.controller !== actor;
      const future = decision.movement?.features ?? { territory: 0, nextTurn: 0 };
      const deltaVP = points(next) - beforePoints;
      const value = deltaVP * 4 - Number(homeLost) * 12 - extraThreat * 3 +
        Math.max(-2, Math.min(2, (future.territory + future.nextTurn) * .25));
      ranked.push({ decision: { ...decision, reason: [
        decision.reason, 'прогноз изменения разницы VP ' + deltaVP, 'прирост угрозы огня ' + extraThreat,
        homeLost && 'потеря домашней цели',
      ].filter(Boolean).join(' · ') }, value });
    } catch (error) {
      if (!(error instanceof MatchError)) throw error;
    }
  }
  return ranked.sort((a, b) => b.value - a.value).map(({ decision }) => decision);
}
