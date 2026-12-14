import { AsyncLocalStorage } from 'node:async_hooks';
import { randomInt } from 'node:crypto';

const evaluationRandom = new AsyncLocalStorage<() => number>();
const recordedRandom = new AsyncLocalStorage<{ values: number[]; position: number; replayOnly: boolean }>();
export class UnrecordedMatchRoll extends Error {}

export function matchRandomInt(max: number): number;
export function matchRandomInt(min: number, max: number): number;
export function matchRandomInt(min: number, max?: number) {
  const record = recordedRandom.getStore();
  const index = record ? record.position++ : 0;
  const sample = evaluationRandom.getStore();
  if (record && index < record.values.length) {
    sample?.();
    return record.values[index];
  }
  if (record?.replayOnly) throw new UnrecordedMatchRoll();
  const lower = max === undefined ? 0 : min;
  const upper = max ?? min;
  const value = sample ? lower + Math.floor(sample() * (upper - lower)) : randomInt(lower, upper);
  if (record) record.values.push(value);
  return value;
}

export function withRecordedMatchRandom<T>(values: number[], evaluate: () => T, replayOnly = false) {
  return recordedRandom.run({ values, position: 0, replayOnly }, evaluate);
}

export function withEvaluationSeed<T>(seed: number, evaluate: (currentSeed: () => number) => T) {
  let value = seed >>> 0;
  return evaluationRandom.run(() => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  }, () => evaluate(() => value));
}
