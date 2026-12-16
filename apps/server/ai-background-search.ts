import { Worker } from 'node:worker_threads';
import type { MatchEvent, Snapshot } from '@techlab/protocol';
import type { CoordinatedPlan } from './ai-plan-simulation.ts';
import type { TacticalPolicy } from './ai-tactical-policy.ts';

import { searchBudget } from './ai-evaluation-version.ts';
import type { chooseCoordinatedPlan } from './ai-plan-simulation.ts';

type Search = NonNullable<ReturnType<typeof chooseCoordinatedPlan>>;
export const practiceSearchLimit = searchBudget();
export type SearchLimit = { firstRound: number; maxSearches: number; timeoutMs?: number };
export function canPlanRound(round: number, previous: { round: number; searches: number } | undefined,
    limit: SearchLimit = practiceSearchLimit) {
  return round >= limit.firstRound && round <= 5 && previous?.round !== round &&
    (previous?.searches ?? 0) < Math.min(5, limit.maxSearches);
}

export type SearchReport = {
  reason: 'completed' | 'no-options' | 'timeout' | 'error';
  elapsedMs: number; depth: number; options: number; selected: string;
};

export function collectComparison(worker: Worker, timeoutMs = practiceSearchLimit.timeoutMs,
    onReport?: (report: SearchReport) => void, started = performance.now()) {
  return new Promise<{ plan?: CoordinatedPlan; search?: Search; report: SearchReport }>((resolve, reject) => {
    let plan: CoordinatedPlan | undefined, search: Search | undefined;
    let depth = 0, options = 0, finished = false;
    const timer = setTimeout(() => finish('timeout'), Math.min(timeoutMs, practiceSearchLimit.timeoutMs));
    function finish(reason: SearchReport['reason'], error?: Error) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const report = { reason, depth, options, elapsedMs: Math.round(performance.now() - started),
        selected: plan?.continuation === 'baseline' ? 'baseline' : plan?.name ?? 'regular' };
      onReport?.(report);
      if (reason === 'timeout') void worker.terminate().catch(() => {});
      if (error) reject(error);
      else resolve({ plan, search, report });
    }
    worker.on('message', message => {
      if (finished || !message) return;
      if (message.kind === 'options') options = Math.max(options, message.count);
      else if (message.kind === 'comparison') {
        if (message.search) {
          search = message.search;
          plan = message.search.selected;
          depth = message.depth;
        }
      } else plan = message; // standalone plan producers
    });
    worker.once('error', error => finish('error', error));
    worker.once('exit', code => code === 0 ? finish(plan ? 'completed' : 'no-options') :
      finish('error', Error('AI search worker exited with code ' + code)));
  });
}

export async function collectPracticePlan(worker: Worker, timeoutMs?: number) {
  return (await collectComparison(worker, timeoutMs)).plan;
}

export function searchComparison(state: Snapshot, history: MatchEvent[], seed: number,
    policy: TacticalPolicy, opponentPolicy: TacticalPolicy, previousPlan?: CoordinatedPlan,
    timeoutMs = practiceSearchLimit.timeoutMs, defenseOnly = false,
    onReport?: (report: SearchReport) => void, evidence = true) {
  const started = performance.now();
  const worker = new Worker(new URL('./ai-search-worker.ts', import.meta.url), {
    workerData: { state, history, seed, policy, opponentPolicy, previousPlan, defenseOnly, evidence },
  });
  return collectComparison(worker, Math.max(1, timeoutMs - (performance.now() - started)), onReport, started);
}

export async function searchPracticePlan(state: Snapshot, history: MatchEvent[], seed: number,
    policy: TacticalPolicy, opponentPolicy: TacticalPolicy, previousPlan?: CoordinatedPlan,
    timeoutMs?: number, defenseOnly = false, onReport?: (report: SearchReport) => void) {
  return (await searchComparison(state, history, seed, policy, opponentPolicy, previousPlan,
    timeoutMs, defenseOnly, onReport, false)).plan;
}
