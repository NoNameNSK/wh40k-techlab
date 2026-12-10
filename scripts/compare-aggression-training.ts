import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { replay, type Seat, type Snapshot } from '@techlab/protocol';
import { rosterRoles } from '../apps/server/ai-roles.ts';

type Match = {
  game: number; seed: number; firstPlayer: Seat; layout: string; testedSeat: Seat;
  score: [number, number]; finished: boolean; error?: string; rulesFingerprint: string;
  missionModes: string[]; scenario: unknown; candidateRoster: string; baselineRoster: string;
  candidateVersion: string; baselineVersion: string;
};
const enemy = (seat: Seat): Seat => seat === 1 ? 2 : 1;
const unit = (id: string) => id.split('-').slice(0, 2).join('-');

async function metrics(directory: string, row: Match) {
  const path = join(directory, String(row.game).padStart(2, '0') + '-replay.json.gz');
  const game = replay.parse(JSON.parse(gunzipSync(await readFile(path)).toString('utf8')));
  const final = game.events.at(-1)?.after ?? game.initial;
  const roles = rosterRoles(final);
  const seat = row.testedSeat;
  const casualties = new Map<string, { round: number; event: number }>();
  let firstDamage: { round: number; ownTurn: boolean; event: number } | undefined;
  let before: Snapshot = game.initial;
  for (const event of game.events) {
    if (event.voided) continue;
    const after = event.after;
    if (before.firstPlayer && !before.preBattle) {
      const shot = after.lastShot;
      if (!firstDamage && before.pending?.type === 'shot' && before.pending.player === seat && shot &&
          shot.sequence !== before.lastShot?.sequence && shot.losses.some(loss => loss.wounds > 0 &&
            loss.id.startsWith(enemy(seat) + '-'))) {
        firstDamage = { round: before.round, ownTurn: before.active === seat, event: event.version };
      }
      const living = new Set(after.models?.filter(model => model.wounds > 0).map(model => unit(model.id)));
      for (const model of before.models ?? []) {
        const key = unit(model.id);
        if (model.wounds > 0 && !living.has(key) && roles.has(key) && !casualties.has(key)) {
          casualties.set(key, { round: before.round, event: event.version });
        }
      }
    }
    before = after;
  }
  const lost = [...casualties].map(([id, timing]) => ({ id, ...roles.get(id)!, ...timing }));
  const bySeat = (owner: Seat) => lost.filter(entry => entry.id.startsWith(owner + '-'));
  const removed = bySeat(enemy(seat));
  const points = (units: typeof lost) => units.reduce((sum, entry) => sum + (entry.points ?? 0), 0);
  const margin = row.score[seat - 1] - row.score[enemy(seat) - 1];
  return {
    replay: path, margin, result: Math.sign(margin),
    primary: final.scores?.[seat]?.primary ?? 0, secondary: final.scores?.[seat]?.secondary ?? 0,
    firstDamage: firstDamage ?? null, destroyedPoints: points(removed), lostPoints: points(bySeat(seat)),
    earlyPriorityKills: removed.filter(entry => entry.round <= 2 && (entry.support ||
      Math.max(...Object.values(entry.matchup)) >= 6)).map(({ id, name, points, round, event }) => ({ id, name, points, round, event })),
  };
}

const [baseline, trial, output] = process.argv.slice(2);
if (!baseline || !trial || !output) throw Error('Usage: compare-aggression-training.ts BASELINE TRIAL OUTPUT');
const rows = async (path: string) => JSON.parse(await readFile(join(path, 'summary.json'), 'utf8')) as Match[];
const [baseRows, trialRows] = await Promise.all([rows(baseline), rows(trial)]);
if (baseRows.length !== trialRows.length) throw Error('Comparison batches have different sample counts');
type Metrics = Awaited<ReturnType<typeof metrics>>;
const cases: { game: number; seed: number; layout: string; before: Metrics; after: Metrics }[] = [];
for (const candidate of trialRows) {
  const control = baseRows.find(row => row.game === candidate.game);
  const identity = (row: Match) => JSON.stringify([row.seed, row.firstPlayer, row.layout, row.testedSeat,
    row.rulesFingerprint, row.scenario, row.candidateRoster, row.baselineRoster, row.missionModes]);
  if (!control || !control.finished || !candidate.finished || control.error || candidate.error ||
      identity(control) !== identity(candidate) || candidate.missionModes.some(mode => mode !== 'tactical')) {
    throw Error('Incomplete or incomparable match ' + candidate.game);
  }
  cases.push({ game: candidate.game, seed: candidate.seed, layout: candidate.layout,
    before: await metrics(baseline, control), after: await metrics(trial, candidate) });
}
const average = (pick: (entry: typeof cases[number]) => number) => cases.reduce((sum, entry) => sum + pick(entry), 0) / cases.length;
await writeFile(output, JSON.stringify({
  baseline: baseRows[0]?.candidateVersion, candidate: trialRows[0]?.candidateVersion, matches: cases.length,
  meanVPMarginChange: average(({ before, after }) => after.margin - before.margin),
  meanTradeChange: average(({ before, after }) => after.destroyedPoints - after.lostPoints - (before.destroyedPoints - before.lostPoints)),
  baselineWins: cases.filter(({ before }) => before.result === 1).length,
  candidateWins: cases.filter(({ after }) => after.result === 1).length, cases,
}, null, 2) + '\n');
