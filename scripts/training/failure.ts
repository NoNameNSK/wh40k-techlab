import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { snapshot, command, type Command, type Seat, type Snapshot } from '@techlab/protocol';
import type { TrainingJournal } from './journal.ts';

export type Refusal = { actor: Seat; action: Command['action']; reason: string };
type Failure = {
  game: number; seed: number; runFingerprint: string; rulesFingerprint: string;
  candidateSeat: Seat; candidatePolicy: string; baselinePolicy: string;
  firstRoster: string; secondRoster: string;
  event: number; state: Snapshot; refused: Refusal[]; reason: string;
};

// The state is the last committed board. Only failed attempts at the next event belong here.
export function writeFailure(directory: URL, failure: Failure) {
  const name = String(failure.game).padStart(2, '0') + '-failure.json';
  const temporary = new URL(name + '.tmp', directory);
  try {
    writeFileSync(temporary, JSON.stringify(exactFrame.parse({ format: 1, ...failure })), { flush: true });
    renameSync(temporary, new URL(name, directory));
  } catch (error) {
    // Preserve the simulation error even when writing the diagnostic itself failed.
    console.error('Не удалось сохранить позицию', (error as NodeJS.ErrnoException).code ?? 'serialization');
  }
}

const frame = z.object({ event: z.int().nonnegative(), state: snapshot });
export const exactFrame = frame.extend({
  format: z.literal(1), game: z.int().positive(), seed: z.int(), runFingerprint: z.string(),
  rulesFingerprint: z.string(), candidateSeat: z.union([z.literal(1), z.literal(2)]),
  candidatePolicy: z.string(), baselinePolicy: z.string(), firstRoster: z.string(), secondRoster: z.string(),
  reason: z.string(), refused: z.array(z.object({
    actor: z.union([z.literal(1), z.literal(2)]), action: command.shape.action, reason: z.string(),
  })),
});

function issue(error: unknown) {
  return (error as NodeJS.ErrnoException)?.code ?? (error instanceof SyntaxError ? 'json' : 'invalid');
}

// Never present a spectator preview as the position at the failure.
export function preserveFailure(j: TrainingJournal, dir: string, id: string, game: number,
    policies: { candidatePolicy: string; baselinePolicy: string }, reason: string) {
  const row = j.db.prepare(`SELECT j.cycle,j.stage,j.attempts,j.input,c.manifest,c.rules
    FROM jobs j JOIN cycles c ON c.id=j.cycle WHERE j.id=?`).get(id)!;
  const task = JSON.parse(String(row.input));
  const info = { id, cycle:row.cycle, stage:row.stage, attempt:row.attempts, game, reason };
  const read = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'));
  let data: z.infer<typeof frame> | z.infer<typeof exactFrame>;
  let exactError: string | undefined;
  try {
    const saved = exactFrame.parse(read(String(game).padStart(2,'0') + '-failure.json'));
    if (saved.game !== game || saved.seed !== task.seed || saved.rulesFingerprint !== row.rules ||
        saved.candidateSeat !== task.seat || saved.candidatePolicy !== policies.candidatePolicy ||
        saved.baselinePolicy !== policies.baselinePolicy) throw Error('assignment');
    data = saved;
  } catch (error) {
    exactError = issue(error);
    try { data = frame.parse(read('live.json')); }
    catch (fallback) {
      j.log('diagnosis', { ...info, exactError, missing:issue(fallback) });
      return;
    }
  }
  const partial = !!exactError;
  try {
    const hash = j.save(JSON.stringify({ format:1, ...info, ...policies, task, manifest:row.manifest,
      rules:row.rules, partial, frame:data }), 'diagnostic');
    j.log('diagnosis', { ...info, hash, partial, event:data.event, exactError,
      round:data.state.round, phase:data.state.phase, reason:'reason' in data ? data.reason : reason });
  } catch (error) {
    j.log('diagnosis', { ...info, exactError, missing:'storage-' + issue(error) });
  }
}
