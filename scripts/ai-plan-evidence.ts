import { createHash } from 'node:crypto';
import { totalPoints, type MatchEvent, type Seat } from '@techlab/protocol';
import { distinctCompleteOpponentReplies, material, planPositions, simulatedPointMargins,
  type chooseCoordinatedPlan } from '../apps/server/ai-plan-simulation.ts';

type Search = NonNullable<ReturnType<typeof chooseCoordinatedPlan>>;
type Trial = Search['evaluations'][number]['trials'][number];
export type PlanEvidenceRow = { event?: number; round: number; actor: Seat; search?: Search; report?: import('../apps/server/ai-background-search.ts').SearchReport; openingApplied?: boolean };

function replyIdentity(outcome: Trial['outcome'], opponent: Seat) {
  const actions = outcome.actions.filter(step => step.seat === opponent).map(step => step.action);
  return { signature: createHash('sha256').update(JSON.stringify(actions)).digest('hex'), actions: actions.length };
}

function replyDivergence(trial: Trial, reference: Trial | undefined, opponent: Seat) {
  if (!reference || reference === trial) return;
  const actions = trial.outcome.actions.filter(step => step.seat === opponent);
  const comparison = reference.outcome.actions.filter(step => step.seat === opponent);
  for (let index = 0; index < Math.max(actions.length, comparison.length); index++) {
    if (JSON.stringify(actions[index]) !== JSON.stringify(comparison[index])) {
      return { opponentStep: index + 1, baselineReply: comparison[index], alternativeReply: actions[index] };
    }
  }
}

function confirmationEvidence(side: NonNullable<Search['confirmation']>['reference'], opponent: Seat) {
  const baselineReply = side.trials.find(trial => trial.response === 'baseline');
  const replies = side.trials.map(trial => {
    const { response, outcome } = trial;
    return { response, status: outcome.status, firstReplyDivergence: replyDivergence(trial, baselineReply, opponent),
    ...replyIdentity(outcome, opponent), ...(outcome.status === 'complete' ? { vp: outcome.vp, opponentVP: outcome.opponentVP,
      ownLosses: outcome.ownLosses, opponentLosses: outcome.opponentLosses, positions: outcome.positions } : {}) };
  });
  return { plan: side.plan.name, worst: side.worst, mean: side.mean,
    points: simulatedPointMargins(side.trials), distinctReplies: distinctCompleteOpponentReplies(side.trials, opponent), replies };
}

function confirmationRound(attempt: NonNullable<Search['confirmation']>, opponent: Seat) {
  return { seed: attempt.seed, reference: confirmationEvidence(attempt.reference, opponent),
    challenger: confirmationEvidence(attempt.challenger, opponent) };
}

export function analyzePlanEvidence(rows: PlanEvidenceRow[], events: MatchEvent[]) {
  return rows.flatMap(row => {
    if (!row.search || !row.event) return [];
    const { search, actor } = row;
    const checkpoint = events.find(event => event.version === row.event && !event.voided);
    if (!checkpoint) return [];
    const opponent: Seat = actor === 1 ? 2 : 1;
    const horizonEnd = events.find(event => !event.voided && event.version > row.event! &&
      (event.after.finished || row.round < 4 && (event.after.round > row.round + 1 ||
        event.after.round === row.round + 1 && event.after.active === opponent && event.after.firstPlayer === actor)));
    return [{
      event: row.event, round: row.round, actor, selected: search.selected.name, openingApplied: row.openingApplied,
      seed: search.seed,
      rejectedOpenings: search.rejectedOpenings,
      confirmation: search.confirmation && confirmationRound(search.confirmation, opponent),
      confirmationAlternatives: search.confirmations?.filter(attempt => attempt !== search.confirmation &&
        attempt.challenger.plan.name !== search.confirmation?.challenger.plan.name).map(attempt => confirmationRound(attempt, opponent)),
      actual: horizonEnd ? {
        event: horizonEnd.version,
        vp: totalPoints(horizonEnd.after.scores?.[actor]) - totalPoints(checkpoint.after.scores?.[actor]),
        opponentVP: totalPoints(horizonEnd.after.scores?.[opponent]) - totalPoints(checkpoint.after.scores?.[opponent]),
        ownLosses: material(checkpoint.after, actor) - material(horizonEnd.after, actor),
        opponentLosses: material(checkpoint.after, opponent) - material(horizonEnd.after, opponent),
        positions: planPositions(horizonEnd.after, search.selected.units),
      } : undefined,
      alternatives: search.evaluations.map(evaluation => {
        const baselineReply = evaluation.trials.find(trial => trial.response === 'baseline');
        const replies = evaluation.trials.map(trial => {
          const { response, outcome } = trial;
          const reference = search.evaluations[0]?.trials.find(trial => trial.response === response)?.outcome;
          const baselineActions = reference?.actions.filter(step => step.seat === actor);
          const ownActions = outcome.actions.filter(step => step.seat === actor);
          const firstDivergence = baselineActions && Array.from(
            { length: Math.max(ownActions.length, baselineActions.length) }, (_, index) => index,
          ).find(index => JSON.stringify(ownActions[index]) !== JSON.stringify(baselineActions[index]));
          const difference = reference?.status === 'complete' && outcome.status === 'complete' ? {
            vpMargin: outcome.vp - outcome.opponentVP - reference.vp + reference.opponentVP,
            ownLosses: outcome.ownLosses - reference.ownLosses,
            opponentLosses: outcome.opponentLosses - reference.opponentLosses,
          } : undefined;
          return { response, status: outcome.status, ...replyIdentity(outcome, opponent), difference,
            firstReplyDivergence: replyDivergence(trial, baselineReply, opponent),
            firstDivergence: firstDivergence !== undefined ? {
              ownStep: firstDivergence + 1, baseline: baselineActions?.[firstDivergence], alternative: ownActions[firstDivergence],
            } : undefined,
            vp: outcome.status === 'complete' ? outcome.vp : undefined,
            opponentVP: outcome.status === 'complete' ? outcome.opponentVP : undefined,
            ownLosses: outcome.status === 'complete' ? outcome.ownLosses : undefined,
            opponentLosses: outcome.status === 'complete' ? outcome.opponentLosses : undefined,
            positions: outcome.status === 'complete' ? outcome.positions : undefined };
        });
        return { plan: evaluation.plan.name, units: evaluation.plan.units, targetUnit: evaluation.plan.targetUnit,
          distinctReplies: distinctCompleteOpponentReplies(evaluation.trials, opponent),
          completeReplies: replies.filter(reply => reply.status === 'complete').length,
          worst: evaluation.worst, mean: evaluation.mean, replies };
      }),
    }];
  });
}
