import { Worker } from 'node:worker_threads';
import type { MatchEvent, Snapshot } from '@techlab/protocol';
import type { CoordinatedPlan } from './ai-plan-simulation.ts';
import type { TacticalPolicy } from './ai-tactical-policy.ts';

export async function searchPracticePlan(state: Snapshot, history: MatchEvent[], seed: number,
    policy: TacticalPolicy, opponentPolicy: TacticalPolicy, previousPlan?: CoordinatedPlan,
    timeoutMs?: number, defenseOnly = false): Promise<CoordinatedPlan | undefined> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./ai-search-worker.ts', import.meta.url), {
      workerData: { state, history, seed, policy, opponentPolicy, previousPlan, defenseOnly },
    });
    let timedOut = false;
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => {
      timedOut = true;
      void worker.terminate().then(() => resolve(undefined), reject);
    }, timeoutMs);
    worker.once('message', plan => {
      clearTimeout(timer);
      if (!timedOut) resolve(plan);
    });
    worker.once('error', error => {
      clearTimeout(timer);
      if (!timedOut) reject(error);
    });
    worker.once('exit', code => {
      clearTimeout(timer);
      if (timedOut) return;
      if (code === 0) resolve(undefined);
      else reject(Error('AI search worker exited with code ' + code));
    });
  });
}
