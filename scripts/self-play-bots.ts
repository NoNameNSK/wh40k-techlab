import { reservePointsStatus, type Seat } from '@techlab/protocol';
import { candidates, type Decision, type DecisionFrame } from '../apps/server/ai-policy.ts';

export function localBotChoices(frame: DecisionFrame): Decision[] {
  const { state, actor } = frame;
  return candidates(frame).map(option => {
    const { action } = option;
    if (action.type !== 'declareFormation' || reservePointsStatus(action.formation,
      state.armies?.[actor] ?? [], state.rosterDetachments?.[actor]) !== 'unknown') return option;
    return { ...option, action: { ...action, formation: { ...action.formation, acceptUnknownReservePoints: true } } };
  });
}

export function otherBotIfIdle(actor: Seat, triedOther: boolean, choices: number): Seat | undefined {
  if (!triedOther && !choices) return actor === 1 ? 2 : 1;
}
