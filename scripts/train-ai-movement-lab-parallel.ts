import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { replay, totalPoints, type MatchEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, decisionHistory, playerView, type Decision } from '../apps/server/ai-policy.ts';
import { rosterRoles } from '../apps/server/ai-roles.ts';
import { activeTacticalPolicy, activeTacticalPolicyFile, evaluateMovementWeights, fitMovementWeights, tacticalPolicySchema,
  type TacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';
import { transferNovelty, transferScenario } from './ai-transfer.ts';

const { values } = parseArgs({ options: {
  train: { type: 'string', multiple: true },
  holdout: { type: 'string', multiple: true },
  positions: { type: 'string', default: '4' },
  seeds: { type: 'string', default: '3' },
  horizon: { type: 'string', default: 'turns' },
  'wait-for-holdout': { type: 'boolean' },
  'evaluate-rosters': { type: 'string' },
  'first-game': { type: 'string', default: '23' },
  promote: { type: 'boolean' },
} });
const positions = Number(values.positions), seeds = Number(values.seeds);
if (values.promote) throw Error('Тренер больше не меняет активную политику. Используйте отдельный релизный аудит.');
if (!values.train?.length || !values.holdout?.length || !Number.isInteger(positions) || positions < 1 || positions > 50 ||
    !Number.isInteger(seeds) || seeds < 1 || seeds > 12 || !['phase', 'turns'].includes(values.horizon) ||
    values.promote && !values['evaluate-rosters']) {
  throw Error('Usage: npm run train:movement -- --train REPLAY --holdout OTHER_REPLAY [--positions=4 --seeds=3 --horizon=turns --wait-for-holdout --evaluate-rosters ROSTERS --first-game=23 --promote]');
}
const output = resolve('test-results-ai-opponent', 'movement-training-' + Date.now());
if (isMainThread) await mkdir(output, { recursive: true });
const baseline = activeTacticalPolicy;
type RecordFile = Awaited<ReturnType<typeof readReplay>>;

async function readReplay(path: string) {
  const bytes = await readFile(path);
  const json = bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : bytes;
  const record = replay.parse(JSON.parse(json.toString('utf8')));
  const hash = createHash('sha256').update(JSON.stringify(record)).digest('hex');
  const checkpoint = record.events.find(event => !event.voided && event.after.layout &&
    event.after.firstPlayer && !event.after.preBattle && event.after.phase === 1)?.after;
  return { path: resolve(path), hash, events: record.events, scenario: transferScenario(checkpoint) };
}

async function readHoldout(path: string) {
  if (!values['wait-for-holdout']) return readReplay(path);
  const deadline = Date.now() + 3 * 60 * 60 * 1000;
  while (true) {
    try {
      const file = await readReplay(path);
      if (!file.events.at(-1)?.after.finished) throw Error('Holdout match did not finish: ' + file.path);
      return file;
    } catch (error) {
      const retry = ['ENOENT', 'Z_BUF_ERROR'].includes((error as NodeJS.ErrnoException).code ?? '');
      if (!retry || Date.now() >= deadline) throw error;
      await pause(10_000);
    }
  }
}

const train = isMainThread ? await Promise.all(values.train.map(readReplay)) : [];
function assertSeparate(files: RecordFile[]) {
  if (new Set(files.map(file => file.hash)).size !== files.length) {
    throw Error('Every training and holdout replay must be distinct');
  }
}
const readyHoldout = !isMainThread || values['wait-for-holdout'] ? undefined : await Promise.all(values.holdout.map(readReplay));
assertSeparate([...train, ...(readyHoldout ?? [])]);

function choices(state: Snapshot, events: MatchEvent[], actor: Seat, tacticalPolicy: TacticalPolicy,
    movementSearch: 'legacy' | 'expanded' | 'probe' = 'expanded') {
  const initial = events.find(event => !event.voided && event.after.round === state.round &&
    event.after.active === state.active && event.after.phase === 0 && !event.after.preBattle)?.after ?? state;
  return candidates({ state: playerView(state, actor), turnStart: playerView(initial, actor), actor, tacticalPolicy, movementSearch,
    layouts: state.layout ? [state.layout] : [], missions: state.missions?.pack, profile: 'territory', autoFinish: true,
    ...decisionHistory(events, state, actor) });
}

function apply(state: Snapshot, events: MatchEvent[], actor: Seat, decision: Decision) {
  try {
    return applyAction(state, events, actor, decision.action, state.layout ? [state.layout] : [], state.missions?.pack);
  } catch (error) {
    if (!(error instanceof MatchError)) throw error;
  }
}

function material(state: Snapshot, actor: Seat) {
  const units = rosterRoles(state);
  const totals = new Map<string, { wounds: number; live: number }>();
  for (const model of state.models ?? []) {
    if (model.owner !== actor) continue;
    const id = model.id.split('-').slice(0, 2).join('-');
    if (!units.has(id)) continue;
    const total = totals.get(id) ?? { wounds: 0, live: 0 };
    total.wounds += model.maxWounds;
    total.live += Math.max(0, model.wounds);
    totals.set(id, total);
  }
  return [...totals].reduce((sum, [id, { wounds, live }]) =>
    sum + ((units.get(id)?.points ?? 0) * live / Math.max(1, wounds)), 0);
}

function rollout(start: Snapshot, history: MatchEvent[], first: Decision, seed: number) {
  return withEvaluationSeed(seed, () => {
    const actor = start.active, other = actor === 1 ? 2 : 1;
    const events = [...history];
    let leftTurn = false;
    let state = start;
    const margin = (s: Snapshot) => totalPoints(s.scores?.[actor]) - totalPoints(s.scores?.[other]);
    const armyMargin = (s: Snapshot) => material(s, actor) - material(s, other);
    const record = (result: NonNullable<ReturnType<typeof apply>>, owner: Seat, decision: Decision) => {
      state = result.state;
      events.push({ version: (events.at(-1)?.version ?? 0) + 1, actor: owner,
        label: result.label + (decision.reason ? ' · ИИ: ' + decision.reason : ''), after: state, voided: false });
    };
    const opening = apply(state, events, actor, first);
    if (!opening) return { status: 'illegal' as const };
    record(opening, actor, first);
    for (let step = 0; step < 250; step++) {
      if (state.active !== actor) leftTurn = true;
      if (state.finished || (values.horizon === 'phase' ? state.phase !== start.phase || state.active !== actor :
        leftTurn && state.active === actor)) {
        const vp = margin(state) - margin(start);
        const materialDelta = armyMargin(state) - armyMargin(start);
        return { status: 'complete' as const, vp, materialDelta, reward: vp + materialDelta / 100 };
      }
      const opponent = state.active === 1 ? 2 : 1;
      let advanced = false;
      for (const owner of (state.phase === 4 ? [opponent, state.active] : [state.active, opponent]) as Seat[]) {
        for (const decision of choices(state, events, owner, baseline)) {
          const result = apply(state, events, owner, decision);
          if (!result) continue;
          record(result, owner, decision);
          advanced = true;
          break;
        }
        if (advanced) break;
      }
      if (!advanced) return { status: 'blocked' as const, round: state.round, phase: state.phase, event: events.at(-1)?.label };
    }
    return { status: 'limit' as const, round: state.round, phase: state.phase };
  });
}

if (!isMainThread) {
  const { state, history, decision, seed } = workerData as {
    state: Snapshot; history: MatchEvent[]; decision: Decision; seed: number;
  };
  parentPort!.postMessage(rollout(state, history, decision, seed));
  process.exit(0);
}
const workerLimit = 6;
let workerCount = 0;
const queue: (() => void)[] = [];
function parallelRollout(state: Snapshot, history: MatchEvent[], decision: Decision, seed: number) {
  return new Promise<ReturnType<typeof rollout>>((done, reject) => {
    const start = () => {
      workerCount++;
      const worker = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2), workerData: { state, history, decision, seed } });
      let result: ReturnType<typeof rollout> | undefined;
      let failure: Error | undefined;
      worker.on('message', value => { result = value; });
      worker.on('error', value => { failure = value; });
      worker.on('exit', code => {
        workerCount--;
        queue.shift()?.();
        if (failure || code || !result) reject(failure ?? Error('Rollout worker exit ' + code));
        else done(result);
      });
    };
    if (workerCount < workerLimit) start(); else queue.push(start);
  });
}
async function collect(files: RecordFile[], split: string) {
  const samples = [];
  for (const file of files) {
    const scan = file.events.map((event, i) => ({ event, i })).filter(({ event }) =>
      !event.voided && event.after.phase === 1 && event.after.firstPlayer && !event.after.preBattle &&
      !event.after.pending && event.after.layout);
    const preferred = values.horizon === 'phase' ? scan.reverse() : scan.filter(({ event }) => event.after.round < 5);
    const order = [2, 3, 1, 4];
    if (values.horizon !== 'phase') preferred.sort((a, b) =>
      order.indexOf(a.event.after.round) - order.indexOf(b.event.after.round) || a.i - b.i);
    let collected = 0;
    const sampledTurns = new Set<string>();
    for (const { event, i } of preferred) {
      if (collected >= positions) break;
      const state = event.after, history = file.events.slice(0, i + 1);
      const turn = state.round + ':' + state.active;
      if (sampledTurns.has(turn)) continue;
      const ranked = choices(state, history, state.active, baseline);
      const first = ranked[0];
      if (!first?.movement) continue;
      const legacy = choices(state, history, state.active, baseline, 'legacy');
      const probe = choices(state, history, state.active, baseline, 'probe');
      const alternatives = [first];
      const seen = new Set([JSON.stringify(first.action)]);
      const expandedKeys = new Set(ranked.map(option => JSON.stringify(option.action)));
      const unit = (decision: Decision) => 'id' in decision.action ? decision.action.id?.split('-').slice(0, 2).join('-') : undefined;
      const differentIntent = ranked.find(item => item.movement && item.movement.intent !== first.movement?.intent);
      const outsideShortlist = probe.find(item => item.movement && !expandedKeys.has(JSON.stringify(item.action)));
      for (const option of [legacy[0], differentIntent, outsideShortlist,
        ...probe, ...ranked.filter(item => unit(item) !== unit(first)), ...ranked]) {
        if (!option?.movement || alternatives.length >= 4 || seen.has(JSON.stringify(option.action))) continue;
        seen.add(JSON.stringify(option.action));
        alternatives.push(option);
      }
      if (alternatives.length < 2) continue;
      console.log(split, file.path, 'event', event.version, 'candidates', alternatives.length);
      const entries = await Promise.all(alternatives.map(async (decision, index) => {
        const outcomes = await Promise.all(Array.from({ length: seeds }, (_, index) =>
          parallelRollout(state, history, decision, (split === 'training' ? 6421 : 7307) + index * 1717 + event.version)));
        const reward = outcomes.every(outcome => outcome.status === 'complete') ?
          outcomes.reduce((sum, outcome) => sum + ('reward' in outcome ? outcome.reward : 0), 0) / seeds : null;
        console.log(split, event.version, 'candidate', index + 1, reward ?? outcomes.map(outcome => outcome.status).join(','));
        const offered = (list: Decision[]) => list.some(option => JSON.stringify(option.action) === JSON.stringify(decision.action));
        return { ...decision, movement: decision.movement!, outcomes, reward, legacy: offered(legacy), expanded: offered(ranked) };
      }));
      samples.push({ file: file.path, replayHash: file.hash, event: event.version, actor: state.active, entries });
      collected++;
      sampledTurns.add(turn);
      await writeFile(join(output, split + '.json'), JSON.stringify(samples, null, 2));
    }
  }
  await writeFile(join(output, split + '.json'), JSON.stringify(samples, null, 2));
  return samples.filter(sample => sample.entries.every(entry => entry.reward !== null));
}

const training = await collect(train, 'training');
const examples = training.map(sample => sample.entries.map(entry => ({ reward: entry.reward!, movement: entry.movement })));
const previous = baseline.movementWeights ?? {};
const weights = fitMovementWeights(examples, previous);
const policy = tacticalPolicySchema.parse({ ...baseline, version: 'movement-' + Date.now(), movementWeights: weights });
await writeFile(join(output, 'candidate-policy.json'), JSON.stringify(policy, null, 2));
const holdout = readyHoldout ?? await Promise.all(values.holdout.map(readHoldout));
assertSeparate([...train, ...holdout]);
const transfer = holdout.map(file => ({ file: file.path, hash: file.hash, ...file.scenario,
  novelty: transferNovelty(file.scenario, train.map(entry => entry.scenario)) }));
const validation = await collect(holdout, 'holdout');
const verified = validation.map(sample => {
  const file = holdout.find(entry => entry.hash === sample.replayHash)!;
  const i = file.events.findIndex(event => event.version === sample.event);
  const state = file.events[i].after;
  const history = file.events.slice(0, i + 1);
  const first = choices(state, history, sample.actor, policy)[0];
  const best = Math.max(...sample.entries.map(entry => entry.reward!));
  const competitive = sample.entries.filter(entry => best - entry.reward! <= .05);
  const search = { bestTestedReward: best,
    differentiates: best - Math.min(...sample.entries.map(entry => entry.reward!)) > .05,
    legacyFound: competitive.some(entry => entry.legacy), expandedFound: competitive.some(entry => entry.expanded),
    expandedRegret: best - sample.entries[0].reward! };
  const independent = transfer.some(entry => entry.hash === sample.replayHash && entry.novelty.independent);
  if (!first) return { event: sample.event, file: sample.file, independent, search, before: sample.entries[0].reward, after: null };
  const cached = sample.entries.find(entry => JSON.stringify(entry.action) === JSON.stringify(first.action));
  const outcomes = cached?.outcomes ?? Array.from({ length: seeds }, (_, index) =>
    rollout(state, history, first, 7307 + index * 1717 + sample.event));
  const after = outcomes.every(outcome => outcome.status === 'complete') ?
    outcomes.reduce((sum, outcome) => sum + ('reward' in outcome ? outcome.reward : 0), 0) / seeds : null;
  return { event: sample.event, file: sample.file, independent, search, before: sample.entries[0].reward, after,
    candidateRegret: after === null ? null : Math.max(0, best - after), action: first.action, outcomes };
});
const independent = verified.filter(result => result.independent);
const before = independent.length ? independent.reduce((sum, result) => sum + result.before!, 0) / independent.length : null;
const after = independent.length && independent.every(result => result.after !== null) ?
  independent.reduce((sum, result) => sum + result.after!, 0) / independent.length : null;
const accepted = JSON.stringify(previous) !== JSON.stringify(weights) && values.horizon === 'turns' && seeds >= 3 &&
  training.length >= 4 && independent.length >= 4 && new Set(independent.map(result => result.file)).size >= 2 &&
  before !== null && after !== null && after > before && independent.every(result => result.after! >= result.before! - .05);
await writeFile(join(output, 'validation.json'), JSON.stringify(verified, null, 2));
if (accepted) await writeFile(join(output, 'proposal.json'), JSON.stringify({ policy, checks: [], movementTraining: {
  training: training.length, holdout: independent.length, horizon: 'turns', seeds, baseline: baseline.version,
  holdoutDelta: after! - before!,
} }, null, 2));
const informative = verified.filter(result => result.search.differentiates);
const summary = { training: training.length, holdout: validation.length, independentHoldout: independent.length, transfer,
  search: { informative: informative.length, ties: verified.length - informative.length,
    legacyFound: informative.filter(result => result.search.legacyFound).length,
    expandedFound: informative.filter(result => result.search.expandedFound).length,
    expandedSelected: informative.filter(result => result.search.expandedRegret <= .05).length },
  horizon: values.horizon, seeds, trainingBaseline: evaluateMovementWeights(examples, previous),
  trainingCandidate: evaluateMovementWeights(examples, weights),
  holdoutBaseline: before, holdoutCandidate: after, acceptedForMatchEvaluation: accepted, promoted: false };
const save = () => writeFile(join(output, 'result.json'), JSON.stringify(summary, null, 2));
await save();
console.log(output, { training: training.length, holdout: validation.length, before, after, accepted });
if (accepted && values['evaluate-rosters']) {
  const code = await new Promise<number>((done, reject) => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning',
      fileURLToPath(new URL('./iterate-ai.ts', import.meta.url)), join(output, 'proposal.json'), values['evaluate-rosters']!,
      '--pairs=2', '--first-game=' + values['first-game'], ...(values.promote ? ['--promote'] : [])], { stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', value => done(value ?? 1));
  });
  summary.promoted = tacticalPolicySchema.parse(JSON.parse(await readFile(activeTacticalPolicyFile, 'utf8'))).version === policy.version;
  await save();
  process.exitCode = code;
}
