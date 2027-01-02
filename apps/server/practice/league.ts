/** Isolated learning league. The authoritative simulator drives every branch;
 * policies and feature extraction receive only the current seat's projection.
 * Immutable local checkpoints allow a paused cycle to resume without changing
 * the incumbent or replaying completed assignments. */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import type { Seat, Snapshot } from '@techlab/protocol';
import { decisionOwners, generateCandidates, isPracticeAction, type Candidate, type CandidateOptions } from './candidates.ts';
import {
  createPracticeSplitManifest, writePracticeComparisons, writePracticeSplitManifest,
  type PracticeComparison, type PracticeAlternative,
  type PracticeOutcome, type PracticeSplit, type PracticeModel,
} from './learning.ts';
import { observePlayer } from './observation.ts';
import { analyzeArmy, type StrategyStyle } from './strategy.ts';
import { evaluatePracticeCandidate } from './policy.ts';
import { canonicalJson, contentHash, PracticeSimulator, type Action, type PracticeConfig, type Tape, type TapeEntry } from './simulator.ts';

const other = (seat: Seat): Seat => seat === 1 ? 2 : 1;
const textOrder = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const safeId = (value: string, label: string) => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.:@/-]{1,160}$/.test(value)) throw Error('invalid ' + label);
  return value;
};
const seed32 = (value: number) => {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) throw Error('invalid uint32 seed');
  return value;
};
const positiveInt = (value: number, label: string, cap = 100_000) => {
  if (!Number.isSafeInteger(value) || value < 1 || value > cap) throw Error('invalid ' + label);
  return value;
};
const sha = (value: string) => {
  if (!/^[0-9a-f]{64}$/.test(value)) throw Error('invalid artifact SHA-256');
  return value;
};
const hashBytes = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const practiceActionId = (action: Action) => contentHash(action);
const margin = (s: Snapshot, seat: Seat) => score(s, seat) - score(s, other(seat));
function score(s: Snapshot, seat: Seat) {
  const p = s.scores?.[seat]; return (p?.primary ?? 0) + (p?.secondary ?? 0) + (p?.battleReady ?? 0);
}

export type LeagueOpponent = {
  id: string; version: string; style: StrategyStyle;
  modelSha256?: string; // retained verified candidate, not an auto-promoted file
};
export type LeaguePolicyOptions = {
  style: StrategyStyle; budgetMs: number; layouts: PracticeConfig['layouts'];
  missionPack?: PracticeConfig['missionPack']; model?: PracticeModel;
};
export type LeaguePolicy = (observation: Snapshot, seat: Seat, options: LeaguePolicyOptions) =>
  Promise<Action | { action?: Action; reason?: string } | undefined> | Action | { action?: Action; reason?: string } | undefined;
export type CandidateMeasurement = { features: number[]; heuristic: number };
export type MeasureCandidate = (observation: Snapshot, seat: Seat, action: Action, config: PracticeConfig) =>
  CandidateMeasurement | Promise<CandidateMeasurement>;

export interface ComparisonOptions {
  parentGameId: string;
  scenarioId: string;
  split: PracticeSplit;
  decisionId: string;
  generatorVersion: string;
  opponent: LeagueOpponent;
  learnerStyle?: StrategyStyle;
  learnerModel?: PracticeModel;
  opponentModel?: PracticeModel;
  seeds: number[];
  policy: LeaguePolicy;
  measure?: MeasureCandidate;
  generate?: (observation: Snapshot, seat: Seat, options: CandidateOptions) => Candidate[];
  selectedAction?: Action; // known public action from the parent-game trace
  maxCommands?: number;
  maxAlternatives?: number;
  ordinaryLimit?: number;
  expandedLimit?: number;
  timeoutMs?: number;
  budgetMs?: number;
}
type EvaluatedAlternative = PracticeAlternative & {
  action: Action; ordinary: boolean; expanded: boolean; selected: boolean;
};
export type ContinuationAudit = {
  actionId: string; seed: number; status: 'complete' | 'incomplete';
  endpoint?: 'opponent-turn-end' | 'terminal';
  outcome?: PracticeOutcome;
  reason?: string;
  steps: TapeEntry[];
  commands: number;
  elapsedMs: number;
};
export type ComparisonDiagnosis = {
  status: 'verified-comparison' | 'incomplete-comparison';
  reason?: string; endpoint?: 'opponent-turn-end' | 'terminal';
  generatedOrdinary: number; generatedExpanded: number;
  measuredOrdinary: number; measuredExpandedOnly: number;
  evaluatedAllOrdinary: boolean;
  bestOrdinary?: string;
  bestExpanded?: string;
  heuristicOrdinary?: string;
  selectedActionId?: string;
  generationMiss?: boolean;
  rankingError?: boolean;
  generationRegret?: number;
  rankingRegret?: number;
};
export type ComparisonResult = {
  sampleSlot?: string;
  sourceVersion: number;
  sourceTapeSha256: string;
  observation: Snapshot; // only acting seat view; not exported to model
  alternatives: EvaluatedAlternative[];
  groups: PracticeComparison[];
  audit: ContinuationAudit[]; // private replay evidence, not feature input
  diagnosis: ComparisonDiagnosis;
};

function checkOpponent(o: LeagueOpponent): LeagueOpponent {
  safeId(o.id, 'opponent ID'); safeId(o.version, 'opponent version');
  if (!['balanced', 'aggressive', 'defensive', 'shooting', 'assault', 'missions'].includes(o.style))
    throw Error('invalid opponent style');
  if (o.modelSha256 !== undefined) sha(o.modelSha256);
  return { id: o.id, version: o.version, style: o.style, ...(o.modelSha256 ? { modelSha256: o.modelSha256 } : {}) };
}
function policyAction(out: Awaited<ReturnType<LeaguePolicy>>): Action | undefined {
  return !out ? undefined : 'type' in out ? out : out.action;
}

/** Candidate features are measured on a separate, masked, deterministic
 * one-command preview. This seed is never a continuation/actual game seed.
 * Some sealed mandatory windows cannot be previewed from the masked state;
 * retain the public current-position baseline, not hidden state. */
export async function measurePracticeCandidate(observation: Snapshot, seat: Seat, action: Action,
  config: PracticeConfig): Promise<CandidateMeasurement> {
  const ownView = observePlayer(observation, seat);
  const estimated = evaluatePracticeCandidate(ownView, seat, action, {
    layouts: config.layouts, missionPack: config.missionPack, plannerSeed: 0x50524143,
  });
  return { features: estimated.features, heuristic: estimated.heuristic };
}
function outcome(origin: Snapshot, end: Snapshot, seat: Seat): PracticeOutcome {
  const vpDiff = margin(end, seat);
  // Difference in lost material (positive = more damage to the enemy).
  const relativeMaterial = (s: Snapshot) => analyzeArmy(s, seat).reduce((n, u) => n + u.value, 0) -
    analyzeArmy(s, other(seat)).reduce((n, u) => n + u.value, 0);
  const lossDiff = relativeMaterial(end) - relativeMaterial(origin);
  return end.finished ? { vpDiff, lossDiff, terminal: true, win: vpDiff > 0 ? 1 : vpDiff < 0 ? 0 : 0.5 }
    : { vpDiff, lossDiff, terminal: false };
}
function targetOpponentRound(origin: Snapshot, seat: Seat) {
  const opponent = other(seat);
  // If opponent already active, finish its current turn. Else finish its
  // next turn (possibly in the next battle round). Do not stop just after an
  // own scoring gain, nor on a reaction that is not the opponent's reply.
  return origin.active === opponent || origin.firstPlayer === seat ? origin.round : origin.round + 1;
}
function reachedResponseEnd(before: Snapshot, after: Snapshot, seat: Seat, targetRound: number) {
  return before.active === other(seat) && before.round === targetRound && before.phase === 4 &&
    (after.active !== before.active || after.round !== before.round || after.finished);
}

async function runContinuation(source: PracticeSimulator, seat: Seat,
  alt: EvaluatedAlternative, seed: number, options: ComparisonOptions): Promise<ContinuationAudit> {
  const sim = source.fork(seed), initialState = source.snapshot(), startCount = sim.tape().entries.length;
  const maxCommands = options.maxCommands ?? 220, timeout = options.timeoutMs ?? 60000;
  const budget = options.budgetMs ?? 500, start = performance.now();
  const targetRound = targetOpponentRound(initialState, seat);
  let acted = false;
  const finish = (status: ContinuationAudit['status'], reason?: string, endpoint?: ContinuationAudit['endpoint']): ContinuationAudit => {
    const steps = sim.tape().entries.slice(startCount);
    return { actionId: alt.actionId, seed, status, ...(endpoint ? { endpoint } : {}),
      ...(status === 'complete' ? { outcome: outcome(initialState, sim.snapshot(), seat) } : {}),
      ...(reason ? { reason } : {}), steps, commands: steps.length, elapsedMs: performance.now() - start };
  };
  try {
    let before = sim.snapshot();
    await sim.dispatch(seat, alt.action, { version: sim.version });
    let after = sim.snapshot();
    if (performance.now() - start > timeout) return finish('incomplete', 'time budget exhausted');
    if (after.finished) return finish('complete', undefined, 'terminal');
    // An own reaction may approve a transition after the opponent has acted
    // before the sampled decision. Require an actual opponent response after
    // the sampled action unless the game truly finished.
    if (reachedResponseEnd(before, after, seat, targetRound)) return finish('incomplete', 'no opponent reply after sampled action');
    for (let commands = 1; commands < maxCommands; commands++) {
      if (performance.now() - start > timeout) return finish('incomplete', 'time budget exhausted');
      before = sim.snapshot();
      const ownerOrder = [before.active, other(before.active)] as const;
      let chosen: { seat: Seat; action: Action } | undefined;
      // Ownership checks run separately on each seat's observation. Never
      // tell one policy which private choice the other has selected.
      for (const actor of ownerOrder) {
        const observation = sim.observe(actor);
        if (!decisionOwners(observation, { layouts: sim.config.layouts, missionPack: sim.config.missionPack }).includes(actor)) continue;
        const action = policyAction(await options.policy(observation, actor, {
          style: actor === seat ? options.learnerStyle ?? 'balanced' : options.opponent.style,
          budgetMs: budget,
          layouts: sim.config.layouts, missionPack: sim.config.missionPack,
          model: actor === seat ? options.learnerModel : options.opponentModel,
        }));
        if (action) { chosen = { seat: actor, action }; break; }
      }
      if (!chosen) return finish('incomplete', 'no legal policy action');
      if (performance.now() - start > timeout) return finish('incomplete', 'time budget exhausted');
      if (!isPracticeAction(chosen.action)) return finish('incomplete', 'forbidden policy action: ' + chosen.action.type);
      await sim.dispatch(chosen.seat, chosen.action, { version: sim.version });
      if (chosen.seat === other(seat)) acted = true;
      after = sim.snapshot();
      if (performance.now() - start > timeout) return finish('incomplete', 'time budget exhausted');
      if (after.finished) return finish('complete', undefined, 'terminal');
      if (reachedResponseEnd(before, after, seat, targetRound)) {
        return acted ? finish('complete', undefined, 'opponent-turn-end') : finish('incomplete', 'no observed opponent reply');
      }
    }
    return finish('incomplete', 'command budget exhausted');
  } catch (error) { return finish('incomplete', error instanceof Error ? error.message : String(error)); }
}
function meanLabel(items: ContinuationAudit[]): number {
  return items.reduce((n, i) => n + (i.outcome!.terminal ? i.outcome!.win! : i.outcome!.vpDiff), 0) / items.length;
}

/** Run comparable alternative actions on common seeds, actual engine forks.
 * If even one assigned branch is incomplete (or reaches a different endpoint),
 * exclude ALL labels from this decision to avoid cherry-picking good seeds. */
export async function comparePracticeAlternatives(source: PracticeSimulator, seat: Seat, raw: ComparisonOptions): Promise<ComparisonResult> {
  if (source.finished || !source.snapshot().firstPlayer) throw Error('alternative comparison requires an active battle position');
  const options = { ...raw, opponent: checkOpponent(raw.opponent) };
  safeId(options.parentGameId, 'parentGameId'); safeId(options.scenarioId, 'scenarioId');
  safeId(options.decisionId, 'decisionId'); safeId(options.generatorVersion, 'generatorVersion');
  if (!['train', 'validation', 'closed'].includes(options.split)) throw Error('invalid comparison split');
  const seeds = [...new Set(options.seeds.map(seed32))].sort((a, b) => a - b);
  if (!seeds.length || seeds.length !== options.seeds.length || seeds.length > 64) throw Error('duplicate/missing common seeds');
  const cap = positiveInt(options.maxAlternatives ?? 6, 'alternative cap', 64);
  positiveInt(options.maxCommands ?? 220, 'command budget');
  positiveInt(options.timeoutMs ?? 60000, 'branch time budget', 24 * 3600000);
  positiveInt(options.budgetMs ?? 500, 'decision budget', 600000);
  const ordinaryLimit = positiveInt(options.ordinaryLimit ?? 16, 'ordinary candidate limit', 256);
  const expandedLimit = positiveInt(options.expandedLimit ?? 32, 'expanded candidate limit', 512);
  if (expandedLimit < ordinaryLimit || cap < 2) throw Error('incompatible candidate/alternative caps');
  const observation = source.observe(seat), sourceVersion = source.version, sourceTapeSha256 = contentHash(source.tape());
  const generate = options.generate ?? generateCandidates, measure = options.measure ?? measurePracticeCandidate;
  const setup = { layouts: source.config.layouts, missionPack: source.config.missionPack };
  if (!decisionOwners(observation, setup).includes(seat)) throw Error('sampled player does not own decision');
  const ordinary = generate(structuredClone(observation), seat, { ...setup, expanded: false, maxCandidates: ordinaryLimit });
  const expanded = generate(structuredClone(observation), seat, { ...setup, expanded: true, maxCandidates: expandedLimit });
  const ordinaryIds = new Set(ordinary.map(c => practiceActionId(c.action)));
  const expandedIds = new Set(expanded.map(c => practiceActionId(c.action)));
  const selectedId = options.selectedAction && practiceActionId(options.selectedAction);
  const all = new Map([...ordinary, ...expanded].map(c => [practiceActionId(c.action), c.action]));
  if (options.selectedAction) all.set(selectedId!, options.selectedAction);
  const measurements: EvaluatedAlternative[] = [];
  for (const [actionId, action] of all.entries()) {
    if (!isPracticeAction(action)) continue;
    const estimated = await measure(structuredClone(observation), seat, structuredClone(action), source.config);
    if (!Number.isFinite(estimated.heuristic) || estimated.features.some(x => !Number.isFinite(x))) throw Error('nonfinite candidate measurement');
    measurements.push({ actionId, action, ordinary: ordinaryIds.has(actionId), expanded: expandedIds.has(actionId),
      selected: selectedId === actionId, features: [...estimated.features], heuristic: estimated.heuristic });
  }
  const sorted = measurements.sort((a, b) => b.heuristic - a.heuristic || textOrder(a.actionId, b.actionId));
  const sampled = new Map<string, EvaluatedAlternative>();
  const add = (a: EvaluatedAlternative | undefined) => { if (a && sampled.size < cap) sampled.set(a.actionId, a); };
  add(sorted.find(a => a.selected));
  add(sorted.find(a => a.ordinary));
  add(sorted.find(a => a.expanded && !a.ordinary));
  // Reserve at least two ordinary alternatives when available; otherwise
  // a ranking error cannot be distinguished from a generation miss.
  add(sorted.find(a => a.ordinary && !sampled.has(a.actionId)));
  for (const a of sorted) add(a);
  const alternatives = [...sampled.values()].sort((a, b) => textOrder(a.actionId, b.actionId));
  const audit: ContinuationAudit[] = [];
  if (alternatives.length >= 2) {
    for (const seed of seeds) for (const alt of alternatives) audit.push(await runContinuation(source, seat, alt, seed, options));
  }
  if (source.version !== sourceVersion || contentHash(source.tape()) !== sourceTapeSha256)
    throw Error('source changed during independent comparison');
  const endpoints = new Set(audit.map(a => a.endpoint));
  const complete = alternatives.length >= 2 && audit.length === alternatives.length * seeds.length &&
    audit.every(a => a.status === 'complete') && endpoints.size === 1;
  const groups = seeds.map(seed => ({
    id: contentHash([options.parentGameId, options.decisionId, seed, options.opponent.version]),
    parentGameId: options.parentGameId, scenarioId: options.scenarioId, rulesVersion: source.config.rulesVersion,
    generatorVersion: options.generatorVersion, opponentVersion: options.opponent.version,
    split: options.split, decisionId: options.decisionId, seed,
    alternatives: alternatives.map(({ actionId, features, heuristic }) => ({
      actionId, features, heuristic, ...(complete ? { outcome: audit.find(a => a.actionId === actionId && a.seed === seed)!.outcome } : {}),
    })),
  }));
  const measuredOrdinary = alternatives.filter(a => a.ordinary);
  const measuredExpandedOnly = alternatives.filter(a => a.expanded && !a.ordinary);
  const detail = {
    generatedOrdinary: ordinaryIds.size, generatedExpanded: expandedIds.size,
    measuredOrdinary: measuredOrdinary.length, measuredExpandedOnly: measuredExpandedOnly.length,
    evaluatedAllOrdinary: ordinaryIds.size === measuredOrdinary.length,
    ...(selectedId ? { selectedActionId: selectedId } : {}),
  };
  let diagnosis: ComparisonDiagnosis;
  if (!complete) {
    diagnosis = { status: 'incomplete-comparison', ...detail,
      reason: alternatives.length < 2 ? 'too few comparable actions' :
        audit.some(a => a.status === 'incomplete') ? 'one or more incomplete branches; no seed labels admitted' : 'different scoring endpoints; no labels admitted' };
  } else {
    const quality = (a: EvaluatedAlternative) => meanLabel(audit.filter(i => i.actionId === a.actionId));
    const byOutcome = (a: EvaluatedAlternative, b: EvaluatedAlternative) => quality(b) - quality(a) || textOrder(a.actionId, b.actionId);
    const bestOrdinary = [...measuredOrdinary].sort(byOutcome)[0];
    const bestExpanded = [...measuredExpandedOnly].sort(byOutcome)[0];
    const heuristicOrdinary = [...measuredOrdinary].sort((a, b) => b.heuristic - a.heuristic || textOrder(a.actionId, b.actionId))[0];
    diagnosis = {
      status: 'verified-comparison', endpoint: audit[0].endpoint, ...detail,
      bestOrdinary: bestOrdinary?.actionId, bestExpanded: bestExpanded?.actionId, heuristicOrdinary: heuristicOrdinary?.actionId,
      ...(bestOrdinary && bestExpanded ? {
        generationRegret: Math.max(0, quality(bestExpanded) - quality(bestOrdinary)),
        // Do not overclaim a miss when unmeasured ordinary candidates remain.
        ...(detail.evaluatedAllOrdinary ? { generationMiss: quality(bestExpanded) > quality(bestOrdinary) } : {}),
      } : {}),
      ...(bestOrdinary && heuristicOrdinary ? {
        rankingRegret: Math.max(0, quality(bestOrdinary) - quality(heuristicOrdinary)),
        rankingError: quality(bestOrdinary) > quality(heuristicOrdinary),
      } : {}),
    };
  }
  return { sourceVersion, sourceTapeSha256, observation, alternatives, groups, audit, diagnosis };
}


export interface LeagueAssignment {
  id: string; parentGameId: string; scenarioId: string; split: 'train' | 'validation';
  seed: number; learnerSeat: Seat; opponentId: string;
}
export type PracticeSamplingSlot = {
  id: string; minRound: number; maxRound: number; phases: number[];
  kinds: Array<'movement' | 'attack' | 'mission'>;
};
/** Fixed opportunity slots, not chosen by the realised VP or training label. */
export function defaultPracticeSamplingSlots(): PracticeSamplingSlot[] {
  return [
    { id: 'opening-position', minRound: 1, maxRound: 2, phases: [1], kinds: ['movement'] },
    { id: 'combat-response', minRound: 2, maxRound: 4, phases: [2, 3, 4], kinds: ['attack'] },
    { id: 'midgame-objective', minRound: 3, maxRound: 4, phases: [1, 2, 3, 4], kinds: ['mission', 'movement'] },
    { id: 'last-round', minRound: 5, maxRound: 5, phases: [1, 2, 3, 4], kinds: ['mission', 'movement', 'attack'] },
  ];
}
function checkedSampling(slots: PracticeSamplingSlot[], maxDecisions: number) {
  if (!slots.length || slots.length > maxDecisions || new Set(slots.map(s => s.id)).size !== slots.length)
    throw Error('invalid sampled decision slots');
  return slots.map(s => {
    safeId(s.id, 'sampling slot');
    if (!Number.isInteger(s.minRound) || !Number.isInteger(s.maxRound) || s.minRound < 1 || s.maxRound > 5 || s.minRound > s.maxRound ||
        !s.phases.length || s.phases.some(p => !Number.isInteger(p) || p < 1 || p > 4) ||
        !s.kinds.length || s.kinds.some(k => !['movement','attack','mission'].includes(k))) throw Error('invalid sampling slot window');
    return { id:s.id, minRound:s.minRound, maxRound:s.maxRound, phases:[...new Set(s.phases)], kinds:[...new Set(s.kinds)] };
  });
}
export interface LeaguePlanInput {
  cycleId: string; rulesVersion: string; generatorVersion: string;
  incumbent: LeagueOpponent; opponents: LeagueOpponent[];
  assignments: LeagueAssignment[];
  budgetMs: number; maxGameCommands: number; maxGameMs?: number; comparisonSeeds: number[];
  maxAlternatives: number; maxContinuationCommands: number;
  maxDecisionsPerGame: number; continuationTimeoutMs: number; sampling?: PracticeSamplingSlot[];
}
export interface LeaguePlan extends LeaguePlanInput {
  version: 'practice-league-v1';
  fingerprint: string;
}
export function createPracticeLeaguePlan(input: LeaguePlanInput): LeaguePlan {
  safeId(input.cycleId, 'cycle ID'); safeId(input.rulesVersion, 'rules version'); safeId(input.generatorVersion, 'generator version');
  const incumbent = checkOpponent(input.incumbent);
  const opponents = input.opponents.map(checkOpponent).sort((a, b) => textOrder(a.id, b.id));
  if (!opponents.length || new Set(opponents.map(o => o.id)).size !== opponents.length) throw Error('invalid opponent pool');
  const pool = new Set(opponents.map(o => o.id));
  const assignments = input.assignments.map(a => {
    safeId(a.id, 'assignment ID'); safeId(a.parentGameId, 'parent game ID');
    safeId(a.scenarioId, 'scenario ID'); seed32(a.seed);
    if (a.split !== 'train' && a.split !== 'validation') throw Error('closed scenario forbidden in training league');
    if (a.learnerSeat !== 1 && a.learnerSeat !== 2) throw Error('invalid learner seat');
    if (!pool.has(a.opponentId)) throw Error('unknown opponent ID');
    return { id: a.id, parentGameId: a.parentGameId, scenarioId: a.scenarioId, split: a.split,
      seed: a.seed, learnerSeat: a.learnerSeat, opponentId: a.opponentId };
  }).sort((a, b) => textOrder(a.id, b.id));
  if (!assignments.length || new Set(assignments.map(a => a.id)).size !== assignments.length) throw Error('empty or duplicate assignments');
  createPracticeSplitManifest(assignments.map(({ parentGameId, scenarioId, split }) => ({ parentGameId, scenarioId, split })));
  const comparisonSeeds = [...input.comparisonSeeds].sort((a, b) => a - b).map(seed32);
  if (!comparisonSeeds.length || comparisonSeeds.length > 64 || new Set(comparisonSeeds).size !== comparisonSeeds.length)
    throw Error('invalid comparison seeds');
  const body = {
    version: 'practice-league-v1' as const, cycleId: input.cycleId, rulesVersion: input.rulesVersion,
    generatorVersion: input.generatorVersion, incumbent, opponents, assignments, comparisonSeeds,
    budgetMs: positiveInt(input.budgetMs, 'decision budget', 600000),
    maxGameCommands: positiveInt(input.maxGameCommands, 'game commands'),
    maxGameMs: positiveInt(input.maxGameMs ?? 180000, 'game time', 24 * 3600000),
    maxAlternatives: positiveInt(input.maxAlternatives, 'alternative cap', 64),
    maxContinuationCommands: positiveInt(input.maxContinuationCommands, 'continuation commands'),
    maxDecisionsPerGame: positiveInt(input.maxDecisionsPerGame, 'decisions per game', 128),
    sampling: checkedSampling(input.sampling ?? defaultPracticeSamplingSlots().slice(0,input.maxDecisionsPerGame), input.maxDecisionsPerGame),
    continuationTimeoutMs: positiveInt(input.continuationTimeoutMs, 'continuation time', 24 * 3600000),
  };
  if (body.maxAlternatives < 2) throw Error('at least two alternatives required');
  return { ...body, fingerprint: contentHash(body) };
}
export function defaultPracticeOpponentPool(baselineVersion: string, archived: LeagueOpponent[] = []): LeagueOpponent[] {
  return [
    { id: 'baseline', version: baselineVersion, style: 'balanced' },
    ...(['aggressive', 'defensive', 'shooting', 'assault', 'missions'] as const).map(style =>
      ({ id: style, version: baselineVersion, style })),
    ...archived.map(checkOpponent),
  ];
}
function assertPlan(plan: LeaguePlan): LeaguePlan {
  if (plan.version !== 'practice-league-v1') throw Error('league plan version mismatch');
  const checked = createPracticeLeaguePlan(plan);
  if (checked.fingerprint !== sha(plan.fingerprint)) throw Error('league plan fingerprint mismatch');
  return checked;
}
function immutable(path: string, value: unknown) {
  const bytes = canonicalJson(value) + '\n';
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path)) {
    if (readFileSync(path, 'utf8') !== bytes) throw Error('immutable league checkpoint differs: ' + path);
    return;
  }
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporary, bytes, { flag: 'wx' });
    try { linkSync(temporary, path); }
    catch (error) {
      if (!existsSync(path) || readFileSync(path, 'utf8') !== bytes) throw error;
    }
  } finally { if (existsSync(temporary)) unlinkSync(temporary); }
}
type Checkpoint<T> = { version: 1; planFingerprint: string; assignmentId: string; content: T; sha256: string };
function writeCheckpoint<T>(path: string, planFingerprint: string, assignmentId: string, content: T) {
  const body = { version: 1 as const, planFingerprint, assignmentId, content };
  immutable(path, { ...body, sha256: contentHash(body) } satisfies Checkpoint<T>);
}
function readCheckpoint<T>(path: string, planFingerprint: string, assignmentId: string): T | undefined {
  if (!existsSync(path)) return undefined;
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as Checkpoint<T>;
  const { sha256, ...body } = parsed;
  if (body.version !== 1 || body.planFingerprint !== planFingerprint || body.assignmentId !== assignmentId ||
      contentHash(body) !== sha(sha256)) throw Error('league checkpoint integrity mismatch: ' + path);
  return body.content;
}
function fileKey(id: string) { return hashBytes(id).slice(0, 24); }

export type LeagueGameRecord = {
  status: 'finished' | 'incomplete';
  rulesVersion: string;
  commands: number;
  illegal: number;
  p95DecisionMs?: number;
  fallbackRate?: number;
  vpDiff?: number;
  primaryDiff?: number;
  secondaryDiff?: number;
  win?: 0 | 0.5 | 1;
  reason?: string;
  tape: Tape;
  tapeSha256: string;
};
type LeaguePlayResult = PracticeSimulator | {
  sim: PracticeSimulator; failure?: string; illegal?: number;
  decisions?: readonly { elapsedMs: number; fallback: boolean }[];
};
function gameRecord(raw: LeaguePlayResult, seat: Seat, maxCommands: number): LeagueGameRecord {
  const sim = raw instanceof PracticeSimulator ? raw : raw.sim;
  const failure = raw instanceof PracticeSimulator ? undefined : raw.failure;
  const illegal = raw instanceof PracticeSimulator ? 0 : raw.illegal ?? 0;
  const decisions = raw instanceof PracticeSimulator ? [] : raw.decisions ?? [];
  if (!Number.isSafeInteger(illegal) || illegal < 0 || decisions.some(d => !Number.isFinite(d.elapsedMs) || d.elapsedMs < 0))
    throw Error('invalid game diagnostics');
  const times = decisions.map(d => d.elapsedMs).sort((a, b) => a - b);
  const end = sim.snapshot(), tape = sim.tape();
  const done = sim.finished && !failure && illegal === 0 && tape.entries.length <= maxCommands;
  const vpDiff = margin(end, seat);
  return {
    status: done ? 'finished' : 'incomplete', rulesVersion: sim.config.rulesVersion,
    commands: tape.entries.length, illegal, tape, tapeSha256: contentHash(tape),
    ...(times.length ? { p95DecisionMs: times[Math.ceil(.95 * times.length) - 1], fallbackRate: decisions.filter(d => d.fallback).length / decisions.length } : {}),
    ...(done ? { vpDiff,
      primaryDiff: (end.scores?.[seat]?.primary ?? 0) - (end.scores?.[other(seat)]?.primary ?? 0),
      secondaryDiff: (end.scores?.[seat]?.secondary ?? 0) - (end.scores?.[other(seat)]?.secondary ?? 0),
      win: vpDiff > 0 ? 1 as const : vpDiff < 0 ? 0 as const : 0.5 as const,
    } : { reason: failure ?? (illegal ? 'illegal game command' : tape.entries.length > maxCommands ? 'game command budget exceeded' : 'game did not finish') }),
  };
}
export type ParentComparisonRecord = {
  tapeSha256: string;
  groups: PracticeComparison[];
  comparisons: ComparisonResult[];
  missingSlots?: string[];
  reason?: string;
};

export interface LeagueDependencies {
  config: (scenarioId: string) => PracticeConfig | Promise<PracticeConfig>;
  play: (assignment: LeagueAssignment, options: {
    incumbent: LeagueOpponent; opponent: LeagueOpponent; budgetMs: number; maxCommands: number; maxGameMs: number;
    incumbentModel?: PracticeModel; opponentModel?: PracticeModel;
  }) => Promise<LeaguePlayResult>;
  policy: LeaguePolicy;
  model?: (opponent: LeagueOpponent) => PracticeModel | undefined | Promise<PracticeModel | undefined>;
  measure?: MeasureCandidate;
  generate?: ComparisonOptions['generate'];
}
async function pinnedModel(opponent: LeagueOpponent, rulesVersion: string, load?: LeagueDependencies['model']): Promise<PracticeModel | undefined> {
  const model = await load?.(opponent);
  if (opponent.modelSha256) {
    if (!model || !('sha256' in model) || model.sha256 !== opponent.modelSha256 || model.rulesVersion !== rulesVersion)
      throw Error('missing or incompatible pinned opponent model: ' + opponent.id);
  } else if (model) {
    throw Error('unversioned model supplied for baseline/style: ' + opponent.id);
  }
  return model;
}
export type LeagueSummary = {
  planFingerprint: string;
  incumbent: LeagueOpponent;
  plannedGames: number; finishedGames: number; incompleteGames: number; pendingGames: number;
  byOpponent: Record<string, {
    planned: number; completed: number; incomplete: number; wins: number; draws: number; losses: number;
    vpDiffTotal: number; comparisons: number; verifiedComparisons: number; illegal: number;
  }>;
  exportedGroups: number; excludedGroups: number;
  datasetPath?: string; datasetSha256?: string;
  activeModelChanged: false;
};

async function replayForCollection(config: PracticeConfig, tape: Tape, assignment: LeagueAssignment,
  plan: LeaguePlan, options: {
    opponent: LeagueOpponent; policy: LeaguePolicy; learnerModel?: PracticeModel; opponentModel?: PracticeModel;
    measure?: MeasureCandidate; generate?: ComparisonOptions['generate'];
  }): Promise<ParentComparisonRecord> {
  if (tape.rulesVersion !== config.rulesVersion) throw Error('parent game rules version mismatch');
  const sim = new PracticeSimulator(config, tape.initial);
  const comparisons: ComparisonResult[] = [];
  const generator = options.generate ?? generateCandidates;
  const slots = plan.sampling ?? defaultPracticeSamplingSlots().slice(0, plan.maxDecisionsPerGame);
  const sampled = new Set<string>();
  for (let i = 0; i < tape.entries.length; i++) {
    const entry = tape.entries[i], position = sim.snapshot();
    if (comparisons.length < plan.maxDecisionsPerGame && entry.actor === assignment.learnerSeat &&
      position.firstPlayer && !position.preBattle && !position.pending && !position.attackRollWindow &&
      position.active === assignment.learnerSeat && position.phase >= 1 && position.phase <= 4 &&
      slots.some(s => !sampled.has(s.id) && position.round >= s.minRound && position.round <= s.maxRound && s.phases.includes(position.phase))) {
      const observation = sim.observe(assignment.learnerSeat);
      const preliminary = generator(observation, assignment.learnerSeat, {
        layouts: config.layouts, missionPack: config.missionPack, maxCandidates: 16,
      });
      const slot = slots.find(s => !sampled.has(s.id) && position.round >= s.minRound && position.round <= s.maxRound &&
        s.phases.includes(position.phase) && preliminary.some(c => s.kinds.some(k => k === c.kind)));
      if (preliminary.length >= 2 && slot) {
        sampled.add(slot.id);
        const decisionId = contentHash([assignment.parentGameId, slot.id, i, sim.version]);
        const result = await comparePracticeAlternatives(sim, assignment.learnerSeat, {
          parentGameId: assignment.parentGameId, scenarioId: assignment.scenarioId, split: assignment.split,
          decisionId, generatorVersion: plan.generatorVersion, opponent: options.opponent,
          learnerStyle: plan.incumbent.style, learnerModel: options.learnerModel, opponentModel: options.opponentModel,
          policy: options.policy, measure: options.measure, generate: options.generate,
          seeds: plan.comparisonSeeds, selectedAction: entry.action, maxAlternatives: plan.maxAlternatives,
          maxCommands: plan.maxContinuationCommands, timeoutMs: plan.continuationTimeoutMs, budgetMs: plan.budgetMs,
        });
        comparisons.push({ ...result, sampleSlot: slot.id });
      }
    }
    const event = await sim.dispatch(entry.actor, entry.action, { exactRandom: entry.random, human: true });
    if (contentHash(event.after) !== entry.digest || canonicalJson(event.vp) !== canonicalJson(entry.vp))
      throw Error('parent replay divergence at command ' + (i + 1));
  }
  if (!sim.finished) throw Error('unfinished parent trace; comparison labels must be discarded');
  return { tapeSha256: contentHash(tape), groups: comparisons.flatMap(c => c.groups), comparisons,
    missingSlots: slots.filter(s => !sampled.has(s.id)).map(s => s.id),
    ...(!comparisons.length ? { reason: 'no eligible sampled decision in completed trace' } : {}) };
}

/** Standalone real trace collector for an already completed parent game.
 * Source tape is replayed exactly; hypothetical branches use fresh shared seeds. */
export async function collectPracticeComparisons(config: PracticeConfig, tape: Tape, assignment: LeagueAssignment,
  plan: LeaguePlan, deps: Pick<LeagueDependencies, 'policy' | 'model' | 'measure' | 'generate'>): Promise<ParentComparisonRecord> {
  const verified = assertPlan(plan);
  const pinned = verified.assignments.find(a => a.id === assignment.id);
  if (!pinned || canonicalJson(pinned) !== canonicalJson(assignment)) throw Error('assignment differs from pinned league plan');
  if (config.rulesVersion !== verified.rulesVersion) throw Error('league rules version mismatch');
  const opponent = verified.opponents.find(o => o.id === pinned.opponentId)!;
  return replayForCollection(config, tape, pinned, verified, {
    opponent, policy: deps.policy, measure: deps.measure, generate: deps.generate,
    learnerModel: await pinnedModel(verified.incumbent, verified.rulesVersion, deps.model),
    opponentModel: await pinnedModel(opponent, verified.rulesVersion, deps.model),
  });
}

/** Run or resume a fixed training league. No model promotion occurs here.
 * maxNewGames provides an explicit safe pause boundary; completed games and
 * comparison results persist after each assignment, never replaced. */
export async function runPracticeLeague(planInput: LeaguePlan, directory: string, deps: LeagueDependencies,
  options: { maxNewGames?: number; collect?: boolean } = {}): Promise<LeagueSummary> {
  const plan = assertPlan(planInput);
  const maxNew = options.maxNewGames === undefined ? Infinity : positiveInt(options.maxNewGames, 'max new games');
  immutable(join(directory, 'plan.json'), plan);
  const split = createPracticeSplitManifest(plan.assignments.map(({ parentGameId, scenarioId, split }) =>
    ({ parentGameId, scenarioId, split })));
  // Created before any invocation of deps.play or alternative generation.
  writePracticeSplitManifest(join(directory, 'split.json'), split);
  let newGames = 0, finishedGames = 0, incompleteGames = 0, pendingGames = 0;
  const byOpponent: LeagueSummary['byOpponent'] = Object.fromEntries(plan.opponents.map(o => [o.id, {
    planned: 0, completed: 0, incomplete: 0, wins: 0, draws: 0, losses: 0, vpDiffTotal: 0, comparisons: 0, verifiedComparisons: 0, illegal: 0,
  }]));
  const groups: PracticeComparison[] = [];
  for (const assignment of plan.assignments) {
    const opponent = plan.opponents.find(o => o.id === assignment.opponentId)!;
    const row = byOpponent[opponent.id];
    row.planned++;
    const key = fileKey(assignment.id);
    const path = join(directory, 'games', key + '.json');
    const comparePath = join(directory, 'comparisons', key + '.json');
    let record = readCheckpoint<LeagueGameRecord>(path, plan.fingerprint, assignment.id);
    if (!record && newGames >= maxNew) { pendingGames++; continue; }
    if (!record) {
      const result = await deps.play(assignment, { incumbent: plan.incumbent, opponent,
        budgetMs: plan.budgetMs, maxCommands: plan.maxGameCommands, maxGameMs: plan.maxGameMs ?? 180000,
        incumbentModel: await pinnedModel(plan.incumbent, plan.rulesVersion, deps.model),
        opponentModel: await pinnedModel(opponent, plan.rulesVersion, deps.model) });
      const sim = result instanceof PracticeSimulator ? result : result.sim;
      if (!(sim instanceof PracticeSimulator) || sim.config.rulesVersion !== plan.rulesVersion)
        throw Error('league runner returned incompatible simulator');
      record = gameRecord(result, assignment.learnerSeat, plan.maxGameCommands);
      writeCheckpoint(path, plan.fingerprint, assignment.id, record);
      newGames++;
    }
    if (record.rulesVersion !== plan.rulesVersion || record.tape.rulesVersion !== plan.rulesVersion ||
        record.tapeSha256 !== contentHash(record.tape)) throw Error('saved game tape integrity mismatch');
    row.illegal += record.illegal;
    if (record.status !== 'finished') { incompleteGames++; row.incomplete++; continue; }
    finishedGames++; row.completed++; row.vpDiffTotal += record.vpDiff!;
    if (record.win === 1) row.wins++; else if (record.win === 0.5) row.draws++; else if (record.win === 0) row.losses++;
    else throw Error('invalid saved game result');
    if (options.collect === false) continue;
    let data = readCheckpoint<ParentComparisonRecord>(comparePath, plan.fingerprint, assignment.id);
    if (!data) {
      const config = await deps.config(assignment.scenarioId);
      data = await collectPracticeComparisons(config, record.tape, assignment, plan, deps);
      writeCheckpoint(comparePath, plan.fingerprint, assignment.id, data);
    }
    if (data.tapeSha256 !== record.tapeSha256) throw Error('comparison references wrong parent tape');
    for (const g of data.groups) {
      if (g.parentGameId !== assignment.parentGameId || g.scenarioId !== assignment.scenarioId || g.split !== assignment.split ||
          g.rulesVersion !== plan.rulesVersion || g.generatorVersion !== plan.generatorVersion || g.opponentVersion !== opponent.version)
        throw Error('comparison lineage mismatch');
    }
    groups.push(...data.groups);
    row.comparisons += data.comparisons.length;
    row.verifiedComparisons += data.comparisons.filter(c => c.diagnosis.status === 'verified-comparison').length;
  }
  // Partial runs must not create a file later overwritten on resumption.
  const writable = pendingGames === 0 && options.collect !== false && groups.length > 0;
  const exported = writable ? writePracticeComparisons(join(directory, 'examples.json'), groups, split) : undefined;
  const summary: LeagueSummary = { planFingerprint: plan.fingerprint, incumbent: plan.incumbent,
    plannedGames: plan.assignments.length, finishedGames, incompleteGames, pendingGames, byOpponent,
    exportedGroups: exported?.exportedGroups ?? 0, excludedGroups: exported?.excluded.length ?? 0,
    ...(exported ? { datasetPath: exported.path, datasetSha256: exported.sha256 } : {}), activeModelChanged: false,
  };
  if (!pendingGames && options.collect !== false) immutable(join(directory, 'summary.json'), summary);
  return summary;
}
