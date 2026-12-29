import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Seat } from '@techlab/protocol';
import { loadPracticeScenario } from '../../apps/server/practice/scenarios.ts';
import { runPracticeGame } from '../../apps/server/practice/runner.ts';
import { loadPracticeModel, type LoadedPracticeModel } from '../../apps/server/practice/learning.ts';
import { choosePracticeAction, evaluatePracticeCandidate } from '../../apps/server/practice/policy.ts';
import {
  createPracticeLeaguePlan, defaultPracticeOpponentPool, runPracticeLeague,
  type LeagueAssignment, type LeagueOpponent,
} from '../../apps/server/practice/league.ts';

const { values } = parseArgs({ options: {
  directory: { type: 'string', default: '.practice-artifacts/league-v1' },
  games: { type: 'string', default: '6' },
  'parent-seed': { type: 'string', default: '8141' },
  'comparison-seeds': { type: 'string', default: '31511,31512' },
  'budget-ms': { type: 'string', default: '150' },
  'max-game-commands': { type: 'string', default: '700' },
  'max-game-ms': { type: 'string', default: '180000' },
  'branch-timeout-ms': { type: 'string', default: '120000' },
  'branch-commands': { type: 'string', default: '220' },
  'max-alternatives': { type: 'string', default: '3' },
  'max-decisions': { type: 'string', default: '1' },
  'max-new-games': { type: 'string' },
  'games-only': { type: 'boolean', default: false },
  'skip-training': { type: 'boolean', default: false },
  python: { type: 'string', default: process.env.PYTHON ?? 'python' },
  'archive-manifest': {type:'string'},
} });
const integer = (raw: string, name: string) => {
  const n = Number(raw); if (!Number.isSafeInteger(n) || n < 1) throw Error('invalid ' + name);
  return n;
};
const directory = resolve(values.directory!);
const scenario = await loadPracticeScenario();
const modelByHash = new Map<string, LoadedPracticeModel>();
const archived: LeagueOpponent[] = [];
if (values['archive-manifest']) {
  const rows = JSON.parse(readFileSync(resolve(values['archive-manifest']), 'utf8')) as Array<{id:string;path:string;sha256:string;style:LeagueOpponent['style']}>;
  if (!Array.isArray(rows)) throw Error('archive manifest must be an array');
  for (const row of rows) {
    const model = loadPracticeModel(resolve(row.path), { rulesVersion: scenario.config.rulesVersion, sha256: row.sha256 });
    modelByHash.set(model.sha256, model);
    archived.push({ id: row.id, version: 'candidate-' + model.sha256, style: row.style, modelSha256: model.sha256 });
  }
}
const pool = defaultPracticeOpponentPool('baseline-v1', archived);
const sourcePaths = [
  'apps/server/practice/candidates.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts',
  'apps/server/practice/runner.ts','apps/server/practice/league.ts','apps/server/practice/observation.ts',
  'apps/server/practice/simulator.ts','apps/server/practice/scenarios.ts','apps/server/practice/learning.ts',
  'apps/server/command-step.ts','scripts/practice/league.ts','scripts/practice/train_ranker.py',
];
const sourceSnapshots = Object.fromEntries(sourcePaths.map(path=>[path,readFileSync(path,'utf8')]));
const fingerprints = Object.fromEntries([...sourcePaths,'apps/server/match.ts','apps/server/match-random.ts','apps/server/mission-scoring.ts','packages/protocol/index.ts'].map(path =>
  [path,createHash('sha256').update(sourceSnapshots[path]??readFileSync(path)).digest('hex')]));
const generatorVersion = 'practice-v2-' + createHash('sha256').update(JSON.stringify(fingerprints)).digest('hex');
const provenance = JSON.stringify({generatorVersion, fingerprints, sourceSnapshots})+'\n';
mkdirSync(directory,{recursive:true});
const provenancePath=join(directory,'source-provenance.json');
if(existsSync(provenancePath)){
  if(readFileSync(provenancePath,'utf8')!==provenance)throw Error('source differs from pinned cycle; use a new directory');
}else writeFileSync(provenancePath,provenance,{flag:'wx'});
const gameCount = integer(values.games!, 'number of games');
if (gameCount < 2 || gameCount > 100) throw Error('league requires 2–100 scheduled games');
const origin = integer(values['parent-seed']!, 'parent seed');
const validationCount = gameCount >= 2 * pool.length ? pool.length : Math.max(1, Math.floor(gameCount / 3));
const assignments: LeagueAssignment[] = Array.from({ length: gameCount }, (_, index) => ({
  id: 'assignment-' + String(index).padStart(4, '0'),
  parentGameId: 'league-' + origin + '-game-' + index,
  scenarioId: scenario.id,
  split: index >= gameCount - validationCount ? 'validation' : 'train',
  seed: origin + index * 7919,
  learnerSeat: (index % 2 + 1) as Seat,
  opponentId: pool[index % pool.length].id,
}));
const plan = createPracticeLeaguePlan({
  cycleId: 'league-' + origin,
  rulesVersion: scenario.config.rulesVersion,
  generatorVersion,
  incumbent: { id: 'incumbent-baseline', version: 'baseline-v1', style: 'balanced' },
  opponents: pool, assignments,
  comparisonSeeds: values['comparison-seeds']!.split(',').map(x => integer(x, 'comparison seed')),
  budgetMs: integer(values['budget-ms']!, 'budget'),
  maxGameCommands: integer(values['max-game-commands']!, 'game command budget'),
  maxGameMs: integer(values['max-game-ms']!, 'game time budget'),
  maxAlternatives: integer(values['max-alternatives']!, 'alternatives'),
  maxContinuationCommands: integer(values['branch-commands']!, 'continuation commands'),
  maxDecisionsPerGame: integer(values['max-decisions']!, 'decisions'),
  continuationTimeoutMs: integer(values['branch-timeout-ms']!, 'continuation time'),
});
const summary = await runPracticeLeague(plan, directory, {
  config: id => {
    if (id !== scenario.id) throw Error('unknown league scenario');
    return scenario.config;
  },
  model: opponent => opponent.modelSha256 ? modelByHash.get(opponent.modelSha256) : undefined,
  play: async (assignment, { incumbent, opponent, budgetMs, maxCommands, maxGameMs, incumbentModel, opponentModel }) => {
    const rival = assignment.learnerSeat === 1 ? 2 : 1;
    process.stdout.write(JSON.stringify({ start: assignment.id, style: opponent.style, split: assignment.split }) + '\n');
    const result = await runPracticeGame(scenario, {
      seed: assignment.seed, maxCommands, maxGameMs,
      policies: { [assignment.learnerSeat]: { style: incumbent.style, budgetMs, model: incumbentModel }, [rival]: { style: opponent.style, budgetMs, model: opponentModel } },
    });
    process.stdout.write(JSON.stringify({
      game: assignment.id, finished: result.finished, illegal: result.illegal,
      failure: result.failure, scores: result.state.scores, commands: result.tape.entries.length,
    }) + '\n');
    return result;
  },
  policy: choosePracticeAction,
  measure: (state, seat, action, config) => evaluatePracticeCandidate(state, seat, action, {
    layouts: config.layouts, missionPack: config.missionPack,
    style: plan.incumbent.style, plannerSeed: 0x50524143,
  }),
}, { collect: !values['games-only'], maxNewGames: values['max-new-games'] ? integer(values['max-new-games'], 'max new games') : undefined });
console.log(JSON.stringify({ summary }));
if (!values['skip-training'] && !summary.pendingGames && summary.datasetPath && summary.exportedGroups) {
  const output = join(directory, 'candidate.json');
  const trained = spawnSync(values.python!, ['scripts/practice/train_ranker.py', '--dataset', summary.datasetPath,
    '--output', output, '--rules-version', plan.rulesVersion], { encoding: 'utf8', timeout: 600000, maxBuffer: 8 * 1024 * 1024 });
  const training = { status: trained.status === 0 ? 'candidate-trained-not-promoted' : 'candidate-training-blocked',
    statusCode: trained.status, output: trained.stdout, diagnostics: trained.stderr,
    ...(trained.status === 0 && existsSync(output + '.sha256') ? { candidateSha256: readFileSync(output + '.sha256', 'utf8').trim() } : {}),
  };
  writeFileSync(join(directory, 'training-result.json'), JSON.stringify(training, null, 2) + '\n');
  console.log(JSON.stringify({ training }));
} else if (!values['skip-training'] && !summary.pendingGames) {
  console.log(JSON.stringify({ training: { status: 'not-started', reason: 'no complete comparison dataset or collection intentionally disabled' } }));
}
