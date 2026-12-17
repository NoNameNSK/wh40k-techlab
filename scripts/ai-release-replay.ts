import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { phases, replay, totalPoints } from '@techlab/protocol';
import type { ReleaseMatch } from './ai-release-gate.ts';
import { replayScenario } from './ai-transfer.ts';

export type RecordedReleaseMatch = ReleaseMatch & { game: number };

export async function verifyReleaseReplay(directory: string, match: RecordedReleaseMatch) {
  if (!Number.isSafeInteger(match.game) || match.game < 1) throw Error('Invalid comparison game number in ' + directory);
  const name = String(match.game).padStart(2, '0') + '-replay.json.gz';
  const path = join(directory, name);
  const bytes=await readFile(path);
  const replayHash=createHash('sha256').update(bytes).digest('hex');
  const record = replay.parse(JSON.parse(gunzipSync(bytes).toString('utf8')));
  const ending = record.events.at(-1);
  const state = ending?.after;
  const score = [totalPoints(state?.scores?.[1]), totalPoints(state?.scores?.[2])];
  if (!state || !!state.finished !== match.finished || score.some((vp, seat) => vp !== match.score[seat])) {
    throw Error('Comparison result differs from replay: ' + path);
  }
  if (match.finished) {
    const before = record.events.at(-2)?.after;
    const completedBattle = state.round === 5 && state.firstPlayer && state.active !== state.firstPlayer &&
      state.phase === phases.length - 1 && !state.finalScoring && !ending?.voided && !before?.finished;
    const resolvedFinalPhase = state.missions?.pack.scoring?.endOfBattleScoring
      ? before?.finalScoring && before.pending?.type === 'finish'
      : before?.pending?.type === 'transition';
    if (!completedBattle || !resolvedFinalPhase) {
      throw Error('Comparison replay did not complete five rounds: ' + path);
    }
  }
  if ('sources' in match && !isDeepStrictEqual(match.sources,state.scores) ||
      'replayHash' in match && match.replayHash!==replayHash) throw Error('Replay evidence mismatch');
  const scenario = replayScenario(record.events);
  if (JSON.stringify(match.scenario) !== JSON.stringify(scenario)) {
    throw Error('Comparison scenario differs from replay: ' + path);
  }
  const missionModes: ReleaseMatch['missionModes'] = [state.missions?.players?.[1]?.mode, state.missions?.players?.[2]?.mode];
  if (JSON.stringify(missionModes) !== JSON.stringify(match.missionModes)) {
    throw Error('Comparison mission modes differ from replay: ' + path);
  }
  return { ...match, scenario, missionModes, replayHash };
}
