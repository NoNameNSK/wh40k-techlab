/** Real training-side archive opponent smoke. Does not use closed evaluation
 * data or change the incumbent; candidate must be pinned by selected SHA. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadPracticeModel } from '../../apps/server/practice/learning.ts';
import { loadPracticeScenario } from '../../apps/server/practice/scenarios.ts';
import { runPracticeGame } from '../../apps/server/practice/runner.ts';
import { choosePracticeAction } from '../../apps/server/practice/policy.ts';
import { contentHash, replayTape, type Tape } from '../../apps/server/practice/simulator.ts';
import { createPracticeLeaguePlan, defaultPracticeOpponentPool, runPracticeLeague } from '../../apps/server/practice/league.ts';

const { values } = parseArgs({ options: {
  'training-directory': { type: 'string', default: '.practice-artifacts/league-v6' },
  'output-directory': { type: 'string', default: '.practice-artifacts/archive-match-v6' },
  seed: { type: 'string', default: '323551' },
  'budget-ms': { type: 'string', default: '600' },
} });
const integer = (s: string, name: string) => {
  const x = Number(s); if (!Number.isSafeInteger(x) || x < 1) throw Error('invalid ' + name); return x;
};
const root = resolve(values['training-directory']!);
const resultFile = join(root, 'ranker-selection.json');
const bytes = readFileSync(resultFile), digest = createHash('sha256').update(bytes).digest('hex');
if (digest !== readFileSync(resultFile + '.sha256', 'utf8').trim()) throw Error('selection checksum mismatch');
const selection = JSON.parse(bytes.toString('utf8'));
if (selection.version !== 'practice-ranker-selection-result-v1' || selection.activeModelChanged !== false ||
    !selection.independentEvaluationRequired || selection.closedData !== 'not used') throw Error('not a training-only candidate selection');
const parentPlan = JSON.parse(readFileSync(join(root, 'plan.json'), 'utf8'));
if (parentPlan.fingerprint !== selection.leagueFingerprint) throw Error('selection lineage mismatch');
const candidatePath = basename(selection.nominated.artifact);
if (candidatePath !== selection.nominated.artifact) throw Error('invalid candidate name');
const scenario = await loadPracticeScenario();
const model = loadPracticeModel(join(root, candidatePath), { rulesVersion: scenario.config.rulesVersion, sha256: selection.nominated.sha256 });
const archive = { id: 'archived-v6', version: 'candidate-' + model.sha256, style: 'balanced' as const, modelSha256: model.sha256 };
const pool = defaultPracticeOpponentPool('baseline-v1', [archive]);
const seed = integer(values.seed!, 'seed');
if (parentPlan.assignments.some((a: { seed: number }) => a.seed === seed)) throw Error('reuse of training-parent seed');
const runtimePaths = ['apps/server/practice/candidates.ts','apps/server/practice/policy.ts','apps/server/practice/strategy.ts',
  'apps/server/practice/runner.ts','apps/server/practice/simulator.ts','apps/server/practice/learning.ts','apps/server/command-step.ts'];
const runtimeFingerprints = Object.fromEntries(runtimePaths.map(p => [p, createHash('sha256').update(readFileSync(p)).digest('hex')]));
const runtimeVersion = 'archive-v1-' + createHash('sha256').update(JSON.stringify(runtimeFingerprints)).digest('hex');
const plan = createPracticeLeaguePlan({
  cycleId: 'archive-v6-smoke-' + seed, rulesVersion: scenario.config.rulesVersion, generatorVersion: runtimeVersion,
  incumbent: { id: 'incumbent-baseline', version: 'baseline-v1', style: 'balanced' }, opponents: pool,
  assignments: [{ id: 'archive-assignment-0000', parentGameId: 'archive-parent-' + seed, scenarioId: scenario.id,
    split: 'train', seed, learnerSeat: 1, opponentId: archive.id }],
  budgetMs: integer(values['budget-ms']!, 'budget'), maxGameCommands: 700, maxGameMs: 180000,
  comparisonSeeds: [193511, 193512], maxAlternatives: 3, maxContinuationCommands: 220,
  maxDecisionsPerGame: 1, continuationTimeoutMs: 90000,
});
const directory = resolve(values['output-directory']!);
mkdirSync(directory, { recursive: true });
const archiveManifest = JSON.stringify([{ id: archive.id, path: join(root, candidatePath), sha256: model.sha256, style: archive.style }], null, 2) + '\n';
const manifestPath = join(directory, 'archive-manifest.json');
const runtimePath = join(directory, 'runtime-provenance.json');
const runtimeProof = JSON.stringify({runtimeVersion,runtimeFingerprints,trainingGeneratorVersion:parentPlan.generatorVersion,trainingSelectionSha256:digest,modelSha256:model.sha256},null,2)+'\n';
if(existsSync(runtimePath)){if(readFileSync(runtimePath,'utf8')!==runtimeProof)throw Error('archive runtime changed');}
else writeFileSync(runtimePath,runtimeProof,{flag:'wx'});
if (existsSync(manifestPath)) {
  if (readFileSync(manifestPath, 'utf8') !== archiveManifest) throw Error('archive manifest changed');
} else writeFileSync(manifestPath, archiveManifest, { flag: 'wx' });
const summary = await runPracticeLeague(plan, directory, {
  config: () => scenario.config,
  model: descriptor => descriptor.modelSha256 === model.sha256 ? model : undefined,
  play: async (assignment, opts) => {
    if (opts.opponentModel !== model || opts.incumbentModel) throw Error('archive selection mismatch');
    const result = await runPracticeGame(scenario, {
      seed: assignment.seed, maxCommands: opts.maxCommands, maxGameMs: opts.maxGameMs,
      policies: { 1: { style: opts.incumbent.style, budgetMs: opts.budgetMs },
        2: { style: opts.opponent.style, budgetMs: opts.budgetMs, model: opts.opponentModel } },
    });
    const scored = result.decisions.filter(d => d.seat === 2);
    writeFileSync(join(directory,'policy-proof.json'),JSON.stringify({modelSeat:2,modelSha256:model.sha256,modelDecisions:scored.length,modelScoredDecisions:scored.filter(d=>d.simulations>0).length,modelSimulations:scored.reduce((n,d)=>n+d.simulations,0),baselineSeat:1},null,2)+'\n',{flag:'wx'});
    console.log(JSON.stringify({ game: assignment.id, finished: result.finished, illegal: result.illegal,
      failure: result.failure, scores: result.state.scores, commands: result.tape.entries.length,
      archivedModelSha256: model.sha256 }));
    return result;
  },
  policy: choosePracticeAction,
}, { collect: false });
const files = readdirSync(join(directory,'games'));
if(files.length!==1)throw Error('expected one archived game checkpoint');
const {sha256,...body}=JSON.parse(readFileSync(join(directory,'games',files[0]),'utf8'));
if(contentHash(body)!==sha256 || body.planFingerprint!==plan.fingerprint)throw Error('archive checkpoint digest mismatch');
const tape = body.content.tape as Tape;
const replay = await replayTape(scenario.config,tape);
const replayProof = {ok:replay.ok,steps:replay.ok?replay.steps:undefined, result:replay.ok?undefined:replay, tapeSha256:contentHash(tape),finished:summary.finishedGames===1};
const replayFile=join(directory,'exact-replay.json');
const replayBytes=JSON.stringify(replayProof,null,2)+'\n';
if(existsSync(replayFile)){if(readFileSync(replayFile,'utf8')!==replayBytes)throw Error('archive replay proof changed');}
else writeFileSync(replayFile,replayBytes,{flag:'wx'});
console.log(JSON.stringify({ summary, archivedModelSha256: model.sha256, activeModelChanged: false, independentEvaluation: false, replay:replayProof }));
if(!replay.ok||summary.finishedGames!==1)process.exitCode=2;
