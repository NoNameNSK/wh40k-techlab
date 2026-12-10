import { parentPort, workerData } from 'node:worker_threads';
import type { MatchEvent, Snapshot } from '@techlab/protocol';
import { chooseCoordinatedPlan, type CoordinatedPlan } from './ai-plan-simulation.ts';
import type { TacticalPolicy } from './ai-tactical-policy.ts';

const { state, history, seed, policy, opponentPolicy, previousPlan } = workerData as {
  state: Snapshot;
  history: MatchEvent[];
  seed: number;
  policy: TacticalPolicy;
  opponentPolicy: TacticalPolicy;
  previousPlan?: CoordinatedPlan;
};
const search = chooseCoordinatedPlan(state, history, seed, policy, opponentPolicy, undefined, previousPlan);
parentPort!.postMessage(search?.selected);
