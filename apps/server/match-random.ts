import { AsyncLocalStorage } from 'node:async_hooks';
import { randomInt } from 'node:crypto';

const evaluationRandom = new AsyncLocalStorage<() => number>();
const recordedRandom = new AsyncLocalStorage<{ values: number[]; position: number; replayOnly: boolean; strict?: boolean }>();
// Whole-command recording is independent of the reducer's nested attack/tax
// trace. Previously traced values are not fresh entropy; every NEW draw,
 // even inside a nested trace, must be captured by the command tape.
const commandRandom = new AsyncLocalStorage<{values:number[];position:number;replayOnly:boolean}>();
export class UnrecordedMatchRoll extends Error {}

export function matchRandomInt(max: number): number;
export function matchRandomInt(min: number, max: number): number;
export function matchRandomInt(min: number, max?: number) {
  const record = recordedRandom.getStore();
  const index = record ? record.position++ : 0;
  const sample = evaluationRandom.getStore();
  if (record && index < record.values.length) {
    // A nested trace replay is a lookup, not fresh entropy. Advancing the
    // seeded evaluation sampler here makes later fresh dice depend on how
    // many provisional previews/resumes replayed this trace (e.g. FNP
    // disables a casualty preview). Normal crypto draws and exact command
    // tapes already distinguish replayed values from fresh ones.
    const value = record.values[index];
    const lower = max === undefined ? 0 : min;
    const upper = max ?? min;
    if (record.strict && (!Number.isInteger(value) || value < lower || value >= upper)) {
      throw new UnrecordedMatchRoll('Recorded roll out of range at index ' + index);
    }
    return value;
  }
  if (record?.replayOnly) throw new UnrecordedMatchRoll('Missing recorded roll at index ' + index);
  const lower = max === undefined ? 0 : min;
  const upper = max ?? min;
  const command = commandRandom.getStore();
  let value:number;
  if(command?.replayOnly){
    const at=command.position++;
    if(at>=command.values.length)throw new UnrecordedMatchRoll('Missing recorded roll at index '+at);
    value=command.values[at];
    if(!Number.isInteger(value)||value<lower||value>=upper)throw new UnrecordedMatchRoll('Recorded roll out of range at index '+at);
  }else{
    value=sample ? lower+Math.floor(sample()*(upper-lower)):randomInt(lower,upper);
    if(command){command.values.push(value);command.position++;}
  }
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

/** Exact tape for a complete command, distinct from permissive test dice and
 * counterfactual seeds. Rejects both missing and unused samples. */
export function withCommandMatchRandom<T>(values:number[],evaluate:()=>T):T {
  if(values.length)throw Error('New command tape must be empty');
  return commandRandom.run({values,position:0,replayOnly:false},evaluate);
}
export async function withExactMatchRandom<T>(values: readonly number[], evaluate: () => T | Promise<T>): Promise<T> {
  const record = { values: [...values], position: 0, replayOnly: true };
  const result = await commandRandom.run(record, evaluate);
  if (record.position !== record.values.length) throw new UnrecordedMatchRoll(
    'Unused recorded rolls: ' + (record.values.length - record.position));
  return result;
}
