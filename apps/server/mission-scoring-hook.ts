import { AsyncLocalStorage } from 'node:async_hooks';
import type { Snapshot } from '@techlab/protocol';

type Scorer = (state: Snapshot, timing: 'command' | 'turn' | 'battle') => string[];
const scorer = new AsyncLocalStorage<Scorer>();

export function withMissionScoring<T>(score: Scorer, run: () => T) {
  return scorer.run(score, run);
}

export function settleMissionScoring(state: Snapshot, timing: Parameters<Scorer>[1]): string[] {
  return scorer.getStore()?.(state, timing) ?? [];
}
