import { Worker } from 'node:worker_threads';
import type { MatchEvent, Snapshot } from '@techlab/protocol';
import type { CoordinatedPlan } from './ai-plan-simulation.ts';
import type { TacticalPolicy } from './ai-tactical-policy.ts';

export async function searchPracticePlan(state: Snapshot, history: MatchEvent[], seed: number,
    policy: TacticalPolicy, opponentPolicy: TacticalPolicy, previousPlan?: CoordinatedPlan,
    timeoutMs?: number, defenseOnly = false): Promise<CoordinatedPlan | undefined> {
  const worker = new Worker(new URL('./ai-search-worker.ts', import.meta.url), {
    workerData: { state, history, seed, policy, opponentPolicy, previousPlan, defenseOnly },
  });
  return collectPracticePlan(worker, timeoutMs);
}

export function collectPracticePlan(worker: Worker, timeoutMs?: number): Promise<CoordinatedPlan | undefined> {
  return new Promise((resolve, reject) => {
    let completed: CoordinatedPlan | undefined;
    let timedOut = false;
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => {
      timedOut = true;
      void worker.terminate().then(() => resolve(completed), reject);
    }, timeoutMs);
    worker.on('message', (plan: CoordinatedPlan | undefined) => {
      if (!timedOut && plan) completed = plan;
    });
    worker.once('error', error => {
      clearTimeout(timer);
      if (!timedOut) reject(error);
    });
    worker.once('exit', code => {
      clearTimeout(timer);
      if (timedOut) return;
      if (code === 0) resolve(completed);
      else reject(Error('AI search worker exited with code ' + code));
    });
  });
}
