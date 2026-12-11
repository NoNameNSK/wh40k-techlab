import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { chargeFor } from '@techlab/protocol';
import { candidates } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from '../apps/server/match-random.ts';

const input = JSON.parse(gunzipSync(readFileSync(process.argv[2])));
const labels = (state, ids = []) => ids.map(id => state.models?.find(model => model.id === id)?.unit ?? id);
const chosen = (frame, verifiedCharges, state = frame.state) =>
  candidates({ ...frame, state, tacticalPolicy: { ...activeTacticalPolicy, verifiedCharges } })[0];
const report = [];
for (const { id, frame } of input.samples) {
  if (frame.state.phase !== 3) continue;
  const old = chosen(frame, false);
  const next = chosen(frame, true);
  if (JSON.stringify(old?.action) === JSON.stringify(next?.action)) continue;
  const { state, actor } = frame;
  const act = (from, action) => applyAction(from, [], actor, action, frame.layouts, frame.missions).state;
  const decision = old?.action.type === 'rollCharge' ? old : next?.action.type === 'rollCharge' ? next : undefined;
  const counterfactual = [];
  let saved;
  if (decision) {
    // One representative roll for each raw sum. This is a deterministic trace
    // on these snapshots, not a substitute for enumerating reactions or a match.
    for (let total = 2; total <= 12; total++) {
      const result = withRecordedMatchRandom([Math.floor(total / 2), Math.ceil(total / 2)], () => {
        try {
          const after = act(state, decision.action);
          const roll = chargeFor(after, decision.action.id);
          if (!roll) return 'reaction';
          if (roll.failed) return 'dice';
          const follow = chosen(frame, true, after);
          if (follow?.action.type !== 'reformUnit') return 'no-route';
          return chargeFor(act(after, follow.action), decision.action.id)?.successful ? 'completed' : 'not-completed';
        } catch (error) {
          if (error instanceof MatchError) return 'rejected';
          if (error instanceof UnrecordedMatchRoll) return 'extra-roll';
          throw error;
        }
      }, true);
      counterfactual.push({ total, result });
    }
  } else if (next?.action.type === 'reformUnit') {
    const completed = act(state, next.action);
    saved = chargeFor(completed, next.action.id)?.successful === true;
  }
  const describe = option => !option ? null : ({ type: option.action.type,
    units: labels(state, option.action.id ? [option.action.id, ...(option.action.targets ?? [])] : []),
    reason: option.reason, firstLegal: option.verifiedCharge?.firstLegal });
  report.push({ id, previous: describe(old), verified: describe(next), ...(counterfactual.length ? { counterfactual } : {}), ...(saved !== undefined ? { saved } : {}) });
}
console.log(JSON.stringify(report, null, 2));
