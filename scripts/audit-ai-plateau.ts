import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { replay, totalPoints } from '@techlab/protocol';
import { auditAiPlateau, type SelfPlayCycle } from './ai-plateau.ts';
import { auditAiRelease, type ReleaseMatch } from './ai-release-gate.ts';
import { replayScenario } from './ai-transfer.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';

const { values } = parseArgs({ options: {
  cycle: { type: 'string', multiple: true },
  release: { type: 'string' },
  training: { type: 'string', multiple: true },
} });
if (!values.cycle?.length) throw Error('Pass each self-play report with --cycle FILE');
const read = async <T>(file: string) => JSON.parse(await readFile(file, 'utf8')) as T;
type RecordedMatch = ReleaseMatch & { replay: string };
type CycleReport = Omit<SelfPlayCycle, 'matches' | 'gainMatches'> & { matches: RecordedMatch[]; gainMatches?: RecordedMatch[] };
const cycles = await Promise.all(values.cycle.map(async file => {
  const cycle = await read<CycleReport>(file);
  const replays = new Map<string, Promise<ReturnType<typeof replay.parse>>>();
  const loadReplay = (path: string) => {
    if (!path) throw Error('Missing replay path in ' + file);
    const absolute = resolve(dirname(file), path);
    let record = replays.get(absolute);
    if (!record) {
      record = readFile(absolute).then(bytes => replay.parse(JSON.parse(
        (bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : bytes).toString('utf8'))));
      replays.set(absolute, record);
    }
    return record;
  };
  for (const match of [...cycle.matches, ...(cycle.gainMatches ?? [])]) {
    if (!match.finished || match.error) continue;
    const record = await loadReplay(match.replay);
    const state = record.events.at(-1)?.after;
    if (!state?.finished || totalPoints(state.scores?.[1]) !== match.score[0] ||
        totalPoints(state.scores?.[2]) !== match.score[1] ||
        JSON.stringify(replayScenario(record.events)) !== JSON.stringify(match.scenario) ||
        state.missions?.players?.[1]?.mode !== match.missionModes?.[0] ||
        state.missions?.players?.[2]?.mode !== match.missionModes?.[1]) {
      throw Error('Self-play result differs from replay: ' + match.replay);
    }
  }
  for (const finding of cycle.findings) {
    if (finding.status !== 'confirmed') continue;
    const record = await loadReplay(finding.replay);
    if (!record.events.some(event => !event.voided && event.version === finding.event)) {
      throw Error('Self-play finding refers to a missing event: ' + finding.replay + ' #' + finding.event);
    }
  }
  return cycle;
}));
cycles.sort((a, b) => a.index - b.index);
if (new Set(cycles.map(cycle => cycle.index)).size !== cycles.length) throw Error('Duplicate cycle index');
const release = values.release ? await read<{ complete: boolean; matches: ReleaseMatch[]; training: ReleaseMatch['scenario'][] }>(values.release) : undefined;
const training = (await Promise.all((values.training ?? []).map(file =>
  read<{ scenario: ReleaseMatch['scenario'] }[]>(file)))).flat();
const released = release?.complete === true && auditAiRelease(release.matches, release.training).passed;
const result = auditAiPlateau(cycles, released,
  [...training, ...(release?.matches ?? [])].map(match => match.scenario),
  release?.matches[0]?.baselineVersion ?? activeTacticalPolicy.version);
console.log(JSON.stringify(result, null, 2));
