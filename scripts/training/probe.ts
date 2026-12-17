import type { MatchEvent, Seat } from '@techlab/protocol';
import { candidates } from '../../apps/server/ai-policy.ts';
import { applyAction, MatchError } from '../../apps/server/match.ts';
import { withEvaluationSeed } from '../../apps/server/match-random.ts';
import { policyFingerprint } from '../../apps/server/ai-evaluation-version.ts';
import type { TacticalPolicy } from '../../apps/server/ai-tactical-policy.ts';
import { exactFrame } from './failure.ts';
import { visibleFrame } from './learning.ts';

// A local regression check of the next decision. The frame lacks the prior turn
// history and RNG cursor, so this must never feed match results or learning.
export function probeFailure(saved: {partial: boolean; frame: unknown},
    first: TacticalPolicy, second: TacticalPolicy, steps = 1) {
  if (saved.partial !== false) throw Error('Нет точного снимка сбоя');
  const frame = exactFrame.parse(saved.frame);
  if (policyFingerprint(first) !== frame.candidatePolicy || policyFingerprint(second) !== frame.baselinePolicy)
    throw Error('Не совпадают версии политик');
  if (!Number.isInteger(steps) || steps < 1 || steps > 12) throw Error('Неверная глубина проверки');
  return withEvaluationSeed(frame.seed, () => {
    let state = frame.state;
    const history: MatchEvent[] = [];
    const actions: string[] = [];
    const rejected: string[] = [];
    while (actions.length < steps && !state.finished) {
      const other: Seat = state.active === 1 ? 2 : 1;
      const order = state.phase === 4 ? [other, state.active] : [state.active, other];
      const advanced = order.some(actor => {
        const tacticalPolicy = actor === frame.candidateSeat ? first : second;
        return candidates({...visibleFrame(state, history, actor), tacticalPolicy}).some(({action}) => {
          try {
            const result = applyAction(state, history, actor, action, state.layout ? [state.layout] : [], state.missions?.pack);
            state = result.state;
            actions.push(action.type);
            history.push({actor, after:state, version:frame.event + actions.length, voided:false, label:result.label});
            return true;
          } catch (error) {
            if (!(error instanceof MatchError)) throw error;
            rejected.push(action.type + ': ' + error.message);
            return false;
          }
        });
      });
      if (!advanced) break;
    }
    return {event:frame.event, phase:state.phase, actions, rejected,
      passed:actions.length > 0 && (actions.length === steps || !!state.finished) && !rejected.length};
  });
}
