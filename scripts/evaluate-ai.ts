import { orderTyranidGuideArrivals } from '../apps/server/ai-pdf-arrival-playbook.ts';
import { retainFeasibleOutflankAdvances } from '../apps/server/ai-outflank-advance.ts';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { gzipSync, gunzipSync } from 'node:zlib';
import { deserialize, serialize } from 'node:v8';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { awardMissionsAtTransition } from '../apps/server/mission-scoring.ts';
import { withMissionScoring } from '../apps/server/mission-scoring-hook.ts';

import { command, initial, matchesMissionPair, phases, totalPoints, type Command, type MatchEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, decisionHistory, playerView } from '../apps/server/ai-policy.ts';
import { buildRosterTurnPlan, prioritizeRosterPlan, rosterDeploymentTasks, rosterPlanMissionKey, rosterPlanStage,
  executionRosterKey, strategicRosterKey, type RosterTurnPlan } from '../apps/server/ai-roster-plan.ts';
import { understandRoster, type UnderstoodRoster } from '../apps/server/ai-roster-understanding.ts';
import { assessOpponent } from '../apps/server/ai-opponent-understanding.ts';
import { practiceRoster } from '../apps/server/ai-presets.ts';
import { detachmentSelection } from '../apps/server/army-reference.ts';
import { loadConfiguration } from '../apps/server/configuration.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed, withRecordedMatchRandom } from '../apps/server/match-random.ts';
import { analyzeReplay, renderAnalysis } from './replay-analysis.ts';
import { activeTacticalPolicy, tacticalPolicySchema } from '../apps/server/ai-tactical-policy.ts';
import { transferScenario } from './ai-transfer.ts';
import type { Decision } from '../apps/server/ai-policy.ts';
import { writeFailure, type Refusal } from './training/failure.ts';
import { analyzePlanEvidence, type PlanEvidenceRow } from './ai-plan-evidence.ts';
import { evaluationAssignment, evaluationSearchLimits } from './ai-match-assignment.ts';
import { aiEvaluationVersion, policyFingerprint, searchBudget } from '../apps/server/ai-evaluation-version.ts';
import { searchComparison, canPlanRound } from '../apps/server/ai-background-search.ts';
import { threatenedHome, prioritize, reviseCoordinatedPlan, transportDeliveryLanding,
  type CoordinatedPlan } from '../apps/server/ai-plan-simulation.ts';

import { configureDeploymentTraining } from '../apps/server/ai-deployment.ts';

configureDeploymentTraining(process.env.TECHLAB_AI_DEPLOYMENT_VARIANT, process.env.TECHLAB_AI_DEPLOYMENT_VARIANT_SEAT);
const number = Number(process.argv[2] ?? 1);
if (!Number.isInteger(number) || number < 1 || number > 50) throw Error('Ожидается от 1 до 50 партий');
const firstGame = Number(process.argv[3] ?? 1);
if (!Number.isSafeInteger(firstGame) || firstGame < 1 || firstGame > Number.MAX_SAFE_INTEGER - number) {
  throw Error('Номер первой партии должен быть положительным целым числом');
}
const offset = firstGame - 1;
const run = process.env.TECHLAB_AI_RUN_LABEL;
if (run && !/^[a-z0-9-]{1,48}$/.test(run)) throw Error('Недопустимое имя прогона');
const reportRoot = process.env.TECHLAB_AI_REPORT_ROOT;
const output = reportRoot ? pathToFileURL(resolve(reportRoot, run ?? '') + '/') :
  new URL('../test-results-ai-opponent/' + (run ? run + '/' : ''), import.meta.url);
await mkdir(output, { recursive: true });
const { version, rulesFingerprint } = await aiEvaluationVersion();
if (process.env.TECHLAB_AI_RULES_FINGERPRINT && process.env.TECHLAB_AI_RULES_FINGERPRINT !== rulesFingerprint) {
  throw Error('The evaluation sources changed after the first comparison batch');
}
const inputFiles = await Promise.all(['TECHLAB_AI_MATCH_FILE', 'TECHLAB_AI_BASE_POLICY', 'TECHLAB_AI_CANDIDATE_POLICY'].map(async key => {
  const path = process.env[key];
  return path ? createHash('sha256').update(await readFile(path)).digest('hex') : null;
}));
const preset = process.env.TECHLAB_AI_LAYOUT_PACK ?? 'auto';
if (!['auto', 'playable', 'legacy'].includes(preset)) throw Error('Expected TECHLAB_AI_LAYOUT_PACK=auto, playable, or legacy');
const pack = preset === 'auto' ? (process.env.TECHLAB_AI_LAYOUT?.startsWith('armageddon-v1.3-') ? 'legacy' : 'playable') : preset;
const playable = parseEnv(await readFile(new URL('../data/armageddon.env', import.meta.url), 'utf8'));
const layoutFile = pack === 'legacy' ? 'data/armageddon-layout-provisional-v1.3.json' : playable.TECHLAB_LAYOUTS_FILE;
const missionFile = playable.TECHLAB_MISSIONS_FILE;
if (!layoutFile || !missionFile) throw Error('Missing layouts or missions in the shipped playable configuration');
const fileHash = async (file: string) => createHash('sha256').update(await readFile(file)).digest('hex');
const packEvidence = { pack, layoutFile, missionFile, layoutFileSha256: await fileHash(layoutFile), missionFileSha256: await fileHash(missionFile) };
const matchSettings = ['TECHLAB_AI_LAYOUT', 'TECHLAB_AI_HOLDOUT', 'TECHLAB_AI_MIRROR_POLICY', 'TECHLAB_AI_COORDINATED',
  'TECHLAB_AI_COORDINATED_LIMIT', 'TECHLAB_AI_COORDINATED_FROM_ROUND', 'TECHLAB_AI_OPPONENT_COORDINATED_LIMIT', 'TECHLAB_AI_SELF_PLAY',
  'TECHLAB_AI_ROSTER_PLANNING', 'TECHLAB_AI_SETUP_ONLY', 'TECHLAB_AI_DEPLOYMENT_VARIANT', 'TECHLAB_AI_DEPLOYMENT_VARIANT_SEAT'].map(key => process.env[key] ?? null);
const setupOnly = process.env.TECHLAB_AI_SETUP_ONLY === '1';
const engineScoring = process.env.TECHLAB_EVAL_ENGINE_MISSION_SCORING === '1';
if (engineScoring) matchSettings.push('engine-mission-scoring-v1',
  await fileHash('apps/server/mission-scoring.ts'),await fileHash('apps/server/mission-scoring-hook.ts'));
const exactFormation = process.env.TECHLAB_AI_EXACT_FORMATION === '1';
if (exactFormation) matchSettings.push('exact-formation-v1');
const pdfTyr06 = process.env.TECHLAB_AI_PDF_ARRIVAL_GUIDE === 'tyr06';
if (pdfTyr06) matchSettings.push('pdf-tyr06-arrival-order-v1');
const rosterExecutionParity = process.env.TECHLAB_AI_PARITY_EXECUTION === '1';
if (rosterExecutionParity && process.env.TECHLAB_AI_ROSTER_PLANNING !== '1') {
  throw Error('TECHLAB_AI_PARITY_EXECUTION requires TECHLAB_AI_ROSTER_PLANNING=1');
}
if (rosterExecutionParity) matchSettings.push('roster-execution-parity-v1');
const runFingerprint = createHash('sha256').update(JSON.stringify([rulesFingerprint, activeTacticalPolicy, inputFiles, matchSettings, packEvidence])).digest('hex');
type MatchRow = Awaited<ReturnType<typeof play>>;
const idleLimitMs = 5 * 60_000;
const heartbeat = () => parentPort?.postMessage('progress');
async function previousMatch(game: number): Promise<MatchRow | undefined> {
  const name = String(game + 1).padStart(2, '0');
  let row: MatchRow;
  try {
    row = JSON.parse(await readFile(new URL(name + '-result.json', output), 'utf8')) as MatchRow;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  if (row.runFingerprint !== runFingerprint || row.game !== game + 1) {
    throw Error('Completed game belongs to different inputs: ' + name);
  }
  if (!row.finished && !row.setupReached || row.error) throw Error('Cannot resume a failed game with the same inputs: ' + name);
  return row;
}
if (!isMainThread) {
  for (const game of workerData as number[]) {
    heartbeat();
    parentPort!.postMessage(await play(game));
  }
} else {
  const games = Array.from({ length: number }, (_, index) => offset + index);
  const saved = process.env.TECHLAB_AI_RESUME === '1' ? await Promise.all(games.map(previousMatch)) : [];
  const rows = saved.filter((row): row is MatchRow => !!row);
  const pending = games.filter((_, index) => !saved[index]);
  const report = (row: MatchRow) => { rows.push(row); console.log(JSON.stringify(row)); };
  if (pending.length) {
    const workerLimit = Number(process.env.TECHLAB_AI_WORKERS_PER_SCENARIO ?? 1);
    if (!Number.isInteger(workerLimit) || workerLimit < 1 || workerLimit > 3) {
      throw Error('TECHLAB_AI_WORKERS_PER_SCENARIO must be between 1 and 3');
    }
    const players = Math.min(pending.length, Math.max(1, Math.min(workerLimit, availableParallelism() - 2)));
    const indices = Array.from({ length: players }, () => [] as number[]);
    pending.forEach((game, index) => indices[index % players].push(game));
    const workers = indices.map(workerGames => new Worker(new URL(import.meta.url), { workerData: workerGames }));
    try {
      await Promise.all(workers.map(worker => new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(Error('AI evaluation worker made no progress for five minutes')), idleLimitMs);
        worker.on('message', (message: MatchRow | 'progress') => {
          timeout.refresh();
          if (message !== 'progress') report(message);
          else process.send?.('progress');
        });
        worker.on('error', reject);
        worker.on('exit', status => {
          clearTimeout(timeout);
          if (status) reject(Error('Процесс прогона завершился с кодом ' + status));
          else resolve();
        });
      })));
    } finally {
      await Promise.all(workers.map(worker => worker.terminate()));
    }
  }
  await saveSummary(rows.sort((a,b) => a.game - b.game));
}

async function saveSummary(summary: Awaited<ReturnType<typeof play>>[]) {
  await writeFile(new URL('summary.json', output), JSON.stringify(summary, null, 2));
  const differences = summary.filter(row => row.finished).map(row => row.score[row.balanced - 1] - row.score[2 - row.balanced]);
  const candidateMargins = summary.filter(row => row.finished && !row.error)
    .map(row => row.score[row.candidateSeat - 1] - row.score[2 - row.candidateSeat]);
  const layoutResults = Object.fromEntries([...new Set(summary.map(row => row.layout ?? 'unknown'))].map(layout => {
    const games = summary.filter(row => (row.layout ?? 'unknown') === layout);
    return [layout, { attempted: games.length, completed: games.filter(game => game.finished).length }];
  }));
  await writeFile(new URL('analysis.json', output), JSON.stringify({
    version, attempted: summary.length, completed: differences.length, layoutResults,
    wins: { balanced: differences.filter(value => value > 0).length, territory: differences.filter(value => value < 0).length },
    draws: differences.filter(value => value === 0).length,
    meanVPDeltaFromBalanced: differences.length ? differences.reduce((sum, value) => sum + value, 0) / differences.length : null,
    comparison: {
      games: candidateMargins.length, wins: candidateMargins.filter(value => value > 0).length,
      draws: candidateMargins.filter(value => value === 0).length,
      meanVPDelta: candidateMargins.length ? candidateMargins.reduce((sum, value) => sum + value, 0) / candidateMargins.length : null,
    },
  }, null, 2));
  if (summary.some(row => !row.finished && !row.setupReached || row.error)) process.exitCode = 1;
}

async function play(game: number) {
  const basePath = process.env.TECHLAB_AI_BASE_POLICY;
  const candidatePath = process.env.TECHLAB_AI_CANDIDATE_POLICY;
  const baselinePolicy = basePath ? tacticalPolicySchema.parse(JSON.parse(await readFile(basePath, 'utf8'))) : activeTacticalPolicy;
  const alternativePolicy = candidatePath ? tacticalPolicySchema.parse(JSON.parse(await readFile(candidatePath, 'utf8'))) : baselinePolicy;
  const mirror = process.env.TECHLAB_AI_MIRROR_POLICY === '1';
  const useCoordinated = process.env.TECHLAB_AI_COORDINATED === '1';
    const limit = Number(process.env.TECHLAB_AI_COORDINATED_LIMIT ?? 5);
  const coordinatedFromRound = Number(process.env.TECHLAB_AI_COORDINATED_FROM_ROUND ?? 1);
  const [coordinatedLimit, opponentLimit] = evaluationSearchLimits(useCoordinated, limit, process.env.TECHLAB_AI_OPPONENT_COORDINATED_LIMIT);
  if (!Number.isInteger(limit) || limit < 1 || limit > 5) {
    throw Error('TECHLAB_AI_COORDINATED_LIMIT must be between 1 and 5');
  }
  if (!Number.isInteger(coordinatedFromRound) || coordinatedFromRound < 1 || coordinatedFromRound > 5) {
    throw Error('TECHLAB_AI_COORDINATED_FROM_ROUND must be between 1 and 5');
  }
  if (!Number.isInteger(opponentLimit) || opponentLimit < 0 || opponentLimit > 5 || (!useCoordinated && opponentLimit > 0)) {
    throw Error('TECHLAB_AI_OPPONENT_COORDINATED_LIMIT must be between 0 and 5 and requires coordinated evaluation');
  }
  const name = String(game + 1).padStart(2, '0');
  const livePlans = new URL(name + '-plans.jsonl', output);
  const assignment = evaluationAssignment(game, mirror);
  const testedSeat = assignment.candidateSeat;
  const holdout = process.env.TECHLAB_AI_HOLDOUT === '1';
  const matchFile = process.env.TECHLAB_AI_MATCH_FILE;
  const custom = matchFile && (JSON.parse(await readFile(matchFile, 'utf8')) as { roster: unknown; formation?: unknown }[])
    .map(entry => {
      const parseAction = (action: unknown) => command.shape.action.parse(action);
      const roster = parseAction(entry.roster);
      const formation = entry.formation === undefined ? undefined : parseAction({ type: 'declareFormation', formation: entry.formation });
      if (roster.type !== 'setRoster' || formation && formation.type !== 'declareFormation') throw Error('Неверный ростер прогона');
      return { roster, formation: formation ? formation.formation : undefined };
    });
  if (custom && custom.length !== 2) throw Error('Для прогона нужны два ростера');
  type RosterAction = Extract<Command['action'], { type: 'setRoster' }>;
  const [tyranids, opponent] = custom ? custom.map(entry => entry.roster) : await Promise.all<RosterAction>([
    practiceRoster(holdout ? 'tyranids-incursion' : 'tyranids'),
    practiceRoster(holdout ? 'emperors-children' : 'knights'),
  ]);
  for (const [index, army] of [tyranids, opponent].entries()) {
    const selection = await detachmentSelection(army.roster, army.detachments, army.armyFaction);
    if (!selection.ready) throw Error('Для ростера ' + (index + 1) + ' выберите детачменты из каталога: ' +
      (selection.invalid.length ? selection.invalid : selection.options).join(', '));
    army.detachments = selection.selected;
  }
  const { layouts, missions } = await loadConfiguration(layoutFile, missionFile);
  const rosterPlanning = process.env.TECHLAB_AI_ROSTER_PLANNING === '1';
  const { seed } = assignment;
  const [first, second] = game % 2 === 0 ? [tyranids, opponent] : [opponent, tyranids];
  const understood = new Map<Seat, UnderstoodRoster>();
  if (rosterPlanning) {
    const firstRoster = applyAction(initial, [], 1, first, layouts, missions).state;
    const both = applyAction(firstRoster, [], 2, second, layouts, missions).state;
    await Promise.all(([1, 2] as const).map(async actor => understood.set(actor, await understandRoster(both, actor))));
  }
  type Progress = {
    format: 1; game: number; runFingerprint: string; rng: number; state: Snapshot; events: MatchEvent[];
    decisions: string[]; movementTrace: unknown[]; planTrace: PlanEvidenceRow[];
    applied?: Decision[]; rejected?: number;
    rosterPlans: Map<Seat, { stage: string; key: string; plan: RosterTurnPlan }>;
    activePlans: Map<Seat, CoordinatedPlan>; plannedRounds: Map<Seat, number>; searches: Map<Seat, number>;
    movementSamples: number[]; strategyTelemetry: { moves: number; reranked: number; linked: number };
    moves: { movement: number; shooting: number; melee: number }; livePlanOffset: number;
  };
  const persistent = process.env.TECHLAB_AI_PROGRESS === '1';
  const saveEvery = Number(process.env.TECHLAB_AI_PROGRESS_EVERY ?? 25);
  if (persistent && (!Number.isInteger(saveEvery) || saveEvery < 1 || saveEvery > 1000)) {
    throw Error('TECHLAB_AI_PROGRESS_EVERY must be between 1 and 1000');
  }
  const progressFile = new URL(name + '-progress.bin.gz', output);
  let saved: Progress | undefined;
  if (persistent) {
    try { saved = deserialize(gunzipSync(readFileSync(progressFile))) as Progress; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
  if (saved && (saved.format !== 1 || saved.game !== game || saved.runFingerprint !== runFingerprint)) {
    throw Error('In-progress game belongs to different inputs: ' + name);
  }
  if (useCoordinated) {
    if (saved) writeFileSync(livePlans, readFileSync(livePlans).subarray(0, saved.livePlanOffset));
    else writeFileSync(livePlans, '');
  }
  const rosterPlans = saved?.rosterPlans ?? new Map<Seat, { stage: string; key: string; plan: RosterTurnPlan }>();
  const movementSamples: number[] = saved?.movementSamples ?? [];
  const strategyTelemetry = saved?.strategyTelemetry ?? { moves: 0, reranked: 0, linked: 0 };
  const result = await withEvaluationSeed(saved?.rng ?? seed, async currentSeed => {
    let state = saved?.state ?? structuredClone(initial);
    const events: MatchEvent[] = saved?.events ?? [];
    const decisions: string[] = saved?.decisions ?? [];
    const applied: Decision[] = saved?.applied ?? [];
    let rejected = saved?.rejected ?? 0;
    const latencies:number[]=[];
    const movementTrace: unknown[] = saved?.movementTrace ?? [];
    const planTrace: PlanEvidenceRow[] = saved?.planTrace ?? [];
    const activePlans = saved?.activePlans ?? new Map<Seat, CoordinatedPlan>();
    const plannedRounds = saved?.plannedRounds ?? new Map<Seat, number>();
    const searches = saved?.searches ?? new Map<Seat, number>();
    let error: string | undefined;
    let setupReached = false;
    const moves = saved?.moves ?? { movement: 0, shooting: 0, melee: 0 };
    let lastSave = Date.now();
    const explicitLayout = process.env.TECHLAB_AI_LAYOUT;
    const eligible = explicitLayout ? layouts.filter(layout => layout.id === explicitLayout) :
      custom ? layouts : layouts.filter(layout => matchesMissionPair(layout.missionPair,
        holdout ? ['Battlefield Dominance', 'Battlefield Dominance'] : ['Inescapable Dominion', 'Secure Asset']));
    if (!eligible.length) throw Error('No evaluation layout matches ' + (explicitLayout ?? 'the mission pair'));
    if (custom && explicitLayout && eligible[0].missionPair) {
      const firstDisposition = first.dispositions?.[0] ?? missions?.dispositions[0] ?? '';
      const secondDisposition = second.dispositions?.[0] ?? missions?.dispositions[0] ?? '';
      const firstPrimary = missions?.primary[firstDisposition]?.[secondDisposition];
      const secondPrimary = missions?.primary[secondDisposition]?.[firstDisposition];
      if (!firstPrimary || !secondPrimary || !matchesMissionPair(eligible[0].missionPair, [firstPrimary, secondPrimary])) {
        throw Error(explicitLayout + ' conflicts with roster dispositions ' + firstDisposition + ' / ' + secondDisposition +
          ' (' + (firstPrimary ?? '?') + ' / ' + (secondPrimary ?? '?') + ')');
      }
    }
    const rotation = Math.floor(game / 2) % eligible.length;
    const rotatedLayouts = eligible.slice(rotation).concat(eligible.slice(0, rotation));
    const balanced = Math.floor(game / 2) % 2 ? 2 : 1;
    const refused: Refusal[] = [];
    for (let step = events.length; step < 1500 && !state.finished; step++) {
      refused.length = 0;
      heartbeat();
      const startedAt=performance.now();
      if(process.env.TECHLAB_AI_LIVE==='1' && events.length) {
        const path=new URL('live.json',output);
        const tmp=new URL('live.tmp',output);
        // An open spectator file can briefly block replacement on Windows.
        // A dropped preview must never cancel the simulation or alter its evidence.
        try {
          writeFileSync(tmp,JSON.stringify({event:step,state:playerView(state),labels:events.slice(-15).map(e=>e.label)}));
          renameSync(tmp,path);
        } catch (error) {
          if(!['EPERM','EACCES','EBUSY'].includes((error as NodeJS.ErrnoException).code??'')) throw error;
        }
      }
      if (setupOnly && state.firstPlayer && !state.preBattle && !state.pending && state.phase >= 1) {
        setupReached = true;
        break;
      }
      if (process.env.TECHLAB_AI_TRACE && (process.env.TECHLAB_AI_TRACE === 'all' || step % 25 === 0)) {
        writeSync(2, [game + 1, step, state.round, state.active, state.phase, events.at(-1)?.label].join(' ') + '\n');
      }
      const errors = new Set<string>();
      let advanced = false;
      const other = state.active === 1 ? 2 : 1;
      for (const actor of (state.phase === 4 ? [other, state.active] : [state.active, other]) as Seat[]) {
        const turnStart = events.find(event => event.after.round === state.round && event.after.active === state.active &&
          event.after.phase === 0 && !event.after.preBattle)?.after ?? state;
        const planned = custom ? custom[(game % 2 === 0 ? actor : 3 - actor) - 1].formation : undefined;
        const formation = planned && { ...planned,
          passengers: planned.passengers.map(entry => ({ ...entry, transport: actor + entry.transport.slice(1) })) };
        const searchLimit = actor === testedSeat ? (useCoordinated ? coordinatedLimit : 0) : opponentLimit;
        const tacticalPolicy = actor === testedSeat ? alternativePolicy : baselinePolicy;
        const guarded = searchLimit > 0 && tacticalPolicy.prepareAttacks && !!state.firstPlayer && !state.preBattle;
        const view = playerView(state, actor);
        const clockStart = rosterPlanning && view.phase === 1 && view.firstPlayer && !view.pending && view.active === actor
          ? performance.now() : undefined;
        const stage = rosterPlanning ? rosterPlanStage(view, actor, !!missions) : undefined;
        let rosterPlan = rosterPlans.get(actor);
        const executionRoster = rosterExecutionParity && tacticalPolicy.executionPlanning === true;
        const key = stage ? (tacticalPolicy.groupHoldPlanning || tacticalPolicy.holderSuccession || executionRoster ? executionRosterKey(view, actor, tacticalPolicy.groupHoldPlanning || tacticalPolicy.holderSuccession) :
          tacticalPolicy.strategicLanes ? strategicRosterKey(view, actor) : rosterPlanMissionKey(view, actor)) : undefined;
        const known = understood.get(actor);
        if (stage && key && known && (stage !== rosterPlan?.stage || key !== rosterPlan.key)) {
          rosterPlan = { stage, key, plan: buildRosterTurnPlan(view, known, rosterPlan?.plan,
            assessOpponent(view, actor, understood.get(actor === 1 ? 2 : 1)), tacticalPolicy.strategicLanes,
            executionRoster, tacticalPolicy.groupHoldPlanning, tacticalPolicy.holderSuccession) };
          rosterPlans.set(actor, rosterPlan);
        }
        const frame = { state: view, turnStart: playerView(turnStart, actor), actor,
          ...decisionHistory(events, state, actor), autoFinish: true, layouts: rotatedLayouts, missions, roster: actor === 1 ? first : second,
          formation, exactFormation, automaticMissionScoring: engineScoring, deploymentTasks: !view.firstPlayer ? rosterDeploymentTasks(rosterPlan?.plan) : undefined,
          profile: custom ? 'territory' as const : actor === balanced ? 'balanced' as const : 'territory' as const };
        const active = activePlans.get(actor);
        const regularChoices = () => candidates({ ...frame, tacticalPolicy });
        const planChoices = (plan?: CoordinatedPlan) => candidates({ ...frame, tacticalPolicy, attackUnits: guarded ? plan?.units : undefined });
        let choices = guarded && !active ? regularChoices() : planChoices(active);
        let selectedOpening: CoordinatedPlan['opening'] | undefined;
        let planEvidence: PlanEvidenceRow | undefined;
        const usesPlanner = searchLimit > 0 && state.round >= coordinatedFromRound;
        const previousPlan = activePlans.get(actor);
        const previousPlanRound = plannedRounds.get(actor);
        const defenseSearch = usesPlanner && actor === state.active && state.phase === 1 &&
          !state.pending && !state.preBattle && previousPlanRound !== state.round && !!threatenedHome(state, actor);
        const carryLanding = usesPlanner && actor === state.active && state.phase === 1 && !state.pending &&
          plannedRounds.get(actor) === state.round - 1 && previousPlan && transportDeliveryLanding(previousPlan, choices);
        if (carryLanding && previousPlan) {
          plannedRounds.set(actor, state.round);
          selectedOpening = carryLanding;
          choices = prioritize(choices, previousPlan, actor, actor, 'baseline');
          appendFileSync(livePlans, JSON.stringify({ event: events.at(-1)?.version, round: state.round,
            status: 'continued-transport-delivery', units: previousPlan.units }) + '\n');
        } else if (usesPlanner && actor === state.active && state.phase === 1 && !state.pending && !state.preBattle &&
            (tacticalPolicy.prepareAttacks || defenseSearch) &&
            canPlanRound(state.round, { round: previousPlanRound ?? 0, searches: searches.get(actor) ?? 0 },
              searchBudget(searchLimit, coordinatedFromRound)) &&
            (defenseSearch || choices[0]?.movement || choices[0]?.transportIntent)) {
          plannedRounds.set(actor, state.round);
          searches.set(actor, (searches.get(actor) ?? 0) + 1);
          const version = events.at(-1)?.version;
          appendFileSync(livePlans, JSON.stringify({ event: version, round: state.round, actor, status: 'searching' }) + '\n');
          const { search, report } = await searchComparison(state, events, (version ?? 0) * 31 + state.round * 67,
            tacticalPolicy, tacticalPolicy, previousPlanRound === state.round - 1 ? previousPlan : undefined,
            searchBudget().timeoutMs, defenseSearch, result => {
              if (result.reason === 'error') appendFileSync(livePlans,
                JSON.stringify({ event: version, round: state.round, actor, report: result }) + '\n');
            });
          heartbeat();
          planEvidence = { event: version, round: state.round, actor, search, report };
          planTrace.push(planEvidence);
          appendFileSync(livePlans, JSON.stringify(planEvidence) + '\n');
          const activePlan = search?.selected.continuation === 'baseline' ? undefined : search?.selected;
          if (activePlan) activePlans.set(actor, activePlan);
          else {
            activePlans.delete(actor);
            if (guarded) choices = regularChoices();
          }
          if (activePlan) {
            const opening = activePlan.opening;
            selectedOpening = opening;
            if (guarded) choices = planChoices(activePlan);
            choices = [{ ...opening, reason: `Plan ${activePlan.name} · ${opening.reason ?? opening.action.type}` },
              ...choices.filter(option => JSON.stringify(option.action) !== JSON.stringify(opening.action))];
          }
        } else if (usesPlanner && state.active === actor && plannedRounds.get(actor) === state.round) {
          const activePlan = activePlans.get(actor);
          if (activePlan) {
            const revised = reviseCoordinatedPlan(activePlan, state, actor, choices);
            if (revised) {
              activePlans.set(actor, revised);
              if (guarded && revised.units !== activePlan.units) choices = planChoices(revised);
              choices = prioritize(choices, revised, actor, actor, 'baseline');
            } else {
              activePlans.delete(actor);
              if (guarded) choices = regularChoices();
            }
            if (revised !== activePlan) appendFileSync(livePlans, JSON.stringify({
              event: events.at(-1)?.version, round: state.round, actor, status: 'plan-revised',
              previous: activePlan.units, replacement: revised?.units,
            }) + '\n');
          }
        }
        if (tacticalPolicy.factionGuideArrivals || (pdfTyr06 && actor === testedSeat)) choices = orderTyranidGuideArrivals(view, actor, choices);
        const original = choices[0]?.action;
        if (rosterPlan) choices = prioritizeRosterPlan(view, rosterPlan.plan, choices, action => {
          try { return withEvaluationSeed(0, () => applyAction(state, [], actor, action, rotatedLayouts, missions).state); }
          catch (error) { if (!(error instanceof MatchError)) throw error; }
        });
        if (clockStart !== undefined) {
          movementSamples.push(performance.now() - clockStart);
          if (tacticalPolicy.strategicLanes) {
            strategyTelemetry.moves++;
            strategyTelemetry.reranked += Number(JSON.stringify(original) !== JSON.stringify(choices[0]?.action));
            strategyTelemetry.linked += Number(choices[0]?.reason?.includes('движение в связке') ?? false);
          }
        }
        choices = retainFeasibleOutflankAdvances(view, actor, choices, action => {
          try { return withRecordedMatchRandom(Array(24).fill(6), () => applyAction(state, [], actor, action, rotatedLayouts, missions).state); }
          catch (error) { if (!(error instanceof MatchError)) throw error; }
        });
        for (const [index, { action, reason, movement }] of choices.entries()) {
          try {
            const apply = () => applyAction(state, events, actor, action, rotatedLayouts, missions);
            const closing = state.phase === phases.length - 1 && state.pending?.type === 'transition' &&
              !state.pending.reaction && !state.pending.missionsSettled &&
              (action.type === 'approve' || action.type === 'settleTurnMissions');
            const startOf = (seat: Seat, round: number) => events.find(e => !e.voided && e.after.firstPlayer &&
              !e.after.preBattle && e.after.active === seat && e.after.round === round && e.after.phase === 0)?.after;
            const opening = engineScoring && closing ? startOf(state.active, state.round) : undefined;
            const previousOpening = engineScoring && closing && state.round >= 2
              ? startOf(state.active === 1 ? 2 : 1, state.round - Number(state.firstPlayer === state.active)) : undefined;
            const result = engineScoring ? withMissionScoring((board, timing) =>
              awardMissionsAtTransition(board, timing, events, opening, previousOpening)
                .map(({player,source,delta,reason}) => 'Авто VP · Игрок ' + player + ' · ' + source +
                  ' · +' + delta + ' VP' + (reason && !reason.startsWith(source) ? ' · ' + reason : '')), apply) : apply();
            if (planEvidence?.search) {
              const opening = planEvidence.search.selected.opening.action;
              planEvidence.openingApplied = action === opening || JSON.stringify(action) === JSON.stringify(opening);
            }
            if (state.phase === 1 && movement) movementTrace.push({
              beforeEvent: events.at(-1)?.version ?? 0, acceptedEvent: step + 1, actor, selected: index,
              candidates: choices.map(({ action, reason, movement }) => ({ action, reason, movement })),
            });
            if (action.type === 'moveUnit' || action.type === 'reformUnit' && !action.fightMove && state.phase === 1) moves.movement++;
            if (action.type === 'proposeShot') moves[action.mode === 'melee' ? 'melee' : 'shooting']++;
            const angles = action.type === 'reformUnit' ? action.moves.flatMap(move => {
              const before = state.models?.find(model => model.id === move.id);
              return move.angle !== undefined && move.angle !== (before?.angle ?? 0)
                ? [`${before?.name ?? move.id} ${before?.angle ?? 0}° → ${move.angle}°`] : [];
            }) : [];
            const position = action.type === 'moveUnit' || action.type === 'deployGrid' ? action.position :
              action.type === 'reformUnit' ? action.moves.find(move => move.id === action.id)?.position : undefined;
            const alternatives = choices.slice(index + 1, index + 4).map(item => item.reason ?? item.action.type);
            decisions.push([`№${step + 1} · раунд ${state.round} · ${phases[state.phase]} · игрок ${actor}`,
              `выбор ${index + 1}/${choices.length} · ${action.type}`,
              reason ? 'решение — ' + reason : undefined, 'результат — ' + result.label,
              position ? `позиция — ${position.x.toFixed(1)}″, ${position.y.toFixed(1)}″` : undefined,
              angles.length ? 'поворот — ' + angles.join(', ') : undefined,
              alternatives.length ? 'другие варианты — ' + alternatives.join(' / ') : undefined,
              errors.size ? 'отклонено — ' + [...errors].join(' / ') : undefined,
            ].filter(Boolean).join(' | ').replace(/[\r\n]+/g, ' '));
            applied.push({ action, reason, movement });
            latencies.push(Math.round(performance.now()-startedAt));
            state = result.state;
            events.push({ version: step + 1, actor, label: result.label + (reason ? ' · ИИ: ' + reason : ''), after: state, voided: false });
            advanced = true;
            break;
          } catch (issue) {
            if (!(issue instanceof MatchError)) throw issue;
            rejected++;
            refused.push({ actor, action, reason: issue.message });
            if (action === selectedOpening?.action) {
              activePlans.delete(actor);
              if (planEvidence) planEvidence.openingApplied = false;
              appendFileSync(livePlans, JSON.stringify({ event: events.at(-1)?.version, round: state.round,
                status: 'opening-rejected', error: issue.message }) + '\n');
            }
            errors.add(action.type + ': ' + issue.message);
          }
        }
        if (advanced) break;
      }
      if (advanced && persistent && (events.length % saveEvery === 0 || Date.now() - lastSave >= 45_000)) {
        const checkpoint: Progress = { format: 1, game, runFingerprint, rng: currentSeed(), state, events,
          decisions, applied, rejected, movementTrace, planTrace, rosterPlans, activePlans, plannedRounds, searches, movementSamples,
          strategyTelemetry, moves, livePlanOffset: useCoordinated ? readFileSync(livePlans).length : 0 };
        const temp = new URL(name + '-progress.tmp', output);
        writeFileSync(temp, gzipSync(serialize(checkpoint), { level: 1 }));
        renameSync(temp, progressFile);
        lastSave = Date.now();
      }
      if (!advanced) {
        error = [...errors].join(' · ') || 'Нет кандидатов';
        decisions.push(`После события №${step} · раунд ${state.round} · ${phases[state.phase]} · остановка — ${error}`);
        break;
      }
    }
    if (!state.finished && !setupReached && !error) error = 'Достигнут лимит событий прогона';
    if (error) writeFailure(output, {
      game: game + 1, seed, runFingerprint, rulesFingerprint, candidateSeat: testedSeat,
      candidatePolicy: policyFingerprint(alternativePolicy), baselinePolicy: policyFingerprint(baselinePolicy),
      firstRoster: policyFingerprint(first), secondRoster: policyFingerprint(second),
      event: events.length, state, reason: error, refused: events.length >= 1500 ? [] : refused,
    });
    return { state, events, applied, latencies, rejected, decisions, movementTrace, planTrace, error, moves, balanced, setupReached };
  });
  const events = result.events.map(event => ({ ...event, after: playerView(event.after) }));
  const replay = JSON.stringify({ format: 1, initial, events });
  await writeFile(new URL(name + '-actions.json', output), JSON.stringify(result.applied));
  if (game === 0) await writeFile(new URL(name + '-replay.json', output), replay);
  await writeFile(new URL(name + '-decisions.txt', output), '\uFEFF' + result.decisions.join('\r\n') + '\r\n');
  await writeFile(new URL(name + '-movement.jsonl', output),
    result.movementTrace.map(entry => JSON.stringify(entry)).join('\n') + '\n');
  if (useCoordinated) {
    await writeFile(new URL(name + '-plans.json', output), JSON.stringify(result.planTrace, null, 2));
    await writeFile(new URL(name + '-plan-evidence.json', output), JSON.stringify(analyzePlanEvidence(result.planTrace, events), null, 2));
  }
  await writeFile(new URL(name + '-replay.json.gz', output), gzipSync(replay));
  const report = analyzeReplay(initial, events, result.decisions.join('\n'), {
    1: testedSeat === 1 ? alternativePolicy : baselinePolicy,
    2: testedSeat === 2 ? alternativePolicy : baselinePolicy,
  });
  await writeFile(new URL(name + '-review.md', output), renderAnalysis(report, name + '-replay.json.gz'));
  await writeFile(new URL(name + '-review.json', output), JSON.stringify(report, null, 2) + '\n');
  const row = { game: game + 1, seed, firstPlayer: result.state.firstPlayer, layout: result.state.layout?.id,
    finished: !!result.state.finished, round: result.state.round, phase: result.state.phase,
    rejected: result.rejected, sources: result.state.scores, searches: result.planTrace.map(p=>({actor:p.actor,round:p.round,...p.report})),
    automatic:engineScoring, decisions:result.latencies.length, durationMs:result.latencies.reduce((a,b)=>a+b,0),
    longestMs:Math.max(0,...result.latencies),
    setupReached: result.setupReached,
    score: [totalPoints(result.state.scores?.[1]), totalPoints(result.state.scores?.[2])],
    balanced: result.balanced, tyranids: game % 2 === 0 ? 1 : 2, holdout, testedSeat,
    scenario: transferScenario(result.state), rulesFingerprint, runFingerprint,
    configuration: { ...packEvidence,
      ...(exactFormation && { exactFormation: true }),
      ...(engineScoring && { engineMissionScoring: true }),
      ...(pdfTyr06 && { pdfArrivalGuide: 'tyr06', pdfArrivalGuideSeat: testedSeat }),
      ...(rosterExecutionParity && { rosterExecutionParity: { baseline: baselinePolicy.executionPlanning === true,
        candidate: alternativePolicy.executionPlanning === true, scope: 'roster plan build and cache key only' } }),
      layoutSha256: result.state.layout && createHash('sha256').update(JSON.stringify(result.state.layout)).digest('hex') },
    missionModes: [result.state.missions?.players?.[1]?.mode, result.state.missions?.players?.[2]?.mode],
    candidateSeat: testedSeat,
    candidateVersion: alternativePolicy.version, baselineVersion: baselinePolicy.version,
    candidateSearch: searchBudget(coordinatedLimit, coordinatedFromRound),
    baselineSearch: searchBudget(opponentLimit, coordinatedFromRound),
    candidatePolicyFingerprint: policyFingerprint(alternativePolicy), baselinePolicyFingerprint: policyFingerprint(baselinePolicy),
    candidateRoster: createHash('sha256').update(JSON.stringify(testedSeat === 1 ? first : second)).digest('hex'),
    baselineRoster: createHash('sha256').update(JSON.stringify(testedSeat === 1 ? second : first)).digest('hex'),
    tacticalPolicy: { baseline: baselinePolicy.version, tested: alternativePolicy.version },
    moves: result.moves, ...(rosterPlanning ? { strategyTelemetry, movementSamplesMs: movementSamples } : {}), eventCount: result.events.length, error: result.error };
  const checkpoint = new URL(name + '-result.json', output);
  const temporary = new URL(name + '-result.json.tmp', output);
  await writeFile(temporary, JSON.stringify(row));
  await rename(temporary, checkpoint);
  if (persistent && (row.finished || row.setupReached) && !row.error) rmSync(progressFile, { force: true });
  return row;
}
