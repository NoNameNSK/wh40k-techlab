import { parentPort, workerData } from 'node:worker_threads';
import type { MatchEvent, Snapshot } from '@techlab/protocol';
import { chooseCoordinatedPlan, type CoordinatedPlan } from './ai-plan-simulation.ts';
import type { TacticalPolicy } from './ai-tactical-policy.ts';

const { state, history, seed, policy, opponentPolicy, previousPlan, defenseOnly } = workerData as {
  state: Snapshot;
  history: MatchEvent[];
  seed: number;
  policy: TacticalPolicy;
  opponentPolicy: TacticalPolicy;
  previousPlan?: CoordinatedPlan;
  defenseOnly?: boolean;
};
// Publish only completed comparisons. A deeper result can also restore the baseline.
function search(turns: 1 | 2) {
  const result = chooseCoordinatedPlan(state, history, seed, policy, opponentPolicy, undefined,
    previousPlan, policy, defenseOnly, turns, count => parentPort!.postMessage({ kind: 'options', count }));
  if (result) parentPort!.postMessage({ kind: 'comparison', depth: turns,
    search: workerData.evidence ? result : { selected: result.selected } });
  return result !== undefined;
}

if (search(1) && !defenseOnly && state.round < 5) search(2);
